import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { api, getServerUrl, isNativeApp } from '../api';
import { BoxConsole, flashFirmware, serialSupported } from '../musicBoxSerial';
import { useFamily } from '../session';

const FIRMWARE = '/firmware/wandsensor/wandsensor-c3.bin';

interface SensorStatus { version: string; ssid: string; wifi: boolean; ip: string; answer: number; present: boolean; light: boolean; lux: number }
interface Display { id: number; name: string; token: string }

/** Wandsensor (Radar + Lichtsensor am ESP32-C3 SuperMini): Firmware im Browser aufspielen, WLAN und Display-Code übertragen */
export function WallSensorSetupPage() {
  const { id } = useParams();
  const { family } = useFamily();
  const [displays, setDisplays] = useState<Display[] | null>(null);
  useEffect(() => {
    void api<Display[]>(`/families/${family.id}/wall-displays`).then(setDisplays, () => setDisplays([]));
  }, [family.id]);
  const light = displays?.find((d) => d.id === Number(id)) ?? null;
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SensorStatus | null | 'none'>(null);
  const [port, setPort] = useState<SerialPort | null>(null);
  const [flashing, setFlashing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const reader = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const logRef = useRef<HTMLPreElement>(null);
  const server = getServerUrl() || location.origin;
  const addLog = (line: string) => setLog((l) => [...l.slice(-200), line]);

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight);
  }, [log]);
  useEffect(() => () => void stopListening(), []);

  const consoleRef = useRef<BoxConsole | null>(null);
  async function stopListening() {
    await consoleRef.current?.close();
    consoleRef.current = null;
    try {
      await reader.current?.cancel();
    } catch { /* egal */ }
    reader.current = null;
    try {
      await port?.close();
    } catch { /* schon zu */ }
    setListening(false);
  }

  const choose = async () => {
    setError(null);
    await stopListening();
    try {
      setPort(await navigator.serial.requestPort());
    } catch {
      /* abgebrochen */
    }
  };

  const flash = async () => {
    if (!port) return;
    setError(null);
    await stopListening();
    setFlashing(true);
    setDone(false);
    setProgress(0);
    try {
      await flashFirmware(port, addLog, setProgress, FIRMWARE);
      addLog('Fertig – der Sensor startet neu. Die blaue LED blinkt langsam, bis WLAN und Code übertragen sind.');
      setDone(true);
    } catch (e) {
      setError(`Aufspielen hat nicht geklappt (${(e as Error).message}). Tipp: BOOT-Taste am ESP32 gedrückt halten, kurz RESET drücken, BOOT loslassen, dann „ESP32 auswählen“ und nochmal aufspielen.`);
    } finally {
      setFlashing(false);
    }
  };

  // WLAN, Server und Display-Code per USB an den Sensor (das WLAN-Passwort geht nur über das Kabel)
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!port || !light) return;
    void (async () => {
      setError(null);
      setSending(true);
      setResult(null);
      await stopListening();
      try {
        const con = new BoxConsole(port);
        con.onLine = addLog;
        con.onNote = addLog;
        await con.open();
        consoleRef.current = con;
        if (!(await con.status(8000, false))) throw new Error('Der Sensor antwortet nicht. USB-Kabel kurz aus- und wieder einstecken, „anderen Anschluss wählen“ und nochmal versuchen – oder zuerst die Firmware aufspielen.');
        await con.set('ssid', ssid.trim());
        if (pass) await con.set('pass', pass);
        await con.set('server', server);
        await con.set('code', light.token);
        await con.send('fc:connect');
        addLog('Übertragen – der Sensor verbindet sich mit dem WLAN …');
        let s: SensorStatus | null = null;
        for (let i = 0; i < 10 && !(s?.wifi && s.answer === 200); i++) {
          await new Promise((r) => setTimeout(r, 2500));
          s = (await con.status(4000, false)) as unknown as SensorStatus | null;
        }
        setResult(s ?? 'none');
        setPass('');
      } catch (err) {
        setError((err as Error).message);
      } finally {
        await stopListening();
        setSending(false);
      }
    })();
  };

  // Ausgaben des ESP32 anzeigen („👁 jemand da“, „💤 niemand da“ …)
  const listen = async () => {
    if (!port) return;
    setError(null);
    try {
      await port.open({ baudRate: 115200 });
    } catch {
      setError('Der ESP32 ist gerade nicht erreichbar – nach dem Aufspielen meldet er sich neu an. Bitte nochmal „ESP32 auswählen“.');
      return;
    }
    setListening(true);
    const decoder = new TextDecoder();
    let buffer = '';
    reader.current = port.readable!.getReader();
    try {
      for (;;) {
        const { value, done: end } = await reader.current.read();
        if (end) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) addLog(line.trim());
      }
    } catch { /* Verbindung beendet */ } finally {
      reader.current?.releaseLock();
      reader.current = null;
      try {
        await port.close();
      } catch { /* egal */ }
      setListening(false);
    }
  };

  if (!serialSupported() || isNativeApp) {
    const url = `${server}/wandsensor${id ? `/${id}/einrichten` : '/einrichten'}`;
    return (
      <div className="page narrow">
        <header className="page-header"><h1>Wandsensor einrichten</h1></header>
        <section className="card">
          <p>Das Aufspielen klappt am <b>PC oder Laptop in Chrome oder Edge</b> – nur dort kann der Browser über USB mit dem ESP32 sprechen.</p>
          <p>Öffne am PC diese Adresse und melde dich an:</p>
          <p><code className="wall-code">{url}</code></p>
          <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(url)}>Adresse kopieren</button>
        </section>
      </div>
    );
  }

  return (
    <div className="page narrow box-setup" data-no-reload>
      <header className="page-header">
        <h1>👁 Wandsensor einrichten{light && `: ${light.name}`}</h1>
        <Link to="/einstellungen#geraete" className="link-button">Zurück</Link>
      </header>

      <section className="card">
        <h2>1. Sensoren anschließen</h2>
        <table className="plain-table">
          <thead><tr><th>Sensor</th><th>ESP32-C3 SuperMini</th></tr></thead>
          <tbody>
            <tr><td>Radar HLK-LD2402 <b>VCC</b></td><td><b>3V3</b></td></tr>
            <tr><td>Radar <b>GND</b></td><td><b>GND</b> (G)</td></tr>
            <tr><td>Radar <b>OUT</b> (TX/RX frei lassen)</td><td><b>3</b> (GPIO 3)</td></tr>
            <tr><td>Lichtsensor BH1750 <b>VCC</b></td><td><b>3V3</b></td></tr>
            <tr><td>Lichtsensor <b>GND</b></td><td><b>GND</b> (G)</td></tr>
            <tr><td>Lichtsensor <b>SDA</b></td><td><b>6</b> (GPIO 6)</td></tr>
            <tr><td>Lichtsensor <b>SCL</b> (ADDR frei lassen)</td><td><b>7</b> (GPIO 7)</td></tr>
          </tbody>
        </table>
        <p className="hint">Die Beschriftung steht neben den Lötpunkten am Rand des ESP32. Alle GND gehören zusammen. Ohne Lichtsensor geht es auch – dann kommt der Dark Mode nach Uhrzeit (22–6 Uhr). Ausführlich: Bauanleitung (PDF) im Ordner hardware/wandsensor.</p>
      </section>

      <section className="card">
        <h2>2. Per USB verbinden</h2>
        <p className="muted">USB-C-Kabel in den ESP32 stecken und mit dem PC verbinden. Dann:</p>
        <button type="button" className="button primary" disabled={flashing} onClick={() => void choose()}>
          {port ? '✓ Verbunden – anderen Anschluss wählen' : 'ESP32 auswählen'}
        </button>
        <p className="hint">Im Fenster des Browsers den Eintrag mit „USB JTAG/serial“ wählen. Erscheint nichts: anderes Kabel probieren (manche können nur laden), oder BOOT gedrückt halten und das Kabel einstecken.</p>
      </section>

      <section className="card">
        <h2>3. Firmware aufspielen</h2>
        <p className="muted">Dauert ca. 30 Sekunden. Danach blinkt die kleine blaue LED am ESP32 langsam – bis WLAN und Code übertragen sind. Schon eingerichtete Einstellungen bleiben erhalten.</p>
        <button type="button" className="button primary" disabled={!port || flashing} onClick={() => void flash()}>
          {flashing ? `Spiele auf … ${Math.round(progress * 100)} %` : 'Firmware aufspielen'}
        </button>
        {flashing && <div className="flash-progress"><span style={{ width: `${progress * 100}%` }} /></div>}
        {done && <p className="success">✓ Firmware ist drauf.</p>}
      </section>

      {light ? (
        <form className="card form" onSubmit={send}>
          <h2>4. WLAN und Display-Code übertragen</h2>
          <p className="muted">Die Daten gehen nur über das USB-Kabel an den Sensor – das Passwort wird nirgends gespeichert oder an den Server geschickt.</p>
          <label>WLAN-Name (2,4 GHz)<input value={ssid} onChange={(e) => setSsid(e.target.value)} required maxLength={32} autoComplete="off" /></label>
          <label>WLAN-Passwort<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} maxLength={64} autoComplete="new-password" /></label>
          <p className="hint">Server: <code>{server}</code> · Code von „{light.name}“: <code>{light.token}</code> (kommen automatisch dazu)</p>
          <div className="form-actions">
            <span className="spacer" />
            <button className="button primary" disabled={!port || sending || flashing || !ssid.trim()}>{sending ? 'Übertrage …' : 'Auf den Sensor übertragen'}</button>
          </div>
          {result && result !== 'none' && (
            <div className={`setup-result ${result.wifi && result.answer === 200 ? 'ok' : 'warn'}`}>
              <p>{result.wifi ? `✓ Mit „${result.ssid}“ verbunden` : `✗ WLAN „${result.ssid}“ nicht erreicht – Name/Passwort prüfen (nur 2,4 GHz)`}</p>
              {result.wifi && <p>{result.answer === 200 ? '✓ Server meldet sich – der Sensor steuert jetzt das Wanddisplay.' : result.answer === 404 ? '✗ Der Server kennt den Code nicht – wurde das Wanddisplay entfernt?' : '✗ Server noch nicht erreicht – Protokoll ansehen.'}</p>}
              <p>{result.light ? `✓ Lichtsensor gefunden (${result.lux.toLocaleString('de-DE')} Lux)` : '– Kein Lichtsensor gefunden: SDA/SCL und 3V3 prüfen (ohne ihn: Dark Mode nach Uhrzeit)'}</p>
              <p>{result.present ? '👁 Radar sieht gerade jemanden' : '💤 Radar sieht gerade niemanden'} – zum Testen kurz weggehen und wiederkommen, die blaue LED zeigt es an.</p>
            </div>
          )}
          {result === 'none' && <p className="error">Der Sensor hat nicht geantwortet – im Protokoll nachsehen.</p>}
        </form>
      ) : (
        <section className="card">
          <h2>4. Mit dem Wanddisplay verbinden</h2>
          <p className="muted">Unter <Link to="/einstellungen#geraete">Familie & Profil → Geräte → Wanddisplay</Link> beim richtigen Display „Sensor per USB einrichten“ wählen.</p>
        </section>
      )}

      {error && <p className="error">{error}</p>}

      <details className="card" open={log.length > 0}>
        <summary>Protokoll</summary>
        <pre ref={logRef} className="serial-log">{log.join('\n') || 'Noch nichts.'}</pre>
        {port && !flashing && (
          listening
            ? <button type="button" className="button small" onClick={() => void stopListening()}>Mitlesen beenden</button>
            : <button type="button" className="button small" onClick={() => void listen()}>Ausgaben des ESP32 mitlesen</button>
        )}
      </details>

      <section className="card">
        <h2>Klappt etwas nicht?</h2>
        <ul className="plain-list">
          <li>LED geht nie an, obwohl jemand davorsteht: OUT wirklich an GPIO 3? Radar an 3V3 und GND?</li>
          <li>Display wird nie schwarz: steht der Ruhemodus beim Wanddisplay auf „nie“? Standard ist 1 Minute.</li>
          <li>Reagiert zu spät oder zu früh: kurz Bescheid sagen, dann passe ich die Haltezeit an.</li>
        </ul>
      </section>
    </div>
  );
}

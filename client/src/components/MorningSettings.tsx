import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from './Icon';
import { useAsync } from './useAsync';

interface Morning { time: string | null; allowed: boolean; preview: { title: string; lines: string[] } }

/** Mein Profil → Morgen-Nachricht (vorerst nur für Admins zum Testen) */
export function MorningSettings() {
  const [state, setState] = useState<Morning | null>(null);
  const [time, setTime] = useState('06:45');
  const [sent, setSent] = useState<string | null>(null);
  const { busy, error, run } = useAsync();
  useEffect(() => {
    void api<Morning>('/me/morning').then((m) => {
      setState(m);
      if (m.time) setTime(m.time);
    }, () => undefined);
  }, []);
  if (!state?.allowed) return null;
  const save = (t: string | null) => void run(async () => {
    await api('/me/morning', { method: 'PUT', body: { time: t } });
    setState({ ...state, time: t });
  });
  return (
    <div className="morning-settings">
      <h3>☀️ Morgen-Nachricht <span className="badge">Test</span></h3>
      <p className="muted">Jeden Morgen eine Push-Nachricht mit deinem Tag: Termine, Dienste, fällige Aufgaben, Geburtstage, Essen, Wetter und Haushaltsgeld.</p>
      <div className="row align-end">
        <label>Uhrzeit<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        {state.time
          ? <>
            <button type="button" className="button" disabled={busy || time === state.time} onClick={() => save(time)}>Uhrzeit ändern</button>
            <button type="button" className="button danger" disabled={busy} onClick={() => save(null)}>Ausschalten</button>
          </>
          : <button type="button" className="button primary" disabled={busy} onClick={() => save(time)}>Einschalten</button>}
      </div>
      {state.time && <p className="success">✓ Kommt jeden Tag um {state.time} Uhr</p>}
      <div className="morning-preview">
        <strong>{state.preview.title}</strong>
        {state.preview.lines.map((l) => <span key={l}>{l}</span>)}
      </div>
      <button type="button" className="button small" disabled={busy} onClick={() => void run(async () => {
        const r = await api<{ push: boolean }>('/me/morning/test', { method: 'POST' });
        setSent(r.push ? 'Gesendet – schau aufs Handy' : 'Push ist auf dem Server nicht eingerichtet');
      })}><Icon name="send" size={16} /> Jetzt testen</button>
      {sent && <p className="hint">{sent}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

import { useState } from 'react';
import { api } from '../api';
import { useFamily } from '../session';
import { useAsync } from './useAsync';

/** Admin: automatische Abendessen-Umfrage */
export function DinnerPollSettings() {
  const { family, setFamily } = useFamily();
  const [start, setStart] = useState(family.dinner_poll_time ?? '15:00');
  const [close, setClose] = useState(family.dinner_poll_close ?? '17:30');
  const [msg, setMsg] = useState<string | null>(null);
  const { busy, error, run } = useAsync();
  const on = Boolean(family.dinner_poll_time);
  const save = (time: string | null) => void run(async () => {
    const r = await api<{ time: string | null; close: string | null }>(`/families/${family.id}/dinner-poll`, { method: 'PUT', body: { time, close: time ? close : null } });
    setFamily({ ...family, dinner_poll_time: r.time, dinner_poll_close: r.close });
  });
  return (
    <div className="dinner-settings">
      <h3>🍽️ Abendessen-Umfrage</h3>
      <p className="muted">Ist für heute kein Abendessen im Essensplan, fragt die App automatisch alle: drei Rezepte, die länger nicht dran waren, und „Reste“. Zur Schlusszeit kommt die Antwort mit den meisten Stimmen in den Essensplan.</p>
      <div className="row align-end">
        <label>Umfrage um<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Entscheidung um<input type="time" value={close} onChange={(e) => setClose(e.target.value)} /></label>
        {on
          ? <>
            <button type="button" className="button" disabled={busy || (start === family.dinner_poll_time && close === family.dinner_poll_close)} onClick={() => save(start)}>Speichern</button>
            <button type="button" className="button danger" disabled={busy} onClick={() => save(null)}>Ausschalten</button>
          </>
          : <button type="button" className="button primary" disabled={busy} onClick={() => save(start)}>Einschalten</button>}
      </div>
      {on && <p className="success">✓ Täglich um {family.dinner_poll_time} Uhr, Entscheidung um {family.dinner_poll_close} Uhr</p>}
      <button type="button" className="button small" disabled={busy} onClick={() => void run(async () => {
        await api(`/families/${family.id}/dinner-poll/start`, { method: 'POST' });
        setMsg('Umfrage gestartet – sie steht auf der Übersicht und der Pinnwand');
      })}>Heute jetzt starten</button>
      {msg && <p className="hint">{msg}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

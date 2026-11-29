import { useEffect, useState } from 'react';
import { api } from '../api';
import { useFamily } from '../session';
import { Avatar } from './Avatar';

interface Usage {
  days: number;
  people: { id: number; name: string; role: string; active_days: number; last_day: string | null; total: number; areas: Record<string, number> }[];
  areas: Record<string, number>;
}

export const AREA_LABELS: Record<string, string> = {
  uebersicht: 'Übersicht', kalender: 'Kalender', listen: 'Listen', aufgaben: 'Aufgaben', pinnwand: 'Pinnwand', gewohnheiten: 'Gewohnheiten',
  dienste: 'Dienste', punkte: 'Punkte', spiele: 'Spiele', finanzen: 'Finanzen', essen: 'Essensplan', rezepte: 'Rezepte', kontakte: 'Kontakte',
  geburtstage: 'Geburtstage', wuensche: 'Wünsche', ausgeliehen: 'Ausgeliehen', musik: 'Musik', smarthome: 'Smart Home', schlaflicht: 'Schlaflicht',
  anfragen: 'Anfragen', beschwerden: 'Beschwerden', feedback: 'Feedback', einstellungen: 'Einstellungen', standort: 'Wo bist du?', neuigkeiten: 'Neuigkeiten',
};

const ago = (day: string | null) => {
  if (!day) return 'noch nie';
  const diff = Math.round((Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(day)) / 86_400_000);
  return diff <= 0 ? 'heute' : diff === 1 ? 'gestern' : `vor ${diff} Tagen`;
};

/** Admin: wer nutzt was (nur Zähler je Bereich, keine Inhalte) */
export function UsageOverview() {
  const { family, member } = useFamily();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Usage | null>(null);
  useEffect(() => {
    void api<Usage>(`/families/${family.id}/usage?days=${days}`).then(setData, () => undefined);
  }, [family.id, days]);
  if (!data) return <p className="muted">Lade …</p>;
  const areas = Object.entries(data.areas).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...areas.map(([, n]) => n));
  const unused = Object.keys(AREA_LABELS).filter((a) => !data.areas[a] && a !== 'einstellungen');
  return (
    <div className="usage">
      <div className="segmented">
        {[7, 30, 90].map((d) => <button key={d} type="button" className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{d} Tage</button>)}
      </div>
      <ul className="usage-people">
        {data.people.map((p) => {
          const m = member(p.id);
          const top = Object.entries(p.areas).sort((a, b) => b[1] - a[1]).slice(0, 3);
          return (
            <li key={p.id}>
              {m && <Avatar member={m} size={34} />}
              <div className="usage-main">
                <strong>{p.name.split(' ')[0]}</strong>
                <small className="muted">zuletzt {ago(p.last_day)} · an {p.active_days} von {data.days} Tagen</small>
                {top.length > 0 && <small>{top.map(([a, n]) => `${AREA_LABELS[a] ?? a} (${n})`).join(' · ')}</small>}
              </div>
              <div className="usage-days" aria-label={`${p.active_days} aktive Tage`}><span style={{ width: `${(p.active_days / data.days) * 100}%` }} /></div>
            </li>
          );
        })}
      </ul>
      <h3>Beliebteste Bereiche</h3>
      <ul className="chart-list">
        {areas.map(([a, n]) => (
          <li key={a}>
            <span className="usage-label">{AREA_LABELS[a] ?? a}</span>
            <span className="usage-bar spacer"><span style={{ width: `${(n / max) * 100}%` }} /></span>
            <b>{n}</b>
          </li>
        ))}
      </ul>
      {unused.length > 0 && <p className="hint">Nicht genutzt: {unused.map((a) => AREA_LABELS[a]).join(', ')}</p>}
      <small className="hint">Gezählt wird nur, wie oft jemand einen Bereich öffnet – keine Inhalte. Seit dem Update vom 29.11.</small>
    </div>
  );
}

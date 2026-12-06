import { Icon } from './Icon';
import { NavCard } from './NavCard';
import { countdown, daysUntil, EXAM_KINDS, schoolDay, subjectColor, WEEKDAYS } from '../school';
import { toDateKey } from '../dates';
import { useFamily } from '../session';
import type { SchoolExam, SchoolLesson } from '../types';
import { useResource } from '../useResource';

/** Übersicht: Stundenplan für heute (nach Schulschluss: nächster Schultag) und Arbeiten der nächsten 7 Tage */
export function SchoolDashCard() {
  const { user, member } = useFamily();
  const lessons = useResource<SchoolLesson>('school-lessons');
  const exams = useResource<SchoolExam>('school-exams');
  const now = new Date();
  // nach 14 Uhr oder am Wochenende: der nächste Schultag
  let day = schoolDay(now);
  let label = 'Heute';
  if (!day || now.getHours() >= 14) {
    const next = new Date(now);
    do next.setDate(next.getDate() + 1); while (!schoolDay(next));
    day = schoolDay(next)!;
    label = daysUntil(toDateKey(next)) === 1 ? 'Morgen' : WEEKDAYS[day - 1];
  }
  // eigener Plan zuerst, sonst die der Kinder
  const who = [...new Set(lessons.items.map((l) => l.member_id))].sort((a, b) => (a === user.id ? -1 : b === user.id ? 1 : a - b));
  const soon = exams.items.filter((e) => { const d = daysUntil(e.date); return d >= 0 && d <= 7; }).sort((a, b) => a.date.localeCompare(b.date));
  if (!who.length && !soon.length) return null;

  return (
    <NavCard to="/schule" className="school-dash">
      <header className="section-header">
        <h2><Icon name="school" size={18} /> Schule · {label}</h2>
        <span className="spacer" />
        <span className="nav-card-chevron" aria-hidden="true"><Icon name="right" size={18} /></span>
      </header>
      {who.map((id) => {
        const today = lessons.items.filter((l) => l.member_id === id && l.weekday === day).sort((a, b) => a.period - b.period);
        if (!today.length) return null;
        return (
          <div key={id} className="school-dash-row">
            {who.length > 1 && <strong>{member(id)?.name.split(' ')[0]}</strong>}
            <span className="school-dash-lessons">
              {today.map((l) => <span key={l.id} className="school-pill" style={{ background: subjectColor(l.subject) }}>{l.subject}</span>)}
              <small className="muted">bis {today[today.length - 1].period}. Std.</small>
            </span>
          </div>
        );
      })}
      {soon.length > 0 && (
        <ul className="plain-list school-dash-exams">
          {soon.map((e) => (
            <li key={e.id}>
              {EXAM_KINDS[e.kind].emoji} <strong>{e.subject}</strong>
              {who.length > 1 || e.member_id !== user.id ? <span className="muted"> · {member(e.member_id)?.name.split(' ')[0]}</span> : null}
              <span className={`badge loan-badge ${daysUntil(e.date) <= 1 ? 'today' : daysUntil(e.date) <= 3 ? 'soon' : ''}`}>{countdown(daysUntil(e.date))}</span>
            </li>
          ))}
        </ul>
      )}
    </NavCard>
  );
}

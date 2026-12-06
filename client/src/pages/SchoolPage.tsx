import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Avatar } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { useAsync } from '../components/useAsync';
import { formatShortDay, parseLocal, toDateKey } from '../dates';
import { onLiveChange } from '../live';
import { usePermissions } from '../permissions';
import {
  average, countdown, currentPeriod, daysUntil, EXAM_KINDS, formatGrade, gradeValue, schoolDay, subjectColor, WEEKDAYS,
  type Period,
} from '../school';
import { useFamily } from '../session';
import type { ExamKind, Member, SchoolExam, SchoolLesson } from '../types';
import { useResource } from '../useResource';

/** Zeiten der Schulstunden (pro Familie) */
export function useSchoolPeriods() {
  const { family } = useFamily();
  const [periods, setPeriods] = useState<Period[]>([]);
  useEffect(() => {
    const load = () => void api<Period[]>(`/families/${family.id}/school-periods`).then(setPeriods).catch(() => undefined);
    load();
    return onLiveChange((r) => { if (r === 'school-periods') load(); });
  }, [family.id]);
  return [periods, setPeriods] as const;
}

/** Wer hat einen Stundenplan? Kinder plus alle, für die schon etwas eingetragen ist */
function useSchoolPeople(lessons: SchoolLesson[], exams: SchoolExam[]) {
  const { family } = useFamily();
  return useMemo(() => family.members.filter((m) => m.role === 'child'
    || lessons.some((l) => l.member_id === m.id) || exams.some((e) => e.member_id === m.id)), [family.members, lessons, exams]);
}

function SubjectList({ id, lessons, exams }: { id: string; lessons: SchoolLesson[]; exams: SchoolExam[] }) {
  const subjects = [...new Set([...lessons.map((l) => l.subject), ...exams.map((e) => e.subject)])].sort();
  return <datalist id={id}>{subjects.map((s) => <option key={s} value={s} />)}</datalist>;
}

function LessonDialog({ lesson, slot, memberId, lessons, exams, onClose, api: res }: {
  lesson?: SchoolLesson;
  slot: { weekday: number; period: number };
  memberId: number;
  lessons: SchoolLesson[];
  exams: SchoolExam[];
  onClose(): void;
  api: ReturnType<typeof useResource<SchoolLesson>>;
}) {
  const [subject, setSubject] = useState(lesson?.subject ?? '');
  const [room, setRoom] = useState(lesson?.room ?? '');
  const [teacher, setTeacher] = useState(lesson?.teacher ?? '');
  const [days, setDays] = useState<number[]>([slot.weekday]);
  const { busy, error, run } = useAsync();
  // gleiche Stunde gleich an mehreren Tagen eintragen
  const save = () => run(async () => {
    if (lesson) await res.update(lesson.id, { subject, room, teacher });
    else {
      for (const weekday of days) {
        const existing = lessons.find((l) => l.member_id === memberId && l.weekday === weekday && l.period === slot.period);
        if (existing) await res.update(existing.id, { subject, room, teacher });
        else await res.create({ member_id: memberId, weekday, period: slot.period, subject, room, teacher });
      }
    }
    onClose();
  });
  // Raum/Lehrkraft vorschlagen, wenn das Fach schon woanders eingetragen ist
  const fill = (s: string) => {
    setSubject(s);
    const same = lessons.find((l) => l.member_id === memberId && l.subject === s);
    if (same && !lesson) {
      if (!room) setRoom(same.room);
      if (!teacher) setTeacher(same.teacher);
    }
  };
  return (
    <Modal title={`${WEEKDAYS[slot.weekday - 1]}, ${slot.period}. Stunde`} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label>Fach
          <input value={subject} onChange={(e) => fill(e.target.value)} list="school-subjects" required maxLength={60} autoFocus placeholder="z. B. Mathe" />
        </label>
        <SubjectList id="school-subjects" lessons={lessons} exams={exams} />
        <div className="row">
          <label>Raum<input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={30} /></label>
          <label>Lehrkraft<input value={teacher} onChange={(e) => setTeacher(e.target.value)} maxLength={60} /></label>
        </div>
        {!lesson && (
          <div className="field">
            <span>Auch an diesen Tagen</span>
            <div className="chip-row">
              {WEEKDAYS.map((d, i) => (
                <button type="button" key={d} className={`chip ${days.includes(i + 1) ? 'chip-active' : ''}`}
                  onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1])}>{d}</button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {lesson && (
            <button type="button" className="button danger" disabled={busy}
              onClick={() => void run(async () => { await res.remove(lesson.id); onClose(); })}>Löschen</button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy || (!lesson && !days.length)}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

function PeriodsDialog({ periods, onClose, onSaved }: { periods: Period[]; onClose(): void; onSaved(p: Period[]): void }) {
  const { family } = useFamily();
  const [list, setList] = useState(periods);
  const { busy, error, run } = useAsync();
  const set = (i: number, key: keyof Period, value: string) => setList(list.map((p, j) => (j === i ? { ...p, [key]: value } : p)));
  return (
    <Modal title="Zeiten der Stunden" onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          onSaved(await api<Period[]>(`/families/${family.id}/school-periods`, { method: 'PUT', body: list }));
          onClose();
        });
      }}>
        <ul className="plain-list period-edit">
          {list.map((p, i) => (
            <li key={i}>
              <strong>{i + 1}.</strong>
              <input type="time" value={p.start} onChange={(e) => set(i, 'start', e.target.value)} required aria-label={`${i + 1}. Stunde Beginn`} />
              <span>–</span>
              <input type="time" value={p.end} onChange={(e) => set(i, 'end', e.target.value)} required aria-label={`${i + 1}. Stunde Ende`} />
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="button small" disabled={list.length >= 12}
            onClick={() => {
              const last = list[list.length - 1];
              const add = (t: string, min: number) => {
                const [h, m] = t.split(':').map(Number);
                const total = h * 60 + m + min;
                return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
              };
              setList([...list, last ? { start: add(last.end, 5), end: add(last.end, 50) } : { start: '08:00', end: '08:45' }]);
            }}>+ Stunde</button>
          <button type="button" className="button small" disabled={list.length <= 1} onClick={() => setList(list.slice(0, -1))}>− Letzte</button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

function Timetable({ person, lessons, exams, res, periods, onEditPeriods }: {
  person: Member;
  lessons: SchoolLesson[];
  exams: SchoolExam[];
  res: ReturnType<typeof useResource<SchoolLesson>>;
  periods: Period[];
  onEditPeriods?(): void;
}) {
  const { user } = useFamily();
  const { isChild } = usePermissions();
  const canEdit = !isChild || person.id === user.id;
  const [editing, setEditing] = useState<{ weekday: number; period: number; lesson?: SchoolLesson } | null>(null);
  const mine = lessons.filter((l) => l.member_id === person.id);
  const rows = Math.max(periods.length, ...mine.map((l) => l.period), 6);
  const today = schoolDay();
  const now = currentPeriod(periods);
  // Klassenarbeiten dieser Woche in der Kopfzeile anzeigen
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekExams = (wd: number) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + wd - 1);
    return exams.filter((e) => e.member_id === person.id && e.date === toDateKey(d));
  };

  return (
    <section className="card timetable-card">
      <div className="timetable" role="table" aria-label={`Stundenplan ${person.name}`}>
        <div className="tt-head tt-corner" />
        {WEEKDAYS.map((d, i) => (
          <div key={d} className={`tt-head ${today === i + 1 ? 'today' : ''}`}>
            {d}
            {weekExams(i + 1).map((e) => <span key={e.id} className="tt-exam" title={`${EXAM_KINDS[e.kind].label} ${e.subject}`}>{EXAM_KINDS[e.kind].emoji}</span>)}
          </div>
        ))}
        {Array.from({ length: rows }, (_, r) => r + 1).map((period) => (
          <div key={period} className="tt-row" role="row">
            <div className={`tt-period ${now === period && today ? 'now' : ''}`}>
              <strong>{period}</strong>
              {periods[period - 1] && <small>{periods[period - 1].start}</small>}
            </div>
            {WEEKDAYS.map((_, i) => {
              const weekday = i + 1;
              const lesson = mine.find((l) => l.weekday === weekday && l.period === period);
              const cls = `tt-cell ${today === weekday ? 'today' : ''} ${today === weekday && now === period ? 'now' : ''}`;
              return lesson ? (
                <button key={weekday} type="button" className={`${cls} filled`} style={{ '--subject': subjectColor(lesson.subject) } as React.CSSProperties}
                  disabled={!canEdit} onClick={() => setEditing({ weekday, period, lesson })}>
                  <span className="tt-subject">{lesson.subject}</span>
                  {lesson.room && <small>{lesson.room}</small>}
                </button>
              ) : (
                <button key={weekday} type="button" className={cls} disabled={!canEdit} aria-label={`${WEEKDAYS[i]} ${period}. Stunde eintragen`}
                  onClick={() => setEditing({ weekday, period })}>{canEdit ? '+' : ''}</button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="row timetable-foot">
        <small className="hint">{canEdit ? 'Tippe auf ein Feld zum Eintragen.' : ''}</small>
        <span className="spacer" />
        {onEditPeriods && <button className="button small" onClick={onEditPeriods}>🕗 Zeiten</button>}
      </div>
      {editing && (
        <LessonDialog lesson={editing.lesson} slot={editing} memberId={person.id} lessons={lessons} exams={exams} api={res}
          onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

export function ExamDialog({ exam, memberId, lessons, exams, onClose, res }: {
  exam?: SchoolExam;
  memberId: number;
  lessons: SchoolLesson[];
  exams: SchoolExam[];
  onClose(): void;
  res: ReturnType<typeof useResource<SchoolExam>>;
}) {
  const { family, user } = useFamily();
  const { isChild } = usePermissions();
  const [who, setWho] = useState(exam?.member_id ?? memberId);
  const [date, setDate] = useState(exam?.date ?? '');
  const [subject, setSubject] = useState(exam?.subject ?? '');
  const [kind, setKind] = useState<ExamKind>(exam?.kind ?? 'exam');
  const [topic, setTopic] = useState(exam?.topic ?? '');
  const [grade, setGrade] = useState(exam?.grade ?? '');
  const { busy, error, run } = useAsync();
  const past = date && date <= toDateKey(new Date());
  const people = isChild ? family.members.filter((m) => m.id === user.id) : family.members;
  return (
    <Modal title={exam ? `${EXAM_KINDS[exam.kind].label} bearbeiten` : 'Neue Arbeit eintragen'} onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const data = { member_id: who, date, subject, kind, topic, grade };
          if (exam) await res.update(exam.id, data);
          else await res.create(data);
          onClose();
        });
      }}>
        <div className="chip-row">
          {(Object.keys(EXAM_KINDS) as ExamKind[]).map((k) => (
            <button type="button" key={k} className={`chip ${kind === k ? 'chip-active' : ''}`} onClick={() => setKind(k)}>
              {EXAM_KINDS[k].emoji} {EXAM_KINDS[k].label}
            </button>
          ))}
        </div>
        {people.length > 1 && (
          <label>Für
            <select value={who} onChange={(e) => setWho(Number(e.target.value))}>
              {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        )}
        <div className="row">
          <label>Datum<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label>Fach<input value={subject} onChange={(e) => setSubject(e.target.value)} list="exam-subjects" required maxLength={60} /></label>
        </div>
        <SubjectList id="exam-subjects" lessons={lessons.filter((l) => l.member_id === who)} exams={exams.filter((x) => x.member_id === who)} />
        <label>Thema <span className="hint">(was gelernt werden muss)</span>
          <textarea value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={500} rows={2} />
        </label>
        {(past || exam?.grade) && (
          <label>Note <span className="hint">(z. B. 2+ oder 2,5)</span>
            <input value={grade} onChange={(e) => setGrade(e.target.value)} maxLength={10} inputMode="decimal" />
          </label>
        )}
        <p className="hint">🔔 Erinnerung 3 Tage vorher („Zeit zum Lernen“) und am Vortag, jeweils um 17 Uhr.</p>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {exam && (
            <button type="button" className="button danger" disabled={busy}
              onClick={() => confirm('Eintrag löschen?') && void run(async () => { await res.remove(exam.id); onClose(); })}>Löschen</button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

function ExamRow({ exam, onEdit, showWho }: { exam: SchoolExam; onEdit?(): void; showWho: boolean }) {
  const { member } = useFamily();
  const days = daysUntil(exam.date);
  const who = member(exam.member_id);
  const urgency = days < 0 ? '' : days <= 1 ? 'today' : days <= 3 ? 'soon' : '';
  return (
    <li>
      <button type="button" className={`card exam-row ${urgency}`} onClick={onEdit} disabled={!onEdit}>
        <span className="exam-emoji" style={{ background: subjectColor(exam.subject) }}>{EXAM_KINDS[exam.kind].emoji}</span>
        <span className="exam-main">
          <strong>{exam.subject} <span className="muted">· {EXAM_KINDS[exam.kind].label}</span></strong>
          {exam.topic && <small className="muted">{exam.topic}</small>}
          <small className="muted">{formatShortDay(parseLocal(exam.date))}{days >= 0 && <span className={`badge loan-badge ${urgency}`}>{countdown(days)}</span>}</small>
        </span>
        {showWho && who && <Avatar member={who} size={26} />}
        {exam.grade && <span className="exam-grade">{exam.grade}</span>}
      </button>
    </li>
  );
}

function Exams({ person, exams, lessons, res }: {
  person: Member | null;
  exams: SchoolExam[];
  lessons: SchoolLesson[];
  res: ReturnType<typeof useResource<SchoolExam>>;
}) {
  const { user } = useFamily();
  const { isChild } = usePermissions();
  const [editing, setEditing] = useState<SchoolExam | 'new' | null>(null);
  const [showPast, setShowPast] = useState(false);
  const today = toDateKey(new Date());
  const mine = exams.filter((e) => !person || e.member_id === person.id);
  const upcoming = mine.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = mine.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));
  const canEdit = (e: SchoolExam) => !isChild || e.member_id === user.id;
  // Durchschnitt pro Fach (nur bei einer Person sinnvoll)
  const bySubject = useMemo(() => {
    if (!person) return [];
    const groups = new Map<string, SchoolExam[]>();
    for (const e of past) if (gradeValue(e.grade) !== null) groups.set(e.subject, [...(groups.get(e.subject) ?? []), e]);
    return [...groups].map(([subject, list]) => ({ subject, avg: average(list)!, n: list.length })).sort((a, b) => a.subject.localeCompare(b.subject));
  }, [past, person]);
  const total = average(past);

  return (
    <>
      <div className="row">
        <span className="spacer" />
        <button className="button primary" onClick={() => setEditing('new')}><Icon name="plus" /> Arbeit eintragen</button>
      </div>
      {upcoming.length === 0 ? (
        <EmptyState icon="school" title="Keine Arbeiten geplant">
          <p className="muted">Trag Klassenarbeiten, Tests und Referate ein – sie erscheinen im Kalender, und es kommt rechtzeitig eine Erinnerung zum Lernen.</p>
        </EmptyState>
      ) : (
        <ul className="plain-list exam-list">
          {upcoming.map((e) => <ExamRow key={e.id} exam={e} showWho={!person} onEdit={canEdit(e) ? () => setEditing(e) : undefined} />)}
        </ul>
      )}
      {past.length > 0 && (
        <section className="exam-past">
          <button className="link-button" onClick={() => setShowPast(!showPast)}>
            {showPast ? '▾' : '▸'} Geschrieben ({past.length}){person && total !== null && ` · Schnitt ${formatGrade(total)}`}
          </button>
          {showPast && (
            <>
              {bySubject.length > 0 && (
                <div className="grade-chips">
                  {bySubject.map((s) => (
                    <span key={s.subject} className="grade-chip" style={{ borderColor: subjectColor(s.subject) }}>
                      {s.subject} <strong>{formatGrade(s.avg)}</strong> <small className="muted">({s.n})</small>
                    </span>
                  ))}
                </div>
              )}
              <ul className="plain-list exam-list">
                {past.map((e) => <ExamRow key={e.id} exam={e} showWho={!person} onEdit={canEdit(e) ? () => setEditing(e) : undefined} />)}
              </ul>
            </>
          )}
        </section>
      )}
      {editing && (
        <ExamDialog exam={editing === 'new' ? undefined : editing} memberId={person?.id ?? user.id} lessons={lessons} exams={exams}
          res={res} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

const TAB_KEY = 'familyconnect.school.tab';

export function SchoolPage() {
  const { user } = useFamily();
  const { isChild } = usePermissions();
  const lessons = useResource<SchoolLesson>('school-lessons');
  const exams = useResource<SchoolExam>('school-exams');
  const [periods, setPeriods] = useSchoolPeriods();
  const people = useSchoolPeople(lessons.items, exams.items);
  const [tab, setTab] = useState<'plan' | 'exams'>(() => {
    try { return localStorage.getItem(TAB_KEY) === 'exams' ? 'exams' : 'plan'; } catch { return 'plan'; }
  });
  const [personId, setPersonId] = useState<number | null>(null);
  const [editPeriods, setEditPeriods] = useState(false);
  const person = people.find((p) => p.id === personId)
    ?? people.find((p) => p.id === user.id) ?? people[0] ?? null;
  const switchTab = (t: 'plan' | 'exams') => {
    setTab(t);
    try { localStorage.setItem(TAB_KEY, t); } catch { /* egal */ }
  };

  return (
    <div className="page school-page">
      <header className="page-header">
        <h1>Schule</h1>
      </header>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'plan'} className={tab === 'plan' ? 'active' : ''} onClick={() => switchTab('plan')}>📅 Stundenplan</button>
        <button role="tab" aria-selected={tab === 'exams'} className={tab === 'exams' ? 'active' : ''} onClick={() => switchTab('exams')}>📝 Arbeiten</button>
      </div>
      {people.length > 1 && (
        <div className="filter-bar" role="group" aria-label="Kind wählen">
          {people.map((m) => (
            <button key={m.id} className={`chip ${person?.id === m.id ? 'chip-active' : ''}`} onClick={() => setPersonId(m.id)}>
              <span className="dot" style={{ background: m.color }} /> {m.name.split(' ')[0]}
            </button>
          ))}
        </div>
      )}
      {!person ? (
        <EmptyState icon="school" title="Noch kein Schulkind">
          <p className="muted">Der Stundenplan ist für Kinder gedacht. Lege in den Einstellungen ein Kind an (auch ohne eigenes Handy möglich).</p>
        </EmptyState>
      ) : tab === 'plan' ? (
        <Timetable person={person} lessons={lessons.items} exams={exams.items} res={lessons} periods={periods}
          onEditPeriods={isChild ? undefined : () => setEditPeriods(true)} />
      ) : (
        <Exams person={person} exams={exams.items} lessons={lessons.items} res={exams} />
      )}
      {editPeriods && <PeriodsDialog periods={periods} onClose={() => setEditPeriods(false)} onSaved={setPeriods} />}
    </div>
  );
}

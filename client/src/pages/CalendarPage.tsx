import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { birthdaysInRange } from '../birthdays';
import { AvatarStack } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import {
  WEEKDAYS_SHORT, addDays, formatDay, formatMonth, formatShortDay, formatTime, monthGrid, occurrencesInRange, parseLocal,
  sameDay, startOfDay, toDateKey, type Occurrence,
} from '../dates';
import { useFamily } from '../session';
import { useHolidays } from '../holidays';
import { raceLabel, useFormula1 } from '../formula1';
import type { CalendarEvent, Contact, Loan, SchoolExam, SchoolLesson, Vacation } from '../types';
import { EXAM_KINDS } from '../school';
import { ExamDialog } from './SchoolPage';
import { useResource } from '../useResource';
import { usePermissions } from '../permissions';
import { EventForm } from './EventForm';
import { cancelEvent, deleteEvent, isCancelled, saveEvent } from '../eventSeries';
import { SCHOOL_HOLIDAY_COLOR, eventDuplicatesVacation, markBackground, vacationColor, vacationsOn } from '../vacations';
import { VacationForm } from './VacationForm';
import { LoanForm } from '../components/LoanForm';
import { loansDueOn } from '../loans';
import { useLenders } from './LoansPage';
import { CalendarImport } from './CalendarImport';
import { EventIconsDialog } from './EventIconsDialog';
import { useEventIcons } from '../eventIcons';
import { commentKey, useEventComments } from '../eventComments';
import { PlusMenu, TopbarActions, type PlusMenuItem } from '../components/TopbarActions';

export function eventColor(event: CalendarEvent, member: ReturnType<typeof useFamily>['member']) {
  return member(event.member_ids[0])?.color ?? 'var(--accent)';
}

export function OccurrenceRow({ occ, onClick, icons = [], comments = 0 }: {
  occ: Occurrence;
  onClick?(): void;
  /** Logos (eventIcons.ts), z. B. beide Wappen eines Spiels */
  icons?: string[];
  /** Anzahl Kommentare an diesem Tag */
  comments?: number;
}) {
  const { member } = useFamily();
  const { event } = occ;
  const members = event.member_ids.map((id) => member(id)).filter((m) => m !== undefined);
  const multiDay = !sameDay(occ.start, occ.end);
  const cancelled = isCancelled(event, occ);
  return (
    <button type="button" className={`event-row ${cancelled ? 'cancelled' : ''}`} onClick={onClick} style={{ borderLeftColor: eventColor(event, member) }}>
      <span className="event-time">
        {event.all_day ? 'Ganztägig' : formatTime(occ.start)}
        {!event.all_day && <small>{multiDay ? 'mehrtägig' : formatTime(occ.end)}</small>}
      </span>
      <span className="event-main">
        <strong>
          {icons.length > 0 && (
            <span className="event-logos">{icons.map((src, i) => <img key={i} src={src} alt="" className="event-logo" />)}</span>
          )}
          <span className="event-title">{event.title}</span>
          {cancelled && <span className="badge cancelled-badge">Abgesagt</span>}
          {event.feed_id ? <span className="badge feed-badge" title="Aus einem verbundenen Kalender">📅 {event.source}</span> : null}
        </strong>
        {(event.location || event.recurrence !== 'none') && (
          <small className="muted">
            {event.recurrence !== 'none' && <Icon name="repeat" size={12} />} {event.location}
          </small>
        )}
      </span>
      {comments > 0 && (
        <span className="comment-count" aria-label={`${comments} ${comments === 1 ? 'Kommentar' : 'Kommentare'}`}>
          <Icon name="chat" size={14} /> {comments}
        </span>
      )}
      <AvatarStack members={members} size={22} />
    </button>
  );
}

export function CalendarPage() {
  const { family, member } = useFamily();
  const events = useResource<CalendarEvent>('events');
  const today = startOfDay(new Date());
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);
  // Die Tagesliste erscheint erst, wenn ein Tag angetippt wurde
  const [showDay, setShowDay] = useState(false);
  const agendaRef = useRef<HTMLElement>(null);
  const pickDay = (day: Date) => {
    const again = showDay && sameDay(day, selected);
    setSelected(day);
    setShowDay(!again);
  };
  useEffect(() => {
    if (showDay) agendaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showDay, selected]);

  // Aus den Neuigkeiten: /kalender?tag=JJJJ-MM-TT&termin=ID → Tag zeigen und den Termin öffnen
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const tag = params.get('tag');
    if (!tag || !/^\d{4}-\d{2}-\d{2}$/.test(tag)) return;
    const termin = Number(params.get('termin'));
    if (termin && events.loading) return;
    const day = parseLocal(tag);
    setCursor(new Date(day.getFullYear(), day.getMonth(), 1));
    setSelected(day);
    setShowDay(true);
    const occurrence = termin ? occurrencesInRange(events.items, day, addDays(day, 1)).find((o) => o.event.id === termin) : undefined;
    if (occurrence) setEditing({ event: occurrence.event, occurrence });
    setParams({}, { replace: true });
  }, [params, setParams, events.loading, events.items]);
  const [filter, setFilter] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ event: CalendarEvent; occurrence: Occurrence } | 'new' | null>(null);
  const [editingVacation, setEditingVacation] = useState<Vacation | 'new' | null>(null);
  const [editingLoan, setEditingLoan] = useState<Loan | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [editingIcons, setEditingIcons] = useState(false);
  const icons = useEventIcons();
  const comments = useEventComments();
  const commentsOn = (o: Occurrence) => comments.counts.get(commentKey(o.event.id, toDateKey(o.start))) ?? 0;
  const { canEdit, isAdmin, isManager } = usePermissions();

  const days = useMemo(() => monthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const visible = useMemo(
    () => (filter === null ? events.items : events.items.filter((e) => e.member_ids.includes(filter))),
    [events.items, filter]
  );

  // Feiertage, Schulferien und Geburtstage als Zusatz zu den Terminen
  const holidays = useHolidays([...new Set([days[0].getFullYear(), days[days.length - 1].getFullYear(), today.getFullYear()])]);
  const formula1 = useFormula1([...new Set([days[0].getFullYear(), days[days.length - 1].getFullYear()])]);
  const contacts = useResource<Contact>('contacts');
  const vacations = useResource<Vacation>('vacations');
  const loans = useResource<Loan>('loans');
  const lenders = useLenders(loans.items);
  const exams = useResource<SchoolExam>('school-exams');
  const lessons = useResource<SchoolLesson>('school-lessons');
  const [editingExam, setEditingExam] = useState<SchoolExam | null>(null);
  const visibleExams = useMemo(
    () => (filter === null ? exams.items : exams.items.filter((e) => e.member_id === filter)),
    [exams.items, filter]
  );
  const visibleLoans = useMemo(
    () => (filter === null ? loans.items : loans.items.filter((l) => l.member_id === filter)),
    [loans.items, filter]
  );
  const visibleVacations = useMemo(
    () => (filter === null ? vacations.items : vacations.items.filter((v) => !v.member_ids.length || v.member_ids.includes(filter))),
    [vacations.items, filter]
  );
  // Termine, die nur einen eingetragenen Urlaub doppeln („Papa Urlaub“), nicht zusätzlich zeigen
  const withoutVacationCopies = useCallback((list: Occurrence[], day: Date) => {
    const onVacation = vacationsOn(vacations.items, toDateKey(day));
    if (!onVacation.length) return list;
    const firstName = (id: number) => member(id)?.name.split(' ')[0] ?? '';
    const names = family.members.map((m) => m.name.split(' ')[0]);
    return list.filter((o) => !onVacation.some((v) => eventDuplicatesVacation(o.event.title, v, firstName, names)));
  }, [vacations.items, member, family.members]);
  const byDay = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const day of days) map.set(toDateKey(day), withoutVacationCopies(occurrencesInRange(visible, day, addDays(day, 1)), day));
    return map;
  }, [days, visible, withoutVacationCopies]);
  const selectedOccurrences = withoutVacationCopies(occurrencesInRange(visible, selected, addDays(selected, 1)), selected);
  const birthdays = useMemo(
    () => birthdaysInRange(family.members, contacts.items, days[0], days[days.length - 1]),
    [family.members, contacts.items, days]
  );
  const extrasFor = (date: string) => ({
    publicHoliday: holidays.publicHoliday(date),
    holidayEmoji: holidays.publicEmoji(date),
    festivals: holidays.festivals(date),
    school: holidays.schoolHoliday(date),
    birthdays: birthdays.filter((b) => b.date === date).map((b) => b.label),
    vacations: vacationsOn(visibleVacations, date),
    loans: loansDueOn(visibleLoans, date),
    exams: visibleExams.filter((e) => e.date === date),
    race: formula1.raceOn(date),
  });
  // Ferien und Urlaube färben das Feld leicht ein; bei Überschneidung teilt es sich auf
  const marks = (extras: ReturnType<typeof extrasFor>) => [
    ...(extras.school ? [SCHOOL_HOLIDAY_COLOR] : []),
    ...extras.vacations.map((v) => vacationColor(v, member)),
  ];
  const selectedKey = toDateKey(selected);
  const selectedExtras = extrasFor(selectedKey);
  const hasExtras = Boolean(
    selectedExtras.publicHoliday || selectedExtras.festivals.length || selectedExtras.school || selectedExtras.birthdays.length || selectedExtras.vacations.length
    || selectedExtras.loans.length || selectedExtras.exams.length || selectedExtras.race
  );

  const addItems: PlusMenuItem[] = [
    { label: 'Termin', icon: 'calendar', onSelect: () => setEditing('new') },
    { label: 'Urlaub', icon: 'sun', onSelect: () => setEditingVacation('new') },
    { label: 'Ausleihe (Rückgabe)', icon: 'book', onSelect: () => setEditingLoan('new') },
    { label: 'Kalender importieren (.ics)', icon: 'download', onSelect: () => setImporting(true) },
    { label: 'Logos', icon: 'sparkle', onSelect: () => setEditingIcons(true) },
  ];

  // Richtung der letzten Monatsänderung – für die kleine Schiebe-Animation
  const [slide, setSlide] = useState<'next' | 'prev' | null>(null);
  const moveMonth = (delta: number) => {
    setSlide(delta > 0 ? 'next' : 'prev');
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));
  };
  // Wischen im Monatskalender: nach links = nächster Monat, nach rechts = vorheriger
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: ReactTouchEvent) => {
      const t = e.touches[0];
      swipeStart.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd: (e: ReactTouchEvent) => {
      const start = swipeStart.current;
      swipeStart.current = null;
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7) return; // zu kurz oder eher gescrollt
      moveMonth(dx < 0 ? 1 : -1);
    },
  };

  return (
    <div className="page">
      {/* Handy: „+“ oben in der Leiste; größere Bildschirme: neben der Überschrift */}
      <TopbarActions><PlusMenu items={addItems} /></TopbarActions>
      <header className="page-header calendar-header">
        <h1>Kalender</h1>
        <PlusMenu items={addItems} />
      </header>

      <div className="filter-bar" role="group" aria-label="Nach Person filtern">
        <button className={`chip ${filter === null ? 'chip-active' : ''}`} onClick={() => setFilter(null)}>Alle</button>
        {family.members.map((m) => (
          <button
            key={m.id}
            className={`chip ${filter === m.id ? 'chip-active' : ''}`}
            onClick={() => setFilter(filter === m.id ? null : m.id)}
          >
            <span className="dot" style={{ background: m.color }} /> {m.name}
          </button>
        ))}
      </div>

      <div className="calendar-layout">
        <section className="card calendar">
          <div className="calendar-nav">
            <button className="icon-button" onClick={() => moveMonth(-1)} aria-label="Vorheriger Monat"><Icon name="left" /></button>
            <h2>{formatMonth(cursor)}</h2>
            <button className="icon-button" onClick={() => moveMonth(1)} aria-label="Nächster Monat"><Icon name="right" /></button>
            <button
              className="button small"
              onClick={() => {
                setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
                setSelected(today);
              }}
            >
              Heute
            </button>
          </div>
          <div
            key={`${cursor.getFullYear()}-${cursor.getMonth()}`}
            className={`month-grid ${slide ? `slide-${slide}` : ''}`}
            {...swipe}
          >
            {WEEKDAYS_SHORT.map((d) => <div key={d} className="weekday">{d}</div>)}
            {days.map((day) => {
              const occs = byDay.get(toDateKey(day)) ?? [];
              const extras = extrasFor(toDateKey(day));
              const commented = occs.some((o) => sameDay(o.start, day) && commentsOn(o) > 0);
              return (
                <button
                  key={toDateKey(day)}
                  className={[
                    'day',
                    day.getMonth() !== cursor.getMonth() && 'other-month',
                    sameDay(day, today) && 'today',
                    showDay && sameDay(day, selected) && 'selected',
                    extras.publicHoliday && 'public-holiday',
                  ].filter(Boolean).join(' ')}
                  style={{ backgroundImage: markBackground(marks(extras)) }}
                  title={[extras.publicHoliday, ...extras.festivals.map((f) => f.name), extras.school?.name, ...extras.vacations.map((v) => v.title)].filter(Boolean).join(' · ') || undefined}
                  onClick={() => pickDay(day)}
                  onDoubleClick={() => setEditing('new')}
                >
                  <span className="day-number">{day.getDate()}</span>
                  {commented && <span className="day-comment" title="Mit Kommentar" aria-label="Mit Kommentar"><Icon name="chat" size={10} /></span>}
                  <span className="day-events">
                    {extras.publicHoliday && (
                      <span className="day-event holiday-pill"><span className="loan-emoji" aria-hidden>{extras.holidayEmoji}</span><span className="day-event-title">{extras.publicHoliday}</span></span>
                    )}
                    {extras.festivals.map((f) => (
                      <span key={f.name} className={`day-event festival-pill ${f.group}`} title={f.name}>
                        <span className="loan-emoji" aria-hidden>{f.emoji}</span><span className="day-event-title">{f.name}</span>
                      </span>
                    ))}
                    {extras.birthdays.map((b) => (
                      <span key={b} className="day-event birthday-pill" title={b}><span className="loan-emoji" aria-hidden>🎂</span><span className="day-event-title">{b.replace(/^🎂 /, '')}</span></span>
                    ))}
                    {extras.race && (
                      <span className="day-event f1-pill" title={raceLabel(extras.race)}>
                        <span className="loan-emoji" aria-hidden>🏁</span><span className="day-event-title">{extras.race.name}</span>
                      </span>
                    )}
                    {extras.exams.map((e) => (
                      <span key={`x${e.id}`} className="day-event loan-pill" title={`${EXAM_KINDS[e.kind].label}: ${e.subject}`}>
                        <span className="loan-emoji" aria-hidden>{EXAM_KINDS[e.kind].emoji}</span><span className="day-event-title">{e.subject}</span>
                      </span>
                    ))}
                    {extras.loans.map((l) => (
                      <span key={`l${l.id}`} className="day-event loan-pill" title={`Rückgabe: ${l.title}`}>
                        <span className="loan-emoji" aria-hidden>📚</span><span className="day-event-title">{l.title}</span>
                      </span>
                    ))}
                    {occs.slice(0, 3).map((o, i) => {
                      const logos = icons.iconsFor(o.event.title);
                      return (
                        <span key={i} className={`day-event ${logos.length ? 'has-logo' : ''} ${isCancelled(o.event, o) ? 'cancelled' : ''}`} style={{ background: eventColor(o.event, member) }}>
                          {logos.map((src, j) => <img key={j} src={src} alt="" className="day-logo" />)}
                          <span className="day-event-title">{o.event.title}</span>
                        </span>
                      );
                    })}
                    {occs.length > 3 && <span className="more">+{occs.length - 3}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {showDay && (
          <section className="card agenda" ref={agendaRef}>
            <h2>{formatDay(selected)}</h2>
            {hasExtras && (
              <ul className="day-extras">
                {selectedExtras.publicHoliday && <li>{selectedExtras.holidayEmoji} {selectedExtras.publicHoliday} <span className="muted">· Feiertag</span></li>}
                {selectedExtras.festivals.map((f) => <li key={f.name}>{f.emoji} {f.name}</li>)}
                {selectedExtras.school && <li>🏖️ {selectedExtras.school.name} <span className="muted">· bis {formatShortDay(parseLocal(selectedExtras.school.end))}</span></li>}
                {selectedExtras.vacations.map((v) => (
                  <li key={`v${v.id}`}>
                    <button type="button" className="vacation-line" onClick={() => setEditingVacation(v)}>
                      <span className="dot" style={{ background: vacationColor(v, member) }} /> ✈️ {v.title}
                      <span className="muted">
                        · bis {formatShortDay(parseLocal(v.end_date))}
                        {v.member_ids.length > 0 && ` · ${v.member_ids.map((id) => member(id)?.name).filter(Boolean).join(', ')}`}
                      </span>
                    </button>
                  </li>
                ))}
                {selectedExtras.birthdays.map((b) => <li key={b}>{b.replace('🎂 ', '🎂 Geburtstag: ')}</li>)}
                {selectedExtras.race && (
                  <li>
                    🏁 Formel 1: {raceLabel(selectedExtras.race)}
                    <span className="muted">
                      {' · '}{selectedExtras.race.locality || selectedExtras.race.circuit}
                      {selectedExtras.race.sprint && ' · Sprint-Wochenende'}
                      {selectedExtras.race.qualifying?.time && ` · Qualifying ${formatShortDay(parseLocal(selectedExtras.race.qualifying.date))} ${selectedExtras.race.qualifying.time} Uhr`}
                    </span>
                  </li>
                )}
                {selectedExtras.exams.map((e) => (
                  <li key={`x${e.id}`}>
                    <button type="button" className="vacation-line" onClick={() => setEditingExam(e)}>
                      {EXAM_KINDS[e.kind].emoji} {EXAM_KINDS[e.kind].label}: {e.subject}
                      <span className="muted"> · {member(e.member_id)?.name.split(' ')[0]}{e.topic && ` · ${e.topic}`}{e.grade && ` · Note ${e.grade}`}</span>
                    </button>
                  </li>
                ))}
                {selectedExtras.loans.map((l) => (
                  <li key={`l${l.id}`}>
                    <button type="button" className="vacation-line" onClick={() => setEditingLoan(l)}>
                      📚 Rückgabe: {l.title}
                      <span className="muted"> {[l.member_id ? member(l.member_id)?.name.split(' ')[0] : '', l.lender].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!holidays.state && isAdmin && (
              <p className="hint"><Link to="/einstellungen">Bundesland wählen</Link>, dann erscheinen Ferien und Feiertage.</p>
            )}
            {selectedOccurrences.length === 0 ? (
              hasExtras ? <p className="muted">Keine Termine.</p> :
              <EmptyState icon="calendar" title="Keine Termine">Doppelklick auf einen Tag oder „Termin“ zum Anlegen.</EmptyState>
            ) : (
              <div className="stack">
                {selectedOccurrences.map((o, i) => (
                  <OccurrenceRow key={`${o.event.id}-${i}`} occ={o} icons={icons.iconsFor(o.event.title)} comments={commentsOn(o)} onClick={() => setEditing({ event: o.event, occurrence: o })} />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {editingExam && (
        <ExamDialog exam={editingExam} memberId={editingExam.member_id} lessons={lessons.items} exams={exams.items} res={exams}
          onClose={() => setEditingExam(null)} />
      )}
      {editingLoan && (
        <LoanForm
          loan={editingLoan === 'new' ? undefined : editingLoan}
          lenders={lenders}
          onSave={(data) => (editingLoan === 'new' ? loans.create(data) : loans.update(editingLoan.id, data))}
          onDelete={editingLoan === 'new' ? undefined : () => loans.remove(editingLoan.id)}
          onClose={() => setEditingLoan(null)}
        />
      )}
      {editingIcons && (
        <EventIconsDialog
          icons={icons.items}
          canEdit={isManager}
          onCreate={icons.create}
          onUpdate={icons.update}
          onDelete={icons.remove}
          onClose={() => setEditingIcons(false)}
        />
      )}

      {importing && <CalendarImport events={events.items} onDone={() => void events.reload()} onClose={() => setImporting(false)} />}

      {editingVacation && (
        <VacationForm
          vacation={editingVacation === 'new' ? undefined : editingVacation}
          defaultDay={selected}
          onClose={() => setEditingVacation(null)}
          readOnly={editingVacation !== 'new' && !canEdit(editingVacation)}
          onSave={(data) => (editingVacation === 'new' ? vacations.create(data) : vacations.update(editingVacation.id, data))}
          onDelete={editingVacation === 'new' ? undefined : () => vacations.remove(editingVacation.id)}
        />
      )}

      {editing && (
        <EventForm
          event={editing === 'new' ? undefined : editing.event}
          occurrence={editing === 'new' ? undefined : editing.occurrence}
          defaultDay={selected}
          onClose={() => setEditing(null)}
          readOnly={editing !== 'new' && (!canEdit(editing.event) || Boolean(editing.event.feed_id))}
          onSave={async (data, scope) => {
            if (editing === 'new') return saveEvent(events, data);
            const { event, occurrence } = editing;
            const saved = await saveEvent(events, data, event, occurrence, scope);
            // Nur dieser Tag einer Serie → eigener Termin: der Chat dieses Tages zieht mit um
            if (scope === 'one' && event.recurrence !== 'none' && occurrence) {
              await comments.move(event.id, toDateKey(occurrence.start), (saved as CalendarEvent).id, data.start!.slice(0, 10));
            }
          }}
          onDelete={editing === 'new' ? undefined : (scope) => deleteEvent(events, editing.event, editing.occurrence, scope)}
          onCancel={editing === 'new' ? undefined : (scope, cancelled) => cancelEvent(events, editing.event, editing.occurrence, scope, cancelled)}
        />
      )}
    </div>
  );
}


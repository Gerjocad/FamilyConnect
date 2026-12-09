import { Fragment, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { WeatherCard } from '../components/WeatherCard';
import { NavCard } from '../components/NavCard';
import { WhereCard } from '../components/WhereCard';
import { LocateCard } from '../components/LocateCard';
import { PlanPollDialog } from '../components/PlanPollDialog';
import { addDays, formatDay, occurrencesInRange, parseLocal, sameDay, startOfDay, toDateKey } from '../dates';
import { usePermissions } from '../permissions';
import { useFamily } from '../session';
import { habitStatus, nfcOnlyFor, statusLabel } from '../habitStatus';
import type { CalendarEvent, Contact, Habit, Loan, Meal, Post, Task, Vacation } from '../types';
import { eventDuplicatesVacation, vacationsOn } from '../vacations';
import { daysUntil, dueLabel } from '../loans';
import { useCheckins } from '../useCheckins';
import { useResource } from '../useResource';
import { PostCard, usePolls } from './BoardPage';
import { usePostExtras } from '../postExtras';
import { untilLabel, upcomingBirthdays } from '../birthdays';
import { useHolidays } from '../holidays';
import { raceLabel, useFormula1 } from '../formula1';
import { allOccurrences, useChores } from '../chores';
import { WARNING_LABELS, formatNumber, useClimate } from '../climate';
import { OccurrenceRow as ChoreRow } from './ChoresPage';
import { useComplaints } from './ComplaintsPage';
import { useRequests } from './RequestsPage';
import { OccurrenceRow } from './CalendarPage';
import { useEventIcons } from '../eventIcons';
import { commentKey, useEventComments } from '../eventComments';
import { TaskRow, useTaskToggle } from './TasksPage';
import { type CardId, visibleCards } from '../dashboardCards';
import { SmartCard } from '../components/SmartCard';
import { BudgetDashCard } from '../components/BudgetDashCard';
import { SchoolDashCard } from '../components/SchoolDashCard';
import { DashboardEditor } from '../components/DashboardEditor';

/** Ganze Karte antippbar; Häkchen und Abhak-Knöpfe darin funktionieren weiter für sich */
const More = () => (
  <span className="nav-card-chevron" aria-hidden="true">
    <Icon name="right" size={18} />
  </span>
);

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Guten Morgen';
  if (h < 18) return 'Hallo';
  return 'Guten Abend';
}

const SLOT_LABEL = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend' } as const;

export function DashboardPage() {
  const today = startOfDay(new Date());
  const { user, family, member } = useFamily();
  const navigate = useNavigate();
  const events = useResource<CalendarEvent>('events');
  const vacations = useResource<Vacation>('vacations');
  const icons = useEventIcons();
  const comments = useEventComments();
  const tasks = useResource<Task>('tasks');
  const posts = useResource<Post>('posts');
  const meals = useResource<Meal>('meals');
  const { toggle, toast } = useTaskToggle(tasks);
  const habits = useResource<Habit>('habits');
  const checkins = useCheckins();
  const { isChild } = usePermissions();
  const complaints = useComplaints();
  const requests = useRequests();
  const chores = useChores();
  const polls = usePolls();
  const postExtras = usePostExtras();
  const climate = useClimate();
  const contacts = useResource<Contact>('contacts');
  const loans = useResource<Loan>('loans');
  // Rückgaben, die heute/morgen fällig oder überfällig sind
  const loansDue = loans.items.filter((l) => !l.returned && daysUntil(l, today) <= 1).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const holidays = useHolidays([today.getFullYear(), today.getFullYear() + 1]);
  const formula1 = useFormula1([today.getFullYear(), today.getFullYear() + 1]);
  const todayKey = toDateKey(today);
  // Formel 1: Rennen heute oder in den nächsten Tagen
  const raceLine = (() => {
    const race = formula1.nextRace(todayKey);
    if (!race) return null;
    const days = Math.round((parseLocal(race.date).getTime() - today.getTime()) / 86_400_000);
    if (days > 6) return null;
    const when = days === 0 ? 'Heute' : days === 1 ? 'Morgen' : parseLocal(race.date).toLocaleDateString('de-DE', { weekday: 'long' });
    return `🏁 ${when}: ${raceLabel(race)}`;
  })();
  const holidayLine = (() => {
    const pub = holidays.publicHoliday(todayKey);
    if (pub) return `🎉 Heute ist ${pub}`;
    const school = holidays.schoolHoliday(todayKey);
    if (school) {
      const left = Math.round((parseLocal(school.end).getTime() - today.getTime()) / 86_400_000);
      return `🏖️ ${school.name} – ${left === 0 ? 'letzter Tag' : `noch ${left} ${left === 1 ? 'Tag' : 'Tage'}`}`;
    }
    const next = holidays.nextSchoolHoliday(todayKey);
    if (!next) return null;
    const days = Math.round((parseLocal(next.start).getTime() - today.getTime()) / 86_400_000);
    return days <= 30 ? `🏖️ ${next.name} in ${days} ${days === 1 ? 'Tag' : 'Tagen'}` : null;
  })();
  const birthdaysSoon = upcomingBirthdays(family.members, contacts.items).filter((b) => b.daysUntil <= 14).slice(0, 4);
  const openComplaints = complaints.items.filter((c) => c.recipient_id === user.id && c.status === 'open');
  // Eigene Gewohnheiten, die heute dran sind oder heute erledigt wurden
  const myHabits = habits.items
    .filter((h) => h.member_ids.length === 0 || h.member_ids.includes(user.id))
    .map((h) => ({ habit: h, status: habitStatus(h, user.id, checkins.items) }))
    .filter(({ status }) => status.doneToday || status.dueIn <= 0);

  const choresSoon = allOccurrences(chores.chores.items, toDateKey(today), toDateKey(addDays(today, 1)), chores.days);
  const upcoming = occurrencesInRange(events.items, today, addDays(today, 7));
  const myTasks = tasks.items.filter((t) => !t.done && (t.assignee_id === user.id || t.assignee_id === null)).slice(0, 6);
  const todaysMeals = meals.items.filter((m) => m.date === toDateKey(today));
  // Familien-Umfragen (Essen/Ausflug): offene und die seit gestern entschiedenen
  const [startingPoll, setStartingPoll] = useState(false);
  const [editing, setEditing] = useState(false);
  const planPolls = polls.polls
    .filter((p) => p.plan && (!p.plan.closed_at || Date.now() - new Date(`${p.plan.closed_at.replace(' ', 'T')}Z`).getTime() < 86_400_000))
    .map((poll) => ({ poll, post: posts.items.find((p) => p.id === poll.post_id) }))
    .filter((x) => x.post)
    .sort((a, b) => Number(Boolean(a.poll.plan!.closed_at)) - Number(Boolean(b.poll.plan!.closed_at)) || b.poll.post_id - a.poll.post_id);
  // Pinnwand-Karte: ohne die Umfragen, die schon oben stehen
  const latestPosts = [...posts.items].filter((p) => !planPolls.some((x) => x.poll.post_id === p.id)).sort((a, b) => b.id - a.id).slice(0, 3);

  // Termine nach Tag gruppieren – Tage der Reihe nach, im Tag erst Ganztägiges, dann nach Uhrzeit.
  // Termine, die nur einen eingetragenen Urlaub doppeln („Papa Urlaub“), fallen weg.
  const firstName = (id: number) => member(id)?.name.split(' ')[0] ?? '';
  const names = family.members.map((m) => m.name.split(' ')[0]);
  const groups: { day: Date; items: typeof upcoming }[] = [];
  for (const occ of upcoming) {
    const day = occ.start < today ? today : startOfDay(occ.start);
    if (vacationsOn(vacations.items, toDateKey(day)).some((v) => eventDuplicatesVacation(occ.event.title, v, firstName, names))) continue;
    const group = groups.find((g) => sameDay(g.day, day));
    if (group) group.items.push(occ);
    else groups.push({ day, items: [occ] });
  }
  groups.sort((a, b) => a.day.getTime() - b.day.getTime());
  for (const g of groups) g.items.sort((a, b) => Number(b.event.all_day) - Number(a.event.all_day) || a.start.getTime() - b.start.getTime());

  // Karten der Übersicht – Reihenfolge und Sichtbarkeit stellt jeder selbst ein (siehe dashboardCards.ts)
  const cards: Record<CardId, ReactNode> = {
    weather: (
      <>
    <WeatherCard events={events.items} />
      </>
    ),
    locate: (
      <>
    <LocateCard />
      </>
    ),
    where: (
      <>
    <WhereCard />
      </>
    ),
    calendar: (
      <>
    <NavCard to="/kalender" className="span-2">
      <header className="section-header">
        <h2><Icon name="calendar" size={18} /> Die nächsten 7 Tage</h2>
        <span className="spacer" />
        <More />
      </header>
      {groups.length === 0 ? (
        <EmptyState icon="calendar" title="Keine Termine in dieser Woche" />
      ) : (
        groups.map((g) => (
          <div key={toDateKey(g.day)} className="agenda-group">
            <h3>{sameDay(g.day, today) ? 'Heute' : formatDay(g.day)}</h3>
            <div className="stack">
              {g.items.map((o, i) => <OccurrenceRow key={`${o.event.id}-${i}`} occ={o} icons={icons.iconsFor(o.event.title)} comments={comments.counts.get(commentKey(o.event.id, toDateKey(o.start))) ?? 0} onClick={() => navigate(`/kalender?tag=${toDateKey(o.start)}&termin=${o.event.id}`)} />)}
            </div>
          </div>
        ))
      )}
    </NavCard>
      </>
    ),
    polls: (
      <>
    <section className="card span-2 plan-polls">
      <header className="section-header">
        <h2>🗳️ Familien-Umfrage</h2>
        <span className="spacer" />
        <button type="button" className="button small primary" onClick={() => setStartingPoll(true)}>Umfrage starten</button>
      </header>
      {planPolls.length === 0 ? (
        <p className="muted">Was essen wir am Samstag? Wohin geht der Ausflug? Alle stimmen ab, und das Ergebnis kommt direkt in den Essensplan oder in den Kalender.</p>
      ) : (
        planPolls.map(({ poll, post }) => (
          <PostCard key={poll.post_id} post={post!} poll={poll} extras={postExtras} compact
            onVote={(optionId) => void polls.vote(poll, optionId)}
            onClosePoll={(optionId) => polls.close(poll, optionId)} />
        ))
      )}
    </section>
      </>
    ),
    tasks: (
      <>
    <NavCard to="/aufgaben">
      <header className="section-header">
        <h2><Icon name="task" size={18} /> Für dich zu tun</h2>
        <span className="spacer" />
        <More />
      </header>
      {myTasks.length === 0 ? (
        <EmptyState icon="check" title="Nichts offen" />
      ) : (
        <ul className="check-list">
          {myTasks.map((t) => <TaskRow key={t.id} task={t} onToggle={() => void toggle(t)} />)}
        </ul>
      )}
    </NavCard>
      </>
    ),
    habits: (
      <>
    {myHabits.length > 0 && (
      <NavCard to="/gewohnheiten">
        <header className="section-header">
          <h2><Icon name="habit" size={18} /> Gewohnheiten</h2>
          <span className="spacer" />
          <More />
        </header>
        <ul className="check-list">
          {myHabits.map(({ habit, status }) => (
            <li key={habit.id} className={`check-row ${status.doneToday ? 'done' : ''}`}>
              <span className="habit-emoji small">{habit.emoji || '✔️'}</span>
              <span className="task-main">
                <span className="check-text">{habit.title}</span>
                <small className={status.doneToday ? 'muted' : 'overdue'}>{statusLabel(status)}</small>
              </span>
              {nfcOnlyFor(habit, isChild) ? (
                <span className={`check-button ${status.doneToday ? 'done' : 'nfc-only'}`} title="Mit dem NFC-Aufkleber abhaken" aria-label={`${habit.title}: mit dem NFC-Aufkleber abhaken`}>
                  <Icon name={status.doneToday ? 'check' : 'nfc'} size={20} />
                </span>
              ) : (
                <button
                  className={`check-button ${status.doneToday ? 'done' : ''}`}
                  onClick={() => void checkins.toggle(habit.id, user.id, toDateKey(today), status.doneToday)}
                  aria-label={`${habit.title} ${status.doneToday ? 'zurücknehmen' : 'erledigt'}`}
                >
                  <Icon name="check" size={20} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </NavCard>
    )}
      </>
    ),
    climate: (
      <>
    {climate.sensors.length > 0 && (
      <section className="card climate-card">
        <header className="section-header">
          <h2><Icon name="thermometer" size={18} /> Raumklima</h2>
        </header>
        <ul className="climate-list">
          {climate.sensors.map((s) => (
            <li key={s.device_id} className={`climate-row ${s.warnings.length ? 'warn' : ''}`}>
              <span className="climate-label">
                <strong>{s.label || 'Thermometer'}</strong>
                {s.error ? <small className="error">{s.error}</small> : s.warnings.length > 0 && (
                  <small className="climate-warning">{s.warnings.map((w) => WARNING_LABELS[w]).join(' · ')}</small>
                )}
              </span>
              {s.temperature !== null && <span className={`climate-value ${s.warnings.some((w) => w.endsWith('temp')) ? 'bad' : ''}`}>{formatNumber(s.temperature)} °C</span>}
              {s.humidity !== null && <span className={`climate-value humidity ${s.warnings.some((w) => w.endsWith('humidity')) ? 'bad' : ''}`}>💧 {formatNumber(s.humidity)} %</span>}
            </li>
          ))}
        </ul>
      </section>
    )}
      </>
    ),
    birthdays: (
      <>
    {birthdaysSoon.length > 0 && (
      <NavCard to="/geburtstage" className="birthday-alert">
        <header className="section-header">
          <h2><Icon name="cake" size={18} /> Geburtstage</h2>
          <span className="spacer" />
          <More />
        </header>
        <ul className="plain-list">
          {birthdaysSoon.map((b) => (
            <li key={b.key} className="birthday-line">
              <strong>{b.name.split(' ')[0]}</strong> wird {b.age}
              <span className={`birthday-until ${b.daysUntil <= 7 ? 'soon' : ''}`}>{untilLabel(b.daysUntil)}</span>
            </li>
          ))}
        </ul>
      </NavCard>
    )}
      </>
    ),
    chores: (
      <>
    {choresSoon.length > 0 && (
      <NavCard to="/dienste">
        <header className="section-header">
          <h2><Icon name="chore" size={18} /> Dienste heute & morgen</h2>
          <span className="spacer" />
          <More />
        </header>
        <ul className="chore-list">
          {choresSoon.map((o) => (
            <ChoreRow key={`${o.chore.id}-${o.date}`} occ={o} showTitle onDone={(d) => void chores.setDone(o, d)} />
          ))}
        </ul>
      </NavCard>
    )}
      </>
    ),
    meals: (
      <>
    <NavCard to="/essen">
      <header className="section-header">
        <h2><Icon name="meal" size={18} /> Heute auf dem Tisch</h2>
        <span className="spacer" />
        <More />
      </header>
      {todaysMeals.length === 0 ? (
        <EmptyState icon="meal" title="Noch nichts geplant" />
      ) : (
        <ul className="plain-list">
          {(['breakfast', 'lunch', 'dinner'] as const).map((slot) => {
            const meal = todaysMeals.find((m) => m.slot === slot);
            return meal && <li key={slot}><small className="muted">{SLOT_LABEL[slot]}</small> {meal.title}</li>;
          })}
        </ul>
      )}
    </NavCard>
      </>
    ),
    posts: (
      <>
    <NavCard to="/pinnwand" className="span-2">
      <header className="section-header">
        <h2><Icon name="chat" size={18} /> Pinnwand</h2>
        <span className="spacer" />
        <More />
      </header>
      {latestPosts.length === 0 ? (
        <EmptyState icon="chat" title="Noch keine Beiträge" />
      ) : (
        latestPosts.map((p) => (
          <PostCard key={p.id} post={p} poll={polls.forPost(p.id)} extras={postExtras} compact onVote={(optionId) => {
            const poll = polls.forPost(p.id);
            if (poll) void polls.vote(poll, optionId);
          }} onClosePoll={(optionId) => polls.close(polls.forPost(p.id)!, optionId)} />
        ))
      )}
    </NavCard>
      </>
    ),
    smart: <SmartCard />,
    budget: <BudgetDashCard />,
    school: <SchoolDashCard />,
  };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{greeting()}, {user.name.split(' ')[0]}!</h1>
          <p className="muted">{formatDay(today)} · {family.name}</p>
          {holidayLine && <p className="holiday-line">{holidayLine}</p>}
          {raceLine && <p className="holiday-line">{raceLine}</p>}
          {loansDue.map((l) => (
            <p key={l.id} className={`holiday-line loan-line ${daysUntil(l, today) < 0 ? 'overdue' : ''}`}>
              <Link to="/ausgeliehen">📚 {l.title}: {dueLabel(daysUntil(l, today))}{l.member_id && l.member_id !== user.id ? ` (${member(l.member_id)?.name.split(' ')[0] ?? ''})` : ''}</Link>
            </p>
          ))}
        </div>
        <button type="button" className="button small dash-edit-button" onClick={() => setEditing(true)}>
          <Icon name="edit" size={16} /> Anpassen
        </button>
      </header>
      {editing && <DashboardEditor onClose={() => setEditing(false)} />}

      <div className="dashboard">
        {requests.needsMe.length > 0 && (
          <NavCard to="/anfragen" className="span-2 request-alert">
            <header className="section-header">
              <h2><Icon name="request" size={18} /> {requests.needsMe.length === 1 ? 'Eine Anfrage wartet' : `${requests.needsMe.length} Anfragen warten`} auf dich</h2>
              <span className="spacer" />
              <More />
            </header>
            <p className="muted">{requests.needsMe[0].title}</p>
          </NavCard>
        )}
        {openComplaints.length > 0 && (
          <NavCard to="/beschwerden" className="span-2 complaint-alert">
            <header className="section-header">
              <h2><Icon name="complaint" size={18} /> {openComplaints.length === 1 ? 'Eine Beschwerde' : `${openComplaints.length} Beschwerden`} an dich</h2>
              <span className="spacer" />
              <More />
            </header>
            <p className="muted">{openComplaints[0].text}</p>
          </NavCard>
        )}
        {visibleCards(user.dashboard).map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}
        {startingPoll && (
          <PlanPollDialog
            onClose={() => setStartingPoll(false)}
            onCreate={async (text, options, plan) => {
              await polls.create(text, options, plan);
              await posts.reload();
            }}
          />
        )}
      </div>
      {toast}
    </div>
  );
}

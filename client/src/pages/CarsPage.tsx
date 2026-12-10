import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { useAsync } from '../components/useAsync';
import { MAKE_LABEL, formatKm, kbaDetails, kbaModelName, useCars, type Car, type CarLogEntry, type CarMake, type CarTask, type KbaType } from '../cars';
import { toDateKey } from '../dates';
import { MONTH_NAMES, euro, parseEuro } from '../finance';

type Cars = ReturnType<typeof useCars>;

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
const fromKey = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
const formatDate = (key: string) => dateFmt.format(fromKey(key));
const formatMonth = (key: string) => monthFmt.format(fromKey(key));
const parseKm = (text: string) => {
  const t = text.replace(/[.\s]|km/gi, '');
  return /^\d+$/.test(t) ? Number(t) : null;
};
const LEVEL_ORDER = { overdue: 0, soon: 1, unknown: 2, ok: 3 } as const;

/** z. B. „bei 81.500 km · noch 500 km“ / „im April 2027“ */
function statusLines(task: CarTask): { main: string; sub: string } {
  const s = task.status;
  if (!s) return { main: '', sub: '' };
  if (s.level === 'unknown') {
    return {
      main: task.every_months && !task.every_km && !task.months ? 'Nächster Termin unbekannt' : 'Wann zuletzt gemacht?',
      sub: task.title.startsWith('TÜV') ? 'Monat von der Plakette eintragen (✏️) oder letzten TÜV als erledigt eintragen' : 'Einmal eintragen, dann rechne ich weiter',
    };
  }
  const parts: string[] = [];
  if (s.due_km != null && s.km_left != null) {
    parts.push(s.km_left <= 0 ? `${formatKm(-s.km_left)} drüber` : `noch ${formatKm(s.km_left)}`);
  }
  const days = s.when ? Math.round((fromKey(s.when).getTime() - fromKey(toDateKey(new Date())).getTime()) / 86_400_000) : null;
  let main: string;
  if (s.level === 'overdue') main = 'Überfällig';
  else if (s.when && s.when === s.due_date) main = days != null && days <= 45 ? `Bis ${formatDate(s.when)}` : `Im ${formatMonth(s.when)}`;
  else if (s.when) main = `Ca. ${formatMonth(s.when)}`;
  else main = s.due_km != null ? `Bei ${formatKm(s.due_km)}` : '';
  if (s.due_km != null && !main.includes('km')) parts.unshift(`bei ${formatKm(s.due_km)}`);
  if (s.level === 'overdue' && s.due_date && s.due_date < toDateKey(new Date())) parts.push(`seit ${formatDate(s.due_date)}`);
  if (s.last?.base === 'never') parts.push('noch nie gemacht');
  else if (s.last?.base === 'from') parts.push(`gerechnet ab ${formatDate(s.last.date)}${s.last.km != null ? ` (${formatKm(s.last.km)})` : ''}`);
  else if (s.last) parts.push(`zuletzt ${formatDate(s.last.date)}${s.last.km != null ? ` bei ${formatKm(s.last.km)}` : ''}`);
  return { main, sub: parts.join(' · ') };
}

/** „alle 40.000 km oder 4 Jahre“ */
function intervalText(task: CarTask) {
  const parts: string[] = [];
  if (task.every_km) parts.push(`alle ${formatKm(task.every_km)}`);
  if (task.every_months) parts.push(task.every_months % 12 === 0 ? `${task.every_months === 12 ? 'jedes Jahr' : `alle ${task.every_months / 12} Jahre`}` : `alle ${task.every_months} Monate`);
  if (task.months) parts.push(`jedes Jahr im ${task.months.split(',').map((m) => MONTH_NAMES[Number(m) - 1]).join(' und ')}`);
  return parts.join(' oder ') || 'fester Termin';
}

/** dringendster Punkt für die Übersicht */
function nextTask(car: Car) {
  return [...car.tasks].filter((t) => t.status && t.status.level !== 'unknown')
    .sort((a, b) => LEVEL_ORDER[a.status!.level] - LEVEL_ORDER[b.status!.level] || (a.status!.when ?? '9').localeCompare(b.status!.when ?? '9'))[0];
}

export function CarsPage() {
  const cars = useCars();
  const { id } = useParams();
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  if (cars.error && !cars.cars) return <p className="error">{cars.error}</p>;
  if (!cars.cars) return <p className="muted">Lädt …</p>;
  if (id) {
    const car = cars.cars.find((c) => c.id === Number(id));
    if (!car) return <EmptyState icon="car" title="Auto nicht gefunden"><Link to="/autos">Zurück zu den Autos</Link></EmptyState>;
    return <CarDetail car={car} cars={cars} />;
  }

  return (
    <section className="page">
      <header className="page-header">
        <h1>Autos</h1>
        <button className="button primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Auto</button>
      </header>
      {cars.cars.length === 0 ? (
        <EmptyState icon="car" title="Noch kein Auto">
          Lege eure Autos an. Danach einmal den Kilometerstand eintragen – dann erinnert die App an Inspektion, TÜV, Reifenwechsel & Co.
        </EmptyState>
      ) : (
        <ul className="car-list">
          {cars.cars.map((car) => {
            const next = nextTask(car);
            const urgent = car.tasks.filter((t) => t.status && (t.status.level === 'overdue' || t.status.level === 'soon')).length;
            return (
              <li key={car.id}>
                <Link to={`/autos/${car.id}`} className={`card car-card ${next?.status?.level ?? ''}`}>
                  <span className="car-icon" aria-hidden>🚗</span>
                  <span className="car-main">
                    <strong>{car.name}</strong>
                    <small className="muted">{[MAKE_LABEL[car.make] !== 'Andere Marke' && MAKE_LABEL[car.make], car.model, car.plate].filter(Boolean).join(' · ')}</small>
                    {car.km == null ? (
                      <span className="car-hint">👉 Kilometerstand eintragen</span>
                    ) : (
                      <small>
                        {formatKm(car.km)}
                        {next && <> · {next.emoji} {next.title}: {statusLines(next).main}</>}
                      </small>
                    )}
                  </span>
                  {urgent > 0 && <span className={`badge car-badge ${next?.status?.level}`}>{urgent}</span>}
                  <Icon name="right" size={18} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <CarForm lookup={cars.lookup} onClose={() => setAdding(false)} onSave={async (data) => {
          const car = await cars.addCar(data);
          navigate(`/autos/${car.id}`);
        }} />
      )}
    </section>
  );
}

function CarDetail({ car, cars }: { car: Car; cars: Cars }) {
  const navigate = useNavigate();
  const [editCar, setEditCar] = useState(false);
  const [mileage, setMileage] = useState(false);
  const [done, setDone] = useState<CarTask | 'free' | null>(null);
  const [editTask, setEditTask] = useState<CarTask | 'new' | null>(null);
  const tasks = [...car.tasks].sort((a, b) => !a.status || !b.status ? 0
    : LEVEL_ORDER[a.status.level] - LEVEL_ORDER[b.status.level] || (a.status.when ?? '9').localeCompare(b.status.when ?? '9'));
  const known = tasks.filter((t) => t.status?.level !== 'unknown');
  const unknown = tasks.filter((t) => t.status?.level === 'unknown');

  return (
    <section className="page">
      <header className="page-header">
        <Link to="/autos" className="link-button"><Icon name="left" size={18} /> Autos</Link>
        <button className="icon-button subtle" aria-label="Auto bearbeiten" onClick={() => setEditCar(true)}><Icon name="edit" size={18} /></button>
      </header>
      <div className="card car-head">
        <span className="car-icon" aria-hidden>🚗</span>
        <div className="car-main">
          <h1>{car.name}</h1>
          <small className="muted">
            {[MAKE_LABEL[car.make], car.model, car.plate, car.first_registration && `EZ ${formatMonth(car.first_registration)}`].filter(Boolean).join(' · ')}
          </small>
        </div>
      </div>

      <div className={`card car-km ${car.km == null ? 'first' : ''}`}>
        {car.km == null ? (
          <>
            <strong>Wie viele Kilometer hat der {car.name}?</strong>
            <p className="muted">Trag einmal den Kilometerstand ein – erst dann rechne ich aus, was wann ansteht.</p>
            <MileageForm car={car} cars={cars} />
          </>
        ) : (
          <>
            <div className="car-km-row">
              <div>
                <span className="car-km-value">{formatKm(car.km)}</span>
                <small className="muted">
                  Stand {formatDate(car.km_date!)} · {car.km_estimated ? 'geschätzt' : 'ihr fahrt etwa'} {formatKm(Math.round(car.km_per_year / 500) * 500)} im Jahr
                </small>
              </div>
              {!mileage && <button className="button small" onClick={() => setMileage(true)}>Neuer Stand</button>}
            </div>
            {mileage && <MileageForm car={car} cars={cars} onDone={() => setMileage(false)} />}
          </>
        )}
      </div>

      {car.km != null && (
        <>
          <h2 className="section-title">Was ansteht</h2>
          <ul className="car-tasks">
            {known.map((task) => {
              const { main, sub } = statusLines(task);
              const level = task.status?.level ?? 'unknown';
              return (
                <li key={task.id} className={`card car-task ${level}`}>
                  <span className="car-task-emoji" aria-hidden>{task.emoji}</span>
                  <div className="car-main">
                    <strong>{task.title}</strong>
                    <span className={`car-status ${level}`}>{main}</span>
                    {sub && <small className="muted">{sub}</small>}
                  </div>
                  <div className="car-task-actions">
                    <button className="icon-button subtle" aria-label={`${task.title} bearbeiten`} onClick={() => setEditTask(task)}><Icon name="edit" size={18} /></button>
                    <button className="button small" onClick={() => setDone(task)}><Icon name="check" size={16} /> Erledigt</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {unknown.length > 0 && (
            <>
              <h2 className="section-title">Noch offen: wann zuletzt gemacht?</h2>
              <p className="muted car-open-hint">Einmal antippen und eintragen – oder „noch nie“ bzw. „weiß nicht“ wählen. Danach rechnet die App mit.</p>
              <ul className="car-open">
                {unknown.map((task) => (
                  <li key={task.id}>
                    <button className="car-open-item" onClick={() => setDone(task)}>
                      <span aria-hidden>{task.emoji}</span>
                      <span className="car-main">
                        <span>{task.title}</span>
                        <small className="muted">{intervalText(task)}</small>
                      </span>
                      <Icon name="right" size={16} />
                    </button>
                    <button className="icon-button subtle" aria-label={`${task.title} bearbeiten`} onClick={() => setEditTask(task)}><Icon name="edit" size={16} /></button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {car.missing_defaults.length > 0 && (
            <button className="link-button" onClick={() => confirm(`Empfohlene Punkte ergänzen?\n\n${car.missing_defaults.join('\n')}`) && void cars.addDefaults(car.id)}>
              ＋ Empfohlene Punkte ergänzen ({car.missing_defaults.length})
            </button>
          )}
          <button className="link-button" onClick={() => setEditTask('new')}>＋ Eigenen Punkt hinzufügen</button>
        </>
      )}

      <h2 className="section-title">Serviceheft</h2>
      <ServiceLog car={car} cars={cars} />
      <button className="link-button" onClick={() => setDone('free')}>＋ Etwas anderes eintragen (Reparatur, Ölstand …)</button>

      {editCar && (
        <CarForm car={car} lookup={cars.lookup} onClose={() => setEditCar(false)} onSave={(data) => cars.updateCar(car.id, data)}
          onDelete={async () => { await cars.removeCar(car.id); navigate('/autos'); }} />
      )}
      {done && <DoneForm car={car} task={done === 'free' ? null : done} cars={cars} onClose={() => setDone(null)} />}
      {editTask && (
        <TaskForm task={editTask === 'new' ? null : editTask} onClose={() => setEditTask(null)}
          onSave={(data) => cars.saveTask(car.id, data, editTask === 'new' ? undefined : editTask.id)}
          onDelete={editTask === 'new' ? undefined : () => cars.removeTask(car.id, editTask.id)} />
      )}
    </section>
  );
}

function MileageForm({ car, cars, onDone }: { car: Car; cars: Cars; onDone?(): void }) {
  const [km, setKm] = useState('');
  const [date, setDate] = useState(toDateKey(new Date()));
  const { busy, error, run } = useAsync();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = parseKm(km);
    if (value == null) return;
    void run(async () => { await cars.addMileage(car.id, value, date); setKm(''); onDone?.(); });
  };
  return (
    <form className="car-km-form" onSubmit={submit}>
      <label>
        Kilometerstand
        <input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} placeholder={car.km != null ? String(car.km) : 'z. B. 84500'} required autoFocus />
      </label>
      <label>
        am
        <input type="date" value={date} max={toDateKey(new Date())} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <button className="button primary" disabled={busy || parseKm(km) == null}>Eintragen</button>
      {onDone && <button type="button" className="button" onClick={onDone}>Abbrechen</button>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function ServiceLog({ car, cars }: { car: Car; cars: Cars }) {
  const { error, run } = useAsync();
  if (!car.log.length) return <p className="muted">Noch nichts eingetragen. Mit „Erledigt“ landet alles hier – mit Datum, Kilometerstand und Kosten.</p>;
  const total = car.log.reduce((sum, l) => sum + (l.cost ?? 0), 0);
  const remove = (l: CarLogEntry) => confirm(`„${l.title}“ vom ${formatDate(l.date)} löschen?`) && void run(() => cars.removeLog(car.id, l.id));
  return (
    <>
      <ul className="car-log">
        {car.log.map((l) => (
          <li key={l.id}>
            <span className="car-log-date">{formatDate(l.date)}</span>
            <span className="car-main">
              <span>{car.tasks.find((t) => t.id === l.task_id)?.emoji ?? '📝'} {l.title}</span>
              <small className="muted">{[l.km != null && formatKm(l.km), l.cost != null && euro(l.cost), l.note].filter(Boolean).join(' · ')}</small>
            </span>
            <button className="icon-button subtle" aria-label={`${l.title} löschen`} onClick={() => remove(l)}><Icon name="trash" size={16} /></button>
          </li>
        ))}
      </ul>
      {total > 0 && <small className="muted">Zusammen: {euro(total)}</small>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** HSN/TSN aus dem Fahrzeugschein → Typ aus dem KBA-Verzeichnis */
function KbaSearch({ hsn, tsn, setHsn, setTsn, lookup, onPick }: {
  hsn: string; tsn: string; setHsn(v: string): void; setTsn(v: string): void;
  lookup: Cars['lookup']; onPick(t: KbaType): void;
}) {
  const [results, setResults] = useState<KbaType[] | null>(null);
  const [picked, setPicked] = useState<KbaType | null>(null);
  const { busy, error, run } = useAsync();
  const ready = /^\d{4}$/.test(hsn.trim()) && tsn.trim().length >= 3;
  const pick = (t: KbaType) => { setPicked(t); onPick(t); };
  const search = () => ready && void run(async () => {
    setPicked(null);
    const found = await lookup(hsn.trim(), tsn.trim());
    setResults(found);
    if (found.length === 1) pick(found[0]);
  });
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); search(); } };
  return (
    <div className="field car-kba">
      <span>Aus dem Fahrzeugschein <span className="hint">(optional – füllt Marke und Modell aus)</span></span>
      <div className="car-kba-row">
        <label>
          HSN <small className="hint">Feld 2.1</small>
          <input inputMode="numeric" value={hsn} onChange={(e) => setHsn(e.target.value)} onKeyDown={enter} placeholder="z. B. 8566" maxLength={4} />
        </label>
        <label>
          TSN <small className="hint">Feld 2.2</small>
          <input value={tsn} onChange={(e) => setTsn(e.target.value.toUpperCase())} onKeyDown={enter} placeholder="z. B. BPN" maxLength={10} autoCapitalize="characters" />
        </label>
        <button type="button" className="button" disabled={!ready || busy} onClick={search}><Icon name="search" size={16} /> Suchen</button>
      </div>
      {busy && <small className="hint">Suche im Verzeichnis des Kraftfahrt-Bundesamts … beim allerersten Mal kann das eine Minute dauern.</small>}
      {error && <small className="error">{error}</small>}
      {results?.length === 0 && <small className="error">Nichts gefunden – bitte HSN und die ersten 3 Zeichen der TSN prüfen.</small>}
      {results && results.length > 1 && !picked && (
        <div className="car-kba-results">
          {results.map((t, i) => (
            <button type="button" key={i} className="chip" onClick={() => pick(t)}>{t.brand || t.manufacturer} {kbaModelName(t)} · {kbaDetails(t)}</button>
          ))}
        </div>
      )}
      {picked && (
        <small className="car-kba-found">✓ {picked.brand || picked.manufacturer} {kbaModelName(picked)} · {kbaDetails(picked)} · Typ seit {picked.since.slice(0, 4)}</small>
      )}
    </div>
  );
}

function CarForm({ car, lookup, onSave, onDelete, onClose }: { car?: Car; lookup: Cars['lookup']; onSave(data: Partial<Car>): Promise<unknown>; onDelete?(): Promise<unknown>; onClose(): void }) {
  const [name, setName] = useState(car?.name ?? '');
  const [make, setMake] = useState<CarMake>(car?.make ?? 'ford');
  const [model, setModel] = useState(car?.model ?? '');
  const [plate, setPlate] = useState(car?.plate ?? '');
  const [reg, setReg] = useState(car?.first_registration?.slice(0, 7) ?? '');
  const [notes, setNotes] = useState(car?.notes ?? '');
  const [hsn, setHsn] = useState(car?.hsn ?? '');
  const [tsn, setTsn] = useState(car?.tsn ?? '');
  const [fuel, setFuel] = useState(car?.fuel ?? '');
  const [kw, setKw] = useState<number | null>(car?.kw ?? null);
  const { busy, error, run } = useAsync();
  const fromKba = (t: KbaType) => {
    setMake(t.make);
    setModel(`${kbaModelName(t)} · ${kbaDetails(t)}`.slice(0, 80));
    setFuel(t.fuel ?? '');
    setKw(t.kw);
    if (!name.trim()) setName(kbaModelName(t));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await onSave({ name, make, model, plate, first_registration: reg ? `${reg}-01` : null, notes, hsn: hsn.trim(), tsn: tsn.trim().slice(0, 3), fuel, kw });
      onClose();
    });
  };
  return (
    <Modal title={car ? 'Auto bearbeiten' : 'Neues Auto'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <KbaSearch hsn={hsn} tsn={tsn} setHsn={setHsn} setTsn={setTsn} lookup={lookup} onPick={fromKba} />
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Focus" maxLength={60} required />
        </label>
        <div className="field">
          <span>Marke</span>
          <div className="chip-row" role="group" aria-label="Marke">
            {(Object.keys(MAKE_LABEL) as CarMake[]).map((m) => (
              <button type="button" key={m} className={`chip ${make === m ? 'chip-active' : ''}`} aria-pressed={make === m} onClick={() => setMake(m)}>{MAKE_LABEL[m]}</button>
            ))}
          </div>
          {!car && <small className="hint">Danach steht ein Wartungsplan mit Richtwerten für die Marke bereit{/Diesel/.test(fuel) ? ' (Diesel: ohne Zündkerzen)' : fuel === 'Elektro' ? ' (Elektro: ohne Zündkerzen und Zahnriemen)' : ''} – alles änderbar.</small>}
        </div>
        <label>
          Modell / Motor <span className="hint">(optional)</span>
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={make === 'mercedes' ? 'z. B. A 180 (W177)' : 'z. B. Focus 1.0 EcoBoost Turnier'} maxLength={80} />
        </label>
        <div className="row">
          <label>
            Kennzeichen
            <input value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={20} />
          </label>
          <label>
            Erstzulassung
            <input type="month" value={reg} onChange={(e) => setReg(e.target.value)} />
          </label>
        </div>
        <label>
          Notizen
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} placeholder="z. B. Reifengröße, Ölsorte, Werkstatt …" />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {onDelete && (
            <button type="button" className="button danger" disabled={busy}
              onClick={() => confirm(`${car?.name} mit Serviceheft löschen?`) && void run(onDelete)}>Löschen</button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

/** „Erledigt“ bzw. freier Eintrag ins Serviceheft */
function DoneForm({ car, task, cars, onClose }: { car: Car; task: CarTask | null; cars: Cars; onClose(): void }) {
  const first = task?.status?.level === 'unknown';
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateKey(new Date()));
  const [km, setKm] = useState(first || car.km == null ? '' : String(car.km));
  const [cost, setCost] = useState('');
  const [note, setNote] = useState('');
  const { busy, error, run, setError } = useAsync();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const kmValue = km.trim() ? parseKm(km) : null;
    const costValue = cost.trim() ? parseEuro(cost) : null;
    if (kmValue === null && km.trim()) return setError('Kilometerstand bitte nur als Zahl');
    if (costValue === null && cost.trim()) return setError('Kosten bitte als Betrag, z. B. 189,90');
    void run(async () => {
      await cars.addLog(car.id, { task_id: task?.id ?? null, title: task ? undefined : title, date, km: kmValue, cost: costValue, note });
      onClose();
    });
  };
  return (
    <Modal title={task ? `${task.emoji} ${task.title}` : 'Ins Serviceheft eintragen'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {task && <p className="muted">{first ? 'Wann wurde das zuletzt gemacht? Steht meist im Serviceheft oder auf der Rechnung.' : 'Wann und bei wie viel Kilometern wurde es gemacht?'}</p>}
        {task && first && (task.every_km || task.every_months) && (
          <div className="car-base">
            <button type="button" className="button small" disabled={busy} onClick={() => void run(async () => { await cars.setBase(car.id, task.id, 'never'); onClose(); })}>
              Noch nie gemacht
            </button>
            <button type="button" className="button small" disabled={busy} onClick={() => void run(async () => { await cars.setBase(car.id, task.id, 'now'); onClose(); })}>
              Weiß ich nicht – ab heute rechnen
            </button>
            <small className="hint">
              „Noch nie“ rechnet ab Erstzulassung{car.first_registration ? ` (${formatMonth(car.first_registration)})` : ' (bitte beim Auto eintragen)'} und 0 km. Sonst unten das Datum vom letzten Mal eintragen.
            </small>
          </div>
        )}
        {!task && (
          <label>
            Was wurde gemacht?
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Bremsbeläge vorne, Scheibenwischer" maxLength={120} required autoFocus />
          </label>
        )}
        <div className="row">
          <label>
            Datum
            <input type="date" value={date} max={toDateKey(new Date())} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            Kilometerstand
            <input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} placeholder="z. B. 61500" />
          </label>
        </div>
        <label>
          Kosten <span className="hint">(optional)</span>
          <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="z. B. 189,90" />
        </label>
        <label>
          Notiz <span className="hint">(optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Werkstatt, Service A" maxLength={300} />
        </label>
        {task?.hint && <small className="hint">ℹ️ {task.hint}</small>}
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

/** Wartungspunkt anlegen/ändern: alle x km, alle x Monate, feste Monate oder ein fester Termin */
function TaskForm({ task, onSave, onDelete, onClose }: { task: CarTask | null; onSave(data: Partial<CarTask>): Promise<unknown>; onDelete?(): Promise<unknown>; onClose(): void }) {
  const [emoji, setEmoji] = useState(task?.emoji ?? '🔧');
  const [title, setTitle] = useState(task?.title ?? '');
  const [everyKm, setEveryKm] = useState(task?.every_km ? String(task.every_km) : '');
  const [everyMonths, setEveryMonths] = useState(task?.every_months ? String(task.every_months) : '');
  const [months, setMonths] = useState<number[]>(task?.months ? task.months.split(',').map(Number) : []);
  const [nextDate, setNextDate] = useState(task?.next_date?.slice(0, 7) ?? '');
  const { busy, error, run } = useAsync();
  const toggleMonth = (m: number) => setMonths((list) => (list.includes(m) ? list.filter((x) => x !== m) : [...list, m].sort((a, b) => a - b)));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await onSave({
        emoji, title,
        every_km: parseKm(everyKm),
        every_months: everyMonths.trim() ? Number(everyMonths) : null,
        months: months.join(','),
        next_date: nextDate ? `${nextDate}-01` : null,
      });
      onClose();
    });
  };
  return (
    <Modal title={task ? 'Punkt bearbeiten' : 'Eigener Punkt'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="row">
          <label className="car-emoji-field">
            Symbol
            <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={8} />
          </label>
          <label>
            Name
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Klimaservice" maxLength={80} required autoFocus={!task} />
          </label>
        </div>
        <div className="row">
          <label>
            Alle … km
            <input inputMode="numeric" value={everyKm} onChange={(e) => setEveryKm(e.target.value)} placeholder="z. B. 20000" />
          </label>
          <label>
            Alle … Monate
            <input inputMode="numeric" value={everyMonths} onChange={(e) => setEveryMonths(e.target.value)} placeholder="z. B. 12" />
          </label>
        </div>
        <small className="hint">Was zuerst erreicht ist, zählt.</small>
        <div className="field">
          <span>Oder jedes Jahr in diesen Monaten <span className="hint">(z. B. Reifenwechsel)</span></span>
          <div className="chip-row">
            {MONTH_NAMES.map((name, i) => (
              <button type="button" key={name} className={`chip ${months.includes(i + 1) ? 'chip-active' : ''}`} aria-pressed={months.includes(i + 1)} onClick={() => toggleMonth(i + 1)}>
                {name.slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
        <label>
          Nächster Termin steht schon fest <span className="hint">(z. B. TÜV-Plakette)</span>
          <input type="month" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
        </label>
        {task?.hint && <small className="hint">ℹ️ {task.hint}</small>}
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          {onDelete && (
            <button type="button" className="button danger" disabled={busy}
              onClick={() => confirm(`„${task?.title}“ entfernen? Einträge im Serviceheft bleiben.`) && void run(async () => { await onDelete(); onClose(); })}>Entfernen</button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>Abbrechen</button>
          <button className="button primary" disabled={busy}>Speichern</button>
        </div>
      </form>
    </Modal>
  );
}

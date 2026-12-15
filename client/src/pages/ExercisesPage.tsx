import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { MemberPicker } from '../components/MemberPicker';
import { Modal } from '../components/Modal';
import { useAsync } from '../components/useAsync';
import {
  KIND_LABEL, SUBJECTS, emptyTask, useExercise, useExercises,
  type AnswerResult, type Draft, type DraftTask, type ExerciseKind, type ExerciseSet, type ExerciseTask,
} from '../exercises';
import { parseExerciseText } from '../exerciseText';
import { usePermissions } from '../permissions';
import { useFamily } from '../session';

type Exercises = ReturnType<typeof useExercises>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const storage = {
  get: (key: string) => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } },
  set: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* egal */ } },
};

export function ExercisesPage() {
  const { id } = useParams();
  if (id) return <ExerciseView id={Number(id)} />;
  return <ExerciseList />;
}

// --- Übersicht ----------------------------------------------------------------------------------------

function SetCard({ set, showWho }: { set: ExerciseSet; showWho: boolean }) {
  const { member } = useFamily();
  const who = member(set.member_id);
  const finished = Boolean(set.finished_at);
  return (
    <li>
      <Link to={`/uebungen/${set.id}`} className={`card exercise-card ${finished ? 'finished' : ''}`}>
        <span className="exercise-emoji" aria-hidden>{set.emoji}</span>
        <span className="exercise-main">
          <strong>{set.title}</strong>
          <small className="muted">
            {[set.subject, finished
              ? `${set.correct} von ${set.total} richtig${set.points ? ` · +${set.earned} Punkte` : ''}`
              : set.done ? `${set.done} von ${set.total} gemacht` : plural(set.total, 'Aufgabe', 'Aufgaben')].filter(Boolean).join(' · ')}
          </small>
          {!finished && <span className="exercise-progress"><span style={{ width: `${(set.done / Math.max(1, set.total)) * 100}%` }} /></span>}
        </span>
        {showWho && who && <Avatar member={who} size={28} />}
        {finished ? <span className="exercise-score" aria-hidden>{set.correct === set.total ? '🏆' : '✓'}</span> : <Icon name="right" size={18} />}
      </Link>
    </li>
  );
}

function ExerciseList() {
  const ex = useExercises();
  const { isManager } = usePermissions();
  const [creating, setCreating] = useState(false);
  if (ex.error && !ex.sets) return <p className="error">{ex.error}</p>;
  if (!ex.sets) return <p className="muted">Lädt …</p>;
  const open = ex.sets.filter((s) => !s.finished_at);
  const done = ex.sets.filter((s) => s.finished_at);

  return (
    <section className="page">
      <header className="page-header">
        <h1>Übungen</h1>
        {isManager && <button className="button primary" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Neue Übung</button>}
      </header>
      {ex.sets.length === 0 ? (
        <EmptyState icon="exercise" title={isManager ? 'Noch keine Übungen' : 'Gerade keine Übungen'}>
          {isManager
            ? 'Sag, was geübt werden soll – Claude stellt passende Aufgaben zusammen, du schaust drüber und weist sie zu. Für jede richtige Antwort gibt es Punkte.'
            : 'Sobald Mama oder Papa dir eine Übung geben, steht sie hier.'}
        </EmptyState>
      ) : (
        <>
          {open.length > 0 && (
            <>
              <h2 className="section-title">{isManager ? 'Offen' : 'Zu erledigen'}</h2>
              <ul className="exercise-list">{open.map((s) => <SetCard key={s.id} set={s} showWho={isManager} />)}</ul>
            </>
          )}
          {done.length > 0 && (
            <>
              <h2 className="section-title">Fertig</h2>
              <ul className="exercise-list">{done.map((s) => <SetCard key={s.id} set={s} showWho={isManager} />)}</ul>
            </>
          )}
        </>
      )}
      {creating && <CreateDialog ex={ex} onClose={() => setCreating(false)} />}
    </section>
  );
}

// --- Neue Übung: Wunsch → Claude → Vorschau → zuweisen ------------------------------------------------

/** Vorschläge für Mathe (7. Klasse, rationale Zahlen) */
const MATH_TOPICS = [
  { label: '➕ Plus & Minus', text: 'Rationale Zahlen addieren und subtrahieren (ganze Zahlen, Dezimalzahlen und Brüche mit Vorzeichen), auch Minus einer negativen Zahl' },
  { label: '✖️ Mal & Geteilt', text: 'Rationale Zahlen multiplizieren und dividieren, Vorzeichenregeln, auch Brüche und Dezimalzahlen' },
  { label: '📏 Zahlengerade & Ordnen', text: 'Rationale Zahlen auf der Zahlengerade, vergleichen und der Größe nach ordnen (<, >), Betrag und Gegenzahl' },
  { label: '🔁 Bruch ↔ Dezimal', text: 'Brüche und Dezimalzahlen ineinander umwandeln, kürzen und erweitern, auch negative Zahlen' },
  { label: '🧮 Klammern & Rechengesetze', text: 'Rechnen mit rationalen Zahlen: Punkt vor Strich, Klammern, Kommutativ-, Assoziativ- und Distributivgesetz, geschickt rechnen' },
  { label: '🌡️ Textaufgaben', text: 'Sachaufgaben mit rationalen Zahlen: Temperaturen, Kontostand und Schulden, Höhen über und unter dem Meeresspiegel' },
  { label: '🎯 Gemischte Wiederholung', text: 'Gemischte Wiederholung zu rationalen Zahlen: alle Grundrechenarten, Vergleichen, Betrag, Brüche und Dezimalzahlen, ein paar Textaufgaben' },
];

function CreateDialog({ ex, onClose }: { ex: Exercises; onClose(): void }) {
  const { family } = useFamily();
  const navigate = useNavigate();
  const children = family.members.filter((m) => m.role === 'child');
  const [memberIds, setMemberIds] = useState<number[]>(children[0] ? [children[0].id] : []);
  const [subject, setSubject] = useState('Mathe');
  const [grade, setGrade] = useState(() => storage.get(`exercise-grade-${children[0]?.id}`) || '7. Klasse');
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(10);
  const [points, setPoints] = useState(() => Number(storage.get('exercise-points')) || 1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [ai, setAi] = useState<boolean | null>(null);
  const [pasting, setPasting] = useState(false);
  const [repeatCounts, setRepeatCounts] = useState<Record<number, number>>({});
  const [mixRepeats, setMixRepeats] = useState(true);
  const { busy, error, run, setError } = useAsync();

  useEffect(() => {
    ex.aiEnabled().then((r) => setAi(r.enabled)).catch(() => setAi(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (memberIds.length === 1) setGrade(storage.get(`exercise-grade-${memberIds[0]}`) || '7. Klasse');
  }, [memberIds]);

  useEffect(() => {
    if (!draft || !memberIds.length) return setRepeatCounts({});
    ex.repeats(memberIds, subject).then((r) => setRepeatCounts(r.counts)).catch(() => setRepeatCounts({}));
  }, [!!draft, memberIds.join(','), subject]); // eslint-disable-line react-hooks/exhaustive-deps
  const repeatTotal = memberIds.reduce((n, id) => n + (repeatCounts[id] ?? 0), 0);

  const generate = () => void run(async () => {
    if (memberIds.length === 1) storage.set(`exercise-grade-${memberIds[0]}`, grade);
    setDraft(await ex.generate({ member_id: memberIds[0] ?? null, subject, topic, count, grade }));
  });
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!memberIds.length) return setError('Für wen ist die Übung?');
    void run(async () => {
      storage.set('exercise-points', String(points));
      const created = await ex.create({ ...draft, member_ids: memberIds, subject, points, request: topic, repeats: mixRepeats });
      onClose();
      if (created.length === 1) navigate(`/uebungen/${created[0].id}`);
    });
  };

  return (
    <Modal title={draft ? 'Übung prüfen' : 'Neue Übung'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        {!draft ? (
          <>
            <div className="field">
              <span>Für wen?</span>
              <MemberPicker value={memberIds} onChange={setMemberIds} />
            </div>
            <div className="field">
              <span>Fach</span>
              <div className="chip-row">
                {SUBJECTS.map((s) => (
                  <button type="button" key={s.label} className={`chip ${subject === s.label ? 'chip-active' : ''}`} aria-pressed={subject === s.label} onClick={() => setSubject(s.label)}>
                    {s.emoji} {s.label}
                  </button>
                ))}
              </div>
            </div>
            <label>
              Klasse <span className="hint">(wird pro Kind gemerkt)</span>
              <input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="z. B. 3. Klasse Grundschule" maxLength={40} />
            </label>
            <label>
              Was soll geübt werden?
              <textarea value={topic} onChange={(e) => setTopic(e.target.value)} rows={3} maxLength={1500}
                placeholder="z. B. Rationale Zahlen addieren und subtrahieren, mit Klammern – oder: Wörter mit ie, englische Vokabeln …" />
            </label>
            {subject === 'Mathe' && (
              <div className="field">
                <span className="hint">Vorschläge – antippen zum Übernehmen:</span>
                <div className="chip-row">
                  {MATH_TOPICS.map((t) => (
                    <button type="button" key={t.label} className={`chip ${topic === t.text ? 'chip-active' : ''}`} onClick={() => setTopic(t.text)}>{t.label}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="row">
              <div className="field">
                <span>Anzahl</span>
                <div className="chip-row">
                  {[5, 10, 15, 20].map((n) => (
                    <button type="button" key={n} className={`chip ${count === n ? 'chip-active' : ''}`} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>
                  ))}
                </div>
              </div>
              <label className="exercise-points-field">
                ⭐ Punkte je richtige
                <input type="number" min={0} max={100} value={points} onChange={(e) => setPoints(Math.max(0, Number(e.target.value) || 0))} />
              </label>
            </div>
            {ai === false && <p className="hint">Ohne KI auf dem Server: Lass dir die Aufgaben hier im Claude-Chat schreiben und füge sie über „Selbst eintragen“ ein.</p>}
            {busy && <p className="hint">✨ Claude stellt die Aufgaben zusammen … das dauert meist 20–60 Sekunden.</p>}
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button type="button" className="button" disabled={busy} onClick={() => { setDraft({ title: topic.slice(0, 60) || subject, emoji: SUBJECTS.find((s) => s.label === subject)?.emoji ?? '📝', tasks: [] }); setPasting(true); }}>
                Selbst eintragen
              </button>
              <span className="spacer" />
              <button type="button" className="button primary" disabled={busy || !ai || !topic.trim()} onClick={generate}>
                ✨ Aufgaben erstellen lassen
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="row">
              <label className="exercise-emoji-field">
                Symbol
                <input value={draft.emoji} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} maxLength={8} />
              </label>
              <label>
                Titel
                <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={80} required />
              </label>
            </div>
            {pasting ? (
              <PasteBox onCancel={draft.tasks.length ? () => setPasting(false) : undefined}
                onManual={() => { setDraft({ ...draft, tasks: [...draft.tasks, emptyTask()] }); setPasting(false); }}
                onApply={(parsed) => {
                const subj = SUBJECTS.find((x) => x.label.toLowerCase() === parsed.subject.toLowerCase());
                if (subj) setSubject(subj.label);
                setDraft({
                  title: parsed.title || draft.title,
                  emoji: parsed.emoji || (subj?.emoji ?? draft.emoji),
                  tasks: [...draft.tasks.filter((t) => t.question.trim()), ...parsed.tasks],
                });
                if (!parsed.errors.length) setPasting(false);
              }} />
            ) : (
              <button type="button" className="link-button" onClick={() => setPasting(true)}>📋 Aufgaben aus dem Chat einfügen</button>
            )}
            {draft.tasks.length > 0 && <p className="hint">Tippe eine Aufgabe an, um sie zu ändern. Die Lösungen sieht das Kind erst nach seiner Antwort.</p>}
            <ol className="draft-list">
              {draft.tasks.map((t, i) => (
                <DraftRow key={i} task={t} index={i}
                  onChange={(task) => setDraft({ ...draft, tasks: draft.tasks.map((x, j) => (j === i ? task : x)) })}
                  onRemove={() => setDraft({ ...draft, tasks: draft.tasks.filter((_, j) => j !== i) })} />
              ))}
            </ol>
            <button type="button" className="link-button" onClick={() => setDraft({ ...draft, tasks: [...draft.tasks, emptyTask()] })}>＋ Aufgabe hinzufügen</button>
            <div className="field">
              <span>Für wen?</span>
              <MemberPicker value={memberIds} onChange={setMemberIds} />
            </div>
            {repeatTotal > 0 && (
              <label className="checkbox exercise-repeat">
                <input type="checkbox" checked={mixRepeats} onChange={(e) => setMixRepeats(e.target.checked)} />
                <span>
                  🔁 Falsch gelöste Aufgaben von früher dazwischenmischen
                  <small className="hint">
                    {memberIds.filter((id) => repeatCounts[id]).map((id) => `${family.members.find((m) => m.id === id)?.name.split(' ')[0] ?? ''}: ${repeatCounts[id]}`).join(' · ')}
                    {' '}– so lange, bis sie richtig gelöst sind
                  </small>
                </span>
              </label>
            )}
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button type="button" className="button" disabled={busy} onClick={() => setDraft(null)}>Zurück</button>
              {ai && topic.trim() && <button type="button" className="button" disabled={busy} onClick={generate}>{busy ? '✨ …' : '✨ Neu erstellen'}</button>}
              <span className="spacer" />
              <button className="button primary" disabled={busy || !draft.tasks.length}>Zuweisen</button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}

/** Textfeld zum Einfügen der Aufgaben, die Claude im Chat geschrieben hat */
function PasteBox({ onApply, onCancel, onManual }: { onApply(p: ReturnType<typeof parseExerciseText>): void; onCancel?(): void; onManual(): void }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  const apply = () => {
    const parsed = parseExerciseText(text);
    setErrors(parsed.errors);
    setAdded(parsed.tasks.length);
    if (parsed.tasks.length || parsed.title) onApply(parsed);
    if (!parsed.errors.length) setText('');
  };
  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText());
    } catch {
      setErrors(['Einfügen ging nicht automatisch – bitte lange ins Feld tippen und „Einfügen“ wählen.']);
    }
  };
  return (
    <div className="exercise-paste">
      <label>
        📋 Aufgaben aus dem Chat einfügen
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} spellCheck={false}
          placeholder={'Sag Claude im Chat z. B. „10 Aufgaben Plus & Minus, 7. Klasse“, kopiere den Textblock und füge ihn hier ein.\n\n1. (−7) + (−5)\nArt: Zahl\nLösung: -12\nTipp: …'} />
      </label>
      {errors.length > 0 && (
        <div className="error">
          {added ? <p>{plural(added, 'Aufgabe', 'Aufgaben')} übernommen, aber:</p> : null}
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      <div className="form-actions">
        {onCancel && <button type="button" className="button" onClick={onCancel}>Schließen</button>}
        {!text && typeof navigator.clipboard?.readText === 'function' && <button type="button" className="button" onClick={() => void paste()}>Aus Zwischenablage</button>}
        <span className="spacer" />
        <button type="button" className="button primary" disabled={!text.trim()} onClick={apply}>Übernehmen</button>
      </div>
      <button type="button" className="link-button" onClick={onManual}>
        Oder: eine Aufgabe von Hand schreiben
      </button>
    </div>
  );
}

const shownAnswer = (t: DraftTask) => (t.kind === 'truefalse' ? (t.answer === 'falsch' ? 'Falsch' : 'Wahr') : t.answer) || '–';

/** eine Aufgabe in der Vorschau – zugeklappt kurz, aufgeklappt zum Bearbeiten */
function DraftRow({ task, index, onChange, onRemove }: { task: DraftTask; index: number; onChange(t: DraftTask): void; onRemove(): void }) {
  const [open, setOpen] = useState(!task.question);
  const set = (patch: Partial<DraftTask>) => onChange({ ...task, ...patch });
  const setKind = (kind: ExerciseKind) => onChange({ ...task, kind, choices: kind === 'choice' ? (task.choices.length ? task.choices : ['', '', '']) : [], answer: kind === 'truefalse' ? 'wahr' : kind === 'choice' ? '' : task.answer });
  if (!open) {
    return (
      <li className="draft-row" onClick={() => setOpen(true)}>
        <span className="draft-no">{index + 1}</span>
        <span className="draft-main">
          <span className="draft-q">{task.question || <i className="muted">(leer)</i>}</span>
          <small className="muted">
            {KIND_LABEL[task.kind]}{task.kind === 'choice' && ` (${task.choices.filter(Boolean).join(' / ')})`} · Lösung: <b>{shownAnswer(task)}</b>
            {task.alternatives.length > 0 && ` (auch: ${task.alternatives.join(', ')})`}
          </small>
        </span>
        <Icon name="edit" size={16} />
      </li>
    );
  }
  return (
    <li className="draft-row open">
      <div className="draft-head">
        <span className="draft-no">{index + 1}</span>
        <select value={task.kind} onChange={(e) => setKind(e.target.value as ExerciseKind)} aria-label="Art der Aufgabe">
          {(Object.keys(KIND_LABEL) as ExerciseKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <span className="spacer" />
        <button type="button" className="icon-button subtle" aria-label="Aufgabe löschen" onClick={onRemove}><Icon name="trash" size={16} /></button>
        <button type="button" className="icon-button subtle" aria-label="Zuklappen" onClick={() => setOpen(false)}><Icon name="up" size={16} /></button>
      </div>
      <textarea value={task.question} onChange={(e) => set({ question: e.target.value })} rows={2} placeholder={task.kind === 'truefalse' ? 'Aussage, z. B. „7 · 7 = 49“' : 'Frage, z. B. „Was ist 7 · 8?“'} aria-label="Frage" />
      {task.kind === 'choice' && (
        <div className="draft-choices">
          {task.choices.map((c, i) => (
            <div key={i} className="draft-choice">
              <input type="radio" name={`correct-${index}`} checked={!!c && task.answer === c} onChange={() => set({ answer: c })} aria-label="richtige Antwort" />
              <input value={c} placeholder={`Antwort ${i + 1}`} onChange={(e) => {
                const choices = task.choices.map((x, j) => (j === i ? e.target.value : x));
                set({ choices, answer: task.answer === c ? e.target.value : task.answer });
              }} />
              {task.choices.length > 2 && <button type="button" className="icon-button subtle" aria-label="Antwort entfernen" onClick={() => set({ choices: task.choices.filter((_, j) => j !== i), answer: task.answer === c ? '' : task.answer })}><Icon name="close" size={14} /></button>}
            </div>
          ))}
          {task.choices.length < 6 && <button type="button" className="link-button" onClick={() => set({ choices: [...task.choices, ''] })}>＋ Antwort</button>}
          <small className="hint">Den Punkt bei der richtigen Antwort setzen.</small>
        </div>
      )}
      {task.kind === 'truefalse' && (
        <div className="chip-row">
          {['wahr', 'falsch'].map((v) => (
            <button type="button" key={v} className={`chip ${task.answer === v ? 'chip-active' : ''}`} onClick={() => set({ answer: v })}>{v === 'wahr' ? '✓ Wahr' : '✗ Falsch'}</button>
          ))}
        </div>
      )}
      {(task.kind === 'number' || task.kind === 'text') && (
        <div className="row">
          <label>
            Lösung
            <input value={task.answer} inputMode={task.kind === 'number' ? 'decimal' : undefined} onChange={(e) => set({ answer: e.target.value })} />
          </label>
          <label>
            Auch richtig <span className="hint">(mit Komma)</span>
            <input value={task.alternatives.join(', ')} onChange={(e) => set({ alternatives: e.target.value.split(',').map((a) => a.trim()).filter(Boolean) })} />
          </label>
        </div>
      )}
      <label>
        Tipp beim 2. Versuch <span className="hint">(optional)</span>
        <input value={task.hint} onChange={(e) => set({ hint: e.target.value })} maxLength={400} />
      </label>
      <label>
        Erklärung zur Lösung <span className="hint">(optional)</span>
        <input value={task.explanation} onChange={(e) => set({ explanation: e.target.value })} maxLength={600} />
      </label>
    </li>
  );
}

// --- Übung lösen (Kind) bzw. Ergebnis ansehen (Eltern) ----------------------------------------------

function ExerciseView({ id }: { id: number }) {
  const { set, error, answer, reload } = useExercise(id);
  const { user, member } = useFamily();
  const { isManager } = usePermissions();
  const navigate = useNavigate();
  const ex = useExercises();
  const { run } = useAsync();
  // Kind spielt, bis es nach der letzten Aufgabe auf „Fertig“ tippt (dann erst die Auswertung)
  const [playing, setPlaying] = useState(false);
  const setId = set?.id;
  useEffect(() => {
    if (set && set.member_id === user.id && !set.tasks.every((t) => t.final)) setPlaying(true);
  }, [setId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error && !set) return <EmptyState icon="exercise" title="Übung nicht gefunden"><Link to="/uebungen">Zurück zu den Übungen</Link></EmptyState>;
  if (!set) return <p className="muted">Lädt …</p>;
  const mine = set.member_id === user.id;

  return (
    <section className="page narrow">
      <header className="page-header">
        <Link to="/uebungen" className="link-button"><Icon name="left" size={18} /> Übungen</Link>
        {isManager && (
          <button className="icon-button subtle" aria-label="Übung löschen" onClick={() => confirm(`„${set.title}“ löschen?`) && void run(async () => { await ex.remove(set.id); navigate('/uebungen'); })}>
            <Icon name="trash" size={18} />
          </button>
        )}
      </header>
      <div className="exercise-head">
        <span className="exercise-emoji big" aria-hidden>{set.emoji}</span>
        <div>
          <h1>{set.title}</h1>
          <small className="muted">
            {[!mine && member(set.member_id)?.name.split(' ')[0], set.subject, set.points ? `⭐ ${plural(set.points, 'Punkt', 'Punkte')} je richtige Antwort` : ''].filter(Boolean).join(' · ')}
          </small>
        </div>
      </div>
      {playing ? <Player tasks={set.tasks} answer={answer} onDone={() => { setPlaying(false); void reload(); }} /> : <Review set={set} mine={mine} />}
    </section>
  );
}

function Player({ tasks, answer, onDone }: { tasks: ExerciseTask[]; answer(taskId: number, given: string): Promise<AnswerResult>; onDone(): void }) {
  // die Aufgabe, an der gerade gearbeitet wird – bleibt nach der Antwort stehen, bis „Weiter“
  const [currentId, setCurrentId] = useState<number | null>(() => tasks.find((t) => !t.final)?.id ?? null);
  const [given, setGiven] = useState('');
  const [result, setResult] = useState<AnswerResult | null>(null);
  const { busy, error, run } = useAsync();
  const task = tasks.find((t) => t.id === currentId);
  const index = tasks.findIndex((t) => t.id === currentId);
  if (!task) return null;

  const submit = (value: string) => {
    if (!value.trim()) return;
    void run(async () => {
      const r = await answer(task.id, value);
      setResult(r);
      if (!r.task.final) setGiven('');
    });
  };
  const next = () => {
    setResult(null);
    setGiven('');
    const following = tasks.find((t) => !t.final && t.id !== task.id);
    if (following) setCurrentId(following.id);
    else onDone();
  };
  const final = result?.task.final;
  const wrongOnce = result && !result.task.correct && !final;

  return (
    <div className="exercise-player">
      <div className="exercise-progress big"><span style={{ width: `${(tasks.filter((t) => t.final).length / tasks.length) * 100}%` }} /></div>
      <small className="muted">Aufgabe {index + 1} von {tasks.length}</small>
      <div className={`card exercise-question ${final ? (result?.task.correct ? 'right' : 'wrong') : ''}`}>
        <p className="exercise-q">{task.question}</p>
        {task.kind === 'truefalse' && !final && (
          <div className="exercise-choices two">
            {[['wahr', '✓ Wahr'], ['falsch', '✗ Falsch']].map(([v, label]) => (
              <button key={v} className="button big" disabled={busy} onClick={() => submit(v)}>{label}</button>
            ))}
          </div>
        )}
        {task.kind === 'choice' && !final && (
          <div className="exercise-choices">
            {task.choices.map((c, i) => (
              <button key={i} className={`button big ${given === String(i) ? 'selected' : ''}`} disabled={busy} onClick={() => submit(String(i))}>{c}</button>
            ))}
          </div>
        )}
        {(task.kind === 'number' || task.kind === 'text') && !final && (
          <form className="exercise-input" onSubmit={(e) => { e.preventDefault(); submit(given); }}>
            <input value={given} onChange={(e) => setGiven(e.target.value)} inputMode={task.kind === 'number' ? 'decimal' : 'text'}
              autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Deine Antwort" autoFocus aria-label="Deine Antwort" />
            {task.kind === 'number' && (
              <div className="exercise-keys" aria-label="Sonderzeichen">
                {[['−', '-'], [',', ','], ['/', '/']].map(([label, ch]) => (
                  <button type="button" key={ch} className="button" onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setGiven((g) => (ch === '-' ? (g.startsWith('-') ? g.slice(1) : `-${g}`) : g + ch))}>{label}</button>
                ))}
              </div>
            )}
            <button className="button primary big" disabled={busy || !given.trim()}>Prüfen</button>
          </form>
        )}
        {wrongOnce && (
          <div className="exercise-feedback wrong">
            <strong>Leider nicht ganz – versuch's nochmal! 💪</strong>
            {result.task.hint && <span>💡 {result.task.hint}</span>}
          </div>
        )}
        {final && result && (
          <div className={`exercise-feedback ${result.task.correct ? 'right' : 'wrong'}`}>
            {result.task.correct
              ? <strong>🎉 Richtig!{result.points ? ` +${plural(result.points, 'Punkt', 'Punkte')}` : ''}</strong>
              : <strong>Die richtige Lösung ist: {result.task.solution}</strong>}
            {result.task.explanation && <span>{result.task.explanation}</span>}
            <button className="button primary big" onClick={next} autoFocus>{tasks.some((t) => !t.final) ? 'Weiter' : 'Fertig 🏁'}</button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function Review({ set, mine }: { set: { tasks: ExerciseTask[]; correct: number; total: number; earned: number; points: number; finished_at: string | null }; mine: boolean }) {
  const finished = Boolean(set.finished_at);
  const stars = useMemo(() => {
    const share = set.total ? set.correct / set.total : 0;
    return share === 1 ? '🏆' : share >= 0.8 ? '🌟' : share >= 0.5 ? '👍' : '💪';
  }, [set.correct, set.total]);
  return (
    <>
      {finished ? (
        <div className="card exercise-summary">
          <span className="exercise-emoji big" aria-hidden>{stars}</span>
          <strong>{set.correct} von {set.total} richtig</strong>
          {set.points > 0 && <span>+{set.earned} Punkte</span>}
          {mine && <small className="muted">{set.correct === set.total ? 'Alles richtig – super gemacht!' : 'Unten siehst du, was richtig gewesen wäre.'}</small>}
        </div>
      ) : (
        <p className="muted">{set.tasks.filter((t) => t.final).length} von {set.total} Aufgaben gemacht.</p>
      )}
      <ol className="exercise-review">
        {set.tasks.map((t) => (
          <li key={t.id} className={t.correct === null ? 'open' : t.correct ? 'right' : 'wrong'}>
            <span className="exercise-mark" aria-hidden>{t.correct === null ? '·' : t.correct ? '✓' : '✗'}</span>
            <span className="exercise-main">
              <span>{t.repeat && <span className="exercise-repeat-tag" title="Wiederholung einer früher falsch gelösten Aufgabe">🔁 </span>}{t.question}</span>
              <small>
                {t.given != null && <>Antwort: <b>{t.kind === 'choice' ? t.choices[Number(t.given)] ?? t.given : t.kind === 'truefalse' ? (t.given === 'wahr' ? 'Wahr' : 'Falsch') : t.given}</b>{t.attempts > 1 && t.correct ? ' (2. Versuch)' : ''} · </>}
                {t.solution != null && <>Lösung: <b>{t.solution}</b></>}
              </small>
              {t.explanation && t.correct === false && <small className="muted">{t.explanation}</small>}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

// Übungen: Die Eltern weisen einem Kind ein Aufgabenblatt zu – selbst geschrieben oder von der KI (Claude)
// nach ihren Vorgaben erstellt. Das Kind löst es am Handy; geprüft wird auf dem Server, die Lösungen gehen
// erst nach der Antwort ans Kind. Pro richtiger Aufgabe gibt es Punkte (ohne Bestätigung – der Server hat geprüft).
// Zwei Versuche pro Aufgabe: nach dem ersten falschen kommt der Tipp, nach dem zweiten die Lösung mit Erklärung.
import { existsSync, readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { Router } from 'express';
import { awardPoints } from './points.js';
import { isManager } from './permissions.js';

export const KINDS = ['choice', 'number', 'text', 'truefalse'];
export const MAX_TASKS = 30;
/** so viele früher falsch beantwortete Aufgaben werden höchstens in eine neue Übung gemischt */
export const MAX_REPEATS = 10;
const MAX_ATTEMPTS = 2;

// --- Antworten prüfen ---------------------------------------------------------------------------------

/** Vergleichbarer Text: klein, ohne Satzzeichen, ä → ae usw. */
export function normalizeText(value) {
  return String(value ?? '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[.,!?;:"'„“”‚‘’()«»…-]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** „3,5“, „1.000“, „1/2“, „-4“ → Zahl; null, wenn es keine ist */
export function parseNumber(value) {
  let t = String(value ?? '').trim().replace(/[−–]/g, '-').replace(/:/g, '/');
  while (/^\(.*\)$/.test(t)) t = t.slice(1, -1).trim();
  let sign = 1;
  if (/^[+-]/.test(t)) { if (t[0] === '-') sign = -1; t = t.slice(1).trim(); }
  const mixed = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (mixed) return Number(mixed[3]) === 0 ? null : sign * (Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]));
  t = t.replace(/\s/g, '');
  const frac = /^(-?[\d.,]+)\/(-?[\d.,]+)$/.exec(t);
  if (frac) {
    const a = parseNumber(frac[1]), b = parseNumber(frac[2]);
    return a === null || !b ? null : sign * (a / b);
  }
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  return sign * Number(t);
}

const TRUE_WORDS = ['true', 'wahr', 'richtig', 'ja', 'stimmt'];
const FALSE_WORDS = ['false', 'falsch', 'nein', 'stimmt nicht'];
const truthOf = (v) => {
  const t = normalizeText(v);
  return TRUE_WORDS.includes(t) ? 'true' : FALSE_WORDS.includes(t) ? 'false' : null;
};

/** Ist die Antwort des Kindes richtig? */
export function isCorrect(task, given) {
  const answers = String(task.answer).split('|');
  switch (task.kind) {
    case 'choice': return String(given) === answers[0];
    case 'truefalse': return truthOf(given) === answers[0];
    case 'number': {
      const n = parseNumber(given);
      return n !== null && answers.some((a) => Math.abs(parseNumber(a) - n) < 1e-9);
    }
    default: {
      const t = normalizeText(given);
      return t !== '' && answers.some((a) => normalizeText(a) === t);
    }
  }
}

/** Lösung zum Anzeigen */
export function solutionText(task) {
  const first = String(task.answer).split('|')[0];
  if (task.kind === 'choice') return JSON.parse(task.choices)[Number(first)] ?? '';
  if (task.kind === 'truefalse') return first === 'true' ? 'Wahr' : 'Falsch';
  return first;
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');

/**
 * Eine Aufgabe prüfen und in Speicherform bringen (von Eltern oder KI).
 * Antwort bei choice: Index oder der Text der richtigen Auswahl; truefalse: wahr/falsch; mehrere Lösungen mit |
 * oder als `alternatives`.
 */
export function cleanTask(raw, index = 0) {
  const where = `Aufgabe ${index + 1}`;
  const kind = KINDS.includes(raw?.kind) ? raw.kind : null;
  if (!kind) return { error: `${where}: unbekannte Art` };
  const question = clean(raw.question, 600);
  if (!question) return { error: `${where}: Frage fehlt` };
  const hint = clean(raw.hint, 400);
  const explanation = clean(raw.explanation, 600);
  let choices = [];
  let answer;
  const alternatives = [raw.answer, ...(Array.isArray(raw.alternatives) ? raw.alternatives : [])]
    .flatMap((a) => clean(a, 200).split('|')).map((a) => a.trim()).filter(Boolean);
  if (kind === 'choice') {
    choices = (Array.isArray(raw.choices) ? raw.choices : []).map((c) => clean(c, 200)).filter(Boolean).slice(0, 6);
    if (choices.length < 2) return { error: `${where}: mindestens 2 Antworten zur Auswahl` };
    const a = alternatives[0] ?? '';
    // erst genau vergleichen – normalizeText entfernt Zeichen wie „-“ und „/“, dann wären „1/2“ und „-1/2“ gleich
    const exact = (x) => choices.findIndex((c) => c.trim().replace(/[−–]/g, '-') === String(x).trim().replace(/[−–]/g, '-'));
    let i = /^\d+$/.test(a) && Number(a) < choices.length && !choices.includes(a) ? Number(a) : exact(a);
    if (i < 0) i = choices.findIndex((c) => normalizeText(c) === normalizeText(a));
    if (i < 0) i = choices.findIndex((c) => alternatives.some((x) => normalizeText(x) === normalizeText(c)));
    if (i < 0) return { error: `${where}: die richtige Antwort ist nicht unter der Auswahl` };
    answer = String(i);
  } else if (kind === 'truefalse') {
    const t = truthOf(alternatives[0] ?? '');
    if (!t) return { error: `${where}: Lösung muss „wahr“ oder „falsch“ sein` };
    answer = t;
  } else if (kind === 'number') {
    const nums = alternatives.filter((a) => parseNumber(a) !== null);
    if (!nums.length) return { error: `${where}: Lösung muss eine Zahl sein` };
    answer = nums.join('|');
  } else {
    if (!alternatives.length) return { error: `${where}: Lösung fehlt` };
    answer = [...new Set(alternatives)].join('|');
  }
  return { kind, question, choices, answer, hint, explanation };
}

// --- Aufgaben von der KI erstellen lassen -------------------------------------------------------------

const DRAFT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'emoji', 'tasks'],
  properties: {
    title: { type: 'string' },
    emoji: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'question', 'choices', 'answer', 'alternatives', 'hint', 'explanation'],
        properties: {
          kind: { type: 'string', enum: KINDS },
          question: { type: 'string' },
          choices: { type: 'array', items: { type: 'string' } },
          answer: { type: 'string' },
          alternatives: { type: 'array', items: { type: 'string' } },
          hint: { type: 'string' },
          explanation: { type: 'string' },
        },
      },
    },
  },
};

const SYSTEM = `Du stellst Übungsaufgaben für Kinder zusammen, die sie in einer Familien-App am Handy lösen. Die App prüft die Antworten automatisch, deshalb muss jede Aufgabe genau eine eindeutig richtige Lösung haben.

Aufgabenarten:
- "number": Antwort ist eine reine Zahl ohne Einheit: ganze Zahl, Dezimalzahl mit Komma oder Bruch, gern auch negativ (z. B. "56", "-3,5", "-3/4"). Brüche als gekürzter Bruch "a/b" angeben; die App erkennt jeden gleichwertigen Wert als richtig (z. B. -6/8, -0,75 und -3/4). Ist die Form selbst gefragt (z. B. „kürze“), lieber "choice" verwenden.
- "choice": 3 oder 4 Antworten in "choices", genau eine richtig; "answer" ist der genaue Text der richtigen Antwort.
- "truefalse": eine Aussage; "answer" ist "wahr" oder "falsch".
- "text": Antwort ist ein einzelnes Wort oder eine sehr kurze Wortgruppe. In "alternatives" alle anderen Schreibweisen, die auch richtig sind (z. B. mit/ohne Artikel, Singular/Plural, wenn passend). Nur verwenden, wenn die Antwort eindeutig ist – sonst lieber "choice".

Regeln:
- Altersgerecht, freundlich und abwechslungsreich; die Schwierigkeit steigt leicht an.
- Sprache Deutsch (bei Englisch- oder Türkischübungen dürfen die geübten Wörter natürlich in der Fremdsprache sein).
- "choices" ist bei allen Arten außer "choice" eine leere Liste, "alternatives" darf leer sein.
- "hint" hilft beim zweiten Versuch, ohne die Lösung zu verraten.
- "explanation" erklärt die Lösung in ein bis zwei kindgerechten Sätzen.
- "title" ist kurz (z. B. "Einmaleins mit 7"), "emoji" ein passendes einzelnes Emoji.
- Mathematik: Schreibe Rechnungen gut lesbar mit · und :, negative Zahlen in Klammern, wenn ein Rechenzeichen davorsteht (z. B. "(-7) + (-5)" oder "3 · (-4)"). Vergleiche (<, >, =) als "choice". Halte dich an den Stoff der angegebenen Klasse (Lehrplan Gymnasium/Realschule in Deutschland).
- Prüfe jede Lösung sorgfältig, bevor du antwortest – eine falsche Lösung frustriert das Kind.`;

export class ExerciseGenerator {
  #apiKey;
  #apiKeyFile;
  #model;
  #create;

  /** `create` lässt sich für Tests ersetzen (bekommt die Anfrage, gibt die Antwort der Messages API zurück) */
  constructor({ apiKey, apiKeyFile, model = 'claude-opus-5-5', create } = {}) {
    this.#apiKey = apiKey;
    this.#apiKeyFile = apiKeyFile;
    this.#model = model;
    this.#create = create;
  }

  #key() {
    if (this.#apiKey) return this.#apiKey;
    if (this.#apiKeyFile && existsSync(this.#apiKeyFile)) {
      try {
        return readFileSync(this.#apiKeyFile, 'utf8').trim() || null;
      } catch {
        return null;
      }
    }
    return null;
  }

  get enabled() {
    return Boolean(this.#create || this.#key());
  }

  async #request(params) {
    if (this.#create) return this.#create(params);
    const client = new Anthropic({ apiKey: this.#key(), timeout: 180_000 });
    return client.beta.messages.create({
      ...params,
      // lehnt das Modell ab, springt automatisch ein passendes anderes ein
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  }

  /** → { title, emoji, tasks: [...] } (noch nicht gespeichert – die Eltern sehen erst die Vorschau) */
  async generate({ subject, topic, count, grade, age, name }) {
    if (!this.enabled) throw Object.assign(new Error('Auf dem Server ist kein KI-Schlüssel eingerichtet'), { status: 503 });
    const who = [name && `für ${name}`, age && `${age} Jahre alt`, grade && `Klasse/Stufe: ${grade}`].filter(Boolean).join(', ');
    const prompt = `Erstelle genau ${count} Übungsaufgaben ${who ? `(${who})` : ''}.
Fach: ${subject || 'egal'}
Wunsch der Eltern: ${topic || 'gemischte Wiederholung'}`;
    let response;
    try {
      response = await this.#request({
        model: this.#model,
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { effort: 'high', format: { type: 'json_schema', schema: DRAFT_SCHEMA } },
        messages: [{ role: 'user', content: prompt }],
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw Object.assign(new Error('Der KI-Schlüssel auf dem Server ist ungültig'), { status: 502 });
      if (err instanceof Anthropic.RateLimitError) throw Object.assign(new Error('Die KI ist gerade ausgelastet – bitte gleich nochmal versuchen'), { status: 503 });
      if (err instanceof Anthropic.APIError) {
        console.error(`Übungen-KI: Fehler ${err.status} ${String(err.message).slice(0, 300)}`);
        throw Object.assign(new Error('Die KI konnte gerade keine Aufgaben erstellen'), { status: 502 });
      }
      throw Object.assign(new Error('Die KI ist gerade nicht erreichbar'), { status: 502 });
    }
    if (response.stop_reason === 'refusal') throw Object.assign(new Error('Zu diesem Wunsch erstellt die KI keine Aufgaben – bitte anders formulieren'), { status: 422 });
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw Object.assign(new Error('Die KI-Antwort war unverständlich – bitte nochmal versuchen'), { status: 502 });
    }
    const tasks = [];
    for (const [i, t] of (data.tasks ?? []).slice(0, MAX_TASKS).entries()) {
      const c = cleanTask(t, i);
      if (!c.error) tasks.push(draftOf(c));
    }
    if (!tasks.length) throw Object.assign(new Error('Die KI hat keine brauchbaren Aufgaben geliefert – bitte nochmal versuchen'), { status: 502 });
    return { title: clean(data.title, 80) || 'Übung', emoji: [...clean(data.emoji, 8)].slice(0, 2).join('') || '📝', tasks };
  }
}

/** gespeicherte Form → Form zum Bearbeiten (Lösung bei choice als Text) */
function draftOf(t) {
  const choices = Array.isArray(t.choices) ? t.choices : JSON.parse(t.choices);
  const answers = String(t.answer).split('|');
  return {
    kind: t.kind,
    question: t.question,
    choices,
    answer: t.kind === 'choice' ? choices[Number(answers[0])] : t.kind === 'truefalse' ? (answers[0] === 'true' ? 'wahr' : 'falsch') : answers[0],
    alternatives: t.kind === 'text' || t.kind === 'number' ? answers.slice(1) : [],
    hint: t.hint,
    explanation: t.explanation,
  };
}

// --- Schnittstelle ------------------------------------------------------------------------------------

const ageOf = (birthday) => {
  if (!birthday) return null;
  const b = new Date(birthday);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) age--;
  return age > 0 && age < 30 ? age : null;
};

export function exercisesRouter(db, { auth, member, publish, push, generator }) {
  const router = Router();
  const base = '/api/families/:familyId/exercises';
  const managers = (req, res, next) => (isManager(req.role) ? next() : res.status(403).json({ error: 'Das machen die Eltern' }));
  const changed = (familyId) => publish(familyId, 'exercises');
  const parentIds = (familyId) => db.prepare("SELECT user_id FROM memberships WHERE family_id = ? AND role IN ('admin', 'parent')").all(familyId).map((r) => r.user_id);
  const firstName = (id) => db.prepare('SELECT name FROM users WHERE id = ?').get(id)?.name.split(' ')[0] ?? '';

  const summary = (set) => {
    const s = db.prepare('SELECT COUNT(*) AS total, SUM(correct IS NOT NULL) AS done, COALESCE(SUM(correct), 0) AS correct FROM exercise_tasks WHERE set_id = ?').get(set.id);
    return { ...set, total: s.total, done: s.done ?? 0, correct: s.correct, earned: s.correct * set.points };
  };
  const findSet = (req, res) => {
    const set = db.prepare('SELECT * FROM exercise_sets WHERE family_id = ? AND id = ?').get(req.familyId, Number(req.params.setId));
    if (!set || (!isManager(req.role) && set.member_id !== req.user.id)) {
      res.status(404).json({ error: 'Übung nicht gefunden' });
      return null;
    }
    return set;
  };
  /** Aufgabe für die Ansicht – Kinder bekommen Lösung und Erklärung erst, wenn die Aufgabe fertig ist */
  const taskView = (t, full) => {
    const final = t.correct !== null;
    const view = {
      id: t.id, kind: t.kind, question: t.question, choices: JSON.parse(t.choices),
      attempts: t.attempts, given: t.given, correct: t.correct === null ? null : Boolean(t.correct), final,
      hint: t.attempts > 0 || full ? t.hint : '',
    };
    if (final || full) Object.assign(view, { solution: solutionText(t), explanation: t.explanation });
    if (full) Object.assign(view, { draft: draftOf(t), repeat: Boolean(t.origin_id) });
    return view;
  };

  /**
   * Früher falsch beantwortete Aufgaben eines Kindes im selben Fach, die noch nicht wiederholt wurden.
   * Wiederholungen zeigen über origin_id auf die erste Aufgabe; zählt nur die jeweils neueste Fassung –
   * ist sie richtig gelöst oder noch offen, ist die Aufgabe erledigt bzw. schon eingeplant.
   */
  const repeatsFor = (familyId, memberId, subject, limit = MAX_REPEATS) => db.prepare(`
    SELECT t.*, COALESCE(t.origin_id, t.id) AS root FROM exercise_tasks t JOIN exercise_sets s ON s.id = t.set_id
    WHERE s.family_id = ? AND s.member_id = ? AND s.subject = ? AND t.correct = 0
      AND NOT EXISTS (SELECT 1 FROM exercise_tasks u JOIN exercise_sets us ON us.id = u.set_id
        WHERE us.family_id = s.family_id AND us.member_id = s.member_id AND u.id > t.id AND COALESCE(u.origin_id, u.id) = COALESCE(t.origin_id, t.id))
    ORDER BY t.id LIMIT ?`).all(familyId, memberId, subject, limit);

  router.get(`${base}/ai`, auth, member, managers, (req, res) => res.json({ enabled: Boolean(generator?.enabled) }));

  router.get(base, auth, member, (req, res) => {
    const rows = isManager(req.role)
      ? db.prepare('SELECT * FROM exercise_sets WHERE family_id = ? ORDER BY id DESC LIMIT 200').all(req.familyId)
      : db.prepare('SELECT * FROM exercise_sets WHERE family_id = ? AND member_id = ? ORDER BY id DESC LIMIT 200').all(req.familyId, req.user.id);
    res.json(rows.map(summary));
  });

  // Wie viele falsche Aufgaben je Kind zum Wiederholen anstehen: ?member_ids=1,2&subject=Mathe → { counts: { 1: 3 } }
  router.get(`${base}/repeats`, auth, member, managers, (req, res) => {
    const subject = clean(req.query.subject, 60);
    const counts = {};
    for (const id of String(req.query.member_ids ?? '').split(',').map(Number).filter(Boolean)) {
      counts[id] = repeatsFor(req.familyId, id, subject).length;
    }
    res.json({ counts });
  });

  router.get(`${base}/:setId`, auth, member, (req, res) => {
    const set = findSet(req, res);
    if (!set) return;
    const full = isManager(req.role);
    const tasks = db.prepare('SELECT * FROM exercise_tasks WHERE set_id = ? ORDER BY position, id').all(set.id);
    res.json({ ...summary(set), tasks: tasks.map((t) => taskView(t, full)) });
  });

  // Entwurf von der KI { member_id, subject, topic, count, grade }
  router.post(`${base}/generate`, auth, member, managers, async (req, res) => {
    const b = req.body ?? {};
    const count = Math.min(MAX_TASKS, Math.max(1, Number(b.count) || 10));
    const kid = b.member_id ? db.prepare('SELECT u.name, u.birthday FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? AND m.user_id = ?').get(req.familyId, Number(b.member_id)) : null;
    try {
      const draft = await generator.generate({
        subject: clean(b.subject, 60), topic: clean(b.topic, 1500), count, grade: clean(b.grade, 40),
        age: ageOf(kid?.birthday), name: kid?.name.split(' ')[0],
      });
      res.json(draft);
    } catch (err) {
      res.status(err.status ?? 500).json({ error: err.message });
    }
  });

  // Speichern und zuweisen { member_ids, title, subject, emoji, points, request, tasks }
  router.post(base, auth, member, managers, (req, res) => {
    const b = req.body ?? {};
    const title = clean(b.title, 80);
    if (!title) return res.status(400).json({ error: 'Bitte einen Titel angeben' });
    const ids = [...new Set((Array.isArray(b.member_ids) ? b.member_ids : [b.member_id]).map(Number))].filter(Boolean);
    const valid = ids.filter((id) => db.prepare('SELECT 1 FROM memberships WHERE family_id = ? AND user_id = ?').get(req.familyId, id));
    if (!valid.length) return res.status(400).json({ error: 'Für wen ist die Übung?' });
    if (!Array.isArray(b.tasks) || !b.tasks.length) return res.status(400).json({ error: 'Die Übung hat noch keine Aufgaben' });
    if (b.tasks.length > MAX_TASKS) return res.status(400).json({ error: `Höchstens ${MAX_TASKS} Aufgaben` });
    const tasks = [];
    for (const [i, t] of b.tasks.entries()) {
      const c = cleanTask(t, i);
      if (c.error) return res.status(400).json(c);
      tasks.push(c);
    }
    const points = Math.min(100, Math.max(0, Number.isInteger(Number(b.points)) ? Number(b.points) : 1));
    const emoji = [...clean(b.emoji, 8)].slice(0, 2).join('') || '📝';
    const created = [];
    const counts = [];
    db.exec('BEGIN');
    try {
      for (const memberId of valid) {
        const { lastInsertRowid: setId } = db.prepare('INSERT INTO exercise_sets (family_id, member_id, title, subject, emoji, points, request, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(req.familyId, memberId, title, clean(b.subject, 60), emoji, points, clean(b.request, 1500), req.user.id);
        // früher falsch beantwortete Aufgaben zufällig dazwischenmischen (nie als erste Aufgabe)
        const list = tasks.map((t) => ({ ...t, choices: JSON.stringify(t.choices), origin: null }));
        if (b.repeats !== false) {
          const room = Math.max(0, MAX_TASKS - list.length);
          for (const r of repeatsFor(req.familyId, memberId, clean(b.subject, 60), Math.min(MAX_REPEATS, room))) {
            list.splice(1 + Math.floor(Math.random() * list.length), 0, { ...r, origin: r.root });
          }
        }
        const insert = db.prepare('INSERT INTO exercise_tasks (set_id, position, kind, question, choices, answer, hint, explanation, origin_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        list.forEach((t, i) => insert.run(setId, i, t.kind, t.question, t.choices, t.answer, t.hint, t.explanation, t.origin));
        counts.push(list.length);
        created.push(Number(setId));
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    changed(req.familyId);
    for (const [i, memberId] of valid.entries()) {
      if (memberId === req.user.id) continue;
      push?.notify([memberId], { title: `${emoji} Neue Übung: ${title}`, body: `${counts[i]} Aufgaben${points ? ` · ${points} ${points === 1 ? 'Punkt' : 'Punkte'} pro richtiger Antwort` : ''}`, path: `/uebungen/${created[i]}` });
    }
    res.status(201).json(created.map((id) => summary(db.prepare('SELECT * FROM exercise_sets WHERE id = ?').get(id))));
  });

  router.delete(`${base}/:setId`, auth, member, managers, (req, res) => {
    const set = findSet(req, res);
    if (!set) return;
    db.prepare('DELETE FROM exercise_sets WHERE id = ?').run(set.id);
    changed(req.familyId);
    res.status(204).end();
  });

  // Antwort des Kindes { given }
  router.post(`${base}/:setId/tasks/:taskId/answer`, auth, member, (req, res) => {
    const set = findSet(req, res);
    if (!set) return;
    if (set.member_id !== req.user.id) return res.status(403).json({ error: 'Diese Übung ist für jemand anderen' });
    const task = db.prepare('SELECT * FROM exercise_tasks WHERE set_id = ? AND id = ?').get(set.id, Number(req.params.taskId));
    if (!task) return res.status(404).json({ error: 'Aufgabe nicht gefunden' });
    if (task.correct !== null) return res.status(409).json({ error: 'Diese Aufgabe ist schon fertig' });
    const given = clean(req.body?.given, 200);
    if (given === '') return res.status(400).json({ error: 'Bitte eine Antwort eingeben' });
    const right = isCorrect(task, given);
    const attempts = task.attempts + 1;
    const final = right || attempts >= MAX_ATTEMPTS;
    db.prepare("UPDATE exercise_tasks SET given = ?, attempts = ?, correct = ?, answered_at = datetime('now') WHERE id = ?")
      .run(given, attempts, final ? Number(right) : null, task.id);
    if (right && set.points > 0) {
      awardPoints(db, {
        familyId: req.familyId, userId: set.member_id, source: 'exercise', ref: `exercise:${task.id}`,
        reason: `${set.emoji} ${set.title}`, amount: set.points, approved: true, publish, by: set.created_by,
      });
    }
    // alles beantwortet → fertig, Eltern bekommen Bescheid
    const open = db.prepare('SELECT COUNT(*) AS n FROM exercise_tasks WHERE set_id = ? AND correct IS NULL').get(set.id).n;
    if (!open && !set.finished_at) {
      db.prepare("UPDATE exercise_sets SET finished_at = datetime('now') WHERE id = ?").run(set.id);
      const s = summary(set);
      push?.notify(parentIds(req.familyId).filter((id) => id !== set.member_id), {
        title: `${set.emoji} ${firstName(set.member_id)} hat „${set.title}“ fertig`,
        body: `${s.correct} von ${s.total} richtig${set.points ? ` · +${s.earned} Punkte` : ''}`,
        path: `/uebungen/${set.id}`,
      });
    }
    changed(req.familyId);
    const updated = db.prepare('SELECT * FROM exercise_tasks WHERE id = ?').get(task.id);
    res.json({ task: taskView(updated, false), points: right ? set.points : 0, finished: !open });
  });

  return router;
}

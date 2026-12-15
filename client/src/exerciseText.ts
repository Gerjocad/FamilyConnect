// Aufgaben aus dem Chat einfügen: liest den Textblock, den Claude im Chat schreibt (Format siehe CLAUDE.md).
//
//   Titel: Plus & Minus mit rationalen Zahlen
//   Symbol: ➕
//
//   1. (−7) + (−5)
//   Art: Zahl
//   Lösung: -12
//   Tipp: …
//   Erklärung: …
//
//   2. Welche Zahl ist am kleinsten?
//   Art: Auswahl
//   Antworten: -3 | -5 | 0,5
//   Lösung: -5
import type { Draft, DraftTask, ExerciseKind } from './exercises';

export interface ParsedExercises { title: string; emoji: string; subject: string; tasks: DraftTask[]; errors: string[] }

const KEYS: Record<string, string> = {
  titel: 'title', symbol: 'emoji', emoji: 'emoji', fach: 'subject',
  frage: 'question', aufgabe: 'question', art: 'kind', typ: 'kind',
  antworten: 'choices', auswahl: 'choices', optionen: 'choices',
  'lösung': 'answer', loesung: 'answer', richtig: 'answer', 'richtige antwort': 'answer',
  'auch richtig': 'alternatives', alternativen: 'alternatives',
  tipp: 'hint', hinweis: 'hint', 'erklärung': 'explanation', erklaerung: 'explanation',
};
const KEY_RE = new RegExp(`^(${Object.keys(KEYS).sort((a, b) => b.length - a.length).join('|')})\\s*:\\s*(.*)$`, 'i');
const TASK_RE = /^(?:aufgabe\s*)?(\d{1,2})\s*[.):]\s+(.*)$/i;
const NUMBER_RE = /^[+\-−–]?\s*\(?\s*[+\-−–]?\d[\d\s.,]*(\/\s*[+\-−–]?\d[\d.,]*)?\s*\)?$/;

function kindOf(value: string): ExerciseKind | null {
  const v = value.toLowerCase().replace(/\s/g, '');
  if (/^(zahl|number|rechnen)/.test(v)) return 'number';
  if (/^(auswahl|choice|multiplechoice|mc|ankreuzen)/.test(v)) return 'choice';
  if (/^(wahr|richtig|truefalse|stimmt)/.test(v)) return 'truefalse';
  if (/^(wort|text|begriff)/.test(v)) return 'text';
  return null;
}

const truth = (v: string) => {
  const t = v.toLowerCase().trim().replace(/[.!]$/, '');
  if (['wahr', 'richtig', 'ja', 'true', 'stimmt'].includes(t)) return 'wahr';
  if (['falsch', 'nein', 'false', 'stimmt nicht'].includes(t)) return 'falsch';
  return null;
};

const split = (v: string) => v.split(/\s*[|;]\s*/).map((x) => x.trim()).filter(Boolean);

interface Raw { question: string[]; kind: string; choices: string[]; answer: string; alternatives: string[]; hint: string[]; explanation: string[]; no: number }

function finish(raw: Raw): { task?: DraftTask; error?: string } {
  const where = `Aufgabe ${raw.no}`;
  const question = raw.question.join('\n').trim();
  if (!question) return { error: `${where}: keine Frage gefunden` };
  let answer = raw.answer.trim();
  if (!answer) return { error: `${where}: „Lösung:“ fehlt` };
  let kind = kindOf(raw.kind);
  if (raw.kind && !kind) return { error: `${where}: Art „${raw.kind}“ unbekannt (Zahl, Auswahl, Wahr/Falsch oder Wort)` };
  kind ??= raw.choices.length ? 'choice' : truth(answer) ? 'truefalse' : NUMBER_RE.test(answer) ? 'number' : 'text';
  const task: DraftTask = { kind, question, choices: [], answer, alternatives: raw.alternatives, hint: raw.hint.join(' ').trim(), explanation: raw.explanation.join(' ').trim() };
  if (kind === 'choice') {
    if (raw.choices.length < 2) return { error: `${where}: bei „Auswahl“ braucht es „Antworten: a | b | c“` };
    task.choices = raw.choices.slice(0, 6);
    const letter = /^([a-f])\)?$/i.exec(answer);
    if (letter && !task.choices.includes(answer)) answer = task.choices['abcdef'.indexOf(letter[1].toLowerCase())] ?? answer;
    const hit = task.choices.find((c) => c.toLowerCase() === answer.toLowerCase());
    if (!hit) return { error: `${where}: die Lösung „${answer}“ steht nicht bei den Antworten` };
    task.answer = hit;
  } else if (kind === 'truefalse') {
    const t = truth(answer);
    if (!t) return { error: `${where}: Lösung muss „wahr“ oder „falsch“ sein` };
    task.answer = t;
  } else if (kind === 'number' && !NUMBER_RE.test(answer)) {
    return { error: `${where}: Lösung „${answer}“ ist keine Zahl` };
  }
  return { task };
}

function fromJson(text: string): ParsedExercises | null {
  try {
    const d = JSON.parse(text) as Partial<Draft> & { subject?: string };
    if (!Array.isArray(d.tasks)) return null;
    const tasks = d.tasks.map((t) => ({ kind: t.kind, question: t.question ?? '', choices: t.choices ?? [], answer: String(t.answer ?? ''), alternatives: t.alternatives ?? [], hint: t.hint ?? '', explanation: t.explanation ?? '' }));
    return { title: d.title ?? '', emoji: d.emoji ?? '', subject: d.subject ?? '', tasks, errors: [] };
  } catch {
    return null;
  }
}

export function parseExerciseText(input: string): ParsedExercises {
  const text = input.replace(/\r/g, '').trim();
  if (text.startsWith('{')) {
    const json = fromJson(text);
    if (json) return json;
  }
  const out: ParsedExercises = { title: '', emoji: '', subject: '', tasks: [], errors: [] };
  let cur: Raw | null = null;
  let field: keyof Raw | null = null;
  const close = () => {
    if (!cur) return;
    const { task, error } = finish(cur);
    if (task) out.tasks.push(task);
    if (error) out.errors.push(error);
    cur = null;
  };

  for (const rawLine of text.split('\n')) {
    // Markdown aus dem Chat entfernen (**fett**, Überschriften, Codeblöcke)
    const line = rawLine.replace(/\*\*|__/g, '').replace(/^#+\s*/, '').trim();
    if (!line || line.startsWith('```') || /^-{3,}$/.test(line)) { if (field === 'question' && cur?.question.length) field = null; continue; }
    const key = KEY_RE.exec(line);
    const start = !key && TASK_RE.exec(line);
    if (start) {
      close();
      cur = { question: [start[2]], kind: '', choices: [], answer: '', alternatives: [], hint: [], explanation: [], no: Number(start[1]) };
      field = 'question';
      continue;
    }
    if (key) {
      const name = KEYS[key[1].toLowerCase()];
      const value = key[2].trim();
      if (!cur) {
        if (name === 'title') out.title = value;
        else if (name === 'emoji') out.emoji = value;
        else if (name === 'subject') out.subject = value;
        else if (name === 'question') { cur = { question: [value], kind: '', choices: [], answer: '', alternatives: [], hint: [], explanation: [], no: out.tasks.length + out.errors.length + 1 }; field = 'question'; }
        continue;
      }
      if (name === 'question') { if (cur.question.length && cur.answer) { close(); cur = { question: [value], kind: '', choices: [], answer: '', alternatives: [], hint: [], explanation: [], no: out.tasks.length + out.errors.length + 1 }; } else cur.question = [value]; field = 'question'; }
      else if (name === 'kind') { cur.kind = value; field = null; }
      else if (name === 'choices') { cur.choices = split(value); field = 'choices'; }
      else if (name === 'answer') { cur.answer = value; field = null; }
      else if (name === 'alternatives') { cur.alternatives = split(value); field = null; }
      else if (name === 'hint') { cur.hint = [value]; field = 'hint'; }
      else if (name === 'explanation') { cur.explanation = [value]; field = 'explanation'; }
      continue;
    }
    if (!cur) continue;
    // Folgezeilen: Antworten als Liste („- 3“ oder „a) 3“), sonst Text fortsetzen
    const item = /^(?:[-•*]|[a-f][).])\s*(.+)$/i.exec(line);
    if (field === 'choices' && item) cur.choices.push(item[1].trim());
    else if (field === 'question' || field === 'hint' || field === 'explanation') cur[field].push(line);
  }
  close();
  if (!out.tasks.length && !out.errors.length) out.errors.push('Keine Aufgaben gefunden – jede Aufgabe beginnt mit „1.“, „2.“ … und hat eine Zeile „Lösung: …“');
  return out;
}

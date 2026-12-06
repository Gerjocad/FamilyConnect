// Schule: Hilfen für Stundenplan und Klassenarbeiten
import { parseLocal, toDateKey } from './dates';
import type { ExamKind, SchoolExam } from './types';

export interface Period { start: string; end: string }

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];

export const EXAM_KINDS: Record<ExamKind, { label: string; emoji: string }> = {
  exam: { label: 'Klassenarbeit', emoji: '📝' },
  test: { label: 'Test', emoji: '✏️' },
  presentation: { label: 'Referat', emoji: '🎤' },
  other: { label: 'Sonstiges', emoji: '📌' },
};

const SUBJECT_COLORS: [RegExp, string][] = [
  [/mathe/i, '#1c7ed6'], [/deutsch/i, '#e03131'], [/englisch/i, '#7048e8'], [/franz|spanisch|latein|türk/i, '#ae3ec9'],
  [/sport/i, '#2f9e44'], [/musik/i, '#f08c00'], [/kunst/i, '#e8590c'], [/bio/i, '#37b24d'], [/physik|chemie|nawi|technik/i, '#0c8599'],
  [/religion|ethik|reli/i, '#a07a3b'], [/geschichte|erdkunde|geo|politik|sachkunde|gesell/i, '#c2255c'], [/info/i, '#495057'],
];
const FALLBACK = ['#1971c2', '#d6336c', '#5f3dc4', '#099268', '#e67700', '#3b5bdb'];

export function subjectColor(subject: string) {
  const hit = SUBJECT_COLORS.find(([re]) => re.test(subject));
  if (hit) return hit[1];
  let h = 0;
  for (const c of subject.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

/** Note als Zahl: „2+“ → 1,7, „2-“ → 2,3, „2,5“ → 2,5; nur 1–6 */
export function gradeValue(grade: string): number | null {
  const m = grade.trim().replace(',', '.').match(/^([1-6](?:\.\d+)?)\s*([+-])?$/);
  if (!m) return null;
  const v = Number(m[1]) + (m[2] === '+' ? -0.3 : m[2] === '-' ? 0.3 : 0);
  return Math.min(6, Math.max(0.7, v));
}

export function average(exams: SchoolExam[]) {
  const values = exams.map((e) => gradeValue(e.grade)).filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export const formatGrade = (v: number) => v.toFixed(1).replace('.', ',');

export function daysUntil(date: string, today = new Date()) {
  return Math.round((parseLocal(date).getTime() - parseLocal(toDateKey(today)).getTime()) / 86_400_000);
}

export function countdown(days: number) {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === 2) return 'übermorgen';
  if (days < 0) return days === -1 ? 'gestern' : `vor ${-days} Tagen`;
  return `in ${days} Tagen`;
}

/** Wochentag 1–5 (Mo–Fr), am Wochenende null */
export function schoolDay(d = new Date()) {
  const wd = d.getDay();
  return wd >= 1 && wd <= 5 ? wd : null;
}

/** Nummer der laufenden Stunde (1-basiert) oder null */
export function currentPeriod(periods: Period[], d = new Date()) {
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const i = periods.findIndex((p) => hm >= p.start && hm < p.end);
  return i < 0 ? null : i + 1;
}

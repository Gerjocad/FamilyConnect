// Urlaube und Ferien als leichte Einfärbung im Kalender – überschneiden sich mehrere,
// teilt sich das Feld in Hälften, Drittel …
import type { Member, Vacation } from './types';

export const SCHOOL_HOLIDAY_COLOR = '#20c997';
/** Auswahl im Formular: Ferien-Grün meiden, damit Urlaub davon unterscheidbar bleibt */
export const VACATION_COLORS = ['#1c7ed6', '#e8590c', '#7048e8', '#c2255c', '#2f9e44', '#f59f00'];

export function vacationColor(vacation: Vacation, member: (id: number) => Member | undefined) {
  return vacation.color || member(vacation.member_ids[0])?.color || VACATION_COLORS[0];
}

export const vacationsOn = (vacations: Vacation[], date: string) =>
  vacations.filter((v) => v.start_date <= date && date <= v.end_date);

/** Hintergrund mit gleich breiten, leicht getönten Streifen je Markierung */
export function markBackground(colors: string[]): string | undefined {
  if (!colors.length) return undefined;
  // #rrggbb + Deckkraft 16 % (0x29) – funktioniert auch in Browsern ohne color-mix
  const tint = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? `${c}29` : `color-mix(in srgb, ${c} 16%, transparent)`);
  if (colors.length === 1) return `linear-gradient(${tint(colors[0])}, ${tint(colors[0])})`;
  const step = 100 / colors.length;
  const stops = colors.map((c, i) => `${tint(c)} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`);
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

// --- Termine, die nur einen eingetragenen Urlaub doppeln (gleiche Regel wie server/src/vacationMatch.js) ---
const GENERIC = new Set(['urlaub', 'ferien', 'frei', 'papa', 'mama', 'baba', 'anne', 'im', 'in', 'nach', 'der', 'die', 'das', 'und']);
const titleWords = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9ß]+/).filter((w) => w.length > 1);

/** z. B. Urlaub „Urlaub“ für Papa und Termin „Papa Urlaub“ → true (Termin nicht zusätzlich zeigen) */
export function eventDuplicatesVacation(eventTitle: string, vacation: Vacation, firstName: (id: number) => string, allNames: string[]) {
  const e = titleWords(eventTitle);
  if (!e.length) return false;
  const v = titleWords(vacation.title);
  const own = new Set(vacation.member_ids.flatMap((id) => titleWords(firstName(id))));
  const others = new Set(allNames.flatMap(titleWords).filter((n) => !own.has(n)));
  if (vacation.member_ids.length && e.some((w) => others.has(w))) return false;
  const allowed = new Set([...v, ...own, ...GENERIC]);
  return (v.length > 0 && v.every((w) => e.includes(w))) || e.every((w) => allowed.has(w));
}

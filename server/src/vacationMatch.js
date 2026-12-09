// Ist ein Termin nur die Doppelung eines eingetragenen Urlaubs? (z. B. Urlaub „Urlaub“ für Papa und ein Termin
// „Papa Urlaub“ aus dem Google-Kalender) – dann wird der Termin im Kalender nicht zusätzlich angezeigt.
// Gleiche Regel im Client: client/src/vacations.ts (eventDuplicatesVacation)

// Wörter, die in so einem Termin vorkommen dürfen, ohne dass der Titel „mehr“ sagt
const GENERIC = new Set(['urlaub', 'ferien', 'frei', 'papa', 'mama', 'baba', 'anne', 'im', 'in', 'nach', 'der', 'die', 'das', 'und']);

export const titleWords = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9ß]+/).filter((w) => w.length > 1);

/**
 * vacation: { title, member_ids }, firstName(id) → Vorname, otherNames: Vornamen aller Familienmitglieder
 * Passt, wenn alle Wörter des Urlaubs im Termin stehen oder der Termin nur aus Urlaubs-Wörtern, Namen der
 * Urlauber und allgemeinen Wörtern besteht – und kein anderes Familienmitglied im Termin genannt wird.
 */
export function eventDuplicatesVacation(eventTitle, vacation, firstName, allNames) {
  const e = titleWords(eventTitle);
  if (!e.length) return false;
  const v = titleWords(vacation.title);
  const own = new Set((vacation.member_ids ?? []).flatMap((id) => titleWords(firstName(id))));
  const others = new Set(allNames.flatMap(titleWords).filter((n) => !own.has(n)));
  if (vacation.member_ids?.length && e.some((w) => others.has(w))) return false;
  const allowed = new Set([...v, ...own, ...GENERIC]);
  return (v.length > 0 && v.every((w) => e.includes(w))) || e.every((w) => allowed.has(w));
}

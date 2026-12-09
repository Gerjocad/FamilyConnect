// Einkaufszettel als Text einfügen (eine Zeile = ein Artikel) → Einträge mit Menge.
//   „4 Margarine“ → Margarine · 4        „2 300g Milch“ → Milch · 2 × 300 g
//   „4mal 2 Kiwis“ → Kiwis · 4 × 2       „Croissant“ → Croissant
//   auch: „2x Milch“, „500 g Hack“, „1,5 l Wasser“, „Milch 2x“, „Eier (10)“, „- Brot“, „☐ Käse“

const UNITS: [RegExp, string][] = [
  [/^(kg|kilo|kilogramm)$/i, 'kg'], [/^(g|gr|gramm)$/i, 'g'], [/^(ml)$/i, 'ml'], [/^(l|ltr|liter)$/i, 'l'],
  [/^(stk|stück|st)\.?$/i, 'Stück'], [/^(pck|pkg|pkt|packung|packungen|päckchen|pack)\.?$/i, 'Pck.'],
  [/^(dose|dosen)$/i, 'Dose'], [/^(flasche|flaschen|fl)\.?$/i, 'Flasche'], [/^(bund)$/i, 'Bund'],
  [/^(becher)$/i, 'Becher'], [/^(glas|gläser)$/i, 'Glas'], [/^(netz|netze)$/i, 'Netz'], [/^(beutel|tüte|tüten)$/i, 'Beutel'],
  [/^(kiste|kisten|kasten)$/i, 'Kiste'], [/^(rolle|rollen)$/i, 'Rolle'], [/^(tafel|tafeln)$/i, 'Tafel'],
  [/^(schale|schalen)$/i, 'Schale'], [/^(eimer)$/i, 'Eimer'],
];
const unitOf = (word: string) => UNITS.find(([re]) => re.test(word))?.[1] ?? null;
const TIMES = /^(x|×|mal|\*)$/i;
const NUMBER = /^\d+(?:[.,]\d+)?$/;
// Zahl mit angehängter Einheit oder „mal“: 300g, 1,5l, 4mal, 2x
const GLUED = /^(\d+(?:[.,]\d+)?)([a-zäöü×*.]+)$/i;
// „x2“ am Ende
const TIMES_FIRST = /^[x×](\d+)$/i;

/** Liest so viele Mengen-Stücke wie möglich (von vorn); liefert die Stücke und wie viele Wörter verbraucht wurden */
function readAmount(words: string[]): { pieces: string[]; used: number } {
  const pieces: string[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (TIMES.test(w) && pieces.length) { i++; continue; }
    const tf = TIMES_FIRST.exec(w);
    if (tf) { pieces.push(tf[1]); i++; continue; }
    if (NUMBER.test(w)) {
      const unit = i + 1 < words.length ? unitOf(words[i + 1]) : null;
      if (unit) { pieces.push(`${w} ${unit}`); i += 2; } else { pieces.push(w); i++; }
      continue;
    }
    const g = GLUED.exec(w);
    if (g) {
      const suffix = g[2].replace(/\.$/, '');
      if (TIMES.test(suffix)) { pieces.push(g[1]); i++; continue; }
      const unit = unitOf(suffix);
      if (unit) { pieces.push(`${g[1]} ${unit}`); i++; continue; }
    }
    break;
  }
  return { pieces, used: i };
}

export interface ParsedItem { text: string; quantity: string }

export function parseShoppingLine(raw: string): ParsedItem | null {
  let line = raw
    .replace(/^\s*(?:[-–•*·▪◦✓✔☐☑□]|\[\s?[xX]?\s?\])\s*/, '') // Aufzählungszeichen, Kästchen
    .replace(/^\s*\d+[.)]\s+(?=\D)/, '') // nummerierte Liste „1. Milch“
    .replace(/\s+/g, ' ')
    .trim();
  if (!line) return null;
  // Klammer-Menge am Ende: „Eier (10)“
  let tail = '';
  const paren = /\s*\((\d+(?:[.,]\d+)?\s*[a-zäöü.]*)\)$/i.exec(line);
  if (paren) { tail = paren[1]; line = line.slice(0, paren.index).trim(); }

  const words = line.split(' ');
  let { pieces, used } = readAmount(words);
  let rest = words.slice(used);
  // Menge am Ende: „Milch 2x“, „Hack 500 g“, „Kiwis 4 mal 2“
  if (!pieces.length && rest.length > 1) {
    for (let start = 1; start < rest.length; start++) {
      const end = readAmount(rest.slice(start));
      if (end.pieces.length && end.used === rest.length - start) {
        pieces = end.pieces;
        rest = rest.slice(0, start);
        break;
      }
    }
  }
  const text = rest.join(' ').replace(/^(?:x|×|mal)\s+/i, '').trim();
  if (tail) pieces.push(unitOf(tail.replace(/[\d.,\s]/g, '')) ? tail.replace(/^(\d+(?:[.,]\d+)?)\s*(.*)$/, (_, n, u) => `${n} ${unitOf(u)}`) : tail);
  if (!text) return { text: line, quantity: '' };
  return { text: text.slice(0, 200), quantity: pieces.join(' × ').slice(0, 50) };
}

export const parseShoppingText = (text: string): ParsedItem[] =>
  text.split(/\r?\n/).map(parseShoppingLine).filter((x): x is ParsedItem => x !== null);

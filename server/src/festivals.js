// Feste und besondere Tage für den Kalender – ohne Internet berechnet.
//   brauchtum: Heiligabend, Silvester, Advent, Nikolaus, Fasching, Muttertag, Halloween, St. Martin …
//   islam:     Ramadan, Ramazan Bayramı (Zuckerfest), Kurban Bayramı (Opferfest), Kandil-Nächte …
// Islamische Daten nach dem Umm-al-Qura-Kalender (in Node eingebaut, Intl). Die Bayram-Daten stimmen 2025–2027 mit
// der Diyanet überein; Ramadan-Beginn und Kandil-Nächte können um einen Tag abweichen.
// Dazu ein Symbol für jeden gesetzlichen Feiertag (emojiFor).

export const FESTIVAL_GROUPS = ['brauchtum', 'islam'];

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const addDays = (d, n) => new Date(d.getTime() + n * 86_400_000);

/** Ostersonntag (Gauß/Meeus) */
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

function brauchtum(year) {
  const e = easter(year);
  const christmas = utc(year, 12, 25);
  const fourthAdvent = addDays(christmas, -(christmas.getUTCDay() || 7));
  const may1 = utc(year, 5, 1);
  const mothersDay = addDays(may1, ((7 - may1.getUTCDay()) % 7) + 7);
  return [
    [utc(year, 1, 6), '👑', 'Heilige Drei Könige'],
    [utc(year, 2, 14), '❤️', 'Valentinstag'],
    [addDays(e, -52), '🎭', 'Weiberfastnacht'],
    [addDays(e, -48), '🎭', 'Rosenmontag'],
    [addDays(e, -47), '🎭', 'Faschingsdienstag'],
    [addDays(e, -46), '✝️', 'Aschermittwoch'],
    [addDays(e, -7), '🌿', 'Palmsonntag'],
    [addDays(e, -3), '✝️', 'Gründonnerstag'],
    [e, '🐣', 'Ostersonntag'],
    [mothersDay, '💐', 'Muttertag'],
    [utc(year, 10, 31), '🎃', 'Halloween'],
    [utc(year, 11, 11), '🏮', 'St. Martin'],
    [addDays(fourthAdvent, -21), '🕯️', '1. Advent'],
    [addDays(fourthAdvent, -14), '🕯️', '2. Advent'],
    [addDays(fourthAdvent, -7), '🕯️', '3. Advent'],
    [fourthAdvent, '🕯️', '4. Advent'],
    [utc(year, 12, 6), '🎅', 'Nikolaus'],
    [utc(year, 12, 24), '🎄', 'Heiligabend'],
    [utc(year, 12, 31), '🎆', 'Silvester'],
  ].map(([d, emoji, name]) => ({ date: key(d), emoji, name, group: 'brauchtum' }));
}

// Islamischer Kalender: [Monat, Tag, Tage, Symbol, Name]
const ISLAMIC = [
  [1, 1, 1, '🌙', 'Islamisches Neujahr'],
  [1, 10, 1, '🥣', 'Aşure-Tag'],
  [3, 11, 1, '🕌', 'Mevlid Kandili'],
  [7, 26, 1, '🕌', 'Miraç Kandili'],
  [8, 14, 1, '🕌', 'Berat Kandili'],
  [9, 1, 1, '🌙', 'Ramadan beginnt'],
  [9, 26, 1, '✨', 'Kadir Gecesi'],
  [9, 29, 1, '🌙', 'Arefe (Ramazan Bayramı)'],
  [10, 1, 3, '🍬', 'Ramazan Bayramı (Zuckerfest)'],
  [12, 9, 1, '🌙', 'Arefe (Kurban Bayramı)'],
  [12, 10, 4, '🐑', 'Kurban Bayramı (Opferfest)'],
];
const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'numeric' });

function islam(year) {
  const out = [];
  for (let d = utc(year, 1, 1); d.getUTCFullYear() === year; d = addDays(d, 1)) {
    const parts = Object.fromEntries(hijri.formatToParts(d).map((p) => [p.type, p.value]));
    const month = Number(parts.month), day = Number(parts.day);
    // Regaip Kandili: Donnerstag vor dem ersten Freitag im Receb
    if (month === 7 && day === 1) {
      const thursday = addDays(d, ((5 - d.getUTCDay() + 7) % 7) - 1);
      if (thursday.getUTCFullYear() === year) out.push({ date: key(thursday), emoji: '🕌', name: 'Regaip Kandili', group: 'islam' });
    }
    for (const [m, start, days, emoji, name] of ISLAMIC) {
      // Arefe am 29. Ramadan nur, wenn der Monat keine 30 Tage hat – sonst am 30.
      if (m === 9 && start === 29) {
        const next = Object.fromEntries(hijri.formatToParts(addDays(d, 1)).map((p) => [p.type, p.value]));
        if (month === 9 && Number(next.month) === 10) out.push({ date: key(d), emoji, name, group: 'islam' });
        continue;
      }
      if (month === m && day >= start && day < start + days) {
        const n = day - start + 1;
        out.push({ date: key(d), emoji, name: days > 1 ? `${name} – ${n}. Tag` : name, group: 'islam' });
      }
    }
  }
  return out;
}

const cache = new Map();
/** Alle Feste eines Jahres, sortiert: [{ date, emoji, name, group }] */
export function festivalsFor(year, groups = FESTIVAL_GROUPS) {
  if (!cache.has(year)) cache.set(year, [...brauchtum(year), ...islam(year)].sort((a, b) => a.date.localeCompare(b.date)));
  return cache.get(year).filter((f) => groups.includes(f.group));
}

// Symbole für die gesetzlichen Feiertage (Namen von openholidaysapi.org)
const HOLIDAY_EMOJI = [
  [/neujahr/i, '🎆'], [/drei könige|epiphan/i, '👑'], [/frauentag/i, '💜'], [/karfreitag/i, '✝️'],
  [/ostern|oster/i, '🐣'], [/arbeit|1\. mai|maifeiertag/i, '🛠️'], [/himmelfahrt/i, '☁️'], [/pfingst/i, '🕊️'],
  [/fronleichnam/i, '⛪'], [/friedensfest/i, '🕊️'], [/mariä|maria/i, '⛪'], [/kindertag/i, '🧒'],
  [/einheit/i, '🇩🇪'], [/reformation/i, '📜'], [/allerheiligen/i, '🕯️'], [/buß|bettag/i, '🙏'],
  [/weihnacht|christtag|stephan/i, '🎄'], [/befreiung|kriegsende/i, '🕊️'],
];
export const emojiFor = (name) => HOLIDAY_EMOJI.find(([re]) => re.test(name))?.[1] ?? '🎉';

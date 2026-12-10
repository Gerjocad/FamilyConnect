// Suche nach Fahrzeugtyp über HSN/TSN (Fahrzeugschein Feld 2.1 und 2.2).
// Quelle: Kraftfahrt-Bundesamt, „Verzeichnis der Hersteller und Typen … (Klasse M)“ (SV 4.2), kostenloser Download.
// Das Verzeichnis darf nicht weiterverbreitet werden – deshalb liegt es nicht im Repo: Der Server lädt es selbst
// beim KBA, wandelt es mit `pdftotext` (poppler-utils) um und hält nur eine eigene Kopie im Datenordner.
import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

export const KBA_URL = 'https://www.kba.de/SharedDocs/Downloads/DE/SV/sv42_pdf.pdf?__blob=publicationFile';
const MAX_AGE_DAYS = 180; // erscheint halbjährlich

/** Kraftstoff-Codes aus dem KBA-Verzeichnis (SV 1) */
export const FUEL = {
  '0001': 'Benzin', '0002': 'Diesel', '0004': 'Elektro', '0005': 'Erdgas', '0006': 'Benzin/Autogas',
  '0007': 'Benzin/Erdgas', '0008': 'Hybrid (Benzin)', '0009': 'Erdgas', '0010': 'Hybrid (Diesel)',
  '0015': 'Wasserstoff', '0023': 'Benzin/Ethanol', '0025': 'Plug-in-Hybrid (Benzin)',
  '0026': 'Plug-in-Hybrid (Diesel)', '0039': 'Hybrid (Benzin/Autogas)',
};

/**
 * Zeilen aus `pdftotext -layout` lesen. Spalten sind durch mindestens zwei Leerzeichen getrennt:
 * HSN, TSN, Hersteller, [Marke], Handelsname, Datum, Klasse, [Aufbau], Kraftstoff, kW, cm³, …
 * → Map „HSN TSN“ → [{ manufacturer, brand, name, since, fuel, kw, ccm }]
 */
export function parseKbaText(text) {
  const index = {};
  for (const line of text.split('\n')) {
    const m = /^(\d{4}) +([0-9A-Z]{3}) {2,}(.+)$/.exec(line.trimEnd());
    if (!m) continue;
    const cells = m[3].split(/ {2,}/);
    const d = cells.findIndex((c) => /^\d{2}\.\d{2}\.\d{4}$/.test(c));
    if (d < 1) continue;
    const head = cells.slice(0, d);
    const [manufacturer, brand, name] = head.length >= 3 ? [head[0], head[1], head.slice(2).join(' ')] : head.length === 2 ? [head[0], '', head[1]] : ['', '', head[0]];
    const tail = cells.slice(d + 1);
    // Klasse, dann (optional) Aufbau, dann der 4-stellige Kraftstoff-Code
    const code = (v) => /^\d{4}$/.test(v ?? '');
    const i = code(tail[2]) && (!code(tail[1]) || FUEL[tail[2]]) ? 2 : 1;
    const fuel = code(tail[i]) ? tail[i] : null;
    const num = (v) => (/^\d+$/.test(v ?? '') ? Number(v) : null);
    const [y, mo, da] = [cells[d].slice(6), cells[d].slice(3, 5), cells[d].slice(0, 2)];
    (index[`${m[1]} ${m[2]}`] ??= []).push({
      manufacturer: manufacturer.trim(), brand: brand.trim(), name: name.trim(), since: `${y}-${mo}-${da}`,
      fuel: fuel ? FUEL[fuel] ?? null : null, kw: fuel ? num(tail[i + 1]) : null, ccm: fuel ? num(tail[i + 2]) : null,
    });
  }
  return index;
}

/** Ford / Mercedes / andere – für den passenden Wartungsplan */
export function makeOf(entry) {
  const t = `${entry.manufacturer} ${entry.brand}`.toUpperCase();
  if (/FORD/.test(t)) return 'ford';
  if (/MERCEDES|DAIMLER/.test(t)) return 'mercedes';
  return 'other';
}

const run = promisify(execFile);

async function downloadAndParse(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`KBA antwortet mit ${res.status}`);
  const pdf = join(tmpdir(), `kba-sv42-${process.pid}.pdf`);
  await writeFile(pdf, Buffer.from(await res.arrayBuffer()));
  const { stdout } = await run('pdftotext', ['-layout', '-enc', 'UTF-8', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 });
  const index = parseKbaText(stdout);
  if (Object.keys(index).length < 1000) throw new Error('KBA-Verzeichnis konnte nicht gelesen werden');
  return index;
}

/**
 * Typen-Verzeichnis mit Zwischenspeicher im Datenordner.
 * `load` lässt sich für Tests ersetzen.
 */
export class KbaTypes {
  constructor({ cacheFile, url = KBA_URL, load = downloadAndParse } = {}) {
    this.cacheFile = cacheFile;
    this.url = url;
    this.load = load;
    this.index = null;
    this.pending = null;
  }

  async #ensure() {
    if (this.index) return this.index;
    this.pending ??= (async () => {
      if (this.cacheFile) {
        try {
          const info = await stat(this.cacheFile);
          const index = JSON.parse(await readFile(this.cacheFile, 'utf8'));
          // veraltet? im Hintergrund neu laden, bis dahin die alte Liste nutzen
          if (Date.now() - info.mtimeMs > MAX_AGE_DAYS * 86_400_000) void this.#refresh().catch(() => {});
          return index;
        } catch { /* noch keine Kopie */ }
      }
      return this.#refresh();
    })().then((index) => (this.index = index)).finally(() => { this.pending = null; });
    return this.pending;
  }

  async #refresh() {
    const index = await this.load(this.url);
    if (this.cacheFile) {
      await mkdir(dirname(this.cacheFile), { recursive: true });
      await writeFile(`${this.cacheFile}.tmp`, JSON.stringify(index));
      await rename(`${this.cacheFile}.tmp`, this.cacheFile);
    }
    this.index = index;
    return index;
  }

  /** HSN „8566“, TSN „ABC“ (Feld 2.2 darf länger sein – zählt sind die ersten drei Zeichen) */
  async lookup(hsn, tsn) {
    const h = String(hsn ?? '').replace(/\s/g, '');
    const t = String(tsn ?? '').replace(/\s/g, '').toUpperCase().slice(0, 3);
    if (!/^\d{4}$/.test(h) || !/^[0-9A-Z]{3}$/.test(t)) return null;
    const index = await this.#ensure();
    return (index[`${h} ${t}`] ?? []).map((e) => ({ ...e, make: makeOf(e) }));
  }
}

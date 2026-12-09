// Wanddisplay (z. B. altes Fire-Tablet): eigener Lese-Zugang per Link ohne Anmeldung.
// Der Admin legt einen Code an (am Tablet unter /wand eintippen) und kann ihn jederzeit widerrufen. Über den Link gibt es nur
// eine fertig zusammengestellte Übersicht – keine Schreibrechte, keine Kontaktdaten, keine Wünsche.
import { emojiFor, festivalsFor } from './festivals.js';
import { eventDuplicatesVacation } from './vacationMatch.js';
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { serialize } from './crud.js';
import { violations } from './climate.js';
import { localKey, localStamp, occurrences } from './occurrences.js';
import { RESOURCES } from './resources.js';
import { wallHiddenFeedIds } from './calendarFeeds.js';
import { activeIn, budgetCarries } from './finance.js';
import { TuyaError } from './tuya.js';

const EVENTS = RESOURCES.find((r) => r.path === 'events');
/** abgesagt: der ganze Termin oder nur dieser Tag einer Serie */
export const isCancelled = (o) => Boolean(o.event.cancelled || o.event.cancelled_dates?.includes(localKey(o.start)));
const VACATIONS = RESOURCES.find((r) => r.path === 'vacations');
const RAINY = 50;
// Näherungs-/Lichtsensor am Display: auswählbare Werte in der App
export const SLEEP_OPTIONS = [0, 30, 60, 120, 300, 600];
export const DARK_LUX_OPTIONS = [5, 10, 15, 30, 50];
// Hell erst deutlich über der Dunkel-Schwelle – sonst flackert es in der Dämmerung hin und her
const LIGHT_FACTOR = 1.6;
// Ohne Meldung so lange gilt der Sensor als weg (Display schläft dann nicht mehr ein)
const SENSOR_STALE_MS = 10 * 60_000;
// Code zum Eintippen am Tablet: 12 Zeichen ohne verwechselbare (0/O, 1/I) – 60 Bit Zufall
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...randomBytes(12)].map((b) => CODE_CHARS[b % 32]).join('');
export const cleanCode = (value) => String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Alle Logos zu einem Titel, in der Reihenfolge, in der die Wörter im Titel stehen
 * („Fenerbahçe – Galatasaray“ → beide Wappen). Längere Stichwörter gehen vor, wenn sie sich überschneiden
 * („Fenerbahçe Basketbol“ statt „Fenerbahçe“). Gleiche Logik wie client/src/eventIcons.ts.
 */
export function logosFor(rules, title, normalizeFn, max = 3) {
  const t = normalizeFn(title);
  const chosen = [];
  for (const r of [...rules].sort((a, b) => b.keyword.length - a.keyword.length)) {
    const key = normalizeFn(r.keyword).trim();
    const pos = key ? t.indexOf(key) : -1;
    if (pos < 0) continue;
    const condition = normalizeFn(r.only_with ?? '').trim();
    if (condition && !t.includes(condition)) continue;
    const end = pos + key.length;
    if (chosen.some((c) => pos < c.end && c.pos < end || c.image === r.image)) continue;
    chosen.push({ pos, end, image: r.image });
  }
  return chosen.sort((a, b) => a.pos - b.pos).slice(0, max).map((c) => c.image);
}

export const normalize = (s) => s.toLocaleLowerCase('de').replace(/ı/g, 'i').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Kurze Wetter-Hinweise wie auf der Übersicht der App */
export function weatherHints(forecast, now, todays) {
  const hints = [];
  const today = localKey(now);
  const hourOf = (t) => Number(t.slice(11, 13));
  const rainy = (h) => Boolean(h && (h.rain >= RAINY || (h.code >= 51 && h.rain >= 30)));
  const rest = forecast.hours.filter((h) => h.time.startsWith(today) && hourOf(h.time) >= now.getHours());
  if (rainy(rest[0])) {
    const dry = rest.find((h) => !rainy(h));
    hints.push(dry ? `Gerade nass – trockener ab ca. ${hourOf(dry.time)} Uhr` : 'Heute bleibt es nass – Regenjacke!');
  } else {
    const first = rest.find(rainy);
    if (first) hints.push(`Regen ab ca. ${hourOf(first.time)} Uhr – Regenjacke einpacken`);
  }
  for (const o of todays) {
    if (o.event.all_day || o.start.getTime() < now.getTime() - 3600_000) continue;
    const at = forecast.hours.find((h) => h.time.startsWith(today) && hourOf(h.time) === o.start.getHours());
    if (rainy(at)) hints.push(`„${o.event.title}“ um ${o.start.getHours()} Uhr: wahrscheinlich Regen`);
  }
  const day = forecast.days.find((d) => d.date === today);
  if (day?.min !== null && day?.min <= 0) hints.push('Frost – warm anziehen');
  else if (day?.max >= 28) hints.push('Heiß – Sonnencreme und viel trinken');
  if (now.getHours() >= 17) {
    const tomorrow = localKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    if (forecast.hours.some((h) => h.time.startsWith(tomorrow) && hourOf(h.time) >= 7 && hourOf(h.time) <= 8 && rainy(h))) {
      hints.push('Morgen früh Regen – Regenjacke bereitlegen');
    }
  }
  return hints.slice(0, 3);
}

export function wallRouter(db, { auth, member, hub, weather, tuya, holidays, formula1 }) {
  const router = Router();
  const admin = (req, res, next) => (req.role === 'admin' ? next() : res.status(403).json({ error: 'Nur Admins' }));
  const base = '/api/families/:familyId/wall-displays';
  const COLUMNS = 'id, name, token, created_at, last_seen_at, sleep_after, dark_lux';

  // Letzter Sensorstand je Display – nur im Speicher, nach einem Neustart meldet sich der Sensor von selbst wieder
  const sensors = new Map();
  const sensorOf = (id) => {
    const s = sensors.get(id);
    if (!s || Date.now() - s.at > SENSOR_STALE_MS) return null;
    return { present: s.present, lux: s.lux, dark: s.dark, at: new Date(s.at).toISOString() };
  };
  const withSensor = (row) => ({ ...row, sensor: sensorOf(row.id) });
  const sensorEvent = (row) => ({ display: row.id, sleep_after: row.sleep_after, sensor: sensorOf(row.id) });

  // --- Verwaltung (Familie & Profil) -------------------------------------------------
  router.get(base, auth, member, admin, (req, res) => {
    res.json(db.prepare(`SELECT ${COLUMNS} FROM wall_displays WHERE family_id = ? ORDER BY id`).all(req.familyId).map(withSensor));
  });
  router.post(base, auth, member, admin, (req, res) => {
    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 50) : 'Wanddisplay';
    const token = newCode();
    const { lastInsertRowid } = db.prepare('INSERT INTO wall_displays (family_id, name, token, created_by) VALUES (?, ?, ?, ?)')
      .run(req.familyId, name, token, req.user.id);
    res.status(201).json(withSensor(db.prepare(`SELECT ${COLUMNS} FROM wall_displays WHERE id = ?`).get(lastInsertRowid)));
  });
  router.patch(`${base}/:id`, auth, member, admin, (req, res) => {
    const row = db.prepare(`SELECT ${COLUMNS} FROM wall_displays WHERE family_id = ? AND id = ?`).get(req.familyId, Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Wanddisplay nicht gefunden' });
    const { name, sleep_after: sleepAfter, dark_lux: darkLux } = req.body ?? {};
    if (sleepAfter !== undefined && !SLEEP_OPTIONS.includes(sleepAfter)) return res.status(400).json({ error: 'Ungültige Ruhezeit' });
    if (darkLux !== undefined && !DARK_LUX_OPTIONS.includes(darkLux)) return res.status(400).json({ error: 'Ungültige Helligkeit' });
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) return res.status(400).json({ error: 'Name fehlt' });
    const next = {
      ...row,
      ...(name !== undefined && { name: name.trim().slice(0, 50) }),
      ...(sleepAfter !== undefined && { sleep_after: sleepAfter }),
      ...(darkLux !== undefined && { dark_lux: darkLux }),
    };
    db.prepare('UPDATE wall_displays SET name = ?, sleep_after = ?, dark_lux = ? WHERE id = ?').run(next.name, next.sleep_after, next.dark_lux, row.id);
    // neue Schwelle gleich anwenden
    const s = sensors.get(row.id);
    if (s && s.lux !== null) s.dark = s.lux < next.dark_lux;
    hub.publish(req.familyId, 'wall-sensor', sensorEvent(next));
    res.json(withSensor(next));
  });
  router.delete(`${base}/:id`, auth, member, admin, (req, res) => {
    const { changes } = db.prepare('DELETE FROM wall_displays WHERE family_id = ? AND id = ?').run(req.familyId, Number(req.params.id));
    sensors.delete(Number(req.params.id));
    res.status(changes ? 204 : 404).end();
  });

  // --- Anzeige ---------------------------------------------------------------------
  const display = (req, res, next) => {
    const row = db.prepare('SELECT * FROM wall_displays WHERE token = ?').get(cleanCode(req.params.token));
    if (!row) return res.status(404).json({ error: 'Dieser Wanddisplay-Link ist ungültig oder wurde entfernt' });
    req.display = row;
    next();
  };

  router.get('/api/wall/:token', display, async (req, res) => {
    const familyId = req.display.family_id;
    db.prepare("UPDATE wall_displays SET last_seen_at = datetime('now') WHERE id = ?").run(req.display.id);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayAfter = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    const family = db.prepare('SELECT name, state, weather_place, weather_lat, weather_lon, show_f1, festivals_brauchtum, festivals_islam FROM families WHERE id = ?').get(familyId);
    const members = db.prepare(
      'SELECT u.id, u.name, u.color, u.initials, u.birthday FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? ORDER BY m.joined_at, u.id'
    ).all(familyId);

    // Termine heute und morgen, mit Logo
    const rules = db.prepare('SELECT keyword, only_with, highlight, image FROM event_icons WHERE family_id = ?').all(familyId);
    const iconFor = (title) => logosFor(rules, title, normalize);
    // private Kalender (Google) nicht an der Wand – dort sieht jeder alles
    const wallHidden = wallHiddenFeedIds(db, familyId);
    const events = db.prepare('SELECT * FROM events WHERE family_id = ?').all(familyId)
      .filter((r) => !r.feed_id || !wallHidden.has(r.feed_id)).map((r) => serialize(EVENTS, r));
    const occ = events.flatMap((e) => occurrences(e, today, dayAfter))
      .sort((a, b) => Number(b.event.all_day) - Number(a.event.all_day) || a.start - b.start);
    const icon = new Map();
    // Termine, die nur einen eingetragenen Urlaub doppeln, weglassen
    const firstName = (id) => members.find((m) => m.id === id)?.name.split(' ')[0] ?? '';
    const names = members.map((m) => m.name.split(' ')[0]);
    const vacationRows = db.prepare('SELECT * FROM vacations WHERE family_id = ?').all(familyId).map((v) => serialize(VACATIONS, v));
    const dayOf = (offset) => {
      const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const to = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset + 1);
      const key = localKey(from);
      const onVacation = vacationRows.filter((v) => v.start_date <= key && key <= v.end_date);
      return occ.filter((o) => o.start < to && o.end > from || (o.start >= from && o.start < to))
        .filter((o) => !onVacation.some((v) => eventDuplicatesVacation(o.event.title, v, firstName, names))).map((o) => {
        if (!icon.has(o.event.title)) icon.set(o.event.title, iconFor(o.event.title));
        return {
          title: o.event.title,
          all_day: o.event.all_day,
          start: localStamp(o.start),
          end: localStamp(o.end),
          location: o.event.location,
          member_ids: o.event.member_ids,
          icons: icon.get(o.event.title),
          cancelled: isCancelled(o),
        };
      });
    };

    // Großes Spiel: nächster noch nicht beendeter Termin heute/morgen mit einem hervorgehobenen Stichwort (z. B. Fenerbahçe)
    const highlights = rules.filter((r) => r.highlight).map((r) => normalize(r.keyword).trim()).filter(Boolean);
    const big = occ.filter((o) => o.end > now && !isCancelled(o) && highlights.some((k) => normalize(o.event.title).includes(k)))
      .sort((a, b) => a.start - b.start)[0];
    const match = big ? {
      title: big.event.title,
      all_day: big.event.all_day,
      start: localStamp(big.start),
      end: localStamp(big.end),
      location: big.event.location,
      icons: iconFor(big.event.title),
    } : null;

    // Besondere Tage: Geburtstage (Mitglieder + Kontakte), Urlaube, Ferien/Feiertage
    const special = (offset) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      const key = localKey(d);
      const md = key.slice(5);
      const out = [];
      const people = [...members, ...db.prepare('SELECT name, birthday FROM contacts WHERE family_id = ? AND birthday IS NOT NULL').all(familyId)];
      for (const p of people) {
        if (p.birthday?.slice(5) === md) out.push({ kind: 'birthday', text: `${p.name.split(' ')[0]} wird ${d.getFullYear() - Number(p.birthday.slice(0, 4))}` });
      }
      for (const v of db.prepare('SELECT * FROM vacations WHERE family_id = ? AND start_date <= ? AND end_date >= ?').all(familyId, key, key)) {
        const row = serialize(VACATIONS, v);
        out.push({ kind: 'vacation', text: row.title, member_ids: row.member_ids });
      }
      for (const l of db.prepare('SELECT title FROM loans WHERE family_id = ? AND returned = 0 AND due_date = ?').all(familyId, key)) {
        out.push({ kind: 'loan', text: `${l.title} zurückgeben` });
      }
      return { key, out };
    };
    const days = [0, 1].map((offset) => {
      const { key, out } = special(offset);
      return { date: key, events: dayOf(offset), special: out };
    });
    // Feste (Heiligabend, Bayram …) – nicht doppelt, wenn es schon ein Feiertag ist
    const groups = [family.festivals_brauchtum && 'brauchtum', family.festivals_islam && 'islam'].filter(Boolean);
    for (const day of days) {
      for (const f of festivalsFor(Number(day.date.slice(0, 4)), groups).filter((x) => x.date === day.date)) {
        day.special.push({ kind: 'festival', text: f.name, emoji: f.emoji });
      }
    }
    if (family.state) {
      try {
        const h = await holidays.forYear(family.state, today.getFullYear());
        for (const day of days) {
          const pub = h.public.find((p) => p.date === day.date);
          if (pub && !day.special.some((x) => x.text === pub.name)) day.special.unshift({ kind: 'holiday', text: pub.name, emoji: emojiFor(pub.name) });
          const school = h.school.find((s) => s.start <= day.date && day.date <= s.end);
          if (school) day.special.push({ kind: 'school', text: school.name });
        }
      } catch {
        // ohne Ferien weiter
      }
    }

    // Formel 1: Rennen heute/morgen
    if (family.show_f1 && formula1) {
      try {
        const races = (await Promise.all([...new Set(days.map((d) => Number(d.date.slice(0, 4))))].map((y) => formula1.season(y)))).flat();
        for (const day of days) {
          for (const r of races.filter((x) => x.date === day.date)) {
            day.special.push({ kind: 'f1', text: `${r.flag} ${r.name}${r.time ? ` · ${r.time} Uhr` : ''}` });
          }
        }
      } catch {
        // ohne Formel 1 weiter
      }
    }

    // Wetter
    let forecast = null;
    if (family.weather_lat !== null && family.weather_lon !== null) {
      try {
        const f = await weather.forecast(family.weather_lat, family.weather_lon);
        const todays = occ.filter((o) => localKey(o.start) === localKey(now) && !isCancelled(o));
        // die nächsten 12 Stunden für das Diagramm (Temperatur und Regen)
        const fromHour = `${localKey(now)}T${String(now.getHours()).padStart(2, '0')}`;
        const hours = (f.hours ?? []).filter((h) => h.time.slice(0, 13) >= fromHour).slice(0, 12);
        forecast = { place: family.weather_place, current: f.current, days: f.days, hours, hints: weatherHints(f, now, todays) };
      } catch {
        forecast = null;
      }
    }

    // Raumklima
    let climate = [];
    if (tuya.enabled) {
      const sensors = db.prepare('SELECT * FROM climate_sensors WHERE family_id = ? ORDER BY position, device_id').all(familyId);
      climate = await Promise.all(sensors.map(async (s) => {
        try {
          const data = await tuya.climate(s.device_id);
          return { label: s.label || 'Thermometer', temperature: data.temperature, humidity: data.humidity, warnings: violations(s, data) };
        } catch (err) {
          if (!(err instanceof TuyaError)) throw err;
          return { label: s.label || 'Thermometer', temperature: null, humidity: null, warnings: [] };
        }
      }));
    }

    // Haushaltsgeld: wie viel ist diesen Monat noch übrig (Finanzen → Budget)
    const month = localKey(now).slice(0, 7);
    const carries = budgetCarries(db, familyId, month);
    const budget = db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND budget = 1').all(familyId)
      .filter((e) => activeIn(e, month))
      .map((e) => ({
        id: e.id,
        title: e.title,
        // Budget plus Übertrag aus dem Vormonat (wenn der Rest mitgenommen wird)
        amount: e.amount + (carries.get(e.id) ?? 0),
        spent: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM finance_spending WHERE entry_id = ? AND substr(date, 1, 7) = ?").get(e.id, month).s,
      }));

    // Pinnwand: die letzten Beiträge
    const posts = db.prepare('SELECT text, created_by, created_at FROM posts WHERE family_id = ? ORDER BY id DESC LIMIT 3').all(familyId);

    res.json({
      family: family.name,
      now: localStamp(now),
      members: members.map(({ id, name, color, initials }) => ({ id, name, color, initials })),
      days,
      weather: forecast,
      climate,
      budget,
      posts,
      match,
      display: { id: req.display.id, sleep_after: req.display.sleep_after, sensor: sensorOf(req.display.id) },
    });
  });

  // Näherungs-/Lichtsensor (ESP32 neben dem Tablet) meldet sich mit dem Code des Displays.
  // Die Anzeige bekommt Änderungen sofort über den Live-Kanal – nur bei Anwesenheit/hell-dunkel, nicht bei jedem Lux-Wert.
  router.post('/api/wall/:token/sensor', display, (req, res) => {
    const { present, lux } = req.body ?? {};
    if (present !== undefined && typeof present !== 'boolean') return res.status(400).json({ error: 'present muss true/false sein' });
    if (lux !== undefined && (typeof lux !== 'number' || !Number.isFinite(lux) || lux < 0)) return res.status(400).json({ error: 'lux muss eine Zahl sein' });
    const row = req.display;
    const before = sensorOf(row.id);
    const s = sensors.get(row.id) ?? { present: null, lux: null, dark: null, at: 0 };
    if (present !== undefined) s.present = present;
    if (lux !== undefined) {
      s.lux = Math.round(lux * 10) / 10;
      if (s.dark === null) s.dark = s.lux < row.dark_lux;
      else if (s.dark && s.lux > row.dark_lux * LIGHT_FACTOR) s.dark = false;
      else if (!s.dark && s.lux < row.dark_lux) s.dark = true;
    }
    s.at = Date.now();
    sensors.set(row.id, s);
    if (!before || before.present !== s.present || before.dark !== s.dark) hub.publish(row.family_id, 'wall-sensor', sensorEvent(row));
    res.json({ present: s.present, lux: s.lux, dark: s.dark, sleep_after: row.sleep_after });
  });

  // Einkauf am Wanddisplay eintragen (Haushaltsgeld): { entry_id, amount (Cent), note, member_id }
  // Ohne Anmeldung – daher nur kleine Beträge und nur auf ein Haushaltsgeld-Budget der Familie.
  router.post('/api/wall/:token/spending', display, (req, res) => {
    const familyId = req.display.family_id;
    const b = req.body ?? {};
    const month = localKey(new Date()).slice(0, 7);
    const budgets = db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND budget = 1').all(familyId).filter((e) => activeIn(e, month));
    const entry = b.entry_id ? budgets.find((e) => e.id === Number(b.entry_id)) : budgets.length === 1 ? budgets[0] : null;
    if (!entry) return res.status(400).json({ error: 'Kein Haushaltsgeld-Budget gefunden' });
    const amount = Number(b.amount);
    if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000) return res.status(400).json({ error: 'Betrag zwischen 0,01 € und 1.000 €' });
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 100) : '';
    const memberId = Number.isInteger(b.member_id)
      && db.prepare('SELECT 1 FROM memberships WHERE family_id = ? AND user_id = ?').get(familyId, b.member_id) ? b.member_id : null;
    db.prepare('INSERT INTO finance_spending (family_id, entry_id, date, amount, note, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .run(familyId, entry.id, localKey(new Date()), amount, note || 'Wanddisplay', memberId);
    hub.publish(familyId, 'finance');
    res.status(201).json({ ok: true });
  });

  // Live-Hinweis bei Änderungen (wie /api/live, aber über den Link)
  router.get('/api/wall/:token/live', display, (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write(': verbunden\n\n');
    const unsubscribe = hub.subscribe(req.display.family_id, res);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  return router;
}

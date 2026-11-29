// Tägliche Abläufe im Hintergrund (jede Minute geprüft):
//  • Morgen-Nachricht: jeder mit eingestellter Uhrzeit bekommt seinen Tag als Push (vorerst nur für Admins)
//  • Abendessen-Abstimmung: ist für heute kein Abendessen geplant, fragt die App zur eingestellten Zeit in die Runde;
//    zur Schlusszeit gewinnt die Antwort mit den meisten Stimmen und kommt in den Essensplan.
// Dazu: „Ich gehe einkaufen“ (alle bekommen Bescheid, neue Einträge gehen an den Einkäufer) und eine
// Nutzungsübersicht für Admins (nur Zähler je Bereich und Tag, keine Inhalte).
import { Router } from 'express';
import { hiddenFeedIds } from './calendarFeeds.js';
import { serialize } from './crud.js';
import { activeIn } from './finance.js';
import { occurrenceIndex } from './chores.js';
import { localKey, occurrences } from './occurrences.js';
import { clearWinner, closePlanPoll } from './polls.js';
import { RESOURCES } from './resources.js';

const EVENTS = RESOURCES.find((r) => r.path === 'events');
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const pad = (n) => String(n).padStart(2, '0');
const euro = (c) => `${(c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const TRIP_HOURS = 2;

function weatherWord(code) {
  if (code == null) return '';
  if (code === 0) return 'sonnig';
  if (code <= 2) return 'leicht bewölkt';
  if (code === 3) return 'bewölkt';
  if (code <= 48) return 'Nebel';
  if (code <= 67) return 'Regen';
  if (code <= 77) return 'Schnee';
  if (code <= 82) return 'Schauer';
  return 'Gewitter';
}

/** Der Tag einer Person als kurze Zeilen (für die Morgen-Nachricht und die Vorschau in den Einstellungen) */
export async function morningLines(db, userId, { weather, now = new Date() } = {}) {
  const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(userId);
  const fam = db.prepare('SELECT f.*, m.role FROM memberships m JOIN families f ON f.id = m.family_id WHERE m.user_id = ? ORDER BY m.joined_at LIMIT 1').get(userId);
  if (!user || !fam) return { title: 'Guten Morgen!', lines: [] };
  const today = localKey(now);
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(from.getTime() + 86_400_000);
  const lines = [];

  // Termine heute (meine oder für alle; keine fremden privaten Kalender)
  const hidden = hiddenFeedIds(db, fam.id, userId);
  const events = db.prepare('SELECT * FROM events WHERE family_id = ?').all(fam.id)
    .filter((r) => !r.feed_id || !hidden.has(r.feed_id)).map((r) => serialize(EVENTS, r))
    .filter((e) => !e.member_ids.length || e.member_ids.includes(userId));
  const occ = events.flatMap((e) => occurrences(e, from, to).map((o) => ({ ...o, event: e })))
    .filter((o) => !(o.event.cancelled || (o.event.cancelled_dates ?? []).includes(today)))
    .sort((a, b) => a.start - b.start);
  if (occ.length) {
    lines.push(`📅 ${occ.slice(0, 4).map((o) => (o.event.all_day ? o.event.title : `${hhmm(o.start)} ${o.event.title}`)).join(', ')}${occ.length > 4 ? ` (+${occ.length - 4})` : ''}`);
  } else {
    lines.push('📅 Heute keine Termine');
  }

  // Dienste heute, die ich machen muss
  const chores = db.prepare('SELECT * FROM chores WHERE family_id = ?').all(fam.id).filter((c) => {
    const index = occurrenceIndex(c, today);
    if (index < 0) return false;
    const day = db.prepare('SELECT * FROM chore_days WHERE chore_id = ? AND date = ?').get(c.id, today);
    if (day?.done_at) return false;
    const members = JSON.parse(c.member_ids);
    const assignee = day?.assignee_id ?? (members.length ? members[index % members.length] : null);
    return assignee === userId;
  });
  if (chores.length) lines.push(`🧹 Dein Dienst: ${chores.map((c) => `${c.emoji ? `${c.emoji} ` : ''}${c.title}`).join(', ')}`);

  // Aufgaben, die heute fällig oder überfällig sind
  const tasks = db.prepare('SELECT title, due_date FROM tasks WHERE family_id = ? AND assignee_id = ? AND done = 0 AND due_date IS NOT NULL AND due_date <= ? ORDER BY due_date')
    .all(fam.id, userId, today);
  if (tasks.length) lines.push(`✅ ${tasks.length === 1 ? 'Aufgabe' : `${tasks.length} Aufgaben`}: ${tasks.slice(0, 3).map((t) => t.title).join(', ')}`);

  // Geburtstage heute
  const md = today.slice(5);
  const birthdays = [
    ...db.prepare('SELECT u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? AND substr(u.birthday, 6, 5) = ?').all(fam.id, md),
    ...db.prepare('SELECT name FROM contacts WHERE family_id = ? AND substr(birthday, 6, 5) = ?').all(fam.id, md),
  ];
  if (birthdays.length) lines.push(`🎂 Geburtstag: ${birthdays.map((b) => b.name.split(' ')[0]).join(', ')}`);

  // Essen
  const meals = db.prepare("SELECT slot, title FROM meals WHERE family_id = ? AND date = ? AND slot IN ('lunch', 'dinner')").all(fam.id, today);
  const dinner = meals.find((m) => m.slot === 'dinner');
  if (dinner) lines.push(`🍽️ Abends: ${dinner.title}`);

  // Wetter
  if (weather && fam.weather_lat != null) {
    try {
      const f = await weather.forecast(fam.weather_lat, fam.weather_lon);
      const d = f.days?.[0];
      if (d) {
        const rainHours = (f.hours ?? []).filter((h) => h.time.startsWith(today) && h.rain >= 50).map((h) => Number(h.time.slice(11, 13)));
        const rain = rainHours.length ? ` · Regen ab ${rainHours[0]} Uhr ☂️` : d.rain >= 30 ? ` · ${d.rain} % Regen` : '';
        lines.push(`🌤️ ${weatherWord(d.code)}, ${Math.round(d.min)}–${Math.round(d.max)}°${rain}`);
      }
    } catch {
      // ohne Wetter
    }
  }

  // Haushaltsgeld (nur Eltern/Admins)
  if (fam.role === 'admin' || fam.role === 'parent') {
    const month = today.slice(0, 7);
    for (const b of db.prepare('SELECT * FROM finance_entries WHERE family_id = ? AND budget = 1').all(fam.id).filter((e) => activeIn(e, month))) {
      const spent = db.prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM finance_spending WHERE entry_id = ? AND substr(date, 1, 7) = ?').get(b.id, month).s;
      lines.push(`🛒 ${b.title}: noch ${euro(b.amount - spent)}`);
    }
  }
  return { title: `☀️ Guten Morgen, ${user.name.split(' ')[0]}!`, lines };
}

/** Abendessen-Umfrage für heute anlegen (wenn nichts geplant ist und noch keine läuft) */
export function startDinnerPoll(db, familyId, { publish, push, now = new Date() } = {}) {
  const today = localKey(now);
  if (db.prepare("SELECT 1 FROM meals WHERE family_id = ? AND date = ? AND slot = 'dinner'").get(familyId, today)) return null;
  if (db.prepare("SELECT 1 FROM poll_plans p JOIN posts s ON s.id = p.post_id WHERE s.family_id = ? AND p.kind = 'meal' AND p.date = ? AND p.slot = 'dinner'").get(familyId, today)) return null;
  // bis zu 3 Rezepte, die länger nicht dran waren (zufällig), dazu „Reste“
  const recipes = db.prepare(
    `SELECT r.title FROM recipes r WHERE r.family_id = ?
       AND r.id NOT IN (SELECT recipe_id FROM meals WHERE family_id = ? AND recipe_id IS NOT NULL AND date >= date(?, '-14 days'))
     ORDER BY random() LIMIT 3`
  ).all(familyId, familyId, today).map((r) => r.title.slice(0, 100));
  const options = [...new Set([...recipes, ...['Nudeln', 'Pizza', 'Brotzeit'].slice(0, Math.max(0, 3 - recipes.length)), 'Reste 🍲'])];
  const admin = db.prepare("SELECT user_id FROM memberships WHERE family_id = ? AND role = 'admin' ORDER BY joined_at LIMIT 1").get(familyId);
  const text = '🍽️ Was essen wir heute Abend? (automatische Umfrage)';
  db.exec('BEGIN');
  let postId;
  try {
    postId = Number(db.prepare('INSERT INTO posts (family_id, created_by, text) VALUES (?, ?, ?)').run(familyId, admin?.user_id ?? null, text).lastInsertRowid);
    const insert = db.prepare('INSERT INTO poll_options (post_id, text, position) VALUES (?, ?, ?)');
    options.forEach((o, i) => insert.run(postId, o, i));
    db.prepare("INSERT INTO poll_plans (post_id, kind, date, slot) VALUES (?, 'meal', ?, 'dinner')").run(postId, today);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  publish?.(familyId, 'posts');
  publish?.(familyId, 'polls');
  const everyone = db.prepare('SELECT user_id FROM memberships WHERE family_id = ?').all(familyId).map((m) => m.user_id);
  push?.notify(everyone, { title: '🍽️ Was essen wir heute?', body: `Jetzt abstimmen: ${options.join(' · ')}`, path: '/' });
  return postId;
}

/** Abendessen-Umfrage von heute beenden: meiste Stimmen gewinnt (bei Gleichstand die erste) */
export function closeDinnerPoll(db, familyId, { publish, push, now = new Date() } = {}) {
  const today = localKey(now);
  const plan = db.prepare("SELECT p.post_id FROM poll_plans p JOIN posts s ON s.id = p.post_id WHERE s.family_id = ? AND p.kind = 'meal' AND p.date = ? AND p.slot = 'dinner' AND p.closed_at IS NULL").get(familyId, today);
  if (!plan) return null;
  const options = db.prepare('SELECT id, text FROM poll_options WHERE post_id = ? ORDER BY position').all(plan.post_id);
  const votes = db.prepare('SELECT option_id, user_id FROM poll_votes WHERE post_id = ?').all(plan.post_id);
  if (!votes.length) return null;
  const winner = clearWinner({ options, votes }) ?? options
    .map((o) => ({ o, n: votes.filter((v) => v.option_id === o.id).length }))
    .sort((a, b) => b.n - a.n)[0].o;
  closePlanPoll(db, familyId, plan.post_id, winner, null, { publish, push });
  return winner.text;
}

/** Wird jede Minute aufgerufen */
export async function runRoutines(db, { push, publish, weather, now = new Date() } = {}) {
  const time = hhmm(now);
  const today = localKey(now);
  // Morgen-Nachricht
  for (const u of db.prepare('SELECT id FROM users WHERE morning_time = ? AND (morning_sent IS NULL OR morning_sent != ?)').all(time, today)) {
    db.prepare('UPDATE users SET morning_sent = ? WHERE id = ?').run(today, u.id);
    const { title, lines } = await morningLines(db, u.id, { weather, now });
    if (lines.length) push?.notify([u.id], { title, body: lines.join('\n'), path: '/' });
  }
  // Abendessen-Umfrage
  for (const f of db.prepare('SELECT id, dinner_poll_time, dinner_poll_close FROM families WHERE dinner_poll_time IS NOT NULL').all()) {
    try {
      if (f.dinner_poll_time === time) startDinnerPoll(db, f.id, { publish, push, now });
      if ((f.dinner_poll_close ?? '17:30') === time) closeDinnerPoll(db, f.id, { publish, push, now });
    } catch (err) {
      console.error(`Abendessen-Umfrage ${f.id}: ${err.message}`);
    }
  }
}

/** „Ich gehe einkaufen“: wer einen Eintrag hinzufügt, während jemand einkauft, meldet es dem Einkäufer */
export function notifyShopper(db, push, change) {
  if (change.path !== 'items' || change.action !== 'create') return;
  const trip = db.prepare(
    `SELECT * FROM shopping_trips WHERE family_id = ? AND list_id = ? AND ended_at IS NULL AND started_at >= datetime('now', '-${TRIP_HOURS} hours')`
  ).get(change.familyId, change.row.list_id);
  if (!trip || trip.user_id === change.user.id) return;
  push?.notify([trip.user_id], {
    title: `🛒 ${change.user.name.split(' ')[0]}: + ${change.row.text}${change.row.quantity ? ` (${change.row.quantity})` : ''}`,
    body: 'Neu auf der Einkaufsliste',
    path: `/listen/${change.row.list_id}`,
  });
}

// Bereiche der App für die Nutzungsübersicht (erster Teil des Pfads)
const AREAS = new Set(['', 'kalender', 'listen', 'aufgaben', 'pinnwand', 'gewohnheiten', 'dienste', 'punkte', 'spiele', 'finanzen', 'essen', 'rezepte',
  'kontakte', 'geburtstage', 'wuensche', 'ausgeliehen', 'musik', 'smarthome', 'schlaflicht', 'anfragen', 'beschwerden', 'feedback', 'einstellungen', 'standort', 'neuigkeiten']);

export function routinesRouter(db, { auth, member, publish, push, weather }) {
  const router = Router();
  const isAdminSomewhere = (userId) => Boolean(db.prepare("SELECT 1 FROM memberships WHERE user_id = ? AND role = 'admin'").get(userId));

  // --- Morgen-Nachricht (vorerst nur Admins) ---------------------------------------------
  router.get('/api/me/morning', auth, async (req, res) => {
    const row = db.prepare('SELECT morning_time FROM users WHERE id = ?').get(req.user.id);
    res.json({ time: row.morning_time, allowed: isAdminSomewhere(req.user.id), preview: await morningLines(db, req.user.id, { weather }) });
  });
  router.put('/api/me/morning', auth, (req, res) => {
    if (!isAdminSomewhere(req.user.id)) return res.status(403).json({ error: 'Die Morgen-Nachricht ist noch in der Testphase (nur Admins)' });
    const time = req.body?.time ?? null;
    if (time !== null && !TIME_RE.test(time)) return res.status(400).json({ error: 'Ungültige Uhrzeit' });
    db.prepare('UPDATE users SET morning_time = ? WHERE id = ?').run(time, req.user.id);
    res.json({ time });
  });
  router.post('/api/me/morning/test', auth, async (req, res) => {
    if (!isAdminSomewhere(req.user.id)) return res.status(403).json({ error: 'Nur Admins' });
    const digest = await morningLines(db, req.user.id, { weather });
    push?.notify([req.user.id], { title: digest.title, body: digest.lines.join('\n'), path: '/' });
    res.json({ ...digest, push: Boolean(push?.enabled) });
  });

  // --- Abendessen-Umfrage (Admins stellen ein) -------------------------------------------
  router.put('/api/families/:familyId/dinner-poll', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins' });
    const { time = null, close = null } = req.body ?? {};
    if ((time !== null && !TIME_RE.test(time)) || (close !== null && !TIME_RE.test(close))) return res.status(400).json({ error: 'Ungültige Uhrzeit' });
    if (time && close && close <= time) return res.status(400).json({ error: 'Die Abstimmung muss nach dem Start enden' });
    db.prepare('UPDATE families SET dinner_poll_time = ?, dinner_poll_close = ? WHERE id = ?').run(time, close, req.familyId);
    publish(req.familyId, 'family');
    res.json({ time, close });
  });
  router.post('/api/families/:familyId/dinner-poll/start', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins' });
    const postId = startDinnerPoll(db, req.familyId, { publish, push });
    if (!postId) return res.status(409).json({ error: 'Für heute ist schon ein Abendessen geplant oder eine Umfrage läuft' });
    res.status(201).json({ post_id: postId });
  });

  // --- Ich gehe einkaufen ---------------------------------------------------------------
  const trips = (familyId) => db.prepare(
    `SELECT id, list_id, user_id, store, started_at FROM shopping_trips WHERE family_id = ? AND ended_at IS NULL AND started_at >= datetime('now', '-${TRIP_HOURS} hours')`
  ).all(familyId);
  router.get('/api/families/:familyId/shopping-trips', auth, member, (req, res) => res.json(trips(req.familyId)));
  router.post('/api/families/:familyId/lists/:listId/shopping', auth, member, (req, res) => {
    const list = db.prepare('SELECT id, name FROM lists WHERE family_id = ? AND id = ?').get(req.familyId, Number(req.params.listId));
    if (!list) return res.status(404).json({ error: 'Liste nicht gefunden' });
    const store = typeof req.body?.store === 'string' ? req.body.store.trim().slice(0, 40) : '';
    db.prepare("UPDATE shopping_trips SET ended_at = datetime('now') WHERE family_id = ? AND user_id = ? AND ended_at IS NULL").run(req.familyId, req.user.id);
    db.prepare('INSERT INTO shopping_trips (family_id, list_id, user_id, store) VALUES (?, ?, ?, ?)').run(req.familyId, list.id, req.user.id, store);
    const others = db.prepare('SELECT user_id FROM memberships WHERE family_id = ? AND user_id != ?').all(req.familyId, req.user.id).map((m) => m.user_id);
    push?.notify(others, {
      title: `🛒 ${req.user.name.split(' ')[0]} geht gleich einkaufen${store ? ` (${store})` : ''}`,
      body: `Fehlt noch was? Jetzt auf „${list.name}“ schreiben`,
      path: `/listen/${list.id}`,
    });
    publish(req.familyId, 'shopping-trips');
    res.status(201).json(trips(req.familyId));
  });
  router.delete('/api/families/:familyId/shopping-trips/mine', auth, member, (req, res) => {
    db.prepare("UPDATE shopping_trips SET ended_at = datetime('now') WHERE family_id = ? AND user_id = ? AND ended_at IS NULL").run(req.familyId, req.user.id);
    publish(req.familyId, 'shopping-trips');
    res.status(204).end();
  });

  // --- Nutzung (nur Zähler, keine Inhalte) -------------------------------------------------
  router.post('/api/families/:familyId/usage', auth, member, (req, res) => {
    const area = typeof req.body?.area === 'string' ? req.body.area : '';
    if (!AREAS.has(area)) return res.status(204).end();
    db.prepare(`INSERT INTO usage_days (family_id, user_id, day, area, count) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT (family_id, user_id, day, area) DO UPDATE SET count = count + 1`).run(req.familyId, req.user.id, localKey(new Date()), area || 'uebersicht');
    res.status(204).end();
  });
  router.get('/api/families/:familyId/usage', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins' });
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
    const since = localKey(new Date(Date.now() - (days - 1) * 86_400_000));
    const rows = db.prepare('SELECT user_id, day, area, count FROM usage_days WHERE family_id = ? AND day >= ?').all(req.familyId, since);
    const people = db.prepare('SELECT u.id, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? ORDER BY m.joined_at').all(req.familyId);
    res.json({
      days,
      since,
      people: people.map((p) => {
        const mine = rows.filter((r) => r.user_id === p.id);
        const areas = {};
        for (const r of mine) areas[r.area] = (areas[r.area] ?? 0) + r.count;
        return {
          ...p,
          active_days: new Set(mine.map((r) => r.day)).size,
          last_day: mine.map((r) => r.day).sort().at(-1) ?? null,
          total: mine.reduce((a, r) => a + r.count, 0),
          areas,
        };
      }),
      areas: rows.reduce((acc, r) => ({ ...acc, [r.area]: (acc[r.area] ?? 0) + r.count }), {}),
      daily: [...rows.reduce((m, r) => m.set(r.day, (m.get(r.day) ?? 0) + r.count), new Map())].sort(([a], [b]) => a.localeCompare(b)),
    });
  });

  return router;
}

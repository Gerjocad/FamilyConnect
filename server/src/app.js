import express from 'express';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  COLORS, createSession, deviceName, generateInviteCode, hashPassword, hashToken, randomColor,
  requireMember, requireUser, verifyPassword,
} from './auth.js';
import { crudRouter } from './crud.js';
import { birthdaysRouter } from './birthdays.js';
import { choresRouter } from './chores.js';
import { climateRouter } from './climate.js';
import { ServerBackup, backupRouter } from './backup.js';
import { smartRouter } from './smart.js';
import { wakeLightRouter } from './wakeLight.js';
import { calendarFeedsRouter } from './calendarFeeds.js';
import { notifyShopper, routinesRouter } from './routines.js';
import { ServerUpdate, serverUpdateRouter } from './serverUpdate.js';
import { complaintsRouter } from './complaints.js';
import { eventCommentsRouter, followEventDate } from './eventComments.js';
import { activityRouter, recordMentions } from './activity.js';
import { WeatherService, weatherRouter } from './weather.js';
import { wishesRouter } from './wishes.js';
import { wallRouter } from './wall.js';
import { postExtrasRouter } from './postExtras.js';
import { SpotifyClient, spotifyRouter } from './spotify.js';
import { Geocoder, placesRouter } from './places.js';
import { LogoFinder, logoSearchRouter } from './logoSearch.js';
import { feedbackRouter } from './feedback.js';
import { habitsRouter } from './habits.js';
import { HolidayService, STATES } from './holidays.js';
import { emojiFor, festivalsFor } from './festivals.js';
import { Formula1Service } from './formula1.js';
import { pointsForTaskChange, pointsRouter } from './points.js';
import { financeRouter } from './finance.js';
import { locateRouter } from './locate.js';
import { gamesRouter } from './games.js';
import { kniffelRouter } from './kniffel.js';
import { LiveHub } from './live.js';
import { TuyaClient } from './tuya.js';
import { ROLES } from './permissions.js';
import { ensureShoppingList } from './db.js';
import { pollsRouter } from './polls.js';
import { recipesRouter } from './recipes.js';
import { requestsRouter } from './requests.js';
import { RESOURCES } from './resources.js';
import { schoolRouter } from './school.js';
import { carsRouter } from './cars.js';
import { KbaTypes } from './kba.js';
import { ExerciseGenerator, exercisesRouter } from './exercises.js';

const MAX_FAILED_LOGINS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// Farbschemata der App – gleiche Namen wie in client/src/themes.ts
const THEMES = ['orange', 'ocean', 'forest', 'berry', 'lavender', 'teal'];

/** Kürzel: bis zu 3 Zeichen (Buchstaben groß); leer → null = automatisch aus dem Namen; ungültig → undefined */
function cleanInitials(value) {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const chars = Array.from(value.replace(/\s+/g, ''));
  if (chars.length > 3) return undefined;
  return chars.length ? chars.join('').toLocaleUpperCase('de-DE') : null;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function createApp(db, { staticDir, push, appRelease, uploadDir, recipeImporter, holidays = new HolidayService(), tuya = new TuyaClient(), updater = new ServerUpdate(), backup = new ServerBackup(), weather = new WeatherService(), geocoder = new Geocoder(), spotify = new SpotifyClient(), logoFinder = new LogoFinder(), formula1 = new Formula1Service(), calendarFetch = fetch, inviteOnly = false, publicUrl = process.env.PUBLIC_URL, locateAutoTimeoutMs, kba = new KbaTypes(), exerciseGenerator = new ExerciseGenerator() } = {}) {
  const app = express();
  const hub = new LiveHub();
  // für Hintergrundaufgaben in index.js (z. B. Kalender-Abgleich)
  app.locals.publish = (familyId, name) => hub.publish(familyId, name);
  app.locals.weather = weather;
  const auth = requireUser(db);
  const member = requireMember(db);

  // Die Android-App läuft unter einer eigenen Herkunft (http://localhost) und ruft die API
  // daher fremd-origin auf. Die Anmeldung läuft über Bearer-Token statt Cookies, deshalb
  // ist es unbedenklich, jede Herkunft zuzulassen.
  app.use('/api', (req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  // Feedback mit Screenshots und der Rezept-Import haben ein eigenes, größeres Limit
  const smallJson = express.json({ limit: '100kb' });
  const largeBody = /^\/api\/families\/\d+\/(feedback|complaints|recipes\/(import|search))$/;
  // Kalenderdateien mit vielen Terminen
  const importJson = express.json({ limit: '2mb' });
  const importBody = /^\/api\/families\/\d+\/events\/import$/;
  app.use((req, res, next) => {
    if (req.method === 'POST' && largeBody.test(req.path)) return next();
    return (req.method === 'POST' && importBody.test(req.path) ? importJson : smallJson)(req, res, next);
  });

  app.get('/api/health', (req, res) => res.json({ app: 'familyconnect', ok: true }));

  // Neueste Android-App für das Update in der App
  app.get('/api/app/latest', async (req, res) => {
    const latest = await appRelease?.latest();
    if (!latest) return res.status(404).json({ error: 'Keine App-Version veröffentlicht' });
    res.json(latest);
  });

  const familiesOf = (userId) =>
    db.prepare(
      `SELECT f.id, f.name, m.role FROM memberships m
       JOIN families f ON f.id = m.family_id WHERE m.user_id = ? ORDER BY f.name`
    ).all(userId);

  const festivalGroups = (familyId) => {
    const f = db.prepare('SELECT festivals_brauchtum, festivals_islam FROM families WHERE id = ?').get(familyId);
    return [f.festivals_brauchtum && 'brauchtum', f.festivals_islam && 'islam'].filter(Boolean);
  };

  const familyDetails = (familyId) => {
    const family = db.prepare(
      'SELECT id, name, invite_code, state, weather_place, weather_lat, weather_lon, show_f1, festivals_brauchtum, festivals_islam, points_enabled, dinner_poll_time, dinner_poll_close, created_at FROM families WHERE id = ?'
    ).get(familyId);
    family.show_f1 = Boolean(family.show_f1);
    family.festivals_brauchtum = Boolean(family.festivals_brauchtum);
    family.festivals_islam = Boolean(family.festivals_islam);
    // Punkte & Belohnungen: im Menü für alle, sobald die Eltern sie eingeschaltet haben
    family.points_enabled = Boolean(family.points_enabled);
    family.members = db.prepare(
      `SELECT u.id, u.name, u.color, u.initials, u.birthday, u.managed, u.locked_at, m.role, m.joined_at FROM memberships m
       JOIN users u ON u.id = m.user_id WHERE m.family_id = ? ORDER BY m.joined_at, u.id`
    ).all(familyId).map(({ locked_at, ...m }) => ({ ...m, managed: Boolean(m.managed), locked: Boolean(locked_at) }));
    return family;
  };

  const joinFamily = (familyId, userId, role) => {
    db.prepare('INSERT OR IGNORE INTO memberships (family_id, user_id, role) VALUES (?, ?, ?)').run(familyId, userId, role);
    // Farben sollen innerhalb einer Familie unterscheidbar sein
    const taken = new Set(db.prepare(
      `SELECT u.color FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.family_id = ? AND u.id != ?`
    ).all(familyId, userId).map((r) => r.color));
    const own = db.prepare('SELECT color FROM users WHERE id = ?').get(userId).color;
    const free = COLORS.find((c) => !taken.has(c));
    if (taken.has(own) && free) db.prepare('UPDATE users SET color = ? WHERE id = ?').run(free, userId);
    hub.publish(familyId, 'family');
  };

  // --- Konto ---------------------------------------------------------------

  app.post('/api/auth/register', (req, res) => {
    const name = cleanText(req.body?.name, 100);
    const email = cleanText(req.body?.email, 200).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!name) return res.status(400).json({ error: 'Bitte gib deinen Namen an' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Bitte gib eine gültige E-Mail-Adresse an' });
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
      return res.status(409).json({ error: 'Diese E-Mail-Adresse ist bereits registriert' });
    // Registrieren nur mit Einladungscode – außer ganz am Anfang, solange es noch keine Familie gibt
    const code = cleanText(req.body?.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const family = code ? db.prepare('SELECT id FROM families WHERE invite_code = ?').get(code) : null;
    if (code && !family) return res.status(404).json({ error: 'Dieser Einladungscode ist ungültig' });
    if (inviteOnly && !family && db.prepare('SELECT 1 FROM families LIMIT 1').get())
      return res.status(403).json({ error: 'Zum Registrieren brauchst du einen Einladungscode von deiner Familie' });

    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (name, email, password_hash, color) VALUES (?, ?, ?, ?)')
      .run(name, email, hashPassword(password), randomColor());
    const userId = Number(lastInsertRowid);
    if (family) joinFamily(family.id, userId, 'child');
    const token = createSession(db, userId, deviceName(req.get('user-agent')));
    res.status(201).json({ token });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanText(req.body?.email, 200).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = db.prepare('SELECT id, name, password_hash, managed, failed_logins, locked_at FROM users WHERE email = ?').get(email);
    if (!user || user.managed) return res.status(401).json({ error: 'E-Mail oder Passwort ist falsch' });
    if (user.locked_at) {
      // Einziger Admin ohne Vertretung: nach 60 Minuten von selbst wieder frei, sonst käme niemand mehr hinein
      const otherAdmin = db.prepare(
        `SELECT 1 FROM memberships m JOIN memberships o ON o.family_id = m.family_id AND o.role = 'admin' AND o.user_id != m.user_id
         JOIN users u ON u.id = o.user_id AND u.locked_at IS NULL AND u.managed = 0 WHERE m.user_id = ?`
      ).get(user.id);
      const lockedMs = Date.now() - Date.parse(`${user.locked_at.replace(' ', 'T')}Z`);
      if (otherAdmin || lockedMs < 60 * 60 * 1000)
        return res.status(423).json({ error: otherAdmin
          ? 'Dein Konto ist nach 5 falschen Passwörtern gesperrt. Ein Admin deiner Familie kann es in den Einstellungen wieder freigeben.'
          : 'Dein Konto ist nach 5 falschen Passwörtern gesperrt. Versuche es in einer Stunde wieder.' });
      db.prepare('UPDATE users SET locked_at = NULL, failed_logins = 0 WHERE id = ?').run(user.id);
    }
    if (!verifyPassword(password, user.password_hash)) {
      const failed = (user.locked_at ? 0 : user.failed_logins) + 1;
      if (failed >= MAX_FAILED_LOGINS) {
        db.prepare("UPDATE users SET failed_logins = ?, locked_at = datetime('now') WHERE id = ?").run(failed, user.id);
        notifyLocked(user);
        return res.status(423).json({ error: 'Zu viele falsche Passwörter – dein Konto ist jetzt gesperrt. Ein Admin deiner Familie kann es wieder freigeben.' });
      }
      db.prepare('UPDATE users SET failed_logins = ? WHERE id = ?').run(failed, user.id);
      const left = MAX_FAILED_LOGINS - failed;
      return res.status(401).json({ error: `E-Mail oder Passwort ist falsch${left <= 2 ? ` – noch ${left} ${left === 1 ? 'Versuch' : 'Versuche'}, dann wird das Konto gesperrt` : ''}` });
    }
    db.prepare('UPDATE users SET failed_logins = 0 WHERE id = ?').run(user.id);
    res.json({ token: createSession(db, user.id, deviceName(req.get('user-agent'))) });
  });

  // Admins der Familien benachrichtigen, wenn ein Konto gesperrt wurde
  const notifyLocked = (user) => {
    for (const { family_id } of db.prepare('SELECT family_id FROM memberships WHERE user_id = ?').all(user.id)) {
      const admins = db.prepare("SELECT user_id FROM memberships WHERE family_id = ? AND role = 'admin' AND user_id != ?").all(family_id, user.id).map((r) => r.user_id);
      if (admins.length) push?.notify(admins, { title: '🔒 Konto gesperrt', body: `${user.name}: 5 falsche Passwörter. In den Einstellungen unter Familie wieder freigeben.`, path: '/einstellungen#familie' });
      hub.publish(family_id, 'family');
    }
  };

  // Eigenes Passwort ändern – andere Geräte werden dabei abgemeldet
  app.put('/api/me/password', auth, (req, res) => {
    const current = typeof req.body?.current === 'string' ? req.body.current : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(current, row.password_hash)) return res.status(400).json({ error: 'Das bisherige Passwort stimmt nicht' });
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, hashToken(req.token));
    res.status(204).end();
  });

  app.post('/api/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(req.token));
    res.status(204).end();
  });

  const parseDashboard = (text) => {
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  const meOf = (user) => ({ ...user, beta: Boolean(user.beta), dashboard: parseDashboard(user.dashboard), families: familiesOf(user.id) });
  app.get('/api/me', auth, (req, res) => {
    res.json(meOf(req.user));
  });

  app.patch('/api/me', auth, (req, res) => {
    const name = req.body?.name === undefined ? req.user.name : cleanText(req.body.name, 100);
    const color = req.body?.color === undefined ? req.user.color : req.body.color;
    const theme = req.body?.theme === undefined ? req.user.theme : req.body.theme;
    // Testfunktionen: nur wer irgendwo Admin ist, darf sie für sich einschalten
    let beta = req.user.beta;
    if (req.body?.beta !== undefined) {
      if (typeof req.body.beta !== 'boolean') return res.status(400).json({ error: 'beta muss true/false sein' });
      const admin = db.prepare("SELECT 1 FROM memberships WHERE user_id = ? AND role = 'admin'").get(req.user.id);
      if (req.body.beta && !admin) return res.status(403).json({ error: 'Testfunktionen sind nur für Admins' });
      beta = req.body.beta ? 1 : 0;
    }
    if (!name) return res.status(400).json({ error: 'Bitte gib deinen Namen an' });
    if (typeof color !== 'string' || !COLOR_RE.test(color)) return res.status(400).json({ error: 'Ungültige Farbe' });
    if (!THEMES.includes(theme)) return res.status(400).json({ error: 'Unbekanntes Farbschema' });
    const initials = req.body?.initials === undefined ? req.user.initials : cleanInitials(req.body.initials);
    if (initials === undefined) return res.status(400).json({ error: 'Kürzel: höchstens 3 Zeichen' });
    db.prepare('UPDATE users SET name = ?, color = ?, initials = ?, theme = ?, beta = ? WHERE id = ?').run(name, color, initials, theme, beta, req.user.id);
    for (const f of familiesOf(req.user.id)) hub.publish(f.id, 'family');
    res.json(meOf({ ...req.user, name, color, initials, theme, beta }));
  });

  // Eigene Übersicht: Reihenfolge und ausgeblendete Karten (gilt für alle Geräte des Nutzers); null = Standard
  app.put('/api/me/dashboard', auth, (req, res) => {
    const body = req.body ?? {};
    if (body.reset === true) {
      db.prepare('UPDATE users SET dashboard = NULL WHERE id = ?').run(req.user.id);
      return res.json({ dashboard: null });
    }
    const valid = (list) => Array.isArray(list) && list.length <= 40 && list.every((id) => typeof id === 'string' && /^[a-z0-9_-]{1,30}$/.test(id));
    if (!valid(body.order) || !valid(body.hidden)) return res.status(400).json({ error: 'Ungültige Einstellung der Übersicht' });
    const dashboard = { order: [...new Set(body.order)], hidden: [...new Set(body.hidden)] };
    db.prepare('UPDATE users SET dashboard = ? WHERE id = ?').run(JSON.stringify(dashboard), req.user.id);
    res.json({ dashboard });
  });

  // --- Geräte für Push-Benachrichtigungen ----------------------------------

  app.post('/api/devices', auth, (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const platform = req.body?.platform === 'ios' ? 'ios' : 'android';
    if (!token || token.length > 4096) return res.status(400).json({ error: 'Ungültiges Geräte-Token' });
    // Ein Gerät gehört immer dem zuletzt angemeldeten Nutzer
    db.prepare(
      `INSERT INTO devices (token, user_id, platform) VALUES (?, ?, ?)
       ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`
    ).run(token, req.user.id, platform);
    res.status(204).end();
  });

  app.post('/api/devices/unregister', auth, (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    db.prepare('DELETE FROM devices WHERE token = ? AND user_id = ?').run(token, req.user.id);
    res.status(204).end();
  });

  // --- Familien ------------------------------------------------------------

  app.post('/api/families', auth, (req, res) => {
    const name = cleanText(req.body?.name, 100);
    if (!name) return res.status(400).json({ error: 'Bitte gib einen Namen für die Familie an' });
    const { lastInsertRowid } = db
      .prepare('INSERT INTO families (name, invite_code) VALUES (?, ?)')
      .run(name, generateInviteCode());
    const familyId = Number(lastInsertRowid);
    joinFamily(familyId, req.user.id, 'admin');
    ensureShoppingList(db, familyId);
    res.status(201).json(familyDetails(familyId));
  });

  app.post('/api/families/join', auth, (req, res) => {
    const code = cleanText(req.body?.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const family = db.prepare('SELECT id FROM families WHERE invite_code = ?').get(code);
    if (!family) return res.status(404).json({ error: 'Dieser Einladungscode ist ungültig' });
    // Neue Mitglieder starten als Kind; der Admin macht Erwachsene zu Eltern
    joinFamily(family.id, req.user.id, 'child');
    res.json(familyDetails(family.id));
  });

  app.get('/api/families/:familyId', auth, member, (req, res) => {
    res.json(familyDetails(req.familyId));
  });

  app.patch('/api/families/:familyId', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen die Familie bearbeiten' });
    const current = db.prepare('SELECT name, state FROM families WHERE id = ?').get(req.familyId);
    const name = req.body?.name === undefined ? current.name : cleanText(req.body.name, 100);
    const state = req.body?.state === undefined ? current.state : req.body.state || null;
    if (!name) return res.status(400).json({ error: 'Bitte gib einen Namen für die Familie an' });
    if (state !== null && !(state in STATES)) return res.status(400).json({ error: 'Unbekanntes Bundesland' });
    // Wetter-Ort: { name, lat, lon } oder null
    let weather;
    if (req.body?.weather === null) weather = [null, null, null];
    else if (req.body?.weather !== undefined) {
      const w = req.body.weather;
      const lat = Number(w?.lat);
      const lon = Number(w?.lon);
      const place = cleanText(w?.name, 100);
      if (!place || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return res.status(400).json({ error: 'Ungültiger Ort' });
      weather = [place, lat, lon];
    }
    db.prepare('UPDATE families SET name = ?, state = ? WHERE id = ?').run(name, state, req.familyId);
    if (weather) db.prepare('UPDATE families SET weather_place = ?, weather_lat = ?, weather_lon = ? WHERE id = ?').run(...weather, req.familyId);
    // Formel-1-Rennen im Kalender
    if (req.body?.show_f1 !== undefined) {
      if (typeof req.body.show_f1 !== 'boolean') return res.status(400).json({ error: 'show_f1 muss true/false sein' });
      db.prepare('UPDATE families SET show_f1 = ? WHERE id = ?').run(req.body.show_f1 ? 1 : 0, req.familyId);
    }
    // Feste im Kalender
    for (const col of ['festivals_brauchtum', 'festivals_islam']) {
      if (req.body?.[col] === undefined) continue;
      if (typeof req.body[col] !== 'boolean') return res.status(400).json({ error: `${col} muss true/false sein` });
      db.prepare(`UPDATE families SET ${col} = ? WHERE id = ?`).run(req.body[col] ? 1 : 0, req.familyId);
    }
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });

  app.post('/api/families/:familyId/invite-code', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen den Code erneuern' });
    db.prepare('UPDATE families SET invite_code = ? WHERE id = ?').run(generateInviteCode(), req.familyId);
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });

  /** Mitglied austragen; die Familie behält immer einen Admin und verschwindet mit dem letzten Mitglied */
  const removeMember = (familyId, userId) => {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM memberships WHERE family_id = ? AND user_id = ?').run(familyId, userId);
      // Mitglieder ohne eigenes Konto gibt es nur in dieser Familie
      db.prepare('DELETE FROM users WHERE id = ? AND managed = 1 AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = ?)').run(userId, userId);
      db.prepare('UPDATE tasks SET assignee_id = NULL WHERE family_id = ? AND assignee_id = ?').run(familyId, userId);
      const remaining = db.prepare('SELECT user_id, role FROM memberships WHERE family_id = ? ORDER BY joined_at').all(familyId);
      if (remaining.length === 0) {
        db.prepare('DELETE FROM families WHERE id = ?').run(familyId);
      } else if (!remaining.some((m) => m.role === 'admin')) {
        // Bevorzugt ein Elternteil zum Admin machen
        const next = remaining.find((m) => m.role === 'parent') ?? remaining[0];
        db.prepare('UPDATE memberships SET role = ? WHERE family_id = ? AND user_id = ?').run('admin', familyId, next.user_id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    hub.publish(familyId, 'family');
    hub.publish(familyId, 'tasks');
  };

  app.post('/api/families/:familyId/leave', auth, member, (req, res) => {
    removeMember(req.familyId, req.user.id);
    res.status(204).end();
  });

  const membershipOf = (familyId, userId) =>
    db.prepare('SELECT role FROM memberships WHERE family_id = ? AND user_id = ?').get(familyId, userId);

  // Familienmitglied ohne eigenes Handy (z. B. kleines Kind) – nur Admins.
  // Es taucht überall als Person auf (Aufgaben, Dienste, Termine), kann sich aber nicht anmelden.
  app.post('/api/families/:familyId/members/managed', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen Mitglieder anlegen' });
    const name = cleanText(req.body?.name, 100);
    if (!name) return res.status(400).json({ error: 'Bitte einen Namen angeben' });
    const { lastInsertRowid } = db
      .prepare("INSERT INTO users (name, email, password_hash, color, managed) VALUES (?, ?, '', ?, 1)")
      .run(name, `ohne-konto-${randomBytes(12).toString('hex')}@familyconnect.invalid`, randomColor());
    joinFamily(req.familyId, Number(lastInsertRowid), 'child');
    res.status(201).json(familyDetails(req.familyId));
  });

  // Später ein eigenes Konto einrichten (E-Mail + Passwort), damit die Person sich auf ihrem Handy anmeldet
  app.put('/api/families/:familyId/members/:userId/account', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen Zugänge einrichten' });
    const userId = Number(req.params.userId);
    const target = membershipOf(req.familyId, userId) && db.prepare('SELECT managed FROM users WHERE id = ?').get(userId);
    if (!target) return res.status(404).json({ error: 'Kein Mitglied dieser Familie' });
    if (!target.managed) return res.status(400).json({ error: 'Diese Person hat schon ein eigenes Konto' });
    const email = cleanText(req.body?.email, 200).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Bitte gib eine gültige E-Mail-Adresse an' });
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
      return res.status(409).json({ error: 'Diese E-Mail-Adresse ist bereits registriert' });
    db.prepare('UPDATE users SET email = ?, password_hash = ?, managed = 0 WHERE id = ?').run(email, hashPassword(password), userId);
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });

  // Admin: Passwort, Sperre und angemeldete Geräte eines Mitglieds mit eigenem Konto
  const accountTarget = (req, res) => {
    if (req.role !== 'admin') { res.status(403).json({ error: 'Nur Admins dürfen das' }); return null; }
    const userId = Number(req.params.userId);
    const user = membershipOf(req.familyId, userId) && db.prepare('SELECT id, managed FROM users WHERE id = ?').get(userId);
    if (!user) { res.status(404).json({ error: 'Kein Mitglied dieser Familie' }); return null; }
    if (user.managed) { res.status(400).json({ error: 'Diese Person hat noch kein eigenes Konto' }); return null; }
    return user;
  };
  // Neues Passwort vergeben: entsperrt das Konto und meldet alle Geräte ab
  app.put('/api/families/:familyId/members/:userId/password', auth, member, (req, res) => {
    const user = accountTarget(req, res);
    if (!user) return;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) return res.status(400).json({ error: 'Das Passwort muss mindestens 8 Zeichen haben' });
    db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_at = NULL WHERE id = ?').run(hashPassword(password), user.id);
    if (user.id === req.user.id) db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, hashToken(req.token));
    else db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });
  app.post('/api/families/:familyId/members/:userId/unlock', auth, member, (req, res) => {
    const user = accountTarget(req, res);
    if (!user) return;
    db.prepare('UPDATE users SET failed_logins = 0, locked_at = NULL WHERE id = ?').run(user.id);
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });
  app.get('/api/families/:familyId/members/:userId/sessions', auth, member, (req, res) => {
    const user = accountTarget(req, res);
    if (!user) return;
    const own = hashToken(req.token);
    res.json(db.prepare('SELECT rowid AS id, token_hash, device, created_at, last_seen FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_seen, created_at) DESC').all(user.id)
      .map(({ token_hash, ...s }) => ({ ...s, current: token_hash === own })));
  });
  // Ein einzelnes Gerät abmelden
  app.delete('/api/families/:familyId/members/:userId/sessions/:sessionId', auth, member, (req, res) => {
    const user = accountTarget(req, res);
    if (!user) return;
    const { changes } = db.prepare('DELETE FROM sessions WHERE rowid = ? AND user_id = ? AND token_hash != ?')
      .run(Number(req.params.sessionId), user.id, hashToken(req.token));
    res.status(changes ? 204 : 404).end();
  });
  // Überall abmelden (das eigene, gerade benutzte Gerät bleibt angemeldet)
  app.delete('/api/families/:familyId/members/:userId/sessions', auth, member, (req, res) => {
    const user = accountTarget(req, res);
    if (!user) return;
    const { changes } = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, hashToken(req.token));
    res.json({ removed: Number(changes) });
  });

  // Rolle ändern (Admin, Eltern, Kind) – nur Admins; bei Mitgliedern ohne Konto auch Name und Farbe; Kürzel bei allen
  app.patch('/api/families/:familyId/members/:userId', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen Rollen vergeben' });
    const userId = Number(req.params.userId);
    const target = membershipOf(req.familyId, userId);
    if (!target) return res.status(404).json({ error: 'Kein Mitglied dieser Familie' });
    if (req.body?.initials !== undefined) {
      const initials = cleanInitials(req.body.initials);
      if (initials === undefined) return res.status(400).json({ error: 'Kürzel: höchstens 3 Zeichen' });
      db.prepare('UPDATE users SET initials = ? WHERE id = ?').run(initials, userId);
      if (req.body.name === undefined && req.body.color === undefined && req.body.role === undefined) {
        hub.publish(req.familyId, 'family');
        return res.json(familyDetails(req.familyId));
      }
    }
    const managed = db.prepare('SELECT managed FROM users WHERE id = ?').get(userId).managed;
    if (req.body?.name !== undefined || req.body?.color !== undefined) {
      if (!managed) return res.status(400).json({ error: 'Name und Farbe ändert jede Person selbst' });
      const name = req.body.name === undefined ? undefined : cleanText(req.body.name, 100);
      if (name === '') return res.status(400).json({ error: 'Bitte einen Namen angeben' });
      if (req.body.color !== undefined && !COLORS.includes(req.body.color)) return res.status(400).json({ error: 'Ungültige Farbe' });
      if (name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, userId);
      if (req.body.color) db.prepare('UPDATE users SET color = ? WHERE id = ?').run(req.body.color, userId);
      if (req.body.role === undefined) {
        hub.publish(req.familyId, 'family');
        return res.json(familyDetails(req.familyId));
      }
    }
    const role = req.body?.role;
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Ungültige Rolle' });
    const admins = db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE family_id = ? AND role = 'admin'").get(req.familyId).n;
    if (target.role === 'admin' && role !== 'admin' && admins === 1)
      return res.status(400).json({ error: 'Die Familie braucht mindestens einen Admin' });
    db.prepare('UPDATE memberships SET role = ? WHERE family_id = ? AND user_id = ?').run(role, req.familyId, userId);
    hub.publish(req.familyId, 'family');
    res.json(familyDetails(req.familyId));
  });

  // Mitglied aus der Familie entfernen – nur Admins, sich selbst über „Familie verlassen“
  app.delete('/api/families/:familyId/members/:userId', auth, member, (req, res) => {
    if (req.role !== 'admin') return res.status(403).json({ error: 'Nur Admins dürfen Mitglieder entfernen' });
    const userId = Number(req.params.userId);
    if (userId === req.user.id) return res.status(400).json({ error: 'Zum Austreten bitte „Familie verlassen“ nutzen' });
    if (!membershipOf(req.familyId, userId)) return res.status(404).json({ error: 'Kein Mitglied dieser Familie' });
    removeMember(req.familyId, userId);
    res.json(familyDetails(req.familyId));
  });

  app.get('/api/families/:familyId/stream', auth, member, (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    res.write(': verbunden\n\n');
    const unsubscribe = hub.subscribe(req.familyId, res);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.use(habitsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  if (recipeImporter) app.use(recipesRouter({ auth, member, importer: recipeImporter }));
  if (uploadDir) app.use(feedbackRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), uploadDir }));
  // Feiertage und Schulferien des Bundeslands der Familie
  // Formel-1-Rennen eines Jahres (nur wenn die Familie sie eingeschaltet hat)
  app.get('/api/families/:familyId/formula1', auth, member, async (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    if (year < 1950 || year > 2100) return res.status(400).json({ error: 'Ungültiges Jahr' });
    if (!db.prepare('SELECT show_f1 FROM families WHERE id = ?').get(req.familyId).show_f1) return res.json([]);
    try {
      res.json(await formula1.season(year));
    } catch {
      res.status(502).json({ error: 'Der Formel-1-Kalender ist gerade nicht erreichbar' });
    }
  });

  app.get('/api/families/:familyId/holidays', auth, member, async (req, res) => {
    const { state } = db.prepare('SELECT state FROM families WHERE id = ?').get(req.familyId);
    const year = Number(req.query.year);
    if (!state) return res.json({ state: null, public: [], school: [] });
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ungültiges Jahr' });
    try {
      const data = await holidays.forYear(state, year);
      res.json({ state, ...data, public: data.public.map((h) => ({ ...h, emoji: emojiFor(h.name) })) });
    } catch {
      res.status(502).json({ error: 'Ferien und Feiertage sind gerade nicht abrufbar' });
    }
  });

  // Feste (Heiligabend, Advent, Bayram …) – ohne Bundesland, ohne Internet berechnet
  app.get('/api/families/:familyId/festivals', auth, member, (req, res) => {
    const year = Number(req.query.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return res.status(400).json({ error: 'Ungültiges Jahr' });
    res.json(festivalsFor(year, festivalGroups(req.familyId)));
  });

  app.use(serverUpdateRouter({ auth, member, updater }));
  app.use(backupRouter({ auth, member, backup }));
  app.use(activityRouter(db, { auth, member }));
  app.use(spotifyRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), spotify, publicUrl }));
  app.use(postExtrasRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(weatherRouter(db, { auth, member, weather }));
  app.use(wallRouter(db, { auth, member, hub, weather, tuya, holidays, formula1 }));
  app.use(routinesRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push, weather }));
  app.use(calendarFeedsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), fetchImpl: calendarFetch }));
  app.use(wakeLightRouter(db, { auth, member, holidays, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(pointsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(schoolRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(exercisesRouter(db, { auth, member, push, generator: exerciseGenerator, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(carsRouter(db, { auth, member, kba, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(financeRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(kniffelRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(gamesRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(locateRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push, geocoder, autoTimeoutMs: locateAutoTimeoutMs }));
  app.use(logoSearchRouter(db, { auth, member, finder: logoFinder }));
  app.use(placesRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push, geocoder }));
  app.use(wishesRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(eventCommentsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(climateRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), tuya }));
  app.use(smartRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), tuya }));
  app.use(birthdaysRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(pollsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  app.use(choresRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name) }));
  app.use(requestsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), push }));
  if (uploadDir) app.use(complaintsRouter(db, { auth, member, publish: (familyId, name) => hub.publish(familyId, name), uploadDir, push }));

  for (const resource of RESOURCES) {
    app.use(`/api/families/:familyId/${resource.path}`, auth, member,
      crudRouter(db, resource, (familyId, name) => hub.publish(familyId, name), (change) => {
        recordMentions(db, change);
        followEventDate(db, change, (familyId, name) => hub.publish(familyId, name));
        pointsForTaskChange(db, change, (familyId, name) => hub.publish(familyId, name));
        notifyShopper(db, push, change);
        push?.handleChange(change);
      }));
  }

  app.use('/api', (req, res) => res.status(404).json({ error: 'Unbekannter Endpunkt' }));

  // --- Frontend ausliefern (nach "npm run build") ----------------------------

  if (staticDir && existsSync(staticDir)) {
    // Dateien unter /assets haben einen Hash im Namen und ändern sich nie; alles andere
    // (vor allem index.html) immer frisch laden, damit Updates sofort in der App ankommen
    app.use(express.static(staticDir, {
      setHeaders(res, path) {
        res.set('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }));
    // Wanddisplay für alte Browser – eigene Seite statt der App
    app.get('/wand', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(join(staticDir, 'wand.html'));
    });
    app.get('/{*path}', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(join(staticDir, 'index.html'));
    });
  }

  app.use((err, req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Ungültiges JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Die Anfrage ist zu groß' });
    console.error(err);
    res.status(500).json({ error: 'Interner Fehler' });
  });

  return app;
}

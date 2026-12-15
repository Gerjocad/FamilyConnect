import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'child',
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (family_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  recurrence TEXT NOT NULL DEFAULT 'none',
  member_ids TEXT NOT NULL DEFAULT '[]',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lists (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'shopping',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS list_items (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  quantity TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  due_date TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meals (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  slot TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (family_id, date, slot)
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

// Spalten, die nach der ersten Version dazugekommen sind. Bestehende Datenbanken werden beim Start ergänzt.
const ADDED_COLUMNS = [
  // Übungen: Wiederholung einer früher falsch beantworteten Aufgabe (id der ursprünglichen Aufgabe)
  ['exercise_tasks', 'origin_id', 'INTEGER'],
  ['users', 'beta', 'INTEGER NOT NULL DEFAULT 0'],
  // eigenes Kürzel im runden Bild (z. B. „SA“ und „SE“ statt zweimal „S“); NULL = aus dem Namen
  ['users', 'initials', 'TEXT'],
  // eigene Übersicht: { order: [...], hidden: [...] } als JSON; NULL = Standard
  ['users', 'dashboard', 'TEXT'],
  // Termin aus einem verbundenen Kalender (Google): nur zum Ansehen, Sichtbarkeit über calendar_feeds
  ['events', 'feed_id', 'INTEGER'],
  // Morgen-Nachricht: Uhrzeit (HH:MM) und an welchem Tag zuletzt geschickt
  ['users', 'morning_time', 'TEXT'],
  // Anmeldung: Fehlversuche, Sperre (nach 5 Fehlversuchen, ein Admin gibt frei)
  // Schule: Zeiten der Schulstunden (JSON-Liste [{start, end}])
  ['families', 'school_periods', 'TEXT'],
  // Schlaflicht: Bild um 180° drehen (Matrix steckt andersherum im Gehäuse)
  ['wake_lights', 'rotate', 'INTEGER NOT NULL DEFAULT 0'],
  // Budget: Rest am Monatsende aufs Sparkonto (savings, nach Bestätigung) oder in den nächsten Monat (carry, ab carry_since)
  ['finance_entries', 'rest_mode', "TEXT NOT NULL DEFAULT 'savings'"],
  ['finance_entries', 'carry_since', 'TEXT'],
  ['users', 'failed_logins', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'locked_at', 'TEXT'],
  // Angemeldete Geräte
  ['sessions', 'device', "TEXT NOT NULL DEFAULT ''"],
  ['sessions', 'last_seen', 'TEXT'],
  ['users', 'morning_sent', 'TEXT'],
  // Abendessen-Umfrage: Start und Schluss (HH:MM); NULL = aus
  ['families', 'dinner_poll_time', 'TEXT'],
  ['families', 'dinner_poll_close', 'TEXT'],
  // NULL = Standard nach Rolle (Kinder sammeln Punkte)
  ['memberships', 'collects_points', 'INTEGER'],
  ['families', 'points_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ['families', 'points_released', 'INTEGER NOT NULL DEFAULT 0'],
  ['families', 'points_task', 'INTEGER NOT NULL DEFAULT 5'],
  ['families', 'points_habit', 'INTEGER NOT NULL DEFAULT 2'],
  ['families', 'points_chore', 'INTEGER NOT NULL DEFAULT 5'],
  // Punkte von Kindern erst nach Bestätigung durch Eltern (Standard: an)
  ['families', 'points_approval', 'INTEGER NOT NULL DEFAULT 1'],
  // approved | pending (wartet auf Eltern) | declined (abgelehnt – zählt nicht, bleibt zur Nachverfolgung)
  ['points_ledger', 'status', "TEXT NOT NULL DEFAULT 'approved'"],
  ['families', 'locate_released', 'INTEGER NOT NULL DEFAULT 0'],
  ['families', 'show_f1', 'INTEGER NOT NULL DEFAULT 0'],
  // Feste im Kalender (server/src/festivals.js): Brauchtum (Heiligabend, Advent …) und islamische Feste (Bayram …)
  ['families', 'festivals_brauchtum', 'INTEGER NOT NULL DEFAULT 1'],
  ['families', 'festivals_islam', 'INTEGER NOT NULL DEFAULT 1'],
  ['event_icons', 'highlight', 'INTEGER NOT NULL DEFAULT 0'],
  ['event_icons', 'only_with', "TEXT NOT NULL DEFAULT ''"],
  ['place_presence', 'pending_exit_at', 'TEXT'],
  ['wall_displays', 'sleep_after', 'INTEGER NOT NULL DEFAULT 60'],
  ['wall_displays', 'dark_lux', 'INTEGER NOT NULL DEFAULT 15'],
  ['events', 'exdates', "TEXT NOT NULL DEFAULT '[]'"],
  ['events', 'until', 'TEXT'],
  ['events', 'reminder_minutes', 'INTEGER'],
  ['events', 'cancelled', 'INTEGER NOT NULL DEFAULT 0'],
  // Termin verschoben: an welchem Tag der Kommentar ursprünglich geschrieben wurde („Alter Chat“)
  ['event_comments', 'moved_from', 'TEXT'],
  // „Wo bist du?“: Adresse zum gesendeten Standort (OpenStreetMap)
  ['locate_requests', 'address', 'TEXT'],
  // automatische Antwort: mode 'auto' (Handy antwortet still) oder 'manual'; secret = Einmal-Schlüssel für die stille Antwort
  ['locate_requests', 'mode', "TEXT NOT NULL DEFAULT 'manual'"],
  ['locate_requests', 'secret', 'TEXT'],
  // Finanzen: einmalige Zahlung in diesem Monat (JJJJ-MM)
  ['finance_entries', 'month', 'TEXT'],
  // Finanzen: gilt ab/bis (JJJJ-MM), Abbuchungsmonat (1–12) bei vierteljährlich usw., Haushaltsgeld-Budget
  ['finance_entries', 'valid_from', 'TEXT'],
  ['finance_entries', 'valid_until', 'TEXT'],
  ['finance_entries', 'due_month', 'INTEGER'],
  ['finance_entries', 'budget', 'INTEGER NOT NULL DEFAULT 0'],
  // Raten: [{ date, amount }] als JSON (interval 'plan')
  ['finance_entries', 'schedule', 'TEXT'],
  // Ausgabe vom privaten Konto: personal (vom frei Verfügbaren) | fixed (eigene Fixkosten, vorab) | family (Familienkosten, wird geteilt)
  ['finance_entries', 'treatment', "TEXT NOT NULL DEFAULT 'personal'"],
  ['events', 'cancelled_dates', "TEXT NOT NULL DEFAULT '[]'"],
  // Aus einer Kalenderdatei (.ics) importiert: Name des Kalenders und UID des Termins (für erneuten Import)
  ['events', 'source', "TEXT NOT NULL DEFAULT ''"],
  ['events', 'source_uid', "TEXT NOT NULL DEFAULT ''"],
  ['tasks', 'recurrence', "TEXT NOT NULL DEFAULT 'none'"],
  // Bundesland für Ferien und Feiertage (Kürzel wie NW, server/src/holidays.js)
  ['families', 'state', 'TEXT'],
  ['families', 'weather_place', 'TEXT'],
  // Eigene Ankunft/Abfahrt an Orten teilen (jeder entscheidet selbst, je Familie)
  ['memberships', 'share_places', 'INTEGER NOT NULL DEFAULT 0'],
  ['loans', 'remind_days', 'INTEGER DEFAULT 1'],
  ['families', 'weather_lat', 'REAL'],
  ['families', 'weather_lon', 'REAL'],
  // Die feste Einkaufsliste jeder Familie (nicht löschbar)
  ['lists', 'is_default', 'INTEGER NOT NULL DEFAULT 0'],
  // Warengruppe eines Eintrags (client/src/groceries.ts); leer = automatisch erkennen
  ['list_items', 'category', 'TEXT'],
  // Feste Termine eines Dienstes (z. B. aus dem Abfallkalender); leer = Rhythmus über start_date/interval_weeks
  ['chores', 'dates', "TEXT NOT NULL DEFAULT '[]'"],
  // Gewohnheit hängt an einem NFC-Aufkleber: Kinder haken dann nur per Aufkleber ab
  ['habits', 'nfc_linked', 'INTEGER NOT NULL DEFAULT 0'],
  // Geburtstag (JJJJ-MM-TT)
  ['users', 'birthday', 'TEXT'],
  // Familienmitglied ohne eigenes Handy/Konto (vom Admin angelegt, kann sich nicht anmelden)
  ['users', 'managed', 'INTEGER NOT NULL DEFAULT 0'],
  // Bis wann die Neuigkeiten (Glocke oben) gelesen sind
  ['memberships', 'activity_seen_at', 'TEXT'],
  ['contacts', 'birthday', 'TEXT'],
  // Farbschema der App (client/src/themes.ts)
  ['users', 'theme', "TEXT NOT NULL DEFAULT 'orange'"],
  ['meals', 'recipe_id', 'INTEGER REFERENCES recipes(id) ON DELETE SET NULL'],
  // Autos: Schlüsselnummern aus dem Fahrzeugschein (2.1/2.2), Kraftstoff und Leistung laut KBA
  ['cars', 'hsn', "TEXT NOT NULL DEFAULT ''"],
  ['cars', 'tsn', "TEXT NOT NULL DEFAULT ''"],
  ['cars', 'fuel', "TEXT NOT NULL DEFAULT ''"],
  ['cars', 'kw', 'INTEGER'],
  // Ausgangspunkt, wenn es im Serviceheft noch keinen Eintrag gibt („noch nie gemacht“ / „ab heute rechnen“)
  ['car_tasks', 'base_date', 'TEXT'],
  ['car_tasks', 'base_km', 'INTEGER'],
];

const ADDED_TABLES = `
-- Übungen: Aufgabenblätter für ein Kind (von den Eltern geschrieben oder von der KI erstellt), Lösungen und Antworten
CREATE TABLE IF NOT EXISTS exercise_sets (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  emoji TEXT NOT NULL DEFAULT '📝',
  points INTEGER NOT NULL DEFAULT 1,
  request TEXT NOT NULL DEFAULT '',
  finished_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS exercise_sets_family ON exercise_sets(family_id, member_id);
CREATE TABLE IF NOT EXISTS exercise_tasks (
  id INTEGER PRIMARY KEY,
  set_id INTEGER NOT NULL REFERENCES exercise_sets(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  -- choice | number | text | truefalse
  kind TEXT NOT NULL,
  question TEXT NOT NULL,
  choices TEXT NOT NULL DEFAULT '[]',
  -- richtige Lösung(en), mehrere mit | getrennt; bei choice der Index, bei truefalse true/false
  answer TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  -- Antwort des Kindes: Versuche, zuletzt gegeben, richtig (1/0), fertig
  given TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  correct INTEGER,
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS exercise_tasks_set ON exercise_tasks(set_id, position);
-- Autos: Kilometerstand, Wartungsplan (Service, TÜV …) und Serviceheft (was wann bei wie viel km gemacht wurde)
CREATE TABLE IF NOT EXISTS cars (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  make TEXT NOT NULL DEFAULT 'other',
  model TEXT NOT NULL DEFAULT '',
  plate TEXT NOT NULL DEFAULT '',
  first_registration TEXT,
  notes TEXT NOT NULL DEFAULT '',
  -- zuletzt nach dem Kilometerstand gefragt (JJJJ-MM-TT)
  km_asked TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS car_mileage (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  km INTEGER NOT NULL,
  date TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS car_mileage_car ON car_mileage(car_id, date);
-- Wartungspunkte: alle every_km und/oder every_months; months = feste Monate (z. B. Reifenwechsel „4,10“);
-- next_date = von Hand eingetragener nächster Termin (z. B. TÜV-Plakette)
CREATE TABLE IF NOT EXISTS car_tasks (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🔧',
  every_km INTEGER,
  every_months INTEGER,
  months TEXT NOT NULL DEFAULT '',
  next_date TEXT,
  hint TEXT NOT NULL DEFAULT '',
  -- zuletzt verschickte Erinnerung (Stufe:Fälligkeit), damit jede nur einmal kommt
  notified TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS car_log (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES car_tasks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  km INTEGER,
  cost INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS car_log_car ON car_log(car_id, date);
-- Extrakonten (Erspartes): gehören einer Person und sind nur für sie sichtbar. Monatlich „was übrig bleibt“
-- (rest) oder ein fester Betrag (fixed); Startstand + abgehakte Überweisungen (finance_checks saving:<id>) = Kontostand
CREATE TABLE IF NOT EXISTS finance_savings (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_balance INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'fixed',
  amount INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Schule: Stundenplan (eine Zeile pro Stunde) und Klassenarbeiten/Tests
CREATE TABLE IF NOT EXISTS school_lessons (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL,
  period INTEGER NOT NULL,
  subject TEXT NOT NULL,
  room TEXT NOT NULL DEFAULT '',
  teacher TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS school_lessons_family ON school_lessons(family_id, member_id);
CREATE TABLE IF NOT EXISTS school_exams (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  subject TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'exam',
  topic TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT '',
  -- zuletzt verschickte Erinnerung, z. B. „2026-12-07:3“
  reminded TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS school_exams_family ON school_exams(family_id, date);
-- „Ich gehe einkaufen“: wer gerade mit welcher Liste unterwegs ist
CREATE TABLE IF NOT EXISTS shopping_trips (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT
);
-- Nutzung: nur Zähler je Person, Tag und Bereich (keine Inhalte) – für die Übersicht der Admins
CREATE TABLE IF NOT EXISTS usage_days (
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  area TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (family_id, user_id, day, area)
);
-- Haushaltsgeld: echte Einkäufe, gebucht auf ein Budget (finance_entries.budget = 1)
CREATE TABLE IF NOT EXISTS finance_spending (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  entry_id INTEGER NOT NULL REFERENCES finance_entries(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Abgehakt pro Monat: Überweisung aufs gemeinsame Konto (transfer:<userId>) und Rest aufs Sparkonto (savings)
CREATE TABLE IF NOT EXISTS finance_checks (
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  key TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  done_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (family_id, month, key)
);
-- Verbundene Kalender (Google o. Ä. über die geheime iCal-Adresse); visibility: private | family | custom (viewer_ids)
CREATE TABLE IF NOT EXISTS calendar_feeds (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private',
  viewer_ids TEXT NOT NULL DEFAULT '[]',
  member_ids TEXT NOT NULL DEFAULT '[]',
  last_sync_at TEXT,
  last_error TEXT,
  event_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Schlaflicht / Aufsteh-Ampel: Zeiten (HH:MM) für Schultage und freie Tage, Helligkeit in %
CREATE TABLE IF NOT EXISTS wake_lights (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  member_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  school_moon TEXT NOT NULL DEFAULT '19:30',
  school_dawn TEXT NOT NULL DEFAULT '06:15',
  school_sun TEXT NOT NULL DEFAULT '06:30',
  school_off TEXT NOT NULL DEFAULT '07:30',
  free_moon TEXT NOT NULL DEFAULT '20:00',
  free_dawn TEXT NOT NULL DEFAULT '07:00',
  free_sun TEXT NOT NULL DEFAULT '07:30',
  free_off TEXT NOT NULL DEFAULT '08:30',
  holidays_free INTEGER NOT NULL DEFAULT 1,
  sun_brightness INTEGER NOT NULL DEFAULT 60,
  moon_brightness INTEGER NOT NULL DEFAULT 30,
  test TEXT,
  test_until INTEGER,
  firmware TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);
-- Smart Home: Tuya-Lampen und -Steckdosen, die eine Familie schalten kann
CREATE TABLE IF NOT EXISTS smart_devices (
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'plug',
  kids_allowed INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (family_id, device_id)
);
-- Finanzen (nur Eltern/Admins): owner_id NULL = gemeinsames Konto; Beträge in Cent
CREATE TABLE IF NOT EXISTS finance_entries (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  amount INTEGER NOT NULL,
  interval TEXT NOT NULL DEFAULT 'monthly',
  category TEXT NOT NULL DEFAULT '',
  private INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS finance_entries_family ON finance_entries(family_id);

-- Wie wird aufgeteilt: income (nach Einkommen), remaining (nach dem, was übrig bleibt), custom (eigene Prozente)
CREATE TABLE IF NOT EXISTS finance_settings (
  family_id INTEGER PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'income',
  shares TEXT NOT NULL DEFAULT '{}'
);
-- Umfrage mit Ziel: Ergebnis kommt in den Essensplan (meal) oder als Termin in den Kalender (trip)
CREATE TABLE IF NOT EXISTS poll_plans (
  post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  date TEXT NOT NULL,
  slot TEXT,
  start_time TEXT,
  end_time TEXT,
  result_option_id INTEGER,
  result_ref INTEGER,
  closed_at TEXT
);
CREATE TABLE IF NOT EXISTS habits (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  interval_days INTEGER NOT NULL DEFAULT 1,
  member_ids TEXT NOT NULL DEFAULT '[]',
  reminder_time TEXT,
  -- Geheimer Teil der NFC-Adresse (familyconnect://h/<token>)
  nfc_token TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS habit_checkins (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'app',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (habit_id, user_id, date)
);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'idea',
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  -- Dateinamen der Screenshots im Upload-Ordner
  images TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  servings INTEGER,
  duration TEXT NOT NULL DEFAULT '',
  -- eine Zutat pro Zeile; Zeilen mit „:“ am Ende sind Zwischenüberschriften
  ingredients TEXT NOT NULL DEFAULT '',
  -- ein Arbeitsschritt pro Zeile
  instructions TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  -- Dateinamen der Fotos im Upload-Ordner
  images TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  reply TEXT NOT NULL DEFAULT '',
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  date TEXT,
  time_from TEXT,
  time_to TEXT,
  -- pending → approved | declined | countered → (approved | withdrawn); withdrawn auch direkt
  status TEXT NOT NULL DEFAULT 'pending',
  response_note TEXT NOT NULL DEFAULT '',
  counter_date TEXT,
  counter_time_from TEXT,
  counter_time_to TEXT,
  counter_accepted INTEGER NOT NULL DEFAULT 0,
  event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
  responded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chores (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  -- erster Termin; legt auch den Wochentag fest
  start_date TEXT NOT NULL,
  interval_weeks INTEGER NOT NULL DEFAULT 1,
  -- Reihenfolge der Rotation; leer = niemand fest, nur Erinnerung für alle
  member_ids TEXT NOT NULL DEFAULT '[]',
  -- none | evening (Vorabend 19 Uhr) | morning (7 Uhr am Tag)
  remind TEXT NOT NULL DEFAULT 'evening',
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Kommentare an Terminen; bei Serien gilt ein Kommentar für einen Tag (date)
CREATE TABLE IF NOT EXISTS event_comments (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS event_comments_event ON event_comments(event_id);

-- Wer bei einem Termin eingetragen wurde (beim Anlegen oder später) – für die Glocke
CREATE TABLE IF NOT EXISTS event_mentions (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS event_mentions_user ON event_mentions(family_id, user_id);

-- Wunschlisten: reserved_by sieht der Wünschende nie
CREATE TABLE IF NOT EXISTS wishes (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  reserved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reserved_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Wanddisplays: Lese-Zugang per Link (z. B. altes Tablet an der Wand), vom Admin widerrufbar
CREATE TABLE IF NOT EXISTS wall_displays (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);

-- Kommentare zu Beschwerden (sehen nur, wer die Beschwerde sehen darf)
CREATE TABLE IF NOT EXISTS complaint_comments (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS complaint_comments_complaint ON complaint_comments(complaint_id);

-- Ausgeliehenes (z. B. Bücher aus der Bücherei) mit Rückgabedatum
CREATE TABLE IF NOT EXISTS loans (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  member_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  lender TEXT NOT NULL DEFAULT '',
  borrowed_on TEXT,
  due_date TEXT NOT NULL,
  returned INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  -- zuletzt verschickte Erinnerung, z. B. „2026-10-21:morgen“ (pro Tag und Art nur einmal)
  reminded TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Orte (Zuhause, Schule, Arbeit …) für „angekommen/losgegangen“ – Android meldet das Betreten/Verlassen
CREATE TABLE IF NOT EXISTS places (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '📍',
  address TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  radius INTEGER NOT NULL DEFAULT 50,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Wer worüber Bescheid bekommen möchte: Person (member_id) an Ort, Ankommen/Verlassen, optional Zeitfenster
CREATE TABLE IF NOT EXISTS place_prefs (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  arrive INTEGER NOT NULL DEFAULT 1,
  leave INTEGER NOT NULL DEFAULT 0,
  weekdays_only INTEGER NOT NULL DEFAULT 0,
  from_time TEXT,
  to_time TEXT,
  UNIQUE (user_id, member_id, place_id)
);

-- Wo jemand gerade ist (letzte Meldung je Person und Ort)
CREATE TABLE IF NOT EXISTS place_presence (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  inside INTEGER NOT NULL,
  changed_at TEXT NOT NULL,
  notified_enter_at TEXT,
  notified_exit_at TEXT,
  PRIMARY KEY (user_id, place_id)
);

-- Pinnwand: Kommentare und Reaktionen (eine je Person und Beitrag)
CREATE TABLE IF NOT EXISTS post_comments (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS post_comments_post ON post_comments(post_id);
CREATE TABLE IF NOT EXISTS post_reactions (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (post_id, user_id)
);

-- Musik: Spotify-Verbindung je Familie (nur Tokens) und Karten/Aufkleber mit Playlists
CREATE TABLE IF NOT EXISTS spotify_accounts (
  family_id INTEGER PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  expires_at INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  product TEXT NOT NULL DEFAULT '',
  -- fester Lautsprecher (z. B. Google Home); leer = der gerade aktive
  device_id TEXT,
  device_name TEXT,
  connected_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS music_cards (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  uri TEXT NOT NULL,
  image TEXT,
  emoji TEXT NOT NULL DEFAULT '🎵',
  shuffle INTEGER NOT NULL DEFAULT 0,
  -- für NFC-Aufkleber/RFID-Karten: familyconnect://h/m/<token>
  token TEXT NOT NULL UNIQUE,
  played_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Musik-Box (ESP32 mit Kartenleser): Code statt Anmeldung, merkt sich die zuletzt gesteckte Karte
CREATE TABLE IF NOT EXISTS music_boxes (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  last_card_id INTEGER REFERENCES music_cards(id) ON DELETE SET NULL,
  removed_at INTEGER,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);

-- Logos/Symbole im Kalender: Termine mit dem Stichwort im Titel zeigen das Bild
CREATE TABLE IF NOT EXISTS event_icons (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL,
  -- kleines Bild als data:-URL (im Browser auf 96 px verkleinert)
  image TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Urlaube: mehrtägig, im Kalender leicht eingefärbt wie die Schulferien
CREATE TABLE IF NOT EXISTS vacations (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  member_ids TEXT NOT NULL DEFAULT '[]',
  -- Farbe der Markierung (#rrggbb); leer = Farbe der ersten Person
  color TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Ausnahmen pro Termin eines Dienstes: getauscht und/oder erledigt
CREATE TABLE IF NOT EXISTS chore_days (
  chore_id INTEGER NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  done_at TEXT,
  PRIMARY KEY (chore_id, date)
);

-- Geschenkideen für ein Mitglied (das sie nicht sieht) oder einen Kontakt
CREATE TABLE IF NOT EXISTS gift_ideas (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  for_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  for_contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  bought INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Abstimmungen: Antworten und Stimmen gehören zu einem Pinnwand-Beitrag
CREATE TABLE IF NOT EXISTS poll_options (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS poll_votes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

-- Tuya-Thermometer, die eine Familie sieht, mit Grenzwerten für Warnungen
CREATE TABLE IF NOT EXISTS climate_sensors (
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  min_temp REAL,
  max_temp REAL,
  min_humidity REAL,
  max_humidity REAL,
  position INTEGER NOT NULL DEFAULT 0,
  -- zuletzt gemeldete Überschreitungen (JSON), damit nicht ständig gewarnt wird
  alert_state TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (family_id, device_id)
);

CREATE TABLE IF NOT EXISTS devices (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'android',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Testfunktionen und Punkte & Belohnungen
CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  -- eindeutige Erledigung (z. B. task:12), damit nichts doppelt zählt und Rückgängig genau diese Punkte abzieht
  ref TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS points_ledger_ref ON points_ledger (family_id, ref) WHERE ref IS NOT NULL;
CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🎁',
  cost INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reward_redemptions (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id INTEGER REFERENCES rewards(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL,
  cost INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- „Wo bist du?“: einmalige Standort-Abfragen, nach 24 Stunden gelöscht
CREATE TABLE IF NOT EXISTS locate_requests (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  from_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  lat REAL,
  lon REAL,
  accuracy INTEGER,
  message TEXT,
  answered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Spiele: Online-Partien und Bestenlisten
CREATE TABLE IF NOT EXISTS game_matches (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  player1 INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  player2 INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  board TEXT NOT NULL,
  turn INTEGER NOT NULL DEFAULT 1,
  -- 1/2 = Gewinner, 0 = unentschieden, NULL = läuft
  winner INTEGER,
  line TEXT NOT NULL DEFAULT '[]',
  last_move TEXT NOT NULL DEFAULT 'null',
  resigned INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS game_scores (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  score INTEGER NOT NULL,
  seconds INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Kniffel online (2–6 Spieler)
CREATE TABLE IF NOT EXISTS kniffel_matches (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  players TEXT NOT NULL,
  state TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function migrate(db) {
  // Zuerst die neuen Tabellen, weil neue Spalten auf sie verweisen können (meals.recipe_id)
  db.exec(ADDED_TABLES);
  for (const [table, column, definition] of ADDED_COLUMNS) {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  // Früher gab es nur Admin und „Mitglied“ – bisherige Mitglieder werden Eltern
  db.exec("UPDATE memberships SET role = 'parent' WHERE role = 'member'");
  // Kommentare von Einzelterminen, die vor Version 1.65 verschoben wurden, hingen noch am alten Tag → „Alter Chat“
  db.exec(`UPDATE event_comments SET moved_from = date, date = (SELECT substr(e.start, 1, 10) FROM events e WHERE e.id = event_id)
    WHERE moved_from IS NULL AND event_id IN (SELECT id FROM events WHERE recurrence = 'none')
      AND date != (SELECT substr(e.start, 1, 10) FROM events e WHERE e.id = event_id)`);
  for (const { id } of db.prepare('SELECT id FROM families').all()) ensureShoppingList(db, id);
  // Finanzen (01.12.2026): Aufteilung immer „Gleich viel übrig“; „feste Kosten“ gibt es nicht mehr → „Teilen wir uns“
  db.exec("UPDATE finance_settings SET mode = 'equal_left' WHERE mode != 'equal_left'");
  db.exec("UPDATE finance_entries SET treatment = 'family' WHERE treatment = 'fixed'");
}

/** Jede Familie hat genau eine feste „Einkaufsliste“; eine vorhandene gleichnamige wird übernommen */
export function ensureShoppingList(db, familyId) {
  if (db.prepare('SELECT 1 FROM lists WHERE family_id = ? AND is_default = 1').get(familyId)) return;
  const existing = db.prepare(
    "SELECT id FROM lists WHERE family_id = ? AND kind = 'shopping' AND name = 'Einkaufsliste' COLLATE NOCASE ORDER BY id LIMIT 1"
  ).get(familyId);
  if (existing) db.prepare("UPDATE lists SET is_default = 1, name = 'Einkaufsliste' WHERE id = ?").run(existing.id);
  else db.prepare("INSERT INTO lists (family_id, name, kind, is_default) VALUES (?, 'Einkaufsliste', 'shopping', 1)").run(familyId);
}

export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

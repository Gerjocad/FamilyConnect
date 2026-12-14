import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { AppRelease } from './appRelease.js';
import { openDatabase } from './db.js';
import { loadServiceAccount, PushService } from './push.js';
import { RecipeImporter } from './recipeImport.js';
import { checkClimateAlerts } from './climate.js';
import { ServerBackup, watchBackup } from './backup.js';
import { syncAllFeeds } from './calendarFeeds.js';
import { runRoutines } from './routines.js';
import { checkLoanReminders } from './loans.js';
import { checkExamReminders } from './school.js';
import { KbaTypes } from './kba.js';
import { ExerciseGenerator } from './exercises.js';
import { checkCarReminders } from './cars.js';
import { SpotifyClient } from './spotify.js';
import { TuyaClient } from './tuya.js';
import { readInstalled, ServerUpdate } from './serverUpdate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const port = Number(process.env.PORT ?? 3001);
// Hinter einem Reverse-Proxy (Caddy) nur lokal lauschen: HOST=127.0.0.1
const host = process.env.HOST;
const dbFile = process.env.DATABASE_FILE ?? join(root, 'data', 'familyconnect.db');

const db = openDatabase(dbFile);
const push = new PushService(db, loadServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT));
// GitHub-Repository mit den App-Releases; APP_RELEASES_REPO=off schaltet die Update-Prüfung ab
const releasesRepo = process.env.APP_RELEASES_REPO ?? 'Gerjocad/FamilyConnect';
const appRelease = new AppRelease(releasesRepo === 'off' ? null : releasesRepo);
// Hochgeladene Dateien (Screenshots im Feedback) liegen neben der Datenbank
const uploadDir = process.env.UPLOAD_DIR ?? join(dirname(dbFile), 'uploads');
// Rezept-Import per KI (optional): Schlüssel als Variable oder in einer Datei, siehe deploy/KI.md
const recipeImporter = new RecipeImporter({
  apiKey: process.env.ANTHROPIC_API_KEY,
  apiKeyFile: process.env.ANTHROPIC_API_KEY_FILE ?? '/etc/familyconnect/anthropic.key',
  model: process.env.ANTHROPIC_MODEL,
});
// Thermometer über die Tuya-Cloud (optional, siehe deploy/TUYA.md)
const tuya = new TuyaClient({ configFile: process.env.TUYA_CONFIG ?? '/etc/familyconnect/tuya.json' });
// Update aus der App: Anforderungsdatei für familyconnect-update.path (nur auf dem Server gesetzt, siehe deploy/install.sh)
const updater = new ServerUpdate({ requestFile: process.env.UPDATE_REQUEST_FILE, installed: readInstalled(root) });
// Musik über Spotify (optional, siehe deploy/SPOTIFY.md)
const spotify = new SpotifyClient({ configFile: process.env.SPOTIFY_CONFIG ?? '/etc/familyconnect/spotify.json' });
const backup = new ServerBackup({ requestFile: process.env.BACKUP_REQUEST_FILE });
const app = createApp(db, { staticDir: join(root, 'client', 'dist'), push, appRelease, uploadDir, recipeImporter, tuya, updater, spotify, backup, inviteOnly: true, kba: new KbaTypes({ cacheFile: join(dirname(dbFile), 'kba-sv42.json') }),
  // Übungen für die Kinder per KI – gleicher Schlüssel wie beim Rezept-Import
  exerciseGenerator: new ExerciseGenerator({
    apiKey: process.env.ANTHROPIC_API_KEY,
    apiKeyFile: process.env.ANTHROPIC_API_KEY_FILE ?? '/etc/familyconnect/anthropic.key',
    model: process.env.ANTHROPIC_EXERCISE_MODEL,
  }),
});
if (backup.enabled) watchBackup(db, backup, push);
// Morgen-Nachricht und Abendessen-Umfrage: jede Minute prüfen (Server läuft in deutscher Zeit)
setInterval(() => void runRoutines(db, { push, publish: app.locals.publish, weather: app.locals.weather }).catch((err) => console.error('Tagesabläufe:', err.message)), 60 * 1000).unref();
// Verbundene Kalender (Google) alle 15 Minuten abgleichen
const syncFeeds = () => void syncAllFeeds(db, { publish: app.locals.publish }).catch((err) => console.error('Kalender-Abgleich:', err.message));
setTimeout(syncFeeds, 30_000).unref();
setInterval(syncFeeds, 15 * 60 * 1000).unref();
// Alle 10 Minuten Grenzwerte prüfen und die Eltern warnen
setInterval(() => void checkClimateAlerts(db, tuya, push).catch((err) => console.error('Raumklima-Prüfung:', err.message)), 10 * 60 * 1000).unref();
// Rückgabe-Erinnerungen für Ausgeliehenes (Vortag 17 Uhr, Tag selbst 7 Uhr)
setInterval(() => {
  try {
    checkLoanReminders(db, push);
    checkExamReminders(db, push);
    checkCarReminders(db, push);
  } catch (err) {
    console.error('Ausleih-Erinnerungen:', err.message);
  }
}, 10 * 60 * 1000).unref();

app.listen(port, host, () => {
  console.log(`FamilyConnect läuft auf http://localhost:${port}`);
  console.log(recipeImporter.aiEnabled ? '  Rezept-Import per KI: aktiv' : '  Rezept-Import per KI: aus (nur Seiten mit Rezept-Daten)');
  console.log(spotify.enabled ? '  Spotify: eingerichtet' : '  Spotify: aus (keine /etc/familyconnect/spotify.json)');
  console.log(tuya.enabled ? '  Tuya-Thermometer: aktiv' : '  Tuya-Thermometer: aus (keine /etc/familyconnect/tuya.json)');
  console.log(push.enabled ? '  Push-Benachrichtigungen: aktiv' : '  Push-Benachrichtigungen: aus (FIREBASE_SERVICE_ACCOUNT nicht gesetzt)');
  // Adressen anzeigen, die man in der Android-App eintragen kann
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  im Heimnetz erreichbar unter http://${a.address}:${port}`);
    }
  }
});

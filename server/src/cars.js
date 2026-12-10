// Autos: Kilometerstand, Wartungsplan und Serviceheft – mit Erinnerungen an die Eltern.
// Erinnert wird erst, wenn einmal ein Kilometerstand eingetragen ist.
// Fälligkeit je Wartungspunkt: zuletzt gemacht (Serviceheft) + alle X km / alle X Monate, was zuerst kommt.
// Für km-Fälligkeiten wird aus den Kilometerständen geschätzt, wann es so weit ist.
import { Router } from 'express';
import { isManager } from './permissions.js';
import { parseKey, toKey, todayKey } from './dates.js';

export const MAKES = ['ford', 'mercedes', 'other'];
const DEFAULT_KM_PER_YEAR = 13_000;   // deutscher Durchschnitt, bis genug Kilometerstände da sind
const SOON_DAYS = 30;
const SOON_KM = 1_000;

// Richtwerte (Stand Recherche 12/2026) – jeder Punkt lässt sich in der App anpassen oder löschen.
// `skip`: bei welchen Antrieben der Punkt wegfällt (electric = Elektro/Wasserstoff).
const COMBUSTION = ['electric'];
const COMMON = [
  { emoji: '🔍', title: 'TÜV (HU/AU)', every_months: 24, hint: 'Alle 2 Jahre (beim Neuwagen erst nach 3 Jahren). Den Monat von der Plakette als „nächster Termin“ eintragen.' },
  { emoji: '🧪', title: 'Bremsflüssigkeit wechseln', every_months: 24, hint: 'Alle 2 Jahre – zieht Wasser und bremst dann schlechter. Bei Mercedes meist im Service B enthalten.' },
  { emoji: '🛞', title: 'Reifenwechsel', months: '4,10', hint: 'Faustregel „von O bis O“: im Oktober Winterreifen, an Ostern Sommerreifen. Bei Ganzjahresreifen löschen.' },
  { emoji: '❄️', title: 'Wintercheck', months: '10', hint: 'Jeden Herbst: Frostschutz im Kühler und Wischwasser, Scheibenwischer, Licht, Batterie. Viele Werkstätten machen das kostenlos.' },
  { emoji: '🌬️', title: 'Klimaservice', every_months: 24, hint: 'Etwa alle 2 Jahre: Kältemittel prüfen/auffüllen, Anlage desinfizieren. Der Innenraumfilter wird meist bei der Inspektion getauscht.' },
  { emoji: '🛑', title: 'Bremsbeläge prüfen/wechseln', every_km: 40_000, hint: 'Richtwert: Beläge halten etwa 20.000–50.000 km, je nach Fahrweise. Werden bei der Inspektion geprüft – Quietschen oder Warnlampe: sofort hin.' },
  { emoji: '💿', title: 'Bremsscheiben', every_km: 80_000, hint: 'Richtwert: meist jeder zweite Belagwechsel. Bremsanlage insgesamt etwa 40.000–120.000 km.' },
  { emoji: '🔘', title: 'Neue Reifen', every_km: 50_000, every_months: 72, hint: 'Gesetzlich mind. 1,6 mm Profil, empfohlen 4 mm (Winter) bzw. 3 mm (Sommer). Reifen älter als 6–8 Jahre ersetzen – Alter steht als DOT-Nummer auf der Flanke (z. B. 2321 = Woche 23/2021).' },
  { emoji: '🔋', title: '12-Volt-Batterie', every_months: 72, hint: 'Hält meist 5–6 Jahre. Ab 4 Jahren im Herbst testen lassen.' },
  { emoji: '🌀', title: 'Luftfilter', every_km: 40_000, every_months: 48, skip: COMBUSTION, hint: 'Richtwert 30.000–60.000 km – oft Teil der Inspektion. Genauen Wert im Serviceheft prüfen.' },
  { emoji: '💧', title: 'Kühlmittel wechseln', every_km: 150_000, every_months: 120, hint: 'Langzeit-Kühlmittel: je nach Hersteller 5–15 Jahre. Frostschutz jeden Herbst prüfen (Wintercheck).' },
  { emoji: '🛻', title: 'Stoßdämpfer prüfen', every_km: 100_000, hint: 'Ab etwa 80.000–100.000 km prüfen lassen (längerer Bremsweg, Schaukeln). Tausch immer paarweise je Achse.' },
  { emoji: '⛽', title: 'Kraftstofffilter', every_km: 60_000, every_months: 48, skip: ['electric', 'petrol'], hint: 'Diesel: Richtwert 60.000 km oder 4 Jahre – genauen Wert im Serviceheft prüfen.' },
  { emoji: '🩹', title: 'Verbandkasten prüfen', every_months: 60, hint: 'Pflicht im Auto (DIN 13164). Sterile Teile haben ein Ablaufdatum – bei der HU wird es manchmal kontrolliert. Warnweste(n) und Warndreieck gleich mit prüfen.' },
  { emoji: '📄', title: 'Kfz-Versicherung vergleichen', months: '11', hint: 'Stichtag zum Wechseln ist meist der 30. November (Kündigung bis dahin, Wechsel zum 1. Januar).' },
];
const DEFAULT_TASKS = {
  ford: [
    { emoji: '🔧', title: 'Inspektion', every_km: 20_000, every_months: 12, hint: 'Ford: jedes Jahr oder alle 20.000 km – was zuerst kommt. Ölwechsel und Filter sind dabei.' },
    { emoji: '⚡', title: 'Zündkerzen', every_km: 60_000, every_months: 48, skip: ['electric', 'diesel'], hint: 'Richtwert für Benziner – genauen Wert im Serviceheft prüfen.' },
    { emoji: '⚙️', title: 'Zahnriemen', every_km: 150_000, every_months: 120, skip: COMBUSTION, hint: 'Je nach Motor 150.000–240.000 km oder 10 Jahre, Wasserpumpe gleich mit tauschen. Beim 1.0 EcoBoost läuft der Riemen im Öl: nur das vorgeschriebene Öl! Manche Focus ab 2018 haben eine Steuerkette – dann diesen Punkt löschen.' },
  ],
  mercedes: [
    { emoji: '🔧', title: 'Service (A/B im Wechsel)', every_km: 25_000, every_months: 12, hint: 'ASSYST: jedes Jahr oder alle 25.000 km, Service A und B wechseln sich ab. Zeigt das Auto etwas anderes an, gilt die Anzeige.' },
    { emoji: '⚡', title: 'Zündkerzen', every_km: 60_000, every_months: 60, skip: ['electric', 'diesel'], hint: 'Richtwert für Benziner – genauen Wert im Serviceheft prüfen.' },
    { emoji: '🕹️', title: 'Getriebeöl (Automatik)', every_km: 60_000, skip: COMBUSTION, hint: 'Doppelkupplungsgetriebe (7G-/8G-DCT): Ölwechsel wird oft um 60.000 km empfohlen – im Serviceheft prüfen. Bei Schaltgetriebe löschen.' },
  ],
  other: [
    { emoji: '🔧', title: 'Inspektion', every_km: 15_000, every_months: 12, hint: 'Richtwert – genauen Wert im Serviceheft prüfen.' },
  ],
};

/** Antrieb aus dem Kraftstoff laut KBA */
const driveOf = (fuel = '') => (fuel === 'Elektro' || fuel === 'Wasserstoff' ? 'electric' : /Diesel/.test(fuel) ? 'diesel' : 'petrol');

/** Wartungsplan zur Marke – Diesel brauchen keine Zündkerzen, E-Autos auch keinen Zahnriemen usw. */
function tasksFor(make, fuel = '') {
  const drive = driveOf(fuel);
  return [...DEFAULT_TASKS[make], ...COMMON].filter((t) => !t.skip?.includes(drive));
}

const addMonths = (key, n) => {
  const d = parseKey(key);
  const day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return toKey(t);
};
const addDays = (key, n) => toKey(new Date(parseKey(key).getTime() + n * 86_400_000));
const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86_400_000);

/** Nächster Monatserster aus `months` („4,10“) nach dem Datum `after` */
function nextSeasonDate(months, after) {
  const list = months.split(',').map(Number).filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);
  if (!list.length) return null;
  const d = parseKey(after);
  for (let y = d.getUTCFullYear(); y <= d.getUTCFullYear() + 1; y++) {
    for (const m of list) {
      const key = `${y}-${String(m).padStart(2, '0')}-01`;
      if (key > after) return key;
    }
  }
  return null;
}

/** Kilometerstand und Fahrleistung aus allen Angaben (Kilometerstände und Serviceheft) */
function mileageOf(db, carId) {
  const points = [
    ...db.prepare('SELECT km, date FROM car_mileage WHERE car_id = ?').all(carId),
    ...db.prepare('SELECT km, date FROM car_log WHERE car_id = ? AND km IS NOT NULL').all(carId),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
  if (!points.length) return { km: null, date: null, perDay: DEFAULT_KM_PER_YEAR / 365, estimated: true };
  const latest = points.reduce((best, p) => (p.km > best.km ? p : best), points[0]);
  const first = points[0];
  const span = daysBetween(first.date, latest.date);
  // erst ab einem Monat Abstand und plausibler Fahrleistung selbst rechnen
  const perDay = span >= 30 && latest.km > first.km ? (latest.km - first.km) / span : null;
  return { km: latest.km, date: latest.date, perDay: perDay ?? DEFAULT_KM_PER_YEAR / 365, estimated: perDay === null };
}

/** Stand eines Wartungspunkts: zuletzt, fällig (km/Datum), geschätztes Datum, Stufe */
export function taskStatus(task, last, mileage, today) {
  let dueDate = null;
  if (task.months) dueDate = nextSeasonDate(task.months, last?.date ?? addDays(today, -1));
  else if (task.next_date && (!last || task.next_date > last.date)) dueDate = task.next_date;
  else if (task.every_months && last) dueDate = addMonths(last.date, task.every_months);
  const dueKm = task.every_km && last?.km != null ? last.km + task.every_km : null;
  const kmLeft = dueKm != null && mileage.km != null ? dueKm - mileage.km : null;
  // Wann ist der km-Stand ungefähr erreicht? (ab dem Tag des letzten Kilometerstands hochgerechnet)
  const kmDate = kmLeft != null ? addDays(mileage.date ?? today, Math.max(0, Math.round(kmLeft / mileage.perDay))) : null;
  const when = [dueDate, kmDate].filter(Boolean).sort()[0] ?? null;
  let level = 'unknown';
  if (when || kmLeft != null) {
    const daysLeft = when ? daysBetween(today, when) : Infinity;
    if (daysLeft < 0 || (kmLeft != null && kmLeft <= 0)) level = 'overdue';
    else if (daysLeft <= SOON_DAYS || (kmLeft != null && kmLeft <= SOON_KM)) level = 'soon';
    else level = 'ok';
  }
  return { last: last ?? null, due_date: dueDate, due_km: dueKm, km_left: kmLeft, km_date: kmDate, when, level };
}

function carDetails(db, car, today = todayKey()) {
  const mileage = mileageOf(db, car.id);
  const lastOf = db.prepare('SELECT date, km FROM car_log WHERE task_id = ? ORDER BY date DESC, id DESC LIMIT 1');
  const tasks = db.prepare('SELECT * FROM car_tasks WHERE car_id = ? ORDER BY position, id').all(car.id).map((t) => {
    const { notified, base_date, base_km, ...rest } = t;
    // ohne Eintrag im Serviceheft: Ausgangspunkt „noch nie gemacht“ bzw. „ab dann gerechnet“
    const last = lastOf.get(t.id) ?? (base_date ? { date: base_date, km: base_km, base: base_km === 0 ? 'never' : 'from' } : undefined);
    return { ...rest, status: mileage.km == null ? null : taskStatus(t, last, mileage, today) };
  });
  const titles = new Set(tasks.map((t) => t.title));
  return {
    ...car,
    km: mileage.km,
    km_date: mileage.date,
    km_per_year: Math.round(mileage.perDay * 365),
    km_estimated: mileage.estimated,
    tasks,
    /** empfohlene Punkte, die (noch) fehlen – z. B. bei älteren Autos oder gelöschten Punkten */
    missing_defaults: tasksFor(car.make, car.fuel).filter((t) => !titles.has(t.title)).map((t) => t.title),
    log: db.prepare('SELECT * FROM car_log WHERE car_id = ? ORDER BY date DESC, id DESC').all(car.id),
  };
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const dateOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const intOr = (v, min, max) => (v === null || v === undefined || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : undefined);

export function carsRouter(db, { auth, member, publish, kba }) {
  const router = Router();
  const base = '/api/families/:familyId/cars';
  const managers = (req, res, next) => (isManager(req.role) ? next() : res.status(403).json({ error: 'Das machen die Eltern' }));
  const changed = (req) => publish(req.familyId, 'cars');
  const findCar = (req, res) => {
    const car = db.prepare('SELECT * FROM cars WHERE family_id = ? AND id = ?').get(req.familyId, Number(req.params.carId));
    if (!car) res.status(404).json({ error: 'Auto nicht gefunden' });
    return car;
  };
  const addTasks = (familyId, carId, list) => {
    let position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM car_tasks WHERE car_id = ?').get(carId).p;
    const insert = db.prepare('INSERT INTO car_tasks (family_id, car_id, title, emoji, every_km, every_months, months, hint, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const t of list) insert.run(familyId, carId, t.title, t.emoji, t.every_km ?? null, t.every_months ?? null, t.months ?? '', t.hint ?? '', position++);
  };
  const carFields = (b, current = {}) => {
    const out = {
      name: b.name === undefined ? current.name : text(b.name, 60),
      make: b.make === undefined ? current.make ?? 'other' : MAKES.includes(b.make) ? b.make : null,
      model: b.model === undefined ? current.model ?? '' : text(b.model, 80),
      plate: b.plate === undefined ? current.plate ?? '' : text(b.plate, 20).toUpperCase(),
      first_registration: b.first_registration === undefined ? current.first_registration ?? null : b.first_registration ? (dateOk(b.first_registration) ? b.first_registration : undefined) : null,
      notes: b.notes === undefined ? current.notes ?? '' : text(b.notes, 2000),
      hsn: b.hsn === undefined ? current.hsn ?? '' : text(b.hsn, 4),
      tsn: b.tsn === undefined ? current.tsn ?? '' : text(b.tsn, 3).toUpperCase(),
      fuel: b.fuel === undefined ? current.fuel ?? '' : text(b.fuel, 40),
      kw: b.kw === undefined ? current.kw ?? null : intOr(b.kw, 1, 2000),
    };
    if (!out.name) return { error: 'Bitte einen Namen angeben' };
    if (!out.make) return { error: 'Unbekannte Marke' };
    if (out.first_registration === undefined) return { error: 'Ungültige Erstzulassung' };
    if (out.hsn && !/^\d{4}$/.test(out.hsn)) return { error: 'HSN hat 4 Ziffern (Fahrzeugschein Feld 2.1)' };
    if (out.tsn && !/^[0-9A-Z]{3}$/.test(out.tsn)) return { error: 'TSN: die ersten 3 Zeichen aus Feld 2.2' };
    if (out.kw === undefined) out.kw = null;
    return out;
  };

  // Fahrzeugtyp über HSN/TSN beim KBA nachschlagen
  router.get(`${base}/lookup`, auth, member, managers, async (req, res) => {
    try {
      const found = await kba?.lookup(req.query.hsn, req.query.tsn);
      if (found === null || found === undefined) return res.status(400).json({ error: 'HSN: 4 Ziffern (Feld 2.1), TSN: 3 Zeichen (Feld 2.2)' });
      res.json(found);
    } catch (err) {
      console.error('KBA-Verzeichnis:', err.message);
      res.status(503).json({ error: 'Das KBA-Verzeichnis ist gerade nicht erreichbar – bitte später nochmal versuchen' });
    }
  });

  router.get(base, auth, member, managers, (req, res) => {
    res.json(db.prepare('SELECT * FROM cars WHERE family_id = ? ORDER BY id').all(req.familyId).map((c) => carDetails(db, c)));
  });

  router.post(base, auth, member, managers, (req, res) => {
    const f = carFields(req.body ?? {});
    if (f.error) return res.status(400).json(f);
    const { lastInsertRowid: id } = db.prepare('INSERT INTO cars (family_id, name, make, model, plate, first_registration, notes, hsn, tsn, fuel, kw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(req.familyId, f.name, f.make, f.model, f.plate, f.first_registration, f.notes, f.hsn, f.tsn, f.fuel, f.kw);
    // Wartungsplan mit Richtwerten für die Marke anlegen
    addTasks(req.familyId, id, tasksFor(f.make, f.fuel));
    changed(req);
    res.status(201).json(carDetails(db, db.prepare('SELECT * FROM cars WHERE id = ?').get(id)));
  });

  router.patch(`${base}/:carId`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const f = carFields(req.body ?? {}, car);
    if (f.error) return res.status(400).json(f);
    db.prepare('UPDATE cars SET name = ?, make = ?, model = ?, plate = ?, first_registration = ?, notes = ?, hsn = ?, tsn = ?, fuel = ?, kw = ? WHERE id = ?')
      .run(f.name, f.make, f.model, f.plate, f.first_registration, f.notes, f.hsn, f.tsn, f.fuel, f.kw, car.id);
    changed(req);
    res.json(carDetails(db, db.prepare('SELECT * FROM cars WHERE id = ?').get(car.id)));
  });

  router.delete(`${base}/:carId`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    db.prepare('DELETE FROM cars WHERE id = ?').run(car.id);
    changed(req);
    res.status(204).end();
  });

  // Kilometerstand eintragen { km, date? }
  router.post(`${base}/:carId/mileage`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const km = intOr(req.body?.km, 0, 2_000_000);
    const date = req.body?.date ?? todayKey();
    if (km == null) return res.status(400).json({ error: 'Bitte den Kilometerstand angeben' });
    if (!dateOk(date) || date > todayKey()) return res.status(400).json({ error: 'Ungültiges Datum' });
    const current = mileageOf(db, car.id);
    if (current.km != null && km < current.km && date >= current.date) {
      return res.status(400).json({ error: `Weniger als der letzte Stand (${current.km.toLocaleString('de-DE')} km)` });
    }
    db.prepare('INSERT INTO car_mileage (family_id, car_id, km, date, created_by) VALUES (?, ?, ?, ?, ?)').run(req.familyId, car.id, km, date, req.user.id);
    changed(req);
    res.status(201).json(carDetails(db, car));
  });

  // Wartungspunkte anlegen/ändern/löschen
  const taskFields = (b, current = {}) => {
    const out = {
      title: b.title === undefined ? current.title : text(b.title, 80),
      emoji: b.emoji === undefined ? current.emoji ?? '🔧' : [...text(b.emoji, 8)].slice(0, 2).join('') || '🔧',
      every_km: b.every_km === undefined ? current.every_km ?? null : intOr(b.every_km, 100, 1_000_000),
      every_months: b.every_months === undefined ? current.every_months ?? null : intOr(b.every_months, 1, 240),
      months: b.months === undefined ? current.months ?? '' : String(b.months ?? ''),
      next_date: b.next_date === undefined ? current.next_date ?? null : b.next_date ? (dateOk(b.next_date) ? b.next_date : undefined) : null,
      hint: b.hint === undefined ? current.hint ?? '' : text(b.hint, 500),
    };
    if (!out.title) return { error: 'Bitte einen Namen angeben' };
    if (out.every_km === undefined || out.every_months === undefined) return { error: 'Ungültiges Intervall' };
    if (out.next_date === undefined) return { error: 'Ungültiges Datum' };
    if (out.months && !/^(\d{1,2})(,\d{1,2})*$/.test(out.months)) return { error: 'Ungültige Monate' };
    if (!out.every_km && !out.every_months && !out.months && !out.next_date) return { error: 'Bitte km, Monate oder einen Termin angeben' };
    return out;
  };
  router.post(`${base}/:carId/tasks`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const f = taskFields(req.body ?? {});
    if (f.error) return res.status(400).json(f);
    const position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM car_tasks WHERE car_id = ?').get(car.id).p;
    db.prepare('INSERT INTO car_tasks (family_id, car_id, title, emoji, every_km, every_months, months, next_date, hint, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(req.familyId, car.id, f.title, f.emoji, f.every_km, f.every_months, f.months, f.next_date, f.hint, position);
    changed(req);
    res.status(201).json(carDetails(db, car));
  });
  // fehlende empfohlene Punkte ergänzen
  router.post(`${base}/:carId/tasks/defaults`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const have = new Set(db.prepare('SELECT title FROM car_tasks WHERE car_id = ?').all(car.id).map((t) => t.title));
    addTasks(req.familyId, car.id, tasksFor(car.make, car.fuel).filter((t) => !have.has(t.title)));
    changed(req);
    res.json(carDetails(db, car));
  });

  // Ausgangspunkt ohne Serviceheft-Eintrag: { mode: 'never' } = noch nie gemacht (seit Erstzulassung, 0 km),
  // { mode: 'now' } = weiß nicht – ab heute mit aktuellem Kilometerstand rechnen, { mode: null } = zurücksetzen
  router.post(`${base}/:carId/tasks/:taskId/base`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const task = db.prepare('SELECT * FROM car_tasks WHERE car_id = ? AND id = ?').get(car.id, Number(req.params.taskId));
    if (!task) return res.status(404).json({ error: 'Nicht gefunden' });
    const mode = req.body?.mode ?? null;
    let date = null;
    let km = null;
    if (mode === 'never') {
      date = car.first_registration ?? car.created_at.slice(0, 10);
      km = 0;
    } else if (mode === 'now') {
      date = todayKey();
      km = mileageOf(db, car.id).km;
    } else if (mode !== null) return res.status(400).json({ error: 'Unbekannte Auswahl' });
    db.prepare("UPDATE car_tasks SET base_date = ?, base_km = ?, notified = '' WHERE id = ?").run(date, km, task.id);
    changed(req);
    res.json(carDetails(db, car));
  });

  router.patch(`${base}/:carId/tasks/:taskId`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const task = db.prepare('SELECT * FROM car_tasks WHERE car_id = ? AND id = ?').get(car.id, Number(req.params.taskId));
    if (!task) return res.status(404).json({ error: 'Nicht gefunden' });
    const f = taskFields(req.body ?? {}, task);
    if (f.error) return res.status(400).json(f);
    db.prepare("UPDATE car_tasks SET title = ?, emoji = ?, every_km = ?, every_months = ?, months = ?, next_date = ?, hint = ?, notified = '' WHERE id = ?")
      .run(f.title, f.emoji, f.every_km, f.every_months, f.months, f.next_date, f.hint, task.id);
    changed(req);
    res.json(carDetails(db, car));
  });
  router.delete(`${base}/:carId/tasks/:taskId`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const { changes } = db.prepare('DELETE FROM car_tasks WHERE car_id = ? AND id = ?').run(car.id, Number(req.params.taskId));
    if (!changes) return res.status(404).json({ error: 'Nicht gefunden' });
    changed(req);
    res.json(carDetails(db, car));
  });

  // Serviceheft: erledigt / gemacht { task_id?, title?, date, km?, cost? (Cent), note? }
  router.post(`${base}/:carId/log`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const b = req.body ?? {};
    const task = b.task_id != null ? db.prepare('SELECT * FROM car_tasks WHERE car_id = ? AND id = ?').get(car.id, Number(b.task_id)) : null;
    if (b.task_id != null && !task) return res.status(400).json({ error: 'Unbekannter Wartungspunkt' });
    const title = text(b.title, 120) || task?.title;
    const km = intOr(b.km, 0, 2_000_000);
    const cost = intOr(b.cost, 0, 100_000_000);
    if (!title) return res.status(400).json({ error: 'Was wurde gemacht?' });
    if (!dateOk(b.date) || b.date > todayKey()) return res.status(400).json({ error: 'Ungültiges Datum' });
    if (km === undefined) return res.status(400).json({ error: 'Ungültiger Kilometerstand' });
    if (cost === undefined) return res.status(400).json({ error: 'Ungültige Kosten' });
    db.prepare('INSERT INTO car_log (family_id, car_id, task_id, title, date, km, cost, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(req.familyId, car.id, task?.id ?? null, title, b.date, km, cost, text(b.note, 1000), req.user.id);
    if (task) db.prepare("UPDATE car_tasks SET notified = '' WHERE id = ?").run(task.id);
    changed(req);
    res.status(201).json(carDetails(db, car));
  });
  router.delete(`${base}/:carId/log/:logId`, auth, member, managers, (req, res) => {
    const car = findCar(req, res);
    if (!car) return;
    const { changes } = db.prepare('DELETE FROM car_log WHERE car_id = ? AND id = ?').run(car.id, Number(req.params.logId));
    if (!changes) return res.status(404).json({ error: 'Nicht gefunden' });
    changed(req);
    res.json(carDetails(db, car));
  });

  return router;
}

/**
 * Ab 18 Uhr: Eltern erinnern, wenn ein Wartungspunkt bald fällig (30 Tage / 1.000 km) oder überfällig ist –
 * jede Stufe nur einmal. Dazu einmal im Monat nach dem Kilometerstand fragen, damit die Schätzung stimmt.
 */
export function checkCarReminders(db, push, now = new Date()) {
  if (now.getHours() < 18) return;
  const today = todayKey(now);
  for (const car of db.prepare('SELECT * FROM cars').all()) {
    const parents = db.prepare("SELECT user_id FROM memberships WHERE family_id = ? AND role IN ('admin', 'parent')").all(car.family_id).map((r) => r.user_id);
    const details = carDetails(db, car, today);
    if (details.km == null) continue; // erst nach dem ersten Kilometerstand
    for (const task of details.tasks) {
      const s = task.status;
      if (!s || (s.level !== 'soon' && s.level !== 'overdue')) continue;
      const key = `${s.level}:${s.due_km ?? ''}:${s.due_date ?? ''}`;
      const row = db.prepare('SELECT notified FROM car_tasks WHERE id = ?').get(task.id);
      if (row.notified === key) continue;
      db.prepare('UPDATE car_tasks SET notified = ? WHERE id = ?').run(key, task.id);
      const parts = [];
      if (s.km_left != null) parts.push(s.km_left > 0 ? `noch ca. ${s.km_left.toLocaleString('de-DE')} km` : `${(-s.km_left).toLocaleString('de-DE')} km drüber`);
      if (s.due_date) parts.push(`${s.due_date < today ? 'war fällig' : 'fällig'} ${s.due_date.split('-').reverse().join('.')}`);
      push?.notify(parents, {
        title: `${task.emoji} ${car.name}: ${task.title} ${s.level === 'overdue' ? 'ist fällig' : 'steht bald an'}`,
        body: parts.join(' · ') || 'Bitte prüfen',
        path: `/autos/${car.id}`,
      });
    }
    // Kilometerstand älter als 30 Tage → einmal nachfragen
    const asked = car.km_asked ?? '0000-00-00';
    if (daysBetween(details.km_date, today) >= 30 && daysBetween(asked, today) >= 30) {
      db.prepare('UPDATE cars SET km_asked = ? WHERE id = ?').run(today, car.id);
      push?.notify(parents, { title: `🚗 Wie ist der Kilometerstand vom ${car.name}?`, body: 'Kurz eintragen – dann stimmen die Erinnerungen an Service und Co.', path: `/autos/${car.id}` });
    }
  }
}

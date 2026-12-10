import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { checkCarReminders, taskStatus } from '../src/cars.js';
import { KbaTypes, parseKbaText } from '../src/kba.js';
import { SAMPLE } from './kba-sample.js';

const sent = [];
let server;
let base;
let db;
before(async () => {
  db = openDatabase(':memory:');
  const kba = new KbaTypes({ load: async () => parseKbaText(SAMPLE) });
  const app = createApp(db, { kba, push: { notify: (ids, m) => sent.push([ids, m]), handleChange() {} } });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: res.status === 204 ? null : await res.json() };
}

describe('Autos', () => {
  test('Fälligkeit: was zuerst kommt – km (geschätzt) oder Datum', () => {
    const mileage = { km: 50_000, date: '2026-12-01', perDay: 40 };
    const task = { every_km: 20_000, every_months: 12, months: '', next_date: null };
    // zuletzt bei 40.000 km am 01.06.2026 → 60.000 km in 250 Tagen, Datum 01.06.2027 kommt früher
    let s = taskStatus(task, { date: '2026-06-01', km: 40_000 }, mileage, '2026-12-10');
    assert.equal(s.due_km, 60_000);
    assert.equal(s.km_left, 10_000);
    assert.equal(s.due_date, '2027-06-01');
    assert.equal(s.when, '2027-06-01');
    assert.equal(s.level, 'ok');
    s = taskStatus(task, { date: '2026-06-01', km: 30_500 }, mileage, '2026-12-10');
    assert.equal(s.level, 'soon', 'nur noch 500 km');
    s = taskStatus(task, { date: '2025-11-01', km: 45_000 }, mileage, '2026-12-10');
    assert.equal(s.level, 'overdue', 'Jahr vorbei');
    assert.equal(taskStatus(task, null, mileage, '2026-12-10').level, 'unknown');
    // TÜV-Plakette, Reifenwechsel
    assert.equal(taskStatus({ every_months: 24, months: '', next_date: '2027-03-01' }, null, mileage, '2026-12-10').due_date, '2027-03-01');
    assert.equal(taskStatus({ months: '4,10' }, null, mileage, '2026-12-10').due_date, '2027-04-01');
    assert.equal(taskStatus({ months: '4,10' }, { date: '2027-04-03', km: null }, mileage, '2027-04-05').due_date, '2027-10-01');
  });

  test('Auto anlegen, km eintragen, Serviceheft, Erinnerungen', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@auto.test`, password: 'geheim123' } })).data.token;
    const cem = await reg('Cem');
    const lea = await reg('Lea');
    const { data: fam } = await api('/families', { token: cem, method: 'POST', body: { name: 'F' } });
    await api('/families/join', { token: lea, method: 'POST', body: { code: fam.invite_code } });
    const f = `/families/${fam.id}/cars`;
    assert.equal((await api(f, { token: lea })).status, 403, 'nur Eltern');

    const { data: focus } = await api(f, { token: cem, method: 'POST', body: { name: 'Focus', make: 'ford', plate: 'd-ab 123' } });
    assert.equal(focus.plate, 'D-AB 123');
    assert.equal(focus.km, null);
    const titles = focus.tasks.map((t) => t.title);
    assert.deepEqual(titles.slice(0, 6), ['Inspektion', 'Zündkerzen', 'Zahnriemen', 'TÜV (HU/AU)', 'Bremsflüssigkeit wechseln', 'Reifenwechsel']);
    for (const t of ['Klimaservice', 'Stoßdämpfer prüfen', '12-Volt-Batterie', 'Wintercheck', 'Luftfilter']) assert.ok(titles.includes(t), t);
    assert.ok(!titles.includes('Kraftstofffilter'), 'nur Diesel');
    assert.deepEqual(focus.missing_defaults, []);
    assert.equal(focus.tasks[0].status, null, 'ohne km kein Stand');
    const { data: amg } = await api(f, { token: cem, method: 'POST', body: { name: 'A-Klasse', make: 'mercedes' } });
    assert.equal(amg.tasks[0].title, 'Service (A/B im Wechsel)');

    // ohne Kilometerstand keine Erinnerung
    sent.length = 0;
    checkCarReminders(db, { notify: (ids, m) => sent.push([ids, m]) }, new Date(2026, 11, 10, 19));
    assert.equal(sent.length, 0);

    const today = new Date().toISOString().slice(0, 10);
    let { data: car } = await api(`${f}/${focus.id}/mileage`, { token: cem, method: 'POST', body: { km: 81_000 } });
    assert.equal(car.km, 81_000);
    assert.equal((await api(`${f}/${focus.id}/mileage`, { token: cem, method: 'POST', body: { km: 80_000 } })).status, 400, 'weniger als vorher');

    // Inspektion zuletzt bei 61.500 km → noch 500 km → „bald“
    const insp = car.tasks.find((t) => t.title === 'Inspektion');
    ({ data: car } = await api(`${f}/${focus.id}/log`, { token: cem, method: 'POST', body: { task_id: insp.id, date: today, km: 61_500, cost: 18900, note: 'Ford Autohaus' } }));
    const s = car.tasks.find((t) => t.id === insp.id).status;
    assert.equal(s.km_left, 500);
    assert.equal(s.level, 'soon');
    assert.equal(car.log[0].title, 'Inspektion');
    assert.equal(car.log[0].cost, 18900);
    // TÜV laut Plakette
    const tuv = car.tasks.find((t) => t.title.startsWith('TÜV'));
    ({ data: car } = await api(`${f}/${focus.id}/tasks/${tuv.id}`, { token: cem, method: 'PATCH', body: { next_date: '2027-03-01' } }));
    assert.equal(car.tasks.find((t) => t.id === tuv.id).status.due_date, '2027-03-01');
    // „noch nie gemacht“: Zahnriemen ab 0 km → bei 150.000 km; „ab heute“: Bremsbeläge ab 81.000 km
    const belt = car.tasks.find((t) => t.title === 'Zahnriemen');
    assert.equal(belt.status.level, 'unknown');
    ({ data: car } = await api(`${f}/${focus.id}/tasks/${belt.id}/base`, { token: cem, method: 'POST', body: { mode: 'never' } }));
    let st = car.tasks.find((t) => t.id === belt.id).status;
    assert.equal(st.due_km, 150_000);
    assert.equal(st.last.base, 'never');
    const pads = car.tasks.find((t) => t.title.startsWith('Bremsbeläge'));
    ({ data: car } = await api(`${f}/${focus.id}/tasks/${pads.id}/base`, { token: cem, method: 'POST', body: { mode: 'now' } }));
    st = car.tasks.find((t) => t.id === pads.id).status;
    assert.equal(st.due_km, 121_000);
    assert.equal(st.last.base, 'from');
    // gelöschten Punkt wieder ergänzen
    ({ data: car } = await api(`${f}/${focus.id}/tasks/${pads.id}`, { token: cem, method: 'DELETE' }));
    assert.deepEqual(car.missing_defaults, ['Bremsbeläge prüfen/wechseln']);
    ({ data: car } = await api(`${f}/${focus.id}/tasks/defaults`, { token: cem, method: 'POST' }));
    assert.deepEqual(car.missing_defaults, []);

    // freier Eintrag ohne Wartungspunkt
    ({ data: car } = await api(`${f}/${focus.id}/log`, { token: cem, method: 'POST', body: { title: 'Auspuff geschweißt', date: today, km: 81_000 } }));
    assert.equal(car.log.length, 2);

    sent.length = 0;
    const push = { notify: (ids, m) => sent.push([ids, m]) };
    checkCarReminders(db, push, new Date(Date.now()));
    checkCarReminders(db, push, new Date(Date.now()));
    if (new Date().getHours() >= 18) {
      const titles = sent.map(([, m]) => m.title);
      assert.ok(titles.some((t) => /Focus: Inspektion steht bald an/.test(t)), titles.join(' | '));
      assert.equal(titles.filter((t) => /Inspektion/.test(t)).length, 1, 'nur einmal');
      assert.ok(sent.every(([ids]) => ids.length === 1), 'nur an Eltern');
    }

    // HSN/TSN nachschlagen, Diesel ohne Zündkerzen
    const { data: found } = await api(`${f}/lookup?hsn=1313&tsn=CNM`, { token: cem });
    assert.equal(found[0].name, 'A 180 CDI');
    assert.equal(found[0].make, 'mercedes');
    assert.equal((await api(`${f}/lookup?hsn=13&tsn=CNM`, { token: cem })).status, 400);
    const { data: diesel } = await api(f, { token: cem, method: 'POST', body: { name: 'A', make: 'mercedes', hsn: '1313', tsn: 'cnm', fuel: 'Diesel', kw: 80 } });
    assert.equal(diesel.tsn, 'CNM');
    assert.ok(!diesel.tasks.some((t) => t.title === 'Zündkerzen'));
    assert.ok(diesel.tasks.some((t) => t.title === 'Kraftstofffilter'));
    assert.equal((await api(`${f}/${diesel.id}`, { token: cem, method: 'DELETE' })).status, 204);

    // Auto löschen
    assert.equal((await api(`${f}/${amg.id}`, { token: cem, method: 'DELETE' })).status, 204);
    assert.equal((await api(f, { token: cem })).data.length, 1);
  });
});

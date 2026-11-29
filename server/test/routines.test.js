import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { morningLines, runRoutines } from '../src/routines.js';

process.env.TZ = 'Europe/Berlin';
let server;
let base;
let db;
const pushes = [];
const push = { enabled: true, notify: (ids, m) => pushes.push([ids, m]), handleChange() {}, sendData() {} };
const weather = { forecast: async () => ({ current: { temp: 8, code: 61 }, days: [{ date: 'x', code: 61, max: 11.4, min: 3.2, rain: 80 }], hours: [] }) };
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp(db, { push, weather });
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

let fam;
let cem;
let sara;
let cemId;
let saraId;
test('Vorbereitung', async () => {
  const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@rout.test`, password: 'geheim123' } })).data.token;
  cem = await reg('Cem');
  sara = await reg('Sara');
  fam = (await api('/families', { token: cem, method: 'POST', body: { name: 'F' } })).data;
  const joined = (await api('/families/join', { token: sara, method: 'POST', body: { code: fam.invite_code } })).data;
  cemId = joined.members.find((m) => m.name === 'Cem').id;
  saraId = joined.members.find((m) => m.name === 'Sara').id;
  db.prepare('UPDATE families SET weather_lat = 51, weather_lon = 7 WHERE id = ?').run(fam.id);
});

test('Morgen-Nachricht: Inhalt, nur Admins, Versand zur Uhrzeit', async () => {
  const f = `/families/${fam.id}`;
  await api(`${f}/events`, { token: cem, method: 'POST', body: { title: 'Turnen', start: `${today}T17:00`, end: `${today}T18:00`, member_ids: [cemId] } });
  await api(`${f}/events`, { token: cem, method: 'POST', body: { title: 'Saras Termin', start: `${today}T09:00`, end: `${today}T10:00`, member_ids: [saraId] } });
  await api(`${f}/tasks`, { token: cem, method: 'POST', body: { title: 'Steuer', assignee_id: cemId, due_date: today } });
  await api(`${f}/meals`, { token: cem, method: 'POST', body: { date: today, slot: 'dinner', title: 'Lasagne' } });
  const { title, lines } = await morningLines(db, cemId, { weather, now });
  assert.equal(title, '☀️ Guten Morgen, Cem!');
  assert.ok(lines.some((l) => l.includes('17:00 Turnen')));
  assert.ok(!lines.join().includes('Saras Termin'), 'nur meine oder gemeinsame Termine');
  assert.ok(lines.some((l) => l.includes('Steuer')));
  assert.ok(lines.some((l) => l.includes('Lasagne')));
  assert.ok(lines.some((l) => l.includes('3–11°')));

  assert.equal((await api('/me/morning', { token: sara, method: 'PUT', body: { time: '06:45' } })).status, 403, 'nur Admins (Test)');
  assert.equal((await api('/me/morning', { token: cem, method: 'PUT', body: { time: '25:00' } })).status, 400);
  await api('/me/morning', { token: cem, method: 'PUT', body: { time: '06:45' } });
  pushes.length = 0;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 6, 45);
  await runRoutines(db, { push, weather, now: at });
  await runRoutines(db, { push, weather, now: at });
  assert.equal(pushes.length, 1, 'nur einmal am Tag');
  assert.deepEqual(pushes[0][0], [cemId]);
  const test = await api('/me/morning/test', { token: cem, method: 'POST' });
  assert.equal(test.status, 200);
});

test('Abendessen-Umfrage: Start, Abstimmung, Schluss → Essensplan', async () => {
  const f = `/families/${fam.id}`;
  // heute ist schon Lasagne geplant → keine Umfrage
  assert.equal((await api(`${f}/dinner-poll/start`, { token: cem, method: 'POST' })).status, 409);
  const meal = (await api(`${f}/meals`, { token: cem })).data.find((m) => m.title === 'Lasagne');
  await api(`${f}/meals/${meal.id}`, { token: cem, method: 'DELETE' });
  await api(`${f}/recipes`, { token: cem, method: 'POST', body: { title: 'Chili' } });
  assert.equal((await api(`${f}/dinner-poll`, { token: sara, method: 'PUT', body: { time: '15:00', close: '17:30' } })).status, 403);
  assert.equal((await api(`${f}/dinner-poll`, { token: cem, method: 'PUT', body: { time: '15:00', close: '14:00' } })).status, 400);
  await api(`${f}/dinner-poll`, { token: cem, method: 'PUT', body: { time: '15:00', close: '17:30' } });
  pushes.length = 0;
  await runRoutines(db, { push, now: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 15, 0) });
  assert.equal(pushes.length, 1);
  assert.match(pushes[0][1].title, /Was essen wir heute/);
  const polls = (await api(`${f}/polls`, { token: cem })).data;
  const poll = polls.find((p) => p.plan?.slot === 'dinner');
  assert.ok(poll.options.some((o) => o.text === 'Chili'));
  assert.ok(poll.options.some((o) => o.text.startsWith('Reste')));
  await api(`${f}/polls/${poll.post_id}/vote`, { token: sara, method: 'PUT', body: { option_id: poll.options.find((o) => o.text === 'Chili').id } });
  await runRoutines(db, { push, now: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 17, 30) });
  const dinner = (await api(`${f}/meals`, { token: cem })).data.find((m) => m.date === today && m.slot === 'dinner');
  assert.equal(dinner.title, 'Chili');
});

test('Ich gehe einkaufen: alle bekommen Bescheid, neue Einträge gehen an den Einkäufer', async () => {
  const f = `/families/${fam.id}`;
  const list = (await api(`${f}/lists`, { token: cem })).data[0];
  pushes.length = 0;
  assert.equal((await api(`${f}/lists/${list.id}/shopping`, { token: cem, method: 'POST', body: { store: 'Rewe' } })).status, 201);
  assert.deepEqual(pushes[0][0], [saraId]);
  assert.match(pushes[0][1].title, /Cem geht gleich einkaufen \(Rewe\)/);
  assert.equal((await api(`${f}/shopping-trips`, { token: sara })).data.length, 1);
  pushes.length = 0;
  await api(`${f}/items`, { token: sara, method: 'POST', body: { list_id: list.id, text: 'Milch' } });
  assert.deepEqual(pushes.map((p) => [p[0], p[1].title]), [[[cemId], '🛒 Sara: + Milch']]);
  pushes.length = 0;
  await api(`${f}/items`, { token: cem, method: 'POST', body: { list_id: list.id, text: 'Brot' } });
  assert.equal(pushes.length, 0, 'eigene Einträge nicht melden');
  await api(`${f}/shopping-trips/mine`, { token: cem, method: 'DELETE' });
  assert.equal((await api(`${f}/shopping-trips`, { token: sara })).data.length, 0);
});

test('Nutzung: nur Zähler, nur für Admins', async () => {
  const f = `/families/${fam.id}`;
  for (const area of ['kalender', 'kalender', 'listen', 'hack']) await api(`${f}/usage`, { token: sara, method: 'POST', body: { area } });
  await api(`${f}/usage`, { token: cem, method: 'POST', body: { area: '' } });
  assert.equal((await api(`${f}/usage`, { token: sara })).status, 403);
  const { data } = await api(`${f}/usage`, { token: cem });
  const s = data.people.find((p) => p.name === 'Sara');
  assert.deepEqual(s.areas, { kalender: 2, listen: 1 });
  assert.equal(s.active_days, 1);
  assert.equal(data.areas.uebersicht, 1);
});

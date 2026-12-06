import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { checkExamReminders } from '../src/school.js';

let server;
let base;
let db;
before(async () => {
  db = openDatabase(':memory:');
  const app = createApp(db);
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

describe('Schule', () => {
  let mama, kind, fid, ids;
  test('Familie anlegen', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@schule.test`, password: 'geheim123' } })).data.token;
    mama = await reg('Mama'); kind = await reg('Kind');
    const { data: fam } = await api('/families', { token: mama, method: 'POST', body: { name: 'F' } });
    fid = fam.id;
    const { data } = await api('/families/join', { token: kind, method: 'POST', body: { code: fam.invite_code } });
    ids = Object.fromEntries(data.members.map((m) => [m.name, m.id]));
  });

  test('Stundenplan: Eltern für alle, Kinder nur für sich', async () => {
    const add = (token, body) => api(`/families/${fid}/school-lessons`, { token, method: 'POST', body });
    assert.equal((await add(mama, { member_id: ids.Kind, weekday: 1, period: 1, subject: 'Mathe', room: '204' })).status, 201);
    assert.equal((await add(kind, { member_id: ids.Kind, weekday: 1, period: 2, subject: 'Deutsch' })).status, 201);
    assert.equal((await add(kind, { member_id: ids.Mama, weekday: 1, period: 2, subject: 'Deutsch' })).status, 403);
    assert.equal((await add(mama, { member_id: ids.Kind, weekday: 6, period: 1, subject: 'X' })).status, 400);
    const { data } = await api(`/families/${fid}/school-lessons`, { token: kind });
    assert.deepEqual(data.map((l) => l.subject), ['Mathe', 'Deutsch']);
  });

  test('Stundenzeiten', async () => {
    const { data } = await api(`/families/${fid}/school-periods`, { token: kind });
    assert.equal(data[0].start, '08:00');
    assert.equal((await api(`/families/${fid}/school-periods`, { token: kind, method: 'PUT', body: [{ start: '07:50', end: '08:35' }] })).status, 403);
    assert.equal((await api(`/families/${fid}/school-periods`, { token: mama, method: 'PUT', body: [{ start: '09:00', end: '08:35' }] })).status, 400);
    const { data: saved } = await api(`/families/${fid}/school-periods`, { token: mama, method: 'PUT', body: [{ start: '07:50', end: '08:35' }] });
    assert.equal(saved.length, 1);
  });

  test('Klassenarbeiten und Erinnerung', async () => {
    const { status, data: exam } = await api(`/families/${fid}/school-exams`, { token: kind, method: 'POST', body: { member_id: ids.Kind, date: '2026-12-10', subject: 'Mathe', kind: 'exam', topic: 'Brüche' } });
    assert.equal(status, 201);
    const sent = [];
    const push = { notify: (ids, msg) => sent.push({ ids, ...msg }) };
    checkExamReminders(db, push, new Date(2026, 11, 7, 16, 0));
    assert.equal(sent.length, 0);
    checkExamReminders(db, push, new Date(2026, 11, 7, 17, 5));
    checkExamReminders(db, push, new Date(2026, 11, 7, 18, 0));
    assert.equal(sent.length, 1);
    assert.match(sent[0].title, /In 3 Tagen: Klassenarbeit Mathe/);
    checkExamReminders(db, push, new Date(2026, 11, 9, 17, 0));
    assert.equal(sent.length, 2);
    assert.match(sent[1].title, /Morgen/);
    // Note nachtragen
    const { data: graded } = await api(`/families/${fid}/school-exams/${exam.id}`, { token: kind, method: 'PATCH', body: { grade: '2+' } });
    assert.equal(graded.grade, '2+');
  });
});

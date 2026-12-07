import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

let server;
let base;
let db;
const pushes = [];
before(async () => {
  db = openDatabase(':memory:');
  const app = createApp(db, { inviteOnly: true, push: { notify: (ids, msg) => pushes.push({ ids, ...msg }) } });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: res.status === 204 ? null : await res.json() };
}
const login = (email, password) => api('/auth/login', { method: 'POST', body: { email, password } });

describe('Anmeldung absichern', () => {
  let mama, papa, fid, code, papaId;
  test('Registrieren: erster ohne Code, danach nur mit Einladungscode', async () => {
    mama = (await api('/auth/register', { method: 'POST', body: { name: 'Mama', email: 'mama@sicher.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: mama, method: 'POST', body: { name: 'F' } });
    fid = fam.id; code = fam.invite_code;
    const ohne = await api('/auth/register', { method: 'POST', body: { name: 'Fremd', email: 'fremd@sicher.test', password: 'geheim123' } });
    assert.equal(ohne.status, 403);
    const falsch = await api('/auth/register', { method: 'POST', body: { name: 'Fremd', email: 'fremd@sicher.test', password: 'geheim123', code: 'XXXX' } });
    assert.equal(falsch.status, 404);
    const mit = await api('/auth/register', { method: 'POST', body: { name: 'Papa', email: 'papa@sicher.test', password: 'geheim123', code } });
    assert.equal(mit.status, 201);
    papa = mit.data.token;
    const { data: me } = await api('/me', { token: papa });
    assert.equal(me.families[0].id, fid);
    assert.equal(me.families[0].role, 'child');
    papaId = me.id;
    // Admin macht Papa zu Eltern – Familien-Admin bleibt Mama
    await api(`/families/${fid}/members/${papaId}`, { token: mama, method: 'PATCH', body: { role: 'parent' } });
  });

  test('5 Fehlversuche sperren, Admin gibt frei', async () => {
    for (let i = 1; i <= 4; i += 1) assert.equal((await login('papa@sicher.test', 'falsch')).status, 401);
    const fifth = await login('papa@sicher.test', 'falsch');
    assert.equal(fifth.status, 423);
    assert.equal(pushes.at(-1).title, '🔒 Konto gesperrt');
    // auch mit richtigem Passwort gesperrt
    assert.equal((await login('papa@sicher.test', 'geheim123')).status, 423);
    const { data: fam } = await api(`/families/${fid}`, { token: mama });
    assert.equal(fam.members.find((m) => m.id === papaId).locked, true);
    assert.equal((await api(`/families/${fid}/members/${papaId}/unlock`, { token: papa, method: 'POST' })).status, 403);
    const { data: freed } = await api(`/families/${fid}/members/${papaId}/unlock`, { token: mama, method: 'POST' });
    assert.equal(freed.members.find((m) => m.id === papaId).locked, false);
    assert.equal((await login('papa@sicher.test', 'geheim123')).status, 200);
  });

  test('einziger Admin wird nach einer Stunde von selbst frei', async () => {
    for (let i = 0; i < 5; i += 1) await login('mama@sicher.test', 'falsch');
    assert.equal((await login('mama@sicher.test', 'geheim123')).status, 423);
    db.prepare("UPDATE users SET locked_at = datetime('now', '-61 minutes') WHERE email = 'mama@sicher.test'").run();
    const ok = await login('mama@sicher.test', 'geheim123');
    assert.equal(ok.status, 200);
    mama = ok.data.token;
  });

  test('Admin vergibt Passwort und meldet Geräte ab', async () => {
    const { data: list } = await api(`/families/${fid}/members/${papaId}/sessions`, { token: mama });
    assert.ok(list.length >= 2);
    assert.equal(list[0].device, 'Chrome (Android)');
    assert.equal((await api(`/families/${fid}/members/${papaId}/sessions/${list[0].id}`, { token: mama, method: 'DELETE' })).status, 204);
    assert.equal((await api(`/families/${fid}/members/${papaId}/sessions`, { token: mama })).data.length, list.length - 1);
    assert.equal((await api(`/families/${fid}/members/${papaId}/sessions`, { token: mama, method: 'DELETE' })).status, 200);
    assert.equal((await api('/me', { token: papa })).status, 401);
    assert.equal((await api(`/families/${fid}/members/${papaId}/password`, { token: mama, method: 'PUT', body: { password: 'kurz' } })).status, 400);
    assert.equal((await api(`/families/${fid}/members/${papaId}/password`, { token: mama, method: 'PUT', body: { password: 'neuesPasswort1' } })).status, 200);
    assert.equal((await login('papa@sicher.test', 'geheim123')).status, 401);
    const ok = await login('papa@sicher.test', 'neuesPasswort1');
    assert.equal(ok.status, 200);
    // eigenes Passwort ändern
    assert.equal((await api('/me/password', { token: ok.data.token, method: 'PUT', body: { current: 'falsch', password: 'nochmalNeu1' } })).status, 400);
    assert.equal((await api('/me/password', { token: ok.data.token, method: 'PUT', body: { current: 'neuesPasswort1', password: 'nochmalNeu1' } })).status, 204);
    assert.equal((await api('/me', { token: ok.data.token })).status, 200);
  });
});

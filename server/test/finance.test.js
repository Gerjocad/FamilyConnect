import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { calculate } from '../src/finance.js';

let server;
let base;
before(async () => {
  const app = createApp(openDatabase(':memory:'));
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

describe('Finanzen: Berechnung', () => {
  const people = [{ id: 1 }, { id: 2 }];
  const e = (owner_id, kind, amount, interval = 'monthly') => ({ owner_id, kind, amount, interval });
  const entries = [
    e(null, 'expense', 120000), e(null, 'expense', 120000, 'yearly'), e(null, 'income', 25500),
    e(1, 'income', 300000), e(2, 'income', 200000), e(1, 'expense', 150000), e(2, 'adjustment', 5000),
  ];

  test('nach Einkommen: 60/40, Kindergeld zieht ab, Zuschlag obendrauf', () => {
    const r = calculate(entries, people, { mode: 'income', shares: {} });
    assert.equal(r.shared_expenses, 130000, 'jährlich ÷ 12');
    assert.equal(r.needed, 104500);
    assert.deepEqual(r.people.map((p) => [p.part, p.transfer]), [[62700, 62700], [41800, 46800]]);
    assert.equal(r.people[0].left, 300000 - 150000 - 62700);
  });

  test('nach Rest und mit eigenen Prozenten; Summe stimmt auf den Cent', () => {
    const rest = calculate(entries, people, { mode: 'remaining', shares: {} });
    assert.deepEqual(rest.people.map((p) => Math.round(p.share * 100)), [43, 57]);
    assert.equal(rest.people[0].part + rest.people[1].part, rest.needed);
    const custom = calculate(entries, people, { mode: 'custom', shares: { 1: 50, 2: 50 } });
    assert.deepEqual(custom.people.map((p) => p.part), [52250, 52250]);
    const once = [...entries, { owner_id: null, kind: 'expense', amount: 240000, interval: 'once', month: '2026-07' }];
    assert.equal(calculate(once, people, { mode: 'income', shares: {} }, '2026-07').needed, 104500 + 240000, 'Urlaub im Juli voll');
    assert.equal(calculate(once, people, { mode: 'income', shares: {} }, '2026-08').needed, 104500, 'im August nicht');
    const empty = calculate([e(null, 'expense', 1001)], people, { mode: 'income', shares: {} });
    assert.deepEqual(empty.people.map((p) => p.part), [501, 500], 'ohne Einkommen halb/halb');
  });
});

describe('Finanzen: API', () => {
  test('nur Eltern/Admins, private Ausgaben nur für sich', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@geld.test`, password: 'geheim123' } })).data.token;
    const mama = await reg('Mama');
    const papa = await reg('Papa');
    const lea = await reg('Lea');
    const { data: fam } = await api('/families', { token: mama, method: 'POST', body: { name: 'F' } });
    await api('/families/join', { token: papa, method: 'POST', body: { code: fam.invite_code } });
    const { data: joined } = await api('/families/join', { token: lea, method: 'POST', body: { code: fam.invite_code } });
    const id = (n) => joined.members.find((m) => m.name === n).id;
    await api(`/families/${fam.id}/members/${id('Papa')}`, { token: mama, method: 'PATCH', body: { role: 'parent' } });
    const f = `/families/${fam.id}/finance`;

    assert.equal((await api(f, { token: lea })).status, 403);
    const { data: state } = await api(f, { token: papa });
    assert.deepEqual(state.people.map((p) => p.name), ['Mama', 'Papa'], 'Kinder zählen nicht mit');

    const add = (token, body) => api(`${f}/entries`, { token, method: 'POST', body });
    assert.equal((await add(mama, { owner_id: null, kind: 'adjustment', title: 'x', amount: 100, interval: 'monthly' })).status, 400);
    assert.equal((await add(mama, { owner_id: id('Lea'), kind: 'income', title: 'x', amount: 100, interval: 'monthly' })).status, 400);
    assert.equal((await add(mama, { owner_id: null, kind: 'expense', title: 'Miete', amount: -5, interval: 'monthly' })).status, 400);
    await add(mama, { owner_id: null, kind: 'expense', title: 'Miete', amount: 100000, interval: 'monthly' });
    await add(mama, { owner_id: id('Mama'), kind: 'income', title: 'Gehalt', amount: 300000, interval: 'monthly' });
    await add(papa, { owner_id: id('Papa'), kind: 'income', title: 'Gehalt', amount: 100000, interval: 'monthly' });
    const { data: secret } = await add(mama, { owner_id: id('Mama'), kind: 'expense', title: 'Geschenk für Papa', amount: 9000, interval: 'monthly', private: true });
    assert.equal(secret.private, true);
    const { data: extra } = await add(papa, { owner_id: id('Papa'), kind: 'adjustment', title: 'Tankgeld', amount: -2000, interval: 'monthly' });
    assert.equal(extra.amount, -2000, 'Abschläge dürfen negativ sein');

    // Standard ist jetzt „Gleich viel übrig“ – dieser Test prüft die Rechnung nach Einkommen
    await api(`${f}/settings`, { token: mama, method: 'PUT', body: { mode: 'income' } });
    const { data: forPapa } = await api(f, { token: papa });
    assert.ok(!forPapa.entries.some((e) => e.title === 'Geschenk für Papa'), 'privat bleibt privat');
    assert.equal((await api(`${f}/entries/${secret.id}`, { token: papa, method: 'DELETE' })).status, 404);
    assert.deepEqual(forPapa.summary.people.map((p) => [p.part, p.transfer]), [[75000, 75000], [25000, 23000]]);

    assert.equal((await add(mama, { owner_id: null, kind: 'expense', title: 'Urlaub', amount: 200000, interval: 'once' })).status, 400, 'Monat fehlt');
    const { data: trip } = await add(mama, { owner_id: null, kind: 'expense', title: 'Urlaub', amount: 200000, interval: 'once', month: '2027-07' });
    assert.equal(trip.month, '2027-07');
    assert.equal((await api(`${f}?month=2027-07`, { token: mama })).data.summary.needed, 300000);
    assert.equal((await api(`${f}?month=2027-08`, { token: mama })).data.summary.month, '2027-08');
    assert.equal((await api(`${f}?month=2027-08`, { token: mama })).data.summary.needed, 100000);
    await api(`${f}/entries/${trip.id}`, { token: mama, method: 'DELETE' });
    assert.equal((await api(`${f}/settings`, { token: papa, method: 'PUT', body: { mode: 'quatsch' } })).status, 400);
    await api(`${f}/settings`, { token: papa, method: 'PUT', body: { mode: 'custom', shares: { [id('Mama')]: 50, [id('Papa')]: 50 } } });
    const { data: after50 } = await api(f, { token: mama });
    assert.equal(after50.settings.mode, 'custom');
    assert.deepEqual(after50.summary.people.map((p) => p.part), [50000, 50000]);
    await api(`${f}/entries/${extra.id}`, { token: mama, method: 'PATCH', body: { amount: 3000 } });
    assert.equal((await api(f, { token: mama })).data.summary.people[1].transfer, 53000);
  });
});

describe('Finanzen: gültig ab, Abbuchung, gleich viel übrig, Haushaltsgeld', () => {
  test('gleich viel übrig', () => {
    const people = [{ id: 1 }, { id: 2 }];
    const e = (owner_id, kind, amount) => ({ owner_id, kind, amount, interval: 'monthly' });
    // Einkommen 3000 + 1500, gemeinsam 1000 → Rest 3500, je 1750; danach zieht jeder seine eigenen Ausgaben ab
    const r = calculate([e(null, 'expense', 100000), e(1, 'income', 300000), e(1, 'expense', 100000), e(2, 'income', 150000), e(2, 'expense', 30000)], people, { mode: 'equal_left', shares: {} });
    assert.deepEqual(r.people.map((p) => [p.part, p.transfer, p.left]), [[125000, 125000, 75000], [-25000, -25000, 145000]]);
    assert.equal(r.people[0].transfer + r.people[1].transfer, r.needed);
    // ohne gemeinsame Kosten wird trotzdem ausgeglichen
    const r2 = calculate([e(1, 'income', 300000), e(2, 'income', 200000)], people, { mode: 'equal_left', shares: {} });
    assert.deepEqual(r2.people.map((p) => [p.transfer, p.left]), [[50000, 250000], [-50000, 250000]]);
  });

  test('Abbuchungsmonat', async () => {
    const { dueIn } = await import('../src/finance.js');
    const q = { interval: 'quarterly', due_month: 2 };
    assert.deepEqual(['2027-02', '2027-05', '2027-08', '2027-11'].map((m) => dueIn(q, m)), [true, true, true, true]);
    assert.equal(dueIn(q, '2027-03'), false);
    assert.equal(dueIn({ interval: 'halfyearly', due_month: 10 }, '2027-04'), true);
    assert.equal(dueIn({ interval: 'yearly', due_month: 10, valid_until: '2027-06' }, '2027-10'), false, 'abgelaufen');
  });

  test('API: ab Monat ändern, beenden, Budget und Sparkonto, abhaken', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@geld2.test`, password: 'geheim123' } })).data.token;
    const mama = await reg('Mama');
    const { data: fam } = await api('/families', { token: mama, method: 'POST', body: { name: 'F' } });
    const f = `/families/${fam.id}/finance`;
    const add = (body) => api(`${f}/entries`, { token: mama, method: 'POST', body });
    const needed = async (month) => (await api(`${f}?month=${month}`, { token: mama })).data.summary.needed;

    const { data: rent } = await add({ owner_id: null, kind: 'expense', title: 'Miete', amount: 100000, interval: 'monthly', valid_from: '2027-01' });
    assert.equal(await needed('2026-12'), 0, 'vor „gilt ab“ nichts');
    assert.equal(await needed('2027-01'), 100000);
    // Mieterhöhung ab April
    const { data: newer } = await api(`${f}/entries/${rent.id}`, { token: mama, method: 'PATCH', body: { amount: 110000, from_month: '2027-04' } });
    assert.notEqual(newer.id, rent.id);
    assert.equal(newer.valid_from, '2027-04');
    assert.equal(await needed('2027-03'), 100000, 'März bleibt alt');
    assert.equal(await needed('2027-04'), 110000);
    // beenden
    await api(`${f}/entries/${newer.id}`, { token: mama, method: 'PATCH', body: { valid_until: '2027-09' } });
    assert.equal(await needed('2027-10'), 0);
    assert.equal((await add({ owner_id: null, kind: 'expense', title: 'x', amount: 1, interval: 'monthly', valid_from: '2027-05', valid_until: '2027-01' })).status, 400);

    const { data: kfz } = await add({ owner_id: null, kind: 'expense', title: 'Kfz-Versicherung', amount: 60000, interval: 'yearly', due_month: 3, valid_from: '2027-01' });
    assert.equal(kfz.due_month, 3);

    const { data: food } = await add({ owner_id: null, kind: 'expense', title: 'Lebensmittel', amount: 60000, interval: 'monthly', budget: true, valid_from: '2027-01' });
    assert.equal(food.budget, true);
    const spend = (date, amount) => api(`${f}/spending`, { token: mama, method: 'POST', body: { entry_id: food.id, date, amount, note: 'Einkauf' } });
    assert.equal((await spend('2027-02-03', 12000)).status, 201);
    await spend('2027-02-10', 30000);
    await spend('2027-03-01', 5000);
    assert.equal((await api(`${f}/spending`, { token: mama, method: 'POST', body: { entry_id: rent.id, date: '2027-02-01', amount: 100 } })).status, 400, 'nur auf Budgets');
    const feb = (await api(`${f}?month=2027-02`, { token: mama })).data;
    assert.deepEqual(feb.spending.map((s) => s.amount), [30000, 12000]);

    assert.equal((await api(`${f}/checks`, { token: mama, method: 'PUT', body: { month: '2027-02', key: 'savings', done: true, amount: 18000 } })).status, 204);
    await api(`${f}/checks`, { token: mama, method: 'PUT', body: { month: '2027-02', key: `transfer:${feb.people[0].id}`, done: true, amount: 100 } });
    const checked = (await api(`${f}?month=2027-02`, { token: mama })).data.checks;
    assert.deepEqual(checked.map((c) => c.key).sort(), ['savings', `transfer:${feb.people[0].id}`]);
    await api(`${f}/checks`, { token: mama, method: 'PUT', body: { month: '2027-02', key: 'savings', done: false } });
    assert.equal((await api(`${f}?month=2027-02`, { token: mama })).data.checks.length, 1);
    assert.equal((await api(`${f}?month=2027-03`, { token: mama })).data.previous.month, '2027-02');
    const { data: year } = await api(`${f}/year?from=2027-01`, { token: mama });
    const { data: four } = await api(`${f}/year?from=2027-11&count=4`, { token: mama });
    assert.deepEqual(four.months.map((m) => m.month), ['2027-11', '2027-12', '2028-01', '2028-02'], 'nächste 4 Monate, auch übers Jahresende');
    assert.equal(year.months.length, 12);
    assert.deepEqual(year.months.slice(0, 4).map((m) => [m.month, m.spent, m.budget]), [['2027-01', 0, 60000], ['2027-02', 42000, 60000], ['2027-03', 5000, 60000], ['2027-04', 0, 60000]]);
    assert.equal(year.months[3].needed, 110000 + 5000 + 60000, 'Miete neu + Kfz anteilig + Budget');
    assert.deepEqual(year.months[1].checks.map((c) => c.key), [`transfer:${feb.people[0].id}`]);
  });
});

describe('Finanzen: Einkauf am Wanddisplay', () => {
  test('Code statt Anmeldung, nur Haushaltsgeld, Betrag begrenzt', async () => {
    const tok = (await api('/auth/register', { method: 'POST', body: { name: 'Wand', email: 'wand@geld3.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const wall = (await api(`/families/${fam.id}/wall-displays`, { token: tok, method: 'POST', body: { name: 'Flur' } })).data;
    const buy = (body) => api(`/wall/${wall.token}/spending`, { method: 'POST', body });
    assert.equal((await buy({ amount: 500 })).status, 400, 'noch kein Budget');
    const { data: food } = await api(`/families/${fam.id}/finance/entries`, { token: tok, method: 'POST', body: { owner_id: null, kind: 'expense', title: 'Lebensmittel', amount: 60000, interval: 'monthly', budget: true } });
    assert.equal((await buy({ amount: 200000 })).status, 400, 'höchstens 1.000 €');
    assert.equal((await api('/wall/FALSCH/spending', { method: 'POST', body: { amount: 500 } })).status, 404);
    assert.equal((await buy({ amount: 2340, note: 'Bäcker' })).status, 201);
    const wallData = (await api(`/wall/${wall.token}`)).data;
    assert.deepEqual(wallData.budget, [{ id: food.id, title: 'Lebensmittel', amount: 60000, spent: 2340 }]);
  });
});

describe('Finanzen: Raten', () => {
  test('jede Rate zählt in ihrem Monat', async () => {
    const tok = (await api('/auth/register', { method: 'POST', body: { name: 'Rate', email: 'rate@geld4.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const f = `/families/${fam.id}/finance`;
    const me = (await api('/me', { token: tok })).data.id;
    const bad = await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: me, kind: 'expense', title: 'Klarna', interval: 'plan', schedule: [{ date: '2026-13-01', amount: 100 }] } });
    assert.equal(bad.status, 400);
    const { data: klarna } = await api(`${f}/entries`, { token: tok, method: 'POST', body: {
      owner_id: me, kind: 'expense', title: 'Klarna', interval: 'plan',
      schedule: [{ date: '2027-01-17', amount: 4600 }, { date: '2026-12-17', amount: 4600 }, { date: '2027-02-17', amount: 2300 }],
    } });
    assert.equal(klarna.amount, 11500);
    assert.deepEqual(klarna.schedule.map((p) => p.date), ['2026-12-17', '2027-01-17', '2027-02-17'], 'sortiert');
    const exp = async (m) => (await api(`${f}?month=${m}`, { token: tok })).data.summary.people[0].expenses;
    assert.deepEqual([await exp('2026-11'), await exp('2026-12'), await exp('2027-01'), await exp('2027-02'), await exp('2027-03')], [0, 4600, 4600, 2300, 0]);
  });
});

describe('Finanzen: verschieben', () => {
  test('nur Admins verschieben Einträge auf ein anderes Konto, auf Wunsch ab einem Monat', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@geld5.test`, password: 'geheim123' } })).data.token;
    const admin = await reg('Admin');
    const parent = await reg('Elternteil');
    const { data: fam } = await api('/families', { token: admin, method: 'POST', body: { name: 'F' } });
    const { data: joined } = await api('/families/join', { token: parent, method: 'POST', body: { code: fam.invite_code } });
    const pid = joined.members.find((m) => m.name === 'Elternteil').id;
    await api(`/families/${fam.id}/members/${pid}`, { token: admin, method: 'PATCH', body: { role: 'parent' } });
    const f = `/families/${fam.id}/finance`;
    const { data: phone } = await api(`${f}/entries`, { token: parent, method: 'POST', body: { owner_id: pid, kind: 'expense', title: 'Handyvertrag', amount: 3000, interval: 'monthly', valid_from: '2027-01' } });
    assert.equal((await api(`${f}/entries/${phone.id}`, { token: parent, method: 'PATCH', body: { owner_id: null } })).status, 403);
    const { data: moved } = await api(`${f}/entries/${phone.id}`, { token: admin, method: 'PATCH', body: { owner_id: null, from_month: '2027-03' } });
    assert.equal(moved.owner_id, null);
    const shared = async (m) => (await api(`${f}?month=${m}`, { token: admin })).data.summary.shared_expenses;
    assert.equal(await shared('2027-02'), 0, 'Februar noch privat');
    assert.equal(await shared('2027-03'), 3000, 'ab März gemeinsam');
  });
});

describe('Finanzen: wie zählt eine Ausgabe vom privaten Konto', () => {
  const people = [{ id: 1 }, { id: 2 }];
  const base = [
    { owner_id: null, kind: 'expense', amount: 120000, interval: 'monthly' },
    { owner_id: 1, kind: 'income', amount: 300000, interval: 'monthly' },
    { owner_id: 2, kind: 'income', amount: 200000, interval: 'monthly' },
  ];
  const vorsorge = (treatment) => [...base, { owner_id: 1, kind: 'expense', amount: 20000, interval: 'monthly', treatment }];
  const pick = (r) => r.people.map((p) => [p.part, p.transfer, p.left]);

  test('Familienkosten: werden geteilt, Cem überweist weniger', () => {
    const r = calculate(vorsorge('family'), people, { mode: 'income', shares: {} });
    assert.equal(r.family, 140000);
    assert.equal(r.needed, 120000, 'aufs gemeinsame Konto muss weiter nur die Miete');
    assert.deepEqual(pick(r), [[84000, 64000, 216000], [56000, 56000, 144000]]);
    assert.equal(r.people[0].transfer + r.people[1].transfer, r.needed);
  });

  test('eigene Fixkosten: vorab vom Einkommen abgezogen, nicht frei verfügbar', () => {
    const r = calculate(vorsorge('fixed'), people, { mode: 'income', shares: {} });
    assert.deepEqual(pick(r), [[70000, 70000, 210000], [50000, 50000, 150000]]);
    assert.equal(r.people[0].fixed, 20000);
  });

  test('private Ausgabe: wie bisher', () => {
    const r = calculate(vorsorge('personal'), people, { mode: 'income', shares: {} });
    assert.deepEqual(pick(r), [[72000, 72000, 208000], [48000, 48000, 152000]]);
  });

  test('wer mehr Familienkosten privat zahlt als sein Anteil, bekommt zurück', () => {
    const r = calculate([...base.slice(1), { owner_id: 1, kind: 'expense', amount: 100000, interval: 'monthly', treatment: 'family' }], people, { mode: 'income', shares: {} });
    assert.deepEqual(r.people.map((p) => p.transfer), [-40000, 40000]);
  });
});

describe('Finanzen: Gleich viel übrig (Standard)', () => {
  test('Beispiel 1.000/1.000, Miete 600, Cem zahlt 200 allein oder geteilt', () => {
    const people = [{ id: 1 }, { id: 2 }];
    const base = [
      { owner_id: null, kind: 'expense', amount: 60000, interval: 'monthly' },
      { owner_id: 1, kind: 'income', amount: 100000, interval: 'monthly' },
      { owner_id: 2, kind: 'income', amount: 100000, interval: 'monthly' },
    ];
    const run = (treatment) => calculate([...base, { owner_id: 1, kind: 'expense', amount: 20000, interval: 'monthly', treatment }], people, { mode: 'equal_left', shares: {} })
      .people.map((p) => [p.transfer, p.left]);
    // allein: Rest 2000 − 600 = 1400, je 700 – erst danach zieht Cem seine 200 ab
    assert.deepEqual(run('personal'), [[30000, 50000], [30000, 70000]]);
    // geteilt: 800 gemeinsame Kosten, je 600 übrig; Cem hat 200 schon bezahlt
    assert.deepEqual(run('family'), [[20000, 60000], [40000, 60000]]);
  });
});

describe('Finanzen: Umstellung beim Start', () => {
  test('„feste Kosten“ werden zu „Teilen wir uns“, Aufteilung wird „Gleich viel übrig“', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const file = join(mkdtempSync(join(tmpdir(), 'fc-fin-')), 'db.sqlite');
    let db = openDatabase(file);
    db.prepare("INSERT INTO families (name, invite_code) VALUES ('F', 'ABCDEFGH')").run();
    const fid = db.prepare('SELECT id FROM families').get().id;
    db.prepare("INSERT INTO finance_settings (family_id, mode, shares) VALUES (?, 'income', '{}')").run(fid);
    db.prepare("INSERT INTO finance_entries (family_id, owner_id, kind, title, amount, treatment) VALUES (?, NULL, 'expense', 'Altersvorsorge', 100, 'fixed')").run(fid);
    db.close();
    db = openDatabase(file);
    assert.equal(db.prepare('SELECT treatment FROM finance_entries').get().treatment, 'family');
    assert.equal(db.prepare('SELECT mode FROM finance_settings').get().mode, 'equal_left');
    db.close();
    assert.ok(DatabaseSync);
  });
});

describe('Finanzen: Extrakonten', () => {
  test('nur eigene, Vorschlag = fester Betrag (sonst am Monatsende eintragen), Kontostand aus Abgehaktem', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@geld6.test`, password: 'geheim123' } })).data.token;
    const tok = await reg('Spar');
    const other = await reg('Andere');
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const { data: joined } = await api('/families/join', { token: other, method: 'POST', body: { code: fam.invite_code } });
    const oid = joined.members.find((m) => m.name === 'Andere').id;
    await api(`/families/${fam.id}/members/${oid}`, { token: tok, method: 'PATCH', body: { role: 'parent' } });
    const f = `/families/${fam.id}/finance`;
    const me = (await api('/me', { token: tok })).data.id;
    await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: me, kind: 'income', title: 'Gehalt', amount: 200000, interval: 'monthly' } });
    assert.equal((await api(`${f}/savings`, { token: tok, method: 'POST', body: { name: 'Extrakonto 1', mode: 'fixed', amount: 30000 } })).status, 201);
    assert.equal((await api(`${f}/savings`, { token: tok, method: 'POST', body: { name: 'Extrakonto 2', mode: 'rest' } })).status, 201);
    const get = async (token = tok, m = '2027-01') => (await api(`${f}?month=${m}`, { token })).data.savings;
    let [a, b] = await get();
    // fester Betrag wird vorgeschlagen; „rest“ kommt vom gemeinsamen Konto und wird am Monatsende eingetragen
    assert.equal(a.planned, 30000);
    assert.equal(b.planned, 0);
    assert.deepEqual(await get(other), [], 'die anderen sehen meine Extrakonten nicht');
    assert.equal((await api(`${f}/savings/${a.id}`, { token: other, method: 'PUT', body: { amount: 1 } })).status, 404);
    assert.equal((await api(`${f}/checks`, { token: other, method: 'PUT', body: { month: '2027-01', key: `saving:${a.id}`, done: true, amount: 5 } })).status, 404);
    // abgehakt wird der wirklich überwiesene (geänderte) Betrag
    await api(`${f}/checks`, { token: tok, method: 'PUT', body: { month: '2027-01', key: `saving:${a.id}`, done: true, amount: 25000 } });
    await api(`${f}/checks`, { token: tok, method: 'PUT', body: { month: '2027-02', key: `saving:${a.id}`, done: true, amount: 30000 } });
    await api(`${f}/savings/${a.id}`, { token: tok, method: 'PUT', body: { start_balance: 10000 } });
    [a] = await get();
    assert.equal(a.done, 25000);
    assert.equal(a.balance, 65000);
    assert.equal(a.balance_until, 35000);
    assert.equal((await api(`${f}/savings/${b.id}`, { token: tok, method: 'PUT', body: { mode: 'alles' } })).status, 400);
    assert.equal((await api(`${f}/savings/${b.id}`, { token: tok, method: 'DELETE' })).status, 204);
    assert.equal((await get()).length, 1);
  });
});

describe('Finanzen: Rest vom Budget', () => {
  test('in den nächsten Monat mitnehmen oder aufs Sparkonto', async () => {
    const tok = (await api('/auth/register', { method: 'POST', body: { name: 'Rest', email: 'rest@geld7.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const f = `/families/${fam.id}/finance`;
    const now = new Date();
    const m0 = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const m1 = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    const after = new Date(now.getFullYear(), now.getMonth() + 2, 1);
    const m2 = `${after.getFullYear()}-${String(after.getMonth() + 1).padStart(2, '0')}`;
    const { data: food } = await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: null, kind: 'expense', title: 'Lebensmittel', amount: 60000, interval: 'monthly', budget: true, rest_mode: 'carry' } });
    assert.equal(food.rest_mode, 'carry');
    assert.equal(food.carry_since, m0);
    const { data: fun } = await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: null, kind: 'expense', title: 'Freizeit', amount: 10000, interval: 'monthly', budget: true } });
    assert.equal(fun.rest_mode, 'savings');
    await api(`${f}/spending`, { token: tok, method: 'POST', body: { entry_id: food.id, date: `${m0}-05`, amount: 59000, note: '' } });
    const carry = async (m) => (await api(`${f}?month=${m}`, { token: tok })).data.budget_carry;
    assert.deepEqual(await carry(m0), {}, 'im ersten Monat noch kein Übertrag');
    assert.equal((await carry(m1))[food.id], 1000, '10 € übrig → nächsten Monat 10 € mehr');
    assert.equal((await carry(m1))[fun.id], undefined, 'Sparkonto-Budget ohne Übertrag');
    await api(`${f}/spending`, { token: tok, method: 'POST', body: { entry_id: food.id, date: `${m1}-03`, amount: 62000, note: '' } });
    assert.equal((await carry(m2))[food.id], -1000, 'überzogen → im Monat darauf weniger');
    // zurück auf Sparkonto: kein Übertrag mehr
    await api(`${f}/entries/${food.id}`, { token: tok, method: 'PATCH', body: { rest_mode: 'savings' } });
    assert.equal((await carry(m1))[food.id], undefined);
  });
});

describe('Finanzen: Einkauf aufteilen', () => {
  test('Positionen gehen auf ein anderes Budget oder auf keins', async () => {
    const tok = (await api('/auth/register', { method: 'POST', body: { name: 'Teil', email: 'teil@geld8.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const f = `/families/${fam.id}/finance`;
    const mk = async (title) => (await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: null, kind: 'expense', title, amount: 50000, interval: 'monthly', budget: true } })).data;
    const food = await mk('Lebensmittel');
    const clothes = await mk('Klamotten');
    const body = { entry_id: food.id, date: '2027-01-10', amount: 6000, note: 'Lidl', parts: [{ entry_id: clothes.id, amount: 1000 }, { entry_id: null, amount: 500 }] };
    assert.equal((await api(`${f}/spending`, { token: tok, method: 'POST', body })).status, 201);
    const { data } = await api(`${f}?month=2027-01`, { token: tok });
    const of = (id) => data.spending.filter((x) => x.entry_id === id).reduce((a, x) => a + x.amount, 0);
    assert.equal(of(food.id), 4500, '60 € − 10 € Klamotten − 5 € ohne Budget');
    assert.equal(of(clothes.id), 1000);
    assert.match(data.spending.find((x) => x.entry_id === clothes.id).note, /Lidl \(aus 60,00 €\)/);
    const tooMuch = { ...body, parts: [{ entry_id: clothes.id, amount: 7000 }] };
    assert.equal((await api(`${f}/spending`, { token: tok, method: 'POST', body: tooMuch })).status, 400);
  });

  test('Einkauf nachträglich ändern und aufteilen', async () => {
    const tok = (await api('/auth/register', { method: 'POST', body: { name: 'Edit', email: 'edit@geld9.test', password: 'geheim123' } })).data.token;
    const { data: fam } = await api('/families', { token: tok, method: 'POST', body: { name: 'F' } });
    const f = `/families/${fam.id}/finance`;
    const mk = async (title) => (await api(`${f}/entries`, { token: tok, method: 'POST', body: { owner_id: null, kind: 'expense', title, amount: 50000, interval: 'monthly', budget: true } })).data;
    const food = await mk('Lebensmittel');
    const clothes = await mk('Klamotten');
    const { data: row } = await api(`${f}/spending`, { token: tok, method: 'POST', body: { entry_id: food.id, date: '2027-02-03', amount: 5000, note: 'Lidl' } });
    // Betrag korrigieren
    const { status, data: fixed } = await api(`${f}/spending/${row.id}`, { token: tok, method: 'PUT', body: { amount: 6000 } });
    assert.equal(status, 200);
    assert.equal(fixed.amount, 6000);
    assert.equal(fixed.note, 'Lidl');
    // nachträglich 10 € auf Klamotten
    await api(`${f}/spending/${row.id}`, { token: tok, method: 'PUT', body: { amount: 6000, note: 'Lidl', parts: [{ entry_id: clothes.id, amount: 1000 }] } });
    let { data } = await api(`${f}?month=2027-02`, { token: tok });
    const of = (id) => data.spending.filter((x) => x.entry_id === id);
    assert.deepEqual(of(food.id).map((x) => [x.amount, x.note]), [[5000, 'Lidl (aus 60,00 €)']]);
    assert.deepEqual(of(clothes.id).map((x) => [x.amount, x.date]), [[1000, '2027-02-03']]);
    // nochmal bearbeiten: „(aus …)“ wird nicht verdoppelt; Budget wechseln
    const again = (await api(`${f}/spending/${row.id}`, { token: tok, method: 'PUT', body: { amount: 4000, note: 'Lidl (aus 60,00 €)', entry_id: clothes.id } })).data;
    assert.equal(again.note, 'Lidl');
    assert.equal(again.entry_id, clothes.id);
    // alles abgezogen → Zeile verschwindet
    await api(`${f}/spending/${row.id}`, { token: tok, method: 'PUT', body: { amount: 4000, parts: [{ entry_id: null, amount: 4000 }] } });
    ({ data } = await api(`${f}?month=2027-02`, { token: tok }));
    assert.equal(data.spending.some((x) => x.id === row.id), false);
    assert.equal((await api(`${f}/spending/999999`, { token: tok, method: 'PUT', body: { amount: 100 } })).status, 404);
  });
});

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { ExerciseGenerator, cleanTask, isCorrect, normalizeText, parseNumber } from '../src/exercises.js';

const sent = [];
let requests = [];
let server;
let base;
before(async () => {
  const db = openDatabase(':memory:');
  // statt der echten KI: eine feste Antwort im Format der Messages API
  const exerciseGenerator = new ExerciseGenerator({
    create: async (params) => {
      requests.push(params);
      return {
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify({ title: 'Einmaleins mit 7', emoji: '✖️', tasks: [
          { kind: 'number', question: '7 · 8 = ?', choices: [], answer: '56', alternatives: [], hint: 'Rechne 7 · 4 und verdopple.', explanation: '7 · 8 = 56.' },
          { kind: 'choice', question: 'Was ist 7 · 3?', choices: ['21', '24', '17'], answer: '21', alternatives: [], hint: '', explanation: '' },
          { kind: 'truefalse', question: '7 · 7 = 49', choices: [], answer: 'wahr', alternatives: [], hint: '', explanation: '' },
          { kind: 'text', question: 'Wie heißt das Ergebnis beim Malnehmen?', choices: [], answer: 'Produkt', alternatives: ['das Produkt'], hint: '', explanation: '' },
          { kind: 'choice', question: 'kaputt', choices: ['a', 'b'], answer: 'c', alternatives: [], hint: '', explanation: '' },
        ] }) }],
      };
    },
  });
  const app = createApp(db, { exerciseGenerator, push: { notify: (ids, m) => sent.push([ids, m]), handleChange() {} } });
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

describe('Übungen', () => {
  test('Antworten prüfen', () => {
    assert.equal(parseNumber('3,5'), 3.5);
    assert.equal(parseNumber('1.000'), 1000);
    assert.equal(parseNumber('1/2'), 0.5);
    assert.equal(parseNumber('abc'), null);
    assert.equal(parseNumber('−3/4'), -0.75);
    assert.equal(parseNumber('(-12)'), -12);
    assert.equal(parseNumber('+2,5'), 2.5);
    assert.equal(parseNumber('3/-4'), -0.75);
    assert.equal(parseNumber('-1 1/2'), -1.5);
    assert.equal(parseNumber('-0,5/2'), -0.25);
    assert.equal(parseNumber('1/0'), null);
    assert.equal(parseNumber('- 7'), -7);
    assert.ok(isCorrect({ kind: 'number', answer: '-3/4' }, '-0,75'));
    assert.ok(isCorrect({ kind: 'number', answer: '-3/4' }, '−6/8'));
    assert.ok(!isCorrect({ kind: 'number', answer: '-3/4' }, '3/4'));
    assert.equal(normalizeText(' Die Bären! '), 'die baeren');
    const num = cleanTask({ kind: 'number', question: '1+1', answer: '2' });
    assert.ok(isCorrect(num, ' 2 '));
    assert.ok(!isCorrect(num, '3'));
    const txt = cleanTask({ kind: 'text', question: 'Hauptstadt?', answer: 'Berlin', alternatives: ['berlin'] });
    assert.ok(isCorrect(txt, 'berlin.'));
    const ch = cleanTask({ kind: 'choice', question: '?', choices: ['A', 'B', 'C'], answer: 'B' });
    assert.equal(ch.answer, '1');
    assert.equal(cleanTask({ kind: 'choice', question: '?', choices: ['1/2', '-1/2'], answer: '-1/2' }).answer, '1', 'Minus zählt');
    assert.equal(cleanTask({ kind: 'choice', question: '?', choices: ['−3', '3'], answer: '-3' }).answer, '0');
    assert.ok(isCorrect(ch, '1'));
    const tf = cleanTask({ kind: 'truefalse', question: '?', answer: 'falsch' });
    assert.ok(isCorrect(tf, 'false'));
    assert.ok(cleanTask({ kind: 'choice', question: '?', choices: ['A', 'B'], answer: 'X' }).error);
    assert.ok(cleanTask({ kind: 'number', question: '?', answer: 'viele' }).error);
  });

  test('KI-Entwurf, zuweisen, lösen, Punkte', async () => {
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}@uebung.test`, password: 'geheim123' } })).data.token;
    const cem = await reg('Cem');
    const lea = await reg('Lea');
    const { data: fam } = await api('/families', { token: cem, method: 'POST', body: { name: 'F' } });
    const { data: joined } = await api('/families/join', { token: lea, method: 'POST', body: { code: fam.invite_code } });
    const leaId = joined.members.find((m) => m.name === 'Lea').id;
    await api(`/families/${fam.id}/points/settings`, { token: cem, method: 'PUT', body: { enabled: true, approval: true } });
    const f = `/families/${fam.id}/exercises`;

    assert.equal((await api(`${f}/generate`, { token: lea, method: 'POST', body: {} })).status, 403, 'nur Eltern');
    const { data: draft } = await api(`${f}/generate`, { token: cem, method: 'POST', body: { member_id: leaId, subject: 'Mathe', topic: '7er-Reihe', count: 5, grade: '2. Klasse' } });
    assert.equal(draft.title, 'Einmaleins mit 7');
    assert.equal(draft.tasks.length, 4, 'kaputte Aufgabe fällt weg');
    assert.match(requests[0].messages[0].content, /7er-Reihe/);
    assert.match(requests[0].messages[0].content, /2\. Klasse/);

    sent.length = 0;
    const { status, data: created } = await api(f, { token: cem, method: 'POST', body: { member_ids: [leaId], ...draft, subject: 'Mathe', points: 2 } });
    assert.equal(status, 201);
    assert.ok(sent.some(([ids, m]) => ids[0] === leaId && /Neue Übung/.test(m.title)));
    const id = created[0].id;

    // Kind sieht keine Lösungen
    const { data: set } = await api(`${f}/${id}`, { token: lea });
    assert.equal(set.tasks.length, 4);
    assert.equal(set.tasks[0].solution, undefined);
    assert.equal(set.tasks[0].hint, '');
    assert.equal((await api(f, { token: lea })).data.length, 1);

    const answer = (taskId, given) => api(`${f}/${id}/tasks/${taskId}/answer`, { token: lea, method: 'POST', body: { given } });
    const [t1, t2, t3, t4] = set.tasks;
    // erst falsch → Tipp, dann richtig → Punkte
    let r = (await answer(t1.id, '54')).data;
    assert.equal(r.task.final, false);
    assert.equal(r.task.hint, 'Rechne 7 · 4 und verdopple.');
    r = (await answer(t1.id, '56')).data;
    assert.equal(r.task.correct, true);
    assert.equal(r.points, 2);
    assert.equal((await answer(t1.id, '56')).status, 409);
    // zweimal falsch → Lösung
    await answer(t2.id, '1');
    r = (await answer(t2.id, '2')).data;
    assert.equal(r.task.correct, false);
    assert.equal(r.task.solution, '21');
    await answer(t3.id, 'wahr');
    sent.length = 0;
    r = (await answer(t4.id, 'das produkt')).data;
    assert.equal(r.finished, true);
    assert.ok(sent.some(([, m]) => /Lea hat „Einmaleins mit 7“ fertig/.test(m.title) && /3 von 4 richtig · \+6 Punkte/.test(m.body)));

    // Punkte ohne Bestätigung gutgeschrieben
    const { data: points } = await api(`/families/${fam.id}/points`, { token: cem });
    assert.equal(points.pending.length, 0);
    assert.equal(points.people.find((p) => p.user_id === leaId).balance, 6);

    // Eltern sehen Ergebnis mit Lösungen
    const { data: result } = await api(`${f}/${id}`, { token: cem });
    assert.equal(result.correct, 3);
    assert.equal(result.tasks[1].given, '2');
    assert.ok(result.finished_at);

    // die falsch beantwortete Aufgabe (t2) wird in die nächste Mathe-Übung gemischt
    const pending = async (subject = 'Mathe') => (await api(`${f}/repeats?member_ids=${leaId}&subject=${subject}`, { token: cem })).data.counts[leaId];
    assert.equal(await pending(), 1);
    assert.equal(await pending('Deutsch'), 0, 'nur im selben Fach');
    const make = async (extra = {}) => (await api(f, { token: cem, method: 'POST', body: {
      member_ids: [leaId], title: 'Neu', subject: 'Mathe', points: 1, ...extra,
      tasks: [{ kind: 'number', question: '2+2', answer: '4' }, { kind: 'number', question: '3+3', answer: '6' }],
    } })).data[0].id;
    const id2 = await make();
    const { data: set2 } = await api(`${f}/${id2}`, { token: cem });
    assert.equal(set2.tasks.length, 3);
    assert.equal(set2.tasks[0].question, '2+2', 'nie als erste Aufgabe');
    const rep = set2.tasks.find((t) => t.repeat);
    assert.equal(rep.question, t2.question);
    assert.equal(rep.solution, '21');
    assert.equal((await api(`${f}/${id2}`, { token: lea })).data.tasks.find((t) => t.id === rep.id).repeat, undefined, 'Kind merkt nichts');
    assert.equal(await pending(), 0, 'schon eingeplant');
    // wieder falsch → kommt nochmal; abschaltbar; richtig → erledigt
    await api(`${f}/${id2}/tasks/${rep.id}/answer`, { token: lea, method: 'POST', body: { given: '1' } });
    await api(`${f}/${id2}/tasks/${rep.id}/answer`, { token: lea, method: 'POST', body: { given: '2' } });
    assert.equal(await pending(), 1);
    assert.equal((await api(`${f}/${await make({ repeats: false })}`, { token: cem })).data.tasks.length, 2);
    const id3 = await make();
    const rep3 = (await api(`${f}/${id3}`, { token: cem })).data.tasks.find((t) => t.repeat);
    assert.equal((await api(`${f}/${id3}/tasks/${rep3.id}/answer`, { token: lea, method: 'POST', body: { given: String(rep3.choices.indexOf('21')) } })).data.task.correct, true);
    assert.equal(await pending(), 0);

    assert.equal((await api(`${f}/${id}`, { token: cem, method: 'DELETE' })).status, 204);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventDuplicatesVacation } from '../src/vacationMatch.js';

const people = { 1: 'Cem', 2: 'Sara', 3: 'Lea' };
const first = (id) => people[id];
const names = Object.values(people);
const dup = (title, vacation) => eventDuplicatesVacation(title, vacation, first, names);

test('Termin doppelt einen Urlaub → ausblenden', () => {
  assert.equal(dup('Papa Urlaub', { title: 'Urlaub', member_ids: [1] }), true);
  assert.equal(dup('Urlaub Cem', { title: 'Urlaub', member_ids: [1] }), true);
  assert.equal(dup('Papa Urlaub', { title: 'Papa Urlaub', member_ids: [] }), true);
  assert.equal(dup('Türkei 🇹🇷', { title: 'Türkei', member_ids: [1, 2] }), true);
  assert.equal(dup('Urlaub', { title: 'Sommerurlaub Türkei', member_ids: [1] }), true);
});

test('Anderer Termin oder andere Person → bleibt', () => {
  assert.equal(dup('Urlaub Sara', { title: 'Urlaub', member_ids: [1] }), false);
  assert.equal(dup('Zahnarzt', { title: 'Urlaub', member_ids: [1] }), false);
  assert.equal(dup('Flug nach Antalya', { title: 'Urlaub', member_ids: [1] }), false);
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { easter, emojiFor, festivalsFor } from '../src/festivals.js';

const on = (year, date, groups) => festivalsFor(year, groups).filter((f) => f.date === date).map((f) => `${f.emoji} ${f.name}`);

describe('Feste im Kalender', () => {
  test('Brauchtum: Heiligabend, Advent, Muttertag, Fasching', () => {
    assert.equal(easter(2026).toISOString().slice(0, 10), '2026-04-05');
    assert.deepEqual(on(2026, '2026-12-24'), ['🎄 Heiligabend']);
    assert.deepEqual(on(2026, '2026-11-29'), ['🕯️ 1. Advent']);
    assert.deepEqual(on(2026, '2026-12-20'), ['🕯️ 4. Advent']);
    assert.deepEqual(on(2026, '2026-05-10'), ['💐 Muttertag']);
    assert.deepEqual(on(2026, '2026-02-16'), ['🎭 Rosenmontag']);
  });

  test('Bayram-Daten wie bei der Diyanet', () => {
    assert.deepEqual(on(2026, '2026-03-20'), ['🍬 Ramazan Bayramı (Zuckerfest) – 1. Tag']);
    assert.deepEqual(on(2026, '2026-03-19'), ['🌙 Arefe (Ramazan Bayramı)']);
    assert.deepEqual(on(2026, '2026-05-27'), ['🐑 Kurban Bayramı (Opferfest) – 1. Tag']);
    assert.deepEqual(on(2026, '2026-05-30'), ['🐑 Kurban Bayramı (Opferfest) – 4. Tag']);
    assert.deepEqual(on(2025, '2025-03-30'), ['🍬 Ramazan Bayramı (Zuckerfest) – 1. Tag']);
    assert.deepEqual(on(2025, '2025-06-06'), ['🐑 Kurban Bayramı (Opferfest) – 1. Tag']);
    assert.deepEqual(on(2027, '2027-05-16'), ['🐑 Kurban Bayramı (Opferfest) – 1. Tag']);
    assert.deepEqual(on(2025, '2025-12-25'), ['🕌 Regaip Kandili']);
  });

  test('Gruppen abschaltbar, Symbole für Feiertage', () => {
    assert.deepEqual(on(2026, '2026-12-24', ['islam']), []);
    assert.deepEqual(on(2026, '2026-05-27', ['brauchtum']), []);
    assert.equal(emojiFor('Tag der Deutschen Einheit'), '🇩🇪');
    assert.equal(emojiFor('1. Weihnachtstag'), '🎄');
    assert.equal(emojiFor('Irgendwas'), '🎉');
  });
});

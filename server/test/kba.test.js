import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KbaTypes, parseKbaText } from '../src/kba.js';
import { SAMPLE } from './kba-sample.js';


describe('KBA-Typen', () => {
  test('liest Spalten mit und ohne Marke / Aufbau', () => {
    const idx = parseKbaText(SAMPLE);
    assert.deepEqual(Object.keys(idx), ['1313 CNM', '8566 BPN', '8566 345']);
    assert.deepEqual(idx['1313 CNM'][0], { manufacturer: 'Daimler (D)', brand: 'Mercedes-Benz', name: 'A 180 CDI', since: '2012-03-12', fuel: 'Diesel', kw: 80, ccm: 1461 });
    assert.deepEqual(idx['8566 BPN'][0], { manufacturer: 'FORD (D)', brand: 'FORD', name: 'Focus', since: '2018-03-19', fuel: 'Benzin', kw: 92, ccm: 999 });
    assert.equal(idx['8566 345'][0].brand, '');
    assert.equal(idx['8566 345'][0].fuel, 'Benzin');
    assert.equal(idx['8566 345'][0].ccm, 1388);
  });

  test('lädt einmal, speichert die Kopie, sucht mit langer TSN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kba-'));
    let loads = 0;
    const load = async () => { loads++; return parseKbaText(SAMPLE); };
    const kba = new KbaTypes({ cacheFile: join(dir, 'kba.json'), load });
    const [a, b] = await Promise.all([kba.lookup('8566', 'bpn1234567'), kba.lookup(' 1313', 'CNM')]);
    assert.equal(loads, 1);
    assert.equal(a[0].make, 'ford');
    assert.equal(b[0].make, 'mercedes');
    assert.deepEqual(await kba.lookup('8566', 'XXX'), []);
    assert.equal(await kba.lookup('85', 'BPN'), null);
    assert.ok(existsSync(join(dir, 'kba.json')));
    const again = new KbaTypes({ cacheFile: join(dir, 'kba.json'), load });
    assert.equal((await again.lookup('8566', 'BPN'))[0].kw, 92);
    assert.equal(loads, 1, 'aus der gespeicherten Kopie');
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SITES, inActionRange, assistFlight, hostilePosition, repairDamage } from './pilot-sortie.mjs';
import { SPAWN, advanceSpaceFlight, spaceState } from '../js/space-roam-core.mjs';

test('every location is reachable with the real CB1 flight assist and normal movement', () => {
  for (const site of SITES) {
    let f = spaceState(SPAWN, .45, .1, 180);
    for (let i = 0; i < 2400 && !inActionRange(f, site); i++) {
      f = advanceSpaceFlight(f, .05, assistFlight(f, site).controls, 0);
    }
    assert.ok(inActionRange(f, site), site.id);
  }
});
test('docking and mining require a controlled approach; combat and shields are separate', () => {
  const [station] = SITES;
  const enemy = SITES.find(s => s.kind === 'hostile');
  assert.equal(inActionRange({ ...station, speed: 200 }, station), false);
  assert.equal(inActionRange({ ...enemy, speed: 200 }, enemy, hostilePosition(enemy, 1)), true);
  assert.deepEqual(repairDamage(6, 22, 10), { shield: 0, hull: 18 });
  assert.deepEqual(repairDamage(6, 22, -1), { shield: 6, hull: 22 });
});

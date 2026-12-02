// node client/undercroft/ithren-lore.test.mjs
import assert from 'node:assert/strict';
import * as L from './ithren-lore.mjs';
import * as R from './rpg-core.mjs';
assert.ok(Object.keys(L.BOOKS).length >= 5, 'books');
for (const p of L.PLACES) { assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z)); if (p.kind === 'book') assert.ok(L.BOOKS[p.id], p.id); else { assert.ok(L.LOOT[p.id], p.id); for (const [i] of L.LOOT[p.id].items) assert.ok(R.ITEMS[i], i); } }
const s = { world: { discovered: {} } };
const a = L.openContainer(s, 'camp_chest'); assert.equal(a.gold, 40); assert.equal(L.openContainer(s, 'camp_chest'), null, 'opens once');
assert.equal(L.read(s, 'reaver').first, true); assert.equal(L.read(s, 'reaver').first, false); assert.deepEqual(L.loreRead(s), ['reaver']);
const v = R.validate({ ...R.emptySave(), world: { ...R.emptySave().world, opened: { camp_chest: true, 'bad id!': true } }, lore: { reaver: true, x: 'y' } });
assert.deepEqual(v.world.opened, { camp_chest: true }); assert.equal(v.lore.reaver, true);
const d = { x: 0, y: 1, z: 0, ...L.dropArc(.3) }; let n = 0; while (!L.stepDrop(d, 1 / 60, 0) && n < 600) n++; assert.ok(n < 600 && d.y === 0, 'drop lands and rests');
console.log('ithren-lore ok');

// vale-life: deterministic camps/caches/grottos on dry land, rings, crowd scaling, elites and rarity loot
import assert from 'node:assert/strict';
import * as VL from './vale-life.mjs';
import * as DW from './dawnmere-gen.mjs';
import { ITEMS, ENEMY } from './rpg-core.mjs';
const dry = (x, z) => DW.heightAt(x, z) > DW.WATER + .3;
assert.equal(VL.CAMPS.length, 14); assert.equal(VL.CACHES.length, 16); assert.equal(VL.GROTTOS.length, 3); assert.equal(VL.PATROLS.length, 6);
for (const c of [...VL.CAMPS, ...VL.CACHES, ...VL.GROTTOS]) { assert.ok(Math.abs(c.x) < DW.HALF && Math.abs(c.z) < DW.HALF, c.id); assert.ok(dry(c.x, c.z), 'dry ' + c.id); assert.equal(c.ring, VL.ringAt(c.x, c.z)); }
const ids = new Set([...VL.CAMPS, ...VL.CACHES, ...VL.GROTTOS, ...VL.PATROLS].map(c => c.id)); assert.equal(ids.size, 39, 'unique ids');
for (const id of ids) assert.match(id, /^\w{1,24}$/);
// determinism
const again = await import('./vale-life.mjs?x=1'); assert.deepEqual(again.CAMPS.map(c => [c.x, c.z, c.g]), VL.CAMPS.map(c => [c.x, c.z, c.g]));
// rings grow harder away from Ashwick
const A = DW.POIS.find(p => p.id === 'ashwick'); assert.equal(VL.ringAt(A.x, A.z), 0); assert.equal(VL.ringAt(A.x + 2000, A.z), 3);
for (let i = 1; i < VL.RINGS.length; i++) assert.ok(VL.RINGS[i].hp > VL.RINGS[i - 1].hp && VL.RINGS[i].dmg > VL.RINGS[i - 1].dmg);
assert.ok(new Set(VL.CAMPS.map(c => c.ring)).size >= 2, 'camps span rings');
// every group kind is a real enemy
for (const [g, G] of Object.entries(VL.GROUPS)) for (const k of G.kinds) assert.ok(ENEMY[k], g + ':' + k);
// crowd scaling
assert.equal(VL.crowdScale(1), 1); assert.ok(VL.crowdScale(3) > VL.crowdScale(2)); assert.equal(VL.crowdScale(50), 2.6);
assert.ok(VL.groupKinds('wolves', 4).length > VL.groupKinds('wolves', 1).length);
// elites
let el = 0, named = 0; for (let i = 0; i < 4000; i++) { const e = VL.rollElite('wolf', 2); if (e) { el++; if (e.named) named++; } } assert.ok(el > 40 && el < 1200, 'elite rate ' + el); assert.ok(named > 0);
const base = { n: 'Vale Wolf', hp: 30, dmg: 7, xp: 16, poise: 14 }, s3 = VL.scaleStats(base, 3, { hp: 2, dmg: 1.3, xp: 3, named: true, title: 'Greyjaw' });
assert.ok(s3.hp > base.hp * 3 && s3.n.startsWith('Greyjaw')); assert.deepEqual(VL.scaleStats(base, 0, null).hp, 30);
// loot: tiers, real items, rarer in outer rings
assert.equal(VL.RARITY.length, 5); for (const r of VL.RARITY) assert.match(r.col.toString(16).padStart(6, '0'), /^[0-9a-f]{6}$/);
let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const avg = ring => { let t = 0, g = 0; for (let i = 0; i < 3000; i++) { const L = VL.rollLoot({ ring, ITEMS, gear: 1, r }); t += L.rarity; g += L.gold; for (const [id] of L.items) assert.ok(ITEMS[id], id); } return [t, g]; };
const [r0, g0] = avg(0), [r3, g3] = avg(3); assert.ok(r3 > r0 && g3 > g0, 'outer rings richer');
assert.equal(VL.rarityOf([['potion_hp', 1], ['moonstone', 1]], ITEMS), ITEMS.moonstone.r);
for (const id of Object.keys(ITEMS)) assert.ok(!/xrp/i.test(id), 'no XRP items');
console.log('vale-life ok');

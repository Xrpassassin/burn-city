// node client/conquest/gunplay-core.test.mjs — PUBG-style gunplay rules (pure): spread/bloom, ADS/crouch, recoil pattern +
// recovery, scope sway + hold breath, optics, damage falloff, the shot ray vs soldier capsules (head/body) and cover.
import assert from 'node:assert/strict';
import * as G from './gunplay-core.mjs';
import * as K from './conquest-core.mjs';
const rnd = (s => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296))(9);
// every class has a profile with a real optic; Derrik's optics list is the sight set
assert.deepEqual(Object.keys(G.SIGHTS), ['iron', 'dot', 'acog', 'scope']);
for (const c of K.CLASS_IDS) { const g = G.GUNPLAY[c]; assert.ok(g && G.SIGHTS[g.sight] && g.pat.length && g.fall[0] < g.fall[1] && g.fall[2] > 0 && g.head > 1, c); }
assert.equal(G.GUNPLAY.sniper.sight, 'scope'); assert.equal(G.GUNPLAY.elite.sight, 'acog');
assert.ok(G.SIGHTS.scope.fov < G.SIGHTS.acog.fov && G.SIGHTS.acog.fov < G.SIGHTS.dot.fov && G.SIGHTS.dot.fov < G.SIGHTS.iron.fov, 'more zoom per optic');
assert.ok(G.SIGHTS.scope.raise > G.SIGHTS.acog.raise && G.SIGHTS.acog.raise > G.SIGHTS.iron.raise, 'bigger optics raise slower (handling cost)');
// spread: moving > still; ADS and crouch tighten it; firing blooms, recovery shrinks it again
const g = G.GUNPLAY.trooper, a = G.newAim();
const still = G.spreadNow(g, a), moving = G.spreadNow(g, a, { moving: true }), ads = G.spreadNow(g, a, { ads: true }), crouch = G.spreadNow(g, a, { crouch: true });
assert.ok(moving > still * 1.8 && ads < still * .5 && crouch < still);
for (let i = 0; i < 8; i++) G.onFire(g, a); const bloomed = G.spreadNow(g, a); assert.ok(bloomed > still * 2, 'sustained fire blooms');
assert.ok(a.rp > g.climb * 7 && a.ry !== 0, 'recoil climbs with a horizontal pattern');
const climb = a.rp; for (let i = 0; i < 6; i++) G.tickAim(g, a, .05);
assert.ok(a.rp < climb && a.rp > climb * (1 - g.back) * .5, 'most of the climb comes back, some stays to pull down');
for (let i = 0; i < 40; i++) G.tickAim(g, a, .05); assert.ok(Math.abs(G.spreadNow(g, a) - still) < 1e-9 && a.rp < 1e-3, 'fully recovered after a pause');
// the recoil pattern repeats the same way every spray (learnable)
const r1 = G.newAim(), r2 = G.newAim(); for (let i = 0; i < 6; i++) { G.onFire(g, r1); G.onFire(g, r2); } assert.equal(r1.ry, r2.ry);
// scope sway: only on scoped optics while aimed; hold breath steadies it for up to 4 s, then it gets worse until it refills
const s = G.GUNPLAY.sniper, b = G.newAim(), amp = st => Math.max(...Array.from({ length: 60 }, (_, i) => Math.hypot(...G.swayAt(s, b, i * .13 + st, true))));
assert.deepEqual(G.swayAt(s, b, 1, false), [0, 0]); assert.deepEqual(G.swayAt(G.GUNPLAY.trooper, b, 1, true), [0, 0]);
const free = amp(0); b.breathOn = true; G.tickAim(s, b, .1); const held = amp(0); assert.ok(held < free * .2, 'hold breath steadies the scope');
for (let i = 0; i < 50; i++) G.tickAim(s, b, .1); assert.ok(b.tired > 0 && amp(0) > free, 'out of breath: worse sway');
b.breathOn = false; for (let i = 0; i < 80; i++) G.tickAim(s, b, .1); assert.ok(!b.tired && b.breath > 3, 'breath refills');
// damage falloff: full damage up close, never below the floor far away; shotguns fall off hard
assert.equal(G.falloff(g, 10), 1); assert.equal(G.falloff(g, 500), g.fall[2]); assert.ok(G.falloff(g, 50) < 1 && G.falloff(g, 50) > g.fall[2]);
assert.ok(G.falloff(G.GUNPLAY.engineer, 20) < G.falloff(G.GUNPLAY.trooper, 20));
// shots land inside the crosshair circle
for (let i = 0; i < 500; i++) { const [x, y] = G.sampleCone(2, rnd); assert.ok(Math.hypot(x, y) <= 2 * Math.PI / 180 + 1e-12); }
// ray vs capsules: body, head (> 1.52 m), miss beside, cover in front blocks, nearest soldier wins
const flat = () => 0, o = { x: 0, y: 1.6, z: 0 }, foe = { x: 0, z: -30, id: 1 }, back = { x: 0, z: -45, id: 2 };
const dir = y => { const v = { x: 0, y: (y - o.y) / 30, z: -1 }, l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
assert.equal(G.rayHit(o, dir(1.1), [foe, back], flat, 100).u, foe); assert.equal(G.rayHit(o, dir(1.1), [foe], flat, 100).head, false);
assert.equal(G.rayHit(o, dir(1.7), [foe], flat, 100).head, true);
assert.equal(G.rayHit(o, { x: .03, y: 0, z: -1 }, [foe], flat, 100).u, null, 'a ray 0.9 m beside misses');
assert.equal(G.rayHit(o, { x: .03, y: 0, z: -1 }, [foe], flat, 100, { assist: .6 }).u, foe, 'aim assist widens the capsule');
const wall = (x, y, z) => z < -14 && z > -16 && y < 3;
const blocked = G.rayHit(o, dir(1.1), [foe], flat, 100, { solid: wall }); assert.equal(blocked.u, null); assert.ok(blocked.point.z < -13.5 && blocked.point.z > -16.5, 'stops at the cover');
assert.equal(G.rayHit(o, dir(1.1), [foe], flat, 20).u, null, 'out of range');
assert.equal(G.rayHit(o, dir(-2), [foe], flat, 100).u, null, 'into the ground');
// headshots + falloff feed the battle's damage
const bt = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 1 }), sh = bt.units.find(u => u.side === 'p'), tg = bt.units.find(u => u.side === 'e');
sh.cls = 'trooper'; const body = K.playerDamage(bt, sh, tg, 10, false), head = K.playerDamage(bt, sh, tg, 10, true), far = K.playerDamage(bt, sh, tg, 90, false);
assert.equal(body, K.CLASSES.trooper.dmg); assert.equal(head, body * G.GUNPLAY.trooper.head); assert.equal(far, body * G.GUNPLAY.trooper.fall[2]);
// cover test helper in the core matches the drawn rocks
bt.map.rocks.length = 0; bt.map.rocks.push({ x: 0, z: 0, r: 2, h: 3 }); const h0 = K.heightAt(bt.map, 0, 0);
assert.ok(K.solidAt(bt.map, .5, h0 + 1, .5) && !K.solidAt(bt.map, .5, h0 + 3.5, .5) && !K.solidAt(bt.map, 3, h0 + 1, 0));
console.log('gunplay core tests passed');

{
  const p = { x: 0, z: 0, side: 'p', alive: true }, e = { x: 0, z: -8, side: 'e', alive: true };
  const o = { x: 0, y: 1, z: 3 }, d = { x: 0, y: 0, z: -1 };
  const at = (units, range = 10, solid = () => false, clear = () => true) => G.reticleEnemy(o, d, units, p, () => 0, range, solid, clear);
  assert.equal(at([p, e]), e, 'camera behind player does not shrink the weapon range');
  assert.equal(at([p, e], 7), null, 'out of weapon range');
  assert.equal(at([p, e], 10, (_, __, z) => z < -2 && z > -3), null, 'cover in front');
  assert.equal(at([p, e], 10, () => false, () => false), null, 'player cannot see target around cover');
  assert.equal(at([p, { ...e, side: 'p', z: -4 }, e]), null, 'friendly unit in foreground');
  assert.equal(at([p, { ...e, alive: false }, { ...e, x: 4 }], 10, () => { assert.fail('empty reticle must not march terrain'); }), null, 'dead or off reticle');
  assert.ok(G.rayHit(o, d, [], () => 0, 10, {solid: () => true}).point, 'ordinary shots still get an impact with no actors');
}

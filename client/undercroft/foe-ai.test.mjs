// Dawnmere foe tactics (foe-ai.mjs + foe-fx.js + hooks in actors.js / game.js). Covers: steering walks round a building
// footprint and round a real Fernhollow building on the real terrain without ever entering it; boxed-in returns null;
// flank slots spread a clump of attackers around the hero (keeping their order); cowards flee once at low health and call
// help, then rally; engaged foes call idle kin of their faction only; idle foes wander near home; non-site foes leash home,
// evade and heal; the Thornmother pounces from range onto a telegraphed, clamped landing spot; the telegraph decals fill
// and clear; the wiring; ?foeai=0.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const FA = await import('./foe-ai.mjs');
const W = await import('./dawnmere-gen.mjs');
const MM = await import('./vale-mmo.mjs');
assert.equal(FA.FOEAI, true);

// ---------- steering around one footprint
const foot = [{ x: 0, z: 0, r: 5 }], open = () => true;
const blk = (x, z) => FA.blockedAt(x, z, .45, open, foot);
assert.deepEqual(FA.steerDir(-20, 0, -10, 0, blk, {}).map(v => +v.toFixed(3)), [1, 0], 'clear line = straight');
function walk(x, z, tx, tz, isB, spd = 4, steps = 600) { const mem = {}; let inside = 0;
  for (let i = 0; i < steps; i++) { const d = Math.hypot(tx - x, tz - z); if (d < .6) return { ok: true, i, inside }; const v = FA.steerDir(x, z, tx, tz, isB, mem, 1 / 30); if (!v) return { ok: false, i, inside, stuck: true }; x += v[0] * spd / 30; z += v[1] * spd / 30; if (isB(x, z)) inside++; }
  return { ok: false, inside, x, z }; }
let r = walk(-12, .3, 12, -.2, blk); assert.ok(r.ok && r.inside === 0, 'round the building: ' + JSON.stringify(r));
r = walk(-12, 0, 12, 0, blk); assert.ok(r.ok && r.inside === 0, 'dead-centre approach picks a side: ' + JSON.stringify(r));
assert.ok(r.i < 300, 'no dithering (' + r.i + ' steps)');
assert.equal(FA.steerDir(0, 0, 10, 0, () => true, {}), null, 'boxed in');
// a real Fernhollow building on the real terrain (walkable + every town footprint)
const realB = (x, z) => FA.blockedAt(x, z, .45, W.walkable, MM.FOOTPRINTS);
const big = MM.FOOTPRINTS.filter(f => f.r >= 3).sort((a, b) => b.r - a.r)[0]; assert.ok(big, 'a building footprint');
let tried = 0, passed = 0;
for (const a of [0, 1.6, 3.1, 4.7]) { const sx = big.x + Math.sin(a) * (big.r + 7), sz = big.z + Math.cos(a) * (big.r + 7), tx = big.x - Math.sin(a) * (big.r + 7), tz = big.z - Math.cos(a) * (big.r + 7);
  if (realB(sx, sz) || realB(tx, tz)) continue; tried++; const w = walk(sx, sz, tx, tz, realB, 4, 900); assert.equal(w.inside, 0, 'never inside a building'); if (w.ok) passed++; }
assert.ok(tried >= 2 && passed >= tried - 1, `crossed past ${big.n}: ${passed}/${tried}`);

// ---------- flank slots
let m = FA.flankBearings(0, 0, [{ id: 1, x: 10, z: 1 }, { id: 2, x: 10, z: 0 }, { id: 3, x: 10, z: -1 }]);
const bs = [1, 2, 3].map(i => m.get(i)); assert.ok(Math.abs(bs[1] - bs[0]) > 1.4 && Math.abs(bs[2] - bs[1]) > 1.4, 'a clump fans out ' + bs.map(b => b.toFixed(2)));
assert.ok(bs[0] < bs[1] && bs[1] < bs[2], 'slots keep the foes\' order (no crossing paths)');
assert.ok(Math.abs(bs[1] - Math.PI / 2) < .2, 'fan centred on where they came from');
m = FA.flankBearings(0, 0, Array.from({ length: 6 }, (_, i) => ({ id: i, x: Math.sin(i * .1) * 9, z: Math.cos(i * .1) * 9 })));
const sorted = [...m.values()].sort((a, b) => a - b); for (let i = 1; i < 6; i++) assert.ok(Math.abs(sorted[i] - sorted[i - 1] - Math.PI / 3) < 1e-9, 'six = a full ring');
assert.equal(FA.flankBearings(0, 0, [{ id: 7, x: 0, z: 5 }]).get(7), 0);
const sp = FA.slotPoint(0, 0, Math.PI / 2, 2); assert.ok(Math.abs(sp[0] - 1.7) < 1e-9 && Math.abs(sp[1]) < 1e-9, 'slot inside reach');

// ---------- pure rules
assert.equal(FA.shouldFlee({ k: 'brigand', hp: 10, max: 100, fled: false, d: 5 }), true);
assert.equal(FA.shouldFlee({ k: 'brigand', hp: 10, max: 100, fled: true, d: 5 }), false, 'once');
for (const k of ['skeleton', 'spider', 'thornmother', 'boss', 'chief', 'alpha']) assert.equal(FA.shouldFlee({ k, hp: 1, max: 100, fled: false, d: 3 }), false, k + ' never flees');
for (let n = 0; n < 50; n++) { const [x, z] = FA.wanderPoint(100, -40, 77, n), d = Math.hypot(x - 100, z + 40); assert.ok(d >= FA.T.wanderMin - 1e-9 && d <= FA.T.wanderMax + 1e-9); assert.deepEqual(FA.wanderPoint(100, -40, 77, n), [x, z]); }
assert.equal(FA.shouldLeash({ homeD: 60, d: 20 }), true); assert.equal(FA.shouldLeash({ homeD: 60, d: 3 }), false, 'not while toe-to-toe'); assert.equal(FA.shouldLeash({ homeD: 20, d: 20 }), false);
let pt = FA.pounceTarget(0, 0, 4, 0, 10, 0, .4); assert.ok(Math.abs(pt[0] - FA.T.leapMax) < 1e-9, 'landing clamped to her leap'); pt = FA.pounceTarget(0, 0, 3, 0, 2, 0, .5); assert.deepEqual(pt, [4, 0], 'leads the hero');

// ---------- tick sim with mock foes (same moveToward/tryMove contract as actors.js)
function world(enemies) { const G = { t: 0, player: { x: 0, z: 0, vx: 0, vz: 0, alive: true }, enemies, sfx() { G.alerts = (G.alerts || 0) + 1; }, said: [], foeSay(e, t) { G.said.push(e.k + ':' + t); } }; for (const e of enemies) e.G = G; return G; }
class Foe { constructor(k, x, z, o = {}) { Object.assign(this, { k, x, z, hp: 100, max: 100, state: 'idle', aggro: false, alive: true, st: { spd: 4, reach: 1.9 }, cd: 1, yaw: 0, r: .45, a: { curName: '', play(n) { this.curName = n; } } }, o); }
  moveToward(tx, tz, dt, spd) { const v = FA.steerDir(this.x, this.z, tx, tz, (x, z) => FA.blockedAt(x, z, this.r, open, this.G.foots || []), this.nav || (this.nav = {}), dt); if (!v) return; this.x += v[0] * spd * dt; this.z += v[1] * spd * dt; }
  faceTo() { } place() { } startAttack(a) { this.state = 'attack'; this.atk = a; this.started = (this.started || 0) + 1; } }
const step = (G, n, dt = 1 / 30, f) => { for (let i = 0; i < n; i++) { G.t += dt; for (const e of G.enemies) { const d = Math.hypot(e.x - G.player.x, e.z - G.player.z); if (f) f(e, d); if (!FA.tick(e, dt, d) && e.state === 'chase' && d > e.st.reach * .85) e.moveToward(G.player.x, G.player.z, dt, e.st.spd); } } };
// flanking: three brigands from the east end up around the hero
{ const es = [new Foe('brigand', 12, .5), new Foe('brigand', 12.5, 0), new Foe('brigand', 12, -.5)]; const G = world(es); for (const e of es) { e.aiHome = [e.x, e.z]; e.state = 'chase'; e.aggro = true; }
  step(G, 150); const ang = es.map(e => Math.atan2(e.x, e.z)).sort((a, b) => a - b);
  for (const e of es) assert.ok(Math.hypot(e.x, e.z) < 2.2, 'closed in ' + Math.hypot(e.x, e.z).toFixed(2));
  assert.ok(ang[1] - ang[0] > 1.2 && ang[2] - ang[1] > 1.2, 'surrounded, not stacked: ' + ang.map(a => a.toFixed(2))); }
// ally call: engaging one brigand brings idle Redcaps within earshot, not the wolf, not the far one
{ const a = new Foe('brigand', 10, 0, { state: 'chase', aggro: true }), b = new Foe('cutthroat', 18, 4), w = new Foe('wolf', 12, 2), far = new Foe('brigand', 40, 0); const G = world([a, b, w, far]);
  FA.tick(a, .016, 10); assert.equal(b.aggro, true); assert.equal(b.state, 'chase'); assert.equal(w.aggro, false, 'other faction'); assert.equal(far.aggro, false, 'out of earshot'); assert.equal(G.alerts, 1);
  const c = new Foe('brigand', 20, 0); G.enemies.push(c); c.G = G; FA.tick(b, .016, 18); assert.equal(c.aggro, false, 'one hop: a called foe does not call again'); }
// retreat: a beaten brigand runs, shouts, pulls a friend in, then rallies
{ const a = new Foe('brigand', 3, 0, { state: 'chase', aggro: true, called: true, hp: 15 }), fr = new Foe('brigand', 21, 0); const G = world([a, fr]); a.aiHome = [3, 0];
  assert.equal(FA.tick(a, .016, 3), true); assert.deepEqual(G.said, ['brigand:Flees!']); assert.equal(fr.aggro, true, 'calls for help as it runs');
  const d0 = Math.hypot(a.x, a.z); for (let i = 0; i < 60; i++) FA.tick(a, 1 / 30, Math.hypot(a.x, a.z)); assert.ok(Math.hypot(a.x, a.z) > d0 + 5, 'runs away');
  for (let i = 0; i < 70; i++) FA.tick(a, 1 / 30, Math.hypot(a.x, a.z)); assert.ok(!(a.aiFlee > 0), 'rallies'); assert.equal(FA.tick(a, .016, Math.hypot(a.x, a.z)), false, 'back to the normal fight'); assert.equal(a.fled, true); }
// patrol: idle foes wander near home; Dawnmere 2 site foes and route patrols are left alone
{ const a = new Foe('skeleton', 50, 50), s = new Foe('brigand', 0, 0, { mm: {} }), G = world([a, s]); G.player.x = 500;
  let legs = new Set(); for (let i = 0; i < 900; i++) { G.t += 1 / 30; FA.tick(a, 1 / 30, 400); if (a.patrolTo) { legs.add(a.patrolTo.join()); a.moveToward(a.patrolTo[0], a.patrolTo[1], 1 / 30, 1.7); } FA.tick(s, 1 / 30, 400); }
  assert.ok(legs.size >= 2, 'several legs: ' + legs.size); assert.ok(Math.hypot(a.x - 50, a.z - 50) <= FA.T.wanderMax + .5, 'stays near home'); assert.equal(s.patrolTo, undefined, 'site foes keep their own routes'); }
// leash: dragged 60 m from home with the hero out of reach -> runs home evading, heals, resets
{ const a = new Foe('skeleton', 60, 0, { state: 'chase', aggro: true, called: true, hp: 40, aiHome: [0, 0] }); const G = world([a]); G.player.x = 75;
  FA.tick(a, .016, 15); assert.equal(a.state, 'leash'); assert.equal(a.aggro, false); assert.deepEqual(G.said, ['skeleton:Evade']);
  for (let i = 0; i < 600 && a.state === 'leash'; i++) FA.tick(a, 1 / 30, 50); assert.equal(a.state, 'idle'); assert.equal(a.hp, a.max, 'healed'); assert.ok(Math.hypot(a.x, a.z) < 2);
  const s = new Foe('brigand', 60, 0, { state: 'chase', aggro: true, called: true, aiHome: [0, 0], mm: {} }); world([s]).player.x = 75; FA.tick(s, .016, 15); assert.notEqual(s.state, 'leash', 'site foes leash in vale-mmo.js'); }
// the Thornmother closes in with a pounce from range (cooldown), never from point-blank
{ const pa = { n: 'pounce', leap: true }, tm = new Foe('thornmother', 8, 0, { state: 'chase', aggro: true, called: true, cd: 0, pounceAtk: pa, think() { } }); const G = world([tm]);
  assert.equal(FA.tick(tm, .016, 8), true); assert.equal(tm.atk, pa); tm.state = 'chase'; tm.cd = 0; assert.equal(FA.tick(tm, .016, 8), false, 'cooldown'); G.t += FA.T.pounceCd + .1; assert.equal(FA.tick(tm, .016, 3), false, 'not point-blank (her bite covers that)'); assert.equal(FA.tick(tm, .016, 9), true); }

// ---------- telegraph decals (three, node)
const THREE = await import('three'); const { createFoeFx } = await import('./foe-fx.js');
const scene = new THREE.Scene(); let compiled = 0; const fx = createFoeFx({ scene, heightAt: () => 2, compile: g => { g.traverse(o => { if (o.isMesh && o.visible) compiled++; }); } });
assert.equal(compiled, 3, 'decals compiled at creation'); fx.grp.traverse(o => { assert.ok(!o.isLight); if (o.isMesh) assert.equal(o.visible, false); });
const boss = { x: 0, z: 0, yaw: 0, alive: true, leapTo: [5, 1] };
fx.telegraph(boss, { leap: true, reach: 4.4, wind: .4, n: 'pounce' }, .4); fx.telegraph(boss, { n: 'bite', reach: 3.6, arc: 1.2 }, .5);
assert.deepEqual(fx.active(), ['leap', 'cone']); const ring = fx.grp.getObjectByName('foe-ring'), cone = fx.grp.getObjectByName('foe-cone');
assert.ok(ring.visible && ring.position.x === 5 && ring.position.z === 1 && Math.abs(ring.position.y - 2.1) < 1e-9, 'ring on the landing spot');
const tip = new THREE.Vector3(0, 0, 0); cone.geometry.computeBoundingBox(); assert.ok(cone.geometry.boundingBox.max.z > .9 && cone.geometry.boundingBox.min.z > -.01, 'cone points forward (+z at yaw 0)');
fx.update(.2); const op = fx.grp.getObjectByName('foe-disc').material.opacity; fx.update(.15); assert.ok(fx.grp.getObjectByName('foe-disc').material.opacity > op, 'fills over the wind-up');
fx.update(1); assert.deepEqual(fx.active(), []); assert.ok(!ring.visible && !cone.visible, 'cleared after the hit'); fx.dispose(); assert.equal(scene.children.length, 0);

// ---------- wiring
const act = read('./actors.js'), game = read('./game.js');
assert.match(act, /import \* as FA from '\.\/foe-ai\.mjs'/); assert.match(act, /if \(FA\.FOEAI && G\.realm === 'world' && G\.vale && FA\.tick\(this, dt, d\)\) return;/);
assert.ok(act.indexOf('FA.tick(this, dt, d)') > act.indexOf('this.mm.tick(this, dt, d)'), 'after the Dawnmere 2 leash/evade');
assert.match(act, /FA\.steerDir\(this\.x, this\.z, tx, tz,/); assert.ok((await import('./ithren-foe-attacks.mjs')).ATK.thornmother.some(a=>a.n==='pounce'&&a.leap)); assert.match(act, /this\.pounceAtk = ATK\.thornmother\[1\]/);
assert.match(act, /never inside a building/); assert.match(game, /G\.foeFx\.telegraph\(e, e\.atk, t\)/); assert.match(game, /G\.foeSay = /); assert.match(game, /G\.foeFx\.dispose\(\)/);
for (const src of [act, game]) for (const line of src.split('\n')) if (/FA\.|foeFx/.test(line)) { const code = line.replace(/\/\/[^'"`]*$/, ''); assert.doesNotMatch(code, /\/\/ .*\b(this|G)\./, 'no mid-line // swallowing code: ' + line.slice(0, 80)); }

// ---------- kill switch
globalThis.location = { search: '?entry=vale&foeai=0' };
const off = await import('./foe-ai.mjs?killswitch'); assert.equal(off.FOEAI, false);
const fx0 = await import('./foe-fx.js?killswitch'); // foe-fx imports the flag from the first instance; the module guard is checked via source
assert.match(read('./foe-fx.js'), /if \(!FOEAI\) return null;/);
// the pounce lands as an area hit over the telegraphed ring: same radius as the decal, no facing arc (game.js skips the arc
// test when arc >= 3). Before, a hero who kept moving ended up behind her at 1-1.4 m and took 0 damage (arc 2.2).
{ const act = read('./actors.js'), fxs = read('./foe-fx.js');
  assert.match(act, /this\.leapTo \? \{ reach: a\.reach \* \.55, arc: 9,/, 'pounce strike = ring radius, any direction');
  assert.match(fxs, /r = atk\.reach \* \.55/, 'ring decal radius matches the pounce strike');
  assert.match(read('./game.js'), /if \(a\.arc < 3 && Math\.abs\(angDiff/, 'enemyStrike skips the arc test for arc >= 3'); }
console.log(`foe-ai ok: steering (${big.n}), flanks, retreat, ally calls, patrol, leash, pounce, telegraphs, kill switch`);

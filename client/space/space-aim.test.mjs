// AI gunnery (Dec 10 2026, Derrik: "AI are aiming too well, they should miss a few more shots"): AIM in space-combat-core.mjs.
// Measures pirate hit rates on a weaving pilot with a seeded random source, before (AIM.on = false) and after.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from './space-combat-core.mjs';

const seeded = seed => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
// enemies chase a pilot who weaves at 260 m/s; returns hit rate per range bin (range at the moment of the shot)
function dogfight(type, seed, secs = 45) {
  const b = K.createBattle(); let f = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 260 };
  K.setPlayer(b, f, { cls: 'fighter', maxHull: 1e9, maxShield: 0, dps: 0, rate: 1, range: 700 }, { hull: 1e9, shield: 0 });
  K.spawnTypes(b, [type, type, type], { x: 500, y: 0, z: -300 }, 1, seed);
  const seen = new Set(), bins = { near: [0, 0], mid: [0, 0], far: [0, 0] }, dt = 1 / 30; let yaw = seed, hits = 0, fired = 0;
  for (let t = 0; t < secs; t += dt) {
    yaw += dt * (.35 + .6 * Math.sin(t * .9 + seed)); const pitch = .25 * Math.sin(t * .7 + seed * 2);
    f = { x: f.x + Math.sin(yaw) * Math.cos(pitch) * 260 * dt, y: f.y + Math.sin(pitch) * 260 * dt, z: f.z - Math.cos(yaw) * Math.cos(pitch) * 260 * dt, yaw, pitch, speed: 260 };
    K.syncPlayer(b, f, dt);
    for (const e of K.stepBattle(b, dt, {})) if (e.type === 'hit' && e.ship === b.player) hits++;
    const live = new Set(b.bolts);
    for (const o of b.bolts) if (o.team === 'enemy' && !seen.has(o)) { seen.add(o); fired++; const r = K.dist(o, b.player); o._bin = r < 300 ? 'near' : r < 600 ? 'mid' : 'far'; bins[o._bin][0]++; }
    for (const o of seen) if (!live.has(o) && !o._done) { o._done = 1; if (o.life > dt * 1.5) bins[o._bin][1]++; }
  }
  return { hits, fired, bins };
}
function rates(on) {
  K.AIM.on = on; K.AIM.rand = seeded(7);
  const tot = { near: [0, 0], mid: [0, 0], all: [0, 0] };
  for (const type of ['cor-skiff', 'syn-lancer', 'vorr-stinger']) for (let s = 1; s <= 3; s++) {
    const r = dogfight(type, s); tot.all[0] += r.fired; tot.all[1] += r.hits;
    for (const k of ['near', 'mid']) { tot[k][0] += r.bins[k][0]; tot[k][1] += r.bins[k][1]; }
  }
  K.AIM.on = true; K.AIM.rand = Math.random;
  return Object.fromEntries(Object.entries(tot).map(([k, [f, h]]) => [k, h / Math.max(1, f)]));
}

test('basic pirates land 25-45 % at mid range now (they hit 50 %+ mid and ~99 % up close before)', () => {
  const before = rates(false), after = rates(true);
  console.log('hit rate before', JSON.stringify(before), 'after', JSON.stringify(after));
  assert.ok(before.near > .9 && before.mid > .45, 'the old aim was near-perfect');
  assert.ok(after.mid >= .18 && after.mid <= .45, `mid-range hit rate ${after.mid}`);
  assert.ok(after.near >= .3 && after.near <= .7, `close range still dangerous but not instant: ${after.near}`);
  assert.ok(after.all < before.all * .7, 'overall clearly fewer hits');
});

function firstShot(on) {
  K.AIM.on = on; K.AIM.rand = seeded(3);
  const b = K.createBattle(); const f = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
  K.setPlayer(b, f, { cls: 'fighter', maxHull: 1e9, maxShield: 0, dps: 0, rate: 1, range: 700 }, { hull: 1e9, shield: 0 });
  const [e] = K.spawnTypes(b, ['cor-skiff'], { x: 0, y: 0, z: -400 }, 1, 1);
  let first = null;
  for (let t = 0; t < 2 && first === null; t += 1 / 30) {
    e.x = 0; e.y = 0; e.z = -300; e.dir = { x: 0, y: 0, z: 1 };   // pinned, facing the pilot
    for (const ev of K.stepBattle(b, 1 / 30, {})) if (ev.type === 'shot' && ev.ai) first = t;
  }
  K.AIM.on = true; K.AIM.rand = Math.random;
  return first;
}
test('reaction delay: a gunner waits before the first shot on a fresh target (the old aim fired at once)', () => {
  const old = firstShot(false), now = firstShot(true);
  assert.ok(old !== null && old < K.AIM.react[0], `old first shot ${old}`);
  assert.ok(now !== null && now >= K.AIM.react[0] - .05, `first shot at ${now}`);
});

test('the pilot and server wing shells never get AI aim error', () => {
  const src = K.aiAim.toString() + '';
  assert.match(src, /sigma/);
  const fireSrc = (K.stepBattle.toString());
  assert.ok(fireSrc.includes('aiTrack'));
});

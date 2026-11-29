// Wilds creatures walk (NPC walking part 2, Nov 29, 2026): the trot's cadence comes from the ground the creature
// really covers, so the planted feet stay put instead of skating; the old time-driven cadence stays behind ?gait=classic.
// Builds the real rigs (all four bases + scaled variants), drives them along +z and measures how far each planted foot
// slides in the world as a share of the distance walked, new vs classic.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c);
} });
// the shadow blob paints a 64px canvas once; a stub is enough for node
const ctx2d = new Proxy({}, { get: (o, k) => k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {} });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0, style: {} }), createElementNS: () => ({ style: {} }) };
const T = await import('three');
const NEW = await import('./wilds-creatures.js');
globalThis.location = { search: '?gait=classic' };
const OLD = await import('./wilds-creatures.js?classic');
delete globalThis.location;

const foot = new T.Vector3(), tmp = new T.Box3();
function soleLocal(leg) { tmp.makeEmpty(); leg.children.forEach(m => { m.geometry.computeBoundingBox(); tmp.union(m.geometry.boundingBox); }); return new T.Vector3(0, tmp.min.y, 0); }
// drive along +z at speed v for secs; returns { slip: planted-foot world slide / distance, phPerM, cadenceHz }
function run(mod, sp, v, secs = 4, dt = 1 / 60) {
  const root = mod.buildCreature(sp), L = root.userData.rig; L.ph = 0; L.tph = 0;
  const soles = L.legs.map(soleLocal), prev = L.legs.map(() => null), prevRot = L.legs.map(() => 0);
  let slide = 0, dist = 0, t = 0; const ph0 = L.ph;
  const warm = 1;   // let the speed filter and leg envelope settle first
  for (; t < secs + warm; t += dt) {
    root.position.z += v * dt; mod.animate(root, dt, v, t); root.updateMatrixWorld(true);
    L.legs.forEach((g, i) => {
      foot.copy(soles[i]).applyMatrix4(g.matrixWorld);
      const back = g.rotation.x - prevRot[i] > 1e-6;   // +x swings the foot backward = the planted (stance) half
      if (t >= warm && prev[i] && back) slide += Math.hypot(foot.x - prev[i].x, foot.z - prev[i].z) / L.legs.length * 2;
      prev[i] = foot.clone(); prevRot[i] = g.rotation.x;
    });
    if (t >= warm) dist += v * dt;
  }
  return { slip: slide / dist, phPerM: (L.ph - ph0) / (v * (secs + warm)), cadenceHz: (L.ph - ph0) / (2 * Math.PI) / (secs + warm) };
}
const SPECIES = ['mosskit', 'cinderling', 'rillfin', 'shardmole', 'mirehare', 'ashfang'];
const rows = [];
for (const sp of SPECIES) for (const v of [.6, 1.2, 1.8]) {
  const a = run(OLD, sp, v), b = run(NEW, sp, v);
  rows.push(`${sp} ${v} m/s: slip ${(a.slip * 100).toFixed(0)}% -> ${(b.slip * 100).toFixed(0)}%, ${a.cadenceHz.toFixed(2)} -> ${b.cadenceHz.toFixed(2)} Hz`);
  // what is left is the body roll / salamander wiggle / waddle swinging the hips over planted feet (sideways)
  assert.ok(b.slip < .35, `${sp} at ${v} m/s: planted feet slide ${(b.slip * 100).toFixed(0)}% of the distance`);
  assert.ok(b.slip < a.slip * .45, `${sp} at ${v} m/s: not clearly better than classic (${b.slip} vs ${a.slip})`);
  assert.ok(b.cadenceHz <= NEW.MAX_HZ + 1e-6, `${sp} cadence ${b.cadenceHz} Hz over the cap`);
}
// stuck against a rock (speed > 0, no ground covered): legs don't run in place; standing still: legs settle to neutral
{ const root = NEW.buildCreature('mosskit'), L = root.userData.rig; const ph0 = L.ph;
  for (let i = 0; i < 120; i++) NEW.animate(root, 1 / 60, 1.5, i / 60);
  assert.ok(L.ph - ph0 < 1e-9, 'pushing into a wall must not advance the trot');
  assert.ok(L.legs.every(g => Math.abs(g.rotation.x) < 1e-3), 'legs rest when not moving');
  const tph0 = L.tph; for (let i = 0; i < 60; i++) NEW.animate(root, 1 / 60, 0, 2 + i / 60);
  assert.ok(L.tph > tph0, 'the tail keeps its idle sway while standing'); }
// a respawn / teleport jump is not counted as stride
{ const root = NEW.buildCreature('mosskit'), L = root.userData.rig; NEW.animate(root, 1 / 60, 0, 0); const ph0 = L.ph;
  root.position.set(40, 0, 40); NEW.animate(root, 1 / 60, 0, 1 / 60);
  assert.ok(L.ph - ph0 < 1e-9, 'a teleport must not spin the legs'); }
// same parts either way (draw calls unchanged): the gait only moves existing groups
for (const sp of SPECIES) { const n = M => { let c = 0; M.buildCreature(sp).traverse(o => { if (o.isMesh) c++; }); return c; }; assert.equal(n(NEW), n(OLD), `${sp} mesh count`); }
// the classic path is unchanged: ph += dt * gait * (.35 + .9 mv)
{ const root = OLD.buildCreature('mosskit'), L = root.userData.rig; const ph0 = L.ph; OLD.animate(root, .1, 0, 0);
  assert.ok(Math.abs(L.ph - ph0 - .1 * 9 * .35) < 1e-9, 'classic cadence'); }
console.log('wilds creatures gait: distance-driven trot\n  ' + rows.join('\n  '));

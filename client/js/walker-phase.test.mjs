// NPC walking part 4: the shared primitive walker rig (Graveyard explorers, Estates peers, NFT placeholder) and the old
// NFT character legs step by distance instead of wall time. ?gait=classic keeps the old rates.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const WP = await import('./walker-phase.mjs');
const TAU = Math.PI * 2;
// one cycle = two steps of a ±0.7·amp rad swing on 0.85 m legs (net stance sweep 2·LEG·sin(0.7·amp) per step)
for (const amp of [.6, .8, 1]) assert.ok(Math.abs(WP.cycleLength(amp) / 2 - 2 * WP.LEG * Math.sin(.7 * amp)) < 1e-12);
assert.ok(Math.abs(WP.cycleLength(1, 2) - 2 * WP.cycleLength(1)) < 1e-12, 'scales with the body');
// advance: phase per metre, teleports ignored, cadence cap
{ const s = {}; const L = WP.cycleLength(1); let t = 0; for (let i = 0; i < 100; i++) WP.advance(s, L / 100, 1 / 60);
  assert.ok(Math.abs(s.ph - TAU) < 1e-9, 'one cycle per cycle length');
  const p = s.ph; WP.advance(s, 40, 1 / 60); assert.equal(s.ph, p, 'teleport ignored');
  WP.advance(s, 2.5, 1 / 60); assert.ok(s.ph - p <= TAU * WP.MAX_HZ / 60 + 1e-12, 'capped at MAX_HZ'); }
// trackPhase from an object's world matrix (anim callbacks that get no speed)
{ const e = new Array(16).fill(0); e[0] = e[5] = e[10] = e[15] = 1; const obj = { id: 41, matrixWorld: { elements: e }, userData: {} };
  let t = 0; const p0 = WP.trackPhase(obj, t); const v = 1.6, L = WP.cycleLength(1);
  assert.equal(p0, WP.startPhase(41), 'starts at its own phase');
  assert.notEqual(WP.startPhase(41), WP.startPhase(42), 'neighbours do not share a phase');
  for (const id of [0, 1, 2, 77, 'peer-x']) { const q = WP.startPhase(id); assert.ok(q > .3 && q < TAU - .3, 'start phase off the rest pose'); }
  for (let i = 0; i < 120; i++) { t += 1 / 60; e[14] += v / 60; WP.trackPhase(obj, t, 1); }
  assert.ok(Math.abs(obj.userData.gaitPh - p0 - TAU * v * 2 / L) < 1e-6, 'phase = distance / cycle length');
  let p = obj.userData.gaitPh; for (let i = 0; i < 60; i++) { t += 1 / 60; WP.trackPhase(obj, t, 0); } assert.equal(obj.userData.gaitPh, p, 'standing still (not moving): no steps');
  for (let i = 0; i < 60; i++) { t += 1 / 60; WP.trackPhase(obj, t, 1); }
  assert.ok(Math.abs(obj.userData.gaitPh - p - WP.IN_PLACE) < 1e-6, 'moving flag on but no ground covered: steps in place at the old rate (previews keep animating)');
  p = obj.userData.gaitPh;
  e[0] = e[5] = e[10] = 2; for (let i = 0; i < 60; i++) { t += 1 / 60; e[14] += v / 60; WP.trackPhase(obj, t, 1); }
  assert.ok(Math.abs(obj.userData.gaitPh - p - TAU * v / (2 * L)) < 1e-6, 'a scaled body takes longer strides'); }
// what the old wall-time rates did: net planted-foot slide as a share of the distance (0 = feet keep up)
const rows = [];
for (const v of [1.5, 3, 5]) { const old = Math.abs(1 - 9 / TAU * WP.cycleLength(.8) / v), now = Math.max(0, 1 - WP.MAX_HZ * WP.cycleLength(.8) / v);
  rows.push(`${v} u/s: ${(old * 100).toFixed(0)}% -> ${(now * 100).toFixed(0)}%`); }
// wiring + classic paths kept
const has = (f, re, m) => assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), re, m);
has('./nft-avatar-placeholder.js', /poseWalker\(walker,WP\.on\?WP\.trackPhase\(root,t,moving\?1:0\):t\*9,/);
has('./nftchar.js', /const ph=WP\.on\?WP\.trackPhase\(g,t,moving\?\.89:0\):t\*9;\s*const sw=moving\?Math\.sin\(ph\)\*\.62/);
has('./estates-island-live.mjs', /if\(moving\)\{if\(WP\.on\)peer\.phase=WP\.advance\(peer\.gp\|\|\(peer\.gp=\{ph:peer\.phase\|\|0\}\),step,dt,\.8,peer\.mesh\.scale\.x\);else peer\.phase\+=dt\*9;\}/);
has('../arena/homefront-graveyard-3d.js', /const ph = WP\.on \? WP\.advance\(explorer\.userData\.gaitPhase \|\| \(explorer\.userData\.gaitPhase = \{ ph: 0 \}\), movingAvatar && raw < 60 \? raw \* dt : 0, dt, amp, explorer\.scale\.x\) : now \* \(crouched \? 0\.008 : 0\.012\);/);
assert.ok(readFileSync(new URL('../sw.js', import.meta.url), 'utf8').includes("'js/walker-phase.mjs'"), 'offline shell precaches walker-phase.mjs (the placeholder imports it)');
console.log('walker phase: primitive rig steps by distance (net slide at Estates peer amp .8: ' + rows.join(', ') + '), classic kept');

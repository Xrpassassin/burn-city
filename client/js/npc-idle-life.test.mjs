// Human motion pass C (Nov 29, 2026): idle life for the Ember Bar bartender + Blackbeard (ember-bar-idle.mjs, bends on top
// of their statue-like Idle clips) and the primitive walker NPCs (Wilds: Mara Venn, Orrick Vale, Sable Kest; underground
// hub): breath, weight shift, look-around with holds, each body on its own phase, nothing while walking, ?gait=classic off.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return n(s, c); } });
globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const IDLE = await import('./ember-bar-idle.mjs');
// bounded, moving, own phase, look holds then turns
for (const f of [IDLE.standing, IDLE.seated]) {
  let prev = f(0, 3), maxStep = 0, moved = 0, still = 0;
  for (let i = 1; i < 1200; i++) { const t = i / 30, o = f(t, 3);
    for (const [k, v] of Object.entries(o)) { assert.ok(Math.abs(v) < .65, k + ' bounded'); maxStep = Math.max(maxStep, Math.abs(v - prev[k])); }
    if (Math.abs(o.headY - prev.headY) < 1e-6) still++; else moved++; prev = o; }
  assert.ok(maxStep < .05, 'no pops between frames (' + maxStep.toFixed(3) + ' rad)');
  assert.ok(still > 300 && moved > 100, 'the look holds, then turns');
  assert.notEqual(f(7, 3).chestX, f(7, 4).chestX, 'own phase per character');
}
const bar = readFileSync(new URL('./ember-bar.mjs', import.meta.url), 'utf8');
assert.match(bar, /import \* as IDLE from '\.\/ember-bar-idle\.mjs';/);
assert.match(bar, /if \(IDLE\.on && bartender && !serving\) \{ const o = IDLE\.standing\(t, 3\);/, 'bartender breathes / looks around between serves');
assert.match(bar, /if \(IDLE\.on && !sipping\) \{ const o = IDLE\.seated\(t, 5\);/, 'Blackbeard idles between sips (not during the solved sip)');
assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /'js\/ember-bar-idle\.mjs'/, 'offline shell lists the new module');
// primitive walker NPCs
const { buildWalker, poseWalker } = await import('./walker.js');
const a = buildWalker(), b = buildWalker(), ra = [], rb = [];
for (let i = 0; i < 300; i++) { const t = i / 30; poseWalker(a, t * 2, 0, t); poseWalker(b, t * 2, 0, t); ra.push(a.userData.torso.rotation.z); rb.push(b.userData.torso.rotation.z); }
assert.ok(Math.max(...ra) > .01 && Math.min(...ra) < -.01, 'standing NPC shifts its weight');
assert.ok(ra.some((v, i) => Math.abs(v - rb[i]) > .005), 'two NPCs do not sway in lockstep');
poseWalker(a, 1, 1, 3); assert.ok(Math.abs(a.userData.torso.rotation.z) < 1e-12, 'no idle sway while walking');
const w = readFileSync(new URL('./walker.js', import.meta.url), 'utf8');
assert.match(w, /const IDLE_LIFE = typeof location === 'undefined' \|\| new URLSearchParams\(location\.search\)\.get\('gait'\) !== 'classic';/, 'kill switch');
console.log('npc idle life: Ember Bar bartender + Blackbeard breathe / shift / look around (bounded, no pops, own phase); walker NPCs shift weight on their own phase, none while walking');

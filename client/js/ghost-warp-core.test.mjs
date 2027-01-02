import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WARP, WARP_MIN_DISTANCE, warpVisuals, warpPhase, warpEligibility, pickPortalDir, warpShots, warpCamera,
  pickCamSide, pickFraming, warpArrivalTarget, ghostWarpIntent, isWarpTravelAction, warpLabel, WARP_TRAVEL_IDS,
} from './ghost-warp-core.mjs';
import { ghostConciergeIntent, ghostConciergeAction } from './city-ghost-concierge.mjs';

test('timeline: 2.5–3.5 s, phases in order, move hidden under the opaque tunnel', () => {
  assert.ok(WARP.TOTAL >= 2.5 && WARP.TOTAL <= 3.5);
  const order = ['open', 'enter', 'tunnel', 'arrive', 'settle', 'done'];
  let last = 0;
  for (let t = 0; t <= WARP.TOTAL + 0.1; t += 0.01) { const i = order.indexOf(warpPhase(t)); assert.ok(i >= last, `phase went back at ${t}`); last = i; }
  const m = warpVisuals(WARP.MOVE);
  assert.ok(m.overlay > 0.97, 'overlay must cover the real teleport');
  assert.equal(warpVisuals(0).overlay, 0);
  assert.equal(warpVisuals(WARP.TOTAL).overlay, 0);
  assert.ok(warpVisuals(WARP.TOTAL).done);
});

test('player dissolves going in, is gone at the move, and is whole again after stepping out', () => {
  assert.equal(warpVisuals(0.3).dissolve, 0);
  assert.ok(warpVisuals(1.2).dissolve > 0.2 && warpVisuals(1.2).dissolve < 1);
  assert.ok(warpVisuals(WARP.MOVE - 0.01).dissolve > 0.99);
  assert.ok(warpVisuals(WARP.MOVE + 0.05).dissolve > 0.99);
  assert.ok(warpVisuals(2.25).dissolve > 0 && warpVisuals(2.25).dissolve < 1);
  assert.equal(warpVisuals(WARP.STEP_END).dissolve, 0);
  assert.ok(warpVisuals(0.5).originScale > 0.5 && warpVisuals(0.5).destScale === 0);
  assert.ok(warpVisuals(2.2).destScale > 0.9 && warpVisuals(2.2).originScale === 0);
  assert.ok(warpVisuals(WARP.TOTAL).destScale < 0.01);
  assert.equal(warpVisuals(0).walkIn, 0); assert.equal(warpVisuals(1.5).walkIn, 1);
  assert.equal(warpVisuals(2).walkOut, 0); assert.equal(warpVisuals(WARP.STEP_END).walkOut, 1);
  for (let t = 0; t < 4; t += 0.05) { const v = warpVisuals(t); for (const k of ['dissolve', 'overlay', 'flash', 'originScale', 'destScale']) assert.ok(v[k] >= 0 && v[k] <= 1, `${k} at ${t}`); }
});

test('guards: explore only, not while blocked/busy/transmat, not when already there', () => {
  assert.equal(warpEligibility({ mode: 'explore', distance: 200 }).ok, true);
  assert.equal(warpEligibility({ mode: 'fly', distance: 200 }).reason, 'mode');
  assert.equal(warpEligibility({ mode: 'explore', blocked: true, distance: 200 }).reason, 'blocked');
  assert.equal(warpEligibility({ mode: 'explore', transmat: true, distance: 200 }).reason, 'blocked');
  assert.equal(warpEligibility({ mode: 'explore', busy: true, distance: 200 }).reason, 'busy');
  assert.equal(warpEligibility({ mode: 'explore', distance: WARP_MIN_DISTANCE - 1 }).reason, 'near');
  assert.equal(warpEligibility({ mode: 'explore', target: false }).reason, 'target');
});

test('portal opens ahead when clear, otherwise to a clear side', () => {
  const p = { x: 0, z: 0 };
  let d = pickPortalDir(p, 0, () => true); assert.ok(Math.abs(d.x) < 1e-9 && Math.abs(d.z + 1) < 1e-9);
  d = pickPortalDir(p, 0, (x, z) => z > -0.5); // wall ahead (-z)
  assert.ok(Math.abs(d.z) < 1e-9 && Math.abs(Math.abs(d.x) - 1) < 1e-9);
});

test('camera: starts where the player camera was, ends behind the arrived player', () => {
  const start = { x: 0, y: 0, z: 0 }, dir = { x: 0, z: -1 }, portal = { x: 0, y: 0, z: -2.6 };
  const arrival = { x: 100, y: 1, z: 50 }, ad = { x: 1, z: 0 }, ap = { x: 98.1, y: 1, z: 50 };
  const shots = warpShots({ start, portal, dir, arrival, arrivalPortal: ap, arrivalDir: ad });
  const startShot = { cam: { x: 0, y: 3, z: 6 }, look: { x: 0, y: 1.5, z: 0 } };
  assert.deepEqual(warpCamera(0, startShot, shots).cam, startShot.cam);
  const end = warpCamera(WARP.TOTAL, startShot, shots);
  assert.ok(Math.abs(end.cam.x - (100 - 6.5)) < 1e-6 && Math.abs(end.cam.z - 50) < 1e-6);
  assert.ok(end.look.x > 100);
  const mid = warpCamera(2.2, startShot, shots);
  assert.ok(Math.hypot(mid.cam.x - arrival.x, mid.cam.z - arrival.z) < 8, 'arrival shot frames the destination');
  // side choice avoids a blocked side
  assert.equal(pickCamSide(s => ({ x: s * 4, y: 2, z: 0 }), x => x < 0), -1);
  assert.equal(pickCamSide(s => ({ x: s * 4, y: 2, z: 0 }), () => true), 1);
  assert.deepEqual(pickFraming(() => true), { side: 1, reach: 1 });
  assert.deepEqual(pickFraming((s, k) => s < 0 && k < 0.7), { side: -1, reach: 0.65 });
  const near = warpShots({ start, portal, dir, reach: 0.4, arrival, arrivalPortal: ap, arrivalDir: ad, arrivalReach: 0.4 });
  assert.ok(Math.hypot(near.shotB.cam.x - arrival.x, near.shotB.cam.z - arrival.z) < Math.hypot(shots.shotB.cam.x - arrival.x, shots.shotB.cam.z - arrival.z));
  assert.ok(Math.abs(near.shotEnd.cam.x - (100 - 3)) < 1e-6, 'end shot never closer than 3 m');
});

test('arrival target and intents', () => {
  assert.equal(warpArrivalTarget({ x: NaN, z: 1 }), null);
  assert.deepEqual(warpArrivalTarget({ x: 5, z: 6 }), { x: 5, z: 6, inner: 0, outer: 36 });
  const lms = [{ id: 'burn', name: 'BURN Tower', short: 'BURN Tower', navigable: true }, { id: 'golf', name: 'Ember Links Golf', short: 'Ember Links', navigable: false }, { id: 'plaza', name: 'XRP Core Plaza', short: 'Plaza', navigable: true }];
  assert.equal(ghostWarpIntent('warp me to burn tower', lms), 'burn');
  assert.equal(ghostWarpIntent('Ghost, teleport to the plaza please', lms), 'plaza');
  assert.equal(ghostWarpIntent('fast travel to Ember Links', lms), null, 'non-navigable');
  assert.equal(ghostWarpIntent('how do I warp to burn tower', lms), null);
  assert.equal(ghostWarpIntent('warp to burn tower and buy a house', lms), null);
  assert.equal(ghostWarpIntent('warp to 0,0', lms), null);
  assert.equal(ghostConciergeIntent('warp me to the fishing dock')?.id, 'fishing');
  assert.equal(ghostConciergeIntent('teleport to the airport')?.id, 'airport');
  for (const id of WARP_TRAVEL_IDS) { const a = ghostConciergeAction(id); assert.ok(a, id); assert.ok(/^⟡ Warp to /.test(warpLabel(a.label)), a.label); }
  assert.equal(isWarpTravelAction('estates'), false); assert.equal(isWarpTravelAction('chicken-buy'), false); assert.equal(isWarpTravelAction('golf'), false);
});

test('runtime wiring: kill switch, test-hook gate, no new lights, warm compile, offline shell', () => {
  const rt = readFileSync(new URL('./ghost-warp.mjs', import.meta.url), 'utf8');
  assert.match(rt, /Q\.get\('ghostwarp'\) !== '0'/);
  assert.match(rt, /ghostwarptest'\) === '1' \|\| Q\.get\('debug'\) === '1'/);
  assert.match(rt, /if \(TEST\) api\.test =/);
  assert.doesNotMatch(rt, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient)Light/);
  assert.doesNotMatch(rt, /ShaderMaterial|onBeforeCompile/);
  assert.match(rt, /compileAsync\(W\.grp, C, city\.S\)/);
  assert.doesNotMatch(rt, /fetch\(|\/api\//, 'warp never touches the economy or server');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'js\/ghost-warp\.mjs'/); assert.match(sw, /'js\/ghost-warp-core\.mjs'/);
  const g = readFileSync(new URL('./city-ghost.mjs', import.meta.url), 'utf8');
  assert.match(g, /if\(warp\?\.active\(\)\)\{ui\.setAvailable\(false\);return;\}/);
  assert.match(g, /id="ghWpWarp"/);
});

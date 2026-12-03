// node client/js/iss-interior-core.test.mjs  (in npm run test:orbital)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOLUMES, HATCH, SPAWN, CUPOLA_VIEW, BODY, FLOAT, projectFree, isFree, moduleAt, collideBody, floatState, stepFloat, look, lookDir,
  cameraFor, promptAt, propsState, stepProps, PROPS, combineInput, INTERIOR_ORIGIN } from './iss-interior-core.mjs';

const near = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`);
const run = (s, input, secs, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) s = stepFloat(s, input, dt); return s; };
const bodyFree = p => [0, -BODY.half, BODY.half].every(o => isFree([p[0], p[1] + o, p[2]], BODY.r - 1e-4));

// --- layout: spawn, hatch, cupola are inside; every module connects to the node through free space
assert.ok(bodyFree([SPAWN.x, SPAWN.y, SPAWN.z]), 'spawn fits');
assert.ok(bodyFree([CUPOLA_VIEW.x, CUPOLA_VIEW.y, CUPOLA_VIEW.z]), 'cupola view point fits');
assert.equal(moduleAt([0, 0, 0]).id, 'node'); assert.equal(moduleAt([0, 0, -8]).id, 'lab'); assert.equal(moduleAt([6, 0, 0]).id, 'quarters');
assert.equal(moduleAt([0, -2.6, 0]).id, 'cupola'); assert.equal(moduleAt([0, 0, 3]).id, 'tunnel');
for (const end of [[0, 0, -12.5], [8.5, 0, 0], [0, -2.3, 0], [0, 0, 4.6]]) {
  for (let k = 0; k <= 40; k++) { const p = end.map(x => x * k / 40); assert.ok(bodyFree(p), `straight path node→${end} blocked at ${p}`); }
}
assert.ok(!isFree([0, 0, -20], .3) && !isFree([3, 3, 3], .3) && !isFree([0, 2.5, -6], .3), 'outside the hull is not free');
assert.ok(INTERIOR_ORIGIN.y > 90000, 'interior parked far from the City and space zones');

// --- projection is the nearest free point; a body pushed into a wall slides back inside
const pr = projectFree([0, 3, -6], .3); near(pr.p[1], 1.85 - .3, 1e-9, 'lab ceiling'); near(pr.d, 3 - 1.55, 1e-9);
const c = collideBody([0, 1.7, -6]); assert.ok(c.hit && c.n[1] < -.9, 'ceiling pushes down'); assert.ok(bodyFree(c.p), 'pushed back into free space');

// --- floating: forward follows the camera, inertia carries on, damping slows, never leaves the hull
let s = floatState(SPAWN); s = run(s, { y: 1 }, 1);
assert.ok(s.v[2] < -1.2 && s.p[2] < SPAWN.z - .5, 'stick forward floats toward the node (-Z)');
const v1 = Math.hypot(...s.v); s = run(s, {}, .5); const v2 = Math.hypot(...s.v);
assert.ok(v2 < v1 && v2 > v1 * .5, 'gentle inertia: coasts and damps');
s = run(s, {}, 8); assert.ok(Math.hypot(...s.v) < .05, 'eventually drifts to a stop');
let up = run(floatState({ x: 0, y: 0, z: -6 }), { up: 1 }, 3); assert.ok(up.p[1] > 1.0 && bodyFree(up.p), 'up button floats to the ceiling and stops there');
let side = run(floatState({ x: 0, y: 0, z: -6, yaw: 0 }), { x: 1 }, 4); assert.ok(side.p[0] > 1.2 && bodyFree(side.p), 'strafe right to the wall');
assert.ok(Math.abs(side.roll) <= FLOAT.rollMax + 1e-9, 'roll stays bounded');
side = run(side, {}, 6); assert.ok(Math.abs(side.roll) < .02, 'auto-righting roll');
// slide: pushing diagonally into the lab wall keeps moving along it
let sl = run(floatState({ x: 1.6, y: 0, z: -4, yaw: -.6 }), { y: 1 }, 2.5);
assert.ok(sl.p[2] < -5 && bodyFree(sl.p), 'slides along the wall instead of sticking');
// bump: fast into a wall loses inward speed (soft bounce), counts a bump
let b = floatState({ x: 0, y: 0, z: -6 }); b.v = [0, 0, -2.4]; b = { ...b, p: [0, 0, -13] }; b = run(b, {}, .6);
assert.ok(b.v[2] >= -1e-6 && b.bumps >= 1 && bodyFree(b.p), 'soft bump off the lab end cap');
// push-off: touching a wall and pushing away gives one shove
let po = floatState({ x: 0, y: 1.3, z: -6, pitch: 0 }); po = run(po, { up: 1 }, 1.2); assert.ok(po.contact > 0, 'touching the ceiling');
po = run(po, { up: -1 }, .1); assert.ok(po.pushes >= 1 && po.v[1] < -1, 'push-off handrail shove');
// long frames are sub-stepped: no tunnelling through a wall on a 0.1 s hitch
let fast = floatState({ x: 0, y: 0, z: -6 }); fast.v = [0, 9, 0]; fast = stepFloat(fast, {}, .1); assert.ok(bodyFree(fast.p), 'no tunnelling');
// look clamps pitch and wraps yaw
const lk = look(floatState(), 7, 5); assert.ok(lk.pitch <= 1.45 && Math.abs(lk.yaw) <= Math.PI);
near(lookDir(0, 0)[2], -1); near(lookDir(Math.PI / 2, 0)[0], 1);

// --- tour: node → lab end → back → quarters → cupola → hatch, all by inputs (pathing with yaw)
const go = (st, target, secs = 14) => {
  for (let t = 0; t < secs; t += 1 / 30) {
    const d = target.map((x, i) => x - st.p[i]), l = Math.hypot(...d); if (l < .35) return st;
    const yaw = Math.atan2(d[0], -d[2]), pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
    st = stepFloat({ ...st, yaw, pitch }, { y: Math.min(1, l) }, 1 / 30);
    assert.ok(bodyFree(st.p), 'tour stays inside');
  }
  return st;
};
let tour = floatState(SPAWN);
for (const wp of [[0, 0, 0], [0, 0, -12], [0, 0, 0], [8.5, 0, 0], [0, 0, 0], [0, -2.3, 0]]) { tour = go(tour, wp); assert.ok(Math.hypot(...wp.map((x, i) => x - tour.p[i])) < .6, `reached ${wp} (at ${tour.p.map(x => x.toFixed(2))})`); }
assert.equal(promptAt(tour.p)?.id, 'earth', 'cupola offers Look at Earth');
tour = go(tour, [0, 0, 0]); tour = go(tour, [0, 0, 4.6]);
assert.equal(promptAt(tour.p)?.id, 'exit', 'hatch offers exit');
assert.equal(promptAt([0, 0, -6]), null, 'no prompt mid-lab');
near(Math.hypot(HATCH.x - 0, HATCH.y, HATCH.z - 4.6), .8, 1e-9);

// --- camera never leaves the free space and pulls in near walls
const cam = cameraFor(floatState({ x: 0, y: 0, z: -6, yaw: 0 })); assert.ok(isFree(cam.pos, .15), 'cam inside'); assert.ok(cam.dist > 1.8, 'room for a 3rd-person cam down the lab');
const camT = cameraFor(floatState({ x: 0, y: 0, z: -6, yaw: Math.PI / 2 })); assert.ok(isFree(camT.pos, .15) && camT.dist < 2.0, 'looking across the tube pulls the cam in');
const camC = cameraFor(floatState({ x: 0, y: 0, z: 3.5, yaw: 0, pitch: -1.2 })); assert.ok(isFree(camC.pos, .15), 'cam in the tunnel stays inside');
for (let i = 0; i < 400; i++) { const p = [Math.sin(i) * 1.5, Math.cos(i * 1.3) * 1.2, -Math.abs(Math.sin(i * .7)) * 12]; const q = collideBody(p).p; const cc = cameraFor({ p: q, yaw: i * .37, pitch: Math.sin(i) * 1.3 }); assert.ok(isFree(cc.pos, .15 - 1e-6), 'random cams inside'); }

// --- loose objects drift, get shoved by the player, never leave the hull
const props = propsState(PROPS);
for (const o of props) assert.ok(isFree(o.p, o.r), 'props start inside');
const pl = floatState({ x: .6, y: .9, z: 1 }); pl.v = [0, 0, -1.5];
let me = pl; for (let i = 0; i < 90; i++) { me = stepFloat(me, { y: 0 }, 1 / 30); stepProps(props, me, 1 / 30); }
assert.ok(props[0].hits > 0 && Math.hypot(...props[0].v) > .2, 'bumped object drifts away');
for (let i = 0; i < 900; i++) stepProps(props, null, 1 / 30);
for (const o of props) assert.ok(isFree(o.p, o.r - 1e-6), 'props stay inside');

// --- input mapping: WASD / Space+Ctrl / Q,E / stick / buttons
const ci = combineInput({ keys: new Set(['KeyW', 'KeyD', 'Space', 'ShiftLeft']) }); assert.deepEqual([ci.x, ci.y, ci.up, ci.boost], [1, 1, 1, true]);
assert.equal(combineInput({ keys: new Set(['ControlLeft']) }).up, -1); assert.equal(combineInput({ keys: new Set(['KeyQ']) }).up, -1);
assert.equal(combineInput({ stick: [.5, -.4], upHeld: 0, downHeld: 1 }).up, -1); assert.equal(combineInput({ stick: [.5, -.4] }).x, .5);

// --- wiring: lazy load, kill switch, no lights, warm-up, lane slot, gated hooks, sw precache
const space = readFileSync(new URL('./city-space.mjs', import.meta.url), 'utf8');
const ui = readFileSync(new URL('./iss-interior.mjs', import.meta.url), 'utf8');
assert.match(space, /import\('\.\/iss-interior\.mjs'\)/, 'interior is loaded lazily on first entry');
assert.doesNotMatch(space, /^import .*iss-interior\.mjs/m, 'no static import of the interior');
assert.match(space, /Q\.get\('iss'\) !== '0'/, '?iss=0 kill switch');
assert.match(space, /Q\.get\('isstest'\) === '1' \|\| Q\.get\('debug'\) === '1'/, 'test hooks gated');
assert.doesNotMatch(ui, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/, 'no lights inside');
assert.match(ui, /compileAsync/, 'interior programs are warmed');
assert.match(ui, /pickLaneSlot/, 'prompt chip placed through the notify lane slot picker');
assert.match(ui, /buildPlayerWalker/, 'the player model is mounted with the walker API');
assert.match(ui, /layers/, 'interior renders on its own camera layer');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
assert.match(sw, /'js\/iss-interior\.mjs'/); assert.match(sw, /'js\/iss-interior-core\.mjs'/);
console.log('iss-interior-core: ok');

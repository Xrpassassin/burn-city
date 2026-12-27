import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BODIES, BOUNDS, EARTH, SPAWN, SPACE_SPEED, SPACE_ORIGIN, ENTRY_ALTITUDE, advanceSpaceFlight, approachPoint, boundsPull, bodyCenter,
  chaseFov, destinations, edgeMarker, formatRange, headingTo, issSpacePosition, markerPoint, nearestPrompt, spaceDirection,
  spaceState, streakAmount, surfaceDistance, toLocal, toWorld
} from './space-roam-core.mjs';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
const body = id => BODIES.find(b => b.id === id);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// --- layout: every body sits inside the soft bounds, the spawn is clear of every prompt and above Earth
for (const b of BODIES) {
  if (b.id === 'earth') continue;
  const c = bodyCenter(b, 0);
  assert.ok(dist(c, BOUNDS) + b.radius < BOUNDS.soft, `${b.id} inside soft bounds`);
}
assert.equal(boundsPull(SPAWN), 0);
assert.equal(nearestPrompt(SPAWN, 0), null, 'nothing prompts at the entry point');
assert.ok(surfaceDistance(body('earth'), SPAWN) > body('earth').prompt, 'spawn is above the return corridor');
assert.ok(ENTRY_ALTITUDE < 1250, 'the City flight ceiling is reachable');
assert.ok(SPACE_ORIGIN.y + EARTH.y - EARTH.radius > 4000, 'space zone never overlaps the City (far plane 4000)');
assert.deepEqual(toLocal(toWorld({ x: 1, y: 2, z: 3 })), { x: 1, y: 2, z: 3 });

// --- direction / heading round trip
for (const [yaw, pitch] of [[0, 0], [1.2, .3], [-2.5, -.8], [3, 1]]) {
  const h = headingTo(spaceDirection(yaw, pitch));
  near(Math.atan2(Math.sin(h.yaw - yaw), Math.cos(h.yaw - yaw)), 0, 1e-9); near(h.pitch, pitch, 1e-9);
}

// --- proximity prompts
const planet = body('memes-planet');
const atPlanet = { x: planet.x, y: planet.y, z: planet.z + planet.radius + 300 };
assert.deepEqual(
  (({ id, action, label }) => ({ id, action, label }))(nearestPrompt(atPlanet, 0)),
  { id: 'memes-planet', action: 'land', label: 'Land on Meme Planet' });
assert.equal(nearestPrompt({ ...atPlanet, z: planet.z + planet.radius + planet.prompt + 5 }, 0), null, 'out of range = no prompt');
for (const t of [0, 90, 200]) {
  const iss = issSpacePosition(t).pos;
  const p = nearestPrompt({ x: iss.x + 120, y: iss.y, z: iss.z }, t);
  assert.equal(p.id, 'iss'); assert.equal(p.action, 'dock'); assert.equal(p.label, 'Dock at ISS');
}
const earthTop = { x: 0, y: EARTH.y + EARTH.radius + 400, z: 0 };
assert.equal(nearestPrompt(earthTop, 0).action, 'return');
assert.equal(nearestPrompt(earthTop, 0).label, 'Return to BURN City');
const moon = body('moon');
const atMoon = { x: moon.x, y: moon.y + moon.radius + 200, z: moon.z };
assert.equal(nearestPrompt(atMoon, 0).action, 'scan', 'the Moon only scans');
const belt = body('belt');
const inBelt = { x: belt.x + belt.radius, y: belt.y, z: belt.z };
assert.equal(surfaceDistance(belt, inBelt), 0);
assert.equal(nearestPrompt(inBelt, 0).id, 'belt');
assert.equal(surfaceDistance(belt, { x: belt.x, y: belt.y, z: belt.z }), belt.radius - belt.width / 2, 'belt centre is a hole');
// an actionable body beats a closer scan-only one
const mixed = [{ ...belt, id: 'b2', x: 0, y: 0, z: 0, radius: 100, width: 50, prompt: 500 },
  { ...planet, id: 'p2', x: 300, y: 0, z: 0, radius: 50, prompt: 400 }];
assert.equal(nearestPrompt({ x: 100, y: 0, z: 0 }, 0, mixed).id, 'p2');
// markers: earth points at BURN City, belt at its nearest edge
assert.deepEqual(markerPoint(body('earth'), SPAWN), { x: 0, y: EARTH.y + EARTH.radius, z: 0 });
const bm = markerPoint(belt, { x: belt.x, y: 0, z: belt.z + 5000 });
near(bm.z, belt.z + belt.radius, 1e-6);
const ds = destinations(SPAWN, 0);
assert.equal(ds.length, BODIES.length);
for (let i = 1; i < ds.length; i++) assert.ok(ds[i - 1].distance <= ds[i].distance);

// --- flight: throttle, boost, brake
let f = spaceState(SPAWN, 0);
for (let i = 0; i < 200; i++) f = advanceSpaceFlight(f, 1 / 30, { throttle: 1 });
near(f.speed, SPACE_SPEED.cruise, 5);
assert.ok(f.z < SPAWN.z - 1000, 'yaw 0 flies toward -z');
for (let i = 0; i < 200; i++) f = advanceSpaceFlight(f, 1 / 30, { throttle: 1, boost: true });
assert.ok(f.speed > SPACE_SPEED.cruise * 1.8);
for (let i = 0; i < 60; i++) f = advanceSpaceFlight(f, 1 / 30, { throttle: 1, brake: true });
assert.ok(f.speed < 10, 'brake stops');
assert.equal(advanceSpaceFlight(f, NaN, {}), f);
assert.equal(advanceSpaceFlight(f, 0, {}), f);
// steering: right stick turns right, pitch is clamped
let g = spaceState(SPAWN, 0, 0, 200);
for (let i = 0; i < 30; i++) g = advanceSpaceFlight(g, 1 / 30, { x: 1, throttle: .6 });
assert.ok(g.yaw > .9 && g.roll > .2);
for (let i = 0; i < 300; i++) g = advanceSpaceFlight(g, 1 / 30, { y: 1, throttle: .6 });
assert.ok(g.pitch <= 1.35 + 1e-9);
// a long frame is capped
const one = advanceSpaceFlight(spaceState(SPAWN, 0, 0, 300), 5, { throttle: 1 });
assert.ok(dist(one, SPAWN) < 300 * .05 + 1);

// --- soft bounds: flying straight out turns back, never past the hard edge, no hard stop
let out = spaceState({ x: BOUNDS.x, y: BOUNDS.y, z: BOUNDS.z + BOUNDS.soft - 50 }, Math.PI, 0, SPACE_SPEED.boost);  // yaw PI = +z, away from centre
let maxR = 0, turned = false;
for (let i = 0; i < 30 * 60; i++) {
  out = advanceSpaceFlight(out, 1 / 30, { throttle: 1, boost: true });
  const r = dist(out, BOUNDS); maxR = Math.max(maxR, r); turned ||= out.turning;
}
assert.ok(turned, 'turning flag set past the soft edge');
assert.ok(maxR < BOUNDS.hard, `stayed inside the hard edge (${Math.round(maxR)})`);
assert.ok(dist(out, BOUNDS) < BOUNDS.soft + 200, 'came back toward the zone');
assert.ok(out.speed > SPACE_SPEED.cruise, 'bounds never stop the ship');
assert.equal(boundsPull({ x: BOUNDS.x + BOUNDS.hard + 10, y: BOUNDS.y, z: BOUNDS.z }), 1);

// --- planets are solid: diving at Earth / the Meme Planet slides along the surface
let dive = spaceState({ x: 0, y: EARTH.y + EARTH.radius + 400, z: 0 }, 0, -1.3, 500);
for (let i = 0; i < 300; i++) dive = advanceSpaceFlight(dive, 1 / 30, { throttle: 1 });
assert.ok(dist(dive, EARTH) >= EARTH.radius + body('earth').margin - 1e-6);
let ram = spaceState({ x: planet.x, y: planet.y, z: planet.z + 900 }, 0, 0, 500);
let bumped = false;
for (let i = 0; i < 200; i++) { ram = advanceSpaceFlight(ram, 1 / 30, { throttle: 1 }); bumped ||= ram.bumped; }
assert.ok(bumped);
assert.ok(dist(ram, planet) >= planet.radius + planet.margin - 1e-6);

// --- scripted approach stops short of the surface
const from = { x: planet.x + 3000, y: planet.y, z: planet.z };
const end = approachPoint(from, planet, planet.radius, 90, 1);
near(dist(end, planet), planet.radius + 90, 1e-6);
assert.deepEqual(approachPoint(from, planet, planet.radius, 90, 0), from);

// --- HUD helpers
assert.deepEqual(edgeMarker(.2, -.3, false), { on: true, x: .2, y: -.3, angle: 0 });
const e1 = edgeMarker(3, 0, false); assert.equal(e1.on, false); near(e1.x, .9); near(e1.angle, 0);
const e2 = edgeMarker(.1, .2, true); assert.equal(e2.on, false); assert.ok(e2.x < 0 && e2.y < 0, 'behind flips to the opposite edge');
const e3 = edgeMarker(0, 0, true); assert.equal(e3.on, false); near(e3.y, -.84);
assert.equal(formatRange(432), '430 m'); assert.equal(formatRange(4210), '4.2 km'); assert.equal(formatRange(12600), '13 km'); assert.equal(formatRange(NaN), '');
assert.equal(streakAmount(100), 0); assert.equal(streakAmount(SPACE_SPEED.boost), 1);
assert.ok(chaseFov(SPACE_SPEED.boost) > chaseFov(0)); near(chaseFov(0), 58);

// --- wiring: lazy load, kill switches, no lights, notify-lane slot, test hooks gated
const space = readFileSync(new URL('./city-space.mjs', import.meta.url), 'utf8');
const roam = readFileSync(new URL('./space-roam.mjs', import.meta.url), 'utf8');
assert.match(space, /import\('\.\/space-roam\.mjs'\)/, 'space scene is loaded lazily');
assert.doesNotMatch(space, /^import .*space-roam\.mjs/m, 'no static import of the space scene');
assert.match(space, /roam=0|'roam'\) !== '0'|get\('roam'\)/, '?roam=0 kill switch');
assert.doesNotMatch(roam, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/, 'no lights in space');
assert.match(roam, /compileAsync/, 'space programs are warmed');
assert.match(roam, /placePromptSlot/, 'prompt placed through space-prompt-place.mjs'); assert.match(readFileSync(new URL('./space-prompt-place.mjs', import.meta.url), 'utf8'), /pickLaneSlot\(/, '… which uses the notify lane slot picker');
assert.match(space, /Q\.get\('spacetest'\) === '1' \|\| Q\.get\('debug'\) === '1'\) SP\.roam/, 'test hooks gated');
assert.match(roam, /layers/, 'space renders on its own camera layer');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
assert.match(sw, /'js\/space-roam\.mjs'/); assert.match(sw, /'js\/space-roam-core\.mjs'/);
console.log('space-roam-core: ok');

// node client/js/burn-station-core.test.mjs (in npm run test:orbital)
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { STATION_BODY, STATION_SPACE, STATION_CREW, STATION_CONTEXT, STATION_CROWD, LIFTS, DECKS, SPAWN, SHIP_BLOCK, SHIP_EXIT, PLAYER_R, INTERIOR_ORIGIN, STATION_LAYER,
  createNav, moveBody, nearestFit, reachable, liftAt, liftStand, rideTarget, doorOpenTarget, promptAt, areaAt, walkState, stepWalk, look, cameraFor,
  routeAt, npcAt, nearestIds, dockPoint, headingOf, expandRoute, clearLine, routeAtPaused } from './burn-station-core.mjs';
import { BODIES, SPAWN as SPACE_SPAWN, BOUNDS, nearestPrompt, surfaceDistance } from './space-roam-core.mjs';
import { INTERIOR_ORIGIN as ISS_ORIGIN } from './iss-interior-core.mjs';
import { SITES } from '../space/pilot-sortie.mjs';
import { ZONES } from '../space/space-combat-core.mjs';

const root = new URL('../', import.meta.url);
const nav = createNav(JSON.parse(readFileSync(new URL('assets/space/burn-station/burn-station-nav.json', root))));
const near = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} != ${b}`);

// --- space placement: inside the soft bounds, clear of the spawn prompt, the ISS, frontier stations and pirate zones
const body = BODIES.find(b => b.id === 'burn-station');
assert.ok(body, 'Burn Station is a space body (prompt + marker + collision)');
assert.equal(body.action, 'dock-station');
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
assert.ok(d3(STATION_SPACE, BOUNDS) + STATION_BODY.radius < BOUNDS.soft);
assert.equal(nearestPrompt(SPACE_SPAWN, 0), null, 'nothing prompts at the space entry point');
assert.ok(surfaceDistance(body, SPACE_SPAWN) > body.prompt + 300, 'spawn well outside the docking prompt');
for (const s of SITES) assert.ok(d3(s, STATION_SPACE) > STATION_BODY.prompt + s.range + 200, `clear of frontier site ${s.id}`);
for (const z of ZONES) assert.ok(d3(z, STATION_SPACE) > z.radius + STATION_BODY.radius, `outside pirate zone ${z.id}`);
const iss = BODIES.find(b => b.id === 'iss');
assert.ok(Math.hypot(STATION_SPACE.x - 700, STATION_SPACE.z + 1500) > 420 + 260 + STATION_BODY.prompt, 'docking prompts never overlap the ISS loop');
// docking point sits off the hull, inside the prompt radius
for (const from of [{ x: STATION_SPACE.x + 400, y: STATION_SPACE.y + 30, z: STATION_SPACE.z }, { x: STATION_SPACE.x, y: STATION_SPACE.y - 300, z: STATION_SPACE.z + 300 }]) {
  const p = dockPoint(from), r = d3(p, STATION_SPACE);
  assert.ok(r >= STATION_BODY.radius + 40 && r <= STATION_BODY.radius + STATION_BODY.prompt, 'dock point off the hull ' + r);
}
// interior worlds never overlap each other or the space zone
assert.ok(Math.abs(INTERIOR_ORIGIN.y - ISS_ORIGIN.y) > 8000);
assert.notEqual(STATION_LAYER, 10); assert.ok(STATION_LAYER > 9 && STATION_LAYER < 32);

// --- baked grid: every deck has floor, the spawn fits, lifts line up on one shaft
assert.deepEqual([...nav.levels.keys()], [0, 1, 2]);
for (const L of nav.levels.values()) assert.ok(L.cells > 5000, 'deck ' + L.level + ' has floor');
near(nav.floorY(1) - nav.floorY(0), 2 * nav.storey, 1e-3, 'hangar is two storeys below the commons');
near(nav.floorY(2) - nav.floorY(1), nav.storey, 1e-3, 'command deck one storey up');
assert.ok(nav.fits(SPAWN.level, SPAWN.x, SPAWN.z), 'spawn fits');
const south = LIFTS[0].doors.map(id => nav.doors.get(id)), north = LIFTS[1].doors.map(id => nav.doors.get(id));
for (const shaft of [south, north]) for (const d of shaft) { near(d.x, shaft[0].x, .01, 'shaft x'); near(d.z, shaft[0].z, .01, 'shaft z'); }
assert.deepEqual(south.map(d => d.level), [0, 1, 2]); assert.deepEqual(north.map(d => d.level), [1, 2]);

// --- connectivity: everything you need on a deck is reachable on foot from where you arrive
const reach = [0, 1, 2].map(() => []);
const lvl = l => reach[l];
for (const d of [...south, ...north]) {
  const s = liftStand(d); assert.ok(nav.fits(d.level, s.x, s.z), 'lift stand fits ' + d.id);
  const t = rideTarget(nav, d.id); assert.ok(t && nav.fits(t.level, t.x, t.z), 'ride target ' + d.id);
}
const R0 = reachable(nav, 0, SPAWN.x, SPAWN.z), Rs1 = reachable(nav, 1, liftStand(south[1]).x, liftStand(south[1]).z), Rn1 = reachable(nav, 1, liftStand(north[0]).x, liftStand(north[0]).z);
const R2 = reachable(nav, 2, liftStand(south[2]).x, liftStand(south[2]).z);
assert.ok(R0.has2(liftStand(south[0]).x, liftStand(south[0]).z), 'hangar: ship -> south lift on foot');
assert.ok(R2.has2(liftStand(north[1]).x, liftStand(north[1]).z), 'command deck: south lift <-> north lift on foot');
assert.ok(!Rs1.has2(liftStand(north[0]).x, liftStand(north[0]).z), 'commons: cantina and concourse are separate rooms (joined via the command deck)');
const regionOf = (l, x, z) => l === 0 ? R0 : l === 2 ? R2 : (Rs1.has2(x, z) ? Rs1 : Rn1);
const sample = (l, x0, z0, x1, z1, r) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .1); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (!nav.fits(l, x, z, r)) return [x, z]; } return null; };
for (const c of [...STATION_CREW, ...STATION_CROWD]) {
  const tag = c.id || c.model + '@' + c.level;
  if (c.post) {
    assert.ok(nav.fits(c.level, c.post.x, c.post.z, .3), tag + ' post fits');
    const R = regionOf(c.level, c.post.x, c.post.z), ok = [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6], [.9, .9], [-.9, -.9], [.9, -.9], [-.9, .9]].some(([dx, dz]) => R.has2(c.post.x + dx, c.post.z + dz));
    assert.ok(ok, tag + ' can be walked up to');
  } else {
    for (const p of c.route) assert.ok(nav.fits(c.level, p[0], p[1], .3), `${tag} waypoint ${p} fits`);
    const path = expandRoute(nav, c.level, c.route);
    for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length]; const bad = sample(c.level, a[0], a[1], b[0], b[1], .3); assert.equal(bad, null, `${tag} expanded leg ${i} blocked at ${bad}`); }
    for (let t = 0; t < 300; t += 1.7) { const q = npcAt({ ...c, path }, t); assert.ok(nav.fits(c.level, q.x, q.z, .29), `${tag} at t=${t}`); }
  }
}
// crew members with Space War sheets are where the story says
assert.deepEqual(STATION_CREW.filter(c => c.act === 'tavern').map(c => c.level), [1, 1], 'recruiters in the cantina');
assert.ok(STATION_CREW.filter(c => c.act === 'tavern').every(c => Rs1.has2(c.post.x, c.post.z) || nav.fits(1, c.post.x, c.post.z)), 'recruiters stand in the cantina');
assert.equal(STATION_CREW.find(c => c.act === 'hangar').level, 0);
assert.equal(STATION_CREW.find(c => c.act === 'squad').level, 2);
assert.equal(new Set(STATION_CREW.map(c => c.id)).size, STATION_CREW.length);
assert.ok(STATION_CREW.every(c => /^bst-[a-z-]+$/.test(c.id) && c.name && c.personality && c.role && c.personality.length < 220));
for (const r of ['bartender', 'recruiter', 'dock chief', 'engineer', 'traveller', 'commander', 'pilot']) assert.ok(STATION_CREW.some(c => c.role === r), 'crew has a ' + r);
for (const w of ['Rust Corsairs', 'Veil Raiders', 'Iron Syndicate', 'Fighter', 'Interceptor', 'Gunship', 'Support', '40 credits', 'Tavern']) assert.ok(STATION_CONTEXT.includes(w), 'station context knows ' + w);
{ const W = await import('../space/space-combat-core.mjs'); assert.equal(W.TROOPS.recruit.cost, 40, 'recruit cost in the persona matches the game'); }

// --- collision: walking never passes through a wall, slides, never tunnels on a long frame
{
  let st = walkState({ level: 0, x: -7, z: 0, yaw: Math.PI / 2 });   // facing +x (east wall)
  for (let i = 0; i < 600; i++) st = stepWalk(nav, st, { y: 1, run: true }, 1 / 30);
  assert.ok(nav.fits(0, st.x, st.z), 'still inside after running into the east wall');
  assert.ok(st.x < 4 * 3.5, 'stopped at the wall ' + st.x); assert.ok(st.bumps > 0);
  // diagonal into a wall slides along it
  let s2 = walkState({ level: 0, x: 5, z: 0, yaw: Math.PI / 2 - .5 }); const z0 = s2.z;
  for (let i = 0; i < 400; i++) s2 = stepWalk(nav, s2, { y: 1 }, 1 / 30);
  assert.ok(Math.abs(s2.z - z0) > 2, 'slides along the wall');
  // a 0.5 s frame at run speed must not skip the 1-cell door leaves / walls
  const big = moveBody(nav, 1, liftStand(south[1]).x, liftStand(south[1]).z, 0, 6);
  assert.ok(big.z < south[1].z, 'cannot walk through closed lift doors');
  // the parked ship blocks its pad
  assert.ok(!nav.walk(0, SHIP_BLOCK.x, SHIP_BLOCK.z));
  const toShip = moveBody(nav, 0, -7, 0, 0, -20); assert.ok(toShip.z > SHIP_BLOCK.z + SHIP_BLOCK.rz - 1, 'walking into the ship stops at its hull');
  // random walk soak: 3 decks, never outside
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const l of [0, 1, 2]) {
    const s = l === 0 ? SPAWN : rideTarget(nav, l === 1 ? 's1' : 's2'); let w = walkState({ ...s, level: l });
    for (let i = 0; i < 1500; i++) { if (i % 40 === 0) w = look(w, (rnd() - .5) * 3, 0); w = stepWalk(nav, w, { x: rnd() - .5, y: 1, run: rnd() > .5 }, rnd() * .12); assert.ok(nav.fits(l, w.x, w.z, PLAYER_R - .01), `deck ${l} soak step ${i}`); }
  }
}
// --- nearestFit pulls an arrival out of a wall
{ const p = nearestFit(nav, 1, south[1].x, south[1].z + .2); assert.ok(p && nav.fits(1, p.x, p.z)); }

// --- lifts: zone, stops, ride target faces into the room
{
  const s = liftStand(south[1]), L = liftAt(nav, 1, s.x, s.z);
  assert.equal(L.lift, 'south'); assert.deepEqual(L.stops.map(x => x.level), [0, 2]);
  assert.equal(liftAt(nav, 1, s.x, s.z - 4), null, 'away from the door: no lift');
  const n2 = liftAt(nav, 2, liftStand(north[1]).x, liftStand(north[1]).z); assert.deepEqual(n2.stops.map(x => x.door), ['n1']);
  const t = rideTarget(nav, 's0'); assert.equal(t.level, 0); near(t.yaw, 0, 1e-9, 'south lift arrival faces -z');
  const t2 = rideTarget(nav, 'n1'); near(Math.abs(t2.yaw), Math.PI, 1e-9, 'north lift arrival faces +z');
  assert.equal(doorOpenTarget(south[1], { level: 1, ...s }), 1); assert.equal(doorOpenTarget(south[1], { level: 2, ...s }), 0);
  assert.equal(doorOpenTarget(south[1], { level: 1, x: s.x, z: s.z - 6 }), 0);
  assert.equal(doorOpenTarget(south[1], null, { from: 's1', to: 's2', phase: 'open' }), 1);
}
// --- prompts: lift beats crew beats ship
{
  const crew = STATION_CREW.map((c, i) => ({ ...c, ...npcAt(c, 0, i) }));
  const s = liftStand(south[1]); assert.equal(promptAt(nav, { level: 1, ...s }, crew).id, 'lift');
  const nyx = crew.find(c => c.id === 'bst-recruiter-nyx'), p = promptAt(nav, { level: 1, x: nyx.x + 1, z: nyx.z }, crew);
  assert.equal(p.id, 'crew'); assert.equal(p.act, 'tavern'); assert.equal(p.label, 'Hire pilots');
  const qm = crew.find(c => c.act === 'hangar'); assert.equal(promptAt(nav, { level: 0, x: qm.x + 1, z: qm.z }, crew).act, 'hangar');
  assert.equal(promptAt(nav, { level: 0, x: SHIP_EXIT.x, z: SHIP_EXIT.z }, crew).id, 'ship');
  assert.equal(promptAt(nav, { level: 1, x: nyx.x + 1, z: nyx.z }, crew.filter(c => c.level !== 1)), null, 'other decks never prompt');
  assert.equal(areaAt(1, nyx.x, nyx.z), 'Cantina'); assert.equal(areaAt(1, -15.8, 18), 'Concourse'); assert.equal(areaAt(2, 0, 0), 'Command deck');
}
// --- camera stays inside (walkable + under the ceiling) for 300 random poses
{
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const l = i % 3, base = l === 0 ? SPAWN : rideTarget(nav, l === 1 ? (i % 2 ? 's1' : 'n1') : 's2');
    let w = walkState({ ...base, level: l }); for (let k = 0; k < 60; k++) w = stepWalk(nav, look(w, (rnd() - .5) * .6, 0), { y: 1, x: rnd() - .5 }, .05);
    w = look(w, 0, (rnd() - .5) * 1.4);
    const c = cameraFor(nav, w);
    assert.ok(nav.walk(l, c.pos.x, c.pos.z), 'camera over walkable floor ' + i);
    assert.ok(c.pos.y < nav.floorY(l) + DECKS[l].ceil && c.pos.y > nav.floorY(l), 'camera under the ceiling ' + i);
  }
}
// --- routines: deterministic, pause at points, move between them at the set speed
{
  const r = [[0, 0], [4, 0]];
  const a = routeAt(r, 0, 1, 2), b = routeAt(r, 1, 1, 2), c = routeAt(r, 4, 1, 2), d = routeAt(r, 6.5, 1, 2);
  assert.deepEqual([a.x, a.moving], [0, false]); assert.deepEqual([b.x, b.moving], [0, false]);
  near(c.x, 2, 1e-9); assert.ok(c.moving); near(c.yaw, Math.PI / 2, 1e-9, 'walking +x faces +x');
  assert.deepEqual([d.x, d.moving], [4, false]);
  assert.deepEqual(routeAt(r, 100, 1, 2), routeAt(r, 100, 1, 2));
  near(headingOf(0, 1, 9), Math.PI, 1e-9); assert.equal(headingOf(0, 0, 9), 9);
  const ids = nearestIds([{ id: 'a', level: 0, x: 0, z: 0 }, { id: 'b', level: 0, x: 5, z: 0 }, { id: 'c', level: 1, x: 0, z: 0 }], { level: 0, x: 4, z: 0 }, 1);
  assert.deepEqual(ids, ['b']);
}

// --- wiring (source checks): kill switch, lazy import, no lights, compileAsync, gated hooks, sw precache, credits
const src = f => readFileSync(new URL(f, root), 'utf8');
const space = src('js/city-space.mjs'), rt = src('js/burn-station-interior.mjs'), ext = src('js/burn-station.mjs'), sw = src('sw.js'), credits = src('city-credits.html'), roamCore = src('js/space-roam-core.mjs');
assert.match(space, /station'\) !== '0'/, '?station=0 kill switch'); assert.match(roamCore, /station'\) !== '0'/, 'kill switch also drops the space body');
assert.match(space, /import\('\.\/burn-station-interior\.mjs'\)/, 'interior lazy-loaded on first entry');
assert.match(space, /import\('\.\/burn-station\.mjs'\)/, 'exterior lazy-loaded with open space');
assert.match(space, /stationtest'\) === '1'/, 'test hooks gated');
for (const s of [rt, ext]) { assert.doesNotMatch(s, /new THREE\.(Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light/, 'no new lights'); assert.match(s, /compileAsync/, 'programs warmed'); }
assert.match(rt, /pickLaneSlot/, 'chips go through the notify lane slot picker');
assert.match(rt, /__npcChatSources/, 'crew talk through the free NPC chat');
assert.match(rt, /openNpcChat/); assert.match(rt, /openFleet\?\.\(p\.act\)/); assert.match(space, /war\.fleet\.open\(tab\)/, 'recruiters / dock chief / commander reuse the Space War sheets');
assert.match(rt, /buildPlayerWalker/); assert.match(rt, /setWalkerBodyHidden/); assert.match(rt, /userData\?\.pl/, 'borrows the avatar lamp');
for (const f of ['burn-station-core.mjs', 'burn-station.mjs', 'burn-station-interior.mjs']) assert.ok(sw.includes("'js/" + f + "'"), 'sw precaches ' + f);
assert.ok(sw.includes("'assets/space/burn-station/burn-station-nav.json'"), 'sw precaches the deck grid (the GLBs are runtime-cached on first use)');
assert.match(credits, /re1monsen/); assert.match(credits, /LittleWhiteElk/); assert.match(credits, /0da4a24e7edd49159737675ffcc06228/); assert.match(credits, /56b0fae709724f3cb97eb8f3b5b04efc/);
// assets stay small
const kb = f => statSync(new URL('assets/space/burn-station/' + f, root)).size / 1024;
assert.ok(kb('burn-station.glb') < 2300 && kb('burn-station-lo.glb') < 700 && kb('burn-station-interior.glb') < 800 && kb('burn-station-nav.json') < 40, 'asset budget');
// the server knows every crew id (free NPC chat)
assert.match(src('../server/npc-world.mjs'), /STATION_CREW/);
console.log('burn-station-core: ok');

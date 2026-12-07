// Burn Station: the $BURN fleet base in open space (pure logic, no three.js / DOM; unit-tested in burn-station-core.test.mjs).
// Exterior: a dockable body in the space zone (space-roam-core.mjs SPACE_ORIGIN, zone-local metres).
// Interior: three decks walked with normal gravity, parked far away (INTERIOR_ORIGIN) like the ISS interior.
//   deck 0  Hangar deck      your ship on the pad, dock chief (Hangar sheet), engineer
//   deck 1  Commons          the Cantina (recruiters -> Tavern sheet, barkeep) + the Concourse (observation corridor)
//   deck 2  Command deck     commander (Squadron sheet), navigator, crew bunks + lounge
// The south lift joins all three decks, the north lift joins the Concourse and the Command deck.
// Walkable space is a baked grid per deck (assets/space/burn-station/burn-station-nav.json from
// scripts/burn-station/bake-interior.mjs: kit floor with nothing between knee and head height).

export const STATION_SPACE = Object.freeze({ x: -1150, y: 430, z: -950 });
export const STATION_SCALE = 440;                 // the baked model is 1 unit across its ring; metres
export const STATION_BODY = Object.freeze({ id: 'burn-station', name: 'Burn Station', kind: 'station', ...STATION_SPACE, radius: 175, prompt: 480, margin: 45,
  action: 'dock-station', label: 'Dock at Burn Station' });
export const DOCK = Object.freeze({ stop: 95, seconds: 4.5, orbit: 560, orbitUp: 150 });
export const INTERIOR_ORIGIN = Object.freeze({ x: 0, y: 132000, z: 0 });   // the ISS interior uses 120 km
export const STATION_LAYER = 11;                  // debug.js uses 1-7 and 9, the ISS interior 10
export const PLAYER_R = .34, WALK = 3.1, RUN = 5.4, EYE = 1.62;

export const DECKS = Object.freeze([
  Object.freeze({ id: 0, name: 'Hangar deck', short: 'Hangar', ceil: 9.3 }),
  Object.freeze({ id: 1, name: 'Commons', short: 'Commons', ceil: 3.55 }),
  Object.freeze({ id: 2, name: 'Command deck', short: 'Command', ceil: 3.55 }),
]);
// door ids match the bake (nav.doors): s0/s1/s2 south lift, n1/n2 north lift
export const LIFTS = Object.freeze([
  Object.freeze({ id: 'south', name: 'South lift', doors: Object.freeze(['s0', 's1', 's2']) }),
  Object.freeze({ id: 'north', name: 'North lift', doors: Object.freeze(['n1', 'n2']) }),
]);
export const LIFT_STAND = 1.55;                   // metres in front of a lift door (room side)
export const LIFT_ZONE = 2.3;

export const SPAWN = Object.freeze({ level: 0, x: -7, z: 0.4, yaw: Math.PI });   // stepped off the ship, facing the south lift (+z)
// the ship parked on the hangar pad blocks this ellipse (it is loaded at runtime, so it is not in the baked grid)
export const SHIP_BLOCK = Object.freeze({ level: 0, x: -7, z: -11.2, rx: 5.2, rz: 7.6 });
export const SHIP_EXIT = Object.freeze({ level: 0, x: -7, z: -2.2, r: 3.2 });

// Areas on each deck (for the caption): first match wins.
export const AREAS = Object.freeze([
  { level: 0, name: 'Hangar deck', box: [-40, -40, 40, 40] },
  { level: 1, name: 'Concourse', box: [-20, -15, -11.6, 30] },
  { level: 1, name: 'Concourse', box: [-20, -15, 2, 1.2] },
  { level: 1, name: 'Cantina', box: [-20, -15, 40, 40] },
  { level: 2, name: 'Command deck', box: [-40, -40, 40, 40] },
].map(Object.freeze));

// Crew: talkable NPCs (ids are seeded server-side in server/npc-world.mjs from this list, so free NPC chat knows them).
// model: a playable model id (walker.js buildPlayerWalker) or 'vat:<citizen id>' (the City's instanced citizens).
// act: what tapping the crew member's chip opens besides talk (Space War sheets).
// What every station NPC knows about Space War (real mechanics from client/space/space-combat-core.mjs, so free NPC chat
// never invents prices or rules). server/npc-chat.mjs adds it to the persona prompt for 'bst-' ids.
export const STATION_CONTEXT = 'You work aboard Burn Station, the $BURN fleet base in orbit above Burn City (an ISS and the Meme Planet are nearby). ' +
  'Space War facts you may mention: pirate factions are the Rust Corsairs (Iron Drift and the asteroid belt, the easiest), the Veil Raiders (the Veil, tougher) and the Iron Syndicate (the Moon blockade, deadliest). ' +
  'Ship classes: Fighter (CB1, Talon; Overdrive), Interceptor (Raptor; homing missiles), Gunship (Prospector, Warden; flak barrage), Support (Mender, Vanguard; repair pulse). ' +
  'Pilots hire wingmen at the Tavern (a recruit costs 40 credits) who train into Wingman, Scout, Gunner or Medic, then Veteran and Elite; the squadron grows by one seat every 3 levels up to 6; wages come due every 6 minutes of flight and unpaid crews fight worse; downed wingmen are wounded for 2 minutes and docking heals them. ' +
  'Hulls are bought at the Hangar with in-game credits only. The station has a hangar deck, the cantina and concourse, and the command deck, joined by lifts.';
// Crew: every named station NPC is talkable through the existing free NPC chat (ids seeded server-side in
// server/npc-world.mjs from this list). model: a playable model id (walker.js buildPlayerWalker).
// act: the Space War sheet a crew member also opens (recruiters -> Tavern, dock chief -> Hangar, commander -> Squadron).
export const STATION_CREW = Object.freeze([
  { id: 'bst-dock-chief', name: 'Dock Chief Ivo Rask', role: 'dock chief', level: 0, model: 'gas-mask-guy', act: 'hangar', actLabel: 'Hangar',
    personality: 'gruff, practical dock chief who runs the Burn Station hangar, sells hulls and knows every ship class by the sound of its engines',
    post: { x: -23.6, z: -8.6, yaw: -Math.PI / 2 } },
  { id: 'bst-engineer', name: 'Engineer Tamsin "Sparks" Rourke', role: 'engineer', level: 0, model: 'hover-mage',
    personality: 'cheerful hangar engineer who talks to engines, patches flak damage on Gunships and swears Support hulls are underrated',
    route: [[-15, -2], [-15, -16], [-7, -21.5], [1, -16], [1, -2]], speed: 1.1, pause: 3 },
  { id: 'bst-recruiter-nyx', name: 'Recruiter Nyx Calder', role: 'recruiter', level: 1, model: 'hover-mage', act: 'tavern', actLabel: 'Hire pilots',
    personality: 'smooth-talking fleet recruiter in the cantina who sizes up every pilot and always has a fresh recruit to sign',
    post: { x: -8.4, z: 7.9, yaw: .6 } },
  { id: 'bst-recruiter-bram', name: 'Recruiter Bram Okafor', role: 'recruiter', level: 1, model: 'gas-mask-guy', act: 'tavern', actLabel: 'Hire pilots',
    personality: 'veteran wingman turned recruiter; blunt and loyal, tells war stories about Rust Corsair ambushes in the belt and pays his recruits on time',
    post: { x: -2.5, z: 7, yaw: -.7 } },
  { id: 'bst-barkeep', name: 'Juno Vex', role: 'bartender', level: 1, model: 'hover-mage',
    personality: 'witty cantina barkeep who hears every pilot rumour, especially about Veil Raider sightings, and pours a mean ember fizz',
    post: { x: -5.2, z: 13, yaw: Math.PI } },
  { id: 'bst-ace', name: 'Ace pilot Dax Moreno', role: 'pilot', level: 1, model: 'gas-mask-guy',
    personality: 'cocky Interceptor ace pacing the concourse, proud of his homing-missile kills and itching to break the Iron Syndicate blockade',
    route: [[-17.5, 24.5], [-15.8, 17], [-15.8, -2.5], [-15.8, 17]], speed: 1.25, pause: 4 },
  { id: 'bst-traveller', name: 'Mira Solenne', role: 'traveller', level: 1, model: 'hover-mage',
    personality: 'wide-eyed traveller waiting on the concourse for a shuttle to the Meme Planet, nervous about pirates and full of questions',
    post: { x: -15, z: 25, yaw: Math.PI } },
  { id: 'bst-commander', name: 'Commander Sela Hart', role: 'commander', level: 2, model: 'hover-mage', act: 'squad', actLabel: 'Squadron',
    personality: 'calm, sharp fleet commander who plans patrols against the Rust Corsairs, Veil Raiders and Iron Syndicate and expects squadrons paid and drilled',
    post: { x: -8, z: 9, yaw: -1.2 } },
  { id: 'bst-navigator', name: 'Navigator Ori Lunde', role: 'navigator', level: 2, model: 'gas-mask-guy',
    personality: 'dreamy star-chart navigator on the command deck who names every asteroid and knows which lanes the pirates patrol',
    route: [[-16.5, 0], [-16.5, 13], [-8, 14], [-7.5, 6.5]], speed: .9, pause: 5 },
].map(c => Object.freeze({ ...c, post: c.post && Object.freeze(c.post), route: c.route && Object.freeze(c.route.map(p => Object.freeze(p))) })));

// Ambient crowd (not talkable): the City's citizens (instanced, one draw per citizen model) walking simple loops.
export const STATION_CROWD = Object.freeze([
  { level: 0, model: 'patrol-officer', route: [[-20, -24], [5, -24], [5, 6], [-20, 6]], speed: 1.2, pause: 2 },
  { level: 0, model: 'trekker', route: [[-21, 2], [-21, -12], [-13.4, -12]], speed: 1.0, pause: 6 },
  { level: 0, model: 'army-officer', post: { x: 8.8, z: -19.5, yaw: Math.PI / 2 } },
  { level: 0, model: 'inked-warrior', post: { x: -22.6, z: -21.4, yaw: 0 } },
  { level: 1, model: 'casual-w', post: { x: -10.64, z: 10.51, yaw: .9 } },
  { level: 1, model: 'exec-navy', post: { x: -1.72, z: 10.1, yaw: -2.2 } },
  { level: 1, model: 'athletic-black', route: [[-7.2, 15], [-8.77, 12.71], [-4.7, 5.96], [-1.95, 10.34]], speed: .95, pause: 5 },
  { level: 1, model: 'blonde-black', post: { x: -13.8, z: 24, yaw: -Math.PI / 2 } },
  { level: 2, model: 'army-officer', post: { x: -2.58, z: .5, yaw: -1.8 } },
  { level: 2, model: 'casual-m-b', route: [[-16, 6], [-16, 13], [-6, 15], [-5.74, 7.78]], speed: 1, pause: 4 },
].map(c => Object.freeze({ ...c, post: c.post && Object.freeze(c.post), route: c.route && Object.freeze(c.route.map(p => Object.freeze(p))) })));

// ---------- nav grid
function b64(s) {
  if (typeof atob === 'function') { const t = atob(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; }
  return new Uint8Array(Buffer.from(s, 'base64'));
}
export function createNav(json) {
  const levels = new Map(json.levels.map(l => [l.level, { ...l, data: b64(l.bits) }]));
  const doors = new Map((json.doors || []).map(d => [d.id, d]));
  const cellOk = (L, x, z) => {
    const i = Math.floor((x - L.x0) / L.cell), j = Math.floor((z - L.z0) / L.cell);
    if (i < 0 || j < 0 || i >= L.w || j >= L.h) return false;
    const k = j * L.w + i; return (L.data[k >> 3] >> (k & 7) & 1) === 1;
  };
  function walk(level, x, z) {
    const L = levels.get(level); if (!L || !cellOk(L, x, z)) return false;
    const b = SHIP_BLOCK; if (level === b.level && ((x - b.x) / b.rx) ** 2 + ((z - b.z) / b.rz) ** 2 < 1) return false;
    return true;
  }
  // a body of radius r fits at (x, z): centre + 8 rim points + 4 half-radius points
  function fits(level, x, z, r = PLAYER_R) {
    if (!walk(level, x, z)) return false;
    for (let a = 0; a < 8; a++) { const t = a / 8 * Math.PI * 2; if (!walk(level, x + Math.cos(t) * r, z + Math.sin(t) * r)) return false; }
    return true;
  }
  return { json, levels, doors, walk, fits, floorY: l => levels.get(l)?.floorY ?? 0, storey: json.storey };
}

// Move a body by (dx, dz) on a deck: sub-stepped (no tunnelling through 1-cell walls), sliding along walls.
export function moveBody(nav, level, x, z, dx, dz, r = PLAYER_R) {
  const L = nav.levels.get(level), step = Math.max(.02, (L?.cell || .17) * .45);
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step)), sx = dx / n, sz = dz / n;
  let hit = false;
  for (let i = 0; i < n; i++) {
    if (nav.fits(level, x + sx, z + sz, r)) { x += sx; z += sz; continue; }
    hit = true;
    if (Math.abs(sx) > 1e-6 && nav.fits(level, x + sx, z, r)) x += sx;
    else if (Math.abs(sz) > 1e-6 && nav.fits(level, x, z + sz, r)) z += sz;
  }
  return { x, z, hit };
}

// Nearest spot where a body fits (spiral search), for spawns / ride arrivals.
export function nearestFit(nav, level, x, z, r = PLAYER_R, max = 4) {
  if (nav.fits(level, x, z, r)) return { x, z };
  for (let rr = .1; rr <= max; rr += .1) {
    const n = Math.max(8, Math.round(rr * 30));
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; if (nav.fits(level, px, pz, r)) return { x: px, z: pz }; }
  }
  return null;
}

// Flood fill (4-connected cells where a body of radius r fits) from a point: Set of cell keys; used by tests + reachability.
export function reachable(nav, level, x, z, r = PLAYER_R) {
  const L = nav.levels.get(level), seen = new Set(), q = [];
  const ci = Math.floor((x - L.x0) / L.cell), cj = Math.floor((z - L.z0) / L.cell);
  const at = (i, j) => [L.x0 + (i + .5) * L.cell, L.z0 + (j + .5) * L.cell];
  const ok = (i, j) => { const [px, pz] = at(i, j); return nav.fits(level, px, pz, r); };
  if (!ok(ci, cj)) return seen;
  seen.add(cj * L.w + ci); q.push([ci, cj]);
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= L.w || jj >= L.h) continue;
      const k = jj * L.w + ii; if (seen.has(k) || !ok(ii, jj)) continue; seen.add(k); q.push([ii, jj]);
    }
  }
  seen.has2 = (px, pz) => seen.has(Math.floor((pz - L.z0) / L.cell) * L.w + Math.floor((px - L.x0) / L.cell));
  return seen;
}

// ---------- lifts
export function liftStand(door) { return { x: door.x, z: door.z + (door.face < 0 ? -LIFT_STAND : LIFT_STAND), yaw: door.face < 0 ? 0 : Math.PI }; }
// yaw convention: facing direction (sin(yaw), -cos(yaw)) like space-roam-core (yaw 0 = -z). Arriving out of a lift faces into the room.
export function liftAt(nav, level, x, z) {
  for (const lift of LIFTS) for (const id of lift.doors) {
    const d = nav.doors.get(id); if (!d || d.level !== level) continue;
    const s = liftStand(d); if (Math.hypot(x - s.x, z - s.z) > LIFT_ZONE) continue;
    if (d.face < 0 ? z > d.z - .2 : z < d.z + .2) continue;
    const stops = lift.doors.map(k => nav.doors.get(k)).filter(Boolean).map(o => ({ level: o.level, door: o.id, name: DECKS[o.level].name }));
    return { lift: lift.id, name: lift.name, door: id, level, stops: stops.filter(s2 => s2.level !== level) };
  }
  return null;
}
export const LIFT_ARRIVE = 4.4;   // step out of the lobby so the camera has the lobby behind you
export function rideTarget(nav, doorId) {
  const d = nav.doors.get(doorId); if (!d) return null;
  const s = liftStand(d), a = { x: d.x, z: d.z + (d.face < 0 ? -LIFT_ARRIVE : LIFT_ARRIVE) }, p = nearestFit(nav, d.level, a.x, a.z) || nearestFit(nav, d.level, s.x, s.z) || s;
  return { level: d.level, x: p.x, z: p.z, yaw: s.yaw };
}
// door leaves open (0..1) when the player is close to that door on its deck or riding it
export function doorOpenTarget(door, p, riding = null) {
  if (riding && (riding.from === door.id || riding.to === door.id)) return riding.phase === 'open' ? 1 : 0;
  if (!p || p.level !== door.level) return 0;
  const s = liftStand(door), d = Math.hypot(p.x - s.x, p.z - s.z);
  return d < 1.6 ? 1 : d < 2.6 ? (2.6 - d) : 0;
}

// ---------- Galaxy on Fire terminals (client/space/gof-ui.mjs) + datapad labels (client/js/datapad-core.mjs)
// term: which GoF terminal tab the point opens (null = label only). Positions sit next to walkable cells (core test checks).
export const STATION_POINTS = Object.freeze([
  { id: 'market', level: 1, x: -2.2, z: 11.8, kind: 'market', label: 'Market terminal', term: 'market' },
  { id: 'board', level: 2, x: -10.5, z: 5.6, kind: 'board', label: 'Mission board', term: 'missions' },
  { id: 'shipyard', level: 0, x: -20, z: -14, kind: 'shipyard', label: 'Shipyard terminal', term: 'ship' },
].map(Object.freeze));
// labels that only show on the datapad map
export const STATION_LABELS = Object.freeze([
  { id: 'hangar', level: 0, x: -7, z: -11.2, kind: 'hangar', label: 'Hangar pad · your ship' },
  { id: 'exit', level: 0, x: -7, z: -2.2, kind: 'exit', label: 'Exit · board ship' },
  { id: 'cantina', level: 1, x: -5, z: 8.5, kind: 'cantina', label: 'Cantina' },
  { id: 'lift-s0', level: 0, x: -6.97, z: 14.5, kind: 'lift', label: 'South lift' }, { id: 'lift-s1', level: 1, x: -6.97, z: 14.5, kind: 'lift', label: 'South lift' },
  { id: 'lift-s2', level: 2, x: -6.97, z: 14.5, kind: 'lift', label: 'South lift' }, { id: 'lift-n1', level: 1, x: -10.47, z: -4, kind: 'lift', label: 'North lift' },
  { id: 'lift-n2', level: 2, x: -10.47, z: -4, kind: 'lift', label: 'North lift' },
].map(Object.freeze));
// saga cast names (saga-core CAST) for crew datapad ids
const CREW_ALIAS = Object.freeze({ 'bst-commander': 'sela', 'bst-ace': 'dax' });
export function datapadArea() {
  const crewPts = STATION_CREW.map(c => { const p = c.post || { x: c.route[1]?.[0] ?? c.route[0][0], z: c.route[1]?.[1] ?? c.route[0][1] };
    return { id: 'crew:' + (CREW_ALIAS[c.id] || c.id), level: c.level, x: p.x, z: p.z, kind: 'crew', label: c.name.replace(/^(Dock Chief|Engineer|Recruiter|Ace pilot|Commander|Navigator) /, '') }; });
  return { id: 'burn-station', name: 'Burn Station',
    levels: [{ id: 0, name: 'Hangar', bounds: { x0: -28, z0: -31, x1: 14, z1: 19 } }, { id: 1, name: 'Commons', bounds: { x0: -20, z0: -14.5, x1: 4.5, z1: 28.5 } }, { id: 2, name: 'Command', bounds: { x0: -20, z0: -8.6, x1: -1, z1: 19.3 } }],
    points: [...STATION_POINTS, ...STATION_LABELS, ...crewPts],
    tour: [{ id: 'market', point: 'market', text: 'Find the market · Commons deck' },
      { id: 'board', point: 'board', text: 'Read the mission board · Command deck' },
      { id: 'sela', point: 'crew:sela', text: 'Meet Commander Sela Hart · Command', reach: false }] };
}

// ---------- areas / prompts
export function areaAt(level, x, z) {
  for (const a of AREAS) if (a.level === level && x >= a.box[0] && z >= a.box[1] && x <= a.box[2] && z <= a.box[3]) return a.name;
  return DECKS[level]?.name || 'Burn Station';
}
// one prompt at a time: lift > crew action > talk > leave via ship
export function promptAt(nav, p, crew = [], points = []) {
  const lift = liftAt(nav, p.level, p.x, p.z);
  if (lift) return { id: 'lift', label: lift.name, lift };
  for (const q of points) if (q.level === p.level && Math.hypot(q.x - p.x, q.z - p.z) < 2.2) return { id: 'point', point: q.id, term: q.term, label: q.label };
  let best = null, bd = 2.4;
  for (const c of crew) { if (c.level !== p.level) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
  if (best) return { id: 'crew', label: best.act ? best.actLabel : 'Talk to ' + best.name.split(' ').slice(-2).join(' '), crew: best.id, act: best.act || 'talk', talkLabel: 'Talk' };
  if (p.level === SHIP_EXIT.level && Math.hypot(p.x - SHIP_EXIT.x, p.z - SHIP_EXIT.z) < SHIP_EXIT.r) return { id: 'ship', label: 'Board ship · leave station' };
  return null;
}

// ---------- walking
export function walkState(s = SPAWN) { return { level: s.level, x: s.x, z: s.z, yaw: s.yaw ?? 0, pitch: -.18, vx: 0, vz: 0, speed: 0, bumps: 0, dist: 0 }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// input: { x: strafe -1..1, y: forward -1..1, run } relative to the camera yaw
export function stepWalk(nav, st, input, dt) {
  dt = clamp(dt, 0, .1);
  let ix = clamp(input.x || 0, -1, 1), iy = clamp(input.y || 0, -1, 1); const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; }
  const fx = Math.sin(st.yaw), fz = -Math.cos(st.yaw), rx = Math.cos(st.yaw), rz = Math.sin(st.yaw);
  const max = input.run ? RUN : WALK, tx = (fx * iy + rx * ix) * max, tz = (fz * iy + rz * ix) * max;
  const k = 1 - Math.exp(-dt * (l > .05 ? 9 : 12));
  let vx = st.vx + (tx - st.vx) * k, vz = st.vz + (tz - st.vz) * k;
  const m = moveBody(nav, st.level, st.x, st.z, vx * dt, vz * dt);
  const moved = Math.hypot(m.x - st.x, m.z - st.z);
  if (m.hit) { const sp = moved / Math.max(dt, 1e-6), v = Math.hypot(vx, vz); if (v > sp + .01) { const s2 = sp / (v || 1); vx *= s2; vz *= s2; } }
  return { ...st, x: m.x, z: m.z, vx, vz, speed: dt > 0 ? moved / dt : 0, bumps: st.bumps + (m.hit && l > .05 ? 1 : 0), dist: st.dist + moved };
}
export function look(st, dYaw, dPitch) { return { ...st, yaw: Math.atan2(Math.sin(st.yaw + dYaw), Math.cos(st.yaw + dYaw)), pitch: clamp(st.pitch + dPitch, -1.1, .7) }; }
// body heading follows the movement direction (yaw convention as above)
export function headingOf(vx, vz, fallback) { return Math.hypot(vx, vz) > .15 ? Math.atan2(vx, -vz) : fallback; }

// Third-person camera that never leaves the walkable space: pulled in along the floor grid, held under the ceiling.
export function cameraFor(nav, st, want = 4.3) {
  const fy = nav.floorY(st.level), ceil = DECKS[st.level]?.ceil ?? 3.5;
  const fx = Math.sin(st.yaw) * Math.cos(st.pitch), fz = -Math.cos(st.yaw) * Math.cos(st.pitch), up = Math.sin(st.pitch);
  const head = { x: st.x, y: fy + EYE, z: st.z };
  let d = 0; const step = .08;
  while (d < want) { const n = d + step, px = head.x - fx * n, pz = head.z - fz * n; if (!nav.walk(st.level, px, pz) || !nav.walk(st.level, px - fx * .22, pz - fz * .22)) break; d = n; }
  let y = head.y - up * d + .45; y = clamp(y, fy + .45, fy + ceil - .22);
  return { head, pos: { x: head.x - fx * d, y, z: head.z - fz * d }, dist: d };
}

// ---------- NPC routines (deterministic in time: every client sees the same loop)
// route: closed loop of [x, z] points walked at speed with a pause at each point; returns { x, z, yaw, moving }
export function routeAt(route, t, speed = 1, pause = 2, phase = 0) {
  const pts = route.map(([x, z]) => ({ x, z })), segs = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.z - a.z); segs.push({ a, b, len, t0: total }); total += pause + len / speed; }
  let u = ((t + phase) % total + total) % total;
  for (const s of segs) {
    const dur = pause + s.len / speed; if (u > dur) { u -= dur; continue; }
    if (u < pause) { const nb = s.b; return { x: s.a.x, z: s.a.z, yaw: Math.atan2(nb.x - s.a.x, -(nb.z - s.a.z)), moving: false }; }
    const k = (u - pause) * speed / (s.len || 1);
    return { x: s.a.x + (s.b.x - s.a.x) * k, z: s.a.z + (s.b.z - s.a.z) * k, yaw: Math.atan2(s.b.x - s.a.x, -(s.b.z - s.a.z)), moving: true };
  }
  return { x: pts[0].x, z: pts[0].z, yaw: 0, moving: false };
}
export function npcAt(npc, t, i = 0) {
  if (npc.post) return { x: npc.post.x, z: npc.post.z, yaw: npc.post.yaw ?? 0, moving: false };
  return routeAtPaused(npc.path || npc.route, t, npc.speed || 1, npc.pause ?? 2, i * 7.3);
}
// low tier draws only the nearest few posed models (crowd stays instanced)
export function nearestIds(list, p, n) {
  return list.filter(o => o.level === p.level).map(o => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) })).sort((a, b) => a.d - b.d).slice(0, n).map(e => e.o.id);
}

// Patrol loops are authored as a few waypoints; legs that would cut through furniture or walls are replaced by a
// grid path (BFS over cells where an NPC fits) pulled tight with line-of-sight checks. Deterministic, run once per deck.
export function clearLine(nav, level, a, b, r = .3) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .1));
  for (let i = 0; i <= n; i++) if (!nav.fits(level, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r)) return false;
  return true;
}
export function gridPath(nav, level, a, b, r = .3) {
  const L = nav.levels.get(level), key = (i, j) => j * L.w + i, ci = x => Math.floor((x - L.x0) / L.cell), cj = z => Math.floor((z - L.z0) / L.cell);
  const at = (i, j) => [L.x0 + (i + .5) * L.cell, L.z0 + (j + .5) * L.cell];
  const s = [ci(a[0]), cj(a[1])], g = key(ci(b[0]), cj(b[1])), prev = new Map([[key(...s), -1]]), q = [s];
  for (let h = 0; h < q.length; h++) {
    const [i, j] = q[h]; if (key(i, j) === g) break;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj, k = key(ii, jj); if (ii < 0 || jj < 0 || ii >= L.w || jj >= L.h || prev.has(k)) continue; const [px, pz] = at(ii, jj); if (!nav.fits(level, px, pz, r)) continue; prev.set(k, key(i, j)); q.push([ii, jj]); }
  }
  if (!prev.has(g)) return null;
  const cells = []; for (let k = g; k !== -1; k = prev.get(k)) cells.push(at(k % L.w, Math.floor(k / L.w)));
  cells.reverse(); cells[0] = [...a]; cells[cells.length - 1] = [...b];
  const out = [cells[0]]; let i = 0;
  while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !clearLine(nav, level, cells[i], cells[j], r)) j--; out.push(cells[j]); i = j; }
  return out;
}
export function expandRoute(nav, level, route, r = .3) {
  const out = [];
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[(i + 1) % route.length]; out.push([...a]);
    if (clearLine(nav, level, a, b, r)) continue;
    const p = gridPath(nav, level, a, b, r); if (p) for (const q of p.slice(1, -1)) out.push(q.concat('via'));
  }
  return out;
}
// routeAt with detour points: pause only at authored waypoints
export function routeAtPaused(route, t, speed = 1, pause = 2, phase = 0) {
  const pts = route.map(p => ({ x: p[0], z: p[1], via: p[2] === 'via' })), legs = []; let total = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.z - a.z), w = a.via ? 0 : pause; legs.push({ a, b, len, w }); total += w + len / speed; }
  let u = ((t + phase) % total + total) % total;
  for (const L of legs) {
    const dur = L.w + L.len / speed; if (u > dur) { u -= dur; continue; }
    const yaw = Math.atan2(L.b.x - L.a.x, -(L.b.z - L.a.z));
    if (u < L.w) return { x: L.a.x, z: L.a.z, yaw, moving: false };
    const k = (u - L.w) * speed / (L.len || 1); return { x: L.a.x + (L.b.x - L.a.x) * k, z: L.a.z + (L.b.z - L.a.z) * k, yaw, moving: true };
  }
  return { x: pts[0].x, z: pts[0].z, yaw: 0, moving: false };
}

// Docking approach: eased line from where the pilot asked to dock to the docking point (stop metres off the hull).
export function dockPoint(from, stop = DOCK.stop) {
  const c = STATION_BODY, dx = from.x - c.x, dz = from.z - c.z, h = Math.hypot(dx, dz), r = c.radius + stop;
  const ux = h > 1 ? dx / h : 1, uz = h > 1 ? dz / h : 0;   // level with the ring, on the side you came from
  return { x: c.x + ux * r, y: c.y + Math.max(-40, Math.min(60, from.y - c.y)), z: c.z + uz * r };
}

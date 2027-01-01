// Battlefront assault maps (Dec 31, 2026; Derrik: "make the ground battles feel more like multi-layered battles like in Star
// Wars Battlefront, as well as the ship invasions. Make those their own large maps with objectives"). Pure + deterministic
// per sector: no DOM, no three. Ideas from Battlefront II (2005/2017) Galactic Assault; no code or art from those games.
//
// Two dedicated maps, each a long battlefield the attackers (side p, spawn at +z) push through in stages toward the
// defenders' end (-z). Both return a conquest-core map object (posts, rocks = collision, heightAt inputs) plus:
//   map.field   half size (conquest-core pushOut clamps to it; the classic maps are 120)
//   map.own     starting owner per post ('p' / 'e' / null)
//   map.dress   { pieces, smoke, lanes, haze } in the same piece kinds map-dress.mjs already draws (ground map only)
//   map.bf      { kind: 'ground'|'invasion', stages: [...], nav: [{x,z}], lanes, walls (invasion), props (invasion) }
// Stage shape: { id, name, brief, time (s), objs: [{ id, kind: 'capture', post } | { id, kind: 'destroy', name, x, z, r, h, hp }],
//               brk?: 'invasion'|'ground' (the campaign leaves this map when the stage is done), air?: true (air support after) }
// Collision = what you see: every wall/sandbag/crate/hull piece is a rocks circle or capsule (conquest-core nearOn/los/solidAt).
import { rng, hash32 } from './conquest-core.mjs';

export const GROUND_FIELD = 200, INVASION_FIELD = 170;
const f2 = v => +v.toFixed(2);

// ---------- planetary assault: a 400 m valley between ridge walls, LZ at +z, command bunker at -z
export function groundAssaultMap(sector) {
  const r = rng(hash32('bfront:ground:' + sector)), rocks = [], pieces = [], smoke = [], dents = [];
  const posts = [
    { id: 'L', name: 'Landing zone', x: 0, z: 172 },
    { id: 'F', name: 'Forward relay', x: -12, z: 100 },
    { id: 'T', name: 'Trench command', x: 10, z: 22 },
    { id: 'G', name: 'Generator yard', x: -34, z: -58 },
    { id: 'D', name: 'Command bunker', x: 0, z: -156 },
  ];
  const own = ['p', 'e', 'e', 'e', 'e'];
  const AA = [{ id: 'aa1', kind: 'destroy', name: 'AA battery west', x: -44, z: 6, r: 2.6, h: 4.2, hp: 600, look: 'aa' }, { id: 'aa2', kind: 'destroy', name: 'AA battery east', x: 46, z: 14, r: 2.6, h: 4.2, hp: 600, look: 'aa' }];
  const GEN = { id: 'gen', kind: 'destroy', name: 'Shield generator', x: 6, z: -86, r: 4.6, h: 9, hp: 2200, look: 'gen' };
  const stages = [
    { id: 'lz', name: 'Secure the forward relay', brief: 'Push off the landing zone and take the relay', time: 300, objs: [{ id: 'capF', kind: 'capture', post: 'F' }] },
    { id: 'line', name: 'Break the trench line', brief: 'Take trench command and knock out both AA batteries', time: 420, air: true, objs: [{ id: 'capT', kind: 'capture', post: 'T' }, ...AA] },
    { id: 'gen', name: 'Bring down the shield generator', brief: 'With the AA down the fleet can fire: destroy the generator', time: 360, brk: 'invasion', objs: [GEN] },
    { id: 'hq', name: 'Storm the command bunker', brief: 'Take the bunker and end the battle', time: 360, objs: [{ id: 'capD', kind: 'capture', post: 'D' }] },
  ];
  const postAt = id => posts.find(p => p.id === id);
  const clearOf = (x, z, rad) => posts.every(p => Math.hypot(p.x - x, p.z - z) > 9 + 2.5 + rad) && [...AA, GEN].every(o => Math.hypot(o.x - x, o.z - z) > o.r + 3 + rad);
  const LANES = [-62, 0, 62];   // x of the west flank, centre road, east flank (the road weaves a little)
  const laneX = (i, z) => LANES[i] + (i === 1 ? Math.sin(z * .021) * 10 : Math.sin(z * .017 + i) * 6);
  const inLane = (x, z, pad) => LANES.some((_, i) => Math.abs(x - laneX(i, z)) < 3.4 + pad);
  // collision + art helpers (capsule runs are cut where they cross a lane so every lane stays open end to end)
  const solid = o => { rocks.push(o); return o; };
  function run(k, x1, z1, x2, z2, { h = 1, rad = .45, low = true, cover = true, extra = {}, keepLanes = true, gap = 0 } = {}) {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 1.5)); let a = null;
    const flush = (bx, bz) => { if (a && Math.hypot(bx - a[0], bz - a[1]) >= 1.4) { pieces.push({ k, x1: f2(a[0]), z1: f2(a[1]), x2: f2(bx), z2: f2(bz), h, ...extra }); solid({ x: f2(a[0]), z: f2(a[1]), x2: f2(bx), z2: f2(bz), r: rad, h: Math.max(h, .9), kind: k, low, cover }); } a = null; };
    for (let i = 0; i <= n; i++) { const t = i / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t, blocked = (keepLanes && inLane(x, z, rad + gap)) || !clearOf(x, z, rad);
      if (blocked) flush(x, z); else if (!a) a = [x, z]; }
    flush(x2, z2);
  }
  const point = (k, x, z, a, rad, h, extra = {}, col = {}) => { if (!clearOf(x, z, rad) || inLane(x, z, rad)) return null; const p = { k, x: f2(x), z: f2(z), a: f2(a), ...extra }; pieces.push(p); if (rad > 0) solid({ x: p.x, z: p.z, r: rad, h, kind: k, cover: true, ...col }); return p; };
  // ridge walls: the valley sides (tall rocks, drawn by the page's rock instancing), irregular so the edges read as cliffs
  for (const s of [-1, 1]) for (let z = -194; z <= 194; z += 11 + r() * 5) { const x = s * (96 + r() * 14), rad = 6 + r() * 5; rocks.push({ x: f2(x), z: f2(z), r: f2(rad), h: f2(7 + r() * 7) }); }
  // overwatch hills on the flanks (raised ground = elevation the AI's overwatch squads use) + shell craters
  for (const [x, z, rad, d] of [[-68, 58, 15, -3.6], [70, -22, 16, -4], [-60, -112, 14, -3.4], [64, 128, 13, -3]]) dents.push({ x, z, r: rad, d, rim: 0 });
  for (let i = 0; i < 22; i++) { const x = (r() - .5) * 170, z = (r() - .5) * 330; if (!clearOf(x, z, 4) || inLane(x, z, 2)) continue; const rad = 2.5 + r() * 3.5; dents.push({ x: f2(x), z: f2(z), r: f2(rad), d: f2(.8 + r() * .9) }); pieces.push({ k: 'crater', x: f2(x), z: f2(z), r: f2(rad) }); }
  // landing zone (attacker staging): dropship on the pad, tents, crates, trucks, flag
  point('dropship', 30, 178, 0, 0, 0); solid({ x: 24, z: 178, x2: 36, z2: 178, r: 2.4, h: 4, kind: 'dropship', cover: true });
  for (const [x, z, a] of [[-26, 184, .3], [-34, 170, -.2], [24, 158, .5]]) point('tent', x, z, a, 2.2, 2.4);
  for (const [x, z] of [[-14, 160], [16, 166], [-20, 176]]) point('crates', x, z, r() * 3, 1.3, 1.4, { n: 4 });
  point('truck', -40, 156, .9, 2.6, 2.4); point('flag', 6, 184, 0, 0, 0, { side: 'A' });
  // first defence belt in front of the relay: sandbag arcs + wire + tank traps
  for (const s of [-1, 1]) run('bags', s * 8, 122, s * 46, 128, { h: 1.1, gap: 2 });
  run('wire', -80, 138, 80, 140, { h: .9, rad: .5, gap: 3 });
  for (let x = -76; x <= 76; x += 9) point('traps', x + r() * 3, 133 + r() * 4, r() * 3, .8, 1.2);
  // the relay (post F): a bunker beside the ring, a comms mast, crates
  point('bunker', -34, 104, .1, 3.9, 3, { landmark: true }); point('mast', 12, 110, 0, .4, 15);
  // trench line 1 (between F and T): trench floor + two sandbag parapets 3.2 m apart, crossings at every lane
  function trenchLine(z0, amp) {
    const pts = []; for (let x = -88; x <= 88; x += 11) pts.push([x, z0 + Math.sin(x * .07) * amp]);
    for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      if (!inLane((ax + bx) / 2, (az + bz) / 2, 4)) pieces.push({ k: 'trench', x1: ax, z1: f2(az), x2: bx, z2: f2(bz) });
      for (const k of [-1.6, 1.6]) run('bags', ax, az + k, bx, bz + k, { h: 1, gap: 2.5, extra: { parapet: true } }); }
  }
  trenchLine(62, 4); trenchLine(-18, 5);
  // trench command (post T): two pillboxes + a watchtower, lane cover
  point('bunker', 40, 30, -.2, 3.6, 3, { pill: true, landmark: true }); point('bunker', -26, 12, .2, 3.6, 3, { pill: true });
  point('watchtower', 28, -2, .3, 1.8, 7);
  // AA battery emplacements (the guns themselves are objectives drawn by battlefront-art.mjs): sandbag rings
  for (const o of AA) { for (let i = 0; i < 5; i++) { const a0 = i / 5 * Math.PI * 2 + .3, a1 = a0 + .78; run('bags', o.x + Math.cos(a0) * 7, o.z + Math.sin(a0) * 7, o.x + Math.cos(a1) * 7, o.z + Math.sin(a1) * 7, { h: 1.1, keepLanes: false }); } }
  // generator compound: a walled yard round the generator with three gates (south, east, west) + inner cover
  { const cx = GEN.x, cz = GEN.z, w = 24, d = 20, h = 3.4, gate = 5;
    const wall = (x1, z1, x2, z2) => run('wall', x1, z1, x2, z2, { h, rad: .45, low: false, cover: true, keepLanes: false });
    wall(cx - w, cz - d, cx + w, cz - d);                                               // back wall
    wall(cx - w, cz + d, cx - gate, cz + d); wall(cx + gate, cz + d, cx + w, cz + d);  // front wall, south gate
    wall(cx - w, cz - d, cx - w, cz - gate); wall(cx - w, cz + gate, cx - w, cz + d);  // west wall + gate
    wall(cx + w, cz - d, cx + w, cz - gate); wall(cx + w, cz + gate, cx + w, cz + d);  // east wall + gate
    for (const [x, z] of [[cx - 12, cz + 9], [cx + 13, cz + 8], [cx - 14, cz - 10], [cx + 12, cz - 12]]) point('crates', x, z, r() * 3, 1.3, 1.4, { n: 3 });
    point('tower', cx + 30, cz - 26, .4, 2.4, 20); }
  // command bunker (post D): a fortified ring of walls with four gaps + two big bunkers
  { const cx = 0, cz = -156, R0 = 22;
    for (let i = 0; i < 8; i++) { if (i % 2) continue; const a0 = i / 8 * Math.PI * 2 + .2, a1 = a0 + Math.PI / 4 * 1.35; run('wall', cx + Math.cos(a0) * R0, cz + Math.sin(a0) * R0, cx + Math.cos(a1) * R0, cz + Math.sin(a1) * R0, { h: 3, rad: .45, low: false, keepLanes: false }); }
    point('bunker', -30, -168, .3, 3.9, 3, { landmark: true }); point('bunker', 30, -172, -.3, 3.9, 3); point('flag', 0, -182, 0, 0, 0, { side: 'C' }); }
  // lane cover every ~16 m (sandbag nests, crates, rock, wrecks, traps) so every push has somewhere to hide
  const COVER = ['bags', 'crates', 'rock', 'bags', 'traps', 'crates'];
  for (let li = 0; li < 3; li++) for (let z = 150; z > -190; z -= 14 + r() * 6) {
    const s = r() < .5 ? -1 : 1, x = laneX(li, z) + s * (5.5 + r() * 3), k = COVER[Math.floor(r() * COVER.length)];
    if (!clearOf(x, z, 2)) continue;
    if (k === 'bags') run('bags', x - s * .2, z - 2.2, x + s * .4, z + 2.2, { h: 1.1, keepLanes: true });
    else if (k === 'crates') point('crates', x, z, r() * 3, 1.3, 1.4, { n: 3 });
    else if (k === 'traps') point('traps', x, z, r() * 3, .8, 1.2);
    else rocks.push({ x: f2(x), z: f2(z), r: f2(1.6 + r() * 1.4), h: f2(1.8 + r() * 1.6) });
  }
  // wrecks + burning smoke (the battle has been going for a while)
  for (const [k, x, z, a] of [['tank', -30, 78, .6], ['tank', 44, -40, 2.1], ['truck', 36, 86, -.4], ['tank', -46, -128, 1.2], ['truck', -20, -32, 2.6], ['dropship', 70, 90, 2.4]]) {
    const p = point(k, x, z, a, 0, 0, { sink: k === 'dropship' ? .6 : 0 }); if (!p) continue;
    const L = k === 'dropship' ? 6 : 3; solid({ x: f2(x - Math.cos(a) * L), z: f2(z - Math.sin(a) * L), x2: f2(x + Math.cos(a) * L), z2: f2(z + Math.sin(a) * L), r: k === 'dropship' ? 2.4 : 1.6, h: 2.4, kind: k, cover: true });
    smoke.push({ x, z, s: 5, h: 14, near: true, dark: true });
  }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; smoke.push({ x: f2(Math.cos(a) * 230), z: f2(Math.sin(a) * 240), s: 30, h: 50, dark: i % 2 === 0 }); }
  // nav nodes: lane points every 24 m + the compound gates (AI routes round walls through these; battlefront-core route)
  const nav = [];
  for (let li = 0; li < 3; li++) for (let z = 176; z >= -184; z -= 24) nav.push({ x: f2(laneX(li, z)), z });
  // both sides of every belt crossing (wire, sandbag arcs, the two trench lines)
  for (let li = 0; li < 3; li++) for (const z of [146, 133, 129, 117, 69, 55, -11, -25]) nav.push({ x: f2(laneX(li, z)), z });
  for (const [x, z] of [[GEN.x, GEN.z + 24], [GEN.x, GEN.z + 14], [GEN.x - 28, GEN.z], [GEN.x - 18, GEN.z], [GEN.x + 28, GEN.z], [GEN.x + 18, GEN.z], [GEN.x - 10, GEN.z + 2], [GEN.x + 10, GEN.z - 2]]) nav.push({ x, z });
  for (let i = 0; i < 4; i++) { const a = (i * 2 + 1) / 8 * Math.PI * 2 + .2 + .55; for (const rr of [30, 14]) nav.push({ x: f2(Math.cos(a) * rr), z: f2(-156 + Math.sin(a) * rr) }); }
  const map = { sector, posts, own, rocks, field: GROUND_FIELD, hk: 1.15, dents, terrain: 'ridge', kind: 'bf-ground',
    dress: { v: 1, pieces, smoke, lanes: LANES.map((_, i) => ({ id: ['west', 'centre', 'east'][i] })), haze: { tint: 0x9a8a76, near: 70, far: 300 } },
    bf: { kind: 'ground', stages, nav, lanes: LANES, front: 1 } };
  void postAt;
  return map;
}

// ---------- ship invasion: the enemy flagship's decks, hangar (+z) → corridors → junction → engineering → reactor (-z)
// Walls are capsules (r .45, tall, not low): they block walking, sight and bullets. Doors are gaps in the wall runs.
export function invasionMap(sector, foe = 'vorr') {
  const r = rng(hash32('bfront:invasion:' + sector + ':' + foe)), rocks = [], walls = [], props = [];
  const H = 8.5, X0 = 50, ZF = 158, ZB = -166;
  const posts = [
    { id: 'H', name: 'Boarding craft', x: 0, z: 140 },
    { id: 'C', name: 'Hangar control', x: 28, z: 104 },
    { id: 'J', name: 'Deck junction', x: 0, z: -4 },
    { id: 'E', name: 'Engineering', x: 38, z: -32 },
    { id: 'R', name: 'Reactor gallery', x: 0, z: -152 },
  ];
  const own = ['p', 'e', 'e', 'e', 'e'];
  const CONDUITS = [[-30, -52], [0, -64], [30, -52]].map(([x, z], i) => ({ id: 'pc' + (i + 1), kind: 'destroy', name: `Power conduit ${['west', 'centre', 'east'][i]}`, x, z, r: 1.8, h: 7, hp: 600, look: 'conduit' }));
  const CORE = { id: 'core', kind: 'destroy', name: 'Reactor core', x: 0, z: -118, r: 5.5, h: 8, hp: 2600, look: 'reactor' };
  const stages = [
    { id: 'hangar', name: 'Take the hangar', brief: 'Fight off the boarding craft and seize hangar control', time: 300, objs: [{ id: 'capC', kind: 'capture', post: 'C' }] },
    { id: 'decks', name: 'Breach the corridors', brief: 'Push through the three corridors and hold the deck junction', time: 420, objs: [{ id: 'capJ', kind: 'capture', post: 'J' }] },
    { id: 'grid', name: 'Cut the defence grid', brief: 'Destroy the three power conduits in engineering', time: 360, objs: CONDUITS },
    { id: 'core', name: 'Destroy the reactor core', brief: 'Blow the reactor: the flagship stops landing reinforcements', time: 360, brk: 'ground', objs: [CORE] },
  ];
  const wall = (x1, z1, x2, z2, h = H, kind = 'hull') => { const o = { x: f2(x1), z: f2(z1), x2: f2(x2), z2: f2(z2), r: .45, h, kind, cover: true }; rocks.push(o); walls.push(o); return o; };
  // a wall along x at z with door gaps [[xa, xb], …]
  const wallX = (z, xa, xb, doors = []) => { let x = xa; for (const [a, b] of doors.slice().sort((p, q) => p[0] - q[0])) { if (a - x > .8) wall(x, z, a, z); x = b; } if (xb - x > .8) wall(x, z, xb, z); };
  const wallZ = (x, za, zb, doors = []) => { let z = za; for (const [a, b] of doors.slice().sort((p, q) => p[0] - q[0])) { if (a - z > .8) wall(x, z, x, a); z = b; } if (zb - z > .8) wall(x, z, x, zb); };
  const prop = (k, x, z, extra = {}, col = null) => { const p = { k, x: f2(x), z: f2(z), ...extra }; props.push(p); if (col) rocks.push({ x: p.x, z: p.z, kind: k, cover: true, ...col }); return p; };
  // outer hull
  wallZ(-X0, ZB, ZF); wallZ(X0, ZB, ZF); wallX(ZB, -X0, X0);
  // HANGAR (z 90..158): open to space at +z (force field), parked boarding craft + cargo, hangar control booth (post C)
  prop('field', 0, ZF, { w: X0 * 2 });
  for (const [x, z, a] of [[-22, 132, .15], [22, 146, -.2]]) prop('shuttle', x, z, { a }, { r: 4.2, h: 3.6 });
  for (const [x, z] of [[-38, 110], [-30, 98], [12, 122], [40, 132], [-8, 104], [36, 118]]) prop('crate', x, z, { s: 1.4 + r() * .5, n: 2 + Math.floor(r() * 2) }, { r: 1.5, h: 2.6 });
  for (const [x, z] of [[-44, 146], [44, 150]]) prop('tank', x, z, { s: 2 }, { r: 2.2, h: 5 });
  prop('booth', 40, 96, { w: 8, d: 5 }, { r: 3, h: 3.2 });
  // hangar rear bulkhead (z 90): three doors
  wallX(90, -X0, X0, [[-34, -26], [-5, 5], [26, 34]]);
  // CORRIDORS (z 90..12): centre x ±6, side x ±(24..36); solid between, cross-links at z 64 and 36
  const xs = [-36, -24, -6, 6, 24, 36];
  wallZ(-36, 12, 90); wallZ(36, 12, 90);
  wallZ(-24, 12, 90, [[58, 66], [30, 38]]); wallZ(24, 12, 90, [[58, 66], [30, 38]]);
  wallZ(-6, 12, 90, [[58, 66], [30, 38]]); wallZ(6, 12, 90, [[58, 66], [30, 38]]);
  // fill the blocks between corridors so nobody walks inside them: cap walls at z 90 / z 12 are the bulkheads already
  for (const [a, b] of [[-X0, -36], [36, X0]]) { wallX(12, a, b); }
  for (const [a, b] of [[-24, -6], [6, 24]]) { wallX(89.5, a, b); wallX(12.5, a, b); }
  // corridor cover: crates, pipe junction boxes, a barricade in each corridor (chokepoints)
  for (const cx of [-30, 0, 30]) { for (const [dz, s] of [[78, 1], [48, -1], [22, 1]]) prop('crate', cx + s * (cx ? 2.6 : 3.2), dz, { s: 1.2, n: 2 }, { r: 1.25, h: 1.5 });
    prop('barricade', cx, 50, { w: cx ? 5 : 6 }, null); rocks.push({ x: cx - (cx ? 2.2 : 2.8), z: 50, x2: cx + (cx ? 2.2 : 2.8), z2: 50, r: .5, h: 1.2, kind: 'barricade', low: true, cover: true }); }
  xs.forEach(x => prop('pipe', x + (x < 0 ? -.55 : .55), 51, { L: 78 }));
  // bulkhead z 12 between corridors and the junction room: the corridor mouths stay open
  // JUNCTION room (z 12..-22): consoles, pillars (post J)
  for (const [x, z] of [[-22, 2], [22, 2], [-22, -14], [22, -14]]) prop('pillar', x, z, { s: 1.4 }, { r: 1.4, h: H });
  for (const [x, z, a] of [[-12, -16, 0], [12, 6, Math.PI], [-30, -6, Math.PI / 2], [30, -8, -Math.PI / 2]]) prop('console', x, z, { a }, { r: 1.3, h: 1.3, low: true });
  wallX(-22, -X0, X0, [[-28, -20], [-5, 5], [20, 28]]);
  // ENGINEERING (z -22..-78): conduits (objectives), machinery blocks, catwalk pillars (post E on the east side)
  for (const [x, z, w, d] of [[-40, -40, 6, 8], [-14, -38, 5, 4], [14, -44, 5, 4], [-18, -70, 6, 4], [18, -70, 6, 4]]) prop('machine', x, z, { w, d }, { r: Math.min(w, d) / 2 + .4, h: 3.4 });
  for (const [x, z] of [[-8, -30], [8, -52], [-42, -64], [44, -62]]) prop('crate', x, z, { s: 1.3, n: 2 }, { r: 1.35, h: 1.6 });
  wallX(-78, -X0, X0, [[-38, -32], [-6, 6], [32, 38]]);
  // REACTOR chamber (z -78..-166): the core (objective) in a pit ring, coolant pillars, gantry consoles (post R behind it)
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; prop('pillar', CORE.x + Math.cos(a) * 17, CORE.z + Math.sin(a) * 17, { s: 1.6, glow: true }, { r: 1.6, h: H }); }
  for (const [x, z, a] of [[-34, -100, Math.PI / 2], [34, -104, -Math.PI / 2], [-30, -140, Math.PI / 2], [30, -138, -Math.PI / 2], [-12, -96, 0], [12, -142, Math.PI]]) prop('console', x, z, { a }, { r: 1.3, h: 1.3, low: true });
  prop('ring', CORE.x, CORE.z, { r: 10 });
  // nav: corridor centres, doors and rooms (AI routes through doors; battlefront-core route)
  const nav = [];
  for (const x of [-30, 0, 30]) for (const z of [150, 126, 104, 92, 86, 76, 62, 56, 44, 34, 24, 14, 8]) nav.push({ x, z });
  for (const x of [-34.2, -25.8, -4.6, 4.6, 25.8, 34.2]) nav.push({ x, z: 50 });   // round the corridor barricades
  for (const [x, z] of [[-15, 62], [15, 62], [-15, 34], [15, 34]]) nav.push({ x, z });
  for (const [x, z] of [[-24, -4], [24, -4], [0, -12], [-24, -18], [0, -18], [24, -18], [-24, -26], [0, -26], [24, -26], [-35, -40], [0, -44], [35, -42], [-30, -74], [0, -74], [30, -74], [-35, -82], [0, -84], [35, -82], [-26, -100], [26, -100], [-26, -134], [26, -134], [0, -142], [-10, -150], [10, -150]]) nav.push({ x, z });
  const map = { sector, posts, own, rocks, field: INVASION_FIELD, hk: 0, dents: [], terrain: null, kind: 'bf-invasion',
    bf: { kind: 'invasion', stages, nav, walls, props, height: H, bounds: { x0: -X0, x1: X0, z0: ZB, z1: ZF }, ceilingFrom: 90, front: 1 } };
  return map;
}
export const bfMap = (kind, sector, foe) => kind === 'invasion' ? invasionMap(sector, foe) : groundAssaultMap(sector);
// every destroy objective on a map (for art + tests)
export const targetsOf = map => map.bf.stages.flatMap((s, si) => s.objs.filter(o => o.kind === 'destroy').map(o => ({ ...o, stage: si })));

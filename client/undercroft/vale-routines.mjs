// Fernhollow Crossing daily routines: where each townsperson is at any hour (work, patrol, the Gilded Acorn, home asleep),
// and how they walk between spots without cutting through buildings. Pure data + functions (no DOM, no three.js), Node-tested.
// Same idea as ashwick-life.mjs scheduleAt, generalised: a plan is a list of [startHour, act, spot] entries that wraps at midnight.
// Spots are offsets from the town centre (vale-mmo poi 'crossing'). Kill switch: ?routines=0 (everyone stays at their post).
import { poi, TOWNS, pushOut } from './vale-mmo.mjs';

export const TOWN_ID = 'crossing';
export const WALK = 1.45;          // m/s, a townsperson's stroll
export const NIGHT_LAMP = [20, 5]; // hours the Acorn is lit (for the gossip lines)

// named spots (relative to the town centre), all clear of building footprints (tested)
export const SPOTS = {
  hale: [6, -5], well: [2.6, 1.8], square: [0, 7], gateW: [-44, -2], gateN: [30, -12], east: [26, 12], west: [-24, 10],
  inn1: [-7, -10.5], inn2: [-11, -9.5], inn3: [-8.5, -12.6], inn4: [-4.6, -8.2], inn5: [-14, -9.8], inn6: [-3.2, -10.5], wrenna: [-9, -8],
  smith: [11, -8], rack: [13.2, -4.6], market: [2, 16], market2: [5, 15.2], market3: [-1.2, 15.6], stage: [10, 27], mill: [-28, 17], mill2: [-25, 19.5], grain: [-40, 36],
  stable: [-29, -19], stable2: [-26.5, -17], barracks: [-30, -21.5], homeA: [20, 20], homeB: [-16, 27], homeC: [26, -25], tavernBed: [-10, -11.2],
};
// hub points used to route around buildings when the straight line is blocked
export const HUBS = [[0, 7], [8, 4], [-6, 4], [6, -3], [-4, -4], [14, 10], [-14, 8], [-20, -6], [22, -6], [0, 22], [-24, 18], [20, 30]];

// plans: [startHour, act, spot | spot list]. act: work (stand), patrol (loop of spots), inn (Gilded Acorn front), sleep (hidden at home)
// face: yaw while standing (radians); talk keeps working while they walk (the interact point follows them)
export const PLANS = {
  hale:   { post: 'hale', plan: [[4.5, 'work', 'hale'], [9, 'patrol', ['hale', 'gateN', 'east', 'square', 'west', 'gateW', 'square']], [12, 'work', 'hale'], [16, 'patrol', ['hale', 'gateN', 'east', 'square', 'west', 'gateW', 'square']], [19.5, 'inn', 'inn6'], [22, 'work', 'well'], [1, 'sleep', 'barracks']] },
  wrenna: { post: 'wrenna', plan: [[6, 'work', 'wrenna'], [10.5, 'work', 'market2'], [12.5, 'work', 'wrenna'], [1.5, 'sleep', 'tavernBed']] },
  tobin:  { post: 'stable', plan: [[5, 'work', 'stable'], [19, 'inn', 'inn2'], [23, 'sleep', 'barracks']] },
  maudry: { post: 'homeB', plan: [[6.5, 'work', 'homeB'], [8, 'work', 'mill'], [11, 'work', 'market3'], [15, 'work', 'homeB'], [21, 'sleep', 'homeB']] },
  brannoc:{ post: 'smith', plan: [[5.5, 'work', 'smith'], [12, 'work', 'rack'], [13, 'work', 'smith'], [18.5, 'inn', 'inn1'], [23.5, 'sleep', 'homeC']] },
  tilda:  { post: 'market', plan: [[7, 'work', 'market'], [17.5, 'work', 'well'], [19, 'inn', 'inn5'], [22.5, 'sleep', 'homeA']] },
  aldous: { post: 'stage', plan: [[5, 'work', 'well'], [7, 'work', 'stage'], [13, 'patrol', ['stage', 'grain', 'mill', 'square']], [15, 'work', 'stage'], [20, 'inn', 'inn4'], [22, 'sleep', 'tavernBed']] },
  corvin: { post: 'inn3', plan: [[9.5, 'work', 'inn3'], [14, 'work', 'mill'], [16.5, 'inn', 'inn3'], [2.5, 'sleep', 'tavernBed']] },
  kit:    { post: 'stable2', plan: [[5.5, 'work', 'stable2'], [10, 'work', 'mill2'], [12, 'work', 'stable2'], [20.5, 'sleep', 'barracks']] },
  // Kit joins the watch (side quest choice): walks Hale's rounds and stands the gate
  kitWatch: { post: 'gateW', plan: [[5.5, 'work', 'gateW'], [9, 'patrol', ['hale', 'gateN', 'east', 'square', 'west', 'gateW', 'square']], [12, 'work', 'gateN'], [16, 'work', 'gateW'], [20.5, 'sleep', 'barracks']] },
};

const wrap = h => ((h % 24) + 24) % 24;
// a patrol loop expanded with routed detours, so the moving post itself never cuts through a building (cached per loop)
const LOOPS = new Map();
function patrolLoop(names) { const k = names.join(','); let L = LOOPS.get(k); if (L) return L; L = [];
  const pts = names.map(spot); for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; L.push(a); const r = route(a, b); for (const w of r.slice(0, -1)) L.push(w); }
  LOOPS.set(k, L); return L; }
const spot = s => SPOTS[s];
export function footprints() { const P = poi(TOWN_ID); return TOWNS[TOWN_ID].pieces.filter(p => p.foot > 0).map(p => ({ x: p.dx, z: p.dz, r: p.foot })); }
// the plan entry active at `hour` (entries are sorted by start inside a day that wraps)
export function entryAt(plan, hour) {
  const h = wrap(hour), sorted = plan.slice().sort((a, b) => a[0] - b[0]); let cur = sorted[sorted.length - 1];
  for (const e of sorted) if (e[0] <= h) cur = e; return cur;
}
// where someone wants to be at `hour`: { act, x, z (town-relative), visible, loop? }
export function scheduleAt(id, hour, { routines = true, kitWatch = false } = {}) {
  const P = PLANS[id === 'kit' && kitWatch ? 'kitWatch' : id]; if (!P) return null;
  if (!routines) { const s = spot(P.post); return { act: 'work', x: s[0], z: s[1], visible: true }; }
  const e = entryAt(P.plan, hour), act = e[1];
  if (act === 'patrol') {
    const loop = patrolLoop(e[2]), segs = loop.map((a, i) => { const b = loop[(i + 1) % loop.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), tot = segs.reduce((a, b) => a + b, 0);
    const since = wrap(wrap(hour) - e[0]) * 171;   // real seconds since the shift began (game clock ≈ 70 real min per day → 171 s per game hour)
    let d = (since * WALK * .55) % tot;            // the post moves at a slow stroll, so the walker keeps up
    for (let i = 0; i < loop.length; i++) { if (d <= segs[i]) { const a = loop[i], b = loop[(i + 1) % loop.length], k = d / (segs[i] || 1); return { act, x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, visible: true, loop: true }; } d -= segs[i]; }
    return { act, x: loop[0][0], z: loop[0][1], visible: true, loop: true };
  }
  const s = spot(e[2]); return { act, x: s[0], z: s[1], visible: act !== 'sleep', spot: e[2] };
}

// ---------- doors (Dec 5, 2026 polish): sleepers walk in through their front door instead of vanishing on the step.
// Every KayKit house faces local +Z; [x, z] is the door centre in the model's own units (bbox-centred, before scale),
// measured from vale_town_kit.glb. Only buildings someone sleeps in need one.
export const DOOR_LOCAL = { building_home_A_green: [0, .33], building_home_B_green: [.13, .3], building_tavern_green: [-.2, .37], building_barracks_green: [0, .66] };
// doors in town-relative metres: { n, at: door centre, out: a step outside (clear of the footprint), in: inside the walls,
// yaw: the way the door faces (outward), foot }
export const DOORS = (() => { const out = [];
  for (const p of TOWNS[TOWN_ID].pieces) { const L = DOOR_LOCAL[p.n]; if (!L || !(p.foot > 0)) continue;
    const c = Math.cos(p.y), s = Math.sin(p.y), lx = L[0] * p.s, lz = L[1] * p.s, ax = p.dx + lx * c + lz * s, az = p.dz - lx * s + lz * c;
    const nx = s, nz = c, cd = Math.hypot(ax - p.dx, az - p.dz), o = Math.max(1.1, p.foot + .75 - cd);
    out.push({ n: p.n, at: [ax, az], out: [ax + nx * o, az + nz * o], in: [ax - nx * 1.5, az - nz * 1.5], yaw: Math.atan2(nx, nz), foot: [p.dx, p.dz, p.foot] }); }
  return out; })();
// the door a sleep spot belongs to (the nearest one), or null
const DOOR_OF = new Map();
export function doorFor(spotName) { if (DOOR_OF.has(spotName)) return DOOR_OF.get(spotName); const s = SPOTS[spotName]; let best = null, bd = 1e9;
  if (s) for (const D of DOORS) { const d = Math.hypot(D.out[0] - s[0], D.out[1] - s[1]); if (d < bd) { bd = d; best = D; } }
  best = bd < 14 ? best : null; DOOR_OF.set(spotName, best); return best; }
// how bright a door's light spill is t seconds after it opened (0 shut .. 1 open): opens fast, holds, swings shut
export const DOOR_OPEN_S = 1.9;
export function doorGlow(t) { if (!(t >= 0) || t > DOOR_OPEN_S) return 0; return t < .35 ? t / .35 : t < 1.2 ? 1 : 1 - (t - 1.2) / (DOOR_OPEN_S - 1.2); }
// how many windows are lit at an hour (0..1): dusk lights them, a few go dark after midnight, dawn puts them out
export function windowLight(hour) { const h = wrap(hour);
  if (h >= 18.5 && h < 20) return (h - 18.5) / 1.5 * .9; if (h >= 20 && h < 23.5) return .9; if (h >= 23.5) return .9 - (h - 23.5) * .5;
  if (h < 4.5) return .65 - h / 4.5 * .3; if (h < 6) return .35 * (1 - (h - 4.5) / 1.5); return 0; }

// segment vs footprint circles (with a margin): true when the straight walk is clear
export function clear(a, b, list = footprints(), m = .55) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9;
  for (const f of list) { const t = Math.max(0, Math.min(1, ((f.x - a[0]) * dx + (f.z - a[1]) * dz) / L2)), px = a[0] + dx * t, pz = a[1] + dz * t; if (Math.hypot(px - f.x, pz - f.z) < f.r + m) return false; }
  return true;
}
// a short route of waypoints from a to b (town-relative) that keeps out of buildings: [b] when the straight line is clear,
// else via one or two hub points; falls back to [b] (pushOut in the runtime still keeps feet out of walls)
export function route(a, b, list = footprints()) {
  if (clear(a, b, list)) return [b];
  let best = null, bl = 1e9;
  for (const h of HUBS) if (clear(a, h, list) && clear(h, b, list)) { const l = Math.hypot(h[0] - a[0], h[1] - a[1]) + Math.hypot(b[0] - h[0], b[1] - h[1]); if (l < bl) { bl = l; best = [h, b]; } }
  if (best) return best;
  for (const h of HUBS) if (clear(a, h, list)) for (const k of HUBS) if (k !== h && clear(h, k, list) && clear(k, b, list)) { const l = Math.hypot(h[0] - a[0], h[1] - a[1]) + Math.hypot(k[0] - h[0], k[1] - h[1]) + Math.hypot(b[0] - k[0], b[1] - k[1]); if (l < bl) { bl = l; best = [h, k, b]; } }
  return best || [b];
}
// one walking step toward the next waypoint: returns { x, z, moving, yaw, path }
export function step(st, target, dt, list = footprints()) {
  let path = st.path; const tk = target[0].toFixed(1) + ',' + target[1].toFixed(1);
  if (!path || st.tk !== tk) { path = route([st.x, st.z], target, list); st.tk = tk; }
  const wp = path[0], dx = wp[0] - st.x, dz = wp[1] - st.z, d = Math.hypot(dx, dz);
  if (d < .35) { if (path.length > 1) { path = path.slice(1); return { x: st.x, z: st.z, moving: true, yaw: st.yaw, path }; } return { x: st.x, z: st.z, moving: false, yaw: st.yaw, path }; }
  const sp = Math.min(d, WALK * dt); let x = st.x + dx / d * sp, z = st.z + dz / d * sp;
  [x, z] = pushOut(x, z, .4, list);
  return { x, z, moving: true, yaw: Math.atan2(dx, dz), path };
}
export const toWorld = (x, z) => { const P = poi(TOWN_ID); return [P.x + x, P.z + z]; };
export const IDS = Object.keys(PLANS).filter(k => k !== 'kitWatch');

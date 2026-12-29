// Seated traffic occupants, pure rules (no three.js, no DOM): shared by the City client (traffic-occupants.mjs,
// carjack.mjs / carjack-anim.mjs), the room server (server/city-carjack.js) and node tests.
// Derrik, Dec 28, 2026: "animations for each car jacking (and NPCs in each car)". Every traffic car has a visible
// seated driver and sometimes one or two passengers; the driver a carjack pulls out is that same body (same model,
// same seat, same pose), and the passengers who bail out are the ones that were sitting there.
// Conventions as carjack-core.mjs: car-local +z forward, the driver sits on the car's LEFT = local +x.

// The bodies, in atlas order (client/assets/traffic/occupants.bin + occupants.webp, baked from the citizens rigs by
// scripts/traffic-occupants/bake.mjs). These ids are also the citizen models the pulled-out driver / runners use.
export const OCCUPANT_MODELS = Object.freeze(['casual-m-b', 'casual-w', 'exec-navy', 'blonde-black']);
export const OCCUPANT_POSE = Object.freeze({ scale: .86, bends: 'compact', spine: 'compact' });   // carjack seat rig pose

// Seats per street-fleet art style (traffic-art.mjs streetFleetStyle: 0..7 = the sim types, 8 roadster, 9 e-van).
// [driver x, root y, driver z, rear-row z or null, max passengers]. Front passenger mirrors the driver (−x);
// a second passenger sits behind the driver on the rear row. 0–5 match city-seat-handoff.mjs CABINS.
export const OCCUPANT_SEATS = Object.freeze([
  Object.freeze([.28, -.20, .10, -.78, 2]),   // 0 sedan
  Object.freeze([.28, -.23, -.05, -.95, 2]),  // 1 hatchback
  Object.freeze([.31, .04, .32, -.62, 2]),    // 2 SUV
  Object.freeze([.31, .04, .43, null, 1]),    // 3 pickup (one bench row)
  Object.freeze([.33, .18, .91, null, 1]),    // 4 van (cab only)
  Object.freeze([.28, -.16, .10, -.78, 2]),   // 5 taxi
  Object.freeze([.42, 1.12, 2.45, null, 0]),  // 6 box truck (high cab)
  Object.freeze([.62, .42, 3.55, null, 0]),   // 7 bus (driver only)
  Object.freeze([.27, -.34, -.12, null, 1]),  // 8 roadster (two seats)
  Object.freeze([.33, .18, .91, null, 1]),    // 9 e-van (cab only)
]);
// Draw budget. Far bodies (~320 tris, vertex-coloured) of every model share ONE instanced draw; near bodies (the
// textured ~2–3k-tri bake) get one instanced draw per model in view, only within `near` metres and at most `nearCap`.
// Low tier (iPhone SE class) uses two models, fewer and closer bodies.
export const OCCUPANT_BUDGET = Object.freeze({
  low: Object.freeze({ range: 30, cap: 16, near: 7, nearCap: 4, models: 2 }),
  medium: Object.freeze({ range: 48, cap: 32, near: 11, nearCap: 8, models: 4 }),
  high: Object.freeze({ range: 64, cap: 48, near: 15, nearCap: 12, models: 4 }),
});
export const occupantBudget = tier => OCCUPANT_BUDGET[tier] || OCCUPANT_BUDGET.medium;

// A local traffic hold is just braking until the server replies, not an
// occupant handoff. Draw the same seats until the ambient car is actually
// removed; separately rendered player/shared cars must still be excluded.
export function ambientOccupantsVisible(car) {
  return !!car?.on && !car.noOccupants && !car.spec && !car.sharedTraffic;
}

// Flags: ?occupants=0 (no seated bodies, opaque glass as before), ?caranim=0 also turns them off (no car people).
export function occupantsOn(search = '') {
  const q = new URLSearchParams(search);
  return q.get('occupants') !== '0' && q.get('caranim') !== '0';
}

const frac = x => x - Math.floor(x);
function hash(...v) { let h = 2166136261; for (const x of v) { h ^= (x | 0) & 0xffffffff; h = Math.imul(h, 16777619); h ^= h >>> 13; } return h >>> 0; }

// Who sits in this car (per client: traffic is per client, so the jacker sends its plan with the jack request and
// every viewer then plays the same people). Stable for a car slot while it keeps its type and paint.
// Returns { driver: modelIndex, pax: [modelIndex, ...] (0..2) }.
export function occupantPlan(car, style = car?.type ?? 0, models = OCCUPANT_MODELS.length) {
  const seat = OCCUPANT_SEATS[style] || OCCUPANT_SEATS[0];
  const h = hash(car?.i ?? 0, car?.col ?? 0, car?.type ?? 0);
  const r = frac(h / 4294967296 * 7.31 + .17), r2 = frac(h / 4294967296 * 13.7 + .61);
  const m = Math.max(1, Math.min(OCCUPANT_MODELS.length, models));
  const driver = h % m;
  // taxis often carry a fare; buses / trucks never; otherwise like carjack-core's old passenger odds
  let n = style === 5 ? (r < .55 ? 1 : 0) : r < .18 ? 2 : r < .42 ? 1 : 0;
  n = Math.min(n, seat[4]);
  const pax = [];
  for (let k = 0; k < n; k++) pax.push((driver + 1 + ((r2 * 97) | 0) + k) % m);
  return { driver, pax };
}
// Seat transforms in car-local space for a plan: [{ x, y, z, model, role: 'driver'|'front'|'rear' }].
// One passenger takes the front seat; with two, the second sits on the rear row behind the driver (or the front
// seat when the car has no rear row).
export function occupantSeats(plan, style = 0) {
  const s = OCCUPANT_SEATS[style] || OCCUPANT_SEATS[0], [x, y, z, rear] = s, out = [{ x, y, z, model: plan.driver, role: 'driver' }];
  if (plan.pax[0] != null) out.push({ x: -x, y, z, model: plan.pax[0], role: 'front' });
  if (plan.pax[1] != null && rear != null) out.push({ x: x * .92, y: y + .02, z: rear, model: plan.pax[1], role: 'rear' });
  return out;
}
// While a real, matching jack scene is still waiting for its passenger-bail
// beat, retain only those existing seated passenger visuals. The driver is
// already represented by the separate animation rig. No snapshot-only or
// parked car invents new occupants; no passenger survives scene completion.
export function jackPassengerSeats(scene, car) {
  if (!scene || !car?.on || !car.jack || !car.spec || car.parked || car.noOccupants || car.sharedTraffic ||
      scene.car !== car || scene.id !== car.publicId || scene.by !== car.driver || !car.driver ||
      scene.done || scene.pax || !['flee', 'yank', 'fight'].includes(scene.mode) || !scene.occ?.pax?.length) return null;
  return occupantSeats(scene.occ, scene.style).filter(s => s.role !== 'driver');
}
// Wire form inside a jack request / broadcast: [driverModel, pax0?, pax1?] (ints 0..3). Returns a clean plan or null.
export function cleanOccupants(v, type = 0) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 3 || !v.every(k => Number.isInteger(k) && k >= 0 && k < OCCUPANT_MODELS.length)) return null;
  const max = (OCCUPANT_SEATS[type] || OCCUPANT_SEATS[0])[4];
  return { driver: v[0], pax: v.slice(1, 1 + max) };
}
export const occupantsWire = plan => [plan.driver, ...plan.pax];

// Packed bodies (scripts/traffic-occupants/bake.mjs): 'BCOC' u32 version 2, u32 models, then per model
//   near: u32 verts, u32 indices, f32 hipY, f32 headY, int16 pos*3 (/4096), int8 normal*3 (+pad), uint16 uv*2, uint16 idx
//   far:  u32 verts, u32 indices, int16 pos*3, int8 normal*3, uint8 rgb*3 (+pad), uint16 idx
export function decodeOccupants(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 12 || v.getUint32(0, true) !== 0x434f4342 || v.getUint32(4, true) !== 2) throw Error('Bad occupants header');
  const n = v.getUint32(8, true); if (n !== OCCUPANT_MODELS.length) throw Error('Bad occupants count');
  let o = 12; const out = [];
  const block = (verts, count, uv) => {
    if (verts < 30 || verts > 20000 || count % 3 || count < 90 || count > 60000) throw Error('Bad occupants size');
    const b = { positions: new Float32Array(verts * 3), normals: new Int8Array(verts * 3), indices: new Uint16Array(count) };
    for (let i = 0; i < verts * 3; i++, o += 2) b.positions[i] = v.getInt16(o, true) / 4096;
    for (let i = 0; i < verts * 3; i++, o++) b.normals[i] = v.getInt8(o);
    if (uv) { if (o % 2) o++; b.uvs = new Float32Array(verts * 2); for (let i = 0; i < verts * 2; i++, o += 2) b.uvs[i] = v.getUint16(o, true) / 65535; }
    else { b.colors = new Uint8Array(verts * 3); for (let i = 0; i < verts * 3; i++, o++) b.colors[i] = v.getUint8(o); if (o % 2) o++; }
    for (let i = 0; i < count; i++, o += 2) { b.indices[i] = v.getUint16(o, true); if (b.indices[i] >= verts) throw Error('Bad occupants index'); }
    return b;
  };
  for (let k = 0; k < n; k++) {
    const verts = v.getUint32(o, true), count = v.getUint32(o + 4, true), hipY = v.getFloat32(o + 8, true), headY = v.getFloat32(o + 12, true); o += 16;
    const near = block(verts, count, true);
    const fv = v.getUint32(o, true), fc = v.getUint32(o + 4, true); o += 8;
    const far = block(fv, fc, false);
    out.push({ id: OCCUPANT_MODELS[k], ...near, hipY, headY, far });
  }
  if (o !== v.byteLength) throw Error('Bad occupants length');
  return out;
}

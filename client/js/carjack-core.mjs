// INFAMOUS carjacking, pure rules shared by the City client (client/js/carjack.mjs) and the room server
// (server/city-carjack.js). Derrik, Dec 28, 2026: GTA-style jacking of moving traffic. No three.js, no DOM.
// Conventions: x/z ground plane, yaw = atan2(hx, hz) (same as the loaner cars), traffic drives on the RIGHT, so the
// driver sits on the car's LEFT = the model's local +x = (cos yaw, -sin yaw) (city-seat-handoff.mjs cabins).
// Ground traffic is simulated per client (traffic-core.mjs), so a traffic car has no room-wide id: the jacker's
// client reports the car's stop pose and the SERVER mints the jacked car's id ('j<n>'), owns who drives it and
// broadcasts it. Every client then removes its own traffic car at that spot (no duplicate) and draws the server car.

export const CARJACK = Object.freeze({
  reach: 2.7,          // m from the driver's door point (client)
  centreReach: 1.3,    // + half the car length from the car centre (client fallback for long vehicles)
  serverReach: 6.5,    // m from the car's stop pose to the jacker's server-known position (server, generous: RTT + braking)
  maxSpeed: 9,         // m/s: a car moving faster can't be jacked (~32 km/h)
  slowSpeed: 2.5,      // m/s: at or above this the driver is yanked out of a moving car (knocked out)
  holdDecel: 6.5,      // m/s²: the held traffic car brakes this hard to its reported stop point
  maxStop: 7,          // m: furthest stop distance a request may report ahead of the car
  parkMs: 30000,       // abandoned jacked car parks this long, then despawns (its traffic slot is already free)
  enterMs: 1300,       // no drive pose accepted before the seat animation can have finished
  initialExpireMs: 15000, expireMs: 3500,   // 15 s to finish the jack animation and send the first drive pose
  gapMs: 6000,         // per player: one jack per 6 s ...
  perMinute: 4,        // ... and at most 4 per minute
  roomCap: 10,         // jacked cars alive in one room (oldest parked one despawns early to make room)
  fightBack: .2,       // share of stopped-car drivers who fight back (and get knocked out)
});
// Animation timeline (seconds after the server grant): door open, driver out, player in, door shut.
export const JACK_ANIM = Object.freeze({ seat: 1.35, flee: 6, passengerDelay: .35, fightBeat: .5 });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const fin = v => typeof v === 'number' && Number.isFinite(v);

// Driver-side door point (left of the car, just outside the body, a little ahead of the middle).
export function doorPoint(car) {
  const yaw = fin(car.yaw) ? car.yaw : Math.atan2(car.hx, car.hz), w = car.w ?? car.width ?? 1.8;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
  return { x: car.x + lx * (w / 2 + .55) + fx * .25, z: car.z + lz * (w / 2 + .55) + fz * .25, yaw };
}
export const passengerPoint = (car, k = 0) => {
  const yaw = fin(car.yaw) ? car.yaw : Math.atan2(car.hx, car.hz), w = car.w ?? car.width ?? 1.8, len = car.len ?? 4.3;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw), along = k ? -len * .22 : len * .05;
  return { x: car.x + rx * (w / 2 + .55) + fx * along, z: car.z + rz * (w / 2 + .55) + fz * along };
};

// Can the player at p jack this traffic car right now? (client; the server re-checks with its own numbers)
export function jackable(car, p) {
  if (!car || !p || !car.on || car.jackHeld || !fin(car.x) || !fin(car.z)) return false;
  if ((car.v ?? 0) > CARJACK.maxSpeed) return false;
  const d = doorPoint(car);
  if (Math.hypot(p.x - d.x, p.z - d.z) <= CARJACK.reach) return true;
  return Math.hypot(p.x - car.x, p.z - car.z) <= (car.len ?? 4.3) / 2 + CARJACK.centreReach && (car.len ?? 4.3) > 6;
}
export function nearestJackable(cars, p, extra = () => true) {
  let best = null, bd = Infinity;
  for (const car of cars) {
    if (!extra(car) || !jackable(car, p)) continue;
    const d = doorPoint(car), dd = Math.hypot(p.x - d.x, p.z - d.z);
    if (dd < bd) { bd = dd; best = car; }
  }
  return best;
}
// Where a held car will stop: constant braking along its lane (the client predicts it with lanePoint).
export const stopDistance = v => clamp(Math.max(0, v) ** 2 / (2 * CARJACK.holdDecel), 0, CARJACK.maxStop);
export const brakeTime = v => Math.max(0, v) / CARJACK.holdDecel;

// How the sequence plays, decided by the server from its own counter (deterministic for tests, same for every viewer):
//  'flee'  stopped car, driver stumbles out and runs
//  'fight' stopped car, driver swings back and is knocked out (sent to hospital)
//  'yank'  moving car (>= slowSpeed), driver is dragged out onto the road and knocked out (sent to hospital)
// passengers: 0..2, decided by car type + seed (taxis often carry a fare; buses/trucks none).
export function jackPlan(seed, speed, type) {
  const r = frac(seed * 0.6180339887 + .137);
  const mode = speed >= CARJACK.slowSpeed ? 'yank' : r < CARJACK.fightBack ? 'fight' : 'flee';
  const r2 = frac(seed * 0.7548776662 + .41);
  const passengers = type >= 6 ? 0 : type === 5 ? (r2 < .55 ? 1 : 0) : r2 < .18 ? 2 : r2 < .42 ? 1 : 0;
  return { mode, passengers, ko: mode !== 'flee' };
}
function frac(x) { return x - Math.floor(x); }

// Rate limits (per player): 1 jack / gapMs and perMinute per 60 s.
export const newJackBucket = () => ({ last: -Infinity, list: [] });
export function allowJack(b, now) {
  if (now - b.last < CARJACK.gapMs) return false;
  b.list = b.list.filter(t => now - t < 60000);
  if (b.list.length >= CARJACK.perMinute) return false;
  b.last = now; b.list.push(now); return true;
}

// Client → server request {t:'cj', op:'jack', x, z, yaw, ty, col, v} (a traffic car) or {t:'cj', op:'jack', id} (an
// abandoned jacked car). Returns a clean request or null.
export function cleanJackRequest(m) {
  if (!m || typeof m !== 'object' || m.op !== 'jack') return null;
  if (typeof m.id === 'string') return /^j\d{1,7}$/.test(m.id) ? { id: m.id } : null;
  const { x, z, yaw, ty, v } = m;
  if (![x, z, yaw, v].every(fin) || Math.abs(x) > 900 || Math.abs(z) > 900 || !Number.isInteger(ty) || ty < 0 || ty > 7) return null;
  if (v < 0 || v > CARJACK.maxSpeed + .5) return null;
  const col = Number.isInteger(m.col) && m.col >= 0 && m.col <= 0xffffff ? m.col : 0x9aa3ad;
  return { x: r2(x), z: r2(z), yaw: r2(wrapAngle(yaw)), ty, v: r2(v), col };
}
const r2 = v => Math.round(v * 100) / 100;

// Snapshot row: [id, driver (session id, 0 = parked), x, z, yaw, type, colour, parked 0|1]
export function decodeRow(r) {
  if (!Array.isArray(r) || r.length < 8 || typeof r[0] !== 'string' || !/^j\d{1,7}$/.test(r[0])) return null;
  const [id, driver, x, z, yaw, ty, col, parked] = r;
  if (![x, z, yaw].every(fin) || !Number.isInteger(ty) || ty < 0 || ty > 7 || !Number.isSafeInteger(driver) || driver < 0) return null;
  return { id, driver, x, z, yaw, type: ty, col: Number.isInteger(col) ? col : 0x9aa3ad, parked: parked === 1 };
}

// Visual phases for a jack sequence at t seconds after the grant (observers and the jacker play the same beats).
export function jackPhase(t, plan) {
  if (!(t >= 0)) return 'pending';
  if (plan?.mode === 'fight' && t < JACK_ANIM.fightBeat) return 'fight';
  if (t < JACK_ANIM.seat) return 'swap';
  if (t < JACK_ANIM.seat + JACK_ANIM.flee) return 'flee';
  return 'done';
}
// Flee path for the pulled-out driver / passengers: away from the car's side, ~3.6 m/s, easing in.
export function fleePos(from, awayYaw, t) {
  const s = t <= 0 ? 0 : t < .6 ? 3.6 * t * t / 1.2 : 3.6 * (t - .3);
  return { x: from.x + Math.sin(awayYaw) * s, z: from.z + Math.cos(awayYaw) * s, yaw: awayYaw };
}

// The flag (?carjack=0 on the client, CITY_CARJACK=0 on the server).
export const carjackOn = (search = '') => new URLSearchParams(search).get('carjack') !== '0';
export const carAnimOn = (search = '') => new URLSearchParams(search).get('caranim') !== '0';

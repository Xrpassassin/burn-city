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
export const JACK_ANIM = Object.freeze({ seat: 1.35, flee: 6, passengerDelay: .35, fightBeat: .5,
  // fight-back (Dec 28, 2026 follow-up): the driver gets out, squares up and swings, you punch back, they drop, then
  // you take the seat. The server schedules the shared knock-out at fightFall; yank/fight others at seat × .55 / .8.
  fight: 3.1, fightFall: 1.9,
  // exit: open the door, step out, door shuts (the player leaving a jacked car)
  exit: 1.15 });
// Length of a jack sequence per mode (seconds after the grant).
export const jackLength = mode => mode === 'fight' ? JACK_ANIM.fight : mode === 'empty' ? .45 : JACK_ANIM.seat;
// When the server puts a knocked-out driver down (ms after the grant), for the shared nko stand-in.
export const jackFallMs = mode => Math.round((mode === 'fight' ? JACK_ANIM.fightFall : mode === 'yank' ? JACK_ANIM.seat * .55 : JACK_ANIM.seat * .8) * 1000);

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
    if (!jackable(car, p)) continue;
    const d = doorPoint(car), dd = Math.hypot(p.x - d.x, p.z - d.z);
    // Run a potentially more expensive caller predicate only for an in-reach
    // candidate which could improve our current choice.
    if (dd < bd && extra(car)) { bd = dd; best = car; }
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
  // cosmetic, from the jacker's screen: who sat in it (traffic-occupants-core occupantsWire) and its art style 0..9
  const oc = Array.isArray(m.oc) && m.oc.length >= 1 && m.oc.length <= 3 && m.oc.every(k => Number.isInteger(k) && k >= 0 && k < 4) ? m.oc.slice() : null;
  const st = Number.isInteger(m.st) && m.st >= 0 && m.st <= 9 ? m.st : null;
  return { x: r2(x), z: r2(z), yaw: r2(wrapAngle(yaw)), ty, v: r2(v), col, ...(oc ? { oc } : {}), ...(st != null ? { st } : {}) };
}
const r2 = v => Math.round(v * 100) / 100;

// Snapshot row: [id, driver (session id, 0 = parked), x, z, yaw, type, colour, parked 0|1, art style?]
export function decodeRow(r) {
  if (!Array.isArray(r) || r.length < 8 || typeof r[0] !== 'string' || !/^j\d{1,7}$/.test(r[0])) return null;
  const [id, driver, x, z, yaw, ty, col, parked] = r;
  if (![x, z, yaw].every(fin) || !Number.isInteger(ty) || ty < 0 || ty > 7 || !Number.isSafeInteger(driver) || driver < 0) return null;
  const st = Number.isInteger(r[8]) && r[8] >= 0 && r[8] <= 9 ? r[8] : null;
  return { id, driver, x, z, yaw, type: ty, col: Number.isInteger(col) ? col : 0x9aa3ad, parked: parked === 1, ...(st != null ? { st } : {}) };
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

// ---------- choreography (Dec 28, 2026: "animations for each car jacking"): pure beats for one jack at t seconds.
// Every client plays the same beats from the same grant (the jacker and every viewer), so they line up in the room.
// door 0..1 (driver door open), exit 0..1 (driver's root from the seat out past the door), rise 0..1 (legs unfold),
// stumble, punch / windup (driver's right arm), fall 0..1 (driver goes down backwards), flail (yank struggle),
// face 0..1 (driver turns to face the jacker), recoil 0..1 (jacker rocked by the driver's punch), myPunch (the jacker's
// counter-punch starts at this beat), seat 0..1 (jacker from the kerb into the seat), done.
const U = t => Math.max(0, Math.min(1, t));
const SS = t => { t = U(t); return t * t * (3 - 2 * t); };
const pulse = (t, a, b) => Math.sin(Math.PI * U((t - a) / (b - a)));
export function jackChoreo(mode, t) {
  const o = { door: 0, exit: 0, rise: 0, stumble: 0, punch: 0, windup: 0, fall: 0, flail: 0, face: 0, recoil: 0, myPunch: null, seat: 0, done: false };
  if (!(t >= 0)) return o;
  if (mode === 'fight') {
    const T = JACK_ANIM.fight;
    o.door = SS(t / .25) * (1 - SS((t - 2.75) / .3));
    o.exit = SS((t - .15) / .65); o.rise = SS((t - .45) / .4); o.stumble = pulse(t, .3, .75) * .6;
    o.face = SS((t - .75) / .25);
    o.windup = pulse(t, .8, 1.0); o.punch = t < .95 ? 0 : t < 1.12 ? SS((t - .95) / .17) : 1 - SS((t - 1.12) / .3);
    o.recoil = pulse(t, 1.05, 1.4);
    o.myPunch = 1.35;
    o.fall = SS((t - 1.58) / .35);
    o.seat = SS((t - 2.05) / .75);
    o.done = t >= T; return o;
  }
  if (mode === 'empty') { o.door = SS(t / .12) * (1 - SS((t - .3) / .15)); o.seat = SS(t / .4); o.done = t >= .45; return o; }
  // flee / yank: the seat-handoff timing (city-seat-handoff.mjs citySeatPose) over JACK_ANIM.seat
  const k = U(t / JACK_ANIM.seat);
  o.door = SS(k / .23) * (1 - SS((k - .77) / .23));
  o.exit = SS((k - .19) / .45); o.stumble = pulse(k, .3, .71); o.seat = SS((k - .52) / .46);
  if (mode === 'yank') { o.flail = pulse(k, .12, .5); o.fall = SS((k - .34) / .2); o.rise = SS((k - .22) / .15) * (1 - o.fall); }
  else o.rise = SS((o.exit - .55) / .45);
  o.done = k >= 1; return o;
}
// Exit (the jacker leaving a jacked car): door opens, step out (crouched to standing), door shuts.
export function exitChoreo(t) {
  const T = JACK_ANIM.exit;
  return { door: SS(t / .25) * (1 - SS((t - .82) / .3)), out: SS((t - .15) / .6), rise: SS((t - .35) / .4), done: t >= T };
}
// Driver's root in car-local space for a beat (+x = driver side). seat: [x, y, z] from traffic-occupants-core.
export function driverRoot(seat, width, c, mode) {
  const side = width / 2, [sx, sy, sz] = seat, fold = 1 - c.rise;
  const outX = side + (mode === 'yank' ? 1.0 : mode === 'fight' ? .8 : 1.55);
  return {
    x: sx + (outX - sx) * c.exit - .25 * c.fall,
    y: sy * Math.max(fold, 1 - c.exit) * (1 - c.fall) + .1 * c.stumble * c.rise,
    z: sz + (mode === 'flee' ? -.85 * SS((c.exit - .46) / .4) : 0),
    fold,
  };
}

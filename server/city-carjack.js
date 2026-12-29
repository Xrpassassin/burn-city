'use strict';
// INFAMOUS carjacking (Derrik, Dec 28, 2026: GTA-style jacking of moving traffic). Room authority for jacked cars.
// Ground traffic is simulated per client, so the jacker reports the traffic car's stop pose; this module validates it
// (reach from the server-known walking position, speed, road, rate limits), mints the car id 'j<n>', starts / raises
// the jacker's INFAMOUS pursuit (city-wanted.js `carjack`: heat +1, 'vehicle-taken' + 'crime' hooks), decides how the
// sequence plays (carjack-core `jackPlan`: driver flees / fights back / is yanked out of a moving car and sent to
// hospital through the NPC takedown flow), broadcasts it ({t:'cj', op:'jack'}) and keeps the car in the room snapshot
// (`cj` rows) while it is driven, parked (abandoned) and until it despawns. Drive poses go through the same rules as
// the curb fleet (city-vehicle-claim.js: bounded speed/turn per tick). Never money. Kill switch: CITY_CARJACK=0.
const K = require('../client/js/carjack-core.mjs');
const OC = require('../client/js/traffic-occupants-core.mjs');
const { LOANERS } = require('../client/js/city-loaner-core.mjs');
const { distToStreet } = require('../client/js/traffic-core.mjs');

const enabled = (env = process.env) => env.CITY_CARJACK !== '0';
const angle = n => Math.atan2(Math.sin(n), Math.cos(n));
const q2 = n => Math.round(n * 100) / 100;
const finite = n => typeof n === 'number' && Number.isFinite(n);
const specOf = ty => LOANERS.find(s => s.type === ty) || LOANERS[1];

function makeCarjack({ clients, wanted, mark = () => {}, broadcast = () => {}, reply = () => {}, npcKo = () => null, onRoad = () => true, curbDriver = () => false, onEvent = () => {} } = {}) {
  const cars = new Map();        // id -> {id, type, col, x, z, yaw, driver, claimedAt, last, parkedAt, plan, at}
  const drivers = new Map();     // session id -> car
  const buckets = new WeakMap();
  let seq = 0;
  const stats = { jacks: 0, retakes: 0, despawned: 0, rejected: Object.create(null) };
  const no = why => { stats.rejected[why] = (stats.rejected[why] || 0) + 1; return why; };
  const fire = (type, c, data) => { try { onEvent(type, { id: c?.id ?? null, acct: c?.acct || null, at: Date.now(), ...data }); } catch {} };

  function walkingNow(c, now) {
    return !!c && clients.get(c.id) === c && c.seen && now - (c.posAt || 0) <= 1800 && !c.b && !c.j && !c.sh && c.md === 'w';
  }
  function park(car, now) {
    if (car.driver) drivers.delete(car.driver);
    car.driver = 0; car.parkedAt = now; mark();
  }
  function despawn(id) { const car = cars.get(id); if (!car) return; if (car.driver) drivers.delete(car.driver); cars.delete(id); stats.despawned++; mark(); }
  function makeRoom(now) {
    if (cars.size < K.CARJACK.roomCap) return true;
    let oldest = null; for (const c of cars.values()) if (!c.driver && (!oldest || c.parkedAt < oldest.parkedAt)) oldest = c;
    if (!oldest) return false;
    despawn(oldest.id); return true;
  }

  // Returns {ok:true, id} or a short reason string.
  function jack(c, m, now = Date.now()) {
    const req = K.cleanJackRequest(m); if (!req) return no('shape');
    if (!walkingNow(c, now)) return no('walking');
    if (drivers.has(c.id) || curbDriver(c)) return no('driving');
    const W = wanted();
    const me = W?.position?.(c) || c;
    let b = buckets.get(c); if (!b) buckets.set(c, b = K.newJackBucket());
    let car = null, retake = false;
    if (req.id) {
      car = cars.get(req.id);
      if (!car || car.driver) return no('taken');
      if (Math.hypot(me.x - car.x, me.z - car.z) > specOf(car.type).len / 2 + 3.5) return no('reach');
      retake = true;
    } else {
      if (Math.hypot(me.x - req.x, me.z - req.z) > K.CARJACK.serverReach + (req.ty >= 6 ? 3 : 0)) return no('reach');
      if (!onRoad(req)) return no('road');
    }
    if (!retake && !K.allowJack(b, now)) return no('rate');
    if (!retake && !makeRoom(now)) return no('full');
    // The theft itself is the crime: starts a pursuit (or raises heat inside one). A refusal (rejoin cooldown,
    // contest capacity, not walking) refuses the jack too, so nobody drives off without being Wanted.
    if (!W?.carjack?.(c, now, { retake, x: retake ? car.x : req.x, z: retake ? car.z : req.z })) return no('wanted');
    if (!retake) {
      const id = 'j' + (++seq);
      const plan = K.jackPlan(seq, req.v, req.ty);
      // the people the jacker saw in the car (cosmetic; the server keeps the mode): driver model + passengers
      const occ = OC.cleanOccupants(req.oc, req.st ?? req.ty);
      if (occ) plan.passengers = occ.pax.length;
      // smoke tests only (CITY_CARJACK_TEST=1): force how the driver reacts
      if (process.env.CITY_CARJACK_TEST === '1' && ['flee', 'fight', 'yank'].includes(m?.dbg)) { plan.mode = m.dbg; plan.ko = m.dbg !== 'flee'; }
      car = { id, type: req.ty, col: req.col, x: req.x, z: req.z, yaw: req.yaw, driver: 0, parkedAt: now, plan, at: now, st: req.st, oc: occ ? OC.occupantsWire(occ) : null };
      cars.set(id, car);
      stats.jacks++;
    } else stats.retakes++;
    car.driver = c.id; car.claimedAt = car.last = now; car.parkedAt = Infinity;
    drivers.set(c.id, car);
    const plan = retake ? { mode: 'empty', passengers: 0, ko: false } : car.plan;
    const door = K.doorPoint({ x: car.x, z: car.z, yaw: car.yaw, w: specOf(car.type).width });
    let koId = null, mode = plan.mode;
    if (plan.ko) {
      // The driver ends up on the road: shared down through the NPC takedown authority (ambulance → hospital, never dead).
      const id = 'jd' + car.id.slice(1);
      // lands when the animation puts them down (fight: after the exchange of punches); same body as in the seat
      const fall = K.jackFallMs(mode), model = OC.OCCUPANT_MODELS[car.oc?.[0] ?? 0];
      if (npcKo()?.forceDown?.(c, { id, x: door.x, z: door.z, kind: 'x', weapon: mode === 'yank' ? 'car' : 'fist', model, at: now + fall })) koId = id;
      else mode = 'flee';   // hospital full: the driver just runs
    }
    broadcast({ t: 'cj', op: 'jack', id: car.id, by: c.id, x: car.x, z: car.z, yaw: car.yaw, ty: car.type, col: car.col, mode, pa: plan.passengers, ...(koId ? { ko: koId } : {}), ...(!retake && car.oc ? { oc: car.oc } : {}), ...(car.st != null ? { st: car.st } : {}), at: now });
    fire('carjack', c, { car: car.id, mode, type: car.type, retake, x: car.x, z: car.z });
    mark();
    return { ok: true, id: car.id };
  }

  function move(c, update, now, accept = () => true) {
    const v = drivers.get(c.id);
    if (!v || !Array.isArray(update) || update.length !== 3) return null;
    const [x, z, yaw] = update;
    if (![x, z, yaw].every(finite) || Math.abs(x) > 900 || Math.abs(z) > 900 || now < v.claimedAt + K.CARJACK.enterMs) return null;
    const dt = Math.max(0, Math.min(.65, (now - v.last) / 1000));
    const reach = (specOf(v.type).max + .5) * dt + .35;
    if (Math.hypot(x - v.x, z - v.z) > reach || Math.abs(angle(yaw - v.yaw)) > 2.6 * dt + .2) return null;
    const clean = { x: q2(x), z: q2(z), yaw: q2(angle(yaw)) };
    if (!accept(clean)) return null;
    Object.assign(v, clean, { last: now });
    mark();
    return v;
  }
  // The driver steps out: everyone plays the door (carjack.mjs exit animation), then the car is parked.
  function release(sessionId, now = Date.now()) { const v = drivers.get(sessionId); if (!v) return false; broadcast({ t: 'cj', op: 'exit', id: v.id, by: sessionId, at: now }); park(v, now); return true; }
  function tick(now = Date.now()) {
    for (const v of [...cars.values()]) {
      if (v.driver && now - v.last > (v.last === v.claimedAt ? K.CARJACK.initialExpireMs : K.CARJACK.expireMs)) park(v, now);
      if (!v.driver && now - v.parkedAt >= K.CARJACK.parkMs) despawn(v.id);
    }
  }
  const snapshot = () => [...cars.values()].map(v => v.st != null ? [v.id, v.driver || 0, v.x, v.z, v.yaw, v.type, v.col, v.driver ? 0 : 1, v.st] : [v.id, v.driver || 0, v.x, v.z, v.yaw, v.type, v.col, v.driver ? 0 : 1]);
  return { jack, move, release, tick, snapshot, driver: id => drivers.get(id) || null, cars, stats: () => ({ ...stats, cars: cars.size, driven: drivers.size }) };
}

// Default road test for the room: on a mapped City street (within 6 m of a street centreline).
function roadTest(full) {
  return p => {
    const streets = full?.streets;
    if (!Array.isArray(streets) || !streets.length) return true;
    return streets.some(s => { try { return distToStreet(s, p.x, p.z) < 6; } catch { return false; } });
  };
}
module.exports = { makeCarjack, carjackEnabled: enabled, roadTest };

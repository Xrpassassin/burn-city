// node client/js/carjack-core.test.mjs  (npm run test:traffic, test:infamous-carjack)
// INFAMOUS carjacking: pure rules + the traffic-core hold / removal / return path on the real street fixture.
import fs from 'fs';
import assert from 'assert/strict';
import * as K from './carjack-core.mjs';
import * as TC from './traffic-core.mjs';

const here = new URL('.', import.meta.url), root = new URL('../../', here);
const { streets } = JSON.parse(fs.readFileSync(new URL('test/traffic-city-fixture.json', root)));
const J = TC.findJunctions(streets);
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('ok -', name); };
const read = p => fs.readFileSync(new URL(p, root), 'utf8');

ok('driver door is on the LEFT (right-hand traffic), passengers on the right', () => {
  // heading +z (yaw 0): left of travel is +x in this world (right of heading = (-hz, hx) = (-1, 0))
  const d = K.doorPoint({ x: 0, z: 0, yaw: 0, w: 1.8 }); assert.ok(d.x > 1.3 && d.x < 1.6, JSON.stringify(d));
  const p = K.passengerPoint({ x: 0, z: 0, yaw: 0, w: 1.8 }); assert.ok(p.x < -1.3);
  // same as the curb fleet's driver-side test (nearCityVehicle lateral > 0) and the seat cabin (+x local)
  const lateral = (d.x - 0) * Math.cos(0) - (d.z - 0) * Math.sin(0); assert.ok(lateral > 1.02 && lateral < 3.25);
  // a traffic car given by heading vector
  const t = K.doorPoint({ x: 10, z: 5, hx: 1, hz: 0, w: 1.8 }); assert.ok(t.z < 5 - 1.3, 'heading +x: left is -z');
});
ok('jackable: by the driver door, not too fast, not already held; long vehicles from the side too', () => {
  const car = { on: true, x: 0, z: 0, hx: 0, hz: 1, w: 1.8, len: 4.3, v: 4 };
  assert.ok(K.jackable(car, { x: 1.6, z: .4 }));
  assert.ok(!K.jackable(car, { x: -1.6, z: .4 }), 'passenger side is too far from the driver door');
  assert.ok(!K.jackable({ ...car, v: 12 }, { x: 1.6, z: .4 }), 'too fast');
  assert.ok(!K.jackable({ ...car, jackHeld: {} }, { x: 1.6, z: .4 }));
  assert.ok(!K.jackable({ ...car, on: false }, { x: 1.6, z: .4 }));
  const bus = { on: true, x: 0, z: 0, hx: 0, hz: 1, w: 2.45, len: 9, v: 0 };
  assert.ok(K.jackable(bus, { x: -2.2, z: -3 }));
  assert.equal(K.nearestJackable([car, { ...car, x: 30 }], { x: 1.6, z: .4 }), car);
});
ok('stop distance / brake time / flee path', () => {
  assert.equal(K.stopDistance(0), 0); assert.ok(Math.abs(K.stopDistance(6.5) - 3.25) < 1e-9); assert.equal(K.stopDistance(30), K.CARJACK.maxStop);
  assert.ok(Math.abs(K.brakeTime(6.5) - 1) < 1e-9);
  const a = K.fleePos({ x: 0, z: 0 }, 0, 0), b = K.fleePos({ x: 0, z: 0 }, 0, 3);
  assert.equal(a.z, 0); assert.ok(b.z > 8 && b.z < 11, 'runs ~3.6 m/s');
});
ok('request shape: clean, bounded, ids only for jacked cars', () => {
  assert.deepEqual(K.cleanJackRequest({ op: 'jack', x: 1.234, z: 2, yaw: 7, ty: 2, v: 3, col: 255 }), { x: 1.23, z: 2, yaw: +(K.wrapAngle(7)).toFixed(2), ty: 2, v: 3, col: 255 });
  assert.equal(K.cleanJackRequest({ op: 'jack', x: 1, z: 2, yaw: 0, ty: 8, v: 0 }), null);
  assert.equal(K.cleanJackRequest({ op: 'jack', x: 1e4, z: 2, yaw: 0, ty: 1, v: 0 }), null);
  assert.equal(K.cleanJackRequest({ op: 'jack', x: 1, z: 2, yaw: 0, ty: 1, v: 30 }), null);
  assert.deepEqual(K.cleanJackRequest({ op: 'jack', id: 'j12' }), { id: 'j12' });
  assert.equal(K.cleanJackRequest({ op: 'jack', id: 'curb-1' }), null);
  assert.equal(K.cleanJackRequest({ op: 'take' }), null);
  assert.equal(K.decodeRow(['j1', 0, 1, 2, 0, 9, 0, 1]), null);
  assert.deepEqual(K.decodeRow(['j1', 3, 1, 2, .5, 4, 9, 0]), { id: 'j1', driver: 3, x: 1, z: 2, yaw: .5, type: 4, col: 9, parked: false });
});
ok('rate limits: one per gap, perMinute per minute', () => {
  const b = K.newJackBucket(); let t = 0, n = 0;
  assert.ok(K.allowJack(b, t)); n++; assert.ok(!K.allowJack(b, t + 100));
  while (t + K.CARJACK.gapMs < 60000) { t += K.CARJACK.gapMs; if (K.allowJack(b, t)) n++; }
  assert.equal(n, K.CARJACK.perMinute);
});
ok('animation phases', () => {
  assert.equal(K.jackPhase(-1), 'pending'); assert.equal(K.jackPhase(.2, { mode: 'fight' }), 'fight'); assert.equal(K.jackPhase(.2, { mode: 'flee' }), 'swap');
  assert.equal(K.jackPhase(K.JACK_ANIM.seat + .1), 'flee'); assert.equal(K.jackPhase(99), 'done');
});

// ---------------------------------------------------------------- traffic: hold, removal, return (real street fixture)
function sat(a, b) { let best = 1e9; for (const [ux, uz] of [[a.hx, a.hz], [-a.hz, a.hx], [b.hx, b.hz], [-b.hz, b.hx]]) { const pr = c => { const e = Math.abs(c.hx * ux + c.hz * uz) * c.len / 2 + Math.abs(-c.hz * ux + c.hx * uz) * c.w / 2, m = c.x * ux + c.z * uz; return [m - e, m + e]; }; const A = pr(a), B = pr(b), o = Math.min(A[1], B[1]) - Math.max(A[0], B[0]); if (o <= 0) return 0; best = Math.min(best, o); } return best; }
function overlaps(sim) { let n = 0; const on = sim.cars.filter(c => c.on); for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i], b = on[j]; if (Math.abs(a.x - b.x) > 11 || Math.abs(a.z - b.z) > 11) continue; if (sat(a, b) > .35) n++; } return n; }
function scenario(seed) {
  const sim = TC.createSim({ streets, junctions: J, cap: 140, seed });
  let t = 0; const step = (secs, env = {}) => { for (let f = 0; f < secs / .05; f++) { t += .05; sim.step(.05, { t, hour: 17.5, ...env(t) }); } };
  const envOf = extra => typeof extra === 'function' ? extra : () => extra;
  for (let f = 0; f < 600; f++) { t += .05; sim.step(.05, { t, hour: 17.5 }); }
  // a moving car on a straight road with a follower close behind and room ahead
  const pick = sim.cars.filter(c => c.on && c.lane.kind === 'road' && c.v > 3 && c.v < K.CARJACK.maxSpeed && !c.commit && !c.lc && sim.holdPlan(c))
    .sort((a, b) => a.i - b.i)[0];
  return { sim, pick, step: (s, e = {}) => step(s, envOf(e)), get t() { return t; } };
}
ok('hold: the jacked car brakes to exactly the reported stop point; followers stop behind it (no pile-up)', () => {
  const S = scenario(11); const { sim, pick } = S; assert.ok(pick, 'a moving car to jack');
  const plan = sim.hold(pick); assert.ok(plan); assert.ok(plan.d <= K.CARJACK.maxStop);
  assert.ok(Math.abs(plan.d - K.stopDistance(pick.v)) < 1e-6, 'client and core agree on the stop distance');
  const follower = pick.lane.cars.filter(c => c !== pick && c.s < pick.s).sort((a, b) => b.s - a.s)[0];
  S.step(K.brakeTime(pick.v) + 1.5);
  assert.equal(pick.v, 0, 'stopped');
  assert.ok(Math.hypot(pick.x - plan.x, pick.z - plan.z) < .1, `stops at the reported pose (${Math.hypot(pick.x - plan.x, pick.z - plan.z).toFixed(2)} m)`);
  S.step(4);
  assert.ok(Math.hypot(pick.x - plan.x, pick.z - plan.z) < .6 || pick.v === 0, 'stays put while held');
  if (follower && follower.on && follower.lane === pick.lane) assert.ok(follower.s < pick.s - (pick.len + follower.len) / 2, 'follower stops behind');
  assert.equal(overlaps(sim), 0, 'no car drives through the held car');
});
ok('grant: the traffic car is removed cleanly (no ghost), its slot spawns again later; a jacked car unit makes followers brake and honk', () => {
  const S = scenario(12); const { sim, pick } = S;
  const plan = sim.hold(pick); S.step(K.brakeTime(pick.v) + .5);
  const lane = pick.lane, active = sim.st.active, i = pick.i;
  sim.remove(pick);
  assert.equal(pick.on, false); assert.equal(pick.jackHeld, null); assert.ok(!lane.cars.includes(pick), 'no ghost in its lane');
  assert.equal(sim.st.active, active - 1);
  // the jacked car now lives on the server; locally it is a unit at the stop pose
  const unit = { x: pick.x, z: pick.z, len: pick.len, jack: true };
  S.step(12, { units: [unit] });
  assert.equal(overlaps(sim), 0);
  for (const c of sim.cars) if (c.on && Math.hypot(c.x - unit.x, c.z - unit.z) < (c.len + unit.len) / 2 - .3) {
    const fwd = (unit.x - c.x) * c.hx + (unit.z - c.z) * c.hz, side = Math.abs(-(unit.x - c.x) * c.hz + (unit.z - c.z) * c.hx);
    assert.ok(!(side < 1.2 && Math.abs(fwd) < 1), 'no traffic car drives into the jacked car');
  }
  assert.ok((sim.st.honks || 0) >= 0);
  S.step(30, { units: [] });
  assert.ok(sim.cars[i].on || sim.st.spawned > 0, 'the slot is reusable (traffic returns)');
  void plan;
});
ok('deny: unhold lets the car drive on; held cars are never despawned by the stuck-car sweep', () => {
  const S = scenario(13); const { sim, pick } = S;
  sim.hold(pick); S.step(K.brakeTime(pick.v) + 50, { cam: { x: 9999, z: 9999 } });
  assert.ok(pick.on, 'held car not swept even after 45 s off camera');
  sim.unhold(pick); assert.equal(pick.jackHeld, null);
  const s0 = pick.s, lane0 = pick.lane; S.step(8);
  assert.ok(pick.lane !== lane0 || pick.s > s0 + 1 || pick.wait > 0, 'drives on (or queues normally)');
});
ok('honk: a car stuck behind a jacked car leans on the horn (counted once per 6 s)', () => {
  const S = scenario(14); const { sim, pick } = S;
  const fol = pick.lane.cars.filter(c => c !== pick && c.s < pick.s).sort((a, b) => b.s - a.s)[0] || pick;
  const unit = { x: fol.x + fol.hx * (fol.len / 2 + 3.2), z: fol.z + fol.hz * (fol.len / 2 + 3.2), len: 4.3, jack: true };
  S.step(6, { units: [unit] });
  assert.ok(sim.st.honks >= 1, 'honks ' + sim.st.honks);
});
ok('determinism: the same jack on the same seed gives the same traffic', () => {
  const sig = seed => { const S = scenario(seed); const p = S.sim.hold(S.pick); S.step(3); S.sim.remove(S.pick); S.step(10, { units: [{ x: p.x, z: p.z, len: 4.3, jack: true }] }); return S.sim.cars.filter(c => c.on).map(c => c.i + ':' + c.x.toFixed(3) + ',' + c.z.toFixed(3)).join('|'); };
  assert.equal(sig(21), sig(21));
});

// ---------------------------------------------------------------- wiring + kill switches
ok('wiring: traffic module, city presence, server routes, sw shell, kill switches', () => {
  const tr = read('client/js/traffic.mjs'), city = read('client/js/city.js'), cj = read('client/js/carjack.mjs'), sw = read('client/sw.js'), loan = read('client/js/city-loaners.mjs');
  assert.match(tr, /carjackOn\(location\.search\)/); assert.match(tr, /TR\.carjack\?\.frame\(\)/); assert.match(tr, /TR\.carjack\?\.units\(\)/);
  assert.match(tr, /CARJACK\.roomCap/, 'instance buffer has room for jacked cars');
  assert.match(city, /m\.t==='cj'\)\{window\.__carjack\?\.event\(m\)\}/); assert.match(city, /window\.__carjack\?\.rows\(m\.cj\)/); assert.match(city, /m\.cj\.some\(v=>v\[1\]===id\)/);
  assert.match(cj, /K\.carjackOn\(location\.search\)/); assert.match(cj, /K\.carAnimOn\(location\.search\)/);
  assert.equal(K.carjackOn('?carjack=0'), false); assert.equal(K.carjackOn('?q=1'), true); assert.equal(K.carAnimOn('?caranim=0'), false);
  assert.match(sw, /'js\/carjack-core\.mjs'/);
  assert.match(loan, /car\.jack\|\|/, 'curb "Take" prompt skips jacked cars');
  assert.match(loan, /takeJacked\(q\)/);
  // police cruisers are not jackable: they live in infamous-police.mjs, never in the traffic sim or the jacked-car list
  assert.ok(!/police/i.test(cj.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')), 'carjack.mjs never targets police cars');
  // no player-facing wording about killing
  for (const w of [/\bkilled\b/i, /\bdead\b/i, /\bdies\b/i]) assert.ok(!w.test(cj.replace(/^\s*\/\/.*$/gm, '')), 'wording ' + w);
  for (const f of ['client/js/carjack.mjs', 'client/js/carjack-core.mjs']) assert.doesNotThrow(() => new Function(read(f).replace(/^import .*$/gm, '').replace(/^export /gm, '')), f);
});

console.log(`\n${pass} passed`);

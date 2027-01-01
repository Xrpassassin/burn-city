'use strict';
// INFAMOUS carjacking: server authority (who jacked which car), the crime hooks (pursuit / heat, 'vehicle-taken',
// 'crime' kind 'carjack'), the driver knocked out through the NPC takedown flow, drive validation, abandon → park →
// despawn, late-join snapshot, anti-abuse (reach, speed, shape, rate limits, room cap) and the kill switch.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeCarjack, carjackEnabled } = require('./city-carjack');
const { makeWanted } = require('./city-wanted');
const { makeNpcTakedown } = require('./city-npc-takedown');
const K = require('../client/js/carjack-core.mjs');

const P = (id, x, z, t = 1000) => ({ id, x, y: 0, z, md: 'w', seen: true, posAt: t, acct: 'r' + id, ws: {} });
function setup({ withKo = true } = {}) {
  const a = P(1, 4, 54), b = P(2, 30, 54);
  const clients = new Map([[1, a], [2, b]]);
  const sent = [], hooks = [], wEvents = [], koSent = [];
  let cj = null;
  const W = makeWanted(clients, e => wEvents.push(e), () => {}, { citywide: true, canDrive: c => !!cj?.driver(c.id), onEvent: (t, d) => hooks.push([t, d]), pulse: true });
  const ko = withKo ? makeNpcTakedown({ clients, broadcast: o => koSent.push(o), wanted: () => W, driver: c => cj?.driver(c.id) || null, onEvent: (t, d) => hooks.push([t, d]) }) : null;
  cj = makeCarjack({ clients, wanted: () => W, broadcast: o => sent.push(o), npcKo: () => ko, onEvent: (t, d) => hooks.push([t, d]) });
  return { a, b, W, ko, cj, sent, hooks, wEvents, koSent, clients };
}
const req = (c, extra = {}) => ({ t: 'cj', op: 'jack', x: c.x + 2.2, z: c.z + .5, yaw: 0, ty: 0, v: 0, col: 0x8a1020, ...extra });
const fresh = (c, t) => { c.posAt = t; return c; };

test('a jack is granted by the server, starts a pursuit, fires the hooks and is broadcast to the room', () => {
  const { a, W, cj, sent, hooks } = setup();
  const r = cj.jack(a, req(a), 1200);
  assert.equal(r.ok, true); assert.match(r.id, /^j\d+$/);
  assert.ok(W.position(a), 'jacking starts INFAMOUS');
  const ev = sent.find(e => e.op === 'jack');
  assert.equal(ev.t, 'cj'); assert.equal(ev.id, r.id); assert.equal(ev.by, 1); assert.equal(ev.ty, 0); assert.equal(ev.col, 0x8a1020);
  assert.ok(['flee', 'fight'].includes(ev.mode), 'stopped car: driver flees or fights back');
  assert.equal(cj.driver(1).id, r.id);
  const taken = hooks.find(h => h[0] === 'vehicle-taken'); assert.ok(taken); assert.equal(taken[1].carjack, 1);
  assert.ok(hooks.some(h => h[0] === 'crime' && h[1].kind === 'carjack'));
  assert.ok(hooks.some(h => h[0] === 'carjack' && h[1].car === r.id));
  assert.ok(hooks.some(h => h[0] === 'wanted-start' && h[1].why === 'carjack'));
  for (const [, d] of hooks) assert.ok(!Object.keys(d).some(k => /xrp|burn|pay|money|amount|price/i.test(k)), 'facts only, never money');
  // late joiners: snapshot row [id, driver, x, z, yaw, type, colour, parked]
  const row = cj.snapshot()[0];
  assert.deepEqual(K.decodeRow(row), { id: r.id, driver: 1, x: a.x + 2.2, z: a.z + .5, yaw: 0, type: 0, col: 0x8a1020, parked: false });
});

test('jacking a moving car yanks the driver out: knocked out through the shared takedown flow (hospital, never dead)', () => {
  const { a, cj, sent, ko, koSent, hooks } = setup();
  const r = cj.jack(a, req(a, { v: 6 }), 1200);
  assert.equal(r.ok, true);
  const ev = sent.find(e => e.op === 'jack');
  assert.equal(ev.mode, 'yank'); assert.equal(ev.ko, 'jd' + r.id.slice(1));
  ko.tick(1200); assert.equal(koSent.length, 0, 'the driver goes down on the animation beat, not before');
  ko.tick(1200 + 2000);
  const down = koSent.find(e => e.op === 'down'); assert.ok(down); assert.equal(down.id, ev.ko); assert.equal(down.q, 0); assert.equal(down.w, 'car');
  assert.ok(hooks.some(h => h[0] === 'npc-hospitalized' && h[1].carjack));
  assert.equal(ko.snapshot(1200 + 3000)[0][0], ev.ko, 'late joiners see the driver lying there');
});

test('inside a pursuit every new jack raises heat; re-entering an abandoned jacked car does not', () => {
  const { a, W, cj, wEvents } = setup();
  cj.jack(a, req(a), 1200);
  const h0 = wEvents.filter(e => e.id === 1 && e.active).at(-1).heat;
  cj.release(1, 1500);
  fresh(a, 8000); const r2 = cj.jack(a, req(a, { x: a.x - 2.2 }), 8000);
  assert.equal(r2.ok, true);
  const h1 = wEvents.filter(e => e.id === 1 && e.active).at(-1).heat;
  assert.ok(h1 > h0, 'heat +1');
  cj.release(1, 8500);
  fresh(a, 9000); const back = cj.jack(a, { t: 'cj', op: 'jack', id: r2.id }, 9000);
  assert.equal(back.ok, true, 'retake an abandoned jacked car (no rate limit)');
  assert.equal(wEvents.filter(e => e.id === 1 && e.active).at(-1).heat, h1, 'no heat for getting back in');
  assert.ok(W.position(a));
});

test('drive poses: none before the seat animation, bounded speed and turn, then everyone sees the move', () => {
  const { a, cj } = setup();
  const { id } = cj.jack(a, req(a), 1200);
  const car = cj.driver(1);
  assert.equal(cj.move(a, [car.x, car.z + 1, 0], 1300), null, 'still in the seat animation');
  assert.ok(cj.move(a, [car.x, car.z + 3, 0], 1200 + K.CARJACK.enterMs + 200));
  assert.equal(cj.move(a, [car.x + 200, car.z, 0], 1200 + K.CARJACK.enterMs + 500), null, 'teleport');
  assert.equal(cj.move(a, [car.x, car.z, 3], 1200 + K.CARJACK.enterMs + 520), null, 'spin');
  assert.equal(cj.snapshot().find(r => r[0] === id)[3], 54.5 + 3);
});

test('abandoned: parked for everyone, then despawns; a pursuit that ends or a disconnect parks it too', () => {
  const { a, cj } = setup();
  const { id } = cj.jack(a, req(a), 1200);
  assert.equal(cj.release(1, 2000), true);
  let row = K.decodeRow(cj.snapshot()[0]); assert.equal(row.parked, true); assert.equal(row.driver, 0);
  cj.tick(2000 + K.CARJACK.parkMs - 1); assert.equal(cj.snapshot().length, 1);
  cj.tick(2000 + K.CARJACK.parkMs); assert.equal(cj.snapshot().length, 0, 'despawned');
  assert.equal(cj.driver(1), null);
  // a driver that stops sending poses is parked by the tick
  const s = setup(); s.cj.jack(s.a, req(s.a), 1200);
  s.cj.tick(1200 + K.CARJACK.initialExpireMs + 1);
  assert.equal(K.decodeRow(s.cj.snapshot()[0]).parked, true);
  void id;
});

test('anti-abuse: shape, walking, reach, speed, road, rate limits, one car per player, room cap', () => {
  const { a, b, cj } = setup();
  assert.equal(cj.jack(a, { op: 'jack', x: 'x' }, 1200), 'shape');
  assert.equal(cj.jack(a, req(a, { ty: 9 }), 1200), 'shape');
  assert.equal(cj.jack(a, req(a, { v: 15 }), 1200), 'shape', 'too fast to jack');
  assert.equal(cj.jack(a, { op: 'jack', id: 'curb-3' }, 1200), 'shape', 'curb cars use their own lease');
  assert.equal(cj.jack(a, req(a, { x: a.x + 20 }), 1200), 'reach');
  assert.equal(cj.jack({ ...a }, req(a), 1200), 'walking', 'only the connected client');
  const stale = setup(); stale.a.posAt = -5000; assert.equal(stale.cj.jack(stale.a, req(stale.a), 1200), 'walking');
  const boat = setup(); boat.a.b = 1; assert.equal(boat.cj.jack(boat.a, req(boat.a), 1200), 'walking');
  const off = setup(); const offRoad = makeCarjack({ clients: off.clients, wanted: () => off.W, onRoad: () => false });
  assert.equal(offRoad.jack(off.a, req(off.a), 1200), 'road');
  assert.equal(cj.jack(a, req(a), 1200).ok, true);
  assert.equal(cj.jack(a, req(a), 1300), 'driving', 'one jacked car at a time');
  cj.release(1, 1400);
  fresh(a, 2000); assert.equal(cj.jack(a, req(a), 2000), 'rate', 'one jack per 6 s');
  // per-minute cap
  let t = 2000, ok = 1;
  for (let i = 0; i < 6; i++) { t += K.CARJACK.gapMs; fresh(a, t); const r = cj.jack(a, req(a), t); if (r.ok) { ok++; cj.release(1, t + 1); } }
  assert.equal(ok, K.CARJACK.perMinute, 'at most perMinute jacks a minute');
  // someone else can't take a car that is being driven
  const s2 = setup(); const g = s2.cj.jack(s2.a, req(s2.a), 1200);
  s2.b.x = s2.a.x; s2.b.z = s2.a.z; assert.equal(s2.cj.jack(s2.b, { op: 'jack', id: g.id }, 1200), 'taken');
  // room cap: the oldest parked car makes room; when every car is being driven the room is full
  const s3 = setup(); const fake = { position: c => c, carjack: () => true };
  const room = makeCarjack({ clients: s3.clients, wanted: () => fake });
  const many = []; for (let i = 0; i < 14; i++) { const c = P(100 + i, 4, 54); s3.clients.set(c.id, c); many.push(c); }
  for (let i = 0; i < K.CARJACK.roomCap; i++) assert.equal(room.jack(many[i], req(many[i]), 1200).ok, true);
  assert.equal(room.jack(many[10], req(many[10]), 1200), 'full', 'all driven');
  room.release(many[0].id, 1300);
  const r = room.jack(many[11], req(many[11]), 1300); assert.equal(r.ok, true, 'oldest parked car despawns to make room');
  assert.equal(room.snapshot().length, K.CARJACK.roomCap);
  assert.equal(room.stats().despawned, 1);
});

test('hospital full: a fight-back / yank driver just flees (no KO broadcast)', () => {
  const { a, cj, ko, sent } = setup();
  ko.forceDown = () => false;
  cj.jack(a, req(a, { v: 6 }), 1200);
  const ev = sent.find(e => e.op === 'jack'); assert.equal(ev.mode, 'flee'); assert.equal(ev.ko, undefined);
});

test('kill switch and wiring', () => {
  assert.equal(carjackEnabled({ CITY_CARJACK: '0' }), false);
  assert.equal(carjackEnabled({}), true);
  const src = require('fs').readFileSync(require('path').join(__dirname, 'city.js'), 'utf8');
  assert.match(src, /carjackEnabled\(\)/); assert.match(src, /m\.t === 'cj'/); assert.match(src, /cj:room\.carjack\.snapshot\(\)/);
  assert.match(src, /canDrive:c=>!!room\.vehicles\?\.driver\(c\.id\)\|\|!!room\.carjack\?\.driver\(c\.id\)/);
  assert.match(src, /room\.carjack\?\.release\(id,now\)/, 'disconnect parks the car');
});

test('plan is deterministic and covers flee / fight / yank, passengers by type', () => {
  const modes = new Set(), pax = new Set();
  for (let s = 1; s <= 40; s++) { const p = K.jackPlan(s, 0, 0); modes.add(p.mode); pax.add(p.passengers); assert.deepEqual(p, K.jackPlan(s, 0, 0)); }
  assert.ok(modes.has('flee') && modes.has('fight')); assert.ok(pax.has(0) && pax.has(1));
  assert.equal(K.jackPlan(3, 5, 0).mode, 'yank');
  for (let s = 1; s < 20; s++) assert.equal(K.jackPlan(s, 0, 7).passengers, 0, 'no bus passengers bail (yet)');
});

'use strict';
// NPC takedowns: server authority (who is down), shared broadcast, timeline expiry, anti-abuse, and the INFAMOUS
// crime hook (assault starts a pursuit / raises heat; 'npc-hospitalized' event for the economy, no money).
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeNpcTakedown } = require('./city-npc-takedown');
const { makeWanted } = require('./city-wanted');
const K = require('../client/js/npc-takedown-core.mjs');

const P = (id, x, z) => ({ id, x, y: 0, z, md: 'w', seen: true, posAt: 1000, acct: 'r' + id, ws: {} });
function setup({ withWanted = true, driving = new Set() } = {}) {
  const a = P(1, 4, 54), b = P(2, 30, 54);
  const clients = new Map([[1, a], [2, b]]);
  const sent = [], replies = [], hooks = [], wEvents = [];
  const W = withWanted ? makeWanted(clients, e => wEvents.push(e), () => {}, { citywide: true, canDrive: c => driving.has(c.id), onEvent: (t, d) => hooks.push([t, d]), pulse: true }) : null;
  const ko = makeNpcTakedown({ clients, broadcast: o => sent.push(o), reply: (c, o) => replies.push([c.id, o]), wanted: () => W, driver: c => driving.has(c.id) ? { x: c.x, z: c.z } : null, onEvent: (t, d) => hooks.push([t, d]) });
  return { a, b, W, ko, sent, replies, hooks, wEvents };
}
const punch = (ko, c, id, now, extra = {}) => ko.handle(c, { t: 'nko', id, k: 'c', x: c.x + .8, z: c.z + .8, w: 'fist', ...extra }, now);

test('two punches knock a citizen down; every client gets the same down event, then hospital → back up', () => {
  const { a, ko, sent, hooks } = setup();
  assert.equal(punch(ko, a, 'resident-3', 1400), null);
  assert.deepEqual(sent.map(e => e.op), ['hit']);
  assert.equal(punch(ko, a, 'resident-3', 1800), null);
  const down = sent.at(-1);
  assert.equal(down.op, 'down'); assert.equal(down.id, 'resident-3'); assert.equal(down.by, 1); assert.equal(down.q, 0);
  assert.ok(Number.isFinite(down.x) && Number.isFinite(down.yaw));
  assert.equal(punch(ko, a, 'resident-3', 2200), 'down', 'a down NPC cannot be hit again');
  const hosp = hooks.find(h => h[0] === 'npc-hospitalized');
  assert.ok(hosp, 'economy hook'); assert.equal(hosp[1].npc, 'resident-3'); assert.equal(hosp[1].acct, 'r1'); assert.equal(hosp[1].weapon, 'fist');
  assert.ok(!Object.keys(hosp[1]).some(k => /xrp|burn|pay|money|amount/i.test(k)), 'facts only, never money');
  // a player who joins mid-timeline gets it in the welcome
  const snap = ko.snapshot(1800 + 5000);
  assert.equal(snap.length, 1); assert.equal(snap[0][0], 'resident-3'); assert.equal(snap[0][4], 5000);
  ko.tick(1800 + K.KO.respawnMs - 1); assert.equal(ko.snapshot().length, 1);
  ko.tick(1800 + K.KO.respawnMs); assert.equal(sent.at(-1).op, 'up'); assert.equal(ko.snapshot().length, 0);
});

test('key story NPCs are knocked out and get up in place quickly; no hospital event', () => {
  const { a, ko, sent, hooks } = setup();
  ko.handle(a, { id: 'marshal-vale', k: 'n', x: 5, z: 55, w: 'fist' }, 1400);
  ko.handle(a, { id: 'marshal-vale', k: 'n', x: 5, z: 55, w: 'fist' }, 1800);
  assert.equal(sent.at(-1).q, 1);
  assert.ok(!hooks.some(h => h[0] === 'npc-hospitalized')); assert.ok(hooks.some(h => h[0] === 'npc-knocked-out'));
  ko.tick(1800 + K.KO.quickUpMs + K.KO.getUpMs); assert.equal(sent.at(-1).op, 'up');
});

test('event crews / travellers are namespaced per attacker (they only exist on that client); car hits need a car', () => {
  const { a, ko, sent } = setup();
  assert.equal(ko.handle(a, { id: 'e4', k: 'x', x: 5, z: 55, w: 'car', s: 14 }, 1000), 'pose', 'not driving');
  assert.equal(sent.length, 0);
  const s2 = setup({ driving: new Set([1]) });
  assert.equal(s2.ko.handle(s2.a, { id: 'e4', k: 'x', x: 5, z: 55, w: 'car', s: 3 }, 1000), 'weak', 'a bump at walking pace is not a hit');
  assert.equal(s2.ko.handle(s2.a, { id: 'e4', k: 'x', x: 5, z: 55, w: 'car', s: 14, m: 'patrol-officer' }, 2000), null);
  assert.equal(s2.sent[0].id, 'x1.e4'); assert.equal(s2.sent[0].m, 'patrol-officer'); assert.equal(s2.sent[0].op, 'down');
  s2.b.x = 5; s2.b.z = 55;
  assert.equal(s2.ko.handle(s2.b, { id: 'e4', k: 'c', x: 5, z: 55, w: 'fist' }, 2000), null, "another player's e4 is a different person");
});

test('anti-abuse: reach, stale pose, shape, rate, guns need INFAMOUS, downs per minute, room cap', () => {
  const { a, ko, sent, replies } = setup();
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'c', x: 40, z: 54, w: 'fist' }, 1000), 'reach');
  assert.equal(ko.handle(a, { id: 'a b', k: 'c', x: 4, z: 54, w: 'fist' }, 1000), 'shape');
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'q', x: 4, z: 54, w: 'fist' }, 1000), 'shape');
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'c', x: 4, z: 54, w: 'rocket' }, 1000), 'shape');
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'c', x: 9999, z: 54, w: 'fist' }, 1000), 'bounds');
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'c', x: 4, z: 54, w: 'pulse' }, 1500), 'unarmed');
  assert.equal(ko.handle(a, { id: 'resident-1', k: 'c', x: 4, z: 54, w: 'baton' }, 2000), 'unarmed');
  assert.equal(punch(ko, a, 'resident-1', 2100), 'rate', 'rate counts rejected weapons too');
  assert.equal(ko.handle({ ...a }, { id: 'resident-1', k: 'c', x: 4, z: 54, w: 'fist' }, 1000), 'client', 'only the connected client object');
  assert.equal(punch(ko, a, 'resident-1', 3000), null);
  assert.equal(punch(ko, a, 'resident-1', 3100), 'rate');
  assert.equal(ko.handle({ ...a, posAt: -99999 }, {}, 1000), 'client');
  const stale = setup(); stale.a.posAt = -9000; assert.equal(punch(stale.ko, stale.a, 'resident-1', 1000), 'stale');
  // downs per minute: a Lancer would one-shot, use the car (driving) to knock many down fast
  const d = setup({ driving: new Set([1]) });
  let t = 1000, downs = 0;
  for (let i = 0; i < 20; i++) { t += 1000; d.a.posAt = t; d.ko.handle(d.a, { id: 'resident-' + i, k: 'c', x: 5, z: 55, w: 'car', s: 15 }, t); }
  downs = d.sent.filter(e => e.op === 'down').length;
  assert.equal(downs, K.LIMITS.downsPerMin, 'capped per minute');
  assert.ok(d.replies.some(([, o]) => o.op === 'busy'));
  void sent; void replies;
});

test('assault is a crime: off INFAMOUS it starts a pursuit, inside it raises heat; hospitalized crime on the down', () => {
  const { a, W, ko, hooks, wEvents } = setup();
  W.handle; // citywide wanted authority
  punch(ko, a, 'resident-5', 1000);
  assert.ok(W.position(a), 'assault started a pursuit');
  const start = hooks.find(h => h[0] === 'wanted-start'); assert.equal(start[1].why, 'assault');
  assert.ok(hooks.some(h => h[0] === 'crime' && h[1].kind === 'assault' && h[1].npc === 'resident-5'));
  const heat0 = wEvents.filter(e => e.t === 'wanted' && e.id === 1).at(-1).heat;
  punch(ko, a, 'resident-5', 4500);
  assert.ok(hooks.some(h => h[0] === 'crime' && h[1].kind === 'hospitalized' && h[1].npc === 'resident-5'));
  const heat1 = wEvents.filter(e => e.t === 'wanted' && e.id === 1).at(-1).heat;
  assert.ok(heat1 > heat0, 'heat rose ' + heat0 + ' → ' + heat1);
});

test('no INFAMOUS room: takedowns still sync (no crime, no throw)', () => {
  const { a, ko, sent } = setup({ withWanted: false });
  punch(ko, a, 'shopper-2', 1400); punch(ko, a, 'shopper-2', 1800);
  assert.equal(sent.at(-1).op, 'down');
  assert.equal(ko.stats().down, 1);
});

test('room cap: when BURN CITY MEDICAL is full the hit lands but nobody else goes down', () => {
  const clients = new Map(), sent = [], replies = [];
  const ko = makeNpcTakedown({ clients, broadcast: o => sent.push(o), reply: (c, o) => replies.push(o), driver: c => ({ x: c.x, z: c.z }) });
  let t = 1000, n = 0;
  for (let p = 0; p < 6; p++) { const c = P(10 + p, 4, 54); clients.set(c.id, c);
    for (let i = 0; i < K.LIMITS.downsPerMin; i++) { t += 300; c.posAt = t; ko.handle(c, { id: 'resident-' + (n++), k: 'c', x: 5, z: 55, w: 'car', s: 15 }, t); } }
  assert.equal(ko.stats().down, K.LIMITS.roomDown);
  assert.ok(replies.some(o => o.op === 'busy'));
});

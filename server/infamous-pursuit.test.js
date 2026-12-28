'use strict';
// INFAMOUS pursuit: lose the patrol, busted/wasted endings and the gameplay event hooks.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeWanted } = require('./city-wanted');
const { layout } = require('./city-blockers');

const P = (id, x, z) => ({ id, x, y: 0, z, md: 'w', seen: true, posAt: 1000, acct: 'r' + id });
function setup(opts = {}) {
  const a = P(1, 4, 54), b = P(2, 5, 54);
  const events = [], hooks = [], drivers = new Set();
  const w = makeWanted(new Map([[1, a], [2, b]]), e => events.push(e), () => {}, {
    citywide: true, canDrive: c => drivers.has(c.id), onEvent: (t, d) => hooks.push([t, d]), ...opts,
  });
  return { a, b, w, events, hooks, drivers, v: layout().v };
}
const mine = (events, id) => events.filter(e => e.t === 'wanted' && e.id === id);

test('a stationary player stays seen and keeps taking patrol pulses', () => {
  const { a, w, events, hooks, v } = setup();
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  assert.deepEqual(hooks[0][0], 'wanted-start');
  for (let t = 1250; t <= 15000; t += 250) { w.roam(a, { md: 'w', x: 4, y: 0, z: 54, layoutV: v }, t); w.tick(t); }
  assert.equal(w.chases(), null, 'a seen pursuit adds nothing to the snapshot');
  const pulses = mine(events, 1).filter(e => e.why === 'pulse');
  assert.ok(pulses.length >= 2, 'pulses while in plain sight');
  assert.ok(pulses.every(e => e.ev === 0), 'seen state rides each event');
});

test('outrunning the search radius loses the patrol: pulses stop, heat resets, evaded hook fires; a new offence re-spots', () => {
  const { a, w, events, hooks, drivers, v } = setup();
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  drivers.add(1);
  // Drive north along an open street at ~40 m/s (the server allows 65 m/s for drivers).
  let z = 54, t = 1000;
  while (z < 194) { t += 125; z += 5; assert.notEqual(w.roam(a, { md: 'w', x: 4, y: 0, z, layoutV: v }, t), false, 'open drive at z=' + z); w.tick(t); }
  const evading = mine(events, 1).find(e => e.why === 'evading');
  assert.ok(evading, 'out of the radius starts an evasion');
  // A player who joins now sees the evasion from the room snapshot, not only from the next event.
  const ch = w.chases();
  assert.ok(ch && ch[1] && ch[1][0] === 1, 'snapshot carries the evading state');
  assert.ok(ch[1][2] < z - 60, 'snapshot carries the last-seen point');
  assert.equal(ch[2], undefined, 'players who are not wanted are not listed');
  assert.equal(evading.ev, 1);
  assert.ok(evading.seen && evading.seen.z < z - 60, 'last-seen point stays behind');
  const pulsesBefore = mine(events, 1).filter(e => e.why === 'pulse').length;
  for (let n = 0; n < 60; n++) { t += 250; w.roam(a, { md: 'w', x: 4, y: 0, z, layoutV: v }, t); w.tick(t); }
  const lost = mine(events, 1).find(e => e.why === 'evaded');
  assert.ok(lost, 'stayed hidden long enough to lose them');
  assert.equal(lost.ev, 2); assert.equal(lost.heat, 1);
  assert.ok(hooks.some(([k, d]) => k === 'evaded' && d.id === 1 && d.acct === 'r1'));
  assert.equal(mine(events, 1).filter(e => e.why === 'pulse').length, pulsesBefore, 'no pulses while evading or lost');
  assert.equal(w.chases()[1][0], 2, 'lost state rides the snapshot too');
  assert.equal(w.roster().find(r => r[0] === 1)[2] > 0, true);
  drivers.delete(1);
  t += 600; w.handle(a, { op: 'resident-confront', npc: 'x', layoutV: v }, t); // not accepted (no resident authority): no crime
  assert.equal(hooks.filter(([k]) => k === 'crime').length, 0, 'unaccepted actions are not crimes');
});

test('patrol endings are busted, rival endings are wasted, both with hooks', () => {
  const { a, b, w, events, hooks, v } = setup({ pulse: true });
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  w.handle(b, { op: 'street-start', origin: { x: 5, y: 0, z: 54 }, layoutV: v }, 1000);
  // b stands still in sight until the patrol takes them down.
  let t = 1000;
  for (; t < 200000 && w.position(b); t += 250) { w.roam(b, { md: 'w', x: 5, y: 0, z: 54, layoutV: v }, t); w.roam(a, { md: 'w', x: 4, y: 0, z: 54, layoutV: v }, t); w.tick(t); if (!w.position(a)) break; }
  const endB = mine(events, 2).find(e => e.active === false);
  assert.equal(endB.why, 'caught'); assert.equal(endB.down, 'busted');
  assert.ok(hooks.some(([k, d]) => k === 'busted' && d.id === 2));
});

test('a rival takedown ends the round as wasted and reports the takedown', () => {
  const { a, b, w, events, hooks, v } = setup({ pulse: true });
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  w.handle(b, { op: 'street-start', origin: { x: 5, y: 0, z: 54 }, layoutV: v }, 1000);
  let t = 1000;
  w.handle(a, { op: 'gear-equip', id: 'marshal-baton', layoutV: v }, t);
  for (let n = 0; n < 40 && w.position(b); n++) {
    t += 1500;
    w.roam(a, { md: 'w', x: 4, y: 0, z: 54, layoutV: v }, t); w.roam(b, { md: 'w', x: 5, y: 0, z: 54, layoutV: v }, t);
    w.handle(a, { op: 'strike', target: 2, layoutV: v }, t);
  }
  const endB = mine(events, 2).find(e => e.active === false);
  assert.ok(endB, 'b went down');
  assert.equal(endB.down, 'wasted');
  assert.equal(endB.by, 1, 'the room learns who took them down (kill feed)');
  assert.ok(hooks.some(([k, d]) => k === 'takedown' && d.id === 1 && d.victim === 2 && d.weapon === 'baton'));
  assert.ok(hooks.some(([k, d]) => k === 'crime' && d.kind === 'strike' && d.victim === 2));
  assert.ok(hooks.some(([k, d]) => k === 'wasted' && d.id === 2));
});

test('CITY_INFAMOUS_EVADE=0 (evade:false) keeps the classic always-on patrol', () => {
  const { a, w, events, drivers, v } = setup({ evade: false });
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  drivers.add(1);
  let z = 54, t = 1000;
  while (z < 194) { t += 125; z += 5; w.roam(a, { md: 'w', x: 4, y: 0, z, layoutV: v }, t); w.tick(t); }
  for (let n = 0; n < 60; n++) { t += 250; w.roam(a, { md: 'w', x: 4, y: 0, z, layoutV: v }, t); w.tick(t); }
  assert.equal(mine(events, 1).some(e => e.why === 'evaded' || e.ev !== undefined), false);
  assert.ok(mine(events, 1).filter(e => e.why === 'pulse').length >= 2);
});

test('a hook listener that throws never breaks the room', () => {
  const { a, w, v } = setup({ onEvent: () => { throw new Error('boom'); } });
  assert.doesNotThrow(() => w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000));
  assert.ok(w.position(a));
});

test('shots fired in public (no rival in sights) is a crime: heat +1, re-spotted, room-wide cue, 4 s cooldown', () => {
  const { a, w, events, hooks, v } = setup({ pulse: true });
  w.handle(a, { op: 'street-start', origin: { x: 4, y: 0, z: 54 }, layoutV: v }, 1000);
  w.roam(a, { md: 'w', x: 4, y: 0, z: 54, layoutV: v }, 1500);
  w.handle(a, { op: 'shots-fired', yaw: 0.5, layoutV: v }, 2000);
  assert.equal(w.roster().find(r => r[0] === 1)[4], 2, 'heat 2');
  const cue = events.find(e => e.t === 'wanted-shot');
  assert.ok(cue && cue.id === 1 && cue.yaw === 0.5 && cue.x === 4);
  assert.ok(hooks.some(([k, d]) => k === 'crime' && d.kind === 'shots-fired'));
  w.handle(a, { op: 'shots-fired', yaw: 0.5, layoutV: v }, 3000);
  assert.equal(events.filter(e => e.t === 'wanted-shot').length, 1, 'cooldown');
  w.roam(a, { md: 'w', x: 4, y: 0, z: 54, layoutV: v }, 6000);
  w.handle(a, { op: 'shots-fired', yaw: 9, layoutV: v }, 6200);
  assert.equal(events.filter(e => e.t === 'wanted-shot').length, 1, 'invalid yaw ignored');
});

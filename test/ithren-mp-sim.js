'use strict';
// Ithren / Dawnmere presence: join, shard cap, chunk interest, reconnect, chat.
// Also proves existing tron/zombie rooms (findRoom + Room.step/snapshot) stay unaffected.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Ithren = require('../server/ithren');
const { Room } = require('../server/game');

function mockWs() {
  const sent = [];
  const ws = {
    readyState: 1,
    bufferedAmount: 0,
    sent,
    handlers: {},
    send(s) { sent.push(typeof s === 'string' ? JSON.parse(s) : s); },
    close(code, reason) { this.readyState = 3; this.closeCode = code; this.closeReason = reason; if (this.handlers.close) this.handlers.close(); },
    on(ev, fn) { this.handlers[ev] = fn; },
    emit(ev, data) { if (this.handlers[ev]) this.handlers[ev](data); }
  };
  return ws;
}

function findRoom(rooms, mode) {
  let r = rooms[mode].find(x => !x.full);
  if (!r) { r = new Room(rooms._seq++, mode); rooms[mode].push(r); }
  return r;
}

Ithren.reset();

// --- isolation: rooms map stays tron/zombie-only even while ithren is busy
const rooms = { tron: [], zombie: [], _seq: 1 };
const z0 = findRoom(rooms, 'zombie');
const t0 = findRoom(rooms, 'tron');
assert.equal(rooms.zombie.length, 1);
assert.equal(rooms.tron.length, 1);
assert.doesNotThrow(() => z0.step(1 / 30));
assert.doesNotThrow(() => t0.step(1 / 30));
const zSnap = z0.snapshot();
const tSnap = t0.snapshot();
assert.ok(zSnap && typeof zSnap === 'object');
assert.ok(tSnap && typeof tSnap === 'object');

// --- join + init
const a = mockWs(), b = mockWs();
const pa = Ithren.attach(a, new URL('http://x/?mode=ithren'));
const pb = Ithren.attach(b, new URL('http://x/?mode=ithren'));
assert.ok(pa && pb);
assert.notEqual(pa.id, pb.id);
assert.equal(pa.shard.id, pb.shard.id);
assert.equal(a.sent[0].t, 'ithren');
assert.equal(a.sent[0].e, 'init');
assert.equal(a.sent[0].cap, 24);
assert.equal(a.sent[0].hz, 10);
assert.ok(a.sent[0].rk);
assert.equal(Ithren.shards.length, 1);
assert.equal(Ithren.shards[0].live().length, 2);

// existing rooms unchanged by ithren joins
assert.equal(rooms.zombie.length, 1);
assert.equal(rooms.tron.length, 1);
assert.equal(rooms.zombie[0], z0);
assert.equal(rooms.tron[0], t0);
assert.doesNotThrow(() => { z0.step(1 / 30); t0.step(1 / 30); });

// --- interest: same chunk sees each other; far away does not
Ithren.onMessage(pa, JSON.stringify({ t: 'st', x: 0, y: 10, z: 0, yaw: 0, a: 'Walk', n: 'Ashling', look: { sex: 'f', skin: 1, hair: 0, hairCol: 1, race: 'ashenborn' }, g: { w: 'iron_axe', a: 'leather_cuirass', s: 'round_shield' } }));
Ithren.onMessage(pb, JSON.stringify({ t: 'st', x: 20, y: 10, z: 20, yaw: 1, a: 'Idle', n: 'Cael', look: { sex: 'm', skin: 2 }, g: { w: 'rusty_blade' } }));
Ithren.tick();
const snapA = a.sent.filter(m => m.e === 'snap').pop();
assert.equal(snapA.peers.length, 1, 'nearby peer is in interest');
assert.equal(snapA.peers[0].name, 'Cael');
assert.equal(snapA.peers[0].a, 'Idle');
assert.equal(snapA.peers[0].g.w, 'rusty_blade');

const c = mockWs();
const pc = Ithren.attach(c, new URL('http://x/?mode=ithren'));
Ithren.onMessage(pc, JSON.stringify({ t: 'st', x: 900, y: 20, z: -900, a: 'Run', n: 'Farin' }));
Ithren.tick();
const snapNear = a.sent.filter(m => m.e === 'snap').pop();
assert.ok(!snapNear.peers.some(p => p.name === 'Farin'), 'far peer is culled by chunk interest');
const snapFar = c.sent.filter(m => m.e === 'snap').pop();
assert.ok(!snapFar.peers.some(p => p.name === 'Ashling'), 'far peer does not see the vale pair');
assert.equal(Ithren.inInterest(pa, pb), true);
assert.equal(Ithren.inInterest(pa, pc), false);

// --- chat bubble
Ithren.onMessage(pb, JSON.stringify({ t: 'say', m: 'Well met, wanderer.' }));
Ithren.tick();
const withSay = a.sent.filter(m => m.e === 'snap').pop();
const cael = withSay.peers.find(p => p.name === 'Cael');
assert.equal(cael.say, 'Well met, wanderer.');

// --- reconnect with resume key
const rk = pa.rk, idA = pa.id, roomA = pa.shard.id;
a.close(1001, 'leaving');
assert.equal(pa.ws, null);
assert.ok(pa.resumeUntil > Date.now());
const a2 = mockWs();
const pa2 = Ithren.attach(a2, new URL('http://x/?mode=ithren&resume=' + rk));
assert.equal(pa2, pa, 'same player object');
assert.equal(pa2.id, idA);
assert.equal(pa2.shard.id, roomA);
assert.equal(pa2.name, 'Ashling');
assert.equal(a2.sent[0].e, 'init');
assert.equal(a2.sent[0].me, idA);

// --- shard cap ~24; overflow opens the next shard
Ithren.reset();
const first = [];
for (let i = 0; i < Ithren.CAP; i++) {
  const ws = mockWs();
  const p = Ithren.attach(ws, new URL('http://x/?mode=ithren'));
  assert.ok(p, 'seat ' + i);
  first.push(p);
}
assert.equal(Ithren.shards.length, 1);
assert.equal(Ithren.shards[0].live().length, Ithren.CAP);
assert.ok(Ithren.shards[0].full);
const extra = mockWs();
const pExtra = Ithren.attach(extra, new URL('http://x/?mode=ithren'));
assert.ok(pExtra);
assert.equal(Ithren.shards.length, 2, 'overflow opens a new shard');
assert.equal(pExtra.shard.id, Ithren.shards[1].id);
assert.notEqual(pExtra.shard.id, first[0].shard.id);

// a full shard still accepts a resume into a vacated / ghost seat
const firstRk = first[0].rk;
first[0].ws.close(1001, 'drop');
assert.equal(Ithren.shards[0].live().length, Ithren.CAP - 1);
// fill that live seat so the shard looks full again, then resume should still get the ghost seat
const filler = Ithren.attach(mockWs(), new URL('http://x/?mode=ithren'));
assert.equal(filler.shard.id, first[0].shard.id);
assert.ok(Ithren.shards[0].full);
const resumed = Ithren.attach(mockWs(), new URL('http://x/?mode=ithren&resume=' + firstRk));
assert.equal(resumed.id, first[0].id);
assert.equal(resumed.shard.id, first[0].shard.id);

// --- ranked / paid params are refused
const ranked = mockWs();
const refused = Ithren.attach(ranked, new URL('http://x/?mode=ithren&ranked=1'));
assert.equal(refused, null);
assert.equal(ranked.closeCode, 4003);
assert.equal(ranked.closeReason, 'ithren_not_ranked');

// --- source contract: server.js must isolate ithren and leave rooms = { tron, zombie }
const src = fs.readFileSync(path.join(__dirname, '../server/server.js'), 'utf8');
assert.match(src, /const rooms = \{ tron: \[\], zombie: \[\] \}/);
assert.match(src, /if \(url\.searchParams\.get\('mode'\) === 'ithren'\) return Ithren\.attach/);
assert.doesNotMatch(src, /findRoom\(\s*'ithren'/);
assert.doesNotMatch(src, /rooms\.ithren/);
assert.match(src, /Ithren\.start\(\)/);

// rooms still step after all of the above
assert.doesNotThrow(() => { z0.step(1 / 30); t0.step(1 / 30); z0.snapshot(); t0.snapshot(); });
assert.equal(rooms.zombie.length, 1);
assert.equal(rooms.tron.length, 1);
assert.ok(!Object.prototype.hasOwnProperty.call(rooms, 'ithren'));

Ithren.reset();
console.log('ithren-mp-sim: ok');

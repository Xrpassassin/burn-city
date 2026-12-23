'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');

function socket() {
  return Object.assign(new EventEmitter(), {
    readyState: 1, bufferedAmount: 0, sent: [],
    send(json) { this.sent.push(JSON.parse(json)); },
    close() { this.readyState = 3; this.emit('close'); },
    update(data) { this.emit('message', JSON.stringify(data)); }
  });
}
const url = query => new URL('/?' + query, 'https://example.test');

test('RPG: old socket cannot drop or change a resumed player; expire after the full grace', () => {
  const I = require('../server/ithren');
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    const a = socket(), b = socket();
    const p = I.attach(a, url('mode=ithren'));
    a.update({ t:'st', x:21 });
    const peer = I.attach(b, url('mode=ithren'));
    assert.equal(peer.shard, p.shard);
    const beforeClose = socket();
    assert.equal(I.attach(beforeClose, url('mode=ithren&resume=' + p.rk)), p);
    a.update({ t:'st', x:44 }); a.emit('close');
    assert.equal(p.x, 21);
    assert.equal(p.ws, beforeClose);
    beforeClose.readyState = 2;
    I.tick();
    assert.ok(p.shard.players.has(p.id), 'close event has not happened yet');
    beforeClose.close();
    now += I.RESUME_MS - 1; I.tick();
    assert.equal(I.findByResume(p.rk).p, p);
    now++; I.tick();
    assert.equal(I.findByResume(p.rk), null);
    assert.ok(I.shards.includes(peer.shard), 'another occupant remains');
    b.close();
    now += I.RESUME_MS;
    const late = I.attach(socket(), url('mode=ithren&resume=' + peer.rk));
    assert.notEqual(late, peer, 'attach cannot extend the window when a tick is delayed');
    assert.notEqual(late.shard.id, peer.shard.id);
    assert.equal(I.shards.length, 1);
  } finally { Date.now = realNow; I.reset(); }
});

test('Space expires only empty shards and removes empty zones, never recycling shard IDs', () => {
  const S = require('../server/space-mmo');
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    const rows = Array.from({length:S.CAP+1}, () => {
      const w = socket(), p = S.attach(w, url('mode=space'));
      w.update({ t:'st', zone:'sys:burn' });
      return {w,p};
    });
    const first = rows[0].p.shard.id, active = rows.at(-1).p.shard.id;
    assert.deepEqual(S.stats()['sys:burn'], [S.CAP, 1]);
    for (const {w} of rows.slice(0,S.CAP)) w.close();
    now += S.EMPTY_GRACE_MS - 1; S._tick();
    assert.deepEqual(S.stats()['sys:burn'], [0, 1]);
    const reconnect = socket(), p = S.attach(reconnect, url('mode=space'));
    reconnect.update({ t:'st', zone:'sys:burn' });
    assert.equal(p.shard.id, first);
    reconnect.close();
    now += S.EMPTY_GRACE_MS; S._tick();
    assert.deepEqual(S.stats()['sys:burn'], [1]);
    assert.equal(rows.at(-1).p.shard.id, active);
    rows.at(-1).w.update({ t:'st', zone:'bst' });
    now += S.EMPTY_GRACE_MS; S._tick();
    assert.deepEqual(S.stats(), {bst:[1]});
    rows.at(-1).w.close();
    now += S.EMPTY_GRACE_MS; S._tick();
    assert.deepEqual(S.stats(), {});
    const newSocket = socket(), fresh = S.attach(newSocket, url('mode=space'));
    newSocket.update({ t:'st', zone:'sys:burn' });
    assert.ok(fresh.shard.id > active);
    newSocket.close();
  } finally { Date.now = realNow; }
});

test('A pilot can leave flight without clearing a still-occupied star system', () => {
  const S = require('../server/space-mmo');
  const a = socket(), b = socket(), other = socket();
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    const pilot = S.attach(a, url('mode=space')), wing = S.attach(b, url('mode=space'));
    S.attach(other, url('mode=space'));
    a.update({ t:'st', zone:'sys:ashfall', ship:'talon' });
    b.update({ t:'st', zone:'sys:ashfall', ship:'prospector' });
    other.update({ t:'st', zone:'sys:crimson', ship:'cb1' });
    const room = wing.shard.id;
    S._tick();
    assert.equal(a.sent.at(-1).peers[0].ship, 'prospector');
    assert.equal(b.sent.at(-1).peers[0].ship, 'talon');
    a.update({ t:'st', zone:null }); // exits flight, socket remains open
    now += S.EMPTY_GRACE_MS + 1; S._tick();
    assert.equal(pilot.shard, null);
    assert.equal(wing.shard.id, room);
    assert.deepEqual(S.stats()['sys:ashfall'], [1]);
    assert.deepEqual(S.stats()['sys:crimson'], [1]);
    assert.deepEqual(b.sent.at(-1).peers, []);
    a.update({ t:'st', zone:'sys:ashfall', ship:'warden' });
    S._tick();
    assert.equal(pilot.shard.id, room);
    assert.equal(b.sent.at(-1).peers[0].ship, 'warden');
  } finally { a.close(); b.close(); other.close(); Date.now = realNow; }
});

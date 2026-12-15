'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LAYOUT, FIGHT, blocked, districtAt, enabledDistricts } = require('./city-blockers');
const { makeWanted } = require('./city-wanted');
const { worldShopPoint, makeWalkInShop, shopOccludes } = require('../client/js/walk-in-shop-core.mjs');

test('layout v1 enables the Plaza and Hub East only, and the open street stays clear', () => {
  assert.equal(LAYOUT.v, 1);
  assert.deepEqual(enabledDistricts(), ['plaza', 'hub-east']);
  assert.equal(districtAt(FIGHT.open[0]).id, 'plaza');
  assert.equal(districtAt(FIGHT.open[1]).id, 'hub-east');
  assert.equal(districtAt(FIGHT.wall[0]).id, 'plaza');
  assert.equal(districtAt(FIGHT.wall[1]).id, 'hub-east');
  assert.equal(districtAt({ x: 109, y: 0, z: 54 }), null);
  assert.equal(districtAt({ x: 4, y: 2, z: 54 }), null);
  assert.equal(blocked(FIGHT.open[0], FIGHT.open[1]), false);
  assert.equal(blocked(FIGHT.wall[0], FIGHT.wall[1]), true);
  assert.equal(blocked({ x: 7, y: 0, z: 54 }, { x: 109, y: 0, z: 54 }), false);
  const shop = makeWalkInShop({ x: 24, y: 0, z: 58 }, 0);
  const p = (x, y, z) => worldShopPoint(shop, x, y, z);
  assert.equal(shopOccludes(shop, p(0, 1, 4), p(0, 1, 2.5)), false);
  assert.equal(blocked(p(0, 0, 4), p(0, 0, 2.5)), false);
  assert.equal(shopOccludes(shop, p(0, 1, -4), p(0, 1, -2.8)), true);
  assert.equal(blocked(p(0, 0, -4), p(0, 0, -2.8)), true);
});

function room() {
  const players = [1, 2, 3].map(id => ({ id, x: 4, y: 0, z: 54, md: 'w', seen: true, posAt: 1000 }));
  const [a, b, c] = players;
  const events = [], replies = [];
  const wanted = makeWanted(new Map(players.map(p => [p.id, p])), e => events.push(e), () => {}, {
    citywide: true, reply: (p, e) => replies.push([p.id, e]),
  });
  return { a, b, c, events, replies, wanted };
}

test('citywide hits need the current layout, a mapped district, and a clear segment', () => {
  const { a, b, c, events, replies, wanted } = room();
  const join = (p, origin, layoutV = LAYOUT.v) => {
    Object.assign(p, origin, { posAt: 1000 });
    wanted.handle(p, { op: 'street-start', origin, layoutV, boxes: [{ x: 0, z: 0, hx: 9, hz: 9 }] }, 1000);
  };
  join(a, FIGHT.open[0], 0);
  join(b, FIGHT.open[1]);
  wanted.handle(a, { op: 'strike', target: b.id, layoutV: 0, blockers: [] }, 2500);
  assert.equal(events.some(e => e.why === 'strike'), false, 'stale layout cannot fight');
  assert.equal(wanted.roam(a, { md: 'w', ...FIGHT.open[0], layoutV: LAYOUT.v }, 3600), true);
  Object.assign(c, { x: 13.4, y: 0, z: 54, posAt: 4000 });
  wanted.handle(a, { op: 'strike', target: c.id, layoutV: LAYOUT.v }, 4000);
  assert.equal(events.some(e => e.why === 'strike'), false, 'passive players are immune');
  assert.equal(wanted.roster().some(r => r[0] === c.id), false);
  wanted.handle(a, { op: 'strike', target: b.id, layoutV: LAYOUT.v, boxes: [] }, 4600);
  assert.equal(events.filter(e => e.why === 'strike' && e.id === b.id).length, 1);
  assert.equal(wanted.roster().find(r => r[0] === b.id)[2], 32);

  const shield = () => wanted.roster().find(r => r[0] === b.id)[2];
  const before = shield();
  assert.equal(wanted.roam(a, { md: 'w', ...FIGHT.wall[0] }, 5400), true);
  assert.equal(wanted.roam(b, { md: 'w', ...FIGHT.wall[1] }, 5400), true);
  assert.equal(wanted.roam(a, { md: 'w', x: FIGHT.wall[1].x, y: 0, z: FIGHT.wall[1].z }, 6000), false);
  assert.deepEqual(replies.at(-1)[1].pos, FIGHT.wall[0]);
  wanted.handle(a, { op: 'strike', target: b.id, layoutV: LAYOUT.v, boxes: [] }, 6800);
  assert.equal(shield(), before, 'server refuses the wall-blocked hit');
  assert.equal(events.filter(e => e.why === 'strike').length, 1);

  wanted.handle(b, { op: 'leave' }, 7600);
  const hold = events.at(-1);
  assert.equal(hold.why, 'leave');
  assert.equal(hold.heat, 0);
  assert.deepEqual(hold.pos, FIGHT.wall[1]);
  assert.equal(wanted.roster().some(r => r[0] === a.id), true);
  assert.ok(wanted.roster().find(r => r[0] === a.id)[4] >= 1);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { layout, mapped, cityBlocked } = require('./city-blockers');
const { buildFightLayout, isMapped, CITY_LIMIT, placementInputs } = require('../client/js/city-layout-core.mjs');
const { makeWanted } = require('./city-wanted');
const { worldShopPoint, makeWalkInShop, shopOccludes } = require('../client/js/walk-in-shop-core.mjs');

function eco() {
  const text = fs.readFileSync(path.join(__dirname, '..', 'client', 'data.js'), 'utf8');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

test('reference footprints ignore graphics tier and cover every district', () => {
  const data = eco();
  const holders = JSON.parse(JSON.stringify(data));
  for (const n of holders.nodes) { if (n.holders) n.holders += 9; if (n.active) n.active += 2; }
  const shifted = JSON.parse(JSON.stringify(data));
  for (const n of shifted.nodes) if (n.tvl) n.tvl *= 2.5;
  const tiers = ['low', 'medium', 'high'].map(tier => buildFightLayout(data, { tier }));
  const edge = placementInputs([{ name: 'BURN', tvl: 10000 }], []).nodes[0].tvl;
  assert.equal(edge, 8192);
  assert.equal(placementInputs([{ name: 'BURN', tvl: 15000 }], []).nodes[0].tvl, edge);
  assert.notEqual(placementInputs([{ name: 'BURN', tvl: 17000 }], []).nodes[0].tvl, edge);
  assert.equal(buildFightLayout(holders).v, tiers[0].v);
  assert.deepEqual(buildFightLayout(holders).boxes, tiers[0].boxes);
  assert.notEqual(buildFightLayout(shifted).v, tiers[0].v);
  assert.deepEqual(tiers[1].boxes, tiers[0].boxes);
  assert.deepEqual(tiers[2].boxes, tiers[0].boxes);
  assert.equal(tiers[0].v, layout().v);
  assert.equal(layout().districts.length, data.nodes.length);
  assert.ok(layout().boxes.length > layout().districts.length);
  assert.equal(layout().bounds.limit, CITY_LIMIT);
  assert.equal(mapped({ x: 4, y: 0, z: 54 }), true);
  assert.equal(mapped({ x: 0, y: 0, z: -175 }), false);
  assert.equal(mapped({ x: CITY_LIMIT + 2, y: 0, z: 0 }), false);
  assert.equal(isMapped(tiers[0], { x: 4, y: 0, z: 54 }), mapped({ x: 4, y: 0, z: 54 }));
  const shop = makeWalkInShop({ x: 24, y: 0, z: 58 }, 0);
  const p = (x, y, z) => worldShopPoint(shop, x, y, z);
  assert.equal(shopOccludes(shop, p(0, 1, 4), p(0, 1, 2.5)), false);
  assert.equal(shopOccludes(shop, p(0, 1, -4), p(0, 1, -2.8)), true);
});

test('a far derived building blocks a shot and a clear city street does not', () => {
  const view = layout();
  let west, east, far;
  for (const box of view.boxes) {
    if (Math.hypot(box.x, box.z - 52) < 140 || box.hx > 1.4 || box.district === 'street' || box.district === 'hub') continue;
    const a = { x: +(box.x - box.hx - 0.7).toFixed(1), y: 0, z: +box.z.toFixed(1) };
    const b = { x: +(box.x + box.hx + 0.7).toFixed(1), y: 0, z: +box.z.toFixed(1) };
    if (Math.hypot(a.x - b.x, a.z - b.z) > 4.5) continue;
    if (!mapped(a) || !mapped(b) || !cityBlocked(a, b)) continue;
    west = a; east = b; far = box; break;
  }
  assert.ok(far, 'a real building exists well outside the old hub court');
  const [a, b, c] = [1, 2, 3].map(id => ({ id, x: west.x, y: 0, z: west.z, md: 'w', seen: true, posAt: 1000 }));
  b.x = east.x; b.z = east.z;
  const events = [], replies = [];
  const wanted = makeWanted(new Map([[1, a], [2, b], [3, c]]), e => events.push(e), () => {}, {
    citywide: true, reply: (p, e) => replies.push(e),
  });
  const join = (p, origin, layoutV = view.v) => {
    Object.assign(p, origin, { posAt: 1000 });
    wanted.handle(p, { op: 'street-start', origin, layoutV, boxes: [] }, 1000);
  };
  join(a, west, 0);
  join(b, east);
  wanted.handle(a, { op: 'strike', target: b.id, layoutV: view.v }, 2500);
  assert.equal(events.some(e => e.why === 'strike'), false, 'stale layout cannot fight');
  assert.equal(wanted.roam(a, { md: 'w', ...west, layoutV: view.v }, 3200), true);
  wanted.handle(a, { op: 'strike', target: c.id, layoutV: view.v }, 4000);
  assert.equal(events.some(e => e.why === 'strike'), false, 'passive players are immune');
  wanted.handle(a, { op: 'strike', target: b.id, layoutV: view.v, boxes: [] }, 5000);
  assert.equal(events.some(e => e.why === 'strike'), false, 'the building refuses the hit');
  assert.equal(wanted.roam(a, { md: 'w', x: east.x, y: 0, z: east.z }, 5600), false);
  assert.deepEqual(replies.at(-1).pos, west);
});

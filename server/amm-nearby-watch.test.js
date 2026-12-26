// Nearby AMM tube traffic: interest union/dedupe, per-player updates, disconnect cleanup, caps, relay targeting, plus the
// client-side ship-scale clamp and nearest-building helpers (client/js/amm-tube-core.mjs).
'use strict';
const assert = require('assert');
const { createNearbyWatch } = require('./amm-nearby-watch');
const A = n => 'r' + String(n).padStart(4, '1').replace(/0/g, '1') + 'AAAAAAAAAAAAAAAAAAAAAAAA'.slice(0, 24);
const acc = [1, 2, 3, 4, 5, 6, 7, 8].map(A);

(async () => {
  const known = new Set(acc);
  const recent = [{ hash: 'H1', amm: acc[0], xrp: 5 }, { hash: 'H2', amm: acc[5], xrp: 9 }];
  const w = createNearbyWatch({ known: () => known, covered: () => acc, recent: () => recent, perClient: 4, globalCap: 6 });
  const c1 = {}, c2 = {}, c3 = {};

  // per-player interest: invalid / unknown accounts rejected, per-client cap enforced, duplicates collapsed
  let ok = w.setInterest(c1, [acc[0], acc[0], acc[1], 'nope', A(99), 42]);
  assert.deepEqual(ok, [acc[0], acc[1]]);
  ok = w.setInterest(c2, [acc[1], acc[2], acc[3], acc[4], acc[5]]);
  assert.equal(ok.length, 4, 'per-client cap');
  assert.deepEqual([...w.union()].sort(), [acc[0], acc[1], acc[2], acc[3], acc[4]].sort(), 'union dedupes shared pool acc[1]');
  assert.equal(w.watchers(acc[1]), 2);

  // global cap: new distinct accounts beyond the cap are refused, already-watched ones still accepted
  ok = w.setInterest(c3, [acc[1], acc[6], acc[7]]);
  assert.deepEqual(ok, [acc[1], acc[6]], 'global cap 6 blocks the 7th distinct account');
  assert.equal(w.union().size, 6);

  // update replaces the previous set and frees slots
  w.setInterest(c2, [acc[2]]);
  assert.equal(w.watchers(acc[1]), 2, 'c1 + c3 still watch acc[1]');
  assert.equal(w.watchers(acc[3]), 0);
  ok = w.setInterest(c3, [acc[7]]);
  assert.deepEqual(ok, [acc[7]], 'freed slot reusable');

  // relay only to watchers of that pool
  assert.deepEqual(w.setInterest(c3, [acc[1], acc[7]]), [acc[1], acc[7]], 'already-watched pool accepted at the cap');
  const got = [];
  assert.equal(w.onTrade({ hash: 'X', amm: acc[1], xrp: 3 }, (c, o) => got.push([c, o])), 2);
  assert.ok(got.every(([, o]) => o.t === 'ammx' && o.x[0].amm === acc[1]));
  assert.ok(got.some(([c]) => c === c1) && got.some(([c]) => c === c3));
  assert.equal(w.onTrade({ hash: 'Y', amm: acc[4], xrp: 3 }, () => got.push(1)), 0, 'nobody watches acc[4] now');

  // recent swaps for a client's watched pools
  assert.deepEqual(w.recentFor(c1).map(r => r.hash), ['H1']);

  // disconnect cleanup
  assert.equal(w.remove(c1), true);
  assert.equal(w.remove(c1), false);
  assert.equal(w.watchers(acc[0]), 0);
  w.remove(c2); w.remove(c3);
  assert.equal(w.union().size, 0);
  assert.equal(w.status().clients, 0);

  // extra diff-subscription only for watched pools the city does not already stream
  const subs = [], unsubs = [];
  const w2 = createNearbyWatch({ known: () => known, covered: () => acc.slice(0, 6), subscribeExtra: a => subs.push(a), unsubscribeExtra: a => unsubs.push(a) });
  w2.setInterest(c1, [acc[0], acc[6]]);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(subs, [[acc[6]]]);
  w2.remove(c1);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(unsubs, [[acc[6]]]);

  // client helpers
  const core = await import('../client/js/amm-tube-core.mjs');
  for (const r of [0.18, 0.35, 1, 2.28]) {
    for (const sc of [0.45, 1.2, 4, 5]) {
      const k = core.clampShipScale(sc, r);
      assert.ok(k <= sc + 1e-12, 'never grows a ship');
      assert.ok(k * core.SHIP_CROSS_R <= r * core.TUBE_MARGIN + 1e-9, `fits inside tube r=${r} sc=${sc}`);
    }
  }
  assert.equal(core.clampShipScale(0.45, 2.28), 0.45, 'big tubes keep natural size');
  const nodes = [{ name: 'A', pos: { x: 0, z: 0 } }, { name: 'B', pos: { x: 100, z: 0 } }, { name: 'C', pos: { x: 10, z: 0 } }, { name: 'D' }];
  assert.deepEqual(core.nearestBuildings(nodes, 8, 0, 2).map(n => n.name), ['C', 'A']);
  const pools = [{ amm: acc[0], a: 'A', b: 'XRP' }, { amm: acc[1], a: 'C', b: 'B' }, { amm: acc[1], a: 'C', b: 'B' }, { amm: acc[2], a: 'Q', b: 'Z' }];
  assert.deepEqual(core.poolsForBuildings(pools, ['C']), [acc[1]]);
  assert.deepEqual(core.poolsForBuildings(pools, ['A', 'B']), [acc[0], acc[1]]);
  const dense = Array.from({length:40}, (_,i) => ({
    amm:'r'+'AB'[Math.floor(i/20)]+'ABCDEFGHJKLMNPQRSTUV'[i%20]+'A'.repeat(32), a:i<20?'far':'near', b:'XRP'
  }));
  const bounded=core.poolsForBuildings([...dense,{amm:'invalid',a:'near',b:'XRP'},dense[20]],['near','far']);
  assert.equal(bounded.length,13);
  assert.deepEqual(bounded,dense.slice(20,33).map(p=>p.amm));
  assert.ok(Buffer.byteLength(JSON.stringify({t:'ammn',a:bounded}))<=512);
  assert.ok(Buffer.byteLength(JSON.stringify({t:'ammn',a:[...bounded,dense[33].amm]}))>512);
  assert.deepEqual(core.nearbyPoolInterest(pools,['C']),[acc[1]]);
  assert.deepEqual(core.poolsForBuildings(dense,new Set(['near','far'])),bounded);
  assert.deepEqual(core.poolsForBuildings(dense,null),[]);
  assert.deepEqual(core.nearbyPoolInterest(dense,['near','far']),bounded);
  console.log('amm-nearby-watch: ok');
})().catch(e => { console.error(e); process.exit(1); });

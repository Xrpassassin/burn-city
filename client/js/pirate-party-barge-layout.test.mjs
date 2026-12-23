import assert from 'node:assert/strict';
import test from 'node:test';
import { createEstatesCityLakeGeometry, CITY_LAKE_DIMENSIONS } from './estates-city-lake-geometry.mjs';
import { PIER_START, SHIP_MODEL, SHIP_SCALES, findPartyBargeBerth, partyBargeBlocksBoat, supportedShipDeck, shipDeckModelY, emberGangwayEnabled, gangwayTimberBands, gangwayLanternParts } from './pirate-party-barge-layout.mjs';

import { lakeDeckHeightAt } from './lake-deck-support.mjs';

const { depthRadius, widthRadius, islandRadiusX, islandRadiusZ } = CITY_LAKE_DIMENSIONS;
const island = createEstatesCityLakeGeometry({ islandRadiusX, islandRadiusZ, waterWidth: 20 });
for (const yaw of [0, .35, -.85]) {
  const dir = { x: Math.sin(yaw), z: Math.cos(yaw) }, side = { x: -dir.z, z: dir.x };
  const point = (u, v) => ({ x: 30 + side.x * u + dir.x * v, z: 80 + side.z * u + dir.z * v });
  const inLake = (x, z) => {
    const u = (x - 30) * side.x + (z - 80) * side.z;
    const v = (x - 30) * dir.x + (z - 80) * dir.z;
    return Math.hypot(u / widthRadius, v / depthRadius) < 1 && !island.isIsland(u, v);
  };
  const shoreAt = u => {
    for (let v = -depthRadius; v < 0; v++) {
      const p = point(u, v);
      if (inLake(p.x, p.z)) return p;
    }
  };
  const decks = [
    { base: point(0, -139), dir, side, v0: -2, v1: 51, hw: 4 },
    { base: shoreAt(-55), dir, side, v0: -3, v1: 22, hw: 2.1 },
    { base: shoreAt(-95), dir, side, v0: -3, v1: 16, hw: 1.8 },
  ];
  const args = { shoreAt, inLake, dir, side, decks, colliders: [] };
  const berth = findPartyBargeBerth(args);
  assert.ok(berth, 'a berth fits beyond the existing docks and bridge');
  const [pier, deck] = berth.decks;
  assert.ok(SHIP_SCALES.includes(berth.scale) && berth.scale >= 8, 'cruise-ship scale galleon');
  assert.equal(pier.heightAt(PIER_START), 0);
  assert.equal(pier.heightAt(pier.v1), berth.deckY);
  // The gangway's top lands inside the rails at the main deck's height.
  const top = { x: pier.base.x + dir.x * pier.v1, z: pier.base.z + dir.z * pier.v1 };
  const tv = (top.x - deck.base.x) * deck.dir.x + (top.z - deck.base.z) * deck.dir.z;
  const tu = (top.x - deck.base.x) * deck.side.x + (top.z - deck.base.z) * deck.side.z;
  assert.ok(tv > deck.v0 && tv < deck.v1 && Math.abs(tu) < deck.hw, 'gangway meets the deck');
  assert.ok(Math.abs(deck.heightAt(tv) - berth.deckY) < 1e-6, 'level boarding');
  const pierXZ = (v, u = 0) => ({ x:pier.base.x + dir.x*v + side.x*u, z:pier.base.z + dir.z*v + side.z*u });
  const shipXZ = (f, u = 0) => ({ x:deck.base.x + berth.scale*(deck.dir.x*f + deck.side.x*u), z:deck.base.z + berth.scale*(deck.dir.z*f + deck.side.z*u) });
  for (const v of [PIER_START+.01, -.5, pier.v1-1, pier.v1+.2]) {
    const {x,z}=pierXZ(v);
    assert.ok(Number.isFinite(lakeDeckHeightAt(berth.decks,x,z)), 'continuous gangway support');
  }
  for (const [f,u,expected] of [[6,0,true],[6,1.25,false],[-5.35,1.5,false],[-3.26,0,false],[-3.26,.92,true]]) {
    assert.equal(supportedShipDeck(f,u),expected);
    const {x,z}=shipXZ(f,u);
    assert.equal(lakeDeckHeightAt(berth.decks,x,z)!=null,expected);
  }
  const ring=shipXZ(1.245-Math.min(1,berth.scale/12)*3.6/berth.scale,.67);
  assert.equal(lakeDeckHeightAt(berth.decks,ring.x,ring.z),berth.deckY,'Roost arrival stays grounded');
  assert.equal(lakeDeckHeightAt(berth.decks,ring.x,ring.z,5),null,'a walker underneath cannot snap up to the ship');
  assert.ok(shipDeckModelY(-3,.8)>1.55 && shipDeckModelY(-3,0)===1,'side stairs, not an invisible full-width ramp');
  const atTop=pierXZ(pier.v1-.1);
  const upper = {...pier,heightAt:() => berth.deckY+5};
  assert.equal(lakeDeckHeightAt([upper,...berth.decks],atTop.x,atTop.z,berth.deckY+.01),berth.deckY,'keep reachable floor beneath overlapping decks');
  const steepest = Math.max(...Array.from({ length: Math.ceil(pier.v1 - PIER_START) }, (_, i) =>
    pier.heightAt(PIER_START + i + 1) - pier.heightAt(PIER_START + i)));
  assert.ok(steepest < .4, 'gangway is walkable (' + steepest.toFixed(2) + ')');
  assert.ok(partyBargeBlocksBoat(berth, berth.site.x, berth.site.z), 'hull stops a boat');
  const clear = (SHIP_MODEL.beam + 1.2) * berth.scale;
  const alongside = { x: berth.site.x + dir.x * clear, z: berth.site.z + dir.z * clear };
  assert.ok(inLake(alongside.x, alongside.z) && !partyBargeBlocksBoat(berth, alongside.x, alongside.z), 'open water past the beam');
  for (const v of [5, 20]) {
    const p = { x: pier.base.x + dir.x * v, z: pier.base.z + dir.z * v };
    assert.ok(partyBargeBlocksBoat(berth, p.x, p.z), 'gangway stops a boat');
  }
  const entryBlock = { ...shoreAt(-150), r: 5 };
  const alternate = findPartyBargeBerth({ ...args, colliders: [entryBlock] });
  assert.ok(alternate && Math.hypot(alternate.shore.x - entryBlock.x, alternate.shore.z - entryBlock.z) > 6);
  assert.equal(findPartyBargeBerth({ ...args, inLake: () => false }), null, 'skip placement without clear water');
}
console.log('party barge layout: ramp, dock clearance and boat collision passed');

test('gangway visual preview is explicit and XRPL only', () => {
  const q = new URLSearchParams('embervista=1&emberharbor=1&embergangway=1');
  assert.ok(emberGangwayEnabled(q, 'xrpl'));
  for (const city of ['solana','sui', undefined]) assert.equal(emberGangwayEnabled(q, city), false);
  for (const qs of ['', 'embergangway=1', 'embervista=1&embergangway=1', 'embervista=1&emberharbor=1&embergangway=0'])
    assert.equal(emberGangwayEnabled(new URLSearchParams(qs), 'xrpl'), false);
});
test('weathered top bands exactly tile ramp face without holes or overlapping seams', () => {
  for (const span of [.5, 1.47, 2, 2.12]) for (const first of [false,true]) for (const last of [false,true]) {
    const bands = gangwayTimberBands(span, 8, first, last);
    assert.equal(bands[0][0], -span / 2 - (first ? .025 : 0));
    assert.equal(bands.at(-1)[1], span / 2 + (last ? .025 : 0));
    for (let i = 0; i < bands.length; i++) {
      assert.ok(bands[i][0] < bands[i][1]);
      if (i) assert.ok(Math.abs(bands[i-1][1] - bands[i][0]) < 1e-10);
    }
    assert.deepEqual(gangwayTimberBands(span, 8, first, last), bands);
    assert.ok(bands.length <= 15, 'bounded top triangles per 2m section');
  }
});
test('lanterns preserve former box envelope and use limited parts', () => {
  for (const [w,h,d] of [[.38,.4,.38], [.4,.45,.4]]) {
    const parts = gangwayLanternParts(w,h,d);
    assert.equal(parts.length, 7);
    assert.equal(parts.filter(p => p.at(-1) === 'light').length, 1);
    for (const [a,b,c,x,y,z] of parts) {
      assert.ok(Math.abs(x) + a/2 <= w/2+1e-9);
      assert.ok(Math.abs(y) + b/2 <= h/2+1e-9);
      assert.ok(Math.abs(z) + c/2 <= d/2+1e-9);
    }
  }
});

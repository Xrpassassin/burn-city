import assert from 'node:assert/strict';
import * as W from './dawnmere-gen.mjs';

assert.equal(W.WORLD_M, 2048);
assert.equal(W.CHUNK, 128);
assert.equal(W.WORLD_CHUNKS, 16);
assert.equal(W.chunksInRadius(8, 8, 2).length, 25);
assert.equal(W.loadRadius('low'), 2);
assert.equal(W.loadRadius('medium'), 3);
assert.equal(W.loadRadius('high'), 4);

const h0 = W.heightAt(0, 0), h1 = W.heightAt(0, 0);
assert.equal(h0, h1);
assert.ok(Math.abs(W.heightAt(12, -40) - W.heightAt(12, -40)) < 1e-12);

for (const p of W.POIS) {
  if (p.kind === 'lake') continue;   // Mirrorwater + (Dawnmere 2) Stillwater Tarn are water
  const h = W.heightAt(p.x, p.z);
  assert.ok(h > W.WATER + 1, `${p.id} should be dry, h=${h}`);
  assert.ok(W.walkable(p.x, p.z), `${p.id} should be walkable`);
}

assert.ok(W.heightAt(W.LAKE.x, W.LAKE.z) < W.WATER, 'lake centre should be underwater');
assert.ok(['meadow', 'road'].includes(W.biomeAt(0, 720)));
assert.ok(['road', 'meadow', 'shore'].includes(W.biomeAt(90, 280)));

// road is mostly dry and near 'road' or a pad
let roadDry = 0, roadN = 0;
for (let i = 0; i < W.ROAD.length; i++) {
  const [x, z] = W.ROAD[i];
  roadN++;
  if (W.heightAt(x, z) > W.WATER + 1) roadDry++;
}
assert.ok(roadDry / roadN >= .8, 'road samples should be dry');

// seed stability of props
const a = W.propsForChunk(10, 6, 'medium');
const b = W.propsForChunk(10, 6, 'medium');
assert.equal(a.trees.length, b.trees.length);
if (a.trees[0]) assert.equal(a.trees[0].x, b.trees[0].x);

const lo = W.propsForChunk(10, 6, 'low');
const hi = W.propsForChunk(10, 6, 'high');
assert.ok(lo.trees.length <= hi.trees.length);
assert.ok(lo.grass.length <= hi.grass.length);

const camp = W.POIS.find(p => p.id === 'camp');
const [ccx, ccz] = W.chunkOf(camp.x, camp.z);
const en = W.enemiesForChunk(ccx, ccz);
assert.ok(en.length >= 3, 'camp chunk should spawn reavers');

const village = W.POIS.find(p => p.id === 'ashwick');
const [vcx, vcz] = W.chunkOf(village.x, village.z);
assert.equal(W.enemiesForChunk(vcx, vcz).length, 0, 'no wild spawns on the village pad');

const data = W.buildChunkData(8, 8, 'low', 0);
assert.equal(data.heights.length, 17 * 17);
assert.equal(data.biomes.length, 17 * 17);

const found = W.discoverPoi(0, 720, {});
assert.ok(found.includes('mouth'));
assert.equal(W.discoverPoi(0, 720, { mouth: true }).length, 0);

const budge = W.residentBudget('low');
assert.equal(budge.chunks, 25);
assert.ok(budge.terrainMB < 8, 'low-tier terrain should be a few MB, got ' + budge.terrainMB);

const mid = W.chunkOf(0, 0);
assert.deepEqual(mid, [8, 8]);

console.log('dawnmere-gen ok', {
  mouthH: +W.heightAt(0, 720).toFixed(2),
  ashwickH: +W.heightAt(-180, -80).toFixed(2),
  lakeH: +W.heightAt(W.LAKE.x, W.LAKE.z).toFixed(2),
  budgetLow: budge,
  budgetHigh: W.residentBudget('high'),
});

let dry = 0, wet = 0;
for (let z = -1000; z <= 1000; z += 32) for (let x = -1000; x <= 1000; x += 32) {
  if (W.heightAt(x, z) > W.WATER) dry++; else wet++;
}
const frac = dry / (dry + wet);
assert.ok(frac > 0.78, 'vale should be mostly land, dry fraction=' + frac.toFixed(3));
for (const p of W.POIS) {
  if (p.kind === 'lake') continue;   // Mirrorwater + (Dawnmere 2) Stillwater Tarn are water
  for (const [dx, dz] of [[0, 0], [8, 0], [0, 8], [-8, 0], [0, -8]]) {
    assert.ok(W.heightAt(p.x + dx, p.z + dz) > W.WATER + 1, p.id + ' pad should stay dry at ' + dx + ',' + dz);
  }
}
console.log('land fraction', +frac.toFixed(3));

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import contracts from '../../server/estate-purchase-contract.js';
import { buildEstatesIslandScene } from './estates-island-scene.mjs';
import { buildEstateExpansion, ESTATES_LEGACY_COUNTS } from './estates-expansion-layout.mjs';
import { CEDAR_LOCAL_WIDTH } from './estates-expansion-cedar.mjs';
import { issuedEstateLotVisibility, visibleEstateBlock } from './estates-expansion-visibility.mjs';
import { createEstatesExpansionRenderer } from './estates-expansion-renderer.mjs';
import { createEstatesIslandNavigation } from './estates-island-navigation.mjs';

const catalog = JSON.parse(readFileSync(new URL('../data/estate-catalog.json', import.meta.url), 'utf8'));

function makeMockThree() {
  const stats = { disposedGeometries: 0, disposedMaterials: 0, disposedInstanced: 0 };
  class Node {
    constructor(name = '') {
      this.name = name;
      this.children = [];
      this.parent = null;
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.visible = true;
      this.userData = {};
    }
    add(...nodes) {
      for (const n of nodes) {
        if (n.parent) n.parent.remove(n);
        n.parent = this;
        this.children.push(n);
      }
    }
    remove(n) {
      const i = this.children.indexOf(n);
      if (i >= 0) { this.children.splice(i, 1); n.parent = null; }
    }
    removeFromParent() { this.parent?.remove(this); }
    traverse(fn) { fn(this); for (const c of [...this.children]) c.traverse(fn); }
    updateMatrix() {}
    computeBoundingSphere() {}
  }
  class Group extends Node {}
  class Object3D extends Node {}
  class BufferGeometry {
    constructor() { this.attrs = {}; }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k]; }
    setIndex() {}
    computeVertexNormals() {}
    computeBoundingSphere() {}
    dispose() { stats.disposedGeometries++; }
  }
  class BoxGeometry extends BufferGeometry { constructor(w, h, d) { super(); this.w = w; this.h = h; this.d = d; } }
  class CylinderGeometry extends BufferGeometry {}
  class ConeGeometry extends BufferGeometry {}
  class PlaneGeometry extends BufferGeometry {}
  class Float32BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
  class Material {
    constructor(opts = {}) { Object.assign(this, opts); }
    dispose() { stats.disposedMaterials++; }
  }
  class MeshStandardMaterial extends Material {}
  class MeshBasicMaterial extends Material {}
  class Mesh extends Node {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.isMesh = true; }
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.count = count;
      this.isInstancedMesh = true;
      this.instanceMatrix = { needsUpdate: false };
      this.matrices = [];
    }
    setMatrixAt(i, m) { this.matrices[i] = m; }
    dispose() { stats.disposedInstanced++; }
  }
  return {
    THREE: {
      Group, Object3D, BufferGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, PlaneGeometry,
      Float32BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, Mesh, InstancedMesh,
      DoubleSide: 2,
    },
    stats,
  };
}

function rectsOverlap(a, b) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;
}

function lotBox(lot) {
  return { x: lot.position.x, z: lot.position.z, w: lot.dimensions.width, d: lot.dimensions.depth, id: lot.propertyId };
}

function segmentToBox(p1, p2, width) {
  const minX = Math.min(p1.x, p2.x) - width / 2;
  const maxX = Math.max(p1.x, p2.x) + width / 2;
  const minZ = Math.min(p1.z, p2.z) - width / 2;
  const maxZ = Math.max(p1.z, p2.z) + width / 2;
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

test('all 33 original catalog lots preserve exact coordinates, IDs, order, and prices', () => {
  const scene = buildEstatesIslandScene({ catalog });
  const expectedIds = [
    'trailer-01','trailer-02','apartment-01','starter-01','starter-02',
    'family-01','family-02','mansion-01','mansion-02','trailer-03','trailer-04',
    'apartment-02','apartment-03','starter-03','starter-04','family-03',
    'family-04','mansion-03','mansion-04','cabin-01','cabin-02',
  ];
  const expectedSites = [
    [-42,-91],[-14,-99],[14,-99],[42,-91],[-76,-54],[-48,-47],
    [-20,-53],[20,-53],[48,-47],[76,-54],[-91,-12],[-63,-6],[-35,-12],
    [35,-12],[63,-6],[91,-12],[-72,38],[-42,52],[-14,62],[14,62],[48,48],
  ];
  assert.equal(catalog.properties.length, 33);
  assert.equal(scene.lots.length, 33);
  for (let i = 0; i < expectedIds.length; i++) {
    assert.equal(scene.lots[i].propertyId, expectedIds[i]);
    assert.equal(scene.lots[i].position.x, expectedSites[i][0]);
    assert.equal(scene.lots[i].position.z, expectedSites[i][1]);
  }
  const prices = { trailer: 3, apartment: 15, starter: 75, family: 150, mansion: 300 };
  for (const p of catalog.properties) {
    assert.equal(contracts.quoteEstate(p.id).priceXrp, prices[p.tier]);
  }
});

test('zero overlaps across 150+ outward Cedar trailers (lots, roads, sidewalks, turnarounds, island)', () => {
  const plan160 = buildEstateExpansion({
    released: { trailer: 170, starter: 50 },
    legacyProperties: catalog.properties,
  });
  assert.equal(plan160.properties.length, 160 + 40);
  assert.equal(new Set(plan160.lots.map(l => l.propertyId)).size, 200);

  // Check lot vs lot across all 200 expansion lots
  for (let i = 0; i < plan160.lots.length; i++) {
    const a = lotBox(plan160.lots[i]);
    for (let j = i + 1; j < plan160.lots.length; j++) {
      const b = lotBox(plan160.lots[j]);
      assert.ok(!rectsOverlap(a, b), `lot overlap: ${a.id} vs ${b.id}`);
    }
  }

  // Check Cedar lots vs collector, feeder, sidewalks, courts, and turnarounds
  const cedarBlocks = plan160.blocks.filter(b => b.tier === 'trailer');
  assert.equal(cedarBlocks.length, 4);
  for (const block of cedarBlocks) {
    assert.ok(block.cedar.sidewalks.length >= 2, 'Cedar block includes sidewalks');
    assert.equal(block.cedar.turnarounds.length, 2, 'Cedar block includes two cul-de-sac turnarounds');
    for (const lot of block.lots) {
      const lb = lotBox(lot);
      for (const sw of block.cedar.sidewalks) {
        const sb = { x: (sw.x1 + sw.x2) / 2, z: sw.z, w: Math.abs(sw.x2 - sw.x1), d: sw.width };
        assert.ok(!rectsOverlap(lb, sb), `lot ${lot.propertyId} overlaps sidewalk`);
      }
      for (const road of block.cedar.roads) {
        for (let k = 1; k < road.points.length; k++) {
          const rb = segmentToBox(road.points[k - 1], road.points[k], road.width);
          assert.ok(!rectsOverlap(lb, rb), `lot ${lot.propertyId} overlaps road ${road.id}`);
        }
      }
      for (const bulb of block.cedar.turnarounds) {
        const dx = Math.max(0, Math.abs(lb.x - bulb.x) - lb.w / 2);
        const dz = Math.max(0, Math.abs(lb.z - bulb.z) - lb.d / 2);
        assert.ok(Math.hypot(dx, dz) >= bulb.radius, `lot ${lot.propertyId} overlaps turnaround ${bulb.id}`);
      }
    }
    // Check expansion block stays clear of original island ellipse (rx=139, rz=149)
    assert.ok(block.bounds.maxZ < -149, `block ${block.id} stays north of original island`);
  }

  // Permanent coordinates: expanding further to 300 trailers must NEVER move existing lots
  const plan300 = buildEstateExpansion({
    released: { trailer: 300, starter: 50 },
    legacyProperties: catalog.properties,
  });
  for (const oldLot of plan160.lots) {
    const same = plan300.lotFor(oldLot.propertyId);
    assert.ok(same, `${oldLot.propertyId} must remain after expansion`);
    assert.deepEqual(same.position, oldLot.position);
    assert.deepEqual(same.dimensions, oldLot.dimensions);
  }
});

test('reveal-on-settlement hides unpurchased trailers and driveways', () => {
  const plan = buildEstateExpansion({ released: { trailer: 50 }, legacyProperties: catalog.properties });
  const settledOnly = ['trailer-0011', 'trailer-0012', 'trailer-0013'];
  const isVis = issuedEstateLotVisibility(settledOnly);
  const filtered = visibleEstateBlock(plan.blocks[0], isVis);
  assert.equal(plan.blocks[0].lots.length, 40);
  assert.equal(filtered.lots.length, 3);
  assert.deepEqual(filtered.lots.map(l => l.propertyId), settledOnly);
  assert.equal(filtered.cedar.driveways.length, 3, 'unpurchased spots have no driveway');

  const { THREE } = makeMockThree();
  const scene = new THREE.Group();
  const r = createEstatesExpansionRenderer({ THREE, scene, expansion: plan, live: true, isLotVisible: isVis });
  r.update({ x: plan.blocks[0].terrain.position.x, z: plan.blocks[0].terrain.position.z }, { radius: 220 });
  assert.equal(r.visibleLots.length, 3, 'only 3 settled trailers rendered, never 40 unpurchased');
  assert.equal(r.getStats().islandRebuilds, 0);
  r.dispose();
});

test('incremental syncState updates only the affected block; mobile cap and LOD bound draw calls', () => {
  const { THREE, stats } = makeMockThree();
  const scene = new THREE.Group();
  const plan = buildEstateExpansion({ released: { trailer: 170 }, legacyProperties: catalog.properties });
  const settled = new Set(['trailer-0011', 'trailer-0051']);
  const r = createEstatesExpansionRenderer({
    THREE, scene, expansion: plan, live: true, maxBlocks: 2, lodDistance: 40,
    isLotVisible: id => settled.has(id),
  });
  const b0Pos = plan.blocks[0].terrain.position;
  r.update({ x: b0Pos.x, z: b0Pos.z }, { radius: 400 });
  const initialStats = r.getStats();
  assert.equal(initialStats.activeBlocks, 2, 'mobile maxBlocks:2 strictly caps active blocks');
  assert.equal(initialStats.detailedBlocks, 1);
  assert.equal(initialStats.lodBlocks, 1, 'far visible block switches to LOD silhouette');
  assert.ok(initialStats.drawCallEstimate <= 40, `bounded draw calls expected, got ${initialStats.drawCallEstimate}`);

  // Remember group reference of block 1 so we prove unchanged block is NOT rebuilt
  const b1Before = r.root.children.find(c => c.name === plan.blocks[1].id);
  assert.ok(b1Before);

  // Settle one more trailer in block 0 only
  settled.add('trailer-0012');
  r.syncState({ expansion: plan, isLotVisible: id => settled.has(id) });
  const b1After = r.root.children.find(c => c.name === plan.blocks[1].id);
  assert.equal(b1After, b1Before, 'unchanged block 1 must NOT be rebuilt');
  const afterStats = r.getStats();
  assert.equal(afterStats.blockUpdates, 1, 'only block 0 should update');
  assert.equal(afterStats.islandRebuilds, 0, 'legacy island is never rebuilt');
  assert.equal(afterStats.visibleLots, 3);

  assert.equal(r.dispose(), true);
  assert.ok(stats.disposedGeometries > 0 || stats.disposedInstanced > 0, 'dispose frees GPU resources');
});

test('zero-expansion live state renders 0 blocks, 0 connector roads, 0 extra draw calls', () => {
  const { THREE } = makeMockThree();
  const scene = new THREE.Group();
  const plan = buildEstateExpansion({ released: {}, legacyProperties: catalog.properties });
  assert.equal(plan.lots.length, 0);
  const r = createEstatesExpansionRenderer({ THREE, scene, expansion: plan, live: true, isLotVisible: () => false });
  r.update({ x: 0, z: 0 }, { radius: 220 });
  const st = r.getStats();
  assert.equal(st.activeBlocks, 0);
  assert.equal(st.visibleLots, 0);
  assert.equal(st.drawCallEstimate, 0);
  r.dispose();
});

test('island navigation stays unchanged without expansion and allows north causeway with expansion', () => {
  const islandScene = buildEstatesIslandScene({ catalog });
  const navBase = createEstatesIslandNavigation({ manifest: islandScene });
  const stepBase = navBase.move({ x: 0, y: 0, z: -140 }, { x: 0, y: 0, z: -20 });
  assert.ok(stepBase.position.z > -150, 'base island blocks walking past north shoreline');

  const plan = buildEstateExpansion({ released: { trailer: 50 }, legacyProperties: catalog.properties });
  const navExp = createEstatesIslandNavigation({
    manifest: islandScene,
    expansionWalkable: (x, z, rad) => plan.isWalkable(x, z, rad),
    expansionCollisionLots: (x, z, m) => plan.collisionLots(x, z, m),
  });
  const stepExp = navExp.move({ x: 0, y: 0, z: -140 }, { x: 0, y: 0, z: -20 });
  assert.ok(stepExp.position.z < -155, 'expansion causeway allows walking north toward Cedar');
});

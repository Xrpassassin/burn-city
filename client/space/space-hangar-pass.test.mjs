// Hangar pass (Dec 26 2026): shipyard lines + upgrade paths, real-model portraits, real-player tags, peer smoothing.
// node client/space/space-hangar-pass.test.mjs (in test:orbital)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const THREE = await import('three');
const M = await import('./pilot-market.mjs');
const H = await import('./gof-hangar-core.mjs');
const Y = await import('./ship-yard-core.mjs');
const SM = await import('./space-ship-models.mjs');
const W = await import('./space-combat-core.mjs');
const { FLEET_HULLS } = await import('../js/space-fleet-core.mjs');
const T = await import('./space-player-tags-core.mjs');
const PS = await import('./peer-smooth.mjs');
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- 1) one hull list everywhere (catalog, bay specs, combat class, models, fleet wire, server whitelists)
const hulls = Object.values(M.ITEMS).filter(i => i.group === 'Hulls').map(i => i.id).sort();
const same = (list, what) => assert.deepEqual([...list].sort(), hulls, what);
same(Y.YARD_HULLS, 'shipyard lines'); same(H.HULL_IDS, 'bay specs'); same(Object.keys(W.HULL_CLASS), 'combat classes'); same(FLEET_HULLS, 'fleet wire list');
same(['cb1', ...Object.keys(SM.HULL_MODEL)], 'flight models');
const mmo = src('../../server/space-mmo.js').match(/const SHIPS = new Set\((\[[^\]]+\])/)[1];
same(JSON.parse(mmo.replace(/'/g, '"')), 'server space-mmo SHIPS');
const pvp = src('../../server/space-war-pvp.js').match(/const DMG = \{([^}]+)\}/)[1];
same(pvp.split(',').map(x => x.split(':')[0].trim()), 'server PvP DMG');
ok(/const HULLS = 9;/.test(src('../../server/space-fleet.js')), 'server fleet clamp = FLEET_HULLS length');
for (const id of ['striker', 'zenith']) { ok(W.HULL_DIMS[id], 'hitbox ' + id); ok(SM.MODEL_IDS.includes(id), 'model ' + id); }
// new hulls never reuse a pirate silhouette (players must not look like NPC pirates)
for (const id of Object.values(SM.HULL_MODEL)) ok(!Object.values(SM.ENEMY_MODEL).includes(id), 'player hull not a pirate model ' + id);

// ---- 2) lines, tiers, unlocks, buying
assert.equal(Y.tierOf('cb1'), 1); assert.equal(Y.tierOf('talon'), 2); assert.equal(Y.tierOf('striker'), 3); assert.equal(Y.tierOf('zenith'), 2);
let m = M.createMarketState({ credits: 9000, inventory: { cb1: 1 }, ship: 'cb1' });
const h0 = H.cleanHangar(null);
let e = Y.yardEntry(m, h0, 'striker'); ok(!e.unlocked && !e.canBuy && e.requiresName === 'Talon Fighter', 'striker locked behind the Talon');
ok(!Y.buyHull(m, 'striker').ok, 'buyHull refuses a locked hull');
ok(!M.tradeAtStation(m, 'veil', 'striker', 'buy').ok, 'station sale refuses a locked hull too');
const r1 = Y.buyHull(m, 'talon'); ok(r1.ok && r1.market.credits === 9000 - M.ITEMS.talon.price, 'buy talon');
const r2 = Y.buyHull(r1.market, 'striker'); ok(r2.ok && r2.market.inventory.striker === 1, 'talon unlocks striker');
ok(!Y.buyHull(r2.market, 'striker').ok, 'no double buy');
ok(!Y.buyHull({ ...m, credits: 10 }, 'talon').ok, 'credits checked');
e = Y.yardEntry(r2.market, h0, 'warden'); ok(e.delta.hull > 0 && e.clsName === 'Gunship' && e.hardpoints === 3, 'compare vs flying');
ok(Y.specLine('zenith').includes('Battlecruiser') && Y.specLine('zenith').includes('Tier II'), 'spec plate');

// ---- 3) upgrade tracks
const m0 = M.createMarketState(null);   // a new pilot: stock pulse emitter, deflector, burst thruster, survey laser
const path0 = Y.upgradePath(m0, h0, 'cb1');
assert.deepEqual(path0.map(t => t.id), ['hull', 'shields', 'engines', 'weapons', 'cargo']);
const wpn = path0.find(t => t.id === 'weapons');
ok(wpn.tiers.every((x, i, a) => !i || x.price && M.ITEMS[x.id].power >= M.ITEMS[a[i - 1].id].power), 'weapon track climbs in damage');
ok(wpn.next.id === 'gun-ion', 'next gun after the stock pulse emitter');
ok(path0.find(t => t.id === 'hull').next.id === 'armor-1' && path0.find(t => t.id === 'hull').next.bay === 0, 'armor I into bay 1');
// fill CB1's two bays: module tracks block with bays-full, core tracks still move
let h = { v: 1, owned: { 'armor-1': 1, 'cargo-1': 1 }, fit: { cb1: ['armor-1', 'cargo-1'] } };
const p2 = Y.upgradePath(m0, H.cleanHangar(h), 'cb1');
ok(p2.find(t => t.id === 'hull').next.id === 'armor-2' && !p2.find(t => t.id === 'hull').next.blocked, 'same-category upgrade swaps in place');
ok(p2.find(t => t.id === 'shields').next.kind === 'core', 'shield generator first');
const eng = Y.upgradePath({ ...m0, inventory: { ...m0.inventory, 'boost-basic': 1, 'boost-ion': 1, 'boost-fusion': 1 }, fitted: { ...m0.fitted, boost: 'boost-fusion' } }, H.cleanHangar(h), 'cb1').find(t => t.id === 'engines');
ok(eng.next.kind === 'module' && eng.next.blocked === 'bays-full', 'thrusters blocked when every bay is used');
ok(Y.upgradePath(m, h0, 'cb1').every(t => t.level >= 0 && t.level <= t.max), 'levels in range');

// ---- 4) portraits = the model the flight draws, framed whole
const P = src('./ship-portraits.mjs');
ok(/shipLoTier = \(city = globalThis.__city\) => !!\(city\?\.MOBILE \|\| city\?\.TIER === 'low'\)/.test(P), 'portrait tier = flight tier test');
ok(/lo: !!\(city.MOBILE \|\| city.TIER === 'low'\)/.test(src('./space-combat.mjs')), 'space-combat uses the same tier test');
ok(/cb1\.gltf/.test(P) && /-tex-512/.test(P), 'CB1 portrait = the near-view cb1.gltf (512 px textures on phones)');
ok(/hi = level === 'near' && !c.MOBILE && c.TIER !== 'low'/.test(src('../js/city-space.mjs')), 'city-space near view tiering unchanged');
const pm = await (async () => { globalThis.location = { search: '' }; return import('./ship-portraits.mjs'); })();
for (const id of hulls) assert.equal(pm.flightModel(id), id === 'cb1' ? 'cb1' : SM.HULL_MODEL[id], 'portrait model ' + id);
for (const [cls, id] of Object.entries(SM.ALLY_MODEL)) assert.equal(pm.flightModel('wing:' + cls), id, 'wingman portrait ' + cls);
assert.equal(pm.flightModel('nope'), null);
// every hull's box (from the baked GLB) fits inside the portrait frame at the portrait angle
function glbDims(file) {
  const b = readFileSync(file), jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl)), N = { 5120: 127, 5122: 32767 }, out = {};
  J.nodes.forEach(nd => { if (nd.mesh === undefined) return; const p = J.meshes[nd.mesh].primitives[0], a = J.accessors[p.attributes.POSITION], k = a.normalized ? N[a.componentType] : 1, s = nd.scale || [1, 1, 1], t = nd.translation || [0, 0, 0];
    out[nd.name] = { min: a.min.map((v, i) => Math.max(v / k, -1) * s[i] + t[i]), max: a.max.map((v, i) => v / k * s[i] + t[i]) }; });
  return out;
}
for (const file of ['ships.glb', 'ships-lo.glb']) {
  const dims = glbDims(new URL('../assets/space/ships/' + file, import.meta.url));
  for (const id of Object.values(SM.HULL_MODEL)) {
    const d = dims[id]; ok(d, file + ' has ' + id);
    const piv = new THREE.Object3D(); piv.rotation.set(0, pm.PORTRAIT_YAW, 0); piv.updateMatrixWorld(true);
    const corners = []; for (let c = 0; c < 8; c++) corners.push(new THREE.Vector3(c & 1 ? d.max[0] : d.min[0], c & 2 ? d.max[1] : d.min[1], c & 4 ? d.max[2] : d.min[2]).applyMatrix4(piv.matrixWorld));
    const box = new THREE.Box3().setFromPoints(corners), f = pm.frameFor(box), cam = new THREE.PerspectiveCamera(28, pm.PORTRAIT_W / pm.PORTRAIT_H, .1, 2000);
    const ctr = new THREE.Vector3(...f.center); pm.placeCamera(THREE, cam, box, f, ctr);
    for (const v of corners) { const q = v.clone().project(cam); ok(Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1, `${file} ${id} corner inside the portrait`); }
    // the fitted (axis-aligned, as setFromObject gives) box fills ~FILL of the frame: no more tiny hulls
    let ext = 0; for (let c = 0; c < 8; c++) { const q = new THREE.Vector3(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z).project(cam); ext = Math.max(ext, Math.abs(q.x), Math.abs(q.y)); }
    ok(ext > .85 && ext <= 1, `${file} ${id} fills the portrait (${ext.toFixed(2)})`);
  }
}
// Dec 26 polish: the silhouette fit (hull's own points) fills FILL of the frame on its long axis, centred, nothing clipped
{
  const dims = glbDims(new URL('../assets/space/ships/ships-lo.glb', import.meta.url));
  for (const id of Object.values(SM.HULL_MODEL)) {
    const d = dims[id], piv = new THREE.Object3D(); piv.rotation.set(0, pm.PORTRAIT_YAW, 0); piv.updateMatrixWorld(true);
    // a diamond silhouette (mid-edge points of the box) is much smaller than its yawed AABB: the old fit left it small
    const mid = (a, b) => (a + b) / 2, pts = [];
    for (const [x, y, z] of [[d.min[0], mid(d.min[1], d.max[1]), mid(d.min[2], d.max[2])], [d.max[0], mid(d.min[1], d.max[1]), mid(d.min[2], d.max[2])], [mid(d.min[0], d.max[0]), d.min[1], mid(d.min[2], d.max[2])], [mid(d.min[0], d.max[0]), d.max[1], mid(d.min[2], d.max[2])], [mid(d.min[0], d.max[0]), mid(d.min[1], d.max[1]), d.min[2]], [mid(d.min[0], d.max[0]), mid(d.min[1], d.max[1]), d.max[2]]])
      pts.push(new THREE.Vector3(x, y, z).applyMatrix4(piv.matrixWorld));
    const corners = []; for (let c = 0; c < 8; c++) corners.push(new THREE.Vector3(c & 1 ? d.max[0] : d.min[0], c & 2 ? d.max[1] : d.min[1], c & 4 ? d.max[2] : d.min[2]).applyMatrix4(piv.matrixWorld));
    const box = new THREE.Box3().setFromPoints(corners), f = pm.frameFor(box), cam = new THREE.PerspectiveCamera(28, pm.PORTRAIT_W / pm.PORTRAIT_H, .1, 2000);
    const ctr = new THREE.Vector3(...f.center), d0 = pm.placeCamera(THREE, cam, box, f, ctr);
    let before = 0; for (const v of pts) { const q = v.clone().project(cam); before = Math.max(before, Math.abs(q.x), Math.abs(q.y)); }
    pm.silhouetteFit(THREE, cam, pts, ctr, d0);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const v of pts) { const q = v.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const e = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    ok(x0 >= -1.001 && x1 <= 1.001 && y0 >= -1.001 && y1 <= 1.001, `silhouette ${id} inside the portrait`);
    ok(Math.abs(e - pm.FILL) < .04, `silhouette ${id} fills ${pm.FILL} (${e.toFixed(2)}, box fit gave ${before.toFixed(2)})`);
    ok(Math.abs(x0 + x1) < .03 && Math.abs(y0 + y1) < .03, `silhouette ${id} centred`);
  }
  ok(/samplePoints\(T, pivot\)/.test(src('./ship-portraits.mjs')) && /TIGHT_FIT/.test(src('./ship-portraits.mjs')), 'portraits use the silhouette fit (kill switch ?shipportraits=box)');
}
// every hangar/shipyard/station ship picture goes through paintPortrait
ok(/paintPortrait\(ic, thumb\)/.test(src('./space-fleet-ui.mjs')), 'ISS hangar rows');
ok(/'wing:' \+ t\.cls/.test(src('./space-fleet-ui.mjs')) && /'wing:' \+ spec\.cls/.test(src('./space-fleet-ui.mjs')), 'tavern + squadron rows show the wingman hull');
ok((src('./gof-ui.mjs').match(/paintPortrait\(/g) || []).length >= 2, 'GoF terminal ship tab');
const G = src('./gof-hangar.mjs');
ok((G.match(/paintPortrait\(/g) || []).length >= 2 && /lo = shipLoTier\(\)/.test(G) && /assets\/space\/cb1\.gltf/.test(G) && !/cb1-lod\.gltf/.test(G), 'bay chips + yard rows + preview tier/CB1 = flight');
ok(!/thumbStyle\(id\)/.test(src('./space-fleet-ui.mjs')), 'no baked strip as the primary hangar picture');

// ---- 5) real-player tags
assert.equal(T.fmtDist(420), '420 m'); assert.equal(T.fmtDist(2440), '2.4 km'); assert.equal(T.fmtDist(23000), '23 km');
ok(T.opacityAt(500) === 1 && T.opacityAt(20000) === T.MIN_OPACITY && T.opacityAt(5000) < 1 && T.opacityAt(5000) > T.opacityAt(8000), 'fades with range');
assert.equal(T.detailAt(800), 'full'); assert.equal(T.detailAt(4000), 'name'); assert.equal(T.detailAt(9000), 'dot');
const many = Array.from({ length: 10 }, (_, i) => ({ id: i, d: 300 + i * 900, x: 60 + (i % 3) * 130, y: 60 + Math.floor(i / 3) * 150 }));
let plan = T.planTags(many, { vw: 390, vh: 664 });
ok([...plan.values()].filter(p => p.show).length === T.MAX_TAGS, 'at most MAX_TAGS tags');
ok(!plan.get(9).show && plan.get(0).show, 'nearest first');
plan = T.planTags([{ id: 1, d: 400, x: 200, y: 100 }, { id: 2, d: 600, x: 210, y: 105 }], { vw: 390, vh: 664 });
ok(plan.get(1).detail === 'full' && (plan.get(2).detail === 'dot' || !plan.get(2).show), 'overlapping tag drops to the pin (or hides)');
plan = T.planTags([{ id: 1, d: 400, x: 200, y: 100 }, { id: 2, d: 600, x: 290, y: 120 }], { vw: 390, vh: 664 });
ok(plan.get(2).show && plan.get(2).detail === 'dot', 'a tag whose name box overlaps keeps its pin');
plan = T.planTags([{ id: 1, d: 7000, x: 200, y: 100 }, { id: 2, d: 9000, x: 204, y: 102 }], { vw: 390, vh: 664 });
ok(plan.get(1).show && !plan.get(2).show, 'overlapping pins: the farther one hides');
plan = T.planTags([{ id: 1, d: 400, x: 40, y: 100 }, { id: 2, d: 500, x: 200, y: 100 }, { id: 3, d: 600, x: 350, y: 300 }], { vw: 390, vh: 664, fight: true });
ok(plan.get(1).detail !== 'dot' && plan.get(2).detail !== 'dot' && plan.get(3).detail === 'dot', 'fight: only the nearest two keep names');
plan = T.planTags([{ id: 1, d: 400, x: 195, y: 340 }], { vw: 390, vh: 664, keepout: T.centreKeepout(390, 664) });
ok(plan.get(1).detail === 'name', 'centre keep-out (notify-lane): name + distance only');
plan = T.planTags([{ id: 1, d: 400, x: 2, y: 200 }], { vw: 320, vh: 568 });
ok(plan.get(1).x >= T.BOX.full[0] / 2, 'tag clamped on screen (iPhone SE)');
ok(!T.planTags([{ id: 1, d: 400, x: null, y: null }], { vw: 390, vh: 664 }).get(1).show, 'off-screen: no tag');
plan = T.planTags([{ id: 1, d: 400, x: 200, y: 200 }], { vw: 390, vh: 664, obstacles: [{ x: 200, y: 185, w: 140, h: 20 }] });
ok(plan.get(1).detail === 'full' && plan.get(1).below, 'a nav label above the ship: the tag flips below');
plan = T.planTags([{ id: 1, d: 400, x: 200, y: 200 }], { vw: 390, vh: 664, obstacles: [{ x: 200, y: 185, w: 140, h: 20 }, { x: 200, y: 245, w: 140, h: 30 }] });
ok(plan.get(1).detail === 'dot' && !plan.get(1).below, 'covered both ways: pin only');
const MMO = src('./space-mmo.mjs');
ok(/if \(PLAYER_TAGS_ON\) playerTags\(list, camL\)/.test(MMO) && /sort\(\(a, b\) => dist2\(a\) - dist2\(b\)\)\.slice\(0, MAX_SHIPS\)/.test(MMO), 'tags wired + nearest peers kept');
ok(/class="dm"/.test(MMO) && /clip-path:polygon\(0 0,100% 0,50% 100%\)/.test(MMO) && !/class="mk/.test(MMO), 'player pin, never the nav diamond or the pirate bracket');

// ---- 6) peer smoothing: less error than the old exponential chase on a jittery 5 Hz feed
function sim(classic) {
  let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const truth = t => { const a = t * 250 / 600; return { x: Math.cos(a) * 600, y: 0, z: Math.sin(a) * 600, yaw: a, pitch: 0 }; };
  const arr = []; for (let k = 1; k < 200; k++) { let d = .05 + rnd() * .12; if (rnd() < .1) d += .25; arr.push([k * .2 + d, truth(k * .2)]); } arr.sort((a, b) => a[0] - b[0]);
  const q = { cur: { ...truth(0) } }; PS.ingest(q, truth(0), 0); let i = 0, e2 = 0, c = 0;
  for (let t = 0; t < 38; t += 1 / 30) { while (i < arr.length && arr[i][0] <= t) { PS.ingest(q, arr[i][1], arr[i][0]); i++; } PS.advance(q, 1 / 30, t, { classic });
    if (t > 2) { const tr = truth(t); e2 += (q.cur.x - tr.x) ** 2 + (q.cur.z - tr.z) ** 2; c++; } }
  return Math.sqrt(e2 / c);
}
const before = sim(true), after = sim(false);
ok(after < before * .6, `peer error ${after.toFixed(1)} m vs classic ${before.toFixed(1)} m`);
const jq = { cur: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 } }; PS.ingest(jq, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, 0); PS.ingest(jq, { x: 9000, y: 0, z: 0, yaw: 0, pitch: 0 }, .2); PS.advance(jq, 1 / 30, .21);
ok(jq.cur.x === 9000 && jq.vel.x === 0, 'jump snaps, no velocity from a teleport');

console.log(`space-hangar-pass: ${n} checks ok (peer rms ${before.toFixed(1)} → ${after.toFixed(1)} m)`);

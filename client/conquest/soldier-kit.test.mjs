// Incursion soldiers (Dec 28, 2026; Derrik: "most enemies appear as sparse pixels and the player model is not realistic enough").
// Covers: the baked soldier GLB (one skinned mesh, one material, CC0 UAL clips, per-class kit via _class, triangle budget, team
// swatch), the far vertex-animation bake (closed human silhouette: no giant triangles and few open edges, unlike the old crowd bakes
// whose torso was one triangle), LOD selection and the near pool (nearest N, hysteresis, dying soldiers keep their slot), the layered
// animation (legs / upper body / death) and the rifle IK (hands on the grip), the ?soldiers=classic kill switch, licences, and the
// page wiring (player body, MSAA on phones, crowd silhouette growth, no light added).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const here = p => fileURLToPath(new URL(p, import.meta.url)), read = p => readFileSync(here(p), 'utf8');
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'load') this.onload = f; if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => { };   // node has no image decoder: GLTFLoader reports the textures
const THREE = await import('three');
const SK = await import('./soldier-kit.mjs');
const kit = await SK.loadSoldierKit(new URL('../assets/conquest/troops/infantry.glb', import.meta.url).href);
console.warn = _w; console.error = _e;

// ---------- the asset: one skinned mesh + one material, every clip, every class kit, budgets
assert.equal(SK.SOLDIERS, true, 'no location = soldiers on');
let skinned = 0; kit.scene.traverse(o => { if (o.isSkinnedMesh) skinned++; }); assert.equal(skinned, 1, 'one skinned mesh = one draw per soldier');
assert.ok(kit.material.isMeshStandardMaterial && !Array.isArray(kit.material), 'one PBR material');
for (const c of ['idle', 'walk', 'jog', 'sprint', 'crouch', 'crouchWalk', 'aim', 'shoot', 'reload', 'hit', 'death']) assert.ok(kit.clips[c] && kit.clips[c].tracks.length > 10, 'clip ' + c);
assert.ok(kit.clips.crouch.tracks.some(t => t.name === 'pelvis.position'), 'crouch lowers the hips');
for (const c of SK.CLASSES) { assert.ok(kit.tris[c] > 9000 && kit.tris[c] <= 16500, `${c} near soldier ${kit.tris[c]} tris within the phone budget`); }
assert.notEqual(kit.tris.trooper, kit.tris.sniper, 'class kits differ (helmet + plates vs boonie + light rig)');
assert.ok(kit.tris.elite > kit.tris.trooper && kit.tris.heavy > kit.tris.trooper, 'heavy / elite carry more armour');
for (const c of SK.CLASSES) assert.equal(kit.geos[c].attributes.position, kit.geos.trooper.attributes.position, c + ' shares the vertex buffer');
assert.deepEqual(SK.classIndex([0, 1, 2, 3, 4, 5], [63, 63, 63, 1, 63, 2], 'trooper'), [0, 1, 2], 'classIndex keeps only triangles whose vertices carry the class bit');
assert.equal(SK.classOf('nope'), 'trooper');
const glb = here('../assets/conquest/troops/infantry.glb'), farBin = here('../assets/conquest/troops/infantry.far.bin');
assert.ok(statSync(glb).size < 700000, `infantry.glb stays slim (${statSync(glb).size} B)`);
const gj = (() => { const b = readFileSync(glb), L = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + L).toString()); })();
assert.ok(gj.extensionsUsed.includes('EXT_meshopt_compression') && gj.extensionsUsed.includes('EXT_texture_webp'), 'meshopt + webp');
assert.equal(gj.materials.length, 1); assert.ok(gj.materials[0].normalTexture, 'normal map');
assert.ok(Array.isArray(gj.asset.extras?.team) && gj.asset.extras.team.length === 4, 'team swatch rect recorded');
// the team swatch is pure white in the atlas (the page paints it per side)
{ const tex = gj.images.length; assert.equal(tex, 2, 'base colour + normal'); }

// ---------- far LOD: a closed silhouette at every frame (the old crowd bakes: torso = one triangle, ~45 % open edges)
const meta = JSON.parse(read('../assets/conquest/troops/infantry.far.json')), bin = readFileSync(farBin).buffer.slice(0);
assert.equal(meta.id, 'infantry'); assert.equal(meta.idleFrame, meta.walkFrames); assert.equal(meta.frames, meta.walkFrames + 1);
assert.ok(meta.tris >= 1200 && meta.tris <= 2000, 'far tris ' + meta.tris); assert.ok(statSync(farBin).size < 260000, 'far bin size');
{ const V = meta.verts, idx = new Uint16Array(bin, meta.idxOffset, meta.indices), qp = new Int16Array(bin.slice(meta.posOffset, meta.posOffset + V * meta.frames * 6));
  const P = (f, v) => [0, 1, 2].map(c => meta.min[c] + (qp[(f * V + v) * 3 + c] + 32768) / 65535 * meta.size[c]);
  for (const f of [0, 5, meta.idleFrame]) {
    // weld by position, then count open edges and the longest edge
    const key = v => P(f, v).map(x => Math.round(x * 2000)).join(','), wid = new Map(), w = []; for (let v = 0; v < V; v++) { const k = key(v); if (!wid.has(k)) wid.set(k, wid.size); w.push(wid.get(k)); }
    const ec = new Map(); let longest = 0, area = 0, surface = 0;
    for (let t = 0; t < idx.length; t += 3) { const a = P(f, idx[t]), b = P(f, idx[t + 1]), c = P(f, idx[t + 2]);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) longest = Math.max(longest, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], vv = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const ar = Math.hypot(u[1] * vv[2] - u[2] * vv[1], u[2] * vv[0] - u[0] * vv[2], u[0] * vv[1] - u[1] * vv[0]) / 2; area = Math.max(area, ar); surface += ar;
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const A = w[idx[t + i]], B = w[idx[t + j]], k = A < B ? A + ',' + B : B + ',' + A; ec.set(k, (ec.get(k) || 0) + 1); } }
    const open = [...ec.values()].filter(n => n === 1).length / ec.size;
    assert.ok(open < .2, `far frame ${f}: ${(open * 100).toFixed(1)} % open edges (closed silhouette)`);
    // the old citizen crowd bakes: 0.7–0.8 m² of surface, biggest triangle 0.07–0.09 m² (a whole torso); a clothed soldier is ~2 m²
    assert.ok(surface > 1.6, `far frame ${f}: full body surface (${surface.toFixed(2)} m²)`);
    assert.ok(longest < .55 && area < .05, `far frame ${f}: no giant triangles (edge ${longest.toFixed(2)} m, area ${area.toFixed(3)} m²)`);
    const ys = []; for (let v = 0; v < V; v++) ys.push(P(f, v)[1]); assert.ok(Math.min(...ys) > -.01 && Math.max(...ys) > 1.55 && Math.max(...ys) < 1.95, 'feet on the ground, head at soldier height');
  }
}

// ---------- LOD selection + near pool
assert.equal(SK.lodFor(5), 'near'); assert.equal(SK.lodFor(23.9), 'near'); assert.equal(SK.lodFor(26), 'far'); assert.equal(SK.lodFor(26, true), 'near', 'hysteresis keeps a pooled soldier'); assert.equal(SK.lodFor(31, true), 'far');
const scene = new THREE.Scene(), pool = SK.createSoldierPool(scene, kit, { lowTier: true, tint: { p: '#ff9a4a', e: '#7cff6a' } });
assert.equal(pool.pool, 4, 'phones pool 4 full rigs');
const U = (id, d, extra = {}) => ({ id, x: d, z: 0, yaw: 0, side: id % 2 ? 'e' : 'p', cls: SK.CLASSES[id % 6], alive: true, hp: 100, moving: false, ...extra });
const units = [U(1, 3), U(2, 8), U(3, 12), U(4, 18), U(5, 22), U(6, 40), U(7, 70)], cam = { x: 0, z: 0 };
const state = u => ({ moving: u.moving ? 1 : 0, speed: u.moving ? 5 : 0, alive: u.alive, hp: u.hp, ready: 1, reload: !!u.reload });
let ids = pool.update(units, cam, 1 / 30, state, () => 0);
assert.deepEqual([...ids].sort(), [1, 2, 3, 4], 'nearest four get full rigs, the rest stay in the crowd');
assert.equal(pool.stats().shown, 4); assert.deepEqual(pool.stats().classes.sort(), ['engineer', 'heavy', 'officer', 'sniper'].sort(), 'each pooled soldier wears its class kit');
const s1 = pool.slots.find(s => s.unit?.id === 1);
assert.notEqual(s1.mesh.material, pool.slots.find(s => s.unit?.id === 2).mesh.material, 'sides use their own team material');
assert.equal(s1.mesh.material.customProgramCacheKey(), pool.slots.find(s => s.unit?.id === 2).mesh.material.customProgramCacheKey(), 'same program for both sides');
units[4].x = 40; units[0].alive = false; units[0].hp = 0; units[0].x = 90; ids = pool.update(units, cam, .5, state, () => 0);   // the core moves the dead to their spawn
assert.ok(ids.has(1) && s1.dead, 'a soldier killed up close keeps its slot to fall'); assert.equal(s1.root.position.x, 3, 'and falls where he died'); assert.ok(s1.act.lo_death.getEffectiveWeight() === 1, 'death clip plays');
{ const crowd = [...units, U(11, 5), U(12, 6), U(13, 7)]; const busy = pool.update(crowd, cam, 1 / 30, state, () => 0);
  assert.ok(!busy.has(1) && [11, 12, 13, 2].every(i => busy.has(i)), 'live soldiers close by take the rigs before a falling body'); pool.update(units, cam, 1 / 30, state, () => 0); }
for (let i = 0; i < 6; i++) ids = pool.update(units, cam, .5, state, () => 0);
assert.ok(!ids.has(1) && ids.size === 3, 'the body leaves the pool after the fall');
{ // a soldier the crowd was drawing (pool full) dies close by: he takes a free rig and falls where he was last seen
  const p2 = SK.createSoldierPool(new THREE.Scene(), kit, { lowTier: true }), us = [U(21, 3), U(22, 4), U(23, 5), U(24, 6), U(25, 9)];
  let got = p2.update(us, cam, 1 / 30, state, () => 0); assert.ok(!got.has(25), 'the fifth soldier is in the crowd');
  us[0].x = 60; got = p2.update(us, cam, 1 / 30, state, () => 0); assert.ok(got.has(25), 'he takes the rig freed by a soldier walking away');
  const p3 = SK.createSoldierPool(new THREE.Scene(), kit, { lowTier: true }), vs = [U(31, 3), U(32, 4), U(33, 5), U(34, 6), U(35, 9)];
  p3.update(vs, cam, 1 / 30, state, () => 0); vs[0].x = 60; vs[4].alive = false; vs[4].hp = 0; vs[4].x = 120;   // 31 walks off, 35 is shot the same frame
  got = p3.update(vs, cam, 1 / 30, state, () => 0); const body = p3.slots.find(s => s.unit?.id === 35);
  assert.ok(got.has(35) && body && body.dead && body.root.position.x === 9, 'a soldier killed outside the pool still falls where he died');
  vs[3].alive = false; vs[3].hp = 0; vs[3].x = 120; got = p3.update(vs, cam, 1 / 30, state, () => 0);
  assert.ok(got.has(34) && p3.slots.find(s => s.unit?.id === 34).dead, 'a pooled soldier keeps his rig to fall');
  const vanish = [U(41, 3)]; const p4 = SK.createSoldierPool(new THREE.Scene(), kit, { lowTier: true }); vanish[0].alive = false; vanish[0].hp = 0;
  assert.ok(!p4.update(vanish, cam, 1 / 30, state, () => 0).has(41), 'a soldier never seen alive (joined dead) gets no fall');
  vs[2].alive = false; vs[2].x = 120; got = p3.update(vs, cam, 1 / 30, state, () => 0);   // hp left: benched, or the mate the player took over
  assert.ok(!got.has(33), 'a soldier who leaves without being killed does not fall'); }
units[0].alive = true; units[0].hp = 100; units[0].x = 2; ids = pool.update(units, cam, 1 / 30, state, () => 0); const back = pool.slots.find(s => s.unit?.id === 1);
assert.ok(back && !back.dead && back.act.lo_death.getEffectiveWeight() === 0, 'respawned soldier stands again');

// ---------- layered animation + rifle IK on a lone soldier
const sol = SK.makeSoldier(kit, { cls: 'trooper' }); scene.add(sol.root);
const u = U(9, 0, { yaw: 0 });
for (let i = 0; i < 30; i++) SK.driveSoldier(sol, u, 1 / 30, { moving: 1, speed: 5, alive: true, hp: 100, ready: 1 });
assert.ok(sol.act.lo_jog.getEffectiveWeight() > .9 && sol.act.lo_idle.getEffectiveWeight() < .1, 'running legs when moving');
for (let i = 0; i < 30; i++) SK.driveSoldier(sol, u, 1 / 30, { moving: 0, speed: 0, crouch: true, alive: true, hp: 100, ready: 1 });
assert.ok(sol.act.lo_crouch.getEffectiveWeight() > .9, 'crouch');
SK.driveSoldier(sol, u, 1 / 30, { moving: 0, alive: true, hp: 70, ready: 1 }); SK.driveSoldier(sol, u, .1, { moving: 0, alive: true, hp: 70, ready: 1 });
assert.ok(sol.act.up_hit.getEffectiveWeight() > .2, 'flinch on damage');
SK.driveSoldier(sol, u, 1 / 30, { moving: 0, alive: true, hp: 70, ready: 1, reload: true, reloadDur: 1.8 }); for (let i = 0; i < 10; i++) SK.driveSoldier(sol, u, 1 / 30, { moving: 0, alive: true, hp: 70, ready: 1, reload: true });
assert.ok(sol.act.up_reload.getEffectiveWeight() > .5, 'reload upper body');
// hands on the rifle: right on the grip, left on the fore-grip (world targets ~30 cm ahead of the chest)
sol.root.position.set(0, 0, 0); sol.root.rotation.y = Math.PI - u.yaw; sol.root.updateMatrixWorld(true);
const grip = (q, g, f) => { g.set(.17, 1.33, -.26); f.set(.16, 1.34, -.47); return true; };
for (let i = 0; i < 10; i++) SK.driveSoldier(sol, u, 1 / 30, { moving: 0, alive: true, hp: 70, ready: 1 }, grip);
const hr = new THREE.Vector3(), hl = new THREE.Vector3(); sol.root.updateMatrixWorld(true); sol.armR.hand.getWorldPosition(hr); sol.armL.hand.getWorldPosition(hl);
assert.ok(hr.distanceTo(new THREE.Vector3(.17, 1.33, -.26)) < .03, 'right hand on the grip ' + hr.toArray().map(v => v.toFixed(2)));
assert.ok(hl.distanceTo(new THREE.Vector3(.16, 1.34, -.47)) < .04, 'left hand on the handguard (bladed stance) ' + hl.toArray().map(v => v.toFixed(2)));
SK.driveSoldier(sol, u, 1 / 30, { alive: false, hp: 0 }); for (let i = 0; i < 40; i++) SK.driveSoldier(sol, u, 1 / 15, { alive: false, hp: 0 });
sol.root.updateMatrixWorld(true); const head = new THREE.Vector3(); sol.root.getObjectByName('Head').getWorldPosition(head); assert.ok(head.y < .7, 'death fall ends on the ground (head ' + head.y.toFixed(2) + ' m)');

// ---------- kill switch + roster
globalThis.location = { search: '?soldiers=classic' };
const SK2 = await import('./soldier-kit.mjs?classic'); assert.equal(SK2.SOLDIERS, false, '?soldiers=classic = old models');
const IM = await import('./infantry-model.mjs');
assert.deepEqual(IM.conquestInfantryRoster('league', 'vorr', { soldiers: true }), ['infantry']); assert.equal(IM.conquestInfantrySkin('vorr', 4, true), 'infantry');
assert.deepEqual(IM.conquestInfantryRoster('league', 'vorr', { low: true }), ['patrol-officer'], 'classic roster unchanged');
assert.ok(IM.crowdGrow.value.y === 0, 'crowd silhouette growth is off unless the page turns it on');

// ---------- page wiring + licences
const page = read('./conquest.mjs'), crowd = read('./infantry-model.mjs');
assert.match(page, /antialias: !lowTier \|\| \(SOLDIERS && touch\)/, 'phones get MSAA with the new soldiers (DPR cap unchanged)');
assert.match(page, /R\.setPixelRatio\(Math\.min\(devicePixelRatio \|\| 1, lowTier \? 1 : 1\.5\)\)/, 'mobile DPR cap kept');
assert.match(page, /createSoldierPool\(S, kit/); assert.match(page, /makeSoldier\(kit, \{ cls: P\.cls/, 'the player wears the soldier body');
assert.match(page, /R\.compileAsync\(S, C\)/, 'soldier programs linked before battle');
assert.match(crowd, /uniform vec3 vatGrow/); assert.match(crowd, /customProgramCacheKey = \(\) => 'vat-shared'/, 'one crowd program (growth is a uniform)');
assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere)Light/.test(read('./soldier-kit.mjs')), 'no lights added');
const credits = read('../assets/conquest/troops/CREDITS.md');
for (const k of ['Universal Base Characters', 'Modular Character Outfits', 'Universal Animation Library', 'CC0']) assert.ok(credits.includes(k), 'credits name ' + k);
assert.ok(existsSync(here('../../scripts/conquest-troops/bake-infantry.mjs')), 'bake script shipped');
console.log('soldier-kit tests passed');

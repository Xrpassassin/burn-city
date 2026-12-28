// Quest-giver NPCs (Undercroft hub scribe + warden, Wilds' Mara Venn, Deep Wilds' Orrick Vale + Sable Kest) stand on the
// realistic folk body instead of the primitive capsule-and-visor walker: one body under the walker after the real GLBs
// load, primitive rig hidden, outfit/sex/skin from the NPC's look, poseWalker still drives Idle, walker API kept.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx2d = { createRadialGradient: () => ({ addColorStop() { } }), fillRect() { }, fill() { }, beginPath() { }, arc() { }, drawImage() { }, getImageData: () => ({ data: [] }), putImageData() { } };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: () => ctx2d }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => { };
const THREE = await import('three');
const { buildFolkNpc, folkLookFor, NPCS_CLASSIC, wearFolk, FOLK_SLOTS } = await import('./folk-npc.mjs');
const { poseWalker } = await import('./walker.js');

// 1. look mapping
assert.equal(NPCS_CLASSIC, false);
assert.deepEqual(folkLookFor({ skin: 0, hair: 0x1a1210 }), { sex: 'm', skin: 0, hair: 0, hairCol: 2, armor: 'leather_cuirass' });
assert.equal(folkLookFor({ skin: 4 }).skin, 2);
assert.equal(folkLookFor({ sex: 'f', armor: 'wardens_mail' }).armor, 'wardens_mail');
assert.equal(folkLookFor({ hair: 0x4a2a18 }).hairCol, 1);

// 2. real body after load, primitive rig hidden, still one walker group with the old userData
const w = buildFolkNpc({ suit: 0x3a1c14, accent: 0xff9a40, skin: 2, hair: 0x1a1210, armor: 'scribes_mantle', sex: 'f' });
assert.ok(w.userData.legs?.length === 2 && w.userData.arms?.length === 2, 'walker API kept');
const prim = w.children.filter(c => c.renderOrder !== -1 && c.name !== 'folk-avatar');
assert.ok(prim.length && prim.every(c => !c.visible), 'primitive rig hidden while loading');
let folk = null; for (let i = 0; i < 200 && !folk; i++) { await new Promise(r => setTimeout(r, 25)); folk = w.children.find(c => c.name === 'folk-avatar'); }
console.warn = _w; console.error = _e;
assert.ok(folk, 'folk body mounted');
assert.ok(prim.every(c => !c.visible), 'primitive rig stays hidden under the folk body');
let skinned = 0; folk.traverse(o => { if (o.isSkinnedMesh) skinned++; }); assert.ok(skinned >= 3, 'skinned folk parts: ' + skinned);
const bb = new THREE.Box3().setFromObject(folk, true), h = bb.max.y - bb.min.y; assert.ok(h > 1.55 && h < 2.1, 'adult human height ' + h.toFixed(2));
// 3. poseWalker drives the folk Idle (mixer advances, no throw), turning plays a step
poseWalker(w, 0, 0, 1); poseWalker(w, .5, 0, 1.5); poseWalker(w, 1, .25, 2);
assert.equal(typeof w.userData.defaultAvatar.update, 'function');

// 3b. props built for the primitive walker re-seat on the folk body: hat on the real head top riding the Head bone,
// pack against the real upper back riding spine_03; folk-sized geometry swapped in; classic walkers keep their prop
{ const hat = new THREE.Mesh(new THREE.CylinderGeometry(.32, .36, .1, 12).translate(0, 1.95, 0)), hatGeo = new THREE.CylinderGeometry(.2, .215, .03, 14).translate(0, .015, 0);
  w.add(hat); wearFolk(w, hat, 'head', hatGeo);   // body already loaded: seats at once
  assert.equal(hat.parent?.name, 'Head', 'hat rides the Head bone'); assert.equal(hat.geometry, hatGeo); assert.ok(hat.visible);
  const top = new THREE.Box3().setFromObject(folk, true).max.y, hp = hat.getWorldPosition(new THREE.Vector3());
  assert.ok(hp.y < top && hp.y > top - .2, `hat brim ${hp.y.toFixed(2)} sits just under the head top ${top.toFixed(2)} (was 1.95 m)`);
  const w2 = buildFolkNpc({ sex: 'f', skin: 3 }), pack = new THREE.Mesh(new THREE.BoxGeometry(.36, .42, .16).translate(0, 1.2, .2));
  w2.add(pack); wearFolk(w2, pack, 'back', new THREE.BoxGeometry(.3, .36, .13).translate(0, -.04, .065));
  assert.ok(!pack.visible, 'pack waits hidden for the folk body');
  for (let i = 0; i < 200 && !pack.visible; i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(pack.parent?.name, 'spine_03', 'pack rides the upper spine'); w2.updateWorldMatrix(true, true);
  const pp = w2.worldToLocal(pack.getWorldPosition(new THREE.Vector3())), sp = w2.worldToLocal(w2.userData.defaultAvatar.hero.bone('spine_03').getWorldPosition(new THREE.Vector3()));
  assert.ok(pp.z > sp.z + .03 && pp.z < sp.z + .15, 'pack against the back (+Z), not floating: ' + (pp.z - sp.z).toFixed(3));
  assert.ok(Math.abs(pp.y - sp.y) < .08, 'pack at shoulder-blade height');
  assert.ok(FOLK_SLOTS.head && FOLK_SLOTS.back);
  const cw = (await import('./walker.js')).buildWalker({}), cp = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1)); cw.add(cp);
  assert.equal(wearFolk(cw, cp, 'head'), cp); assert.ok(cp.visible && cp.parent === cw, 'a classic walker keeps its prop as placed'); }

// 4. wiring: every quest-giver site uses it; robes/cloaks of the primitive skipped under the folk outfit; kill switch
const hub = read('./underground-hub.js'), wilds = read('./wilds.js'), deep = read('./wilds-deep.js');
assert.match(hub, /buildFolkNpc\(\{ \.\.\.look/); assert.match(hub, /armor: 'scribes_mantle'/); assert.match(hub, /armor: 'wardens_mail'/);
assert.match(hub, /if \(w\.userData\.folkNpc\)/);
assert.match(wilds, /buildFolkNpc\(\{ suit: 0x2c4434/); assert.equal((wilds.match(/if \(!g\.userData\.folkNpc\) g\.add/g) || []).length, 2);
assert.match(deep, /buildFolkNpc\(\{ \.\.\.n\.walker/); assert.match(deep, /wearFolk\(g, hat, 'head'/); assert.match(deep, /wearFolk\(g, pack, 'back'/);
assert.match(hub, /return; \}   \/\/ the folk outfit is the robe \/ mail\n  const rm = /, 'classic hub NPCs keep their robe');
assert.match(read('./folk-npc.mjs'), /get\('npcs'\) === 'classic'/);
assert.match(read('./folk-avatar.mjs'), /look = null/);
assert.doesNotMatch(read('./folk-npc.mjs'), /Light\(/);
console.log('folk-npc: ok');
process.exit(0);

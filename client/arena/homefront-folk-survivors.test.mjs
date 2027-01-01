// Homefront refuge survivors + Graveyard rescue survivor/escorts on the realistic folk body (Derrik, Dec 28, 2026:
// realistic proportions, not the chibi survivor.glb or the primitive capsule walker). Loads the real folk GLBs through
// the module, builds one survivor per role and checks: adult height, few draws, role outfit + work clip from the UAL
// library, the actor contract homefront-classic.html drives (mixer + walk/work/idle actions, measured clip speed), reuse across
// renderWorld() calls (same body, no re-dress), disposal of survivors that left, and the wiring + kill switches.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('./vendor/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('../vendor/three/examples/jsm/' + s.slice(13), import.meta.url).href, shortCircuit: true };
  return n(s, c); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx2d = { createRadialGradient: () => ({ addColorStop() { } }), fillRect() { }, fill() { }, beginPath() { }, arc() { }, drawImage() { }, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() { } };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: () => ctx2d }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; if (!url.startsWith('file:')) throw new Error('no network'); try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const _w = console.warn, _e = console.error; console.warn = console.error = () => { };
const THREE = await import('three');
const FS = await import('./homefront-folk-survivors.mjs');
const SG = await import('./homefront-survivor-gait.mjs');

// 1. looks: stable per id, every role has an outfit, guards a helm and an aim clip, sexes and skins vary
assert.equal(FS.FOLK_SURVIVORS, true);
assert.deepEqual(FS.survivorLook({ id: 'a1', role: 'medic' }), FS.survivorLook({ id: 'a1', role: 'medic' }));
for (const r of ['guard', 'farmer', 'mechanic', 'medic', 'scavenger', 'idle']) assert.ok(FS.ROLE_KIT[r].armor, r);
assert.equal(FS.ROLE_KIT.guard.head, 'helm'); assert.equal(FS.workClipFor({ id: 'x', role: 'farmer', task: 'defend_perimeter' }), 'Pistol_Aim_Neutral');
const looks = Array.from({ length: 24 }, (_, i) => FS.survivorLook({ id: 'sv-' + i, role: 'farmer' }).look);
assert.ok(new Set(looks.map(l => l.sex)).size === 2 && new Set(looks.map(l => l.skin)).size === 3, 'mixed sexes and skin tones');

// 2. real folk bodies: adult height, few draws, actions on the hero's own mixer, measured walk speed
const kit = await FS.loadFolkSurvivors();
assert.ok(kit?.F?.folk_anims && kit.dressFolk, 'folk set loaded');
const rows = [];
for (const role of ['guard', 'farmer', 'mechanic', 'medic', 'scavenger', 'idle']) {
  const a = FS.buildFolkSurvivor(kit, { id: 's-' + role, role }, 1, SG);
  let draws = 0, skinned = 0; a.object.traverse(o => { if (o.isMesh && o.visible) { draws++; if (o.isSkinnedMesh) skinned++; } });
  a.idleAction.play(); a.mixer.update(.2); a.object.updateWorldMatrix(true, true);
  const bb = new THREE.Box3().setFromObject(a.object, true), h = bb.max.y - bb.min.y;
  assert.ok(h > 1.55 && h < 1.95, `${role}: adult height ${h.toFixed(2)} m (chibi was 1.65 with a big head)`);
  assert.ok(draws <= 6 && skinned >= 1, `${role}: ${draws} draws (chibi survivor.glb 3 + 6-9 gear boxes)`);
  assert.ok(a.walkAction && a.idleAction && a.mixer === a.hero.mixer);
  assert.equal(a.walkAction.getClip().tracks.length > 0, true);
  if (role === 'idle') assert.equal(a.workAction, null); else assert.ok(a.workAction, role + ' has a work clip');
  assert.ok(a.clipSpeed > .4 && a.clipSpeed < 2, `${role}: Walk_Loop ground speed ${a.clipSpeed.toFixed(2)} m/s`);
  // frustum culling: every skinned part culls, with a sphere that holds the posed body (walk + work clips)
  for (const clip of [a.walkAction, a.workAction].filter(Boolean)) { a.mixer.stopAllAction(); clip.reset().play(); for (let k = 0; k < 6; k++) { a.mixer.update(clip.getClip().duration / 6); a.object.updateWorldMatrix(true, true);
    a.object.traverse(o => { if (!o.isSkinnedMesh || !o.visible) return; assert.equal(o.frustumCulled, true, role + ' part culls');
      const sp = o.boundingSphere.clone().applyMatrix4(o.matrixWorld), bx = new THREE.Box3().setFromObject(o, true);
      for (const c of [bx.min, bx.max]) assert.ok(sp.distanceToPoint(c) < .25, `${role}: posed ${o.name} stays inside its cull sphere`); }); } }
  rows.push(`${role} ${draws} draws ${h.toFixed(2)} m work=${a.workAction?.getClip().name ?? '-'}`);
  a.dispose();
}

// 3. renderWorld reuse: same body and badge while role/work stay, re-dressed on a role change, disposed when gone
const at = { startX: 1, startZ: 0, x: 3, z: 2, yaw: 0, speed: 1.2 };
FS.beginFolkRender();
const s1 = { id: 'keep', role: 'medic' }, s2 = { id: 'leave', role: 'guard' };
const a1 = FS.folkSurvivorActor(kit, s1, 0, SG, at), a2 = FS.folkSurvivorActor(kit, s2, 1, SG, at);
assert.equal(FS.endFolkRender(), 2);
a1.object.position.set(2.5, 0, 1.5); a1.awarenessBadge = { sprite: new THREE.Sprite(), texture: new THREE.Texture() };
FS.beginFolkRender(); const b1 = FS.folkSurvivorActor(kit, s1, 0, SG, { ...at, x: 5 });
assert.equal(FS.endFolkRender(), 1, 'the survivor who left is disposed');
assert.equal(b1.object, a1.object, 'same body reused'); assert.equal(b1.object.position.x, 2.5, 'keeps its place (no snap back to the fire)');
assert.equal(b1.targetX, 5); assert.equal(b1.awarenessBadge, a1.awarenessBadge, 'badge carried over (no second sprite)');
assert.ok(b1.mixer.folkKeep, 'renderWorld leaves folk mixers playing');
FS.beginFolkRender(); const c1 = FS.folkSurvivorActor(kit, { id: 'keep', role: 'guard' }, 0, SG, at); FS.endFolkRender();
assert.notEqual(c1.object, a1.object, 'a role change re-dresses the survivor');
assert.equal(FS.disposeFolkSurvivors(), 0);

// 3b. far LOD: the near body's skinned meshes swap to the far twin's geometry beyond LOD_FAR (same skeleton, same
// materials, same draws), back to full detail inside LOD_NEAR; every role pairs, and the far body has <= 40% of the triangles
assert.ok(kit.Flo?.folk_m && kit.Flo?.folk_f, 'far LOD parts loaded');
const triCount = root => { let t = 0; root.traverse(o => { if (o.isMesh && o.visible) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return t; };
const lodRows = [];
for (const [i, role] of ['guard', 'farmer', 'medic', 'idle'].entries()) for (const id of ['p', 'q']) {
  FS.beginFolkRender(); const a = FS.folkSurvivorActor(kit, { id: id + role, role }, i, SG, at); FS.endFolkRender();
  const lod = FS.folkLodStats(); assert.ok(lod.lod >= 1, role + ' has a far LOD');
  const near = triCount(a.object), cam = new THREE.PerspectiveCamera(); a.object.position.set(0, 0, 0); a.object.updateMatrixWorld(true);
  const mats = []; a.object.traverse(o => o.isMesh && o.visible && mats.push(o.material));
  cam.position.set(0, 2, 30); cam.updateMatrixWorld(true); assert.ok(FS.updateFolkLod(cam) >= 1, 'far at 30 m');
  const far = triCount(a.object), mats2 = []; a.object.traverse(o => o.isMesh && o.visible && mats2.push(o.material));
  assert.ok(far <= near * .4 && far > near * .1, `${role}/${id}: far ${far} vs near ${near} triangles`);
  assert.deepEqual(mats2, mats, 'same materials (same programs, no texture copies)');
  a.mixer.update(.3); a.object.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(a.object, true); assert.ok(bb.max.y - bb.min.y > 1.5, 'far body still skins to an adult');
  cam.position.set(0, 2, 14); cam.updateMatrixWorld(true); FS.updateFolkLod(cam); assert.equal(FS.folkLodStats().far, 1, 'hysteresis: 14 m stays far');
  cam.position.set(0, 2, 6); cam.updateMatrixWorld(true); FS.updateFolkLod(cam); assert.equal(triCount(a.object), near, 'close up is the full-detail body again');
  lodRows.push(`${role}/${id} ${near}->${far}`);
  FS.disposeFolkSurvivors();
}
rows.push('LOD ' + lodRows.join(' '));
assert.ok(FS.MAX_FOLK >= 8, 'at least as many realistic survivors as survivor.glb had');
console.warn = _w; console.error = _e;

// 4. wiring: homefront-classic.html (importmap addons for hero.js, survivor.glb only as fallback, reuse/dispose hooks, classic),
// graveyard rescue survivor + escorts on buildFolkNpc with adult heights, the rescue survivor breathing through Idle
const hf = read('./homefront-classic.html'), gy = read('./homefront-graveyard-3d.js'), mod = read('./homefront-folk-survivors.mjs');
assert.match(hf, /"three\/addons\/":"\.\.\/vendor\/three\/examples\/jsm\/"/);
assert.match(hf, /import \* as FS from '\.\/homefront-folk-survivors\.mjs'/);
assert.match(hf, /list\.filter\(\(\[name\]\)=>!\(FS\.FOLK_SURVIVORS&&name==='survivor'\)\)/);
assert.match(hf, /if\(kit\)folkSurvivorKit=kit;else await loadOne\(\['survivor','\.\/assets\/homefront\/survivor\.glb'\]\)/);
assert.match(hf, /FS\.beginFolkRender\(\)/); assert.match(hf, /FS\.endFolkRender\(\)/); assert.match(hf, /if\(!mixer\.folkKeep\)mixer\.stopAllAction\(\)/);
assert.match(hf, /const folkActor=folkSurvivorKit&&i<FS\.MAX_FOLK\?FS\.folkSurvivorActor\(/);
assert.match(hf, /if\(folkSurvivorKit&&yardView\.visible\)FS\.updateFolkLod\(camera\);if\(yardView\.visible&&homefrontMode!=='expedition'\)renderer\.render\(scene,camera\)/);
assert.match(mod, /get\('folklod'\) !== '0'/);
assert.match(mod, /cullable\(hero\.root\)/);
assert.match(mod, /get\('npcs'\) !== 'classic' && Q\.get\('survivors'\) !== 'classic'/);
assert.match(gy, /import \{ buildFolkNpc \} from '\.\.\/js\/folk-npc\.mjs'/);
assert.match(gy, /const npc = buildFolkNpc\(\{onReady:h=>cullFolk\(h\.root\),suit:0x766551.*height:1\.7\/\(EXPLORER_SCALE\*0\.88\)\}\)/);
assert.match(gy, /const walker=buildFolkNpc\(\{[\s\S]{0,320}height:1\.74\/EXPLORER_SCALE/);
assert.match(gy, /npc\.userData\.defaultAvatar\?\.update\(dt,'idle',0\)/);
assert.equal((gy.match(/buildFolkNpc\(\{onReady:h=>cullFolk\(h\.root\),/g) || []).length, 2, 'graveyard folk NPCs cull');
assert.match(read('../js/folk-npc.mjs'), /onReady: hero => \{ seatFolkWear\(w\); opts\.onReady\?\.\(hero, w\); \}/);
assert.doesNotMatch(mod, /Light\(/, 'no lights');
console.log('homefront-folk-survivors: ok\n  ' + rows.join('\n  '));
process.exit(0);

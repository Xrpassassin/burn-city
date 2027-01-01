// Homefront refuge survivors on a realistic human body (Derrik, Dec 28, 2026: realistic proportions across the game, not
// chibi). Before: every survivor was the same chibi `assets/homefront/survivor.glb` with box/sphere role gear on top.
// Now each survivor is a folk body (Quaternius Universal Base Characters + Modular Fantasy Outfits, animated with the
// Universal Animation Library; all CC0, shipped in client/undercroft/assets/models/folk and credited) dressed by role
// through the RPG's `dressFolk` pipeline (outfit tint/dye, steel helm for guards) and merged with `mergeFolkParts`
// (one skinned mesh per look, ~5-6 draws a survivor). Sex, skin and hair colour vary per survivor id.
// homefront.html keeps its actor contract: { object, mixer, walkAction, workAction, idleAction } driven by
// homefront-survivor-gait.mjs `blendSurvivor`, with a role work clip from the UAL library (guard aim, mechanic hammer,
// farmer harvest, scavenger rummage, medic tend) and a folded-arms idle for idle survivors.
// Kill switch: ?npcs=classic (or ?survivors=classic) keeps the chibi survivor.glb exactly as before.
import * as THREE from 'three';

const Q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const FOLK_SURVIVORS = Q.get('npcs') !== 'classic' && Q.get('survivors') !== 'classic';
export const HEIGHT = 1.72;   // metres for a masculine folk body (folk bodies are ~1.765 m at scale 1; feminine ones a little shorter)

// role -> outfit + work clip (UAL clip names in folk_anims.glb). Outfit ids are hero.js OUTFIT keys. Only guards wear the
// ranger-cut plate (~33k tris); everyone else the peasant cut (~19-22k tris) tinted per role, to keep 8 survivors light.
export const ROLE_KIT = Object.freeze({
  guard:     { armor: 'iron_plate', steel: 0xa4acb2, metal: .3, head: 'helm', work: 'Pistol_Aim_Neutral', idle: 'Idle_Loop' },
  farmer:    { armor: 'ragged_robe', outfit: 0x7d8f4e, outfitK: .6, work: 'PickUp_Table', idle: 'Idle_Loop' },
  mechanic:  { armor: 'ragged_robe', outfit: 0x8a6a45, outfitK: .62, work: 'TreeChopping_Loop', idle: 'Idle_Loop' },
  medic:     { armor: 'ragged_robe', outfit: 0xc9d6d6, outfitK: .7, work: 'Interact', idle: 'Idle_Loop' },
  scavenger: { armor: 'ragged_robe', outfit: 0x5c6a4b, outfitK: .6, work: 'Chest_Open', idle: 'Idle_Loop' },
  idle:      { armor: 'ragged_robe', outfit: 0x6a625d, outfitK: .55, work: null, idle: 'Idle_FoldArms_Loop' },
});
export const WALK = 'Walk_Loop';

export function hashId(id) { let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// a stable look per survivor: sex, skin tone, hair colour + style from the id
export function survivorLook(survivor, index = 0) {
  const h = hashId(survivor?.id ?? index), role = ROLE_KIT[survivor?.role] ? survivor.role : 'idle', kit = ROLE_KIT[role];
  const sex = (h & 1) ? 'f' : 'm';
  return { role, kit, look: { race: 'human', sex, skin: (h >>> 1) % 3, hairCol: (h >>> 3) % 3, hair: (h >>> 5) % 3, armor: kit.armor } };
}
export function workClipFor(survivor) {
  const { kit } = survivorLook(survivor);
  if (survivor?.task === 'defend_perimeter') return 'Pistol_Aim_Neutral';
  return kit.work;
}

// Far LOD (Dec 28, 2026 perf pass: 6 survivors took the iPhone yard from 61k to 174k triangles). folk_{m,f}_lo.glb are the
// same parts with ~28% of the triangles and no textures (scripts/homefront-folk/bake-folk-lo.mjs). Each survivor dresses a
// far twin from them once, and its skinned meshes just swap geometry with the near body by camera distance: one skeleton,
// one mixer, same draws, same materials. Close up (< ~15 m) is always the full-detail body. ?folklod=0 turns it off.
// The yard is ~21 m across and the third-person camera rides ~5 m behind the player, so on phones the far body starts at 9 m
// (a survivor is under ~1/6 of the screen tall there); desktop keeps 15 m.
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const LOD_FAR = coarse ? 9 : 15, LOD_NEAR = LOD_FAR - 1.5;   // metres, with hysteresis so a body never flickers at the edge
export const FOLK_LOD = Q.get('folklod') !== '0';
// how many survivors get a realistic body (the rest keep the old fallbacks). Was 8 like survivor.glb; the far LOD pays for more.
export const MAX_FOLK = coarse ? 10 : 16;

let assetsP = null;
// folk_m + folk_f + folk_anims (shared with the RPG and the City's Human look; loaded once) + the far LOD parts
export function loadFolkSurvivors() {
  if (!FOLK_SURVIVORS) return Promise.resolve(null);
  return assetsP ||= (async () => {
    const [{ loadFolk }, gear] = await Promise.all([import('../undercroft/hero.js'), import('../undercroft/vale-gear.js')]);
    const [F, Flo] = await Promise.all([loadFolk(['m', 'f']), FOLK_LOD ? loadFolkLo().catch(e => { console.warn('[homefront] folk far LOD unavailable', e?.message || e); return null; }) : null]);
    if (Flo) { for (const sex of ['m', 'f']) borrowMaterials(F['folk_' + sex], Flo['folk_' + sex]); Flo.folk_anims = F.folk_anims; }
    return { F, Flo, dressFolk: gear.dressFolk };
  })().catch(e => { console.warn('[homefront] folk survivors unavailable, keeping survivor.glb', e?.message || e); assetsP = null; return null; });
}
export async function loadFolkLo() {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');   // plain GLB (no meshopt: the page's CSP blocks WASM)
  const L = new GLTFLoader(), base = new URL('../undercroft/assets/models/folk/', import.meta.url).href, out = {};
  await Promise.all(['m', 'f'].map(async sex => { const g = await L.loadAsync(base + 'folk_' + sex + '_lo.glb'); g.parts = {}; for (const c of g.scene.children) g.parts[c.name] = c;
    g.scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; } }); out['folk_' + sex] = g; }));
  return out;
}
// the far file carries no textures: give each far mesh the matching near mesh's material (same names, same order)
export function borrowMaterials(hi, lo) {
  if (!hi || !lo) return 0; let n = 0;
  for (const [name, part] of Object.entries(lo.parts)) { const src = hi.parts[name]; if (!src) continue; const a = [], b = []; src.traverse(o => o.isMesh && a.push(o)); part.traverse(o => o.isMesh && b.push(o));
    for (let i = 0; i < b.length; i++) { const m = a.find(x => x.name === b[i].name) || a[i]; if (m) { b[i].material = m.material; n++; } } }
  return n;
}
// folk parts come with frustumCulled = false (the RPG keeps its hero on screen); a yard survivor behind the third-person
// camera was still drawn. Give each skinned part a fixed sphere around its bind pose, padded for the work/walk clips.
const _s = new THREE.Sphere();
export function cullable(root) {
  root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere).applyMatrix4(o.bindMatrix); o.boundingSphere = new THREE.Sphere(_s.center.clone(), _s.radius + .45); o.frustumCulled = true; });
}
const skinned = root => { const l = []; root.traverse(o => { if (o.isSkinnedMesh && o.visible) l.push(o); }); return l; };
const boneNames = m => m.skeleton.bones.map(b => b.name).join(',');
// pair the near body's skinned meshes with a far twin dressed the same way; only exact matches (name, bone list) swap
export function pairLod(near, far) {
  const a = skinned(near), b = skinned(far); if (a.length !== b.length) return [];
  const pairs = []; for (let i = 0; i < a.length; i++) { if (a[i].name !== b[i].name || boneNames(a[i]) !== boneNames(b[i])) return []; pairs.push({ mesh: a[i], hi: a[i].geometry, lo: b[i].geometry }); }
  return pairs;
}

// One survivor actor (same fields homefront.html's survivor.glb branch builds). Returns null if the folk set is missing.
export function buildFolkSurvivor(kit, survivor, index, SG) {
  if (!kit) return null;
  const { kit: rk, look } = survivorLook(survivor, index);
  const spec = { look, outfit: rk.outfit, outfitK: rk.outfitK, dye: rk.dye, steel: rk.steel, metal: rk.metal, head: rk.head };
  const hero = kit.dressFolk(kit.F, null, spec, index);
  // far twin: dressed from the LOD parts only to borrow its (merged) geometries; its materials, blob and helm are dropped
  let lod = null;
  if (kit.Flo) { const twin = kit.dressFolk(kit.Flo, null, spec, index), pairs = pairLod(hero.root, twin.root);
    const keep = new Set(pairs.map(p => p.lo)); for (const m of twin.mats) m.dispose(); twin.blob?.geometry.dispose(); twin.blob?.material.dispose();
    for (const g of twin.disp) if (g?.isBufferGeometry && !keep.has(g)) g.dispose();
    twin.root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); });   // helm: procedural, its own copy
    if (pairs.length) lod = { pairs, far: false, own: pairs.filter(p => twin.disp.includes(p.lo)).map(p => p.lo) }; }
  hero.blob.visible = false;   // Homefront has real shadows; the RPG's blob would be a second shadow and an extra draw
  hero.root.scale.setScalar(HEIGHT / 1.765);
  hero.root.name = 'folk-survivor';
  hero.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  cullable(hero.root);
  const act = name => name ? hero.action(name) : null;
  const walkAction = act(WALK), idleAction = act(rk.idle) || act('Idle_Loop'), wn = workClipFor(survivor), workAction = wn ? act(wn) : null;
  for (const a of [walkAction, workAction, idleAction]) if (a) { a.setLoop(THREE.LoopRepeat, Infinity); a.clampWhenFinished = false; }
  // desync the crowd: each survivor starts its loops at a different point
  const off = (hashId(survivor?.id ?? index) % 997) / 997;
  for (const a of [walkAction, workAction, idleAction]) if (a) a.time = off * a.getClip().duration;
  return {
    object: hero.root, hero, mixer: hero.mixer, walkAction, workAction, idleAction, lod,
    clipSpeed: SG?.on && walkAction ? SG.clipSpeed(THREE, hero.root, walkAction.getClip()) : 0,
    dispose() { if (lod) { setLod(lod, false); for (const g of lod.own) g.dispose(); } hero.dispose?.(); },
  };
}

// Reuse across homefront.html's renderWorld() calls (it rebuilds the yard on every base update): a survivor keeps its body,
// mixer, place and awareness badge while its role and work clip stay the same, so nothing pops, re-dresses or leaks.
const CACHE = new Map(); let used = new Set();
export function beginFolkRender() { used = new Set(); }
// at: { startX, startZ, x, z, yaw, speed } as homefront.html computes them for the survivor's post
export function folkSurvivorActor(kit, survivor, index, SG, at) {
  const id = String(survivor?.id ?? index), key = (ROLE_KIT[survivor?.role] ? survivor.role : 'idle') + '|' + workClipFor(survivor);
  let c = CACHE.get(id);
  if (c && c.key !== key) { disposeEntry(c); CACHE.delete(id); c = null; }
  if (!c) {
    const a = buildFolkSurvivor(kit, survivor, index, SG); if (!a) return null;
    c = { key, a, prev: null }; CACHE.set(id, c); a.mixer.folkKeep = true;
    a.object.position.set(at.startX, 0, at.startZ); a.object.rotation.y = Math.atan2(at.x - at.startX, at.z - at.startZ);
    a.idleAction?.play(); a.workAction?.setEffectiveWeight(0).play(); a.walkAction?.setEffectiveWeight(0).play();
  }
  used.add(id); const a = c.a, p = c.prev; a.object.userData.survivorId = id;
  const actor = { object: a.object, role: survivor?.role, task: survivor?.task, phase: p?.phase ?? index * 1.71, baseY: 0, targetX: at.x, targetZ: at.z, targetYaw: at.yaw,
    speed: at.speed, moving: p?.moving ?? true, working: p?.working, mixer: a.mixer, walkAction: a.walkAction, workAction: a.workAction, idleAction: a.idleAction, clipSpeed: a.clipSpeed, folk: true,
    awarenessBadge: p?.awarenessBadge, awarenessState: p?.awarenessState, gait: p?.gait };
  c.prev = actor; return actor;
}
export function endFolkRender() { for (const [id, c] of CACHE) if (!used.has(id)) { disposeEntry(c); CACHE.delete(id); } return CACHE.size; }
export function disposeFolkSurvivors() { used = new Set(); return endFolkRender(); }
function disposeEntry(c) { c.a.object.parent?.remove(c.a.object); const b = c.prev?.awarenessBadge; if (b) { b.texture?.dispose(); b.sprite?.material?.dispose(); } c.a.dispose(); }
export function setLod(lod, far) { if (!lod || lod.far === far) return false; lod.far = far; for (const p of lod.pairs) p.mesh.geometry = far ? p.lo : p.hi; return true; }
// once per frame before render: far bodies beyond LOD_FAR from the camera, full detail inside LOD_NEAR. Returns how many are far.
const _v = new THREE.Vector3();
export function updateFolkLod(camera) {
  if (!camera) return 0; let far = 0; const c = camera.getWorldPosition ? camera.getWorldPosition(_v.clone()) : camera.position;
  for (const e of CACHE.values()) { const l = e.a.lod; if (!l) continue; e.a.object.getWorldPosition(_v); const d = _v.distanceTo(c);
    if (!l.far && d > LOD_FAR) setLod(l, true); else if (l.far && d < LOD_NEAR) setLod(l, false); if (l.far) far++; }
  return far;
}
export function folkLodStats() { let n = 0, far = 0; for (const e of CACHE.values()) if (e.a.lod) { n++; if (e.a.lod.far) far++; } return { lod: n, far }; }

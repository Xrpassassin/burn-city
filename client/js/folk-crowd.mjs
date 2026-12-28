// Realistic background people outside the City crowd (Dec 28, 2026; Derrik: realistic human proportions everywhere, no
// primitive capsule figures): the Chicken Run waterfront spectators (seated), the Blacktide cove + tavern NPCs. Same bodies as
// the RPG heroes, the City "Human" look and the Homefront survivors: Quaternius Universal Base Characters + Modular Outfits,
// animated with the Universal Animation Library (all CC0, client/undercroft/assets/models/folk, credited in city-credits.html).
//  - dressFolk + mergeFolkParts (vale-gear.js): one merged skinned mesh per material look, ~4-6 draws a person.
//  - far LOD: folk_{m,f}_lo.glb (~28 % of the triangles, Homefront's bake); each figure's skinned meshes swap geometry with a
//    far twin beyond `far` metres (one skeleton, one mixer, same materials, same draws). ?folklod=0 turns it off.
//  - culling: folk parts arrive with frustumCulled=false (RPG habit); `cullable` gives each part a padded bind-pose sphere.
//  - seated clips: folk_sit.glb (UAL Sitting_Idle_Loop + Sitting_Talking_Loop, CC0; scripts/folk-sit/bake-folk-sit.mjs) joins the
//    shared clip table on demand, so any folk Hero can play them by name.
// Kill switch: ?npcs=classic (callers keep their old primitive figures).
import * as THREE from 'three';
import { loadFolkLo, borrowMaterials, cullable, pairLod, setLod } from '../arena/homefront-folk-survivors.mjs';

const Q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const FOLK_CROWD = Q.get('npcs') !== 'classic';
export const FOLK_CROWD_LOD = Q.get('folklod') !== '0';
export const SIT_CLIPS = Object.freeze(['Sitting_Idle_Loop', 'Sitting_Talking_Loop']);
const BASE = new URL('../undercroft/assets/models/folk/', import.meta.url).href;
export const FOLK_HEIGHT = 1.765;   // a masculine folk body at scale 1

let kitP = null, sitP = null;
// folk_m + folk_f + folk_anims (shared, loaded once per session) + the far LOD parts; resolves null when unavailable
export function loadFolkCrowd({ sit = false } = {}) {
  if (!FOLK_CROWD) return Promise.resolve(null);
  kitP ||= (async () => {
    const [{ loadFolk }, gear] = await Promise.all([import('../undercroft/hero.js'), import('../undercroft/vale-gear.js')]);
    const [F, Flo] = await Promise.all([loadFolk(['m', 'f']), FOLK_CROWD_LOD ? loadFolkLo().catch(e => { console.warn('[folk-crowd] far LOD unavailable', e?.message || e); return null; }) : null]);
    if (Flo) { for (const sex of ['m', 'f']) borrowMaterials(F['folk_' + sex], Flo['folk_' + sex]); Flo.folk_anims = F.folk_anims; }
    return { F, Flo, dressFolk: gear.dressFolk };
  })().catch(e => { console.warn('[folk-crowd] folk set unavailable', e?.message || e); kitP = null; return null; });
  return sit ? kitP.then(k => k && loadSitClips(k).then(() => k)) : kitP;
}
// the seated clips join the shared folk clip table (F.folk_anims.clips), so Hero.play('Sitting_Idle_Loop') just works
export function loadSitClips(kit) {
  return sitP ||= (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const g = await new GLTFLoader().loadAsync(BASE + 'folk_sit.glb');
    const clips = kit.F.folk_anims.clips; for (const c of g.animations) clips[c.name] ||= c;
    return SIT_CLIPS.every(n => clips[n]);
  })().catch(e => { console.warn('[folk-crowd] sit clips unavailable', e?.message || e); sitP = null; return false; });
}

export function hashSeed(id) { let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// one person. spec: dressFolk spec ({ look:{ sex, skin 0..2, hair, hairCol, armor }, outfit, outfitK, dye, head, … });
// height in metres (feminine bodies come out a little shorter, as in the RPG). Returns { hero, root, lod, play, update, dispose }.
export function folkFigure(kit, spec, seed = 0, { height = 1.72, castShadow = false } = {}) {
  if (!kit) return null;
  const hero = kit.dressFolk(kit.F, null, spec, seed);
  let lod = null;
  if (kit.Flo) {
    const twin = kit.dressFolk(kit.Flo, null, spec, seed), pairs = pairLod(hero.root, twin.root), keep = new Set(pairs.map(p => p.lo));
    for (const m of twin.mats) m.dispose(); twin.blob?.geometry.dispose(); twin.blob?.material.dispose();
    for (const g of twin.disp) if (g?.isBufferGeometry && !keep.has(g)) g.dispose();
    twin.root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); });
    if (pairs.length) lod = { pairs, far: false, own: pairs.filter(p => twin.disp.includes(p.lo)).map(p => p.lo) };
  }
  if (hero.blob) hero.blob.visible = false;   // the RPG's ground blob: an extra draw and a second shadow
  hero.root.scale.setScalar(height / FOLK_HEIGHT);
  hero.root.name = 'folk-figure';
  hero.root.traverse(o => { if (o.isMesh) { o.castShadow = castShadow; o.receiveShadow = false; } });
  cullable(hero.root);
  const off = (seed % 997) / 997;
  return {
    hero, root: hero.root, lod,
    play(name, opts) { const d = hero.play(name, opts); const a = hero.actions[name]; if (a && opts?.desync !== false && !a.userData.desynced) { a.time = off * a.getClip().duration; a.userData.desynced = true; } return d; },
    update(dt) { hero.update(dt); },
    dispose() { if (lod) { setLod(lod, false); for (const g of lod.own) g.dispose(); } hero.root.parent?.remove(hero.root); hero.dispose?.(); },
  };
}

// far bodies beyond `far` metres from the camera (world position), full detail inside far - 1.5 (no flicker at the edge)
const _v = new THREE.Vector3();
export function updateFolkLod(figs, camPos, far = 18) {
  let n = 0;
  for (const f of figs) { const l = f?.lod; if (!l || !f.root.parent) continue; f.root.getWorldPosition(_v); const d = _v.distanceTo(camPos);
    if (!l.far && d > far) setLod(l, true); else if (l.far && d < far - 1.5) setLod(l, false); if (l.far) n++; }
  return n;
}
export { setLod };

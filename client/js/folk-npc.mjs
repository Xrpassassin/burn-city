// Quest-giver / townsfolk NPCs on a realistic human body: the same folk rig, outfits and UAL clips as the RPG and the
// City's "Human" player look (client/js/folk-avatar.mjs → client/undercroft/hero.js; Quaternius Universal Base
// Characters + Universal Animation Library, CC0). Drop-in for `buildWalker(opts)`: the returned group still carries
// the primitive rig's userData (legs/arms/torso) so existing `poseWalker(g, …)` calls keep working and now drive the
// folk body's Idle/Walk through `userData.defaultAvatar`. The primitive rig only shows if the folk files fail to load.
// Kill switch: ?npcs=classic (the old primitive walker, unchanged).
import * as THREE from 'three';
import { buildWalker } from './walker.js';
import { mountFolkAvatar } from './folk-avatar.mjs';

export const NPCS_CLASSIC = typeof location !== 'undefined' && new URLSearchParams(location.search).get('npcs') === 'classic';

// walker colours -> a folk look: skin tone index (walker SK 0..4 → folk human 0..2), hair colour slot, outfit
export function folkLookFor(opts = {}) {
  const skin = Math.max(0, Math.min(2, Math.round(((opts.skin | 0) % 5) / 2)));
  const hc = opts.hair ?? 0x14161c, r = (hc >> 16) & 255, g = (hc >> 8) & 255, b = hc & 255, lum = (r + g + b) / 3;
  const hairCol = lum < 30 ? 2 : (r > b + 20 || lum > 150 ? 1 : 0);   // folk human hairCol slots: 0 dark brown, 1 brown, 2 near black
  return { sex: opts.sex === 'f' ? 'f' : 'm', skin, hair: opts.hairStyle ?? 0, hairCol, armor: opts.armor || 'leather_cuirass' };
}

export function buildFolkNpc(opts = {}) {
  const w = buildWalker(opts);
  if (NPCS_CLASSIC) return w;
  const prim = w.children.filter(c => c.renderOrder !== -1);   // keep the soft contact shadow
  const show = v => { for (const c of prim) c.visible = v; for (const it of w.userData.folkWear || []) if (!it.seated) it.prop.visible = v; };
  show(false);
  w.userData.folkNpc = true;
  w.userData.defaultAvatar = mountFolkAvatar(w, { height: opts.height ?? 1.9, look: folkLookFor(opts), onReady: hero => { seatFolkWear(w); opts.onReady?.(hero, w); },
    fallback: (visible, why) => { if (why === 'missing') show(!!visible); } });
  return w;
}

// Props built for the primitive walker (Orrick's hat on its sphere head at ~1.95 m, Sable's pack on its capsule back)
// float or sink on the shorter, slimmer folk body. `wearFolk(w, prop, slot, folkGeo)` re-seats one once the body
// loads: the prop takes `folkGeo` (folk-sized, anchored at its origin: a hat's brim bottom, a pack's front face
// centre), goes to the real head top ('head') or upper back ('back') measured from the loaded body, and is then
// parented to that bone (Object3D.attach keeps the placement), so it rides the Idle sway and turns. Classic walkers
// and a failed folk load keep the primitive placement. Returns the prop.
export const FOLK_SLOTS = { head: { bone: 'Head', drop: .05 }, back: { bone: 'spine_03', dy: .02, back: .075 } };
export function wearFolk(w, prop, slot, folkGeo = null) {
  if (!w?.userData?.folkNpc || !FOLK_SLOTS[slot]) return prop;
  prop.visible = false;
  (w.userData.folkWear ||= []).push({ prop, slot, folkGeo, seated: false });
  if (w.userData.defaultAvatar?.hero) seatFolkWear(w);
  return prop;
}
const _v = new THREE.Vector3(), _b = new THREE.Box3();
export function seatFolkWear(w) {
  const hero = w.userData.defaultAvatar?.hero, list = (w.userData.folkWear || []).filter(it => !it.seated);
  if (!hero || !list.length) return 0;
  hero.update(0); w.updateWorldMatrix(true, true);
  _b.setFromObject(hero.root, true);
  const topY = _b.max.y - w.getWorldPosition(_v).y;   // the walker group is unscaled and only yawed
  for (const it of list) {
    const S = FOLK_SLOTS[it.slot], bone = hero.bone(S.bone); if (!bone) continue;
    bone.getWorldPosition(_v); w.worldToLocal(_v);
    if (it.slot === 'head') _v.set(_v.x, topY - S.drop, _v.z);
    else _v.set(_v.x, _v.y + S.dy, _v.z + S.back);   // walker faces -Z, so its back is +Z
    if (it.folkGeo) { it.prop.geometry.dispose(); it.prop.geometry = it.folkGeo; }
    it.prop.position.copy(_v); it.prop.rotation.set(0, 0, 0); it.prop.scale.setScalar(1);
    if (it.prop.parent !== w) w.add(it.prop);
    w.updateWorldMatrix(true, true); bone.attach(it.prop);
    it.prop.visible = true; it.seated = true;
  }
  return list.length;
}

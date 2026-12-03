// Dawnmere 2 people: the Redcaps (brigands, cutthroats, Grimjaw) and the town guards are realistic folk bodies
// (the heroes' CC0 Quaternius base characters + outfits on the shared UAL humanoid rig), dressed here with
// headgear built in-house (red knit caps, hoods and masks, a fur mantle, steel helms) and real weapons from the
// arsenal (CC0 Quaternius Medieval Weapons). Each actor's headgear is ONE merged mesh with ONE vertex-coloured
// material (one extra draw call), so every Redcap or guard reuses the same few shader programs as the heroes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Hero, steelMap } from './hero.js';
import { Rig } from './arsenal.js';
import { headHolder } from './undead.js';

const C = hex => new THREE.Color(hex);
// paint a geometry one colour (vertex colours) and keep only position/normal/color so pieces merge
function paint(g, hex) { g = g.index ? g.toNonIndexed() : g; const c = C(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// a shell seen from both sides (caps, hoods): the inside is a flipped copy, so no DoubleSide program is needed
function twoSided(g) { g = g.index ? g.toNonIndexed() : g; const b = g.clone(), p = b.attributes.position, n = b.attributes.normal;
  for (let i = 0; i < p.count; i += 3) for (const at of [p, n]) for (let k = 0; k < at.itemSize; k++) { const t = at.array[i * at.itemSize + k]; at.array[i * at.itemSize + k] = at.array[(i + 2) * at.itemSize + k]; at.array[(i + 2) * at.itemSize + k] = t; }
  for (let i = 0; i < n.array.length; i++) n.array[i] = -n.array[i]; return mergeGeometries([g, b], false); }
// head frame (model-space metres, y up, +z forward): the folk head is ~.1 m in radius, its centre near y 1.70
const L = (x, y, z) => [x, y - 1.62, z];

const RED = 0x8e1a14, RED_D = 0x5e100c, WOOL = 0x9a2418, IRON = 0x5a5c60, STEEL = 0xa8b0b8, FUR = 0x5a4430, FUR_L = 0x7a6448, LEATHER = 0x3a2416, MASK = 0x241c18;
// knit "redcap": a snug crown with a rolled brim and a floppy tip falling to the back
function redcap(big = false) {
  const parts = [], s = big ? 1.03 : 1;
  const crown = new THREE.SphereGeometry(.118 * s, 18, 10, 0, Math.PI * 2, 0, Math.PI * .54); crown.applyMatrix4(M4(...L(0, 1.688, -.012), -.12, 0, 0, 1, 1.12, 1.1)); parts.push(paint(twoSided(crown), WOOL));
  const brim = new THREE.TorusGeometry(.112 * s, .02, 6, 22); brim.applyMatrix4(M4(...L(0, 1.708, -.014), Math.PI / 2 - .2, 0, 0, 1, 1.1, 1)); parts.push(paint(brim, RED_D));
  const tip = new THREE.ConeGeometry(.072 * s, .24, 12, 6, true); tip.translate(0, .12, 0); const p = tip.attributes.position;   // bend the tip backwards and down
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y / .24; p.setZ(i, p.getZ(i) - k * k * .17); p.setY(i, y * (1 - k * .35)); } tip.computeVertexNormals();
  tip.applyMatrix4(M4(...L(0, 1.79, -.045), -.55, 0, 0)); parts.push(paint(twoSided(tip), RED));
  if (big) { const band = new THREE.CylinderGeometry(.124, .126, .028, 22, 1, true); band.applyMatrix4(M4(...L(0, 1.727, -.014), -.2, 0, 0, 1, 1, 1.1)); parts.push(paint(twoSided(band), IRON)); }
  return parts;
}
// cutthroat hood (open face) with a cowl over the shoulders and a cloth mask over mouth and nose
function hood() {
  const parts = [], open = 1.85;
  const h = new THREE.SphereGeometry(.135, 18, 12, Math.PI / 2 + open / 2, Math.PI * 2 - open, 0, Math.PI * .66); h.applyMatrix4(M4(...L(0, 1.695, -.016), -.08, 0, 0, 1, 1.12, 1.12)); parts.push(paint(twoSided(h), RED_D));
  const peak = new THREE.ConeGeometry(.05, .09, 10, 1, true); peak.applyMatrix4(M4(...L(0, 1.83, -.06), -.9, 0, 0)); parts.push(paint(twoSided(peak), RED_D));
  const cowl = new THREE.CylinderGeometry(.13, .25, .2, 20, 1, true, Math.PI * .5 + .55, Math.PI * 2 - 1.1); cowl.applyMatrix4(M4(...L(0, 1.5, -.03), .08, Math.PI, 0, 1, 1, .86)); parts.push(paint(twoSided(cowl), RED_D));
  const mask = new THREE.CylinderGeometry(.088, .095, .07, 16, 1, true, -1.3, 2.6); mask.applyMatrix4(M4(...L(0, 1.632, .006), -.05, 0, 0, 1, 1, 1.16)); parts.push(paint(twoSided(mask), MASK));
  return parts;
}
// Grimjaw: the redcap with an iron band, plus a heavy fur mantle across the shoulders
// (authored in plain model space, y up from the feet, and worn on the upper spine so it moves with the chest)
function mantle(y = 1.44) {
  const parts = [], fur = new THREE.TorusGeometry(.15, .055, 8, 24); fur.applyMatrix4(M4(0, y, -.03, Math.PI / 2 + .1, 0, 0, 1.3, .9, 1)); parts.push(paint(fur, FUR));
  for (let i = 0; i < 11; i++) { const a = -2.3 + i * .46, t = new THREE.ConeGeometry(.04, .11, 5); t.applyMatrix4(M4(Math.sin(a) * .2, y - .05, Math.cos(a) * .14 - .035, Math.PI + Math.cos(a) * .35, 0, -Math.sin(a) * .35)); parts.push(paint(t, i % 2 ? FUR_L : FUR)); }
  return parts;
}
// guard helm: a steel kettle-hat with a nasal bar and a leather chin strap
function helm() {
  const parts = [];
  const dome = new THREE.SphereGeometry(.125, 18, 10, 0, Math.PI * 2, 0, Math.PI * .55); dome.applyMatrix4(M4(...L(0, 1.696, -.01), -.08, 0, 0, 1, 1.1, 1.12)); parts.push(paint(twoSided(dome), STEEL));
  const rim = new THREE.CylinderGeometry(.13, .134, .03, 22, 1, true); rim.applyMatrix4(M4(...L(0, 1.705, -.008), -.08, 0, 0, 1, 1, 1.1)); parts.push(paint(twoSided(rim), 0x8a9098));
  const brim = new THREE.CylinderGeometry(.15, .19, .025, 22, 1, true); brim.applyMatrix4(M4(...L(0, 1.69, -.008), -.08, 0, 0, 1, 1, 1.08)); parts.push(paint(twoSided(brim), STEEL));
  const nasal = new THREE.BoxGeometry(.018, .075, .01); nasal.applyMatrix4(M4(...L(0, 1.668, .128), .12, 0, 0)); parts.push(paint(nasal, 0x8a9098));
  const ridge = new THREE.BoxGeometry(.014, .02, .25); ridge.applyMatrix4(M4(...L(0, 1.83, -.01), -.08, 0, 0)); parts.push(paint(ridge, 0x8a9098));
  for (const sd of [-1, 1]) { const st = new THREE.BoxGeometry(.012, .1, .016); st.applyMatrix4(M4(...L(sd * .1, 1.63, .01), 0, 0, sd * .12)); parts.push(paint(st, LEATHER)); }
  return parts;
}
export const HEADGEAR = { redcap: () => redcap(false), chiefcap: () => redcap(true), hood, helm, mantle: () => mantle() };
const GEO = {};   // one merged geometry per headgear kind, shared by every actor wearing it
export function headGeo(id) { return GEO[id] || (GEO[id] = mergeGeometries(HEADGEAR[id](), false)); }
export function disposeGear() { for (const g of Object.values(GEO)) g.dispose(); for (const k of Object.keys(GEO)) delete GEO[k]; }

// a holder on bone `name` whose local space is the model's rest-pose space (metres, y up from the feet, +z forward)
function modelFrame(h, name) {
  const B = h.bone(name); if (!B) return null; h.root.updateMatrixWorld(true);
  const m = new THREE.Matrix4().copy(B.matrixWorld).invert().multiply(h.model.matrixWorld), g = new THREE.Group(); m.decompose(g.position, g.quaternion, g.scale); B.add(g); return g;
}
const gearMat = (h, steel) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: steel ? .42 : .92, metalness: steel ? .55 : 0 }); m.userData.e0 = m.emissive.clone(); m.userData.ei0 = 0; h.mats.push(m); return m; };
const wear = (h, holder, id, steel) => { if (!holder) return null; const mesh = new THREE.Mesh(headGeo(id), gearMat(h, steel)); mesh.name = id; mesh.castShadow = true; mesh.frustumCulled = false; holder.add(mesh); return mesh; };

// Merge a folk body's skinned parts that share a look (same texture, colour and finish) into one skinned mesh each:
// the outfit's 6-8 pieces become one draw, hair + beard one, so a Redcap costs ~9 draws instead of ~17.
// Each part's bindMatrix is baked into its vertices and its bones join one skeleton (identical bone + inverse pairs shared).
const AT = (a, i) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)];
export function lookKey(m) { return [m.type, m.map && m.map.uuid, m.color && m.color.getHex(), m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.metalness, m.roughness, m.normalMap && m.normalMap.uuid, m.emissiveMap && m.emissiveMap.uuid, m.transparent, m.opacity, m.side, m.alphaTest, m.vertexColors].join('|'); }
export function mergeFolkParts(h) {
  h.root.updateMatrixWorld(true); const groups = new Map();
  h.model.traverse(o => { if (!o.isSkinnedMesh || !o.material || Array.isArray(o.material) || o === h.eyes) return; const ma = o.geometry.morphAttributes; if (ma && Object.keys(ma).length) return;
    for (let q = o; q && q !== h.model; q = q.parent) if (!q.visible) { o.userData.hidden = true; return; }
    const k = lookKey(o.material); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); });
  // invisible parts (e.g. pauldrons the outfit hides) are dropped outright
  const drop = []; h.model.traverse(o => { if (o.isSkinnedMesh && o.userData.hidden) drop.push(o); }); for (const o of drop) o.parent.remove(o);
  let merged = 0;
  for (const parts of groups.values()) {
    if (parts.length < 2) continue; const bones = [], inv = [], idx = new Map(), hasUv = parts.every(p => p.geometry.attributes.uv);
    const boneIndex = (b, bi) => { const l = idx.get(b) || []; for (const [i, m] of l) { let same = true; for (let e = 0; e < 16 && same; e++) same = Math.abs(m.elements[e] - bi.elements[e]) < 1e-5; if (same) return i; } const i = bones.length; bones.push(b); inv.push(bi.clone()); l.push([i, bi]); idx.set(b, l); return i; };
    const geos = parts.map(p => { const g = p.geometry, n = g.attributes.position.count, sk = p.skeleton, map = sk.bones.map((b, i) => boneIndex(b, sk.boneInverses[i]));
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = hasUv ? new Float32Array(n * 2) : null, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(p.bindMatrix);
      const A = g.attributes; for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(p.bindMatrix); pos.set([v.x, v.y, v.z], i * 3);
        if (A.normal) { v.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], i * 3); }
        if (uv) uv.set([A.uv.getX(i), A.uv.getY(i)], i * 2); const ix = AT(A.skinIndex, i), w = AT(A.skinWeight, i); for (let j = 0; j < 4; j++) { si[i * 4 + j] = map[ix[j]] || 0; sw[i * 4 + j] = w[j]; } }
      const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); if (g.index) out.setIndex(Array.from(g.index.array)); return out; });
    if (geos.some(g => !!g.index) && !geos.every(g => !!g.index)) for (let i = 0; i < geos.length; i++) if (geos[i].index) geos[i] = geos[i].toNonIndexed();
    const g = mergeGeometries(geos, false); for (const x of geos) x.dispose(); if (!g) continue;
    const m0 = parts[0].material, sm = new THREE.SkinnedMesh(g, m0); sm.name = 'folk-merged'; sm.castShadow = true; sm.frustumCulled = false; h.model.add(sm); sm.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
    for (const p of parts) { p.parent.remove(p); if (p.material !== m0) { const i = h.mats.indexOf(p.material); if (i >= 0) h.mats.splice(i, 1); p.material.dispose(); } }
    h.disp.push(g); merged++;
  }
  return merged;
}

// spec (vale-mmo.mjs ROSTER / GUARD_KIT): { look, outfit (tint hex), steel (hex), head, kind, weapon, shield, size, w, hideHair }
export function dressFolk(F, lib, spec, seed = 0) {
  const look = { race: 'human', sex: 'm', ...spec.look }; if (spec.vary) { look.skin = seed % 3; look.hairCol = (seed >> 1) % 3; }
  const h = new Hero(F, look);
  if (spec.size || spec.w) { const s = spec.size || 1, w = spec.w || 1; h.model.scale.set(h.model.scale.x * s * w, h.model.scale.y * s, h.model.scale.z * s * w); h.baseScale = h.model.scale.clone(); }
  // outfit colour: leather and cloth take the band's colours, plate turns dark or bright steel
  if (spec.outfit != null || spec.steel != null) h.outfit.traverse(o => { if (!o.isMesh || !o.material || /Superhero|Regular/.test(o.material.name)) return; const m = o.material;
    if (spec.steel != null && m.metalness > .3) { m.color.set(spec.steel); if (spec.metal != null) { m.metalness = spec.metal; m.roughness = .6; } } else if (spec.outfit != null) { if (spec.dye) { m.map = steelMap(m.map); m.color.set(spec.outfit); } else m.color.set(0xffffff).lerp(C(spec.outfit), spec.outfitK || .55); } });   // dye: grey copy of the outfit texture (cached, shared) tinted
  if (spec.hideHair) h.model.traverse(o => { if (o.isMesh && /hair_(long|simpleparted|buns)/i.test(o.parent ? o.parent.name + o.name : o.name)) o.visible = false; });
  if (spec.head && HEADGEAR[spec.head]) h.headgear = wear(h, headHolder(h), spec.head, spec.head === 'helm');
  if (spec.mantle) wear(h, modelFrame(h, 'spine_03'), 'mantle', false);
  { let hair = null; h.model.traverse(o => { if (o.isSkinnedMesh && /^Hair_/.test(o.name) && !hair) hair = o.material; });   // brows take the hair's finish so they merge with it
    if (hair) h.model.traverse(o => { if (o.isSkinnedMesh && /Eyebrow/.test(o.name) && o.material.map === hair.map) { o.material.color.copy(hair.color); o.material.roughness = hair.roughness; o.material.metalness = hair.metalness; } });
    if (spec.merge !== false) mergeFolkParts(h); }
  if (lib && spec.weapon) h.rig = new Rig(h, lib, { kind: spec.kind || 'one', model: spec.weapon, shield: spec.shield || null });
  return h;
}

// Shared Roost chicken visual applier: feather/comb finish, eyewear, neckwear, character look,
// plus procedural skill gear (Running anklets, Swimming float collar, Flying wing plumes,
// Climbing spur wraps) driven by skill levels 0..3, cybernetic tiers and the INFAMOUS micro-laser.
// Used by the Roost arena / companion bird, the Chicken Run race & yard bird, and the
// Roost shop 3D preview so every view of a chicken matches. All attachments are original
// procedural meshes parented to the hen's rig bones in bind pose (no extra downloads).
//
// Attachment placement is measured against the bind-pose blacktide-hen.glb surface (figure scaled
// .13, bind space). Landmarks used below:
//   eyes      centres (±0.057, 1.542, 0.396), sit on the sides of the head
//   head      half-width ~0.072 at eye level, crown/comb top y 1.643 (comb is a thin centre ridge)
//   beak      base ~(0, 1.50, 0.47), tip ~(0, 1.47, 0.557)
//   neck      y 1.17..1.23: half-width ~0.16, front z ~0.49, back z ~0.12 (centre z ~0.30)
//   chest     front z ~0.575 at y 0.80..0.90
//   wings     outer flank x ~±0.42 at y 0.60..0.72, z -0.30..-0.10
//   legs      ankle column centre x ~±0.165, z ~0.01, radius ~0.036, y 0.08..0.22
//   feet      ground contact y = 0
import * as THREE from 'three';
import { ROOST_FINISHES, ROOST_ACCESSORIES, roostLook } from './chicken-arena-core.mjs';
import { VISUAL_SKILLS, cyberTierForLevels } from './roost-shop-core.mjs';
export { cyberTierForLevels };

const matte = (color, emissive = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, emissive, ...more });
const brass = matte(0xc08a45, 0, { metalness: .5, roughness: .32 });
const blackwood = matte(0x1d1512, 0, { metalness: .35, roughness: .42 });
const red = matte(0xd8453a, 0x2a0a06, { roughness: .7 });
const orb = new THREE.SphereGeometry(1, 16, 12);
function shape(root, mat, x, y, z, a, b, c) {
  const mesh = new THREE.Mesh(orb, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(a, b, c);
  root.add(mesh);
  return mesh;
}
const box = (root, mat, w, h, d, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
};
const add = (root, geo, mat, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
};
// Cylinder/cone whose axis points along `dir`.
const Y_AXIS = new THREE.Vector3(0, 1, 0);
function along(mesh, dir) {
  mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.clone().normalize());
  return mesh;
}
function tube(points, radius, tubular = 18, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, tubular, radius, radial, false);
}


// ---- upgrade growth -------------------------------------------------------------------------
// Chickens get bigger and more decked out as their skill upgrades rise. upgradeScale() maps the
// total visual skill levels (0..12) plus the cybernetic tier (0..3) onto 1.00x (starter hen) ..
// 1.40x (maxed apex). Scaling is applied about the ground plane (y = 0) so the feet stay planted.
export const UPGRADE_SCALE_MAX = 1.40;
const levelOf = v => Math.max(0, Math.min(3, Math.floor(Number(v) || 0)));
export function upgradeTotal(levels) {
  return VISUAL_SKILLS.reduce((sum, k) => sum + levelOf(levels?.[k]), 0);
}
export function upgradeProgress(levels, cyber) {
  const tier = Math.max(0, Math.min(3, Math.floor(Number(cyber ?? cyberTierForLevels(levels)) || 0)));
  return Math.max(0, Math.min(1, (upgradeTotal(levels) + tier) / 15));
}
export function upgradeScale(levels, cyber) {
  return 1 + (UPGRADE_SCALE_MAX - 1) * upgradeProgress(levels, cyber);
}

// ---- open-source apparel (Sketchfab, CC BY 4.0; see client/assets/chicken-apparel/SOURCES.txt) ----
// Each model is fetched once and cached. Until it arrives (or in headless Node tests, where nothing
// is fetched) the original procedural gear stays visible as the fallback.
export const CHICKEN_APPAREL_ASSETS = Object.freeze({
  'face:brass': Object.freeze({ file: 'aviator-goggles.glb', title: 'Aviation Goggles Revised', author: 'Jayie', license: 'CC BY 4.0' }),
  'face:smoked': Object.freeze({ file: 'aviator-sunglasses.glb', title: 'Sunglasses_Free', author: 'alvawong06', license: 'CC BY 4.0' }),
  'neck:captain': Object.freeze({ file: 'bandana.glb', title: 'Bandana Mask', author: 'Tactical_Beard', license: 'CC BY 4.0' }),
  'neck:tide': Object.freeze({ file: 'spiked-collar.glb', title: 'Spiked collar', author: 'strakacher21', license: 'CC BY 4.0' }),
  crown: Object.freeze({ file: 'gold-crown.glb', title: 'Crown rich (gold)', author: 'Mister-Smash', license: 'CC BY 4.0' }),
});
const apparelCache = new Map();
export function loadChickenApparel(key) {
  if (typeof document === 'undefined' || typeof fetch === 'undefined') return Promise.resolve(null);
  const asset = CHICKEN_APPAREL_ASSETS[key];
  if (!asset) return Promise.resolve(null);
  if (!apparelCache.has(key)) {
    const url = new URL('../assets/chicken-apparel/' + asset.file, import.meta.url).href;
    const p = import('three/addons/loaders/GLTFLoader.js')
      .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(url))
      .then(g => g.scene)
      .catch(() => { apparelCache.delete(key); return null; });
    apparelCache.set(key, p);
  }
  return apparelCache.get(key);
}

// Bake a loaded GLB into one mesh per material, in the model's world space, with the bounding box
// centred on the origin and the largest dimension scaled to 1. Callers then scale/rotate/position.
function normalizeApparel(scene) {
  scene.updateMatrixWorld(true);
  const byMat = new Map();
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const geo = o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    geo.applyMatrix4(o.matrixWorld);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const list = byMat.get(mats[0]) || [];
    list.push(geo.index ? geo.toNonIndexed() : geo);
    byMat.set(mats[0], list);
  });
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  for (const [mat, geos] of byMat) {
    // merge manually (avoid addon import so Node tests can load this module)
    let total = 0; for (const g of geos) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let off = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array.subarray(0, g.attributes.position.count * 3), off * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array.subarray(0, g.attributes.position.count * 3), off * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, g.attributes.position.count * 2), off * 2);
      off += g.attributes.position.count;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const m = mat ? mat.clone() : new THREE.MeshStandardMaterial({ color: 0x888888 });
    if (m.isMeshStandardMaterial) { m.side = THREE.DoubleSide; }
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = true;
    inner.add(mesh);
  }
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z, 1e-6);
  inner.scale.setScalar(k);
  inner.position.copy(center).multiplyScalar(-k);
  group.userData.size = size.multiplyScalar(k);   // normalized extents
  return group;
}

// ---- layered 3D feather cards -------------------------------------------------------------------
// One canvas paints a feather vane: pointed quill base, rounded tip, central rachis and fine barbs,
// with a soft feathered edge in the alpha channel. Cards use alphaTest so they depth-sort cleanly.
let vaneTex = null;
export function featherVaneTexture() {
  if (vaneTex) return vaneTex;
  if (typeof document === 'undefined') return null;
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, W, H);
  // canvas y=0 is the tip (v=1), y=H the quill base (v=0) with flipY default
  const halfWidth = t => {           // t: 0 at base .. 1 at tip
    const base = Math.min(1, t / 0.18);
    const tip = t > 0.72 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.72) / 0.28, 2))) : 1;
    return (W * 0.46) * base * tip * (0.92 + 0.08 * Math.sin(t * 9));
  };
  g.beginPath();
  for (let i = 0; i <= 64; i++) { const t = 1 - i / 64; const y = (1 - t) * H; const x = W / 2 - halfWidth(t); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  for (let i = 0; i <= 64; i++) { const t = i / 64; const y = (1 - t) * H; g.lineTo(W / 2 + halfWidth(t), y); }
  g.closePath();
  const grad = g.createLinearGradient(0, H, 0, 0);
  grad.addColorStop(0, '#b9b9b9'); grad.addColorStop(0.35, '#f2f2f2'); grad.addColorStop(0.85, '#e4e4e4'); grad.addColorStop(1, '#c8c8c8');
  g.fillStyle = grad; g.fill();
  g.save(); g.clip();
  // barbs: fine diagonal strokes from the rachis toward the edges, angled toward the tip
  for (let y = H; y > 0; y -= 2.2) {
    const t = 1 - y / H;
    const hw = halfWidth(t) + 2;
    const tone = 70 + Math.round(40 * Math.sin(y * 0.37) ** 2);
    g.strokeStyle = `rgba(${tone},${tone},${tone},0.38)`; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(W / 2, y); g.lineTo(W / 2 - hw, y - hw * 0.55); g.stroke();
    g.beginPath(); g.moveTo(W / 2, y); g.lineTo(W / 2 + hw, y - hw * 0.55); g.stroke();
  }
  // soft darker edge
  g.strokeStyle = 'rgba(60,60,60,.35)'; g.lineWidth = 3; g.stroke();
  // rachis
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3.2;
  g.beginPath(); g.moveTo(W / 2, H); g.quadraticCurveTo(W / 2 + 1, H * 0.5, W / 2, 2); g.stroke();
  g.strokeStyle = 'rgba(90,90,90,.35)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(W / 2 + 2, H); g.quadraticCurveTo(W / 2 + 3, H * 0.5, W / 2 + 2, 2); g.stroke();
  g.restore();
  // feathered, slightly ragged edge alpha
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  vaneTex = tex;
  return tex;
}

// Unit feather card: base at origin, tip at +Y (length 1), width 1 across X, gently curved and
// cupped across its width so it catches light like a real vane.
let cardGeo = null;
function featherCardGeometry() {
  if (cardGeo) return cardGeo;
  const NU = 4, NV = 10;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU * 2 - 1;
      const cup = 0.10 * u * u * Math.sin(Math.PI * Math.min(1, v * 1.1));
      const bend = -0.16 * v * v;          // tip curves back
      pos.push(u * 0.5, v, cup + bend);
      uv.push(i / NU, v);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  cardGeo = geo;
  return geo;
}

export const SKILL_GEAR_NAMES = Object.freeze({
  speed: 'Running anklets', swimming: 'Swimming float collar', flying: 'Flying wing plumes', climbing: 'Climbing spur wraps',
});

// ---- procedural feather plumage ----------------------------------------------------------------
// Layered, directional feather grain: overlapping rows of rounded feather tips with fine barbs.
// Used as a subtle bump map and to vary roughness, so the body reads as feathered rather than plastic.
let featherTex = null;
export function featherTexture() {
  if (featherTex) return featherTex;
  if (typeof document === 'undefined') return null;
  const W = 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rowH = 22, fw = 18;
  for (let row = -1; row < H / rowH + 1; row++) {
    const y0 = row * rowH;
    const offset = (row % 2) * fw * .5;
    for (let x = -fw; x < W + fw; x += fw) {
      const cx = x + offset + (rnd() - .5) * 2;
      const len = rowH * 1.55;
      const shade = 118 + Math.floor(rnd() * 26);
      const grad = g.createLinearGradient(cx, y0, cx, y0 + len);
      grad.addColorStop(0, `rgb(${shade - 26},${shade - 26},${shade - 26})`);
      grad.addColorStop(.75, `rgb(${shade + 18},${shade + 18},${shade + 18})`);
      grad.addColorStop(1, `rgb(${shade - 8},${shade - 8},${shade - 8})`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(cx - fw * .48, y0);
      g.quadraticCurveTo(cx - fw * .55, y0 + len * .7, cx, y0 + len);
      g.quadraticCurveTo(cx + fw * .55, y0 + len * .7, cx + fw * .48, y0);
      g.closePath();
      g.fill();
      // fine barbs fanning from the rachis
      g.strokeStyle = 'rgba(40,40,40,.22)'; g.lineWidth = .7;
      for (let k = 1; k < 7; k++) {
        const yy = y0 + len * (k / 8);
        const half = fw * .46 * Math.sin(Math.PI * Math.min(1, k / 8 + .15));
        g.beginPath(); g.moveTo(cx, yy - 3); g.lineTo(cx - half, yy + 2); g.stroke();
        g.beginPath(); g.moveTo(cx, yy - 3); g.lineTo(cx + half, yy + 2); g.stroke();
      }
      g.strokeStyle = 'rgba(235,235,235,.28)'; g.lineWidth = .8;
      g.beginPath(); g.moveTo(cx, y0 + 1); g.lineTo(cx, y0 + len * .92); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = 4;
  featherTex = tex;
  return tex;
}

// Clone feather/comb materials once per mesh so finishes never bleed into shared GLB materials.
export function prepareBirdMaterials(figure) {
  const mats = [];
  figure.traverse(o => {
    if (o.isSkinnedMesh) o.frustumCulled = false;
    if (!o.isMesh) return;
    const original = Array.isArray(o.material) ? o.material : [o.material];
    const next = original.map(m => m.clone());
    o.material = Array.isArray(o.material) ? next : next[0];
    mats.push(...next);
  });
  for (const mat of mats) tuneBirdMaterial(mat);
  return mats;
}

// Anatomical finishes: satin feather plumage, waxy comb/wattle, glossy dark eyes.
export function tuneBirdMaterial(mat) {
  if (!mat || mat.userData?.roostTuned) return mat;
  mat.userData = { ...(mat.userData || {}), roostTuned: true };
  if (mat.name === 'Arena feathers') {
    const tex = featherTexture();
    if (tex) { mat.bumpMap = tex; mat.roughnessMap = tex; }
    mat.bumpScale = .35;
    mat.roughness = .78;
    mat.metalness = 0;
  } else if (mat.name === 'Arena comb') {
    mat.roughness = .42;
    mat.metalness = 0;
  } else if (mat.name === 'Arena eyes') {
    mat.roughness = .08;
    mat.metalness = .12;
    mat.color.setHex(0x120c09);
  }
  mat.needsUpdate = true;
  return mat;
}

export function applyBirdFinish(mats, { palette, mutation, look } = {}) {
  const strength = (look?.intensity ?? 0) / 100;
  const feathers = new THREE.Color(palette?.feathers ?? mutation?.color ?? 0xe9c68d);
  const comb = new THREE.Color(palette?.comb ?? (mutation?.id === 'copper' ? 0xc5793f : 0xcb473b));
  if (look) {
    feathers.lerp(new THREE.Color(look.alignment < 0 ? 0x4b2539 : 0xf8ddb2), Math.abs(look.alignment) * strength * .0058);
    comb.lerp(new THREE.Color(look.fear > 0 ? 0x9c36cd : 0xfca381), Math.abs(look.fear) * strength * .007);
  }
  for (const mat of mats) {
    if (mat.name === 'Arena feathers') mat.color.copy(feathers);
    if (mat.name === 'Arena comb') mat.color.copy(comb);
  }
  return feathers;
}

// Pure mapping from the Character look sliders to visual cue strengths (0..1 each).
// alignment: Evil (-100) ↔ Good (+100); temperament: Mean/angry (-100) ↔ Nice/calm (+100);
// fear: Not scary (-100) ↔ Scary (+100); intensity 0..100 scales every cue.
export function characterCues(rawLook) {
  const look = roostLook(rawLook || {});
  const s = rawLook ? look.intensity / 100 : 0;
  const unit = v => Math.max(0, Math.min(1, v / 100));
  return {
    intensity: s,
    good: unit(look.alignment) * s,
    evil: unit(-look.alignment) * s,
    angry: unit(-look.temperament) * s,
    nice: unit(look.temperament) * s,
    scary: unit(look.fear) * s,
    calm: unit(-look.fear) * s,
  };
}

const boneOf = (figure, ...names) => { for (const n of names) { const b = figure.getObjectByName(n); if (b) return b; } return null; };

// bind: the group holding the figure (bind-pose coordinate space used by the original gear).
export function createRoostBirdVisual(bind, figure) {
  const anchors = {
    face: boneOf(figure, 'Head'), neck: boneOf(figure, 'Bone004', 'Bone.004'),
    body: boneOf(figure, 'Backbone'), legL: boneOf(figure, 'Leg_L.001', 'Leg_L001'), legR: boneOf(figure, 'Leg_R.001', 'Leg_R001'),
  };
  const active = {}, items = {}, inverseBind = {};
  let character, mats = null;
  bind.updateMatrixWorld(true);
  for (const [slot, bone] of Object.entries(anchors)) if (bone) inverseBind[slot] = bone.matrixWorld.clone().invert();
  const attach = (group, slot) => {
    const bone = anchors[slot];
    if (bone) { group.applyMatrix4(inverseBind[slot]); bone.add(group); } else bind.add(group);
    return group;
  };
  // Materials are tuned for every view (arena, race, companion, preview), even when tinting is skipped.
  figure.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m && (m.name === 'Arena feathers' || m.name === 'Arena comb' || m.name === 'Arena eyes')) tuneBirdMaterial(m);
    }
  });

  // ---- eyewear & neckwear ---------------------------------------------------------------------
  // Eyes sit on the SIDES of the head, so each lens is a shallow dome hugging the side of the head
  // over its eye, joined by a slim bridge that arcs over the brow in front of the comb.
  const lensGlass = {
    brass: new THREE.MeshStandardMaterial({ color: 0x3f7f8c, roughness: .08, metalness: .55, transparent: true, opacity: .82 }),
    smoked: new THREE.MeshStandardMaterial({ color: 0x1c1726, roughness: .06, metalness: .6, transparent: true, opacity: .86 }),
  };
  function build(slot, id) {
    const group = new THREE.Group();
    group.name = `roost-gear-${slot}-${id}`;
    if (slot === 'face') {
      const frame = id === 'brass' ? brass : blackwood;
      const lens = lensGlass[id] || lensGlass.brass;
      const goggle = id !== 'brass';
      for (const sign of [-1, 1]) {
        const rim = add(group, new THREE.TorusGeometry(goggle ? .034 : .032, goggle ? .007 : .0045, 8, 28), frame, sign * .0735, 1.542, .398);
        rim.rotation.y = Math.PI / 2;
        rim.scale.set(1.12, goggle ? 1 : .86, 1);
        const glass = add(group, new THREE.SphereGeometry(1, 18, 12), lens, sign * .0735, 1.542, .398);
        glass.scale.set(.006, (goggle ? .033 : .028), (goggle ? .036 : .034));
        if (goggle) {
          const cup = add(group, new THREE.CylinderGeometry(.036, .031, .012, 20, 1, true), frame, sign * .071, 1.542, .398);
          cup.rotation.z = Math.PI / 2;
          cup.scale.set(1.1, 1, 1);
        }
        // temple arm running back along the side of the head toward the skull
        const arm = add(group, tube([
          [sign * .074, 1.55, .366], [sign * .073, 1.552, .33], [sign * .066, 1.548, .29], [sign * .056, 1.536, .262],
        ], .0038, 14, 6), frame);
        void arm;
      }
      // brow bridge arcing over the front of the head, in front of the comb base
      add(group, tube([
        [-.071, 1.556, .372], [-.05, 1.584, .47], [0, 1.592, .5], [.05, 1.584, .47], [.071, 1.556, .372],
      ], goggle ? .006 : .0042, 24, 6), frame);
    } else {
      const cloth = matte(id === 'captain' ? 0xc8202f : 0x1f7480, 0, { roughness: .82 });
      const clothDark = matte(id === 'captain' ? 0x8e1420 : 0x134c55, 0, { roughness: .85 });
      // contoured wrap seated at the neck-to-chest angle
      const loop = new THREE.Mesh(new THREE.TorusGeometry(.172, .021, 10, 40), cloth);
      loop.rotation.x = Math.PI / 2 + .2;
      loop.scale.set(1, 1.1, 1);
      loop.position.set(0, 1.19, .305);
      group.add(loop);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(.173, .006, 6, 40), clothDark);
      trim.rotation.x = Math.PI / 2 + .2;
      trim.scale.set(1, 1.1, 1);
      trim.position.set(0, 1.212, .301);
      group.add(trim);
      if (id === 'captain') {
        // knot and two draped scarf tails at the front
        shape(group, cloth, .0, 1.15, .497, .034, .028, .022);
        const t1 = shape(group, cloth, -.022, 1.095, .515, .022, .06, .01); t1.rotation.z = .25;
        const t2 = shape(group, clothDark, .024, 1.088, .512, .02, .066, .01); t2.rotation.z = -.3;
      } else {
        // bandana knot at the side with a small brass tag
        shape(group, cloth, .1, 1.165, .455, .03, .026, .024);
        const tail = shape(group, clothDark, .125, 1.115, .47, .018, .05, .01); tail.rotation.z = -.45;
        add(group, new THREE.CylinderGeometry(.011, .011, .003, 12), brass, .0, 1.15, .5).rotation.x = Math.PI / 2;
      }
    }
    return attach(group, slot);
  }

  // ---- character look (modification sliders) ---------------------------------------------------
  const haloMat = new THREE.MeshStandardMaterial({ color: 0xffd86b, emissive: 0xffc23a, emissiveIntensity: 1.2, metalness: .6, roughness: .25 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x1a0d10, emissive: 0x3a0508, emissiveIntensity: .5, roughness: .32, metalness: .25 });
  const hornTipMat = new THREE.MeshStandardMaterial({ color: 0x6e0f14, emissive: 0x5a0709, emissiveIntensity: .6, roughness: .35 });
  const angryBrowMat = matte(0x3a1a12, 0, { roughness: .9 });
  const calmBrowMat = matte(0x8a6248, 0, { roughness: .9 });
  const hackleMat = matte(0xffffff, 0, { roughness: .85 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xff9aa8, roughness: .6, transparent: true, opacity: .7 });
  const spookMat = new THREE.MeshStandardMaterial({ color: 0x2a1d3d, emissive: 0x5b2a8c, emissiveIntensity: .7, roughness: .6 });
  const wispMat = new THREE.MeshStandardMaterial({ color: 0x9a6cff, emissive: 0x6a3fd0, emissiveIntensity: 1.1, roughness: .5, transparent: true, opacity: .8 });
  const gentleMat = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, emissive: 0x7fc8ff, emissiveIntensity: .8, roughness: .4 });
  const angryEyeMat = new THREE.MeshStandardMaterial({ color: 0xff5a2a, emissive: 0xff3a10, emissiveIntensity: 1.4, roughness: .3 });

  function buildCharacter() {
    const root = new THREE.Group(); root.name = 'roost-character-style';
    const head = new THREE.Group(); head.name = 'roost-character-head';
    const neck = new THREE.Group(); neck.name = 'roost-character-neck';
    const body = new THREE.Group(); body.name = 'roost-character-body';

    // Good: golden halo floating just above the crown.
    const halo = new THREE.Group(); halo.name = 'roost-cue-halo';
    const ring = add(halo, new THREE.TorusGeometry(.072, .0085, 10, 40), haloMat, 0, 1.735, .41);
    ring.rotation.x = Math.PI / 2 - .12;
    head.add(halo);

    // Evil: curved horns rooted on the crown beside the comb, sweeping up and back.
    const horns = new THREE.Group(); horns.name = 'roost-cue-horns';
    for (const sign of [-1, 1]) {
      const horn = add(horns, tube([
        [sign * .032, 1.575, .41], [sign * .06, 1.625, .40], [sign * .082, 1.68, .375], [sign * .078, 1.725, .335],
      ], .026, 18, 10), hornMat);
      horn.name = 'horn';
      const base = add(horns, new THREE.SphereGeometry(.024, 12, 8), hornMat, sign * .034, 1.58, .405);
      base.scale.set(1, .7, 1.1);
      const tip = add(horns, new THREE.ConeGeometry(.014, .05, 10), hornTipMat, sign * .074, 1.745, .318);
      tip.rotation.x = -.5;
    }
    head.add(horns);

    // Angry / mad: furrowed brow ridges over each eye, red-amber eye glints, flared neck hackles.
    const brows = new THREE.Group(); brows.name = 'roost-cue-angry';
    const glints = [];
    for (const sign of [-1, 1]) {
      const brow = add(brows, new THREE.SphereGeometry(1, 12, 8), angryBrowMat, sign * .071, 1.578, .414);
      brow.scale.set(.009, .011, .04);
      brow.rotation.x = sign * 0 + .55;   // front (toward beak, +z) drops down
      const glint = add(brows, new THREE.SphereGeometry(.0075, 10, 8), angryEyeMat, sign * .0785, 1.545, .404);
      glints.push(glint);
    }
    head.add(brows);
    const hackles = new THREE.Group(); hackles.name = 'roost-cue-hackles';
    for (let i = 0; i < 9; i++) {
      const a = -1.25 + (i / 8) * 2.5;  // around the front/sides of the neck
      const rr = .15;
      const x = Math.sin(a) * (rr + .01), z = .305 + Math.cos(a) * .19;
      const f = shape(hackles, hackleMat, x, 1.25 - Math.abs(a) * .01, z, .018, .07, .012);
      f.rotation.z = -Math.sin(a) * .5;
      f.rotation.x = -.55 - Math.cos(a) * .25;  // flare outward/forward
    }
    neck.add(hackles);

    // Nice / calm: soft relaxed brow and rosy cheek blush beside the beak.
    const nice = new THREE.Group(); nice.name = 'roost-cue-nice';
    for (const sign of [-1, 1]) {
      const brow = add(nice, new THREE.SphereGeometry(1, 12, 8), calmBrowMat, sign * .07, 1.58, .414);
      brow.scale.set(.007, .006, .034);
      const cheek = add(nice, new THREE.SphereGeometry(1, 12, 8), blushMat, sign * .066, 1.505, .455);
      cheek.scale.set(.006, .016, .02);
    }
    head.add(nice);

    // Scary: dark jagged shadow-crest spines rising behind the comb and violet wisps at the shoulders.
    const scary = new THREE.Group(); scary.name = 'roost-cue-scary';
    for (let i = 0; i < 4; i++) {
      const z = .37 - i * .045;
      const h = .075 - i * .012;
      for (const sign of i === 0 ? [0] : [-1, 1]) {
        const spike = add(scary, new THREE.ConeGeometry(.014, h, 6), spookMat, sign * .03, 1.585 + h * .35 - i * .012, z);
        spike.rotation.x = -.55;
        spike.rotation.z = sign * -.35;
      }
    }
    head.add(scary);
    const wisps = new THREE.Group();
    for (const sign of [-1, 1]) for (let k = 0; k < 2; k++) {
      const w = shape(wisps, wispMat, sign * (.2 + k * .03), 1.0 + k * .06, .2 - k * .08, .018, .06, .018);
      w.rotation.z = sign * .4;
    }
    body.add(wisps);
    scary.userData.wisps = wisps;

    // Not scary / gentle: soft pale down tufts on the cheeks and a tiny dewdrop sparkle.
    const calm = new THREE.Group(); calm.name = 'roost-cue-calm';
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const t = shape(calm, matte(0xfff6e6, 0, { roughness: .95 }), sign * .07, 1.49 - k * .018, .41 - k * .02, .008, .022, .016);
        t.rotation.x = .4;
      }
    }
    const drop = add(calm, new THREE.SphereGeometry(.009, 10, 8), gentleMat, .05, 1.69, .45);
    drop.scale.set(.8, 1.2, .8);
    head.add(calm);

    attach(head, 'face'); attach(neck, 'neck'); attach(body, 'body');
    root.userData.parts = [head, neck, body];
    return { root, head, neck, body, halo, horns, brows, hackles, nice, scary, wisps, calm, glints };
  }

  function setGroupVisible(g, v) { g.visible = v; }

  function applyCharacter(rawLook) {
    const cues = characterCues(rawLook);
    const any = cues.good || cues.evil || cues.angry || cues.nice || cues.scary || cues.calm;
    if (!any) {
      if (character) { character.root.visible = false; for (const p of character.root.userData.parts) p.visible = false; }
      return cues;
    }
    character ??= buildCharacter();
    character.root.visible = true;
    for (const p of character.root.userData.parts) p.visible = true;
    const show = (g, v, scale) => { setGroupVisible(g, v > .02); if (v > .02) g.scale.setScalar(scale); };
    show(character.halo, cues.good, .55 + .45 * cues.good);
    haloMat.emissiveIntensity = .6 + 1.4 * cues.good;
    show(character.horns, cues.evil, .45 + .55 * cues.evil);
    show(character.brows, cues.angry, .6 + .4 * cues.angry);
    show(character.hackles, cues.angry, .55 + .45 * cues.angry);
    show(character.nice, cues.nice, .7 + .3 * cues.nice);
    show(character.scary, cues.scary, .5 + .5 * cues.scary);
    character.wisps.visible = cues.scary > .02;
    character.wisps.scale.setScalar(.5 + .5 * cues.scary);
    show(character.calm, cues.calm, .6 + .4 * cues.calm);
    return cues;
  }

  // ---- procedural skill gear -------------------------------------------------------------
  const leather = matte(0x6b3b22, 0, { roughness: .62 }), strap = matte(0x2c1d16, 0, { roughness: .58 });
  const gold = matte(0xe0b14a, 0x3a2505, { metalness: .85, roughness: .26 });
  const floatMat = matte(0xf28b3c, 0, { roughness: .38 }), floatStripe = matte(0xf6efe2, 0, { roughness: .5 });
  const plumeMats = [matte(0xf4efe6, 0, { roughness: .82 }), matte(0xd9ecf5, 0, { roughness: .8 }), matte(0xbfe3f2, 0x0a2230, { roughness: .72 })];
  const quillMat = matte(0xe8dcc4, 0, { roughness: .7 });
  const steel = matte(0xc9d0d6, 0x15191d, { metalness: .45, roughness: .28 });

  // ankle band around the measured leg column
  const LEG_X = .165, LEG_Z = .012;
  function ankleBand(leg, mat, y, radius, tubeR) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeR, 8, 24), mat);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    leg.add(band);
    return band;
  }

  function buildSkill(skill, level) {
    const group = new THREE.Group();
    const parts = [];
    group.name = `roost-skill-${skill}-lv${level}`;
    if (skill === 'speed') {
      // Leather racing anklets with a brass buckle; level 2+ adds a gold band, level 3 adds a small speed flag.
      for (const side of ['L', 'R']) {
        const sign = side === 'L' ? 1 : -1;
        const leg = new THREE.Group();
        ankleBand(leg, leather, 0, .041, .009 + level * .0015);
        ankleBand(leg, strap, -.014, .0405, .003);
        box(leg, brass, .012, .02, .016, sign * .046, 0, .004);
        if (level >= 2) ankleBand(leg, gold, .016, .042, .0035);
        if (level >= 3) {
          const flag = shape(leg, red, sign * .052, .012, -.03, .006, .018, .045);
          flag.rotation.y = sign * .3;
        }
        leg.position.set(sign * LEG_X, .165, LEG_Z);
        attach(leg, side === 'L' ? 'legL' : 'legR');
        parts.push(leg);
      }
      group.userData.parts = parts;
      return group;
    }
    if (skill === 'swimming') {
      // Inflatable float collar at the base of the neck; higher levels add stripes and side floats.
      const R = .19 + level * .008;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, .034 + level * .005, 12, 36), floatMat);
      ring.rotation.x = Math.PI / 2 + .2; ring.scale.set(1, 1.08, 1); ring.position.set(0, 1.125, .31); group.add(ring);
      const valve = add(group, new THREE.CylinderGeometry(.009, .011, .012, 10), floatStripe, 0, 1.15, .31 + R * 1.08 + .02);
      valve.rotation.x = Math.PI / 2 - .2;
      if (level >= 2) for (const a of [-1.1, -.55, 0, .55, 1.1]) {
        const s = box(group, floatStripe, .03, .05, .012, Math.sin(a) * R, 1.125 - Math.cos(a) * R * .2 * 0, .31 + Math.cos(a) * R * 1.08);
        s.rotation.y = a;
      }
      if (level >= 3) for (const side of [-1, 1]) {
        const f = shape(group, floatMat, side * (R + .035), 1.105, .29, .045, .05, .075);
        f.rotation.z = side * .3;
        add(group, new THREE.TorusGeometry(.046, .004, 6, 18), floatStripe, side * (R + .035), 1.105, .29).rotation.y = Math.PI / 2;
      }
      return attach(group, 'neck');
    }
    if (skill === 'flying') {
      // Layered flight plumes lying along the wing flank and trailing backward; more and longer per level.
      const count = 2 + level;
      const mat = plumeMats[Math.min(level - 1, 2)];
      for (const side of [-1, 1]) {
        for (let i = 0; i < count; i++) {
          const len = .2 + level * .035 + i * .02;
          const y = .8 - i * .045;
          const z = -.06 - i * .035;
          const x = side * (.405 - i * .004);
          const feather = new THREE.Group();
          const vane = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
          vane.scale.set(.012, .03, len / 2);
          vane.position.z = -len / 2;
          feather.add(vane);
          const quill = new THREE.Mesh(new THREE.CylinderGeometry(.003, .0045, len * .55, 6), quillMat);
          quill.rotation.x = Math.PI / 2;
          quill.position.set(side * .006, 0, -len * .28);
          feather.add(quill);
          feather.position.set(x, y, z);
          feather.rotation.set(-.12 - i * .05, side * (.12 + i * .07), side * (.1 + i * .04));
          group.add(feather);
        }
      }
      return attach(group, 'body');
    }
    // climbing: leather leg wraps with steel spurs; longer spurs and extra studs per level.
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1;
      const leg = new THREE.Group();
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(.041, .043, .05 + level * .01, 18, 1, true), strap);
      leg.add(wrap);
      ankleBand(leg, leather, .028 + level * .005, .043, .004);
      ankleBand(leg, leather, -.028 - level * .005, .044, .004);
      const spurLen = .05 + level * .022;
      const spur = new THREE.Mesh(new THREE.ConeGeometry(.008, spurLen, 10), steel);
      spur.rotation.x = -Math.PI / 2 - .2;
      spur.position.set(0, -.004, -.044 - spurLen / 2);
      leg.add(spur);
      add(leg, new THREE.CylinderGeometry(.012, .012, .008, 10), brass, 0, -.002, -.046).rotation.x = Math.PI / 2;
      if (level >= 2) for (let k = 0; k < level; k++) {
        const a = -0.9 + k * 0.9;
        shape(leg, brass, Math.sin(a) * .045, .0, Math.cos(a) * .045, .006, .006, .006);
      }
      leg.position.set(sign * LEG_X, .19, LEG_Z);
      attach(leg, side === 'L' ? 'legL' : 'legR');
      parts.push(leg);
    }
    group.userData.parts = parts;
    return group;
  }

  // ---- cybernetic upgrades (progressive with total skill levels) ---------------------------
  // Tier 1: cyber-optic monocle over one eye. Tier 2: + brushed titanium chest & wing plates.
  // Tier 3: + servo pistons on the legs and emissive cyan trim lines.
  const titanium = matte(0xd5dde4, 0x1a2026, { metalness: .45, roughness: .36 });
  const gunmetal = matte(0x4a525c, 0x0c0f12, { metalness: .4, roughness: .4 });
  const seam = matte(0x171b20, 0, { metalness: .6, roughness: .5 });
  const cyberGlow = new THREE.MeshStandardMaterial({ color: 0x39e6ff, emissive: 0x1fd2ff, emissiveIntensity: 1.6, roughness: .2 });
  const cyberTrim = new THREE.MeshStandardMaterial({ color: 0x7ff4ff, emissive: 0x39e6ff, emissiveIntensity: 1.2, roughness: .35 });
  function rivets(root, pts, mat = gunmetal) {
    for (const [x, y, z] of pts) shape(root, mat, x, y, z, .005, .005, .005);
  }

  // Outer flank |x| of the feather body, bind pose (raycast samples).
  const FLANK_Y = [0.54, 0.58, 0.62, 0.66, 0.70, 0.74, 0.78, 0.82];
  const FLANK_Z = [-0.36, -0.30, -0.24, -0.18, -0.12, -0.06, 0.00, 0.06];
  const FLANK_X = [
    [0.320, 0.357, 0.388, 0.410, 0.403, 0.391, 0.385, 0.372],
    [0.328, 0.370, 0.398, 0.420, 0.420, 0.408, 0.395, 0.380],
    [0.336, 0.383, 0.406, 0.420, 0.423, 0.412, 0.401, 0.378],
    [0.339, 0.384, 0.403, 0.416, 0.426, 0.415, 0.399, 0.374],
    [0.340, 0.373, 0.400, 0.413, 0.426, 0.415, 0.398, 0.372],
    [0.335, 0.362, 0.395, 0.410, 0.419, 0.408, 0.391, 0.369],
    [0.318, 0.351, 0.384, 0.397, 0.400, 0.391, 0.374, 0.352],
    [0.301, 0.341, 0.367, 0.377, 0.379, 0.374, 0.358, 0.335],
  ];
  function flankX(y, z) {
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const yi = clamp(y, FLANK_Y[0], FLANK_Y[FLANK_Y.length - 1]);
    const zi = clamp(z, FLANK_Z[0], FLANK_Z[FLANK_Z.length - 1]);
    let iy = 0; while (iy < FLANK_Y.length - 2 && FLANK_Y[iy + 1] < yi) iy++;
    let iz = 0; while (iz < FLANK_Z.length - 2 && FLANK_Z[iz + 1] < zi) iz++;
    const ty = (yi - FLANK_Y[iy]) / (FLANK_Y[iy + 1] - FLANK_Y[iy]);
    const tz = (zi - FLANK_Z[iz]) / (FLANK_Z[iz + 1] - FLANK_Z[iz]);
    const a = FLANK_X[iy][iz] * (1 - tz) + FLANK_X[iy][iz + 1] * tz;
    const b = FLANK_X[iy + 1][iz] * (1 - tz) + FLANK_X[iy + 1][iz + 1] * tz;
    return a * (1 - ty) + b * ty;
  }
  function wingArmorPlate(side, mat, seamMat, trimMat) {
    const group = new THREE.Group();
    group.name = 'roost-cyber-wing-' + (side < 0 ? 'r' : 'l');
    const NU = 14, NV = 8;
    const zFront = 0.02, zBack = -0.34;
    const pos = [], idx = [];
    const point = (u, v, lift) => {
      const z = zFront + (zBack - zFront) * u;
      // centerline slopes down toward the tail, following the wing
      const yc = 0.705 - u * 0.075;
      const half = 0.078 * (1 - u * 0.42);
      const y = yc + v * half;
      const x = side * (flankX(y, z) + lift);
      return [x, y, z];
    };
    const push = (u, v, lift) => { pos.push(...point(u, v, lift)); return pos.length / 3 - 1; };
    const outer = [], inner = [];
    for (let i = 0; i <= NU; i++) {
      outer[i] = []; inner[i] = [];
      for (let j = 0; j <= NV; j++) {
        const u = i / NU, v = (j / NV) * 2 - 1;
        // slight crown so the panel bows with the wing instead of reading flat
        const crown = 0.004 * (1 - v * v) * Math.sin(Math.PI * u);
        outer[i][j] = push(u, v, 0.010 + crown);
        inner[i][j] = push(u, v, 0.002);
      }
    }
    const quad = (a, b, c, d) => { idx.push(a, b, d, b, c, d); };
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      quad(outer[i][j], outer[i + 1][j], outer[i + 1][j + 1], outer[i][j + 1]);
      quad(inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j], inner[i][j]);
    }
    for (let i = 0; i < NU; i++) {
      quad(outer[i][0], inner[i][0], inner[i + 1][0], outer[i + 1][0]);
      quad(outer[i + 1][NV], inner[i + 1][NV], inner[i][NV], outer[i][NV]);
    }
    for (let j = 0; j < NV; j++) {
      quad(outer[0][j + 1], inner[0][j + 1], inner[0][j], outer[0][j]);
      quad(outer[NU][j], inner[NU][j], inner[NU][j + 1], outer[NU][j + 1]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, mat));
    // lengthwise seam following the panel, plus rivets along the edges
    const seamPts = [];
    for (let i = 1; i < NU; i++) seamPts.push(point(i / NU, 0, 0.014));
    group.add(new THREE.Mesh(tube(seamPts, 0.0032, 16, 5), seamMat));
    const rivetAt = (u, v) => { const [x, y, z] = point(u, v, 0.016); shape(group, seamMat, x, y, z, 0.005, 0.005, 0.005); };
    rivetAt(0.12, 0.62); rivetAt(0.12, -0.62); rivetAt(0.86, 0.55); rivetAt(0.86, -0.55);
    if (trimMat) {
      const trimPts = [];
      for (let i = 1; i < NU; i++) trimPts.push(point(i / NU, 0.72, 0.015));
      group.add(new THREE.Mesh(tube(trimPts, 0.0026, 16, 5), trimMat));
    }
    return group;
  }

  function buildCyber(tier) {
    const group = new THREE.Group(); group.name = 'roost-cyber-tier' + tier;
    const parts = [];
    // Tier 1: monocle seated flush over the bird's left eye (x > 0), with a thin band over the brow.
    const head = new THREE.Group(); head.name = 'roost-cyber-optic';
    const housing = add(head, new THREE.CylinderGeometry(.03, .032, .012, 22), titanium, .076, 1.542, .398);
    housing.rotation.z = Math.PI / 2;
    const lens = add(head, new THREE.CylinderGeometry(.021, .021, .006, 20), cyberGlow, .083, 1.542, .398);
    lens.rotation.z = Math.PI / 2;
    const rim = add(head, new THREE.TorusGeometry(.023, .0035, 8, 24), gunmetal, .086, 1.542, .398);
    rim.rotation.y = Math.PI / 2;
    rivets(head, [[.083, 1.568, .398], [.083, 1.516, .398], [.083, 1.542, .424], [.083, 1.542, .372]]);
    add(head, tube([
      [.074, 1.566, .372], [.05, 1.592, .47], [0, 1.6, .5], [-.046, 1.59, .47], [-.066, 1.566, .4], [-.071, 1.545, .37],
    ], .0055, 26, 6), gunmetal);
    if (tier >= 3) add(head, tube([
      [.076, 1.576, .366], [.05, 1.6, .466], [0, 1.608, .498],
    ], .0022, 16, 5), cyberTrim);
    attach(head, 'face'); parts.push(head);
    if (tier >= 2) {
      const body = new THREE.Group(); body.name = 'roost-cyber-armor';
      // chest plate: shallow curved shell on the breast (front z ~.575)
      const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), titanium);
      chest.scale.set(.15, .13, .035); chest.position.set(0, .82, .566); body.add(chest);
      const chestSeam = box(body, seam, .006, .2, .006, 0, .82, .6);
      void chestSeam;
      rivets(body, [[-.1, .88, .585], [.1, .88, .585], [-.1, .755, .585], [.1, .755, .585]]);
      if (tier >= 3) box(body, cyberTrim, .11, .005, .004, 0, .75, .598);
      // wing armor: contoured panels that follow the wing flank (measured outer surface),
      // running front-to-back along the wing and tapering toward the tail, angled with the wing
      // rather than sitting as a round disc on the side.
      for (const side of [-1, 1]) {
        body.add(wingArmorPlate(side, titanium, seam, tier >= 3 ? cyberTrim : null));
      }
      attach(body, 'body'); parts.push(body);
    }
    if (tier >= 3) {
      for (const side of ['L', 'R']) {
        const sign = side === 'L' ? 1 : -1;
        const leg = new THREE.Group(); leg.name = 'roost-cyber-servo-' + side;
        // cuff at the ankle with a servo piston running up the outside of the leg
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.043, .043, .05, 18, 1, true), titanium);
        leg.add(cuff);
        const piston = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, .1, 12), gunmetal);
        piston.position.set(sign * .046, .06, -.004); leg.add(piston);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .07, 8), titanium);
        rod.position.set(sign * .046, -.02, -.004); leg.add(rod);
        const joint = new THREE.Mesh(new THREE.SphereGeometry(.013, 12, 8), titanium);
        joint.position.set(sign * .046, .115, -.004); leg.add(joint);
        const band = new THREE.Mesh(new THREE.TorusGeometry(.044, .0035, 6, 20), cyberTrim);
        band.rotation.x = Math.PI / 2; band.position.y = .0; leg.add(band);
        leg.position.set(sign * LEG_X, .2, LEG_Z);
        attach(leg, side === 'L' ? 'legL' : 'legR'); parts.push(leg);
      }
    }
    group.userData.parts = parts;
    return group;
  }
  const cyberItems = {};
  let cyberActive = null;

  // ---- INFAMOUS tactical micro-laser ---------------------------------------------------------
  const anodized = matte(0xa7b0b8, 0x14181c, { metalness: .4, roughness: .3 });
  const anodizedEdge = matte(0x6d1620, 0, { metalness: .8, roughness: .3 });
  const harness = matte(0x1b1714, 0, { roughness: .75 });
  const emitterLens = new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff1a1a, emissiveIntensity: .35, roughness: .15 });
  let laser = null;
  function buildLaser() {
    const head = new THREE.Group(); head.name = 'roost-laser-attachment';
    // Compact housing tucked onto the bird's right temple (x < 0), beside the eye and
    // below the comb, pointing forward. Kept off the crown so it clears the comb.
    const X = -.098, Y = 1.522, Z = .360;
    const mount = box(head, harness, .016, .03, .066, -.078, Y - .002, Z);
    void mount;
    const housing = add(head, new THREE.CylinderGeometry(.016, .018, .09, 18), anodized, X, Y, Z);
    housing.rotation.x = Math.PI / 2;
    // low mounting rail along the outer side, not stacked on top of the crown
    box(head, gunmetal, .005, .010, .052, X - .016, Y + .002, Z - .004);
    for (let k = 0; k < 3; k++) box(head, seam, .003, .012, .004, X - .019, Y + .002, Z - .022 + k * .016);
    // recessed barrel collar and emitter lens at the front
    const collar = add(head, new THREE.CylinderGeometry(.014, .014, .011, 18), anodizedEdge, X, Y, Z + .040);
    collar.rotation.x = Math.PI / 2;
    const lens = add(head, new THREE.CircleGeometry(.009, 18), emitterLens, X, Y, Z + .046);
    // rear cap
    const cap = add(head, new THREE.CylinderGeometry(.010, .012, .006, 18), gunmetal, X, Y, Z - .040);
    cap.rotation.x = Math.PI / 2;
    // harness runs around the back of the skull at temple height, clear of the comb
    add(head, tube([
      [-.074, 1.512, .34], [-.062, 1.50, .28], [-.03, 1.488, .245], [0, 1.484, .235], [.03, 1.488, .245], [.062, 1.50, .28], [.074, 1.512, .34],
    ], .005, 24, 6), harness);
    attach(head, 'face');
    return head;
  }
  function applyLaser(on, powered) {
    if (on) { laser ??= buildLaser(); laser.visible = true; }
    else if (laser) laser.visible = false;
    emitterLens.emissiveIntensity = on && powered ? 2.6 : .35;
  }

  const skillItems = {};
  const skillActive = {};
  const setSkillVisible = (g, v) => { if (!g) return; g.visible = v; for (const p of g.userData.parts || []) p.visible = v; };

  function applyGear(outfit) {
    for (const slot of ['face', 'neck']) {
      const id = Object.hasOwn(ROOST_ACCESSORIES[slot], outfit?.[slot]) ? outfit[slot] : 'none';
      if (active[slot]) active[slot].visible = false;
      active[slot] = id === 'none' ? null : (items[slot + id] ??= build(slot, id));
      if (active[slot]) { active[slot].visible = true; swapInApparel(slot, id, active[slot]); }
    }
  }

  function applySkills(levels) {
    for (const skill of VISUAL_SKILLS) {
      const level = Math.max(0, Math.min(3, Math.floor(Number(levels?.[skill]) || 0)));
      setSkillVisible(skillActive[skill], false);
      skillActive[skill] = level ? (skillItems[skill + level] ??= buildSkill(skill, level)) : null;
      setSkillVisible(skillActive[skill], true);
    }
  }

  function applyCyber(tier) {
    tier = Math.max(0, Math.min(3, Math.floor(Number(tier) || 0)));
    setSkillVisible(cyberActive, false);
    cyberActive = tier ? (cyberItems[tier] ??= buildCyber(tier)) : null;
    setSkillVisible(cyberActive, true);
  }


  // ---- layered plumage: tail fan, wing rows, neck ruff, crest ---------------------------------
  const plumage = new THREE.Group(); plumage.name = 'roost-plumage';
  const plumeTail = new THREE.Group(); plumeTail.name = 'roost-plumage-tail';
  const plumeWings = new THREE.Group(); plumeWings.name = 'roost-plumage-wings';
  const plumeRuff = new THREE.Group(); plumeRuff.name = 'roost-plumage-ruff';
  const plumeCrest = new THREE.Group(); plumeCrest.name = 'roost-plumage-crest';
  plumage.add(plumeTail, plumeWings, plumeRuff, plumeCrest);
  const vane = featherVaneTexture();
  const plumeMat = new THREE.MeshPhysicalMaterial({ color: 0xe9c68d, map: vane, alphaMap: vane, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.02 });
  const plumeShadeMat = plumeMat.clone();   // under-layers, slightly darker for depth
  const plumeAccentMat = plumeMat.clone();  // tail sickle / crest accents
  const UP = new THREE.Vector3(0, 1, 0);
  function feather(parent, base, dir, normal, length, width, mat) {
    const mesh = new THREE.Mesh(featherCardGeometry(), mat);
    mesh.name = 'roost-feather';
    mesh.scale.set(width, length, Math.max(width, length * 0.5));
    const y = new THREE.Vector3(...dir).normalize();
    const z = new THREE.Vector3(...normal);
    z.addScaledVector(y, -z.dot(y));
    if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    z.crossVectors(x, y).normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    mesh.position.set(...base);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const clearGroup = g => { for (const c of [...g.children]) g.remove(c); };
  let plumageKey = '';
  function buildPlumage(p) {
    clearGroup(plumeTail); clearGroup(plumeWings); clearGroup(plumeRuff); clearGroup(plumeCrest);
    // Tail plume fan: layered sickle feathers rooted at the rear tail base, sweeping up and back.
    // Longer, fuller and more spread with upgrades.
    const tailN = 5 + Math.round(p * 6);                 // 5 .. 11
    const tailLen = 0.30 + p * 0.36;                     // 0.30 .. 0.66
    const layers = p > 0.55 ? 3 : 2;
    for (let L = 0; L < layers; L++) {
      const n = tailN - L * 2;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;    // -1..1 across the fan
        const spread = 0.42 + p * 0.55;
        const back = 0.55 + 0.25 * (1 - Math.abs(t)) + L * 0.08;
        const dir = [t * spread, 1.0 - L * 0.12 - Math.abs(t) * 0.18, -back + Math.abs(t) * 0.1];
        const len = tailLen * (1 - Math.abs(t) * 0.28) * (1 - L * 0.2);
        const base = [t * 0.035, 0.93 + L * 0.035, -0.47 - L * 0.012];
        feather(plumeTail, base, dir, [t * 0.6, 0.15, -1], len, len * 0.30, L === 0 ? plumeAccentMat : plumeShadeMat);
      }
    }
    // Wing primary & secondary rows: swept feathers lying along each wing flank, trailing backward.
    const rows = p > 0.45 ? 3 : 2;
    const perRow = 4 + Math.round(p * 2);
    for (const side of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < perRow; i++) {
          const u = i / (perRow - 1);
          const z = 0.02 - u * 0.34 - r * 0.02;
          const y = 0.66 - r * 0.075 - u * 0.05;
          const x = side * (flankX(y, z) + 0.006 + r * 0.004);
          const len = (0.17 + p * 0.13) * (0.8 + u * 0.45) * (1 - r * 0.12);
          const dir = [side * (0.10 + r * 0.06 + p * 0.08), -0.55 - r * 0.12, -0.85 - u * 0.2];
          feather(plumeWings, [x, y, z], dir, [side, 0.1, 0], len, len * 0.34, r === 0 ? plumeMat : plumeShadeMat);
        }
      }
    }
    // Neck hackle ruff: layered feathered ruff around the neck and shoulders.
    const ruffN = 9 + Math.round(p * 7);
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < ruffN; i++) {
        const a = -Math.PI + ((i + layer * 0.5) / ruffN) * Math.PI * 2;
        const rr = 0.205 + layer * 0.016 + p * 0.02;
        const x = Math.sin(a) * rr, z = 0.30 + Math.cos(a) * (rr + 0.035);
        const y = 1.19 - layer * 0.06 - (Math.cos(a) > 0.3 ? 0.02 : 0);
        const len = (0.14 + p * 0.11) * (layer ? 0.85 : 1);
        const dir = [Math.sin(a) * 0.85, -1, Math.cos(a) * 0.85];
        feather(plumeRuff, [x, y, z], dir, [Math.sin(a), 0.2, Math.cos(a)], len, len * 0.42, layer ? plumeShadeMat : plumeMat);
      }
    }
    // Head crest: feathers behind the comb, growing into a prominent crest at high upgrades.
    const crestN = 2 + Math.round(p * 4);
    for (let i = 0; i < crestN; i++) {
      const t = crestN === 1 ? 0 : (i / (crestN - 1)) * 2 - 1;
      const len = 0.07 + p * 0.11;
      const base = [t * 0.022, 1.575, 0.345 - i * 0.004];
      feather(plumeCrest, base, [t * (0.25 + p * 0.35), 0.75, -0.62], [t * 0.5, 0.3, -1], len, len * 0.36, plumeAccentMat);
    }
  }
  attach(plumeTail, 'body'); attach(plumeWings, 'body'); attach(plumeRuff, 'neck'); attach(plumeCrest, 'face');
  bind.add(plumage);

  // ---- open-source apparel swap-in -------------------------------------------------------------
  const ossLoaded = {};
  function swapInApparel(slot, id, group) {
    const key = slot + ':' + id;
    if (!CHICKEN_APPAREL_ASSETS[key] || ossLoaded[key]) return;
    ossLoaded[key] = true;
    loadChickenApparel(key).then(scene => {
      if (!scene) return;
      const model = normalizeApparel(scene);
      model.name = 'roost-oss-' + slot + '-' + id;
      fitApparel(model, slot, id);
      for (const child of group.children) child.visible = false;
      group.userData.procedural = [...group.children];
      group.add(model);
      group.userData.oss = model;
    });
  }
  // Place normalized models (largest extent = 1, centred) onto the measured hen landmarks.
  function fitApparel(model, slot, id) {
    const s = model.userData.size;
    if (slot === 'face') {
      // Goggles / sunglasses: lenses face +Z in the source. Scale so the frame spans the head
      // (eye centres at x ±0.057, head half-width ~0.072) and seat the lens plane just in front of
      // the eyes, with the strap running back around the skull.
      const targetW = id === 'brass' ? 0.205 : 0.215;
      const k = targetW / s.x;
      model.scale.setScalar(k);
      // front of lenses sits at z ~ .455 (just ahead of the eye surface / beside the beak base)
      const frontZ = id === 'brass' ? 0.47 : 0.485;
      model.position.set(0, id === 'brass' ? 1.542 : 1.540, frontZ - (s.z * k) / 2);
    } else if (id === 'captain') {
      // Bandana: source is a loop in XZ with the point hanging toward -Z. Turn the point to the
      // front (+Z) and wrap it around the neck (half-width ~0.16, centre z ~0.30).
      // Scaled so the loop clears the neck surface (half-width ~0.18 at y 1.18) and the hanging
      // point drapes down the front of the chest instead of being buried inside the neck.
      const k = 0.66 / Math.max(s.x, s.z);
      model.scale.setScalar(k);
      model.rotation.y = 0;
      model.position.set(0, 1.20, 0.30);
    } else {
      // Spiked collar: ring lies in XZ. Fit around the neck.
      // Scaled so the band and spikes sit outside the neck surface and the hackle ruff.
      const k = 0.56 / Math.max(s.x, s.z);
      model.scale.setScalar(k);
      model.position.set(0, 1.17, 0.30);
    }
  }

  // Apex crown (open-source) for highly upgraded chickens, sitting behind the comb.
  let crown = null, crownRequested = false;
  function applyCrown(p) {
    const want = p >= 0.72;
    if (want && !crownRequested) {
      crownRequested = true;
      loadChickenApparel('crown').then(scene => {
        if (!scene) return;
        crown = normalizeApparel(scene);
        crown.name = 'roost-oss-crown';
        const s = crown.userData.size;
        const k = 0.15 / Math.max(s.x, s.z);
        crown.scale.setScalar(k);
        crown.position.set(0, 1.60, 0.33);
        attach(crown, 'face');
        crown.visible = crownWanted;
      });
    }
    crownWanted = want;
    if (crown) crown.visible = want;
  }
  let crownWanted = false;

  // Growth: scale the bind group about y = 0 (ground) so feet stay planted.
  let currentScale = 1, currentProgress = 0;
  function applyGrowth(levels, cyber) {
    const p = upgradeProgress(levels, cyber);
    currentProgress = p;
    currentScale = upgradeScale(levels, cyber);
    bind.scale.setScalar(currentScale);
    const key = p.toFixed(3);
    if (key !== plumageKey) { plumageKey = key; buildPlumage(p); }
    // finish-matched plumage with a little metallic sheen and iridescence on higher tiers
    plumeMat.metalness = 0.02 + p * 0.25;
    plumeMat.roughness = 0.72 - p * 0.22;
    for (const m of [plumeMat, plumeShadeMat, plumeAccentMat]) {
      m.metalness = plumeMat.metalness; m.roughness = plumeMat.roughness;
      if ('iridescence' in m) { m.iridescence = p > 0.5 ? (p - 0.5) * 1.2 : 0; m.iridescenceIOR = 1.3; }
    }
    applyCrown(p);
  }
  function tintPlumage(state) {
    const feathers = new THREE.Color(state.palette?.feathers ?? state.mutation?.color ?? 0xe9c68d);
    const look = state.look;
    if (look) {
      const strength = (look.intensity ?? 0) / 100;
      feathers.lerp(new THREE.Color(look.alignment < 0 ? 0x4b2539 : 0xf8ddb2), Math.abs(look.alignment) * strength * .0058);
    }
    plumeMat.color.copy(feathers);
    plumeShadeMat.color.copy(feathers).multiplyScalar(0.82);
    plumeAccentMat.color.copy(feathers).lerp(new THREE.Color(0x2f6f5e), 0.18 + currentProgress * 0.32);
  }

  // apply({ outfit, look, levels, palette, mutation, cyber, laser, laserPowered })
  const apply = (state = {}) => {
    applyGear(state.outfit);
    applyCharacter(state.look);
    applySkills(state.levels);
    applyCyber(state.cyber ?? cyberTierForLevels(state.levels));
    applyLaser(!!state.laser, !!state.laserPowered);
    applyGrowth(state.levels, state.cyber);
    if (state.tint !== false && (state.palette || state.mutation || state.look)) {
      mats ??= prepareBirdMaterials(figure);
      applyBirdFinish(mats, state);
    }
    tintPlumage(state);
  };
  apply.upgradeScale = () => currentScale;
  apply.upgradeProgress = () => currentProgress;
  apply.visibleSkills = () => VISUAL_SKILLS.filter(s => skillActive[s]);
  applyGrowth(null, 0);   // starter plumage even before the first apply()
  apply.characterCues = () => characterCues(apply.lastLook);
  return apply;
}

export function paletteForFinish(finish) {
  return Object.hasOwn(ROOST_FINISHES, finish) ? ROOST_FINISHES[finish] : ROOST_FINISHES.natural;
}

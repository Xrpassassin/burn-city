// node scripts/conquest-troops/bake-infantry.mjs <path to UAL1.glb>
//   (gltf-transform + meshoptimizer + sharp: symlink /workspace/work/ship/gt/node_modules next to this script; ESM ignores NODE_PATH)
// Incursion soldiers (Dec 28, 2026; Derrik: enemies read as sparse pixels and the player is not realistic enough).
// Builds ONE realistic modern-infantry rig for every ground-battle soldier from CC0 sources only:
//  - body: Quaternius Universal Base Characters head + Modular Outfits ranger body/legs/boots (client/undercroft/assets/models/folk/folk_m.glb, CC0),
//    re-dyed as camo fatigues, gloves, dark boots; fantasy bracers/pauldron/second belt dropped, boots decimated;
//  - gear: helmet with cover band + NVG mount + goggles, plate carrier, mag/admin pouches, knee pads, team patches, and per-class kit
//    (heavy: pauldrons + ammo pack, sniper: boonie + light chest rig, engineer: tool pack, officer: patrol cap + radio,
//    elite: visored helmet + full plate) built here as low-poly solids rigidly skinned to their bone, all merged into the body mesh;
//  - one texture atlas (base colour + normal), one material, one skinned mesh per class variant (all variants share the same
//    vertex buffers, only the index list differs), so a near soldier is ONE draw;
//  - clips: Quaternius Universal Animation Library (CC0; same skeleton as the folk bodies): idle, walk, jog, sprint, crouch idle/walk,
//    pistol aim/shoot/reload (two-handed upper-body poses the rifle IK refines), hit, death;
//  - the far LOD: the trooper variant (+ every other class's kit, Dec 28 follow-up) simplified (meshopt, topology-preserving, borders locked: no "few big triangles" shells) and
//    vertex-animation-baked (jog cycle + aim idle, rifle IK baked in) in the crowd format infantry-model.mjs reads.
// Output: client/assets/conquest/troops/infantry.glb + infantry.far.{json,bin,webp}
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = new URL('./', import.meta.url), ROOT = new URL('../../', HERE);
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: new URL('client/vendor/three/build/three.module.min.js', ROOT).href, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: new URL('client/vendor/three/examples/jsm/' + s.slice(13), ROOT).href, shortCircuit: true };
  return n(s, c); } });
globalThis.self ??= globalThis; globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'load') this.onload = f; if (t === 'error') this.onerror = f; } removeEventListener() { } };
globalThis.document ??= { createElementNS: () => ({ style: {} }), createElement: () => ({ style: {}, getContext: () => null }) };
globalThis.fetch = async input => { const url = typeof input === 'string' ? input : input.url; try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); } };
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { mergeGeometries, mergeVertices } = await import('three/addons/utils/BufferGeometryUtils.js');
const { arm, armIK } = await import(new URL('client/conquest/weapon-grip.mjs', ROOT).href);
const { NodeIO } = await import('@gltf-transform/core');
const { ALL_EXTENSIONS, EXTTextureWebP } = await import('@gltf-transform/extensions');
const { resample, prune, dedup, meshopt } = await import('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await import('meshoptimizer');
const sharp = (await import('sharp')).default;
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const UAL = process.argv[2]; if (!UAL) throw Error('usage: bake-infantry.mjs <UAL1.glb> (Quaternius Universal Animation Library, CC0)');
const FOLK = fileURLToPath(new URL('client/undercroft/assets/models/folk/folk_m.glb', ROOT)), OUT = fileURLToPath(new URL('client/assets/conquest/troops/', ROOT));
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const quiet = async f => { const w = console.warn; console.warn = () => { }; try { return await f(); } finally { console.warn = w; } };
const folk = await quiet(() => new GLTFLoader().loadAsync('file://' + FOLK)), ual = await quiet(() => new GLTFLoader().loadAsync('file://' + UAL));
folk.scene.updateMatrixWorld(true);

// ---------------------------------------------------------------- atlas (1024 x 512): every region in pixels, glTF uv (0,0) = top-left
const AW = 1024, AH = 512;
const REG = { ranger: [0, 0, 512, 512], skin: [512, 0, 256, 256], hair: [768, 0, 256, 256], eyes: [512, 256, 256, 128] };
// solid gear swatches (64 px, 8 per row) at y 384..512; swatch 0 = TEAM (white here, the page paints it the side's colour)
const SW = ['team', 'helmet', 'vest', 'pouch', 'strap', 'armour', 'pad', 'lens', 'metal', 'boonie', 'glove', 'pack', 'visor', 'tan', 'cap', 'antenna'];
const SWC = { team: 0xffffff, helmet: 0x7d7454, vest: 0x545a3e, pouch: 0x4a4e35, strap: 0x23231f, armour: 0x41454b, pad: 0x2b2b29, lens: 0x15191d, metal: 0x6d7174,
  boonie: 0x7c7356, glove: 0x2c2824, pack: 0x5a5a43, visor: 0x1c262e, tan: 0x7d6f50, cap: 0x4d5238, antenna: 0x1a1a1a };
const swRect = id => { const i = SW.indexOf(id); if (i < 0) throw Error('swatch ' + id); return [512 + (i % 8) * 64, 384 + Math.floor(i / 8) * 64, 64, 64]; };
export const TEAM_RECT = swRect('team');
const imgOf = async (doc, name) => { const t = doc.getRoot().listTextures().find(t => t.getName() === name || (t.getURI() || '').includes(name)); return t ? t.getImage() : null; };
const folkDoc = await io.read(FOLK);
const texByMat = (mat, slot) => { const m = folkDoc.getRoot().listMaterials().find(x => x.getName() === mat); return m && (slot === 'n' ? m.getNormalTexture() : m.getBaseColorTexture())?.getImage(); };
const raw = async (buf, w, h) => (await sharp(Buffer.from(buf)).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer());
const base = Buffer.alloc(AW * AH * 3, 90), nrm = Buffer.alloc(AW * AH * 3);
for (let i = 0; i < AW * AH; i++) { nrm[i * 3] = 128; nrm[i * 3 + 1] = 128; nrm[i * 3 + 2] = 255; }
const blit = (dst, src, [x0, y0, w, h], fn = null) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 3, d = ((y0 + y) * AW + x0 + x) * 3; const c = fn ? fn(src[s], src[s + 1], src[s + 2], x0 + x, y0 + y) : [src[s], src[s + 1], src[s + 2]]; dst[d] = c[0]; dst[d + 1] = c[1]; dst[d + 2] = c[2]; } };
const hx = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const lum = (r, g, b) => (r * .3 + g * .59 + b * .11) / 255;
// camo: three-colour woodland-desert blotches from value noise (deterministic)
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = t => t * t * (3 - 2 * t); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy); };
const camo = (x, y, pal) => { const n1 = vnoise(x / 22, y / 22) * .65 + vnoise(x / 9, y / 9) * .35, n2 = vnoise(x / 15 + 40, y / 15 + 17) * .7 + vnoise(x / 6, y / 6) * .3; return n1 > .58 ? pal[2] : n2 > .6 ? pal[1] : pal[0]; };
{ // ranger: grey copy (the page tints it per part below), normal map as is
  blit(base, await raw(texByMat('MI_Ranger'), 512, 512), REG.ranger); blit(nrm, await raw(texByMat('MI_Ranger', 'n'), 512, 512), REG.ranger);
  const tone = hx(0xb88a6a); blit(base, await raw(texByMat('MI_Superhero_Male'), 256, 256), REG.skin, (r, g, b) => { const l = Math.min(1.25, lum(r, g, b) * 1.18); return tone.map(c => Math.min(255, c * l)); });
  blit(nrm, await raw(texByMat('MI_Superhero_Male', 'n'), 256, 256), REG.skin);
  const hairT = hx(0x2b2119); blit(base, await raw(texByMat('MI_Hair_1'), 256, 256), REG.hair, (r, g, b) => hairT.map(c => Math.min(255, c * (.5 + lum(r, g, b)))));
  const eye = await raw(texByMat('MI_Eyes'), 128, 128); blit(base, eye, [512, 256, 128, 128]); blit(base, eye, [640, 256, 128, 128]);
  for (const id of SW) { const [x0, y0] = swRect(id), c = hx(SWC[id]); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const k = id === 'team' ? 1 : .9 + hash(x0 + x, y0 + y) * .14, d = ((y0 + y) * AW + x0 + x) * 3; for (let j = 0; j < 3; j++) base[d + j] = Math.min(255, c[j] * k); } }
}
// rasterise a part's UV triangles into the ranger region and dye those texels (camo cloth, dark boots/belts)
const dyed = new Uint8Array(512 * 512);
function dyePart(geo, dye) {
  const uv = geo.attributes.uv, idx = geo.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const P = [0, 1, 2].map(k => [uv.getX(idx[t + k]) * 512, uv.getY(idx[t + k]) * 512]);
    const minX = Math.max(0, Math.floor(Math.min(...P.map(p => p[0])) - 1)), maxX = Math.min(511, Math.ceil(Math.max(...P.map(p => p[0])) + 1)), minY = Math.max(0, Math.floor(Math.min(...P.map(p => p[1])) - 1)), maxY = Math.min(511, Math.ceil(Math.max(...P.map(p => p[1])) + 1));
    const [a, b, c] = P, den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + .5, py = y + .5, w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den, w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den, w2 = 1 - w0 - w1, e = -1.5 / Math.abs(Math.sqrt(Math.abs(den)));   // ~1.5 px gutter
      if (w0 < e || w1 < e || w2 < e || dyed[y * 512 + x]) continue; dyed[y * 512 + x] = 1;
      const d = (y * AW + x) * 3, l = lum(base[d], base[d + 1], base[d + 2]), col = dye(x, y), k = Math.min(1.35, .45 + l * 1.15);
      for (let j = 0; j < 3; j++) base[d + j] = Math.min(255, col[j] * k);
    }
  }
}
const CAMO = [hx(0x6b6a4c), hx(0x4b5236), hx(0x7d6c4c)], CAMO_T = [hx(0x726c50), hx(0x575a40), hx(0x83734f)];

// ---------------------------------------------------------------- skeleton (the folk rig = UAL skeleton)
const meshes = {}; folk.scene.traverse(o => { if (o.isSkinnedMesh) meshes[o.name] = o; });
const SK = meshes.SuperHero_Male.skeleton, BONES = SK.bones.filter(b => !/_leaf_/.test(b.name)), BI = new Map(BONES.map((b, i) => [b.name, i]));
// our own copy of the rig (bind = rest): bone world matrices give the inverse binds and the far bake poses it
const rig = new THREE.Group(), bones = new Map();
for (const b of BONES) { const n = new THREE.Bone(); n.name = b.name; n.position.copy(b.position); n.quaternion.copy(b.quaternion); n.scale.copy(b.scale); bones.set(b.name, n); }
for (const b of BONES) { const p = b.parent && bones.get(b.parent.name); (p || rig).add(bones.get(b.name)); }
rig.updateMatrixWorld(true);
const canon = n => BI.has(n) ? n : n.replace(/_\d+$/, '');   // GLTFLoader makes repeated node names unique ('pelvis_1')
const restW = new Map(BONES.map(b => [b.name, bones.get(b.name).matrixWorld.clone()]));
for (const b of ['pelvis', 'Head', 'hand_r']) if (restW.get(b).clone().invert().multiply(b === 'Head' ? meshes.SuperHero_Male.skeleton.bones.find(x => x.name === b).matrixWorld : SK.bones.find(x => x.name === b).matrixWorld).elements.some((e, i) => Math.abs(e - (i % 5 === 0 ? 1 : 0)) > 1e-4)) throw Error('rig copy differs at ' + b);
// ---------------------------------------------------------------- body parts (rest pose, model space)
const PARTS = [
  { mesh: 'SuperHero_Male', reg: 'skin', simplify: .55 }, { mesh: 'Eyes', reg: 'eyes2', simplify: .5 }, { mesh: 'Eyebrows', reg: 'hair', simplify: .3 }, { mesh: 'Hair_Buzzed', reg: 'hair', simplify: .5 },
  { mesh: 'Male_Ranger_Body', reg: 'ranger', dye: (x, y) => camo(x, y, CAMO), simplify: .6 }, { mesh: 'Male_Ranger_Arms_1', reg: 'ranger', dye: (x, y) => camo(x, y, CAMO), simplify: .5 },
  { mesh: 'Male_Ranger_Arms_2', sw: 'glove', simplify: .35 }, { mesh: 'Male_Ranger_Legs', reg: 'ranger', dye: (x, y) => camo(x + 300, y, CAMO_T) },
  { mesh: 'Male_Ranger_Feet_Boots', reg: 'ranger', dye: () => hx(0x2c2823), simplify: .1 }, { mesh: 'Male_Ranger_Body_Belt_1', reg: 'ranger', dye: () => hx(0x2f2c27), simplify: .4 },
];
const V = { pos: [], nor: [], uv: [], si: [], sw: [], cls: [] }, bodyIdx = [];
const vtx = new THREE.Vector3(), nv = new THREE.Vector3();
function addVert(p, n, u, v, si, sw, cls = 63) { V.pos.push(p.x, p.y, p.z); V.nor.push(n.x, n.y, n.z); V.uv.push(u / AW, v / AH); V.si.push(...si); V.sw.push(...sw); V.cls.push(cls); return V.pos.length / 3 - 1; }
for (const P of PARTS) {
  const o = meshes[P.mesh]; if (!o) throw Error('folk part ' + P.mesh);
  let g = o.geometry; if (P.dye) dyePart(g, P.dye);
  let index = Array.from(g.index.array);
  if (P.simplify) { const pos = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < g.attributes.position.count; i++) { o.getVertexPosition(i, vtx); vtx.applyMatrix4(o.matrixWorld).toArray(pos, i * 3); }
    const [out] = MeshoptSimplifier.simplify(new Uint32Array(index), pos, 3, Math.floor(index.length * P.simplify / 3) * 3, .012, ['LockBorder']); index = Array.from(out); }
  const used = [...new Set(index)], remap = new Map(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
  for (const i of used) {
    o.getVertexPosition(i, vtx); vtx.applyMatrix4(o.matrixWorld); nv.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize();
    let u = g.attributes.uv.getX(i), v = g.attributes.uv.getY(i);
    if (P.reg === 'eyes2') { u = 512 + u * 128; v = 256 + v * 128; }
    else if (P.reg) { const [x0, y0, w, h] = REG[P.reg]; u = x0 + .5 + u * (w - 1); v = y0 + .5 + v * (h - 1); }
    else { const [x0, y0] = swRect(P.sw); u = x0 + 32; v = y0 + 32; }
    const si = [0, 0, 0, 0], sw = [0, 0, 0, 0], ix = [g.attributes.skinIndex.getX(i), g.attributes.skinIndex.getY(i), g.attributes.skinIndex.getZ(i), g.attributes.skinIndex.getW(i)], w = [g.attributes.skinWeight.getX(i), g.attributes.skinWeight.getY(i), g.attributes.skinWeight.getZ(i), g.attributes.skinWeight.getW(i)];
    for (let k = 0; k < 4; k++) { if (!w[k]) continue; let b = o.skeleton.bones[ix[k]]; while (b && !BI.has(canon(b.name))) b = b.parent; si[k] = BI.get(canon(b.name)); sw[k] = w[k]; }
    const tot = sw.reduce((a, b) => a + b, 0) || 1; remap.set(i, addVert(vtx, nv, u, v, si, sw.map(x => x / tot)));
  }
  for (const i of index) bodyIdx.push(remap.get(i));
}

// ---------------------------------------------------------------- gear (rigid, one bone each)
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
function rbox(w, h, d, r = .012, seg = 3) {   // rounded box: a segmented box whose vertices are pushed onto a rounded hull
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, c = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); c.set(Math.max(-hw, Math.min(hw, q.x)), Math.max(-hh, Math.min(hh, q.y)), Math.max(-hd, Math.min(hd, q.z))); q.sub(c); if (q.lengthSq() > 1e-12) q.setLength(r); p.setXYZ(i, c.x + q.x, c.y + q.y, c.z + q.z); }
  g.deleteAttribute('normal'); const m = mergeVerts(g); m.computeVertexNormals(); return m;
}
function mergeVerts(g) { // weld a box's split faces so the rounded hull shades smoothly
  const p = g.attributes.position, key = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join(','), map = new Map(), pos = [], idx = [];
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!map.has(k)) { map.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } }
  for (const i of g.index.array) idx.push(map.get(key(i)));
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); return o;
}
function twoSided(g) { const a = g.index ? g.toNonIndexed() : g.clone(); a.deleteAttribute('uv'); const b = a.clone(), p = b.attributes.position, n = b.attributes.normal;
  for (let i = 0; i < p.count; i += 3) for (const at of [p, n]) for (let k = 0; k < 3; k++) { const t = at.array[i * 3 + k]; at.array[i * 3 + k] = at.array[(i + 2) * 3 + k]; at.array[(i + 2) * 3 + k] = t; }
  for (let i = 0; i < n.array.length; i++) n.array[i] = -n.array[i]; return mergeGeometries([a, b], false); }
function beam(a, b, w, t) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = rbox(w, L, t, Math.min(w, t) * .45, 2), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1))); return g; }
const plain = g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return mergeVertices(g, 1e-5); };
const CLASSES = ['trooper', 'heavy', 'sniper', 'engineer', 'officer', 'elite'];   // _CLASS bit i (body = 63)
const GEAR = [];   // { id, bone, sw, geo }
const gear = (id, bone, sw, geo, m = null) => { if (m) geo.applyMatrix4(m); GEAR.push({ id, bone, sw, geo: plain(geo) }); };
// head frame: centre ~(0, 1.68, 0), radius ~.1, crown at 1.81
function helmet(id, { band = true, nvg = true, goggles = false, visor = false, col = 'helmet' } = {}) {
  const shell = new THREE.SphereGeometry(.128, 22, 12, 0, Math.PI * 2, 0, Math.PI * .56); shell.applyMatrix4(M4(0, 1.692, -.006, 0, 0, 0, 1.02, 1.0, 1.12)); gear(id, 'Head', col, twoSided(shell));
  const rim = new THREE.TorusGeometry(.13, .007, 5, 28); rim.applyMatrix4(M4(0, 1.668, -.006, Math.PI / 2, 0, 0, 1.02, 1.12, 1)); gear(id, 'Head', col, rim);
  if (band) { const b = new THREE.CylinderGeometry(.1315, .1335, .026, 28, 1, true); b.applyMatrix4(M4(0, 1.735, -.006, 0, 0, 0, 1.02, 1, 1.12)); gear(id, 'Head', 'team', twoSided(b)); }
  if (nvg) { gear(id, 'Head', 'metal', rbox(.05, .036, .022, .006, 2), M4(0, 1.758, .132, -.42)); for (const s of [-1, 1]) gear(id, 'Head', 'strap', rbox(.012, .026, .085, .004, 1), M4(s * .132, 1.712, .0, 0, 0, s * .1)); }
  if (goggles) { gear(id, 'Head', 'strap', new THREE.TorusGeometry(.124, .009, 4, 28), M4(0, 1.79, -.004, Math.PI / 2 - .2, 0, 0, 1.03, 1.14, 1)); for (const s of [-1, 1]) gear(id, 'Head', 'lens', new THREE.SphereGeometry(.026, 10, 6), M4(s * .033, 1.79, .118, -.3, 0, 0, 1, .75, .55)); }
  for (const s of [-1, 1]) gear(id, 'Head', 'strap', beam([s * .1, 1.665, .0], [s * .06, 1.585, .06], .012, .006));
  if (visor) { const v = new THREE.SphereGeometry(.132, 18, 8, -Math.PI * .32, Math.PI * .64, Math.PI * .36, Math.PI * .2); v.applyMatrix4(M4(0, 1.665, .0, 0, 0, 0, 1.02, 1.08, 1.12)); gear(id, 'Head', 'visor', twoSided(v)); }
}
function carrier(id, { plate = [.30, .30], back = true, pouches = 3, col = 'vest', heavy = false } = {}) {
  gear(id, 'spine_03', col, rbox(plate[0], plate[1], heavy ? .07 : .055, .022, 3), M4(0, 1.305, .148, -.04));
  if (back) gear(id, 'spine_03', col, rbox(plate[0] - .04, plate[1] + .01, .04, .02, 3), M4(0, 1.34, -.162, .06));
  const cb = new THREE.CylinderGeometry(.168, .172, .13, 26, 1, true); cb.applyMatrix4(M4(0, 1.205, -.01, 0, 0, 0, 1.12, 1, 1)); gear(id, 'spine_02', col, twoSided(cb));
  for (const s of [-1, 1]) { gear(id, 'spine_03', col, beam([s * .1, 1.44, .15], [s * .11, 1.585, .0], .055, .018)); gear(id, 'spine_03', col, beam([s * .11, 1.585, .0], [s * .1, 1.46, -.17], .055, .018)); }
  for (let i = 0; i < pouches; i++) gear(id, 'spine_03', 'pouch', rbox(.068, .105, .045, .01, 2), M4((i - (pouches - 1) / 2) * .078, 1.215, .19));
  gear(id, 'spine_03', 'pouch', rbox(.13, .06, .03, .008, 2), M4(0, 1.405, .185));
  gear(id, 'spine_03', 'team', rbox(.055, .035, .006, .002, 1), M4(.085, 1.435, .178));
  for (const s of [-1, 1]) gear(id, 'upperarm_' + (s > 0 ? 'l' : 'r'), 'team', rbox(.07, .006, .055, .002, 1), M4(s * .33, 1.522, -.045));
}
const kneePads = id => { for (const s of [-1, 1]) gear(id, 'calf_' + (s > 0 ? 'l' : 'r'), 'pad', rbox(.085, .1, .035, .014, 2), M4(s * .105, .52, .078, -.05)); };
const pauldrons = (id, col) => { for (const s of [-1, 1]) { const p = new THREE.SphereGeometry(.085, 14, 8, 0, Math.PI * 2, 0, Math.PI * .5); p.applyMatrix4(M4(s * .27, 1.5, -.05, 0, 0, -s * .25, 1.15, .7, 1)); gear(id, 'upperarm_' + (s > 0 ? 'l' : 'r'), col, twoSided(p)); } };
const hipKit = id => { gear(id, 'pelvis', 'pouch', rbox(.07, .1, .05, .01, 2), M4(.19, 1.0, -.02)); gear(id, 'pelvis', 'strap', rbox(.05, .13, .045, .01, 2), M4(-.19, .98, .0)); };
// per class
helmet('trooper', { goggles: true }); carrier('trooper'); kneePads('trooper'); hipKit('trooper');
helmet('heavy', { visor: false, col: 'armour' }); carrier('heavy', { plate: [.33, .34], pouches: 3, col: 'armour', heavy: true }); pauldrons('heavy', 'armour'); kneePads('heavy');
gear('heavy', 'spine_03', 'pack', rbox(.27, .26, .13, .02, 3), M4(0, 1.3, -.255)); gear('heavy', 'pelvis', 'armour', rbox(.2, .14, .03, .012, 2), M4(0, .93, .13, .12)); hipKit('heavy');
{ const crown = new THREE.CylinderGeometry(.098, .108, .085, 20, 1, true); crown.applyMatrix4(M4(0, 1.78, -.008, -.06, 0, 0, 1, 1, 1.12)); gear('sniper', 'Head', 'boonie', twoSided(crown));
  const top = new THREE.CircleGeometry(.098, 20); top.applyMatrix4(M4(0, 1.822, -.012, -Math.PI / 2 - .06, 0, 0, 1, 1.12, 1)); gear('sniper', 'Head', 'boonie', twoSided(top));
  const brim = new THREE.RingGeometry(.1, .175, 24, 1); brim.applyMatrix4(M4(0, 1.742, -.008, -Math.PI / 2 - .1, 0, 0, 1, 1.1, 1)); gear('sniper', 'Head', 'boonie', twoSided(brim));
  gear('sniper', 'Head', 'team', twoSided(new THREE.CylinderGeometry(.109, .11, .02, 20, 1, true)), M4(0, 1.75, -.008, -.06, 0, 0, 1, 1, 1.12)); }
carrier('sniper', { plate: [.27, .2], back: false, pouches: 2, col: 'tan' }); hipKit('sniper');
helmet('engineer'); carrier('engineer', { pouches: 2 }); kneePads('engineer'); hipKit('engineer');
gear('engineer', 'spine_03', 'pack', rbox(.3, .34, .14, .025, 3), M4(0, 1.28, -.26)); gear('engineer', 'spine_03', 'strap', new THREE.CylinderGeometry(.045, .045, .3, 10), M4(0, 1.47, -.26, 0, 0, Math.PI / 2)); gear('engineer', 'spine_03', 'metal', rbox(.04, .22, .02, .006, 1), M4(.12, 1.33, -.34));
{ const crown = new THREE.CylinderGeometry(.103, .106, .075, 20, 1, false); crown.applyMatrix4(M4(0, 1.775, -.01, -.08, 0, 0, 1, 1, 1.12)); gear('officer', 'Head', 'cap', crown);
  const bill = new THREE.CylinderGeometry(.085, .085, .008, 16, 1, false, -Math.PI / 2, Math.PI); bill.applyMatrix4(M4(0, 1.748, .085, -.2, 0, 0, 1, 1, .9)); gear('officer', 'Head', 'cap', bill);
  gear('officer', 'Head', 'team', twoSided(new THREE.CylinderGeometry(.1065, .1075, .018, 20, 1, true)), M4(0, 1.75, -.01, -.08, 0, 0, 1, 1, 1.12)); }
carrier('officer', { plate: [.28, .26], pouches: 2 }); hipKit('officer');
gear('officer', 'spine_03', 'pack', rbox(.15, .21, .08, .015, 2), M4(.04, 1.32, -.23)); gear('officer', 'spine_03', 'antenna', new THREE.CylinderGeometry(.004, .006, .5, 5), M4(.09, 1.6, -.25, -.18, 0, -.08));
helmet('elite', { visor: true, nvg: false, col: 'armour' }); carrier('elite', { plate: [.34, .36], col: 'armour', heavy: true }); pauldrons('elite', 'armour'); kneePads('elite');
for (const s of [-1, 1]) { gear('elite', 'thigh_' + (s > 0 ? 'l' : 'r'), 'armour', rbox(.1, .2, .04, .015, 2), M4(s * .115, .78, .075, .05)); gear('elite', 'lowerarm_' + (s > 0 ? 'l' : 'r'), 'armour', rbox(.12, .055, .06, .012, 2), M4(s * .62, 1.455, -.06)); }
hipKit('elite');
const gearIdx = Object.fromEntries(CLASSES.map(c => [c, []])), gearFar = Object.fromEntries(CLASSES.map(c => [c, []]));
for (const G of GEAR) {
  const g = G.geo, p = g.attributes.position, n = g.attributes.normal, [x0, y0] = swRect(G.sw), bi = BI.get(G.bone); if (bi == null) throw Error('bone ' + G.bone);
  g.computeBoundingBox(); const bb = g.boundingBox, ext = bb.getSize(new THREE.Vector3()), big = Math.max(ext.x, ext.y, ext.z, 1e-3), base0 = V.pos.length / 3;
  for (let i = 0; i < p.count; i++) { vtx.fromBufferAttribute(p, i); nv.fromBufferAttribute(n, i);   // planar uv inside the swatch (texel noise, no seams that matter)
    const u = x0 + 8 + ((vtx.x - bb.min.x + vtx.z - bb.min.z) / (big * 2)) * 48, v = y0 + 8 + ((vtx.y - bb.min.y) / big) * 48;
    addVert(vtx, nv, u, v, [bi, 0, 0, 0], [1, 0, 0, 0], 1 << CLASSES.indexOf(G.id)); }
  for (const i of g.index.array) gearIdx[G.id].push(base0 + i);
  if (big >= .14) for (const i of g.index.array) gearFar[G.id].push(base0 + i);   // the far crowd keeps only kit that shapes the silhouette (helmets, caps, packs, plates, pauldrons)
}
const NV = V.pos.length / 3; if (NV > 65535) throw Error('too many verts ' + NV);
console.log('verts', NV, 'body tris', bodyIdx.length / 3, Object.fromEntries(CLASSES.map(c => [c, gearIdx[c].length / 3])));

// ---------------------------------------------------------------- clips (UAL, CC0)
const CLIPS = { idle: 'Pistol_Idle_Loop', relax: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', crouch: 'Crouch_Idle_Loop', crouchWalk: 'Crouch_Fwd_Loop',
  aim: 'Pistol_Aim_Neutral', shoot: 'Pistol_Shoot', reload: 'Pistol_Reload', hit: 'Hit_Chest', hitHead: 'Hit_Head', death: 'Death01' };
const FINGERS = /^(index|middle|ring|pinky|thumb)_/;
const clips = Object.entries(CLIPS).map(([id, src]) => { const c = ual.animations.find(a => a.name === src); if (!c) throw Error('UAL clip ' + src);
  const tr = c.tracks.filter(t => { const [b, prop] = t.name.split('.'); if (!BI.has(b)) return false; if (prop === 'position') return b === 'pelvis'; if (prop !== 'quaternion') return false; return !FINGERS.test(b) || ['idle', 'aim', 'shoot', 'reload'].includes(id); });
  return new THREE.AnimationClip(id, c.duration, tr); });

// ---------------------------------------------------------------- write the GLB
const atlasBase = await sharp(base, { raw: { width: AW, height: AH, channels: 3 } }).webp({ quality: 84 }).toBuffer();
const atlasNrm = await sharp(nrm, { raw: { width: AW, height: AH, channels: 3 } }).webp({ quality: 80 }).toBuffer();
const { Document } = await import('@gltf-transform/core');
const doc = new Document(), buf = doc.createBuffer();
const acc = (arr, type, name) => doc.createAccessor(name).setArray(arr).setType(type).setBuffer(buf);
const aPos = acc(new Float32Array(V.pos), 'VEC3', 'pos'), aNor = acc(new Float32Array(V.nor), 'VEC3', 'nor'), aUv = acc(new Float32Array(V.uv), 'VEC2', 'uv'),
  aJ = acc(new Uint8Array(V.si), 'VEC4', 'joints'), aW = acc(new Float32Array(V.sw), 'VEC4', 'weights');
const tBase = doc.createTexture('infantry_base').setImage(atlasBase).setMimeType('image/webp').setURI('infantry_base.webp');
const tNrm = doc.createTexture('infantry_normal').setImage(atlasNrm).setMimeType('image/webp').setURI('infantry_normal.webp');
const mat = doc.createMaterial('infantry').setBaseColorTexture(tBase).setNormalTexture(tNrm).setNormalScale(.8).setRoughnessFactor(.86).setMetallicFactor(0);
doc.createExtension(EXTTextureWebP).setRequired(true);
const scene = doc.createScene('soldier'), armature = doc.createNode('Armature'); scene.addChild(armature);
const nodes = new Map();
for (const b of BONES) { const n = doc.createNode(b.name).setTranslation(b.position.toArray()).setRotation(b.quaternion.toArray()).setScale(b.scale.toArray()); nodes.set(b.name, n); }
for (const b of BONES) { const p = b.parent && nodes.get(b.parent.name); (p || armature).addChild(nodes.get(b.name)); }
const ibm = new Float32Array(BONES.length * 16); BONES.forEach((b, i) => restW.get(b.name).clone().invert().toArray(ibm, i * 16));
const skin = doc.createSkin('soldier').setSkeleton(nodes.get('root')).setInverseBindMatrices(acc(ibm, 'MAT4', 'ibm')); for (const b of BONES) skin.addJoint(nodes.get(b.name));
// ONE primitive: body + every class's gear; _CLASS (bitmask per vertex) lets the page cut each class's index list (shared vertex buffers)
{ const all = [...bodyIdx, ...CLASSES.flatMap(c => gearIdx[c])];
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', aPos).setAttribute('NORMAL', aNor).setAttribute('TEXCOORD_0', aUv).setAttribute('JOINTS_0', aJ).setAttribute('WEIGHTS_0', aW)
    .setAttribute('_CLASS', acc(new Uint8Array(V.cls), 'SCALAR', 'cls')).setIndices(acc(new Uint16Array(all), 'SCALAR', 'idx'));
  armature.addChild(doc.createNode('soldier').setMesh(doc.createMesh('soldier').addPrimitive(prim)).setSkin(skin)); }
for (const c of clips) {
  const an = doc.createAnimation(c.name);
  for (const t of c.tracks) { const [b, prop] = t.name.split('.'); const s = doc.createAnimationSampler().setInput(acc(new Float32Array(t.times), 'SCALAR')).setOutput(acc(new Float32Array(t.values), prop === 'quaternion' ? 'VEC4' : 'VEC3')).setInterpolation('LINEAR');
    an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes.get(b)).setTargetPath(prop === 'quaternion' ? 'rotation' : 'translation').setSampler(s)); }
}
doc.getRoot().getAsset().extras = { source: 'bake-infantry.mjs', team: TEAM_RECT.map((v, i) => v / (i % 2 ? AH : AW)), classes: CLASSES };
await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT + 'infantry.glb', doc);
console.log('infantry.glb', statSync(OUT + 'infantry.glb').size, 'bytes');

// ---------------------------------------------------------------- far LOD: simplified trooper + every other class's kit, vertex-animation baked
// Dec 28, 2026 (follow-up): the far crowd wears each soldier's class kit too. The trooper body + kit is simplified exactly as
// before; each other class's gear is simplified on its own and appended. Every far vertex keeps its class bitmask (body = all
// bits) and the crowd shader drops the vertices whose class bit is off for that instance (no triangle mixes kits; tested).
const tIdx = new Uint32Array([...bodyIdx, ...gearIdx.trooper]);
const [farIdxRaw] = MeshoptSimplifier.simplify(tIdx, new Float32Array(V.pos), 3, 1600 * 3, .08, ['Prune', 'Permissive']);
const farRaw = Array.from(farIdxRaw);
for (const c of CLASSES) if (c !== 'trooper') {
  // gear pieces are flat-shaded boxes/caps (split vertices), so weld them by position first, then a sloppy pass (a few cm at 24 m+)
  const gi = gearFar[c], weld = new Map(), wIdx = gi.map(v => { const k = V.pos.slice(v * 3, v * 3 + 3).map(x => Math.round(x * 2000)).join(','); if (!weld.has(k)) weld.set(k, v); return weld.get(k); });
  // sloppy picks cell representatives from the whole vertex buffer: hand it this kit's vertices only
  const own = [...new Set(wIdx)], loc = new Map(own.map((v, i) => [v, i])), lp = new Float32Array(own.length * 3); own.forEach((v, i) => lp.set(V.pos.slice(v * 3, v * 3 + 3), i * 3));
  const [s] = MeshoptSimplifier.simplifySloppy(new Uint32Array(wIdx.map(v => loc.get(v))), lp, 3, null, Math.min(160, Math.max(24, Math.floor(gi.length / 3 * .2))) * 3, .3);
  for (let t = 0; t < s.length; t += 3) if (s[t] !== s[t + 1] && s[t + 1] !== s[t + 2] && s[t] !== s[t + 2]) farRaw.push(own[s[t]], own[s[t + 1]], own[s[t + 2]]);
}
const fUsed = [...new Set(farRaw)], fMap = new Map(fUsed.map((v, i) => [v, i])), farIdx = Array.from(farRaw, v => fMap.get(v));
// pose a three skinned mesh with the same skeleton and sample the far vertices
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(V.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(V.nor, 3));
geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(V.si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(V.sw, 4)); geo.setIndex(Array.from(tIdx));
const sm = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial()); rig.add(sm); rig.updateMatrixWorld(true);
sm.bind(new THREE.Skeleton(BONES.map(b => bones.get(b.name)), BONES.map(b => restW.get(b.name).clone().invert())), new THREE.Matrix4());
const mixer = new THREE.AnimationMixer(rig), byId = Object.fromEntries(clips.map(c => [c.name, c]));
const LOWER = /^(root|pelvis|thigh|calf|foot|ball)/, split = (c, lower) => new THREE.AnimationClip(c.name + (lower ? '_lo' : '_up'), c.duration, c.tracks.filter(t => LOWER.test(t.name) === lower));
const armR = arm(rig, 'R'), armL = arm(rig, 'L');
// the page's rifle hold (conquest.mjs GRIP + fore-grip for soldier rigs) in model space (+z forward), and soldier-kit.mjs's bladed stance
const GRIP = new THREE.Vector3(-.17, 1.33, .26), FORE = new THREE.Vector3(-.16, 1.34, .47), POLE = new THREE.Vector3(), TWIST = -.55;
// upper = 'aim' (rifle IK, bladed stance; drop = how far the page lowers the rifle, .4 m for a crouch) or 'death' (full-body fall, no rifle)
const DOWN = new THREE.Vector3();
function poseAt(lowerClip, t, upper = 'aim', drop = 0) {
  mixer.stopAllAction(); mixer.uncacheRoot(rig);
  const lo = mixer.clipAction(split(byId[lowerClip], true)), up = mixer.clipAction(split(byId[upper], false)); lo.play(); up.play(); mixer.setTime(0); lo.time = t; up.time = upper === 'aim' ? 0 : t; mixer.update(0);
  if (upper === 'aim') { bones.get('spine_02').rotateY(TWIST / 2); bones.get('spine_03').rotateY(TWIST / 2); bones.get('neck_01').rotateY(-TWIST);
    rig.updateMatrixWorld(true); DOWN.set(0, drop, 0); armIK(armR, GRIP.clone().sub(DOWN), POLE.set(-.6, -1, 0)); armIK(armL, FORE.clone().sub(DOWN), POLE.set(.6, -1, 0)); }
  rig.updateMatrixWorld(true); sm.skeleton.update();
  const P = [], N = [], bm = sm.skeleton.boneMatrices, tm = new THREE.Matrix4(), acc4 = new THREE.Matrix4();
  for (const vi of fUsed) { sm.getVertexPosition(vi, vtx); P.push(vtx.clone());
    acc4.makeScale(0, 0, 0); for (let k = 0; k < 4; k++) { const w = V.sw[vi * 4 + k]; if (!w) continue; tm.fromArray(bm, V.si[vi * 4 + k] * 16); for (let e = 0; e < 16; e++) acc4.elements[e] += tm.elements[e] * w; }
    N.push(new THREE.Vector3(V.nor[vi * 3], V.nor[vi * 3 + 1], V.nor[vi * 3 + 2]).transformDirection(acc4)); }
  return { P, N };
}
const WALK = 16, jogDur = byId.jog.duration, frames = [];
for (let f = 0; f < WALK; f++) frames.push(poseAt('jog', f / WALK * jogDur));
frames.push(poseAt('idle', 0));
// crouched behind cover, rifle 40 cm lower (the page lowers the gun the same), then the death fall (8 frames, clamped at the end)
const CROUCH = frames.length; frames.push(poseAt('crouch', 0, 'aim', .4));
const DEATH = frames.length, DF = 8, deathDur = byId.death.duration;
for (let f = 0; f < DF; f++) frames.push(poseAt('death', f / (DF - 1) * deathDur * .999, 'death'));
// feet on the ground: lowest vertex of each frame at y = 0 (the jog has a float phase)
for (const fr of frames) { const lo = Math.min(...fr.P.map(p => p.y)); for (const p of fr.P) p.y -= lo; }
const FV = fUsed.length, FR = frames.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
for (const fr of frames) for (const p of fr.P) p.toArray().forEach((x, c) => { lo[c] = Math.min(lo[c], x); hi[c] = Math.max(hi[c], x); });
const size = hi.map((h, c) => h - lo[c]);
const uvOff = 0, idxOff = FV * 8, posOff = idxOff + Math.ceil(farIdx.length * 2 / 4) * 4, nrmOff = posOff + FV * FR * 6, clsOff = nrmOff + FV * FR * 3, total = clsOff + FV;
const out = new ArrayBuffer(total), fuv = new Float32Array(out, uvOff, FV * 2), fix = new Uint16Array(out, idxOff, farIdx.length), qp = new Int16Array(out, posOff, FV * FR * 3), qn = new Int8Array(out, nrmOff, FV * FR * 3);
fUsed.forEach((vi, i) => { fuv[i * 2] = V.uv[vi * 2]; fuv[i * 2 + 1] = V.uv[vi * 2 + 1]; }); fix.set(farIdx);
const fcls = new Uint8Array(out, clsOff, FV); fUsed.forEach((vi, i) => { fcls[i] = V.cls[vi]; });
for (let t = 0; t < farIdx.length; t += 3) if (fcls[farIdx[t]] !== fcls[farIdx[t + 1]] || fcls[farIdx[t]] !== fcls[farIdx[t + 2]]) throw Error('far triangle mixes class kits');
frames.forEach((fr, f) => { fr.P.forEach((p, v) => p.toArray().forEach((x, c) => { qp[(f * FV + v) * 3 + c] = Math.round((x - lo[c]) / size[c] * 65535 - 32768); }));
  fr.N.forEach((n, v) => n.normalize().toArray().forEach((x, c) => { qn[(f * FV + v) * 3 + c] = Math.max(-127, Math.min(127, Math.round(x * 127))); })); });
// stride: how far the pelvis travels per jog cycle at the clip's own speed (~3.4 m/s for the UAL jog)
const meta = { id: 'infantry', walkFrames: WALK, idleFrame: WALK, height: +hi[1].toFixed(3), walkCycleSec: +jogDur.toFixed(3), strideMetersPerCycle: +(3.4 * jogDur).toFixed(3),
  crouchFrame: CROUCH, deathStart: DEATH, deathFrames: DF, deathSec: +deathDur.toFixed(3), classes: CLASSES,
  skinRect: [REG.skin[0] / AW, REG.skin[1] / AH, REG.skin[2] / AW, REG.skin[3] / AH],
  verts: FV, indices: farIdx.length, frames: FR, tris: farIdx.length / 3, nearTris: (bodyIdx.length + gearIdx.trooper.length) / 3,
  classTris: Object.fromEntries(CLASSES.map((c, k) => { let n = 0; for (let t = 0; t < farIdx.length; t += 3) if (fcls[farIdx[t]] & (1 << k)) n++; return [c, n]; })),
  uvOffset: uvOff, idxOffset: idxOff, posOffset: posOff, nrmOffset: nrmOff, clsOffset: clsOff, min: lo, size, walkBake: 'bake-infantry.mjs (Dec 2026)' };
writeFileSync(OUT + 'infantry.far.bin', Buffer.from(out)); writeFileSync(OUT + 'infantry.far.json', JSON.stringify(meta, null, 1) + '\n');
await sharp(base, { raw: { width: AW, height: AH, channels: 3 } }).resize(512, 256, { kernel: 'lanczos3' }).webp({ quality: 82 }).toFile(OUT + 'infantry.far.webp');
// boundary-edge share of the far mesh: a closed body shell stays low (the old crowd bakes were ~45 %)
const ec = new Map(); for (let t = 0; t < farIdx.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = farIdx[t + a], B = farIdx[t + b], k = A < B ? A + ',' + B : B + ',' + A; ec.set(k, (ec.get(k) || 0) + 1); }
console.log('far', { verts: FV, tris: farIdx.length / 3, boundary: +([...ec.values()].filter(v => v === 1).length / ec.size).toFixed(3), bin: total, webp: statSync(OUT + 'infantry.far.webp').size });
if (process.env.PREVIEW) writeFileSync(process.env.PREVIEW, await sharp(base, { raw: { width: AW, height: AH, channels: 3 } }).png().toBuffer());

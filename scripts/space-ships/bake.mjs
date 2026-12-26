// Bake the Space War ship pack: node bake.mjs OUTDIR
// Run from a folder whose node_modules has @gltf-transform/core+extensions+functions 4.x, meshoptimizer and sharp. S/U below are
// the local download folders (Quaternius glTF + colour PNGs from the GitHub mirror; Derrik's three Sketchfab archives).
// Hangar thumbnails: render the CB1 gltf + talon..vanguard at 256 px, yaw 2.3, pitch .42, transparent, downscale to a
// 7x128 px WebP strip (hull-thumbs.webp).
// Sources: Quaternius Ultimate Spaceships (CC0, github.com/yolanother/QuaterniusUltimateSpaceships @ c005a95c) +
// three CC-BY-4.0 Sketchfab models supplied by Derrik (yanix "space ship", wildcake "space ship", yacinebel "Space Ship").
// Output: ships.glb (desktop) + ships-lo.glb (phone) + thumbs (by thumbs.mjs). One mesh per ship id, one primitive each,
// nose toward -Z, centred, length = spec.len, KHR_mesh_quantization + meshopt vertex/index reorder (no runtime decoder: the City CSP has no 'wasm-unsafe-eval', so
// EXT_meshopt_compression would need a CSP change), WebP textures (EXT_texture_webp). Fly gzips .glb on the wire.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplifyPrimitive, reorder, quantize, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const OUT = process.argv[2] || '/workspace/work/shipmodels/out'; mkdirSync(OUT, { recursive: true });
const S = '/workspace/work/shipmodels/src/', U = '/workspace/work/shipmodels/user/';
const Q = (id, name, variant, len, yaw = Math.PI) => ({ id, src: S + name + '.gltf', tex: S + `tex_${name}_${variant}.png`, len, yaw, q: true, credit: `Quaternius ${name} (${variant})` });
export const SPECS = [
  // player / ally hulls
  { id: 'talon', src: U + 'space_ship3/scene.gltf', len: 15, yaw: Math.PI, hero: true, drop: ['blinn1'], metal: .35, rough: .5, credit: 'wildcake "space ship" (CC-BY-4.0)' },
  { id: 'raptor', src: U + 'space_ship2/scene.gltf', len: 16, yaw: -Math.PI / 2, hero: true, metal: .25, rough: .55, credit: 'yanix "space ship" (CC-BY-4.0)' },
  Q('prospector', 'Imperial', 'Green', 26),
  Q('warden', 'Insurgent', 'Blue', 27),
  // ring ship: 4 source materials packed into one atlas (hull texture on top 7/8, flat patches for the rest), engine plumes dropped
  { id: 'mender', src: U + 'space_ship3_0/scene.gltf', len: 20, yaw: 0, hero: true, metal: .3, rough: .5, credit: 'yacinebel "Space Ship" (CC-BY-4.0)',
    dropNodes: ['Circle.001_Material.009_0', 'Circle.005_Material.009_0'],
    atlas: { main: 'Material.007', bright: 1.6, glowRed: true, patches: [
      { mat: 'Material.002', rgb: [14, 14, 18] }, { mat: 'Material.011', rgb: [70, 82, 132] }, { mat: 'Material.009', rgb: [40, 160, 250], em: [70, 180, 255] }] } },
  Q('vanguard', 'Pancake', 'Green', 30),
  // Dec 26 2026 hangar pass: two more player hulls from the same CC0 pack (silhouettes no pirate uses)
  { ...Q('striker', 'Striker', 'Blue', 18), trisK: .55 },   // keep the pack inside the size/tris budgets (space-ship-models.test.mjs)
  { ...Q('zenith', 'Zenith', 'Blue', 34), trisK: .55 },
  // pirates: one silhouette per enemy type, faction colour variant
  Q('cor-skiff', 'Bob', 'Red', 13),
  Q('cor-brute', 'Spitfire', 'Red', 20),
  Q('rai-dart', 'Dispatcher', 'Purple', 15),
  Q('rai-hex', 'Omen', 'Purple', 16),
  Q('syn-lancer', 'Challenger', 'Orange', 16),
  Q('syn-dread', 'Executioner', 'Orange', 30),
];
const TIER = {
  hi: { heroTris: 3000, tris: 2500, qTex: 512, heroTex: 1024, emTex: 512, nrmTex: 512 },
  lo: { heroTris: 1200, tris: 900, qTex: 256, heroTex: 512, emTex: 256, nrmTex: 0 },
};
const mat4mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

async function extract(spec) {
  const doc = await io.read(spec.src), root = doc.getRoot();
  const P = [], N = [], T = [], I = []; let texSrc = {};
  const walk = (node, parent) => {
    const m = mat4mul(parent, node.getMatrix());
    const mesh = spec.dropNodes?.includes(node.getName()) ? null : node.getMesh();
    if (mesh) for (const prim of mesh.listPrimitives()) {
      const mt = prim.getMaterial(); if (spec.drop?.includes(mt?.getName())) continue;
      const A = spec.atlas, pi = A ? A.patches.findIndex(x => x.mat === mt?.getName()) : -1;
      if (A && mt?.getName() === A.main) texSrc = { base: mt.getBaseColorTexture() };
      else if (A) { /* patch material: flat colour */ }
      else if (mt?.getBaseColorTexture()) texSrc = { base: mt.getBaseColorTexture(), em: mt.getEmissiveTexture(), nrm: mt.getNormalTexture(), emF: mt.getEmissiveFactor() };
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
      const base = P.length / 3, e = [0, 0, 0];
      // normal matrix (upper 3x3 inverse-transpose; meshes here have uniform scale, so normalise after the 3x3)
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, e); P.push(m[0] * e[0] + m[4] * e[1] + m[8] * e[2] + m[12], m[1] * e[0] + m[5] * e[1] + m[9] * e[2] + m[13], m[2] * e[0] + m[6] * e[1] + m[10] * e[2] + m[14]);
        nor.getElement(i, e); let x = m[0] * e[0] + m[4] * e[1] + m[8] * e[2], y = m[1] * e[0] + m[5] * e[1] + m[9] * e[2], z = m[2] * e[0] + m[6] * e[1] + m[10] * e[2]; const l = Math.hypot(x, y, z) || 1; N.push(x / l, y / l, z / l);
        uv.getElement(i, e);
        if (spec.atlas) { if (pi >= 0) T.push((pi + .5) / spec.atlas.patches.length, 15 / 16); else T.push(e[0], e[1] * 7 / 8); }
        else T.push(e[0], e[1]);
      }
      const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
      const ia = idx ? idx.getArray() : Array.from({ length: pos.getCount() }, (_, i) => i);
      for (let i = 0; i < ia.length; i += 3) det < 0 ? I.push(base + ia[i], base + ia[i + 2], base + ia[i + 1]) : I.push(base + ia[i], base + ia[i + 1], base + ia[i + 2]);
    }
    for (const c of node.listChildren()) walk(c, m);
  };
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const n of root.getDefaultScene().listChildren()) walk(n, ID);
  // yaw so the nose faces -Z, centre on the bbox, scale to length
  const c = Math.cos(spec.yaw), s = Math.sin(spec.yaw);
  for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; P[i] = x * c + z * s; P[i + 2] = -x * s + z * c; const nx = N[i], nz = N[i + 2]; N[i] = nx * c + nz * s; N[i + 2] = -nx * s + nz * c; }
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) { mn[i % 3] = Math.min(mn[i % 3], P[i]); mx[i % 3] = Math.max(mx[i % 3], P[i]); }
  const k = spec.len / (mx[2] - mn[2]), ctr = mn.map((v, i) => (v + mx[i]) / 2);
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - ctr[i % 3]) * k;
  const img = async t => t ? t.getImage() : null;
  return { P, N, T, I, base: spec.q ? null : await img(texSrc.base), em: await img(texSrc.em), nrm: await img(texSrc.nrm), emF: texSrc.emF };
}

async function webp(buf, size, q = 80) { return sharp(buf, { limitInputPixels: false }).resize(size, size, { kernel: 'lanczos3' }).webp({ quality: q, effort: 6 }).toBuffer(); }

async function build(tier, data) {
  const T = TIER[tier], doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('ships');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const report = {};
  for (const spec of SPECS) {
    const d = data[spec.id];
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(d.P)).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(d.N)).setBuffer(buf))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(d.T)).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(d.I)).setBuffer(buf));
    const mat = doc.createMaterial(spec.id).setRoughnessFactor(spec.rough ?? .62).setMetallicFactor(spec.metal ?? .15);
    const tex = (name, b) => doc.createTexture(name).setImage(b).setMimeType('image/webp').setURI(name + '.webp');
    if (spec.q) mat.setBaseColorTexture(tex(spec.id, await webp(await sharp(spec.tex).toBuffer(), T.qTex)));
    else if (spec.atlas) {
      const A = spec.atlas, Wd = T.heroTex, top = Wd * 7 / 8, cw = Wd / A.patches.length;
      let main = await sharp(d.base, { limitInputPixels: false }).resize(Wd, top, { fit: 'fill', kernel: 'lanczos3' }).modulate({ brightness: A.bright || 1 }).removeAlpha().raw().toBuffer();
      const base = Buffer.alloc(Wd * Wd * 3), em = Buffer.alloc(Wd * Wd * 3);
      main.copy(base, 0);
      if (A.glowRed) for (let i = 0; i < Wd * top; i++) { const r = main[i * 3], g = main[i * 3 + 1], b = main[i * 3 + 2]; if (r > 150 && g < 90 && b < 90) { em[i * 3] = Math.min(255, r * .9); em[i * 3 + 1] = g * .4; em[i * 3 + 2] = b * .4; } }
      A.patches.forEach((pt, k) => { for (let y = top; y < Wd; y++) for (let x = Math.floor(k * cw); x < Math.floor((k + 1) * cw); x++) { const o = (y * Wd + x) * 3; base.set(pt.rgb, o); if (pt.em) em.set(pt.em, o); } });
      const enc = (buf, size, q = 82) => sharp(buf, { raw: { width: Wd, height: Wd, channels: 3 } }).resize(size, size).webp({ quality: q, effort: 6 }).toBuffer();
      mat.setBaseColorTexture(tex(spec.id, await enc(base, T.heroTex)));
      mat.setEmissiveTexture(tex(spec.id + '-em', await enc(em, T.emTex))).setEmissiveFactor([1, 1, 1]);
      if (T.nrmTex) mat.setNormalTexture(tex(spec.id + '-n', await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 128, g: 128, b: 255 } } }).webp({ lossless: true }).toBuffer()));
    }
    else {
      mat.setBaseColorTexture(tex(spec.id, await webp(d.base, T.heroTex)));
      if (d.em) mat.setEmissiveTexture(tex(spec.id + '-em', await webp(d.em, T.emTex))).setEmissiveFactor([1, 1, 1]);
      if (d.nrm && T.nrmTex) mat.setNormalTexture(tex(spec.id + '-n', await webp(d.nrm, T.nrmTex, 90)));
    }
    prim.setMaterial(mat);
    const mesh = doc.createMesh(spec.id).addPrimitive(prim);
    scene.addChild(doc.createNode(spec.id).setMesh(mesh));
  }
  await doc.transform(weld());
  await MeshoptSimplifier.ready;
  for (const spec of SPECS) {
    const prim = doc.getRoot().listMeshes().find(m => m.getName() === spec.id).listPrimitives()[0];
    const budget = Math.round((spec.hero ? T.heroTris : T.tris) * (spec.trisK || 1)); let tris = prim.getIndices().getCount() / 3;
    if (tris > budget) {
      simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: budget / tris, error: .02, lockBorder: false });
      tris = prim.getIndices().getCount() / 3;
      if (tris > budget * 1.1) { simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: budget / tris, error: .06, lockBorder: false }); tris = prim.getIndices().getCount() / 3; }
    }
    report[spec.id] = { tris, verts: prim.getAttribute('POSITION').getCount() };
  }
  await doc.transform(prune({ keepLeaves: true, keepSolidTextures: true }), dedup(), reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  const file = `${OUT}/${tier === 'hi' ? 'ships.glb' : 'ships-lo.glb'}`;
  await io.write(file, doc);
  return { file, bytes: statSync(file).size, report };
}

const data = {};
for (const spec of SPECS) data[spec.id] = await extract(spec);
const res = { hi: await build('hi', data), lo: await build('lo', data) };
writeFileSync(OUT + '/bake-report.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));

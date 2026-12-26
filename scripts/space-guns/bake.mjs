// Bake the on-foot guns: node bake.mjs OUT_DIR [ids]   (run with /workspace/work/ship/gt/node_modules on the path)
// Sources: Derrik's CC-BY-4.0 Sketchfab guns (/workspace/work/guns; credits in client/assets/guns/SOURCES.md + city-credits.html #guns).
// Output per gun id: <id>.glb (desktop) + <id>-lo.glb (phones) when the desktop file carries a texture: one mesh / one primitive,
// barrel along −Z, up +Y, GRIP at the origin, real length in metres, KHR_mesh_quantization, WebP ≤ 1024 (≤ 512 lo), no Draco/meshopt.
// Multi-material sources are packed into one atlas (each material's UVs fit a unit square, so a grid of cells works; untextured
// materials become a flat cell). Spec-gloss sources use their diffuse. Skins/animations are dropped (bind pose).
// Writes <OUT>/guns.json: per id { len, tris, muzzle:[x,y,z] } (muzzle relative to the grip, metres).
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, quantize, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const G = '/workspace/work/guns/', PACK = G + 'low_poly_sci-fi_guns-a72ee299e245';
const OUT = process.argv[2] || 'client/assets/guns'; mkdirSync(OUT, { recursive: true });
// rot: Euler (deg) applied after the source transforms so the barrel points −Z and the top is +Y. grip: fraction along the
// length from the muzzle (0) to the butt (1) where the hand sits; muzzleY: fraction of the height (0 bottom..1 top) of the bore.
export const SPECS = [
  { id: 'plasma-pistol', src: PACK, nodes: ['SciFi_gun_smg.004', 'SciFi_gun_smg.005', 'SciFi_gun_smg.006', 'SciFi_gun_smg.007'], len: .30, rot: [0, 180, 0], grip: .62, muzzleY: .72, tint: [0.9, 1.0, 1.15] },
  { id: 'scatter-shotgun', src: PACK, nodes: ['SciFi_gun_carbine.002'], len: .78, rot: [0, 180, 0], grip: .55, muzzleY: .7 },
  { id: 'vorr-lancer', src: PACK, nodes: ['SciFi_gun_lmg.009', 'Cylinder.005'], len: .92, rot: [0, 180, 0], grip: .55, muzzleY: .6, tint: [0.55, 1.15, 0.45] },
  { id: 'vorr-spitter', src: PACK, nodes: ['SciFi_gun.010', 'SciFi_gun_mag.003'], len: .85, rot: [0, 180, 0], grip: .55, muzzleY: .7, tint: [0.6, 1.1, 0.5] },
  { id: 'sg553', src: G + 'sg553_assault_rifle-6703589fc658', len: .86, rot: [0, 180, 0], grip: .5, muzzleY: .68, tex: 1024 },
  { id: 'heavy-lmg', src: G + 'heavy_assault_rifle-360eb41226c5', len: 1.05, rot: [0, 180, 0], grip: .5, muzzleY: .66, tex: 1024 },
  { id: 'marksman', src: G + 'sci_fi_gun_low_poly-97e88b8a7f3f', len: 1.0, rot: [0, 90, 0], grip: .55, muzzleY: .66, tex: 1024, hiTris: 7000, loTris: 3500 },
  { id: 'bullpup', src: G + 'bullpup_assault_rifle-75344dc71b15', len: .76, rot: [0, 180, 0], grip: .42, muzzleY: .68, tex: 1024, hiTris: 7800, loTris: 3500 },
];
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const xf = (m, x, y, z, w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
function rotM([ax, ay, az]) { const r = d => d * Math.PI / 180, [cx, sx, cy, sy, cz, sz] = [Math.cos(r(ax)), Math.sin(r(ax)), Math.cos(r(ay)), Math.sin(r(ay)), Math.cos(r(az)), Math.sin(r(az))];
  const X = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1], Y = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1], Z = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; return mul(Z, mul(Y, X)); }

async function bakeOne(spec, tier) {
  const doc = await io.read(path.join(spec.src, 'scene.gltf')), root = doc.getRoot();
  const P = [], N = [], UV = [], I = [], slots = [];   // slot per vertex: index into mats
  const mats = [], matIx = new Map();
  const want = spec.nodes ? new Set(spec.nodes) : null;
  const walk = (node, parent, on) => {
    const m = mul(parent, node.getMatrix()), mesh = node.getMesh(); on = on || !want || want.has(node.getName());
    if (mesh && on) for (const prim of mesh.listPrimitives()) {
      const mt = prim.getMaterial(); if (!matIx.has(mt)) { matIx.set(mt, mats.length); mats.push({ mt, umin: [9, 9], umax: [-9, -9] }); } const k = matIx.get(mt), M = mats[k];
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices(), base = P.length / 3, v = [0, 0, 0], n = [0, 1, 0], t = [0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v); P.push(...xf(m, ...v));
        if (nor) nor.getElement(i, n); const w = xf(m, ...n, 0), l = Math.hypot(...w) || 1; N.push(w[0] / l, w[1] / l, w[2] / l);
        if (uv) uv.getElement(i, t); else t[0] = t[1] = .5; UV.push(t[0], t[1]); slots.push(k);
        for (let q = 0; q < 2; q++) { M.umin[q] = Math.min(M.umin[q], t[q]); M.umax[q] = Math.max(M.umax[q], t[q]); }
      }
      if (idx) for (let i = 0; i < idx.getCount(); i++) I.push(base + idx.getScalar(i)); else for (let i = 0; i < pos.getCount(); i++) I.push(base + i);
    }
    for (const ch of node.listChildren()) walk(ch, m, on);
  };
  for (const s of root.listScenes()) for (const n of s.listChildren()) walk(n, I4, false);
  if (!P.length) throw new Error(spec.id + ': no geometry (node names?)');
  // orient (spec.rot), then the barrel = the longest horizontal axis; measure, scale to spec.len
  const R = rotM(spec.rot); for (let i = 0; i < P.length; i += 3) { const a = xf(R, P[i], P[i + 1], P[i + 2]), b = xf(R, N[i], N[i + 1], N[i + 2], 0); P.splice(i, 3, ...a); N.splice(i, 3, ...b); }
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
  const s = spec.len / (mx[2] - mn[2]);
  // grip origin: x centre, z = muzzle end (min z) + grip·len, y = bottom of the receiver at that z (lowest vertex within ±6 % of len)
  const zg = mn[2] + spec.grip * (mx[2] - mn[2]), band = .06 * (mx[2] - mn[2]); let yg = 1e9;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 2] - zg) < band) yg = Math.min(yg, P[i + 1]);
  const ymid = mn[1] + .5 * (mx[1] - mn[1]), O = [(mn[0] + mx[0]) / 2, (yg + ymid) / 2, zg];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) P[i + k] = (P[i + k] - O[k]) * s;
  const muzzle = [0, (mn[1] + spec.muzzleY * (mx[1] - mn[1]) - O[1]) * s, (mn[2] - O[2]) * s].map(v => +v.toFixed(4));
  // simplify (edge collapse, sloppy fallback)
  let IX = I; const cap = tier === 'lo' ? spec.loTris : spec.hiTris;
  if (cap && I.length / 3 > cap) { await MeshoptSimplifier.ready; let [ix] = MeshoptSimplifier.simplify(new Uint32Array(I), new Float32Array(P), 3, cap * 3, .02, []); if (ix.length / 3 > cap * 1.15) [ix] = MeshoptSimplifier.simplifySloppy(new Uint32Array(I), new Float32Array(P), 3, null, cap * 3, .02); IX = Array.from(ix); }
  // texture: single textured material keeps its map; otherwise an atlas grid (UV range per material fits a unit square)
  const texOf = M => { const sg = M.mt?.getExtension('KHR_materials_pbrSpecularGlossiness'); return sg ? sg.getDiffuseTexture() : M.mt?.getBaseColorTexture(); };
  const colOf = M => { const sg = M.mt?.getExtension('KHR_materials_pbrSpecularGlossiness'); return (sg ? sg.getDiffuseFactor() : M.mt?.getBaseColorFactor()) || [1, 1, 1, 1]; };
  const size = tier === 'hi' ? (spec.tex || 512) : 512; let png, UV2 = UV;
  if (mats.length === 1 && texOf(mats[0])) png = await sharp(Buffer.from(texOf(mats[0]).getImage())).resize(size, size, { fit: 'fill' }).toBuffer();
  else {
    const g = Math.ceil(Math.sqrt(mats.length)), cell = Math.max(64, Math.floor(size / g)), W = cell * g, comps = [];
    for (let k = 0; k < mats.length; k++) {
      const M = mats[k], t = texOf(M), f = colOf(M), x = (k % g) * cell, y = Math.floor(k / g) * cell;
      const img = t ? await sharp(Buffer.from(t.getImage())).resize(cell, cell, { fit: 'fill' }).removeAlpha().linear(f.slice(0, 3), [0, 0, 0]).toBuffer()
        : await sharp({ create: { width: cell, height: cell, channels: 3, background: { r: Math.round(255 * Math.pow(f[0], 1 / 2.2)), g: Math.round(255 * Math.pow(f[1], 1 / 2.2)), b: Math.round(255 * Math.pow(f[2], 1 / 2.2)) } } }).png().toBuffer();
      comps.push({ input: img, left: x, top: y });
    }
    png = await sharp({ create: { width: W, height: W, channels: 3, background: '#808080' } }).composite(comps).png().toBuffer();
    const pad = 2 / cell; UV2 = UV.slice();
    for (let v = 0; v < slots.length; v++) { const k = slots[v], M = mats[k], x = k % g, y = Math.floor(k / g);
      for (let q = 0; q < 2; q++) { const o = Math.floor(M.umin[q] + 1e-6), u = Math.min(1 - pad, Math.max(pad, UV[v * 2 + q] - o)); UV2[v * 2 + q] = ((q ? y : x) + u) / g; } }
  }
  if (spec.tint) png = await sharp(png).linear(spec.tint, [0, 0, 0]).toBuffer();
  const out = new Document(), buf = out.createBuffer(), acc = (arr, type, T = Float32Array) => out.createAccessor().setType(type).setArray(new T(arr)).setBuffer(buf);
  const tex = out.createTexture(spec.id).setMimeType('image/webp').setImage(new Uint8Array(await sharp(png).webp({ quality: tier === 'hi' ? 82 : 74 }).toBuffer()));
  const mat = out.createMaterial(spec.id).setBaseColorTexture(tex).setMetallicFactor(.45).setRoughnessFactor(.5);
  const em = mats.length === 1 && mats[0].mt?.getEmissiveTexture();
  if (em) mat.setEmissiveTexture(out.createTexture(spec.id + '-e').setMimeType('image/webp').setImage(new Uint8Array(await sharp(Buffer.from(em.getImage())).resize(size / 2, size / 2, { fit: 'fill' }).webp({ quality: 70 }).toBuffer()))).setEmissiveFactor([1, 1, 1]);
  const prim = out.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setAttribute('TEXCOORD_0', acc(UV2, 'VEC2')).setIndices(acc(IX, 'SCALAR', Uint32Array)).setMaterial(mat);
  out.createScene().addChild(out.createNode(spec.id).setMesh(out.createMesh(spec.id).addPrimitive(prim)));
  out.createExtension(EXTTextureWebP).setRequired(true);
  await out.transform(prune(), dedup(), weld({ tolerance: 1e-5 }));
  await MeshoptSimplifier.ready;
  await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), prune());
  const file = path.join(OUT, spec.id + (tier === 'lo' ? '-lo' : '') + '.glb'); await io.write(file, out);
  return { id: spec.id, tier, bytes: statSync(file).size, tris: out.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3, muzzle, len: spec.len };
}
const only = process.argv[3] ? process.argv[3].split(',') : null, res = [];
for (const spec of SPECS) if (!only || only.includes(spec.id)) for (const tier of ['hi', 'lo']) res.push(await bakeOne(spec, tier));
const meta = {}; for (const r of res) if (r.tier === 'hi') meta[r.id] = { len: r.len, tris: r.tris, muzzle: r.muzzle };
writeFileSync(path.join(OUT, 'guns.json'), JSON.stringify(meta, null, 1) + '\n');
console.log(JSON.stringify(res));

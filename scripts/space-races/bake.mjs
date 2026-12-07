// Bake the NPC race ships (Vorr aliens + Lattice machines): node bake.mjs SRC_DIR OUT_DIR
// Run from a folder whose node_modules has @gltf-transform/core+extensions+functions 4.x, meshoptimizer and sharp
// (Hark workspace: /workspace/work/ship/gt/node_modules). Sources: five CC-BY-4.0 Sketchfab models Derrik supplied
// (credits in client/assets/space/races/SOURCES.md + city-credits.html #space-races).
// Output per ship id: <id>.glb (desktop) + <id>-lo.glb (phones/low tier): one mesh, one primitive, nose -Z, centred,
// length = spec.len, KHR_mesh_quantization + meshopt reorder (no runtime decoder: the City CSP has no 'wasm-unsafe-eval').
// Single-material textured models keep base (+ emissive) as WebP (≤ 1024 hi / 512 lo, emissive ≤ 512 / 256), normal/MR/AO dropped.
// Multi-material models are baked to vertex colours (texture sampled at each vertex × baseColorFactor), so every ship is
// one draw per instanced batch and at most 2 material signatures exist (map[+emissive] / vertexColors).
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { simplify, weld, reorder, quantize, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const SRC = process.argv[2] || '/workspace/work/alienships', OUT = process.argv[3] || '/workspace/work/spacedeep/races-out'; mkdirSync(OUT, { recursive: true });
const FR = '/workspace/work/freighters';
export const SPECS = [
  { id: 'vorr-stinger', dir: 'alien_ship_low_poly-07f1c5cacce0', len: 14, yaw: 0, tint: [0.55, 1.0, 0.45] },
  { id: 'vorr-reaver', dir: 'ship_of_the_aliens-3d9cf1815640', len: 24, yaw: 0 },
  { id: 'vorr-hive', dir: 'alien_ship3-4c4461a570a6', len: 120, yaw: 0, tex: 1024, loTris: 6000 },
  { id: 'lattice-drone', dir: 'space_ship_for_games-a70d960cf285', len: 12, yaw: 0 },
  { id: 'lattice-sentinel', dir: 'alien_ship-519a173aa3f4', len: 30, yaw: 0, tex: 1024 },
  // (the 238k-tri "Low Poly Spaceship Rocket" scan was tried as a placeholder hauler; at 8k tris it turned lumpy with holes: dropped)
  // Lattice capital ship / AI base defender ("Spaceship" by SS.Soup); its 28-tri orange 'phong2' accent is dropped
  { id: 'lattice-capital', dir: 'Aispaceship-ff2be505e745', len: 110, yaw: 0, tex: 1024, dropMats: ['phong2'], loTris: 5000 },
  // convoy freighters (Derrik's six CC-BY-4.0 freighters, /workspace/work/freighters): one per owner so each convoy reads distinct
  { id: 'frt-bulk', src: FR, dir: 'carguero_medio_bulkfreighter_freighter_bulk-d81bf9633692', len: 46, yaw: 0, faceColor: true },
  { id: 'frt-felipe', src: FR, dir: 'freighter_-_spaceship-8f0fbf529a5a', len: 50, yaw: 0, tex: 512, noLo: true },
  { id: 'frt-old', src: FR, dir: 'old_freighter-94281abdf930', len: 54, yaw: Math.PI, faceColor: true },
  { id: 'frt-star', src: FR, dir: 'star_freighter-deabd0c62e89', len: 66, yaw: 0, faceColor: true, loTris: 2600 },
  { id: 'frt-rigger', src: FR, dir: 'g9_rigger_freighter-249758fd7593', len: 60, yaw: Math.PI, simp: 'normal', hiTris: 8000, loTris: 3200 },
  { id: 'frt-flatbed', src: FR, dir: 'flatbed_freighter-34e3e42e5489', len: 72, yaw: 0, simp: 'normal', hiTris: 9000, loTris: 3500 },
];
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const xf = (m, x, y, z, w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
async function pixels(tex) { if (!tex) return null; const { data, info } = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
function sample(px, u, v) { u = u - Math.floor(u); v = v - Math.floor(v); const x = Math.min(px.w - 1, Math.floor(u * px.w)), y = Math.min(px.h - 1, Math.floor(v * px.h)), i = (y * px.w + x) * 3; return [px.data[i] / 255, px.data[i + 1] / 255, px.data[i + 2] / 255]; }
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;   // sRGB texel → linear vertex colour

async function bakeOne(spec, tier) {
  const doc = await io.read(path.join(spec.src || SRC, spec.dir, 'scene.gltf')), root = doc.getRoot();
  const mats = root.listMaterials().filter(m => !spec.dropMats?.includes(m.getName())), single = mats.length === 1 && mats[0].getBaseColorTexture();
  const P = [], N = [], UV = [], C = [], I = [], VM = [], MT = [];   // VM: per-vertex source material slot (face colours)
  const pxCache = new Map(); const px = async t => { if (!t) return null; if (!pxCache.has(t)) pxCache.set(t, await pixels(t)); return pxCache.get(t); };
  const walk = async (node, parent) => {
    const m = mul(parent, node.getMatrix()), mesh = node.getMesh();
    if (mesh) for (const prim of mesh.listPrimitives()) {
      if (spec.dropMats?.includes(prim.getMaterial()?.getName())) continue;
      const mt = prim.getMaterial(), pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
      const sg = mt?.getExtension('KHR_materials_pbrSpecularGlossiness');   // spec-gloss sources: diffuse = base colour
      const base = P.length / 3, bf = sg ? sg.getDiffuseFactor() : (mt?.getBaseColorFactor() || [1, 1, 1, 1]), tex = single ? null : await px(sg ? sg.getDiffuseTexture() : mt?.getBaseColorTexture()), emt = single ? null : await px(mt?.getEmissiveTexture());
      const ef = mt?.getEmissiveFactor() || [0, 0, 0]; const v = [0, 0, 0], n = [0, 0, 0], t = [0, 0], vc = prim.getAttribute('COLOR_0'), cc = [1, 1, 1, 1];
      const slot = MT.push({ bf, tex, emt, ef }) - 1;
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v); P.push(...xf(m, ...v));
        if (nor) { nor.getElement(i, n); const w = xf(m, ...n, 0), l = Math.hypot(...w) || 1; N.push(w[0] / l, w[1] / l, w[2] / l); } else N.push(0, 1, 0);
        if (uv) { uv.getElement(i, t); UV.push(t[0], t[1]); } else UV.push(0, 0);
        VM.push(slot);
        if (!single) {
          let c = [bf[0], bf[1], bf[2]]; if (vc) { vc.getElement(i, cc); c = c.map((x, k) => x * cc[k]); } if (tex && uv) { const s = sample(tex, t[0], t[1]); c = c.map((x, k) => x * lin(s[k])); }
          if (emt && uv) { const s = sample(emt, t[0], t[1]); c = c.map((x, k) => Math.min(1, x + lin(s[k]) * (ef[k] || 1) * .8)); }
          if (spec.tint) c = c.map((x, k) => Math.min(1, x * spec.tint[k] * 2.2 + .04));
          C.push(...c);
        }
      }
      if (idx) for (let i = 0; i < idx.getCount(); i++) I.push(base + idx.getScalar(i)); else for (let i = 0; i < pos.getCount(); i++) I.push(base + i);
    }
    for (const ch of node.listChildren()) await walk(ch, m);
  };
  for (const scene of root.listScenes()) for (const n of scene.listChildren()) await walk(n, I4);
  // centre, nose -Z (yaw), length = spec.len along z
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  const cy = Math.cos(spec.yaw), sy = Math.sin(spec.yaw);
  for (let i = 0; i < P.length; i += 3) { const x = P[i] * cy + P[i + 2] * sy, z = -P[i] * sy + P[i + 2] * cy; P[i] = x; P[i + 2] = z; const nx = N[i] * cy + N[i + 2] * sy, nz = -N[i] * sy + N[i + 2] * cy; N[i] = nx; N[i + 2] = nz; for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); } }
  const L = Math.max(mx[0] - mn[0], mx[2] - mn[2]), s = spec.len / L, c = mn.map((v, k) => (v + mx[k]) / 2);
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) P[i + k] = (P[i + k] - c[k]) * s;
  // phones: sloppy simplify (the UV seams stop edge-collapse simplify on these scans; sloppy ignores topology)
  let IX = I;
  const cap = tier === 'lo' ? spec.loTris : spec.hiTris;
  if (cap && I.length / 3 > cap) {
    await MeshoptSimplifier.ready;
    if (spec.simp === 'normal') {   // edge-collapse first (keeps silhouettes on clean hard-surface models); sloppy only if it stalls above the cap
      const [ix] = MeshoptSimplifier.simplify(new Uint32Array(I), new Float32Array(P), 3, cap * 3, 0.05, []); IX = Array.from(ix);
      if (IX.length / 3 > cap * 1.15) { const [iy] = MeshoptSimplifier.simplifySloppy(new Uint32Array(IX), new Float32Array(P), 3, null, cap * 3, 0.03); IX = Array.from(iy); }
    } else { const [ix] = MeshoptSimplifier.simplifySloppy(new Uint32Array(I), new Float32Array(P), 3, null, cap * 3, 0.03); IX = Array.from(ix); }
  }
  // face colours: textured multi-material models with TILED uvs (no atlas possible) get one colour per triangle = the mean of
  // 7 texture samples across the triangle (reads as painted hull plates at convoy distance); vertices are un-welded per face
  if (spec.faceColor && !single) {
    const P2 = [], N2 = [], C2 = [], I2 = []; const bary = [[1 / 3, 1 / 3], [.8, .1], [.1, .8], [.1, .1], [.45, .45], [.45, .1], [.1, .45]];
    for (let f = 0; f < IX.length; f += 3) {
      const [a, b, d] = [IX[f], IX[f + 1], IX[f + 2]], M = MT[VM[a]]; let col = [0, 0, 0];
      for (const [u, w] of bary) {
        const tu = UV[a * 2] * u + UV[b * 2] * w + UV[d * 2] * (1 - u - w), tv = UV[a * 2 + 1] * u + UV[b * 2 + 1] * w + UV[d * 2 + 1] * (1 - u - w);
        let c = [M.bf[0], M.bf[1], M.bf[2]]; if (M.tex) { const sm = sample(M.tex, tu, tv); c = c.map((x, k) => x * lin(sm[k])); }
        if (M.emt) { const sm = sample(M.emt, tu, tv); c = c.map((x, k) => Math.min(1, x + lin(sm[k]) * (M.ef[k] || 1) * .8)); }
        if (spec.tint) c = c.map((x, k) => Math.min(1, x * spec.tint[k] * 2.2 + .04));
        col = col.map((x, k) => x + c[k] / bary.length);
      }
      for (const v of [a, b, d]) { I2.push(P2.length / 3); P2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); N2.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); C2.push(...col); }
    }
    P.length = 0; P.push(...P2); N.length = 0; N.push(...N2); C.length = 0; C.push(...C2); IX = I2;
  }
  // new document: one mesh, one primitive
  const out = new Document(), buf = out.createBuffer();
  const acc = (arr, type, T = Float32Array) => out.createAccessor().setType(type).setArray(new T(arr)).setBuffer(buf);
  const prim = out.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setIndices(acc(IX, 'SCALAR', Uint32Array));
  const mat = out.createMaterial(spec.id).setMetallicFactor(.35).setRoughnessFactor(.55);
  if (single) {
    prim.setAttribute('TEXCOORD_0', acc(UV, 'VEC2'));
    const src = mats[0], size = tier === 'hi' ? (spec.tex || 1024) : 512, esz = tier === 'hi' ? 512 : 256;
    const webp = async (tex, sz) => out.createTexture().setMimeType('image/webp').setImage(new Uint8Array(await sharp(Buffer.from(tex.getImage())).resize(sz, sz, { fit: 'inside' }).webp({ quality: tier === 'hi' ? 80 : 72 }).toBuffer()));
    mat.setBaseColorTexture(await webp(src.getBaseColorTexture(), size));
    if (src.getEmissiveTexture()) mat.setEmissiveTexture(await webp(src.getEmissiveTexture(), esz)).setEmissiveFactor([1, 1, 1]);
  } else prim.setAttribute('COLOR_0', acc(C, 'VEC3'));
  prim.setMaterial(mat);
  out.createScene().addChild(out.createNode(spec.id).setMesh(out.createMesh(spec.id).addPrimitive(prim)));
  out.createExtension(EXTTextureWebP).setRequired(true);
  await MeshoptSimplifier.ready;
  await out.transform(dedup(), weld({ tolerance: 1e-4 }));
  await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8 }), prune());
  const file = path.join(OUT, spec.id + (tier === 'lo' ? '-lo' : '') + '.glb');
  await io.write(file, out);
  const tris = out.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3;
  return { id: spec.id, tier, bytes: statSync(file).size, tris, textured: !!single };
}
const res = [];
const only = process.argv[4] ? process.argv[4].split(',') : null; for (const spec of SPECS) if (!only || only.includes(spec.id)) for (const tier of ['hi', 'lo']) if (tier === 'hi' || ((spec.tex || spec.loTris) && !spec.noLo)) res.push(await bakeOne(spec, tier));
console.log(JSON.stringify(res, null, 1));

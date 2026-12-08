// Bake the Space sky dome: node scripts/space-sky/bake.mjs SRC_DIR OUT_DIR  (run with /workspace/work/ship/gt/node_modules on the path)
// Source: "Deep Space skybox" by Jungle Jim (CC-BY-4.0, credits in client/assets/space/sky/SOURCES.md + city-credits.html).
// The source texture is 8192x2048 (4:1, NOT a 2:1 equirect), so the source sphere mesh + its own UVs are kept.
// Output: sky-deep.glb (4096x1024 WebP, desktop) + sky-deep-lo.glb (2048x512 WebP, phones/low): one mesh, one primitive,
// node transforms baked, unit radius (runtime scales to SKY_R), triangles wound OUTWARD so the City's BackSide sky material
// (space-roam.mjs) shows the inside; float positions (559 verts), KHR_materials_unlit, no Draco/meshopt.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const SRC = process.argv[2] || '/workspace/work/skybox', OUT = process.argv[3] || 'client/assets/space/sky'; mkdirSync(OUT, { recursive: true });
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const xf = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const doc = await io.read(path.join(SRC, 'scene.gltf')), root = doc.getRoot();
let P = [], UV = [], I = [], img = null;
const walk = (node, parent) => {
  const m = mul(parent, node.getMatrix()), mesh = node.getMesh();
  if (mesh) for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices(), base = P.length / 3, v = [0, 0, 0], t = [0, 0];
    for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); P.push(...xf(m, ...v)); uv.getElement(i, t); UV.push(t[0], t[1]); }
    for (let i = 0; i < idx.getCount(); i++) I.push(base + idx.getScalar(i));
    img = prim.getMaterial().getBaseColorTexture() || prim.getMaterial().getEmissiveTexture();
  }
  for (const ch of node.listChildren()) walk(ch, m);
};
for (const s of root.listScenes()) for (const n of s.listChildren()) walk(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
// unit radius about the centre
let cx = 0, cy = 0, cz = 0; const n = P.length / 3; for (let i = 0; i < P.length; i += 3) { cx += P[i] / n; cy += P[i + 1] / n; cz += P[i + 2] / n; }
let R = 0; for (let i = 0; i < P.length; i += 3) R = Math.max(R, Math.hypot(P[i] - cx, P[i + 1] - cy, P[i + 2] - cz));
for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - cx) / R; P[i + 1] = (P[i + 1] - cy) / R; P[i + 2] = (P[i + 2] - cz) / R; }
// winding: outward (geometric normal · centroid > 0) for every triangle
let flipped = 0;
for (let f = 0; f < I.length; f += 3) {
  const [a, b, c] = [I[f], I[f + 1], I[f + 2]].map(k => P.slice(k * 3, k * 3 + 3));
  const e1 = a.map((x, k) => b[k] - x), e2 = a.map((x, k) => c[k] - x), nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const ce = a.map((x, k) => (x + b[k] + c[k]) / 3); if (nn[0] * ce[0] + nn[1] * ce[1] + nn[2] * ce[2] < 0) { [I[f + 1], I[f + 2]] = [I[f + 2], I[f + 1]]; flipped++; }
}
const src = Buffer.from(img.getImage()), res = [];
for (const [tier, w] of [['hi', 4096], ['lo', 2048]]) {
  const out = new Document(), buf = out.createBuffer(), acc = (arr, type, T = Float32Array) => out.createAccessor().setType(type).setArray(new T(arr)).setBuffer(buf);
  const tex = out.createTexture('deep-space').setMimeType('image/webp').setImage(new Uint8Array(await sharp(src).resize(w, w / 4).webp({ quality: tier === 'hi' ? 82 : 78 }).toBuffer()));
  const mat = out.createMaterial('space-sky').setBaseColorTexture(tex).setDoubleSided(false).setExtension('KHR_materials_unlit', out.createExtension(KHRMaterialsUnlit).createUnlit());
  const prim = out.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('TEXCOORD_0', acc(UV, 'VEC2')).setIndices(acc(I, 'SCALAR', Uint16Array)).setMaterial(mat);
  out.createScene().addChild(out.createNode('space-sky').setMesh(out.createMesh('space-sky').addPrimitive(prim)));
  out.createExtension(EXTTextureWebP).setRequired(true);
  const file = path.join(OUT, 'sky-deep' + (tier === 'lo' ? '-lo' : '') + '.glb'); await io.write(file, out);
  res.push({ tier, file, bytes: statSync(file).size, verts: n, tris: I.length / 3, flipped });
}
console.log(JSON.stringify(res));

// Shared helpers for the Burn Station bakes (run with node_modules that have @gltf-transform 4.x, meshoptimizer, sharp).
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, reorder, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
export const mat4mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
export const xform = (m, x, y, z, w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// Flatten every mesh primitive of a document into world-space triangle soups, grouped by a key(material) function.
export function extract(doc, keyOf = m => m?.getName() || 'none') {
  const out = new Map();
  const walk = (node, parent) => {
    const m = mat4mul(parent, node.getMatrix()), mesh = node.getMesh();
    if (mesh) for (const prim of mesh.listPrimitives()) {
      const key = keyOf(prim.getMaterial()); if (key == null) continue;
      let g = out.get(key); if (!g) out.set(key, g = { P: [], N: [], T: [], I: [], mat: prim.getMaterial() });
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
      const base = g.P.length / 3, e = [0, 0, 0];
      // normal matrix: inverse-transpose of the upper 3x3 (uniform-ish scales here, so normalise the transformed normal)
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, e); g.P.push(...xform(m, e[0], e[1], e[2]));
        if (nor) { nor.getElement(i, e); const n = xform(m, e[0], e[1], e[2], 0), l = Math.hypot(...n) || 1; g.N.push(n[0] / l, n[1] / l, n[2] / l); } else g.N.push(0, 1, 0);
        if (uv) { uv.getElement(i, e); g.T.push(e[0], e[1]); } else g.T.push(0, 0);
      }
      const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
      const ia = idx ? idx.getArray() : Array.from({ length: pos.getCount() }, (_, i) => i);
      for (let t = 0; t < ia.length; t += 3) det < 0 ? g.I.push(base + ia[t], base + ia[t + 2], base + ia[t + 1]) : g.I.push(base + ia[t], base + ia[t + 1], base + ia[t + 2]);
    }
    for (const c of node.listChildren()) walk(c, m);
  };
  for (const s of doc.getRoot().listScenes()) for (const n of s.listChildren()) walk(n, I4);
  return out;
}

export function weldSoup(g, q = 1e4, withNormal = false) {
  const key = new Map(), remap = [], P = [], N = [], T = [];
  for (let i = 0; i < g.P.length / 3; i++) {
    const k = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2], g.T[i * 2], g.T[i * 2 + 1], ...(withNormal ? [g.N[i * 3] * .01, g.N[i * 3 + 1] * .01, g.N[i * 3 + 2] * .01] : [])].map(x => Math.round(x * q)).join();
    let j = key.get(k); if (j === undefined) { j = P.length / 3; key.set(k, j); P.push(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]); N.push(g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]); T.push(g.T[i * 2], g.T[i * 2 + 1]); }
    remap.push(j);
  }
  return { ...g, P, N, T, I: g.I.map(v => remap[v]) };
}
export async function simplifySoup(g0, targetTris, { error = .05, sloppyFactor = 1.5, uvWeight = 4 } = {}) {
  await MeshoptSimplifier.ready;
  const g = weldSoup(g0);
  const P = new Float32Array(g.P), I = new Uint32Array(g.I), target = Math.min(I.length, targetTris * 3);
  if (target >= I.length) return { ...g, how: 'none' };
  // UV + normal aware simplify; 'Permissive' lets it collapse across the many UV-island seams of a Sketchfab bake
  // (plain simplify stalls at ~75 % there), simplifySloppy only as the last fallback
  const A = new Float32Array(g.P.length / 3 * 5); for (let i = 0; i < g.P.length / 3; i++) { A[i * 5] = g.N[i * 3]; A[i * 5 + 1] = g.N[i * 3 + 1]; A[i * 5 + 2] = g.N[i * 3 + 2]; A[i * 5 + 3] = g.T[i * 2]; A[i * 5 + 4] = g.T[i * 2 + 1]; }
  let [out] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 5, [.3, .3, .3, uvWeight, uvWeight], null, target, error, ['Permissive']);
  let how = 'simplify-permissive';
  if (out.length > target * sloppyFactor) { [out] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, target, error * 4); how = 'sloppy'; }
  return compact({ ...g, I: Array.from(out) }, how);
}
export function compact(g, how) {
  const map = new Map(), P = [], N = [], T = [], I = [];
  for (const v of g.I) { let k = map.get(v); if (k === undefined) { k = P.length / 3; map.set(v, k); P.push(g.P[v * 3], g.P[v * 3 + 1], g.P[v * 3 + 2]); N.push(g.N[v * 3], g.N[v * 3 + 1], g.N[v * 3 + 2]); T.push(g.T[v * 2], g.T[v * 2 + 1]); if (g.C) (g.Co || (g.Co = [])); } I.push(k); }
  return { ...g, P, N, T, I, how };
}

// Build a document with one mesh per soup: { name, P, N, T, I, material: {base, emissive, mr, color, emissiveFactor, metal, rough, alpha, blend, doubleSided} }
export async function writeDoc(file, soups, { quant = true } = {}) {
  const doc = new Document(); doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const scene = doc.createScene('station'), cache = new Map();
  const tex = (buf, name) => { if (!buf) return null; if (cache.has(buf)) return cache.get(buf); const t = doc.createTexture(name).setImage(buf).setMimeType('image/webp').setURI(name + '.webp'); cache.set(buf, t); return t; };
  for (const s of soups) {
    const f32 = (a) => new Float32Array(a);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(f32(s.P)))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(f32(s.N)))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(s.P.length / 3 > 65535 ? new Uint32Array(s.I) : new Uint16Array(s.I)));
    if (s.T) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(f32(s.T)));
    const M = s.material || {}, mat = doc.createMaterial(s.name).setRoughnessFactor(M.rough ?? .7).setMetallicFactor(M.metal ?? 0);
    if (M.color) mat.setBaseColorFactor(M.color);
    if (M.base) mat.setBaseColorTexture(tex(M.base, s.name + '-base'));
    if (M.emissive) mat.setEmissiveTexture(tex(M.emissive, s.name + '-em')).setEmissiveFactor(M.emissiveFactor || [1, 1, 1]);
    else if (M.emissiveFactor) mat.setEmissiveFactor(M.emissiveFactor);
    if (M.mr) mat.setMetallicRoughnessTexture(tex(M.mr, s.name + '-mr'));
    if (M.normal) mat.setNormalTexture(tex(M.normal, s.name + '-n'));
    if (M.blend) mat.setAlphaMode('BLEND'); if (M.doubleSided) mat.setDoubleSided(true);
    prim.setMaterial(mat);
    const mesh = doc.createMesh(s.name).addPrimitive(prim); scene.addChild(doc.createNode(s.name).setMesh(mesh));
  }
  doc.getRoot().listAccessors().forEach(a => a.setBuffer(doc.getRoot().listBuffers()[0]));
  await doc.transform(dedup(), prune(), reorder({ encoder: MeshoptEncoder, target: 'performance' }), ...(quant ? [quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 })] : []));
  await io.write(file, doc);
  return doc;
}

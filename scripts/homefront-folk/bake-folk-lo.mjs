// Far LOD for the folk bodies (Homefront yard survivors beyond ~15 m): same parts, names, skins and joints as
// client/undercroft/assets/models/folk/folk_{m,f}.glb, triangles cut with meshoptimizer, and NO textures or materials'
// images (the runtime reuses the full-detail parts' materials, so the far file is small and adds no texture memory).
// node scripts/homefront-folk/bake-folk-lo.mjs   (tools: @gltf-transform + meshoptimizer, e.g. NODE_PATH=/workspace/work/ship/gt/node_modules)
import { createRequire } from 'node:module';
const require = createRequire(process.env.GT_MODULES || '/workspace/work/ship/gt/node_modules/');
const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { weld, simplify, prune, dedup } = require('@gltf-transform/functions');
const { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');
const DIR = new URL('../../client/undercroft/assets/models/folk/', import.meta.url).pathname;
const RATIO = +(process.env.RATIO || .22), ERR = +(process.env.ERR || .012);
await MeshoptSimplifier.ready; await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const tris = doc => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
for (const sex of ['m', 'f']) {
  const doc = await io.read(DIR + 'folk_' + sex + '.glb'), t0 = tris(doc);
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: RATIO, error: ERR }));
  for (const t of doc.getRoot().listTextures()) t.dispose();
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true }), dedup());
  // no EXT_meshopt_compression: Homefront's CSP has no 'wasm-unsafe-eval', so the WASM decoder can't run there; the
  // server brotli-compresses .glb on the wire instead. No quantization either (the runtime swaps these geometries with
  // the full-detail ones in the same bind space).
  await io.write(DIR + 'folk_' + sex + '_lo.glb', doc);
  console.log(sex, t0, '->', tris(doc));
}

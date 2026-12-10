// node scripts/conquest-troops/bake.mjs  (NODE_PATH=/workspace/work/ship/gt/node_modules)
// Ground Conquest near-LOD troopers: the City's CC-BY citizen GLTFs (client/assets/citizens/<id>.gltf + .bin + .walk.bin,
// credits in city-credits.html) baked into one self-contained GLB each for the battle page:
//  - unused attributes dropped (army-officer carries 4 empty UV sets), prune + dedup,
//  - EXT_meshopt_compression + quantization, animation keys resampled (decoder: client/vendor/meshopt/meshopt_decoder.mjs, MIT),
//  - 512 px webp base colour (EXT_texture_webp, from <id>-tex-512/) + a 512 px webp NORMAL map derived from the albedo
//    (Sobel on luminance, gentle strength: the sources ship no normal maps) so the PBR lighting keeps cloth/strap detail,
//  - Walk + Idle clips kept (the page cross-fades them by speed).
// Output: client/assets/conquest/troops/<id>.glb
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { prune, dedup, quantize, resample, meshopt } from '@gltf-transform/functions';
import sharp from 'sharp';
import { mkdirSync, statSync, readFileSync } from 'node:fs';
const ROOT = new URL('../../client/assets/', import.meta.url).pathname, OUT = ROOT + 'conquest/troops/';
mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
async function normalFromAlbedo(buf) {
  const { data, info } = await sharp(buf).resize(512, 512).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, out = Buffer.alloc(W * H * 3), k = 2.2 / 255;
  const L = (x, y) => data[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = (L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1)) * k;
    const gy = (L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1)) * k;
    const nx = -gx, ny = -gy, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * W + x) * 3;
    out[i] = (nx / l * .5 + .5) * 255; out[i + 1] = (ny / l * .5 + .5) * 255; out[i + 2] = (nz / l * .5 + .5) * 255;
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82 }).toBuffer();
}
const report = [];
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['army-officer', 'patrol-officer']) {
  const src = ROOT + `citizens/${id}.gltf`, doc = await io.read(src), root = doc.getRoot();
  const before = statSync(src).size + root.listBuffers().reduce((n, b) => n + statSync(ROOT + 'citizens/' + b.getURI()).size, 0) + root.listTextures().reduce((n, t) => n + statSync(ROOT + 'citizens/' + t.getURI()).size, 0);
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) for (const s of p.listSemantics()) if (/^TEXCOORD_[1-9]$/.test(s)) p.setAttribute(s, null);
  // textures: 512 px base colour (the phone set) + derived normal map
  for (const mat of root.listMaterials()) {
    const bc = mat.getBaseColorTexture(); if (!bc) continue;
    const small = readFileSync(ROOT + 'citizens/' + bc.getURI().replace(/-tex\//, '-tex-512/'));
    const img = await sharp(small).resize(512, 512, { fit: 'fill' }).webp({ quality: 86 }).toBuffer();
    bc.setImage(img).setMimeType('image/webp').setURI(id + '_base.webp');
    const nm = doc.createTexture(id + '_normal').setImage(await normalFromAlbedo(small)).setMimeType('image/webp').setURI(id + '_normal.webp');
    mat.setNormalTexture(nm).setNormalScale(.65); mat.setRoughnessFactor(.78).setMetallicFactor(.05);
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const buf = root.listBuffers()[0]; for (const b of root.listBuffers().slice(1)) { for (const a of root.listAccessors()) if (a.getBuffer() === b) a.setBuffer(buf); b.dispose(); }
  await doc.transform(resample(), prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));   // meshopt (+ its quantization); decoder vendored in client/vendor/meshopt/
  const out = OUT + id + '.glb'; await io.write(out, doc);
  report.push({ id, before, after: statSync(out).size, clips: root.listAnimations().map(a => a.getName()) });
}
console.table(report);

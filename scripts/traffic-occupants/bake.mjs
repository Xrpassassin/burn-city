// Bake client/assets/traffic/occupants.bin + occupants.webp (+ occupants-512.webp): seated traffic drivers/passengers.
// node scripts/traffic-occupants/bake.mjs  (needs playwright + meshoptimizer + sharp; NODE_PATH with them)
// Serves client/ + this folder on a local port, runs bake.html in Chromium, simplifies each body with meshoptimizer
// (attribute-aware, UV seams kept), quantises and packs. Format (little endian):
//   'BCOC' u32 version=2, u32 nModels, then per model two LODs:
//   near: u32 verts, u32 indices, f32 hipY, f32 headY, int16 pos*3 (/4096 m), int8 normal*3 (+pad), uint16 uv*2, uint16 idx
//   far:  u32 verts, u32 indices, int16 pos*3, int8 normal*3, uint8 rgb*3 (+pad), uint16 idx (vertex colours from the
//         texture: no UVs, so the simplifier can cross the texture seams)
import http from 'node:http'; import { readFile, writeFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright'; import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
export const OCCUPANT_MODELS = process.env.MODELS ? process.env.MODELS.split(',') : ['casual-m-b', 'casual-w', 'exec-navy', 'blonde-black'];
const here = path.dirname(fileURLToPath(import.meta.url)), client = path.resolve(here, '../../client');
const TARGET = +process.env.TRIS || 1800, FAR = +process.env.FAR || 320;
const T = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.gltf': 'model/gltf+json', '.webp': 'image/webp' };
const srv = http.createServer(async (q, r) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); const f = u.startsWith('/bake/') ? path.join(here, u.slice(6)) : path.join(client, u);
  try { const b = await readFile(f); r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const port = srv.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); page.on('pageerror', e => console.error('page', e.message)); page.on('console', m => console.log('page:', m.text()));
await page.goto(`http://127.0.0.1:${port}/bake/bake.html?models=${encodeURIComponent(JSON.stringify(OCCUPANT_MODELS))}`);
await page.waitForFunction(() => window.result, null, { timeout: 120000 });
const res = await page.evaluate(() => window.result);
await browser.close(); srv.close();
await MeshoptSimplifier.ready;
const parts = [], report = [];
for (const m of res.models) {
  // compact to the kept triangles' vertices, welding copies that share position + uv (normal-only splits), so the
  // simplifier only has to respect real UV seams
  const used = new Map(), weld = new Map(), pos = [], nrm = [], uv = [];
  const idx = m.idx.map(i => {
    if (used.has(i)) return used.get(i);
    const key = [0, 1, 2].map(j => Math.round(m.pos[i * 3 + j] * 2e4)).join(',') + '|' + Math.round(m.uv[i * 2] * 2e4) + ',' + Math.round(m.uv[i * 2 + 1] * 2e4);
    let k = weld.get(key);
    if (k == null) { k = pos.length / 3; weld.set(key, k); pos.push(...m.pos.slice(i * 3, i * 3 + 3)); nrm.push(...m.nrm.slice(i * 3, i * 3 + 3)); uv.push(...m.uv.slice(i * 2, i * 2 + 2)); }
    used.set(i, k); return k;
  });
  used.clear(); for (let k = 0; k < pos.length / 3; k++) used.set(k, k);
  const P = new Float32Array(pos), I = new Uint32Array(idx);
  const attrs = new Float32Array(used.size * 5); for (let i = 0; i < used.size; i++) attrs.set([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2] * 4, uv[i * 2 + 1] * 4], i * 5);
  let [S] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, attrs, 5, [.3, .3, .3, 1, 1], null, TARGET * 3, 1, process.env.PERM ? ['Permissive'] : []);
  // a body with many UV islands stops above budget: fall back to the sloppy (grid) simplifier, which keeps the UVs
  if (process.env.SLOPPY && S.length > TARGET * 3 * 1.3) [S] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, TARGET * 3, 1);
  const keep = new Map(), out = { p: [], n: [], u: [], i: [] };
  for (const i of S) { if (!keep.has(i)) { keep.set(i, keep.size); out.p.push(...pos.slice(i * 3, i * 3 + 3)); out.n.push(...nrm.slice(i * 3, i * 3 + 3)); out.u.push(...uv.slice(i * 2, i * 2 + 2)); } out.i.push(keep.get(i)); }
  // far LOD: vertex colours sampled from the texture, simplified across UV seams (weld by position only)
  const fw = new Map(), fp = [], fn = [], fc = [], fi = [];
  for (const i of m.idx) {
    const key = [0, 1, 2].map(j => Math.round(m.pos[i * 3 + j] * 2e4)).join(',');
    let k = fw.get(key);
    if (k == null) { k = fp.length / 3; fw.set(key, k); fp.push(...m.pos.slice(i * 3, i * 3 + 3)); fn.push(...m.nrm.slice(i * 3, i * 3 + 3)); fc.push(...m.col.slice(i * 3, i * 3 + 3)); }
    fi.push(k);
  }
  const FA = new Float32Array(fp.length / 3 * 3); for (let i = 0; i < FA.length; i++) FA[i] = fc[i] / 255;
  let [FS] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(fi), new Float32Array(fp), 3, FA, 3, [.6, .6, .6], null, FAR * 3, 1, []);
  const fk = new Map(), far = { p: [], n: [], c: [], i: [] };
  for (const i of FS) { if (!fk.has(i)) { fk.set(i, fk.size); far.p.push(...fp.slice(i * 3, i * 3 + 3)); far.n.push(...fn.slice(i * 3, i * 3 + 3)); far.c.push(...fc.slice(i * 3, i * 3 + 3)); } far.i.push(fk.get(i)); }
  parts.push({ ...out, hipY: m.hip[1], headY: m.head[1], far });
  report.push({ id: m.id, sourceTris: m.trisIn, keptTris: m.idx.length / 3, tris: out.i.length / 3, verts: keep.size, farTris: parts.at(-1).far.i.length / 3, farVerts: parts.at(-1).far.p.length / 3, hipY: +m.hip[1].toFixed(3), kneeY: +m.knee[1].toFixed(3), headY: +m.head[1].toFixed(3), uvRange: m.uvRange.map(v => +v.toFixed(3)) });
}
let size = 12; for (const p of parts) size += 16 + p.p.length / 3 * (6 + 3 + 4) + p.i.length * 2 + 8 + p.far.p.length / 3 * 12 + p.far.i.length * 2 + 8;
const buf = Buffer.alloc(size + 64); let o = 0;
buf.write('BCOC', 0, 'ascii'); o = 4; buf.writeUInt32LE(2, o); o += 4; buf.writeUInt32LE(parts.length, o); o += 4;
for (const p of parts) {
  const n = p.p.length / 3; buf.writeUInt32LE(n, o); o += 4; buf.writeUInt32LE(p.i.length, o); o += 4; buf.writeFloatLE(p.hipY, o); o += 4; buf.writeFloatLE(p.headY, o); o += 4;
  for (const v of p.p) { buf.writeInt16LE(Math.round(v * 4096), o); o += 2; }
  for (const v of p.n) { buf.writeInt8(Math.max(-127, Math.min(127, Math.round(v * 127))), o); o += 1; }
  if (o % 2) o++;
  for (const v of p.u) { buf.writeUInt16LE(Math.round(Math.max(0, Math.min(1, v)) * 65535), o); o += 2; }
  for (const v of p.i) { buf.writeUInt16LE(v, o); o += 2; }
  const f = p.far; buf.writeUInt32LE(f.p.length / 3, o); o += 4; buf.writeUInt32LE(f.i.length, o); o += 4;
  for (const v of f.p) { buf.writeInt16LE(Math.round(v * 4096), o); o += 2; }
  for (const v of f.n) { buf.writeInt8(Math.max(-127, Math.min(127, Math.round(v * 127))), o); o += 1; }
  for (const v of f.c) { buf.writeUInt8(v, o); o += 1; }
  if (o % 2) o++;
  for (const v of f.i) { buf.writeUInt16LE(v, o); o += 2; }
}
const dir = path.join(client, 'assets/traffic');
await writeFile(path.join(dir, 'occupants.bin'), buf.subarray(0, o));
const png = Buffer.from(res.atlas.split(',')[1], 'base64');
await sharp(png).webp({ quality: 82 }).toFile(path.join(dir, 'occupants.webp'));
await sharp(png).resize(res.cols * 256, res.rows * 256).webp({ quality: 80 }).toFile(path.join(dir, 'occupants-512.webp'));
console.log(JSON.stringify({ bytes: o, cols: res.cols, rows: res.rows, report }, null, 1));

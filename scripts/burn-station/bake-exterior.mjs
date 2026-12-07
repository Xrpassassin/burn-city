// Burn Station exterior: "Space Station" by re1monsen (CC-BY-4.0, https://sketchfab.com/3d-models/space-station-0da4a24e7edd49159737675ffcc06228).
// node bake-exterior.mjs SRC_DIR OUT_DIR  ->  burn-station.glb (desktop) + burn-station-lo.glb (phone / low tier)
// 265k source verts -> ~48k / ~14k tris (meshopt simplify, simplifySloppy fallback), 4K PNGs -> 1K / 512 WebP, the 15.7 MB
// normal map is dropped (flat-ish hull reads fine at docking range), KHR_mesh_quantization, one primitive + one tiny red-light primitive.
import { readFileSync, statSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { io, extract, simplifySoup, writeDoc } from './bake-lib.mjs';
const [SRC = '/workspace/work/station/user/station', OUT = '/workspace/work/station/out'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const doc = await io.read(SRC + '/scene.gltf');
const soups = extract(doc);
const main = soups.get('Main'), red = soups.get('emitrED');
// recentre on the bounding-box centre of the hub ring and scale so the model is ~1 unit across its widest axis (runtime scales to metres)
const bb = (P) => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); } return { mn, mx }; };
const b = bb(main.P); console.log('bounds', b, 'tris', main.I.length / 3, 'red tris', red ? red.I.length / 3 : 0);
const cx = (b.mn[0] + b.mx[0]) / 2, cz = (b.mn[2] + b.mx[2]) / 2, top = b.mx[1], span = Math.max(b.mx[0] - b.mn[0], b.mx[2] - b.mn[2]);
const norm = g => { for (let i = 0; i < g.P.length; i += 3) { g.P[i] = (g.P[i] - cx) / span; g.P[i + 1] = (g.P[i + 1] - top) / span; g.P[i + 2] = (g.P[i + 2] - cz) / span; } };
norm(main); if (red) norm(red);
const T = SRC + '/textures/';
const webp = (f, size, opts = {}) => sharp(T + f).resize(size, size, { kernel: 'lanczos3' }).toColourspace(opts.grey ? 'b-w' : 'srgb').webp({ quality: opts.q ?? 82, effort: 6 }).toBuffer();
for (const [tier, tris, tex, mr] of [['hi', 48000, 1024, 512], ['lo', 14000, 512, 0]]) {
  const s = await simplifySoup(main, tris);
  const base = await sharp(T + 'Main_baseColor.png').resize(tex, tex, { kernel: 'lanczos3' }).toColourspace('srgb').webp({ quality: 82, effort: 6 }).toBuffer();
  const em = await webp('Main_emissive.png', tex, { q: 80 });
  const soupsOut = [{ name: 'hull', ...s, material: { base, emissive: em, mr: mr ? await webp('Main_metallicRoughness.png', mr, { q: 80 }) : null, metal: mr ? 1 : .2, rough: mr ? 1 : .6 } }];
  if (red) soupsOut.push({ name: 'beacons', ...red, T: null, material: { color: [1, .15, .1, 1], emissiveFactor: [1, .12, .06], rough: .4 } });
  const file = `${OUT}/burn-station${tier === 'lo' ? '-lo' : ''}.glb`;
  await writeDoc(file, soupsOut);
  console.log(tier, s.how, 'tris', s.I.length / 3, 'verts', s.P.length / 3, 'size', (statSync(file).size / 1024).toFixed(0) + ' KB', 'base', (base.length / 1024).toFixed(0), 'em', (em.length / 1024).toFixed(0));
}

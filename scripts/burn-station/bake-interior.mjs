// Burn Station interior: "Space Station" modular kit by LittleWhiteElk (CC-BY-4.0,
// https://sketchfab.com/3d-models/space-station-56b0fae709724f3cb97eb8f3b5b04efc) + a hangar deck built from the kit's own palette.
// node bake-interior.mjs KIT_DIR OUT_DIR -> burn-station-interior.glb and burn-station-nav.json
//
// The kit ships as ONE two-storey station that the artist exploded into four x-slices with 2-unit display gaps
// (x columns [-5.6,-4.5] [-2.35,-1.35] [0.65,2.65] [4.65,7.25]); every slice is shifted back (0, -2.15, -4.15, -6.15) so the
// pieces meet again exactly (floor/wall/doorway/window/corner strips, the octagon rooms, both lift shafts). Kit storeys are
// 1.54 units apart (the artist's elevator stack Bottom/Middle/Top spans both); the hangar deck sits two storeys below the
// ground deck and the south lift shaft is extended down to it with extra Middle pieces + the Bottom piece, so every lift
// door lines up on one shaft. Units are scaled by K (metres per kit unit) at the end.
// Draws at runtime: kit 1 (all opaque materials in one 1K atlas), glass 1, glow 1, door leaves 1 (instanced).
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { io, extract, writeDoc, weldSoup } from './bake-lib.mjs';
const [SRC = '/workspace/work/station/user/interior', OUT = '/workspace/work/station/out'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
export const K = 3.5, STOREY = 1.54;
const FLOOR = { 0: .05 - 2 * STOREY, 1: .05, 2: .05 + STOREY };        // walkable floor surface per level (kit units)
const SHIFT = [0, -2.15, -4.15, -6.15], column = x => x < -3.4 ? 0 : x < -.4 ? 1 : x < 3.6 ? 2 : 3;
const GLASS = new Set(['blinn5SG3', 'FullWindow_blinn2SG1', 'blinn2SG1']);
const TEX = { blinn1SG1: 'blinn1SG1', blinn5SG1: 'blinn5SG1', blinn5SG3: 'blinn5SG1', FullFloor_blinn1SG1: 'FullFloor_blinn1SG1', FullWall_blinn1SG1: 'FullFloor_blinn1SG1',
  blinn4SG1: 'blinn4SG1', FullDoorway_blinn1SG1: 'FullFloor_blinn1SG1', FullBed_blinn3SG1: 'FullBed_blinn3SG1', FullWindow_blinn1SG1: 'FullFloor_blinn1SG1',
  FullWindow_blinn2SG1: 'FullFloor_blinn1SG1', RoomCorner_blinn1SG1: 'FullFloor_blinn1SG1', blinn3SG1: 'blinn3SG1', blinn2SG1: 'blinn1SG1',
  BottomElevator_blinn4SG1: 'BottomElevator_blinn4SG1', MiddleElevator_blinn4SG1: 'BottomElevator_blinn4SG1', TopElevator_blinn4SG1: 'BottomElevator_blinn4SG1', blinn6SG1: 'blinn5SG1' };

// ---------- 1. atlas: blinn5SG1 (detail sheet) 512² top-left, six 256² palette sheets at 224² with wrap padding, colour swatches
const A = 1024, cells = {};
const SMALL = ['blinn1SG1', 'FullFloor_blinn1SG1', 'blinn4SG1', 'FullBed_blinn3SG1', 'blinn3SG1', 'BottomElevator_blinn4SG1'];
const CW = 224, PADU = 16, PADV = 56;                      // a cell holds u 0..1+16/224 and v 0..1+56/224 (wrapped copies)
const comps = [];
const base = await sharp(SRC + '/textures/blinn5SG1_baseColor.png').resize(512, 512, { kernel: 'lanczos3' }).png().toBuffer();
comps.push({ input: base, left: 0, top: 0 }); cells.blinn5SG1 = { x: 0, y: 0, w: 512, h: 512, wu: 512, wv: 512 };
for (let i = 0; i < SMALL.length; i++) {
  const x = 512 + (i % 2) * (CW + PADU + 8), y = Math.floor(i / 2) * (CW + PADV + 8);
  const img = await sharp(SRC + `/textures/${SMALL[i]}_baseColor.png`).removeAlpha().toColourspace('srgb').resize(CW, CW, { kernel: 'lanczos3' }).raw().toBuffer();
  const W2 = CW + PADU, H2 = CW + PADV, buf = Buffer.alloc(W2 * H2 * 3);
  for (let yy = 0; yy < H2; yy++) for (let xx = 0; xx < W2; xx++) { const s = ((yy % CW) * CW + (xx % CW)) * 3, d = (yy * W2 + xx) * 3; buf[d] = img[s]; buf[d + 1] = img[s + 1]; buf[d + 2] = img[s + 2]; }
  comps.push({ input: await sharp(buf, { raw: { width: W2, height: H2, channels: 3 } }).png().toBuffer(), left: x, top: y });
  cells[SMALL[i]] = { x, y, w: W2, h: H2, wu: CW, wv: CW };
}
// palette swatches (64 px) in the free bottom-left quarter: kit colours + a few hangar accents
export const SW = { wall: '#b2b7b8', dark: '#5c5c5c', mid: '#8a8f8f', trim: '#8091a4', cyan: '#d8faff', red: '#c46069', pink: '#ffc7cc', door: '#4f5151',
  light: '#d8dede', floor: '#a4aaad', hazard: '#e2b13a', black: '#1c1e20', orange: '#ff9a40', deep: '#2a3a4c', burn: '#ff6a1a', white: '#f2f6f6',
  plate: '#959ca0', crate: '#6b7a62', crate2: '#7d6a52', tank: '#c9ced0', glowcyan: '#9af4ff', gloworange: '#ffb070', glowred: '#ff6060', screen: '#4fd8ff' };
const swUV = {};
Object.keys(SW).forEach((k, i) => { const x = (i % 8) * 64, y = 512 + Math.floor(i / 8) * 64; swUV[k] = [(x + 32) / A, (y + 32) / A]; comps.push({ input: { create: { width: 64, height: 64, channels: 3, background: SW[k] } }, left: x, top: y }); });
const atlasPng = await sharp({ create: { width: A, height: A, channels: 3, background: '#808080' } }).composite(comps).png().toBuffer();
const remapUV = (tex, u, v) => { const c = cells[tex]; return [(c.x + u * c.wu) / A, (c.y + v * c.wv) / A]; };

// ---------- 2. the kit, collapsed back together
const doc = await io.read(SRC + '/scene.gltf');
const soups = extract(doc, m => m?.getName());
const KIT = { P: [], N: [], T: [], I: [] }, GL = { P: [], N: [], T: [], I: [] }, GLOW = { P: [], N: [], T: [], I: [] };
const leaves = [];
function components(g) {   // connected components by shared positions
  const n = g.P.length / 3, key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]].map(x => Math.round(x * 1000)).join(); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
  const par = Int32Array.from({ length: n }, (_, i) => i), f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let t = 0; t < g.I.length; t += 3) { const a = f(rep[g.I[t]]); par[f(rep[g.I[t + 1]])] = a; par[f(rep[g.I[t + 2]])] = a; }
  const out = new Map();
  for (let t = 0; t < g.I.length; t += 3) { const r = f(rep[g.I[t]]); let c = out.get(r); if (!c) out.set(r, c = { tris: [], mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }); c.tris.push(t); for (let k = 0; k < 3; k++) { const v = g.I[t + k]; for (let a = 0; a < 3; a++) { c.mn[a] = Math.min(c.mn[a], g.P[v * 3 + a]); c.mx[a] = Math.max(c.mx[a], g.P[v * 3 + a]); } } }
  return [...out.values()];
}
function pushTri(dst, g, t, map, tf) {
  for (let k = 0; k < 3; k++) {
    const v = g.I[t + k]; const [x, y, z] = tf([g.P[v * 3], g.P[v * 3 + 1], g.P[v * 3 + 2]]);
    dst.P.push(x, y, z); dst.N.push(g.N[v * 3], g.N[v * 3 + 1], g.N[v * 3 + 2]); dst.T.push(...map(g.T[v * 2], g.T[v * 2 + 1])); dst.I.push(dst.P.length / 3 - 1);
  }
}
const stackPieces = {};
for (const [name, g] of soups) {
  const tex = TEX[name]; if (!tex) throw new Error('no atlas cell for ' + name);
  const map = (u, v) => remapUV(tex, u, v);
  for (const c of components(g)) {
    const dx = SHIFT[column((c.mn[0] + c.mx[0]) / 2)], tf = p => [p[0] + dx, p[1], p[2]];
    const mn = [c.mn[0] + dx, c.mn[1], c.mn[2]], mx = [c.mx[0] + dx, c.mx[1], c.mx[2]];
    // lift door leaves (two 0.5 x 0.71 panels per doorway): drawn as one animated instanced mesh instead
    if (name === 'blinn3SG1' && c.tris.length * 3 < 120 && mx[1] - mn[1] > .6) { leaves.push({ mn, mx, g, c, map, dx }); continue; }
    if (/Elevator/.test(name)) stackPieces[name] = { g, c, map, dx };
    const dst = GLASS.has(name) ? GL : KIT;
    for (const t of c.tris) pushTri(dst, g, t, map, tf);
  }
}
// extend the south lift shaft down to the hangar: Bottom piece at the hangar, Middle pieces up to the ground deck
{
  const B = stackPieces.BottomElevator_blinn4SG1, M = stackPieces.MiddleElevator_blinn4SG1;
  const copy = (pc, dy) => { for (const t of pc.c.tris) pushTri(KIT, pc.g, t, pc.map, p => [p[0] + pc.dx, p[1] + dy, p[2]]); };
  copy(B, -2 * STOREY); for (const dy of [-2 * STOREY + .77, -STOREY, -STOREY + .77]) copy(M, dy - .76);
}

// ---------- 3. hangar deck (kit palette, built on the kit grid)
const H = { x0: -8, x1: 4, z0: -8.5, z1: 3.5, y0: FLOOR[0], y1: -.3, door: [-2.5, -1.5] };
const tri = (dst, a, b, c, uv) => { const n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { dst.P.push(...p); dst.N.push(n[0] / l, n[1] / l, n[2] / l); dst.T.push(...uv); dst.I.push(dst.P.length / 3 - 1); } };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const quad = (dst, a, b, c, d, col) => { const uv = swUV[col]; tri(dst, a, b, c, uv); tri(dst, a, c, d, uv); };   // a,b,c,d counter-clockwise seen from the front
function box(dst, x0, y0, z0, x1, y1, z1, col, faces = 'xXyYzZ') {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const F = { z: [1, 0, 3, 2], Z: [4, 5, 6, 7], x: [0, 4, 7, 3], X: [5, 1, 2, 6], y: [0, 1, 5, 4], Y: [3, 7, 6, 2] };
  for (const f of faces) { const [a, b, cc, d] = F[f].map(i => c[i]); quad(dst, a, b, cc, d, col); }
}
function cyl(dst, cx, cz, r, y0, y1, col, n = 12, caps = true) {
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    quad(dst, [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [p1[0], y0, p1[1]], col);
    if (caps) tri(dst, [cx, y1, cz], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], swUV[col]);
  }
}
function ring(dst, cx, cz, r0, r1, y, col, n = 32) {
  for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    quad(dst, [cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], [cx + Math.cos(a0) * r1, y, cz + Math.sin(a0) * r1], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a1) * r0, y, cz + Math.sin(a1) * r0], col); }
}
const yF = H.y0, yC = H.y1, CH = .45;   // chamfer size at the wall/ceiling corner (kit style)
// floor: 1-unit plates with darker seams + a raised landing pad
for (let x = H.x0; x < H.x1; x += 1) for (let z = H.z0; z < H.z1; z += 1) quad(KIT, [x + .02, yF, z + .02], [x + .02, yF, z + .98], [x + .98, yF, z + .98], [x + .98, yF, z + .02], (Math.round(x + z) & 1) ? 'floor' : 'plate');
quad(KIT, [H.x0, yF - .004, H.z0], [H.x0, yF - .004, H.z1], [H.x1, yF - .004, H.z1], [H.x1, yF - .004, H.z0], 'dark');
const PAD = { x: -2, z: -3.2, r: 2.3 };
{ const n = 8, yP = yF + .012; for (let i = 0; i < n; i++) { const a0 = (i + .5) / n * Math.PI * 2, a1 = (i + 1.5) / n * Math.PI * 2;
  tri(KIT, [PAD.x, yP, PAD.z], [PAD.x + Math.cos(a1) * PAD.r, yP, PAD.z + Math.sin(a1) * PAD.r], [PAD.x + Math.cos(a0) * PAD.r, yP, PAD.z + Math.sin(a0) * PAD.r], swUV.deep);
  for (let k = 0; k < 6; k++) { const u0 = k / 6, u1 = (k + .5) / 6, r0 = PAD.r, r1 = PAD.r + .18; const pa = [Math.cos(a0) * (1 - u0) + Math.cos(a1) * u0, Math.sin(a0) * (1 - u0) + Math.sin(a1) * u0], pb = [Math.cos(a0) * (1 - u1) + Math.cos(a1) * u1, Math.sin(a0) * (1 - u1) + Math.sin(a1) * u1];
    quad(KIT, [PAD.x + pa[0] * r0, yP, PAD.z + pa[1] * r0], [PAD.x + pa[0] * r1, yP, PAD.z + pa[1] * r1], [PAD.x + pb[0] * r1, yP, PAD.z + pb[1] * r1], [PAD.x + pb[0] * r0, yP, PAD.z + pb[1] * r0], 'hazard'); } }
  ring(GLOW, PAD.x, PAD.z, PAD.r * .78, PAD.r * .8, yF + .016, 'glowcyan', 48); ring(GLOW, PAD.x, PAD.z, PAD.r * .35, PAD.r * .37, yF + .016, 'gloworange', 32);
  // guide lights from the lift vestibule to the pad
  for (let z = 3.2; z > PAD.z + PAD.r + .25; z -= .5) quad(GLOW, [-2.06, yF + .014, z], [-2.06, yF + .014, z - .22], [-1.94, yF + .014, z - .22], [-1.94, yF + .014, z], 'glowcyan');
}
// walls with ribs, kit-style red/blue trim, chamfered top; south wall has the lift vestibule, north wall the bay window
function wallX(x, z0, z1, inward) {   // wall plane at x, facing +x (inward=1) or -x (-1)
  const s = inward, xc = x + s * CH;
  const seg = (za, zb) => s > 0 ? quad(KIT, [x, yF, zb], [x, yC - CH, zb], [x, yC - CH, za], [x, yF, za], 'wall') : quad(KIT, [x, yF, za], [x, yC - CH, za], [x, yC - CH, zb], [x, yF, zb], 'wall');
  seg(z0, z1);
  s > 0 ? quad(KIT, [x, yC - CH, z1], [xc, yC, z1], [xc, yC, z0], [x, yC - CH, z0], 'mid') : quad(KIT, [x, yC - CH, z0], [xc, yC, z0], [xc, yC, z1], [x, yC - CH, z1], 'mid');
  // trim strips + ribs
  for (const [ya, yb, col] of [[yF + .12, yF + .15, 'trim'], [yF + .9, yF + .93, 'red']]) s > 0 ? quad(KIT, [x + s * .004, ya, z1], [x + s * .004, yb, z1], [x + s * .004, yb, z0], [x + s * .004, ya, z0], col) : quad(KIT, [x + s * .004, ya, z0], [x + s * .004, yb, z0], [x + s * .004, yb, z1], [x + s * .004, ya, z1], col);
  const ly = yC - CH - .12; s > 0 ? quad(GLOW, [x + s * .006, ly, z1], [x + s * .006, ly + .05, z1], [x + s * .006, ly + .05, z0], [x + s * .006, ly, z0], 'glowcyan') : quad(GLOW, [x + s * .006, ly, z0], [x + s * .006, ly + .05, z0], [x + s * .006, ly + .05, z1], [x + s * .006, ly, z1], 'glowcyan');
  for (let z = z0 + 1.5; z < z1 - .5; z += 1.5) { const xa = Math.min(x, x + s * .22), xb = Math.max(x, x + s * .22); box(KIT, xa, yF, z - .12, xb, yC - CH - .02, z + .12, 'mid', s > 0 ? 'XzZY' : 'xzZY'); }
}
function wallZ(z, x0, x1, inward, holes = []) {   // facing +z (inward=1) or -z (-1); holes [{x0,x1,y1}]
  const s = inward, zc = z + s * CH, face = (xa, xb, ya, yb, col, dz = 0) => s > 0 ? quad(KIT, [xa, ya, z + dz], [xb, ya, z + dz], [xb, yb, z + dz], [xa, yb, z + dz], col) : quad(KIT, [xb, ya, z + dz], [xa, ya, z + dz], [xa, yb, z + dz], [xb, yb, z + dz], col);
  let x = x0; for (const h of [...holes].sort((a, b) => a.x0 - b.x0)) { face(x, h.x0, yF, yC - CH, 'wall'); face(h.x0, h.x1, h.y1, yC - CH, 'wall'); x = h.x1; } face(x, x1, yF, yC - CH, 'wall');
  s > 0 ? quad(KIT, [x0, yC - CH, z], [x1, yC - CH, z], [x1, yC, zc], [x0, yC, zc], 'mid') : quad(KIT, [x1, yC - CH, z], [x0, yC - CH, z], [x0, yC, zc], [x1, yC, zc], 'mid');
  const ly = yC - CH - .12; x = x0; for (const h of [...holes, { x0: x1, x1: x1 }].sort((a, b) => a.x0 - b.x0)) { if (h.x0 > x) { face(x, h.x0, yF + .12, yF + .15, 'trim', s * .004); face(x, h.x0, yF + .9, yF + .93, 'red', s * .004); } x = h.x1; }
  s > 0 ? quad(GLOW, [x0, ly, z + s * .006], [x1, ly, z + s * .006], [x1, ly + .05, z + s * .006], [x0, ly + .05, z + s * .006], 'glowcyan') : quad(GLOW, [x1, ly, z + s * .006], [x0, ly, z + s * .006], [x0, ly + .05, z + s * .006], [x1, ly + .05, z + s * .006], 'glowcyan');
}
wallX(H.x0, H.z0, H.z1, 1); wallX(H.x1, H.z0, H.z1, -1);
const BAY = { x0: -6.5, x1: 2.5, y1: yF + 2.05 };
wallZ(H.z0, H.x0, H.x1, 1, [BAY]); wallZ(H.z1, H.x0, H.x1, -1, [{ x0: H.door[0], x1: H.door[1], y1: yF + .78 }]);
// ceiling + recessed light strips
quad(KIT, [H.x0 + CH, yC, H.z0 + CH], [H.x1 - CH, yC, H.z0 + CH], [H.x1 - CH, yC, H.z1 - CH], [H.x0 + CH, yC, H.z1 - CH], 'mid');
for (const x of [-6, -2, 2]) quad(GLOW, [x - .08, yC - .01, H.z0 + 1], [x + .08, yC - .01, H.z0 + 1], [x + .08, yC - .01, H.z1 - 1], [x - .08, yC - .01, H.z1 - 1], 'cyan');
for (let z = H.z0 + 1; z < H.z1; z += 2) box(KIT, H.x0 + CH, yC - .16, z - .1, H.x1 - CH, yC, z + .1, 'dark', 'yzZ');
// bay window: chunky frame, struts, force-field glass
box(KIT, BAY.x0, BAY.y1, H.z0 - .02, BAY.x1, BAY.y1 + .18, H.z0 + .25, 'dark', 'yZ');
for (const x of [BAY.x0, -4.25, -2, .25, BAY.x1]) box(KIT, x - .12, yF, H.z0 - .02, x + .12, BAY.y1, H.z0 + .28, 'dark', 'xXZ');
quad(KIT, [BAY.x0, yF, H.z0 - .3], [BAY.x1, yF, H.z0 - .3], [BAY.x1, yF, H.z0], [BAY.x0, yF, H.z0], 'black');   // apron lip
quad(GL, [BAY.x0, yF, H.z0 - .05], [BAY.x1, yF, H.z0 - .05], [BAY.x1, BAY.y1, H.z0 - .05], [BAY.x0, BAY.y1, H.z0 - .05], 'glowcyan');
quad(GLOW, [BAY.x0, yF + .005, H.z0 + .3], [BAY.x1, yF + .005, H.z0 + .3], [BAY.x1, yF + .005, H.z0 + .36], [BAY.x0, yF + .005, H.z0 + .36], 'gloworange');
// lift vestibule (same opening, depth and door as the kit's own lift lobbies above)
{ const [xa, xb] = H.door, z0 = H.z1, z1 = 4.58, yT = yF + .78;
  quad(KIT, [xa, yF, z1], [xa, yT, z1], [xa, yT, z0], [xa, yF, z0], 'wall'); quad(KIT, [xb, yF, z0], [xb, yT, z0], [xb, yT, z1], [xb, yF, z1], 'wall');
  quad(KIT, [xa, yT, z0], [xa, yT, z1], [xb, yT, z1], [xb, yT, z0], 'mid'); quad(KIT, [xa, yF, z0], [xa, yF, z1], [xb, yF, z1], [xb, yF, z0], 'plate');
  quad(KIT, [xa, yT, z1], [xb, yT, z1], [xb, yF + 2, z1], [xa, yF + 2, z1], 'dark');
  quad(GLOW, [xa + .1, yT - .03, z0 + .02], [xb - .1, yT - .03, z0 + .02], [xb - .1, yT - .01, z0 + .02], [xa + .1, yT - .01, z0 + .02], 'glowcyan');
}
// props: cargo crates (west), fuel tanks (east), a work bench + tool racks
const crate = (x, z, s, h, col) => { box(KIT, x - s, yF, z - s, x + s, yF + h, z + s, col, 'xXzZY'); box(KIT, x - s - .01, yF + h * .45, z - s - .01, x + s + .01, yF + h * .55, z + s + .01, 'dark', 'xXzZ'); };
for (const [x, z, s, h, c] of [[-7.4, -6.6, .3, .55, 'crate'], [-7.4, -5.9, .3, .55, 'crate2'], [-6.8, -6.6, .3, .55, 'crate'], [-7.4, -6.25, .25, 1.0, 'crate2'], [-7.45, .6, .28, .5, 'crate'], [-7.45, 1.2, .28, .5, 'crate'], [-6.9, .9, .22, .4, 'crate2'], [3.4, 1.4, .3, .55, 'crate2'], [2.8, 1.5, .25, .45, 'crate']]) crate(x, z, s, h, c);
for (const z of [-6.8, -5.8, -4.8]) { cyl(KIT, 3.45, z, .34, yF, yF + 1.1, 'tank', 14); box(KIT, 3.05, yF + .8, z - .05, 3.12, yF + .84, z + .05, 'dark'); ring(GLOW, 3.45, z, .2, .26, yF + 1.101, 'gloworange', 14); }
box(KIT, -7.75, yF, -3.6, -7.2, yF + .3, -1.6, 'dark', 'XzZY'); box(KIT, -7.75, yF + .3, -3.6, -7.3, yF + .34, -1.6, 'mid', 'XzZY');
quad(GLOW, [-7.3 + .001, yF + .36, -1.7], [-7.3 + .001, yF + .7, -1.7], [-7.3 + .001, yF + .7, -2.4], [-7.3 + .001, yF + .36, -2.4], 'screen');
// BURN fleet marking on the floor in front of the bay
for (let i = 0; i < 5; i++) quad(GLOW, [-4.4 + i * .9, yF + .006, -7.2], [-4.4 + i * .9, yF + .006, -7.0], [-3.9 + i * .9, yF + .006, -7.0], [-3.9 + i * .9, yF + .006, -7.2], i === 2 ? 'gloworange' : 'glowred');

// lift door leaves (kit has them at the ground + upper south doors and the ground north door; the upper north doorway and the
// hangar get the same leaves) -> instance list: door centre, leaf offset (closed), facing
const doors = [];
const addDoor = (id, level, x, y, z, face) => doors.push({ id, level, x, y, z, face, rotY: face < 0 ? 0 : Math.PI });
addDoor('s0', 0, -1.99, FLOOR[0] - .05 + .05, 4.585, -1); addDoor('s1', 1, -1.99, .05, 4.585, -1); addDoor('s2', 2, -1.99, 1.60, 4.585, -1);
addDoor('n1', 1, -2.99, .05, -1.585, 1); addDoor('n2', 2, -2.99, 1.58, -1.585, 1);
if (leaves.length !== 6) throw new Error('expected 6 kit door leaves, got ' + leaves.length);
// leaf templates: the ground-deck south door's two leaves, each relative to its own closed centre (doors facing -z);
// north doors use the same leaves turned 180 deg. Closed leaves sit 0.25 either side of the door centre, open 0.65.
const tpl = side => { const L = leaves.filter(l => l.mn[2] > 4 && l.mn[1] < 1).sort((a, b) => a.mn[0] - b.mn[0])[side]; const cx = (L.mn[0] + L.mx[0]) / 2, cz = (L.mn[2] + L.mx[2]) / 2, y0 = L.mn[1];
  const o = { P: [], N: [], T: [], I: [] }; for (const t of L.c.tris) pushTri(o, L.g, t, L.map, p => [p[0] + L.dx - cx, p[1] - y0, p[2] - cz]); return o; };
const leafA = tpl(0), leafB = tpl(1);

// ---------- 4. scale to metres + write
const scaleSoup = g => { for (let i = 0; i < g.P.length; i++) g.P[i] *= K; return g; };
[KIT, GL, GLOW, leafA, leafB].forEach(scaleSoup);
const atlas = (n) => sharp(atlasPng).resize(n, n, { kernel: 'lanczos3' }).webp({ quality: 86, effort: 6 }).toBuffer();
for (const [tier, n] of [['hi', 1024]]) {   // one file: geometry dominates, a 512 atlas saved only ~13 KB
  const tex = await atlas(n);
  const file = `${OUT}/burn-station-interior${tier === 'lo' ? '-lo' : ''}.glb`;
  await writeDoc(file, [
    { name: 'kit', ...weldSoup(KIT, 1e4, true), material: { base: tex, rough: .75, metal: 0 } },
    { name: 'glass', ...weldSoup(GL, 1e4, true), material: { base: tex, rough: .2, metal: 0, color: [1, 1, 1, .32], blend: true, doubleSided: true } },
    { name: 'glow', ...weldSoup(GLOW, 1e4, true), material: { base: tex, rough: 1, metal: 0 } },
    { name: 'leafA', ...weldSoup(leafA, 1e4, true), material: { base: tex, rough: .6, metal: 0 } },
    { name: 'leafB', ...weldSoup(leafB, 1e4, true), material: { base: tex, rough: .6, metal: 0 } },
  ]);
  console.log(tier, 'kit tris', KIT.I.length / 3, 'glass', GL.I.length / 3, 'glow', GLOW.I.length / 3, 'size', (statSync(file).size / 1024).toFixed(0) + ' KB');
}
writeFileSync(OUT + '/atlas.png', atlasPng);

// ---------- 5. walkable grid per level (kit units -> metres): floor triangles at the level height minus anything between
// knee and head height (walls, benches, tables, lockers, shaft walls, closed door leaves)
const CELL = .05;
function raster(level) {
  const yf = FLOOR[level], lo = yf + .1, hi = yf + .72;
  const all = [KIT, GL].map(g => ({ g, s: K }));   // already scaled: work in kit units by dividing
  let mnx = 1e9, mnz = 1e9, mxx = -1e9, mxz = -1e9;
  const tris = [];
  for (const { g } of all) for (let t = 0; t < g.I.length; t += 3) {
    const p = [0, 1, 2].map(k => { const v = g.I[t + k]; return [g.P[v * 3] / K, g.P[v * 3 + 1] / K, g.P[v * 3 + 2] / K]; });
    const ys = p.map(q => q[1]); if (Math.max(...ys) < yf - .05 || Math.min(...ys) > hi + .05) continue;
    tris.push(p); for (const q of p) if (Math.abs(q[1] - yf) < .06) { mnx = Math.min(mnx, q[0]); mxx = Math.max(mxx, q[0]); mnz = Math.min(mnz, q[2]); mxz = Math.max(mxz, q[2]); }
  }
  // closed door leaves block too
  for (const d of doors.filter(d => d.level === level)) { const y0 = d.y, y1 = d.y + .71; for (const dx of [-.42, .42]) { const xa = d.x - .41, xb = d.x + .41; tris.push([[xa, y0 + .2, d.z], [xb, y0 + .2, d.z], [xb, y1, d.z]]); } }
  const x0 = Math.floor(mnx / CELL) * CELL - CELL * 2, z0 = Math.floor(mnz / CELL) * CELL - CELL * 2, w = Math.ceil((mxx - x0) / CELL) + 3, h = Math.ceil((mxz - z0) / CELL) + 3;
  const walk = new Uint8Array(w * h), block = new Uint8Array(w * h);
  const inTri = (px, pz, a, b, c) => { const s = (p, q, r) => (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]); const d1 = s(a, b, [px, 0, pz]), d2 = s(b, c, [px, 0, pz]), d3 = s(c, a, [px, 0, pz]); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  const fill = (arr, poly) => {
    let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9; for (const q of poly) { ax = Math.min(ax, q[0]); bx = Math.max(bx, q[0]); az = Math.min(az, q[2]); bz = Math.max(bz, q[2]); }
    for (let i = Math.max(0, Math.floor((ax - x0) / CELL)); i <= Math.min(w - 1, Math.ceil((bx - x0) / CELL)); i++) for (let j = Math.max(0, Math.floor((az - z0) / CELL)); j <= Math.min(h - 1, Math.ceil((bz - z0) / CELL)); j++) {
      const px = x0 + (i + .5) * CELL, pz = z0 + (j + .5) * CELL; for (let k = 1; k + 1 < poly.length; k++) if (inTri(px, pz, poly[0], poly[k], poly[k + 1])) { arr[j * w + i] = 1; break; }
    }
  };
  const line = (arr, a, b) => { const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(L / (CELL * .4))); for (let s = 0; s <= n; s++) { const x = a[0] + (b[0] - a[0]) * s / n, z = a[2] + (b[2] - a[2]) * s / n, i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL); for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < w && jj < h) arr[jj * w + ii] = 1; } } };
  const clip = (poly, keepAbove, y) => { const out = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], ina = keepAbove ? a[1] >= y : a[1] <= y, inb = keepAbove ? b[1] >= y : b[1] <= y; if (ina) out.push(a); if (ina !== inb) { const u = (y - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u]); } } return out; };
  for (const p of tris) {
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0])), l = Math.hypot(...n) || 1;
    if (n[1] / l > .7 && p.every(q => Math.abs(q[1] - yf) < .055)) fill(walk, p);
    let poly = clip(clip(p, true, lo), false, hi); if (poly.length < 3) continue;
    fill(block, poly); for (let k = 0; k < poly.length; k++) line(block, poly[k], poly[(k + 1) % poly.length]);
  }
  const bits = new Uint8Array(Math.ceil(w * h / 8)); let n = 0;
  for (let k = 0; k < w * h; k++) if (walk[k] && !block[k]) { bits[k >> 3] |= 1 << (k & 7); n++; }
  return { level, floorY: +(yf * K).toFixed(3), x0: +(x0 * K).toFixed(4), z0: +(z0 * K).toFixed(4), cell: +(CELL * K).toFixed(4), w, h, cells: n, bits: Buffer.from(bits).toString('base64') };
}
const nav = { note: 'Generated by scripts/burn-station/bake-interior.mjs: walkable cells per deck (1 = floor with nothing between knee and head height).', K, storey: +(STOREY * K).toFixed(3),
  levels: [0, 1, 2].map(raster), doors: doors.map(d => ({ ...d, x: +(d.x * K).toFixed(3), y: +(d.y * K).toFixed(3), z: +(d.z * K).toFixed(3), closed: +(.25 * K).toFixed(3), open: +(.65 * K).toFixed(3) })), pad: { x: PAD.x * K, z: PAD.z * K, r: PAD.r * K },
  hangar: { x0: H.x0 * K, x1: H.x1 * K, z0: H.z0 * K, z1: H.z1 * K, ceil: +(yC * K).toFixed(3), bay: { x0: BAY.x0 * K, x1: BAY.x1 * K, z: H.z0 * K } } };
writeFileSync(OUT + '/burn-station-nav.json', JSON.stringify(nav));
console.log('nav', nav.levels.map(l => `L${l.level} ${l.w}x${l.h} walk ${l.cells}`).join(' | '), (JSON.stringify(nav).length / 1024).toFixed(1) + ' KB');

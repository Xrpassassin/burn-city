// Capital-ship art (Dec 10 2026): flagships for the fleet battles (rules in capital-core.mjs, runtime in capital-battle.mjs).
// League / Corsair / Covenant flagships are procedural kitbash built here from primitives (no downloaded art, nothing to
// credit): one merged, flat-shaded, vertex-coloured BufferGeometry per hull with box-projected UVs onto two generated
// canvas textures (hull panelling + lit windows). The Vorr and Lattice flagships reuse the race base GLBs already in
// client/assets/space/races (CC-BY-4.0, credited in city-credits.html #space-races).
// Budget: hull 1 draw per flagship in view, turrets 2 instanced draws (bodies + barrels) for every flagship, shield 1 draw
// per flagship, glows 1 instanced draw; debris = one draw per chunk while you are near the field. Programs: 'cap-proc'
// (MeshStandard + map + emissiveMap + vertex colours, with the ship fill/rim), 'cap-shield' (fresnel ShaderMaterial), the
// additive basic glow (same parameters as Space War's flashes, so usually the same program). No lights.
import * as THREE from 'three';
import { shipFill } from './space-ship-models.mjs';
import { CHUNKS } from './capital-core.mjs';

// ---------- tiny mesh kit (non-indexed parts merged into one geometry) ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), CL = new THREE.Color();
// k > 1 = an over-bright vertex colour: the ship fill adds diffuse × uShipFill as emissive, so a k≈4 ember strip still glows on
// the night side with no extra program, uniform or light (Dreadwake trench lighting)
function part(geo, col, pos, rot = [0, 0, 0], scl = [1, 1, 1], k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  M4.compose(V.set(...pos), Q.setFromEuler(E.set(...rot)), S.set(...scl)); g.applyMatrix4(M4);
  const n = g.attributes.position.count, c = new Float32Array(n * 3); CL.set(col).multiplyScalar(k);
  for (let i = 0; i < n; i++) { c[i * 3] = CL.r; c[i * 3 + 1] = CL.g; c[i * 3 + 2] = CL.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, n = 10) => new THREE.CylinderGeometry(r1, r2, h, n, 1);
// a simple wedge (the Rusted Maw's ram prong)
function wedge(L, W, H, Hb) {
  const N = [0, 0, -L / 2], RL = [-W / 2, 0, L / 2], RR = [W / 2, 0, L / 2], T = [0, H, L / 2], B = [0, -Hb, L / 2];
  const tri = [N, RL, T, N, T, RR, N, B, RL, N, RR, B, RL, B, T, T, B, RR, RL, T, B, RR, B, T].flat();
  // (stern drawn as two double-sided pairs so it reads from behind)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3)); return g;
}
// keep every triangle facing away from `inside(centroid)` (convex pieces: turret snapping raycasts front faces only)
function outward(tri, inside) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < tri.length; i += 9) {
    a.fromArray(tri, i); b.fromArray(tri, i + 3); c.fromArray(tri, i + 6); n.subVectors(c, b).cross(m.subVectors(a, b));
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(m.sub(inside(m))) > 0) for (let k = 0; k < 3; k++) { const t = tri[i + 3 + k]; tri[i + 3 + k] = tri[i + 6 + k]; tri[i + 6 + k] = t; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3)); return g;
}
// loft between two convex cross-sections (same point count, [x, y]) at zA and zB, capped
function loft(A, zA, B, zB) {
  const t = [], n = A.length, P = (s, z, i) => [s[i][0], s[i][1], z];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push(...P(A, zA, i), ...P(B, zB, i), ...P(B, zB, j), ...P(A, zA, i), ...P(B, zB, j), ...P(A, zA, j)); }
  for (let i = 1; i < n - 1; i++) { t.push(...P(A, zA, 0), ...P(A, zA, i), ...P(A, zA, i + 1), ...P(B, zB, 0), ...P(B, zB, i), ...P(B, zB, i + 1)); }
  const mid = s => s.reduce((o, p) => [o[0] + p[0] / n, o[1] + p[1] / n], [0, 0]), ca = mid(A), cb = mid(B);
  return outward(t, m => { const u = Math.max(0, Math.min(1, (m.z - zA) / (zB - zA || 1))); return new THREE.Vector3(ca[0] + (cb[0] - ca[0]) * u, ca[1] + (cb[1] - ca[1]) * u, zA + (zB - zA) * u); });
}
// a convex polygon in the XZ plane ([x, z]) extruded from y0 to y1
function slab(poly, y0, y1) {
  const t = [], n = poly.length, P = (i, y) => [poly[i][0], y, poly[i][1]];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push(...P(i, y0), ...P(i, y1), ...P(j, y1), ...P(i, y0), ...P(j, y1), ...P(j, y0)); }
  for (let i = 1; i < n - 1; i++) t.push(...P(0, y0), ...P(i, y0), ...P(i + 1, y0), ...P(0, y1), ...P(i, y1), ...P(i + 1, y1));
  const c = poly.reduce((o, p) => [o[0] + p[0] / n, o[1] + p[1] / n], [0, 0]);
  return outward(t, () => new THREE.Vector3(c[0], (y0 + y1) / 2, c[1]));
}
const hexS = (w, top, bot, cx = 0) => [[cx - w / 2, 0], [cx - w * .32, top], [cx + w * .32, top], [cx + w / 2, 0], [cx + w * .32, -bot], [cx - w * .32, -bot]];
function merge(parts) {
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, o * 3); col.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals(); boxUV(g, 26); g.computeBoundingSphere(); return g;
}
// box projection per triangle (dominant normal axis), `tile` metres per texture repeat
function boxUV(g, tile) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, uv = new Float32Array(p.length / 3 * 2);
  for (let t = 0; t < p.length / 9; t++) {
    const i = t * 9, ax = Math.abs(n[i]), ay = Math.abs(n[i + 1]), az = Math.abs(n[i + 2]);
    for (let k = 0; k < 3; k++) {
      const x = p[i + k * 3], y = p[i + k * 3 + 1], z = p[i + k * 3 + 2], j = (t * 3 + k) * 2;
      if (ay >= ax && ay >= az) { uv[j] = x / tile; uv[j + 1] = z / tile; } else if (ax >= az) { uv[j] = z / tile; uv[j + 1] = y / tile; } else { uv[j] = x / tile; uv[j + 1] = y / tile; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------- hull textures (generated once, 512² each) ----------
let texCache = null;
export function hullTextures() {
  if (texCache) return texCache;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return c; };
  const a = mk(), g = a.getContext('2d'), r = rng(77);
  g.fillStyle = '#9a9ea6'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { const w = 16 + r() * 90, h = 10 + r() * 60, x = r() * 512, y = r() * 512, v = 128 + (r() - .5) * 60 | 0; g.fillStyle = `rgb(${v},${v + 2},${v + 6})`; g.fillRect(x, y, w, h); }
  g.strokeStyle = 'rgba(30,32,38,.55)'; g.lineWidth = 2; for (let i = 0; i <= 512; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  g.strokeStyle = 'rgba(25,26,30,.35)'; g.lineWidth = 1; for (let i = 0; i < 120; i++) { const x = r() * 512, y = r() * 512; g.strokeRect(x, y, 8 + r() * 40, 6 + r() * 26); }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(40,40,46,.5)'; g.fillRect(r() * 512, r() * 512, 3 + r() * 6, 30 + r() * 80); }
  const e = mk(), h = e.getContext('2d');
  h.fillStyle = '#0c0d10'; h.fillRect(0, 0, 512, 512);   // a faint floor so the night side reads as hull, not a hole
  for (let row = 0; row < 32; row++) { if (r() < .45) continue; const y = row * 16 + 6; for (let x = 0; x < 512; x += 6) if (r() < .55) { h.fillStyle = r() < .85 ? '#ffd9a0' : '#9fe8ff'; h.fillRect(x, y, 3, 2); } }
  for (let i = 0; i < 14; i++) { h.fillStyle = '#ff5a3a'; h.fillRect(r() * 512, r() * 512, 3, 3); }
  const map = new THREE.CanvasTexture(a), em = new THREE.CanvasTexture(e);
  for (const t of [map, em]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  map.colorSpace = THREE.SRGBColorSpace; em.colorSpace = THREE.SRGBColorSpace;
  return (texCache = { map, em });
}
let matCache = null;
export function hullMaterial() {
  if (matCache) return matCache;
  const { map, em } = hullTextures();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 1.1, metalness: .3, roughness: .62, flatShading: true });
  return (matCache = shipFill(m, 'cap-proc'));
}
// charred copy for debris (same program: only uniform values differ)
let charCache = null;
export function charMaterial() { if (charCache) return charCache; const m = hullMaterial().clone(); m.color.setHex(0x55504c); m.emissiveIntensity = .35; m.customProgramCacheKey = hullMaterial().customProgramCacheKey; m.onBeforeCompile = hullMaterial().onBeforeCompile; return (charCache = m); }

// ---------- the three procedural flagships ----------
function greeble(parts, r, n, at, col) { for (let i = 0; i < n; i++) { const p = at(r()); if (!p) continue; const w = 6 + r() * 22, h = 3 + r() * 14, d = 6 + r() * 26; parts.push(part(box(w, h, d), col(r()), [p[0], p[1] + h / 2, p[2]])); } }
// Dreadwake-class (League flagship, Jan 2 2027): an original Infinicity/BURN silhouette. Forked twin prongs at the bow with a
// gap between them, a narrow hex spine, clipped swept shoulders at the stern, a single raked sensor fin off-centre and an
// ember reactor crown; charcoal hull with ember trench strips. Hardpoints, hangar and plumes stay where capital-core puts them.
function buildDreadwake(cap, lo) {
  const L = cap.len, parts = [], r = rng(11), hull = 0x5a5d64, plate = 0x4a4d54, dark = 0x2c2e33, gun = 0x3b3d43;
  const EMB = 0xff6a1a, EK = 4.2, glow = (geo, pos, rot, scl) => parts.push(part(geo, EMB, pos, rot, scl, EK));
  const H = L / 2, zs = H - 30;                                                                                  // stern face
  // spine: hex loft from behind the prong fork to the stern (bottom meets the ventral hangar frame)
  parts.push(part(loft(hexS(120, 44, 30), -140, hexS(200, 66, 50), zs), hull, [0, 0, 0]));
  parts.push(part(box(26, 14, L * .5), plate, [22, 62, L * .1]));                                              // off-centre dorsal ridge
  glow(box(4, 3, L * .46), [8, 69, L * .1]);                                                                   // ridge trench
  // twin prongs, fork gap between them
  for (const s of [-1, 1]) {
    parts.push(part(loft(hexS(16, 7, 6, s * 66), -H, hexS(84, 34, 24, s * 96), -40), plate, [0, 0, 0]));
    glow(box(3, 3, L * .36), [s * 60, 14, -H + L * .24], [0, s * -.06, 0]);                                   // inner trench
    parts.push(part(box(30, 10, 60), dark, [s * 98, 30, -110]));
  }
  // clipped swept shoulders (not a delta: notched trailing edge, square tips)
  for (const s of [-1, 1]) {
    const poly = [[s * 80, 10], [s * 236, 170], [s * 250, 200], [s * 250, zs], [s * 80, zs]];
    parts.push(part(slab(s > 0 ? poly : poly.slice().reverse(), -12, 22), hull, [0, 0, 0]));
    parts.push(part(box(60, 30, 80), dark, [s * 250, 5, 250]));                                               // tip pod
    glow(box(4, 3, 150), [s * 252, 21, 245]);
    glow(box(150, 3, 4), [s * 165, 23, zs - 6]);                                                              // trailing trench
  }
  parts.push(part(slab([[236, 180], [246, 180], [246, 262], [236, 222]], 20, 72), gun, [0, 0, 0]));            // asymmetric fins
  parts.push(part(slab([[-246, 190], [-236, 190], [-236, 230], [-246, 268]], -62, -10), gun, [0, 0, 0]));
  // command: one raked sensor fin (off-centre) + the ember reactor crown; no tower, no domes
  parts.push(part(box(12, 88, 80), gun, [-26, 84, L * .26], [-.55, 0, .08]));
  glow(box(13, 4, 60), [-26, 112, L * .26 + 16], [-.55, 0, .08]);
  parts.push(part(cyl(44, 52, 24, 6), dark, [0, 74, L * .39]));
  parts.push(part(new THREE.TorusGeometry(40, 5, 6, lo ? 12 : 18), EMB, [0, 88, L * .39], [Math.PI / 2, 0, 0], [1, 1, 1], EK));
  // forward halo band where the prongs meet the spine
  parts.push(part(new THREE.TorusGeometry(140, 6, 6, lo ? 16 : 28), dark, [0, 4, -92]));
  glow(new THREE.TorusGeometry(140, 2.2, 4, lo ? 16 : 28), [0, 4, -99]);
  // engines (plumes in capital-battle.mjs at x = ±.17 L, 0 · y 12 · z L/2 + 30)
  for (const x of [-122, 122]) parts.push(part(box(86, 76, 90), plate, [x, 12, zs - 30]));
  for (const x of [-122, 0, 122]) { parts.push(part(cyl(30, 38, 40, 8), gun, [x, 12, H + 6], [Math.PI / 2, 0, 0])); glow(cyl(26, 26, 2, 8), [x, 12, H - 14], [Math.PI / 2, 0, 0]); }
  // ventral hangar frame (opening drawn by the glow layer)
  parts.push(part(box(cap.hw + 30, 26, 26), gun, [cap.hangar[0], cap.hangar[1] + 13, cap.hangar[2] - cap.hh * .2]));
  greeble(parts, r, lo ? 36 : 96, u => { if (u < .55) { const z = -120 + r() * 440; return [(r() - .5) * 110, 40 + (z + 140) / 470 * 18, z]; }
    const s = r() < .5 ? -1 : 1, z = 60 + r() * 250, x = s * (100 + r() * 120); return z > 20 + (Math.abs(x) - 80) * 1.03 ? [x, 22, z] : null; }, v => v < .45 ? dark : v < .8 ? plate : gun);
  return merge(parts);
}
function buildCarrier(cap, lo) {
  const L = cap.len, parts = [], r = rng(23), rust = 0xa0704a, dark = 0x5c4a3e, steel = 0x8b8780;
  parts.push(part(box(70, 56, L * .82), rust, [0, 0, 0]));
  parts.push(part(box(40, 30, L * .26), dark, [0, -6, -L * .5]));                                           // ram prong
  parts.push(part(wedge(L * .18, 60, 30, 20), steel, [0, -6, -L * .58]));
  for (const s of [-1, 1]) {                                                                                  // hangar pods + struts
    parts.push(part(cyl(34, 34, L * .52, 10), rust, [s * 112, -10, L * .04], [Math.PI / 2, 0, 0]));
    parts.push(part(box(70, 12, 50), dark, [s * 70, -6, -L * .1])); parts.push(part(box(70, 12, 50), dark, [s * 70, -6, L * .2]));
    parts.push(part(box(18, 40, 26), steel, [s * 112, 22, L * .26]));
  }
  parts.push(part(box(130, 70, 90), dark, [0, 6, L * .42])); for (const x of [-40, 40]) parts.push(part(cyl(24, 30, 36, 10), steel, [x, 6, L * .5 + 12], [Math.PI / 2, 0, 0]));
  parts.push(part(box(34, 50, 60), steel, [0, 52, L * .22])); parts.push(part(box(90, 10, 26), rust, [0, 82, L * .22]));     // bridge
  for (let i = 0; i < 6; i++) parts.push(part(box(3, 40 + r() * 60, 3), steel, [(r() - .5) * 50, 50 + r() * 20, (r() - .5) * L * .6]));   // antenna masts
  parts.push(part(box(cap.hw + 20, 8, 22), dark, [cap.hangar[0], cap.hangar[1] + 6, cap.hangar[2] - cap.hh * .2]));
  greeble(parts, r, lo ? 36 : 96, u => { const z = (u - .5) * L * .8; return [(r() - .5) * 60, 28, z]; }, v => v < .4 ? dark : v < .7 ? steel : rust);
  return merge(parts);
}
function buildHammer(cap, lo) {
  const L = cap.len, parts = [], r = rng(37), ivory = 0xddd5bd, bronze = 0x9c8460, dark = 0x6e6656;
  parts.push(part(cyl(30, 38, L * .7, 8), ivory, [0, 0, L * .08], [Math.PI / 2, 0, 0]));                    // spine
  parts.push(part(new THREE.SphereGeometry(1, 16, 8), ivory, [0, 4, -L * .34], [0, 0, 0], [190, 34, 70])); // hammer head
  parts.push(part(box(330, 8, 20), bronze, [0, 6, -L * .29]));
  for (const s of [-1, 1]) parts.push(part(box(16, 60, 90), bronze, [s * 150, 14, -L * .34]));             // head fins
  for (let i = 0; i < 5; i++) parts.push(part(box(8, 54 + i * 8, 46), bronze, [0, 40 + i * 4, -L * .1 + i * 56]));   // cathedral fins
  parts.push(part(box(110, 40, 120), dark, [0, 0, L * .4]));
  for (const [x, y] of [[-38, -12], [38, -12], [0, 22]]) parts.push(part(cyl(20, 26, 36, 10), bronze, [x, y, L * .48], [Math.PI / 2, 0, 0]));
  for (const s of [-1, 1]) parts.push(part(box(140, 6, 70), ivory, [s * 90, -10, L * .36], [0, 0, s * .25]));   // stern wings
  parts.push(part(box(cap.hw + 20, 8, 22), dark, [cap.hangar[0], cap.hangar[1] + 6, cap.hangar[2] - cap.hh * .2]));
  greeble(parts, r, lo ? 30 : 80, u => { const z = -L * .2 + u * L * .55; return [(r() - .5) * 40, 30, z]; }, v => v < .5 ? bronze : dark);
  return merge(parts);
}
const BUILD = { 'proc:dreadwake': buildDreadwake, 'proc:carrier': buildCarrier, 'proc:hammer': buildHammer };
export const PROC_MODELS = Object.freeze(Object.keys(BUILD));
// geometry + material for a flagship (procedural now, or the race GLB scaled to the flagship length)
export function buildCapital(cap, { lo = false, race = null } = {}) {
  if (BUILD[cap.model]) return { geometry: BUILD[cap.model](cap, lo), material: hullMaterial(), proc: true };
  const id = cap.model.slice(4), m = race?.get(id);
  if (!m) return { geometry: buildDreadwake({ ...cap, len: cap.len }, lo), material: hullMaterial(), proc: true, fallback: true };
  const g = m.geometry.clone(), k = cap.len / Math.max(1, m.length); g.scale(k, k, k); g.computeBoundingBox();
  const bb = g.boundingBox; g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2); g.computeBoundingSphere();
  return { geometry: g, material: m.material, proc: false };
}
// cut a hull into CHUNKS pieces (by side, height and three slabs along the length), each recentred on its own middle so it
// can tumble; chunk i keeps its offset from the ship centre (where it sat on the hull)
const GET = ['getX', 'getY', 'getZ', 'getW'];
const comp = (A, i, k) => A[GET[k]](i);   // r160 has no getComponent; GLB attributes can be interleaved/normalized
export function splitChunks(geo) {
  const src = geo.index ? geo.toNonIndexed() : geo, p = src.attributes.position.array, attrs = Object.keys(src.attributes);
  src.computeBoundingBox(); const bb = src.boundingBox, L = bb.max.z - bb.min.z || 1;
  const bins = Array.from({ length: CHUNKS }, () => []);
  for (let t = 0; t < p.length / 9; t++) {
    const i = t * 9, cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
    const slab = Math.min(2, Math.floor((cz - bb.min.z) / L * 3)), k = slab * 4 + (cx < 0 ? 0 : 1) * 2 + (cy < 0 ? 0 : 1);
    bins[k % CHUNKS].push(t);
  }
  return bins.map(tris => {
    const g = new THREE.BufferGeometry();
    for (const a of attrs) { const A = src.attributes[a], n = A.itemSize, out = new Float32Array(tris.length * 3 * n);
      tris.forEach((t, j) => { for (let k = 0; k < 3 * n; k++) out[j * 3 * n + k] = comp(A, t * 3 + Math.floor(k / n), k % n); });
      g.setAttribute(a, new THREE.BufferAttribute(out, n)); }
    if (!tris.length) return { geometry: g, offset: [0, 0, 0], empty: true };
    g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere();
    return { geometry: g, offset: [c.x, c.y, c.z] };
  });
}

// ---------- turrets (one instanced body + one instanced barrel pair for every flagship) ----------
export function turretGeometries() {
  const body = merge([part(cyl(10, 12, 7, 10), 0x6f737a, [0, 3.5, 0]), part(box(16, 8, 14), 0x8a8e96, [0, 11, 0]), part(box(10, 3, 6), 0xff6a3a, [0, 16, 3])]);
  const barrels = merge([part(cyl(1.3, 1.6, 20, 6), 0x55595f, [-3.2, 11, -15], [Math.PI / 2, 0, 0]), part(cyl(1.3, 1.6, 20, 6), 0x55595f, [3.2, 11, -15], [Math.PI / 2, 0, 0])]);
  return { body, barrels };
}

// ---------- shield bubble: fresnel shell + up to 4 impact ripples; uDown 0 → 1 collapses it ----------
export function shieldMaterial(color = 0x7fd4ff) {
  return new THREE.ShaderMaterial({
    name: 'cap-shield', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uDown: { value: 0 }, uHits: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vL;
void main(){ vL = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uDown; uniform vec4 uHits[4]; varying vec3 vN; varying vec3 vV; varying vec3 vL;
void main(){
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
  float bands = 0.5 + 0.5 * sin(vL.y * 18.0 + uTime * 2.2) * sin(vL.x * 9.0 - uTime * 1.3);
  float hit = 0.0;
  for (int i = 0; i < 4; i++) { float age = uTime - uHits[i].w; if (age < 0.0 || age > 1.2) continue; float d = distance(vL, uHits[i].xyz); float ring = abs(d - age * 0.6); hit += smoothstep(0.08, 0.0, ring) * (1.2 - age); }
  float a = (f * 0.55 + bands * f * 0.25 + hit * 0.8) * (1.0 - uDown);
  a += uDown * (1.0 - uDown) * 2.0 * f * (0.5 + 0.5 * sin(vL.y * 40.0 + uTime * 30.0));
  gl_FragColor = vec4(uColor * a, a);
}` });
}
export const SHIELD_GEO = () => new THREE.SphereGeometry(1, 40, 20);

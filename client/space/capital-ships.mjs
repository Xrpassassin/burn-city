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
function part(geo, col, pos, rot = [0, 0, 0], scl = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  M4.compose(V.set(...pos), Q.setFromEuler(E.set(...rot)), S.set(...scl)); g.applyMatrix4(M4);
  const n = g.attributes.position.count, c = new Float32Array(n * 3); CL.set(col);
  for (let i = 0; i < n; i++) { c[i * 3] = CL.r; c[i * 3 + 1] = CL.g; c[i * 3 + 2] = CL.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, n = 10) => new THREE.CylinderGeometry(r1, r2, h, n, 1);
// a dagger wedge: nose at −Z, wide flat stern at +Z, raised spine (Star Destroyer silhouette)
function wedge(L, W, H, Hb) {
  const N = [0, 0, -L / 2], RL = [-W / 2, 0, L / 2], RR = [W / 2, 0, L / 2], T = [0, H, L / 2], B = [0, -Hb, L / 2];
  const tri = [N, RL, T, N, T, RR, N, B, RL, N, RR, B, RL, B, T, T, B, RR, RL, T, B, RR, B, T].flat();
  // (stern drawn as two double-sided pairs so it reads from behind)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3)); return g;
}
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
function buildWedge(cap, lo) {
  const L = cap.len, W = L * .58, H = 78, parts = [], r = rng(11), hull = 0xc4c8cf, dark = 0x8c9098, trim = 0x6d7178;
  parts.push(part(wedge(L, W, H, 42), hull, [0, 0, 0]));
  parts.push(part(wedge(L * .72, W * .46, H * .85, 6), 0xb5b9c0, [0, H * .35, L * .14]));                    // upper tier
  parts.push(part(box(W * .9, 10, 30), trim, [0, -4, L / 2 - 30]));                                         // stern band
  // stepped superstructure toward the stern + bridge tower with its two globes
  for (const [w, h, d, z] of [[160, 34, 150, .2], [120, 30, 110, .3], [84, 28, 70, .36]]) parts.push(part(box(w, h, d), dark, [0, H * .55 + h * .5 + (z - .2) * 120, L * z]));
  // bridge tower stands ON the top step (its top = H*.55 + 28 + .16*120 ≈ 90 m) with 3 m of overlap, so no gap shows (was ~23 m)
  const deck = H * .55 + 28 + .16 * 120, tw = deck + 35 - 3;
  parts.push(part(box(16, 70, 22), dark, [0, tw, L * .36])); parts.push(part(box(110, 14, 30), hull, [0, tw + 38, L * .36]));
  for (const x of [-46, 46]) parts.push(part(new THREE.SphereGeometry(11, 10, 6), 0xd9dde4, [x, tw + 56, L * .36]));
  for (const x of [-120, 0, 120]) parts.push(part(cyl(30, 36, 40, 12), trim, [x, 18, L / 2 + 16], [Math.PI / 2, 0, 0]));   // engine bells
  // ventral hangar frame (opening drawn by the glow layer)
  parts.push(part(box(cap.hw + 30, 26, 26), trim, [cap.hangar[0], cap.hangar[1] + 13, cap.hangar[2] - cap.hh * .2]));   // tall enough to meet the keel (no floating plank)
  greeble(parts, r, lo ? 40 : 110, u => { const z = -L / 2 + 60 + u * (L - 90), w = W / 2 * (z + L / 2) / L, x = (r() * 2 - 1) * w * .75, y = H * (z + L / 2) / L * (1 - Math.abs(x) / Math.max(1, w)); return [x, y - 2, z]; }, v => v < .5 ? dark : trim);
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
const BUILD = { 'proc:wedge': buildWedge, 'proc:carrier': buildCarrier, 'proc:hammer': buildHammer };
export const PROC_MODELS = Object.freeze(Object.keys(BUILD));
// geometry + material for a flagship (procedural now, or the race GLB scaled to the flagship length)
export function buildCapital(cap, { lo = false, race = null } = {}) {
  if (BUILD[cap.model]) return { geometry: BUILD[cap.model](cap, lo), material: hullMaterial(), proc: true };
  const id = cap.model.slice(4), m = race?.get(id);
  if (!m) return { geometry: buildWedge({ ...cap, len: cap.len }, lo), material: hullMaterial(), proc: true, fallback: true };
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

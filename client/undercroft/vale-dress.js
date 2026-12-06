// Dawnmere "vale alive" dressing: dense instanced grass + wildflowers around the hero (toroidal cell grid, only the
// cells that scroll into range are re-scattered), a drifting cloud layer, stars + moon at night, a sun glow, and the
// terrain / water shader detail used by dawnmere.js. Everything is built once when the vale is created (so the vale
// warm-up compiles it; nothing links mid-play), adds no lights, and every material keeps ONE program
// (constants go in uniforms, never into the shader text). Kill switch: ?valefx=0 (the vale as it was).
import * as THREE from 'three';

export const VALEFX = !/[?&]valefx=0(&|$)/.test((globalThis.location && globalThis.location.search) || '');

// per tier: cell size (m), cells per side, clumps per cell, flowers per cell, blades per clump, stars, clouds
export const DRESS_TIER = {
  low: { cell: 6, K: 9, per: 9, fl: 2, blades: 3, stars: 260, clouds: true },
  medium: { cell: 6, K: 13, per: 16, fl: 3, blades: 5, stars: 600, clouds: true },
  high: { cell: 6, K: 17, per: 24, fl: 4, blades: 6, stars: 900, clouds: true },
};
export const dressTier = t => DRESS_TIER[t] || DRESS_TIER.medium;

// grass density + tint per biome (index = BIOME_NAME order: water shore meadow forest hill road crag grove)
export const GRASS_BIOME = {
  water: null, road: null,
  shore: { d: .28, c: [.62, .62, .34] },
  meadow: { d: 1, c: [.42, .62, .22] },
  forest: { d: .55, c: [.30, .48, .17] },
  hill: { d: .45, c: [.52, .56, .30] },
  crag: { d: .12, c: [.46, .50, .34] },
  grove: { d: .5, c: [.24, .42, .15] },
};
export const FLOWER_BIOME = { meadow: .9, shore: .25, hill: .3, forest: .15, grove: .1 };
const FLOWER_COLS = [[1, .86, .25], [1, .9, .62], [.72, .52, .95], [1, .45, .55], [.55, .72, 1], [1, .62, .22]];

// deterministic 0..1 hash (cell + slot), stable across re-scatters so grass never "swims"
export function hcell(ix, iz, i, s = 0) { let n = (ix * 374761393 + iz * 668265263 + i * 2147483647 + s * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }

// which cells the grid should hold for a hero at (px, pz): returns the cell index range; the slot of cell (cx, cz) is
// ((cx mod K), (cz mod K)), so moving one cell only invalidates one row/column of slots
export function cellWindow(px, pz, cell, K) { const h = (K - 1) / 2, cx = Math.floor(px / cell), cz = Math.floor(pz / cell); return { x0: cx - h, z0: cz - h, x1: cx + h, z1: cz + h }; }
export const slotOf = (cx, cz, K) => (((cz % K) + K) % K) * K + (((cx % K) + K) % K);

// scatter one cell's instances: returns [{x,z,y,s,rot,c:[r,g,b]} | null] (null = hidden slot)
export function scatterCell(cx, cz, n, cell, W, kind) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = (cx + hcell(cx, cz, i, 1)) * cell, z = (cz + hcell(cx, cz, i, 2)) * cell, b = W.biomeAt(x, z);
    if (kind === 'grass') {
      const B = GRASS_BIOME[b]; if (!B || hcell(cx, cz, i, 3) > B.d) { out.push(null); continue; }
      const y = W.heightAt(x, z); if (y < W.WATER + .25) { out.push(null); continue; }
      const v = hcell(cx, cz, i, 4), dry = hcell(Math.floor(cx / 5), Math.floor(cz / 5), 0, 9);   // dry / lush patches ~30 m across
      const k = .82 + v * .3, dk = dry > .62 ? (dry - .62) * 1.6 : 0;
      out.push({ x, z, y, s: .7 + v * .65, rot: v * 40, c: [(B.c[0] * k + dk * .22) * .86, (B.c[1] * k + dk * .06) * .86, (B.c[2] * k - dk * .04) * .86] });
    } else {
      const d = FLOWER_BIOME[b] || 0; if (hcell(cx, cz, i, 5) > d) { out.push(null); continue; }
      const y = W.heightAt(x, z); if (y < W.WATER + .3) { out.push(null); continue; }
      const patch = Math.floor(hcell(Math.floor(cx / 3), Math.floor(cz / 3), 0, 11) * FLOWER_COLS.length), v = hcell(cx, cz, i, 6);   // one colour per ~18 m patch
      out.push({ x, z, y, s: .75 + v * .6, rot: v * 30, c: FLOWER_COLS[(patch + (v > .85 ? 1 : 0)) % FLOWER_COLS.length] });
    }
  }
  return out;
}

function bladeClump(n, h = .62) {   // n tapered blades leaning out from the centre; normals point up so the grass lights like the ground
  const pos = [], nrm = [], idx = [];
  for (let b = 0; b < n; b++) {
    const a = b / n * Math.PI * 2 + (b % 2) * .7, r = .08 + (b % 3) * .09, w = .055, lean = .16 + (b % 2) * .1, hh = h * (.75 + (b % 3) * .18);
    const ox = Math.cos(a) * r, oz = Math.sin(a) * r, tx = Math.cos(a + 1.57) * w, tz = Math.sin(a + 1.57) * w, o = pos.length / 3;
    pos.push(ox - tx, 0, oz - tz, ox + tx, 0, oz + tz, ox + Math.cos(a) * lean * .5 + tx * .4, hh * .55, oz + Math.sin(a) * lean * .5 + tz * .4, ox + Math.cos(a) * lean * .5 - tx * .4, hh * .55, oz + Math.sin(a) * lean * .5 - tz * .4, ox + Math.cos(a) * lean, hh, oz + Math.sin(a) * lean);
    for (let k = 0; k < 5; k++) nrm.push(0, 1, 0);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 3, o + 2, o + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); return g;
}
function flowerGeo() {   // a thin stem + a crossed-quad head; 'tip' attribute (0 stem, 1 head) lets the shader colour only the head
  const pos = [], nrm = [], tip = [], idx = []; const q = (pts, t) => { const o = pos.length / 3; for (const p of pts) { pos.push(...p); nrm.push(0, 1, 0); tip.push(t); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const h = .42, s = .065; q([[-.012, 0, 0], [.012, 0, 0], [.012, h, 0], [-.012, h, 0]], 0); q([[0, 0, -.012], [0, 0, .012], [0, h, .012], [0, h, -.012]], 0);
  q([[-s, h, -s], [s, h, -s], [s, h + .02, s], [-s, h + .02, s]], 1); q([[-s, h - .04, 0], [s, h - .04, 0], [s, h + .1, 0], [-s, h + .1, 0]], 1); q([[0, h - .04, -s], [0, h - .04, s], [0, h + .1, s], [0, h + .1, -s]], 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1)); g.setIndex(idx); return g;
}

// sway + distance fade (shrinks to nothing at the edge of the field so cells pop in invisibly) + base darkening
function fieldMat(U, flower) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform float uTime; uniform vec3 uEye; uniform float uFade; uniform float uSway;\nvarying float vH;\n' + (flower ? 'attribute float tip; varying float vTip;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float dd = distance(ip.xz, uEye.xz), fk = clamp((uFade - dd) / (uFade * .3), 0., 1.);
  transformed.y *= fk; transformed.xz *= mix(.4, 1., fk);
  float hy = max(0., position.y); vH = hy / .62;
  float gust = .6 + .4 * sin(uTime * .35 + ip.x * .02 + ip.z * .015);
  transformed.x += sin(uTime * 1.9 + ip.x * .37 + ip.z * .21) * hy * hy * uSway * gust;
  transformed.z += cos(uTime * 1.5 + ip.z * .33 + ip.x * .17) * hy * hy * uSway * .6 * gust;` + (flower ? '\n  vTip = tip;' : ''));
    sh.fragmentShader = 'varying float vH;\n' + (flower ? 'varying float vTip;\n' : '') + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  ${flower ? 'diffuseColor.rgb = mix(vec3(.16, .32, .1), diffuseColor.rgb, vTip);' : 'diffuseColor.rgb *= mix(.45, 1.12, clamp(vH, 0., 1.));'}`);
  };
  m.customProgramCacheKey = () => flower ? 'vale-flowers' : 'vale-grass';
  return m;
}

class Field {
  constructor({ geo, mat, cell, K, per, kind, W }) {
    Object.assign(this, { cell, K, per, kind, W }); this.n = K * K * per;
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = false; this.mesh.name = 'vale-' + kind;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3);
    this.slots = new Array(K * K).fill(null); this.o = new THREE.Object3D(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0); this.queue = []; this.win = null; this.filled = 0;
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, this.zero);
  }
  fillCell(cx, cz) {
    const s = slotOf(cx, cz, this.K), base = s * this.per, list = scatterCell(cx, cz, this.per, this.cell, this.W, this.kind), o = this.o, col = this.mesh.instanceColor;
    for (let i = 0; i < this.per; i++) { const t = list[i]; if (!t) { this.mesh.setMatrixAt(base + i, this.zero); continue; }
      o.position.set(t.x, t.y - .03, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); o.updateMatrix(); this.mesh.setMatrixAt(base + i, o.matrix); col.setXYZ(base + i, t.c[0], t.c[1], t.c[2]); }
    this.slots[s] = cx + ',' + cz; this.filled++;
  }
  // re-scatter only the cells that changed; `budget` cells per call keeps a fast traveller (waystone, ride) from hitching
  update(px, pz, budget = 1e9) {
    const w = cellWindow(px, pz, this.cell, this.K), moved = !this.win || w.x0 !== this.win.x0 || w.z0 !== this.win.z0;
    if (moved) { this.win = w; this.queue = []; for (let cz = w.z0; cz <= w.z1; cz++) for (let cx = w.x0; cx <= w.x1; cx++) if (this.slots[slotOf(cx, cz, this.K)] !== cx + ',' + cz) this.queue.push([cx, cz, (cx * this.cell - px) ** 2 + (cz * this.cell - pz) ** 2]); this.queue.sort((a, b) => a[2] - b[2]); }
    let n = 0; while (this.queue.length && n < budget) { const [cx, cz] = this.queue.shift(); this.fillCell(cx, cz); n++; }
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true; }
    return n;
  }
}

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function cloudTex() {   // soft fbm cumulus, tileable by wrapping the noise lattice
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), img = g.createImageData(N, N);
  const L = (s, x, y) => hcell(((x % s) + s) % s, ((y % s) + s) % s, 0, 77 + s);
  const vn = (x, y, s) => { const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return (L(s, X, Y) * (1 - u) + L(s, X + 1, Y) * u) * (1 - v) + (L(s, X, Y + 1) * (1 - u) + L(s, X + 1, Y + 1) * u) * v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let f = 0, a = .5; for (const s of [4, 8, 16, 32]) { f += vn(x / N * s, y / N * s, s) * a; a *= .5; } const k = Math.max(0, Math.min(1, (f - .43) * 3.6)), i = (y * N + x) * 4, sh = 255 - (1 - k) * 40; img.data[i] = img.data[i + 1] = sh; img.data[i + 2] = Math.min(255, sh + 6); img.data[i + 3] = k * 250; }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}

export function createValeDress({ scene, camera, tier, W, windU }) {
  const T = dressTier(tier), far = camera.far, grp = new THREE.Group(); grp.name = 'vale-dress'; scene.add(grp);
  const U = { uTime: windU, uEye: { value: new THREE.Vector3() }, uFade: { value: (T.K - 1) / 2 * T.cell * .95 }, uSway: { value: .55 } };
  const UF = { uTime: windU, uEye: U.uEye, uFade: U.uFade, uSway: { value: .9 } };
  const grass = new Field({ geo: bladeClump(T.blades), mat: fieldMat(U, false), cell: T.cell, K: T.K, per: T.per, kind: 'grass', W });
  const flowers = new Field({ geo: flowerGeo(), mat: fieldMat(UF, true), cell: T.cell, K: T.K, per: T.fl, kind: 'flower', W });
  grp.add(grass.mesh, flowers.mesh);
  // clouds: one big soft layer that drifts with the wind and takes the sky's colour
  let clouds = null;
  if (T.clouds) {
    const R = far * .92, tex = cloudTex(), alpha = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(.74, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    alpha.colorSpace = THREE.NoColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, alphaMap: alpha, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, color: 0xffffff });
    clouds = new THREE.Mesh(new THREE.CircleGeometry(R, 40).rotateX(Math.PI / 2), m); clouds.renderOrder = -2; clouds.frustumCulled = false; clouds.name = 'vale-clouds'; grp.add(clouds);
  }
  // stars (fixed screen size) on a dome inside the far plane, and a moon opposite the sun
  const sp = new Float32Array(T.stars * 3), sr = far * .86;
  for (let i = 0; i < T.stars; i++) { const u = hcell(i, 0, 0, 31), v = hcell(i, 1, 0, 32), a = u * Math.PI * 2, y = .08 + v * .92, r = Math.sqrt(1 - y * y); sp.set([Math.cos(a) * r * sr, y * sr, Math.sin(a) * r * sr], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe8eeff, size: tier === 'low' ? 1.6 : 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
  stars.frustumCulled = false; stars.renderOrder = -3; stars.name = 'vale-stars'; grp.add(stars);
  const disc = (inner, outer) => canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, inner); gr.addColorStop(.22, inner); gr.addColorStop(.3, outer); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(far * .09, far * .09), new THREE.MeshBasicMaterial({ map: disc('rgba(236,240,255,1)', 'rgba(150,170,230,.18)'), transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 }));
  moon.renderOrder = -2; moon.frustumCulled = false; moon.name = 'vale-moon'; grp.add(moon);
  const glowM = new THREE.MeshBasicMaterial({ map: disc('rgba(255,250,235,1)', 'rgba(255,200,130,.28)'), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const sunG = new THREE.Mesh(new THREE.PlaneGeometry(far * .16, far * .16), glowM); sunG.renderOrder = -2; sunG.frustumCulled = false; sunG.name = 'vale-sun'; grp.add(sunG);
  const D = { grass, flowers, clouds, stars, moon, sunG, grp, T, rescattered: 0 };
  const tmp = new THREE.Vector3(), cc = new THREE.Color(), cw = new THREE.Color();
  D.update = (dt, px, pz, { pal, sunDir, night = 0, rain = 0, fog = 0 } = {}) => {
    U.uEye.value.set(px, 0, pz);
    D.rescattered += grass.update(px, pz, 12) + flowers.update(px, pz, 12);
    const cam = camera.position;
    if (clouds) { clouds.position.set(cam.x, cam.y + 125, cam.z); const off = clouds.material.map.offset; off.x = ((px / (clouds.geometry.parameters.radius * 2 / 3)) + windU.value * .0018) % 1; off.y = (pz / (clouds.geometry.parameters.radius * 2 / 3)) % 1;
      if (pal) { cw.set(pal.horizon); cc.set(0xffffff).lerp(cw, .35 + night * .2).multiplyScalar(1 - night * .82); clouds.material.color.copy(cc); } clouds.material.opacity = Math.min(1, .92 + rain * .4 + fog * .2) * (1 - night * .5); }
    stars.position.copy(cam); stars.material.opacity = Math.max(0, night - .25) * 1.25 * (1 - Math.min(1, rain * 1.4 + fog));
    if (sunDir) {
      tmp.copy(sunDir).normalize().negate(); moon.position.copy(cam).addScaledVector(tmp, far * .8); moon.lookAt(cam); moon.material.opacity = tmp.y > -.05 ? Math.max(0, night - .15) * (1 - rain) : 0;
      tmp.copy(sunDir).normalize(); sunG.position.copy(cam).addScaledVector(tmp, far * .8); sunG.lookAt(cam); const low = 1 - Math.min(1, Math.max(0, tmp.y - .05) / .5);
      sunG.material.opacity = tmp.y > -.06 ? (.35 + low * .55) * (1 - night) * (1 - Math.min(1, rain * 1.5 + fog * .7)) : 0; if (pal) sunG.material.color.set(pal.sun);
    }
    stars.visible = stars.material.opacity > .01; moon.visible = moon.material.opacity > .01; sunG.visible = sunG.material.opacity > .01;   // no draw call for what can't be seen
  };
  // adaptive quality (browser-fit.mjs): shrink the grass/flower fade radius (k 0.5..1 of the tier's radius); blades past it
  // collapse to zero height, so the GPU shades far fewer fragments. A uniform only: no recompile, no re-scatter.
  const fade0 = U.uFade.value; D.setFade = k => { U.uFade.value = fade0 * Math.max(.5, Math.min(1, +k || 1)); return U.uFade.value; };
  D.fadeK = () => U.uFade.value / fade0;
  D.state = () => ({ grass: grass.n, flowers: flowers.n, grassCells: grass.filled, queued: grass.queue.length, stars: +stars.material.opacity.toFixed(2), moon: +moon.material.opacity.toFixed(2), sun: +sunG.material.opacity.toFixed(2), clouds: !!clouds });
  D.dispose = () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.alphaMap && o.material.alphaMap.dispose(); o.material.dispose(); } }); };
  return D;
}

// ---------- terrain + water shader detail (patched into dawnmere.js materials when VALEFX)
const NOISE = `float vdH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vdN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(vdH(i), vdH(i + vec2(1, 0)), f.x), mix(vdH(i + vec2(0, 1)), vdH(i + vec2(1, 1)), f.x), f.y); }`;
// ground: macro + micro colour variation, dry patches, rock on steep slopes, darker wet banks near the waterline
export function dressTerrain(mat, water) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWater = { value: water };
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWP = (modelMatrix * vec4(position, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = 'uniform float uWater; varying vec3 vWP; varying vec3 vWN;\n' + NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 q = vWP.xz; float n1 = vdN(q * .045), n2 = vdN(q * .37), n3 = vdN(q * 2.3);
    diffuseColor.rgb *= .68 + .44 * n1 + .18 * n2 + .1 * n3;
    float dry = smoothstep(.56, .82, vdN(q * .018 + 13.7));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.1, .66), dry * .7);
    float sl = 1. - clamp(vWN.y, 0., 1.), rk = smoothstep(.22, .48, sl + (n2 - .5) * .12);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .38, .34) * (.8 + .4 * n3), rk);
    float bank = 1. - smoothstep(uWater + .2, uWater + 1.6, vWP.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.62, .6, .55), bank * .7); }`);
  };
  mat.customProgramCacheKey = () => 'vale-terrain';
}
// water: moving wave normals, a fresnel tint toward the sky colour, deeper colour away from the shore line
export function dressWater(mat, U) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWP = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = 'uniform float uTime; uniform vec3 uSky; varying vec3 vWP;\n' + NOISE + '\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec2 q = vWP.xz; float t = uTime;
    vec2 g = vec2(sin(q.x * .55 + t * 1.3) + sin(q.x * 1.3 - q.y * .8 + t * 2.1) * .5, cos(q.y * .6 - t * 1.1) + cos(q.y * 1.4 + q.x * .7 + t * 1.7) * .5) * .06;
    g += (vec2(vdN(q * .9 + t * .4), vdN(q * .9 - t * .35 + 5.)) - .5) * .12;
    normal = normalize(normal + (viewMatrix * vec4(g.x, 0., g.y, 0.)).xyz); }`)
      .replace('#include <opaque_fragment>', `{ vec3 V = normalize(cameraPosition - vWP); float fr = pow(1. - clamp(V.y, 0., 1.), 4.);
    outgoingLight = mix(outgoingLight, uSky, clamp(fr * .75, 0., .75)); }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'vale-water';
}

// richer sky keys used when VALEFX: bluer days (the old noon fog was near-white), warmer golden hours, readable moonlit nights
export const SKY_KEYS_FX = [
  { t: 0, zenith: 0x060a1c, horizon: 0x16213e, fog: 0x141d34, sun: 0xb8c8f0, amb: 0x2a3660, hemi: 0.34, dir: 0.16, exp: 0.98 },
  { t: 5.2, zenith: 0x1e2c54, horizon: 0x8a5a62, fog: 0x5a4258, sun: 0xffb48a, amb: 0x463a58, hemi: 0.45, dir: 0.38, exp: 1.0 },
  { t: 6.5, zenith: 0x5c94d4, horizon: 0xf4bf86, fog: 0xd8b494, sun: 0xffd6a0, amb: 0xc8a888, hemi: 0.72, dir: 1.2, exp: 1.1 },
  { t: 8.0, zenith: 0x3f82d6, horizon: 0xb4d0ec, fog: 0xaec6dc, sun: 0xfff0d0, amb: 0xb4c4d8, hemi: 0.86, dir: 1.65, exp: 1.04 },
  { t: 12, zenith: 0x2f72cf, horizon: 0xaccbea, fog: 0xa8c2da, sun: 0xfff6e4, amb: 0xb4c4d8, hemi: 0.84, dir: 2.2, exp: 1.0 },
  { t: 17.2, zenith: 0x2f62ac, horizon: 0xf2b070, fog: 0xd8a888, sun: 0xffc47a, amb: 0xc89870, hemi: 0.72, dir: 1.35, exp: 1.06 },
  { t: 19.0, zenith: 0x1e2c5e, horizon: 0xd0644c, fog: 0x704452, sun: 0xff8040, amb: 0x523448, hemi: 0.42, dir: 0.5, exp: 0.98 },
  { t: 21.5, zenith: 0x080c1e, horizon: 0x18223e, fog: 0x141d34, sun: 0xb8c8f0, amb: 0x283460, hemi: 0.32, dir: 0.16, exp: 0.96 },
  { t: 24, zenith: 0x060a1c, horizon: 0x16213e, fog: 0x141d34, sun: 0xb8c8f0, amb: 0x2a3660, hemi: 0.34, dir: 0.16, exp: 0.98 },
];

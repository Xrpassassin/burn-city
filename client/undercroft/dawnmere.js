// Dawnmere Vale: sky, day/night, streamed terrain, instanced vegetation, and handcrafted POIs.
import * as THREE from 'three';
import * as W from './dawnmere-gen.mjs';
import { ChunkStream } from './chunks.js';
export { VALEFX } from './vale-dress.js';
import { VALEFX, SKY_KEYS_FX, createValeDress, dressTerrain, dressWater } from './vale-dress.js';   // ?valefx=0 = the vale as it was

const COL = [
  [0.07, 0.16, 0.22], // water
  [0.66, 0.58, 0.38], // shore
  [0.40, 0.55, 0.24], // meadow
  [0.22, 0.38, 0.16], // forest
  [0.45, 0.42, 0.36], // hill
  [0.42, 0.33, 0.22], // road
  [0.50, 0.48, 0.44], // crag (Dawnmere 2: Thornback Heights)
  [0.15, 0.30, 0.13], // grove (Dawnmere 2: Eldergrove)
];

function hashColor(ix, iz, c) {
  const n = W.hash2(ix, iz, W.SEED + 4);
  const k = (n - .5) * .12;
  return [Math.min(1, Math.max(0, c[0] + k)), Math.min(1, Math.max(0, c[1] + k * .8)), Math.min(1, Math.max(0, c[2] + k * .5))];
}

const SKY_KEYS = [
  { t: 0, zenith: 0x050814, horizon: 0x0c1224, fog: 0x0b1020, sun: 0xb8c4e0, amb: 0x1a2240, hemi: 0.22, dir: 0.08, exp: 0.85 },
  { t: 5.2, zenith: 0x1a2748, horizon: 0x6a4a58, fog: 0x4a3548, sun: 0xffb48a, amb: 0x3a3048, hemi: 0.4, dir: 0.35, exp: 0.95 },
  { t: 6.5, zenith: 0x6aa0d8, horizon: 0xf0c890, fog: 0xd8b898, sun: 0xffe0b0, amb: 0xc8a888, hemi: 0.7, dir: 1.15, exp: 1.12 },
  { t: 8.0, zenith: 0x5a9adf, horizon: 0xc8dcf0, fog: 0xc4d4e4, sun: 0xfff2d0, amb: 0xb8c8d8, hemi: 0.85, dir: 1.6, exp: 1.05 },
  { t: 12, zenith: 0x4a8ad8, horizon: 0xd8e8f4, fog: 0xd0e0ec, sun: 0xfff8e8, amb: 0xd0dce8, hemi: 1.0, dir: 2.0, exp: 1.02 },
  { t: 17.2, zenith: 0x3a6cb0, horizon: 0xf0b878, fog: 0xe0b090, sun: 0xffcc88, amb: 0xc89870, hemi: 0.7, dir: 1.3, exp: 1.08 },
  { t: 19.0, zenith: 0x1c2a58, horizon: 0xc06050, fog: 0x6a4050, sun: 0xff8844, amb: 0x4a3040, hemi: 0.38, dir: 0.45, exp: 0.95 },
  { t: 21.5, zenith: 0x070a16, horizon: 0x10182c, fog: 0x0c1424, sun: 0xc8d0ee, amb: 0x182038, hemi: 0.2, dir: 0.1, exp: 0.82 },
  { t: 24, zenith: 0x050814, horizon: 0x0c1224, fog: 0x0b1020, sun: 0xb8c4e0, amb: 0x1a2240, hemi: 0.22, dir: 0.08, exp: 0.85 },
];

function lerpHex(a, b, t) {
  const ar = a >> 16, ag = (a >> 8) & 255, ab = a & 255, br = b >> 16, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
const SKY_HEX = new Set(['zenith', 'horizon', 'fog', 'sun', 'amb']);
export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  const KEYS = VALEFX ? SKY_KEYS_FX : SKY_KEYS;
  let i = 0; while (i + 1 < KEYS.length && KEYS[i + 1].t <= h) i++;
  const A = KEYS[i], B = KEYS[i + 1] || KEYS[i];
  const span = (B.t - A.t) || 1, t = (h - A.t) / span;
  const mix = ka => SKY_HEX.has(ka) ? lerpHex(A[ka], B[ka], t) : A[ka] + (B[ka] - A[ka]) * t;
  return { zenith: mix('zenith'), horizon: mix('horizon'), fog: mix('fog'), sun: mix('sun'), amb: mix('amb'), hemi: mix('hemi'), dir: mix('dir'), exp: mix('exp') };
}

function sunDir(hour) {
  const a = ((hour - 6) / 12) * Math.PI; // 6am rise, 6pm set
  return new THREE.Vector3(Math.cos(a * .9 + .2) * 1.1, Math.sin(a), Math.cos(a) * .35);
}

function makeSky() {
  const geo = new THREE.SphereGeometry(1600, 28, 16);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ithren-sky';
  mesh.frustumCulled = false;
  return mesh;
}
function paintSky(mesh, pal) {
  const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
  const zc = new THREE.Color(pal.zenith), hc = new THREE.Color(pal.horizon), nc = new THREE.Color(pal.fog);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 1600;
    const t = Math.min(1, Math.max(0, y * 1.15 + .15));
    const c = hc.clone().lerp(zc, t * t);
    if (y < 0) c.lerp(nc, Math.min(1, -y * 1.4));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

function mergeGeos(geos) {
  const g = new THREE.BufferGeometry();
  let v = 0, iCount = 0;
  for (const x of geos) { x.computeVertexNormals(); v += x.attributes.position.count; iCount += (x.index ? x.index.count : x.attributes.position.count); }
  const pos = new Float32Array(v * 3), nrm = new Float32Array(v * 3), idx = [];
  let base = 0;
  for (const x of geos) {
    const p = x.attributes.position, n = x.attributes.normal;
    pos.set(p.array, base * 3); nrm.set(n.array, base * 3);
    if (x.index) for (let i = 0; i < x.index.count; i++) idx.push(x.index.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    base += p.count;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

function pineGeo() {
  const trunk = new THREE.CylinderGeometry(.14, .22, 1.6, 5); trunk.translate(0, .8, 0);
  const a = new THREE.ConeGeometry(1.15, 2.2, 6); a.translate(0, 2.3, 0);
  const b = new THREE.ConeGeometry(.85, 1.8, 6); b.translate(0, 3.4, 0);
  const c = new THREE.ConeGeometry(.5, 1.3, 6); c.translate(0, 4.4, 0);
  return mergeGeos([trunk, a, b, c]);
}
function oakGeo() {
  const trunk = new THREE.CylinderGeometry(.18, .28, 1.8, 5); trunk.translate(0, .9, 0);
  const a = new THREE.IcosahedronGeometry(1.15, 0); a.translate(0, 2.3, 0);
  const b = new THREE.IcosahedronGeometry(.85, 0); b.translate(.5, 2.1, .3);
  const c = new THREE.IcosahedronGeometry(.7, 0); c.translate(-.45, 2.4, -.2);
  return mergeGeos([trunk, a, b, c]);
}
function rockGeo() { const g = new THREE.DodecahedronGeometry(.7, 0); g.scale(1.1, .7, .9); return g; }
function grassGeo() {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array([-.15, 0, 0, .15, 0, 0, 0, .7, 0,  .05, 0, -.12, -.05, 0, .12, 0, .55, .04]);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  g.computeVertexNormals();
  return g;
}

function instanced(geo, mat, list, yOff = 0) {
  if (!list.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false;
  const o = new THREE.Object3D();
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    o.position.set(t.x, t.y + yOff, t.z);
    o.rotation.set(0, t.rot || 0, 0);
    o.scale.setScalar(t.s || 1);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  }
  m.instanceMatrix.needsUpdate = true;
  return m;
}

function box(mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = false; return m;
}

function house(x, z, y, yaw, pal, inn) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw;
  const wall = new THREE.MeshStandardMaterial({ color: inn ? 0x6a4a32 : 0x7a5a40, roughness: .92 });
  const plaster = new THREE.MeshStandardMaterial({ color: inn ? 0x8a6a4a : 0xc8bba0, roughness: .9 });
  const roofM = new THREE.MeshStandardMaterial({ color: inn ? 0x5a2a1a : 0x4a3020, roughness: .85 });
  const body = box(plaster, 6.4, 3.2, 5.2, 0, 1.6, 0);
  const beam = box(wall, 6.5, .22, 5.3, 0, 3.2, 0);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 2.6, 4), roofM);
  roof.position.y = 4.4; roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, .72);
  const chim = box(new THREE.MeshStandardMaterial({ color: 0x4a3a32, roughness: .9 }), .6, 1.6, .6, 1.8, 4.6, -1.2);
  const door = box(wall, 1.1, 2, .12, 0, 1.05, 2.62);
  const winM = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffc060, emissiveIntensity: 0.35, roughness: .4 });
  const w1 = box(winM, .8, .8, .08, -1.8, 1.8, 2.62);
  const w2 = box(winM, .8, .8, .08, 1.8, 1.8, 2.62);
  g.add(body, beam, roof, chim, door, w1, w2);
  pal.push(winM);
  return g;
}

function buildMouth(y) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x7a7468, roughness: .86 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 1 });
  // door faces north (−Z), sitting against the south scarp
  g.add(box(stone, 5.2, 3.6, 1.6, 0, y + 1.8, 1.2));
  g.add(box(stone, 1.5, 3.8, 2.2, -2.6, y + 1.9, .5));
  g.add(box(stone, 1.5, 3.8, 2.2, 2.6, y + 1.9, .5));
  g.add(box(stone, 5.8, .7, 2.2, 0, y + 3.9, .6));
  g.add(box(dark, 2.2, 2.6, .3, 0, y + 1.5, .3));
  for (let i = 0; i < 5; i++) g.add(box(stone, 2.6 - i * .12, .2, .9, 0, y + .1 + i * .18, -0.8 - i * .55));
  return g;
}
function buildShrine(x, z, y) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const stone = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: .82 });
  g.add(box(stone, 2.2, .35, 2.2, 0, .18, 0));
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(.7, .85, 1.1, 8), stone); plinth.position.y = .9; g.add(plinth);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.45, .35, .28, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: .6 }));
  bowl.position.y = 1.55; g.add(bowl);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffc060 }));
  flame.position.y = 1.85; flame.name = 'ember-flame'; g.add(flame);
  const L = new THREE.PointLight(0xff9a40, 6, 14, 2); L.position.y = 2; g.add(L);
  for (const [dx, dz] of [[-1.4, -1.1], [1.5, -.8], [0.2, 1.5]]) {
    const s = box(stone, .35, 1.6 + Math.abs(dx) * .2, .25, dx, .9, dz); g.add(s);
  }
  return g;
}
function buildCamp(x, z, y) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const cloth = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: .9 });
  const poleM = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: .9 });
  for (const [dx, dz, yaw] of [[-6, -3, .4], [5.5, -2, -.5], [2, 6, 1.1]]) {
    const t = new THREE.Group(); t.position.set(dx, 0, dz); t.rotation.y = yaw;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.8, 2.4, 5), cloth); cone.position.y = 1.2; t.add(cone);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.5, 4), poleM); pole.position.y = 1.25; t.add(pole);
    g.add(t);
  }
  const fire = new THREE.Mesh(new THREE.SphereGeometry(.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff8020 }));
  fire.position.set(0, .4, 0); fire.name = 'camp-fire'; g.add(fire);
  const L = new THREE.PointLight(0xff7020, 8, 16, 2); L.position.set(0, 1.2, 0); g.add(L);
  const crate = box(poleM, .8, .5, .6, 2.2, .25, 1.4); g.add(crate);
  const banner = box(new THREE.MeshStandardMaterial({ color: 0x5a1020, roughness: .8 }), .08, 1.4, .7, -2.8, 1.8, 1.2);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 3.2, 4), poleM); staff.position.set(-2.8, 1.6, 1.2); g.add(staff, banner);
  return g;
}
function buildWaystone(x, z, y) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const stone = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: .7, emissive: 0x1a3048, emissiveIntensity: .35 });
  const menhir = new THREE.Mesh(new THREE.CylinderGeometry(.45, .7, 4.4, 6), stone); menhir.position.y = 2.2; menhir.rotation.y = .3; g.add(menhir);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0x9fd0ff })); cap.position.y = 4.5; g.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, .07, 6, 16), new THREE.MeshBasicMaterial({ color: 0x7ec8ff, transparent: true, opacity: .7 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = .15; ring.name = 'way-ring'; g.add(ring);
  const L = new THREE.PointLight(0x80c8ff, 7, 16, 2); L.position.y = 3.2; g.add(L);
  return g;
}
function well(x, z, y) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const stone = new THREE.MeshStandardMaterial({ color: 0x6a6860, roughness: .9 });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.1, .7, 10), stone); wall.position.y = .35; g.add(wall);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 1.8, 4), new THREE.MeshStandardMaterial({ color: 0x3a2a18 }));
  const post2 = post.clone(); post.position.set(-.9, 1.2, 0); post2.position.set(.9, 1.2, 0);
  const bar = box(post.material, 2, .1, .1, 0, 2.1, 0);
  g.add(post, post2, bar);
  return g;
}

function buildChunkMesh(data, mat) {
  const { tess, ox, oz, heights, biomes } = data, n = tess + 1, step = W.CHUNK / tess;
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [];
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const i = iz * n + ix, x = ox + ix * step, z = oz + iz * step, h = heights[i];
    pos[i * 3] = x; pos[i * 3 + 1] = h; pos[i * 3 + 2] = z;
    const c = hashColor(Math.floor(x), Math.floor(z), COL[biomes[i]] || COL[2]);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    if (ix < tess && iz < tess) {
      const a = iz * n + ix, b = a + 1, c2 = a + n, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'chunk-' + data.cx + '-' + data.cz;
  return mesh;
}

function disposeObj(o) {
  o.traverse(n => {
    if (n.geometry && !(n.geometry.userData && n.geometry.userData.shared)) n.geometry.dispose();
    const mats = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
    for (const m of mats) { if (!m) continue; if (m.userData && m.userData.shared) continue; m.map && m.map.dispose(); m.dispose(); }
  });
}

// ---------- CC0 nature kit (Quaternius Stylized Nature, via poly.pizza): baked parts per model, wind sway, instancing per chunk
const NAT_H = { pine_a: 9, pine_b: 8, oak_a: 6.5, birch_a: 8, bush: 1.3, bush_flower: 1.3, flowers_a: .55, flowers_b: .45, grass_tall: .9, grass_small: .45, rock_l: 2.2, rock_a: 1.1, rock_b: .9, fence: 1.1, cart: 1.6, cart_broken: 1.3, bonfire: .7 };
const SWAY = { pine_a: .012, pine_b: .012, oak_a: .018, birch_a: .02, bush: .05, bush_flower: .05, flowers_a: .22, flowers_b: .22, grass_tall: .2, grass_small: .25 };
export const windU = { value: 0 };
function swayMat(m, k) {
  m = m.clone(); m.userData.shared = true;
  const swayK = { value: k };   // per-material uniform: every nature model shares ONE sway program (a baked constant linked one per model, mid-play)
  m.onBeforeCompile = sh => { sh.uniforms.uTime = windU; sh.uniforms.uSwayK = swayK; sh.vertexShader = 'uniform float uTime; uniform float uSwayK;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ip = vec3(0.0);
#endif
  float sw = uSwayK * max(0.0, position.y) * max(0.0, position.y);
  transformed.x += sin(uTime * 1.7 + ip.x * 0.13 + ip.z * 0.07) * sw;
  transformed.z += cos(uTime * 1.3 + ip.z * 0.11 + ip.x * 0.05) * sw * 0.6;`); };
  m.customProgramCacheKey = () => VALEFX ? 'sway' : 'sway' + k; return m;
}
function toFloat(g) { for (const k of Object.keys(g.attributes)) { const a = g.attributes[k]; if (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.normalized) { const n = a.count, c = a.itemSize, out = new Float32Array(n * c); for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) out[i * c + j] = a.getComponent ? a.getComponent(i, j) : [a.getX, a.getY, a.getZ, a.getW][j].call(a, i); g.setAttribute(k, new THREE.BufferAttribute(out, c)); } } return g; }
export function bakeNature(gltf) {
  const out = {}; if (!gltf) return out;
  for (const node of gltf.scene.children) {
    const name = node.name; if (!NAT_H[name]) continue;
    node.position.set(0, 0, 0); node.updateMatrixWorld(true); const parts = [];
    node.traverse(o => { if (!o.isMesh) return; const g = toFloat(o.geometry.clone()); g.applyMatrix4(o.matrixWorld); parts.push({ g, src: o.material }); });
    if (!parts.length) continue; const box = new THREE.Box3(); for (const p of parts) { p.g.computeBoundingBox(); box.union(p.g.boundingBox); }
    const sc = NAT_H[name] / ((box.max.y - box.min.y) || 1);
    for (const p of parts) {
      p.g.translate(0, -box.min.y, 0); p.g.scale(sc, sc, sc); p.g.computeBoundingSphere(); if (!p.g.attributes.normal) p.g.computeVertexNormals(); p.g.userData.shared = true;
      const map = p.src && p.src.map; if (map) map.anisotropy = 1;
      let m = new THREE.MeshLambertMaterial({ vertexColors: !map && !!p.g.attributes.color, map: map || null, alphaTest: map ? .5 : 0, side: THREE.DoubleSide });
      m.userData.shared = true; if (SWAY[name]) m = swayMat(m, SWAY[name] / Math.max(.4, NAT_H[name] / 4)); p.m = m; delete p.src;
    }
    out[name] = parts;
  }
  if (out.bush_flower) out.bush = out.bush_flower;   // the twisted-tree bush leaves are autumn red; keep the vale green
  return out;
}
function instancedParts(parts, list, group) { if (!parts || !list.length) return; for (const p of parts) { const m = instanced(p.g, p.m, list); if (m) group.add(m); } }
const h1 = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };

export function createVale({ scene, renderer, camera, tier, hour = 6.6, nature = null }) {
  const NAT = bakeNature(nature), lite = tier === 'low', modelTrees = tier === 'high' || /[?&]modeltrees=1/.test((globalThis.location && location.search) || ''), UG_R = lite ? 55 : tier === "high" ? 170 : 90, MT_R = 1;
  const root = new THREE.Group(); root.name = 'dawnmere'; scene.add(root);
  const shared = [];
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, flatShading: false, emissive: 0x0c1408, emissiveIntensity: .18 });
  terrainMat.userData.shared = true; shared.push(terrainMat); if (VALEFX) dressTerrain(terrainMat, W.WATER);
  const pineM = new THREE.MeshStandardMaterial({ color: 0x2a4a28, roughness: .9 }); pineM.userData.shared = true; shared.push(pineM);
  const oakM = new THREE.MeshStandardMaterial({ color: 0x3a5a2a, roughness: .9 }); oakM.userData.shared = true; shared.push(oakM);
  const trunkHint = new THREE.MeshStandardMaterial({ color: 0x4a3824, roughness: .9 }); trunkHint.userData.shared = true; shared.push(trunkHint);
  const rockM = new THREE.MeshStandardMaterial({ color: 0x6a645a, roughness: .92 }); rockM.userData.shared = true; shared.push(rockM);
  const grassM = new THREE.MeshStandardMaterial({ color: 0x4a7a30, roughness: 1, side: THREE.DoubleSide }); grassM.userData.shared = true; shared.push(grassM);
  const geos = { pine: pineGeo(), oak: oakGeo(), rock: rockGeo(), grass: grassGeo() }; for (const g of Object.values(geos)) g.userData.shared = true;
  for (const g of Object.values(geos)) { /* kept until dispose */ }

  const sky = makeSky(); scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xc8d8f0, 0x3a3020, 0.8); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.5); sun.position.set(40, 80, 20); scene.add(sun);
  const amb = new THREE.AmbientLight(0xb8c8d8, 0.25); scene.add(amb);
  if (tier === 'high') { sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.near = 10; sun.shadow.camera.far = 400; sun.shadow.camera.left = sun.shadow.camera.bottom = -80; sun.shadow.camera.right = sun.shadow.camera.top = 80; }

  const waterGeo = new THREE.CircleGeometry(1100, 40); waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x1a4a58, roughness: .12, metalness: .22, transparent: true, opacity: .88 });
  const waterU = { uTime: windU, uSky: { value: new THREE.Color(0x9ab8d8) } };
  if (VALEFX) { waterMat.color.set(0x1d5866); waterMat.roughness = .06; dressWater(waterMat, waterU); }
  const water = new THREE.Mesh(waterGeo, waterMat); water.position.y = W.WATER; water.receiveShadow = true; root.add(water);

  const pois = new THREE.Group(); root.add(pois);
  const mouthY = W.heightAt(W.MOUTH.x, W.MOUTH.z);
  const mouth = buildMouth(0); mouth.position.set(W.MOUTH.x, mouthY, W.MOUTH.z); pois.add(mouth);
  const shrineP = W.POIS.find(p => p.id === 'shrine');
  pois.add(buildShrine(shrineP.x, shrineP.z, W.heightAt(shrineP.x, shrineP.z)));
  const campP = W.POIS.find(p => p.id === 'camp');
  pois.add(buildCamp(campP.x, campP.z, W.heightAt(campP.x, campP.z)));
  const wayP = W.POIS.find(p => p.id === 'waystone');
  pois.add(buildWaystone(wayP.x, wayP.z, W.heightAt(wayP.x, wayP.z)));
  const town = W.POIS.find(p => p.id === 'ashwick');
  const innP = W.POIS.find(p => p.id === 'inn');
  const ty = W.heightAt(town.x, town.z);
  const winMats = [];
  const houses = [
    [town.x + 8, town.z - 6, 0.4, false],
    [town.x - 10, town.z - 8, -0.8, false],
    [town.x + 12, town.z + 10, 2.2, false],
    [town.x - 6, town.z + 14, 3.5, false],
    [innP.x, innP.z, 0.15, true],
  ];
  for (const [hx, hz, yaw, inn] of houses) pois.add(house(hx, hz, W.heightAt(hx, hz), yaw, winMats, inn));
  pois.add(well(town.x, town.z + 2, ty));
  // low fence posts around the green
  const postM = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: .9 });
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2; if (i % 16 === 0) continue;
    const px = town.x + Math.cos(a) * 28, pz = town.z + Math.sin(a) * 22;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, 1.1, 4), postM);
    p.position.set(px, W.heightAt(px, pz) + .55, pz); pois.add(p);
  }

  const far = tier === 'low' ? 620 : tier === 'high' ? 980 : 800;
  camera.far = far; camera.near = .15; camera.updateProjectionMatrix();
  const fogDen = (tier === 'low' ? 0.0035 : tier === 'high' ? 0.0024 : 0.0030) * (VALEFX ? .82 : 1);
  scene.fog = new THREE.FogExp2(0xd8b898, fogDen);
  const fogBase = fogDen;

  const vale = {
    root, hour, tier, scene, renderer, camera, sun, hemi, amb, sky, water, winMats, shared, geos,
    stream: null, enemies: new Map(), interact: [], discovered: {},
    heightAt: W.heightAt, walkable: W.walkable,
    collide: (x, z, r, ox, oz) => W.collide(x, z, r, ox, oz),
  };

  function attachChunk(k, data, built) { /* onLoad hook used by game for enemies */ }
  vale.stream = new ChunkStream({
    tier,
    build: data => {
      const group = new THREE.Group();
      const mesh = buildChunkMesh(data, terrainMat);
      group.add(mesh);
      const pines = data.trees.filter(t => t.kind === 'pine');
      const oaks = data.trees.filter(t => t.kind !== 'pine');
      const has = NAT.pine_a && NAT.bush;
      const mt = new THREE.Group(), pt = new THREE.Group(), ug = new THREE.Group(); mt.name = 'modelTrees'; pt.name = 'procTrees'; ug.name = 'undergrowth'; group.add(mt, pt, ug); group.userData.lod = { mt, pt, ug, cx: data.cx, cz: data.cz };
      { const ip = instanced(geos.pine, pineM, pines); if (ip) pt.add(ip); const io = instanced(geos.oak, oakM, oaks); if (io) pt.add(io); const ir = instanced(geos.rock, rockM, data.rocks, .15); if (ir) pt.add(ir); }
      if (has && modelTrees) {
        // model trees: pines split in two shapes, broadleaves split oak / birch; scale from the generator's size
        const pa = [], pb = [], oa = [], ba = [];
        for (const t of pines) (h1(t.x, t.z, 1) < .5 ? pa : pb).push(t);
        for (const t of oaks) (h1(t.x, t.z, 2) < .55 ? oa : ba).push(t);
        instancedParts(NAT.pine_a, pa, mt); instancedParts(NAT.pine_b, pb, mt); instancedParts(NAT.oak_a, oa, mt); instancedParts(NAT.birch_a, ba, mt);
        const ra = [], rb = [], rl = []; for (const r of data.rocks) { const v = h1(r.x, r.z, 3); (v < .2 ? rl : v < .6 ? ra : rb).push({ ...r, s: (r.s || 1) * (v < .2 ? .7 : 1.1) }); }
        instancedParts(NAT.rock_l, rl, mt); instancedParts(NAT.rock_a, ra, mt); instancedParts(NAT.rock_b, rb, mt);
      }
      mt.visible = false;
      const ig = instanced(geos.grass, grassM, data.grass); if (ig) group.add(ig);
      if (has) {
        // undergrowth: bushes under trees, flowers and tall tufts in the meadows (thinned hard on low)
        const bush = [], bushF = [], flA = [], flB = [], tall = [], tuft = [], keep = lite ? .25 : tier === 'high' ? 1 : .6;
        for (const t of data.trees) { const v = h1(t.x, t.z, 4); if (v < .5 * keep) (v < .18 ? bushF : bush).push({ x: t.x + 2.2 * Math.cos(v * 40), z: t.z + 2.2 * Math.sin(v * 40), y: t.y - .1, s: .8 + v, rot: v * 6.28 }); }
        for (let i = 0; i < data.grass.length; i++) { const g = data.grass[i], v = h1(g.x, g.z, 5); if (v > .2 * keep) continue; const e = { ...g, rot: v * 60, s: .8 + v * 2 }; (v < .05 * keep ? flA : v < .09 * keep ? flB : v < .13 * keep ? tall : tuft).push(e); }
        instancedParts(NAT.bush, bush, ug); instancedParts(NAT.bush_flower, bushF, ug);
        instancedParts(NAT.flowers_a, flA, ug); instancedParts(NAT.flowers_b, flB, ug);
        if (!lite) { instancedParts(NAT.grass_tall, tall, ug); instancedParts(NAT.grass_small, tuft, ug); }
        ug.visible = false;
        group.userData.flowers = flA.concat(flB).slice(0, 24);
      }
      root.add(group);
      return group;
    },
    onLoad: (k, data, built) => { vale._onChunkLoad && vale._onChunkLoad(k, data, built); },
    onUnload: (k, data, built) => {
      vale._onChunkUnload && vale._onChunkUnload(k, data);
      if (built) { root.remove(built); disposeObj(built); }
    },
  });

  vale.interact = [
    { kind: 'mouth', id: 'mouth', x: W.MOUTH.x, z: W.MOUTH.z, r: 4.5, verb: 'Descend', label: 'the Mouth of Vael Ithren' },
    { kind: 'shrine', id: 'shrine', x: shrineP.x, z: shrineP.z, r: 3.2, verb: 'Pray', label: 'at the Wayside Shrine' },
    { kind: 'inn', id: 'inn', x: innP.x, z: innP.z, r: 3.4, verb: 'Talk', label: 'to the keeper of the Pale Hart' },
    { kind: 'waystone', id: 'waystone', x: wayP.x, z: wayP.z, r: 3.4, verb: 'Touch', label: 'the Dawnmere Waystone' },
    { kind: 'villager', id: 'millie', x: town.x + 4, z: town.z + 3, r: 2.6, verb: 'Talk', label: 'to Millie of Ashwick' },
    { kind: 'villager', id: 'harl', x: town.x - 8, z: town.z - 2, r: 2.6, verb: 'Talk', label: 'to Harl the miller' },
  ];

  function applySky() {
    const pal = skyAt(vale.hour);
    paintSky(sky, pal);
    scene.background = new THREE.Color(pal.horizon);
    scene.fog.color.set(pal.fog);
    hemi.color.set(pal.zenith); hemi.groundColor.set(pal.amb); hemi.intensity = pal.hemi * 1.15 + .45;
    sun.color.set(pal.sun); sun.intensity = pal.dir + .35;
    amb.color.set(pal.amb); amb.intensity = pal.hemi * .45 + .28;
    const d = sunDir(vale.hour); sun.position.copy(d).multiplyScalar(180); vale.sunDir = d; vale.fogBase = fogBase;
    vale.night = Math.max(0, Math.min(1, (.55 - pal.dir) / .45));
    const night = pal.dir < .4;
    for (const m of winMats) m.emissiveIntensity = night ? 1.1 : 0.2;
    if (renderer && pal.exp) renderer.toneMappingExposure = pal.exp;
    vale.pal = pal; if (VALEFX) waterU.uSky.value.set(pal.horizon).lerp(new THREE.Color(pal.zenith), .25);
  }
  vale.applySky = applySky;
  applySky();
  // dense grass + flowers, clouds, stars, moon and sun glow (vale-dress.js), built now so the vale warm-up compiles them
  vale.dress = VALEFX ? createValeDress({ scene, camera, tier, W, windU }) : null;

  // place a nature-kit prop (fence, cart, bonfire, rock, bush...) as plain meshes sharing the baked geometry
  vale.prop = (name, x, z, { yaw = 0, s = 1, y = null } = {}) => { const parts = NAT[name]; if (!parts) return null; const g = new THREE.Group(); for (const p of parts) g.add(new THREE.Mesh(p.g, p.m)); g.position.set(x, y == null ? W.heightAt(x, z) : y, z); g.rotation.y = yaw; g.scale.setScalar(s); root.add(g); return g; };
  vale.hasNature = !!NAT.pine_a;
  if (NAT.fence) { for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, a2 = (i + 1) / 26 * Math.PI * 2; if (i === 0 || i === 13) continue; const x0 = town.x + Math.cos(a) * 30, z0 = town.z + Math.sin(a) * 24, x1 = town.x + Math.cos(a2) * 30, z1 = town.z + Math.sin(a2) * 24; vale.prop('fence', (x0 + x1) / 2, (z0 + z1) / 2, { yaw: Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2, s: 1 }); }
    vale.prop('cart', town.x + 16, town.z + 6, { yaw: .6 }); vale.prop('cart_broken', 64, 330, { yaw: 2.1 }); vale.prop('cart', innP.x + 9, innP.z - 4, { yaw: -1.1 }); vale.prop('cart_broken', -300, -205, { yaw: .4 });
    vale.prop('bonfire', campP.x, campP.z, { s: 1.4 }); vale.prop('rock_l', W.MOUTH.x + 12, W.MOUTH.z - 6, { s: 1.6, yaw: 1 }); vale.prop('rock_l', W.MOUTH.x - 11, W.MOUTH.z - 4, { s: 1.3, yaw: 2 }); }
  // distance LOD: model trees only within MT_R chunks (procedural beyond), undergrowth only within UG_R metres of the player
  let lodT = 0; vale.lod = (px, pz) => { if (!vale.stream) return; const C = W.CHUNK; for (const { built } of vale.stream.loaded.values()) { const L = built && built.userData && built.userData.lod; if (!L) continue; const cx = (L.cx + .5) * C - W.HALF, cz = (L.cz + .5) * C - W.HALF, cheb = Math.max(Math.abs(cx - px), Math.abs(cz - pz)) / C, near = L.mt.children.length > 0 && cheb <= MT_R + .5; L.mt.visible = near; L.pt.visible = !near; const dx = Math.max(0, Math.abs(px - cx) - C / 2), dz = Math.max(0, Math.abs(pz - cz) - C / 2); L.ug.visible = Math.hypot(dx, dz) < UG_R; } };
  vale.update = (dt, px, pz) => {
    windU.value += dt; if ((lodT -= dt) <= 0) { lodT = .4; vale.lod(px, pz); }
    vale.hour = (vale.hour + dt / 60 * 0.35) % 24; // ~70 real minutes per in-game day, readable cycle
    applySky();
    vale.stream.setCenter(px, pz);
    sky.position.set(px, 0, pz);
    if (vale.dress) vale.dress.update(dt, px, pz, { pal: vale.pal, sunDir: vale.sunDir, night: vale.night || 0, rain: vale.rain || 0, fog: vale.fogK || 0 });
    water.position.x = px; water.position.z = pz;
    const t = performance.now() * 0.001;
    pois.traverse(o => {
      if (o.name === 'ember-flame' || o.name === 'camp-fire') o.scale.setScalar(.85 + Math.sin(t * 7 + o.position.x) * .18);
      if (o.name === 'way-ring') o.rotation.z = t * .25;
    });
    sun.target.position.set(px, W.heightAt(px, pz), pz);
    if (!sun.target.parent) scene.add(sun.target);
  };

  vale.dispose = () => {
    vale.stream.dispose();
    if (vale.dress) vale.dress.dispose();
    scene.remove(root, sky, hemi, sun, amb);
    if (sun.target.parent) sun.target.parent.remove(sun.target);
    disposeObj(root); disposeObj(sky);
    for (const g of Object.values(geos)) g.dispose();
    for (const m of shared) m.dispose();
    hemi.dispose && hemi.dispose();
  };

  return vale;
}

export function drawWorldMap(cv, vale, player, discovered, quests = []) {
  const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  const world = W.WORLD_M, half = W.HALF;
  const img = ctx.createImageData(w, h);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const x = (px / w) * world - half, z = (py / h) * world - half;
    const b = W.biomeAt(x, z), ht = W.heightAt(x, z);
    const c = COL[W.BIOME_NAME.indexOf(b)] || COL[2];
    const sh = Math.min(1.15, .7 + (ht / 70));
    const i = (py * w + px) * 4;
    img.data[i] = Math.min(255, c[0] * 255 * sh);
    img.data[i + 1] = Math.min(255, c[1] * 255 * sh);
    img.data[i + 2] = Math.min(255, c[2] * 255 * sh);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const toX = x => (x + half) / world * w, toY = z => (z + half) / world * h;
  ctx.font = '11px serif'; ctx.textAlign = 'center';
  for (const p of W.POIS) {
    if (p.id === 'inn' || p.id === 'mirror') continue;
    if (p.id !== 'mouth' && !discovered[p.id]) continue;
    const px = toX(p.x), py = toY(p.z);
    ctx.fillStyle = p.kind === 'camp' ? '#c44' : p.kind === 'village' ? '#ffe08a' : '#e8d8b0';
    ctx.beginPath(); ctx.arc(px, py, 4, 0, 6.28); ctx.fill();
    ctx.strokeStyle = '#21180c'; ctx.stroke();
    ctx.fillStyle = '#21180c'; ctx.fillText(p.n, px, py - 7);
  }
  // active quest targets: gold diamonds
  for (const q of quests) { const px = toX(q.x), py = toY(q.z); ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#e8b030'; ctx.strokeStyle = '#21180c'; ctx.lineWidth = 1.5; ctx.fillRect(-4.5, -4.5, 9, 9); ctx.strokeRect(-4.5, -4.5, 9, 9); ctx.restore(); if (q.label) { ctx.fillStyle = '#5a3a08'; ctx.fillText(q.label, px, py + 16); } }
  if (player) {
    const px = toX(player.x), py = toY(player.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-(player.yaw || 0));
    ctx.fillStyle = '#1c1208'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

export const GEN = W;

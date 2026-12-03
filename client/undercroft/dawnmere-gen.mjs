// Deterministic height, biome, road, river, vegetation, and POI data for Dawnmere Vale.
// Pure functions: no I/O, no DOM, safe to run in a worker or in tests.
export const SEED = 0x1A7E11;
export const CHUNK = 128;
export const WORLD_CHUNKS = 16;
export const WORLD_M = WORLD_CHUNKS * CHUNK; // 2048
export const HALF = WORLD_M / 2;             // 1024
export const WATER = 5.2;
export const TESS = { low: 16, medium: 24, high: 32 };

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
const u32 = n => n >>> 0;

export function hash2(ix, iz, seed = SEED) {
  let n = u32(Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ seed);
  n = u32(Math.imul(n ^ (n >>> 13), 1274126177));
  return n / 4294967296;
}
function fade(t) { return t * t * (3 - 2 * t); }
export function valueNoise(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0, sx = fade(fx), sz = fade(fz);
  const a = hash2(x0, z0, seed), b = hash2(x0 + 1, z0, seed), c = hash2(x0, z0 + 1, seed), d = hash2(x0 + 1, z0 + 1, seed);
  const u = a + (b - a) * sx;
  return u + ((c + (d - c) * sx) - u) * sz;
}
export function fbm(x, z, seed, oct = 5, lac = 2, gain = .5) {
  let a = 0, w = 1, s = 0, f = 1;
  for (let i = 0; i < oct; i++) { a += valueNoise(x * f, z * f, seed + i * 101) * w; s += w; w *= gain; f *= lac; }
  return a / s;
}

// Packed-earth road: mouth → shrine → Ashwick → waystone.
export const ROAD = [[0, 740], [20, 540], [70, 360], [90, 280], [40, 80], [-80, -20], [-180, -80], [-300, -200], [-420, -380]];
// River feeding Mirrorwater, then running east.
export const RIVER = [[-900, -200], [-600, -280], [-400, -400], [-200, -480], [-80, -520], [80, -560], [280, -540], [500, -480], [800, -400]];
export const LAKE = { x: -60, z: -540, rx: 140, rz: 92 };

// ---------- Dawnmere 2 (MMO-style zone pass, Dec 2026): extra roads, towns, a highland ravine, a deep wood, a tarn, rolling downs.
// Kill switch: ?vale2=0 on the page (the chunk worker gets the same query on its URL) restores the original vale exactly;
// the *Base functions below always compute the original terrain so vale-life's camps/caches/grottos never move.
export const VALE2 = !/[?&]vale2=0(&|$)/.test((globalThis.location && globalThis.location.search) || '');
export const ROADS2 = [
  [[90, 280], [200, 292], [300, 300], [400, 200], [455, 40], [460, -190]],   // the East Road: Wayside Shrine → Fernhollow Crossing → Hollow Ford
  [[20, 540], [-150, 575], [-330, 600], [-520, 605]],                        // the Greywatch track: south road → Greywatch Outpost
];
export const HIGHLAND = { x: -770, z: 560, r0: 120, r1: 235, h: 26 };       // Thornback Heights
export const RAVINE = [[-990, 430], [-920, 470], [-840, 520], [-770, 560], [-690, 610], [-610, 645], [-520, 668]];
export const ARENA = { x: -770, z: 560, r: 40 };                            // the ravine widens into the Thornmother's hollow
export const GROVE = { x: 520, z: 430, r: 210 };                            // Eldergrove: the deep wood around the Redcap Hideout
export const DOWNS = { x0: 220, x1: 960, z0: 560, z1: 960 };               // Barrowdown: gentle rolling hills in the south-east
export const TARN = { x: 560, z: 170, rx: 56, rz: 40 };                    // Stillwater Tarn

function distPoly(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
export function roadDistBase(x, z) { return distPoly(x, z, ROAD); }
export function roadDist(x, z) { let d = distPoly(x, z, ROAD); if (VALE2) for (const r of ROADS2) { const e = distPoly(x, z, r); if (e < d) d = e; } return d; }
export function ravineDist(x, z) { return distPoly(x, z, RAVINE); }
export function riverDist(x, z) { return distPoly(x, z, RIVER); }

export const POIS_BASE = [
  { id: 'mouth', n: 'Mouth of Vael Ithren', kind: 'ruin', x: 0, z: 720, r: 18, discover: 28, pad: 36, h: 22, mark: 'ruin' },
  { id: 'shrine', n: 'Wayside Shrine of the Ember', kind: 'shrine', x: 90, z: 280, r: 10, discover: 24, pad: 16, h: 14, mark: 'shrine' },
  { id: 'ashwick', n: 'Ashwick', kind: 'village', x: -180, z: -80, r: 42, discover: 70, pad: 48, h: 13.5, mark: 'town' },
  { id: 'inn', n: 'The Pale Hart', kind: 'inn', x: -200, z: -56, r: 12, discover: 22, pad: 16, h: 13.6, mark: 'inn' },
  { id: 'camp', n: 'Hollow Ford Camp', kind: 'camp', x: 460, z: -220, r: 22, discover: 36, pad: 40, h: 16, mark: 'camp' },
  { id: 'waystone', n: 'Dawnmere Waystone', kind: 'waystone', x: -420, z: -380, r: 10, discover: 26, pad: 16, h: 16, mark: 'way' },
  { id: 'mirror', n: 'Mirrorwater', kind: 'lake', x: -60, z: -540, r: 30, discover: 90, pad: 0, h: WATER + 1, mark: 'lake' },
];
export const POIS2 = [
  { id: 'crossing', n: 'Fernhollow Crossing', kind: 'village', x: 300, z: 300, r: 40, discover: 72, pad: 56, h: 18, mark: 'town', v2: 1 },
  { id: 'outpost', n: 'Greywatch Outpost', kind: 'outpost', x: -540, z: 600, r: 24, discover: 50, pad: 36, h: 17.5, mark: 'town', v2: 1 },
  { id: 'hideout', n: 'Redcap Hideout', kind: 'camp', x: 380, z: 470, r: 22, discover: 44, pad: 30, h: 15, mark: 'camp', v2: 1 },
  { id: 'den', n: 'Ashmane\u2019s Den', kind: 'den', x: -690, z: 110, r: 16, discover: 36, pad: 22, h: 19.5, mark: 'camp', v2: 1 },
  { id: 'ravine', n: 'Thornback Ravine', kind: 'ravine', x: -770, z: 560, r: 30, discover: 52, pad: 0, h: 17, mark: 'ruin', v2: 1 },
  { id: 'tarn', n: 'Stillwater Tarn', kind: 'lake', x: 560, z: 170, r: 26, discover: 64, pad: 0, h: WATER + 1, mark: 'lake', v2: 1 },
];
export const POIS = VALE2 ? POIS_BASE.concat(POIS2) : POIS_BASE;

export function chunkKey(cx, cz) { return cx + ',' + cz; }
export function chunkOf(x, z) { return [Math.floor((x + HALF) / CHUNK), Math.floor((z + HALF) / CHUNK)]; }
export function chunkOrigin(cx, cz) { return [cx * CHUNK - HALF, cz * CHUNK - HALF]; }
export function inBoundsChunk(cx, cz) { return cx >= 0 && cz >= 0 && cx < WORLD_CHUNKS && cz < WORLD_CHUNKS; }
export function loadRadius(tier) { return tier === 'low' ? 2 : tier === 'high' ? 4 : 3; }
export function chunksInRadius(cx, cz, r) {
  const out = [];
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) if (inBoundsChunk(x, z)) out.push([x, z, Math.max(Math.abs(x - cx), Math.abs(z - cz))]);
  return out;
}

const smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
function ridged(x, z, seed, oct = 4) { let a = 0, w = 1, s = 0, f = 1; for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(valueNoise(x * f, z * f, seed + i * 31) * 2 - 1); a += n * n * w; s += w; w *= .5; f *= 2.1; } return a / s; }
// Dawnmere 2 landforms, applied before the lake/river/road/pad shaping so roads and town pads still flatten over them.
function vale2Height(x, z, h) {
  // Thornback Heights: a ridged rocky highland, cut through by a narrow ravine that widens into an arena
  const hd = Math.hypot(x - HIGHLAND.x, z - HIGHLAND.z);
  if (hd < HIGHLAND.r1) {
    const m = smooth((HIGHLAND.r1 - hd) / (HIGHLAND.r1 - HIGHLAND.r0));
    let add = m * (HIGHLAND.h * (.55 + .45 * ridged(x / 95, z / 95, SEED + 501)));
    const rd = ravineDist(x, z), ad = Math.hypot(x - ARENA.x, z - ARENA.z), w = 7 + 15 * Math.exp(-(ad * ad) / (ARENA.r * ARENA.r));
    if (rd < w + 16) { const k = rd < w ? 0 : smooth((rd - w) / 16); add *= k; }
    h += add;
  }
  // Barrowdown: gentle rolling downs (low, long swells)
  if (x > DOWNS.x0 && x < DOWNS.x1 && z > DOWNS.z0 && z < DOWNS.z1) {
    const m = smooth(Math.min(x - DOWNS.x0, DOWNS.x1 - x, z - DOWNS.z0, DOWNS.z1 - z) / 120);
    h += m * (Math.sin(x / 61 + Math.cos(z / 97) * 1.7) * 2.6 + (fbm(x / 140, z / 140, SEED + 611, 3) - .5) * 9);
  }
  // Stillwater Tarn: a small reedy bowl below the waterline
  const tx = (x - TARN.x) / TARN.rx, tz = (z - TARN.z) / TARN.rz, te = tx * tx + tz * tz;
  if (te < 1.15) { const bowl = te < .7 ? 2.6 : WATER + (te - .7) / .45 * 7.5; h = Math.min(h, bowl); }
  return h;
}

function rawHeight(x, z, v2 = VALE2) {
  const nx = x / 420, nz = z / 420;
  let h = 22 + (fbm(nx, nz, SEED, 5) - .5) * 34 + (fbm(x / 150, z / 150, SEED + 7, 3) - .5) * 10;
  const south = clamp((z - 380) / 420, 0, 1);
  h += south * south * 16;
  const bx = (x + 80) / 720, bz = (z + 140) / 820;
  h -= Math.exp(-(bx * bx + bz * bz)) * 7;
  if (v2) h = vale2Height(x, z, h);
  const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz, le = lx * lx + lz * lz;
  if (le < 1.12) {
    const bowl = le < 0.8 ? 2.3 : WATER + (le - 0.8) / 0.32 * 9;
    h = Math.min(h, bowl);
  }
  const rd = riverDist(x, z);
  if (rd < 14) h = Math.min(h, WATER + 1.4 + (rd / 14) * 5);
  if (rd < 6) h = Math.min(h, WATER - 1.0 + (rd / 6) * 2.2);
  const ro = v2 ? roadDist(x, z) : roadDistBase(x, z);
  if (ro < 9) {
    const pad = Math.max(WATER + 3.6, 12);
    const t = 1 - ro / 9;
    h = Math.max(h, pad) * t + h * (1 - t);
  }
  for (const p of (v2 ? POIS : POIS_BASE)) {
    if (!p.pad) continue;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.pad) {
      const t = 1 - d / p.pad, s = t * t * (3 - 2 * t);
      h = p.h * s + h * (1 - s);
      h = Math.max(h, WATER + 2.8);
    }
  }
  const ex = Math.max(0, Math.abs(x) - (HALF - 90)) / 90;
  const ez = Math.max(0, Math.abs(z) - (HALF - 90)) / 90;
  h += Math.max(ex, ez) * Math.max(ex, ez) * 48;
  return h;
}

export function heightAt(x, z) { return rawHeight(x, z); }
// the original (pre-Dawnmere 2) terrain, whatever the flag: vale-life places its camps/caches/grottos from these
export function heightAtBase(x, z) { return rawHeight(x, z, false); }

function slopeOf(H, x, z, s) { return Math.hypot(H(x + s, z) - H(x - s, z), H(x, z + s) - H(x, z - s)) / (2 * s); }
export function slopeAt(x, z, s = 1.5) { return slopeOf(heightAt, x, z, s); }

const BIOME = { water: 0, shore: 1, meadow: 2, forest: 3, hill: 4, road: 5, crag: 6, grove: 7 };
export const BIOME_NAME = ['water', 'shore', 'meadow', 'forest', 'hill', 'road', 'crag', 'grove'];
export const TOWNS2 = POIS2.filter(p => p.kind === 'village' || p.kind === 'outpost');

function biomeOf(x, z, v2) {
  const H = v2 ? heightAt : heightAtBase, h = H(x, z), sl = slopeOf(H, x, z, 1.5), ro = v2 ? roadDist(x, z) : roadDistBase(x, z), rv = riverDist(x, z);
  if (h < WATER) return 'water';
  if (ro < 5.5 && h > WATER + 1) return 'road';
  if (h < WATER + 1.5 || rv < 14) return 'shore';
  const nearTown = Math.hypot(x + 180, z + 80) < 70 || Math.hypot(x, z - 720) < 40 || (v2 && TOWNS2.some(t => Math.hypot(x - t.x, z - t.z) < t.pad + 14));
  if (v2) {
    const hd = Math.hypot(x - HIGHLAND.x, z - HIGHLAND.z);
    if (hd < HIGHLAND.r1 - 30 && (sl > .55 || h > 37)) return 'crag';
    if (v2 && Math.hypot((x - TARN.x) / TARN.rx, (z - TARN.z) / TARN.rz) < 1.35) return 'shore';
  }
  if (sl > .85 || h > 46) return 'hill';
  const moist = fbm(x / 210, z / 210, SEED + 99, 4);
  if (v2 && !nearTown) {
    const gd = Math.hypot(x - GROVE.x, z - GROVE.z);
    if (gd < GROVE.r) { const bias = .16 * smooth((GROVE.r - gd) / 70); if (moist + bias > .62 && h < 42 && ro > 12 && sl < .6) return 'grove'; if (moist + bias > .5 && h < 42 && ro > 12 && sl < .6) return 'forest'; }
  }
  if (!nearTown && moist > .54 && h < 40 && ro > 16 && sl < .55) return 'forest';
  return 'meadow';
}
export function biomeAt(x, z) { return biomeOf(x, z, VALE2); }
export function biomeAtBase(x, z) { return biomeOf(x, z, false); }

export function walkable(x, z) {
  if (Math.abs(x) > HALF - 10 || Math.abs(z) > HALF - 10) return false;
  const h = heightAt(x, z);
  if (h < WATER - .15) return false;
  if (slopeAt(x, z) > 1.35) return false;
  return true;
}

export function collide(x, z, r = .4, ox = x, oz = z) {
  if (walkable(x, z)) return [x, z];
  if (walkable(x, oz)) return [x, oz];
  if (walkable(ox, z)) return [ox, z];
  return [ox, oz];
}

function density(tier) {
  if (tier === 'low') return { tree: .4, rock: .35, grass: .18 };
  if (tier === 'high') return { tree: 1, rock: .85, grass: 1 };
  return { tree: .7, rock: .55, grass: .55 };
}

export function propsForChunk(cx, cz, tier = 'medium') {
  const dens = density(tier);
  const [ox, oz] = chunkOrigin(cx, cz);
  const trees = [], rocks = [], grass = [];
  const step = 8;
  for (let z = 4; z < CHUNK - 4; z += step) for (let x = 4; x < CHUNK - 4; x += step) {
    const wx = ox + x + (hash2(cx * 17 + x, cz * 13 + z, SEED + 3) - .5) * 5;
    const wz = oz + z + (hash2(cx * 11 + x, cz * 19 + z, SEED + 5) - .5) * 5;
    const b = biomeAt(wx, wz), h = heightAt(wx, wz), sl = slopeAt(wx, wz);
    if (b === 'water' || b === 'road' || sl > .7) continue;
    if (POIS.some(p => p.pad && Math.hypot(wx - p.x, wz - p.z) < p.pad * .85)) continue;
    const rnd = hash2(Math.floor(wx), Math.floor(wz), SEED + 21);
    if (b === 'forest' && rnd < .72 * dens.tree) trees.push({ x: wx, z: wz, y: h, kind: rnd > .5 ? 'pine' : 'oak', s: .8 + hash2(x, z, SEED + 8) * .7, rot: rnd * 6.28 });
    else if (b === 'grove' && rnd < .9 * dens.tree) trees.push({ x: wx, z: wz, y: h, kind: rnd > .35 ? 'oak' : 'pine', s: 1 + hash2(x, z, SEED + 8) * .8, rot: rnd * 6.28 });
    else if (b === 'crag' && rnd < .1 * dens.tree) trees.push({ x: wx, z: wz, y: h, kind: 'pine', s: .6 + rnd * .5, rot: rnd * 6.28 });
    else if (b === 'meadow' && rnd < .08 * dens.tree) trees.push({ x: wx, z: wz, y: h, kind: 'oak', s: .7 + rnd * .5, rot: rnd * 6.28 });
    else if (b === 'hill' && rnd < .2 * dens.tree) trees.push({ x: wx, z: wz, y: h, kind: 'pine', s: .7 + rnd * .4, rot: rnd * 6.28 });
    const rr = hash2(Math.floor(wx) + 3, Math.floor(wz), SEED + 31);
    if (((b === 'hill' || b === 'shore' || b === 'meadow') && rr < .16 * dens.rock) || (b === 'crag' && rr < .42 * dens.rock)) rocks.push({ x: wx + 1.2, z: wz - .8, y: h, s: .4 + rr * 1.1, rot: rr * 6.28 });
  }
  if (dens.grass > 0) {
    const gs = tier === 'low' ? 14 : tier === 'high' ? 7 : 10;
    for (let z = 2; z < CHUNK - 2; z += gs) for (let x = 2; x < CHUNK - 2; x += gs) {
      const wx = ox + x + hash2(x, z + cz, SEED + 41) * 3, wz = oz + z + hash2(x + cx, z, SEED + 42) * 3;
      const b = biomeAt(wx, wz), h = heightAt(wx, wz);
      if (b === 'meadow' || b === 'forest' || b === 'shore' || b === 'grove') {
        const g = hash2(Math.floor(wx), Math.floor(wz), SEED + 44);
        if (g < dens.grass * (b === 'meadow' ? .9 : .45)) grass.push({ x: wx, z: wz, y: h, s: .6 + g * .7 });
      }
    }
  }
  return { trees, rocks, grass };
}

export function enemiesForChunk(cx, cz) {
  const [ox, oz] = chunkOrigin(cx, cz);
  const mx = ox + CHUNK / 2, mz = oz + CHUNK / 2;
  const out = [];
  const camp = POIS.find(p => p.id === 'camp');
  const containsCamp = Math.abs(camp.x - mx) < CHUNK / 2 + camp.r && Math.abs(camp.z - mz) < CHUNK / 2 + camp.r;
  if (containsCamp && Math.hypot(mx - camp.x, mz - camp.z) < CHUNK) {
    const spots = [[-6, -4], [5, -3], [1, 7], [-8, 5]];
    for (let i = 0; i < spots.length; i++) {
      const x = camp.x + spots[i][0], z = camp.z + spots[i][1];
      out.push({ k: 'skeleton', x, z, y: heightAt(x, z), home: 'camp' });
    }
    return out;
  }
  if (POIS.some(p => p.id !== 'camp' && p.id !== 'mirror' && Math.hypot(mx - p.x, mz - p.z) < (p.pad || 20) + 40)) return out;
  const b = biomeAt(mx, mz);
  if (b === 'water' || b === 'road') return out;
  const rnd = hash2(cx, cz, SEED + 77);
  if (rnd > .62 && (b === 'forest' || b === 'hill' || b === 'grove' || b === 'crag')) {
    const n = rnd > .88 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = mx + (hash2(cx, cz + i, SEED + 80) - .5) * 40;
      const z = mz + (hash2(cx + i, cz, SEED + 81) - .5) * 40;
      if (!walkable(x, z) || POIS.some(p => Math.hypot(x - p.x, z - p.z) < (p.discover || 24))) continue;
      out.push({ k: rnd * i > .4 ? 'skeleton' : 'wraith', x, z, y: heightAt(x, z), home: 'wild' });
    }
  }
  return out;
}

export function buildChunkData(cx, cz, tier = 'medium', lod = 0) {
  const tess = Math.max(8, (TESS[tier] || TESS.medium) >> lod);
  const [ox, oz] = chunkOrigin(cx, cz);
  const n = tess + 1, heights = new Float32Array(n * n), biomes = new Uint8Array(n * n);
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const x = ox + ix * (CHUNK / tess), z = oz + iz * (CHUNK / tess);
    const i = iz * n + ix;
    heights[i] = heightAt(x, z);
    biomes[i] = BIOME[biomeAt(x, z)] ?? 2;
  }
  const props = propsForChunk(cx, cz, tier);
  const enemies = enemiesForChunk(cx, cz);
  return { cx, cz, tess, ox, oz, heights, biomes, ...props, enemies };
}

export function residentBudget(tier) {
  const r = loadRadius(tier);
  const n = chunksInRadius(8, 8, r).length;
  const tess = TESS[tier] || TESS.medium;
  const verts = (tess + 1) * (tess + 1);
  const terrainBytes = n * verts * (3 + 3 + 3) * 4;
  const sample = propsForChunk(8, 8, tier);
  return { chunks: n, radius: r, tess, terrainMB: +(terrainBytes / 1048576).toFixed(2), sampleTrees: sample.trees.length, sampleGrass: sample.grass.length };
}

export function discoverPoi(x, z, known = {}) {
  const found = [];
  for (const p of POIS) {
    if (known[p.id]) continue;
    if (Math.hypot(x - p.x, z - p.z) <= p.discover) found.push(p.id);
  }
  return found;
}

export const MOUTH = POIS.find(p => p.id === 'mouth');
export const SPAWN_YAW = Math.PI; // face north (−Z) as you leave the mouth

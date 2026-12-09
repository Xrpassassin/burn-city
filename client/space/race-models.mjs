// NPC race / convoy ship MODEL REGISTRY. One entry per ship id: swap `file` (and optionally `lo`) to drop in a new GLB;
// nothing else changes. `ship` instead of `file` reuses a hull from the Space War pack (ships.glb); `fallback` is the
// Space War pack model drawn while loading, on a load error, or with ?racemodels=0.
// GLB rules (scripts/space-races/bake.mjs makes them): one mesh / one primitive, nose −Z after any registry correction, centred, real length baked in,
// KHR_mesh_quantization, WebP textures, no Draco/meshopt decoder (City CSP). Sources + licences: assets/space/races/SOURCES.md.
import * as THREE from 'three';
import { shipFill, raceNoseQuat } from './space-ship-models.mjs';

export const RACE_DIR = new URL('../assets/space/races/', import.meta.url);
const R = (race, role, name, file, lo, fallback, extra = {}) => Object.freeze({ race, role, name, file, lo, fallback, ...extra });
export const RACE_MODELS = Object.freeze({
  // the Vorr (alien hive)
  'vorr-stinger': R('vorr', 'fighter', 'Vorr Stinger', 'vorr-stinger.glb', null, 'rai-dart'),
  'vorr-reaver': R('vorr', 'gunship', 'Vorr Reaver', 'vorr-reaver.glb', null, 'cor-brute'),
  'vorr-hive': R('vorr', 'capital', 'Vorr Hive Carrier', 'vorr-hive.glb', 'vorr-hive-lo.glb', 'syn-dread'),
  // the Lattice (machine consensus)
  'lattice-drone': R('lattice', 'drone', 'Lattice Drone', 'lattice-drone.glb', null, 'syn-lancer'),
  'lattice-sentinel': R('lattice', 'sentinel', 'Lattice Sentinel', 'lattice-sentinel.glb', 'lattice-sentinel-lo.glb', 'rai-hex'),
  'lattice-capital': R('lattice', 'capital', 'Lattice Spire Warden', 'lattice-capital.glb', 'lattice-capital-lo.glb', 'vanguard'),
  // convoy freighters (one look per convoy, races-core CONVOYS[].freighter) + escorts reusing Space War hulls
  'frt-star': R(null, 'freighter', 'League Star Freighter', 'frt-star.glb', 'frt-star-lo.glb', 'prospector'),
  'frt-bulk': R(null, 'freighter', 'Covenant Bulk Hauler', 'frt-bulk.glb', null, 'prospector'),
  'frt-felipe': R(null, 'freighter', 'Covenant Ore Barge', 'frt-felipe.glb', null, 'prospector'),
  'frt-old': R(null, 'freighter', 'Corsair Blockade Runner', 'frt-old.glb', null, 'prospector'),
  'frt-flatbed': R(null, 'freighter', 'Vorr Relic Hauler', 'frt-flatbed.glb', 'frt-flatbed-lo.glb', 'prospector'),
  'frt-rigger': R(null, 'freighter', 'Lattice G9 Rigger', 'frt-rigger.glb', 'frt-rigger-lo.glb', 'prospector'),
  'lea-escort': R('league', 'escort', 'League Escort', null, null, 'talon', { ship: 'talon' }),
  'cov-escort': R('covenant', 'escort', 'Covenant Escort', null, null, 'warden', { ship: 'warden' }),
});
export const RACE_MODELS_ON = (() => { try { return new URLSearchParams(location.search).get('racemodels') !== '0'; } catch { return true; } })();
export const raceFile = (id, lo) => { const m = RACE_MODELS[id]; return m?.file ? (lo && m.lo ? m.lo : m.file) : null; };

// Nose correction from the shared orientation registry (space-ship-models.mjs RACE_NOSE_OFFSET), applied once in model
// space when the race GLB loads, so flight, convoys and combat all keep the same −Z nose (a pack-hull fallback is untouched).
export function alignRaceGeometry(id, geo) {
  const q = raceNoseQuat(id);
  if (q) geo.applyQuaternion(q);
  return geo;
}
let pending = null;
// resolves Map id → { geometry, material, length } for every registry entry that has its own file (others resolve to the pack)
export function loadRaceModels({ lo = false } = {}) {
  if (pending) return pending;
  pending = (async () => {
    const out = new Map(); if (!RACE_MODELS_ON) return out;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const L = new GLTFLoader();
    await Promise.all(Object.keys(RACE_MODELS).map(async id => {
      const f = raceFile(id, lo); if (!f) return;
      try {
        const g = await L.loadAsync(new URL(f, RACE_DIR).href); g.scene.updateMatrixWorld(true);
        let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; }); if (!mesh) return;
        const geo = mesh.geometry;
        for (const k of ['position', 'normal']) { const a = geo.attributes[k]; if (a && !(a.array instanceof Float32Array)) { const fa = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { fa[i * 3] = a.getX(i); fa[i * 3 + 1] = a.getY(i); fa[i * 3 + 2] = a.getZ(i); } geo.setAttribute(k, new THREE.BufferAttribute(fa, 3)); } }
        const c = geo.attributes.color; if (c && !(c.array instanceof Float32Array)) { const fa = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) { fa[i * 3] = c.getX(i); fa[i * 3 + 1] = c.getY(i); fa[i * 3 + 2] = c.getZ(i); } geo.setAttribute('color', new THREE.BufferAttribute(fa, 3)); }
        geo.applyMatrix4(mesh.matrixWorld); alignRaceGeometry(id, geo); geo.computeBoundingSphere();
        const m = mesh.material; if (geo.attributes.color) m.vertexColors = true;
        const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
        out.set(id, { geometry: geo, material: shipFill(m, m.map ? (m.emissiveMap ? 'race-hero' : 'race-tex') : 'race-vc'), length: box.max.z - box.min.z });
      } catch (e) { console.warn('race model', id, e?.message || e); }
    }));
    return out;
  })();
  return pending;
}
// the model a Space War enemy type / race ship draws with: own GLB if loaded, else the pack hull
export function resolveModel(id, packModels, raceModels) { const m = RACE_MODELS[id]; if (!m) return packModels.get(id) || null; return raceModels?.get(id) || packModels.get(m.ship || m.fallback) || null; }

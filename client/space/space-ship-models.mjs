// Space War ship models (open-source hulls; sources + licences in client/assets/space/ships/SOURCES.md and city-credits.html).
// One GLB per tier (ships.glb desktop, ships-lo.glb phone/low), quantised (KHR_mesh_quantization, no decoder: the City CSP
// allows no WebAssembly, so EXT_meshopt_compression is not used) with WebP textures, one mesh per ship id
// (nose toward -Z, centred, real length baked in). Every ship draws as an InstancedMesh (one draw per model type) with one of
// TWO shared programs: 'ship-q' (base colour map: the Quaternius hulls) and 'ship-hero' (base + emissive [+ normal on desktop]:
// the two CC-BY hero hulls). Kill switch: ?shipmodels=0 keeps the procedural meshes from #786.
import * as THREE from 'three';
import { P2, WEAR, WEAR_SCALE, WEAR_VS_DECL, WEAR_VS, WEAR_FS_DECL, WEAR_FS_MAP, WEAR_FS_ROUGH } from './polish2.mjs';

export const SHIP_MODELS_ON = (() => { try { return new URLSearchParams(location.search).get('shipmodels') !== '0'; } catch { return true; } })();
export const SHIP_DIR = new URL('../assets/space/ships/', import.meta.url);
// wingmen fly their class; player hulls fly their own model (cb1 keeps the CB1 GLB from city-space.mjs)
export const ALLY_MODEL = Object.freeze({ fighter: 'talon', interceptor: 'raptor', gunship: 'warden', support: 'mender' });
export const HULL_MODEL = Object.freeze({ talon: 'talon', raptor: 'raptor', prospector: 'prospector', warden: 'warden', mender: 'mender', vanguard: 'vanguard',
  striker: 'striker', zenith: 'zenith' });
// one silhouette per enemy type, faction colour variant baked into the texture
export const ENEMY_MODEL = Object.freeze({ 'cor-skiff': 'cor-skiff', 'cor-brute': 'cor-brute', 'rai-dart': 'rai-dart', 'rai-hex': 'rai-hex', 'syn-lancer': 'syn-lancer', 'syn-dread': 'syn-dread',
  // NPC races + convoys: ids in client/space/race-models.mjs (own GLB or a pack hull fallback)
  'vorr-stinger': 'vorr-stinger', 'vorr-reaver': 'vorr-reaver', 'lattice-drone': 'lattice-drone', 'lattice-sentinel': 'lattice-sentinel', 'lea-escort': 'lea-escort', 'cov-escort': 'cov-escort',
  'frt-star': 'frt-star', 'frt-bulk': 'frt-bulk', 'frt-felipe': 'frt-felipe', 'frt-old': 'frt-old', 'frt-flatbed': 'frt-flatbed', 'frt-rigger': 'frt-rigger' });
export const MODEL_IDS = Object.freeze(['talon', 'raptor', 'prospector', 'warden', 'mender', 'vanguard', 'striker', 'zenith', 'cor-skiff', 'cor-brute', 'rai-dart', 'rai-hex', 'syn-lancer', 'syn-dread']);
// fallback hangar thumbnails (?shipportraits=0): one 1152x128 strip (hull-thumbs.webp) captured from ship-portraits.mjs, 128 px per cell
export const THUMB_ORDER = Object.freeze(['cb1', 'talon', 'raptor', 'prospector', 'warden', 'mender', 'vanguard', 'striker', 'zenith']);
export const thumbStyle = id => { const i = THUMB_ORDER.indexOf(id); return i < 0 ? null : `background:url(${new URL('hull-thumbs.webp', SHIP_DIR).href}) ${(i * 100 / (THUMB_ORDER.length - 1)).toFixed(3)}% 0/${THUMB_ORDER.length * 100}% 100% no-repeat`; };
export const shipFile = lo => lo ? 'ships-lo.glb' : 'ships.glb';

// cheap fill + rim in the same pass (the City env is a dim night studio; same trick as CB1's 'cb1fill'), no lights added
const FILL = { value: .32 };
function fill(m, key) {
  m.fog = false; m.metalness = Math.min(m.metalness, .35); m.roughness = Math.max(m.roughness, .45);
  // polish pass 2 (?p2wear=0): hull wear (grime, streaks, scuffs) from model-space position, uniforms only, one key per program
  const wear = P2.wear;
  m.customProgramCacheKey = () => wear ? key + '-w' : key;
  m.onBeforeCompile = sh => {
    sh.uniforms.uShipFill = FILL;
    let fs = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n float shipRim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);\n totalEmissiveRadiance += diffuseColor.rgb * uShipFill + vec3(.55, .8, 1.0) * shipRim * uShipFill * .8;');
    if (wear) {
      sh.uniforms.uShipWear = WEAR; sh.uniforms.uShipWearScale = WEAR_SCALE;
      sh.vertexShader = WEAR_VS_DECL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + WEAR_VS);
      fs = WEAR_FS_DECL + fs.replace('#include <map_fragment>', '#include <map_fragment>' + WEAR_FS_MAP).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + WEAR_FS_ROUGH);
    }
    sh.fragmentShader = 'uniform float uShipFill;\n' + fs;
  };
  return m;
}

export { fill as shipFill };
let pending = null;
// resolves { lo, models: Map id → { geometry, material, hero, length } }; rejects on any load error (callers keep procedural)
export function loadShipModels({ lo = false } = {}) {
  if (pending) return pending;
  pending = (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(new URL(shipFile(lo), SHIP_DIR).href);
    const models = new Map();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      if (!o.isMesh || !MODEL_IDS.includes(o.name)) return;
      const hero = !!o.material.emissiveMap;
      // mesh quantization moves the dequantise scale/offset onto the node: bake it into float positions/normals so an
      // InstancedMesh can use the geometry with plain world matrices
      for (const k of ['position', 'normal']) { const a = o.geometry.attributes[k]; if (a && !(a.array instanceof Float32Array)) {
        const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
        o.geometry.setAttribute(k, new THREE.BufferAttribute(f, 3)); } }
      o.geometry.applyMatrix4(o.matrixWorld);
      o.geometry.computeBoundingSphere();
      const box = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position);
      models.set(o.name, { geometry: o.geometry, material: fill(o.material, hero ? 'ship-hero' : 'ship-q'), hero, length: box.max.z - box.min.z });
    });
    const missing = MODEL_IDS.filter(id => !models.has(id));
    if (missing.length) throw new Error('ship models missing: ' + missing.join(','));
    return { lo, models };
  })();
  pending.catch(() => { pending = null; });
  return pending;
}

// ---- nose registry (ship-orientation audit, Dec 8 2026). Every pose path (your own hull in the City sky and open space,
// space + City peers, wingmen) builds the ship's rotation with shipQuat(): the flight convention (yaw = atan2(dx, -dz),
// pitch = asin(dy), Euler 'YXZ' (pitch, -yaw, -roll)) times this per-model offset, so a hull whose GLB nose is not −Z can
// be corrected here without touching the GLB. Audit result: every pilotable hull (cb1 + HULL_MODEL) and every wingman
// (ALLY_MODEL) already points −Z in its GLB, so all offsets are 0 (see HANDOFF "Ship orientation audit").
// Values are [yaw, pitch] in radians, applied in model space before the flight rotation.
export const NOSE_OFFSET = Object.freeze(Object.fromEntries(['cb1', ...Object.values(HULL_MODEL), ...Object.values(ALLY_MODEL)].map(id => [id, Object.freeze([0, 0])])));
const _E = new THREE.Euler(), _Q = new THREE.Quaternion(), _noseQ = new Map();
export function noseQuat(id) {
  let q = _noseQ.get(id); if (q !== undefined) return q;
  const o = NOSE_OFFSET[id]; q = o && (o[0] || o[1]) ? new THREE.Quaternion().setFromEuler(new THREE.Euler(o[1], o[0], 0, 'YXZ')) : null;
  _noseQ.set(id, q); return q;
}
// NPC race / convoy GLBs (race-models.mjs RACE_MODELS), same [yaw, pitch] convention. These are NOT applied at pose time:
// race-models.mjs alignRaceGeometry() turns the loaded race GLB once, because a missing race GLB falls back to a pack hull
// (resolveModel) that must not turn with it, and every race pose path (space-races fleets/convoys, space-combat foes) then
// sees a −Z nose. Audit (Dec 8 2026, top/side/front/back renders + each source's Sketchfab reference, HANDOFF "Ship
// orientation audit"): lattice-capital's nose is +Z (pointed prow + cockpit dome lead in its reference shot) → [π, 0];
// frt-rigger is the G9 "Twilight" layout (one long side wing + one ventral wing, engine bells glow at +Z) and already
// flies −Z upright; lattice-sentinel is a forward-swept V (gun muzzles at −Z, cyan exhausts at +Z), also already −Z.
export const RACE_NOSE_OFFSET = Object.freeze(Object.fromEntries(['vorr-stinger', 'vorr-reaver', 'vorr-hive', 'lattice-drone', 'lattice-sentinel', 'lattice-capital',
  'frt-star', 'frt-bulk', 'frt-felipe', 'frt-old', 'frt-flatbed', 'frt-rigger'].map(id => [id, Object.freeze(id === 'lattice-capital' ? [Math.PI, 0] : [0, 0])])));
export function raceNoseQuat(id) {
  const o = RACE_NOSE_OFFSET[id]; return o && (o[0] || o[1]) ? new THREE.Quaternion().setFromEuler(new THREE.Euler(o[1], o[0], 0, 'YXZ')) : null;
}
// rotation for a ship of model `id` flying along spaceDirection(yaw, pitch) with bank `roll` → out (a THREE.Quaternion)
export function shipQuat(id, yaw, pitch, roll = 0, out = new THREE.Quaternion()) {
  out.setFromEuler(_E.set(pitch, -yaw, -roll, 'YXZ')); const n = noseQuat(id); if (n) out.multiply(n); return out;
}
// Your own hull in open space (pilot-game) and any other pose with yaw/pitch/roll: ONE place builds the rotation (shipQuat,
// with the model's nose offset) and sets the position. Never Object3D.lookAt a LOCAL target for an object under the space
// root (60 km up): lookAt takes a world target, so it aimed every custom hull at the ground in free flight (Dec 9 fix).
// The parent must be translated only (space_roam root, orbital_frontier group). ?shipfacing=0 = the old lookAt path.
export const SHIP_FACING_ON = (() => { try { return new URLSearchParams(location.search).get('shipfacing') !== '0'; } catch { return true; } })();
export function poseShip(obj, id, x, y, z, yaw, pitch, roll = 0) { obj.position.set(x, y, z); shipQuat(id, yaw, pitch, roll, obj.quaternion); return obj; }
// apply the model offset to a rotation already pointing −Z along the flight line (lookAt-based paths: wingmen, your hull)
export function applyNose(id, q) { const n = noseQuat(id); if (n) q.multiply(n); return q; }
export function applyNoseM(id, m) { const n = noseQuat(id); if (n) m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(n)); return m; }
// world nose of model `id` under rotation q (model nose −Z with its offset undone): what the audit test checks
export function noseDir(id, q, out = new THREE.Vector3()) {
  const n = noseQuat(id); out.set(0, 0, -1); if (n) out.applyQuaternion(_Q.copy(n).invert()); return out.applyQuaternion(q);
}

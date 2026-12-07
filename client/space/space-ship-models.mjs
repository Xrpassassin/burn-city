// Space War ship models (open-source hulls; sources + licences in client/assets/space/ships/SOURCES.md and city-credits.html).
// One GLB per tier (ships.glb desktop, ships-lo.glb phone/low), quantised (KHR_mesh_quantization, no decoder: the City CSP
// allows no WebAssembly, so EXT_meshopt_compression is not used) with WebP textures, one mesh per ship id
// (nose toward -Z, centred, real length baked in). Every ship draws as an InstancedMesh (one draw per model type) with one of
// TWO shared programs: 'ship-q' (base colour map: the Quaternius hulls) and 'ship-hero' (base + emissive [+ normal on desktop]:
// the two CC-BY hero hulls). Kill switch: ?shipmodels=0 keeps the procedural meshes from #786.
import * as THREE from 'three';

export const SHIP_MODELS_ON = (() => { try { return new URLSearchParams(location.search).get('shipmodels') !== '0'; } catch { return true; } })();
export const SHIP_DIR = new URL('../assets/space/ships/', import.meta.url);
// wingmen fly their class; player hulls fly their own model (cb1 keeps the CB1 GLB from city-space.mjs)
export const ALLY_MODEL = Object.freeze({ fighter: 'talon', interceptor: 'raptor', gunship: 'warden', support: 'mender' });
export const HULL_MODEL = Object.freeze({ talon: 'talon', raptor: 'raptor', prospector: 'prospector', warden: 'warden', mender: 'mender', vanguard: 'vanguard' });
// one silhouette per enemy type, faction colour variant baked into the texture
export const ENEMY_MODEL = Object.freeze({ 'cor-skiff': 'cor-skiff', 'cor-brute': 'cor-brute', 'rai-dart': 'rai-dart', 'rai-hex': 'rai-hex', 'syn-lancer': 'syn-lancer', 'syn-dread': 'syn-dread',
  // NPC races + convoys: ids in client/space/race-models.mjs (own GLB or a pack hull fallback)
  'vorr-stinger': 'vorr-stinger', 'vorr-reaver': 'vorr-reaver', 'lattice-drone': 'lattice-drone', 'lattice-sentinel': 'lattice-sentinel', 'lea-escort': 'lea-escort', 'cov-escort': 'cov-escort',
  'frt-star': 'frt-star', 'frt-bulk': 'frt-bulk', 'frt-felipe': 'frt-felipe', 'frt-old': 'frt-old', 'frt-flatbed': 'frt-flatbed', 'frt-rigger': 'frt-rigger' });
export const MODEL_IDS = Object.freeze(['talon', 'raptor', 'prospector', 'warden', 'mender', 'vanguard', 'cor-skiff', 'cor-brute', 'rai-dart', 'rai-hex', 'syn-lancer', 'syn-dread']);
// hangar thumbnails: one 896x128 sprite strip (hull-thumbs.webp), 128 px per cell in this order
export const THUMB_ORDER = Object.freeze(['cb1', 'talon', 'raptor', 'prospector', 'warden', 'mender', 'vanguard']);
export const thumbStyle = id => { const i = THUMB_ORDER.indexOf(id); return i < 0 ? null : `background:url(${new URL('hull-thumbs.webp', SHIP_DIR).href}) ${(i * 100 / (THUMB_ORDER.length - 1)).toFixed(3)}% 0/${THUMB_ORDER.length * 100}% 100% no-repeat`; };
export const shipFile = lo => lo ? 'ships-lo.glb' : 'ships.glb';

// cheap fill + rim in the same pass (the City env is a dim night studio; same trick as CB1's 'cb1fill'), no lights added
const FILL = { value: .32 };
function fill(m, key) {
  m.fog = false; m.metalness = Math.min(m.metalness, .35); m.roughness = Math.max(m.roughness, .45);
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = sh => {
    sh.uniforms.uShipFill = FILL;
    sh.fragmentShader = 'uniform float uShipFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n float shipRim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);\n totalEmissiveRadiance += diffuseColor.rgb * uShipFill + vec3(.55, .8, 1.0) * shipRim * uShipFill * .8;');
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

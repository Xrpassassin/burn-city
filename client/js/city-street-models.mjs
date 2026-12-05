// The same credited sci-fi building templates are shared by all City districts.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MODELS} from './citybuildings2-core.mjs';
const ASSETS=new URL('../assets/buildings/',import.meta.url);
const cache=new Map();
export function loadModel(id,low=false){
  if(!Object.hasOwn(MODELS,id))return Promise.reject(new Error('Unknown city building model'));
  const key=id+':'+!!low;
  if(!cache.has(key))cache.set(key,fetchModel(id,low).catch(error=>{cache.delete(key);throw error;}));
  return cache.get(key);
}
async function fetchModel(id, low) {
  const g = await new GLTFLoader().loadAsync(new URL('scifi-' + id + '.gltf', ASSETS).href);
  let lod0 = null, lod1 = null; g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => { if (!o.isMesh) return; const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); if (/lod1/i.test(o.name)) lod1 = { geo, mat: o.material }; else if (!lod0) lod0 = { geo, mat: o.material }; });
  if (!lod0) throw new Error('no mesh in ' + id);
  // The source is fully metallic (metalness 1), which renders near-black under the City's sky light (no env map), and its normal map
  // turns into NaN on degenerate UV islands (per-pixel tangent frames), which the bloom pass spreads over the whole frame. So: no normal
  // map, a semi-metal finish, the baked AO kept for depth on desktop, the window emission kept everywhere.
  const mat = lod0.mat; mat.side = THREE.FrontSide; mat.normalMap = null; mat.metalnessMap = null; mat.metalness = .25; mat.roughness = .6;
  if (low) { mat.roughnessMap = null; mat.aoMap = null; }
  mat.needsUpdate = true;
  // centre on the footprint, ground at y=0 (the build already did this; repeat in case of float drift)
  const bb = new THREE.Box3().setFromBufferAttribute(lod0.geo.attributes.position), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
  for (const p of [lod0, lod1]) if (p) p.geo.translate(-cx, -bb.min.y, -cz);
  const pos = lod0.geo.attributes.position; let rXZ = 0; for (let i = 0; i < pos.count; i++) rXZ = Math.max(rXZ, Math.hypot(pos.getX(i), pos.getZ(i)));
  const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  return { id, lod0: lod0.geo, lod1: (lod1 || lod0).geo, mat, dims: { rXZ, H: bb.max.y - bb.min.y }, tris: [tris(lod0.geo), tris((lod1 || lod0).geo)] };
}


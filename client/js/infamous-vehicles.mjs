// INFAMOUS vehicle spawner: loads a catalog .glb, normalizes orientation (model up/forward -> Y up, +Z forward),
// scales to the catalog length/height, grounds it (ground offset 0) and adds a collider proxy.
// Falls back to a simple tinted block of the collider size if the model cannot load.
import * as THREE from 'three';
import { INFAMOUS_VEHICLES, vehicleBySku, VEHICLE_MODEL_DIR } from './infamous-vehicle-catalog.mjs';

const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1),
  '-x': new THREE.Vector3(-1, 0, 0), '-y': new THREE.Vector3(0, -1, 0), '-z': new THREE.Vector3(0, 0, -1) };
const cache = new Map();

export function fallbackVehicle(spec) {
  const c = spec.collider;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(c.width, c.height * (spec.cls === 'mech' ? 1 : .6), c.length),
    new THREE.MeshStandardMaterial({ color: spec.tier === 'top' ? 0x6b5cff : 0xb5653a, roughness: .7 }));
  body.position.y = c.height * (spec.cls === 'mech' ? .5 : .3) + (spec.cls === 'mech' ? 0 : c.height * .2);
  g.add(body);
  g.userData.fallback = true;
  return g;
}

// Rotate so the authored up axis becomes +Y and the authored forward becomes +Z, then scale and ground.
export function normalizeVehicle(scene, spec) {
  const axis = a => AXIS[String(a || '').replace(/^\+/, '')];
  const up = axis(spec.model.up) || AXIS.y, fwd = axis(spec.model.forward) || AXIS.z;
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, fwd).invert();
  const orient = new THREE.Group(); orient.quaternion.setFromRotationMatrix(basis);
  orient.add(scene);
  const root = new THREE.Group(); root.add(orient);
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = spec.height ? spec.height / Math.max(size.y, 1e-6) : spec.length / Math.max(size.z, 1e-6);
  orient.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  orient.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
  root.userData.size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return root;
}

export function colliderProxy(spec) {
  const c = spec.collider;
  const m = new THREE.Mesh(new THREE.BoxGeometry(c.width, c.height, c.length), new THREE.MeshBasicMaterial({ visible: false }));
  m.position.y = c.height / 2; m.name = 'infamous-vehicle-collider'; m.visible = false;
  return m;
}

async function loadTemplate(spec) {
  if (!cache.has(spec.sku)) {
    cache.set(spec.sku, import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
      const url = new URL('../' + VEHICLE_MODEL_DIR + spec.model.file, import.meta.url).href;
      const g = await new GLTFLoader().loadAsync(url);
      return normalizeVehicle(g.scene, spec);
    }).catch(err => { cache.delete(spec.sku); throw err; }));
  }
  return cache.get(spec.sku);
}

// Spawn a catalog vehicle into a scene. Resolves to the group (fallback block if the .glb fails).
export async function spawnInfamousVehicle(sku, { scene = null, position = null, yaw = 0 } = {}) {
  const spec = vehicleBySku(sku);
  if (!spec) return null;
  const group = new THREE.Group();
  group.name = 'infamous-vehicle-' + sku;
  group.userData.sku = sku; group.userData.spec = spec;
  let body;
  try { body = (await loadTemplate(spec)).clone(true); group.userData.loaded = true; }
  catch { body = fallbackVehicle(spec); group.userData.loaded = false; }
  group.add(body, colliderProxy(spec));
  if (position) group.position.set(position.x, position.y ?? 0, position.z);
  group.rotation.y = yaw;
  scene?.add(group);
  return group;
}
export { INFAMOUS_VEHICLES };

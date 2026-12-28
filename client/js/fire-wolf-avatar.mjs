// Sculpted Fire Wolf avatars loaded from original GLB meshes generated from the user's Firekeeper
// and Mini Shini graphics (client/assets/players/fire-wolf.glb & firekeeper-wolf.glb).
//  - 'fire-wolf' / 'mini-shini'  Mini Shini's obsidian-circuit cybernetic wolf in a dark charcoal hood
//                                with glowing amber eyes, circuit seams, and drifting embers.
//  - 'firekeeper-wolf'           Shini's Firekeeper wolf: blazing fiery orange wolf head & hands,
//                                sky-blue layered puffer collar, studded black leather biker jacket.
// Both GLBs are normalized to 1.85 m tall, centered on X/Z, feet at y = 0, facing -Z (Burn City forward).
// The handle matches mountDefaultPlayerAvatar (ready, update, setLod, setVisible, dispose).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';

export const WOLF_MODELS = Object.freeze(['fire-wolf', 'firekeeper-wolf']);
export const isWolfModel = id => WOLF_MODELS.includes(id);

export const WOLF_FILES = Object.freeze({
  'fire-wolf': 'fire-wolf.glb',
  'mini-shini': 'fire-wolf.glb',
  'firekeeper-wolf': 'firekeeper-wolf.glb',
});

const assetRoot = new URL('../assets/players/', import.meta.url);
const sources = new Map();

function loadGlb(file) {
  if (!sources.has(file)) {
    sources.set(file, new GLTFLoader().loadAsync(new URL(file, assetRoot).href)
      .then(gltf => {
        let hasMesh = false;
        gltf.scene.traverse(n => { if (n.isMesh) hasMesh = true; });
        return hasMesh ? gltf.scene : null;
      })
      .catch(() => null));
  }
  return sources.get(file);
}

function emberTexture() {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return null;
  cv.width = cv.height = 32;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,220,150,1)');
  grd.addColorStop(.35, 'rgba(255,130,30,.8)');
  grd.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cloneMaterials(root, lite) {
  const cloned = [];
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = !lite;
    node.receiveShadow = true;
    if (!node.material) return;
    if (Array.isArray(node.material)) {
      node.material = node.material.map(m => { const c = m.clone(); cloned.push(c); return c; });
    } else {
      const c = node.material.clone();
      cloned.push(c);
      node.material = c;
    }
  });
  return cloned;
}

// Builds the wolf container synchronously with a minimal streaming placeholder, then swaps in the sculpted GLB.
export function buildFireWolf(variant = 'fire-wolf', { lite = false } = {}) {
  const keeper = variant === 'firekeeper-wolf';
  const file = WOLF_FILES[variant] || WOLF_FILES['fire-wolf'];
  const geos = [], mats = [], ownedMats = [];

  const root = new THREE.Group();
  root.name = 'fire-wolf-avatar';

  const body = new THREE.Group();
  body.name = 'fire-wolf-body';
  root.add(body);

  // Pivot for subtle head/upper-body look tracking (kept compatible with mini-shini-npc.mjs wolfParts.head).
  const head = new THREE.Group();
  head.name = 'fire-wolf-look';
  body.add(head);

  const modelSlot = new THREE.Group();
  modelSlot.name = 'fire-wolf-glb-slot';
  head.add(modelSlot);

  // Minimal placeholder silhouette shown only for the milliseconds while the GLB streams in.
  const phGeo = new THREE.CapsuleGeometry(.24, 1.15, 6, 10);
  const phMat = new THREE.MeshStandardMaterial({
    color: keeper ? 0x261a16 : 0x111218,
    emissive: keeper ? 0xff5a14 : 0xff7a14,
    emissiveIntensity: .35,
    roughness: .65,
    metalness: .15,
    transparent: true,
    opacity: .65,
  });
  geos.push(phGeo);
  mats.push(phMat);
  const placeholder = new THREE.Mesh(phGeo, phMat);
  placeholder.position.y = .92;
  placeholder.name = 'fire-wolf-placeholder';
  modelSlot.add(placeholder);

  // Subtle ambient amber ember particles drifting upward.
  const emberCount = lite ? 10 : 24;
  const pos = new Float32Array(emberCount * 3);
  const seed = [];
  for (let i = 0; i < emberCount; i++) {
    seed.push({ a: Math.random() * 6.28, r: .38 + Math.random() * .42, y: Math.random(), sp: .2 + Math.random() * .35 });
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geos.push(eg);
  const tex = emberTexture();
  const em = new THREE.PointsMaterial({
    color: keeper ? 0xff7b28 : 0xff9224,
    size: lite ? .1 : .12,
    map: tex,
    transparent: true,
    opacity: .75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  mats.push(em);
  const embers = new THREE.Points(eg, em);
  embers.name = 'fire-wolf-embers';
  embers.frustumCulled = false;
  root.add(embers);

  // Subtle molten-amber base ring for Mini Shini / Fire Wolf so the dark obsidian armor pops in plazas.
  let baseRing = null;
  if (!keeper) {
    const rg = new THREE.RingGeometry(.42, .56, 28);
    const rm = new THREE.MeshBasicMaterial({
      color: 0xff7a18,
      transparent: true,
      opacity: .22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    geos.push(rg);
    mats.push(rm);
    baseRing = new THREE.Mesh(rg, rm);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = .025;
    baseRing.name = 'fire-wolf-ember-ring';
    root.add(baseRing);
  }

  root.userData.wolfParts = {
    body,
    head,
    modelSlot,
    placeholder,
    embers,
    baseRing,
    pos,
    seed,
    geos,
    mats,
    ownedMats,
    tex,
    keeper,
    loaded: false,
    disposed: false,
  };

  // Stream the sculpted GLB and swap cleanly once ready.
  loadGlb(file).then(template => {
    const p = root.userData.wolfParts;
    if (!template || !p || p.disposed) return;
    const inst = template.clone(true);
    inst.name = variant === 'firekeeper-wolf' ? 'firekeeper-wolf-mesh' : 'fire-wolf-mesh';
    const cloned = cloneMaterials(inst, lite);
    p.ownedMats.push(...cloned);
    if (p.placeholder && p.placeholder.parent) p.placeholder.parent.remove(p.placeholder);
    p.modelSlot.add(inst);
    p.loaded = true;
  });

  return root;
}

export function disposeFireWolf(root) {
  const p = root?.userData?.wolfParts;
  if (!p) return;
  p.disposed = true;
  for (const g of p.geos) g.dispose();
  for (const m of p.mats) m.dispose();
  for (const m of p.ownedMats) m.dispose();
  p.tex?.dispose?.();
}

export function animateFireWolf(root, dt, state, speed, clock) {
  const p = root?.userData?.wolfParts;
  if (!p) return;
  const v = Number.isFinite(speed) ? speed : (state === 'Run' ? 6 : state === 'Walk' ? 3 : 0);
  const moving = v > .15 && state !== 'Sit' && state !== 'Ride';
  const run = v > 4.2 || state === 'Run';
  const seated = state === 'Sit' || state === 'Ride';
  const air = state === 'Air' || state === 'Jump';
  const t = clock;

  const amp = moving ? Math.min(1, v / (run ? 5.5 : 3.2)) : 0;
  const strideFreq = run ? 9.5 : 6.4;
  const breath = Math.sin(t * 2.1);

  if (seated) {
    p.body.position.y = -.32 + breath * .008;
    p.body.rotation.x = -.08;
    p.body.rotation.z = 0;
    p.body.scale.set(1, .94, 1);
  } else if (air) {
    p.body.position.y = .08;
    p.body.rotation.x = .14;
    p.body.rotation.z = 0;
    p.body.scale.set(1, 1.02, 1);
  } else if (moving) {
    const step = Math.sin(t * strideFreq);
    const bounce = Math.abs(step) * (run ? .09 : .055) * amp;
    p.body.position.y = bounce;
    p.body.rotation.x = (run ? -.16 : -.08) * amp;
    p.body.rotation.z = step * (run ? .055 : .035) * amp;
    p.body.scale.set(1 + bounce * .12, 1 - bounce * .08, 1);
  } else {
    // Lively idle breathing + subtle sway
    p.body.position.y = breath * .014;
    p.body.rotation.x = Math.sin(t * 1.1) * .018;
    p.body.rotation.z = Math.sin(t * 1.35) * .016;
    p.body.scale.set(1 - breath * .008, 1 + breath * .014, 1 - breath * .008);
  }

  // Pulse ember ring subtly if present
  const pulse = .5 + .5 * Math.sin(t * 2.4);
  if (p.baseRing) {
    p.baseRing.material.opacity = .14 + pulse * .12;
    p.baseRing.scale.setScalar(.96 + pulse * .07);
  }

  // Embers drift upward and recycle
  const { pos, seed } = p;
  for (let i = 0; i < seed.length; i++) {
    const s = seed[i];
    s.y += dt * s.sp;
    if (s.y > 1) s.y -= 1;
    const a = s.a + t * .25 + s.y * 2;
    pos[i * 3] = Math.cos(a) * s.r * (1 - s.y * .3);
    pos[i * 3 + 1] = .15 + s.y * 2.05;
    pos[i * 3 + 2] = Math.sin(a) * s.r * (1 - s.y * .3);
  }
  p.embers.geometry.attributes.position.needsUpdate = true;
  p.embers.material.opacity = .6 + pulse * .3;
}

export function mountFireWolf(root, { model = 'fire-wolf', height = 2, yaw = 0, offset = [0, 0, 0], seated = false, lod = false, fallback } = {}) {
  const visual = buildFireWolf(model, { lite: !!lod });
  visual.position.fromArray(offset);
  visual.scale.setScalar(height / 2);
  visual.rotation.y = yaw;
  root.add(visual);
  let hidden = false, disposed = false, clock = Math.random() * 10, far = !!lod;
  fallback?.(false);
  const handle = {
    model,
    ready: true,
    update(dt, state = 'Idle', speed) {
      if (disposed) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
      clock += step;
      animateFireWolf(visual, step, seated ? 'Sit' : state, speed, clock);
    },
    setLod(useFar) {
      far = !!useFar;
      if (visual.userData.wolfParts?.embers) visual.userData.wolfParts.embers.visible = !far;
    },
    setSeated(on) { seated = Boolean(on); },
    setVisible(show) {
      hidden = !show;
      visual.visible = !hidden;
      fallback?.(false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      visual.parent?.remove(visual);
      disposeFireWolf(visual);
    },
  };
  return handle;
}

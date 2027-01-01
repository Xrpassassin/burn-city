// Rigged sculpted 3D Fire Wolf avatars for Burn City — built from Shini's Firekeeper Wolf
// and Mini Shini graphics (client/assets/players/fire-wolf.glb & firekeeper-wolf.glb) and bound
// to Burn City's exact 18-joint humanoid skeleton + 8 animation clips (Idle, Walk, Run, Sprint,
// Air, Jump, Sit, Ride) so all player animations, web-swinging, and weapon-grip IK work natively.
//  - 'fire-wolf' / 'mini-shini'  Mini Shini's obsidian-circuit cybernetic wolf in a dark charcoal hood
//                                with glowing amber/orange eyes and cybernetic circuit traces.
//  - 'firekeeper-wolf'           Shini's Firekeeper wolf: blazing fiery orange wolf head & hands,
//                                sky-blue hoodie collar, studded black leather jacket with gold BURN pins.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '../vendor/three/examples/jsm/utils/SkeletonUtils.js';
import { GAIT_CLIPS, LOCOMOTION, gaitWeights, blendedStride, advancePhase } from './player-gait.mjs';

export const WOLF_MODELS = Object.freeze(['fire-wolf', 'firekeeper-wolf', 'king-589']);
export const isWolfModel = id => WOLF_MODELS.includes(id);

const ASSET_ROOT = new URL('../assets/players/', import.meta.url);
const WOLF_FILES = Object.freeze({
  'fire-wolf': 'fire-wolf.glb',
  'mini-shini': 'fire-wolf.glb',
  'firekeeper-wolf': 'firekeeper-wolf.glb',
  'king-589': 'king-589.glb',
});

const BLEND_TIME = .12, AIR_TIME = .08;
const ALL_CLIPS = ['Idle', ...LOCOMOTION, 'Air', 'Jump', 'Sit', 'Ride'];
const _scale = new THREE.Vector3();
const _wShoulder = new THREE.Vector3(), _wChild = new THREE.Vector3(), _wDir = new THREE.Vector3();
const _wWorld = new THREE.Quaternion(), _wParent = new THREE.Quaternion(), _wTurn = new THREE.Quaternion();

const glbCache = new Map();
function loadGlb(file) {
  if (!glbCache.has(file)) {
    const loader = new GLTFLoader();
    glbCache.set(file, loader.loadAsync(new URL(file, ASSET_ROOT).href).then(gltf => {
      const clips = new Map((gltf.animations || []).map(c => [c.name, c]));
      let skinned = false;
      gltf.scene.traverse(n => {
        if (n.isSkinnedMesh) skinned = true;
        if (!n.isMesh) return;
        n.castShadow = false;
        n.receiveShadow = false;
      });
      return { scene: gltf.scene, clips, skinned };
    }).catch(() => null));
  }
  return glbCache.get(file);
}

function naturalSpeed(name) { const g = GAIT_CLIPS[name]; return g ? g.stride / g.duration : 0; }

function emberTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,244,200,1)');
  gr.addColorStop(.32, 'rgba(255,130,28,.88)');
  gr.addColorStop(.7, 'rgba(220,45,8,.28)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cloneMaterials(root, lite) {
  const owned = [];
  root.traverse(n => {
    if (!n.isMesh || !n.material) return;
    const list = Array.isArray(n.material) ? n.material : [n.material];
    const cloned = list.map(m => {
      const c = m.clone();
      if (lite && c.emissiveIntensity != null) c.emissiveIntensity = Math.min(c.emissiveIntensity, 0.85);
      owned.push(c);
      return c;
    });
    n.material = Array.isArray(n.material) ? cloned : cloned[0];
  });
  return owned;
}

function aimWebBone(bone, child, webBase) {
  if (!webBase.has(bone)) webBase.set(bone, bone.quaternion.clone());
  bone.getWorldPosition(_wShoulder);
  child.getWorldPosition(_wChild).sub(_wShoulder).normalize();
  bone.getWorldQuaternion(_wWorld).premultiply(_wTurn.setFromUnitVectors(_wChild, _wDir));
  bone.parent.getWorldQuaternion(_wParent).invert();
  bone.quaternion.copy(_wParent.multiply(_wWorld));
}

export function buildFireWolf(variant = 'fire-wolf', { lite = false } = {}) {
  const keeper = variant === 'firekeeper-wolf' || variant === 'king-589';
  const file = WOLF_FILES[variant] || WOLF_FILES['fire-wolf'];
  const geos = [], mats = [], ownedMats = [];

  const root = new THREE.Group();
  root.name = 'fire-wolf-avatar';

  const body = new THREE.Group();
  body.name = 'fire-wolf-body';
  root.add(body);

  // Lightweight anchor for head look-at (kept for API compatibility)
  const head = new THREE.Group();
  head.name = 'fire-wolf-look';
  head.position.set(0, 1.56, 0);
  body.add(head);

  const modelSlot = new THREE.Group();
  modelSlot.name = 'fire-wolf-glb-slot';
  body.add(modelSlot);

  // Brief subtle silhouette placeholder while the GLB streams in (removed immediately on load)
  const phGeo = new THREE.CapsuleGeometry(.24, 1.15, 6, 12);
  const phMat = new THREE.MeshStandardMaterial({
    color: keeper ? 0x1a1c24 : 0x101116,
    emissive: keeper ? 0xff5a12 : 0xff7a18,
    emissiveIntensity: .35,
    roughness: .65,
    metalness: .2,
    transparent: true,
    opacity: .6,
  });
  geos.push(phGeo);
  mats.push(phMat);
  const placeholder = new THREE.Mesh(phGeo, phMat);
  placeholder.position.y = .92;
  placeholder.name = 'fire-wolf-placeholder';
  modelSlot.add(placeholder);

  // Subtle floating fire embers around the wolf
  const count = lite ? 12 : 22;
  const pos = new Float32Array(count * 3);
  const seed = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = .24 + Math.random() * .38;
    const y = Math.random();
    seed.push({ a, r, y, sp: .2 + Math.random() * .32 });
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = .15 + y * 1.9;
    pos[i * 3 + 2] = Math.sin(a) * r;
  }
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = emberTexture();
  const eMat = new THREE.PointsMaterial({
    map: tex,
    color: keeper ? 0xff9b32 : 0xff7d1a,
    size: lite ? .1 : .12,
    transparent: true,
    opacity: .75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  geos.push(eGeo);
  mats.push(eMat);
  const embers = new THREE.Points(eGeo, eMat);
  embers.name = 'fire-wolf-embers';
  root.add(embers);

  // Subtle glowing ember ring at Mini Shini's feet (skip for Firekeeper Wolf player avatar so it looks grounded)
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

  const weights = { Idle: 1, Walk: 0, Run: 0, Sprint: 0, Air: 0, Jump: 0, Sit: 0, Ride: 0 };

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
    inst: null,
    mixer: null,
    actions: null,
    webBones: {},
    webBase: new Map(),
    weights,
    target: {},
    phase: 0,
    lastState: 'Idle',
    lastSpeed: 0,
    loaded: false,
    disposed: false,
  };

  // Stream the rigged sculpted GLB and bind its AnimationMixer cleanly once ready.
  loadGlb(file).then(asset => {
    const p = root.userData.wolfParts;
    if (!asset || !p || p.disposed) return;
    const inst = asset.skinned ? cloneSkinned(asset.scene) : asset.scene.clone(true);
    inst.name = variant === 'king-589' ? 'king-589-mesh' : (variant === 'firekeeper-wolf' ? 'firekeeper-wolf-mesh' : 'fire-wolf-mesh');
    // Rigged GLBs are authored at Burn City's 1.80 m rig height; buildFireWolf builds a 2.0 m visual
    // so mountFireWolf's (height / 2) matches default-player-avatar's (height / 1.8) identically.
    inst.scale.setScalar(2 / 1.8);
    const cloned = cloneMaterials(inst, lite);
    p.ownedMats.push(...cloned);
    inst.traverse(n => {
      n.userData.sharedAsset = true;
      if (n.isSkinnedMesh) n.frustumCulled = false;
      const arm = n.isBone && /^(upperarm|forearm|hand)[._]?([LR])$/.exec(n.name);
      if (arm) p.webBones[arm[1] + '.' + arm[2]] = n;
    });
    if (p.placeholder && p.placeholder.parent) p.placeholder.parent.remove(p.placeholder);
    p.modelSlot.add(inst);
    p.inst = inst;

    if (asset.skinned && asset.clips.size > 0) {
      const mixer = new THREE.AnimationMixer(inst);
      const actions = {};
      for (const name of ALL_CLIPS) {
        const clip = asset.clips.get(name) || (name === 'Sprint' ? asset.clips.get('Run') : null);
        if (!clip || Object.values(actions).some(a => a.getClip() === clip)) continue;
        const action = mixer.clipAction(clip, inst);
        if (LOCOMOTION.includes(name)) action.timeScale = 0;
        action.play().setEffectiveWeight(p.weights[name] || 0);
        actions[name] = action;
      }
      p.mixer = mixer;
      p.actions = actions;
      animateFireWolf(root, 0, p.lastState, p.lastSpeed, 0);
    }
    p.loaded = true;
  });

  return root;
}

export function disposeFireWolf(root) {
  const p = root?.userData?.wolfParts;
  if (!p) return;
  p.disposed = true;
  if (p.mixer) {
    p.mixer.stopAllAction();
    if (p.inst) p.mixer.uncacheRoot(p.inst);
    p.mixer = null;
    p.actions = null;
  }
  if (p.inst) {
    const skeletons = new Set();
    p.inst.traverse(n => { if (n.isSkinnedMesh && n.skeleton) skeletons.add(n.skeleton); });
    for (const sk of skeletons) sk.dispose();
    p.inst = null;
  }
  for (const g of p.geos) g.dispose();
  for (const m of p.mats) m.dispose();
  for (const m of p.ownedMats) m.dispose();
  p.tex?.dispose?.();
}

export function animateFireWolf(root, dt, state = 'Idle', speed, clock) {
  const p = root?.userData?.wolfParts;
  if (!p) return;
  const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
  p.lastState = state;
  p.lastSpeed = speed;
  const t = Number.isFinite(clock) ? clock : performance.now() * .001;

  if (p.mixer && p.actions) {
    for (const [bone, quat] of p.webBase) bone.quaternion.copy(quat);
    p.webBase.clear();
    p.body.position.set(0, 0, 0);
    p.body.rotation.set(0, 0, 0);
    p.body.scale.set(1, 1, 1);

    const worldScale = p.inst ? p.inst.getWorldScale(_scale).x : 1;
    let v;
    if (Number.isFinite(speed) && speed >= 0) v = speed / Math.max(1e-4, worldScale);
    else v = state === 'Run' ? naturalSpeed('Run') : state === 'Walk' ? naturalSpeed('Walk') : 0;

    const want = gaitWeights(v, p.target);
    const seated = (state === 'Ride' || state === 'Sit') && (p.actions[state] || p.actions.Sit || p.actions.Ride);
    const air = !seated && (state === 'Air' || state === 'Jump' || state === 'Swing') && (p.actions.Air || p.actions.Jump);
    want.Air = 0; want.Jump = 0; want.Sit = 0; want.Ride = 0;
    if (seated) {
      for (const k in want) want[k] = 0;
      const key = p.actions[state] ? state : (p.actions.Sit ? 'Sit' : 'Ride');
      want[key] = 1;
    } else if (air) {
      for (const k in want) want[k] = 0;
      const key = (state === 'Jump' && p.actions.Jump) ? 'Jump' : (p.actions.Air ? 'Air' : 'Jump');
      want[key] = 1;
    }

    p.phase = advancePhase(p.phase, v, step, blendedStride(want));
    const k = step > 0 ? 1 - Math.exp(-step / (air || p.weights.Air > .5 ? AIR_TIME : BLEND_TIME)) : 1;
    let sum = 0;
    for (const name in p.weights) {
      p.weights[name] += ((want[name] || 0) - p.weights[name]) * k;
      if (!p.actions[name]) p.weights[name] = 0;
      sum += p.weights[name];
    }
    for (const name in p.weights) {
      const action = p.actions[name];
      if (!action) continue;
      const w = sum > 1e-6 ? p.weights[name] / sum : (name === 'Idle' ? 1 : 0);
      action.enabled = w > 1e-3;
      action.setEffectiveWeight(w);
      if (LOCOMOTION.includes(name)) action.time = p.phase * action.getClip().duration;
    }
    p.mixer.update(step);
  } else {
    // Brief fallback breathing while GLB streams in
    const breath = Math.sin(t * 2.2);
    p.body.position.y = breath * .014;
    p.body.scale.set(1 - breath * .006, 1 + breath * .012, 1 - breath * .006);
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
    s.y += step * s.sp;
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
    get ready() { return !!visual.userData.wolfParts?.loaded; },
    get phase() { return visual.userData.wolfParts?.phase || 0; },
    get weights() { return { ...(visual.userData.wolfParts?.weights || {}) }; },
    poseWeb(anchor, hand, out) {
      const p = visual.userData.wolfParts;
      if (!p || !p.inst || hidden || seated || !anchor) return false;
      const side = hand === 1 ? 'R' : 'L';
      const upper = p.webBones['upperarm.' + side], lower = p.webBones['forearm.' + side], wrist = p.webBones['hand.' + side];
      if (!upper || !lower || !wrist) return false;
      upper.getWorldPosition(_wShoulder);
      _wDir.copy(anchor).sub(_wShoulder).normalize();
      aimWebBone(upper, lower, p.webBase);
      aimWebBone(lower, wrist, p.webBase);
      wrist.getWorldPosition(out).addScaledVector(_wDir, .08);
      return true;
    },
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

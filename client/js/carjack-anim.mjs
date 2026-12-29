// Carjack rigs (Dec 28, 2026, Derrik: "animations for each car jacking (and NPCs in each car)"): a small pool of
// rigged citizen bodies + driver doors so several jacks / exits can play at once on one client. Each actor is a
// SkeletonUtils clone of the citizen model (geometry + material shared, so every model links ONE skinned program),
// posed by bone bends exactly like the seated traffic occupants bake (compact seat bends + spine), so the driver a
// jack pulls out is the same body that was sitting in the car (same model, same seat, same pose) the frame before.
// Beats come from carjack-core.mjs jackChoreo / exitChoreo; carjack.mjs owns the scenes and the network.
// Programs: the first model is loaded and compileAsync-warmed a few seconds after boot (hidden); another model is
// loaded + warmed when a car carrying it comes near the player (Jack button), never at jack time. A model that is
// not ready plays the scene without the body (the swap still happens on time).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { seatBoneKey, seatDriverCompactBends, seatDriverScale, seatDriverSpine } from './city-seat-handoff.mjs';
import { OCCUPANT_MODELS } from './traffic-occupants-core.mjs';

const BENDS = Object.entries(seatDriverCompactBends);
export function createJackRigs(c, { max = 3 } = {}) {
  const manager = new THREE.LoadingManager();
  if (c.MOBILE || c.TIER === 'low') manager.setURLModifier(u => u.replace(/-tex\//, '-tex-512/'));
  const loader = new GLTFLoader(manager), models = new Map(), pool = [], stats = { loaded: [], warmed: [], actors: 0, busy: 0, misses: 0 };
  const glass = new THREE.MeshStandardMaterial({ color: 0x19242b, roughness: .22 });
  const axis = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  // Load (once) + warm a model: an actor is built and its programs linked against the composer's read buffer while
  // hidden far below the city. Resolves to the gltf scene or null.
  function prepare(id) {
    if (!OCCUPANT_MODELS.includes(id)) id = OCCUPANT_MODELS[0];
    let m = models.get(id);
    if (m) return m.promise;
    m = { id, scene: null, warmed: false, failed: false };
    m.promise = loader.loadAsync(new URL('../assets/citizens/' + id + '.gltf?gait=4', import.meta.url).href).then(g => {
      m.scene = g.scene; stats.loaded.push(id);
      const a = makeActor(m); a.busy = true; a.group.visible = true; a.group.position.set(0, -400, 0);
      const done = () => { a.group.visible = false; a.busy = false; m.warmed = true; stats.warmed.push(id); };
      const R = c.R, rt0 = R?.getRenderTarget?.();
      try {
        if (c.comp?.readBuffer) R.setRenderTarget(c.comp.readBuffer);
        const p = R?.compileAsync ? R.compileAsync(a.group, c.C, c.S) : (R?.compile?.(a.group, c.C), null);
        R?.setRenderTarget?.(rt0);
        if (p?.then) p.then(done, done); else done();
      } catch { R?.setRenderTarget?.(rt0); done(); }
      return g.scene;
    }).catch(() => { m.failed = true; return null; });
    models.set(id, m);
    return m.promise;
  }
  function makeActor(m) {
    const group = new THREE.Group(); group.name = 'Carjack actor'; group.visible = false;
    const body = new THREE.Group(); group.add(body);
    const model = cloneSkinned(m.scene); model.scale.setScalar(seatDriverScale); body.add(model);
    const bones = {}; model.traverse(o => { if (o.isBone) bones[seatBoneKey(o.name)] = { node: o, rest: o.quaternion.clone() }; if (o.isMesh) o.frustumCulled = false; });
    const hinge = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: 0xda7844, roughness: .42 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.065, .46, .91), paint); panel.position.set(0, 0, -.455); hinge.add(panel);
    const win = new THREE.Mesh(new THREE.BoxGeometry(.045, .37, .84), glass); win.position.set(0, .39, -.455); hinge.add(win);
    group.add(hinge); c.S.add(group);
    const a = { id: m.id, group, body, model, bones, hinge, paint, busy: false };
    pool.push(a); stats.actors = pool.length; return a;
  }
  // A free actor for a model (null when the model isn't warmed yet or the pool is full: the scene then plays bodiless).
  function acquire(id) {
    if (!OCCUPANT_MODELS.includes(id)) id = OCCUPANT_MODELS[0];
    const m = models.get(id);
    if (!m?.warmed) { void prepare(id); stats.misses++; return null; }
    let a = pool.find(x => !x.busy && x.id === id);
    if (!a && pool.filter(x => x.busy).length >= max) { stats.misses++; return null; }
    if (!a) a = makeActor(m);
    a.busy = true; stats.busy = pool.filter(x => x.busy).length; return a;
  }
  // A door-only actor (exit of the jacker, remote exits): any warmed model's actor with its body hidden.
  function acquireDoor() {
    const m = [...models.values()].find(x => x.warmed);
    if (!m) return null;
    const a = acquire(m.id); if (a) a.body.visible = false; return a;
  }
  function release(a) { if (!a) return; a.busy = false; a.group.visible = false; a.body.visible = true; a.hinge.visible = false; stats.busy = pool.filter(x => x.busy).length; }
  function bone(a, name, x, ax = axis) { const b = a.bones[seatBoneKey(name)]; if (b) b.node.quaternion.copy(b.rest).multiply(q.setFromAxisAngle(ax, x)); }
  function addBone(a, name, x, ax = axis) { const b = a.bones[seatBoneKey(name)]; if (b) b.node.quaternion.multiply(q.setFromAxisAngle(ax, x)); }
  // Pose an actor at a car (x, z, yaw, width, len, colour) with root r = carjack-core driverRoot(...) + beats b.
  // face: extra yaw (radians) so the driver can square up to the jacker.
  function pose(a, car, r, b, face = 0) {
    const g = a.group; g.visible = true; g.position.set(car.x, .02, car.z); g.rotation.y = car.yaw;
    a.paint.color.setHex(car.color ?? 0x7a7a7a);
    a.hinge.visible = b.door > .02; a.hinge.position.set(car.width / 2 + .025, .56, Math.min(.82, car.len * .15)); a.hinge.rotation.y = -b.door * 1.18;
    const fold = r.fold, rise = b.rise;
    a.body.position.set(r.x, r.y, r.z);
    // standing: turn out of the door (+ square up), falling: backwards onto the road
    a.body.rotation.set(-1.42 * b.fall, .56 * Math.max(rise, b.exit * .6) + face * b.face, -.2 * b.stumble * rise);
    for (const side of ['L', 'R']) for (const [key, v] of BENDS) bone(a, key + side, v * fold - (key === 'upperarm' ? .18 * b.stumble * rise : 0));
    bone(a, 'spine', seatDriverSpine.spine * fold); bone(a, 'chest', seatDriverSpine.chest * fold);
    // right arm: wind-up then a straight punch; yank: both arms flail; fall: arms thrown up
    if (b.windup || b.punch) { addBone(a, 'upperarmR', .9 * b.windup - 1.9 * b.punch); addBone(a, 'forearmR', -1.1 * b.windup - .2 * b.punch); addBone(a, 'chest', .45 * b.windup - .5 * b.punch, up); }
    if (b.flail) { const w = Math.sin(performance.now() / 70) * b.flail; addBone(a, 'upperarmL', -1.2 * b.flail + .5 * w); addBone(a, 'upperarmR', -1.2 * b.flail - .5 * w); }
    if (b.fall) { addBone(a, 'upperarmL', -1.6 * b.fall); addBone(a, 'upperarmR', -1.6 * b.fall); addBone(a, 'thighL', -.4 * b.fall); }
  }
  // Door only (exit): open fraction d at a car.
  function door(a, car, d) {
    const g = a.group; g.visible = true; g.position.set(car.x, .02, car.z); g.rotation.y = car.yaw; a.body.visible = false;
    a.paint.color.setHex(car.color ?? 0x7a7a7a);
    a.hinge.visible = d > .02; a.hinge.position.set(car.width / 2 + .025, .56, Math.min(.82, car.len * .15)); a.hinge.rotation.y = -d * 1.18;
  }
  const hideBody = (a, hidden = true) => { if (a) a.body.visible = !hidden; };
  return { prepare, acquire, acquireDoor, release, pose, door, hideBody, ready: id => !!models.get(id)?.warmed, stats: () => ({ ...stats, loaded: [...stats.loaded], warmed: [...stats.warmed], max }) };
}

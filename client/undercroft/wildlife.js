// Dawnmere ambient wildlife: stags and rabbits that graze and flee, birds that take off, butterflies by day,
// fireflies at night, fish jumping in Mirrorwater. Models: Quaternius Ultimate Animated Animals and Fish (CC0).
// Birds, butterflies and fireflies are original procedural geometry. Low graphics keeps counts small.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { LAKE, WATER, biomeAt, heightAt } from './dawnmere-gen.mjs';
const MD = new URL('./assets/models/dawnmere/', import.meta.url).href;
let PACK = null;
export function loadWildlife() {
  if (PACK) return PACK; const L = new GLTFLoader();
  return PACK = Promise.all(['stag', 'bunny', 'fish'].map(k => L.loadAsync(MD + 'wild_' + k + '.glb').then(g => { const clips = {}; for (const c of g.animations) clips[c.name.split('|').pop()] = c; return [k, { g, clips }]; }).catch(() => [k, null]))).then(a => Object.fromEntries(a));
}
const SIZE = { stag: 2.1, bunny: .42, fish: .55 };
function makeAnimal(pack, k) {
  const P = pack[k]; if (!P) return null; const root = new THREE.Group(), model = SU.clone(P.g.scene); root.add(model);
  model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
  model.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(model), sz = b.getSize(new THREE.Vector3()); const s = SIZE[k] / Math.max(sz.x, sz.y, sz.z); model.scale.setScalar(s);
  model.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(model); model.position.y -= b2.min.y;
  const mixer = new THREE.AnimationMixer(model), acts = {}; let cur = null;
  const play = (n, sp = 1) => { const c = P.clips[n] || P.clips.Idle; if (!c) return; const a = acts[n] || (acts[n] = mixer.clipAction(c)); a.timeScale = sp; if (cur === a) return; a.reset().play(); if (cur) a.crossFadeFrom(cur, .25, false); cur = a; };
  return { k, root, mixer, play };
}
export function createWildlife({ scene, tier, pack }) {
  const lite = tier === 'low', W = { list: [], birds: [], t: 0 };
  const N = { stag: lite ? 2 : tier === 'high' ? 6 : 4, bunny: lite ? 3 : tier === 'high' ? 10 : 6, birds: lite ? 4 : 10, flutter: lite ? 6 : 18, fire: lite ? 14 : 48 };
  const grp = new THREE.Group(); scene.add(grp);
  // birds: two-triangle wings, flap in the vertex positions
  const birdGeo = new THREE.BufferGeometry(); birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .12, -.28, 0, -.05, 0, 0, -.12, 0, 0, .12, .28, 0, -.05, 0, 0, -.12], 3));
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2620, side: THREE.DoubleSide });
  for (let i = 0; i < N.birds; i++) { const m = new THREE.Mesh(birdGeo.clone(), birdMat); m.visible = false; grp.add(m); W.birds.push({ m, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, mode: 'ground', t: Math.random() * 9, ph: Math.random() * 6 }); }
  // butterflies + fireflies: instanced quads / points
  const bfly = new THREE.InstancedMesh(new THREE.PlaneGeometry(.16, .12), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: .9 }), N.flutter); bfly.frustumCulled = false; grp.add(bfly);
  const cols = [0xffd84a, 0xf7f3ea, 0x9fc8ff, 0xffa0d0]; for (let i = 0; i < N.flutter; i++) bfly.setColorAt(i, new THREE.Color(cols[i % 4]));
  const flies = Array.from({ length: N.flutter }, (_, i) => ({ ox: (Math.random() - .5) * 30, oz: (Math.random() - .5) * 30, ph: Math.random() * 9, sp: .6 + Math.random() }));
  const ffGeo = new THREE.BufferGeometry(), ffPos = new Float32Array(N.fire * 3); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ff = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xd8ff7a, size: lite ? .22 : .16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); ff.frustumCulled = false; grp.add(ff);
  const ffs = Array.from({ length: N.fire }, () => ({ ox: (Math.random() - .5) * 46, oz: (Math.random() - .5) * 46, ph: Math.random() * 9, h: .4 + Math.random() * 1.6 }));
  // fish: one jumper reused
  const fish = pack.fish ? makeAnimal(pack, 'fish') : null; if (fish) { fish.root.visible = false; grp.add(fish.root); fish.play('Swim', 2); }
  const splash = new THREE.Mesh(new THREE.RingGeometry(.2, .45, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); grp.add(splash);
  let jump = null, nextJump = 3;
  const spot = (px, pz, kind) => { for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, d = 45 + Math.random() * 45, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d, b = biomeAt(x, z); if (heightAt(x, z) > WATER + .5 && (b === 'meadow' || b === 'forest' || (kind === 'bunny' && b === 'shore'))) return { x, z }; } return null; };
  function spawn(k, px, pz) { const s = spot(px, pz, k); if (!s) return; const a = makeAnimal(pack, k); if (!a) return; a.x = s.x; a.z = s.z; a.yaw = Math.random() * 6.28; a.mode = 'graze'; a.t = Math.random() * 4; a.root.position.set(a.x, heightAt(a.x, a.z), a.z); grp.add(a.root); a.play(k === 'stag' ? (Math.random() < .5 ? 'Eating' : 'Idle') : 'Idle'); W.list.push(a); }
  W.update = ctx => {
    const { dt, px, pz, hour, night, threats = [] } = ctx; W.t += dt;
    // grazers: keep a few around the player, flee from the player or anything hostile nearby
    for (const k of ['stag', 'bunny']) { const n = W.list.filter(a => a.k === k).length; if (n < N[k] && Math.random() < dt * .8) spawn(k, px, pz); }
    for (let i = W.list.length - 1; i >= 0; i--) { const a = W.list[i]; a.mixer.update(dt); a.t -= dt; const d = Math.hypot(a.x - px, a.z - pz);
      if (d > 150) { grp.remove(a.root); a.mixer.uncacheRoot(a.root); W.list.splice(i, 1); continue; }
      let fx = a.x - px, fz = a.z - pz, fd = d; for (const e of threats) { const de = Math.hypot(a.x - e.x, a.z - e.z); if (de < fd) { fd = de; fx = a.x - e.x; fz = a.z - e.z; } }
      if (fd < (a.k === 'stag' ? 16 : 9) && a.mode !== 'flee') { a.mode = 'flee'; a.t = 3 + Math.random() * 2; a.yaw = Math.atan2(fx, fz) + (Math.random() - .5) * .6; a.play(a.k === 'stag' ? 'Gallop' : 'Run', 1.2); }
      if (a.mode === 'flee') { const sp = (a.k === 'stag' ? 8.5 : 6) * dt; a.x += Math.sin(a.yaw) * sp; a.z += Math.cos(a.yaw) * sp; if (heightAt(a.x, a.z) < WATER + .3) a.yaw += Math.PI * .7; if (a.t <= 0) { a.mode = 'graze'; a.t = 3; a.play(a.k === 'stag' ? 'Eating' : 'Idle'); } }
      else if (a.mode === 'walk') { const sp = (a.k === 'stag' ? 1.3 : .9) * dt; a.x += Math.sin(a.yaw) * sp; a.z += Math.cos(a.yaw) * sp; if (a.t <= 0) { a.mode = 'graze'; a.t = 3 + Math.random() * 5; a.play(a.k === 'stag' ? 'Eating' : 'Idle'); } }
      else if (a.t <= 0) { a.mode = 'walk'; a.t = 2 + Math.random() * 3; a.yaw += (Math.random() - .5) * 2; a.play(a.k === 'stag' ? 'Walk' : 'Jump'); }
      a.root.position.set(a.x, heightAt(a.x, a.z), a.z); a.root.rotation.y = a.yaw; }
    // birds: rest on the ground near the player, take off when approached, circle, land again
    for (const B of W.birds) { B.t -= dt;
      if (B.mode === 'ground') { if (!B.m.visible || Math.hypot(B.x - px, B.z - pz) > 70) { const a = Math.random() * 6.28, d = 25 + Math.random() * 35; B.x = px + Math.cos(a) * d; B.z = pz + Math.sin(a) * d; B.y = heightAt(B.x, B.z) + .08; if (B.y < WATER + .3) continue; B.m.visible = true; }
        B.m.position.set(B.x, B.y, B.z); B.m.scale.setScalar(.8); if (Math.hypot(B.x - px, B.z - pz) < 10 || night > .7) { B.mode = 'fly'; B.t = 5 + Math.random() * 6; const a = Math.atan2(B.x - px, B.z - pz); B.vx = Math.sin(a) * 6; B.vz = Math.cos(a) * 6; B.vy = 4; } }
      else { B.vy += (B.t > 2 ? (B.y < heightAt(B.x, B.z) + 14 ? 1.6 : -1.2) : -2.5) * dt; B.x += B.vx * dt; B.y += B.vy * dt; B.z += B.vz * dt; const turn = .6 * dt; const vx = B.vx; B.vx = vx * Math.cos(turn) - B.vz * Math.sin(turn); B.vz = vx * Math.sin(turn) + B.vz * Math.cos(turn);
        const gy = heightAt(B.x, B.z) + .08; if (B.t <= 0 && B.y <= gy + .1) { B.y = gy; B.mode = night > .7 ? 'fly' : 'ground'; B.t = 6; } B.m.position.set(B.x, Math.max(gy, B.y), B.z); B.m.rotation.y = Math.atan2(B.vx, B.vz);
        const p = B.m.geometry.attributes.position, f = Math.sin(W.t * 18 + B.ph) * .14; p.setY(1, f); p.setY(4, f); p.needsUpdate = true; }
    }
    // butterflies by day near the player (flowers), fireflies at night
    const day = 1 - night, o = new THREE.Object3D(); bfly.visible = day > .3;
    if (bfly.visible) { for (let i = 0; i < flies.length; i++) { const F = flies[i], t = W.t * F.sp + F.ph, x = px + F.ox + Math.sin(t * .7) * 3, z = pz + F.oz + Math.cos(t * .5) * 3; o.position.set(x, heightAt(x, z) + .7 + Math.sin(t * 3) * .3, z); o.rotation.set(0, t, Math.sin(t * 22) * .9); o.scale.set(1, 1, 1); o.updateMatrix(); bfly.setMatrixAt(i, o.matrix); } bfly.instanceMatrix.needsUpdate = true; }
    ff.material.opacity = Math.max(0, night - .35) * 1.4; if (ff.material.opacity > 0) { for (let i = 0; i < ffs.length; i++) { const Q = ffs[i], t = W.t * .5 + Q.ph, x = px + Q.ox + Math.sin(t) * 2, z = pz + Q.oz + Math.cos(t * .8) * 2; ffPos[i * 3] = x; ffPos[i * 3 + 1] = heightAt(x, z) + Q.h + Math.sin(t * 2) * .3; ffPos[i * 3 + 2] = z; } ffGeo.attributes.position.needsUpdate = true; }
    // fish: jump now and then when the player is within sight of Mirrorwater
    const lakeD = Math.hypot((px - LAKE.x) / LAKE.rx, (pz - LAKE.z) / LAKE.rz);
    if (fish && lakeD < 2.6) { nextJump -= dt; if (!jump && nextJump <= 0) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * .7; jump = { x: LAKE.x + Math.cos(a) * LAKE.rx * r, z: LAKE.z + Math.sin(a) * LAKE.rz * r, t: 0, yaw: Math.random() * 6.28 }; nextJump = 2 + Math.random() * 4; }
      if (jump) { jump.t += dt; const T = .9, k = jump.t / T; fish.mixer.update(dt); fish.root.visible = k < 1; fish.root.position.set(jump.x + Math.sin(jump.yaw) * k * 1.6, WATER + Math.sin(k * Math.PI) * 1.4 - .1, jump.z + Math.cos(jump.yaw) * k * 1.6); fish.root.rotation.set(0, jump.yaw, 0); fish.root.rotateX((k - .5) * 2.2);
        if (k >= 1 && !jump.sp) { jump.sp = 1; splash.position.set(fish.root.position.x, WATER + .05, fish.root.position.z); splash.material.opacity = .8; splash.scale.setScalar(1); } if (jump.t > 1.8) jump = null; } }
    if (splash.material.opacity > 0) { splash.material.opacity = Math.max(0, splash.material.opacity - dt * .8); splash.scale.multiplyScalar(1 + dt * 1.6); }
  };
  W.state = () => ({ animals: W.list.map(a => a.k + ':' + a.mode), birds: W.birds.filter(b => b.mode === 'fly').length, flutter: bfly.visible, fireflies: +ff.material.opacity.toFixed(2), fish: !!jump });
  W.dispose = () => { scene.remove(grp); for (const a of W.list) a.mixer.uncacheRoot(a.root); W.list = []; };
  return W;
}

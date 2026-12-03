// Undead and tomb-critter actors for the ruin. Humanoids share the folk (UAL) rig so they
// match the heroes' proportions; bone limbs, a skull and tattered kit are built in-house.
// Rat and spider: Quaternius Easy Enemy Pack (CC0).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { Hero } from './hero.js';
import { Rig } from './arsenal.js';

const MD = 'assets/models/';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = new THREE.Vector3(0, 1, 0);

// shared bone / metal materials (one set for every undead)
const MATS = {};
function mat(id, o) { if (!MATS[id]) { MATS[id] = new THREE.MeshStandardMaterial({ flatShading: true, roughness: .7, metalness: .05, ...o }); } return MATS[id]; }
const boneMat = () => mat('bone', { color: 0xe4d6b8, roughness: .55 });
const boneDark = () => mat('boned', { color: 0xc4b496, roughness: .6 });
const socket = () => mat('sock', { color: 0x0a0604, roughness: 1, emissive: 0xff6a18, emissiveIntensity: 1.4, toneMapped: false });
const goldMat = () => mat('gold', { color: 0xc9a227, roughness: .35, metalness: .7, emissive: 0x3a2008, emissiveIntensity: .35 });

const geos = {};
const cyl = (r0, r1, h, seg = 6) => { const k = `c${r0}_${r1}_${h}_${seg}`; return geos[k] ||= new THREE.CylinderGeometry(r1, r0, h, seg, 1); };
const sph = (r, sw = 8, sh = 6) => { const k = `s${r}_${sw}_${sh}`; return geos[k] ||= new THREE.SphereGeometry(r, sw, sh); };
const box = (x, y, z) => { const k = `b${x}_${y}_${z}`; return geos[k] ||= new THREE.BoxGeometry(x, y, z); };

function addMesh(parent, geo, mat, pos, rot, s, bag) {
  const m = new THREE.Mesh(geo, bag ? mat.clone() : mat); m.castShadow = true; if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); if (s) m.scale.set(...s); parent.add(m);
  if (bag) { bag.push(m.material); m.material.userData.e0 = m.material.emissive ? m.material.emissive.clone() : new THREE.Color(0); m.material.userData.ei0 = m.material.emissiveIntensity || 0; }
  return m;
}

// a cylinder from a parent bone to a child bone (along the rest-pose offset)
function shaft(hero, from, to, r0, r1, mat) {
  const A = hero.bone(from), B = hero.bone(to); if (!A || !B) return;
  A.updateWorldMatrix(true, false); B.updateWorldMatrix(true, false);
  const end = A.worldToLocal(B.getWorldPosition(V())); const len = end.length(); if (len < .01) return;
  const m = new THREE.Mesh(cyl(r0, r1, 1, 6), mat); m.castShadow = true;
  m.position.copy(end).multiplyScalar(.5); m.scale.set(1, len, 1);
  m.quaternion.setFromUnitVectors(Y, end.clone().normalize()); A.add(m); return m;
}

export function headHolder(hero) {
  const H = hero.bone('Head'); if (!H) return null;
  hero.model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(H.matrixWorld).invert(), M = hero.model.matrixWorld;
  const at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(M).applyMatrix4(inv);
  const holder = new THREE.Group(); H.add(holder);
  const q = new THREE.Quaternion(), mq = new THREE.Quaternion();
  H.getWorldQuaternion(q); hero.model.getWorldQuaternion(mq); holder.quaternion.copy(q.invert().multiply(mq));
  const hp = H.getWorldPosition(V()).applyMatrix4(new THREE.Matrix4().copy(M).invert());
  holder.position.copy(at(0, 1.62 + (hp.y - 1.6), hp.z + .017));
  const ws = H.getWorldScale(V());
  holder.scale.set(hero.model.scale.x / ws.x, hero.model.scale.y / ws.y, hero.model.scale.z / ws.z);
  holder.userData.local = (x, y, z) => [x, y - 1.62, z];
  return holder;
}

function skull(holder, eye, king, bag) {
  const L = holder.userData.local, b = boneMat(), d = boneDark(), s = mat('sock' + (eye || 0).toString(16), { color: 0x0a0604, roughness: 1, emissive: new THREE.Color(eye || 0xff6a18), emissiveIntensity: king ? 2.4 : 2, toneMapped: false });
  const add = (geo, mat, pos, rot, sc) => addMesh(holder, geo, mat, pos, rot, sc, bag);
  // cranium, jaw, cheek, sockets, teeth
  add(sph(.09, 10, 8), b, L(0, 1.705, .01), null, [1, 1.12, 1.08]);
  add(sph(.07, 8, 6), b, L(0, 1.655, .03), null, [1.05, .7, 1.1]);
  add(box(.11, .045, .08), d, L(0, 1.612, .028));
  for (const sd of [-1, 1]) {
    add(sph(.028, 8, 6), s, L(sd * .034, 1.702, .088));
    add(sph(.016, 6, 5), d, L(sd * .05, 1.68, .02)); // zygoma
  }
  add(box(.03, .02, .04), d, L(0, 1.668, .085)); // nasal hole
  const tooth = box(.008, .014, .006);
  for (let i = -3; i <= 3; i++) add(tooth, b, L(i * .012, 1.598, .062));
  if (king) {
    const g = goldMat();
    add(cyl(.075, .08, .03, 10), g, L(0, 1.79, 0));
    add(cyl(.07, .07, .02, 10), g, L(0, 1.81, 0));
    const sp = new THREE.ConeGeometry(.014, .06, 5); geos.crown = geos.crown || sp;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(sp, g, L(Math.sin(a) * .07, 1.84, Math.cos(a) * .07), [i === 0 ? -.15 : 0, a, 0]); }
  }
}

function ribcage(hero, mat) {
  const sp = hero.bone('spine_02') || hero.bone('spine_01'); if (!sp) return;
  const g = new THREE.Group(); sp.add(g);
  // roughly model-space: ribs in front of the spine
  addMesh(g, sph(.11, 8, 6), mat, [0, .06, .05], null, [1, 1.15, .7]);
  for (let i = 0; i < 5; i++) {
    const y = .14 - i * .045, z = .06 + (i === 2 ? .01 : 0);
    addMesh(g, cyl(.004, .004, .16, 5), mat, [0, y, z], [0, 0, Math.PI / 2], [1, 1, 1]);
  }
}

function pelvis(hero, mat) {
  const P = hero.bone('pelvis'); if (!P) return;
  addMesh(P, box(.16, .07, .11), mat, [0, .02, .02]);
}

function boneBody(hero, eye, king) {
  const b = boneMat(), d = boneDark();
  // hide flesh and hair, keep armour cloth/metal
  hero.model.traverse(o => {
    if (!o.isMesh) return;
    const n = o.name || '', mn = (o.material && o.material.name) || '';
    // hide flesh, hair and the base head; keep armour/cloth even when a piece is named Ranger_*
    if (/Superhero|Regular|Hair_|Eyes|Eyebrow/i.test(mn) || /Face|Eyebrow|Eyes|Hair_|Beard|Head|Teeth|Tongue|Lash|Brow|Facial|SuperHero|Superhero/i.test(n) || /hair_/i.test(n)) o.visible = false;
  });
  const hh = headHolder(hero); if (hh) skull(hh, eye, king, hero.mats);
  ribcage(hero, d); pelvis(hero, d);
  const limbs = [
    ['upperarm_l', 'lowerarm_l', .028, .022], ['lowerarm_l', 'hand_l', .022, .016],
    ['upperarm_r', 'lowerarm_r', .028, .022], ['lowerarm_r', 'hand_r', .022, .016],
    ['thigh_l', 'calf_l', .036, .028], ['calf_l', 'foot_l', .026, .02],
    ['thigh_r', 'calf_r', .036, .028], ['calf_r', 'foot_r', .026, .02],
    ['spine_01', 'spine_02', .03, .03], ['spine_02', 'spine_03', .028, .026], ['spine_03', 'neck_01', .024, .022], ['neck_01', 'Head', .02, .028],
  ];
  for (const [a, c, r0, r1] of limbs) shaft(hero, a, c, r0, r1, b);
  for (const s of ['l', 'r']) {
    const h = hero.bone('hand_' + s); if (h) addMesh(h, box(.05, .07, .025), d, [s === 'l' ? .01 : -.01, .04, 0]);
    const f = hero.bone('foot_' + s); if (f) addMesh(f, box(.05, .03, .12), d, [0, .01, .04]);
  }
}

function paleFlesh(hero, hex, eye) {
  const c = new THREE.Color(hex);
  hero.model.traverse(o => {
    if (!o.isMesh) return;
    const mn = (o.material && o.material.name) || '', n = o.name || '';
    if (/Hair_|Beard|Eyebrow/i.test(n + ' ' + mn)) { o.visible = false; return; }
    if (/Eye/i.test(mn) || /^Eyes/.test(n)) {
      o.material.color.set(eye || 0x7ad0ff); o.material.emissive = new THREE.Color(eye || 0x7ad0ff); o.material.emissiveIntensity = 1.4; o.material.toneMapped = false;
      o.material.userData.e0 = o.material.emissive.clone(); o.material.userData.ei0 = 1.4; return;
    }
    if (/Superhero|Regular/.test(mn)) { o.material.color.copy(c); o.material.roughness = .95; }
  });
}

function ghosten(hero, col = 0x7ad8ff) {
  const c = new THREE.Color(col);
  hero.model.traverse(o => {
    if (!o.isMesh) return;
    const mn = (o.material && o.material.name) || '', n = o.name || '';
    if (/Hair_|Beard|Eyebrow/i.test(n + ' ' + mn)) { o.visible = false; return; }
    o.material.transparent = true; o.material.opacity = /Eye/i.test(mn) || /^Eyes/.test(n) ? .95 : .55;
    o.material.emissive = c.clone(); o.material.emissiveIntensity = /Eye/i.test(mn) || /^Eyes/.test(n) ? 2 : .55;
    o.material.depthWrite = false; o.material.toneMapped = false;
    o.material.userData.e0 = o.material.emissive.clone(); o.material.userData.ei0 = o.material.emissiveIntensity;
    if (/Superhero|Regular/.test(mn)) o.material.color.set(0xc8e8ff);
  });
}

const KIT = {
  skeleton: { armor: 'leather_cuirass', kind: 'one', model: 'sword', shield: 'shield_round', bone: 1, eye: 0xff7a20, scale: 1 },
  archer: { armor: 'leather_cuirass', kind: 'bow', model: 'bow', bone: 1, eye: 0xff9a30, scale: 1, quiver: 1 },
  minion: { armor: 'ragged_robe', kind: 'dagger', model: 'dagger', bone: 1, eye: 0xffb040, scale: .86 },
  draugr: { armor: 'iron_plate', kind: 'one', model: 'axe', shield: 'shield_heater', pale: 0x8aa090, eye: 0x6fd0a8, scale: 1.04 },
  wraith: { armor: 'lumenweave_robe', kind: 'staff', model: 'staff', ghost: 1, scale: 1.02 },
  boss: { armor: 'wardens_mail', kind: 'two', model: 'greataxe', bone: 1, eye: 0xff3010, king: 1, scale: 1.38 },
};

export function makeUndead(folk, kind, lib) {
  const K = KIT[kind] || KIT.skeleton;
  const h = new Hero(folk, { race: 'human', sex: 'm', skin: 0, hair: 0, armor: K.armor });
  h.model.scale.multiplyScalar(K.scale);
  if (K.bone) boneBody(h, K.eye, K.king); else if (K.ghost) ghosten(h); else if (K.pale) paleFlesh(h, K.pale, K.eye);
  if (lib && K.model) h.rig = new Rig(h, lib, { kind: K.kind, model: K.model, shield: K.shield, quiver: K.quiver });
  h.eyes = null; // glow is on the skull sockets / face
  return h;
}

// ---------------------------------------------------------------- rat / spider (Quaternius Easy Enemy Pack)
let CRIT = null;
export function loadCritters() {
  if (CRIT) return CRIT;
  const L = new GLTFLoader();
  return CRIT = Promise.all(['spider', 'rat'].map(k => L.loadAsync(MD + 'critter_' + k + '.glb').then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const clips = {}; for (const c of g.animations) { const n = c.name.split('|').pop().replace(/^(Spider|Rat)_/, ''); clips[n] = c; }
    return { k, g, clips };
  }))).then(arr => { const o = {}; for (const x of arr) o[x.k] = x; return o; });
}

// Dawnmere wildlife threats (Quaternius Ultimate Animated Animals, CC0): merged into the critter pack on first vale entry
export function loadWildThreats(pack) {
  const L = new GLTFLoader();
  return Promise.all(['wolf', 'boar'].map(k => pack[k] ? null : L.loadAsync(MD + 'dawnmere/wild_' + k + '.glb').then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const clips = {}; for (const c of g.animations) clips[c.name.split('|').pop()] = c; pack[k] = { k, g, clips };
  }))).then(() => pack);
}
const CRIT_ALIAS = { Run: 'Gallop', Walk: 'Jump', Attack: 'Jump' };
const CRIT_SIZE = { spider: 2, rat: 1.2, wolf: 1.55, boar: 1.25 };
const CRIT_CLIP = { Idle: 'Idle', Walking_A: 'Walk', Running_A: 'Run', Walking_B: 'Walk', Hit_A: 'Idle', Hit_B: 'Idle', Death_A: 'Death', Death_B: 'Death', Attack: 'Attack', Jump: 'Jump' };
export class Critter {
  constructor(pack, kind) {
    const P = pack[kind]; this.kind = kind; this.root = new THREE.Group(); this.model = SU.clone(P.g.scene); this.root.add(this.model);
    this.clips = P.clips; this.mixer = new THREE.AnimationMixer(this.model); this.actions = {}; this.mats = []; this.cur = null; this.flash = 0;
    this.model.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); this.mats.push(o.material); o.material.userData.e0 = o.material.emissive ? o.material.emissive.clone() : new THREE.Color(0); o.material.userData.ei0 = o.material.emissiveIntensity || 0; } });
    // pack scenes are off-origin and Idle is offset from the bind pose; scale, play Idle, then centre on the root
    this.model.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(this.model), sz = box.getSize(V());
    const want = CRIT_SIZE[kind] || 1.2; const s = want / Math.max(sz.x, sz.z, sz.y); this.model.scale.setScalar(s);
    this.play('Idle'); this.mixer.update(0);
    this.model.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(this.model), c = b2.getCenter(V());
    this.model.position.x -= c.x; this.model.position.z -= c.z; this.model.position.y -= b2.min.y;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .35, depthWrite: false }));
    blob.scale.setScalar(kind === 'spider' ? 1.8 : kind === 'wolf' || kind === 'boar' ? 1.3 : .9); this.root.add(blob); this.blob = blob;
  }
  action(name) {
    const id0 = CRIT_CLIP[name] || name, id = this.clips[id0] ? id0 : this.clips[CRIT_ALIAS[id0]] ? CRIT_ALIAS[id0] : id0; const c = this.clips[id] || this.clips.Idle; if (!c) return null;
    if (id0 === 'Death' && !this.clips.Death) this.model.rotation.z = 1.4;   // no death clip: tip over
    const key = id; if (!this.actions[key]) this.actions[key] = this.mixer.clipAction(c); return this.actions[key];
  }
  play(name, { fade = .15, once = false, speed = 1, force = false } = {}) {
    const a = this.action(name); if (!a) return 0; if (this.cur === a && !force && !once) { a.timeScale = speed; return a.getClip().duration / speed; }
    a.reset(); a.timeScale = speed; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.enabled = true; a.setEffectiveWeight(1);
    if (this.cur && this.cur !== a) a.crossFadeFrom(this.cur, fade, false); a.play(); this.cur = a; this.curName = name; return a.getClip().duration / speed;
  }
  hit(col = 0xffffff, k = 1) { this.flash = .14 * k; this.flashCol = new THREE.Color(col); }
  attach() { return null; }
  update(dt) {
    this.mixer.update(dt);
    // pack clips translate the body off the actor root; keep the silhouette centred for hits and nameplates
    this.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(this.model), c = b.getCenter(V());
    this.root.worldToLocal(c); this.model.position.x -= c.x; this.model.position.z -= c.z;
    if (this.flash > 0) { this.flash -= dt; const k = Math.max(0, this.flash / .14); for (const m of this.mats) { if (m.emissive) m.emissive.copy(m.userData.e0).lerp(this.flashCol, k); } }
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); for (const m of this.mats) m.dispose(); }
}

export function disposeCritters() { CRIT = null; }

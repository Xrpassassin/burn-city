// Incursion soldiers (Dec 28, 2026; Derrik: "most enemies appear as sparse pixels and the player model is not realistic enough").
// One realistic modern-infantry rig for every ground-battle soldier, the player included (client/assets/conquest/troops/infantry.glb,
// baked by scripts/conquest-troops/bake-infantry.mjs from CC0 Quaternius bodies, outfits and Universal Animation Library clips):
//  - LOD0 (this module): full skinned soldier, ONE draw (body + class kit merged, one atlas material per side), with layered
//    animation: legs from idle / jog / sprint / crouch / crouch-walk, upper body from aim / reload / hit, a death fall, and a two-bone
//    arm IK that puts the hands on the rifle the page draws (weapon-grip.mjs). Class kit (helmet / boonie / cap, plate carrier,
//    pauldrons, packs, radio) is the same vertex buffer with a per-class index list (attribute _class), so a class swap costs nothing.
//  - LOD1 (infantry-model.mjs): the same soldier, simplified and vertex-animation baked (infantry.far.*), instanced.
// Team colour: the atlas' team swatch (helmet band, shoulder + chest patches, cap band) is painted the side's colour on a copy of the
// atlas, so both sides share one shader program. Kill switch ?soldiers=classic = the old citizen models, crowd bake and the player's
// own City avatar.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from '../vendor/meshopt/meshopt_decoder.mjs';   // meshoptimizer 1.3.0, MIT (client/vendor/meshopt/LICENSE.md)
import { arm, armIK } from './weapon-grip.mjs';

export const SOLDIERS = typeof location === 'undefined' || new URLSearchParams(location.search).get('soldiers') !== 'classic';
export const CLASSES = Object.freeze(['trooper', 'heavy', 'sniper', 'engineer', 'officer', 'elite']);
export const SOLDIER_URL = new URL('../assets/conquest/troops/infantry.glb', import.meta.url).href;
// full model inside 24 m (kept until 30 m), the vertex-animated crowd beyond; pool 4 on phones / low tier, 8 elsewhere
export const NEAR_IN = 24, NEAR_OUT = 30;
export const LOWER = /^(root|pelvis|thigh_|calf_|foot_|ball_)/;
const TEAM_DEFAULT = [512 / 1024, 384 / 512, 64 / 1024, 64 / 512];

// Skin tones (Dec 28 follow-up): the atlas skin region (glTF uv x .5–.75, y 0–.5; base tone #b88a6a) is multiplied per soldier by
// one of these, in the near material (uniform) and in the far crowd (per instance), so a squad isn't one face. toneOf is stable per id.
export const SKIN_RECT = Object.freeze([.5, 0, .25, .5]);
export const TONES = Object.freeze([[1.12, 1.05, 1], [1, 1, 1], [.74, .62, .54], [.5, .4, .34]]);
export const toneOf = id => { let h = Math.imul((id | 0) ^ 0x2545f491, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; return (h >>> 0) % TONES.length; };

// AI crouch at cover (Dec 28 follow-up; the core has no crouch, so this is presentation + a lower hitbox, see gunplay-core rayHit):
// an AI soldier crouches when he holds still at his cover point, or stands still while engaging right beside a cover piece that sits
// between him and his target. He peeks up ~1.1 s of every 3.2 s to fire and stays down while reloading.
export const CROUCH_H = 1.25;
export function coverCrouch(u, rocks, tgt, t, gait = 0) {
  if (!u?.alive || gait > .35) return false;
  let cover = !!(u.coverPt && Math.hypot(u.coverPt.x - u.x, u.coverPt.z - u.z) < 1.4);
  if (!cover && tgt && rocks) {
    const tx = tgt.x - u.x, tz = tgt.z - u.z, tl = Math.hypot(tx, tz) || 1;
    for (const o of rocks) {
      let cx = o.x, cz = o.z;
      if (o.x2 !== undefined) { const dx = o.x2 - o.x, dz = o.z2 - o.z, k = Math.max(0, Math.min(1, ((u.x - o.x) * dx + (u.z - o.z) * dz) / (dx * dx + dz * dz || 1))); cx = o.x + dx * k; cz = o.z + dz * k; }
      const ox = cx - u.x, oz = cz - u.z, d = Math.hypot(ox, oz);
      if (d - (o.r || 1) < 1.3 && (ox * tx + oz * tz) / ((d || 1) * tl) > .35) { cover = true; break; }
    }
  }
  if (!cover) return false;
  if (u.reload > 0) return true;
  return ((t / 3.2 + (u.id * .618) % 1) % 1) > .35;
}

// lod for a soldier at distance d (m): 'near' (full rig), 'far' (instanced crowd); `held` = already in the near pool
export const lodFor = (d, held = false) => d < (held ? NEAR_OUT : NEAR_IN) ? 'near' : 'far';
export const classOf = cls => CLASSES.includes(cls) ? cls : 'trooper';

// triangles whose three vertices all carry the class bit (the body carries every bit)
export function classIndex(index, mask, cls) {
  const bit = 1 << CLASSES.indexOf(classOf(cls)), out = [];
  for (let t = 0; t < index.length; t += 3) if (mask[index[t]] & bit && mask[index[t + 1]] & bit && mask[index[t + 2]] & bit) out.push(index[t], index[t + 1], index[t + 2]);
  return out;
}

export async function loadSoldierKit(url = SOLDIER_URL) {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  let mesh = null; g.scene.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  if (!mesh) throw Error('soldier mesh missing');
  const src = mesh.geometry, ca = src.attributes._class, index = src.index.array, geos = {};
  const mask = ca ? Uint8Array.from({ length: ca.count }, (_, i) => ca.getX(i)) : null;   // read through getX: the decoded attribute is padded to 4 bytes per vertex
  for (const c of CLASSES) {
    const geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(src.attributes)) if (k !== '_class') geo.setAttribute(k, a);   // shared buffers
    geo.setIndex(mask ? classIndex(index, mask, c) : Array.from(index)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.3);
    geos[c] = geo;
  }
  const clips = Object.fromEntries(g.animations.map(c => [c.name, c]));
  const part = (c, lower) => new THREE.AnimationClip(c.name + (lower ? ':lo' : ':up'), c.duration, c.tracks.filter(t => LOWER.test(t.name) === lower));
  const lo = {}, up = {}; for (const [n, c] of Object.entries(clips)) { lo[n] = part(c, true); up[n] = part(c, false); }
  const team = g.asset?.extras?.team || TEAM_DEFAULT;
  mesh.material.side = THREE.FrontSide;
  return { scene: g.scene, mesh, geos, clips, lo, up, team, material: mesh.material, mats: new Map(), tris: Object.fromEntries(CLASSES.map(c => [c, geos[c].index.count / 3])) };
}

// skin tone on a soldier material: one shared program ('soldier-tone'), the tone + skin rect are per-material uniforms
function toneMaterial(m, tone) {
  const k = TONES[tone] || TONES[1];
  m.userData.tone = tone;
  m.onBeforeCompile = sh => {
    sh.uniforms.skinTone = { value: new THREE.Vector3(...k) }; sh.uniforms.skinRect = { value: new THREE.Vector4(...SKIN_RECT) };
    sh.fragmentShader = 'uniform vec3 skinTone;\nuniform vec4 skinRect;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
if (vMapUv.x >= skinRect.x && vMapUv.x < skinRect.x + skinRect.z && vMapUv.y >= skinRect.y && vMapUv.y < skinRect.y + skinRect.w) diffuseColor.rgb *= skinTone;
#endif`);
  };
  m.customProgramCacheKey = () => 'soldier-tone';
  return m;
}
// one material per side and skin tone (same program): the side's copy of the atlas has the team swatch painted the side's colour
export function teamMaterial(kit, css, tone = 1) {
  const key = css + '|' + tone;
  if (kit.mats.has(key)) return kit.mats.get(key);
  if (tone !== -1 && kit.mats.has(css + '|-1')) { const m = toneMaterial(kit.mats.get(css + '|-1').clone(), tone); kit.mats.set(key, m); return m; }
  const m = kit.material.clone(), img = kit.material.map?.image;
  if (img && typeof document !== 'undefined' && img.width) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const [u, v, w, h] = kit.team, X = Math.round(u * c.width), Y = Math.round(v * c.height), W = Math.round(w * c.width), H = Math.round(h * c.height);
    x.fillStyle = css; x.fillRect(X, Y, W, H);
    const t = new THREE.CanvasTexture(c), s = kit.material.map; t.flipY = s.flipY; t.colorSpace = s.colorSpace; t.wrapS = s.wrapS; t.wrapT = s.wrapT; t.anisotropy = s.anisotropy;
    m.map = t;
  }
  kit.mats.set(css + '|-1', m);   // the side's untoned base (shares its atlas copy with every tone)
  return teamMaterial(kit, css, tone);
}

// one soldier: a clone of the rig with layered actions. state: see driveSoldier
export function makeSoldier(kit, { cls = 'trooper', material = null } = {}) {
  const root = SkeletonUtils.clone(kit.scene); let mesh = null;
  root.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; if (o.isMesh) o.frustumCulled = false; });
  mesh.geometry = kit.geos[classOf(cls)]; if (material) mesh.material = material; mesh.name = 'cq_soldier';
  const mixer = new THREE.AnimationMixer(root), act = {};
  const make = (lib, n, key) => { const a = mixer.clipAction(lib[n]); a.play(); a.setEffectiveWeight(0); act[key] = a; return a; };
  for (const n of ['idle', 'jog', 'sprint', 'crouch', 'crouchWalk']) make(kit.lo, n, 'lo_' + n);
  for (const n of ['aim', 'idle', 'jog', 'reload', 'hit']) make(kit.up, n, 'up_' + n);
  for (const k of ['lo', 'up']) { const a = make(k === 'lo' ? kit.lo : kit.up, 'death', k + '_death'); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  for (const k of ['up_reload', 'up_hit']) { act[k].setLoop(THREE.LoopOnce, 1); act[k].clampWhenFinished = true; }
  act.lo_idle.setEffectiveWeight(1); act.up_aim.setEffectiveWeight(1);
  return { root, mesh, mixer, act, cls: classOf(cls), w: { idle: 1, jog: 0, sprint: 0, crouch: 0, crouchWalk: 0, aim: 1, reload: 0, hit: 0 },
    armR: arm(root, 'R'), armL: arm(root, 'L'), twist: [root.getObjectByName('spine_02'), root.getObjectByName('spine_03'), root.getObjectByName('neck_01')], tw: 0, dead: false, hp: null, reloading: false, hitT: 9, unit: null, side: null };
}
export function setSoldierClass(s, kit, cls) { cls = classOf(cls); if (s.cls !== cls) { s.mesh.geometry = kit.geos[cls]; s.cls = cls; } }

const G1 = new THREE.Vector3(), G2 = new THREE.Vector3(), POLE = new THREE.Vector3();
// rifle stance: the torso blades (left shoulder forward) while the head keeps facing the target, so the support hand reaches the
// handguard; applied after the mixer and undone before the next update (some clips carry no spine keys)
const TWIST = -.55;
function setTwist(s, tw) { const [b2, b3, nk] = s.twist; if (!b2 || !b3 || !nk) return; const d = tw - s.tw; if (!d) return; b2.rotateY(d / 2); b3.rotateY(d / 2); nk.rotateY(-d); s.tw = tw; }
const ease = (cur, to, dt, k) => cur + (to - cur) * (1 - Math.exp(-dt * k));
// st: { moving (0..1 gait), speed (m/s), sprint, crouch, ready (0..1 aim), reload (bool), alive, hp } ; grip(u, g, f) -> bool (world hand targets)
export function driveSoldier(s, u, dt, st, grip = null) {
  const a = s.act, w = s.w;
  setTwist(s, 0);
  if (!st.alive) {
    if (!s.dead) { s.dead = true; for (const k of ['lo_death', 'up_death']) { a[k].reset(); a[k].setEffectiveWeight(1); a[k].play(); } }
    for (const [k, x] of Object.entries(a)) if (!k.endsWith('_death')) x.setEffectiveWeight(0);
    s.mixer.update(dt); return;
  }
  if (s.dead) { s.dead = false; for (const k of ['lo_death', 'up_death']) { a[k].stop(); a[k].setEffectiveWeight(0); a[k].play(); } s.hp = null; }
  if (s.hp != null && st.hp < s.hp - .5) { s.hitT = 0; a.up_hit.reset(); a.up_hit.play(); }
  s.hp = st.hp; s.hitT += dt;
  if (st.reload && !s.reloading) { a.up_reload.reset(); a.up_reload.play(); a.up_reload.timeScale = Math.max(.6, a.up_reload.getClip().duration / Math.max(.8, st.reloadDur || 1.8)); }
  s.reloading = !!st.reload;
  const mv = Math.max(0, Math.min(1, st.moving)), cr = st.crouch ? 1 : 0, sp = st.sprint ? 1 : 0;
  const T = { idle: (1 - mv) * (1 - cr), jog: mv * (1 - cr) * (1 - sp), sprint: mv * (1 - cr) * sp, crouch: (1 - mv) * cr, crouchWalk: mv * cr };
  for (const k of Object.keys(T)) { w[k] = ease(w[k], T[k], dt, 9); a['lo_' + k].setEffectiveWeight(w[k]); }
  const hitK = s.hitT < .45 ? Math.sin(s.hitT / .45 * Math.PI) * .7 : 0, ready = Math.max(0, Math.min(1, st.ready ?? 1));
  w.reload = ease(w.reload, s.reloading ? 1 : 0, dt, 10); w.hit = hitK; w.aim = ease(w.aim, ready, dt, 8);
  const rest = 1 - Math.min(1, w.reload + w.hit);   // upper body: aim (rifle up) or carry (idle / jog swing), reload and flinch on top
  a.up_aim.setEffectiveWeight(rest * w.aim); a.up_idle.setEffectiveWeight(rest * (1 - w.aim) * (1 - w.jog - w.sprint)); a.up_jog.setEffectiveWeight(rest * (1 - w.aim) * (w.jog + w.sprint));
  a.up_reload.setEffectiveWeight(w.reload); a.up_hit.setEffectiveWeight(w.hit);
  // jog/sprint/crouch-walk cadence follows ground speed (UAL jog covers ~3.4 m/s, sprint ~6, crouch-walk ~1.6)
  const v = st.speed ?? 4; a.lo_jog.timeScale = Math.max(.7, Math.min(1.6, v / 3.6)); a.lo_sprint.timeScale = Math.max(.7, Math.min(1.4, v / 6)); a.lo_crouchWalk.timeScale = Math.max(.7, Math.min(1.8, v / 1.8));
  a.up_jog.time = a.lo_jog.time;
  s.mixer.update(dt); s.tw = 0;   // the mixer rewrote the spine (or it never moved): start from no twist
  setTwist(s, TWIST * w.aim * (1 - w.reload));
  if (grip && (s.armR || s.armL) && grip(u, G1, G2)) {
    s.root.updateMatrixWorld(true); const rx = Math.cos(u.yaw), rz = Math.sin(u.yaw);
    if (s.armR) armIK(s.armR, G1, POLE.set(rx * .6, -1, rz * .6));
    if (s.armL && w.reload < .5) armIK(s.armL, G2, POLE.set(-rx * .6, -1, -rz * .6));
  }
}

// the near pool (same shape as troops-near.mjs loadNearTroops): nearest AI soldiers get full rigs; dying soldiers keep their
// slot for the fall. update() returns the ids drawn here so the crowd skips them.
export function createSoldierPool(scene, kit, { lowTier = false, tint = {} } = {}) {
  const N = lowTier ? 4 : 8, slots = [], byUnit = new Map(), want = new Set(), last = new Map(), fresh = new Set();
  for (let i = 0; i < N; i++) { const s = makeSoldier(kit, { material: teamMaterial(kit, tint.p || '#ffffff') }); s.at = new THREE.Vector3(); s.root.visible = false; s.root.name = 'cq_soldier_' + i; scene.add(s.root); slots.push(s); }
  const free = s => { if (s.unit) byUnit.delete(s.unit.id); s.unit = null; s.root.visible = false; s.dieT = 0; };
  return {
    slots, pool: N, kit,
    update(units, cam, dt, stateOf, yOf, gripOf = null) {
      want.clear(); fresh.clear(); const cand = [];
      for (const u of units) {
        const held = byUnit.get(u.id), seen = last.get(u.id);
        // a soldier who dies without a rig (the crowd drew him: the pool was full or he had just walked in) falls in a free slot
        // from where he was last seen alive, instead of vanishing (the core moves the dead to their spawn at once)
        // only a kill falls (hurt() leaves hp 0); a benched soldier or the squadmate the player took over (Incursion swap) just leaves
        const killed = !u.alive && !(u.hp > 0), died = killed && !held && seen?.alive;
        if (u.alive) { if (seen) { seen.x = u.x; seen.z = u.z; seen.yaw = u.yaw; seen.alive = true; } else last.set(u.id, { x: u.x, z: u.z, yaw: u.yaw, alive: true }); }
        else if (seen) seen.alive = false;
        if (!u.alive && !(killed && held && held.dieT < 2.6) && !died) continue;
        const d = u.alive ? Math.hypot(u.x - cam.x, u.z - cam.z) : held ? Math.hypot(held.at.x - cam.x, held.at.z - cam.z) : Math.hypot(seen.x - cam.x, seen.z - cam.z);
        if (lodFor(d, !!held || died) === 'near') { cand.push([d + (u.alive ? 0 : 1000), u]); if (died) fresh.add(u.id); }   // the living first: a falling body never takes a rig from a live soldier
      }
      cand.sort((a, b) => a[0] - b[0]);
      const keep = new Set(cand.slice(0, N).map(c => c[1].id));
      for (const s of slots) if (s.unit && !keep.has(s.unit.id)) free(s);
      for (const [, u] of cand) {
        if (want.size >= N) break;
        let s = byUnit.get(u.id);
        if (!s) {
          if (!u.alive && !fresh.has(u.id)) continue; s = slots.find(x => !x.unit); if (!s) continue;
          s.unit = u; byUnit.set(u.id, s); s.dieT = 0; s.hp = null; s.dead = false; for (const k of ['lo_death', 'up_death']) s.act[k].setEffectiveWeight(0);
          if (!u.alive) { const p = last.get(u.id); s.root.position.set(p.x, yOf(p.x, p.z), p.z); s.root.rotation.y = Math.PI - p.yaw; s.at.set(p.x, 0, p.z); }
        }
        want.add(u.id);
        setSoldierClass(s, kit, u.cls);
        const tone = toneOf(u.id);
        if (s.side !== u.side || s.tone !== tone) { s.mesh.material = teamMaterial(kit, tint[u.side] || '#ffffff', tone); s.side = u.side; s.tone = tone; }
        s.root.visible = true;
        if (u.alive) { s.root.position.set(u.x, yOf(u.x, u.z), u.z); s.root.rotation.y = Math.PI - u.yaw; s.at.set(u.x, 0, u.z); }
        else s.dieT += dt;
        driveSoldier(s, u, dt, stateOf(u), u.alive ? gripOf : null);
      }
      for (const s of slots) if (s.unit && !want.has(s.unit.id)) free(s);
      return want;
    },
    hideAll() { for (const s of slots) free(s); byUnit.clear(); },
    stats: () => ({ pool: N, shown: slots.filter(s => s.root.visible).length, models: ['infantry'], classes: slots.filter(s => s.root.visible).map(s => s.cls), tones: slots.filter(s => s.root.visible).map(s => s.tone), tris: kit.tris,
      slots: slots.filter(s => s.unit).map(s => ({ id: s.unit.id, alive: s.unit.alive, dead: s.dead, dieT: +(s.dieT || 0).toFixed(2), visible: s.root.visible, at: s.root.position.toArray().map(v => +v.toFixed(2)) })) }),
  };
}

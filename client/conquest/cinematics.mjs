// Ground Conquest cutscenes (Dec 10, 2026; Derrik: short scenes, 4–8 s, letterboxed, one-tap skip, full only the first time
// per session). Two scenes through the shared client/js/cutscene.mjs (bars, title card, Skip, session memory, ?cutscenes=0):
//  · landing (first deploy of a battle): your faction's dropship comes in over the field, flares over the spawn post, drops
//    you and climbs away; the camera ends behind the spawn point so the cut to play is smooth. Full 6 s the first time per
//    session, then none (you just deploy).
//  · victory (you win): a slow rising orbit round your soldier (or the centre post if you fell) with a VICTORY card; the end
//    card waits for it. Full 6 s the first time per session, 2.5 s after.
// The page calls step(dt) every frame; while it returns true this module owns the camera (cameraStep is skipped).
// Automated browsers (navigator.webdriver) get no cutscenes unless ?cutscenes=1, so existing smokes deploy at once.
// Budget: one dropship mesh (the faction's CC-BY freighter GLB from assets/space/races, scaled to ~24 m; credited in
// SOURCES.md there), loaded only when the landing will play; engine glow and dust from the weapon-FX flash pool.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { playCutscene, seen, CUTSCENES_ON, ease, clamp01 } from '../js/cutscene.mjs';

const Q = new URLSearchParams(location.search);
export const CINE_ON = CUTSCENES_ON && (Q.get('cutscenes') === '1' || !navigator.webdriver);
const SHIP = { league: 'frt-star-lo', corsairs: 'frt-old', covenant: 'frt-felipe' };
export const LANDING_S = 6, VICTORY_S = 6, VICTORY_SHORT = 2.5;

// pure: which way the dropship flies in for a landing at L: from over the middle of the field toward L (so the camera never
// leaves the terrain); unit (dx, dz) along the approach, and (px, pz) across it
export function approachOf(L) {
  const dl = Math.hypot(L.x, L.z); let dx = 1, dz = 0;
  if (dl > 12) { dx = L.x / dl; dz = L.z / dl; }
  return { dx, dz, px: -dz, pz: dx };
}
// pure: the dropship position for a landing at L, sampled at k ∈ [0,1]: glide in and down (0–.62), flare over the drop
// point (.62–.8), climb away across the field (.8–1)
export function dropshipAt(L, k, out = { x: 0, y: 0, z: 0 }) {
  const { dx, dz, px, pz } = approachOf(L);
  const S0 = { x: L.x - dx * 95, y: L.y + 55, z: L.z - dz * 95 }, H = { x: L.x, y: L.y + 7, z: L.z }, S2 = { x: L.x + px * 80 - dx * 30, y: L.y + 75, z: L.z + pz * 80 - dz * 30 };
  if (k < .62) { const e = ease(k / .62); out.x = S0.x + (H.x - S0.x) * e; out.z = S0.z + (H.z - S0.z) * e; out.y = S0.y + (H.y - S0.y) * (1 - (1 - e) ** 2); }
  else if (k < .8) { const t = (k - .62) / .18; out.x = H.x; out.z = H.z; out.y = H.y - Math.sin(t * Math.PI) * 2.2; }   // flare: dip to the drop height and back
  else { const e = ((k - .8) / .2) ** 2; out.x = H.x + (S2.x - H.x) * e; out.y = H.y + (S2.y - H.y) * e; out.z = H.z + (S2.z - H.z) * e; }
  return out;
}

export function createCinematics({ S, C, gy, me, power, sectorName, from = '', FXW, lowTier = false }) {
  let ship = null, shipLoad = null, cs = null, scene = null, endCb = null;
  const V = new THREE.Vector3(), W = new THREE.Vector3(), P0 = { x: 0, y: 0, z: 0 }, P1 = { x: 0, y: 0, z: 0 };
  function loadShip() {
    if (shipLoad) return shipLoad;
    shipLoad = new GLTFLoader().loadAsync(`../assets/space/races/${SHIP[me] || SHIP.league}.glb`).then(g => {
      const root = g.scene, box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), k = 24 / Math.max(size.x, size.y, size.z, .01), c = box.getCenter(new THREE.Vector3());
      root.position.sub(c).multiplyScalar(k); root.scale.setScalar(k);
      ship = new THREE.Group(); ship.add(root); ship.name = 'cq_dropship'; ship.visible = false; S.add(ship); return ship;
    }).catch(e => { console.warn('dropship', e.message); return null; });
    return shipLoad;
  }
  // preload while the deploy screen is up, only if the landing will actually play
  const landingWanted = () => CINE_ON && !seen('gc-landing');
  if (landingWanted()) void loadShip();

  function landing(L, yawToMid, onEnd) {
    if (!landingWanted()) { onEnd?.(); return false; }
    const sub = from === 'capital' ? `Their flagship is down · ${power.name} takes the surface` : `${power.name} dropship inbound`;
    cs = playCutscene({ id: 'gc-landing', full: LANDING_S, short: 0, title: sectorName, sub, titleAt: .12, bodyClass: 'cq-cut', onEnd: () => { if (ship) ship.visible = false; scene = null; const f = endCb; endCb = null; f?.(); } });
    if (!cs) { onEnd?.(); return false; }
    scene = { kind: 'landing', L: { x: L.x, y: gy(L.x, L.z), z: L.z }, yaw: yawToMid, dust: 0, ap: approachOf(L), head: null }; endCb = onEnd;
    if (ship) ship.visible = true; else void loadShip().then(s => { if (s && scene?.kind === 'landing') s.visible = true; });
    return true;
  }
  function victory(focus, onEnd) {
    if (!CINE_ON) { onEnd?.(); return false; }
    cs = playCutscene({ id: 'gc-victory', full: VICTORY_S, short: VICTORY_SHORT, title: 'VICTORY', sub: `${sectorName} · held by ${power.name}`, titleAt: .15, bodyClass: 'cq-cut', onEnd: () => { scene = null; const f = endCb; endCb = null; f?.(); } });
    if (!cs) { onEnd?.(); return false; }
    scene = { kind: 'victory', F: { x: focus.x, y: gy(focus.x, focus.z), z: focus.z }, a0: Math.atan2(focus.x, focus.z) + Math.PI * .8, flare: 0 }; endCb = onEnd;
    return true;
  }
  // per frame: true = the camera is ours this frame
  function step(dt) {
    if (!cs || !scene) return false;
    if (!cs.step(dt)) { cs = null; return false; }
    const k = cs.k;
    if (scene.kind === 'landing') {
      const L = scene.L; dropshipAt(L, k, P0); dropshipAt(L, Math.min(1, k + .01), P1);
      if (ship) { ship.position.set(P0.x, P0.y, P0.z); const hx = P1.x - P0.x, hz = P1.z - P0.z; if (hx * hx + hz * hz > 1e-4) scene.head = Math.atan2(hx, hz); ship.rotation.set(0, scene.head ?? 0, 0); }   // level flight: yaw along the horizontal path only
      // engine glow under the hull + dust while it flares low
      W.set(P0.x, P0.y - 1.6, P0.z); FXW.blip(W, 3.2, 0xffa040); FXW.blip(W, 1.6, 0xffffff);
      if (k > .55 && k < .85 && (scene.dust -= dt) <= 0) { scene.dust = lowTier ? .18 : .09; const a = Math.random() * 6.28, r = 3 + Math.random() * 6; W.set(L.x + Math.cos(a) * r, L.y + .4, L.z + Math.sin(a) * r); FXW.blip(W, 2.6, 0x8a7458); }
      // camera: chase the ship in → low ground shot looking up at the flare → swing behind the spawn point
      const A = scene.ap, gx = L.x + A.px * 28 + A.dx * 10, gz = L.z + A.pz * 28 + A.dz * 10;   // the ground camera: beside the drop point
      if (k < .5) { const e = ease(k / .5), r = 44 - e * 14; C.position.set(P0.x + A.px * r - A.dx * 10, P0.y + 9 - e * 4, P0.z + A.pz * r - A.dz * 10); V.set(P0.x, P0.y, P0.z); }
      else if (k < .82) { C.position.set(gx, Math.max(L.y, gy(gx, gz)) + 2.2, gz); V.set(P0.x, P0.y - 1, P0.z); }
      else { const e = ease((k - .82) / .18), bx = L.x - Math.sin(scene.yaw) * 4.2, bz = L.z + Math.cos(scene.yaw) * 4.2;
        C.position.set(gx + (bx - gx) * e, L.y + 2.2, gz + (bz - gz) * e);
        V.set(P0.x + (L.x + Math.sin(scene.yaw) * 30 - P0.x) * e, P0.y + (L.y + 1.6 - P0.y) * e, P0.z + (L.z - Math.cos(scene.yaw) * 30 - P0.z) * e); }
    } else {
      const F = scene.F, a = scene.a0 + k * 1.3, r = 13 - k * 4, h = 6.5 - k * 3.5;
      C.position.set(F.x + Math.sin(a) * r, Math.max(F.y + h, gy(F.x + Math.sin(a) * r, F.z + Math.cos(a) * r) + 1), F.z + Math.cos(a) * r); V.set(F.x, F.y + 1.4, F.z);
      if ((scene.flare -= dt) <= 0 && clamp01(k) < .9) { scene.flare = .45; W.set(F.x + (Math.random() - .5) * 30, F.y + 18 + Math.random() * 10, F.z + (Math.random() - .5) * 30); FXW.explode(W, 2.2); }
    }
    C.lookAt(V);
    if (Math.abs(C.fov - 62) > .01) { C.fov = 62; C.updateProjectionMatrix(); }
    return true;
  }
  return { landing, victory, step, get active() { return !!scene; }, get kind() { return scene?.kind || null; }, skip: () => cs?.skip(), get ship() { return ship; } };
}

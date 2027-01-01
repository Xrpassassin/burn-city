// Lake motorboats: walk up to the boat dock, board, drive with walk controls (WASD / joystick), exit at a dock.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { emberHarborEnabled, paintDockTimber, motorboatPierEnabled, buildMotorboatPier, fishingPierMatteMaterial } from './dock-timber.mjs';
import { POCKET_COURT_DAYLIGHT_GLSL } from './street-prop-art.mjs';
import { boatById } from './fishing-rules.mjs';
import { createFishingBoat } from './fishing-boat-models.mjs';
const W = () => window.__city;
const B = window.__boat = { active: false, pos: new THREE.Vector3(), boats: [], cur: null, peer, removeBoat };
let docks = [], barEl;
function removeBoat(boat) {
  boat.removeFromParent();
  boat.userData.disposeBoat();
}
function peer(p) {
  const c = W(), spec = boatById(p.bt || 'skiff');
  if (p.b && (!p.boat || p.boatType !== spec.id)) {
    if (p.boat) removeBoat(p.boat);
    p.boat = createFishingBoat(spec); p.boatType = spec.id; c.S.add(p.boat);
  }
  if (p.boat) {
    p.boat.visible = !!p.b;
    if (p.b) { p.boat.position.set(p.g.position.x, 0.1, p.g.position.z); p.boat.rotation.y = (p.r || 0) + Math.PI; }
  }
}
function fleetProfile() {
  try { return window.__fish?.prof?.() || JSON.parse(localStorage.getItem('bcFish') || '{}') } catch (e) { return {} }
}
function spawnFleetBoat(id) {
  if (!B.privateDock) return;
  const spec = boatById(id), { base, dir, side, yaw } = B.privateDock, c = W();
  const m = createFishingBoat(spec);
  const p = base.clone().addScaledVector(dir, 6.5).addScaledVector(side, 3.6); p.y = 0.1;
  m.position.copy(p); m.rotation.y = yaw + Math.PI; c.S.add(m);
  B.boats.push({ id: spec.id, boat: spec, m, h: yaw + Math.PI, v: 0 });
}
function syncFleetBoat() {
  if (!B.privateDock || B.active) return;
  const profile = fleetProfile(), id = boatById(profile.selectedBoat).id;
  if (B.boats.length === 1 && B.boats[0].id === id) return;
  for (const b of B.boats) removeBoat(b.m);
  B.boats.length = 0; spawnFleetBoat(id);
}
function build() {
  const c = W(), e = window.__estate, f = window.__fishWorld, base = f.shoreAt(-95), { dir, side } = f.dock, yaw = Math.atan2(dir.x, dir.z);
  const g = [], query=new URLSearchParams(location.search), harborArt=emberHarborEnabled(query,window.__cityScene), motorboatArt=motorboatPierEnabled(query,window.__cityScene);
  const P=(w,h,d,x,y,z,role,index=0)=>{
    const geo=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
    g.push(harborArt?paintDockTimber(THREE,geo,role,index):geo);
  };
  let deckGeo;
  if(motorboatArt)deckGeo=buildMotorboatPier(THREE,mergeGeometries,c.TIER==='low');
  else {
    for(let z=-2,i=0;z<16;z+=1.1,i++)P(3.6,.18,.9,0,1.1,z,'plank',i);
    for(let z=0;z<16;z+=5)for(const x of [-1.6,1.6])P(.35,2.2,.35,x,.3,z,'pile');
    deckGeo=mergeGeometries(g);g.forEach(geo=>geo.dispose());
  }
  // Same scoped matte daylight grade as the public timber pier: no new
  // light or emissive surface; retain the existing Lambert rollback.
  const material=motorboatArt?fishingPierMatteMaterial(THREE,c.U,POCKET_COURT_DAYLIGHT_GLSL):new THREE.MeshLambertMaterial(harborArt?{color:0xffffff,vertexColors:true}:{color:0x7a5636});
  const dm = new THREE.Mesh(deckGeo, material); dm.name='city-motorboat-pier';dm.position.copy(base).setY(0); dm.rotation.y = yaw; c.S.add(dm);
  docks = [{ base, tip: base.clone().addScaledVector(dir, 14) }, { base: f.dock.base, tip: f.dock.tip.clone().setY(0) }];
  B.privateDock = { base, dir, side, yaw }; B.dockPos = base;
  spawnFleetBoat(fleetProfile().selectedBoat || 'skiff');
  // A visible darker central basin marks the deep-water fishing ground.
  if (e?.lakeC && e?.D) {
    const radius = e.D * .38;
    const basin = new THREE.Mesh(new THREE.CircleGeometry(radius, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x06284a, transparent: true, opacity: .13, depthWrite: false }));
    const deepC=e.deepC||e.lakeC;basin.position.set(deepC.x, .035, deepC.z); c.S.add(basin);
    const edge = new THREE.Mesh(new THREE.RingGeometry(radius - .45, radius, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4ac9ff, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide }));
    edge.position.set(deepC.x, .055, deepC.z); c.S.add(edge);
    B.deepZone = { x: deepC.x, z: deepC.z, radius };
  }
  (window.__decks = window.__decks || []).push({ base, dir, side, v0: -3, v1: 15.6, hw: 1.8, h: 1.2 });
  barEl = document.createElement('div'); barEl.id = 'bBar'; barEl.style.cssText = 'position:fixed;right:12px;bottom:calc(330px + env(safe-area-inset-bottom));z-index:31;display:none'; barEl.innerHTML = '<button style="font:700 15px system-ui;padding:11px 16px;border-radius:12px;border:1px solid #2ad0ff88;background:#071822e6;color:#dff6ff"></button>'; document.body.append(barEl);
  barEl.firstChild.onclick = () => B.active ? leave() : board(); window.__boatWorld = { docks, base, privateDock: B.privateDock, deepZone: B.deepZone };
}
let near = null;
function board() { if (!near) return; if (window.__skate?.active) window.__skate.toggle(false); B.cur = near; B.active = true; B.pos.copy(near.m.position) }
function leave() { const d = nearDock(); if (!d) return; const c = W(), b = B.cur; B.active = false; b.v = 0; c.P.pos.copy(d.base).addScaledVector(window.__fishWorld.dock.dir, 3).setY(1.2); c.P.vel.set(0, 0, 0); B.cur = null }
const nearDock = () => docks.find(d => { const p = B.pos; for (let k = 0; k <= 4; k++) { const q = d.base.clone().lerp(d.tip, k / 4); if (Math.hypot(q.x - p.x, q.z - p.z) < 9) return true } return false });
const inside = (x, z) => window.__estate.inLake(x, z) && !window.__cityProps?.partyBarge?.blocksBoat(x, z) && !window.__cityProps?.chickenWaterfront?.blocksBoat(x, z);
// called from updExplore while active: f throttle, s steer
B.drive = (dt, f, s) => { const b = B.cur, c = W(), t = performance.now() / 1000; const power = b.boat?.speed || 1; b.v += f * 14 * power * dt; b.v *= Math.pow(0.55, dt); b.v = Math.max(-4, Math.min(14 * power, b.v));
  b.h -= s * dt * (0.4 + Math.min(1.4, Math.abs(b.v) * 0.18)) * Math.sign(b.v || 1);
  const fx = -Math.sin(b.h), fz = -Math.cos(b.h), nx = b.m.position.x + fx * b.v * dt, nz = b.m.position.z + fz * b.v * dt, sg = Math.sign(b.v || 1);
  if (inside(nx + fx * 3 * sg, nz + fz * 3 * sg) && inside(nx, nz)) { b.m.position.x = nx; b.m.position.z = nz } else b.v *= -0.3;
  b.m.position.y = 0.1 + Math.sin(t * 2.1) * 0.08; b.m.rotation.set(Math.sin(t * 1.7) * 0.03 - b.v * 0.004, b.h, Math.sin(t * 1.3) * 0.04 + s * 0.05, 'YXZ');
  B.pos.copy(b.m.position); const seat = b.m.position.clone().setY(0.9), cam = seat.clone().add(new THREE.Vector3(-fx * 11, 4.5, -fz * 11));
  c.C.position.lerp(cam, 1 - Math.pow(0.002, dt)); c.C.lookAt(seat.clone().add(new THREE.Vector3(fx * 6, 0.5, fz * 6))); return seat };
function tick() { requestAnimationFrame(tick); if (window.__cityPaused) return; const c = W(); if (!barEl) return; const walk = c.getMode() === 'explore', t = performance.now() / 1000; syncFleetBoat();
  if (!walk && B.active) { B.active = false; B.cur.v = 0; B.cur = null }
  for (const b of B.boats) if (b !== B.cur) b.m.position.y = 0.1 + Math.sin(t * 2 + b.h) * 0.06;
  let lbl = ''; if (B.active) { if (nearDock()) lbl = '⚓ Exit boat' } else if (walk) { near = B.boats.find(b => Math.hypot(b.m.position.x - c.P.pos.x, b.m.position.z - c.P.pos.z) < 6) || null; if (near) lbl = '🚤 Board boat' }
  barEl.style.display = lbl ? 'block' : 'none'; if (lbl && barEl.firstChild.textContent !== lbl) barEl.firstChild.textContent = lbl }
B.board = () => { near = B.boats[0] || null; board() }; B.leave = leave; B.getSelectedBoat = () => boatById(fleetProfile().selectedBoat); B.getDeepWater = () => !!(B.active && B.deepZone && Math.hypot(B.pos.x - B.deepZone.x, B.pos.z - B.deepZone.z) < B.deepZone.radius);
(function boot() { if (!window.__fishWorld || !W()) return setTimeout(boot, 600); build(); requestAnimationFrame(tick) })();

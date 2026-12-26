import { closeToShip } from './space-last-ship.mjs';
// Space Fleet runtime (lazy from city-space.mjs; rules in space-fleet-core.mjs, server in server/space-fleet.js).
// Kill switch ?fleet=0 (one pad, no ship field, no proxies, every dock is port 0 as before). Test hook ?fleettest=1 or
// ?debug=1 → window.__citySpace.fleet.
// 1. Airport: pads 1–5 beside the original CB1 pad (one InstancedMesh, the pad's own geometry + material, 1 draw) and a
//    parked ship on every pad nobody is flying from (instanced proxy, shares the peers' draw).
// 2. Shared visibility: pilots flying CB1 in City airspace send a ship field on the City presence socket (city.js, index
//    15); everyone in the City draws them as one InstancedMesh of a procedural CB1-class proxy (≤ 30 instances, 1 draw,
//    MeshStandard vertex colours = a program the City already links), smoothed from the 3 Hz snapshots.
// 3. Docking ports: ISS 4 / Burn Station 6, assigned by the server on the City socket; overflow queues and the ship flies
//    a holding pattern until a port frees (re-asked every 3 s; kept alive every 8 s while docked).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLEET_PADS, takenPads, nearestPad, lerpAngle, shipField, fieldHull } from './space-fleet-core.mjs';
import { loadShipModels, HULL_MODEL, SHIP_MODELS_ON, shipQuat } from '../space/space-ship-models.mjs';

const Q = new URLSearchParams(location.search);
export const FLEET_ON = Q.get('fleet') !== '0';
const MAXI = 30;

function proxyGeo() {   // CB1-class silhouette, nose −Z, ~1.24 units long (CB1 GLB is scaled the same way), vertex-coloured
  const tint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; };
  return mergeGeometries([
    tint(new THREE.ConeGeometry(.17, .78, 10).rotateX(-Math.PI / 2).translate(0, .2, -.22), 0xc9ced6),
    tint(new THREE.CylinderGeometry(.17, .2, .42, 10).rotateX(Math.PI / 2).translate(0, .2, .36), 0x9aa1ab),
    tint(new THREE.SphereGeometry(.11, 10, 6).scale(1, .7, 1.6).translate(0, .3, -.12), 0x2fd9ff),
    tint(new THREE.BoxGeometry(1.15, .04, .34).translate(0, .16, .22), 0x7d848f),
    tint(new THREE.BoxGeometry(.04, .26, .22).translate(0, .36, .48), 0xff7a1a),
    tint(new THREE.CylinderGeometry(.07, .08, .3, 8).rotateX(Math.PI / 2).translate(.28, .14, .44), 0x50565f),
    tint(new THREE.CylinderGeometry(.07, .08, .3, 8).rotateX(Math.PI / 2).translate(-.28, .14, .44), 0x50565f),
    tint(new THREE.CircleGeometry(.065, 8).translate(.28, .14, .6), 0x7fe6ff), tint(new THREE.CircleGeometry(.065, 8).translate(-.28, .14, .6), 0x7fe6ff),
  ].map(g => { g.computeVertexNormals(); return g; }), false);
}

// GoF-style soft entry for the docked menus and chips (no hard cut): opacity + the independent `translate` property, so
// sheets keep their own transform positioning. Reduced-motion users get the plain show.
const FADE_CSS = `@keyframes bcFleetIn{from{opacity:0;translate:0 14px}to{opacity:1;translate:0 0}}@keyframes bcFleetFade{from{opacity:0}to{opacity:1}}
#bcSwSheet:not([hidden]){animation:bcFleetFade .3s ease-out both}#bcSwSheet:not([hidden]) .sh,#bcGofTerm,#bcIssEnter:not([hidden]){animation:bcFleetIn .34s cubic-bezier(.2,.8,.2,1) both}
@media (prefers-reduced-motion:reduce){#bcSwSheet,#bcSwSheet .sh,#bcGofTerm,#bcIssEnter{animation:none!important}}`;
export function createFleet({ city, padGeo, padMat, scale, launch, myPad, flying, pilotHull = () => 'CB1', test = false }) {
  const c = city, S = c.S;
  if (!document.getElementById('bcFleetCss')) { const st = document.createElement('style'); st.id = 'bcFleetCss'; st.textContent = FADE_CSS; document.head.append(st); }
  // ---- extra pads (1 draw) + ship proxies (1 draw)
  const gy = (x, z) => c.groundAt ? c.groundAt(x, z, 0) : 0;
  const extra = FLEET_PADS.slice(1), M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const pads = new THREE.InstancedMesh(padGeo, padMat, extra.length); pads.name = 'fleet_pads';
  extra.forEach((p, i) => { M.makeTranslation(p.x, gy(p.x, p.z), p.z); pads.setMatrixAt(i, M); }); S.add(pads);
  const ships = new THREE.InstancedMesh(proxyGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .2, emissive: 0x3a4250, emissiveIntensity: .7 }), MAXI);
  ships.name = 'fleet_ships'; ships.count = 0; ships.frustumCulled = false; S.add(ships);
  // warm the one program before the first parked ship shows (it is the City's MeshStandard vertex-colour program)
  (async () => { const R = c.R; if (!R || !c.comp) return; ships.count = 1; const rt = R.getRenderTarget(); try { R.setRenderTarget(c.comp.readBuffer); const j = R.compileAsync ? R.compileAsync(ships, c.C, S) : R.compile(ships, c.C, S); R.setRenderTarget(rt); await j; } catch { R.setRenderTarget(rt); } ships.count = 0; })();
  // Never fetch the shared hull pack at City boot. Near peers start the one
  // shared request; distant peers use proxies. Live instances expire offscreen.
  const real = new Map(); let realModels = null, modelLoad = null, retryAt = 0;
  function realMesh(id, now) {
    const key = HULL_MODEL[id]; if (!SHIP_MODELS_ON || !key) return null;
    let o = real.get(key);
    if (o) { o.lastUsed = now; return o.ready ? o : null; }
    if (!realModels) {
      if (!modelLoad && now >= retryAt) modelLoad = loadShipModels({ lo: !!(c.MOBILE || c.TIER === 'low') })
        .then(r => { realModels = r.models; }).catch(() => { retryAt = performance.now() + 10000; }).finally(() => { modelLoad = null; });
      return null;
    }
    const m = realModels.get(key); if (!m) return null;
    o = new THREE.InstancedMesh(m.geometry, m.material, MAXI); o.name = 'fleet_' + key; o.frustumCulled = false; o.count = 0; o.ready = false; o.lastUsed = now;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3).fill(1), 3);
    real.set(key, o); S.add(o);
    (async () => { const R = c.R, rt = R?.getRenderTarget(); try { if (R && c.comp) {
      o.count = 1; R.setRenderTarget(c.comp.readBuffer);
      const j = R.compileAsync ? R.compileAsync(o, c.C, S) : R.compile(o, c.C, S);
      R.setRenderTarget(rt); o.count = 0; await j;
    }} catch { R?.setRenderTarget(rt); } o.count = 0; o.ready = true; })();
    return null;
  }
  const peerPose = new Map();   // peer id → { yaw, pitch } (positions come from city.js's own smoothing of p.g)
  let shown = 0, peersFlying = 0, parkedNear = false;
  function peerShips() { const out = []; for (const p of (window.__peers || new Map()).values()) if (Array.isArray(p.sh)) out.push(p); return out; }
  function frame(dt) {
    const now = performance.now(), k = 1 - Math.exp(-dt * 8), list = peerShips(), taken = takenPads(list.map(p => p.sh));
    const camera = c.C.position;
    parkedNear = FLEET_PADS.some(p => closeToShip(camera, {x:p.x,y:gy(p.x,p.z),z:p.z}, parkedNear));
    let n = 0, nReal = 0;
    for (const o of real.values()) o.count = 0;
    peersFlying = list.length;
    // parked ships on pads nobody is flying from (not mine: my own CB1 is the real model)
    for (const p of parkedNear ? FLEET_PADS : []) { if (n >= MAXI) break; if (taken.has(p.i) || p.i === myPad()) continue; E.set(0, -Math.PI / 2, 0); Qt.setFromEuler(E); M.compose(V.set(p.x, gy(p.x, p.z) + .5, p.z), Qt, Sc.setScalar(scale)); ships.setMatrixAt(n++, M); }
    for (const p of list) {
      if (n + nReal >= MAXI) break;
      if (camera.distanceToSquared(p.g.position) > 900 * 900) continue;
      let q = peerPose.get(p.id); if (!q) { q = { yaw: p.sh[3], pitch: p.sh[4] }; peerPose.set(p.id, q); }
      q.yaw = lerpAngle(q.yaw, p.sh[3], k); q.pitch += (p.sh[4] - q.pitch) * k;
      const h = fieldHull(p.sh), o = h !== 'cb1' && camera.distanceToSquared(p.g.position) < 280 * 280 ? realMesh(h,now) : null;
      if (o) { shipQuat(HULL_MODEL[h], q.yaw, q.pitch, 0, Qt); M.compose(V.copy(p.g.position), Qt, Sc.setScalar(1)); o.setMatrixAt(o.count++, M); nReal++; continue; }   // real hull, metres
      shipQuat('cb1', q.yaw, q.pitch, 0, Qt); M.compose(V.copy(p.g.position), Qt, Sc.setScalar(scale)); ships.setMatrixAt(n++, M);
    }
    for (const id of peerPose.keys()) if (!list.some(p => p.id === id)) peerPose.delete(id);
    for (const [key,o] of real) {
      o.visible = o.count > 0;
      if (o.count) o.instanceMatrix.needsUpdate = true;
      else if (o.ready && now - o.lastUsed > 5000) { S.remove(o); o.dispose(); real.delete(key); }
    }
    ships.count = n; shown = n + nReal; ships.instanceMatrix.needsUpdate = true;
  }
  // ---- board any free pad (pad 0 keeps city-space's own interactor)
  (window.__interactors = window.__interactors || []).push(pl => {
    if (flying()) return null; const near = nearestPad(pl.x, pl.z); if (!near || near.pad.i === 0) return null;
    const taken = takenPads(peerShips().map(p => p.sh)).has(near.pad.i);
    return { d: near.gap, label: taken ? `Pad ${near.pad.i + 1} · a pilot is flying from here` : `Board ${pilotHull()} · pad ${near.pad.i + 1}`, act: () => { if (!taken) launch(near.pad.i); } };
  });
  // ---- docking ports over the City socket (city.js forwards {t:'dock'} replies to window.__cityDock)
  let dock = { st: null, slot: null, queue: 0, cb: null, at: 0, keep: 0 };
  const sendCity = o => { const ws = window.__cityNet?.ws; if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
  window.__cityDock = m => { if (m.st !== dock.st) return; dock.slot = m.slot; dock.queue = m.queue || 0; dock.at = performance.now(); dock.cb?.(m.slot, dock.queue); };
  // cb(slot ≥ 0 | -1 queued, queuePos). The server (single-threaded, server/space-fleet.js) is the only one that hands out
  // ports, so two pilots asking at once can never share one: while the socket is open we never guess a port locally, we
  // re-ask (dockFrame) until the reply lands. Only with no City socket at all (offline / killed) do we fly to port 0.
  function claim(st, cb) {
    dock = { st, slot: null, queue: 0, cb, at: 0, keep: performance.now() + 1500 };
    if (!sendCity({ t: 'dock', st })) { dock.slot = 0; cb(0, 0); }
  }
  function release() { if (dock.st) sendCity({ t: 'undock' }); dock = { st: null, slot: null, queue: 0, cb: null, at: 0, keep: 0 }; }
  function dockFrame() {   // keep-alive while holding a port; re-ask while queued (wall clock: slow frames must not starve it)
    if (!dock.st) return; const t = performance.now();
    if (t >= dock.keep) {
      dock.keep = t + (dock.slot === null ? 1500 : dock.slot === -1 ? 3000 : 8000);
      if (!sendCity({ t: 'dock', st: dock.st }) && dock.slot === null) { dock.slot = 0; dock.cb?.(0, 0); }   // socket gone while waiting: offline fallback
    }
  }
  const api = { frame: dt => { frame(dt); dockFrame(); }, claim, release, get dock() { return { st: dock.st, slot: dock.slot, queue: dock.queue }; },
    stats: () => ({ pads: FLEET_PADS.length, shown, peersFlying, real: Object.fromEntries([...real].map(([k, o]) => [k, o.ready ? o.count : 'warming'])), draws: 2, dock: { st: dock.st, slot: dock.slot, queue: dock.queue } }), field: shipField };
  return api;
}

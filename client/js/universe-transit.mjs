import * as THREE from 'three';
import { STATION, canBoard } from './universe-transit-core.mjs';
import { boardRows, buttonPlaces, planOf, resolveWorlds } from './starline-travel-core.mjs';
import { DESTINATIONS } from './starline-destinations.mjs';
import { buildStarlineStation } from './starline-station.mjs';
import { BAYS, bayLocal, claimBay, flightOffset, starlineEvent } from './starline-pods-core.mjs';

export { STATION };

const FLIGHT_MS = 2200;

export function mountUniverseTransit({ scene, camera, player, mode, blocked, focus, landing, places, catalog, feedback, travel, jump }) {
  const el = document.createElement('button');
  el.type = 'button'; el.id = 'universe-train'; el.textContent = 'Board the Starline'; el.hidden = true;
  el.style.cssText = 'position:fixed;z-index:49;top:max(env(safe-area-inset-top),58px);left:50%;transform:translateX(-50%);min-height:42px;padding:5px 14px;border:1px solid #84ebff;border-radius:10px;background:#0d2035;color:#dbf9ff;font:bold 14px system-ui';
  document.body.append(el);
  const dial = document.createElement('dialog');
  dial.setAttribute('aria-label', 'Starline destinations');
  dial.style.cssText = 'max-width:min(430px,88vw);border:1px solid #84ebff;border-radius:14px;background:#0d2035;color:#dbf9ff;font:16px system-ui;padding:18px';
  document.body.append(dial);
  const flash = document.createElement('div');
  flash.hidden = true; flash.setAttribute('role', 'status');
  flash.style.cssText = 'position:fixed;inset:0;z-index:95;display:none;place-items:center;background:repeating-conic-gradient(from 0deg at 50% 50%,#e0fcff 0deg,#0b3859 1deg,#020616 7deg);color:white;font:bold 22px system-ui;text-shadow:1px 2px #041020';
  if (jump) document.body.append(flash);
  const group = new THREE.Group();
  group.name = 'universe-starline';
  scene.add(group);
  const enabledCities = (catalog || places)();
  const allowed = new Set(enabledCities.map(c => c.id));
  const worlds = resolveWorlds(DESTINATIONS.filter(d => d.entry !== 'pilot' || allowed.has(d.id)));
  const station = buildStarlineStation(THREE, { rows: boardRows(worlds, enabledCities) });
  group.add(station.root);
  station.root.position.set(STATION.x, 0, STATION.z);
  const metal = station.metal, glow = station.glow;
  const podMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.7, 2.2), metal, BAYS);
  const winMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.86, 0.22, 0.08), glow, BAYS);
  podMesh.userData.noBatch = winMesh.userData.noBatch = 1;
  podMesh.frustumCulled = winMesh.frustumCulled = false;
  const streakMat = new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const streak = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 5.5), streakMat);
  streak.visible = false; streak.frustumCulled = false;
  group.add(podMesh, winMesh, streak);
  const dummy = new THREE.Object3D();
  const states = Array(BAYS).fill(null);
  const remotes = [];
  let ride = null, chosen = 0;
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function placePod(i, extra) {
    const b = bayLocal(i);
    const x = STATION.x + b.x + (extra?.x || 0), y = b.y + (extra?.y || 0), z = STATION.z + b.z + (extra?.z || 0);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    podMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, y + 0.22, z + 0.62);
    dummy.updateMatrix();
    winMesh.setMatrixAt(i, dummy.matrix);
    return { x, y, z };
  }
  function parkIdle() {
    for (let i = 0; i < BAYS; i++) if (states[i] == null) placePod(i);
    podMesh.instanceMatrix.needsUpdate = winMesh.instanceMatrix.needsUpdate = true;
  }
  parkIdle();
  const eligible = () => canBoard({ mode: mode(), player: player(), blocked: blocked(), riding: !!ride });
  function tell(op, bay, dest) {
    const ws = window.__cityNet?.ws;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'sl', op, bay, dest }));
  }
  function nearestBay() {
    const p = player();
    let best = 0, score = Infinity;
    for (let i = 0; i < BAYS; i++) {
      const b = bayLocal(i);
      const d = Math.hypot(p.x - (STATION.x + b.x), p.z - (STATION.z + b.z));
      if (d < score) { score = d; best = i; }
    }
    return best;
  }
  function start(place) {
    if (!eligible()) return;
    const bay = claimBay(states, { prefer: chosen });
    states[bay] = 'local';
    const saved = focus(null, 'capture');
    const jumpId = jump?.(place.id, true) ? place.id : null;
    ride = { place, saved, bay, phase: 'out', start: performance.now(), jumpId };
    document.body.classList.add('bc-starline-ride');
    dial.close(); el.hidden = true;
    focus(null, 'ride');
    tell('depart', bay, place.id);
    if (jumpId) { flash.textContent = 'STARLINE · LIGHTSPEED'; flash.style.display = 'grid'; flash.hidden = false; }
  }
  function listed() {
    return buttonPlaces(places(), worlds).map(place => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = place.label; b.onclick = () => start(place);
      b.style.cssText = 'display:block;width:100%;margin:6px 0;min-height:42px;text-align:left';
      if (!place.pilot && place.place) b.title = place.place;
      return b;
    });
  }
  function openPicker(bay) {
    if (!eligible()) return;
    chosen = claimBay(states, { prefer: bay });
    dial.replaceChildren();
    const title = document.createElement('h2');
    title.textContent = 'Starline';
    title.style.margin = '0 0 8px';
    dial.append(title);
    const note = document.createElement('p');
    note.textContent = 'Your own pod. Leave whenever you like.';
    note.style.cssText = 'margin:0 0 8px;color:#9fd7e6;font-size:13px';
    dial.append(note);
    for (const b of listed()) dial.append(b);
    const back = document.createElement('button');
    back.type = 'button'; back.textContent = 'Cancel'; back.onclick = () => dial.close(); dial.append(back);
    dial.showModal();
  }
  el.onclick = () => openPicker(nearestBay());
  (window.__tapHooks ||= []).push(e => {
    if (!eligible()) return false;
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(podMesh, false)[0];
    if (!hit || !Number.isInteger(hit.instanceId)) return false;
    openPicker(hit.instanceId);
    return true;
  });
  window.__starlineSeen = raw => {
    const ev = starlineEvent(raw);
    if (!ev) return;
    const bay = claimBay(states, { prefer: ev.bay, protect: ride?.bay });
    states[bay] = 'remote';
    remotes.push({ bay, op: ev.op, start: performance.now() });
  };
  function clearRide(restore) {
    const r = ride;
    if (r) states[r.bay] = null;
    ride = null;
    streak.visible = false;
    flash.hidden = true; flash.style.display = 'none';
    document.body.classList.remove('bc-starline-ride');
    if (restore && r) focus(r.saved, 'restore');
    parkIdle();
  }
  function finishRide(r, result) {
    if (result?.left || result?.held) return;
    if (result?.ok && !result.placed) focus({ x: STATION.x, z: STATION.z + 9, carry: r.saved }, 'arrive');
    else if (!result?.ok && !result?.placed) {
      focus(r.saved, 'restore');
      feedback('Route unavailable. You stayed at your pod.');
    }
  }
  function beginTravel(r) {
    const done = result => {
      if (ride !== r) return;
      if (result?.left || result?.held) { clearRide(false); return; }
      if (!result?.ok && !result?.placed) { clearRide(false); finishRide(r, result); return; }
      r.phase = 'in';
      r.start = performance.now();
      r.landed = result;
      tell('arrive', r.bay, r.place.id);
    };
    if (planOf(r.place).kind === 'pilot') {
      void landing(r.place.id, { move: false }).then(result => done(result?.ok ? { ok: true } : { ok: false }), () => done({ ok: false }));
      return;
    }
    void Promise.resolve(travel?.(r.place, r.saved)).then(done, () => done({ ok: false }));
  }
  const camGoal = new THREE.Vector3(), look = new THREE.Vector3();
  function follow(world, dt) {
    camGoal.set(world.x, world.y + 3.4, world.z + 11);
    camera.position.lerp(camGoal, Math.min(1, dt * 6));
    camera.lookAt(look.copy(world));
  }
  function tick(dt) {
    const show = !blocked();
    group.visible = show; el.hidden = !eligible();
    station.tick(performance.now() / 1000);
    if (window.__starlineHold && /[?&]hubtest=1/.test(location.search)) return;
    if (!show && dial.open) dial.close();
    if (!show && ride) { clearRide(true); return; }
    const now = performance.now();
    let streakAt = null, along = 0;
    for (let i = remotes.length - 1; i >= 0; i--) {
      const flight = remotes[i];
      const u = (now - flight.start) / FLIGHT_MS;
      if (u >= 1) { states[flight.bay] = ride?.bay === flight.bay ? 'local' : null; remotes.splice(i, 1); placePod(flight.bay); continue; }
      const world = placePod(flight.bay, flightOffset(flight.op, u));
      if (!streakAt && u > 0.12 && u < 0.96) { streakAt = world; along = flight.op === 'arrive' ? 1 - u : u; }
    }
    if (ride && (ride.phase === 'out' || ride.phase === 'in')) {
      const u = Math.min(1, (now - ride.start) / FLIGHT_MS);
      const off = flightOffset(ride.phase === 'in' ? 'arrive' : 'depart', u);
      const world = placePod(ride.bay, off);
      along = ride.phase === 'in' ? 1 - u : u;
      streakAt = world;
      follow(world, dt);
      // Full chain cities (Sol City, Sui City, back to Burn City) are their own page: leave mid-climb.
      if (ride.jumpId && ride.phase === 'out' && u >= .45) { ride.phase = 'jump'; jump(ride.jumpId); }
      else if (u >= 1 && ride.phase === 'out') { ride.phase = 'go'; beginTravel(ride); }
      else if (u >= 1 && ride.phase === 'in') {
        const r = ride, result = r.landed;
        states[r.bay] = null;
        ride = null;
        streak.visible = false;
        document.body.classList.remove('bc-starline-ride');
        placePod(r.bay);
        finishRide(r, result || { ok: true });
      }
    }
    streak.visible = !!streakAt && along > 0.12 && along < 0.96;
    if (streak.visible) {
      streak.position.set(streakAt.x, streakAt.y + 0.2, streakAt.z + 3.2);
      streakMat.opacity = Math.min(0.9, along);
    }
    podMesh.instanceMatrix.needsUpdate = winMesh.instanceMatrix.needsUpdate = true;
  }
  if (/[?&]starlinepodstest=1(&|$)/.test(location.search)) {
    // Test hook (?starlinepodstest=1): read the bay row and drive a ride without tapping.
    window.__starlinePods = {
      states: () => states.slice(),
      ride: () => ride && { bay: ride.bay, phase: ride.phase, dest: ride.place.id, jumpId: ride.jumpId },
      remotes: () => remotes.map(f => ({ bay: f.bay, op: f.op })),
      destinations: () => buttonPlaces(places(), worlds).map(p => ({ id: p.id, label: p.label, plan: planOf(p).kind, jump: !!jump?.(p.id, true) })),
      open: bay => { openPicker(bay); return dial.open; },
      depart: (id, bay = 0) => {
        const place = buttonPlaces(places(), worlds).find(p => p.id === id);
        if (!place || !eligible()) return false;
        chosen = claimBay(states, { prefer: bay });
        start(place);
        return true;
      },
    };
  }
  return { tick, get riding() { return !!ride; } };
}

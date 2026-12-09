// Kill switch ?starlinepods=0: the old shared Starline (one pod on the rail, timetable board).
// The default is universe-transit.mjs (personal pods). Keep the mount signature in step with it.
import * as THREE from 'three';
import { POD_SECONDS, STATION, canBoard, railPoint } from './universe-transit-core.mjs';
import { boardRows, buttonPlaces, planOf, resolveWorlds } from './starline-travel-core.mjs';
import { DESTINATIONS } from './starline-destinations.mjs';
import { buildStarlineStation } from './starline-station.mjs';

export { STATION };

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
  const station = buildStarlineStation(THREE, { rows: boardRows(worlds, enabledCities, { timetable: true }), classic: true });
  group.add(station.root);
  station.root.position.set(STATION.x, 0, STATION.z);
  const metal = station.metal, glow = station.glow;
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); group.add(o); return o; };
  const samples = Array.from({ length: 49 }, (_, i) => railPoint(i / 48)).map(p => new THREE.Vector3(p.x, p.y - .9, p.z));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(samples), 48, .19, 4, false), metal, 0, 0, 0);
  const pod = add(new THREE.CapsuleGeometry(1, 4, 3, 10), metal, 0, 0, 0);
  const windowBar = new THREE.Mesh(new THREE.BoxGeometry(.09, .95, 3), glow);
  pod.add(windowBar); windowBar.position.x = .93;
  const up = new THREE.Vector3(0, 1, 0);
  let ride = null;
  const eligible = () => canBoard({ mode: mode(), player: player(), blocked: blocked(), riding: !!ride });
  function start(place) {
    if (!eligible()) return;
    const saved = focus(null, 'capture');
    const jumpId = jump?.(place.id, true) ? place.id : null;
    ride = { place, saved, start: performance.now(), jumpId };
    document.body.classList.add('bc-starline-ride');
    dial.close(); el.hidden = true;
    focus(null, 'ride');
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
  el.onclick = () => {
    if (!eligible()) return;
    dial.replaceChildren();
    const title = document.createElement('h2');
    title.textContent = 'Starline';
    title.style.margin = '0 0 8px';
    dial.append(title);
    const note = document.createElement('p');
    note.textContent = 'Movement mode stays with you.';
    note.style.cssText = 'margin:0 0 8px;color:#9fd7e6;font-size:13px';
    dial.append(note);
    for (const b of listed()) dial.append(b);
    const back = document.createElement('button');
    back.type = 'button'; back.textContent = 'Cancel'; back.onclick = () => dial.close(); dial.append(back);
    dial.showModal();
  };
  const from = new THREE.Vector3(railPoint(0).x, railPoint(0).y, railPoint(0).z);
  const aim = new THREE.Vector3(), tangent = new THREE.Vector3(), chase = new THREE.Vector3();
  function finishRide(r, result) {
    if (result?.left || result?.held) return;
    if (result?.ok && !result.placed) focus({ x: STATION.x, z: STATION.z + 9, carry: r.saved }, 'arrive');
    else if (!result?.ok && !result?.placed) {
      focus(r.saved, 'restore');
      feedback('Route unavailable. You stayed at your departure station.');
    }
  }
  function tick(dt) {
    const show = !blocked();
    group.visible = show; el.hidden = !eligible();
    station.tick(performance.now() / 1000);
    if (!show && dial.open) dial.close();
    if (!ride) { pod.position.copy(from); pod.rotation.set(0, 0, Math.PI / 2); return; }
    const r = ride;
    if (r.finishing) return;
    if (!show) { ride = null; document.body.classList.remove('bc-starline-ride'); flash.hidden = true; flash.style.display = 'none'; focus(r.saved, 'restore'); return; }
    const u = Math.min(1, (performance.now() - r.start) / (POD_SECONDS * 1000)), e = u * u * (3 - 2 * u), p = railPoint(e);
    pod.position.set(p.x, p.y, p.z);
    const next = railPoint(e < .995 ? e + .005 : e - .005);
    aim.set(next.x, next.y, next.z);
    tangent.subVectors(aim, pod.position).normalize(); if (e >= .995) tangent.negate();
    pod.quaternion.setFromUnitVectors(up, tangent);
    chase.copy(pod.position).addScaledVector(tangent, -12); chase.y += 5;
    camera.position.lerp(chase, Math.min(1, dt * 8)); camera.lookAt(pod.position);
    if (r.jumpId && u >= .45) { r.finishing = true; jump(r.jumpId); return; }
    if (u < 1) return;
    r.finishing = true;
    const done = () => { if (ride === r) ride = null; document.body.classList.remove('bc-starline-ride'); };
    if (planOf(r.place).kind === 'pilot') {
      void landing(r.place.id, { move: false }).then(result => {
        finishRide(r, result?.ok ? { ok: true } : { ok: false });
      }, () => finishRide(r, { ok: false })).finally(done);
      return;
    }
    ride = null;
    document.body.classList.remove('bc-starline-ride');
    void Promise.resolve(travel?.(r.place, r.saved)).then(result => finishRide(r, result), () => finishRide(r, { ok: false })).finally(done);
  }
  return { tick, get riding() { return !!ride; } };
}

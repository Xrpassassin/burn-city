// INFAMOUS police cruisers: real patrol cars that come out of the street grid and chase every
// wanted player you can see, on the city's own roads (events.js road graph), with flashing bars,
// traffic pulling over for them and a siren for your own pursuit. Cosmetic only: the server owns
// heat, sight and damage. Reuses the city police-car model + its materials (no new programs, no
// lights). Kill switch: ?infamous=classic (or ?police=0) keeps the old orbiting patrol marker.
import * as THREE from 'three';
import { POLICE, tierCap, wantedCruisers, chaseTarget, allocate, pickSpawn, followPath, trimTail, blockedAhead } from './infamous-police-core.mjs';

const Q = new URLSearchParams(location.search);
export const POLICE_OFF = Q.get('infamous') === 'classic' || Q.get('police') === '0';

export function makeInfamousPolice() {
  const cars = []; // {id(pursuit), x,z,yaw,path,i,speed,g,lb,lr,state:'in'|'park'|'leave',plannedAt,plannedFor,born}
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), pt = new THREE.Vector3();
  let siren = null, stats = { cars: 0, spawned: 0, removed: 0, reroutes: 0 };
  const kit = () => window.__cityEvents?.policeKit;
  function inView(C, x, z, y = 1) { pt.set(x, y, z); return frustum.containsPoint(pt); }
  function makeCar(k) {
    const g = new THREE.Group(); g.name = 'infamous-cruiser';
    const body = new THREE.Mesh(k.geo, k.mat); g.add(body);
    const [, ly, lz, w] = k.lightbar;
    const bar = k.infamousBar || (k.infamousBar = new THREE.BoxGeometry(w / 2, .16, .3));
    const lb = new THREE.Mesh(bar, k.blue), lr = new THREE.Mesh(bar, k.red);
    lb.position.set(-w / 4, ly, lz); lr.position.set(w / 4, ly, lz); g.add(lb, lr);
    k.grp.add(g);
    return { g, lb, lr };
  }
  function plan(k, c, target) {
    const pts = k.route(c.x, c.z, target.x, target.z);
    if (!pts) return false;
    const path = trimTail([{ x: c.x, z: c.z }, ...pts], target, 7);
    // Final pull-up from the road toward the target (stays a few metres short of it).
    const last = path[path.length - 1], dx = target.x - last.x, dz = target.z - last.z, d = Math.hypot(dx, dz);
    if (d > 9 && d < 30) path.push({ x: last.x + dx / d * (d - 7) * .5, z: last.z + dz / d * (d - 7) * .5 });
    c.path = path; c.i = 0; c.plannedFor = { ...target }; stats.reroutes++;
    return true;
  }
  function remove(c) {
    c.g.parent?.remove(c.g); cars.splice(cars.indexOf(c), 1); stats.removed++;
  }
  function spawn(k, id, target, cam, C, ground) {
    const taken = cars.map(c => ({ x: c.x, z: c.z }));
    const i = pickSpawn(k.nodes, target, cam, (x, z) => inView(C, x, z), Math.random, taken);
    if (i < 0) return null;
    const n = k.nodes[i];
    const c = { id, x: n.x, z: n.z, yaw: 0, path: null, i: 0, speed: 8, state: 'in', plannedAt: performance.now(), born: performance.now(), ...makeCar(k) };
    if (!plan(k, c, target)) { c.g.parent?.remove(c.g); return null; }
    const p1 = c.path[1] || target; c.yaw = Math.atan2(p1.x - c.x, p1.z - c.z);
    cars.push(c); stats.spawned++;
    place(c, ground);
    return c;
  }
  function place(c, ground) {
    c.g.position.set(c.x, (ground?.(c.x, c.z) ?? 0) + .02, c.z); c.g.rotation.y = c.yaw;
  }
  function leave(k, c, cam) {
    if (c.state === 'leave') return;
    c.state = 'leave'; c.leaveAt = performance.now();
    // Drive away from the camera to the farthest of a few nodes.
    let best = null, bd = -1;
    const taken = cars.filter(o => o !== c && o.leaveTo).map(o => o.leaveTo);
    for (let j = 0; j < 16; j++) { const n = k.nodes[(Math.random() * k.nodes.length) | 0]; const d = Math.hypot(n.x - cam.x, n.z - cam.z); if (d > bd && Math.hypot(n.x - c.x, n.z - c.z) < 260 && !taken.some(t => Math.hypot(t.x - n.x, t.z - n.z) < 25)) { bd = d; best = n; } }
    c.leaveTo = best;
    if (!best || !plan(k, c, best)) c.path = null;
  }
  /**
   * pursuits: [{id, local, heat, ev, pos:{x,z}, seen}] for every active wanted player.
   */
  function frame(w, pursuits, dt, now) {
    const k = kit();
    if (POLICE_OFF || !k || !w?.C) { if (cars.length) clear(); sirenTo(0); return false; }
    if (!pursuits.length && !cars.length) { sirenTo(0); return false; }
    const C = w.C, cam = C.position, ground = w.groundAt;
    C.updateMatrixWorld(); pv.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse); frustum.setFromProjectionMatrix(pv);
    const want = pursuits.map(p => ({ ...p, want: wantedCruisers(p.heat, p.ev), camDist: p.pos ? Math.hypot(p.pos.x - cam.x, p.pos.z - cam.z) : 1e9, target: chaseTarget(p.pos, p.ev, p.seen) }))
      .filter(p => p.target && (p.local || p.camDist < POLICE.viewCull + 60));
    const cap = tierCap(w.TIER || window.__city?.TIER);
    const share = allocate(want, cap);
    const byId = new Map(want.map(p => [p.id, p]));
    // Cars whose pursuit ended or shrank head off.
    for (const id of new Set(cars.map(c => c.id))) {
      const mine = cars.filter(c => c.id === id && c.state !== 'leave'), n = share.get(id) ?? 0;
      for (let j = n; j < mine.length; j++) leave(k, mine[j], cam);
    }
    // Departing cars still occupy mesh slots until removed. Top up one per frame.
    // A finished exit may stay on camera indefinitely. Reuse one stopped
    // group in place only after a successful plan, never interrupt a moving exit.
    const idle = cars.length === cap && cars.find(c => c.state === 'leave' &&
      c.speed === 0 && (!c.path || c.i >= c.path.length - 1) && now - c.leaveAt >= POLICE.rerouteMs &&
      now >= (c.retryAt ?? 0) && inView(C, c.x, c.z));
    if (cars.length < cap || idle) for (const p of want) {
      const have = cars.filter(c => c.id === p.id && c.state !== 'leave').length;
      if (have >= (share.get(p.id) ?? 0)) continue;
      if (!idle) spawn(k, p.id, p.target, cam, C, ground);
      else if (plan(k, idle, p.target)) {
        idle.id = p.id; idle.state = 'in'; idle.plannedAt = now; idle.leaveTo = null;
      } else idle.retryAt = now + POLICE.rerouteMs;
      break;
    }
    let nearest = Infinity;
    const flash = Math.floor(now / 140) % 2 === 0;
    const units = [];
    for (const c of [...cars]) {
      const p = byId.get(c.id);
      if (c.state !== 'leave' && p) {
        const moved = c.plannedFor ? Math.hypot(p.target.x - c.plannedFor.x, p.target.z - c.plannedFor.z) : Infinity;
        if (now - c.plannedAt > POLICE.rerouteMs && moved > POLICE.rerouteMove) { c.plannedAt = now; plan(k, c, p.target); c.state = 'in'; }
      }
      let done = c.state === 'in' && blockedAhead(c, cars);
      if (!done) done = followPath(c, dt, c.state === 'leave' ? 14 : POLICE.speed[Math.max(1, Math.min(3, p?.heat | 0))] || 15);
      if (c.state === 'in' && blockedAhead(c, cars)) done = true;
      if (done && c.state === 'in') {
        c.state = 'park'; c.path = null; c.speed = 0; // stay put (a queued car still had path left)
        if (p) { let dy = Math.atan2(p.target.x - c.x, p.target.z - c.z) - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * .5; }
      }
      place(c, ground);
      const dc = Math.hypot(c.x - cam.x, c.z - cam.z), seen = inView(C, c.x, c.z);
      if (c.state === 'leave' && ((!seen && dc > 70) || dc > POLICE.viewCull || now - c.leaveAt > POLICE.leaveMs && !seen || done && !seen)) { remove(c); continue; }
      c.g.visible = dc < POLICE.viewCull;
      const lit = c.state !== 'leave';
      c.lb.visible = lit && flash; c.lr.visible = lit && !flash;
      if (lit || c.g.visible) units.push({ x: c.x, z: c.z, siren: lit, len: 4.6, kind: 'police' });
      if (lit && p?.local) nearest = Math.min(nearest, dc);
    }
    k.extraUnits = units;
    if (window.__cityEvents) window.__cityEvents.extraUnits = units;
    sirenTo(nearest < 120 ? 1 - nearest / 120 : 0, now);
    stats.cars = cars.length;
    return cars.length > 0;
  }
  // Two-tone wail through the city's master bus (respects the city sound toggle).
  function sirenTo(level, now = performance.now()) {
    const a = window.__city?.audio?.();
    if (!a?.AC || !a.on || !a.master) { if (siren) siren.g.gain.value = 0; return; }
    if (!siren && level > 0) {
      const AC = a.AC, o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
      o.type = 'square'; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.4; g.gain.value = 0;
      o.connect(f).connect(g).connect(a.master); o.start();
      siren = { o, g, AC };
    }
    if (!siren) return;
    const t = siren.AC.currentTime, wail = 650 + 450 * (.5 + .5 * Math.sin(now / 1000 * Math.PI * 1.6));
    siren.o.frequency.setTargetAtTime(wail, t, .05);
    siren.g.gain.setTargetAtTime(.06 * Math.max(0, Math.min(1, level)), t, .2);
  }
  function clear() { for (const c of [...cars]) remove(c); const k = kit(); if (k) k.extraUnits = []; if (window.__cityEvents) window.__cityEvents.extraUnits = []; }
  return { frame, clear, get stats() { return { ...stats, cars: cars.length, states: cars.map(c => c.state) }; }, cars: () => cars.map(c => ({ id: c.id, x: +c.x.toFixed(1), z: +c.z.toFixed(1), state: c.state, visible: c.g.visible })) };
}

// Optional Chicken Companion for owners of a Chicken Run / Roost chicken (Wardrobe toggle, off by default).
// Model: the existing CC0 Roost / Chicken Run hen (client/assets/chicken-arena/blacktide-hen.glb, see SOURCES.txt),
// fetched once and cloned (SkeletonUtils) per follower. One owned chicken follows; owners of several walk a
// small flock of up to four, each in its saved Roost finish. Other players see the same flock via the
// server snapshot map cc (server only lists verified owners who opted in).
import * as THREE from 'three';
import { createRoostBirdVisual, paletteForFinish } from './roost-bird-visual.mjs';
import { readLaserPref, laserEquipped, laserPowered, laserShot, LASER_BEAM_MS } from './roost-laser-core.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import {
  MAX_FOLLOWERS, FINISH_COLORS, chickenFollowConfig, createFollowState, stepFollow, readPreference, writePreference,
  chickenAllowed, cleanFinishes, peerChickenFlock, localCompanionHidden, remoteCompanionHidden
} from './chicken-companion-core.mjs';

export const MODEL_URL = new URL('../assets/chicken-arena/blacktide-hen.glb', import.meta.url).href;
export const MODEL_SCALE = 0.13;     // same scale the Roost arena uses for this hen
const FADE = 0.25;

const account = () => { try { return localStorage.bcToken && localStorage.bcAcct ? localStorage.bcAcct : ''; } catch { return ''; } };
const token = () => { try { return localStorage.bcToken || ''; } catch { return ''; } };

// ---- shared state -------------------------------------------------------------------------------
const state = { owner: false, checkedFor: '', on: false, finishes: [], looks: [], pending: null };
const listeners = new Set();
const emit = () => { for (const f of listeners) try { f(chickenStatus()); } catch {} try { dispatchEvent(new Event('bc-chicken-companion')); } catch {} };
export function chickenStatus() {
  const acct = account();
  const owner = !!acct && state.checkedFor === acct && state.owner;
  return { signedIn: !!acct, owner, on: !!acct && state.on, count: owner ? state.finishes.length : 0, active: isActive() };
}
export function isActive() { return chickenAllowed({ account: account(), token: token(), owner: state.checkedFor === account() && state.owner, on: state.on }); }
export const chickenWire = () => (isActive() ? 1 : 0);
export function onChickenChange(f) { listeners.add(f); return () => listeners.delete(f); }

async function api(path, body) {
  const res = await fetch('/api/wardrobe' + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), authorization: 'Bearer ' + token() },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'chicken_companion_unavailable'); e.status = res.status; throw e; }
  return data;
}

function applyServer(acct, info) {
  if (acct !== account()) return;
  state.checkedFor = acct;
  state.owner = !!info?.owner;
  state.on = !!(info?.owner && info?.enabled);
  state.finishes = state.owner ? cleanFinishes(info?.finishes) : [];
  state.looks = state.owner && Array.isArray(info?.looks) ? info.looks.slice(0, 4) : [];
  if (state.owner && !state.finishes.length) state.finishes = [0];
  writePreference(null, acct, state.on);
  emit();
}

// Ask the server (Roost store) whether this wallet owns a Chicken Run chicken and whether the companion is on.
export async function refreshChicken() {
  const acct = account();
  if (!acct) { state.owner = false; state.on = false; state.checkedFor = ''; state.finishes = []; writePreference(null, '', false); emit(); return chickenStatus(); }
  if (state.pending && state.pending.acct === acct) return state.pending.p;
  const p = api('/chicken-companion').then(d => { applyServer(acct, d); return chickenStatus(); })
    .catch(e => {
      if (e.status === 401 && acct === account()) { state.owner = false; state.on = false; writePreference(null, '', false); emit(); }
      return chickenStatus();   // offline: keep the last verified local preference for this account
    }).finally(() => { if (state.pending?.p === p) state.pending = null; });
  state.pending = { acct, p };
  return p;
}

// Wardrobe toggle. Turning on is refused by the server for wallets that own no Chicken Run chicken.
export async function setChicken(on) {
  const acct = account();
  if (!acct) return chickenStatus();
  on = !!on;
  if (!on) { state.on = false; writePreference(null, acct, false); emit(); }
  try { const d = await api('/chicken-companion', { enabled: on }); applyServer(acct, d); }
  catch (e) {
    if (e.status === 403) { state.owner = false; state.on = false; writePreference(null, acct, false); emit(); }
    else if (on && state.checkedFor === acct && state.owner) { state.on = true; writePreference(null, acct, true); emit(); }  // offline preview for a verified owner
  }
  return chickenStatus();
}

function walletChanged() {
  const acct = account();
  state.owner = false; state.checkedFor = ''; state.finishes = [];
  state.on = readPreference(null, acct);    // only a preference saved by this same account survives
  if (!acct) writePreference(null, '', false);
  emit();
  if (acct) void refreshChicken();
}

// ---- model ----------------------------------------------------------------------------------------
let modelPromise = null;
function loadModel() {
  if (!modelPromise) modelPromise = new GLTFLoader().loadAsync(MODEL_URL).then(g => g).catch(e => { modelPromise = null; throw e; });
  return modelPromise;
}

function tint(figure, finish) {
  if (!finish) return;   // natural keeps the arena colours
  const color = FINISH_COLORS[finish] ?? FINISH_COLORS[0];
  figure.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map(m => {
      if (!m || !/feather/i.test(m.name || '')) return m;
      const c = m.clone(); c.color = new THREE.Color(color); return c;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
  });
}

function makeBird(scene, finish) {
  const f = { root: new THREE.Group(), model: null, mixer: null, idle: null, walk: null, peck: null, follow: createFollowState(), cfg: null, ready: false, fade: 0, disposed: false, baseY: 0, finish, peckUntil: 0, nextPeck: 0 };
  f.root.name = 'chicken-companion';
  f.root.visible = false;
  scene.add(f.root);
  loadModel().then(g => {
    if (f.disposed) return;
    const m = cloneSkeleton(g.scene);
    m.scale.setScalar(MODEL_SCALE);
    m.traverse(o => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    tint(m, finish);
    f.model = m; f.root.add(m);
    f.visual = createRoostBirdVisual(f.root, m);
    f.visualKey = '';
    f.mixer = new THREE.AnimationMixer(m);
    const clip = n => g.animations.find(c => c.name === n);
    const act = n => { const c = clip(n); return c ? f.mixer.clipAction(c) : null; };
    f.idle = act('Idle1'); f.walk = act('Walk'); f.peck = act('Pecking1');
    for (const a of [f.idle, f.walk, f.peck]) if (a) { a.play(); a.setEffectiveWeight(0); }
    if (f.idle) f.idle.setEffectiveWeight(1);
    f.current = f.idle;
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    f.groundOffset = Number.isFinite(box.min.y) ? -box.min.y : 0;
    f.ready = true;
  }).catch(() => {});
  return f;
}

function crossTo(f, next, dt) {
  if (!next || f.current === next) return;
  const k = 1 - Math.exp(-dt * 8);
  for (const a of [f.idle, f.walk, f.peck]) if (a) a.setEffectiveWeight(a === next ? a.getEffectiveWeight() + (1 - a.getEffectiveWeight()) * k : a.getEffectiveWeight() * (1 - k));
  if (next.getEffectiveWeight() > 0.5) f.current = next;
}

function animate(f, dt, now, index) {
  if (!f.ready || !f.mixer) return;
  const moving = f.follow.moving && f.follow.speed > 0.15;
  let next = f.idle;
  if (moving) { next = f.walk || f.idle; if (f.walk) f.walk.timeScale = Math.max(0.7, Math.min(2.2, f.follow.speed / 1.6)); f.peckUntil = 0; }
  else if (f.peck) {
    if (!f.nextPeck) f.nextPeck = now + 2500 + ((index * 1700 + Math.random() * 3000) % 5000);
    if (now >= f.nextPeck && !f.peckUntil) { f.peckUntil = now + 1400; f.nextPeck = now + 4000 + Math.random() * 5000; }
    if (f.peckUntil && now < f.peckUntil) next = f.peck;
  }
  crossTo(f, next, dt);
  f.mixer.update(dt);
}

function place(f, ground, dt, show) {
  const g = ground ? ground(f.follow.x, f.follow.z, f.baseY) : 0;
  if (Number.isFinite(g)) f.baseY = g;
  f.root.position.set(f.follow.x, f.baseY, f.follow.z);
  // The hen faces +Z (arena convention); follow yaw is a direction of travel, atan2(dx, dz).
  f.root.rotation.y = f.follow.yaw;
  const want = show && f.ready ? 1 : 0;
  f.fade += (want - f.fade) * (1 - Math.exp(-dt * (want ? 6 : 10)));
  f.root.visible = f.fade > 0.02;
  // Upgrade growth is applied once, on the root bind group by the shared visual (upgradeScale,
  // about y = 0 so the feet stay planted); only the spawn fade scales the model here.
  if (f.model) f.model.scale.setScalar(MODEL_SCALE * (0.6 + 0.4 * f.fade));
}

function dropFlock(scene, flock) { if (!flock) return; for (const f of flock.birds) { f.disposed = true; scene.remove(f.root); } }


// ---- shared Roost visuals (finish outfit, skill gear, cybernetics, INFAMOUS laser) -------------
const FINISH_IDS = ['natural', 'midnight', 'copper', 'ember'];
function visualSnapshot() {
  const acct = account();
  if (!acct) return [];
  try { const v = JSON.parse(localStorage.getItem('bc.roost.visual.' + acct)); return Array.isArray(v) ? v : []; } catch { return []; }
}
// Server-saved look for this bird (per birdId), falling back to the local Roost snapshot by id/index.
function savedLook(i) {
  const server = state.checkedFor === account() ? state.looks[i] : null;
  const snap = visualSnapshot();
  const local = (server?.id && snap.find(s => s && s.id === server.id)) || snap[i] || {};
  if (server && typeof server === 'object') {
    return { ...local, finish: server.finish || local.finish, face: server.face ?? local.face, neck: server.neck ?? local.neck, look: server.look || null, laser: !!server.laser };
  }
  return { ...local, laser: local.laser === 1 || local.laser === true };
}
function dressBird(b, i, now) {
  if (!b.visual) return;
  const snap = savedLook(i);
  const equipped = laserEquipped({ owner: state.owner && state.checkedFor === account(), companionActive: isActive(), pref: !!snap.laser });
  const powered = laserPowered({ equipped, infamous: !!window.__cityWanted?.active });
  const key = JSON.stringify([snap, equipped, powered, b.finish]);
  if (key === b.visualKey) return;
  b.visualKey = key;
  const finishId = snap.finish || FINISH_IDS[b.finish] || 'natural';
  b.visual({
    outfit: { face: snap.face, neck: snap.neck },
    look: snap.look || undefined,
    levels: snap.levels,
    palette: paletteForFinish(finishId),
    laser: equipped,
    laserPowered: powered,
    tint: true,
  });
  b.laserEquipped = equipped;
  b.upgradeScale = b.visual.upgradeScale ? b.visual.upgradeScale() : 1;
}

// ---- runtime --------------------------------------------------------------------------------------
let started = false;
export function startChickenCompanions() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const flocks = new Map();   // 'me' | peer id -> { birds: [], finishes: [] }
  let last = performance.now();

  addEventListener('bc:wallet-changed', walletChanged);
  addEventListener('storage', e => { if (e.key === 'bcToken' || e.key === 'bcAcct') walletChanged(); });
  walletChanged();
  // Late-appearing session (token restored after init, or first check never landed): re-check once shortly after init and whenever the tab is shown again.
  const lateRestore = () => { let tok = ''; try { tok = localStorage.getItem('bcToken') || ''; } catch {} const acct = account(); if (tok && (!acct || state.checkedFor !== acct)) { if (acct) void refreshChicken({ fresh: true }); } };
  setTimeout(lateRestore, 1500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lateRestore(); });
  setInterval(() => { if (!document.hidden && account()) void refreshChicken(); }, 10 * 60e3);

  const city = () => window.__city;
  const groundFn = () => { const c = city(); return c?.groundAt ? (x, z, y) => c.groundAt(x, z, Number.isFinite(y) ? y + 0.5 : 99) : null; };

  function localTarget() {
    const c = city();
    if (!c || !c.P || !c.S) return null;
    const p = c.P.pos;
    const yaw = c.avatar ? c.avatar.rotation.y : (c.getYaw?.() || 0);
    const hidden = localCompanionHidden({
      mode: c.getMode?.(), fp: c.P.fp, boat: window.__boat?.active,
      driving: window.__traffic?.loaners?.active || window.__traffic?.loaners?.publicDrive,
      fleetShip: window.__fleetShip?.(), avatarHidden: !!(c.avatar && c.avatar.visible === false && !c.P.fp),
      jet: window.__jetThrust || window.__jet?.fly
    });
    return { px: p.x, pz: p.z, py: p.y, yaw, hidden };
  }

  function syncFlock(scene, key, finishes, target, dt, now, ground, hidden) {
    let flock = flocks.get(key);
    const sig = finishes.join(',');
    if (flock && flock.sig !== sig) { dropFlock(scene, flock); flocks.delete(key); flock = null; }
    if (!flock) {
      flock = { sig, birds: finishes.slice(0, MAX_FOLLOWERS).map(fin => makeBird(scene, fin)) };
      flocks.set(key, flock);
      flock.birds.forEach((b, i) => { b.cfg = chickenFollowConfig(i); b.baseY = target.py ?? 0; stepFollow(b.follow, { px: target.px, pz: target.pz, yaw: target.yaw, snap: true }, 0, b.cfg); });
    }
    flock.birds.forEach((b, i) => {
      if (b.follow.px == null) b.baseY = target.py ?? b.baseY;
      stepFollow(b.follow, { px: target.px, pz: target.pz, yaw: target.yaw }, dt, b.cfg);
      if (b.follow.snapped) b.baseY = target.py ?? b.baseY;
      animate(b, dt, now, i);
      place(b, ground, dt, !hidden);
      if (key === 'me') dressBird(b, i, now);
    });
  }


  // Cosmetic INFAMOUS laser: visual beams only, never combat, never aimed at passive players.
  const beams = [];
  let lastShot = -Infinity;
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
  function hostilePeers() {
    const out = [];
    const peers = window.__peers;
    if (!peers || typeof peers.forEach !== 'function') return out;
    peers.forEach((p, id) => {
      if (!p?.g) return;
      const wanted = !!p.tag?.querySelector?.('.bc-wanted-badge');
      out.push({ id, x: p.g.position.x, y: p.g.position.y, z: p.g.position.z, wanted, passive: !wanted });
    });
    return out;
  }
  function updateLaser(scene, flock, me, now) {
    for (let i = beams.length - 1; i >= 0; i--) {
      if (now - beams[i].at > LASER_BEAM_MS) { scene.remove(beams[i].mesh); beams[i].mesh.geometry.dispose(); beams.splice(i, 1); }
    }
    const bird = flock?.birds?.[0];
    if (!bird?.laserEquipped || !bird.root.visible || !me) return;
    const from = { x: bird.root.position.x, z: bird.root.position.z };
    const shot = laserShot({ equipped: true, infamous: !!window.__cityWanted?.active, now, lastShot, from, yaw: bird.root.rotation.y, peers: hostilePeers() });
    if (!shot) return;
    lastShot = now;
    const y0 = bird.root.position.y + 0.22;
    const y1 = shot.target ? (shot.target.y ?? me.py ?? 0) + 1.0 : y0;
    const a = new THREE.Vector3(from.x, y0, from.z), b = new THREE.Vector3(shot.to.x, y1, shot.to.z);
    const len = a.distanceTo(b);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, len, 6, 1, true), beamMat);
    mesh.position.copy(a).add(b).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    mesh.name = 'chicken-laser-beam';
    scene.add(mesh);
    beams.push({ mesh, at: now });
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    const c = city();
    if (!c || !c.S || !window.__ready) return;
    const scene = c.S, ground = groundFn();

    // local player
    const me = localTarget();
    if (isActive() && me) syncFlock(scene, 'me', state.finishes.length ? state.finishes : [0], me, dt, now, ground, me.hidden);
    else if (flocks.has('me')) { dropFlock(scene, flocks.get('me')); flocks.delete('me'); }
    updateLaser(scene, flocks.get('me'), me, now);

    // remote players (server only lists verified owners who opted in, with their finishes)
    const peers = window.__peers;
    const seen = new Set();
    if (peers && typeof peers.forEach === 'function') {
      peers.forEach((p, id) => {
        const finishes = cleanFinishes(p?.cc);
        if (!finishes.length || !p.g) return;
        seen.add(id);
        const pos = p.g.position;
        syncFlock(scene, id, finishes, { px: pos.x, pz: pos.z, py: pos.y, yaw: Number.isFinite(p.r) ? p.r : 0 }, dt, now, ground, remoteCompanionHidden(p));
      });
    }
    for (const [id, flock] of flocks) if (id !== 'me' && !seen.has(id)) { dropFlock(scene, flock); flocks.delete(id); }
  }
  requestAnimationFrame(tick);
  window.__chickenCompanion = { status: chickenStatus, set: setChicken, refresh: refreshChicken, flocks, peerChickenFlock, finishes: () => (isActive() ? (state.finishes.length ? state.finishes : [0]).slice(0, MAX_FOLLOWERS) : []) };   // finishes: space eggs (space-eggs.mjs)
}

startChickenCompanions();

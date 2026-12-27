// Optional Raccoon Companion for verified RACC NFT holders (Wardrobe toggle, off by default).
// Model: "Low-poly Racoon Run Animation" by avatrass, CC BY 4.0 (see city-credits.html).
// The GLB is fetched once and cloned (SkeletonUtils) per follower, so several RACC holders in one lobby stay cheap.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import {
  FOLLOW, createFollowState, stepFollow, runTimeScale, readPreference, writePreference, companionAllowed, peerCompanionOn, localCompanionHidden, remoteCompanionHidden
} from './raccoon-companion-core.mjs';

export const MODEL_URL = new URL('../assets/players/racc-companion.glb', import.meta.url).href;
export const MODEL_SCALE = 0.5;       // source ~0.8 m tall / ~1.8 m long -> ~0.40 m tall / ~0.9 m long
const IDLE_FRAME = 0.3;              // fraction of the run clip where the raccoon stands on all fours
const FADE = 0.25;

const account = () => { try { return localStorage.bcToken && localStorage.bcAcct ? localStorage.bcAcct : ''; } catch { return ''; } };
const token = () => { try { return localStorage.bcToken || ''; } catch { return ''; } };

// ---- shared state -------------------------------------------------------------------------------
const state = { holder: false, checkedFor: '', on: false, pending: null };
const listeners = new Set();
const emit = () => { for (const f of listeners) try { f(companionStatus()); } catch {} try { dispatchEvent(new Event('bc-raccoon-companion')); } catch {} };
export function companionStatus() {
  const acct = account();
  return { signedIn: !!acct, holder: !!acct && state.checkedFor === acct && state.holder, on: !!acct && state.on, active: isActive() };
}
export function isActive() { return companionAllowed({ account: account(), token: token(), holder: state.checkedFor === account() && state.holder, on: state.on }); }
export const companionWire = () => (isActive() ? 1 : 0);
export function onCompanionChange(f) { listeners.add(f); return () => listeners.delete(f); }

async function api(path, body) {
  const res = await fetch('/api/wardrobe' + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), authorization: 'Bearer ' + token() },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'companion_unavailable'); e.status = res.status; throw e; }
  return data;
}

function applyServer(acct, info) {
  if (acct !== account()) return;
  state.checkedFor = acct;
  state.holder = !!info?.holder;
  state.on = !!(info?.holder && info?.enabled);
  writePreference(null, acct, state.on);
  emit();
}

// Ask the server (ledger-verified) whether this wallet holds a RACC NFT and whether the companion is on.
export async function refreshCompanion({ fresh = false } = {}) {
  const acct = account();
  if (!acct) { state.holder = false; state.on = false; state.checkedFor = ''; writePreference(null, '', false); emit(); return companionStatus(); }
  if (state.pending && state.pending.acct === acct && !fresh) return state.pending.p;
  const p = api('/companion' + (fresh ? '?fresh=1' : '')).then(d => { applyServer(acct, d); return companionStatus(); })
    .catch(e => {
      if (e.status === 401 && acct === account()) { state.holder = false; state.on = false; writePreference(null, '', false); emit(); }
      return companionStatus();   // offline: keep the last verified local preference for this account
    }).finally(() => { if (state.pending?.p === p) state.pending = null; });
  state.pending = { acct, p };
  return p;
}

// Wardrobe toggle. Turning on is refused by the server for non-holders.
export async function setCompanion(on) {
  const acct = account();
  if (!acct) return companionStatus();
  on = !!on;
  if (!on) { state.on = false; writePreference(null, acct, false); emit(); }
  try { const d = await api('/companion', { enabled: on }); applyServer(acct, d); }
  catch (e) {
    if (e.status === 403) { state.holder = false; state.on = false; writePreference(null, acct, false); emit(); }
    else if (on && state.checkedFor === acct && state.holder) { state.on = true; writePreference(null, acct, true); emit(); }  // offline preview for a verified holder
    else if (!on) { /* already off locally */ }
  }
  return companionStatus();
}

function walletChanged() {
  const acct = account();
  state.holder = false; state.checkedFor = '';
  state.on = readPreference(null, acct);    // only a preference saved by this same account survives
  if (!acct) writePreference(null, '', false);
  emit();
  if (acct) void refreshCompanion({ fresh: true });
}

// ---- model ----------------------------------------------------------------------------------------
let modelPromise = null;
function loadModel() {
  if (!modelPromise) modelPromise = new GLTFLoader().loadAsync(MODEL_URL).then(g => {
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {   // palette texture stores roughness 0 -> shiny plastic; fur should be matte
        if (!m) continue;
        m.roughnessMap = null; m.metalnessMap = null; m.roughness = 0.88; m.metalness = 0;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      }
    });
    return g;
  }).catch(e => { modelPromise = null; throw e; });
  return modelPromise;
}

function makeFollower(scene) {
  const f = { root: new THREE.Group(), model: null, mixer: null, run: null, follow: createFollowState(), ready: false, visible: false, fade: 0, idleT: 0, disposed: false, baseY: 0 };
  f.root.name = 'racc-companion';
  f.root.visible = false;
  scene.add(f.root);
  loadModel().then(g => {
    if (f.disposed) return;
    const m = cloneSkeleton(g.scene);
    m.scale.setScalar(MODEL_SCALE);
    f.model = m; f.root.add(m);
    f.mixer = new THREE.AnimationMixer(m);
    const clip = g.animations[0];
    if (clip) { f.run = f.mixer.clipAction(clip); f.run.play(); f.clip = clip; }
    // ground the lowest point of the run cycle at y = 0
    f.mixer?.setTime((clip?.duration || 0) * IDLE_FRAME);
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    f.groundOffset = Number.isFinite(box.min.y) ? -box.min.y : 0;
    // bones for the idle breathing / tail sway
    m.traverse(o => { if (o.isBone) { if (/^spine_01/.test(o.name)) f.spine = o; if (/^tail_01/.test(o.name)) f.tail = o; if (/^head_/.test(o.name)) f.head = o; } });
    f.spineQ = f.spine?.quaternion.clone(); f.tailQ = f.tail?.quaternion.clone(); f.headQ = f.head?.quaternion.clone();
    f.ready = true;
  }).catch(() => {});
  return f;
}

const _dq = new THREE.Quaternion(), _ax = new THREE.Vector3();
function animate(f, dt, now) {
  if (!f.ready) return;
  const moving = f.follow.moving && f.follow.speed > 0.15;
  if (f.run && f.clip) {
    if (moving) {
      f.run.paused = false;
      f.run.timeScale = runTimeScale(f.follow.speed);
      f.mixer.update(dt);
      f.idleBlend = 0;
    } else {
      // settle into the standing frame, then breathe
      const target = f.clip.duration * IDLE_FRAME;
      let t = f.run.time;
      let d = target - t;
      if (Math.abs(d) > 0.004) { t += d * (1 - Math.exp(-dt * 7)); f.run.time = t; f.run.paused = true; f.mixer.update(0); }
      else if (!f.run.paused || f.run.time !== target) { f.run.time = target; f.run.paused = true; f.mixer.update(0); }
      f.idleT += dt;
      const breathe = Math.sin(f.idleT * 2.4), sway = Math.sin(f.idleT * 1.3);
      if (f.spine && f.spineQ) { f.spine.quaternion.copy(f.spineQ); }
      if (f.tail && f.tailQ) { _dq.setFromAxisAngle(_ax.set(0, 0, 1), sway * 0.12); f.tail.quaternion.copy(f.tailQ).multiply(_dq); }
      if (f.head && f.headQ) { _dq.setFromAxisAngle(_ax.set(1, 0, 0), breathe * 0.05); f.head.quaternion.copy(f.headQ).multiply(_dq); }
      f.breathe = breathe;
    }
  }
  if (f.model) {
    const bob = moving ? 0 : (f.breathe || 0) * 0.004;
    f.model.position.y = f.groundOffset + bob;
    if (moving && f.tail && f.tailQ) f.tail.quaternion.copy(f.tailQ);
  }
}

function place(f, ground, dt, show) {
  const g = ground ? ground(f.follow.x, f.follow.z, f.baseY) : 0;
  if (Number.isFinite(g)) f.baseY = g;
  f.root.position.set(f.follow.x, f.baseY, f.follow.z);
  f.root.rotation.y = f.follow.yaw;
  const want = show && f.ready ? 1 : 0;
  f.fade += (want - f.fade) * (1 - Math.exp(-dt * (want ? 6 : 10)));
  if (f.snappedHide) { f.fade = 0; f.snappedHide = false; }
  f.root.visible = f.fade > 0.02;
  if (f.model) {
    const s = MODEL_SCALE * (0.6 + 0.4 * f.fade);
    f.model.scale.setScalar(s);
  }
}

function dropFollower(scene, f) { if (!f) return; f.disposed = true; scene.remove(f.root); }

// ---- runtime --------------------------------------------------------------------------------------
let started = false;
export function startRaccoonCompanions() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const followers = new Map();   // 'me' | peer id -> follower
  let last = performance.now();

  addEventListener('bc:wallet-changed', walletChanged);
  addEventListener('storage', e => { if (e.key === 'bcToken' || e.key === 'bcAcct') walletChanged(); });
  walletChanged();
  // Late-appearing session (token restored after init, or first check never landed): re-check once shortly after init and whenever the tab is shown again.
  const lateRestore = () => { let tok = ''; try { tok = localStorage.getItem('bcToken') || ''; } catch {} const acct = account(); if (tok && (!acct || state.checkedFor !== acct)) { if (acct) void refreshCompanion({ fresh: true }); } };
  setTimeout(lateRestore, 1500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lateRestore(); });
  setInterval(() => { if (!document.hidden && account()) void refreshCompanion(); }, 10 * 60e3);

  const city = () => window.__city;
  const groundFn = () => { const c = city(); return c?.groundAt ? (x, z, y) => c.groundAt(x, z, Number.isFinite(y) ? y + 0.5 : 99) : null; };

  function localTarget() {
    const c = city();
    if (!c || !c.P || !c.S) return null;
    const mode = c.getMode?.();
    const p = c.P.pos;
    const yaw = c.avatar ? c.avatar.rotation.y : (c.getYaw?.() || 0);
    const hidden = localCompanionHidden({
      mode, fp: c.P.fp, boat: window.__boat?.active,
      driving: window.__traffic?.loaners?.active || window.__traffic?.loaners?.publicDrive,
      fleetShip: window.__fleetShip?.(), avatarHidden: !!(c.avatar && c.avatar.visible === false && !c.P.fp),
      jet: window.__jetThrust || window.__jet?.fly
    });
    return { px: p.x, pz: p.z, py: p.y, yaw, hidden };
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    const c = city();
    if (!c || !c.S || !window.__ready) return;
    const scene = c.S, ground = groundFn();

    // local player
    const me = localTarget();
    let mine = followers.get('me');
    if (isActive() && me) {
      if (!mine) { mine = makeFollower(scene); followers.set('me', mine); mine.follow = createFollowState(me.px, me.pz, me.yaw + Math.PI); mine.baseY = me.py; stepFollow(mine.follow, { ...me, snap: true }, 0); }
      if (mine.follow.px == null) mine.baseY = me.py;
      stepFollow(mine.follow, me, dt);
      if (mine.follow.snapped) mine.baseY = me.py;
      animate(mine, dt, now);
      place(mine, ground, dt, !me.hidden);
    } else if (mine) { dropFollower(scene, mine); followers.delete('me'); }

    // remote players (server only lists verified holders who opted in)
    const peers = window.__peers;
    const seen = new Set();
    if (peers && typeof peers.forEach === 'function') {
      peers.forEach((p, id) => {
        if (!p?.rc || !p.g) return;
        seen.add(id);
        const pos = p.g.position;
        const yaw = Number.isFinite(p.r) ? p.r : 0;
        const hidden = remoteCompanionHidden(p);
        let f = followers.get(id);
        if (!f) { f = makeFollower(scene); followers.set(id, f); f.follow = createFollowState(pos.x, pos.z, yaw + Math.PI); f.baseY = pos.y; stepFollow(f.follow, { px: pos.x, pz: pos.z, yaw, snap: true }, 0); }
        stepFollow(f.follow, { px: pos.x, pz: pos.z, yaw }, dt);
        if (f.follow.snapped) f.baseY = pos.y;
        animate(f, dt, now);
        place(f, ground, dt, !hidden);
      });
    }
    for (const [id, f] of followers) if (id !== 'me' && !seen.has(id)) { dropFollower(scene, f); followers.delete(id); }
  }
  requestAnimationFrame(tick);
  window.__raccCompanion = { status: companionStatus, set: setCompanion, refresh: refreshCompanion, followers, FOLLOW, peerCompanionOn };
}

startRaccoonCompanions();

// Burn City: Ember Ghost "Warp there" fast travel (Jan 2, 2027).
// The Ghost opens a swirling portal ring in front of the player; the player walks in and
// dematerialises into motes, a short tunnel flash hides the real move, then a ring opens at the
// destination, the player rematerialises, steps out, and the camera hands control back.
// Rules/timeline: ghost-warp-core.mjs. Hooks: city-ghost.mjs (waypoint row button, concierge
// travel, "warp me to …"), app.js window.__city.poseWalk (walk cycle while control is held).
// Kill switch ?ghostwarp=0. Test hooks ?ghostwarptest=1 or ?debug=1: window.__ghostWarp.test.
import * as THREE from 'three';
import {districtArrival} from './wallet-city-travel.mjs';
import {
  WARP, WARP_REDUCED_MS, WARP_PORTAL_AHEAD, WARP_STEP_OUT,
  warpVisuals, warpEligibility, pickPortalDir, warpShots, warpCamera, pickFraming, warpArrivalTarget,
} from './ghost-warp-core.mjs';

const Q = new URLSearchParams(location.search);
export const GHOST_WARP_ENABLED = Q.get('ghostwarp') !== '0';
const TEST = Q.get('ghostwarptest') === '1' || Q.get('debug') === '1';

function buildWarpRig(scene, { glowTex, ringTex, discTex, mobile }) {
  const grp = new THREE.Group();
  grp.name = 'emberGhostWarp';
  const add = (m, ro = 3) => { m.renderOrder = ro; m.frustumCulled = false; return m; };
  const tex = (map, color, opacity) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  // Upright portal (plane faces +Z; the group is turned with lookAt).
  const portal = new THREE.Group();
  const ringMat = tex(ringTex, 0xffa840, 0.95);
  const ring = add(new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.3), ringMat));
  const discMat = tex(discTex, 0x45d8f0, 0.7);
  const disc = add(new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), discMat));
  const swirlMat = tex(discTex, 0xff7a2a, 0.55);
  const swirl = add(new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), swirlMat));
  const haloMat = tex(glowTex, 0xffb060, 0.5);
  const halo = add(new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), haloMat), 2);
  portal.add(halo, disc, swirl, ring);
  grp.add(portal);
  // Player shimmer: a camera-facing glow and two scan bands sweeping the body.
  const auraMat = tex(glowTex, 0x9ff6ff, 0);
  const aura = add(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.9), auraMat));
  const bandMat = new THREE.MeshBasicMaterial({ color: 0x7df4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const bands = [0, 1].map(() => { const b = add(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), bandMat)); b.rotation.x = -Math.PI / 2; grp.add(b); return b; });
  grp.add(aura);
  // Motes: stream out of the body into the ring (and back out at the destination).
  const N = mobile ? 72 : 120;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    seed[i * 4] = Math.random() * Math.PI * 2; seed[i * 4 + 1] = Math.random() * 1.85; seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = 0.15 + Math.random() * 0.4;
    const cy = i % 3 === 0; col[i * 3] = cy ? 0.45 : 1; col[i * 3 + 1] = cy ? 0.96 : 0.74; col[i * 3 + 2] = cy ? 1 : 0.3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const moteMat = new THREE.PointsMaterial({ size: 0.34, map: glowTex, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const motes = add(new THREE.Points(geo, moteMat), 4);
  grp.add(motes);
  grp.visible = false;
  scene.add(grp);
  const _q = new THREE.Vector3();
  return {
    grp, portal, aura, bands, motes,
    placePortal(p, dir, scale, t, spin) {
      portal.visible = scale > 0.005;
      if (!portal.visible) return;
      portal.position.set(p.x, p.y + 1.3, p.z);
      _q.set(p.x + dir.x, p.y + 1.3, p.z + dir.z);
      portal.lookAt(_q);
      const sc = Math.max(0.01, scale);
      portal.scale.set(sc, sc * 1.08, 1);
      ring.rotation.z = t * 2.4 * spin; disc.rotation.z = -t * 3.6 * spin; swirl.rotation.z = t * 5.1 * spin;
      ringMat.opacity = 0.95; discMat.opacity = 0.55 + 0.2 * Math.sin(t * 9); haloMat.opacity = 0.45 * scale;
    },
    shimmer(p, d, cam) {
      const on = d > 0.01 && d < 0.995;
      aura.visible = on; aura.position.set(p.x, p.y + 1.05, p.z); aura.quaternion.copy(cam.quaternion);
      auraMat.opacity = on ? Math.sin(Math.PI * Math.min(1, d * 1.15)) * 0.95 : 0;
      bandMat.opacity = on ? 0.85 : 0;
      bands[0].visible = bands[1].visible = on;
      bands[0].position.set(p.x, p.y + 0.05 + d * 1.95, p.z);
      bands[1].position.set(p.x, p.y + 0.05 + Math.max(0, d - 0.22) * 2.5, p.z);
      const s = 1 + d * 0.5; bands[0].scale.set(s, s, 1); bands[1].scale.set(s * 0.9, s * 0.9, 1);
    },
    // body = avatar feet, ring = portal centre, e = 0..1 how far the stream has run, out = toward ring.
    stream(body, ringC, e, scale, t, out) {
      const pa = geo.attributes.position;
      motes.visible = scale > 0.01 || (e > 0 && e < 1);
      for (let i = 0; i < N; i++) {
        const a = seed[i * 4], h = seed[i * 4 + 1], ph = seed[i * 4 + 2], r = seed[i * 4 + 3];
        const life = Math.max(0, Math.min(1, (e * 1.25 - ph * 0.9) / 0.35));
        const k = out ? life : 1 - life;
        let x, y, z;
        if ((out && life <= 0) || (!out && life >= 1)) {
          // Resting on the body (about to leave) or already formed: sparkle on the ring rim instead.
          const ang = a + t * (1.6 + r * 2);
          const rr = 1.35 * scale;
          x = ringC.x + Math.cos(ang) * rr * ringC.sx; y = ringC.y + Math.sin(ang) * rr * 1.08; z = ringC.z + Math.cos(ang) * rr * ringC.sz;
          if (scale < 0.02) { x = body.x; y = -999; z = body.z; }
        } else {
          const bx = body.x + Math.cos(a) * r, by = body.y + 0.1 + h, bz = body.z + Math.sin(a) * r;
          const kk = k * k, sw = a + k * 6;
          x = bx + (ringC.x - bx) * kk + Math.cos(sw) * 0.35 * Math.sin(Math.PI * k);
          y = by + (ringC.y - by) * kk + 0.4 * Math.sin(Math.PI * k);
          z = bz + (ringC.z - bz) * kk + Math.sin(sw) * 0.35 * Math.sin(Math.PI * k);
        }
        pa.setXYZ(i, x, y, z);
      }
      pa.needsUpdate = true;
    },
  };
}

function mountWarpFx() {
  const css = document.createElement('style');
  css.id = 'bcGhostWarpStyle';
  css.textContent = `
  #ghostWarpFx{position:fixed;inset:0;z-index:95;pointer-events:none;--o:0;--f:0;display:none}
  #ghostWarpFx.on{display:block;pointer-events:auto;touch-action:none;cursor:pointer}
  #ghostWarpFx .gw-bar{position:absolute;left:0;right:0;height:0;background:#000;transition:height .35s cubic-bezier(.22,1,.36,1)}
  #ghostWarpFx .gw-bar.t{top:0}#ghostWarpFx .gw-bar.b{bottom:0}
  #ghostWarpFx.bars .gw-bar{height:min(9vh,64px)}
  #ghostWarpFx .gw-tun{position:absolute;inset:-25%;opacity:var(--o);overflow:hidden;
    background:radial-gradient(circle at 50% 50%,rgba(255,248,230,.95) 0,rgba(120,240,255,.75) 7%,rgba(255,140,40,.55) 18%,rgba(40,14,60,.92) 46%,#05030a 70%)}
  #ghostWarpFx .gw-tun i{position:absolute;inset:0;border-radius:50%}
  #ghostWarpFx .gw-tun i:nth-child(1){background:conic-gradient(from 0deg,rgba(110,242,255,0),rgba(110,242,255,.55),rgba(255,160,60,0),rgba(255,160,60,.5),rgba(110,242,255,0),rgba(255,210,120,.45),rgba(110,242,255,0));mix-blend-mode:screen}
  #ghostWarpFx .gw-tun i:nth-child(2){background:repeating-radial-gradient(circle at 50% 50%,rgba(255,220,160,0) 0 26px,rgba(255,200,120,.32) 30px,rgba(110,242,255,0) 38px);mix-blend-mode:screen}
  #ghostWarpFx.on .gw-tun i:nth-child(1){animation:gwSpin 1.1s linear infinite}
  #ghostWarpFx.on .gw-tun i:nth-child(2){animation:gwZoom .5s linear infinite}
  #ghostWarpFx .gw-flash{position:absolute;inset:0;background:#fff8ea;opacity:var(--f)}
  #ghostWarpFx .gw-skip{position:absolute;right:calc(env(safe-area-inset-right,0px) + 14px);bottom:calc(env(safe-area-inset-bottom,0px) + min(9vh,64px) + 10px);
    padding:7px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(8,10,18,.6);color:#f4efe8;
    font:700 11.5px/1 var(--bc-font-ui,system-ui,sans-serif);letter-spacing:.06em;text-transform:uppercase;opacity:.85}
  #ghostWarpFx.rm .gw-tun{background:#05030a;transition:opacity .16s linear}
  #ghostWarpFx.rm .gw-tun i,#ghostWarpFx.rm .gw-bar,#ghostWarpFx.rm .gw-skip{display:none}
  @keyframes gwSpin{to{transform:rotate(360deg)}}
  @keyframes gwZoom{from{transform:scale(1)}to{transform:scale(1.35)}}
  ${['#labels','.lbl','#minimap','#mm','.npcTag','.npcBub','.pbub','#rChip','#evbanner','#tip','.bc-city-only','[data-hz-zone]:not(#bcNotifyLane)','#recap','#music','#cityChat','#touch','#hud','#btns','#banner','#prompt','#help','#ghostBtn','#ghostComms','#bcMenuGear'].map(x => 'body.ghostwarp-on ' + x).join(',')}{visibility:hidden!important;pointer-events:none!important}
  #ghostComms .gh-wp button.gh-warp{background:linear-gradient(90deg,rgba(255,132,36,.42),rgba(98,244,255,.3));border:1px solid rgba(140,247,255,.6);margin-left:auto}
  #ghostComms .gh-wp button.gh-warp[hidden]{display:none}
  @media (prefers-reduced-motion:reduce){#ghostWarpFx .gw-tun i{animation:none!important}}
  `;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.id = 'ghostWarpFx';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="gw-tun"><i></i><i></i></div><div class="gw-flash"></div><div class="gw-bar t"></div><div class="gw-bar b"></div><span class="gw-skip">Tap to skip</span>';
  document.body.appendChild(el);
  return el;
}

export function initGhostWarp(host) {
  if (!GHOST_WARP_ENABLED || !host?.city) return null;
  const { city, rig, ghostPos, follower } = host;
  const C = city.C, P = city.P;
  const fx = mountWarpFx();
  const W = buildWarpRig(city.S, { glowTex: host.glowTex, ringTex: host.ringTex, discTex: host.discTex, mobile: !!city.MOBILE || city.TIER === 'low' });
  // Warm the rig's programs once at boot so the first warp never links shaders mid-play.
  try {
    W.grp.visible = true; W.aura.visible = true; W.bands.forEach(b => (b.visible = true));
    const R = city.R, rt0 = R.getRenderTarget();
    R.setRenderTarget(city.comp?.readBuffer || null);
    const p = R.compileAsync ? R.compileAsync(W.grp, C, city.S) : (R.compile(W.grp, C, city.S), Promise.resolve());
    R.setRenderTarget(rt0);
    Promise.resolve(p).catch(() => {}).finally(() => { if (!st) W.grp.visible = false; });
  } catch { W.grp.visible = false; }

  const colliders = () => city.colliders || [];
  const wet = (x, z) => { try { return !!city.isCitySurfaceWet?.(x, z); } catch { return false; } };
  const topOf = c => c.node ? (c.node.h || 0) + 2 : Number.isFinite(c.h) ? c.h * 2.4 : 999;
  const clearXZ = (x, z) => !wet(x, z) && !colliders().some(c => c.r > 0 && Math.hypot(c.x - x, c.z - z) < c.r + 0.5);
  const camClear = (x, z, y) => !colliders().some(c => c.r > 0 && Math.hypot(c.x - x, c.z - z) < c.r + 0.6 && y < topOf(c));
  const ground = (x, z, y = 0) => { const g = city.groundAt?.(x, z, y); return Number.isFinite(g) ? g : 0; };
  const reduced = () => !!host.reducedMotion?.();
  const toast = t => { try { window.__bcToast ? window.__bcToast(t, '#6ef2ff') : host.say?.(t); } catch {} };

  // Line of sight between a shot and its subject, against the real scene (cheap: short segments,
  // bounding-sphere rejection first; run at start and under the tunnel flash only).
  const ray = new THREE.Raycaster(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const skipObj = o => !o.visible || o.isPoints || o.isLine || o.isSprite || o === W.grp || o === rig.root || o === city.avatar;
  // Solid meshes only (sprites/points/lines/FX skipped), gathered once per framing decision.
  let solids = null;
  const gatherSolids = () => {
    const out = [];
    for (const top of city.S.children) {
      if (skipObj(top)) continue;
      top.traverseVisible(o => {
        if (!o.isMesh || o.isSprite) return;
        const m = o.material;
        if (!m || (Array.isArray(m) ? m.every(x => x.transparent || !x.visible) : m.transparent || !m.visible)) return;
        out.push(o);
      });
    }
    return out;
  };
  function lineClear(from, to) {
    _a.set(from.x, from.y, from.z); _b.set(to.x, to.y, to.z).sub(_a);
    const len = _b.length(); if (len < 0.3) return true;
    ray.set(_a, _b.multiplyScalar(1 / len)); ray.camera = C; ray.near = 0.2; ray.far = len - 0.5;
    solids ||= gatherSolids();
    let hits = [];
    try { hits = ray.intersectObjects(solids, false); } catch { return true; }
    return hits.length === 0;
  }
  const shotOk = (shot, subj) => camClear(shot.cam.x, shot.cam.z, shot.cam.y) && lineClear(shot.cam, subj);
  let lastFramingMs = 0;

  let st = null;           // active warp
  let pauseAt = null;      // test hook: hold the timeline at this second
  const V = new THREE.Vector3();

  function eligibility(target) {
    const p = P.pos;
    const d = target && Number.isFinite(target.x) ? Math.hypot(p.x - target.x, p.z - target.z) : Infinity;
    return warpEligibility({ mode: city.getMode?.() || 'orbit', blocked: !!host.controlsBlocked?.(), busy: !!st, transmat: !!host.isTransmat?.(), distance: d, target: !!target });
  }

  function landmarkArrival(lm) {
    const target = warpArrivalTarget(lm);
    if (!target) return null;
    const es = window.__estate;
    // Towers/monoliths: land out past the pool terminals so the landmark is in view, not a wall.
    for (const c of colliders()) {
      const d = Math.hypot(c.x - target.x, c.z - target.z);
      if (c.r > 0 && d < c.r) target.inner = Math.max(target.inner, c.r * 2.6 + 5 - d);
    }
    target.outer = Math.max(target.outer, target.inner + 24);
    const terms = (city.bridges || []).map(b => b.term?.position).filter(Boolean).map(p => ({ x: p.x, z: p.z, r: 3.2, h: 3 }));
    return districtArrival(target, {
      colliders: colliders().concat(terms), limit: window.__exploreLim || 900, clearance: 0.85,
      wet: (x, z) => wet(x, z) || !!es?.inLake?.(x, z) || !!es?.inCityIsland?.(x, z),
      ground: (x, z) => ground(x, z, 0),
    });
  }

  function begin(kind, payload) {
    const yaw = city.avatar.rotation.y || 0;
    const S0 = P.pos.clone();
    const dir = pickPortalDir(S0, yaw, clearXZ);
    const O = { x: S0.x + dir.x * WARP_PORTAL_AHEAD, y: S0.y, z: S0.z + dir.z * WARP_PORTAL_AHEAD };
    const tf = performance.now(); solids = null;
    const head = { x: S0.x, y: S0.y + 1.4, z: S0.z }, ringC = { x: O.x, y: O.y + 1.3, z: O.z };
    const rm = reduced();
    const fr = rm ? { side: 1, reach: 1 } : pickFraming((sd, k) => { const sh = warpShots({ start: S0, portal: O, dir, side: sd, reach: k }); return shotOk(sh.shotA, head) && shotOk(sh.shotA, ringC) && shotOk(sh.shotA2, ringC); });
    lastFramingMs = performance.now() - tf; solids = null;
    const side = fr.side, reach = fr.reach;
    const shots = warpShots({ start: S0, portal: O, dir, side, reach });
    const camDir = C.getWorldDirection(new THREE.Vector3());
    const startShot = { cam: { x: C.position.x, y: C.position.y, z: C.position.z }, look: { x: C.position.x + camDir.x * 8, y: C.position.y + camDir.y * 8, z: C.position.z + camDir.z * 8 } };
    st = {
      kind, payload, t0: performance.now(), last: performance.now(), s: 0,
      S0, yaw0: yaw, dir, yawIn: Math.atan2(-dir.x, -dir.z), O, side, reach, shots, startShot,
      baseFov: C.fov, scale0: city.avatar.scale.clone(), ghost0: ghostPos.clone(),
      moved: false, moving: false, failed: false, skip: false, reduced: rm,
      A: null, D: null, fA: null, yawA: 0, aSide: 1,
    };
    window.__ghostTransmatActive = true;
    document.body.classList.add('ghostwarp-on');
    fx.classList.add('on');
    fx.classList.toggle('rm', st.reduced);
    fx.classList.toggle('bars', !st.reduced);
    fx.style.setProperty('--o', '0'); fx.style.setProperty('--f', '0');
    host.setOpen?.(false);
    if (!st.reduced) { W.grp.visible = true; host.swell?.('ascend'); host.chirp?.('summon'); }
    return true;
  }

  // The real move, once, under the flash. Sets the arrival geometry (or a return to the origin).
  async function doMove() {
    if (!st || st.moving || st.moved) return;
    const s = st; s.moving = true;
    let ok = false;
    try {
      if (s.kind === 'landmark') {
        const lm = s.payload.lm, dest = s.payload.dest;
        const far = Math.hypot(dest.x - lm.x, dest.z - lm.z) > 1.5;
        ok = !host.controlsBlocked?.() && !!window.__walkTo?.(dest.x, dest.z, far ? { x: lm.x, z: lm.z } : { x: dest.x + (dest.x - s.S0.x), z: dest.z + (dest.z - s.S0.z) });
      } else {
        ok = !!(await window.__ghostCityConcierge?.open(s.payload.id, () => !host.controlsBlocked?.() && st === s));
      }
    } catch { ok = false; }
    if (st !== s) return;
    s.moving = false; s.moved = true; s.failed = !ok;
    if (ok) {
      s.A = P.pos.clone(); s.yawA = city.input?.yp?.yaw ?? city.avatar.rotation.y ?? 0;
    } else {
      // Nothing moved: come back out of the same ring, facing where we started.
      s.A = s.S0.clone(); s.yawA = s.yaw0;
      P.pos.copy(s.A);
    }
    s.fA = { x: -Math.sin(s.yawA), z: -Math.cos(s.yawA) };
    s.D = { x: s.A.x - s.fA.x * WARP_STEP_OUT, y: s.A.y, z: s.A.z - s.fA.z * WARP_STEP_OUT };
    // Arrival framing is chosen under the opaque tunnel, so the raycasts never show as a hitch.
    const base = { start: s.S0, portal: s.O, dir: s.dir, side: s.side, reach: s.reach, arrival: s.A, arrivalPortal: s.D, arrivalDir: s.fA };
    const tf = performance.now(); solids = null;
    const aHead = { x: s.A.x, y: s.A.y + 1.3, z: s.A.z }, dRing = { x: s.D.x, y: s.D.y + 1.3, z: s.D.z };
    const fr = s.reduced ? { side: 1, reach: 1 } : pickFraming((sd, k) => { const sh = warpShots({ ...base, arrivalSide: sd, arrivalReach: k }); return shotOk(sh.shotB, aHead) && shotOk(sh.shotB, dRing) && shotOk(sh.shotEnd, aHead); });
    lastFramingMs += performance.now() - tf; solids = null;
    s.aSide = fr.side;
    s.shots = warpShots({ ...base, arrivalSide: fr.side, arrivalReach: fr.reach });
    // Resume the timeline right at the move (time spent awaiting the move doesn't eat the arrival).
    s.t0 = performance.now() - WARP.MOVE * 1000;
    if (!s.reduced) host.swell?.('descend');
  }

  function restoreBody() {
    const av = city.avatar;
    if (st) av.scale.copy(st.scale0);
    av.visible = !P.fp;
    av.position.copy(P.pos);
  }

  function release() {
    W.grp.visible = false;
    fx.classList.remove('on', 'bars', 'rm');
    fx.style.setProperty('--o', '0'); fx.style.setProperty('--f', '0');
    document.body.classList.remove('ghostwarp-on');
    window.__ghostTransmatActive = false;
    if (st && Number.isFinite(st.baseFov) && C.fov !== st.baseFov) { C.fov = st.baseFov; C.updateProjectionMatrix(); }
    follower?.reset?.();
  }

  function finish() {
    const s = st; if (!s) return;
    P.pos.copy(s.A); P.vel.set(0, 0, 0); P.onGround = true; P.spawned = 1; P.near = null;
    restoreBody();
    city.avatar.rotation.y = s.yawA;
    const end = s.shots.shotEnd;
    if (end) { C.position.set(end.cam.x, end.cam.y, end.cam.z); C.lookAt(end.look.x, end.look.y, end.look.z); }
    const yp = city.input?.yp;
    if (yp) { const d = C.getWorldDirection(V); yp.yaw = Math.atan2(-d.x, -d.z); yp.pitch = Math.asin(Math.max(-1, Math.min(1, d.y))); }
    release();
    st = null;
    if (s.failed) { toast(s.kind === 'travel' ? 'That destination is unavailable right now. Nothing was purchased.' : 'No safe landing there right now.'); return; }
    host.chirp?.('arrive');
    host.onArrive?.(s);
  }

  function abort() {
    const s = st; if (!s) return;
    if (!s.moved) P.pos.copy(s.S0);
    else if (s.A) P.pos.copy(s.A);
    P.vel.set(0, 0, 0);
    restoreBody();
    if (!s.moved) { C.position.set(s.startShot.cam.x, s.startShot.cam.y, s.startShot.cam.z); C.lookAt(s.startShot.look.x, s.startShot.look.y, s.startShot.look.z); }
    release();
    st = null;
  }

  const lerpAngle = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

  function tick(dt, t) {
    if (!st) return;
    const s = st;
    if (host.controlsBlocked?.() || (city.getMode?.() || 'orbit') !== 'explore') { abort(); return; }
    const now = performance.now();
    if (s.reduced) {
      // Short fade: out, move under black, in. No portal, no camera moves.
      const e = (now - s.t0) / WARP_REDUCED_MS;
      if (e >= 0.5 && !s.moved) { if (!s.moving) doMove(); fx.style.setProperty('--o', '1'); return; }
      fx.style.setProperty('--o', String(e < 0.5 ? Math.min(1, e * 2.2) : Math.max(0, (1 - e) * 2.2)));
      if (s.moved) { P.pos.copy(s.A); city.avatar.position.copy(P.pos); city.avatar.rotation.y = s.yawA; const e2 = s.shots.shotEnd; if (e2) { C.position.set(e2.cam.x, e2.cam.y, e2.cam.z); C.lookAt(e2.look.x, e2.look.y, e2.look.z); } }
      if (e >= 1 || (s.skip && s.moved)) finish();
      return;
    }
    let sec = (now - s.t0) / 1000;
    if (!s.moved && sec >= WARP.MOVE) { sec = WARP.MOVE; if (!s.moving) doMove(); }
    if (s.skip) { if (s.moved) { finish(); return; } if (!s.moving) doMove(); sec = Math.min(sec, WARP.MOVE); }
    if (pauseAt != null) sec = Math.min(sec, pauseAt);
    if (!s.moved) sec = Math.min(sec, WARP.MOVE);
    s.s = sec;
    const v = warpVisuals(sec);
    const av = city.avatar;
    const before = !s.moved || sec < WARP.MOVE;
    let amp = 0;
    const px = P.pos.x, pz = P.pos.z;
    if (before) {
      const k = v.walkIn;
      P.pos.set(s.S0.x + (s.O.x + s.dir.x * 0.25 - s.S0.x) * k, s.S0.y, s.S0.z + (s.O.z + s.dir.z * 0.25 - s.S0.z) * k);
      av.rotation.y = lerpAngle(s.yaw0, s.yawIn, v.turn);
      amp = k > 0.001 && k < 0.999 ? 1 : 0;
    } else {
      const k = v.walkOut;
      P.pos.set(s.D.x + (s.A.x - s.D.x) * k, s.A.y, s.D.z + (s.A.z - s.D.z) * k);
      av.rotation.y = s.yawA;
      amp = k > 0.001 && k < 0.999 ? 1 : 0;
    }
    if (Math.hypot(P.pos.x - px, P.pos.z - pz) < 1e-4) amp = 0;   // held timeline (or a frame with no step): idle pose
    if (city.poseWalk) { try { city.poseWalk(Math.max(0, Math.min(0.1, dt || 0)), amp); } catch {} }
    const d = v.dissolve;
    const sxz = Math.max(0.03, 1 - d * 0.97), sy = 1 + d * 0.45;
    av.scale.set(s.scale0.x * sxz, s.scale0.y * sy, s.scale0.z * sxz);
    av.position.copy(P.pos); av.position.y += d * 0.35;
    av.visible = d < 0.97;
    // Portal + shimmer + motes
    const pp = before ? s.O : s.D, pd = before ? s.dir : s.fA, psc = before ? v.originScale : v.destScale;
    W.placePortal(pp, pd, psc, t, before ? 1 : -1);
    W.shimmer(P.pos, d, C);
    const ringC = { x: pp.x, y: pp.y + 1.3, z: pp.z, sx: -pd.z, sz: pd.x };
    W.stream(P.pos, ringC, before ? d : 1 - d, psc, t, before);
    // Ghost: hovers beside the ring it projects, then floats out after the player.
    const gs = -(before ? s.side : s.aSide);   // opposite the camera so it never blocks the shot
    const gx = pp.x + -pd.z * gs * 1.25, gz = pp.z + pd.x * gs * 1.25, gy = pp.y + 2.45 + Math.sin(t * 4.5) * 0.12;
    if (before) { const k = v.turn; ghostPos.set(s.ghost0.x + (gx - s.ghost0.x) * k, s.ghost0.y + (gy - s.ghost0.y) * k, s.ghost0.z + (gz - s.ghost0.z) * k); }
    else { const k = v.walkOut * 0.7; const fx2 = s.A.x + -s.fA.z * gs * 1.1, fz2 = s.A.z + s.fA.x * gs * 1.1; ghostPos.set(gx + (fx2 - gx) * k, gy + (s.A.y + 2 - gy) * k, gz + (fz2 - gz) * k); }
    rig.root.visible = before ? sec < WARP.ENTER_END + 0.05 : sec > 1.8;
    rig.root.position.copy(ghostPos);
    rig.root.lookAt(pp.x, pp.y + 1.3, pp.z);
    rig.setVisual(t, v.ghostFlare, 'portal');
    // Camera
    const pose = warpCamera(sec, s.startShot, s.shots);
    C.position.set(pose.cam.x, pose.cam.y, pose.cam.z);
    C.lookAt(pose.look.x, pose.look.y, pose.look.z);
    const fov = s.baseFov + v.fovOffset;
    if (Math.abs(C.fov - fov) > 0.05) { C.fov = fov; C.updateProjectionMatrix(); }
    fx.style.setProperty('--o', v.overlay.toFixed(3));
    fx.style.setProperty('--f', v.flash.toFixed(3));
    fx.classList.toggle('bars', sec < WARP.TOTAL - 0.35);
    if (v.done && pauseAt == null) finish();
  }

  const skip = () => { if (st) st.skip = true; };
  fx.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); skip(); });
  fx.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
  addEventListener('keydown', e => { if (st && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); e.stopPropagation(); skip(); } }, true);
  (window.__preRender ||= []).push(tick);

  const api = {
    active: () => !!st,
    eligibility,
    // Warp to a Ghost landmark (beacon). Returns true when the cutscene started.
    toLandmark(lm) {
      const el = eligibility(lm);
      if (!el.ok) return { ok: false, reason: el.reason };
      const dest = landmarkArrival(lm);
      if (!dest) return { ok: false, reason: 'landing' };
      return { ok: begin('landmark', { lm, dest }), reason: '' };
    },
    // Warp through a concierge travel action (named safe spot owned by movement-games-menu.js).
    travel(id, label) {
      const el = eligibility({ x: Infinity, z: Infinity });
      if (!el.ok && el.reason !== 'near') return { ok: false, reason: el.reason };
      if (!window.__ghostCityConcierge) return { ok: false, reason: 'target' };
      return { ok: begin('travel', { id, label }), reason: '' };
    },
    skip,
    framingMs: () => +lastFramingMs.toFixed(1),
    state: () => st ? { kind: st.kind, t: +st.s.toFixed(3), moved: st.moved, failed: st.failed, reduced: st.reduced, phase: warpVisuals(st.s).phase } : null,
  };
  if (TEST) api.test = {
    pauseAt(sec) { pauseAt = Number.isFinite(sec) ? sec : null; },
    resume() { pauseAt = null; },
    arrival: lm => landmarkArrival(lm),
  };
  window.__ghostWarp = api;
  return api;
}

// Enterable zero-g ISS interior (lazy: city-space.mjs imports this only when a docked player taps "Enter ISS").
// Like open space (space-roam.mjs) it lives inside the City scene, parked far away (INTERIOR_ORIGIN) on its own
// camera layer, so nothing else is drawn while you float in here and no new lights or scenes exist: the City's
// lights get the layer enabled (same light set = no recompiles) and every interior program is warmed with
// compileAsync before the first frame. Built once, on first entry.
// Draws: hull 1 (all walls, racks, rails merged), glow 1 (panels/strips), blink 2, glass 1, signs 1, loose objects 1
// (instanced), Earth 1 + halo 1 + BURN City glow 1, star sky 1, plus the player's own model.
// Pure float physics / collision / prompts: iss-interior-core.mjs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildPlayerWalker, poseWalker, setWalkerBodyHidden } from './walker.js';
import { getPlayerModel } from './player-model-choice.mjs';
import { pickLaneSlot } from './notify-lane.mjs';
import { createCityStick, rightYawLook, stationControlsMode } from './walk-controls.mjs';   // the City's stick + look (Dec 9, 2026; ?stationcontrols=classic = old)
import { INTERIOR_ORIGIN, VOLUMES, SPAWN, CUPOLA_VIEW, EARTH_PITCH, PROPS, floatState, stepFloat, look, lookDir, cameraFor, promptAt, moduleAt,
  propsState, stepProps, combineInput } from './iss-interior-core.mjs';

export const ISS_LAYER = 10;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const OCT = Math.cos(Math.PI / 8);
const AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
// radial basis per tube axis (X' x A = Z', so the mapped cylinder keeps its winding)
const BASIS = { 0: [V(0, 1, 0), V(0, 0, -1)], 1: [V(1, 0, 0), V(0, 0, 1)], 2: [V(1, 0, 0), V(0, -1, 0)] };
const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ControlLeft', 'ControlRight', 'KeyQ', 'KeyE', 'KeyC', 'ShiftLeft', 'ShiftRight']);

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

// ---------- geometry helpers (everything ends up non-indexed with position/normal/color, merged per material)
function fin(g, hex) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const col = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function inward(g) {   // flip winding so a tube/box is seen from inside, then flat normals
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const a = g.attributes.position.array;
  for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
  g.computeVertexNormals(); return g;
}
const basisMat = (x, y, z, pos) => new THREE.Matrix4().makeBasis(x, y, z).setPosition(pos);
// a point on a tube: axial t, angle phi, radius rho, tangent offset u
function tubeFrame(ax, phi) {
  const [U, W] = BASIS[ax], D = U.clone().multiplyScalar(Math.cos(phi)).addScaledVector(W, Math.sin(phi)), T = U.clone().multiplyScalar(-Math.sin(phi)).addScaledVector(W, Math.cos(phi));
  return { A: AX[ax], D, T };
}
function bar(a, b, t) {
  const d = b.clone().sub(a), L = d.length(), g = new THREE.BoxGeometry(t, t, L);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
function octShape(R, size) {   // a square wall with an octagonal hatch opening (matches the tube cross-section)
  const s = new THREE.Shape(); s.moveTo(-size, -size); s.lineTo(size, -size); s.lineTo(size, size); s.lineTo(-size, size); s.lineTo(-size, -size);
  if (R > 0) { const h = new THREE.Path(); for (let i = 0; i <= 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; i ? h.lineTo(Math.cos(a) * R, Math.sin(a) * R) : h.moveTo(Math.cos(a) * R, Math.sin(a) * R); } s.holes.push(h); }
  return new THREE.ShapeGeometry(s);
}

// ---------- textures
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function earthTexture(low) {
  const W = low ? 1024 : 2048, H = W / 2;
  return canvasTex(W, H, (x) => {
    const r = rng(21), g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d2f5c'); g.addColorStop(.5, '#0b3f7a'); g.addColorStop(1, '#0d2f5c'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    const blob = (cx, cy, rad, col, a) => { for (const off of [0, W, -W]) { const gg = x.createRadialGradient(cx + off, cy, 0, cx + off, cy, rad); gg.addColorStop(0, col.replace('A', a)); gg.addColorStop(1, col.replace('A', 0)); x.fillStyle = gg; x.fillRect(cx + off - rad, cy - rad, rad * 2, rad * 2); } };
    // continents: clusters of soft blobs, one around BURN City (canvas centre = straight below the Cupola)
    const centres = [[.5, .5], [.18, .35], [.78, .3], [.66, .66], [.3, .7], [.92, .58]];
    for (const [u, v] of centres) for (let i = 0; i < 26; i++) {
      const cx = (u + (r() - .5) * .14) * W, cy = (v + (r() - .5) * .16) * H, rad = W * (.012 + r() * .03);
      blob(cx, cy, rad, r() < .6 ? 'rgba(54,96,44,A)' : 'rgba(150,124,78,A)', .85);
    }
    for (let i = 0; i < (low ? 160 : 300); i++) blob(r() * W, r() * H, W * (.006 + r() * .028), 'rgba(255,255,255,A)', .16 + r() * .3);   // clouds
    // BURN City: a hot orange cluster of lights
    for (let i = 0; i < 90; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * W * .012; blob(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d * 1.4, W * .0025, 'rgba(255,170,60,A)', .9); }
    blob(W / 2, H / 2, W * .02, 'rgba(255,120,30,A)', .55);
  });
}
const glowTex = stops => canvasTex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [o, c] of stops) g.addColorStop(o, c); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
function starTexture(low) {
  const W = low ? 1024 : 2048, H = W / 2;
  return canvasTex(W, H, (x) => {
    const r = rng(9); x.fillStyle = '#01020a'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < (low ? 900 : 2200); i++) { const b = 90 + Math.floor(r() ** 3 * 165), s = r() < .04 ? 2 : 1; x.fillStyle = `rgb(${b},${b},${Math.min(255, b + 15)})`; x.fillRect(r() * W, r() * H, s, s); }
  });
}
function signTexture() {   // atlas: top half "ISS · WELCOME ABOARD", bottom half "◀ CB1 HATCH"
  return canvasTex(512, 256, (x) => {
    x.fillStyle = '#06131d'; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = '#43eaff'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 116); x.strokeStyle = '#ff8a2a'; x.strokeRect(6, 134, 500, 116);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#e7fbff'; x.font = '800 44px system-ui, sans-serif'; x.fillText('ISS · BURN ORBITAL', 256, 50); x.font = '600 26px system-ui, sans-serif'; x.fillStyle = '#9fefff'; x.fillText('welcome aboard, float gently', 256, 94);
    x.fillStyle = '#ffd2a8'; x.font = '800 48px system-ui, sans-serif'; x.fillText('CB1 HATCH', 256, 178); x.font = '600 24px system-ui, sans-serif'; x.fillStyle = '#ffb37a'; x.fillText('exit to your ship', 256, 222);
  });
}

function css() {
  const s = document.createElement('style');
  s.textContent = `body.bc-iss #labels,body.bc-iss .lbl,body.bc-iss #minimap,body.bc-iss #mm,body.bc-iss .npcTag,body.bc-iss .npcBub,body.bc-iss .pbub,body.bc-iss #rChip,body.bc-iss #evbanner,body.bc-iss #tourCap,body.bc-iss #info,body.bc-iss #tip,body.bc-iss .bc-city-only,body.bc-iss #bcSpaceHud,body.bc-iss #bcSpRoam,body.bc-iss #bcSpPrompt,body.bc-iss #bcIssEnter,body.bc-iss [data-hz-zone]:not(#bcNotifyLane),body.bc-iss #recap,body.bc-iss #music,body.bc-iss #cityChat,body.bc-iss #touch,body.bc-iss #hud,body.bc-iss #btns,body.bc-iss #banner,body.bc-iss #prompt,body.bc-iss #help{display:none!important}
#bcIss{position:fixed;inset:0;z-index:47;pointer-events:none;display:none;font:600 13px system-ui;color:#e7fbff}#bcIss.on{display:block}
#bcIss .look{position:absolute;inset:0;pointer-events:auto;touch-action:none;cursor:grab}
#bcIss .cap{position:absolute;left:50%;top:calc(env(safe-area-inset-top) + 10px);transform:translateX(-50%);background:#04121dcc;border:1px solid #43eaff66;border-radius:10px;padding:4px 12px;text-align:center;white-space:nowrap;max-width:62vw;overflow:hidden;text-overflow:ellipsis}
#bcIss .cap small{display:block;font-weight:500;opacity:.75;font-size:11px}
#bcIss button{pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;font:700 14px system-ui;color:#e7fbff;background:#082433e6;border:1px solid #43eaff;border-radius:10px;min-height:44px;min-width:44px}
#bcIss .leave{position:absolute;right:max(10px,env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 10px);min-height:36px;padding:4px 10px;font-size:13px;border-color:#ffffff55;background:#0d1620e6}
#bcIss .stick{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:calc(env(safe-area-inset-bottom) + 22px);width:clamp(96px,26vw,124px);height:clamp(96px,26vw,124px);border-radius:50%;display:grid;place-items:center;padding:0;background:#082433bd}
#bcIss .stick i{width:43%;height:43%;border-radius:50%;background:#65dfff88;border:1px solid #a2f0ff;transform:translate(calc(var(--sx,0%) * 2),calc(var(--sy,0%) * 2));pointer-events:none}
#bcIss .ud{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:calc(env(safe-area-inset-bottom) + 22px);display:grid;gap:10px}
#bcIss .ud button{width:58px;height:52px;font-size:20px}
#bcIss.desk .stick,#bcIss.desk .ud{display:none}
#bcIss.desk .bc-wstick{display:none!important}
#bcIssPrompt{position:fixed;left:0;top:0;z-index:48;pointer-events:auto;min-height:40px;max-width:260px;border-radius:12px;border:1px solid #94ffb6;background:#06261ae8;color:#eafff0;font:700 14px/1.2 system-ui;padding:6px 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 0 18px #94ffb655;touch-action:manipulation}
#bcIssFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:60;transition:opacity .35s}#bcIssFade.on{opacity:1}`;
  document.head.append(s);
}

export function createIssInterior({ city, onExit, test = false }) {
  const c = city, S = c.S, C = c.C, low = c.TIER === 'low', touch = !!(c.MOBILE || matchMedia?.('(pointer: coarse)').matches);
  const HINT = touch ? 'Stick float · ▲▼ · drag look' : 'WASD float · Space/Ctrl up/down · drag look';
  css();
  const root = new THREE.Group(); root.name = 'iss_interior'; root.position.set(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y, INTERIOR_ORIGIN.z); root.visible = false; S.add(root);
  const FILL = { value: .4 };
  const filled = m => { m.customProgramCacheKey = () => 'issfill'; m.onBeforeCompile = sh => { sh.uniforms.uFill = FILL; sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill;'); }; return m; };
  const hullMat = filled(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05, fog: false }));
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const blinkMats = [0, 1].map(() => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const HULL = [], GLOW = [], BLINK = [[], []], GLASS = [], SIGN = [];
  const hull = (g, hex) => HULL.push(fin(g, hex)), glow = (g, hex) => GLOW.push(fin(g, hex));
  const r = rng(5);
  const WHITE = [0xe8e6df, 0xdcdad2, 0xd2d4d6, 0xe4dcc8], TRIM = 0x6f7680, RAIL = 0xd9c27a, DARK = 0x2a3038;

  // ---- tubes: lab (-Z), crew quarters (+X), hatch tunnel (+Z) and the Cupola chamber (-Y)
  function tube(ax, a, b, Rcol, kind) {
    const Rc = (Rcol + .02) / OCT, L = b - a, mid = (a + b) / 2, [X, Z] = BASIS[ax];
    const shell = inward(new THREE.CylinderGeometry(Rc, Rc, L, 8, 1, true, Math.PI / 8));
    shell.applyMatrix4(basisMat(X, AX[ax], Z, AX[ax].clone().multiplyScalar(mid))); hull(shell, kind === 'tunnel' ? 0xcfd3d6 : WHITE[0]);
    const ap = Rcol + .02;   // face (apothem) distance from the axis
    for (let k = 0; k < 8; k++) {   // corner stringers along every edge of the octagon
      const { A, D } = tubeFrame(ax, Math.PI / 8 + k * Math.PI / 4), p = D.clone().multiplyScalar(Rc * .985);
      hull(bar(p.clone().addScaledVector(A, a), p.clone().addScaledVector(A, b), .07), TRIM);
    }
    // ceiling light strips (glow) on the two upper diagonal faces, handrails on the two lower ones
    const diag = [Math.PI / 4, Math.PI * 3 / 4, -Math.PI / 4, -Math.PI * 3 / 4];
    for (const phi of diag.filter(p => tubeFrame(ax, p).D.y > .1)) {
      const { A, D, T } = tubeFrame(ax, phi), g = new THREE.BoxGeometry(.22, .03, L * .86);
      g.applyMatrix4(basisMat(T, D, A, D.clone().multiplyScalar(ap - .02).addScaledVector(A, mid))); glow(g, 0xf4f8ff);
    }
    for (const phi of diag.filter(p => tubeFrame(ax, p).D.y < -.1)) {
      const { A, D } = tubeFrame(ax, phi), p = D.clone().multiplyScalar(ap - .12);
      hull(bar(p.clone().addScaledVector(A, a + .4), p.clone().addScaledVector(A, b - .4), .045), RAIL);
      for (let t = a + .6; t < b - .3; t += 1.4) hull(bar(D.clone().multiplyScalar(ap).addScaledVector(A, t), p.clone().addScaledVector(A, t), .04), RAIL);
    }
    if (kind === 'lab' || kind === 'quarters') {
      // racks on the four flat faces (floor, ceiling, both walls), one bay per ~1.1 m
      const faces = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      for (let t = a + .7, bay = 0; t < b - .5; t += 1.1, bay++) for (const [fi, phi] of faces.entries()) {
        const { A, D, T } = tubeFrame(ax, phi), at = D.clone().multiplyScalar(ap - .04).addScaledVector(A, t);
        if (kind === 'quarters' && Math.abs(D.y) < .1 && bay % 2 === 0) {   // sleep stations on the walls
          const g = new THREE.BoxGeometry(1.0, .08, .95); g.applyMatrix4(basisMat(T, D, A, at)); hull(g, 0x2c3440);
          const bag = new THREE.CapsuleGeometry(.2, .55, 3, 8); bag.applyMatrix4(basisMat(A, T, D, D.clone().multiplyScalar(ap - .2).addScaledVector(A, t))); hull(bag, [0x2f6fd0, 0xe0702a, 0x3aa070, 0xb8463c][(bay / 2) % 4]);
          const lamp = new THREE.BoxGeometry(.18, .02, .08); lamp.applyMatrix4(basisMat(T, D, A, D.clone().multiplyScalar(ap - .09).addScaledVector(A, t + .38).addScaledVector(T, .38))); glow(lamp, 0xffd9a0);
          continue;
        }
        const g = new THREE.BoxGeometry(1.05 + (fi % 2 ? -.1 : 0), .08, 1.0); g.applyMatrix4(basisMat(T, D, A, at)); hull(g, WHITE[Math.floor(r() * WHITE.length)]);
        // equipment on the rack face: drawers / a screen / LED rows
        const face = D.clone().multiplyScalar(ap - .09);
        if (r() < .55) { const s = new THREE.BoxGeometry(.42, .02, .3); s.applyMatrix4(basisMat(T, D, A, face.clone().addScaledVector(A, t + (r() - .5) * .3).addScaledVector(T, (r() - .5) * .4))); glow(s, [0x2bd7ff, 0x58ffa8, 0x9fd0ff, 0xffb35a][Math.floor(r() * 4)]); }
        for (let d = 0; d < 2; d++) { const dr = new THREE.BoxGeometry(.8, .03, .16); dr.applyMatrix4(basisMat(T, D, A, face.clone().addScaledVector(A, t - .3 + d * .22))); hull(dr, r() < .5 ? 0xbfc4c8 : 0x9aa3ab); }
        for (let l = 0; l < 4; l++) { const led = new THREE.BoxGeometry(.05, .02, .05); led.applyMatrix4(basisMat(T, D, A, face.clone().addScaledVector(A, t + .36).addScaledVector(T, -.3 + l * .12))); BLINK[(l + bay + fi) % 2].push(fin(led, [0xff3a2a, 0x43ff8a, 0xffd23a, 0x43c8ff][(l + fi) % 4])); }
      }
      // end cap with a closed hatch
      const capC = new THREE.CircleGeometry(Rc, 8, Math.PI / 8); const capAt = kind === 'lab' ? a : b, inwardN = kind === 'lab' ? AX[ax] : AX[ax].clone().negate();
      capC.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), inwardN)); capC.translate(...AX[ax].clone().multiplyScalar(capAt).toArray()); hull(capC, 0xc9ccd0);
      const hatchD = new THREE.CircleGeometry(.65, 20); hatchD.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), inwardN)); hatchD.translate(...AX[ax].clone().multiplyScalar(capAt).addScaledVector(inwardN, .02).toArray()); hull(hatchD, 0x8a929b);
      const rim = new THREE.TorusGeometry(.7, .06, 6, 20); rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), inwardN)); rim.translate(...AX[ax].clone().multiplyScalar(capAt).addScaledVector(inwardN, .05).toArray()); hull(rim, TRIM);
    }
    if (kind === 'lab') {   // a laptop-ish workstation and an orange BURN patch strip
      const { A, D, T } = tubeFrame(ax, Math.PI / 2), at = D.clone().multiplyScalar(ap - .35).addScaledVector(A, -6.6);   // on the deck (D points down)
      const lap = new THREE.BoxGeometry(.5, .03, .34); lap.applyMatrix4(basisMat(T, D, A, at)); hull(lap, DARK);
      const scr = new THREE.BoxGeometry(.46, .3, .015); scr.applyMatrix4(basisMat(T, D, A, at.clone().addScaledVector(D, -.16).addScaledVector(A, -.17))); glow(scr, 0x7fe8ff);
    }
  }
  const vol = id => VOLUMES.filter(v => v.id === id);
  const lab = vol('lab')[0], q = vol('quarters')[0], tun = vol('tunnel')[0], cupU = vol('cupola')[0], cupL = vol('cupola')[1];
  tube(2, lab.a, -2.1, lab.r, 'lab'); tube(0, 2.1, q.b, q.r, 'quarters'); tube(2, 2.1, tun.b, tun.r, 'tunnel');
  // ---- node: six walls, four with octagonal hatch openings matching their tube, two closed with a hatch door
  const NH = 2.1, openings = { '-z': (lab.r + .02) / OCT, '+x': (q.r + .02) / OCT, '+z': (tun.r + .02) / OCT, '-y': (cupU.r + .02) / OCT, '+y': 0, '-x': 0 };
  const faceRot = { '-z': [0, 0, 0], '+z': [0, Math.PI, 0], '+x': [0, -Math.PI / 2, 0], '-x': [0, Math.PI / 2, 0], '-y': [-Math.PI / 2, 0, 0], '+y': [Math.PI / 2, 0, 0] };
  const faceAt = { '-z': V(0, 0, -NH), '+z': V(0, 0, NH), '+x': V(NH, 0, 0), '-x': V(-NH, 0, 0), '-y': V(0, -NH, 0), '+y': V(0, NH, 0) };
  for (const k of Object.keys(openings)) {
    const e = new THREE.Euler(...faceRot[k]), g = octShape(openings[k], NH); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e).setPosition(faceAt[k])); hull(g, WHITE[1]);
    const n = V(0, 0, 1).applyEuler(e);
    const rim = new THREE.TorusGeometry(openings[k] ? openings[k] * OCT : .72, .07, 6, 24); rim.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e).setPosition(faceAt[k].clone().addScaledVector(n, .04))); hull(rim, TRIM);
    if (!openings[k]) { const d = new THREE.CircleGeometry(.68, 20); d.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e).setPosition(faceAt[k].clone().addScaledVector(n, .02))); hull(d, 0x8a929b); }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {   // edge beams + corner glow strips
    hull(bar(V(sx * NH, sy * NH, -NH), V(sx * NH, sy * NH, NH), .14), TRIM); hull(bar(V(-NH, sx * NH, sy * NH), V(NH, sx * NH, sy * NH), .14), TRIM); hull(bar(V(sx * NH, -NH, sy * NH), V(sx * NH, NH, sy * NH), .14), TRIM);
    if (sy > 0) glow(bar(V(sx * (NH - .1), NH - .1, -NH + .3), V(sx * (NH - .1), NH - .1, NH - .3), .05), 0xfff3dc);
  }
  // signs: "ISS · BURN ORBITAL" over the lab opening (facing the hatch), "CB1 HATCH" beside the tunnel opening
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(), fog: false });
  { const g1 = new THREE.PlaneGeometry(1.6, .4); const uv = g1.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, .5 + uv.getY(i) * .5); g1.translate(0, 1.72, -NH + .03); SIGN.push(g1);
    const g2 = new THREE.PlaneGeometry(1.2, .3); const uv2 = g2.attributes.uv; for (let i = 0; i < uv2.count; i++) uv2.setY(i, uv2.getY(i) * .5); g2.rotateY(Math.PI); g2.translate(0, 1.5, NH - .03); SIGN.push(g2);
    const g3 = new THREE.PlaneGeometry(1.0, .25); const uv3 = g3.attributes.uv; for (let i = 0; i < uv3.count; i++) uv3.setY(i, uv3.getY(i) * .5); g3.rotateY(Math.PI); g3.translate(0, .9, tun.b - .03); SIGN.push(g3); }
  // the CB1 hatch at the end of the tunnel: door, rim, glowing ring
  { const z = tun.b, Rc = (tun.r + .02) / OCT;
    const cap = new THREE.CircleGeometry(Rc, 8, Math.PI / 8); cap.rotateY(Math.PI); cap.translate(0, 0, z); hull(cap, 0xb9bfc6);
    const door = new THREE.CircleGeometry(.62, 24); door.rotateY(Math.PI); door.translate(0, 0, z - .02); hull(door, 0x59626c);
    const ring = new THREE.TorusGeometry(.66, .04, 6, 28); ring.translate(0, 0, z - .04); glow(ring, 0x43eaff);
    const wheel = new THREE.TorusGeometry(.22, .03, 6, 16); wheel.translate(0, 0, z - .08); hull(wheel, RAIL); }
  // ---- Cupola: chamber ring + eight trapezoid windows sloping down to a big octagonal nadir window
  { const R1 = (cupU.r + .02) / OCT, yTop = -NH, yMid = -2.72, yBot = -3.42, R2 = (cupL.r + .12) / OCT;
    const ch = inward(new THREE.CylinderGeometry(R1, R1, yTop - yMid, 8, 1, true, Math.PI / 8)); ch.translate(0, (yTop + yMid) / 2, 0); hull(ch, WHITE[2]);
    const ring = new THREE.TorusGeometry(R1 * OCT, .06, 6, 24); ring.rotateX(Math.PI / 2); ring.translate(0, yMid + .02, 0); hull(ring, TRIM);
    const pt = (R, y, k) => { const a = Math.PI / 8 + k * Math.PI / 4; return V(Math.sin(a) * R, y, Math.cos(a) * R); };
    const gpos = [];
    for (let k = 0; k < 8; k++) {
      const a0 = pt(R1, yMid, k), a1 = pt(R1, yMid, k + 1), b0 = pt(R2, yBot, k), b1 = pt(R2, yBot, k + 1);
      hull(bar(a0, b0, .09), 0xbfc4c9); hull(bar(b0, b1, .09), 0xbfc4c9);
      // window glass inset from the frame
      const ins = (p, toward, f) => p.clone().lerp(toward, f), cen = a0.clone().add(a1).add(b0).add(b1).multiplyScalar(.25);
      const w = [ins(a0, cen, .12), ins(a1, cen, .12), ins(b1, cen, .12), ins(b0, cen, .12)];
      gpos.push(...w[0].toArray(), ...w[1].toArray(), ...w[2].toArray(), ...w[0].toArray(), ...w[2].toArray(), ...w[3].toArray());
      // the solid band between the inset glass and the frame bars
      const band = new THREE.BufferGeometry(); const bp = [];
      const quad = (p0, p1, p2, p3) => bp.push(...p0.toArray(), ...p1.toArray(), ...p2.toArray(), ...p0.toArray(), ...p2.toArray(), ...p3.toArray());
      const o = [a0, a1, b1, b0]; for (let e = 0; e < 4; e++) { const n1 = (e + 1) % 4; quad(o[e], o[n1], w[n1], w[e]); }
      band.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); band.computeVertexNormals(); hull(band, 0xd7d9db);
    }
    // nadir window: octagonal frame ring + glass
    const nadirIn = [];
    for (let k = 0; k < 8; k++) { const p0 = pt(R2, yBot, k), p1 = pt(R2, yBot, k + 1), i0 = pt(R2 * .82, yBot, k), i1 = pt(R2 * .82, yBot, k + 1); nadirIn.push(i0);
      const band = new THREE.BufferGeometry(); band.setAttribute('position', new THREE.Float32BufferAttribute([...p0.toArray(), ...p1.toArray(), ...i1.toArray(), ...p0.toArray(), ...i1.toArray(), ...i0.toArray()], 3)); band.computeVertexNormals(); hull(band, 0xd7d9db); }
    for (let k = 0; k < 8; k++) { const a = nadirIn[k], b = nadirIn[(k + 1) % 8]; gpos.push(0, yBot, 0, ...a.toArray(), ...b.toArray()); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3)); GLASS.push(gg);
    for (let k = 0; k < 8; k += 2) { const p = pt(R1 - .1, -2.3, k); hull(bar(p.clone().setY(-2.15), p.clone().setY(-2.6), .045), RAIL); }   // grab handles
  }

  const meshes = [];
  const addMesh = (geos, mat, name, ro = 0) => { if (!geos.length) return null; const m = new THREE.Mesh(mergeGeometries(geos, false), mat); m.name = name; m.renderOrder = ro; m.frustumCulled = false; root.add(m); meshes.push(m); geos.forEach(g => g.dispose()); return m; };
  addMesh(HULL, hullMat, 'iss_int_hull'); addMesh(GLOW, glowMat, 'iss_int_glow');
  const blinks = BLINK.map((b, i) => addMesh(b, blinkMats[i], 'iss_int_blink' + i));
  const glassMesh = addMesh(GLASS, glassMat, 'iss_int_glass', 2);
  { const geos = SIGN.map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'uv') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; }); addMesh(geos, signMat, 'iss_int_signs'); }

  // ---- loose floating objects (one instanced draw)
  const props = propsState(PROPS);
  const propMat = filled(new THREE.MeshStandardMaterial({ roughness: .7, metalness: .05, fog: false }));
  const propMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.24, .16, .3), propMat, props.length);
  const PCOL = [0xf3e4c0, 0xe0702a, 0x2f6fd0, 0xd9c27a, 0x58c08a, 0xf2f2f2, 0xb8463c, 0x9fa7b0];
  props.forEach((o, i) => propMesh.setColorAt(i, new THREE.Color(PCOL[i % PCOL.length])));
  propMesh.frustumCulled = false; propMesh.name = 'iss_int_props'; root.add(propMesh); meshes.push(propMesh);
  const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), pe = new THREE.Euler(), pv = V(), one = V(1, 1, 1);
  function syncProps() { props.forEach((o, i) => { pe.set(o.ang * .7 + i, o.ang + i * 2, o.ang * .4); pq.setFromEuler(pe); propMesh.setMatrixAt(i, pm.compose(pv.set(...o.p), pq, one)); }); propMesh.instanceMatrix.needsUpdate = true; }
  syncProps();

  // ---- outside the windows: Earth (BURN City straight below the Cupola), its rim glow, stars
  const EARTH_R = 3000, EARTH_C = V(0, -5300, 0);   // ~2.3 km below the Cupola: the whole curve of the globe fits the nadir view
  const earthPivot = new THREE.Group(); earthPivot.position.copy(EARTH_C); root.add(earthPivot);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, low ? 48 : 72, low ? 32 : 48), new THREE.MeshBasicMaterial({ map: earthTexture(false), fog: false }));
  earth.rotation.z = Math.PI / 2; earth.name = 'iss_int_earth'; earthPivot.add(earth);
  const dEarth = EARTH_C.length(), haloS = 2 * dEarth * Math.tan(Math.asin(EARTH_R / dEarth)) * 1.07;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, 'rgba(90,160,255,0)'], [.9, 'rgba(90,160,255,0)'], [.935, 'rgba(120,190,255,.75)'], [1, 'rgba(60,110,255,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.position.copy(EARTH_C); halo.scale.setScalar(haloS); root.add(halo);
  const cityGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, '#fff1d0'], [.2, 'rgba(255,140,40,.75)'], [1, 'rgba(255,90,20,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  cityGlow.position.set(0, EARTH_C.y + EARTH_R + 6, 0); cityGlow.scale.setScalar(150); root.add(cityGlow);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.MeshBasicMaterial({ map: starTexture(low), side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
  sky.renderOrder = -20; sky.frustumCulled = false; root.add(sky);

  // ---- the player's own model (walker API), mounted inside
  const walker = buildPlayerWalker({ suit: 0x2c4468, accent: 0x7ee0ff, skin: 1, lite: !!(c.MOBILE || low), model: getPlayerModel() });
  walker.name = 'iss_int_player'; walker.rotation.order = 'YXZ'; root.add(walker);
  const layerAll = () => root.traverse(o => o.layers.set(ISS_LAYER));
  layerAll();

  // ---- warm every program now (against the composer's read buffer, as app.js does), with the lights on our layer
  const lights = [];
  const enableLights = () => S.traverse(o => { if (o.isLight && !o.layers.isEnabled(ISS_LAYER)) { o.layers.enable(ISS_LAYER); lights.push(o); } });
  enableLights();
  const warm = async () => {
    const R = c.R; if (!R) return; const rt0 = R.getRenderTarget(), vis = root.visible; root.visible = true;
    try { if (c.comp) R.setRenderTarget(c.comp.readBuffer); const job = R.compileAsync ? R.compileAsync(root, C, S) : R.compile(root, C, S); R.setRenderTarget(rt0); await job; }
    catch (e) { R.setRenderTarget(rt0); } finally { root.visible = vis; }
  };
  const ready = (async () => {
    await warm();
    // the player model arrives asynchronously: wait briefly for it, then warm its programs too
    for (let i = 0; i < 80 && !walker.userData.defaultAvatar?.ready; i++) await new Promise(r => setTimeout(r, 100));
    layerAll(); await warm();
  })();

  // ---- HUD
  const hud = document.createElement('div'); hud.id = 'bcIss'; if (!touch) hud.classList.add('desk');
  hud.innerHTML = `<div class="look" aria-hidden="true"></div><div class="cap" role="status"><span>ISS</span><small>${HINT}</small></div>
<button type="button" class="leave" id="bcIssLeave">Leave ISS</button><button type="button" class="stick" id="bcIssStick" aria-label="Float"><i></i></button>
<div class="ud"><button type="button" id="bcIssUp" aria-label="Float up">▲</button><button type="button" id="bcIssDown" aria-label="Float down">▼</button></div>`;
  document.body.append(hud);
  const $ = s => hud.querySelector(s), capName = $('.cap span'), capHint = $('.cap small');
  const chip = document.createElement('button'); chip.type = 'button'; chip.id = 'bcIssPrompt'; chip.hidden = true; document.body.append(chip);
  const fade = document.createElement('div'); fade.id = 'bcIssFade'; document.body.append(fade);
  const flash = ms => new Promise(r => { fade.classList.add('on'); setTimeout(r, ms); });
  const unflash = () => requestAnimationFrame(() => fade.classList.remove('on'));

  // input: stick, up/down buttons, drag-to-look, keys (captured only while inside)
  const keys = new Set(), stick = [0, 0], held = new Map(); let stickId = null, lookId = null, lastX = 0, lastY = 0, dYaw = 0, dPitch = 0, earthMode = false, lastInputAt = 0;
  const CITYC = stationControlsMode(location.search) === 'city';   // City stick/look (default); zero-g float physics unchanged
  let stickEl = $('#bcIssStick'), cs = null;
  if (CITYC) { stickEl.remove(); cs = createCityStick(hud, { label: 'Float', id: 'bcIssStick', className: 'stick', run: false }); cs.onInput = () => { lastInputAt = performance.now(); }; stickEl = cs.el; }
  const setStick = (x, y) => { stick[0] = x; stick[1] = y; stickEl.style.setProperty('--sx', `${x * 34}%`); stickEl.style.setProperty('--sy', `${-y * 34}%`); };
  const moveStick = e => { const b = stickEl.getBoundingClientRect(); let nx = (e.clientX - b.left) / (b.width / 2) - 1, ny = 1 - (e.clientY - b.top) / (b.height / 2); const l = Math.max(1, Math.hypot(nx, ny)); setStick(nx / l, ny / l); lastInputAt = performance.now(); };
  if (!CITYC) {
  stickEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (stickId !== null) return; stickId = e.pointerId; try { stickEl.setPointerCapture(stickId); } catch {} moveStick(e); });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(n, e => { if (e.pointerId === stickId) { stickId = null; setStick(0, 0); } });
  }
  for (const [sel, dir] of [['#bcIssUp', 1], ['#bcIssDown', -1]]) {
    const b = $(sel);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch {} held.set(e.pointerId, dir); lastInputAt = performance.now(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, e => held.delete(e.pointerId));
  }
  const lookEl = $('.look');
  lookEl.addEventListener('pointerdown', e => { if (lookId !== null) return; lookId = e.pointerId; lastX = e.clientX; lastY = e.clientY; try { lookEl.setPointerCapture(lookId); } catch {} });
  lookEl.addEventListener('pointermove', e => { if (e.pointerId !== lookId) return;
    if (CITYC) { const d = rightYawLook(e.clientX - lastX, e.clientY - lastY, e.pointerType === 'mouse' ? 'mouse' : 'touch'); dYaw += d.yaw; dPitch += d.pitch; }   // City rate + direction
    else { const k = touch ? .0065 : .0045; dYaw += (e.clientX - lastX) * k; dPitch -= (e.clientY - lastY) * k; }
    lastX = e.clientX; lastY = e.clientY; earthMode = false; });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) lookEl.addEventListener(n, e => { if (e.pointerId === lookId) lookId = null; });
  addEventListener('keydown', e => { if (!active || !KEYS.has(e.code) || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return; keys.add(e.code); lastInputAt = performance.now(); e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('keyup', e => { keys.delete(e.code); }, true);
  const clearInput = () => { keys.clear(); held.clear(); stickId = lookId = null; setStick(0, 0); cs?.reset(); };
  addEventListener('blur', clearInput);
  $('#bcIssLeave').addEventListener('click', e => { e.stopPropagation(); if (active) onExit?.('leave'); });
  chip.addEventListener('pointerdown', e => e.stopPropagation());
  chip.addEventListener('click', e => { e.stopPropagation(); act(); });

  // ---- prompt chip (notify-lane slot, never mid-screen)
  let prompt = null, promptKey = '', placedAt = 0, lastPlace = null;
  function placeChip() {
    const vw = innerWidth, vh = innerHeight; chip.style.visibility = 'hidden';
    let reserved = []; try { reserved = window.__bcNotify?.reserved?.() || []; } catch {}
    for (const el of hud.querySelectorAll('.cap, .leave, .stick, .ud')) { const b = el.getBoundingClientRect(); if (b.width > 2 && b.height > 2) reserved.push({ x: b.left, y: b.top, width: b.width, height: b.height }); }
    for (const el of document.querySelectorAll('#bcNotifyLane > .toast')) { const b = el.getBoundingClientRect(); if (b.width > 2 && b.height > 2) reserved.push({ x: b.left, y: b.top, width: b.width, height: b.height }); }
    const h = Math.max(40, chip.offsetHeight || 40);
    const slot = pickLaneSlot(reserved, { vw, vh, widths: [Math.min(260, chip.scrollWidth + 4 || 220), 200], aligns: ['center', 'right', 'left'], heightFor: () => h, top: 8, bottom: vh - 8 });
    const s = slot || { x: Math.round((vw - 220) / 2), y: Math.round(vh * .62) + 8, w: 220 };
    lastPlace = { slot, h }; chip.style.transform = `translate(${s.x}px,${s.y}px)`; chip.style.width = s.w + 'px'; chip.style.visibility = ''; placedAt = performance.now();
  }
  function setPrompt(p) {
    const key = p ? p.id + ':' + p.label : '';
    prompt = p;
    if (key !== promptKey) { promptKey = key; chip.hidden = !p; chip.textContent = p ? p.label : ''; if (p) placeChip(); }
    else if (p && performance.now() - placedAt > 900) placeChip();
  }
  function wanted() {
    if (!active) return null;
    if (earthMode) return { id: 'earth-off', label: 'Back to floating' };
    return promptAt(st.p);
  }
  function act(p = wanted()) {
    if (!active || !p) return null;
    if (p.id === 'exit') onExit?.('hatch');
    else if (p.id === 'earth') earthMode = true;
    else if (p.id === 'earth-off') earthMode = false;
    return p;
  }

  // ---- enter / exit
  let lamp = null, lampSaved = null, active = false, saved = null, st = floatState(SPAWN), camDist = 0, bodyHidden = false, fps = 0;
  async function enter() {
    if (active) return;
    await flash(360); await ready;
    enableLights(); layerAll();
    saved = { mask: C.layers.mask, near: C.near, far: C.far, fov: C.fov, up: C.up.clone(), bokeh: c.bokeh ? c.bokeh.enabled : false, paused: !!window.__cityPaused };
    C.layers.set(ISS_LAYER); C.near = .05; C.far = 8000; C.fov = 70; C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = false;
    // suit lamp: borrow the City avatar's own PointLight (always in the scene; its anim hook is paused with the City)
    lamp = c.avatar?.userData?.pl || null;
    if (lamp) { lampSaved = { i: lamp.intensity, c: lamp.color.getHex(), d: lamp.distance }; lamp.layers.enable(ISS_LAYER); }
    root.visible = true; st = floatState(SPAWN); earthMode = false; camDist = 0; clearInput();
    document.body.classList.add('bc-iss'); hud.classList.add('on'); active = true; window.__issInside = true;
    window.__cityPaused = true;
    frame(1 / 60);
    // keep the fade up for the first couple of rendered frames, so any late program link (the player model) is hidden
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
    unflash();
  }
  function exit() {
    if (!active) return;
    active = false; window.__issInside = false; root.visible = false; setPrompt(null); clearInput();
    C.layers.mask = saved.mask; C.near = saved.near; C.far = saved.far; C.fov = saved.fov; C.up.copy(saved.up); C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = saved.bokeh;
    if (lamp && lampSaved) { lamp.intensity = lampSaved.i; lamp.color.setHex(lampSaved.c); lamp.distance = lampSaved.d; lamp = null; }
    document.body.classList.remove('bc-iss'); hud.classList.remove('on');
    window.__cityPaused = saved.paused;   // open space re-asserts its own hold each frame
    fade.classList.add('on'); unflash();
  }

  // ---- per frame
  const tmp = V(), head = V(), camW = V(), lookW = V(), fwd = V();
  let hemi = null, amb = null, t = 0, layerT = 0, capT = 0, lastCap = '';
  for (const o of S.children) { if (o.isHemisphereLight) hemi = o; else if (o.isAmbientLight) amb = o; }
  function frame(dt) {
    if (!active) return;
    dt = Math.min(dt, .1); t += dt;
    window.__cityPaused = true;   // hold the City's per-frame work while inside (the Wilds safety net clears the flag)
    if (hemi) hemi.intensity = .95; if (amb) amb.intensity = .5;   // intensity only: no recompiles
    // look + float
    if (dYaw || dPitch) { st = look(st, dYaw, dPitch); dYaw = dPitch = 0; }
    const upHeld = [...held.values()].filter(v => v > 0).length ? 1 : 0, downHeld = [...held.values()].filter(v => v < 0).length ? 1 : 0;
    const input = combineInput({ keys, stick: cs ? [cs.x, cs.forward] : stick, upHeld, downHeld });
    if (earthMode && (Math.abs(input.x) + Math.abs(input.y) + Math.abs(input.up) > .2)) earthMode = false;
    if (earthMode) {   // ease the view down through the windows and drift to the middle of the Cupola
      st = { ...st, pitch: st.pitch + (EARTH_PITCH - st.pitch) * (1 - Math.exp(-dt * 2.5)) };
      const k = 1 - Math.exp(-dt * 1.2); st.v = st.v.map((v, i) => v + ([CUPOLA_VIEW.x, CUPOLA_VIEW.y, CUPOLA_VIEW.z][i] - st.p[i]) * k * 1.5 - v * k);
    }
    st = stepFloat(st, input, dt);
    stepProps(props, st, dt); syncProps();
    // body: faces the camera yaw, leans into motion, slow bob
    walker.position.set(st.p[0], st.p[1] - .88 + Math.sin(t * 1.3) * .03, st.p[2]);
    const yawBody = -st.yaw; let dy = yawBody - walker.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); walker.rotation.y += dy * (1 - Math.exp(-dt * 6));
    const sp = Math.hypot(...st.v); walker.rotation.x = -Math.min(.35, sp * .14) * Math.sign(input.y || 0); walker.rotation.z = -st.roll * .8;
    poseWalker(walker, t * 2, 0, t, false, 0, sp > .3, null);
    if (lamp) { lamp.color.setHex(0xfff1dc); lamp.intensity = 2.4; lamp.distance = 7; root.localToWorld(lamp.position.set(st.p[0], st.p[1] + .9, st.p[2])); }
    if ((layerT -= dt) <= 0) { layerT = .5; walker.traverse(o => o.layers.set(ISS_LAYER)); }   // the model mounts asynchronously
    // camera: close third person that never clips; first person in earth mode or when the wall pulls it right in
    const cam = cameraFor(st);
    const want = earthMode ? 0 : cam.dist;
    camDist = want < camDist ? want : Math.min(want, camDist + dt * 2.5);
    const hide = camDist < .75;
    if (hide !== bodyHidden) { bodyHidden = hide; setWalkerBodyHidden(walker, hide); }
    const f = lookDir(st.yaw, st.pitch); fwd.set(...f);
    head.set(...cam.head); const L = Math.hypot(cam.pos[0] - cam.head[0], cam.pos[1] - cam.head[1], cam.pos[2] - cam.head[2]);
    const local = L > 1e-6 ? tmp.set(cam.pos[0] - cam.head[0], cam.pos[1] - cam.head[1], cam.pos[2] - cam.head[2]).multiplyScalar(camDist / Math.max(L, cam.dist || 1e-6)).add(head) : tmp.copy(head);
    camW.copy(local).add(root.position); lookW.copy(head).addScaledVector(fwd, 6).add(root.position);
    C.position.copy(camW); C.up.set(0, 1, 0); C.lookAt(lookW); C.rotateZ(st.roll);
    if (Math.abs(C.fov - 70) > .01) { C.fov = 70; C.updateProjectionMatrix(); }
    // fx
    const b = .55 + .45 * (Math.sin(t * 5.3) > 0 ? 1 : .15), b2 = .55 + .45 * (Math.sin(t * 3.1 + 1) > 0 ? 1 : .15);
    blinkMats[0].color.setScalar(b); blinkMats[1].color.setScalar(b2);
    earthPivot.rotation.y += dt * .006;
    cityGlow.material.opacity = .8 + .2 * Math.sin(t * 1.7);
    // HUD
    setPrompt(wanted());
    if ((capT -= dt) <= 0) {
      capT = .25; const name = earthMode ? 'Cupola · BURN City below' : 'ISS · ' + moduleAt(st.p).name;
      if (name !== lastCap) { lastCap = name; capName.textContent = name; capHint.textContent = earthMode ? 'Drag to look around' : HINT; }
    }
    if (dt > 0) { fps = fps ? fps * .9 + (1 / dt) * .1 : 1 / dt; }
  }
  (window.__preRender = window.__preRender || []).push(dt => { try { if (active) frame(dt); } catch (e) { if (!api.error) { api.error = String(e && e.stack || e).slice(0, 300); console.warn('iss interior', e); } } });

  const api = {
    root, ready, enter, exit, act, layer: ISS_LAYER, error: null,
    get active() { return active; },
    state: () => ({ active, controls: cs ? 'city' : 'classic', p: st.p.map(x => +x.toFixed(2)), v: st.v.map(x => +x.toFixed(2)), yaw: +st.yaw.toFixed(2), pitch: +st.pitch.toFixed(2), roll: +st.roll.toFixed(3),
      module: moduleAt(st.p).id, prompt: wanted(), earthMode, camDist: +camDist.toFixed(2), bodyHidden, pushes: st.pushes, bumps: st.bumps,
      propHits: props.reduce((a, o) => a + o.hits, 0), calls: c.R?.info?.render?.calls, programs: c.R?.info?.programs?.length, fps: Math.round(fps), place: lastPlace, error: api.error }),
    // test hooks (city-space only passes these through behind ?isstest=1 / ?debug=1)
    tp: test ? (x, y, z, yaw = st.yaw, pitch = st.pitch) => { st = { ...floatState({ x, y, z, yaw, pitch }) }; camDist = 0; return api.state(); } : undefined,
    look: test ? (yaw, pitch) => { st = { ...st, yaw, pitch }; return true; } : undefined
  };
  return api;
}

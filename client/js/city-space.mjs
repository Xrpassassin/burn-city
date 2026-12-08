// The ISS and the CB1 spaceship inside the main BURN City scene (credits: city-credits.html, assets: assets/space/).
// - The ISS orbits high over the City on a slow game-scale orbit (same clock for every player), lit to match the
//   City's real-time Phoenix sun: white by day, warm at sunrise/sunset, a bright moving point just after dusk.
//   Far away it is ONE baked, untextured draw call; the textured LOD loads only when a camera gets within ~420 m,
//   and the full model only while docking. 512 px textures everywhere except the near models on desktop.
// - CB1 is parked on a pad on the airport apron (east of the ATC tower); it loads only when a camera is near.
// - Board CB1 at the pad or airport terminal for manual flight, assisted ISS docking or a planet approach.
//   Flight uses the City renderer until reaching a destination with its own scene. Disable it with ?space=0.
import { keyNames, matchesSpaceKey, SPACE_SETTINGS_EVENT } from './space-control-settings.mjs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { advanceFlight, beginFlight, dockingStatus, DOCKING_TOLERANCE } from '../space/flight.mjs';
import { issOrbit, ascentPoint, issSunTint, issLevel, shipLevel, PAD, ASCENT_S, RETURN_S } from './city-space-core.mjs';

import { planetApproachPoint, PLANET } from './memes-planet-core.mjs';
import { advanceFreeFlight, flightCourse, flightDirection, flightState, reachedDestination } from '../space/free-flight.mjs';
import { installPilot } from './city-space-pilot.mjs';
import { buildMemesGlobe } from './memes-planet-globe.mjs';
import { pickLaneSlot } from './notify-lane.mjs';
import { advanceSpaceFlight, approachPoint, BODIES, destinations as spaceDestinations, ENTRY_ALTITUDE, formatRange, issSpacePosition, markerPoint,
  nearestPrompt, SPAWN, spaceDirection, spaceState, streakAmount, toLocal, toWorld } from './space-roam-core.mjs';
import { STATION_BODY, DOCK as STATION_DOCK, dockPoint as stationDockPoint } from './burn-station-core.mjs';

const Q = new URLSearchParams(location.search);
const planetEnabled = Q.get('memes') !== '0';
// Open space above the atmosphere (client/js/space-roam.mjs, loaded only once a pilot boards CB1). ?roam=0 keeps the old City-sky ceiling.
const roamEnabled = Q.get('roam') !== '0';
const frontierEnabled = Q.get('spacegame') !== '0';
// Space War (client/space/space-combat.mjs): real-time dogfights + squadron on top of Orbital Frontier. ?spacewar=0 = Orbital Frontier as before.
const warEnabled = frontierEnabled && Q.get('spacewar') !== '0';
// Enterable zero-g ISS interior (client/js/iss-interior.mjs, loaded only on the first "Enter ISS"). ?iss=0 hides "Enter ISS".
const issInteriorEnabled = Q.get('iss') !== '0';
const issLink = Q.has('iss') && Q.get('iss') !== '0';   // ?iss (any other value) is the old "launch straight to the ISS" link
// Burn Station fleet base (client/js/burn-station.mjs exterior, burn-station-interior.mjs decks). ?station=0 removes it entirely.
const stationEnabled = roamEnabled && Q.get('station') !== '0';
// Galaxy on Fire v1 (client/space/gof.mjs): jump gates to the Ashfall Belt + Crimson Veil, outposts, mining, server-owned
// trade/missions/factions; KOTOR saga dialogue (?saga=0). ?gof=0 = space exactly as before. Space presence: ?spacemmo=0.
const gofEnabled = roamEnabled && Q.get('gof') !== '0';
const mmoEnabled = roamEnabled && Q.get('spacemmo') !== '0';
const stationTest = Q.get('stationtest') === '1' || Q.get('debug') === '1';
const SPACE_LAYER = 5;
const SPACE_WAYPOINTS = [{ id: 'memes-planet', label: 'Meme Planet' }, { id: 'iss', label: 'ISS' }, { id: 'moon', label: 'Moon' },
  { id: 'belt', label: 'Asteroid belt' }, { id: 'earth', label: 'BURN City (Earth)' }, ...(stationEnabled ? [{ id: 'burn-station', label: 'Burn Station' }] : [])];
const spaceLayer = o => o.traverse(x => x.layers.enable(SPACE_LAYER));
const PLANET_TRAVEL_S = 10;
const PILOT_LIFT_S = 3.5;
const PLANET_DESTINATION = { ...PLANET, id: 'memes-planet', label: 'Meme Planet', route: '../memes-planet/' };
const ASSETS = new URL('../assets/space/', import.meta.url);
const ISS_SCALE = 10, SHIP_SCALE = 14;
const FILL = { value: .3 };   // CB1 self-light (base colour added to emissive) so it never renders black in the dim City env
const SP = window.__citySpace = { ready: false, error: null, levels: { iss: 'none', ship: 'none' }, loads: [] };
let spStage = () => null;
Object.defineProperty(SP, 'stage', { get: () => spStage(), enumerable: true });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

let GLTF = null;
async function load(file, hi, fill) {
  if (!GLTF) GLTF = (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader;
  const manager = new THREE.LoadingManager();
  if (!hi) manager.setURLModifier(u => u.replace(/-tex\//, '-tex-512/'));
  SP.loads.push(file + (hi ? '' : '@512'));
  const { scene } = await new GLTF(manager).loadAsync(new URL(file, ASSETS).href);
  scene.traverse(o => {
    if (!o.isMesh) return; const m = o.material; m.fog = false;
    // the City's env map is a dim night studio: metallic panels would render near-black, so keep them mostly dielectric
    if (m.isMeshStandardMaterial) { m.metalness = Math.min(m.metalness, .25); m.roughness = Math.max(m.roughness, .45); }
    if (fill && m.isMeshStandardMaterial && !m.userData.fill) {   // cheap rim + fill light in the same pass: no extra lights, no extra render
      m.userData.fill = 1; m.customProgramCacheKey = () => 'cb1fill';
      m.onBeforeCompile = sh => {
        sh.uniforms.uFill = FILL;
        sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);\n totalEmissiveRadiance += diffuseColor.rgb * uFill + vec3(.55, .8, 1.0) * rim * uFill * .9;');
      };
    }
  });
  return scene;
}
// average colour of a texture (8x8 downsample) for the one-draw-call far ISS
function avgColor(tex) {
  try {
    const img = tex && tex.image; if (!img) return null;
    const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4 * 255; return new THREE.Color().setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace);
  } catch { return null; }
}
function bakeFar(root) {
  root.updateMatrixWorld(true); const parts = [];
  const toRootParent = root.parent ? root.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  root.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position.clone()); if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(toRootParent.clone().multiply(o.matrixWorld));
    const col = o.material.color.clone(), avg = avgColor(o.material.map); if (avg) col.multiply(avg);
    col.setRGB(col.r ** 1.5, col.g ** 1.5, col.b ** 1.5);   // extra contrast so the tiny far ISS reads against a bright day sky
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g);
  });
  const merged = mergeGeometries(parts, false); parts.forEach(p => p.dispose());
  const m = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  m.name = 'iss_far_baked'; return m;
}
function glintTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.2, 'rgba(255,250,235,.8)'); g.addColorStop(1, 'rgba(255,240,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function poolTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,236,200,1)'); g.addColorStop(.55, 'rgba(255,220,170,.55)'); g.addColorStop(1, 'rgba(255,210,160,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function css() {
  const s = document.createElement('style');
  s.textContent = `#bcSpaceHud{position:fixed;inset:0;pointer-events:none;z-index:45;font:600 14px system-ui;color:#e7fbff;display:none}
#bcSpaceHud.on{display:block}#bcSpaceHud .top{position:absolute;left:50%;top:calc(env(safe-area-inset-top) + 64px);transform:translateX(-50%);text-align:center;background:#04121dcc;border:1px solid #43eaff66;border-radius:12px;padding:8px 14px;max-width:88vw}
#bcSpaceHud .top b{display:block;font-size:15px}#bcSpaceHud .top small{display:block;opacity:.8;font-weight:500;margin-top:2px}
#bcSpaceHud .bot{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 18px);display:flex;justify-content:center;align-items:flex-end;gap:10px;flex-wrap:wrap;padding:0 8px}
#bcSpaceHud button{pointer-events:auto;min-height:44px;min-width:44px;border-radius:10px;border:1px solid #43eaff;background:#082433e6;color:#e7fbff;font:700 14px system-ui;padding:8px 14px;touch-action:none;user-select:none;-webkit-user-select:none}
#bcSpaceHud .pad{display:grid;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(2,48px);gap:6px}#bcSpaceHud .pad [data-c=up]{grid-column:2}#bcSpaceHud .pad [data-c=left]{grid-column:1;grid-row:2}#bcSpaceHud .pad [data-c=down]{grid-column:2;grid-row:2}#bcSpaceHud .pad [data-c=right]{grid-column:3;grid-row:2}
#bcSpaceHud .target{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:120px;height:120px;border-radius:14px;border:1px solid #43eaff80;background:#04121d99}
#bcSpaceHud .target::before,#bcSpaceHud .dot{content:'';position:absolute;left:50%;top:50%;border-radius:50%;transform:translate(-50%,-50%)}
#bcSpaceHud .target::before{width:var(--corridor);height:var(--corridor);border:2px solid #a1f5ff;box-sizing:border-box}
#bcSpaceHud .target.aligned::before{border-color:#94ffb6;background:#94ffb633}
#bcSpaceHud .dot{left:var(--dot-x,50%);top:var(--dot-y,50%);width:8px;height:8px;background:#fff;box-shadow:0 0 0 2px #082433}
#bcSpaceHud .pilot{position:absolute;inset:0;pointer-events:none}
#bcSpaceHud .pilot-select{position:absolute;top:calc(env(safe-area-inset-top) + 128px);left:50%;transform:translateX(-50%);display:grid;justify-items:center;gap:2px;width:min(240px,70vw)}
#bcSpaceHud .pilot-select select{max-width:100%;min-height:40px;pointer-events:auto;background:#082433;color:#e7fbff;border:1px solid #43eaff;border-radius:8px;font:inherit;padding:4px 9px}
#bcSpaceHud #bcSpCue{background:#04121ddd;border-radius:7px;padding:4px 8px;text-align:center}
#bcSpaceHud .pilot-steer,#bcSpaceHud .pilot-power{position:absolute;bottom:calc(env(safe-area-inset-bottom) + 78px);display:grid;gap:5px}
#bcSpaceHud .pilot-steer{left:max(12px,env(safe-area-inset-left));text-align:center}
#bcSpaceHud .pilot-power{right:max(12px,env(safe-area-inset-right));width:min(155px,42vw)}
#bcSpaceHud .pilot-power input{width:100%;min-height:34px;pointer-events:auto;accent-color:#43eaff}
#bcSpaceHud .pilot-power input{min-width:0;margin:0}
#bcSpaceHud .pilot-power div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
#bcSpaceHud .pilot-power div button{min-width:0;padding:8px 2px;font-size:13px}
#bcSpaceHud #bcSpStick{display:grid;place-items:center;padding:0;width:clamp(84px,19vw,118px);height:clamp(84px,19vw,118px);border-radius:50%;touch-action:none;pointer-events:auto;user-select:none;background:#082433bd;border:1px solid #43eaff}
#bcSpaceHud #bcSpStick i{width:43%;height:43%;border-radius:50%;background:#65dfff88;border:1px solid #a2f0ff;transform:translate(calc(var(--sx,0%) * 2),calc(var(--sy,0%) * 2));pointer-events:none}
#bcSpaceHud .pilot label,#bcSpaceHud .pilot-steer>span{background:#04121ddd;border-radius:6px;padding:3px 7px}
#bcSpaceHud [hidden]{display:none!important}#bcSpaceHud .ret{border-color:#ffffff55;background:#0d1620e6}`;
  document.head.append(s);
  const h = document.createElement('div'); h.id = 'bcSpaceHud'; h.setAttribute('role', 'region'); h.setAttribute('aria-label', 'CB1 flight');
  h.innerHTML = `<div class="top"><b id="bcSpStatus" role="status">Ready</b><small id="bcSpRange"></small></div><div class="target" id="bcSpTarget" aria-hidden="true" hidden><i class="dot"></i></div><div class="bot"><div class="pad" id="bcSpPad" hidden>
<button type="button" data-c="up" aria-label="Align up">↑</button><button type="button" data-c="left" aria-label="Align left">←</button><button type="button" data-c="down" aria-label="Align down">↓</button><button type="button" data-c="right" aria-label="Align right">→</button></div>
<button type="button" data-c="approach" id="bcSpGo" hidden>Hold to approach</button><button type="button" class="ret" id="bcSpRet">Return to BURN City</button></div>
<div class="pilot" id="bcSpPilot" hidden>
  <div class="pilot-select">
    <select id="bcSpWaypoint" aria-label="Flight waypoint"></select>
    <small id="bcSpCue"></small>
    <button type="button" id="bcSpDock" hidden>Request docking</button>
  </div>
  <div class="pilot-steer"><div id="bcSpStick" aria-hidden="true"><i></i></div><span>Steer</span></div>
  <div class="pilot-power">
    <label for="bcSpThrottle">Throttle</label><input id="bcSpThrottle" type="range" min="0" max="100" value="55">
    <div><button type="button" data-pilot="boost">Boost</button><button type="button" data-pilot="brake">Brake</button></div>
  </div>
</div>`;
  document.body.append(h); return h;
}

function init() {
  const c = window.__city, BC = window.__BC, S = c.S, C = c.C;
  const hud = css(), $ = id => document.getElementById(id);
  const pilot = installPilot(hud);
  spStage = () => fs?.stage || null;
  if (Q.get('spacetest') === '1' || Q.get('debug') === '1' || Q.get('stationtest') === '1') SP.pilot = { read: () => pilot.read(), state: () => pilot.state(), clear: () => pilot.clear() };
  const dockActions=['up','down','left','right','approach'];
  const pressed = new Set(), held = new Map();
  const on = k => [...pressed].some(code => matchesSpaceKey(k,code)) || [...held.values()].includes(k);
  const clearControls = () => { pressed.clear(); held.clear(); };
  const isApproaching = () => fs?.stage === 'dock' && fs.f.phase === 'approach';
  addEventListener('keydown', e => {
    if (!isApproaching() || document.body.classList.contains('gm-open') || !dockActions.some(a=>matchesSpaceKey(a,e.code)) || e.altKey || e.ctrlKey || e.metaKey ||
        e.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return;
    pressed.add(e.code);
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('keyup', e => pressed.delete(e.code), true);
  addEventListener('blur', clearControls);
  addEventListener('pagehide', clearControls);
  addEventListener(SPACE_SETTINGS_EVENT,clearControls);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearControls(); });
  { const prev = window.__flightRelease; window.__flightRelease = () => { try { prev?.(); } catch {} clearControls(); }; }
  hud.querySelectorAll('[data-c]').forEach(b => {
    b.addEventListener('pointerdown', e => {
      if (!isApproaching() || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch {}
      held.set(e.pointerId, b.dataset.c);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, e => held.delete(e.pointerId));
  });
  const target = $('bcSpTarget'), padControl = $('bcSpPad'), approachControl = $('bcSpGo');
  // Reserve the outer 8% for the marker at full deflection.
  const targetTravel = 42;
  target.style.setProperty('--corridor', `${2 * targetTravel * DOCKING_TOLERANCE}%`);
  function showDockingControls(show) {
    target.hidden = padControl.hidden = approachControl.hidden = !show;
    if (!show) clearControls();
  }
  $('bcSpRet').addEventListener('click', e => { e.stopPropagation(); startReturn(); });

  // ---- launch pad (one merged vertex-colour mesh, one draw call)
  const padY = c.groundAt ? c.groundAt(PAD.x, PAD.z, 0) : 0;
  const tint = (g, hex) => { const col = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const padGeo = mergeGeometries([
    tint(new THREE.CylinderGeometry(PAD.r, PAD.r + .6, .5, 32).translate(0, .25, 0).toNonIndexed(), 0x5d636b),
    tint(new THREE.RingGeometry(PAD.r - 2.2, PAD.r - 1.4, 40).rotateX(-Math.PI / 2).translate(0, .52, 0).toNonIndexed(), 0xff7a1a),
    tint(new THREE.RingGeometry(3.4, 4.2, 28).rotateX(-Math.PI / 2).translate(0, .52, 0).toNonIndexed(), 0x43eaff)
  ].map(g => { if (!g.attributes.normal) g.computeVertexNormals(); g.deleteAttribute('uv'); return g; }), false);
  const pad = new THREE.Mesh(padGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: .1 }));
  pad.position.set(PAD.x, padY, PAD.z); pad.name = 'cb1_launch_pad'; S.add(pad);
  const padTop = V(PAD.x, padY + .5, PAD.z);
  // pad floodlights, faked: 4 masts (lit pad mesh), unlit lamp heads + rim lights (1 draw), additive beam cones (1 draw)
  // and an additive light pool on the deck (1 draw). Night-only opacity, no real lights, no extra pass.
  const padFx = new THREE.Group(); padFx.name = 'cb1_pad_lights'; padFx.position.copy(pad.position); S.add(padFx);
  const MAST = PAD.r + 3, MH = 17, masts = [], heads = [], beams = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, x = Math.cos(a) * MAST, z = Math.sin(a) * MAST;
    masts.push(tint(new THREE.CylinderGeometry(.35, .5, MH, 6).translate(x, MH / 2, z).toNonIndexed(), 0x8a9099));
    heads.push(tint(new THREE.BoxGeometry(2.2, 1, 1.4).translate(x * .97, MH + .3, z * .97).toNonIndexed(), 0xfff2d6));
    const top = V(x * .95, MH, z * .95), bot = V(x * .25, .6, z * .25), len = top.distanceTo(bot);
    const cone = new THREE.CylinderGeometry(.8, 7.5, len, 14, 1, true).toNonIndexed();
    const n = cone.attributes.position.count, col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const f = .5 - cone.attributes.position.getY(k) / len; const v = .5 * (1 - f) ** 2 + .02; col[k * 3] = v; col[k * 3 + 1] = v * .93; col[k * 3 + 2] = v * .8; }
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, top.clone().sub(bot).normalize())); cone.translate((top.x + bot.x) / 2, (top.y + bot.y) / 2, (top.z + bot.z) / 2);
    beams.push(cone);
  }
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; heads.push(tint(new THREE.BoxGeometry(.7, .35, .7).translate(Math.cos(a) * (PAD.r + .1), .62, Math.sin(a) * (PAD.r + .1)).toNonIndexed(), i % 2 ? 0x43eaff : 0xffa040)); }
  const clean = g => { if (!g.attributes.normal) g.computeVertexNormals(); if (g.attributes.uv) g.deleteAttribute('uv'); return g; };
  const mastMesh = new THREE.Mesh(mergeGeometries(masts.map(clean), false), pad.material); padFx.add(mastMesh);
  padFx.add(new THREE.Mesh(mergeGeometries(heads.map(clean), false), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, opacity: .5 });
  const beamMesh = new THREE.Mesh(mergeGeometries(beams.map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }), false), beamMat); beamMesh.renderOrder = 2; padFx.add(beamMesh);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(PAD.r * 2.4, PAD.r * 2.4).rotateX(-Math.PI / 2).translate(0, .56, 0), poolMat); pool.renderOrder = 2; padFx.add(pool);

  // ---- CB1
  const ship = new THREE.Group(); ship.name = 'cb1_ship'; S.add(ship);
  const shipViews = { lod: null, near: null }; let shipLoading = null, shipBottom = .19;
  const parkPos = () => V(padTop.x, padTop.y + shipBottom * SHIP_SCALE, padTop.z);
  ship.position.copy(parkPos()); ship.rotation.y = -Math.PI / 2;   // parked nose toward the runway/east
  const engine = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex(), color: 0x7fe6ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .6 }));
  engine.scale.setScalar(7); engine.position.set(0, .2 * SHIP_SCALE, .62 * SHIP_SCALE); engine.visible = false; ship.add(engine);   // CB1 nose is -z, engines at +z
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex(), color: 0xff3a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  beacon.scale.setScalar(4); beacon.visible = false; ship.add(beacon);
  function wantShip(level) {
    if (level === 'none' || shipViews[level] || shipLoading === level) return;
    shipLoading = level;
    const hi = level === 'near' && !c.MOBILE && c.TIER !== 'low';
    load(level === 'near' ? 'cb1.gltf' : 'cb1-lod.gltf', hi, true).then(m => {
      m.scale.setScalar(SHIP_SCALE); const b = new THREE.Box3().setFromObject(m); if (b.isEmpty()) return;
      shipBottom = -b.min.y / SHIP_SCALE; engine.position.set(0, (b.min.y + b.max.y) / 2, b.max.z * .97); beacon.position.set(0, b.max.y + .4, 0); engine.visible = beacon.visible = true; shipViews[level] = m; ship.add(m); spaceLayer(ship); if (!fs) ship.position.copy(parkPos());
    }).catch(e => { SP.error = 'cb1: ' + e; }).finally(() => { if (shipLoading === level) shipLoading = null; });
  }
  function showShip(level) {
    const have = level === 'near' ? (shipViews.near || shipViews.lod) : level === 'lod' ? (shipViews.lod || shipViews.near) : null;
    for (const k in shipViews) if (shipViews[k]) shipViews[k].visible = shipViews[k] === have;
    SP.levels.ship = have ? (have === shipViews.near ? 'near' : 'lod') : 'none';
  }

  // ---- ISS
  const iss = new THREE.Group(); iss.name = 'iss'; S.add(iss);
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex(), color: 0xfff4e0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, sizeAttenuation: false }));
  glint.scale.setScalar(.026); glint.renderOrder = 1; iss.add(glint);
  // blinking nav lights (red strobe, white strobe) on the far ISS, screen-sized so they read at any distance
  const nav = [0xff3424, 0xffffff].map(col => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint.material.map, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, sizeAttenuation: false })); sp.scale.setScalar(.012); sp.renderOrder = 1; iss.add(sp); return sp; });
  let issHalf = 4;   // half span of the ISS in model units (set when the LOD loads)
  const issViews = { far: null, lod: null, near: null }; let issLoading = null, dockZ = 2.9; const issLit = new Set();
  function loadIss(level) {
    if (issViews[level] || issLoading) return;
    if (level === 'far') { if (issViews.lod) { issViews.far = bakeFar(issViews.lod); issViews.far.visible = false; iss.add(issViews.far); spaceLayer(iss); return; } level = 'lod'; }
    issLoading = level;
    const hi = level === 'near' && !c.MOBILE && c.TIER !== 'low';
    load(level === 'near' ? 'iss.gltf' : 'iss-lod.gltf', hi).then(m => {
      m.scale.setScalar(ISS_SCALE); m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m); if (b.isEmpty()) return;
      m.traverse(o => { if (o.isMesh && o.material.map && !o.material.emissiveMap) { o.material.emissiveMap = o.material.map; o.material.emissive = new THREE.Color(0); issLit.add(o.material); } });
      dockZ = b.max.z / ISS_SCALE; m.visible = false; issViews[level] = m; if (level === 'lod') issHalf = Math.max(b.max.x, -b.min.x) / ISS_SCALE;
      if (level === 'lod' && !issViews.far) { issViews.far = bakeFar(m); issViews.far.visible = false; iss.add(issViews.far); }
      iss.add(m); spaceLayer(iss);
    }).catch(e => { SP.error = 'iss: ' + e; }).finally(() => { issLoading = null; });
  }
  // the ISS is always in the sky, so its cheap LOD loads once the City has settled (idle), not at boot
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1));
  setTimeout(() => idle(() => loadIss('far'), { timeout: 5000 }), issLink || Q.get('spacePreview') === '1' ? 0 : 6000);

  // The city keeps only a low-poly, untextured distant globe. The destination has its own document and renderer.
  const planetPos = V(PLANET.x, PLANET.y, PLANET.z);
  const destinations = planetEnabled ? [PLANET_DESTINATION] : [];
  const cityWaypoints = [...destinations, { id: 'iss', label: 'ISS' }, { id: 'city', label: 'BURN City' }];
  pilot.setWaypoints(cityWaypoints);
  if (planetEnabled) {
    const globe = buildMemesGlobe(PLANET.radius, true);
    globe.position.copy(planetPos);
    globe.quaternion.setFromUnitVectors(UP, V(.53, -.12, .84).normalize());
    S.add(globe);
    // Warm its one program now (against the composer's read buffer, as app.js does) so the first sky view never stalls.
    (async () => { const Rr = c.R; if (!Rr || !c.comp) return; const rt0 = Rr.getRenderTarget(); try { Rr.setRenderTarget(c.comp.readBuffer); const pr = Rr.compileAsync ? Rr.compileAsync(globe, C, S) : Rr.compile(globe, C, S); Rr.setRenderTarget(rt0); await pr; } catch (e) { Rr.setRenderTarget(rt0); } })();
  }

  // ---- flight
  let fs = null; const tmp = V(), tmp2 = V(), look = V(), camPos = V(), facing = V();
  const frame = { pos: V(), dir: V(0, 0, 1), right: V(1, 0, 0), up: V(0, 1, 0) };
  const issNow = t => { if (!roam?.active) return issOrbit(t); const o = issSpacePosition(t); return { pos: toWorld(o.pos), dir: o.dir }; };
  function setFrame(o) { frame.pos.set(o.pos.x, o.pos.y, o.pos.z); frame.dir.set(o.dir.x, o.dir.y, o.dir.z).normalize(); frame.right.crossVectors(frame.dir, UP).normalize(); frame.up.crossVectors(frame.right, frame.dir).normalize(); }
  const dockPort = () => tmp2.copy(frame.pos).addScaledVector(frame.dir, dockZ * ISS_SCALE);
  const shipHalf = () => .62 * SHIP_SCALE;
  // The station’s right vector points left from the trailing camera.
  function approachPos(f, out) { return out.copy(dockPort()).addScaledVector(frame.dir, f.distance + shipHalf()).addScaledVector(frame.right, -f.x * 14).addScaledVector(frame.up, f.y * 10); }
  function blocked() { return !!(window.__estatesIslandLive?.active || window.__burnTowerOpen || window.__cityPaused || document.body.classList.contains('wl-travel')); }
  SP.launch = function launch(opts = {}) {
    const planetFlight = opts.destination === PLANET_DESTINATION.id;
    const manual = opts.destination === 'free-flight';
    if (fs || !SP.ready || blocked() || (planetFlight && !planetEnabled)) return false;
    const mode = window.__burnMode ? window.__burnMode() : 'orbit';
    fs = { stage: manual ? 'pilot-lift' : planetFlight ? 'planet-approach' : 'ascent', t: 0, prevMode: mode,
      camFrom: C.position.clone(), start: ship.position.clone() };
    const info = document.getElementById('info');
    document.activeElement?.blur?.();
    if (info) info.style.display = 'none';
    window.__setBurnMode && window.__setBurnMode('orbit'); if (BC && BC.orbit) BC.orbit.enabled = false;
    if (manual) { pilot.setWaypoints(cityWaypoints); pilot.reset(); wantRoam(); }
    if (!planetFlight && !manual) {
      setFrame(issOrbit(Date.now() / 1000));
      fs.rdv = approachPos(beginFlight(), V());
      loadIss('near');
    }
    camPos.copy(C.position); look.copy(padTop); wantShip('near');
    hud.classList.add('on'); showDockingControls(false); $('bcSpRet').textContent = 'Abort · return to BURN City';
    return true;
  };
  function leaveSpace() {
    if (!roam?.active) return;
    frontier?.exit(); frontierSeated = false; roam.exit(); pilot.setWaypoints(cityWaypoints);
    // hand back to the City high over the airport, then the usual return glide lands on the pad
    ship.position.set(PAD.x + 320, ENTRY_ALTITUDE - 60, PAD.z + 320);
    camPos.copy(ship.position).add(V(0, 24, 90)); C.position.copy(camPos); look.copy(ship.position); C.lookAt(look);
    setFrame(issOrbit(Date.now() / 1000));
  }
  function startReturn() { if (!fs || fs.stage === 'return') return; if (gof?.away) { gof.applySystem('burn'); import('../space/gof-net.mjs').then(n => n.op({ op: 'jump', to: 'burn' })); } leaveSpace(); fs.stage = 'return'; fs.t = 0; fs.from3 = ship.position.clone(); pilot.show(false); showDockingControls(false); $('bcSpRet').hidden = true; }
  addEventListener('pageshow', event => {
    if (event.persisted && fs?.stage === 'destination-arrived') startReturn();
  });
  function finish() {
    leaveSpace(); roam?.setPrompt(null); pilot.setWaypoints(cityWaypoints);
    const prev = fs.prevMode; fs = null; hud.classList.remove('on'); $('bcSpRet').hidden = false;
    ship.position.copy(parkPos()); ship.rotation.set(0, -Math.PI / 2, 0);
    if (prev === 'explore' && c.P && c.P.pos) { c.P.pos.set(PAD.x, c.groundAt ? c.groundAt(PAD.x, PAD.z + PAD.r + 5, 0) : padY, PAD.z + PAD.r + 5); c.P.vel && c.P.vel.set(0, 0, 0); window.__setBurnMode('explore'); }
    else { window.__setBurnMode && window.__setBurnMode('orbit'); if (BC && BC.orbit) { BC.orbit.enabled = true; BC.orbit.target.copy(padTop); C.position.set(PAD.x + 70, padY + 45, PAD.z + 70); C.lookAt(padTop); } }
  }
  const status = (a, b = '') => { if ($('bcSpStatus').textContent !== a) $('bcSpStatus').textContent = a; if ($('bcSpRange').textContent !== b) $('bcSpRange').textContent = b; };
  function faceAlong(obj, dir) { obj.lookAt(facing.copy(obj.position).sub(dir)); }   // CB1 nose is model -z
  const camGoal = V();
  function camTo(pos, at, dt, k = 4) { const a = 1 - Math.exp(-dt * k); camPos.lerp(pos, a); C.position.copy(camPos); look.lerp(at, a); C.lookAt(look); if (BC && BC.orbit) BC.orbit.target.copy(at); }

  function enterDestination(entry) {
    fs.stage = 'destination-arrived';
    pilot.show(false);
    status(`Entering ${entry.label}`);
    const destination = new URL(entry.route, import.meta.url);
    destination.searchParams.set('arrival', 'cb1');
    if (Q.get('shape') === 'classic') destination.searchParams.set('shape', 'classic');
    location.assign(destination.href);
  }
  const facingDir = V();
  function trackPilot(dt, dir, at) {
    faceAlong(ship, dir);
    ship.rotateZ(-fs.manual.roll);
    camTo(camGoal.copy(ship.position).addScaledVector(dir, -56).addScaledVector(UP, 14), at, dt, 5);
  }
  const aim = V();
  pilot.dock.addEventListener('click', () => {
    if (fs?.stage !== 'pilot' || pilot.waypoint !== 'iss' || ship.position.distanceTo(frame.pos) > 175) return;
    fs.stage = 'dock';
    fs.f = beginFlight();
    pilot.show(false);
  });
  function stepPilot(dt) {
    let input = pilot.read();
    if (fs.autoClimb) input = { ...input, x: 0, y: fs.manual.pitch < .85 ? 1 : 0, throttle: 1, boost: true };
    fs.manual = advanceFreeFlight(fs.manual, dt, input);
    if (roamEnabled && fs.manual.y >= ENTRY_ALTITUDE) {
      if (roamReady) { enterSpace(); return; }
      wantRoam();
    }
    const { x, y, z, yaw, pitch, speed, limited } = fs.manual;
    ship.position.set(x, y, z);
    const dir = flightDirection(yaw, pitch);
    facingDir.set(dir.x, dir.y, dir.z);
    trackPilot(dt, facingDir, aim.copy(ship.position).addScaledVector(facingDir, 35));
    for (const entry of destinations) {
      if (reachedDestination(ship.position, entry)) {
        enterDestination(entry);
        return;
      }
    }
    const entry = destinations.find(destination => pilot.waypoint === destination.id);
    const target = entry || (pilot.waypoint === 'iss' ? frame.pos : padTop);
    const course = flightCourse(fs.manual, target);
    const range = Math.max(0, course.range - (entry?.radius || 0));
    const courseX = Math.abs(course.yaw) > .14 ? (course.yaw < 0 ? '←' : '→') : '';
    const courseY = Math.abs(course.pitch) > .14 ? (course.pitch < 0 ? '↓' : '↑') : '';
    pilot.update(`${courseX}${courseY || (courseX ? '' : '●')}  ${Math.round(range)} m`,
      pilot.waypoint === 'iss' && course.range <= 175);
    status(fs.autoClimb ? 'Climbing out of the atmosphere' : 'CB1 free flight', limited && !roamEnabled ? 'Flight boundary · turn toward the waypoint' :
      `${Math.round(speed)} m/s · altitude ${Math.round(y - padY)} m` + (roamEnabled ? ` · space at ${ENTRY_ALTITUDE} m` : ''));
  }

  // ---- open space (client/js/space-roam.mjs builds the zone; flight + stages live here with the rest of CB1)
  let roam = null, roamLoading = null, roamReady = false, frontier = null, frontierSeated = false, war = null, station = null, gof = null, gofSys = 'burn', mmo = null;
  // with Space War the flight waypoint list also carries the Orbital Frontier sites (one nav list instead of two)
  const spaceWaypoints = () => gof?.away ? gof.waypoints() : [...spaceWaypointsHome(), ...(gof ? gof.waypoints() : [])];
  const spaceWaypointsHome = () => war && frontier ? [SPACE_WAYPOINTS.find(w => w.id === 'iss'), ...frontier.sites.map(x => ({ id: x.id, label: x.name + (x.kind === 'hostile' ? ' ⚔' : '') })),
    ...SPACE_WAYPOINTS.filter(w => w.id !== 'iss')] : SPACE_WAYPOINTS;
  function respawnAtIss() {
    const o = issSpacePosition(Date.now() / 1000), at = { x: o.pos.x - o.dir.x * 220, y: o.pos.y + 30, z: o.pos.z - o.dir.z * 220 };
    fs.space = spaceState(at, Math.atan2(o.pos.x - at.x, at.z - o.pos.z), 0, 0);
  }
  function wantRoam() {
    if (!roamEnabled || roamLoading) return roamLoading;
    roamLoading = import('./space-roam.mjs').then(m => {
      roam = m.createSpaceRoam({ city: c, onAction: spaceAction });
      if (stationEnabled) import('./station-events.mjs').then(m => { SP.stationEvents = m.startStationEvents(); }).catch(e => { SP.stationEventsError = String(e?.message || e); });
      if (stationEnabled) import('./burn-station.mjs').then(bs => { station = bs.createBurnStation({ city: c, root: roam.root, layer: SPACE_LAYER }); SP.burnStation = station; })
        .catch(e => { SP.stationError = String(e?.message || e); console.warn('burn station', e); });
      if (frontierEnabled) import('../space/pilot-game.mjs').then(game => {
        frontier = game.createPilotGame({ root: roam.root, scene: S, camera: C, layer: SPACE_LAYER, walkPorts: Q.get('stationwalk') !== '0' });
        SP.frontier = () => frontier.stats();
        if (warEnabled) return import('../space/space-combat.mjs').then(m => {
          war = m.createSpaceWar({ city: c, root: roam.root, layer: SPACE_LAYER, frontier, test: Q.get('spacetest') === '1' || Q.get('debug') === '1' });
          frontier.attachWar(war); SP.war = war;
          if (fs?.stage === 'space') pilot.setWaypoints(spaceWaypoints());
          loadGof();
        }).catch(e => { SP.warError = String(e?.message || e); console.warn('space war', e); });
        loadGof();
      }).catch(e => { SP.frontierError = String(e?.message || e); console.warn('orbital frontier', e); });
      if (!frontierEnabled) loadGof();
      if (mmoEnabled) import('../space/space-mmo.mjs').then(m => { mmo = m.startSpaceMmo({ city: c, root: roam.root, layer: SPACE_LAYER, test: Q.get('spacemmotest') === '1' || Q.get('debug') === '1' }); SP.mmo = mmo; })
        .catch(e => { SP.mmoError = String(e?.message || e); console.warn('space mmo', e); });
      return roam.ready;
    }).then(() => { roamReady = true; }).catch(e => { SP.error = 'roam: ' + String(e && e.stack || e).slice(0, 240); console.warn('space roam', e); });
    return roamLoading;
  }
  let gofLoading = null;
  function loadGof() {
    if (!gofEnabled || gofLoading || (warEnabled && frontierEnabled && !war && !SP.warError)) return;
    gofLoading = import('../space/gof.mjs').then(m => {
      gof = m.createGof({ city: c, roam, war, frontier, iss: () => iss, setFlight: st => { if (fs) fs.space = st; }, layer: SPACE_LAYER }); SP.gof = gof;
      SP.gofSystemName = () => ({ burn: 'Burn system', ashfall: 'Ashfall Belt', crimson: 'Crimson Veil' })[gof.system];
      if (fs?.stage === 'space') pilot.setWaypoints(spaceWaypoints());
    }).catch(e => { SP.gofError = String(e?.stack || e).slice(0, 300); console.warn('gof', e); });
  }
  const dirS = V(0, 0, -1), shipLocal = () => toLocal(ship.position);
  function enterSpace() {
    if (!fs || fs.stage !== 'pilot' || fs.entering) return;
    fs.entering = true; pilot.show(false);
    roam.flash(360).then(() => {
      if (!fs || fs.stage !== 'pilot') { roam.unflash(); return; }
      spaceLayer(ship); spaceLayer(iss);
      roam.enter();
      const iss0 = issSpacePosition(Date.now() / 1000).pos;   // come out of the atmosphere nose-on to the ISS, the nearest stop
      fs.space = spaceState(SPAWN, Math.atan2(iss0.x - SPAWN.x, SPAWN.z - iss0.z), SPAWN.pitch, Math.max(fs.manual.speed, 180));
      fs.stage = 'space'; fs.entering = false; fs.autoClimb = false; fs.t = 0;
      pilot.setWaypoints(spaceWaypoints()); pilot.show(true);
      const w = toWorld(fs.space); ship.position.set(w.x, w.y, w.z);
      const d = spaceDirection(fs.space.yaw, fs.space.pitch); dirS.set(d.x, d.y, d.z);
      camPos.copy(ship.position).addScaledVector(dirS, -60).addScaledVector(UP, 16); C.position.copy(camPos);
      look.copy(ship.position).addScaledVector(dirS, 40); C.lookAt(look);
      $('bcSpRet').textContent = 'Autopilot · return to BURN City';
      SP.spaceEntries = (SP.spaceEntries || 0) + 1;
      roam.unflash();
    });
  }
  function chase(dt, dir, back = 60) {
    dirS.lerp(dir, 1 - Math.exp(-dt * 4)).normalize();
    camPos.copy(ship.position).addScaledVector(dirS, -back).addScaledVector(UP, 15); C.position.copy(camPos);
    look.copy(ship.position).addScaledVector(dir, 40); C.lookAt(look); if (BC && BC.orbit) BC.orbit.target.copy(look);
  }
  function stepSpace(dt) {
    const t = Date.now() / 1000;
    frontier?.enter();
    const seated = !!(frontier?.docked||frontier?.drilling);
    if (frontierSeated !== seated) { frontierSeated = seated; pilot.show(!seated); }
    if (war) frontier.aimAt(pilot.waypoint);
    let input = pilot.read();
    if (war) input = war.controls(input, fs.space);
    if (gof) input = gof.controls(input);
    fs.space = advanceSpaceFlight(fs.space, dt, frontier?.controls(input, fs.space) || input, t);
    const f = fs.space, w = toWorld(f);
    ship.position.set(w.x, w.y, w.z);
    const d = spaceDirection(f.yaw, f.pitch); facingDir.set(d.x, d.y, d.z);
    faceAlong(ship, facingDir); ship.rotateZ(-f.roll);
    chase(dt, facingDir, 58 + 22 * streakAmount(f.speed));
    if (gof && gof.system !== gofSys) { gofSys = gof.system; pilot.setWaypoints(spaceWaypoints()); }
    const gp = gof?.navPoint(pilot.waypoint);
    const site = !gp && !gof?.away && war && frontier.sites.find(x => x.id === pilot.waypoint);
    const sel = BODIES.find(b => b.id === pilot.waypoint) || BODIES[0];
    const course = flightCourse(f, gp || site || markerPoint(sel, f, t));
    const near = spaceDestinations(f, t)[0];
    const cx = Math.abs(course.yaw) > .14 ? (course.yaw < 0 ? '←' : '→') : '', cy = Math.abs(course.pitch) > .14 ? (course.pitch < 0 ? '↓' : '↑') : '';
    pilot.update(`${cx}${cy || (cx ? '' : '●')}  ${formatRange(site || gp || gof?.away ? course.range : spaceDestinations(f, t).find(x => x.id === sel.id).distance)}`, false);
    frontier?.frame(dt, f);
    if (war && war.frame(dt, { flight: f, seated })?.respawn) respawnAtIss();
    gof?.frame(dt, f); mmo?.flight(dt, f, gof?.system || 'burn');
    if (gof?.away) { status(frontier?.flightLabel || 'CB1 · ' + (SP.gofSystemName?.() || 'deep space'), f.turning ? 'Edge of the system · turning back' : `${Math.round(f.speed)} m/s · ${SP.gofSystemName?.() || ''}`); return; }
    status(frontier?.flightLabel || 'CB1 · open space', f.turning ? 'Edge of the system · turning back' : `${Math.round(f.speed)} m/s · nearest ${near.id === 'earth' ? 'BURN City' : BODIES.find(b => b.id === near.id).name} ${formatRange(near.distance)}`);
  }
  const PLANET_SPACE = BODIES.find(b => b.id === 'memes-planet');
  function stepSpaceLand(dt) {
    const u = Math.min(1, fs.t / 4.5), p = approachPoint(fs.landFrom, PLANET_SPACE, PLANET_SPACE.radius, 70, u), w = toWorld(p);
    ship.position.set(w.x, w.y, w.z);
    const toward = tmp.set(PLANET_SPACE.x - p.x, PLANET_SPACE.y - p.y, PLANET_SPACE.z - p.z).normalize();
    faceAlong(ship, toward); chase(dt, toward, 70);
    status('Landing on the Meme Planet', `Surface range ${formatRange(Math.max(0, Math.hypot(PLANET_SPACE.x - p.x, PLANET_SPACE.y - p.y, PLANET_SPACE.z - p.z) - PLANET_SPACE.radius))}`);
    if (u >= 1) enterDestination(PLANET_DESTINATION);
  }
  function spaceAction(p) {
    if (!fs || !p) return;
    if (p.action === 'climb') { if (fs.stage === 'pilot') fs.autoClimb = true; return; }
    if (p.action === 'scan') { window.__bcNotify?.({ text: p.info || p.label, key: 'space-scan:' + p.id, kind: 'hint' }); return; }
    if (p.action === 'return') { startReturn(); return; }
    if (p.action === 'undock' && fs.stage === 'bst-docked' && roam?.active) {   // back out of the Burn Station dock, nose away from the hull
      const out = { x: fs.bstTo.x + (fs.bstTo.x - STATION_BODY.x) * .6, y: fs.bstTo.y + 20, z: fs.bstTo.z + (fs.bstTo.z - STATION_BODY.z) * .6 };
      fs.space = spaceState(out, Math.atan2(out.x - STATION_BODY.x, -(out.z - STATION_BODY.z)), 0, 0);
      fs.stage = 'space'; fs.t = 0; window.__flightRelease?.(); pilot.show(true); $('bcSpRet').textContent = 'Autopilot · return to BURN City';
      return;
    }
    if (p.action === 'undock' && fs.stage === 'docked' && roam?.active) {
      const back = tmp.copy(frame.pos).addScaledVector(frame.dir, -160), l = toLocal(back);
      fs.space = spaceState(l, Math.atan2(-frame.dir.x, frame.dir.z), 0, 0);
      fs.stage = 'space'; fs.t = 0; pilot.show(true); $('bcSpRet').textContent = 'Autopilot · return to BURN City';
      return;
    }
    if (fs.stage !== 'space') return;
    if (p.action?.startsWith('gof-')) { gof?.act(p, fs.space); return; }
    if (gof?.away) return;
    const now = nearestPrompt(fs.space, Date.now() / 1000);
    if (!now || now.id !== p.id) return;   // flew out of range since the prompt showed
    if (frontier?.docked || frontier?.drilling) return;
    if (p.action === 'dock') { frontier?.exit(); fs.stage = 'dock'; fs.f = beginFlight(); pilot.show(false); loadIss('near'); }
    else if (p.action === 'dock-station' && stationEnabled) { frontier?.exit(); fs.stage = 'bst-approach'; fs.t = 0; fs.bstV0 = null; fs.bstFrom = { ...fs.space }; fs.bstTo = stationDockPoint(fs.space); pilot.show(false); }
    else if (p.action === 'land' && planetEnabled) { frontier?.exit(); fs.stage = 'space-land'; fs.t = 0; fs.landFrom = { ...fs.space }; pilot.show(false); }
  }
  function wantedPrompt() {
    if (!fs || !roam) return null;
    if (fs.stage === 'pilot' && roamEnabled && !fs.autoClimb && !fs.entering)
      return { id: 'climb', action: 'climb', label: 'Fly to space ↑' };
    if (fs.stage === 'space') {
      if (frontier?.docked || frontier?.drilling) return null;
      const g = gof?.prompt(fs.space); if (g && !g.weak) return g;   // weak = a passing convoy at home: dock/land prompts win
      if (gof?.away || gof?.busy) return g || null;
      const p = nearestPrompt(fs.space, Date.now() / 1000);
      return p && !(p.action === 'land' && !planetEnabled) ? { ...p, sub: p.action === 'scan' ? '' : formatRange(p.distance) } : g || null;
    }
    if ((fs.stage === 'docked' || fs.stage === 'bst-docked') && roam.active) return { id: 'undock', action: 'undock', label: 'Undock · fly free' };
    return null;
  }

  // ---- inside the ISS (docked only): a compact "Enter ISS" chip in the notify lane, the interior lazy-loads on first entry
  const issTest = Q.get('isstest') === '1' || Q.get('debug') === '1';
  let issInside = null, issOpening = null, issChipKey = '', issChipAt = 0;
  const issChip = document.createElement('button'); issChip.type = 'button'; issChip.id = 'bcIssEnter'; issChip.hidden = true; issChip.textContent = 'Enter ISS';
  issChip.style.cssText = 'position:fixed;left:0;top:0;z-index:46;pointer-events:auto;min-height:40px;max-width:220px;border-radius:12px;border:1px solid #9fd8ff;background:#071c2ae8;color:#e6f6ff;font:700 14px/1.2 system-ui;padding:6px 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 0 16px #9fd8ff44;touch-action:manipulation';
  document.body.append(issChip);
  issChip.addEventListener('pointerdown', e => e.stopPropagation());
  issChip.addEventListener('click', e => { e.stopPropagation(); if (fs?.stage === 'bst-docked') enterStation(); else enterIss(); });
  function placeIssChip() {
    const vw = innerWidth, vh = innerHeight; issChip.style.visibility = 'hidden';
    let reserved = []; try { reserved = window.__bcNotify?.reserved?.() || []; } catch {}
    for (const el of document.querySelectorAll('#bcSpaceHud .top, #bcSpaceHud .bot > button, #bcSpPrompt, #bcNotifyLane > .toast')) {
      if (el.hidden) continue; const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2 && r.width * r.height < vw * vh * .4) reserved.push({ x: r.left, y: r.top, width: r.width, height: r.height });
    }
    const slot = pickLaneSlot(reserved, { vw, vh, widths: [Math.min(220, issChip.scrollWidth + 4 || 140), 140], aligns: ['center', 'left', 'right'], heightFor: () => 40, top: 8, bottom: vh - 8 });
    const s = slot || { x: Math.round((vw - 140) / 2), y: Math.round(vh * .62) + 56, w: 140 };
    issChip.style.transform = `translate(${s.x}px,${s.y}px)`; issChip.style.width = s.w + 'px'; issChip.style.visibility = ''; issChipAt = performance.now();
  }
  function updateIssChip() {
    const atStation = stationEnabled && fs?.stage === 'bst-docked' && fs.t > 1.2;
    const show = atStation || (issInteriorEnabled && fs?.stage === 'docked' && fs.t > 1.2);
    const key = show ? (atStation ? 'station' : 'enter') + (roam?.active ? ':space' : '') : '';
    if (key !== issChipKey) { issChipKey = key; issChip.hidden = !show; issChip.textContent = atStation ? 'Enter Burn Station' : 'Enter ISS'; if (show) placeIssChip(); }
    else if (show && performance.now() - issChipAt > 900) placeIssChip();
  }
  async function enterIss() {
    if (!issInteriorEnabled || fs?.stage !== 'docked' || issOpening) return false;
    fs.stage = 'iss-enter'; issChip.hidden = true; issChipKey = '';
    status('Opening the hatch', 'Equalising pressure…');
    issOpening = (async () => {
      if (!issInside) {
        const m = await import('./iss-interior.mjs');
        issInside = m.createIssInterior({ city: c, onExit: leaveIss, test: issTest });
      }
      await issInside.enter();
      if (fs?.stage === 'iss-enter') { fs.stage = 'iss-inside'; SP.issEntries = (SP.issEntries || 0) + 1; }
      else issInside.exit();
    })().catch(e => { SP.error = 'iss interior: ' + String(e && e.stack || e).slice(0, 240); console.warn('iss interior', e); if (fs?.stage === 'iss-enter') { fs.stage = 'docked'; fs.t = 0; } })
      .finally(() => { issOpening = null; });
    return issOpening;
  }
  function leaveIss() {
    if (!issInside?.active) return;
    issInside.exit();
    if (fs && fs.stage === 'iss-inside') { fs.stage = 'docked'; fs.t = 0; }
  }
  const insideIss = () => !!(fs && (fs.stage === 'iss-inside' || (fs.stage === 'iss-enter' && issInside?.active)));

  // ---- inside Burn Station (docked there): same chip, the decks lazy-load on first entry; crew open the Space War sheets
  let stationInside = null, stationOpening = null;
  const openFleet = tab => { if (!war?.fleet) return false; war.fleet.open(tab); return true; };
  async function enterStation() {
    if (!stationEnabled || fs?.stage !== 'bst-docked' || stationOpening) return false;
    fs.stage = 'bst-enter'; issChip.hidden = true; issChipKey = '';
    status('Docking clamps engaged', 'Opening the hangar…');
    stationOpening = (async () => {
      if (!stationInside) {
        const m = await import('./burn-station-interior.mjs');
        stationInside = m.createStationInterior({ city: c, onExit: leaveStation, openFleet, test: stationTest, mmo: () => mmo, gof: gofEnabled });
      }
      await stationInside.enter();
      if (fs?.stage === 'bst-enter') { fs.stage = 'bst-inside'; SP.stationEntries = (SP.stationEntries || 0) + 1; }
      else stationInside.exit();
    })().catch(e => { SP.error = 'burn station: ' + String(e && e.stack || e).slice(0, 240); console.warn('burn station', e); if (fs?.stage === 'bst-enter') { fs.stage = 'bst-docked'; fs.t = 0; } })
      .finally(() => { stationOpening = null; });
    return stationOpening;
  }
  function leaveStation() {
    if (!stationInside?.active) return;
    if (war?.fleet?.isOpen) war.fleet.close();
    stationInside.exit();
    if (fs && fs.stage === 'bst-inside') { fs.stage = 'bst-docked'; fs.t = 0; }
  }
  const insideStation = () => !!(fs && (fs.stage === 'bst-inside' || (fs.stage === 'bst-enter' && stationInside?.active)));
  const BST_STAGES = ['bst-approach', 'bst-docked', 'bst-enter', 'bst-inside'];

  function stepFlight(dt) {
    fs.t += dt; const prevPos = ship.position.clone();
    if (fs.stage === 'pilot-lift') {
      const u = Math.min(1, fs.t / PILOT_LIFT_S);
      ship.position.set(fs.start.x, THREE.MathUtils.lerp(fs.start.y, 325, u * u * (3 - 2 * u)), fs.start.z);
      camTo(camGoal.copy(ship.position).add(V(38, 12, 58)), ship.position, dt, 3);
      status('CB1 lifting off', 'Manual controls unlock after ascent');
      if (u >= 1) {
        const target = destinations[0] || frame.pos;
        const yaw = Math.atan2(target.x - ship.position.x, ship.position.z - target.z);
        fs.manual = flightState(ship.position, yaw);
        fs.stage = 'pilot';
        pilot.show(true);
        $('bcSpRet').textContent = 'Autopilot · return to BURN City';
      }
    } else if (fs.stage === 'pilot') {
      stepPilot(dt);
    } else if (fs.stage === 'space') {
      stepSpace(dt);
    } else if (fs.stage === 'space-land') {
      stepSpaceLand(dt);
    } else if (fs.stage === 'bst-approach') {   // assisted approach to the Burn Station dock (eased line, nose on the hub)
      // cubic Hermite from the ship's current velocity to a standstill at the dock (no speed jump when control is
      // taken over), nose turning from the flight heading onto the hub over the first third
      const u = Math.min(1, fs.t / STATION_DOCK.seconds), a = fs.bstFrom, b = fs.bstTo, T = STATION_DOCK.seconds;
      if (!fs.bstV0) { const d0 = spaceDirection(a.yaw, a.pitch), gap = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), sp = Math.min((a.speed || 0) * T, gap * 1.2); fs.bstV0 = { x: d0.x * sp, y: d0.y * sp, z: d0.z * sp }; fs.bstD0 = d0; }
      const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, V0 = fs.bstV0;
      const p = { x: h00 * a.x + h10 * V0.x + h01 * b.x, y: h00 * a.y + h10 * V0.y + h01 * b.y, z: h00 * a.z + h10 * V0.z + h01 * b.z }, w = toWorld(p);
      ship.position.set(w.x, w.y, w.z);
      const toward = tmp.set(STATION_BODY.x - p.x, STATION_BODY.y - p.y, STATION_BODY.z - p.z).normalize();
      const k = Math.min(1, u / .35), sk = k * k * (3 - 2 * k);
      toward.set(fs.bstD0.x + (toward.x - fs.bstD0.x) * sk, fs.bstD0.y + (toward.y - fs.bstD0.y) * sk, fs.bstD0.z + (toward.z - fs.bstD0.z) * sk).normalize();
      faceAlong(ship, toward); chase(dt, toward, 70);
      status('Docking at Burn Station', 'Fleet control has you · ' + formatRange(Math.max(0, Math.hypot(STATION_BODY.x - p.x, STATION_BODY.y - p.y, STATION_BODY.z - p.z) - STATION_BODY.radius)));
      if (u >= 1) { fs.stage = 'bst-docked'; fs.t = 0; war?.onDock?.(); $('bcSpRet').textContent = 'Undock · return to BURN City'; }
    } else if (fs.stage === 'bst-docked') {
      const cw = toWorld(STATION_BODY), a = fs.t * .07, O = STATION_DOCK.orbit;
      camTo(camGoal.set(cw.x + O * Math.cos(a), cw.y + STATION_DOCK.orbitUp, cw.z + O * Math.sin(a)), tmp2.set(cw.x, cw.y, cw.z), dt, 1.5);
      status('Docked at Burn Station', 'Fleet base · Hangar, Cantina, Command deck');
    } else if (fs.stage === 'planet-approach') {
      const p = planetApproachPoint(fs.start, fs.t / PLANET_TRAVEL_S);
      ship.position.set(p.x, p.y, p.z);
      const direction = tmp.subVectors(planetPos, ship.position).normalize();
      faceAlong(ship, direction);
      camTo(camGoal.copy(ship.position).addScaledVector(direction, -80).addScaledVector(UP, 22), planetPos, dt, 2.8);
      const range = Math.max(0, ship.position.distanceTo(planetPos) - PLANET.radius);
      status('CB1 · Circle of XRPL Memes', `Surface range ${Math.round(range)} m`);
      if (reachedDestination(ship.position, PLANET_DESTINATION)) enterDestination(PLANET_DESTINATION);
    } else if (fs.stage === 'ascent') {
      const u = Math.min(1, fs.t / ASCENT_S); const p = ascentPoint(padTop, fs.rdv, u); ship.position.set(p.x, p.y + shipBottom * SHIP_SCALE * (1 - u), p.z);
      const vel = tmp.subVectors(ship.position, prevPos); if (vel.lengthSq() > 1e-6) faceAlong(ship, vel.clone().normalize());
      if (u < .18) camTo(camGoal.set(padTop.x + 46, padTop.y + 14 + u * 90, padTop.z + 46), ship.position, dt, 3);
      else { const back = vel.lengthSq() > 1e-6 ? vel.clone().normalize() : frame.dir; camTo(camGoal.copy(ship.position).addScaledVector(back, -38).addScaledVector(UP, 10), ship.position, dt, 2.5); }
      status('CB1 ascending', `Altitude ${Math.round(ship.position.y - padTop.y)} m · ISS rendezvous ahead`);
      if (u >= 1) { fs.stage = 'dock'; fs.f = beginFlight(); }
    } else if (fs.stage === 'dock') {
      fs.f = advanceFlight(fs.f, dt, { x: Number(on('right')) - Number(on('left')), y: Number(on('up')) - Number(on('down')), approach: on('approach') });
      const f = fs.f; approachPos(f, ship.position); faceAlong(ship, tmp.copy(frame.dir).negate());
      camTo(camGoal.copy(ship.position).addScaledVector(frame.dir, 34).addScaledVector(frame.up, 9), dockPort().clone(), dt, 3);
      const app = f.phase === 'approach';
      showDockingControls(app);
      if (app) {
        target.style.setProperty('--dot-x', `${50 + f.x * targetTravel}%`);
        target.style.setProperty('--dot-y', `${50 - f.y * targetTravel}%`);
        target.classList.toggle('aligned', Math.hypot(f.x, f.y) <= DOCKING_TOLERANCE);
      }
      const help = c.MOBILE ? 'Use the arrows to steer' : dockActions.slice(0,4).map(a=>keyNames(a).split(' / ')[0]).join(' · ')+' to steer · '+keyNames('approach')+' to approach';
      status(f.phase === 'launch' ? 'Matching orbit with the ISS' : dockingStatus(f),
        app ? `Range ${Math.round(f.distance)} m · ${help}` : '');
      if (f.phase === 'docked') { fs.stage = 'docked'; fs.t = 0; $('bcSpRet').textContent = 'Undock · return to BURN City'; }
    } else if (fs.stage === 'docked') {
      approachPos(fs.f, ship.position); const a = fs.t * .12;
      camTo(camGoal.copy(frame.pos).addScaledVector(frame.dir, 95 * Math.cos(a)).addScaledVector(frame.right, 95 * Math.sin(a)).addScaledVector(frame.up, 34), frame.pos, dt, 1.5);
      status('Docked at the ISS', 'BURN City below · Return when ready');
    } else if (fs.stage === 'return') {
      const u = Math.min(1, fs.t / RETURN_S), p = ascentPoint(padTop, fs.from3, 1 - u);
      ship.position.set(p.x, p.y + shipBottom * SHIP_SCALE * u, p.z);
      const vel = tmp.subVectors(ship.position, prevPos); if (vel.lengthSq() > 1e-6 && u < .97) faceAlong(ship, vel.clone().normalize());
      if (u > .8) { const k = (u - .8) / .2; ship.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)), k); }
      if (u < .85) camTo(camGoal.copy(ship.position).addScaledVector(vel.lengthSq() > 1e-6 ? vel.clone().normalize() : UP, -40).addScaledVector(UP, 14), ship.position, dt, 2.5);
      else camTo(camGoal.set(padTop.x + 46, padTop.y + 20, padTop.z + 46), ship.position, dt, 2);
      status('Returning to BURN City', `Altitude ${Math.round(ship.position.y - padTop.y)} m`);
      if (u >= 1) finish();
    }
  }

  let lodTimer = 0, lastFrameTime = 0; const sunTint = new THREE.Color();
  (window.__preRender = window.__preRender || []).push((dt, time) => {
    // Scripted travel uses elapsed time so low render rates do not stretch the sequence.
    const travelDelta = Math.min(.25, Math.max(dt, time - lastFrameTime));
    lastFrameTime = time;
    try {
      if (window.__burnTowerOpen) return;
      if (!fs || ['pilot', 'pilot-lift', 'space', 'space-land', ...BST_STAGES].includes(fs.stage)) setFrame(issNow(Date.now() / 1000));
      iss.position.copy(frame.pos); iss.lookAt(tmp.copy(frame.pos).add(frame.dir));
      const up = !!roam?.active;   // in open space the ISS is always sunlit
      const sunY = up ? .5 : c.U ? c.U.sunD.value.y : .5, st = issSunTint(sunY), day = up ? .9 : c.U ? c.U.day.value : .5, storm = up ? 0 : c.U ? c.U.storm.value : 0;
      sunTint.setRGB(st.r, st.g, st.b);
      const di = C.position.distanceTo(frame.pos), lvl = issLevel(di);
      const have = lvl === 'near' ? (issViews.near || issViews.lod) : lvl === 'lod' ? (issViews.lod || issViews.far) : issViews.far;
      for (const k in issViews) if (issViews[k]) issViews[k].visible = issViews[k] === have;
      // far ISS drawn up to ~3.6x larger with distance (continuous, so no pop at the 420 m LOD switch) so it reads from the street
      const boost = 1 + 2.6 * Math.max(0, Math.min(1, (di - 420) / 600)), tNow = performance.now() / 1000;
      if (issViews.far) { issViews.far.scale.setScalar(boost); const fc = issViews.far.material.color.copy(sunTint).multiplyScalar(day > .5 ? .8 : 1); if (day < .5) { fc.r = Math.max(fc.r, .5); fc.g = Math.max(fc.g, .48); fc.b = Math.max(fc.b, .44); } }   // night: catches the last sunlight / city glow, never a black hole
      if (have && have !== issViews.far) for (const m of issLit) m.emissive.copy(sunTint).multiplyScalar(.5);   // sunlit panels, matching the sky's sun
      SP.levels.iss = have ? Object.keys(issViews).find(k => issViews[k] === have) : 'glint';
      // sunlit glint: steady glow plus a slow flare as the panels catch the sun; nav lights strobe red/white
      const flare = .75 + .25 * Math.max(0, Math.sin(tNow * .9)) ** 6;
      glint.visible = di > 260; glint.material.opacity = Math.min(1, Math.max(have ? 0 : .75, st.glint * (1 - day * .4)) * flare) * (1 - storm * .9);
      glint.scale.setScalar(.026 * (.9 + .35 * flare));
      const span = issHalf * ISS_SCALE * (have === issViews.far ? boost : 1) * .95, navA = (1 - day * .35) * (1 - storm * .8);
      nav[0].position.set(span, 0, 0); nav[1].position.set(-span, 0, 0);
      nav[0].visible = tNow % 1.6 < .2; nav[1].visible = (tNow + .7) % 2.2 < .1; nav[0].material.opacity = nav[1].material.opacity = navA;
      // CB1 + pad lighting: night factor from the City's day uniform
      const nf = 1 - Math.max(0, Math.min(1, (day - .15) / .5)), nearPad = C.position.distanceTo(padTop) < 1600;
      padFx.visible = nearPad; FILL.value = .3 + .35 * nf;
      beamMat.opacity = .16 * nf; beamMesh.visible = nf > .03; poolMat.opacity = .15 + .3 * nf;
      engine.material.opacity = fs ? 1 : .35 + .5 * nf; engine.scale.setScalar(roam?.active ? (fs?.stage === 'space' ? 5 + 7 * streakAmount(fs.space.speed) : 5) : fs && fs.stage !== 'docked' ? 16 : 7);
      beacon.material.opacity = (tNow % 1.2 < .15) ? 1 : .08;
      if (fs) stepFlight(['pilot', 'dock', 'space'].includes(fs.stage) ? dt : travelDelta);
      if (fs?.stage !== 'space') { gof?.hide(); if (!insideStation()) mmo?.idle(); }
      if (roam) {
        if (roam.active && !fs) { frontier?.exit(); frontierSeated = false; roam.exit(); }
        if (war && fs?.stage !== 'space') war.frame(dt, { flight: null, dockedIss: (fs?.stage === 'docked' || ['bst-docked', 'bst-enter', 'bst-inside'].includes(fs?.stage)) && roam.active });
        roam.setPrompt(insideStation() ? null : wantedPrompt());
        if (!insideIss() && !insideStation() && !frontier?.walkingPort) roam.frame(dt, { shipWorld: ship.position, speed: fs?.stage === 'space' ? fs.space.speed : 0, selected: pilot.waypoint, t: Date.now() / 1000 });
        if (station && roam.active && !insideStation()) station.frame(dt, C.position);
      }
      updateIssChip();
      // the Space War sheets are shared: name them after the dock you are at
      if (war?.fleet?.isOpen) { const h = document.getElementById('bcSwTitle'), want = BST_STAGES.includes(fs?.stage) ? 'Burn Station Fleet' : 'ISS Hangar'; if (h && h.textContent !== want) h.textContent = want; }
      if ((lodTimer -= dt) <= 0) {
        lodTimer = .4; const ds = C.position.distanceTo(ship.position), sl = shipLevel(ds, !!fs);
        wantShip(sl); if (sl === 'none' && !fs) wantShip('none');
        if (lvl === 'lod') loadIss('lod'); if (lvl === 'near' || (fs && ['ascent', 'dock', 'docked'].includes(fs.stage))) loadIss('near');
        SP._ship = sl;
      }
      showShip(fs?.stage === 'space' && frontier?.customHull ? 'none' : SP._ship || 'none');
    } catch (e) { if (!SP.error) { SP.error = String(e && e.stack || e).slice(0, 300); console.warn('city space', e); } }
  });
  (window.__interactors = window.__interactors || []).push(p => {
    const d = Math.hypot(p.x - PAD.x, p.z - PAD.z) - PAD.r; if (d > 6 || fs) return null;
    return { d: Math.max(0, d), label: 'Board CB1 · free flight', act: () => SP.launch({ destination: 'free-flight' }) };
  });
  SP.state = () => ({ stage: fs ? fs.stage : 'parked', flight: fs && fs.f ? { ...fs.f } : null, manual: fs?.manual ? { ...fs.manual } : null, iss: frame.pos.toArray().map(Math.round), levels: { ...SP.levels }, ship: ship.position.toArray().map(Math.round), loads: [...SP.loads], error: SP.error });
  SP.pad = padTop; SP.issPos = () => frame.pos.clone(); SP.ready = true;
  // black-hole dive (blackhole-dive.mjs): flying CB1 through an event horizon parks the ship back on its pad (City-sky pilot only)
  SP.pilotPos = () => (fs?.stage === 'pilot' ? ship.position : null);
  SP.abort = () => { if (fs?.stage !== 'pilot') return false; finish(); return true; };
  // Test hooks (gated): ?spacetest=1 or ?debug=1
  if (Q.get('isstest') === '1' || Q.get('debug') === '1') SP.iss = {
    enter: () => enterIss(), leave: () => leaveIss(), chip: () => ({ hidden: issChip.hidden, text: issChip.textContent, transform: issChip.style.transform }),
    state: () => ({ stage: fs ? fs.stage : 'parked', inside: issInside ? issInside.state() : null, entries: SP.issEntries || 0, error: SP.error }),
    tp: (...a) => issInside?.tp?.(...a), look: (...a) => issInside?.look?.(...a), act: () => issInside?.act?.()
  };
  if (stationTest) SP.station = {
    enter: () => enterStation(), leave: () => leaveStation(), chip: () => ({ hidden: issChip.hidden, text: issChip.textContent, transform: issChip.style.transform }),
    state: () => ({ stage: fs ? fs.stage : 'parked', exterior: station?.stats?.() || null, inside: stationInside ? stationInside.state() : null, entries: SP.stationEntries || 0, error: SP.error, stationError: SP.stationError }),
    tp: (...a) => stationInside?.tp?.(...a), look: (...a) => stationInside?.look?.(...a), act: p => stationInside?.act?.(p), ride: d => stationInside?.ride?.(d), talk: id => stationInside?.talk?.(id),
    crewAt: id => stationInside?.crewAt?.(id)
  };
  if (Q.get('spacetest') === '1' || Q.get('debug') === '1') SP.roam = {
    load: () => wantRoam(),
    toSpace() { if (fs?.stage !== 'pilot') return false; fs.manual = { ...fs.manual, y: ENTRY_ALTITUDE + 1 }; return true; },
    tp(id, gap = 120) {
      if (fs?.stage !== 'space') return false;
      const t = Date.now() / 1000, b = BODIES.find(x => x.id === id); if (!b) return false;
      const c0 = b.marker || (b.id === 'iss' ? issSpacePosition(t).pos : { x: b.x, y: b.y, z: b.z });
      const r = b.marker ? 0 : b.kind === 'belt' ? 0 : b.radius;
      const from = b.kind === 'belt' ? { x: b.x + b.radius, y: b.y + b.width / 2 + gap, z: b.z } : { x: c0.x, y: c0.y + (b.marker ? gap : 0), z: c0.z + (b.marker ? 0 : r + gap) };
      const v = { x: c0.x - from.x, y: c0.y - from.y, z: c0.z - from.z };
      fs.space = spaceState(from, Math.atan2(v.x, -v.z), b.marker || b.kind === 'belt' ? -.3 : 0, 0);
      return true;
    },
    look(yaw, pitch = 0) { if (fs?.stage !== 'space' || !fs.space) return false; fs.space = spaceState(fs.space, yaw, pitch, 0); return true; },   // test: aim the camera (sky seam checks)
    prompt: () => wantedPrompt(),
    act() { const p = wantedPrompt(); if (p) spaceAction(p); return p; },
    state: () => ({ stage: fs ? fs.stage : 'parked', active: !!roam?.active, ready: roamReady, local: fs?.space ? { x: Math.round(fs.space.x), y: Math.round(fs.space.y), z: Math.round(fs.space.z), speed: Math.round(fs.space.speed), yaw: +fs.space.yaw.toFixed(3), pitch: +fs.space.pitch.toFixed(3) } : null,
      prompt: wantedPrompt(), stats: roam?.stats(), entries: SP.spaceEntries || 0, error: SP.error })
  };
  if (issLink || Q.get('spacePreview') === '1') setTimeout(() => SP.launch({ from: 'link' }), 2500);
}

if (Q.get('space') !== '0') (function wait(n = 0) {
  const c = window.__city;
  if (c && c.S && c.C && window.__BC && window.__setBurnMode) { try { init(); } catch (e) { SP.error = String(e); console.warn('city space disabled', e); } }
  else if (n < 240) setTimeout(() => wait(n + 1), 500);
})();

import { airportInterception, airportInterceptionFrame, LAUNCH_WARNING_SECONDS } from './cinder-airport-intercept.mjs';
import { airportHull, readFrontierSave, markFlown, closeToShip } from './space-last-ship.mjs';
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
import { planetSkyPolicy, planetLaunchRoute } from './planet-sky-policy.mjs';
import { pickLaneSlot } from './notify-lane.mjs';
import { flightRadioKey, placePromptSlot } from './space-prompt-place.mjs';
import { createFlightRadio } from './city-space-radio.mjs';
import { advanceSpaceFlight, approachPoint, BODIES, BURN_CITY_BEACON, destinations as spaceDestinations, ENTRY_ALTITUDE, formatRange, issSpacePosition, markerPoint,
  nearbySpacePrompts, SPAWN, spaceDirection, spaceState, streakAmount, toLocal, toWorld, headingTo } from './space-roam-core.mjs';
import { SHIP_MODELS_ON, HULL_MODEL, loadShipModels, noseQuat } from '../space/space-ship-models.mjs';
import { FLEET_PADS, issBerth, stationPort, holdPoint, PORTS as FLEET_PORTS } from './space-fleet-core.mjs';
import { loadLandingBodies, departureFrom, departureBody } from './universe-flight.mjs';
import { STATION_BODY, DOCK as STATION_DOCK, dockPoint as stationDockPoint } from './burn-station-core.mjs';

import { consumeOrbitReturn, orbitStorage } from '../space/orbit-return.mjs';
import { SPACE_FX_ON, engineGlowScale } from '../space/space-fx.mjs';
const Q = new URLSearchParams(location.search);
const planetEnabled = Q.get('memes') !== '0';
const PLANET_SKY = planetSkyPolicy(location.search);   // planets only from space; ?planetsky=1 = old City-sky globe (planet-sky-policy.mjs)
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
// Space Fleet (space-fleet.mjs): extra airport pads, shared ship visibility, docking ports + queue, GoF-style glides. ?fleet=0 = off.
const fleetEnabled = Q.get('fleet') !== '0', fleetTest = Q.get('fleettest') === '1' || Q.get('debug') === '1';
const GLIDE_S = 2.6, UNDOCK_S = 2.2, UNDOCK_SPEED = 140, HOLD_IN_S = 3;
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
const PILOT_LIFT_S = fleetEnabled ? 2.8 : 3.5;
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
#bcSpaceHud #bcSpRadio{position:absolute;inset-inline:0;bottom:calc(env(safe-area-inset-bottom) + 138px);width:min(440px,86vw);margin:auto;padding:8px 12px;text-align:center;line-height:1.3;background:#04121df2;border:1px solid #43eaff65;border-radius:8px;color:#e7fbff}
body.bc-space:not(.bc-bst):not(.bc-iss):not(.bc-cap-in):has(#bcSpaceHud.on #bcSpRadio[data-cue="docked"]:not([hidden])) #bcMenuGear{transition-property:opacity!important}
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
#bcSpaceHud .pilot-power{right:max(12px,env(safe-area-inset-right));width:min(170px,45vw)}
#bcSpaceHud .pilot-power input{width:100%;min-height:34px;pointer-events:auto;accent-color:#43eaff}
#bcSpaceHud .pilot-power input{min-width:0;margin:0}
#bcSpaceHud .pilot-power div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
#bcSpaceHud .pilot-power div button{min-width:0;min-height:44px;padding:8px 2px;font-size:13px}@media (max-width:360px){#bcSpaceHud .pilot-power div button{font-size:12px}}
#bcSpaceHud #bcSpStick{display:grid;place-items:center;padding:0;width:clamp(84px,19vw,118px);height:clamp(84px,19vw,118px);border-radius:50%;touch-action:none;pointer-events:auto;user-select:none;background:#082433bd;border:1px solid #43eaff}
#bcSpaceHud #bcSpStick i{width:43%;height:43%;border-radius:50%;background:#65dfff88;border:1px solid #a2f0ff;transform:translate(calc(var(--sx,0%) * 2),calc(var(--sy,0%) * 2));pointer-events:none}
#bcSpaceHud .pilot label,#bcSpaceHud .pilot-steer>span{background:#04121ddd;border-radius:6px;padding:3px 7px}
#bcSpaceHud [hidden]{display:none!important}#bcSpaceHud .ret{border-color:#ffffff55;background:#0d1620e6}`;
  document.head.append(s);
  const h = document.createElement('div'); h.id = 'bcSpaceHud'; h.setAttribute('role', 'region'); h.setAttribute('aria-label', 'CB1 flight');
  h.innerHTML = `<div class="top"><b id="bcSpStatus" role="status">Ready</b><small id="bcSpRange"></small></div><div class="target" id="bcSpTarget" aria-hidden="true" hidden><i class="dot"></i></div><div class="bot"><div class="pad" id="bcSpPad" hidden>
<button type="button" data-c="up" aria-label="Align up">↑</button><button type="button" data-c="left" aria-label="Align left">←</button><button type="button" data-c="down" aria-label="Align down">↓</button><button type="button" data-c="right" aria-label="Align right">→</button></div>
<button type="button" data-c="approach" id="bcSpGo" hidden>Hold to approach</button><button type="button" class="ret" id="bcSpRet">Return to BURN City</button></div>
<div id="bcSpRadio" data-gm-avoid role="status" aria-live="polite" aria-atomic="true" hidden></div>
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
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const radio = Q.get('flightradio') === '0' ? { speak() {}, clear() {}, mute() {} } : createFlightRadio({ caption: $('bcSpRadio'), soundOn: c.soundOn, readAudio: Q.get('flightaudio') === '0' ? undefined : c.audio });   // ?flightradio=0 kill switch
  $('audio')?.addEventListener('click', () => { if (!c.soundOn()) radio.mute(); });
  addEventListener('pagehide', radio.clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) radio.mute(); });
  // Register before flight steering so the arrows navigate the chooser only while it is open.
  addEventListener('keydown', e => {
    // Space intentionally pauses city simulation, so __cityPaused is not an input blocker here.
    if (!fs || window.__burnTowerOpen || window.__estatesIslandLive?.active || e.defaultPrevented || document.querySelector('dialog[open]') ||
        document.body.classList.contains('gm-open') || document.body.classList.contains('bc-cap-in') || !roam?.actionKey(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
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
  // fleet pads: my CB1 parks on the pad it last flew from (pad 0 = the original pad)
  let fleet = null, myPad = 0; const padTops = FLEET_PADS.map(p => p.i ? V(p.x, (c.groundAt ? c.groundAt(p.x, p.z, 0) : 0) + .5, p.z) : padTop);
  const myTop = () => padTops[myPad] || padTop;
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

  // warm a freshly loaded model's programs off the critical path (compile links only visible objects: show it for the call)
  async function warm(obj) {
    const Rr = c.R; if (!fleetEnabled || !Rr || !c.comp) return; const was = obj.visible; obj.visible = true; const rt = Rr.getRenderTarget();
    try { Rr.setRenderTarget(c.comp.readBuffer); const pr = Rr.compileAsync ? Rr.compileAsync(obj, C, S) : Rr.compile(obj, C, S); Rr.setRenderTarget(rt); obj.visible = was; await pr; } catch { Rr.setRenderTarget(rt); obj.visible = was; }
  }
  // ---- last-used hull: the Orbital Frontier save (burn-city.orbital-frontier.v1, carried across devices by #848's
  // progress sync; GoF purchases are mirrored into it) says which hull you last flew. Airport launches fly it too (space
  // already did). Missing / unknown / not owned in that save → CB1. ?lastship=0 = always CB1 in the City sky.
  const savedHullEnabled = fleetEnabled && SHIP_MODELS_ON && Q.get('lastship') !== '0';
  let hullMesh = null, hullId = 'cb1', hullReady = true, hullLoad, hullRequest = 0, retryAt = 0, hullNear = false;
  function desiredHull() {
    return savedHullEnabled ? airportHull(readFrontierSave(localStorage)) : 'cb1';
  }
  const hullName = id => id === 'cb1' ? 'CB1' : id[0].toUpperCase() + id.slice(1);
  function dropHull() {
    hullRequest++;
    if (hullMesh) ship.remove(hullMesh);
    hullMesh = null; hullId = 'cb1'; hullReady = true; hullLoad = null; retryAt = 0;
    // Geometry/material are shared with the Space fleet. Only remove our instance.
  }
  function prepHull(id) {
    if (id !== hullId) { dropHull(); hullId = id; }
    if (id === 'cb1' || hullLoad || hullMesh || performance.now() < retryAt) return;
    hullReady = false; const request = ++hullRequest;
    hullLoad = (async () => {
      try {
        const { models } = await loadShipModels({ lo: !!(c.MOBILE || c.TIER === 'low') });
        if (request !== hullRequest) return;
        const m = models.get(HULL_MODEL[id]); if (!m) throw Error('Unknown saved model');
        hullMesh = new THREE.Mesh(m.geometry, m.material); hullMesh.userData.id = id; hullMesh.name = 'last_hull'; hullMesh.visible = false;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        hullMesh.position.y = -m.geometry.boundingBox.min.y - shipBottom * SHIP_SCALE;
        const nq = noseQuat(HULL_MODEL[id]); if (nq) hullMesh.quaternion.copy(nq);
        ship.add(hullMesh); spaceLayer(hullMesh);
        await warm(hullMesh);
      } catch { if (request === hullRequest) retryAt = performance.now() + 10000; }
      finally { if (request === hullRequest) { hullReady = true; hullLoad = null; } }
    })();
  }
  function syncHull() {
    const on = !!(hullMesh && hullReady && hullMesh.userData.id === hullId &&
      (fs ? HULL_STAGES.includes(fs.stage) : hullNear));
    if (hullMesh) {
      hullMesh.visible = on;
      hullMesh.position.y = -hullMesh.geometry.boundingBox.min.y - shipBottom * SHIP_SCALE;
    }
    return on;
  }
  const HULL_STAGES = ['airport-intercept', 'preflight', 'pilot-lift', 'pilot', 'ascent', 'return', 'dock', 'docked', 'dock-req', 'hold', 'glide', 'launch-out', 'bst-approach', 'bst-docked', 'bst-enter', 'bst-inside', 'iss-enter', 'iss-inside', 'space-land'];
  const DOCK_PRESENCE = ['dock-req', 'hold', 'glide', 'docked', 'bst-approach', 'bst-docked', 'launch-out'];
  // ---- CB1
  const ship = new THREE.Group(); ship.name = 'cb1_ship'; S.add(ship);
  const shipViews = { lod: null, near: null }, shipWarm = {}; let shipLoading = null, shipBottom = .19;
  const parkPos = () => { const t = myTop(); return V(t.x, t.y + shipBottom * SHIP_SCALE, t.z); };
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
      shipBottom = -b.min.y / SHIP_SCALE; engine.position.set(0, (b.min.y + b.max.y) / 2, b.max.z * .97); beacon.position.set(0, b.max.y + .4, 0); engine.visible = beacon.visible = true; shipViews[level] = m; ship.add(m); spaceLayer(ship); warm(m).then(() => { shipWarm[level] = true; }); if (!fs) ship.position.copy(parkPos());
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
  const issViews = { far: null, lod: null, near: null }, issWarm = {}; let issLoading = null, dockZ = 2.9; const issLit = new Set();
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
      iss.add(m); spaceLayer(iss); warm(m).then(() => { issWarm[level] = true; });
    }).catch(e => { SP.error = 'iss: ' + e; }).finally(() => { issLoading = null; });
  }
  // the ISS is always in the sky, so its cheap LOD loads once the City has settled (idle), not at boot
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1));
  setTimeout(() => idle(() => loadIss('far'), { timeout: 5000 }), issLink || Q.get('spacePreview') === '1' ? 0 : 6000);

  // The city keeps only a low-poly, untextured distant globe. The destination has its own document and renderer.
  const planetPos = V(PLANET.x, PLANET.y, PLANET.z);
  const destinations = PLANET_SKY.citySky ? [PLANET_DESTINATION] : [];
  const cityWaypoints = [...destinations, { id: 'iss', label: 'ISS' }, { id: 'city', label: 'BURN City' }];
  pilot.setWaypoints(cityWaypoints);
  if (PLANET_SKY.citySky) {
    const globe = buildMemesGlobe(PLANET.radius, true);
    globe.name = 'memes_planet_city_globe'; globe.userData.planet = true;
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
  let resumeSector = null;
  SP.launch = function launch(opts = {}) {
    const departure = !opts.departCity&&opts.destination==='free-flight'&&departureBody(bodies, window.__planetCity) || opts.departCity && window.__universePreview?.state?.id === opts.departCity && departureBody(bodies, opts.departCity);
    const route = planetLaunchRoute(PLANET_SKY, opts.destination);
    if (route === 'refuse') return false;
    const viaSpace = route === 'space';   // City → Meme Planet: climb CB1 into open space; the planet is the first space waypoint
    const planetFlight = route === 'direct';
    const manual = opts.destination === 'free-flight' || viaSpace;
    const orbital = manual && resumeSector;
    if (fs || !SP.ready || blocked() || window.__universeRailActive?.() || (opts.departCity && (!manual || !departure)) || (planetFlight && !planetEnabled)) return false;
    // Dismount before the accepted flight captures player/camera state.
    if (window.__skate?.active) window.__skate.toggle(false);
    if (fleetEnabled && Number.isInteger(opts.pad) && padTops[opts.pad]) { myPad = opts.pad; ship.position.copy(parkPos()); ship.rotation.set(0, -Math.PI / 2, 0); }
    const airportIntercept = airportInterception({ city: window.__cityScene,
      wanted: window.__cityWanted?.citywide && window.__cityWanted.active });
    const mode = window.__burnMode ? window.__burnMode() : 'orbit';
    fs = { airportIntercept, stage: airportIntercept ? 'airport-intercept' : orbital ? 'orbit-resume' : manual ? (fleetEnabled ? 'preflight' : 'pilot-lift') : planetFlight ? 'planet-approach' : 'ascent', t: 0, prevMode: mode,
      resumeSector: orbital, camFrom: C.position.clone(), start: ship.position.clone(), departure, autoClimb: !!departure || viaSpace, aim: viaSpace ? 'memes-planet' : null, takeoffHull: desiredHull() };
    if (airportIntercept) fs.interceptOrigin = c.P?.pos?.clone();
    prepHull(fs.takeoffHull);
    if (orbital && !airportIntercept) resumeSector = null;
    if (departure) window.__universePreview?.close();
    const info = document.getElementById('info');
    document.activeElement?.blur?.();
    if (info) info.style.display = 'none';
    window.__setBurnMode && window.__setBurnMode('orbit'); if (BC && BC.orbit) BC.orbit.enabled = false;
    if (manual && !airportIntercept) { pilot.setWaypoints(cityWaypoints); pilot.reset(); wantRoam(); }
    if (!airportIntercept && !planetFlight && !manual) {
      setFrame(issOrbit(Date.now() / 1000));
      fs.rdv = approachPos(beginFlight(), V());
      loadIss('near');
    }
    camPos.copy(C.position); look.copy(myTop()); wantShip('near');
    hud.classList.add('on'); showDockingControls(false); $('bcSpRet').textContent = 'Abort · return to BURN City';
    return true;
  };
  SP.isInfamousIntercept = () => !!fs && (fs.stage === 'airport-intercept' ||
    (fs.stage === 'return' && fs.airportIntercept));
  function leaveSpace() {
    if (!roam?.active) return;
    frontier?.exit(); frontierInFlight = false; frontierSeated = false; roam.exit(); pilot.setWaypoints(cityWaypoints);
    // hand back to the City high over the airport, then the usual return glide lands on the pad
    ship.position.set(PAD.x + 320, ENTRY_ALTITUDE - 60, PAD.z + 320);
    camPos.copy(ship.position).add(V(0, 24, 90)); C.position.copy(camPos); look.copy(ship.position); C.lookAt(look);
    setFrame(issOrbit(Date.now() / 1000));
  }
  function startReturn() { if (!fs || fs.stage === 'return') return; if (fs.intercepted) engine.material.color.setHex(0x7fe6ff); radio.clear(); fleet?.release(); if (gof?.away) { gof.applySystem('burn'); import('../space/gof-net.mjs').then(n => n.op({ op: 'jump', to: 'burn' })); } leaveSpace(); fs.stage = 'return'; fs.t = 0; fs.from3 = ship.position.clone(); pilot.show(false); showDockingControls(false); $('bcSpRet').hidden = true; }
  addEventListener('pageshow', event => {
    if (event.persisted && fs?.stage === 'destination-arrived') startReturn();
  });
  function finish() {
    radio.clear(); leaveSpace(); roam?.setPrompt(null); pilot.setWaypoints(cityWaypoints);
    const prev = fs.prevMode, interceptOrigin = fs.interceptOrigin; fs = null; frontierInFlight = false; hud.classList.remove('on'); $('bcSpRet').hidden = false;
    ship.position.copy(parkPos()); ship.rotation.set(0, -Math.PI / 2, 0);
    fleet?.release(); const pt = myTop();
    if (interceptOrigin && c.P?.pos) {
      window.__starlineCarry = null;
      c.P.pos.copy(interceptOrigin);
      c.P.vel?.set(0,0,0);
      window.__setBurnMode?.('explore');
      return;
    }
    const starlineCarry = window.__starlineCarry;
    if (starlineCarry && window.__starlineArrive) {
      window.__starlineCarry = null;
      window.__starlineArrive(starlineCarry, { x: pt.x, z: pt.z + PAD.r + 5, y: c.groundAt ? c.groundAt(pt.x, pt.z + PAD.r + 5, 0) : padY });
      return;
    }
    if (prev === 'explore' && c.P && c.P.pos) { c.P.pos.set(pt.x, c.groundAt ? c.groundAt(pt.x, pt.z + PAD.r + 5, 0) : padY, pt.z + PAD.r + 5); c.P.vel && c.P.vel.set(0, 0, 0); window.__setBurnMode('explore'); }
    else { window.__setBurnMode && window.__setBurnMode('orbit'); if (BC && BC.orbit) { BC.orbit.enabled = true; BC.orbit.target.copy(pt); C.position.set(pt.x + 70, pt.y + 45, pt.z + 70); C.lookAt(pt); } }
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
    const target = entry || (pilot.waypoint === 'iss' ? frame.pos : myTop());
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
  let frontierInFlight = false;
  let roam = null, roamLoading = null, roamReady = false, frontier = null, frontierSeated = false, war = null, station = null, gof = null, gofSys = 'burn', mmo = null;
  // with Space War the flight waypoint list also carries the Orbital Frontier sites (one nav list instead of two)
  let bodies = BODIES, landingWaypoints = [];
  const spaceWaypoints = () => gof?.away ? gof.waypoints() : [...spaceWaypointsHome(), ...landingWaypoints, ...(gof ? gof.waypoints() : [])];
  const spaceWaypointsHome = () => war && frontier ? [SPACE_WAYPOINTS.find(w => w.id === 'iss'), ...frontier.sites.map(x => ({ id: x.id, label: x.name + (x.kind === 'hostile' ? ' ⚔' : '') })),
    ...SPACE_WAYPOINTS.filter(w => w.id !== 'iss')] : SPACE_WAYPOINTS;
  function respawnAtIss() {
    const o = issSpacePosition(Date.now() / 1000), at = { x: o.pos.x - o.dir.x * 220, y: o.pos.y + 30, z: o.pos.z - o.dir.z * 220 };
    fs.space = spaceState(at, Math.atan2(o.pos.x - at.x, at.z - o.pos.z), 0, 0);
  }
  function wantRoam() {
    if (!roamEnabled || roamLoading) return roamLoading;
    roamLoading = Promise.all([import('./space-roam.mjs'), loadLandingBodies()]).then(([m, landable]) => {
      bodies = [...BODIES, ...landable];
      landingWaypoints = landable.map(b=>({id:b.id,label:b.name}));
      roam = m.createSpaceRoam({ city: c, onAction: spaceAction, bodies });
      if (stationEnabled) import('./station-events.mjs').then(m => { SP.stationEvents = m.startStationEvents(); }).catch(e => { SP.stationEventsError = String(e?.message || e); });
      if (stationEnabled) import('./burn-station.mjs').then(bs => { station = bs.createBurnStation({ city: c, root: roam.root, layer: SPACE_LAYER }); SP.burnStation = station; })
        .catch(e => { SP.stationError = String(e?.message || e); console.warn('burn station', e); });
      if (frontierEnabled) import('../space/pilot-game.mjs').then(game => {
        frontier = game.createPilotGame({ root: roam.root, scene: S, camera: C, layer: SPACE_LAYER, walkPorts: Q.get('stationwalk') !== '0' });
        SP.frontier = () => frontier.stats();
        if (warEnabled) return import('../space/space-combat.mjs').then(m => {
          war = m.createSpaceWar({ city: c, root: roam.root, layer: SPACE_LAYER, frontier, test: Q.get('spacetest') === '1' || Q.get('debug') === '1' });
          frontier.attachWar(war); SP.war = war; SP.escorts = { stats: () => war.escorts() }; SP.combatLog = war.combatLog;   // space eggs, raccoon wingmen, combat log (Dec 27 2026)
          if (fs?.stage === 'space') pilot.setWaypoints(spaceWaypoints());
          loadGof();
        }).catch(e => { SP.warError = String(e?.message || e); console.warn('space war', e); });
        loadGof();
      }).catch(e => { SP.frontierError = String(e?.message || e); console.warn('orbital frontier', e); });
      if (!frontierEnabled) loadGof();
      if (mmoEnabled) import('../space/space-mmo.mjs').then(m => { mmo = m.startSpaceMmo({ city: c, root: roam.root, layer: SPACE_LAYER,
        getShip: () => fs?.stage === 'space' && frontier?.customHull ? frontier.market.ship : (syncHull() ? hullId : 'cb1'),
        getCb1: () => { if (!shipViews.lod) wantShip('lod'); return shipViews.lod; },
        getGun: () => frontier?.market?.fitted?.weapon || null,   // the shared battle fires your fitted gun, not the default
        test: Q.get('spacemmotest') === '1' || Q.get('debug') === '1' }); SP.mmo = mmo; })
        .catch(e => { SP.mmoError = String(e?.message || e); console.warn('space mmo', e); });
      return roam.ready;
    }).then(() => { roamReady = true; }).catch(e => { SP.error = 'roam: ' + String(e && e.stack || e).slice(0, 240); console.warn('space roam', e); });
    return roamLoading;
  }
  let gofLoading = null;
  function loadGof() {
    if (!gofEnabled || gofLoading || (warEnabled && frontierEnabled && !war && !SP.warError)) return;
    gofLoading = import('../space/gof.mjs').then(m => {
      import('./ground-battle-launch.mjs').then(g => g.installGroundBattleLaunch()).catch(e => console.warn('ground launch', e));   // window.__groundBattleLaunch (space → Conquest)
      gof = m.createGof({ city: c, roam, war, frontier, iss: () => iss, setFlight: st => { if (fs) fs.space = st; }, getFlight: () => fs?.stage === 'space' && !frontier?.docked && !frontier?.drilling && !gof?.busy ? fs.space : null,
        stationEnabled, plotFlightWaypoint: id => {
          if (fs?.stage !== 'space' || frontier?.docked || frontier?.drilling || gof?.busy) return false;
          const options = spaceWaypoints();
          if (!options.some(w => w.id === id)) return false;
          // Story and other waypoint entries can change within a system.
          pilot.setWaypoints(options);
          return pilot.select(id);
        }, layer: SPACE_LAYER }); SP.gof = gof;
      SP.gofSystemName = () => ({ burn: 'X System', ashfall: 'Ashfall Belt', crimson: 'Crimson Veil' })[gof.system];
      if (fs?.stage === 'space') pilot.setWaypoints(spaceWaypoints());
    }).catch(e => { SP.gofError = String(e?.stack || e).slice(0, 300); console.warn('gof', e); });
  }
  const dirS = V(0, 0, -1), shipLocal = () => toLocal(ship.position);
  function enterSpace() {
    if (!fs || !['pilot', 'orbit-resume'].includes(fs.stage) || fs.entering) return;
    fs.entering = true; pilot.show(false);
    roam.flash(360, "arrival").then(() => {
      if (!fs || !['pilot', 'orbit-resume'].includes(fs.stage)) { roam.unflash(); return; }
      spaceLayer(ship); spaceLayer(iss);
      roam.enter();
      const iss0 = issSpacePosition(Date.now() / 1000).pos;   // come out of the atmosphere nose-on to the ISS, the nearest stop
      fs.space = spaceState(SPAWN, Math.atan2(iss0.x - SPAWN.x, SPAWN.z - iss0.z), SPAWN.pitch, Math.max(fs.manual?.speed || 0, 180));
      const departing = fs.departure || departureBody(bodies, window.__planetCity);
      if (departing) {
        const at = departureFrom(departing);
        const away = headingTo({x:at.x-departing.x,y:at.y-departing.y,z:at.z-departing.z});
        fs.space = spaceState(at, away.yaw, away.pitch, 150);
        fs.departure = null;
      }
      if (fs.resumeSector) {
        const { pose } = fs.resumeSector;
        fs.space = spaceState(pose, pose.yaw, pose.pitch, pose.speed);
        fs.resumeSector = null;
      }
      fs.stage = 'space'; fs.entering = false; fs.autoClimb = false; fs.t = 0;
      pilot.setWaypoints(spaceWaypoints()); if (fs.aim) { pilot.select(fs.aim); fs.aim = null; } pilot.show(true);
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
    if (frontier) { frontier.enter(savedHullEnabled && !frontierInFlight ? fs.takeoffHull : null); frontierInFlight = true; }
    const seated = !!(frontier?.docked||frontier?.drilling);
    if (frontierSeated !== seated) { frontierSeated = seated; pilot.show(!seated); }
    if (war) frontier.aimAt(pilot.waypoint);
    let input = pilot.read();
    if (war) input = war.controls(input, fs.space);
    if (gof) input = gof.controls(input);
    const flightInput = frontier?.controls(input, fs.space) || input;
    fs.flightPower = seated || gof?.busy || flightInput.brake ? 0 : flightInput.boost ? 1 : (flightInput.throttle || 0) * .62;
    fs.space = advanceSpaceFlight(fs.space, dt, flightInput, t, gof?.away ? BODIES : bodies);
    const f = fs.space, w = toWorld(f);
    ship.position.set(w.x, w.y, w.z);
    const d = spaceDirection(f.yaw, f.pitch); facingDir.set(d.x, d.y, d.z);
    faceAlong(ship, facingDir); ship.rotateZ(-f.roll);
    chase(dt, facingDir, 58 + 22 * streakAmount(f.speed));
    if (gof && gof.system !== gofSys) { gofSys = gof.system; pilot.setWaypoints(spaceWaypoints()); }
    const gp = gof?.navPoint(pilot.waypoint);
    const site = !gp && !gof?.away && war && frontier.sites.find(x => x.id === pilot.waypoint);
    const sel = bodies.find(b => b.id === pilot.waypoint) || BODIES[0];
    const course = flightCourse(f, gp || site || markerPoint(sel, f, t));
    const ranges = spaceDestinations(f, t, bodies), near = ranges[0];
    const cx = Math.abs(course.yaw) > .14 ? (course.yaw < 0 ? '←' : '→') : '', cy = Math.abs(course.pitch) > .14 ? (course.pitch < 0 ? '↓' : '↑') : '';
    pilot.update(`${cx}${cy || (cx ? '' : '●')}  ${formatRange(site || gp || gof?.away ? course.range : ranges.find(x => x.id === sel.id).distance)}`, false);
    frontier?.frame(dt, f);
    const beacon = BURN_CITY_BEACON;
    const protectedFlight = cinderEvents && !!cinder && !seated && !gof?.away && !gof?.busy && !f.turning &&
      !frontier?.walkingPort && !document.body.classList.contains('gm-open') &&
      (f.x-beacon.x)**2 + (f.y-beacon.y)**2 + (f.z-beacon.z)**2 < 2000**2;
    const intercepted = cinder?.towerFrame(protectedFlight);
    const warOutcome = war?.frame(dt, { flight: f, seated, mmo,
      onlinePatrols: !!mmo && !mmo.patrolDisabled() && !gof?.away,
      sceneContact: protectedFlight && !intercepted ? beacon : null, onSceneContact: cinderCityContact });
    // This bypasses onPlayerDown: the local checkpoint changes position, never vitals or saved progress.
    if (intercepted || warOutcome?.respawn) respawnAtIss();
    gof?.frame(dt, fs.space); mmo?.flight(dt, fs.space, gof?.system || 'burn', !!war && !seated && !gof?.away, war?.wingPresence, war?.eggPresence);
    if (gof?.away) { status(frontier?.flightLabel || 'CB1 · ' + (SP.gofSystemName?.() || 'deep space'), f.turning ? 'Edge of the system · turning back' : `${Math.round(f.speed)} m/s · ${SP.gofSystemName?.() || ''}`); return; }
    status(frontier?.flightLabel || 'CB1 · open space', f.turning ? 'Edge of the system · turning back' : `${Math.round(f.speed)} m/s · nearest ${near.id === 'earth' ? 'BURN City' : near.name} ${formatRange(near.distance)}`);
  }
  const PLANET_SPACE = BODIES.find(b => b.id === 'memes-planet');
  function stepSpaceLand(dt) {
    const body = fs.landBody || PLANET_SPACE;
    const u = Math.min(1, fs.t / 4.5), p = approachPoint(fs.landFrom, body, body.radius, 70, u), w = toWorld(p);
    ship.position.set(w.x, w.y, w.z);
    const toward = tmp.set(body.x - p.x, body.y - p.y, body.z - p.z).normalize();
    faceAlong(ship, toward); chase(dt, toward, 70);
    status('Entering ' + body.name + ' atmosphere', `Surface range ${formatRange(Math.max(0, Math.hypot(body.x - p.x, body.y - p.y, body.z - p.z) - body.radius))}`);
    if (u < 1) return;
    if (!body.city) { enterDestination(PLANET_DESTINATION); return; }
    fs.stage = 'city-arrival';
    void roam.flash(360).then(async () => {
      try {
        if (fs?.stage !== 'city-arrival') return;
        finish();
        void window.__universeLand?.(body.city, {arriveOnFoot:true}).catch(e=>console.warn('City arrival unavailable',e));
      } finally { roam.unflash(); }
    }).catch(e => console.warn('City arrival unavailable',e));
  }
  function spaceAction(p) {
    if (!fs || !p) return;
    // A displayed action is only a suggestion until revalidated at the current position.
    const fresh = wantedPrompts().find(x=>x.id===p.id&&x.action===p.action);
    if (!fresh) return;
    p = fresh;
    if (p.action === 'enter-iss') { enterIss(); return; }
    if (p.action === 'enter-station') { enterStation(); return; }
    if (p.action === 'climb') { if (fs.stage === 'pilot') fs.autoClimb = true; return; }
    if (p.action === 'scan') { window.__bcNotify?.({ text: p.info || p.label, key: 'space-scan:' + p.id, kind: 'hint' }); return; }
    if (p.action === 'return') {
      if(window.__planetCity&&fs.stage==='space'){
        void window.__universeLand?.('xrpl',{arriveOnFoot:true});return;
      }
      startReturn();return;
    }
    if (p.action === 'leave-queue' && (fs.stage === 'hold' || fs.stage === 'dock-req')) { fleet?.release(); fs.stage = 'space'; fs.t = 0; window.__flightRelease?.(); pilot.show(true); return; }
    if (p.action === 'undock' && fleet && roam?.active && (fs.stage === 'bst-docked' || (fs.stage === 'docked' && fs.glided))) { beginLaunchOut(); return; }
    if (p.action === 'undock' && fs.stage === 'bst-docked' && roam?.active) {   // back out of the Burn Station dock, nose away from the hull
      const out = { x: fs.bstTo.x + (fs.bstTo.x - STATION_BODY.x) * .6, y: fs.bstTo.y + 20, z: fs.bstTo.z + (fs.bstTo.z - STATION_BODY.z) * .6 };
      fs.space = spaceState(out, Math.atan2(out.x - STATION_BODY.x, -(out.z - STATION_BODY.z)), 0, 0);
      radio.clear(); fs.stage = 'space'; fs.t = 0; window.__flightRelease?.(); pilot.show(true); $('bcSpRet').textContent = 'Autopilot · return to BURN City';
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
    if (frontier?.docked || frontier?.drilling) return;
    if (p.action === 'dock' && fleet) requestDock('iss');
    else if (p.action === 'dock-station' && stationEnabled && fleet) requestDock('bst');
    else if (p.action === 'dock') { frontier?.exit(); fs.stage = 'dock'; fs.f = beginFlight(); pilot.show(false); loadIss('near'); }
    else if (p.action === 'dock-station' && stationEnabled) { frontier?.exit(); fs.stage = 'bst-approach'; fs.t = 0; fs.bstV0 = null; fs.bstFrom = { ...fs.space }; fs.bstTo = stationDockPoint(fs.space); pilot.show(false); }
    else if (p.action === 'land-city') {
      const body = bodies.find(b=>b.id===p.id);
      if (!body?.city || !window.__universeLand) return;
      frontier?.exit(); fs.stage='space-land'; fs.t=0; fs.landFrom={...fs.space}; fs.landBody=body; pilot.show(false);
    }
    else if (p.action === 'land' && planetEnabled) { frontier?.exit(); fs.stage = 'space-land'; fs.t = 0; fs.landFrom = { ...fs.space }; pilot.show(false); }
  }
  function wantedPrompts() {
    if (!fs || !roam || insideStation() || insideIss()) return [];
    if (fs.stage === 'pilot' && roamEnabled && !fs.autoClimb && !fs.entering)
      return [{ id: 'climb', action: 'climb', label: 'Fly to space ↑' }];
    if (fs.stage === 'space') {
      if (frontier?.docked || frontier?.drilling || gof?.busy) return [];
      const offered = gof?.prompts(fs.space) || [];
      if (gof?.away || gof?.races?.raid) return offered;
      const physical = nearbySpacePrompts(fs.space, Date.now() / 1000, bodies)
        .filter(p => (p.action !== 'land' || planetEnabled) && (p.action !== 'dock-station' || stationEnabled))
        .map(p => ({ ...p, sub: p.action === 'scan' ? '' : formatRange(p.distance) }));
      if (fleet && physical.some(p=>p.action==='dock')) loadIss('near');
      return [...offered.filter(p=>!p.weak), ...physical, ...offered.filter(p=>p.weak)];
    }
    if ((fs.stage === 'hold' || fs.stage === 'dock-req') && roam.active)
      return [{ id: 'leave-queue', action: 'leave-queue', label: 'Leave the queue · fly free' }];
    if ((fs.stage === 'docked' || fs.stage === 'bst-docked') && roam.active) {
      const list = [];
      if (fs.t > 1.2) {
        if (fs.stage==='bst-docked' && stationEnabled) list.push({ id:'enter-burn-station', action:'enter-station', label:'Enter Burn Station' });
        else if (fs.stage==='docked' && issInteriorEnabled) list.push({ id:'enter-iss', action:'enter-iss', label:'Enter ISS' });
      }
      list.push({ id:'undock', action:'undock', label:'Undock · fly free' });
      return list;
    }
    return [];
  }
  const wantedPrompt = () => wantedPrompts()[0] || null;

  // ---- inside the ISS (docked only): a compact "Enter ISS" chip in the notify lane, the interior lazy-loads on first entry
  const issTest = Q.get('isstest') === '1' || Q.get('debug') === '1';
  let issInside = null, issOpening = null, issChipKey = '', issChipAt = 0, issChipRadio = '';
  const issChip = document.createElement('button'); issChip.type = 'button'; issChip.id = 'bcIssEnter'; issChip.setAttribute('data-gm-avoid',''); issChip.hidden = true; issChip.textContent = 'Enter ISS';
  issChip.style.cssText = 'position:fixed;left:0;top:0;z-index:46;pointer-events:auto;min-height:44px;max-width:220px;border-radius:12px;border:1px solid #9fd8ff;background:#071c2ae8;color:#e6f6ff;font:700 14px/1.2 system-ui;padding:6px 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 0 16px #9fd8ff44;touch-action:manipulation;transition-property:background,border-color,color,box-shadow!important';
  document.body.append(issChip);
  issChip.addEventListener('pointerdown', e => e.stopPropagation());
  issChip.addEventListener('click', e => { e.stopPropagation(); if (fs?.stage === 'bst-docked') enterStation(); else enterIss(); });
  function placeIssChip() {
    const vw = innerWidth, vh = innerHeight; issChip.style.visibility = 'hidden';
    let reserved = []; try { reserved = window.__bcNotify?.reserved?.() || []; } catch {}
    for (const el of document.querySelectorAll('#bcSpaceHud .top, #bcSpaceHud #bcSpRadio, #bcSpaceHud .bot > button, #bcSpPrompt, #bcNotifyLane > .toast')) {
      if (el.hidden || el.closest('[hidden]') || getComputedStyle(el).visibility==='hidden') continue; const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2 && (el.id==='bcSpRadio' || r.width * r.height < vw * vh * .4)) reserved.push({ x: r.left, y: r.top, width: r.width, height: r.height });
    }
    issChip.style.width = '';
    const w = Math.min(220, issChip.scrollWidth + 4 || 140), h = Math.max(44, issChip.offsetHeight || 44);
    const slot = pickLaneSlot(reserved, { vw, vh, widths: [w, 140], aligns: ['center', 'left', 'right'], heightFor: () => h, top: 8, bottom: vh - 8 });
    issChipRadio = flightRadioKey($('bcSpRadio'));
    // Position is a collision-free slot, not a slide path. Keep the dock
    // entrance's opacity fade, but suppress its 14px entrance translation
    // while the radio occupies a neighbouring lane.
    if (issChipRadio) issChip.style.setProperty('translate','0 0','important');
    else issChip.style.removeProperty('translate');
    // If all ordinary lanes are crowded during a cue, use the same safe
    // fallback as the main nearby-action chip instead of covering the radio.
    const s = slot || (issChipRadio ? placePromptSlot(reserved, { vw, vh, w, h }) : { x: Math.round((vw - 140) / 2), y: Math.round(vh * .62) + 56, w: 140 });
    issChip.style.transform = `translate(${s.x}px,${s.y}px)`; issChip.style.width = s.w + 'px'; issChip.style.visibility = s.hide ? 'hidden' : ''; issChipAt = performance.now();
  }
  function updateIssChip() {
    const atStation = stationEnabled && fs?.stage === 'bst-docked' && fs.t > 1.2;
    const show = atStation || (issInteriorEnabled && fs?.stage === 'docked' && fs.t > 1.2);
    const key = show ? (atStation ? 'station' : 'enter') + (roam?.active ? ':space' : '') : '';
    if (key !== issChipKey) { issChipKey = key; issChip.hidden = !show; issChip.textContent = atStation ? 'Enter Burn Station' : 'Enter ISS'; if (show) { placeIssChip(); if (issChipRadio==='docked') window.__bcMenu?.repositionGear?.(); } }
    else if (show && (flightRadioKey($('bcSpRadio'))!==issChipRadio || performance.now() - issChipAt > 900)) placeIssChip();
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
  let stationInside = null, stationOpening = null, shipmentReply = null;
  const openFleet = tab => { if (!war?.fleet) return false; war.fleet.open(tab); return true; };
  async function enterStation() {
    if (!stationEnabled || fs?.stage !== 'bst-docked' || stationOpening) return false;
    fs.stage = 'bst-enter'; issChip.hidden = true; issChipKey = '';
    status('Docking clamps engaged', 'Opening the hangar…');
    stationOpening = (async () => {
      if (!stationInside) {
        const m = await import('./burn-station-interior.mjs');
        stationInside = m.createStationInterior({ city: c, onExit: leaveStation, openFleet, test: stationTest, mmo: () => mmo, gof: gofEnabled,
          getShipmentReply: () => shipmentReply?.(),
          parkedHull: () => SHIP_MODELS_ON && Q.get('privateberth') !== '0' ? (frontier?.market?.ship || hullId) : 'cb1' });   // ?privateberth=0 = the stock CB1 on the pad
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

  // ---- Space Fleet: GoF-style docking glide, holding pattern, undock launch (all skippable by a tap)
  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const qObj = new THREE.Object3D(), glideCam = V(), glideAt = V(), gTo = V(), gDir = V(), gCtr = V();
  const LIFT_SPEED = 60;
  function faceQ(pos, dir) { qObj.position.copy(pos); faceAlong(qObj, dir); return qObj.quaternion; }
  const herm = (u, a, v0, b, v1, out) => { const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return out.set(h00 * a.x + h10 * v0.x + h01 * b.x + h11 * v1.x, h00 * a.y + h10 * v0.y + h01 * b.y + h11 * v1.y, h00 * a.z + h10 * v0.z + h01 * b.z + h11 * v1.z); };
  const ZERO = V();
  function requestDock(st) {
    frontier?.exit(); pilot.show(false); window.__flightRelease?.();
    fs.stage = 'dock-req'; fs.t = 0; fs.dockSt = st; fs.slot = null; fs.queue = 0; fs.holdPhase = undefined;
    if (st === 'iss') loadIss('near');
    fleet.claim(st, (slot, q) => {
      if (!fs || fs.dockSt !== st || !['dock-req', 'hold'].includes(fs.stage)) return;
      if (slot >= 0) { if (st === 'iss') { fs.pendSlot = slot; fs.pendAt = performance.now(); fs.warmF = 0; } else beginGlide(st, slot); }   // ISS: draw the warmed near model a few frames first
      else { fs.queue = q; if (fs.stage !== 'hold') { fs.stage = 'hold'; fs.t = 0; fs.holdFrom = { ...fs.space }; fs.holdPhase = undefined; } }
    });
  }
  function glideTarget() {   // world position + nose direction at the assigned port
    if (fs.gl.st === 'iss') { approachPos(fs.f, gTo); gDir.copy(frame.dir).negate(); gCtr.copy(frame.pos); return; }
    const w = toWorld(fs.bstTo), cw = toWorld(STATION_BODY); gTo.set(w.x, w.y, w.z); gCtr.set(cw.x, cw.y, cw.z); gDir.subVectors(gCtr, gTo).normalize();
  }
  function beginGlide(st, slot) {
    const f = fs.space, d = spaceDirection(f.yaw, f.pitch);
    fs.slot = slot; fs.stage = 'glide'; fs.t = 0;
    if (st === 'iss') { const b = issBerth(slot); fs.f = { ...beginFlight(), phase: 'docked', distance: 0, x: -b.right / 14, y: b.up / 10 }; }
    else fs.bstTo = stationPort(stationDockPoint(f), STATION_BODY, slot);
    fs.gl = { st, from: ship.position.clone(), q0: ship.quaternion.clone(), d0: V(d.x, d.y, d.z), sp: f.speed || 0 };
    glideTarget(); const gap = fs.gl.from.distanceTo(gTo); fs.gl.v0 = fs.gl.d0.clone().multiplyScalar(Math.min(fs.gl.sp * GLIDE_S, gap * 1.2));
  }
  function dockCam(out, at, t0) {   // the docked view the next stage opens on (so the hand-off has no camera cut)
    if (fs.gl.st === 'iss') { out.copy(frame.pos).addScaledVector(frame.dir, 95).addScaledVector(frame.up, 34); at.copy(frame.pos); return; }
    out.set(gCtr.x + STATION_DOCK.orbit, gCtr.y + STATION_DOCK.orbitUp, gCtr.z); at.copy(gCtr);
  }
  function stepGlide(dt) {
    const u = Math.min(1, fs.t / GLIDE_S), prev = tmp2.copy(ship.position);
    glideTarget(); herm(u, fs.gl.from, fs.gl.v0, gTo, ZERO, ship.position);
    ship.quaternion.slerpQuaternions(fs.gl.q0, faceQ(ship.position, gDir), sm(u / .75));
    const vel = tmp.subVectors(ship.position, prev); if (vel.lengthSq() > 1e-4) dirS.lerp(vel.normalize(), 1 - Math.exp(-dt * 4)).normalize();
    const s2 = sm((u - .25) / .75); dockCam(camGoal, glideAt);
    glideCam.copy(ship.position).addScaledVector(dirS, -55).addScaledVector(UP, 15).lerp(camGoal, s2);
    camTo(glideCam, glideAt.lerp(ship.position, 1 - s2), dt, 3.2);
    status(fs.gl.st === 'iss' ? 'Docking computer · ISS' : 'Docking computer · Burn Station', `Port ${fs.slot + 1} · tap to skip`);
    if (u < 1) return;
    fs.t = 0; $('bcSpRet').textContent = 'Undock · return to BURN City';
    if (fs.gl.st === 'iss') fs.stage = 'docked'; else finishBurnStationDock();
    fs.glided = true;
  }
  function finishBurnStationDock() {
    fs.stage = 'bst-docked'; fs.t = 0;
    radio.speak('docked'); war?.onDock?.();
  }
  function beginLaunchOut() {
    radio.clear();
    const st = fs.stage === 'bst-docked' ? 'bst' : 'iss'; let out, dir;
    if (st === 'iss') { dir = frame.dir.clone().addScaledVector(frame.up, .15).normalize(); out = ship.position.clone().addScaledVector(dir, 170); }
    else { const o = { x: fs.bstTo.x + (fs.bstTo.x - STATION_BODY.x) * .6, y: fs.bstTo.y + 20, z: fs.bstTo.z + (fs.bstTo.z - STATION_BODY.z) * .6 }, w = toWorld(o); out = V(w.x, w.y, w.z); dir = out.clone().sub(ship.position).normalize(); }
    fs.lo = { st, from: ship.position.clone(), q0: ship.quaternion.clone(), out, dir, v0: dir.clone().multiplyScalar(14 * UNDOCK_S), v1: dir.clone().multiplyScalar(UNDOCK_SPEED * UNDOCK_S) };
    fleet?.release(); fs.stage = 'launch-out'; fs.t = 0; dirS.copy(dir);
  }
  function stepLaunchOut(dt) {
    const u = Math.min(1, fs.t / UNDOCK_S), L = fs.lo;
    herm(u, L.from, L.v0, L.out, L.v1, ship.position);
    ship.quaternion.slerpQuaternions(L.q0, faceQ(ship.position, L.dir), sm((u - .1) / .55));
    camTo(glideCam.copy(ship.position).addScaledVector(L.dir, -60).addScaledVector(UP, 16), glideAt.copy(ship.position).addScaledVector(L.dir, 40), dt, 3);
    status(L.st === 'iss' ? 'Undocking from the ISS' : 'Launching from Burn Station', 'Clamps released · tap to skip');
    if (u < 1) return;
    const h = headingTo(L.dir); fs.space = spaceState(toLocal(L.out), h.yaw, h.pitch, UNDOCK_SPEED);
    fs.stage = 'space'; fs.t = 0; fs.glided = false; window.__flightRelease?.(); pilot.show(true); $('bcSpRet').textContent = 'Autopilot · return to BURN City';
  }
  const SKIP = { preflight: () => 0, 'pilot-lift': () => PILOT_LIFT_S, glide: () => GLIDE_S, 'launch-out': () => UNDOCK_S, 'bst-approach': () => STATION_DOCK.seconds, hold: () => HOLD_IN_S };
  function skipTransition() { const f = fs && SKIP[fs.stage]; if (!f) return false; if (fs.stage === 'hold') { fs.t = Math.max(fs.t, HOLD_IN_S); return true; } if (fs.stage === 'preflight') { fs.go = true; return true; } fs.t = Math.max(fs.t, f()); return true; }
  if (fleetEnabled) addEventListener('pointerdown', e => { if (!fs || !SKIP[fs.stage] || e.button > 0) return; if (e.target?.closest?.('button, a, input, select, textarea, [role=dialog]')) return; skipTransition(); }, true);

  function stepFlight(dt) {
    fs.t += dt; const prevPos = ship.position.clone();
    if (fs.stage === 'pilot-lift' && !fs.liftRadioPlayed && !window.__planetCity) {
      fs.liftRadioPlayed = true;
      radio.speak('liftoff');
    }
    if (fs.stage === 'airport-intercept') {
      const beat = airportInterceptionFrame(fs.t);
      ship.position.copy(fs.start);
      ship.position.y += beat.lift;
      camTo(camGoal.copy(ship.position).add(tmp.set(38, 12, 58)), ship.position, dt, 3);
      if (beat.hit && !reducedMotion.matches) ship.rotation.z = -.17 * sm((fs.t - LAUNCH_WARNING_SECONDS) / .7);
      if (beat.warned) {
        status('TOWER CONTROL · Unauthorised launch', 'Cinder Battery responding · Abort to land safely');
      } else {
        status('CINDER BATTERY · Intercepted', 'Emergency landing engaged');
        if (!fs.intercepted) {
          fs.intercepted = true;
          cinder?.presentBurst?.(); // Existing cinematic cue; no change to game logic.
          engine.material.color.setHex(0xff913b);
          const banner = $('bcSpStatus');
          if (!reducedMotion.matches) {
            banner.animate?.([{ color: '#fff4d5', textShadow: '0 0 18px #ff871e' }, { color: '#ffb675', textShadow:'none' }], { duration: 420 });
          }
        }
      }
      if (beat.done) startReturn();
    } else if (fs.stage === 'orbit-resume') {
      status('Returning to orbit', 'Preparing your ship…');
      if (roamReady && gof && fs.orbitValidated) enterSpace();
      else if (!fs.orbitCheck && gof) {
        const pending = fs;
        fs.orbitCheck = import('../space/gof-net.mjs').then(async n => {
          const view = await n.refresh();
          if (fs !== pending) return;
          const system = fs.resumeSector.system;
          if ((view?.system === system || !view && system === 'burn') && !view?.docked) { gof.applySystem(system); fs.orbitValidated = true; }
          else { finish(); window.__bcNotify?.({ text:'Could not resume that sector. Board at the airport to fly again.', key:'orbit-return-failed', kind:'hint' }); }
        }).catch(() => { if (fs === pending) finish(); });
      }
      if (fs?.stage === 'orbit-resume' && !fs.entering && fs.t > 14) { finish(); window.__bcNotify?.({ text:'Could not resume orbit. Board at the airport to fly again.', key:'orbit-return-failed', kind:'hint' }); }
    } else if (fs.stage === 'preflight') {   // engines spool while the near CB1 and open space finish warming (no shader links mid-lift)
      ship.position.copy(parkPos()); const pt = myTop();
      camTo(camGoal.set(pt.x + 38, pt.y + 12, pt.z + 58), ship.position, dt, 2.5);
      status('Pre-flight checks', `Pad ${myPad + 1} · engines spooling`);
      wantShip('near'); wantRoam();
      const spaceWarm = !roamEnabled || (roamReady && (!frontierEnabled || frontier || SP.frontierError) && (!warEnabled || war || SP.warError) && (!gofEnabled || gof || SP.gofError));
      if (fs.go || fs.t > 6 || (shipWarm.near && spaceWarm && hullReady)) { fs.stage = 'pilot-lift'; fs.t = 0; fs.start = ship.position.clone(); }
    } else if (fs.stage === 'pilot-lift' && fleetEnabled) {   // GoF-style pad launch: rise, swing onto the course, ease into flight
      const u = Math.min(1, fs.t / PILOT_LIFT_S);
      if (fs.liftYaw === undefined) { const tg = destinations[0] || frame.pos; fs.liftYaw = Math.atan2(tg.x - fs.start.x, fs.start.z - tg.z); fs.liftQ = ship.quaternion.clone(); }
      const fwd = tmp.copy(flightDirection(fs.liftYaw, 0)), k = Math.max(0, (u - .45) / .55), drift = LIFT_SPEED * .55 * PILOT_LIFT_S * k * k / 2;
      ship.position.set(fs.start.x + fwd.x * drift, THREE.MathUtils.lerp(fs.start.y, 325, sm(u)), fs.start.z + fwd.z * drift);
      ship.quaternion.slerpQuaternions(fs.liftQ, faceQ(ship.position, fwd), sm((u - .2) / .6));
      const s2 = sm((u - .35) / .65);
      camGoal.copy(ship.position).add(tmp2.set(38, 12, 58)).lerp(glideCam.copy(ship.position).addScaledVector(fwd, -56).addScaledVector(UP, 14), s2);
      camTo(camGoal, glideAt.copy(ship.position).addScaledVector(fwd, 35 * s2), dt, 3);
      status(`${hullId === 'cb1' || !hullMesh?.visible ? 'CB1' : hullId[0].toUpperCase() + hullId.slice(1)} lifting off`, `Pad ${myPad + 1} · tap to skip`);
      if (u >= 1) {
        fs.manual = flightState(ship.position, fs.liftYaw); fs.manual.speed = LIFT_SPEED;
        fs.stage = 'pilot'; pilot.show(true);
        if (savedHullEnabled && (hullId === 'cb1' || syncHull())) markFlown(localStorage,hullId);
        $('bcSpRet').textContent = 'Autopilot · return to BURN City';
      }
    } else if (fs.stage === 'pilot-lift') {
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
    } else if (fs.stage === 'dock-req') {   // asked traffic control for a port: coast and slow down while the answer comes back
      const f = fs.space, d = spaceDirection(f.yaw, f.pitch), sp = f.speed * Math.exp(-dt * 1.6);
      fs.space = { ...f, x: f.x + d.x * sp * dt, y: f.y + d.y * sp * dt, z: f.z + d.z * sp * dt, speed: sp };
      const w = toWorld(fs.space); ship.position.set(w.x, w.y, w.z); chase(dt, facingDir.set(d.x, d.y, d.z), 60);
      if (fs.pendSlot != null && issWarm.near) fs.warmF++; if (fs.pendSlot != null && (fs.warmF > 3 || performance.now() - fs.pendAt > 8000)) { beginGlide(fs.dockSt, fs.pendSlot); fs.pendSlot = null; return; }
      status(fs.pendSlot != null ? `Port ${fs.pendSlot + 1} granted` : 'Requesting a docking port', fs.pendSlot != null ? 'Clearing the approach' : fs.dockSt === 'bst' ? 'Burn Station traffic control' : 'ISS traffic control');
    } else if (fs.stage === 'hold') {   // all ports busy: fly a slow holding circle until the server hands us a port
      if (fs.pendSlot != null && issWarm.near) fs.warmF++; if (fs.pendSlot != null && (fs.warmF > 3 || performance.now() - fs.pendAt > 8000)) { beginGlide(fs.dockSt, fs.pendSlot); fs.pendSlot = null; return; }
      const t = Date.now() / 1000, ctr = fs.dockSt === 'bst' ? STATION_BODY : issSpacePosition(t).pos, r = fs.dockSt === 'bst' ? STATION_BODY.radius + 380 : 420;
      if (fs.holdPhase === undefined) fs.holdPhase = Math.atan2(fs.space.z - ctr.z, fs.space.x - ctr.x) - t / 60 * Math.PI * 2;
      const hp = holdPoint(ctr, r, t, 60, fs.holdPhase), e = sm(fs.t / HOLD_IN_S), a = fs.holdFrom;
      const p = { x: a.x + (hp.x - a.x) * e, y: a.y + (hp.y - a.y) * e, z: a.z + (hp.z - a.z) * e }, h = headingTo(hp.dir);
      fs.space = spaceState(p, h.yaw, h.pitch, 60);
      const w = toWorld(p); ship.position.set(w.x, w.y, w.z);
      ship.quaternion.slerp(faceQ(ship.position, facingDir.set(hp.dir.x, hp.dir.y, hp.dir.z)), 1 - Math.exp(-dt * 2)); chase(dt, facingDir, 64);
      status('Holding pattern', `All ${FLEET_PORTS[fs.dockSt]} ports busy · queue #${fs.queue || 1}`);
    } else if (fs.stage === 'glide') {   // docking computer: eased glide into the assigned port, camera eases onto the dock view
      stepGlide(dt);
    } else if (fs.stage === 'launch-out') {   // undock: back out of the berth, swing round and burn into free flight
      stepLaunchOut(dt);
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
      if (u >= 1) { finishBurnStationDock(); $('bcSpRet').textContent = 'Undock · return to BURN City'; }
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
      const u = Math.min(1, fs.t / ASCENT_S); const p = ascentPoint(myTop(), fs.rdv, u); ship.position.set(p.x, p.y + shipBottom * SHIP_SCALE * (1 - u), p.z);
      const vel = tmp.subVectors(ship.position, prevPos); if (vel.lengthSq() > 1e-6) faceAlong(ship, vel.clone().normalize());
      if (u < .18) camTo(camGoal.set(myTop().x + 46, myTop().y + 14 + u * 90, myTop().z + 46), ship.position, dt, 3);
      else { const back = vel.lengthSq() > 1e-6 ? vel.clone().normalize() : frame.dir; camTo(camGoal.copy(ship.position).addScaledVector(back, -38).addScaledVector(UP, 10), ship.position, dt, 2.5); }
      status('CB1 ascending', `Altitude ${Math.round(ship.position.y - myTop().y)} m · ISS rendezvous ahead`);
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
      const u = Math.min(1, fs.t / (fs.airportIntercept ? 2 : RETURN_S)), p = ascentPoint(myTop(), fs.from3, 1 - u);
      ship.position.set(p.x, p.y + shipBottom * SHIP_SCALE * u, p.z);
      const vel = tmp.subVectors(ship.position, prevPos); if (vel.lengthSq() > 1e-6 && u < .97) faceAlong(ship, vel.clone().normalize());
      if (u > .8) { const k = (u - .8) / .2; ship.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)), k); }
      if (u < .85) camTo(camGoal.copy(ship.position).addScaledVector(vel.lengthSq() > 1e-6 ? vel.clone().normalize() : UP, -40).addScaledVector(UP, 14), ship.position, dt, 2.5);
      else camTo(camGoal.set(myTop().x + 46, myTop().y + 20, myTop().z + 46), ship.position, dt, 2);
      status(fs.intercepted ? 'Emergency landing · BURN City' : 'Returning to BURN City', `Altitude ${Math.round(ship.position.y - myTop().y)} m`);
      if (u >= 1) finish();
    }
  }

  // Show the airport landmark in BURN City; only opt-in pilots subscribe to debris waves.
  let cinder = null, cinderOrbit = null;
  const cinderEvents = Q.get('cinder') === '1' && warEnabled && gofEnabled;
  const cinderGround = { x: PAD.x + 20, y: c.groundAt?.(PAD.x + 20, PAD.z + 19, 0) ?? 0, z: PAD.z + 19 };
  const cinderCityContact = id => { if (id === BURN_CITY_BEACON.id) cinder?.acceptCityContact(); };
  if (window.__cityScene === 'xrpl') {
    import('./cinder-batteries.mjs').then(({ createCinderBatteries }) => {
      const earth = BODIES.find(b => b.id === 'earth');
      if (!earth) return;
      cinderOrbit = toWorld({ x: -125, y: earth.y + earth.radius + 30, z: -160 });
      cinder = createCinderBatteries({ THREE, parent: S, orbitalLayer: SPACE_LAYER,
        ground: cinderGround, eventsEnabled: cinderEvents,
        orbit: cinderOrbit,
        districtPos: name => { const n = c.N?.[name]; return n?.pos ? { x: n.pos.x, y: Math.max(110, n.h + 10), z: n.pos.z } : null; },
        notify: text => window.__bcNotify?.({ text, key: 'cinder-battery', kind: 'hint' }) });
      if (Q.get('spacetest') === '1') SP.cinder = () => cinder.stats();
    }).catch(() => {});
  }
  let lodTimer = 0, lastFrameTime = 0; const sunTint = new THREE.Color();
  (window.__preRender = window.__preRender || []).push((dt, time) => {
    // Scripted travel uses elapsed time so low render rates do not stretch the sequence.
    const travelDelta = Math.min(.25, Math.max(dt, time - lastFrameTime));
    lastFrameTime = time;
    try {
      if (window.__burnTowerOpen) { cinder?.frame(null); return; }
      if (!fs || ['pilot', 'pilot-lift', 'space', 'space-land', 'dock-req', 'hold', ...BST_STAGES].includes(fs.stage) || (fs.glided && fs.stage === 'docked') || fs.stage === 'glide' || fs.stage === 'launch-out') setFrame(issNow(Date.now() / 1000));
      iss.position.copy(frame.pos); iss.lookAt(tmp.copy(frame.pos).add(frame.dir));
      const up = !!roam?.active;   // in open space the ISS is always sunlit
      const sunY = up ? .5 : c.U ? c.U.sunD.value.y : .5, st = issSunTint(sunY), day = up ? .9 : c.U ? c.U.day.value : .5, storm = up ? 0 : c.U ? c.U.storm.value : 0;
      sunTint.setRGB(st.r, st.g, st.b);
      const di = C.position.distanceTo(frame.pos), lvl = issLevel(di);
      const forceNear = issViews.near && fs?.dockSt === 'iss' && ['dock-req', 'hold', 'glide', 'launch-out'].includes(fs.stage);
      const have = forceNear ? issViews.near : lvl === 'near' ? (issViews.near || issViews.lod) : lvl === 'lod' ? (issViews.lod || issViews.far) : issViews.far;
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
      engine.material.opacity = fs ? (SPACE_FX_ON && fs.stage === 'space' ? .82 : 1) : .35 + .5 * nf; engine.scale.setScalar(roam?.active ? (fs?.stage === 'space' ? (SPACE_FX_ON ? engineGlowScale(streakAmount(fs.space.speed)) : 5 + 7 * streakAmount(fs.space.speed)) : 5) : fs && fs.stage !== 'docked' ? (SPACE_FX_ON ? 9 : 16) : 7);
      const interceptGlow = fs?.stage === 'airport-intercept' && fs.intercepted;
      if (interceptGlow) engine.scale.setScalar(21);
      beacon.material.opacity = (tNow % 1.2 < .15) ? 1 : .08;
      if (fs) stepFlight(['pilot', 'dock', 'space'].includes(fs.stage) ? dt : travelDelta);
      if (cinder) {
        const view = !window.__estatesIslandLive?.active && !insideIss() && !insideStation() && !frontier?.walkingPort
          ? (!fs ? 'street' : (roam?.active && fs.stage === 'space' && (gof?.system || 'burn') === 'burn' ? 'orbit' : null)) : null;
        const dx=ship.position.x-cinderOrbit.x, dy=ship.position.y-cinderOrbit.y, dz=ship.position.z-cinderOrbit.z;
        const nearCity = view === 'orbit' && !frontierSeated && dx*dx + dy*dy + dz*dz < 2000**2;
        const nearAirport = view === 'street' && (C.position.x-cinderGround.x)**2 + (C.position.z-cinderGround.z)**2 < 650**2;
        cinder.frame(view, nearCity, nearAirport);
      }
      fleet?.frame(dt);
      if (fs?.stage !== 'space') { gof?.hide(); if (!insideStation() && !(fleetEnabled && roam?.active && DOCK_PRESENCE.includes(fs?.stage))) mmo?.idle(); }
      // docking / docked / undocking: keep sending space presence from the ship so peers keep seeing it at its port
      if (fleetEnabled && mmo && roam?.active && DOCK_PRESENCE.includes(fs?.stage)) { const l = toLocal(ship.position), h = headingTo(ship.getWorldDirection(tmp).negate()); mmo.flight(dt, { x: l.x, y: l.y, z: l.z, yaw: h.yaw, pitch: h.pitch }, gof?.system || 'burn'); }
      if (roam) {
        if (roam.active && !fs) { frontier?.exit(); frontierInFlight = false; frontierSeated = false; roam.exit(); }
        if (war && fs?.stage !== 'space') war.frame(dt, { flight: null, dockedIss: (fs?.stage === 'docked' || ['bst-docked', 'bst-enter', 'bst-inside'].includes(fs?.stage)) && roam.active });
        roam.setPrompts(wantedPrompts());
        if (!insideIss() && !insideStation() && !frontier?.walkingPort) roam.frame(dt, { shipWorld: ship.position, speed: fs?.stage === 'space' ? fs.space.speed : 0, power: fs?.stage === 'space' && !frontierSeated ? fs.flightPower : null, selected: pilot.waypoint, t: Date.now() / 1000 });
        if (station && roam.active && !insideStation()) station.frame(dt, C.position);
      }
      updateIssChip();
      // the Space War sheets are shared: name them after the dock you are at
      if (war?.fleet?.isOpen) { const h = document.getElementById('bcSwTitle'), want = BST_STAGES.includes(fs?.stage) ? 'Burn Station Fleet' : 'ISS Hangar'; if (h && h.textContent !== want) h.textContent = want; }
      if ((lodTimer -= dt) <= 0) {
        // Don't fetch or retain a custom parked mesh from downtown. Once a
        // player takes off they're allowed to keep it outside the airport.
        hullNear = !fs && closeToShip(C.position, myTop(), hullNear);
        if (fs) {
          const id = frontierInFlight ? frontier.market.ship : fs.takeoffHull;
          prepHull(savedHullEnabled ? id : 'cb1');
        } else if (hullNear) prepHull(desiredHull());
        else if (hullMesh || hullLoad || hullId !== 'cb1') dropHull();
        lodTimer = .4; const ds = C.position.distanceTo(ship.position), sl = shipLevel(ds, !!fs);
        wantShip(sl); if (sl === 'none' && !fs) wantShip('none');
        if (fleetEnabled && fs && ['space', 'hold', 'dock-req'].includes(fs.stage) && roam?.active && !gof?.away) loadIss('near');   // preload the next area: in open space the ISS near model loads + warms before any docking glide (once; shared across cycles)
        if (fleetEnabled && !fs && c.P?.pos && padTops.some(t => Math.hypot(c.P.pos.x - t.x, c.P.pos.z - t.z) < 90)) { wantShip('near'); wantRoam(); }   // walking up to a pad: load + warm the near CB1 before boarding
        if (lvl === 'lod') loadIss('lod'); if (lvl === 'near' || (fs && ['ascent', 'dock', 'docked'].includes(fs.stage))) loadIss('near');
        SP._ship = sl;
      }
      const hullOn = syncHull();
      showShip(hullOn || (fs?.stage === 'space' && frontier?.customHull) ? 'none' : SP._ship || 'none');
    } catch (e) { if (!SP.error) { SP.error = String(e && e.stack || e).slice(0, 300); console.warn('city space', e); } }
  });
  (window.__interactors = window.__interactors || []).push(p => {
    const d = Math.hypot(p.x - PAD.x, p.z - PAD.z) - PAD.r; if (d > 6 || fs) return null;
    return { d: Math.max(0, d), label: 'Board ' + hullName(desiredHull()) + ' · free flight', act: () => SP.launch({ destination: 'free-flight', pad: 0 }) };
  });
  SP.state = () => ({ stage: fs ? fs.stage : 'parked', flight: fs && fs.f ? { ...fs.f } : null, manual: fs?.manual ? { ...fs.manual } : null, iss: frame.pos.toArray().map(Math.round), levels: { ...SP.levels }, ship: ship.position.toArray().map(Math.round), loads: [...SP.loads], error: SP.error });
  // ---- Space Fleet runtime (lazy): extra pads + parked ships + peer ships (2 draws), docking ports over the City socket
  if (fleetEnabled) import('./space-fleet.mjs').then(m => {
    fleet = m.createFleet({ city: c, padGeo, padMat: pad.material, scale: SHIP_SCALE, myPad: () => myPad, flying: () => !!fs, pilotHull: () => hullName(desiredHull()), test: fleetTest,
      launch: i => SP.launch({ destination: 'free-flight', pad: i }) });
    SP.fleetApi = fleet;
  }).catch(e => { SP.fleetError = String(e?.message || e); console.warn('space fleet', e); });
  // City presence ship field (city.js sendPos): only while CB1 flies in City airspace
  const shipNose = V();
  window.__fleetShip = () => { if (!fleet || !fs || roam?.active || !['airport-intercept', 'preflight', 'pilot-lift', 'pilot', 'ascent', 'return'].includes(fs.stage)) return null; ship.getWorldDirection(shipNose).negate(); return fleet.field(ship.position, shipNose, myPad, syncHull() ? hullId : 'cb1'); };
  SP.canDepart = id => roamEnabled && !!departureBody(bodies, id);
  SP.pad = padTop; SP.issPos = () => frame.pos.clone(); SP.ready = true;
  if ((Q.get('finalshipment') === '1' || Q.get('lastcrate') === '1') && !window.__planetCity) {
    import('./last-crate.mjs').then(m => { shipmentReply = m.installLastCrate({
      getFlight: () => ({ stage: fs?.stage || 'parked', ship: fs?.takeoffHull || desiredHull() }),
      getStation: () => stationInside?.active ? stationInside : null,
    }); }).catch(e => console.warn('The Final Shipment', e));
  }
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
    shipment: () => stationInside?.shipment?.() ?? null,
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
      const t = Date.now() / 1000, b = bodies.find(x => x.id === id); if (!b) return false;
      const c0 = b.marker || (b.id === 'iss' ? issSpacePosition(t).pos : { x: b.x, y: b.y, z: b.z });
      const r = b.marker ? 0 : b.kind === 'belt' ? 0 : b.radius;
      const from = b.kind === 'belt' ? { x: b.x + b.radius, y: b.y + b.width / 2 + gap, z: b.z } : { x: c0.x, y: c0.y + (b.marker ? gap : 0), z: c0.z + (b.marker ? 0 : r + gap) };
      const v = { x: c0.x - from.x, y: c0.y - from.y, z: c0.z - from.z };
      fs.space = spaceState(from, Math.atan2(v.x, -v.z), b.marker || b.kind === 'belt' ? -.3 : 0, 0);
      return true;
    },
    look(yaw, pitch = 0) { if (fs?.stage !== 'space' || !fs.space) return false; fs.space = spaceState(fs.space, yaw, pitch, 0); return true; },   // test: aim the camera (sky seam checks)
    at(x, y, z, yaw = 0, pitch = 0, speed = 0) { if (fs?.stage !== 'space') return false; fs.space = spaceState({ x, y, z }, yaw, pitch, speed); return true; },   // test: place the ship (combat smokes)
    prompt: () => wantedPrompt(),
    act() { const p = wantedPrompt(); if (p) spaceAction(p); return p; },
    state: () => ({ stage: fs ? fs.stage : 'parked', active: !!roam?.active, ready: roamReady, local: fs?.space ? { x: Math.round(fs.space.x), y: Math.round(fs.space.y), z: Math.round(fs.space.z), speed: Math.round(fs.space.speed), yaw: +fs.space.yaw.toFixed(3), pitch: +fs.space.pitch.toFixed(3) } : null,
      prompt: wantedPrompt(), stats: roam?.stats(), entries: SP.spaceEntries || 0, error: SP.error })
  };
  if (fleetTest) SP.fleet = {
    stats: () => ({ ...(fleet?.stats() || {}), myPad, hull: hullId, hullShown: syncHull(), parkedHullNear: hullNear, stage: fs ? fs.stage : 'parked', slot: fs?.slot ?? null, queue: fs?.queue || 0, error: SP.fleetError || null, programs: c.R?.info?.programs?.length || 0 }),
    launch: i => SP.launch({ destination: 'free-flight', pad: i }), dock: st => { if (fs?.stage !== 'space' || !fleet) return false; requestDock(st); return true; },
    undock: () => { const p = wantedPrompts().find(p=>p.action==='undock'||p.action==='leave-queue'); if (p?.action === 'undock' || p?.action === 'leave-queue') { spaceAction(p); return true; } return false; },
    skip: () => skipTransition(), field: () => window.__fleetShip?.(), api: () => fleet, frontier: () => frontier, ship: () => ship, iss: () => ({ iss, views: issViews, warm: { ...issWarm } })
  };
  const orbitID = Q.get('orbitReturn');
  if (orbitID) {
    const target = new URL(location.href);
    target.searchParams.delete('orbitReturn');
    history.replaceState(history.state, '', target);
    if (roamEnabled && gofEnabled) {
      resumeSector = consumeOrbitReturn(orbitStorage(), orbitID);
      if (resumeSector && !SP.launch({ destination:'free-flight' })) resumeSector = null;
    }
  }
  if (issLink || Q.get('spacePreview') === '1') setTimeout(() => SP.launch({ from: 'link' }), 2500);
}

if (Q.get('space') !== '0') (function wait(n = 0) {
  const c = window.__city;
  if (c && c.S && c.C && window.__BC && window.__setBurnMode) { try { init(); } catch (e) { SP.error = String(e); console.warn('city space disabled', e); } }
  else if (n < 240) setTimeout(() => wait(n + 1), 500);
})();

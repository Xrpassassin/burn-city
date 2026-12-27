// Burn Station interior (lazy: city-space.mjs imports this on the first "Enter Burn Station"). Three decks you walk with
// normal gravity: Hangar deck (your ship on the pad), Commons (Cantina + Concourse), Command deck, joined by the kit's lifts.
// Like the ISS interior it lives inside the City scene, parked far away (INTERIOR_ORIGIN) on its own camera layer: the
// City's lights get the layer enabled (same light set = no recompiles), the avatar's own PointLight is borrowed as a
// lamp, desktop borrows the City's reserved lightSlots, every program is warmed with compileAsync before the first frame.
// Geometry: "Space Station" kit by LittleWhiteElk (CC-BY-4.0) re-assembled + a hangar from its palette
// (scripts/burn-station/bake-interior.mjs). Draws: kit 1, glass 1, glow 1, door leaves 2 (instanced), sky 1, ship ~2,
// citizens 1 per model (instanced, the City's own VAT program), player + the nearest posed crew models.
// Crew talk through the existing free NPC chat (npc-chat.mjs: tap them, or the chip / E); recruiters, the dock chief
// and the commander also open the Space War sheets (space-fleet-ui.mjs, reused through ctx.openFleet).
// Pure layout / walking / lifts / routines: burn-station-core.mjs.
import * as THREE from 'three';
import { buildPlayerWalker, poseWalker, setWalkerBodyHidden } from './walker.js';
import { getPlayerModel } from './player-model-choice.mjs';
import { pickLaneSlot } from './notify-lane.mjs';
import { openNpcChat, closeNpcChat, pickNpcAt } from './npc-chat.mjs';
import { INTERIOR_ORIGIN, STATION_LAYER, STATION_CREW, STATION_CROWD, DECKS, SPAWN, SHIP_BLOCK, PLAYER_R, createNav, walkState, stepWalk, look, cameraFor, promptAt,
  liftAt, rideTarget, doorOpenTarget, areaAt, npcAt, nearestIds, headingOf, expandRoute, nearestFit, STATION_POINTS, datapadArea, liftStand, LIFTS } from './burn-station-core.mjs';
import { registerArea } from './datapad-core.mjs';
import { getDatapad } from './datapad.mjs';
import { createCityStick, rightYawLook, stationControlsMode } from './walk-controls.mjs';   // the City's stick, » run and look (Dec 9, 2026; ?stationcontrols=classic = old)
import { createPrivateBerth } from './private-berth.mjs';

const ASSETS = new URL('../assets/space/burn-station/', import.meta.url), SPACE = new URL('../assets/space/', import.meta.url);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const KEYS = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run' };

function css() {
  const s = document.createElement('style');
  const hide = ['#labels', '.lbl', '#minimap', '#mm', '.npcTag', '.npcBub', '.pbub', '#rChip', '#evbanner', '#tourCap', '#info', '#tip', '.bc-city-only', '#bcSpaceHud', '#bcSpRoam', '#bcSpPrompt',
    '#bcIssEnter', '[data-hz-zone]:not(#bcNotifyLane)', '#recap', '#music', '#cityChat', '#touch', '#hud', '#btns', '#banner', '#prompt', '#help', '#bcSw'].map(x => 'body.bc-bst ' + x).join(',');
  s.textContent = `${hide}{display:none!important}
#bcBst{position:fixed;inset:0;z-index:47;pointer-events:none;display:none;font:600 13px system-ui;color:#e7fbff}#bcBst.on{display:block}
#bcBst .look{position:absolute;inset:0;pointer-events:auto;touch-action:none;cursor:grab}
#bcBst .nav-head{position:absolute;left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 10px);display:grid;grid-template-columns:minmax(0,1fr);gap:4px;justify-items:start}
#bcBst .nav-row{display:flex;align-items:flex-start;gap:6px;width:100%;min-width:0}
#bcBst .cap{background:#0b0d12e6;border:1px solid #ff8a3a55;border-radius:8px;padding:5px 9px;text-align:left;flex:1;min-width:0;box-sizing:border-box;line-height:1.22;overflow-wrap:anywhere}
#bcBst .cap span{display:block}
#bcBst .tr{display:flex;gap:6px;align-items:center;flex:none}
#bcBst .tr .leave{position:static}
#bcBst .station-track{box-sizing:border-box;width:fit-content;max-width:min(100%,460px);padding:4px 9px;border:1px solid #ff8a3a44;border-radius:8px;background:#101821e8;min-width:0}
#bcBst .station-track:has(.bcPadTrack[hidden]):has(small[hidden]){display:none}
@media(max-width:640px){body:has(#fwCrateOpen[data-location="pad"]:not([hidden])) #bcBst .station-track{max-width:calc(100% - min(230px,59vw) - 8px)}}
#bcBst .station-track .bcPadTrack{white-space:normal;overflow:visible;align-items:flex-start}
#bcBst .station-track .bcPadTrack span{min-width:0;white-space:normal;overflow-wrap:anywhere;overflow:visible;text-overflow:clip}
#bcBst .station-track .bcPadTrack[hidden],#bcBst .station-track small[hidden]{display:none}
#bcBst .station-track small{display:block;font-weight:500;color:#d6e3ec;font-size:11px;line-height:1.35;overflow-wrap:anywhere}
@media(min-width:900px){#bcBst .nav-head{justify-items:center}#bcBst .nav-row{display:grid;grid-template-columns:1fr minmax(0,46%) 1fr}#bcBst .cap{grid-column:2;justify-self:center;text-align:center}#bcBst .tr{grid-column:3;justify-self:end}}
#bcBst.sheet .stick{display:none}
#bcBst button{pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;font:700 14px system-ui;color:#fff3ea;background:#1a120ce6;border:1px solid #ff8a3a;border-radius:10px;min-height:44px;min-width:44px}
#bcBst .leave{min-height:44px;padding:4px 10px;font-size:13px;border-color:#ffffff55;background:#0d1016e6;white-space:nowrap}
#bcBst .tr #bcStLogBtn{min-height:44px;padding:0 9px;font:700 13px system-ui;border-color:#ffd24a;background:#1c1606e6;color:#fff6d8}
@media(max-width:440px){#bcBst .leave .l{display:none}}
#bcBst .stick{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:calc(env(safe-area-inset-bottom) + 22px);width:clamp(96px,26vw,124px);height:clamp(96px,26vw,124px);border-radius:50%;display:grid;place-items:center;padding:0;background:#1a120cb0}
#bcBst .stick i{width:43%;height:43%;border-radius:50%;background:#ff9a4a88;border:1px solid #ffc89a;transform:translate(calc(var(--sx,0%) * 2),calc(var(--sy,0%) * 2));pointer-events:none}
#bcBst.desk .stick{display:none}
#bcBst.desk .bc-wstick,#bcBst.desk .bc-wrun,#bcBst.sheet .bc-wstick,#bcBst.sheet .bc-wrun{display:none!important}
#bcBstChip{position:fixed;left:0;top:0;z-index:48;display:flex;gap:6px;pointer-events:none;max-width:300px}
#bcBstChip[hidden]{display:none}
#bcBst .shipment-reply{pointer-events:none;position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + max(134px,24dvh));width:min(92vw,460px);box-sizing:border-box;background:#101d29f5;color:#f2faff;border:1px solid #7a9fb6;border-radius:10px;padding:10px 14px;line-height:1.45}
#bcBst .shipment-reply:empty{display:none}
#bcBst .shipment-reply strong{color:#ffdc8a;display:block;margin-bottom:4px}
#bcBstChip button{pointer-events:auto;min-height:44px;border-radius:12px;border:1px solid #ffb27a;background:#24140ae8;color:#fff4ea;font:700 14px/1.2 system-ui;padding:6px 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 0 16px #ff8a3a44;touch-action:manipulation;flex:0 1 auto;min-width:0}
#bcBstChip button.sub{border-color:#9fd8ff;background:#071c2ae8;color:#e6f6ff;box-shadow:none}
#bcBstFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:60;transition:opacity .34s cubic-bezier(.45,0,.2,1)}#bcBstFade.on{opacity:1}`;
  document.head.append(s);
}
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }
function skyTexture(low) {
  const W = low ? 1024 : 2048, H = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), r = rng(31); x.fillStyle = '#03040a'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) { const px = r() * W, py = H * (.3 + r() * .4), rad = W * (.03 + r() * .09), g = x.createRadialGradient(px, py, 0, px, py, rad), hue = [[120, 50, 170], [40, 110, 190], [200, 90, 60]][i % 3]; g.addColorStop(0, `rgba(${hue},.06)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
  for (let i = 0; i < (low ? 900 : 2200); i++) { const b = 120 + Math.floor(r() * 135), s = r() < .06 ? 2 : 1; x.fillStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`; x.fillRect(r() * W, r() * H, s, s); }
  x.globalCompositeOperation = 'source-over';
  // Earth's limb low in the north window (u .75 = -z), BURN City glowing on it
  const ex = W * .75, ey = H * 1.02, er = H * .42, g = x.createRadialGradient(ex, ey, er * .2, ex, ey, er);
  g.addColorStop(0, '#0d2a52'); g.addColorStop(.8, '#1b4f8a'); g.addColorStop(.96, '#6fb4ff'); g.addColorStop(1, 'rgba(110,180,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(ex, ey, er, 0, Math.PI * 2); x.fill();
  const cg = x.createRadialGradient(ex, ey - er * .9, 0, ex, ey - er * .9, er * .12); cg.addColorStop(0, '#ffe6b0'); cg.addColorStop(.3, 'rgba(255,130,40,.8)'); cg.addColorStop(1, 'rgba(255,90,20,0)'); x.fillStyle = cg; x.fillRect(ex - er * .2, ey - er * 1.1, er * .4, er * .4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createStationInterior({ city, onExit, openFleet, test = false, mmo = null, gof = false, getShipmentReply = null, parkedHull = () => 'cb1' }) {
  // Galaxy on Fire terminals + KOTOR saga talk (client/space/gof-*.mjs, loaded on first entry; ?gof=0 / ?saga=0) and the datapad (?datapad=0)
  const SAGA = gof && new URLSearchParams(location.search).get('saga') !== '0';
  let G = null; const gofLoad = gof ? Promise.all([import('../space/gof-net.mjs'), import('../space/gof-ui.mjs'), import('../space/saga-core.mjs')]).then(([net, ui, saga]) => { G = { net, ui, saga }; return G; }).catch(e => { console.warn('gof ui', e); return null; }) : Promise.resolve(null);
  const AREA = registerArea(datapadArea()), pad = getDatapad();
  const c = city, S = c.S, C = c.C, low = c.TIER === 'low' || !!c.MOBILE, touch = !!(c.MOBILE || matchMedia?.('(pointer: coarse)').matches);
  const CITYC = stationControlsMode(location.search) === 'city';   // City controls (default) vs the pre-Dec-9 station stick
  const HINT = touch ? (CITYC ? 'Stick walk · » run · drag look · tap crew to talk' : 'Stick walk · drag look · tap crew to talk') : 'WASD walk · Shift run · drag look · E use · click crew to talk';
  const MAX_POSED = c.TIER === 'low' ? 3 : c.MOBILE ? 4 : 7;
  css();
  const root = new THREE.Group(); root.name = 'burn_station_interior'; root.position.set(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y, INTERIOR_ORIGIN.z); root.visible = false; S.add(root);
  const layerAll = () => root.traverse(o => o.layers.set(STATION_LAYER));
  const FILL = { value: .26 };
  const filled = m => { m.customProgramCacheKey = () => 'bstkit'; m.onBeforeCompile = sh => { sh.uniforms.uFill = FILL; sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill;'); }; return m; };
  let nav = null, doors = [], leafMeshes = [], berth = null, error = null;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.MeshBasicMaterial({ map: skyTexture(low), side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
  sky.renderOrder = -20; sky.frustumCulled = false; root.add(sky);

  // ---- player + crew (walker API, models mount asynchronously)
  const walker = buildPlayerWalker({ suit: 0x2c4468, accent: 0xff9a4a, skin: 1, lite: low, model: getPlayerModel() });
  walker.name = 'bst_player'; root.add(walker);
  const crew = STATION_CREW.map((spec, i) => {
    const w = buildPlayerWalker({ suit: [0x5a3a22, 0x23384f, 0x3b2a4a][i % 3], accent: 0xff9a4a, skin: i % 2, lite: low, model: spec.model });
    w.name = 'bst_crew_' + spec.id; w.visible = false; root.add(w);
    return { ...spec, w, i, x: 0, z: 0, yaw: 0, yawS: 0, ampS: 0, moving: false, ph: i, shown: false, path: null };
  });
  // ---- ambient crowd: the City's own instanced citizens (same VAT material = same program, zero new compiles)
  const crowd = [], crowdMeshes = new Map();
  function buildCrowd() {
    const far = window.__cityCitizens?.far; if (!far) return;
    const by = new Map(); for (const n of STATION_CROWD) if (far[n.model]) (by.get(n.model) || by.set(n.model, []).get(n.model)).push(n);
    for (const [model, list] of by) {
      const src = far[model], g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'vid']) if (src.mesh.geometry.getAttribute(k)) g.setAttribute(k, src.mesh.geometry.getAttribute(k));
      g.setIndex(src.mesh.geometry.index);
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2); anim.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAnim', anim);
      const im = new THREE.InstancedMesh(g, src.mesh.material, list.length); im.name = 'bst_crowd_' + model; im.frustumCulled = false; im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let k = 0; k < list.length; k++) im.setColorAt(k, new THREE.Color(1.65, 1.65, 1.65));
      const entry = { im, anim, stride: src.stride || 1.4, members: [] }; root.add(im); crowdMeshes.set(model, entry);
      for (const n of list) { const o = { ...n, model, idx: crowd.length, ph: crowd.length * .37, x: 0, z: 0, yaw: 0, moving: false, path: null }; crowd.push(o); entry.members.push(o); }
    }
  }

  // ---- load the baked interior + the parked ship
  const ready = (async () => {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const [g, navJson] = await Promise.all([new GLTFLoader().loadAsync(new URL('burn-station-interior.glb', ASSETS).href), fetch(new URL('burn-station-nav.json', ASSETS)).then(r => r.json())]);
    nav = createNav(navJson);
    const atlas = g.scene.getObjectByName('kit')?.material?.map || null;
    // DoubleSide: the hangar shell is generated quad by quad and the kit's own strips are thin; three flips the normal per face
    const kitMat = filled(new THREE.MeshStandardMaterial({ map: atlas, roughness: .78, metalness: .04, fog: false, side: THREE.DoubleSide }));
    const leafMat = filled(new THREE.MeshStandardMaterial({ map: atlas, roughness: .6, metalness: .1, fog: false }));
    const glassMat = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const glowMat = new THREE.MeshBasicMaterial({ map: atlas, fog: false, toneMapped: false, side: THREE.DoubleSide });
    // KHR_mesh_quantization keeps positions normalized with the scale/offset on the node: bake that into plain float
    // geometry so the meshes (and the instanced door leaves) can live anywhere without the glTF node
    g.scene.updateMatrixWorld(true);
    const geo = n => {
      let m = null; g.scene.traverse(o => { if (!m && o.isMesh && (o.name === n || o.parent?.name === n)) m = o; }); if (!m) return null;
      const src = m.geometry, out = new THREE.BufferGeometry(), M = m.matrixWorld, NM = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3();
      for (const [k, a] of Object.entries(src.attributes)) {
        const f = new Float32Array(a.count * a.itemSize), get = [i => a.getX(i), i => a.getY(i), i => a.getZ(i), i => a.getW(i)];
        for (let i = 0; i < a.count; i++) {
          if (k === 'position') { v.fromBufferAttribute(a, i).applyMatrix4(M); f[i * 3] = v.x; f[i * 3 + 1] = v.y; f[i * 3 + 2] = v.z; }
          else if (k === 'normal') { v.fromBufferAttribute(a, i).applyMatrix3(NM).normalize(); f[i * 3] = v.x; f[i * 3 + 1] = v.y; f[i * 3 + 2] = v.z; }
          else for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = get[c](i);
        }
        out.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
      if (src.index) out.setIndex(src.index);
      return out;
    };
    for (const [n, mat, ro] of [['kit', kitMat, 0], ['glass', glassMat, 2], ['glow', glowMat, 1]]) { const gg = geo(n); if (!gg) continue; const m = new THREE.Mesh(gg, mat); m.name = 'bst_' + n; m.renderOrder = ro; m.frustumCulled = false; root.add(m); }
    doors = navJson.doors.map(d => ({ ...d, frac: 0 }));
    for (const n of ['leafA', 'leafB']) { const im = new THREE.InstancedMesh(geo(n), leafMat, doors.length); im.name = 'bst_' + n; im.frustumCulled = false; root.add(im); leafMeshes.push(im); }
    syncDoors(0);
    for (const cm of crew) if (cm.route) cm.path = expandRoute(nav, cm.level, cm.route);
    buildCrowd(); for (const n of crowd) if (n.route) n.path = expandRoute(nav, n.level, n.route);
    berth=createPrivateBerth({parent:root,layer:STATION_LAYER,low,
      pad:{x:navJson.pad.x,z:navJson.pad.z,y:nav.floorY(0),rx:SHIP_BLOCK.rx,rz:SHIP_BLOCK.rz},
      loadDefault:async()=>{
        const mgr=new THREE.LoadingManager();if(low)mgr.setURLModifier(u=>u.replace(/-tex\//,'-tex-512/'));
        const {scene:asset}=await new GLTFLoader(mgr).loadAsync(new URL('cb1-lod.gltf',SPACE).href);
        asset.traverse(o=>{if(o.isMesh&&o.material?.isMeshStandardMaterial){o.material.metalness=Math.min(o.material.metalness,.25);o.material.roughness=Math.max(o.material.roughness,.45);filled(o.material);}});
        return asset;
      }});
    layerAll(); enableLights(); await warm();
    // posed models arrive asynchronously: wait briefly for the player's and the crew's, then warm their programs too
    for (let i = 0; i < 80 && !(walker.userData.defaultAvatar?.ready && crew.every(m => m.w.userData.defaultAvatar?.ready)); i++) await new Promise(r => setTimeout(r, 100));
    layerAll(); await warm(true);
  })().catch(e => { error = String(e?.stack || e).slice(0, 300); console.warn('burn station interior', e); });

  const lights = [];
  const enableLights = () => S.traverse(o => { if (o.isLight && !o.layers.isEnabled(STATION_LAYER)) { o.layers.enable(STATION_LAYER); lights.push(o); } });
  async function warm(all = false) {
    const R = c.R; if (!R) return; const rt0 = R.getRenderTarget(), vis = root.visible; root.visible = true;
    const hidden = []; if (all) root.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });   // compileAsync only links visible objects
    try { if (c.comp) R.setRenderTarget(c.comp.readBuffer); const job = R.compileAsync ? R.compileAsync(root, C, S) : R.compile(root, C, S); R.setRenderTarget(rt0); await job; }
    catch { R.setRenderTarget(rt0); } finally { for (const o of hidden) o.visible = false; root.visible = vis; }
  }

  // ---- HUD
  const hud = document.createElement('div'); hud.id = 'bcBst'; if (!touch) hud.classList.add('desk');
  hud.innerHTML = `<div class="look" aria-hidden="true"></div><div class="nav-head" data-gm-avoid><div class="nav-row"><div class="cap" role="status"><span>Burn Station</span></div>
<div class="tr"><button type="button" class="leave" id="bcBstLeave" aria-label="Leave station">Leave<span class="l"> station</span></button></div></div><div class="station-track" role="status"><small>${HINT}</small></div></div><button type="button" class="stick" id="bcBstStick" aria-label="Walk"><i></i></button>`;
  document.body.append(hud);
  let shipmentLine = null, replyTimer = null;
  const caption = document.createElement('div');
  caption.className = 'shipment-reply';
  caption.setAttribute('role', 'status');
  caption.setAttribute('aria-atomic', 'true');
  hud.append(caption);
  const clearShipmentReply = () => {
    clearTimeout(replyTimer); replyTimer = null; caption.replaceChildren();
  };
  function showShipmentReply() {
    if (!wanted()?.shipment || replyTimer !== null) return false;
    const name = document.createElement('strong');
    name.textContent = 'Dock Chief Ivo Rask';
    caption.append(name, document.createTextNode(shipmentLine));
    replyTimer = setTimeout(clearShipmentReply, 10000);
    return true;
  }
  const $ = s => hud.querySelector(s), capName = $('.cap span'), capHint = $('.station-track small');
  const chip = document.createElement('div'); chip.id = 'bcBstChip'; chip.setAttribute('data-gm-avoid',''); chip.hidden = true; document.body.append(chip);
  const fade = document.createElement('div'); fade.id = 'bcBstFade'; document.body.append(fade);
  const flash = ms => new Promise(r => { fade.classList.add('on'); setTimeout(r, ms); });
  const unflash = () => requestAnimationFrame(() => fade.classList.remove('on'));
  const keys = new Set(), stick = [0, 0]; let stickRaw = 0, stickId = null, lookId = null, lastX = 0, lastY = 0, downX = 0, downY = 0, downAt = 0, dYaw = 0, dPitch = 0, moved = 0;
  let stickEl = $('#bcBstStick'), cs = null;
  if (CITYC) {   // same pad, spot, mapping and » Run button as walking in the City (walk-controls.mjs); the old pad goes
    stickEl.remove(); cs = createCityStick(hud, { label: 'Walk', id: 'bcBstStick', runId: 'bcBstRun', className: 'stick' }); stickEl = cs.el;
  }
  stickEl.setAttribute('data-gm-avoid',''); cs?.runEl?.setAttribute('data-gm-avoid','');
  const setStick = (x, y) => { stick[0] = x; stick[1] = y; stickEl.style.setProperty('--sx', `${x * 34}%`); stickEl.style.setProperty('--sy', `${-y * 34}%`); };
  // dead-zone (12 %) + gentle curve: thumb wobble at rest does nothing, fine steps near the centre, full speed at the rim
  const moveStick = e => { const b = stickEl.getBoundingClientRect(); let nx = (e.clientX - b.left) / (b.width / 2) - 1, ny = 1 - (e.clientY - b.top) / (b.height / 2); const l = Math.max(1, Math.hypot(nx, ny)); nx /= l; ny /= l;
    const r = Math.hypot(nx, ny); stickRaw = r; const c = r < .12 ? 0 : Math.pow((r - .12) / .88, 1.35) / (r || 1); setStick(nx * c, ny * c); };
  if (!CITYC) {
  stickEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (stickId !== null) return; stickId = e.pointerId; try { stickEl.setPointerCapture(stickId); } catch {} moveStick(e); });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(n, e => { if (e.pointerId === stickId) { stickId = null; stickRaw = 0; setStick(0, 0); } });
  stickEl.addEventListener('touchcancel', () => { stickId = null; stickRaw = 0; setStick(0, 0); }, { passive: true });
  }
  const lookEl = $('.look');
  lookEl.addEventListener('pointerdown', e => { if (lookId !== null) return; lookId = e.pointerId; lastX = downX = e.clientX; lastY = downY = e.clientY; downAt = performance.now(); moved = 0; try { lookEl.setPointerCapture(lookId); } catch {} });
  lookEl.addEventListener('pointermove', e => { if (e.pointerId !== lookId) return;
    if (CITYC) { const d = rightYawLook(e.clientX - lastX, e.clientY - lastY, e.pointerType === 'mouse' ? 'mouse' : 'touch'); dYaw -= d.yaw; dPitch += d.pitch; }   // frame() applies -dYaw: finger right = look right, as in the City
    else { const k = touch ? .0065 : .0045; dYaw += (e.clientX - lastX) * k; dPitch -= (e.clientY - lastY) * k; }
    moved += Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY); lastX = e.clientX; lastY = e.clientY; });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) lookEl.addEventListener(n, e => {
    if (e.pointerId !== lookId) return; lookId = null;
    // a tap (not a drag) on a crew member opens the free NPC chat with them
    if (n === 'pointerup' && moved < 10 && performance.now() - downAt < 450) { const npc = pickNpcAt(e.clientX, e.clientY, e.pointerType === 'touch'); if (npc && String(npc.id).startsWith('bst-')) talk(npc.id); }
  });
  addEventListener('keydown', e => {
    if (!active || document.getElementById('fwCrate')?.open || e.altKey || e.metaKey || e.ctrlKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.code === 'Enter' && e.target.closest?.('#bcBstChip button[data-shipment-reply]')) return;
    if (e.code === 'KeyE' || e.code === 'Enter') { if (!e.repeat) act(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!KEYS[e.code]) return; keys.add(KEYS[e.code]); e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  addEventListener('keyup', e => { if (KEYS[e.code]) keys.delete(KEYS[e.code]); }, true);
  const clearInput = () => { keys.clear(); stickId = lookId = null; stickRaw = 0; dYaw = dPitch = 0; setStick(0, 0); cs?.reset(); };
  addEventListener('blur', clearInput);
  addEventListener('pagehide', clearInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
  lookEl.addEventListener('touchcancel', () => { lookId = null; }, { passive: true });
  { const prev = window.__flightRelease; window.__flightRelease = () => { try { prev?.(); } catch {} clearInput(); }; }
  $('#bcBstLeave').addEventListener('click', e => { e.stopPropagation(); if (active) onExit?.('leave'); });
  for (const ev of ['pointerdown', 'click']) chip.addEventListener(ev, e => e.stopPropagation());

  // ---- prompt chip: one row of buttons in a notify-lane slot (never mid-screen)
  let prompt = null, promptKey = '', placedAt = 0, lastPlace = null;
  function placeChip() {
    const vw = innerWidth, vh = innerHeight; chip.style.visibility = 'hidden';
    let reserved = []; try { reserved = window.__bcNotify?.reserved?.() || []; } catch {}
    for (const el of hud.querySelectorAll('.cap, .tr, .station-track, .stick, .bc-wrun, .shipment-reply')) { const b = el.getBoundingClientRect(); if (b.width > 2 && b.height > 2) reserved.push({ x: b.left, y: b.top, width: b.width, height: b.height }); }
    for (const el of document.querySelectorAll('#bcNotifyLane > .toast, #npcChat:not([hidden]), #bcSwSheet:not([hidden]) .sh')) { const b = el.getBoundingClientRect(); if (b.width > 2 && b.height > 2) reserved.push({ x: b.left, y: b.top, width: b.width, height: b.height }); }
    chip.style.width = 'max-content';
    const w = Math.min(300, vw - 24, chip.scrollWidth + 4 || 220);
    const slot = pickLaneSlot(reserved, { vw, vh, widths: [w, Math.min(w, 240)], aligns: ['center', 'right', 'left'], heightFor: width => { chip.style.width = width + 'px'; return Math.max(44, chip.getBoundingClientRect().height); }, top: 8, bottom: vh - 8 });
    const s = slot || { x: Math.round((vw - w) / 2), y: Math.round(vh * .62) + 8, w };
    lastPlace = { slot, w }; chip.style.transform = `translate(${s.x}px,${s.y}px)`; chip.style.width = s.w + 'px'; chip.style.visibility = ''; placedAt = performance.now();
  }
  const btn = (label, fn, sub = false) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (sub) b.className = 'sub'; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  function setPrompt(p) {
    const key = p ? p.id + ':' + p.label + ':' + (p.crew || '') + ':' + !!p.shipment : '';
    prompt = p;
    if (key !== promptKey) {
      promptKey = key; chip.hidden = !p; chip.replaceChildren();
      if (p?.id === 'lift') for (const s of p.lift.stops) chip.append(btn((s.level > p.lift.level ? '▲ ' : '▼ ') + DECKS[s.level].short, () => ride(s.door)));
      else if (p?.id === 'crew') {
        if (p.shipment) {
          const reply = btn('Shipment follow-up', showShipmentReply);
          reply.dataset.shipmentReply = '1';
          chip.append(reply);
        }
        if (p.act !== 'talk') chip.append(btn(p.label, () => act(p, true)));
        chip.append(btn(p.act !== 'talk' ? 'Talk' : p.label, () => talk(p.crew), p.act !== 'talk'));
      }
      else if (p?.id === 'point') chip.append(btn(p.label, () => act(p)));
      else if (p) chip.append(btn(p.label, () => act(p)));
      if (p) placeChip();
    } else if (p && performance.now() - placedAt > 900) placeChip();
  }
  // Guide text can wrap on resize or advance to a new objective. Re-place
  // the physical action chip against the actual occupied header footprint.
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (active && prompt) placeChip(); }).observe($('.nav-head'));
  function wanted() {
    if (!active || riding || !nav) return null;
    if (window.__npcChatOpen || document.querySelector('#bcSwSheet:not([hidden])')) return null;
    if (window.__datapadOpen || G?.ui.terminalOpen() || G?.ui.dialogueOpen()) return null;
    const target = promptAt(nav, st, crew, G ? STATION_POINTS : []);
    return shipmentLine && target?.crew === 'bst-dock-chief' ? { ...target, shipment: true } : target;
  }
  function talk(id) {
    const cm = crew.find(m => m.id === id); if (!cm) return false;
    if (SAGA && G) {   // the saga gets first say (scripted, works with AI off); otherwise the free NPC chat as before
      G.net.op({ op: 'talk', npc: cm.id }).then(r => { if (!active) return; if (r.ok && r.node && r.view?.saga?.node) openSaga(r.view.saga.node); else openNpcChat({ id: cm.id, name: cm.name, role: cm.role }); });
      return true;
    }
    return openNpcChat({ id: cm.id, name: cm.name, role: cm.role });
  }
  let focusId = null;
  function openSaga(node) {
    closeNpcChat(); clearInput(); setPrompt(null);
    G.ui.openDialogue(node, { onFocus: crewId => { focusId = crewId; }, onClose: () => { focusId = null; }, onEvent: e => { if (e === 'recruited') say('Dax Moreno joined you as a wingman'); if (e === 'companion_left') say('Dax left your wing'); if (e === 'side_offered') say('Dax has something to ask you'); } });
  }
  function openTerm(tab) { if (!G) { say('Trade network is off (?gof=0)'); return; } closeNpcChat(); clearInput(); G.ui.openTerminal('burn-station', { tab }); }
  function act(p = wanted(), preserveAction = false) {
    if (!active || !p) return null;
    if (p.shipment && !preserveAction) { showShipmentReply(); return p; }
    if (p.id === 'lift') ride(p.stop || p.lift.stops[0].door);
    else if (p.id === 'crew') { if (p.act === 'talk') talk(p.crew); else { closeNpcChat(); if (!openFleet?.(p.act)) say('Space War sheets are off (?spacewar=0)'); } }
    else if (p.id === 'ship') onExit?.('ship');
    else if (p.id === 'point') openTerm(p.term);
    return p;
  }
  let sayUntil = 0, sayText = '';
  const say = t => { sayText = t; sayUntil = performance.now() + 3200; capT = 0; };

  // ---- lifts: doors close, short fade while the car moves, doors open on the new deck
  let riding = null, rides = 0;
  async function ride(toDoor) {
    if (riding || !nav) return false;
    const here = liftAt(nav, st.level, st.x, st.z); if (!here) return false;
    const target = rideTarget(nav, toDoor); if (!target) return false;
    riding = { from: here.door, to: toDoor, phase: 'close' }; clearInput(); closeNpcChat(); setPrompt(null);
    await new Promise(r => setTimeout(r, 380));
    await flash(340);
    st = { ...walkState(target), pitch: st.pitch }; bodyYaw = target.yaw; camDist = 1.2; headInit = false; say('Lift · ' + DECKS[target.level].name);
    frame(0); riding.phase = 'open';
    for (const d of doors) if (d.id === toDoor) d.frac = .6;
    unflash(); rides++;
    await new Promise(r => setTimeout(r, 700)); riding = null;
    return true;
  }
  function syncDoors(dt) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), one = V(1, 1, 1), p = V();
    doors.forEach((d, i) => {
      const want = doorOpenTarget(d, active ? st : null, riding); d.frac += (want - d.frac) * Math.min(1, dt * 7);
      q.setFromAxisAngle(up, d.rotY);
      const shift = d.closed + d.frac * (d.open - d.closed);   // leaves slide apart from 0.25 to 0.65 kit units off the door centre
      for (const [k, side] of [[0, -1], [1, 1]]) { p.set(side * shift, 0, 0).applyQuaternion(q).add(V(d.x, d.y, d.z)); m4.compose(p, q, one); leafMeshes[k]?.setMatrixAt(i, m4); }
    });
    for (const im of leafMeshes) im.instanceMatrix.needsUpdate = true;
  }

  // ---- crew + crowd per frame (only the current deck; low tier poses just the nearest few models)
  const npcFrustum = new THREE.Frustum(), npcPV = new THREE.Matrix4(), npcP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpM = new THREE.Matrix4(), one = V(1, 1, 1), tmpP = V();
  function updateNpcs(dt, now) {
    for (const cm of crew) { if (cm.id === focusId && cm.level === st.level) { cm.moving = false; cm.yaw = Math.atan2(st.x - cm.x, -(st.z - cm.z)); continue; }   // the speaker stops and faces you
      const q = npcAt(cm, now, cm.i); cm.moving = q.moving; cm.x = q.x; cm.z = q.z; cm.yaw = q.yaw; }
    // NPC glitch fixes (Dec 7): (1) the nearest-N cut used to swap crew in and out right in front of the camera as you walked;
    // now a crew member on screen stays until it leaves the view (one slack slot), and joins only once its model is mounted
    // (never a bind-pose/T-pose or empty frame); (2) yaw at route corners and the walk/idle blend are damped instead of snapping.
    const near = new Set(nearestIds(crew.filter(m => m.level === st.level), st, MAX_POSED)); let shownN = 0;
    if (dt > 0) { C.updateMatrixWorld(); npcFrustum.setFromProjectionMatrix(npcPV.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse)); }
    for (const cm of crew) {
      const ready = !!cm.w.userData.defaultAvatar?.ready;
      const onScreen = cm.shown && npcFrustum.containsPoint(npcP.set(cm.x + root.position.x, nav.floorY(cm.level) + 1 + root.position.y, cm.z + root.position.z));
      let show = cm.level === st.level && (near.has(cm.id) || (onScreen && shownN < MAX_POSED + 1));
      if (show && !cm.shown && !ready && (cm.wantT = (cm.wantT || 0) + dt) < 6) show = false;   // a missing model file still shows its fallback after 6 s
      if (show) shownN++;
      if (show !== cm.shown) { cm.shown = show; cm.w.visible = show; if (show) { cm.yawS = cm.yaw; cm.ampS = cm.moving ? 1 : 0; cm.w.userData.avatarTime = now; } }
      if (!show) continue;
      cm.ph += dt * (cm.moving ? (cm.speed || 1) * 2.2 : 0);
      const dy = Math.atan2(Math.sin(cm.yaw - cm.yawS), Math.cos(cm.yaw - cm.yawS)); cm.yawS += dy * (1 - Math.exp(-dt * 7));
      cm.ampS += ((cm.moving ? 1 : 0) - cm.ampS) * (1 - Math.exp(-dt * 6));
      cm.w.position.set(cm.x, nav.floorY(cm.level), cm.z); cm.w.rotation.set(0, -cm.yawS, 0);   // walker models face -z at rotation 0
      poseWalker(cm.w, cm.ph, cm.ampS, now, false, cm.ampS > .5 ? (cm.speed || 1) * cm.ampS : 0, false, null);
    }
    for (const { im, anim, stride, members } of crowdMeshes.values()) {
      let n = 0;
      for (const npc of members) {
        if (npc.level !== st.level) continue;
        const q = npcAt(npc, now, npc.idx); npc.x = q.x; npc.z = q.z;
        if (q.moving) npc.ph += dt * (npc.speed || 1) / stride;
        tmpQ.setFromEuler(tmpE.set(0, Math.PI - q.yaw, 0));   // citizen meshes face +z at rotation 0
        tmpM.compose(tmpP.set(q.x, nav.floorY(npc.level), q.z), tmpQ, one); im.setMatrixAt(n, tmpM);
        anim.array[n * 2] = npc.ph; anim.array[n * 2 + 1] = q.moving ? 1 : 0; n++;
      }
      im.count = n; im.instanceMatrix.needsUpdate = true; anim.needsUpdate = true;
    }
  }
  // talkable crew for npc-chat.mjs (tap picking uses world coordinates)
  const chatSource = () => active && nav ? crew.filter(m => m.level === st.level).map(m => ({ id: m.id, name: m.name, role: m.role, x: m.x + root.position.x, y: nav.floorY(m.level) + root.position.y, z: m.z + root.position.z })) : [];
  (window.__npcChatSources = window.__npcChatSources || []).push(chatSource);

  // ---- enter / exit
  let lamp = null, lampSaved = null, slots = [], active = false, saved = null, st = walkState(SPAWN), camDist = 0, bodyHidden = false, fps = 0, bodyYaw = SPAWN.yaw, phase = 0;
  async function enter() {
    if (active) return;
    await flash(360); await ready;
    if (!nav) { unflash(); throw new Error(error || 'interior failed to load'); }
    enableLights(); layerAll();
    saved = { mask: C.layers.mask, near: C.near, far: C.far, fov: C.fov, up: C.up.clone(), bokeh: c.bokeh ? c.bokeh.enabled : false, paused: !!window.__cityPaused };
    C.layers.set(STATION_LAYER); C.near = .05; C.far = 2500; C.fov = 68; C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = false;
    lamp = c.avatar?.userData?.pl || null;   // the City avatar's own PointLight (always in the scene) as a warm lamp near the player
    if (lamp) { lampSaved = { i: lamp.intensity, c: lamp.color.getHex(), d: lamp.distance }; lamp.layers.enable(STATION_LAYER); }
    slots = (c.lightSlots || []).map(l => ({ l, i: l.intensity, c: l.color.getHex(), d: l.distance, p: l.position.clone() }));
    for (const s of slots) s.l.layers.enable(STATION_LAYER);
    shipmentLine = getShipmentReply?.() || null;
    root.visible = true; st = walkState(SPAWN); bodyYaw = SPAWN.yaw; camDist = 0; headInit = false; clearInput();
    document.body.classList.add('bc-bst'); hud.classList.add('on'); active = true; window.__bstInside = true;
    berthClock=0; void berth?.update(true,parkedHull());
    gofLoad.then(g => { if (g && active) g.net.op({ op: 'dock', station: 'burn-station' }); });
    window.__cityPaused = true;
    frame(1 / 60);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
    unflash();
  }
  function exit() {
    if (!active) return;
    shipmentLine = null; clearShipmentReply();
    active = false; berth?.clear(); window.__bstInside = false; root.visible = false; setPrompt(null); clearInput(); closeNpcChat();
    focusId = null; focusK = 0; pad?.setContext(null); try { mmo?.()?.idle?.(); } catch {}
    if (G) { G.ui.closeTerminal(); G.ui.closeDialogue(true); G.net.op({ op: 'undock' }); }
    C.layers.mask = saved.mask; C.near = saved.near; C.far = saved.far; C.fov = saved.fov; C.up.copy(saved.up); C.updateProjectionMatrix();
    if (c.bokeh) c.bokeh.enabled = saved.bokeh;
    if (lamp && lampSaved) { lamp.intensity = lampSaved.i; lamp.color.setHex(lampSaved.c); lamp.distance = lampSaved.d; lamp = null; }
    for (const s of slots) { s.l.intensity = s.i; s.l.color.setHex(s.c); s.l.distance = s.d; s.l.position.copy(s.p); } slots = [];
    document.body.classList.remove('bc-bst'); hud.classList.remove('on');
    window.__cityPaused = saved.paused;
    fade.classList.add('on'); unflash();
  }

  // ---- per frame
  const camW = V(), lookW = V(), focusCam = V(), focusLook = V(); let focusK = 0;
  let berthClock=0;
  let hemi = null, amb = null, t = 0, capT = 0, lastCap = '', layerT = 0, sheetOpen = false;
  const headS = V(), headT = V(); let headInit = false;   // damped head position: removes collision-slide jitter, no look lag
  for (const o of S.children) { if (o.isHemisphereLight) hemi = o; else if (o.isAmbientLight) amb = o; }
  const SLOT_SPOTS = { 0: [[-7, 6, -11.2, 0xbfe8ff], [-7, 6, 6, 0xffd8b0]], 1: [[-5.2, 2.9, 9.4, 0xffa860], [-15.8, 2.9, 12, 0x9fd8ff]], 2: [[-10.5, 2.9, 8, 0xc8dcff], [-4.5, 2.9, 4, 0xffc890]] };
  // datapad context (map + objectives + stats); the HUD objective line + guide arrow live in the caption
  const liftsFor = (from, to) => { for (const L of LIFTS) { const a = L.doors.find(d => nav.doors.get(d)?.level === from), b = L.doors.find(d => nav.doors.get(d)?.level === to); if (a && b) return liftStand(nav.doors.get(a)); } return null; };
  let padBase = null;
  function drawBase(g, level, fit) {   // walkable cells of the deck from the baked nav grid, as amber glass
    const L = nav.levels.get(level); if (!L) return; g.fillStyle = '#ff9a4a2e';
    const step = 2; for (let j = 0; j < L.h; j += step) for (let i = 0; i < L.w; i += step) { const x = L.x0 + (i + .5) * L.cell, z = L.z0 + (j + .5) * L.cell; if (!nav.walk(level, x, z)) continue; const q = fit.to(x - L.cell, z - L.cell); const sz = Math.max(1.5, fit.k * L.cell * step); g.fillRect(q.u, q.v, sz, sz); }
  }
  function padFrame() {
    if (!pad) return;
    const v = G?.net.gofView?.(), sg = v?.saga && SAGA ? v.saga.objectives : [];
    pad.setContext({ area: AREA.id, title: 'Burn Station · ' + DECKS[st.level].short, pose: { level: st.level, x: st.x, z: st.z, yaw: st.yaw }, slot: hud.querySelector('.tr'), track: $('.station-track'), drawBase, lifts: liftsFor,
      saga: sg, missions: (v?.missions || []).map(m => ({ ...m })), done: { sela: !!v?.saga && v.saga.obj !== 'm1' },
      idle: v ? 'Market on the Commons · mission board on the Command deck' : '',
      align: v?.saga && SAGA ? { value: v.saga.align, label: v.saga.label } : null,
      stats: { lines: v ? [[`${v.credits.toLocaleString()} credits`, `Earned today ${v.day.earned}/${v.day.caps.earned}`], [`${v.stats.name} · ${v.stats.cls}`, `Hull ${v.stats.hull} · shield +${v.stats.shield} · gun ×${v.stats.dps} · engine ×${v.stats.speed}`],
        [`Cargo ${v.used}/${v.stats.cargo}`, Object.entries(v.cargo).map(([k, n]) => `${k} ×${n}`).join(' · ') || 'empty'],
        [v.faction ? `Faction · ${v.tag}` : 'No faction yet', v.factions.map(f => `${f.name} ${f.rep}`).join(' · ')],
        ...(v.saga?.comp?.recruited ? [[`Companion · Dax Moreno`, `Approval ${v.saga.comp.approval}`]] : [])] : [['Connecting to the station network…']] } });
  }
  function frame(dt) {
    if (!active || !nav) return;
    dt = Math.min(dt, .1); t += dt;
    window.__cityPaused = true;
    if (hemi) hemi.intensity = .85; if (amb) amb.intensity = .45;
    if (dYaw || dPitch) { st = look(st, -dYaw, dPitch); dYaw = dPitch = 0; }
    const chatting = !!(document.getElementById('fwCrate')?.open || window.__npcChatOpen || window.__stationLogOpen || window.__datapadOpen || G?.ui.terminalOpen() || G?.ui.dialogueOpen() || document.querySelector('#bcSwSheet:not([hidden])'));
    if (chatting !== sheetOpen) { sheetOpen = chatting; hud.classList.toggle('sheet', chatting); if (chatting) clearInput(); }
    const stX = cs ? cs.x : stick[0], stY = cs ? cs.forward : stick[1];
    const ix = chatting || riding ? 0 : (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stX, iy = chatting || riding ? 0 : (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) + stY;
    st = stepWalk(nav, st, { x: ix, y: iy, run: keys.has('run') || (cs ? cs.run : stickRaw > .92) }, dt);
    if((berthClock-=dt)<=0){berthClock=.35;
      const near=st.level===0&&Math.hypot(st.x-SHIP_BLOCK.x,st.z-SHIP_BLOCK.z)<55;
      void berth?.update(near,near?parkedHull():null);
    }
    // body: faces where it walks, idles facing the camera's way
    const want = headingOf(st.vx, st.vz, bodyYaw); let dy = want - bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); bodyYaw += dy * (1 - Math.exp(-dt * 10));
    phase += dt * st.speed * 1.9;
    walker.position.set(st.x, nav.floorY(st.level), st.z); walker.rotation.set(0, -bodyYaw, 0);
    poseWalker(walker, phase, Math.min(1, st.speed / 2), t, st.speed > 4, st.speed, false, null);
    if ((layerT -= dt) <= 0) { layerT = .5; root.traverse(o => o.layers.set(STATION_LAYER)); }   // models mount asynchronously
    if (lamp) { lamp.color.setHex(0xffe6c8); lamp.intensity = 2.2; lamp.distance = 9; root.localToWorld(lamp.position.set(st.x, nav.floorY(st.level) + 2.4, st.z)); }
    (SLOT_SPOTS[st.level] || []).forEach(([x, y, z, col], k) => { const s = slots[k]; if (!s) return; s.l.color.setHex(col); s.l.intensity = 3; s.l.distance = 18; root.localToWorld(s.l.position.set(x, nav.floorY(st.level) + y, z)); });
    // camera
    const cam = cameraFor(nav, st);
    camDist = cam.dist < camDist ? cam.dist : camDist + (cam.dist - camDist) * (1 - Math.exp(-dt * 5));   // pull in at once (walls), ease back out
    headT.set(cam.head.x, cam.head.y, cam.head.z);
    if (!headInit || headS.distanceToSquared(headT) > 4) { headS.copy(headT); headInit = true; } else headS.lerp(headT, 1 - Math.exp(-dt * 22));
    const sx = headS.x - headT.x, sy = headS.y - headT.y, sz = headS.z - headT.z;
    const hide = camDist < .6; if (hide !== bodyHidden) { bodyHidden = hide; setWalkerBodyHidden(walker, hide); }
    const k = cam.dist > 1e-3 ? camDist / cam.dist : 0;
    camW.set(cam.head.x + (cam.pos.x - cam.head.x) * k + sx, cam.head.y + (cam.pos.y - cam.head.y) * k + sy, cam.head.z + (cam.pos.z - cam.head.z) * k + sz).add(root.position);
    lookW.set(cam.head.x + sx + Math.sin(st.yaw) * Math.cos(st.pitch) * 6, cam.head.y + sy + Math.sin(st.pitch) * 6, cam.head.z + sz - Math.cos(st.yaw) * Math.cos(st.pitch) * 6).add(root.position);
    C.position.copy(camW); C.up.set(0, 1, 0); C.lookAt(lookW);
    const fc = focusId && crew.find(m => m.id === focusId && m.level === st.level);
    if (fc) {   // KOTOR close-up: over the player's shoulder onto the speaker's face, eased in
      const fy = nav.floorY(fc.level), ax = fc.x - st.x, az = fc.z - st.z, l = Math.hypot(ax, az) || 1, ux = ax / l, uz = az / l;
      focusCam.set(fc.x - ux * 1.55 + uz * .45, fy + 1.72, fc.z - uz * 1.55 - ux * .45).add(root.position);
      focusLook.set(fc.x, fy + 1.15, fc.z).add(root.position);   // face sits in the upper half, above the dialogue box
      focusK = Math.min(1, focusK + dt * 2.5);
    } else focusK = Math.max(0, focusK - dt * 3);
    if (focusK > 0) { const e = focusK * focusK * (3 - 2 * focusK); C.position.lerp(focusCam, e); C.lookAt(focusLook.lerp(lookW, 1 - e)); }
    if (Math.abs(C.fov - 68) > .01) { C.fov = 68; C.updateProjectionMatrix(); }
    sky.position.set(st.x, 0, st.z);
    updateNpcs(dt, Date.now() / 1000);
    syncDoors(dt);
    padFrame();
    const tracked = !!(pad && document.getElementById('bcPadTrack')?.textContent);
    if (capHint.hidden !== tracked) capHint.hidden = tracked;
    setPrompt(wanted());
    try { mmo?.()?.walk?.(dt, { level: st.level, x: st.x, z: st.z, yaw: bodyYaw, moving: st.speed > .3 }, { root, floorY: l => nav.floorY(l), low }); } catch (e) { if (!api.mmoError) api.mmoError = String(e).slice(0, 200); }
    if ((capT -= dt) <= 0) {
      capT = .25; const now = performance.now(), name = now < sayUntil ? sayText : 'Burn Station · ' + areaAt(st.level, st.x, st.z);
      if (name !== lastCap) { lastCap = name; capName.textContent = name; capHint.textContent = HINT; }
    }
    if (dt > 0) fps = fps ? fps * .9 + (1 / dt) * .1 : 1 / dt;
  }
  (window.__preRender = window.__preRender || []).push(dt => { try { if (active) frame(dt); } catch (e) { if (!api.error) { api.error = String(e && e.stack || e).slice(0, 300); console.warn('burn station interior', e); } } });

  const api = {
    root, ready, enter, exit, act, ride, talk, layer: STATION_LAYER, error: null,
    shipmentDeck: () => active && !riding && st.level === 0 ? { floorY: nav.floorY(0), near: Math.hypot(st.x + 7, st.z - 3.45) <= 5 } : null,
    get active() { return active; },
    state: () => ({ active, level: st.level, deck: DECKS[st.level]?.name, area: nav ? areaAt(st.level, st.x, st.z) : '', x: +st.x.toFixed(2), z: +st.z.toFixed(2), yaw: +st.yaw.toFixed(2), pitch: +st.pitch.toFixed(2),
      speed: +st.speed.toFixed(2), bumps: st.bumps, dist: +st.dist.toFixed(1), prompt: wanted(), riding: !!riding, rides, camDist: +camDist.toFixed(2), bodyHidden,
      crew: crew.map(m => ({ id: m.id, level: m.level, x: +m.x.toFixed(2), z: +m.z.toFixed(2), shown: m.shown, ready: !!m.w.userData.defaultAvatar?.ready })),
      crowd: [...crowdMeshes.values()].reduce((a, m) => a + m.im.count, 0), crowdModels: crowdMeshes.size, ...(berth?.state()||{ship:false,shipHull:null}),
      doors: doors.map(d => ({ id: d.id, open: +d.frac.toFixed(2) })), calls: c.R?.info?.render?.calls, programs: c.R?.info?.programs?.length, fps: Math.round(fps), place: lastPlace, error: api.error || error }),
    // test hooks (city-space passes these through only behind ?stationtest=1 / ?debug=1)
    tp: test ? (level, x, z, yaw = st.yaw, pitch = st.pitch) => { const p = nearestFit(nav, level, x, z) || { x, z }; st = { ...walkState({ level, x: p.x, z: p.z, yaw }), pitch }; bodyYaw = yaw; camDist = 0; headInit = false; return api.state(); } : undefined,
    shipment: test ? () => {
      const scene = root.getObjectByName('final-shipment');
      return scene ? { clinicOpen: scene.getObjectByName('clinic-hatch').getObjectByName('hatch').position.y > 2.9,
        shuttleOpen: scene.getObjectByName('cold-route-airlock').getObjectByName('hatch').position.y > 2.9,
        delivered: !scene.getObjectByName('medicine-crate').visible } : null;
    } : undefined,
    look: test ? (yaw, pitch) => { st = { ...st, yaw, pitch }; return true; } : undefined,
    stick: test ? (x, y) => { if (cs) cs.set(x, -y); else { stickRaw = Math.hypot(x, y); setStick(x, y); } return true; } : undefined,
    input: test ? () => ({ controls: cs ? 'city' : 'classic', keys: [...keys], stick: cs ? [cs.x, cs.forward] : [...stick], run: cs ? cs.run : null, stickId, lookId, sheet: sheetOpen }) : undefined,
    cam: test ? () => ({ x: C.position.x, y: C.position.y, z: C.position.z }) : undefined,
    term: test ? tab => openTerm(tab) : undefined, focus: () => focusId, pad: () => pad,
    crewAt: test ? id => { const m = crew.find(x => x.id === id); return m && { level: m.level, x: m.x, z: m.z, world: { x: m.x + root.position.x, y: nav.floorY(m.level) + root.position.y + 1, z: m.z + root.position.z } }; } : undefined,
  };
  return api;
}

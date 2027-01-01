// Space War runtime: real-time dogfights + squadron for Orbital Frontier (rules in space-combat-core.mjs, sheets in space-fleet-ui.mjs).
// Rendering budget: 4 main instanced draws (allies, enemies, bolts, flashes), optional cosmetic tractor draw, 2 programs (one lit + one basic), warmed with
// compileAsync at load; no lights are added (the City's lights already have the space layer enabled). Kill switch: ?spacewar=0.
import { keyNames, matchesSpaceKey, SPACE_SETTINGS_EVENT, spaceSettings } from '../js/space-control-settings.mjs';
import * as THREE from 'three';
import { createWreckTractor } from './wreck-tractor.mjs';
import { flightAudio } from './flight-audio.mjs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as W from './space-combat-core.mjs';
import { guardStorage } from '../js/safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)
import { CREW_ROSTER, awardWingXp, pilotProgress } from './pilot-crew.mjs';
import { loadRaceModels, resolveModel } from './race-models.mjs';
import { flightCourse } from './free-flight.mjs';
import { createFleetUi } from './space-fleet-ui.mjs';
import { SHIP_MODELS_ON, ALLY_MODEL, ENEMY_MODEL, HULL_MODEL, loadShipModels , applyNoseM } from './space-ship-models.mjs';
// ?spacehits=0 = the old class-sphere bolt test (hull boxes are on by default; server/space-patrol.js always uses them)
try { if (new URLSearchParams(location.search).get('spacehits') === '0') W.HITS.box = false; } catch {}
// ?weapontypes=0 = every gun fires the classic bolt (plasma / acid / beam items still sell and fit, they just shoot bolts)
try { if (new URLSearchParams(location.search).get('weapontypes') === '0') W.WEAPONS.on = false; } catch {}
// ?aimfix=0 = AI gunners aim like before Dec 10 2026 (perfect lead + tiny wobble; see AIM in space-combat-core.mjs)
try { if (new URLSearchParams(location.search).get('aimfix') === '0') W.AIM.on = false; } catch {}
// per weapon type: bolt instance scale (x/y, z) + colour; the beam draws two stretched bolt instances (glow + core)
const SHOT_LOOK = { plasma: [3.4, .6, 0xd07bff], acid: [2.5, .32, 0x9dff3a], beam: [3.2, 1, 0xff7a3c] };
const TK = W.WTYPE_IDS;
import { createHoldSet } from '../js/flight-input-core.mjs';
// Dec 27 2026 (Derrik): space eggs (chicken followers), RACC raccoon wingmen, pop-up encounter pockets, combat log
import { RACC_MAX, RACC_WING, RACC_WIRE_CLS, RACC_COLOR, RACC_DOWN_MS, raccoonCombat, raccoonCount, flagOn } from './space-escorts-core.mjs';
import { POCKETS, TRIGGER_R, COOLDOWN_MS, pocketNear, pocketTypes, pocketReady, encountersOn } from './space-encounters-core.mjs';
import { foeLevel, con as conOf } from './combat-log-core.mjs';
import { createCombatLogPanel } from './combat-log.mjs';
import { createSpaceEggs } from './space-eggs.mjs';
import { installHudStyle } from './space-hud-style.mjs';
import { SPACE_FX_ON, flashMaterial, boltMaterial, boltGeometry, flashGeometry, embers } from './space-fx.mjs';
const RACCOONS_ON = flagOn('raccoons'), ENCOUNTERS_ON = encountersOn();

const MAX_ALLIES = 13, MAX_FOES = W.MAX_ENEMIES, MAX_FLASH = 40;   // 40 (was 24): AI muzzle flashes share the pool (Dec 10 2026)
// muzzle flashes on every gun (AI + your pulse bolts); ?aimfix=0 turns them off with the old aim
let MUZZLE = true; try { if (new URLSearchParams(location.search).get('aimfix') === '0') MUZZLE = false; } catch {}
const fmt = n => Math.round(n).toLocaleString('en-US');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ICON = { fighter: '▲', interceptor: '➤', gunship: '■', support: '✚', raccoon: '◆' };
const hex = c => '#' + c.toString(16).padStart(6, '0');

function craftGeometry() {
  // one merged hull (tip toward -Z): fuselage cone, swept wings, twin burners
  const parts = [];
  const body = new THREE.ConeGeometry(4.2, 20, 6); body.rotateX(-Math.PI / 2); parts.push(body);
  for (const s of [-1, 1]) {
    const wing = new THREE.BoxGeometry(10, 1.2, 6); wing.rotateZ(s * -.2); wing.translate(s * 6, -.6, 3.5); parts.push(wing);
    const burner = new THREE.CylinderGeometry(1.5, 2.2, 3.6, 6); burner.rotateX(Math.PI / 2); burner.translate(s * 3.8, 0, 9); parts.push(burner);
  }
  const g = mergeGeometries(parts.map(p => p.toNonIndexed())); g.computeVertexNormals(); return g;
}

const CSS = `
#bcSw{position:fixed;inset:0;pointer-events:none;z-index:46;color:#e2f6ff;font:600 12px/1.25 system-ui;display:none}
body.bc-space.bc-sw #bcSw{display:block}body:not(.bc-sw-on) #bcSw>:not(.chip){display:none!important}
#bcSw [hidden]{display:none!important}
#bcSw button{pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;font:inherit;color:inherit;background:#06141ecc;border:1px solid #6fd8ff88;border-radius:10px;cursor:pointer}
#bcSw .vit{position:absolute;left:max(10px,env(safe-area-inset-left));top:calc(env(safe-area-inset-top) + 8px);display:grid;gap:3px;padding:6px 8px;border-radius:9px;background:#040d15a8;min-width:96px}
#bcSw .bar{height:5px;width:96px;border-radius:3px;background:#ffffff1c;overflow:hidden}#bcSw .bar i{display:block;height:100%;width:var(--v,100%);border-radius:3px;transition:width .15s}
#bcSw .bar.h i{background:linear-gradient(90deg,#ff5d4a,#ffb15c)}#bcSw .bar.s i{background:linear-gradient(90deg,#38c6ff,#9ff4ff)}
#bcSw .cr{font:700 11px system-ui;letter-spacing:.02em;color:#bfe9ff;white-space:nowrap}
#bcSw .wings{display:flex;gap:3px;min-height:0}#bcSw .wings b{font:700 11px/14px system-ui;width:15px;height:15px;text-align:center;border-radius:4px;background:#ffffff14;opacity:var(--o,1)}
#bcSw .wings b.down{filter:grayscale(1);opacity:.4;text-decoration:line-through}
#bcSw .feed{display:grid;gap:1px;font:600 11px system-ui;color:#ffe09a;max-width:min(62vw,300px)}#bcSw .feed span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcSw .tac{position:absolute;left:max(12px,env(safe-area-inset-left));bottom:calc(env(safe-area-inset-bottom) + 262px);display:flex;flex-direction:column-reverse;gap:5px}
#bcSw .tac>button{min-height:42px;padding:0 12px;font:700 12px system-ui;text-align:left}
#bcSw .tac .menu{display:flex;flex-direction:column;gap:4px}#bcSw .tac .menu button{min-height:40px;padding:0 12px;white-space:nowrap;text-align:left}
#bcSw .tac .menu button[aria-pressed=true]{background:#14465acc;border-color:#9ff4ff}
#bcSw .tac kbd{font:600 10px system-ui;opacity:.6;margin-left:6px}
#bcSw .tac .s{display:none}@media(max-width:600px),(pointer:coarse){#bcSw .tac .l,#bcSw .tac kbd{display:none}#bcSw .tac .s{display:inline}#bcSw .tac .menu button{min-width:92px}}
#bcSw .wpn{position:absolute;right:max(12px,env(safe-area-inset-right));bottom:calc(env(safe-area-inset-bottom) + 200px);width:116px;height:116px}
#bcSw .wpn .fire{position:absolute;right:0;bottom:0;width:66px;height:66px;border-radius:50%;font:800 13px system-ui;background:#3a0d0dcc;border-color:#ff8a7a}
#bcSw .wpn .fire.on{background:#7a1a14ee}
#bcSw .wpn .fire.wt{font-size:10.5px;letter-spacing:0;padding:0}
#bcSw .wpn .fire.beam{background:conic-gradient(#ff8a3cdd var(--heat,0deg),#3a0d0dcc 0)}#bcSw .wpn .fire.hot{border-color:#ffd27a;animation:bcSwHot .3s steps(2) infinite}
@keyframes bcSwHot{50%{opacity:.55}}
#bcSw .wpn .sp{position:absolute;left:0;bottom:2px;width:44px;height:44px;border-radius:50%;font:800 15px system-ui;background:conic-gradient(#9ff4ff55 var(--cd,360deg),#06141ecc 0)}
#bcSw .wpn .tg{position:absolute;right:15px;top:0;width:40px;height:40px;border-radius:50%;font:700 11px system-ui}
#bcSw .mk{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border:1.5px solid currentColor;transform-origin:center;opacity:.85}
#bcSw .mk.calm{opacity:.45;border-style:dashed}
#bcSw .mk.hit{color:#fff!important;border-color:#fff!important;box-shadow:0 0 8px #fff}
#bcSw .mk.tgt{width:34px;height:34px;margin:-17px 0 0 -17px;border:2px solid #ff4d4d;border-radius:4px}
#bcSw .mk .hp{position:absolute;left:0;right:0;bottom:-6px;height:3px;background:#ffffff30}#bcSw .mk .hp i{display:block;height:100%;width:var(--v,100%);background:#ff6a5a}
#bcSw .arrow{position:absolute;left:0;top:0;width:0;height:0;border:9px solid transparent;border-left:14px solid #ff4d4d;margin:-9px 0 0 -7px}
#bcSw .dmg{position:absolute;inset:0;box-shadow:inset 0 0 70px #ff2a1a;opacity:0;transition:opacity .25s}
#bcSw .chip{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 76px);min-height:42px;padding:0 16px;font:700 13px system-ui;white-space:nowrap;border-color:#9fd8ff}
/* minimal space HUD polish (only while Space War runs) */
body.bc-space.bc-sw [data-hz-zone]:not(#bcNotifyLane),body.bc-space.bc-sw #recap,body.bc-space.bc-sw #music,body.bc-space.bc-sw #cityChat,body.bc-space.bc-sw #touch,body.bc-space.bc-sw #hud,body.bc-space.bc-sw #btns{display:none!important}
body.bc-sw-on #bcOrbital .of-brief,body.bc-sw-on #bcOrbital .of-controls>select:first-child,body.bc-sw-on #bcOrbital .of-controls.of-nav-body{display:none!important}
body.bc-sw-on #bcOrbital .of-controls{bottom:calc(env(safe-area-inset-bottom) + 192px);gap:4px;width:min(330px,calc(100vw - 150px))}
body.bc-sw-on #bcOrbital .of-controls button{min-height:38px;font-size:12px;padding:4px 10px}
body.bc-sw-on #bcOrbital .of-controls p{font:600 11px system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.bc-sw-on #bcOrbital .of-blip{font-size:11px;padding:2px 6px}
body.bc-space.bc-sw #bcSpaceHud .top{top:calc(env(safe-area-inset-top) + 8px);padding:4px 10px;border-radius:9px;max-width:min(calc(100vw - 150px),340px);background:#040d15a8;border-color:#43eaff33}
body.bc-sw-on #bcSpaceHud .top{left:auto;right:max(10px,env(safe-area-inset-right));transform:none;text-align:right}
body.bc-space.bc-sw #bcSpaceHud .top b{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}body.bc-space.bc-sw #bcSpaceHud .top small{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.bc-sw-on #bcSpaceHud .pilot-select{top:calc(env(safe-area-inset-top) + 56px);width:min(210px,56vw)}
body.bc-sw-on #bcSpaceHud .pilot-select select{min-height:44px;font-size:13px;padding:2px 8px;background:#06141ecc;border-color:#43eaff88}
body.bc-sw-on #bcSpaceHud #bcSpCue{font-size:11px;padding:2px 6px}
body.bc-sw-on #bcSpaceHud .pilot label{font-size:11px;padding:1px 6px;justify-self:end;background:none}body.bc-sw-on #bcSpaceHud .pilot-steer>span{display:none}
body.bc-space.bc-sw #bcSpaceHud .ret{min-height:44px;font-size:12px;padding:4px 12px}
body.bc-sw-fight #bcOrbital .of-controls,body.bc-sw-fight #bcSpaceHud .top,body.bc-sw-fight #bcSpaceHud .pilot-select,body.bc-sw-fight #bcSpaceHud .ret,body.bc-sw-fight #bcOrbital .of-blip{display:none!important}
/* Dec 27 2026: on phones the status card's caption lines ("+68 cr · victory") widened it under the top-right flight card (.top starts at 162 px); cap them while that card shows */
@media(max-width:440px){body.bc-sw-on:not(.bc-sw-fight) #bcSw .feed{max-width:128px}}
@media(min-width:900px){#bcSw .wpn{bottom:calc(env(safe-area-inset-bottom) + 190px)}#bcSw .tac{bottom:calc(env(safe-area-inset-bottom) + 220px)}}
`;

export function createSpaceWar({ city, root, layer, frontier, test = false }) {
  const { R, S, C } = city, audio = flightAudio(city);
  let save = W.createSave((() => { try { return JSON.parse(guardStorage(localStorage).getItem(W.SAVE_KEY) || 'null'); } catch { return null; } })());
  const store = () => { try { guardStorage(localStorage).setItem(W.SAVE_KEY, JSON.stringify(save)); } catch {} };
  const now = () => Date.now();
  const credits = () => frontier.market.credits;
  const setCredits = n => frontier.setMarket({ ...frontier.market, credits: Math.max(0, Math.round(n)) });

  // ---------- 3D: 4 instanced draws ----------
  const group = new THREE.Group(); group.name = 'space_war'; root.add(group);
  let quiet = false;   // Galaxy on Fire systems (gof.mjs): no Burn-system zone patrols while away from it
  const geo = craftGeometry();
  const lit = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .35, roughness: .55, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); group.add(o); return o; };
  const allies = inst(geo, lit, MAX_ALLIES), foes = inst(geo, lit, MAX_FOES);
  // ?spacefx=0: flat boxes + flat balls (the shared glow material); otherwise glowing tapered bolts + soft fireballs (space-fx.mjs), 2 programs warmed below
  const fxLow = !!(city.MOBILE || city.TIER === 'low'), fxFlash = SPACE_FX_ON ? flashMaterial(THREE) : glow;
  const boltGeo = SPACE_FX_ON ? boltGeometry(THREE, fxLow) : new THREE.BoxGeometry(.9, .9, 22), bolts = inst(boltGeo, SPACE_FX_ON ? boltMaterial(THREE) : glow, W.MAX_BOLTS + 24);   // + beams (2 per beam, yours + 8 shared)
  const flashes = inst(SPACE_FX_ON ? flashGeometry(THREE, fxLow) : new THREE.IcosahedronGeometry(1, 1), fxFlash, MAX_FLASH);
  // ?tractor=0 = no wreck tractor effect (cosmetic only: no loot, credit or wallet hooks)
  const tractor = (()=>{try{return new URLSearchParams(location.search).get('tractor')!=='0';}catch{return true;}})() ? createWreckTractor({THREE, root:group, layer}) : { add(){ return false; }, frame(){}, reset(){}, stats: () => null };
  let tractorSystem;
  group.traverse(o => o.layers.set(layer));
  const RACC_TINT = new THREE.Color(0xffffff).lerp(new THREE.Color(RACC_COLOR), .55), WHITE = new THREE.Color(0xffffff);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), T = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3(), T2 = new THREE.Vector3(), COL = new THREE.Color();
  // warm both programs now, while nothing is fighting (tip 25: no mid-session program links)
  allies.count = foes.count = bolts.count = flashes.count = 1;
  try { R.compileAsync(group, C, S).catch(() => {}).finally(() => { allies.count = foes.count = bolts.count = flashes.count = 0; }); }
  catch { allies.count = foes.count = bolts.count = flashes.count = 0; }
  // ---------- open-source ship models (space-ship-models.mjs; ?shipmodels=0 keeps the procedural hull above) ----------
  // One InstancedMesh per model type (4 ally classes + 6 enemy types; only types in the fight draw), 2 shared programs,
  // compiled with compileAsync BEFORE they replace the procedural meshes, so nothing links mid-fight.
  let ships = null, pendingShips = null;
  const shipInfo = { status: SHIP_MODELS_ON ? 'loading' : 'off', lo: !!(city.MOBILE || city.TIER === 'low'), error: null, programs: 0 };
  if (SHIP_MODELS_ON) Promise.all([loadShipModels({ lo: shipInfo.lo }), loadRaceModels({ lo: shipInfo.lo }).catch(() => new Map())]).then(([{ models }, raceModels]) => {
    const mg = new THREE.Group(); mg.name = 'space-war-ships'; group.add(mg);
    const mk = (id, n) => { const m = resolveModel(id, models, raceModels), o = new THREE.InstancedMesh(m.geometry, m.material, n); o.name = 'sw-' + id; o.frustumCulled = false;
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); o.count = 1; o.layers.set(layer); o.userData.model = id; mg.add(o); return o; };
    const ally = Object.fromEntries(Object.entries(ALLY_MODEL).map(([cls, id]) => [cls, mk(id, MAX_ALLIES)]));
    const foe = Object.fromEntries(Object.entries(ENEMY_MODEL).map(([t, id]) => [t, mk(id, MAX_FOES)]));
    const hulls = Object.fromEntries(Object.entries(HULL_MODEL).map(([h, id]) => [h, mk(id, 1)]));
    let n0 = 0;
    const done = () => {
      const list = [...Object.values(ally), ...Object.values(foe)];
      for (const o of list) { o.count = 0; o.visible = false; }
      for (const o of Object.values(hulls)) mg.remove(o);
      frontier.setHullModels?.(hulls);
      allies.count = foes.count = 0; allies.visible = foes.visible = false;
      ships = { ally, foe, list, byFaction: Object.fromEntries(Object.entries(W.ENEMIES).map(([t, e]) => [e.faction, foe[t]])) };
      shipInfo.status = 'ready'; shipInfo.programs = (R.info.programs?.length || 0) - n0;
    };
    // compile with the live camera while it renders the space layer (same light set as in flight → same program hash);
    // frame() starts it, so a load that lands while docked/in the City waits for the next space frame
    pendingShips = () => { n0 = R.info.programs?.length || 0; let p; try { p = R.compileAsync(mg, C, S); } catch (e) { p = Promise.reject(e); }
      return p.then(done, e => { mg.removeFromParent(); shipInfo.status = 'failed'; shipInfo.error = String(e && e.message || e).slice(0, 160); }); };
  }).catch(e => { shipInfo.status = 'failed'; shipInfo.error = String(e && e.message || e).slice(0, 160); });
  const flashList = []; let muzzleN = 0;
  const flash = (at, color, size, life = .45) => { if (flashList.length >= MAX_FLASH) flashList.shift(); flashList.push({ at: { ...at }, color, size, life, t: 0 }); };
  // kill explosions (size ≥ 18): the fireball plus ember debris flung outward (same flash pool, ≤ 5 per blast)
  let emberSeed = 1;
  const blast = (at, color, size, life) => { flash(at, color, size, life); if (!SPACE_FX_ON || size < 18) return;
    for (const e of embers(size, emberSeed++, fxLow ? 3 : 5)) { if (flashList.length >= MAX_FLASH) flashList.shift(); flashList.push({ at: { x: at.x, y: at.y, z: at.z }, v: [e.dx * e.speed, e.dy * e.speed, e.dz * e.speed], color: e.color, size: e.size, life: e.life, t: 0 }); } };
  // space eggs: Space War's own lit + glow materials (no new programs), 2 instanced draws (space-eggs.mjs)
  const eggs = createSpaceEggs({ THREE, group, lit, glow, layer, hullLen: () => W.HULL_DIMS[frontier.market.ship]?.[2] || 16 });
  const clog = createCombatLogPanel();
  const shipName = s => !s ? 'Pirate' : s.turret ? 'Flagship turret' : s.peerFoe ? (s.name || 'Hostile pilot') : W.ENEMIES[s.type]?.name || 'Pirate';
  const conFor = s => conOf(s?.peerFoe ? W.playerLevel(save) : foeLevel(W.ENEMIES[s?.type] || (s?.turret ? { xp: 12 } : null)), W.playerLevel(save));
  const logEv = ev => { try { clog.push(ev); } catch {} };

  // ---------- DOM ----------
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  installHudStyle();   // Dec 27 2026 HUD diet + type (?hudtype=0 = old look)
  const hud = document.createElement('div'); hud.id = 'bcSw';
  hud.innerHTML = `<div class="dmg"></div>
<div class="vit" aria-label="Ship status"><div class="bar h" title="Hull"><i></i></div><div class="bar s" title="Shield"><i></i></div><div class="cr"></div><div class="wings" aria-label="Squadron"></div><div class="feed" aria-live="polite"></div></div>
<div class="marks"></div><div class="arrow" hidden></div>
<div class="tac" hidden><button type="button" class="cur" aria-expanded="false" aria-label="Squadron orders"></button><div class="menu" hidden></div></div>
<div class="wpn" hidden><button type="button" class="tg" aria-label="Next target (T)">TGT</button><button type="button" class="sp" aria-label="Special (R)"></button><button type="button" class="fire" aria-label="Fire (F)">FIRE</button></div>
<button type="button" class="chip" hidden>Hangar · Crew</button>`;
  document.body.append(hud); document.body.classList.add('bc-sw');
  const $ = s => hud.querySelector(s);
  const barH = $('.bar.h i'), barS = $('.bar.s i'), crEl = $('.cr'), wingsEl = $('.wings'), feedEl = $('.feed'), marks = $('.marks'), arrow = $('.arrow');
  const tac = $('.tac'), tacCur = $('.tac .cur'), tacMenu = $('.tac .menu'), wpn = $('.wpn'), fireBtn = $('.fire'), spBtn = $('.sp'), tgBtn = $('.tg'), chip = $('.chip'), dmg = $('.dmg');
  for (const ev of ['pointerdown', 'click']) hud.addEventListener(ev, e => e.stopPropagation());
  const markEls = Array.from({ length: MAX_FOES }, () => { const i = document.createElement('i'); i.className = 'mk'; i.hidden = true; i.innerHTML = '<span class="hp"><i></i></span>'; marks.append(i); return i; });
  for (const t of Object.values(W.TACTICS)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.t = t.id; b.innerHTML = `<span class="l">${t.label}</span><span class="s">${t.short}</span><kbd>${t.key}</kbd>`;
    b.addEventListener('click', () => { setTactic(t.id); tacMenu.hidden = true; tacCur.setAttribute('aria-expanded', 'false'); }); tacMenu.append(b);
  }
  tacCur.addEventListener('click', () => { tacMenu.hidden = !tacMenu.hidden; tacCur.setAttribute('aria-expanded', String(!tacMenu.hidden)); });
  // FIRE is held per pointer id (multi-touch: stick + boost + fire together, lift in any order); tap buttons act once
  // per press (pointerdown), and the synthetic click that follows a touch is swallowed (no ghost / double fire).
  let firing = false, wantSpecial = false, cycle = false, inputFire = false;
  const fireHold = createHoldSet();
  const setFire = () => { firing = fireHold.on; fireBtn.classList.toggle('on', firing); };
  fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType === 'mouse' && e.button !== 0) return; try { fireBtn.setPointerCapture(e.pointerId); } catch {} fireHold.down(e.pointerId); setFire(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) fireBtn.addEventListener(n, e => { fireHold.up(e.pointerId); setFire(); });
  fireBtn.addEventListener('touchcancel', () => { fireHold.clear(); setFire(); }, { passive: true });
  for (const el of [fireBtn, spBtn, tgBtn]) el.addEventListener('click', e => e.preventDefault());
  spBtn.addEventListener('pointerdown', e => { e.preventDefault(); wantSpecial = true; });
  tgBtn.addEventListener('pointerdown', e => { e.preventDefault(); cycle = true; });
  const releaseFire = () => { inputFire = false;wantSpecial=false;cycle=false;fireHold.clear();setFire(); };
  const typing = e => e.target.closest?.('input, textarea, select, [contenteditable]');
  addEventListener('keydown', e => {
    if (!flying || e.repeat || e.defaultPrevented || document.body.classList.contains('gm-open') || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const s=spaceSettings(),k=e.code;
    if(matchesSpaceKey('special',k,s))wantSpecial=true;
    else if(matchesSpaceKey('target',k,s))cycle=true;
    else {
      const i=['wingFollow','wingAttack','wingHold','wingFree'].findIndex(a=>matchesSpaceKey(a,k,s));
      if(i<0||!launchedCount())return;
      setTactic(Object.keys(W.TACTICS)[i]);
    }
    e.preventDefault();e.stopImmediatePropagation();
  }, true);
  function updateKeyHints(){
    fireBtn.setAttribute('aria-label','Fire ('+keyNames('fire')+')');
    spBtn.setAttribute('aria-label','Special ('+keyNames('special')+')');
    tgBtn.setAttribute('aria-label','Next target ('+keyNames('target')+')');
    const list=['wingFollow','wingAttack','wingHold','wingFree'];
    [...tacMenu.querySelectorAll('kbd')].forEach((el,i)=>{el.textContent=keyNames(list[i]);});
  }
  updateKeyHints();
  addEventListener(SPACE_SETTINGS_EVENT,()=>{releaseFire();updateKeyHints();});
  addEventListener('blur', releaseFire);
  addEventListener('pagehide', releaseFire);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseFire(); });
  { const prev = window.__flightRelease; window.__flightRelease = () => { try { prev?.(); } catch {} releaseFire(); }; }

  // ---------- battle state ----------
  const b = W.createBattle(); b.tactic = save.tactic;
  let flying = false, vit = null, wasSeated = false, spawnIn = 8, zoneCd = {}, feed = [], lastLevel = W.playerLevel(save), dmgAt = 0, saveIn = 0, entered = 0;
  function setTactic(id) {
    if (!W.TACTICS[id]) return;
    b.tactic = save.tactic = id; store();
    if (id === 'hold' && b.player) b.anchor = { x: b.player.x, y: b.player.y, z: b.player.z };
    tacCur.innerHTML = `⚑ ${W.TACTICS[id].short} <kbd>▴</kbd>`;
    for (const x of tacMenu.children) x.setAttribute('aria-pressed', String(x.dataset.t === id));
    say(`Squadron: ${W.TACTICS[id].label}`);
  }
  function loadout() { return W.playerLoadout(frontier.shipStats, frontier.market.ship); }
  function crewOnBoard() {
    const t = now();
    return frontier.wing.pilots.filter(p => !(save.crewWounded[p.id] > t)).map(p => {
      const spec = CREW_ROSTER.find(x => x.id === p.id);
      return { key: 'c:' + p.id, crew: p.id, name: spec.name, ...W.crewCombat(spec, pilotProgress(p).level) };
    });
  }
  function rosterWanted() {
    const crew = crewOnBoard();
    const troops = W.launchable(save, now(), crew.length).map(t => ({ key: 't:' + t.uid, troop: t.uid, name: t.name, ...W.troopCombat(t, save.unpaid) }));
    return [...[...crew, ...troops].slice(0, 6), ...raccoonsWanted()].slice(0, MAX_ALLIES - 1);
  }
  // RACC raccoon wingmen: one per RACC NFT held (max 5), only while the Wardrobe Raccoon Companion is on (server-verified
  // holder, raccoon-companion.mjs); a raccoon that was shot down sits out RACC_DOWN_MS. ?raccoons=0 = none.
  const raccDown = new Map();
  function raccoonsHeld() {
    if (!RACCOONS_ON) return 0;
    try {
      const f = new URLSearchParams(location.search).get('escorttest') === '1' && window.__spaceEscortsForce;
      if (f) return raccoonCount(f.racc);
      const st = window.__raccCompanion?.status?.(); return st?.active ? raccoonCount(st.count || 1) : 0;
    } catch { return 0; }
  }
  function raccoonsWanted() {
    const t = now(), out = [];
    for (let i = 0; i < raccoonsHeld(); i++) if (!(raccDown.get(i) > t)) out.push(raccoonCombat(i));
    return out;
  }
  const launchedCount = () => b.ships.filter(s => s.kind === 'wing' && s.hull > 0).length;
  function syncWings() {
    const want = rosterWanted(), keys = new Set(want.map(w => w.key));
    b.ships = b.ships.filter(s => s.kind !== 'wing' || keys.has(s.key));
    const have = new Set(b.ships.filter(s => s.kind === 'wing').map(s => s.key));
    want.forEach((w, i) => { if (!have.has(w.key)) W.addWing(b, w, i); });
    b.ships.filter(s => s.kind === 'wing' && !s.raccoon).forEach((s, i) => { s.slot = i; });
  }
  let sharedTransport=null, onlinePatrols=false, hadOnlinePatrols=false, sharedTracers=null;
  // hit registration (Dec 9 2026): predicted = local bolt touched a shared hull, confirmed = server said it landed (dealt),
  // local = a local-only fight's hit. wingSent = the wingmen in the order last sent as presence `wg` (server wing hits index it).
  const hitStats={predicted:0,confirmed:0,wing:0,dmg:0,local:0}; let wingSent=[];
  const WING_SHARE=(()=>{try{return new URLSearchParams(location.search).get('wingshare')!=='0';}catch{return true;}})();
  const CLS_IDX={fighter:0,interceptor:1,gunship:2,support:3};
  // compact squadron for presence: [x,y,z,yaw,pitch,cls,shared ship it is shooting (0 = none),dps]
  function wingPresence(){
    if(!WING_SHARE||!b.player)return null;
    const up=b.ships.filter(s=>s.kind==='wing'&&s.hull>0);
    wingSent=[...up.filter(s=>!s.raccoon).slice(0,6),...up.filter(s=>s.raccoon).slice(0,RACC_MAX)];   // raccoons ride as class RACC_WIRE_CLS; the server fixes their damage
    if(!wingSent.length)return null;
    return wingSent.map(s=>{
      const d=s.dir||{x:0,y:0,z:-1},t=s.target;
      const shoot=t&&t.remotePatrol&&!t.peerFoe&&t.hull>0&&W.dist(s,t)<s.range&&W.dot(d,W.norm({x:t.x-s.x,y:t.y-s.y,z:t.z-s.z}))>.7?t.netId:0;
      return [Math.round(s.x),Math.round(s.y),Math.round(s.z),+Math.atan2(d.x,-d.z).toFixed(3),+Math.asin(Math.max(-1,Math.min(1,d.y))).toFixed(3),s.raccoon?RACC_WIRE_CLS:CLS_IDX[s.cls]|0,shoot,+((s.raccoon?RACC_WING.dps:s.dps)||0).toFixed(1)];
    });
  }
  const seenPatrolKills=new Set(), joinedGroups=new Set(), joinLog=[], ambushSeen=new Set();
  const nearestFoe=(at,maxD)=>{let best=null,bd=maxD;for(const o of b.ships){if(o.team!=='enemy'||o.hull<=0)continue;const d=W.dist(o,at);if(d<bd){bd=d;best=o;}}return best;};
  // pop-up encounter pockets: one line in the log + the corner caption, never a mid-screen popup (notify-lane rule)
  function announceAmbush(k,n){ const fac=W.FACTIONS[k.faction]?.name||'pirate'; logEv({k:'ambush',where:k.name,n,faction:fac}); say(`Ambush · ${k.name} · ×${n}`, 4); }
  const pocketCd=new Map(); let pocketScanIn=1;
  function localPockets(dt){
    // local fallback (shared battle off): same pockets, spawned in this client's battle
    if(!ENCOUNTERS_ON||onlinePatrols||quiet||!b.player||(pocketScanIn-=dt)>0)return;
    pocketScanIn=1;
    const k=pocketNear(b.player,TRIGGER_R), t=now();
    const active=new Set(b.ships.filter(s=>s.pocket&&s.hull>0).map(s=>s.pocket));
    for(const id of [...pocketCd.keys()])if(!active.has(id)&&pocketCd.get(id)==='live')pocketCd.set(id,t+COOLDOWN_MS);
    if(!k||!pocketReady(k,t,pocketCd,active)||W.zoneAt(b.player))return;
    const lv=W.playerLevel(save), out=W.spawnTypes(b,pocketTypes(k,lv,(t/1000|0)^k.x),k,lv,(t/1000|0));
    for(const s of out){s.pocket=k.id;s.home={x:k.x,y:k.y,z:k.z};}
    if(out.length){pocketCd.set(k.id,'live');announceAmbush(k,out.length);}
  }
  // ?sharedfoes=0 keeps every patrol local to this client (the pre-#842 behaviour); ?sharedfoestest=1 exposes api.shared
  const SHARED_FOES=(()=>{try{return new URLSearchParams(location.search).get('sharedfoes')!=='0';}catch{return true;}})();
  const SHARED_TEST=(()=>{try{return new URLSearchParams(location.search).get('sharedfoestest')==='1';}catch{return false;}})();
  function syncPatrol(dt){
    const snap=sharedTransport?.patrol?.();
    const sources=snap?.foes||[];
    const previous=new Map(b.ships.filter(s=>s.remotePatrol&&!s.peerFoe).map(s=>[s.netId,s]));
    const active=new Set();
    const alpha=1-Math.exp(-dt*12);
    sharedTracers=snap;
    for(const e of sources){
      const spec=W.ENEMIES[e?.type];
      if(!spec||!Number.isSafeInteger(e.id)||e.hull<=0||
         ![e.x,e.y,e.z,e.hull,e.shield,e.maxHull,e.maxShield,e.dir?.x,e.dir?.y,e.dir?.z,e.vel?.x,e.vel?.y,e.vel?.z].every(Number.isFinite))continue;
      if(W.dist(b.player,e)>5600)continue;
      active.add(e.id);
      let s=previous.get(e.id);
      if(!s||s.epoch!==snap.epoch){s={uid:b.uid++,netId:e.id,epoch:snap.epoch,remotePatrol:true,kind:'enemy',team:'enemy',cls:spec.cls,
        radius:{fighter:11,interceptor:9,gunship:16,support:13}[spec.cls],type:e.type,faction:spec.faction,x:e.x,y:e.y,z:e.z};b.ships.push(s);
        if(e.pk>0&&POCKETS[e.pk-1]){const k=snap.epoch+':'+e.g;if(!ambushSeen.has(k)){ambushSeen.add(k);if(ambushSeen.size>64)ambushSeen.delete(ambushSeen.values().next().value);
          const n=sources.filter(o=>o&&o.g===e.g&&o.hull>0).length;announceAmbush(POCKETS[e.pk-1],n);}}}
      for(const xyz of ['x','y','z'])s[xyz]+=(e[xyz]-s[xyz])*(W.dist(s,e)>700?1:alpha);
      Object.assign(s,{hull:e.hull,shield:e.shield,maxHull:e.maxHull,maxShield:e.maxShield,dir:e.dir,vel:e.vel,g:e.g|0,calm:!(snap.hg||[]).includes(e.g),ac:e.ac===1});
    }
    b.ships=b.ships.filter(s=>!s.remotePatrol||s.peerFoe||s.epoch===snap?.epoch&&active.has(s.netId));
    if(b.playerTarget?.remotePatrol&&!b.playerTarget.peerFoe&&(!active.has(b.playerTarget.netId)||b.playerTarget.epoch!==snap?.epoch))b.playerTarget=null;
    if(b.assist?.remotePatrol&&!b.assist.peerFoe&&(!active.has(b.assist.netId)||b.assist.epoch!==snap?.epoch))b.assist=null;
    const events=sharedTransport?.drainPatrol?.()||[];
    if(!snap)return;
    for(const e of events){
      if(e.epoch!==snap.epoch)continue;
      if(e.e==='patrolJoin'&&Number.isSafeInteger(e.g)){
        // lock-and-fire (or a hit, or pirates spotting you) put you in this fight: one notify-lane toast per group
        if(joinedGroups.has(e.epoch+':'+e.g))continue; joinedGroups.add(e.epoch+':'+e.g); if(joinedGroups.size>64)joinedGroups.delete(joinedGroups.values().next().value);
        const name=W.FACTIONS[e.faction]?.name||'Patrol', sub={lock:'You locked on and fired',hit:'You opened fire',spotted:'They spotted you'}[e.why]||'';
        joinLog.push({g:e.g,faction:e.faction,why:e.why}); if(joinLog.length>20)joinLog.shift();
        try{window.__bcNotify?.({text:`⚠ ${name} now hostile`,html:`⚠ ${name} now hostile${sub?`<small>${sub}</small>`:''}`,key:'patrol-join:'+e.g,kind:'hint',priority:'normal'});}catch{}
      }else if(e.e==='dealt'){
        // server hit confirmation: your (or your wingmen's) shared bolts landed. Bright flash + the target bracket blinks.
        for(const d of (Array.isArray(e.dl)?e.dl:[]).slice(0,24)){
          if(!Array.isArray(d)||!Number.isSafeInteger(d[0])||!(d[1]>0))continue;
          const s=b.ships.find(o=>o.remotePatrol&&o.netId===d[0]); if(!s)continue;
          s.hitUntil=b.time+.18; hitStats.confirmed+=1; hitStats.dmg+=d[1]; if(d[2]>=0)hitStats.wing+=1;
          { const w=d[2]>=0?wingSent[d[2]]:null; logEv({k:'hit',src:d[2]<0?'you':w?.raccoon?'pet':'wing',who:w?.name,target:shipName(s),con:conFor(s),dmg:d[1]}); }
          flash(s,d[2]>=0?0x9fe8ff:0xffffff,d[2]>=0?6:9,.22);
        }
        for(const h of (Array.isArray(e.wh)?e.wh:[]).slice(0,6)){   // pirates in the shared fight hit one of your wingmen
          const w=wingSent[h?.[0]]; if(!w||w.hull<=0||!(h[1]>0)||h[1]>200)continue;
          W.applyDamage(w,h[1]); flash(w,0xff7050,5,.25);
          { const a=nearestFoe(w,1600); logEv({k:'hurt',attacker:shipName(a),con:conFor(a),victim:w.name,dmg:h[1]}); }
          if(w.hull<=0){ b.ships=b.ships.filter(o=>o!==w); onWingDown({ship:w,at:{x:w.x,y:w.y,z:w.z}}); }
        }
      }else if(e.e==='patrolHit'&&Number.isFinite(e.damage)&&e.damage>0&&e.damage<=50){
        W.applyDamage(b.player,e.damage);flash(e,0xff7050,5,.25);dmgAt=.35;
        {const a=nearestFoe(b.player,1600);logEv({k:'hurt',attacker:shipName(a),con:conFor(a),dmg:e.damage});}
      }else if(e.e==='patrolKill'&&Number.isSafeInteger(e.id)&&W.ENEMIES[e.kind]&&[e.x,e.y,e.z].every(Number.isFinite)){
        // Reliable socket events are sent once by the simulation; guard accidental repeats client-side.
        const id=e.epoch+':'+e.id;
        if(seenPatrolKills.has(id))continue;
        if(seenPatrolKills.size>=256)seenPatrolKills.delete(seenPatrolKills.values().next().value);
        seenPatrolKills.add(id);
        const spec=W.ENEMIES[e.kind];
        logEv({k:'kill',target:spec.name,con:conOf(foeLevel(spec),W.playerLevel(save)),credits:spec.credits,mine:e.credit===true});
        if(e.credit===true)onKill({ship:{type:e.kind,faction:spec.faction},at:e,credits:spec.credits,xp:spec.xp},true);
        else blast(e,0xffa040,26,.8);
      }
    }
  }
  // ---- Faction War PvP with wingmen (Dec 9 2026): hostile pilots and their wingmen (from faction-war.mjs, which knows the
  // factions and contested sectors) become stand-in ships here: never drawn (space-mmo draws them), never damaged locally
  // (remotePatrol: the server's space-war-pvp.js decides), but your aim assist, target cycling and markers see them, and
  // your wingmen's own AI turns on them, so they "fight back". wingPvp() lists which of your wingmen are shooting which.
  function setPeerFoes(list){
    const keep=new Set(),t=b.time;
    for(const q of (Array.isArray(list)?list:[]).slice(0,12)){
      if(![q.x,q.y,q.z].every(Number.isFinite))continue;
      keep.add(q.key); let s=b.ships.find(o=>o.peerFoe&&o.key===q.key);
      if(!s){s={uid:b.uid++,key:q.key,peerFoe:true,remotePatrol:true,kind:'enemy',team:'enemy',cls:'fighter',radius:11,hull:100,maxHull:100,shield:0,maxShield:0,
        x:q.x,y:q.y,z:q.z,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:-1},seenT:t};b.ships.push(s);}
      const dt=Math.max(.05,t-s.seenT),v={x:(q.x-s.x)/dt,y:(q.y-s.y)/dt,z:(q.z-s.z)/dt};
      if(Math.hypot(v.x,v.y,v.z)<1200)s.vel=v;
      Object.assign(s,{x:q.x,y:q.y,z:q.z,seenT:t,peerId:q.id,peerWing:q.w??null,hullId:W.HULL_DIMS[q.hull]?q.hull:null,cls:q.cls||'fighter',name:q.n||''});
      if(q.dir)s.dir=q.dir;
      if(Number.isFinite(q.hp))s.hull=Math.max(1,Math.min(100,q.hp));
    }
    b.ships=b.ships.filter(o=>!o.peerFoe||keep.has(o.key));
    if(b.playerTarget?.peerFoe&&!keep.has(b.playerTarget.key))b.playerTarget=null;
    if(b.assist?.peerFoe&&!keep.has(b.assist.key))b.assist=null;
  }
  function wingPvp(){
    const out=[];
    wingSent.forEach((s,i)=>{const t=s.target;if(!t?.peerFoe||s.hull<=0||s.raccoon)return;   // raccoons stay out of Faction War PvPconst d=s.dir||{x:0,y:0,z:-1};
      if(W.dist(s,t)<900&&W.dot(d,W.norm({x:t.x-s.x,y:t.y-s.y,z:t.z-s.z}))>.82)out.push({from:i,target:t.peerId,...(t.peerWing!=null&&{w:t.peerWing})});});
    return out;
  }
  function peerFoeHp(id,w,hp){const s=b.ships.find(o=>o.peerFoe&&o.peerId===id&&(o.peerWing??null)===(w??null));if(s&&Number.isFinite(hp)){s.hull=Math.max(1,Math.min(100,hp));s.hitUntil=b.time+.18;flash(s,0xffffff,7,.2);}}
  function wingDown(i){const s=wingSent[i];if(!s||s.hull<=0)return false;s.hull=0;b.ships=b.ships.filter(o=>o!==s);onWingDown({ship:s,at:{x:s.x,y:s.y,z:s.z}});return true;}
  function clearFoes() { b.ships = b.ships.filter(s => s.team !== 'enemy'); b.bolts = []; }
  function say(text, t = 3.2) { feed.push({ text, t }); if (feed.length > 2) feed.shift(); }
  // the notify lane does not know about this corner HUD (tip 36), so important messages use the same caption, held longer
  function notify(text) { say(text, 6.5); }
  function spawn(zoneId, near) {
    const lv = W.playerLevel(save), seed = (now() / 1000 | 0) ^ (zoneId.length * 977);
    const out = W.spawnPatrol(b, zoneId, lv, seed, near);
    if (out.length) { const z = W.ZONES.find(x => x.id === zoneId); say(`${W.FACTIONS[z.faction].name} ×${out.length} inbound`); }
    return out;
  }
  const ahead = (d) => ({ x: b.player.x + b.player.dir.x * d, y: b.player.y + b.player.dir.y * d, z: b.player.z + b.player.dir.z * d });
  const killHooks = [], downHooks = [];
  function onKill(e,shared=false) {
    const killer = !shared && e.by != null ? b.ships.find(o => o.uid === e.by) : null, mine = shared || e.by === b.player?.uid || killer?.kind === 'wing';
    if(!shared)for (const f of killHooks) try { f({ faction: e.ship.faction, type: e.ship.type, tag: e.ship.ev || null, mine }); } catch {}
    if (killer?.kind === 'ally') { blast(e.at, 0xffa040, 26, .8); return; }   // space Conquest militia kills: no credits/XP for you
    setCredits(credits() + e.credits);
    const ups = b.ships.filter(s => s.kind === 'wing' && s.hull > 0);
    const before = save.troops.map(t => W.upgradeOptions(t).some(o => o.ready));
    save = W.awardKill(save, e.xp, ups.filter(s => s.troop).map(s => s.troop));
    if (ups.some(s => s.crew)) frontier.setWing(awardWingXp(frontier.wing, Math.max(1, Math.round(e.xp / 2)), 'combat'));
    say(`+${e.credits} cr · ${W.ENEMIES[e.ship.type]?.name || (e.ship.turret ? 'Flagship turret' : 'Pirate')}`);
    blast(e.at, 0xffa040, 26, .8);
    tractor.add(e.at);
    const lv = W.playerLevel(save);
    if (lv > lastLevel) { notify(`Level ${lv}` + (W.partyCap(lv) > W.partyCap(lastLevel) ? ` · squadron cap ${W.partyCap(lv)}` : ''), 'level'); lastLevel = lv; }
    if (save.troops.some((t, i) => !before[i] && W.upgradeOptions(t).some(o => o.ready))) notify('A wingman can be promoted at the ISS hangar', 'promote');
    saveIn = .5;
  }
  function onWingDown(e) {
    const s = e.ship, until = now() + W.WOUND_MS;
    logEv({ k: 'down', who: s.name, raccoon: !!s.raccoon });
    if (s.raccoon) { raccDown.set(s.rslot, now() + RACC_DOWN_MS); say(`${s.name} ejected · back in 60 s`); blast(e.at, RACC_COLOR, 18, .7); return; }
    if (s.troop) { const t = save.troops.find(x => x.uid === s.troop); if (t) t.wounded = until; }
    if (s.crew) save.crewWounded[s.crew] = until;
    say(`${s.name} ejected · wounded`); blast(e.at, 0x9fe8ff, 20, .7); store();
  }
  function onPlayerDown(e) {
    // space Conquest (space-conquest.mjs): a battle hook may take the death over (swap into a wingman / redeploy at a
    // beacon). It revives you through ev.revive/ev.takeWing; no credit penalty, no tow, the fight stays.
    for (const h of downHooks) { let took = false; try { took = !!h(e); } catch (err) { console.warn('down hook', err); } if (took) { logEv({ k: 'dead' }); blast(e.at, 0xff6040, 40, 1); dmgAt = 0; return null; } }
    const loss = W.deathPenalty(credits()); setCredits(credits() - loss); logEv({ k: 'dead' });
    blast(e.at, 0xff6040, 40, 1);
    clearFoes(); b.ships = b.ships.filter(s => s.kind !== 'wing'); vit = null; b.anchor = null;
    notify(`Ship lost · towed to the ISS (−${loss} cr). Wingmen regroup there.`, 'down');
    return { respawn: true };
  }

  // ---------- fleet sheets (ISS dock only) ----------
  const fleet = createFleetUi({
    get save() { return save; }, setSave(s) { save = W.createSave(s); store(); },
    frontier, now, onClose() {}, onShipChange() { vit = null; },
  });
  chip.addEventListener('click', () => fleet.open());

  // ---------- HUD update ----------
  let hudIn = 0, fizzIn = 0;
  function drawHud(fight, hasSceneContact) {
    const p = b.player, lo = loadout();
    if (p) { barH.style.setProperty('--v', (100 * p.hull / p.maxHull).toFixed(1) + '%'); barS.style.setProperty('--v', (100 * p.shield / Math.max(1, p.maxShield)).toFixed(1) + '%'); }
    const cr = `${fmt(credits())} cr · Lv ${W.playerLevel(save)}${save.unpaid ? ' · unpaid' : ''}`; if (crEl.textContent !== cr) crEl.textContent = cr;
    // wing icons: launched (hull as opacity), wounded greyed
    const t = now(), icons = [];
    for (const s of b.ships) if (s.kind === 'wing') icons.push(`<b style="color:${hex(s.raccoon ? RACC_COLOR : W.CLASSES[s.cls].color)};--o:${(.35 + .65 * s.hull / s.maxHull).toFixed(2)}" title="${s.name}">${ICON[s.raccoon ? 'raccoon' : s.cls]}</b>`);
    for (const tr of save.troops) if (W.isWounded(tr, t)) icons.push(`<b class="down" title="${tr.name} (wounded)">${ICON[W.TROOPS[tr.type].cls]}</b>`);
    for (const [id, until] of Object.entries(save.crewWounded)) if (until > t) icons.push(`<b class="down" title="${id} (wounded)">✚</b>`);
    const html = icons.join(''); if (wingsEl.innerHTML !== html) wingsEl.innerHTML = html;
    const fh = feed.map(f => `<span>${f.text}</span>`).join(''); if (feedEl.innerHTML !== fh) feedEl.innerHTML = fh;
    tac.hidden = !launchedCount(); wpn.hidden = !fight && !hasSceneContact; tgBtn.hidden = spBtn.hidden = !fight;
    const cd = p ? (1 - p.specialCd / W.CLASSES[p.cls].cd) * 360 : 360;
    spBtn.style.setProperty('--cd', cd.toFixed(0) + 'deg'); spBtn.textContent = { overdrive: '⚡', missiles: '➶', barrage: '✸', repair: '✚' }[lo.special];
    spBtn.setAttribute('aria-label', `Special: ${lo.special} (R)`);
    // weapon type on the FIRE button; the beam's heat fills it as a ring and blinks while overheated
    const wt = p?.wtype || lo.wtype || 'bolt', label = { bolt: 'FIRE', plasma: 'PLASMA', acid: 'ACID', beam: 'BEAM' }[wt] || 'FIRE';
    if (fireBtn.textContent !== label) fireBtn.textContent = label;
    fireBtn.classList.toggle('wt', wt !== 'bolt'); fireBtn.classList.toggle('beam', wt === 'beam'); fireBtn.classList.toggle('hot', wt === 'beam' && !!p?.overheat);
    if (wt === 'beam') fireBtn.style.setProperty('--heat', ((p?.heat || 0) * 360).toFixed(0) + 'deg');
  }
  function drawMarks(fight) {
    const list = fight ? b.ships.filter(s => s.team === 'enemy' && s.hull > 0) : [];
    C.updateMatrixWorld();
    const v = new THREE.Vector3(), vw = innerWidth, vh = innerHeight, tgt = b.playerTarget || b.assist;
    let arrowOn = false;
    markEls.forEach((el, i) => {
      const s = list[i]; if (!s) { el.hidden = true; return; }
      v.set(s.x, s.y, s.z).add(root.position); const view = v.clone().applyMatrix4(C.matrixWorldInverse); v.project(C);
      const on = view.z < 0 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      const isT = s === tgt;
      if (!on) { el.hidden = true; if (isT) { arrowOn = true; const a = Math.atan2(view.z < 0 ? v.y : -view.y, view.z < 0 ? v.x : -view.x);
        const r = Math.min(vw, vh) * .42; arrow.style.transform = `translate(${vw / 2 + Math.cos(a) * r}px,${vh / 2 - Math.sin(a) * r}px) rotate(${-a}rad)`; } return; }
      el.hidden = false; el.classList.toggle('tgt', isT); el.classList.toggle('calm', !!s.calm);   // calm = shared patrol not (yet) hostile to you
      el.classList.toggle('hit', (s.hitUntil || 0) > b.time);
      el.style.color = s.peerFoe ? '#ff4d4d' : hex(W.FACTIONS[s.faction].color);   // hostile pilot / wingman (Faction War PvP)
      el.style.transform = `translate(${((v.x + 1) / 2 * vw).toFixed(0)}px,${((1 - v.y) / 2 * vh).toFixed(0)}px)${isT ? '' : ' rotate(45deg)'}`;
      el.firstChild.hidden = !isT; if (isT) el.firstChild.firstChild.style.setProperty('--v', (100 * s.hull / s.maxHull).toFixed(0) + '%');
    });
    arrow.hidden = !arrowOn;
  }
  function drawModels() {
    for (const o of ships.list) o.count = 0;
    for (const s of b.ships) {
      if (s.kind === 'player' || s.hull <= 0 || s.peerFoe || s.capPart) continue;   // capPart: flagship turrets draw with the flagship
      const o = s.team === 'ally' ? ships.ally[s.cls] || ships.ally.fighter : ships.foe[s.type] || ships.byFaction[s.faction];
      if (!o || o.count >= o.instanceMatrix.count) continue;
      P.set(s.x, s.y, s.z); T.set(s.x + s.dir.x, s.y + s.dir.y, s.z + s.dir.z);
      M.lookAt(P, T, UP); applyNoseM(o.userData.model, M); if (s.raccoon) M.scale(SC.setScalar(RACC_WING.scale)); M.setPosition(P);
      if (o.instanceColor) o.setColorAt(o.count, s.raccoon ? RACC_TINT : WHITE);   // raccoon wingmen: smaller, RACC-green tint
      o.setMatrixAt(o.count++, M);   // per-model nose offset (registry)
    }
    for (const o of ships.list) { o.visible = o.count > 0; if (o.count) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } }
  }
  function draw3d(dt) {
    let na = 0, nf = 0;
    if (ships) drawModels();
    else for (const s of b.ships) {
      if (s.kind === 'player' || s.hull <= 0 || s.peerFoe || s.capPart) continue;   // capPart: flagship turrets draw with the flagship
      const mesh = s.team === 'ally' ? allies : foes, i = s.team === 'ally' ? na++ : nf++;
      if (i >= mesh.instanceMatrix.count) continue;
      P.set(s.x, s.y, s.z); T.set(s.x + s.dir.x, s.y + s.dir.y, s.z + s.dir.z);
      M.lookAt(P, T, UP); const k = s.cls === 'gunship' ? 1.05 : s.cls === 'interceptor' ? .6 : .72; M.scale(SC.set(k, k, k)); M.setPosition(P);
      mesh.setMatrixAt(i, M);
      COL.setHex(s.team === 'ally' ? W.CLASSES[s.cls].color : W.FACTIONS[s.faction]?.color ?? 0xff4d4d); mesh.setColorAt(i, COL);
    }
    allies.count = na; foes.count = nf;
    let nb = 0;
    const tw = performance.now() / 1000;
    for (const o of b.bolts) {
      if(nb>=W.MAX_BOLTS)break;
      P.set(o.x, o.y, o.z); T.set(o.x + o.d.x, o.y + o.d.y, o.z + o.d.z); M.lookAt(P, T, UP);
      const look = o.kind && SHOT_LOOK[o.kind];
      if (o.missile) M.scale(SC.set(2.2, 2.2, .5));
      else if (look) { const w = look[0] * (o.kind === 'acid' ? 1 + .3 * Math.sin(tw * 31 + o.from) : 1 + .12 * Math.sin(tw * 47)); M.scale(SC.set(w, o.kind === 'acid' ? w * .8 : w, look[1])); }   // plasma glows, acid wobbles
      M.setPosition(P); bolts.setMatrixAt(nb, M);
      COL.setHex(o.missile ? 0xffe27a : look ? look[2] : o.team === 'ally' ? 0x7af0ff : 0xff5a4a); bolts.setColorAt(nb, COL); nb++;
    }
    // beams: yours / your squadron's (b.beams, this frame) + other pilots' from the shared snapshot (bm)
    const beamList = [...(b.beams || []).map(o => [o.a.x, o.a.y, o.a.z, o.e.x, o.e.y, o.e.z, o.hit])];
    if (sharedTracers?.beams) for (const q of sharedTracers.beams) beamList.push(q);
    for (const q of beamList.slice(0, 10)) {
      if (nb + 2 > bolts.instanceMatrix.count) break;
      P.set(q[0], q[1], q[2]); T.set(q[3], q[4], q[5]); const L = P.distanceTo(T); if (L < 1) continue;
      const mid = SC.copy(P).add(T).multiplyScalar(.5);
      for (const [w, c] of [[3.4 + .8 * Math.sin(tw * 53), 0xff7a3c], [1.1, 0xfff0c8]]) {
        M.lookAt(P, T, UP); M.scale(T2.set(w, w, L / 22)); M.setPosition(mid); bolts.setMatrixAt(nb, M); bolts.setColorAt(nb++, COL.setHex(c));
      }
      if (q[6] && Math.random() < .35) flash({ x: q[3], y: q[4], z: q[5] }, 0xffb070, 3 + Math.random() * 3, .12);   // impact sparks
    }
    if(sharedTracers){
      const dt=Math.max(0,Math.min(.2,(performance.now()-sharedTracers.at)/1000))*W.BOLT_SPEED;
      for(const tuple of sharedTracers.tracers){
        if(nb>=W.MAX_BOLTS)break;
        if(!Array.isArray(tuple)||tuple.length!==7)continue;
        const [x,y,z,dx,dy,dz,source]=tuple;
        if(![x,y,z,dx,dy,dz,source].every(Number.isFinite))continue;
        const kind=TK[sharedTracers.kinds?.[sharedTracers.tracers.indexOf(tuple)]|0],look=SHOT_LOOK[kind],v=kind==='bolt'?1:(W.WEAPON_TYPES[kind]?.speed||W.BOLT_SPEED)/W.BOLT_SPEED;
        P.set(x+dx*dt*v,y+dy*dt*v,z+dz*dt*v);T.set(P.x+dx,P.y+dy,P.z+dz);
        M.lookAt(P,T,UP);if(look&&kind!=='beam')M.scale(SC.set(look[0],look[0],look[1]));M.setPosition(P);bolts.setMatrixAt(nb,M);bolts.setColorAt(nb++,COL.setHex(look&&kind!=='beam'?look[2]:source>0?0x7af0ff:0xff5a4a));
      }
    }
    bolts.count = nb;
    let nx = 0;
    for (let i = flashList.length - 1; i >= 0; i--) { const f = flashList[i]; f.t += dt; if (f.t >= f.life) flashList.splice(i, 1); else if (f.v) { const k = Math.exp(-1.6 * f.t); f.at.x += f.v[0] * dt * k; f.at.y += f.v[1] * dt * k; f.at.z += f.v[2] * dt * k; } }
    if (fxFlash.uniforms) fxFlash.uniforms.uT.value = tw % 1000;
    for (const f of flashList) {
      const u = f.t / f.life; M.makeScale(f.size * (.4 + u), f.size * (.4 + u), f.size * (.4 + u)); M.setPosition(f.at.x, f.at.y, f.at.z);
      flashes.setMatrixAt(nx, M); COL.setHex(f.color).multiplyScalar(1 - u); flashes.setColorAt(nx, COL); nx++;
    }
    flashes.count = nx;
    for (const m of [allies, foes, bolts, flashes]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function nextTarget() {
    const list = b.ships.filter(s => s.team === 'enemy' && s.hull > 0).sort((a, c) => (a.calm ? 1 : 0) - (c.calm ? 1 : 0) || W.dist(a, b.player) - W.dist(c, b.player));   // ships already hostile to you first
    if (!list.length) return null;
    const i = list.indexOf(b.playerTarget); return list[(i + 1) % list.length];
  }
  const inCombat = () => !!b.player && b.ships.some(s => s.team === 'enemy' && s.hull > 0 && W.dist(s, b.player) < 3200);
  function setFlying(on) {
    if (flying === on) return; flying = on;
    document.body.classList.toggle('bc-sw-on', on);
    if (!on) { document.body.classList.remove('bc-sw-fight'); releaseFire(); tacMenu.hidden = true; }
    else { entered = 0; spawnIn = Math.max(spawnIn, 8); }
  }

  const api = {
    controls(input, f) {
      // gentle aim assist while the trigger is held and the stick is near centre (phones)
      inputFire = flying && !!input.fire;
      const shoot = firing || inputFire, t = b.assist || b.playerTarget;
      if (!spaceSettings().assist || !flying || !shoot || !t || Math.abs(input.x || 0) > .3 || Math.abs(input.y || 0) > .3) return input;
      const lead = W.leadPoint(b.player, t, W.BOLT_SPEED), c = flightCourse(f, lead);
      if (Math.abs(c.yaw) > .5 || Math.abs(c.pitch) > .5) return input;
      return { ...input, x: (input.x || 0) + clamp(c.yaw * 2.2, -.6, .6), y: (input.y || 0) + clamp(c.pitch * 2.4, -.6, .6) };
    },
    // ctx: { flight (zone-local, or null when not flying free), seated (docked/drilling in a frontier station), dockedIss }
    frame(dt, ctx = {}) {
      dt = clamp(dt, 0, .08);
      const f = ctx.flight;
      chip.hidden = !ctx.dockedIss || fleet.isOpen;
      if (!ctx.dockedIss && fleet.isOpen) fleet.close();
      if (ctx.dockedIss && !wasSeated) { save = W.healAll(save); store(); vit = null; }
      wasSeated = !!ctx.dockedIss || !!ctx.seated;
      if (pendingShips && C.layers.isEnabled(layer)) { const go = pendingShips; pendingShips = null; go(); }
      const system = document.body.dataset.gofSystem || 'burn';
      if (tractorSystem !== system) { tractorSystem = system; tractor.reset(); }
      clog.frame(dt);
      if (!f || ctx.seated) { eggs.hide(); audio.beam(false); tractor.reset(); sharedTransport=null; onlinePatrols=false;sharedTracers=null;setFlying(false); if (ctx.dockedIss || ctx.seated) { clearFoes(); } return null; }
      setFlying(true); entered += dt;
      const lo = loadout();
      if (!b.player || !vit) { W.setPlayer(b, f, lo, vit || { hull: lo.maxHull, shield: lo.maxShield }); vit = true; b.ships = b.ships.filter(s => s.kind !== 'wing'); }
      else { Object.assign(b.player, { cls: lo.cls, maxHull: lo.maxHull, maxShield: lo.maxShield, dps: lo.dps, rate: lo.rate, range: lo.range }); W.syncPlayer(b, f, dt); }
      b.player.wtype = lo.wtype;
      b.player.hullId = W.HULL_DIMS[frontier.market.ship] ? frontier.market.ship : null;   // pirates hit your real hull (CB1 keeps its sphere)
      onlinePatrols=SHARED_FOES&&!!ctx.onlinePatrols&&!quiet;
      sharedTransport=onlinePatrols?ctx.mmo:null;
      if(onlinePatrols&&!hadOnlinePatrols)b.ships=b.ships.filter(s=>s.team!=='enemy'||s.ev);
      hadOnlinePatrols=onlinePatrols;
      const fire=firing || inputFire;
      const lockT=b.playerTarget?.remotePatrol&&!b.playerTarget.peerFoe?b.playerTarget:b.assist?.remotePatrol&&!b.assist.peerFoe?b.assist:null;
      sharedTransport?.patrolInput?.(fire,wantSpecial,lockT?.netId||0);
      syncPatrol(dt);
      syncWings();
      localPockets(dt);
      // ambient patrols in faction zones; leave them behind and they give up
      if ((spawnIn -= dt) <= 0) {
        spawnIn = 5;
        const lv = W.playerLevel(save), z = W.zoneAt(b.player, lv), t = b.time;
        if (z && !quiet && !onlinePatrols && W.enemiesLeft(b) === 0 && entered > 8 && !(zoneCd[z.id] > t)) { spawn(z.id, ahead(1300)); zoneCd[z.id] = t + 45; }
        const foesNow = b.ships.filter(s => s.team === 'enemy' && s.hull > 0);
        if (!onlinePatrols && foesNow.length && foesNow.every(s => W.dist(s, b.player) > 5200)) { clearFoes(); say('Pirates lost track of you'); }
      }
      if (cycle) { b.playerTarget = nextTarget(); cycle = false; }
      const fight = inCombat();
      if (fight && !b.playerTarget) b.playerTarget = nextTarget();
      const events = W.stepBattle(b, dt, { fire: firing || inputFire, special: wantSpecial, sceneContact: ctx.sceneContact });
      wantSpecial = false;
      // Only actual simulation shots sound. The continuous beam is one loop,
      // not one event per hit tick, and drops immediately when overheated.
      audio.beam(b.player.wtype === 'beam' && !!b.player.beamOn && !b.player.overheat && b.player.hull > 0);
      let nearbyShot = Infinity;
      for (const e of events) if (e.type === 'shot') {
        if (e.by === b.player.uid && !e.ai) audio.shot(e.kind || 'bolt');
        else if (e.ai && e.ship?.team === 'enemy') nearbyShot = Math.min(nearbyShot, W.dist(e.ship, b.player));
      }
      if (nearbyShot < 480) audio.shot('bolt', nearbyShot);
      let out = null;
      if (b.player.hull <= 0 && !events.some(e => e.type === 'playerDown')) events.push({ type: 'playerDown', at: { x: b.player.x, y: b.player.y, z: b.player.z } });
      muzzleN = 0;
      for (const e of events) {
        if (e.type === 'sceneContact') ctx.onSceneContact?.(e.id);
        else if (e.type === 'kill') { if (!e.ship.remotePatrol) logEv({ k: 'kill', target: shipName(e.ship), con: conFor(e.ship), credits: e.credits, mine: true }); onKill(e); }
        else if (e.type === 'wingDown') onWingDown(e);
        else if (e.type === 'playerDown') out = onPlayerDown(e);
        else if (e.type === 'hit') {
          if (e.predicted) { hitStats.predicted += 1; flash(e.at, 0x5aa8c8, 3, .15); continue; }   // shared ship: picture only, `dealt` confirms
          flash(e.at, e.team === 'ally' ? 0x8ff6ff : 0xff7050, 5, .25); if (e.ship.kind === 'player') dmgAt = .35;
          if (e.team === 'ally' && e.ship.kind === 'enemy') { e.ship.hitUntil = b.time + .18; hitStats.local += 1;
            const by = e.by === b.player.uid ? null : b.ships.find(o => o.uid === e.by);
            if (e.damage > 0 && (e.by === b.player.uid || by)) logEv({ k: 'hit', src: !by ? 'you' : by.raccoon ? 'pet' : 'wing', who: by?.name, target: shipName(e.ship), con: conFor(e.ship), dmg: e.damage }); }
          else if (e.team === 'enemy' && e.damage > 0 && (e.ship.kind === 'player' || e.ship.kind === 'wing')) { const a = b.ships.find(o => o.uid === e.by); logEv({ k: 'hurt', attacker: shipName(a), con: conFor(a), victim: e.ship.kind === 'wing' ? e.ship.name : undefined, dmg: e.damage }); }
        }
        else if (e.type === 'heal') flash(e.ship, 0x9cff9c, 14, .5);
        else if (e.type === 'burst') flash(e.at, e.kind === 'acid' ? 0x9dff3a : 0xd07bff, e.kind === 'acid' ? 9 : W.WEAPON_TYPES.plasma.splash * .45, e.kind === 'acid' ? .35 : .5);   // plasma burst ~ its splash radius
        else if (e.type === 'shot' && e.ai) { const s0 = e.ship; if (MUZZLE && muzzleN < 6 && s0?.hull > 0 && b.player && W.dist(s0, b.player) < 1500) { muzzleN++; const r0 = (s0.radius || 11) + 3, d0 = s0.dir; flash({ x: s0.x + d0.x * r0, y: s0.y + d0.y * r0, z: s0.z + d0.z * r0 }, s0.team === 'ally' ? 0xbff4ff : 0xffb36a, 3.2, .09); } }   // AI muzzle flash (≤ 6 a frame, within 1.5 km)
        else if (e.type === 'shot' && MUZZLE && (!e.kind || e.kind === 'bolt') && e.by === b.player?.uid) { const p0 = b.player, d0 = p0.dir; flash({ x: p0.x + d0.x * 16, y: p0.y + d0.y * 16, z: p0.z + d0.z * 16 }, 0xd8f6ff, 3, .07); }   // pulse muzzle
        else if (e.type === 'shot' && e.kind && e.kind !== 'bolt' && e.by === b.player?.uid) { const p0 = b.player, d0 = p0.dir; flash({ x: p0.x + d0.x * 18, y: p0.y + d0.y * 18, z: p0.z + d0.z * 18 }, SHOT_LOOK[e.kind][2], e.kind === 'plasma' ? 6 : 4, .14); }   // muzzle
        else if (e.type === 'overheat' && e.by === b.player?.uid) say('Beam overheated · cooling');
      }
      // wages tick on flight time
      const w = W.tickWages(save, dt, credits());
      if (w.paid !== null) { save = w.save; if (w.paid) { setCredits(w.credits); say(`Wages paid: −${w.paid} cr`); } else notify(`Payday missed (${w.short} cr due). Morale is low until you pay at the ISS.`, 'unpaid'); store(); }
      else save = w.save;
      if ((saveIn -= dt) <= 0 && saveIn > -1) { store(); saveIn = -2; }
      for (const x of feed) x.t -= dt; feed = feed.filter(x => x.t > 0);
      if (b.player) frontier.setVitals(b.player.hull, b.player.shield);
      dmgAt = Math.max(0, dmgAt - dt); dmg.style.opacity = (dmgAt * 1.6).toFixed(2);
      document.body.classList.toggle('bc-sw-fight', fight);
      // acid: corroding hulls fizz green (local acid/corrode, or the shared snapshot's `ac` flag)
      if ((fizzIn -= dt) <= 0) { fizzIn = .14; for (const s of b.ships) if (s.hull > 0 && (s.corrode > 0 || s.ac)) flash({ x: s.x + (Math.random() - .5) * 14, y: s.y + (Math.random() - .5) * 6, z: s.z + (Math.random() - .5) * 14 }, 0x9dff3a, 2.5 + Math.random() * 3, .3); }
      draw3d(dt);
      eggs.frame(dt, f, { flying: true, docked: !!ctx.dockedIss, seated: !!ctx.seated }, (ctx.mmo?.list?.() || []).map(q => ({ ...q, len: W.HULL_DIMS[q.ship]?.[2] || 16 })));
      if (out?.respawn) tractor.reset(); else tractor.frame(dt, f);
      if ((hudIn -= dt) <= 0 || fight) { hudIn = .2; drawHud(fight, !!ctx.sceneContact); }
      drawMarks(fight);
      return out;
    },
    engageSite(site) {
      if (!b.player || !W.SITE_ZONE[site.id]) return false;
      if(onlinePatrols)return sharedTransport?.engagePatrol?.(site.id)||false;
      if (b.ships.some(s => s.team === 'enemy' && s.hull > 0 && W.dist(s, site) < 2500)) return false;
      return spawn(W.SITE_ZONE[site.id], { x: site.x, y: site.y, z: site.z }).length > 0;
    },
    onDock() { save = W.healAll(save); store(); vit = null; clearFoes(); },
    // Conversation-driven events (client/js/station-events.mjs): a few narrow, validated hooks. Credits only move by the
    // whitelisted amounts the Station Log passes in, through the same frontier market save as kills and wages.
    ev: {
      get flying() { return flying; }, inCombat,
      firing: () => !!(firing || inputFire),
      aim: () => b.player ? { ...b.player.dir } : null,   // nose direction (lock-on-and-fire for race patrols, space-races.mjs)
      player: () => b.player ? { x: b.player.x, y: b.player.y, z: b.player.z } : null,
      spawnAt(zoneId, point, tag, count = 3) {
        if (!b.player || !W.ZONES.some(z => z.id === zoneId)) return 0;
        const out = spawn(zoneId, point).slice(0, count);
        const extra = b.ships.filter(s => s.team === 'enemy' && !out.includes(s) && s.home && s.home.x === point.x && s.home.z === point.z && !s.ev);
        for (const s of extra) s.hull = 0;   // keep the convoy at its fixed size
        for (const s of out) s.ev = tag;
        return out.length;
      },
      alive: tag => b.ships.filter(s => s.ev === tag && s.hull > 0).length,
      aliveTypes: tag => b.ships.filter(s => s.ev === tag && s.hull > 0).map(s => s.type),
      spawnTypes(types, point, tag) { if (!b.player) return 0; const out = W.spawnTypes(b, types, point, W.playerLevel(save), (now() / 1000 | 0) ^ types.length); for (const s of out) s.ev = tag; return out.length; },
      // flagship turrets (capital-battle.mjs): [{x,y,z,faction}] pinned enemies; returns the live ship objects (pose/recoil)
      scatter(tag, from) { let n = 0; for (const s of b.ships) if (s.ev === tag && s.hull > 0 && !s.turret) { const dx = s.x - from.x, dz = s.z - from.z, d = Math.hypot(dx, dz) || 1; s.flee = { x: s.x + dx / d * 6000, y: s.y + 400, z: s.z + dz / d * 6000 }; s.target = null; n++; } return n; },
      salvage: at => tractor.add(at),   // cosmetic wreck bits from a flagship debris field (wreck-tractor pulls them in)
      addTurrets(list, tag) { if (!b.player) return []; return list.map(o => { const s = W.addTurret(b, { x: o.x, y: o.y, z: o.z, faction: o.faction, home: { x: o.x, y: o.y, z: o.z } }); s.ev = tag; return s; }); },
      despawn(tag) { const n = b.ships.filter(s => s.ev === tag).length; b.ships = b.ships.filter(s => s.ev !== tag); return n; },
      onKill: f => { killHooks.push(f); },
      // ---- space Conquest (Dec 27 2026, space-conquest.mjs): sided AI with goals, death take-over, component crits
      // spawnSide: like spawnTypes but returns the ship objects; opt { team: 'ally'|'enemy', scale (battle rating), goal }
      spawnSide(types, point, tag, opt = {}) { if (!b.player) return []; const out = W.spawnTypes(b, types, point, W.playerLevel(save), ((now() / 1000 | 0) ^ types.length) + (b.uid | 0), opt); for (const s of out) { s.ev = tag; if (opt.goal) s.goal = opt.goal; } return out; },
      onPlayerDown: f => { downHooks.push(f); return () => { const i = downHooks.indexOf(f); if (i >= 0) downHooks.splice(i, 1); }; },
      wingsUp: () => b.ships.filter(s => s.kind === 'wing' && !s.raccoon && s.hull > 0).length,
      squad: () => b.ships.filter(s => s.kind === 'wing' && s.hull > 0),
      hurt: d => { if (b.player) W.applyDamage(b.player, Math.max(0, +d || 0)); },
      // Enlisted: take the healthiest squadron wingman's ship (they eject: wounded like a shoot-down). Returns its pose.
      takeWing() {
        const w = b.ships.filter(s => s.kind === 'wing' && !s.raccoon && s.hull > 0).sort((a, c) => c.hull / c.maxHull - a.hull / a.maxHull)[0];
        if (!w || !b.player) return null;
        b.ships = b.ships.filter(o => o !== w);
        if (w.troop) { const t = save.troops.find(x => x.uid === w.troop); if (t) t.wounded = now() + W.WOUND_MS; }
        if (w.crew) save.crewWounded[w.crew] = now() + W.WOUND_MS;
        store(); api.ev.revive(); say(`You take ${w.name}'s ship · ${w.name} ejects`, 4);
        return { x: w.x, y: w.y, z: w.z, dir: { ...(w.dir || b.player.dir) }, name: w.name };
      },
      revive() { if (!b.player) return false; b.player.hull = b.player.maxHull; b.player.shield = b.player.maxShield; b.player.jam = 0; b.player.overheat = false; b.player.heat = 0; vit = true; dmgAt = 0; return true; },
      jam: sec => { if (b.player) b.player.jam = Math.max(b.player.jam || 0, +sec || 0); },
      vit: () => b.player ? { hull: b.player.hull, shield: b.player.shield, maxHull: b.player.maxHull, jam: b.player.jam || 0 } : null,
      award(cr, why) { cr = clamp(Math.round(cr) || 0, 0, 200); if (cr) { setCredits(credits() + cr); say(`+${cr} cr · ${why}`); } return cr; },
      repair() { save = W.healAll(save); store(); if (b.player) { b.player.hull = b.player.maxHull; b.player.shield = b.player.maxShield; } vit = b.player ? vit : null; return true; },
      hire(name, price) {
        const cap = W.partyCap(W.playerLevel(save));
        if (save.troops.length + frontier.wing.pilots.length >= cap) return 'party-full';
        if (credits() < price) return 'insufficient-credits';
        save.troops.push({ uid: save.nextUid++, type: 'wingman', name: String(name).slice(0, 16), xp: W.TROOP_LEVELS[W.TIER_LEVEL[2] - 1], wounded: 0 });
        save = W.createSave(save); store(); setCredits(credits() - price); return null;
      },
      say: t => say(t, 4),
      setPeerFoes, wingPvp, peerFoeHp, wingDown, peerFoes: () => b.ships.filter(o => o.peerFoe).map(o => ({ key: o.key, id: o.peerId, w: o.peerWing, hp: Math.round(o.hull), d: b.player ? Math.round(W.dist(o, b.player)) : null })),
      setQuiet: q => { quiet = !!q; if (quiet) clearFoes(); },
    },
    inCombat,
    waitingForPatrol: () => onlinePatrols&&!sharedTransport?.patrol?.(),
    wingPresence,
    eggPresence: () => eggs.presence(),
    escorts: () => ({ eggs: eggs.stats(), raccoons: { held: raccoonsHeld(), out: b.ships.filter(s => s.raccoon && s.hull > 0).length, down: [...raccDown.values()].filter(t => t > now()).length, on: RACCOONS_ON }, encounters: ENCOUNTERS_ON, log: clog.on }),
    combatLog: { lines: () => clog.lines(), open: v => clog.setOpen?.(v), push: ev => clog.push(ev) },
    sharedOnline: () => onlinePatrols,
    get fleet() { return fleet; },
    stats: () => ({ flying, fight: inCombat(), hits: { ...hitStats }, weapon: b.player ? { type: b.player.wtype || 'bolt', heat: +(b.player.heat || 0).toFixed(2), overheat: !!b.player.overheat, beam: !!b.player.beamOn } : null, firing: firing || inputFire, shots: b.shots || 0, tactic: b.tactic, level: W.playerLevel(save), xp: save.xp, credits: credits(), ship: frontier.market.ship, cls: loadout().cls,
      player: b.player ? { hull: Math.round(b.player.hull), shield: Math.round(b.player.shield), max: [b.player.maxHull, b.player.maxShield] } : null,
      enemies: b.ships.filter(s => s.team === 'enemy' && s.hull > 0).map(s => ({ type: s.type, ...(s.remotePatrol&&{sharedId:s.netId}), hull: Math.round(s.hull), d: Math.round(W.dist(s, b.player || s)) })),
      wings: b.ships.filter(s => s.kind === 'wing').map(s => ({ key: s.key, cls: s.cls, hull: Math.round(s.hull), target: !!s.target, ...(s.raccoon && { raccoon: s.name }), d: b.player ? Math.round(W.dist(s, b.player)) : null })),
      feed: feed.map(f => f.text), troops: save.troops.map(t => ({ ...t, level: W.troopLevel(t.xp), tier: W.TROOPS[t.type].tier })), unpaid: save.unpaid, kills: save.kills,
      tractor: tractor.stats(), bolts: b.bolts.length, draws: [allies.count, foes.count, bolts.count, flashes.count],
      models: { ...shipInfo, draws: ships ? ships.list.filter(o => o.visible).length : 0, instances: ships ? Object.fromEntries(ships.list.filter(o => o.count).map(o => [o.name, o.count])) : {}, hulls: frontier.hullModelIds || null } }),
  };
  setTactic(save.tactic); feed = [];
  if (test || SHARED_TEST) api.shared = {
    on: () => onlinePatrols, joins: () => joinLog.slice(),
    foes: () => b.ships.filter(s => s.remotePatrol && s.hull > 0).map(s => ({ id: s.netId, g: s.g, type: s.type, calm: !!s.calm, d: Math.round(W.dist(s, b.player || s)),
      x: Math.round(s.x), y: Math.round(s.y), z: Math.round(s.z), hp: Math.round(s.hull + s.shield) })),
    lock: id => { const s = b.ships.find(o => o.remotePatrol && o.netId === id); b.playerTarget = s || null; return !!s; },
    fire: on => { firing = !!on; },
  };
  if (test) Object.assign(api, {
    spawn: (zoneId, d = 900) => b.player ? spawn(zoneId, ahead(d)).length : 0,
    tactic: id => setTactic(id), fire: on => { firing = !!on; }, special: () => { wantSpecial = true; }, cycle: () => { cycle = true; },
    give: (cr = 0, xp = 0) => { if (cr) setCredits(credits() + cr); if (xp) { save.xp += xp; lastLevel = W.playerLevel(save); store(); } },
    troopXp: xp => { save.troops.forEach(t => { t.xp += xp; }); store(); },
    hurt: n => { if (b.player) W.applyDamage(b.player, n); },
    clear: () => clearFoes(),
    // move enemies right in front of the player so a headless fight resolves quickly
    bunch: (d = 450) => { for (const s of b.ships) if (s.team === 'enemy') { const a = ahead(d); s.x = a.x + (s.uid % 3 - 1) * 40; s.y = a.y + (s.uid % 2) * 25; s.z = a.z; } },
  });
  return api;
}

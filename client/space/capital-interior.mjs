// Capital-ship boarding: the on-foot fight inside an enemy flagship (rules in capital-interior-core.mjs; aiming = Conquest's
// gunplay-core via boarding-gunplay.mjs, HUD boarding-hud.mjs). Created by capital-battle.mjs when you board.
// Rendering trick from the ISS interior (#759) and Burn Station (#788): the decks are a group parked far away (y 144 km) on
// their own camera layer (12; ISS 10, Burn Station 11, debug 1–7 + 9). While inside, the camera renders only layer 12,
// the City's lights get layer 12 enabled (same light set = no program recompiles), near/far/fov/layers are restored on exit.
// Draws: decks 1 (one merged mesh, the flagship hull material = the same 'cap-proc' program), glow 1 (additive instanced:
// light strips, door chevrons, landing pad, emitters, core, tracers, flashes), crew 1 (the City's own
// VAT people, same program), guns ≤ 1 per model in view (viewmodel + pickups). No lights added.
import * as THREE from 'three';
import * as I from './capital-interior-core.mjs';
import { FPS_WEAPONS, fovOf, swayOf } from './boarding-gunplay.mjs';
import { createFpsHud } from './boarding-hud.mjs';
import { hullMaterial } from './capital-ships.mjs';
import { actionMotion, blendVisual, poseHeldProp, stepRecharge } from '../conquest/weapon-motion.mjs';
import { FX, fxOf } from '../conquest/weapon-fx.mjs';
import { loadConquestInfantry } from '../conquest/infantry-model.mjs';

export const INTERIOR_LAYER = 12, ORIGIN_Y = 144000;
const Q = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
const TEST = Q.get('capshiptest') === '1' || Q.get('debug') === '1';
const CREW_MODEL = 'patrol-officer'; // 1,483-triangle, textured full body across the whole deck
const CREW_CAPACITY = I.MAX_ALIVE + 8;
const CREW_WAIT_MS = 4000;
const crewResources = new WeakMap();

function makeCrewMesh(geometry, material) {
  const im = new THREE.InstancedMesh(geometry, material, CREW_CAPACITY);
  im.layers.set(INTERIOR_LAYER);
  im.frustumCulled = false;
  im.count = 0;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Material compilation for an instanced color must see the attribute on its first draw.
  im.setColorAt(0, new THREE.Color(1, 1, 1));
  return im;
}

function boardingCrew(renderer) {
  const cached = crewResources.get(renderer);
  if (cached) return cached;
  const job = (async () => {
    const source = window.__cityCitizens?.far?.[CREW_MODEL];
    if (!source) {
      // A player can launch straight to space before the city crowd is loaded. Load one
      // existing body on demand rather than permanently committing to gray capsules.
      const { mesh, anim, stride } = await loadConquestInfantry(CREW_CAPACITY, CREW_MODEL);
      dressCrew(mesh.material);
      mesh.layers.set(INTERIOR_LAYER);
      mesh.name = 'boarding_crew';
      return { im: mesh, anim, stride, textured: true };
    }
    const base = source.mesh.geometry, g = new THREE.BufferGeometry();
    // vcls + a 4-wide aAnim when the source came from loadConquestInfantry ('vat-soldier' shader: a missing vcls reads 0 and clips every vertex)
    for (const k of ['position', 'normal', 'uv', 'vid', 'vcls']) if (base.getAttribute(k)) g.setAttribute(k, base.getAttribute(k));
    g.setIndex(base.index);
    const animW = base.getAttribute('aAnim')?.itemSize || 2, anim = new THREE.InstancedBufferAttribute(new Float32Array(CREW_CAPACITY * animW), animW);
    anim.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAnim', anim);
    const material = source.mesh.material.clone();
    // Three's material clone does not retain onBeforeCompile; preserve the VAT walk.
    material.onBeforeCompile = source.mesh.material.onBeforeCompile;
    material.customProgramCacheKey = source.mesh.material.customProgramCacheKey;
    const im = makeCrewMesh(g, dressCrew(material));
    im.name = 'boarding_crew';
    return { im, anim, stride: source.stride || 1.4, textured: true };
  })();
  crewResources.set(renderer, job);
  job.catch(() => { if (crewResources.get(renderer) === job) crewResources.delete(renderer); });
  return job;
}

function crewDuringBoarding(renderer) {
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null), CREW_WAIT_MS); });
  // A slow but successful load stays cached for the next deck; it must not attach
  // itself later to a scene the player may already have left.
  return Promise.race([boardingCrew(renderer), deadline]).catch(() => null).finally(() => clearTimeout(timer));
}

function dressCrew(material) {
  // Lift the actual albedo out of the shadow without flattening it to a solid tint.
  // No x-ray outlines: the hull and crates still occlude the depth-tested body.
  material.fog = false;
  material.emissiveMap = material.map;
  material.emissive.setHex(0x666666);
  return material;
}
const TINT = { league: [1.7, 1.6, 1.45], corsairs: [1.9, 1.25, 1.05], covenant: [1.55, 1.75, 1.25], vorr: [1.5, 1.85, 1.2], lattice: [1.3, 1.6, 1.95] };
const CSS = `#bcCapIn{position:fixed;inset:0;z-index:69;touch-action:none;user-select:none;-webkit-user-select:none}#bcCapIn[hidden]{display:none}
#bcCapIn .fade{position:absolute;inset:0;background:#000;opacity:1;transition:opacity .45s;pointer-events:none;display:flex;align-items:center;justify-content:center;font:700 15px system-ui;color:#ffd9a0;letter-spacing:.1em}
#bcCapIn .fade.off{opacity:0}
@media (prefers-reduced-motion:reduce){#bcCapIn .fade{transition:none}}
#bcCapIn .stick{position:absolute;width:118px;height:118px;margin:-59px 0 0 -59px;border-radius:50%;border:2px solid #ffffff55;background:#0006;display:none;pointer-events:none}
#bcCapIn .stick.rest{left:calc(max(12px,env(safe-area-inset-left)) + 59px);top:auto;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 25px);margin-bottom:0;opacity:.65}
@media (pointer:coarse){#bcCapIn .stick{display:block}}
#bcCapIn .stick i{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px;border-radius:50%;background:#ffffff66;transform:translate(var(--sx,0),var(--sy,0))}
#bcCapIn .hint{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:calc(max(16px,env(safe-area-inset-bottom)) + 4px);font:600 11px system-ui;color:#fffa;pointer-events:none;max-width:min(42vw,calc(100vw - 270px))}
#bcCapIn .btns{position:absolute;right:max(12px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(3,auto);gap:9px;align-items:end;justify-items:center}
#bcCapIn button{min-width:52px;min-height:52px;border-radius:50%;border:2px solid #ffffff66;background:#0b0f18b8;color:#fff;font:800 13px system-ui;padding:0;touch-action:none}
#bcCapIn button svg{display:block;margin:auto}#bcCapIn button.fire{width:84px;height:84px;font-size:15px;border-color:#ff7a5a;background:#3a120cc8;grid-row:span 2}
#bcCapIn button.on{background:#7fd4ff55;border-color:#7fd4ff}#bcCapIn button:disabled{opacity:.35}
#bcCapIn .ctx{position:absolute;left:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 120px);transform:translateX(-50%);display:flex;gap:8px}
#bcCapIn .ctx button{border-radius:12px;min-width:120px;min-height:48px;padding:0 14px;background:#10301ad0;border-color:#7dff9a;font-size:14px}#bcCapIn .ctx button[hidden]{display:none}
#bcCapIn .ctx button:focus-visible{outline:2px solid #ffe6b0;outline-offset:3px}
#bcCapIn .marks{position:absolute;inset:0;pointer-events:none}#bcCapIn .marks b{position:absolute;left:0;top:0;font:800 11px system-ui;color:#7dff9a;white-space:nowrap;text-shadow:0 1px 3px #000;transform:translate(var(--x),var(--y))}
#bcCapIn .marks b.obj{color:#ffd27a;font-size:12px}#bcCapIn .marks b[hidden]{display:none}
/* On short touch displays the portrait context row straddles the reticle.
   Dock it between the thumbstick and action grid instead. */
@media (pointer:coarse) and (orientation:landscape) and (min-width:540px) and (max-height:410px){
 #bcCapIn .ctx{left:clamp(calc(max(12px,env(safe-area-inset-left)) + 178px),42%,calc(100% - max(12px,env(safe-area-inset-right)) - 264px));bottom:max(14px,env(safe-area-inset-bottom));display:grid;gap:6px}
 #bcCapIn .ctx button{width:112px;min-width:0;min-height:44px;padding:0 5px;font-size:12px}
 #bcCapIn .hint{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 151px);max-width:145px}
}
@media (pointer:fine){#bcCapIn .stick{display:none!important}}`;

export function createCapitalInterior({ city, cap, power, say, onGen, onCore, onExit, phase, boomIn }) {
  const { R, S, C } = city, lo = !!(city.MOBILE || city.TIER === 'low');
  const root = new THREE.Group(); root.name = 'capital_interior'; root.position.set(0, ORIGIN_Y, 0); root.visible = false;
  // ---- decks: one merged, vertex-coloured mesh (the flagship hull material → same program as the hulls outside)
  const decks = buildDecks(cap); const deckMesh = new THREE.Mesh(decks, hullMaterial()); root.add(deckMesh);
  const blastR = I.RECTS.find(r => r.locked), blastMesh = new THREE.Mesh(blastGeometry(blastR), hullMaterial()); root.add(blastMesh);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const MAXG = 200, glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glowMat, MAXG);
  glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 3), 3); glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage); glow.frustumCulled = false; root.add(glow);
  const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), glowMat, 64); orbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3); orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); orbs.frustumCulled = false; root.add(orbs);
  // Reuse one crew batch across repeat boardings; not attached while in space.
  let crew = null;
  const tint = new THREE.Color(...(TINT[power] || TINT.league)).lerp(new THREE.Color(1, 1, 1), .65);
  function fallbackCrew() {
    const geometry = new THREE.CapsuleGeometry(.38, 1.1, 3, 8);
    geometry.translate(0, .93, 0);
    return { im: makeCrewMesh(geometry, new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: .6, metalness: .3 })),
      anim: null, stride: 1.4, textured: false };
  }
  // ---- guns (CC-BY GLBs in client/assets/guns, credited in city-credits.html #guns): viewmodel + pickups share geometry
  const guns = new Map(); let gunsReady = null;
  function loadGuns() {
    if (gunsReady) return gunsReady;
    const need = new Set(Object.values(FPS_WEAPONS).map(w => w.model));
    gunsReady = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => Promise.all([...need].map(id => new GLTFLoader().loadAsync(new URL(`../assets/guns/${id}${lo ? '-lo' : ''}.glb`, import.meta.url).href).then(g => {
      let mesh = null; g.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; }); if (!mesh) return;
      mesh.updateWorldMatrix(true, false); const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
      const vmMat = mesh.material.clone(); if (vmMat.emissive) { vmMat.emissive.setRGB(.2, .2, .22); if (vmMat.metalness != null) vmMat.metalness = Math.min(vmMat.metalness, .35); if (vmMat.roughness != null) vmMat.roughness = Math.max(vmMat.roughness, .45); }   // viewmodel only: lift it out of the dark corridors (uniforms only, same program)
      const vm = new THREE.Mesh(geo, vmMat); vm.visible = false; vm.frustumCulled = false; vm.renderOrder = 5; root.add(vm);
      const pick = new THREE.InstancedMesh(geo, mesh.material, 8); pick.count = 0; pick.frustumCulled = false; root.add(pick);
      guns.set(id, { vm, pick });
    }).catch(e => console.warn('gun', id, e?.message || e)))));
    return gunsReady;
  }
  root.traverse(o => o.layers.set(INTERIOR_LAYER));
  // ---- DOM: controls + markers
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const ui = document.createElement('div'); ui.id = 'bcCapIn'; ui.hidden = true; ui.setAttribute('data-gm-avoid', '');
  ui.innerHTML = `<div class="marks"></div><div class="stick rest" aria-hidden="true"><i></i></div><div class="hint"></div>
<div class="ctx"><button type="button" class="use" hidden></button><button type="button" class="leave" hidden>⬆ Take off</button></div>
<div class="btns"><button type="button" class="nade" aria-label="Grenade">◉</button><button type="button" class="melee" aria-label="Melee"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 3.5 20.5 3.5 20.5 9.5 10 20 4 14z"/><path d="M7.5 17.5 3.5 21.5M5 13l6 6"/></svg></button><button type="button" class="fire" aria-label="Fire">FIRE</button>
<button type="button" class="reload" aria-label="Reload">⟳</button><button type="button" class="ads" aria-label="Aim down sights" aria-pressed="false">ADS</button></div><div class="fade">DISEMBARKING…</div>`;
  document.body.append(ui);
  const $ = s => ui.querySelector(s), fade = $('.fade'), stickEl = $('.stick'), marksEl = $('.marks'), hint = $('.hint'), useBtn = $('.use'), leaveBtn = $('.leave'), adsBtn = $('.ads'), nadeBtn = $('.nade');
  const hud = createFpsHud(), fireBtn = $('.fire');
  const input = { mx: 0, mz: 0, run: false, fire: false, ads: false, melee: false, nade: false, use: false, reload: false };
  let yaw = 0, pitch = 0, adsToggle = false, mouseAds = false, mouseFire = false, firePointer = null;
  const keys = new Set();
  // touch: left half = move stick (push past ~90 % to run), right half = look; buttons on the right
  const touches = new Map();
  const setAim = () => {
    const on = adsToggle || mouseAds;
    adsBtn.classList.toggle('on', on);
    adsBtn.setAttribute('aria-pressed', String(on));
  };
  function clearMouse() {
    mouseFire = mouseAds = false; setAim();
  }
  function resetStick() {
    input.mx = input.mz = 0; input.run = false;
    stickEl.classList.add('rest'); stickEl.style.left = stickEl.style.top = '';
    stickEl.firstChild.style.setProperty('--sx', '0px'); stickEl.firstChild.style.setProperty('--sy', '0px');
  }
  function clearHeldFire() {
    firePointer = null; input.fire = false; fireBtn.classList.remove('on');
  }
  function resetInput() {
    touches.clear(); keys.clear(); resetStick(); clearHeldFire();
    input.melee = input.nade = input.use = input.reload = false;
    adsToggle = false; clearMouse();
  }
  // Each boarding creates a new interior. Retire its global handlers with its UI
  // so repeated boarding doesn't accumulate inactive controls or duplicate IDs.
  const inputLifetime = new AbortController(), { signal } = inputLifetime;
  addEventListener('blur', resetInput, { signal });
  addEventListener('pagehide', resetInput, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); }, { signal });
  // A mouse pointer emits pointerdown on its first button and pointerup on its
  // last. Use the individual button transitions so aim and fire can overlap.
  ui.addEventListener('mousedown', e => {
    if (!active || e.target.closest('button') || e.sourceCapabilities?.firesTouchEvents ||
        (e.button !== 0 && e.button !== 2)) return;
    if (document.pointerLockElement && document.pointerLockElement !== ui) return;
    if (!document.pointerLockElement) ui.requestPointerLock?.()?.catch?.(() => {});
    if (e.button === 0) mouseFire = true;
    else { mouseAds = true; setAim(); }
  });
  addEventListener('mouseup', e => {
    if (!active || e.sourceCapabilities?.firesTouchEvents) return;
    if (e.button === 0) mouseFire = false;
    if (e.button === 2) { mouseAds = false; setAim(); }
  }, { capture: true, signal });
  document.addEventListener('pointerlockchange', () => {
    if (active && document.pointerLockElement !== ui) clearMouse();
  }, { signal });
  ui.addEventListener('pointerdown', e => {
    if (!active || e.pointerType === 'mouse' || e.target.closest('button')) return;
    e.preventDefault(); // touch look/movement must not synthesize a mouse shot
    const left = e.clientX < innerWidth * .45, kind = left ? 'stick' : 'look';
    if ([...touches.values()].some(t => t.kind === kind)) return;
    touches.set(e.pointerId, { kind, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    if (left) { stickEl.classList.remove('rest'); stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; }
    ui.setPointerCapture?.(e.pointerId);
  });
  ui.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (document.pointerLockElement === ui) look(e.movementX, e.movementY, .0022); return; }
    const t = touches.get(e.pointerId); if (!t) return;
    if (t.kind === 'look') { look(e.clientX - t.x, e.clientY - t.y, .0052); t.x = e.clientX; t.y = e.clientY; }
    else { const dx = e.clientX - t.x0, dy = e.clientY - t.y0, L = Math.hypot(dx, dy), k = Math.min(1, L / 52); input.mx = L ? dx / L * k : 0; input.mz = L ? -dy / L * k : 0; input.run = L > 50;
      stickEl.firstChild.style.setProperty('--sx', (L ? dx / L * Math.min(L, 40) : 0) + 'px'); stickEl.firstChild.style.setProperty('--sy', (L ? dy / L * Math.min(L, 40) : 0) + 'px'); }
  });
  const up = e => {
    if (e.pointerType === 'mouse') { if (e.type === 'pointercancel') clearMouse(); return; }
    const t = touches.get(e.pointerId);
    if (t?.kind === 'stick') resetStick();
    touches.delete(e.pointerId);
  };
  ui.addEventListener('pointerup', up); ui.addEventListener('pointercancel', up); ui.addEventListener('lostpointercapture', up); ui.addEventListener('contextmenu', e => e.preventDefault());
  function look(dx, dy, k) { const slow = onTarget ? .55 : 1, z = C.fov / 72; /* look friction over a target (like Conquest's touch assist) and slower while zoomed */ yaw += dx * k * slow * z; pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * k * slow * z)); }
  fireBtn.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    if (!active || firePointer !== null) return;
    firePointer = e.pointerId; input.fire = true; fireBtn.classList.add('on');
  });
  // An interrupted touch may lose its implicit capture without a pointerup here.
  // Only the pointer that started the hold may release it.
  for (const event of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) fireBtn.addEventListener(event, e => {
    e.stopPropagation();
    if (e.pointerId === firePointer) clearHeldFire();
  });
  const tap = (btn, key) => btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); input[key] = true; });
  tap($('.melee'), 'melee'); tap(nadeBtn, 'nade'); tap($('.reload'), 'reload');
  adsBtn.addEventListener('click', e => { e.stopPropagation(); if (!active) return; adsToggle = !adsToggle; setAim(); });
  // Pointer actions keep their immediate response. A native keyboard or
  // assistive click has no pointer click count and must also reach the action.
  function contextAction(btn, action) {
    const activate = e => {
      if (!active || btn.hidden || btn.disabled) return;
      e.preventDefault(); e.stopPropagation(); action();
    };
    btn.addEventListener('pointerdown', activate);
    btn.addEventListener('click', e => { if (e.detail === 0) activate(e); });
  }
  contextAction(useBtn, () => { input.use = true; });
  contextAction(leaveBtn, () => exit('ship'));
  const handled = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyF', 'KeyV', 'KeyG', 'KeyR', 'KeyE', 'KeyQ', 'KeyZ']);
  const kd = e => {
    if (!active || !handled.has(e.code) || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable=true]') ||
        (e.code === 'Space' && e.target.closest?.('button'))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyF' || e.code === 'KeyV') input.melee = true;
    if (e.code === 'KeyG') input.nade = true;
    if (e.code === 'KeyR') input.reload = true;
    if (e.code === 'KeyE') { if (I.atShip(w) && !I.pickupOffer(w)) exit('ship'); else input.use = true; }
    if (e.code === 'KeyQ' || e.code === 'KeyZ') { adsToggle = !adsToggle; setAim(); }
  };
  const ku = e => keys.delete(e.code);
  addEventListener('keydown', kd, { capture: true, signal }); addEventListener('keyup', ku, { capture: true, signal });

  // ---- world
  let w = I.createWorld(power, (Date.now() / 1000) | 0), active = false, saved = null, onTarget = false, entering = false, ejecting = 0, bob = 0, walkPh = 0;
  let motion = 0, motionPhase = 0, shotAt = -Infinity, raiseAt = -Infinity, meleeAt = -Infinity;
  const viewPose = {}, recharging = { load: 0, settle: 0 }, viewPoseInput = { recharge: recharging };
  const glowStatic = staticGlows(cap);
  async function enter() {
    if (active || entering || signal.aborted) return; entering = true;
    ui.hidden = false; fade.classList.remove('off'); fade.textContent = 'DISEMBARKING…';
    S.add(root); root.visible = true;
    // The model and existing viewmodel assets warm in parallel. Only an actual asset
    // failure or timeout uses the fallback, leaving the next boarding free to recover.
    [crew] = await Promise.all([crewDuringBoarding(R), loadGuns().catch(() => {})]);
    if (!crew) crew = fallbackCrew();
    root.add(crew.im);
    for (let i = 0; i < CREW_CAPACITY; i++) crew.im.setColorAt(i, tint);
    crew.im.instanceColor.needsUpdate = true;
    root.traverse(o => o.layers.set(INTERIOR_LAYER));
    saved = { mask: C.layers.mask, near: C.near, far: C.far, fov: C.fov, lights: [] };
    S.traverse(o => { if (o.isLight && !o.layers.isEnabled(INTERIOR_LAYER) && o.layers.isEnabled(5)) { o.layers.enable(INTERIOR_LAYER); saved.lights.push(o); } });
    // warm every program inside with everything visible (guns, pickups, crew, glows), then hide again
    const vis = []; for (const g of guns.values()) { g.vm.visible = true; g.pick.count = 1; vis.push(g); } if (crew) crew.im.count = 1; glow.count = 1; orbs.count = 1;
    C.layers.set(INTERIOR_LAYER); poseCam();
    try { await R.compileAsync(root, C, S); } catch { /* links on first frame */ }
    for (const g of vis) { g.vm.visible = false; g.pick.count = 0; }
    w = I.createWorld(power, (Date.now() / 1000) | 0); yaw = w.player.yaw; pitch = 0; resetInput();
    bob = walkPh = motion = motionPhase = recharging.load = recharging.settle = 0; shotAt = meleeAt = -Infinity; raiseAt = w.t;
    active = true; entering = false; window.__capInterior = api;
    (window.__preRender = window.__preRender || []).push(preRender);
    hud.board(cap.name, I.objective(w).text); hud.show(true);
    hint.textContent = matchMedia('(pointer:fine)').matches ? 'WASD move · Shift run · click to look with the mouse · LMB fire · Q / Z aim · F melee · G grenade · R reload · E use' : 'Left: move (push far to run) · Right: look';
    setTimeout(() => fade.classList.add('off'), 120);
  }
  function exit(why = 'ship') {
    if (!active) return; active = false; resetInput();
    fade.classList.remove('off');
    const pr = window.__preRender; if (pr) { const i = pr.indexOf(preRender); if (i >= 0) pr.splice(i, 1); }
    if (saved) { C.layers.mask = saved.mask; C.near = saved.near; C.far = saved.far; C.fov = saved.fov; C.updateProjectionMatrix(); for (const l of saved.lights) l.layers.disable(INTERIOR_LAYER); saved = null; }
    if (crew) {
      crew.im.count = 0;
      crew.im.removeFromParent();
      if (!crew.textured) { crew.im.dispose(); crew.im.geometry.dispose(); crew.im.material.dispose(); }
      crew = null;
    }
    root.visible = false; root.removeFromParent();
    inputLifetime.abort();
    if (document.pointerLockElement === ui) document.exitPointerLock?.();
    hud.dispose(); ui.remove(); st.remove();
    if (window.__capInterior === api) window.__capInterior = null;
    onExit?.(why);
  }
  function eject() { if (active && !ejecting) { ejecting = 1.2; fade.textContent = 'ESCAPE POD AWAY'; fade.classList.remove('off'); } }
  // ---- per frame (called by capital-battle.mjs while active)
  let lastPh = null;
  function frame(dt) {
    if (!active) return;
    if (ejecting) { ejecting -= dt; if (ejecting <= 0) { ejecting = 0; exit('pod'); } return; }
    const ph = phase(); if (ph !== lastPh) { I.setPhase(w, ph); lastPh = ph; }
    if (ph === 'down') { eject(); return; }
    // Sample each input source independently. A queued key must not cancel touch
    // movement, and releasing the last key must not leave the player walking.
    const held = (...codes) => codes.some(code => keys.has(code));
    const mx = Number(held('KeyD', 'ArrowRight')) - Number(held('KeyA', 'ArrowLeft'));
    const mz = Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'));
    const ev = I.step(w, dt, { ...input, mx: mx || input.mx, mz: mz || input.mz, run: input.run || held('ShiftLeft', 'ShiftRight'),
      fire: input.fire || mouseFire || held('Space'), ads: adsToggle || mouseAds, look: { yaw, pitch } });
    yaw = w.player.yaw; pitch = w.player.pitch;   // recoil + recovery moved the view
    input.melee = input.nade = input.use = input.reload = false;
    for (const e of ev) onEvent(e);
    blastMesh.visible = !w.blastOpen;
    draw(dt);
    // context buttons: weapon pickup, take off at your ship
    const offer = I.pickupOffer(w); useBtn.hidden = !offer; if (offer) useBtn.textContent = `Swap → ${FPS_WEAPONS[offer.weapon].name}`;
    leaveBtn.hidden = !I.atShip(w); leaveBtn.textContent = ph === 'escape' ? '⬆ Take off NOW' : '⬆ Take off';
    nadeBtn.disabled = w.player.nades <= 0; nadeBtn.textContent = `◉${w.player.nades}`;
    const o = I.objective(w), esc = ph === 'escape' ? ` · ☢ ${Math.ceil(boomIn())} s` : '';
    hud.frame(dt, { aim: w.player.aim, moving: Math.min(1, w.player.speed / 5), fov: C.fov, shield: w.player.shield, hp: w.player.hp, nades: w.player.nades, objective: o.text + esc, onTarget });
    marks(o);
  }
  function onEvent(e) {
    if (e.e === 'boom') booms.push({ x: e.x, y: e.y, z: e.z, t: w.t });
    else if (e.e === 'hit') hud.hit(e.kills ? 'kill' : e.head ? 'head' : 'body');
    else if (e.e === 'hurt') { const a = e.from ? Math.atan2(e.from.x - w.player.x, -(e.from.z - w.player.z)) - yaw : 0; hud.hurt(a); }
    else if (e.e === 'shot') shotAt = w.t;
    else if (e.e === 'melee') meleeAt = w.t;
    else if (e.e === 'flee') hud.caption('Their leader is down · the squad breaks!', 1.8);
    else if (e.e === 'kill' && e.leader) say?.('Squad leader down');
    else if (e.e === 'node') hud.caption('Emitter destroyed', 1.4);
    else if (e.e === 'gen') { hud.caption('⚡ Shield generator destroyed!', 2.6); onGen?.(); }
    else if (e.e === 'blast') hud.caption('Blast door open · reactor ahead', 2.2);
    else if (e.e === 'core') { hud.caption('☢ CORE BREACHED · RUN TO YOUR SHIP!', 3); onCore?.(); }
    else if (e.e === 'down') { hud.caption('Down! Regrouping at your ship…', 2.6); }
    else if (e.e === 'swap') { shotAt = -Infinity; raiseAt = w.t; hud.caption(FPS_WEAPONS[e.weapon].name, 1.2); }
    else if (e.e === 'pick') hud.caption(e.what === 'grenade' ? '+1 grenade' : 'Ammo', .9);
  }
  // ---- drawing
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Qt = new THREE.Quaternion(), Sc = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), COL = new THREE.Color(), V = new THREE.Vector3(), D = new THREE.Vector3();
  let ng = 0, no = 0;
  const box = (x, y, z, sx, sy, sz, c, k = 1, ry = 0) => { if (ng >= MAXG) return; M.compose(P.set(x, y, z), Qt.setFromEuler(E.set(0, ry, 0)), Sc.set(sx, sy, sz)); glow.setMatrixAt(ng, M); glow.setColorAt(ng++, COL.setHex(c).multiplyScalar(k)); };
  const orb = (x, y, z, r, c, k = 1) => { if (no >= 64) return; M.compose(P.set(x, y, z), Qt.identity(), Sc.set(r, r, r)); orbs.setMatrixAt(no, M); orbs.setColorAt(no++, COL.setHex(c).multiplyScalar(k)); };
  const seg = (a, b, wdt, c, k = 1) => { if (ng >= MAXG) return; P.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); D.set(b.x - a.x, b.y - a.y, b.z - a.z); const L = D.length(); if (L < .01) return;
    M.lookAt(V.set(a.x, a.y, a.z), V.clone().add(D), THREE.Object3D.DEFAULT_UP); M.scale(Sc.set(wdt, wdt, L)); M.setPosition(P); glow.setMatrixAt(ng, M); glow.setColorAt(ng++, COL.setHex(c).multiplyScalar(k)); };
  function draw(dt) {
    const t = w.t; ng = 0; no = 0;
    for (const g of glowStatic) box(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7] * (.85 + .15 * Math.sin(t * 2 + g[0])), g[8] || 0);
    // door chevrons pulse toward the next room; the landing pad ring
    for (const m of I.DOOR_MARKERS) { const k = .5 + .5 * Math.sin(t * 4), locked = m.to.startsWith('Reactor') && !w.blastOpen; box(m.x, .05, m.z, 4, .05, 1, locked ? 0xff4030 : 0x3dff7a, .35 + .4 * k); }
    // generator: column glow + emitters; core: pulsing sphere + rings
    if (!w.genDown) { orb(-23, 5 + Math.sin(t) * .3, -84, 2.2 + .2 * Math.sin(t * 3), 0x7fd4ff, .8); for (let i = 0; i < 3; i++) box(-23, 2 + i * 2.6, -84, 7, .25, 7, 0x7fd4ff, .5, t * (i % 2 ? 1 : -1)); }
    for (const n of w.nodes) if (n.hp > 0) orb(n.x, n.y, n.z, n.r * (1 + .08 * Math.sin(t * 6)), 0x9fe8ff, .5 + .5 * n.hp / I.TUNE.node); else orb(n.x, n.y - .8, n.z, .5, 0xff6a3a, .3);
    const c = w.core, crit = w.coreDown || w.phase === 'escape';
    orb(c.x, c.y + Math.sin(t * 1.3) * .4, c.z, c.r * (crit ? 1 + .25 * Math.sin(t * 18) : 1), crit ? 0xff5a2a : 0xffc46a, w.phase === 'reactor' || crit ? 1 : .7);
    for (let i = 0; i < 2; i++) box(c.x, c.y, c.z, 9 - i * 2, .3, 9 - i * 2, crit ? 0xff3a1a : 0xff9a3a, .7, t * (i ? -1.6 : 1.1));
    if (crit) for (let i = 0; i < 4; i++) { const a = t * 2 + i * 1.6; orb(c.x + Math.cos(a) * 6, 2 + (t * 4 + i) % 12, c.z + Math.sin(a) * 6, .6, 0xff7a3a, .8); }
    // grenades, explosions (as orbs), tracers
    for (const g of w.nades) orb(g.x, g.y, g.z, .18, g.mine ? 0x9fe8ff : 0xff5a4a, 1.5);
    for (const b of booms) { const u = (t - b.t) / .55; if (u < 1) orb(b.x, b.y + .5, b.z, 1 + u * 5, 0xffb060, 1 - u); }
    booms = booms.filter(b => t - b.t < .6);
    for (const tr of w.tracers) { const age = t - tr.t; const a = tr.foe ? tr.a : { x: tr.a.x + Math.sin(yaw) * .6 + Math.cos(yaw) * .18, y: tr.a.y - .16, z: tr.a.z - Math.cos(yaw) * .6 + Math.sin(yaw) * .18 };
      seg(a, tr.b, tr.foe ? .07 : .05, tr.foe ? 0xff6a4a : 0xffe2a0, 1 - age / .12); if (tr.foe && age < .05) orb(tr.a.x, tr.a.y, tr.a.z, .25, 0xffa060, 1); }
    // pickups: a slow spin + a ring under each
    for (const g of guns.values()) g.pick.count = 0;
    for (const d of w.drops) { const g = guns.get(FPS_WEAPONS[d.weapon].model); box(d.x, .03, d.z, 1.1, .03, 1.1, 0xffd27a, .5 + .3 * Math.sin(t * 5)); if (!g || g.pick.count >= 8) continue;
      M.compose(P.set(d.x, .45 + .08 * Math.sin(t * 2 + d.id), d.z), Qt.setFromEuler(E.set(0, t + d.id, 0)), Sc.set(1, 1, 1)); g.pick.setMatrixAt(g.pick.count++, M); }
    for (const g of guns.values()) g.pick.instanceMatrix.needsUpdate = true;
    // crew
    if (crew) {
      let n = 0;
      for (const f of w.foes) {
        if (f.state === 'dead' && t - f.deadT > 6) continue;
        const dead = f.state === 'dead', fall = dead ? Math.min(1, (t - f.deadT) / .5) : 0, s = f.leader ? 1.12 : 1;
        if (f.moving) f.ph += dt * (f.state === 'flee' ? 5.4 : 3.6) / crew.stride;
        E.set(-fall * Math.PI / 2 * .95, Math.PI - f.yaw, 0, 'YXZ');   // citizen meshes face +z at rotation 0
        M.compose(P.set(f.x, -fall * .2, f.z), Qt.setFromEuler(E), Sc.set(s, s, s)); crew.im.setMatrixAt(n, M);
        if (crew.anim) { const k = crew.anim.itemSize; crew.anim.array[n * k] = f.ph; crew.anim.array[n * k + 1] = f.moving && !dead ? 1 : 0; }   // itemSize 4 when loaded through loadConquestInfantry (pose/look stay 0)
        // leader: a crest light over the head; muzzle flash when it just fired
        if (f.leader && !dead) orb(f.x, 2.35 * s, f.z, .16, f.state === 'flee' ? 0x888888 : 0xffd27a, 1);
        n++;
      }
      crew.im.count = n; crew.im.instanceMatrix.needsUpdate = true; if (crew.anim) crew.anim.needsUpdate = true; E.order = 'YXZ';
      for (const f of w.foes) if (f.state !== 'dead' && f.state !== 'flee' && f.alert && f.cool > 0 && f.cool < .06) orb(f.x + Math.sin(f.yaw) * .5, 1.35, f.z - Math.cos(f.yaw) * .5, .22, 0xffb060, 1);
    }
    glow.count = ng; orbs.count = no; for (const m of [glow, orbs]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    // what is under the crosshair (aim slowdown + red crosshair)
    const { o, d } = I.eyeRay(w.player); onTarget = false; const tw = I.wallT(w, o, d, 80);
    for (const f of w.foes) { if (f.state === 'dead') continue; const h = I.rayBody(o, d, f); if (h && h.t < tw) { onTarget = true; break; } }
    const moving = w.player.speed > .5;
    motion = blendVisual(motion, moving ? Math.min(1, w.player.speed / 4) : 0, dt, 10);
    const aim = w.player.aim, weapon = FPS_WEAPONS[aim.id];
    stepRecharge(recharging, aim.reload, weapon.reload, weapon.model === 'plasma-pistol', dt);
    motionPhase += dt * 7 * motion;
    if (moving) walkPh += dt * w.player.speed * 1.6;
    bob = moving ? Math.sin(walkPh) * .035 * (1 - w.player.aim.ads) : bob * .9;
  }
  let booms = [];
  function poseCam() {
    const p = w.player; P.set(p.x, I.TUNE.eye + bob, p.z).add(root.position); C.position.copy(P);
    const sw = swayOf(w.player.aim, w.t); E.set(pitch + sw[1], -(yaw + sw[0]), 0, 'YXZ'); C.quaternion.setFromEuler(E);   // scope sway (shots follow it in the core)
    const f = fovOf(w.player.aim, 72); if (Math.abs(C.fov - f) > .01 || C.near !== .05) { C.fov = f; C.near = .05; C.far = 400; C.updateProjectionMatrix(); }
    C.updateMatrixWorld(true);
    // viewmodel: lower-right, centred while aiming, kicks back on each shot
    const a = w.player.aim, gm = guns.get(FPS_WEAPONS[a.id].model);
    for (const g of guns.values()) g.vm.visible = false;
    if (gm && !(FPS_WEAPONS[a.id].scope && a.ads > .7)) {
      const weapon = FPS_WEAPONS[a.id], fx = FX[fxOf(weapon.model)], ads = a.ads, compact = weapon.model === 'plasma-pistol';
      viewPoseInput.swapAge = w.t - raiseAt;
      viewPoseInput.move = motion; viewPoseInput.phase = motionPhase; viewPoseInput.ads = ads;
      viewPoseInput.shotAge = w.t - shotAt; viewPoseInput.recovery = fx.rec; viewPoseInput.compact = compact;
      const p = actionMotion(viewPoseInput, viewPose);
      const ma = w.t - meleeAt, jab = ma >= 0 && ma < .32 ? Math.sin(ma / .32 * Math.PI) ** 2 : 0;
      poseHeldProp(gm.vm, C, root.position, V, p, fx, ads, compact, jab);
      gm.vm.visible = true;
    }
  }
  function preRender() { if (active) { C.layers.set(INTERIOR_LAYER); poseCam(); } }
  // markers: door signs + the objective
  const markEls = new Map();
  function marks(o) {
    const list = [...I.DOOR_MARKERS.map((m, i) => ({ id: 'd' + i, x: m.x, y: 3.2, z: m.z, text: `▶ ${m.to}` })), { id: 'obj', x: o.x, y: 2.4, z: o.z, text: '◆ ' + o.text.split(' · ')[0], obj: true }];
    for (const m of list) {
      let el = markEls.get(m.id); if (!el) { el = document.createElement('b'); if (m.obj) el.className = 'obj'; marksEl.append(el); markEls.set(m.id, el); }
      P.set(m.x, m.y, m.z).add(root.position); const dist = Math.hypot(m.x - w.player.x, m.z - w.player.z); P.project(C);
      const show = P.z < 1 && Math.abs(P.x) < 1 && Math.abs(P.y) < 1 && (m.obj || dist < 30);
      el.hidden = !show; if (!show) continue;
      const txt = `${m.text} · ${Math.round(dist)} m`; if (el.textContent !== txt) el.textContent = txt;
      el.style.setProperty('--x', Math.round((P.x + 1) / 2 * innerWidth - 40) + 'px'); el.style.setProperty('--y', Math.round((1 - P.y) / 2 * innerHeight) + 'px');
    }
  }
  const api = {
    enter, exit, eject, frame, get active() { return active || entering; },
    ...(TEST ? { crewVisual: () => {
      if (!crew) return null;
      const { im, textured } = crew;
      return { textured, map: !!im.material.map, depthTest: im.material.depthTest, triangles: im.geometry.index?.count / 3,
        count: im.count, capacity: im.instanceMatrix.count, layer: im.layers.isEnabled(INTERIOR_LAYER), fog: im.material.fog };
    }, weaponPose: () => ({ ...viewPose, move: motion, model: FPS_WEAPONS[w.player.aim.id].model, visible: !!guns.get(FPS_WEAPONS[w.player.aim.id].model)?.vm.visible }) } : {}),
    stats: () => ({ active, x: +w.player.x.toFixed(1), z: +w.player.z.toFixed(1), hp: Math.round(w.player.hp), shield: Math.round(w.player.shield), weapon: w.player.aim.id, ammo: w.player.aim.ammo, nades: w.player.nades,
      foes: w.foes.filter(f => f.state !== 'dead').length, dead: w.foes.filter(f => f.state === 'dead').length, squads: Object.keys(w.squads), gen: w.genDown, core: w.coreDown, blast: w.blastOpen, phase: w.phase, kills: w.player.kills,
      draws: { glow: glow.count, orbs: orbs.count, crew: crew?.im.count || 0 }, programs: R.info.programs?.length || 0 }),
  };
  if (TEST) Object.assign(api, { world: () => w, tp: (x, z, yw = 0) => { w.player.x = x; w.player.z = z; yaw = yw; pitch = 0; }, look: (yw, pt = 0) => { yaw = yw; pitch = pt; }, input, god: on => { w.god = on; },
    killAll: () => { for (const f of w.foes) if (f.state !== 'dead') { f.hp = 0; f.state = 'dead'; f.deadT = w.t; } } });
  return api;
}

// ---------- deck geometry: floors, ceilings, walls with doorways cut where rooms meet, crates, set pieces ----------
function buildDecks(cap) {
  const parts = [], C3 = new THREE.Color();
  const ROOM = { hangar: [0x8f959e, 0x585d66], corridor: [0x7a8089, 0x4d525a], gen: [0x6f7f8f, 0x46505a], bridge: [0x8a8f99, 0x50555e], reactor: [0x5c5f66, 0x3a3c42], door: [0x6a4a3a, 0x3a302a] };
  const add = (w, h, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); const n = g.attributes.position.count, c = new Float32Array(n * 3); C3.set(col); for (let i = 0; i < n; i++) c.set([C3.r, C3.g, C3.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); parts.push(g); };
  const T = .4;
  for (const r of I.RECTS) {
    const [wall, floor] = ROOM[r.room] || ROOM.corridor, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, W = r.x1 - r.x0, D = r.z1 - r.z0;
    if (r.locked) continue;   // the blast door is its own mesh (blastMesh), hidden once it opens
    add(W, T, D, cx, -T / 2, cz, floor); add(W, T, D, cx, r.h + T / 2, cz, wall);
    // four walls, minus the spans shared with neighbouring rects (doorways)
    for (const [axis, at, a0, a1] of [['x', r.x0, r.z0, r.z1], ['x', r.x1, r.z0, r.z1], ['z', r.z0, r.x0, r.x1], ['z', r.z1, r.x0, r.x1]]) {
      let spans = [[a0, a1]];
      for (const o of I.RECTS) { if (o === r) continue;
        const touch = axis === 'x' ? (Math.abs(o.x1 - at) < .01 || Math.abs(o.x0 - at) < .01) && o.z1 > a0 && o.z0 < a1 : (Math.abs(o.z1 - at) < .01 || Math.abs(o.z0 - at) < .01) && o.x1 > a0 && o.x0 < a1;
        if (!touch) continue; const c0 = axis === 'x' ? o.z0 : o.x0, c1 = axis === 'x' ? o.z1 : o.x1;
        spans = spans.flatMap(([s0, s1]) => c1 <= s0 || c0 >= s1 ? [[s0, s1]] : [[s0, Math.max(s0, c0)], [Math.min(s1, c1), s1]].filter(([u, v]) => v - u > .05));
        // the lintel above a doorway into a taller room
        const lo = Math.min(o.h, r.h); if (r.h > lo + .1) { const m0 = Math.max(a0, c0), m1 = Math.min(a1, c1); if (axis === 'x') add(T, r.h - lo, m1 - m0, at, lo + (r.h - lo) / 2, (m0 + m1) / 2, wall); else add(m1 - m0, r.h - lo, T, (m0 + m1) / 2, lo + (r.h - lo) / 2, at, wall); }
      }
      for (const [s0, s1] of spans) { if (axis === 'x') add(T, r.h, s1 - s0, at, r.h / 2, (s0 + s1) / 2, wall); else add(s1 - s0, r.h, T, (s0 + s1) / 2, r.h / 2, at, wall); }
    }
    // wall ribs every 6 m (corridors/rooms read as a ship, not a box)
    if (r.room !== 'door') for (let z = r.z0 + 3; z < r.z1 - 1; z += 6) for (const x of [r.x0 + .25, r.x1 - .25]) add(.5, r.h, .6, x, r.h / 2, z, 0x60656d);
  }
  for (const c of I.CRATES) add(c.x1 - c.x0, c.h, c.z1 - c.z0, (c.x0 + c.x1) / 2, c.h / 2, (c.z0 + c.z1) / 2, 0x9a7a4a);
  // hangar: your dropship on the pad, the open mouth (a dark band), catwalk
  add(6, 2.2, 12, I.SHIP_AT.x, 1.6, I.SHIP_AT.z, 0xb8c0cc); add(12, .4, 4, I.SHIP_AT.x, 2, I.SHIP_AT.z + 2, 0x8a929e); add(2.4, 1.4, 3, I.SHIP_AT.x, 3.2, I.SHIP_AT.z - 3.4, 0x3a5a7a);
  for (const x of [-2.4, 2.4]) add(.4, 1.2, .4, I.SHIP_AT.x + x, .6, I.SHIP_AT.z, 0x55595f);
  add(60, 1, 2, 0, 15.5, 34, 0x40444c); add(4, .3, 50, -27.5, 8, 0, 0x6a6f78);
  // generator column, emitter pedestals, core pit rim + reactor catwalk
  const cyl = (r0, r1, h, x, y, z, col, n = 16) => { const g = new THREE.CylinderGeometry(r0, r1, h, n, 1).toNonIndexed(); g.translate(x, y, z); const k = g.attributes.position.count, c = new Float32Array(k * 3); C3.set(col); for (let i = 0; i < k; i++) c.set([C3.r, C3.g, C3.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); parts.push(g); };
  cyl(2.6, 3, 10.5, -23, 5.25, -84, 0x56606c); for (const n of I.NODES) cyl(.8, 1, 1.4, n.x, .7, n.z, 0x4a5058, 8);
  cyl(5.6, 5.6, .8, 0, .4, -151, 0x3a3c42, 24); cyl(1.2, 1.6, 20, 0, 10, -151, 0x2a2c30, 10);
  for (const [x, z] of [[-14, -137], [14, -137], [-14, -165], [14, -165]]) add(1, 20, 1, x, 10, z, 0x50545c);
  // bridge: window wall (dark, stars come from the glow strips) + command chair
  add(17, 3, .2, 17, 3, -113.8, 0x101420); add(1.4, 1.2, 1.4, 17, .6, -104, 0x6a4a3a);
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  // box-projected UVs (4 m tiles) onto the hull panel texture
  const p = pos, nr = geo.attributes.normal.array, uv = new Float32Array(n * 2);
  for (let t = 0; t < n / 3; t++) { const i = t * 9, ax = Math.abs(nr[i]), ay = Math.abs(nr[i + 1]), az = Math.abs(nr[i + 2]);
    for (let k = 0; k < 3; k++) { const x = p[i + k * 3], y = p[i + k * 3 + 1], z = p[i + k * 3 + 2], j = (t * 3 + k) * 2; if (ay >= ax && ay >= az) { uv[j] = x / 4; uv[j + 1] = z / 4; } else if (ax >= az) { uv[j] = z / 4; uv[j + 1] = y / 4; } else { uv[j] = x / 4; uv[j + 1] = y / 4; } } }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeBoundingSphere();
  void cap; return geo;
}
function blastGeometry(r) {
  const g = new THREE.BoxGeometry(r.x1 - r.x0, r.h, .8).toNonIndexed(); g.translate((r.x0 + r.x1) / 2, r.h / 2, (r.z0 + r.z1) / 2);
  const n = g.attributes.position.count, c = new Float32Array(n * 3), C3 = new THREE.Color(0x9a4a2a); for (let i = 0; i < n; i++) c.set([C3.r, C3.g, C3.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// static light strips (x,y,z, sx,sy,sz, colour, intensity, rotY)
function staticGlows(cap) {
  const out = [], c = cap.glow || 0x7fd4ff;
  for (const r of I.RECTS) { if (r.locked) continue; const cx = (r.x0 + r.x1) / 2, len = r.z1 - r.z0;
    if (r.room === 'corridor') { if (len > 6) { out.push([cx, r.h - .15, (r.z0 + r.z1) / 2, .25, .08, len - 2, c, .55]); out.push([r.x0 + .3, .25, (r.z0 + r.z1) / 2, .06, .06, len - 2, 0xffa040, .35]); out.push([r.x1 - .3, .25, (r.z0 + r.z1) / 2, .06, .06, len - 2, 0xffa040, .35]); } }
    else for (let x = r.x0 + 4; x < r.x1 - 2; x += 8) out.push([x, r.h - .2, (r.z0 + r.z1) / 2, .4, .1, len - 4, c, .45]); }
  // landing zone (big painted ring) + an arrow line from the pad to the corridor door
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; out.push([Math.cos(a) * 7, .04, 16 + Math.sin(a) * 7, 2.6, .04, .3, 0xffd27a, .55, -a + Math.PI / 2]); }
  for (let z = 6; z > -33; z -= 4) out.push([0, .04, z, .4, .04, 2.2, 0x3dff7a, .4]);
  out.push([0, 15.2, 35, 60, .2, .4, 0x7fd4ff, .5]);   // hangar mouth force-field edge
  out.push([17, 3, -113.6, 16, 2.6, .05, 0x1a2a4a, .6]);   // bridge window glow
  return out;
}

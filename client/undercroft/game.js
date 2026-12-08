// The Ruin of Vael Ithren: an original third-person action RPG slice beneath BURN City (entered from the Ember Crossroads).
// Local-device save only (localStorage 'bcUndercroftRPG'); Eternal Grind's save is never touched. No real-money rewards.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as R from './rpg-core.mjs';
import * as MAP from './ruin-map.mjs';
import { buildWorld, updateWorld, disposeWorld, setPedestal, openGate, setBossDoor, freeHeart, takeHeart, glow, glowTex, wx } from './world.js';
import { Enemy, disposeShared } from './actors.js';
import { Hero, loadFolk, disposeFolk } from './hero.js';
import { loadCritters, disposeCritters } from './undead.js';
import { loadArsenal, KINDS, Rig } from './arsenal.js';
import * as UI from './ui.js';
import * as SFX from './sfx.js';
import * as Tut from './tutorial.js';
import * as Vale from './dawnmere.js';
import * as DW from './dawnmere-gen.mjs';
import { IthrenNet } from './ithren-net.js';
import { createSoundscape } from './soundscape.js';
import { createValeMusic } from './vale-music.js';   // Derrik's Wilds tracks in Dawnmere Vale; ?valemusic=0 = procedural score only
import { createWeather } from './weather.js';
import * as Life from './ashwick-life.mjs';
import * as AQ from './ashwick-quests.mjs';
import * as IL from './ithren-lore.mjs';
import * as VL from './vale-life.mjs';
import { createWildlife, loadWildlife } from './wildlife.js';
import { loadWildThreats } from './undead.js';
import { createPaleHart } from './pale-hart.js';
import { entryPlan } from './entry.mjs';
import * as Deeds from './deeds.mjs';
import * as AB from './abilities.mjs';   // hotbar abilities (Cleave, Second Wind, War Cry); ?abilities=0 = off
import * as TAL from './talents.mjs';   // talents v1 (points per level, 3 trees, Menu > Talents); ?talents=0 = off
import * as DEEP from './ravine-deep.mjs';   // Thornback Deep, the ravine dungeon (runtime ravine-deep.js, lazy); ?dungeon=0 = off
import { createFoeFx } from './foe-fx.js';
import { createFoeLearn } from './foe-learn.js';   // self-learning foes (foe-learn.mjs): player model, tactic bandit, director; ?learnai=0 / Options > Adaptive foes   // ground telegraphs for foe-ai.mjs (Thornmother pounce ring / bite cone)
import * as MM from './vale-mmo.mjs';   // Dawnmere 2 data (towns, foes, sites); the runtime (vale-mmo.js) loads lazily in enterVale
import { createBrowserFit } from './browser-fit.mjs';   // adaptive quality, context loss, save on hide, lazy gamepad, fullscreen + controls card
import { attachCloud } from './cloud-save.mjs';   // cloud save: pulls a newer copy from another device BEFORE R.load below (signed-in only, ?sync=0 off)

const Q = new URLSearchParams(location.search), TEST = Q.has('ugtest');
const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
const save0 = R.load(store);
const ENTRY = entryPlan(Q, save0);   // ?entry=vale (the Descent Gate) | ?world=1 (resume Dawnmere) | the ruin (Ember Stair)
function autoTier() { if (['low', 'medium', 'high'].includes(Q.get('tier'))) return Q.get('tier'); if (save0.settings.tier) return save0.settings.tier; const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; if (touch) return mem <= 3 || cores <= 4 ? 'low' : 'medium'; return cores <= 4 ? 'medium' : 'high'; }
const tier = autoTier();
if (touch) document.body.classList.add('touch');

const G = window.__ruinG = { tier, touch, save: save0, modal: null, sens: save0.settings.sens || 1, muted: false, explored: new Set(), enemies: [], bolts: [], shots: [], rings: [], fx: [], t: 0, hitstop: 0, shake: 0, listeners: [], running: true, realm: 'ruin', R, worldSlain: new Set(), entry: ENTRY };
UI.init(G);
const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); G.listeners.push([el, ev, fn, o]); };

// ------------------------------------------------------------------ renderer + scene
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier !== 'low' && !touch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, tier === 'high' ? 2 : tier === 'medium' ? 1.5 : 1));
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = tier === 'low' ? 1.25 : 1.1;
renderer.shadowMap.enabled = tier === 'high'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d0a08); scene.fog = new THREE.FogExp2(0x15100c, tier === 'low' ? .03 : .021);
const camera = new THREE.PerspectiveCamera(touch ? 62 : 58, innerWidth / innerHeight, .1, 140);
G.scene = scene; G.camera = camera; G.renderer = renderer;
let composer = null, bloom = null;
if (tier !== 'low') { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), tier === 'high' ? .62 : .5, .55, .78); composer.addPass(bloom); composer.addPass(new OutputPass()); }
// Warm-ups must compile programs for the target they are drawn into: with bloom on, everything renders into the composer's
// linear buffer, so compiling against the screen (sRGB output) built the wrong variants and the real ones still linked
// mid-play (the first-render stall at Thornback Ravine). ?warmfix=0 restores the old screen-target warm-up.
const WARMFIX = Q.get('warmfix') !== '0';
const FASTVALE = Q.get('fastvale') !== '0';   // Dawnmere entries: prefetch the vale during boot, never draw/warm the ruin a returning hero skips
if (Q.get('touchfit') === '0') { const tf = document.getElementById('touchFit'); if (tf) tf.remove(); }   // phone tap-target sheet (touch-fit.css) kill switch
G.compileFor = (obj = scene, cam = camera, sc = scene) => { const prev = renderer.getRenderTarget(); if (WARMFIX && composer) renderer.setRenderTarget(composer.readBuffer); let p = null; try { p = renderer.compileAsync ? renderer.compileAsync(obj, cam, sc) : (renderer.compile(obj, cam, sc), null); } catch (e) { } finally { renderer.setRenderTarget(prev); } return p || Promise.resolve(); };
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (composer) { composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); } }
resize(); on(window, 'resize', resize);
const BF = G.bf = createBrowserFit({ G, renderer, getComposer: () => composer, bloom, canvas, persist, UI, touch });
const mouseOK = () => !touch || (BF.hybrid && BF.input === 'kbm');   // a touchscreen laptop's real mouse still attacks / blocks / captures the look
const texLoader = new THREE.TextureLoader(), texCache = new Map();
function loadTex(url, srgb) { if (texCache.has(url)) return texCache.get(url); const p = texLoader.loadAsync(url).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = tier === 'high' ? 8 : 4; return t; }); texCache.set(url, p); return p; }
// two dedicated fx lights (fireballs, frost wisps); light count stays constant so shaders never recompile mid-fight
const fill = new THREE.PointLight(0xffc89a, tier === 'low' ? 0 : 7, 9, 2); scene.add(fill); G.fill = fill;
const fxLights = [0, 1].map(() => { const L = new THREE.PointLight(0xff7a30, 0, 9, 2); scene.add(L); return L; });

// ------------------------------------------------------------------ boot
const LORE = ['Below the Ember Crossroads the pale builders left their halls, their lumen stones, and their dead.', 'The Heartstone kept the dead asleep. Now it is dark, and they walk.', 'Vaelor was the last warden of Vael Ithren. He would not leave his throne, even in death.'];
document.getElementById('loadLore').textContent = LORE[Math.floor(Math.random() * LORE.length)];
async function boot() {
  const H = G.save.hero, sexes = ['m', 'f'];
  UI.loading(.04, ENTRY.gate ? 'Opening the road to Dawnmere…' : 'Loading the ruin…');
  const gl = new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader();
  const [folk, critters, propsG, crystalG, skullpileG, skullG, arsenal] = await Promise.all([loadFolk(sexes, f => UI.loading(.05 + f * .2)),
    loadCritters(),
    gl.loadAsync('assets/models/dungeon_props.glb'), gl.loadAsync('../assets/underground/models/crystal.glb'), gl.loadAsync('../assets/underground/models/skullpile.glb'), gl.loadAsync('../assets/underground/models/skull-lo.glb'), loadArsenal()]);
  G.arsenal = arsenal; G.critters = critters;
  // straight into Dawnmere (Descent Gate / resume): fetch the vale's models now, while the ruin builds and its shaders compile
  // (or while a new hero is being made), instead of only after the fade; ?fastvale=0 = load them in enterVale as before
  if (ENTRY.vale && FASTVALE) { loadNature(); loadWildlife(); G.wildThreatsP = loadWildThreats(critters).catch(e => console.warn('wild threats', e)); }
  G.folk = folk; G.extra = [propsG, crystalG, skullpileG, skullG];
  const props = {}; for (const c of propsG.scene.children) props[c.name] = c;
  const bake = (g, h) => { let mesh = null; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; }); const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox(); const b = geo.boundingBox, s = h / (b.max.y - b.min.y); geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(s, s, s); if (!geo.attributes.normal) geo.computeVertexNormals(); return { geo, mat: mesh.material }; };
  const crystal = bake(crystalG, .9), skullpile = bake(skullpileG, .6), skull = bake(skullG, .26); for (const m of [skullpile.mat, skull.mat]) { m.color && m.color.setRGB(1.6, 1.5, 1.3); }
  crystal.geo.translate(0, -.45, 0);
  UI.loading(.42, 'Raising the halls…');
  G.W = await buildWorld({ scene, tier, gltf: { props, crystal, skullpile, skull }, loadTex, onProgress: f => UI.loading(.42 + f * .5) });
  G.baked = [crystal, skullpile, skull];
  if (G.save.ruin.solved) { openGate(G.W); G.W.gate.position.y = 4.4; MAP.PEDESTALS.forEach((_, i) => setPedestal(G.W, i, true)); }
  else { G.ped = MAP.PED_START.slice(); G.ped.forEach((v, i) => setPedestal(G.W, i, v)); }
  for (const [id, c] of Object.entries(G.W.chests)) if (G.save.ruin.chests[id]) { c.open = true; if (c.lid) c.lid.rotation.x = -1.2; }
  if (G.save.ruin.boss) { takeHeart(G.W); const tc = G.W.chests.throne; tc.obj.visible = true; }
  else if (G.save.ruin.slain) { freeHeart(G.W); G.W.chests.throne.obj.visible = true; }   // Hollow King already down: the Heartstone waits on the altar
  UI.loading(.95, 'Lighting the lumen…');
  // a returning hero headed straight for Dawnmere never sees the ruin: keep it hidden (nothing of it is drawn or linked)
  // and skip its shader warm-up; the vale has its own warm-up after the fade (several seconds saved on a phone)
  const skipRuin = FASTVALE && ENTRY.vale && !!G.save.hero; G.skipRuin = skipRuin;
  if (skipRuin) { if (G.W.root) G.W.root.visible = false; }
  else if (WARMFIX) await G.compileFor(scene); else renderer.compile(scene, camera);   // warm up shaders
  G.player = { x: wx(MAP.SPAWN.x), z: wx(MAP.SPAWN.z), y: 0, yaw: MAP.SPAWN.face, vx: 0, vz: 0, alive: true, hp: 100, mp: 50, st: 100, state: 'move', t: 0, combo: 0, cdFire: 0, cdHeal: 0, cdPot: 0, stDelay: 0, iframe: false, blocking: false, blockT: 0, attacking: false };
  cam.yaw = Math.PI; cam.pitch = .22;
  G.ready = true; UI.ready(); SFX.initAudio();
  if (!G.save.hero) startCreation(); else startPlay(false);
  loop();
}
// ------------------------------------------------------------------ creation
function startCreation() {
  G.mode = 'create'; G.previewSel = null; G.createYaw = null; document.body.classList.add('creating');
  UI.creation(sel => { const k = sel.race + sel.cls + sel.look.sex; if (k !== G.previewKey) { G.previewKey = k; if (G.createYaw != null) G.player.yaw = G.createYaw + Math.PI + .35; } G.previewSel = sel; buildHeroActor(null, sel.race, null, sel.cls); }, sel => {
    G.save.hero = R.newHero(sel); R.store(store, G.save); buildHeroActor(); startPlay(true);
  });
}
function buildHeroActor(model, race, H = G.save.hero, cls) {
  const P = G.player; if (P.actor) { scene.remove(P.actor.root); P.actor.dispose(); }
  const sel = G.previewSel, C = H ? R.classOf(H) : (cls === 'custom' ? R.customClass(sel.custom.major) : R.CLASSES[cls] || R.CLASSES.sentinel);
  const armorId = H ? (R.equipped(H, 'armor') ? H.inv.find(i => i.u === H.eq.armor).id : 'ragged_robe') : C.armor;
  const look = H ? { ...H.look, race: H.race, armor: armorId } : { ...(sel && sel.look || {}), race, armor: armorId };
  const a = new Hero(G.folk, look); P.actor = a; scene.add(a.root);
  a.root.position.set(P.x, 0, P.z); a.root.rotation.y = P.yaw;
  // weapon + shield from the arsenal (Rig places them in the hands every frame, IK for two-handed / bows / spears)
  const W = H ? (R.equipped(H, 'weapon') || R.ITEMS.rusty_blade) : R.ITEMS[C.weapon], two = R.TWO_HANDED[W.kind];
  const shD = H ? (!two && R.equipped(H, 'shield')) : (!two && C.off && R.ITEMS[C.off]);
  a.rig = new Rig(a, G.arsenal, { kind: W.kind || 'one', model: W.model || 'sword', shield: shD ? shD.model : null, tint: W.glow || 0, quiver: W.ammo === 'arrows', tier: W.x || 0, shTier: shD ? shD.x || 0 : 0 });   // tier: rarity sheen (arsenal.js)
  a.play(G.mode === 'create' ? 'Preview' : 'Idle'); P.kind = W.kind || 'one'; P.loaded = true; return a;
}
// ------------------------------------------------------------------ play
function startPlay(fresh) {
  G.mode = 'play'; document.body.classList.remove('creating'); const H = G.save.hero, S = G.stats = R.stats(H), P = G.player; setSpell((G.save.settings && G.save.settings.spell) || G.spellId || 'firebolt');
  if (!P.actor || G.previewSel) { G.previewSel = null; buildHeroActor(); }
  P.hp = S.hp; P.mp = S.mp; P.st = S.st; if (!G.skipRuin) spawnEnemies();
  if (!ENTRY.gate) UI.banner('The Ruin of Vael Ithren', fresh ? `${H.name} the ${R.RACES[H.race].n} ${R.classOf(H).n} descends` : 'The stair groans as you descend');
  SFX.ambience(!ENTRY.vale); SFX.setReverb(ENTRY.vale ? 0 : .3); if (!G.scape) G.scape = createSoundscape({ tier: G.tier });
  if (ENTRY.resetTut) G.save.tutorial = { done: false, skipped: false, step: 0 };
  if (ENTRY.guide && Tut.shouldGuide(G.save)) Tut.start(G, { touch });
  else if (!ENTRY.gate) G.save.ruin.seen.tut = true;   // the Descent Gate leaves the tutorial exactly as it was
  if (R.questState(G.save, 'lumen') === 'none' && !ENTRY.vale) setTimeout(() => { if (G.realm !== 'world') UI.msg('No quest yet? Warden Ossia in the Ledger Hall is looking for the Heartstone.', 'b'); }, 4000);
  if (H.pending) setTimeout(() => maybeLevelUp(true), 1200);
  R.store(store, G.save);
  if (ENTRY.vale && G.save.hero) enterVale({ reveal: Q.has('reveal'), hour: valeHour(Q.has('reveal')), spawn: ENTRY.spawn });
}
function spawnEnemies() {
  for (const e of G.enemies) e.dispose(); G.enemies = [];
  const lvl = G.save.hero.lvl; for (const d of MAP.ENEMIES) { if (d.k === 'boss' && (G.save.ruin.boss || G.save.ruin.slain)) continue; const e = new Enemy(G, d, R.enemyStats(d.k, lvl)); G.enemies.push(e); }
}
G.minionCount = () => G.enemies.filter(e => e.k === 'minion' && e.alive).length;

// ------------------------------------------------------------------ input
const inp = { f: 0, r: 0, keys: {}, sprint: false, atkDown: false, atkT: 0, heavyFired: false, block: false, dodge: false, fire: false, heal: false, use: false, pot: false, lookX: 0, lookY: 0 };
const cam = { yaw: Math.PI, pitch: .22, dist: 4.5, cur: new THREE.Vector3(), shakeV: new THREE.Vector3() };
on(window, 'keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); SFX.initAudio();
  if (G.modal === 'lock' && (k === ' ' || k === 'e')) { e.preventDefault(); G.lockKey && G.lockKey(); return; }
  if (G.modal === 'loot' && (k === 'e' || k === 'enter' || k === ' ')) { e.preventDefault(); G.lootKey && G.lootKey(); return; }
  if (G.modal === 'dlg' && (k === 'escape' || k === 'tab')) { e.preventDefault(); endTalk(); return; }
  if (k === 'n' && TAL.ON && G.mode === 'play' && !G.modal) { e.preventDefault(); document.exitPointerLock && document.exitPointerLock(); UI.menu('tal'); return; }
  if (k === 'tab' || k === 'i' || k === 'j' || k === 'm' || k === 'escape') { e.preventDefault(); if (G.mode !== 'play') return; if (G.modal === 'menu') UI.close('menu'); else if (!G.modal && k !== 'escape') { document.exitPointerLock && document.exitPointerLock(); UI.menu(k === 'j' ? 'jrn' : k === 'm' ? 'map' : k === 'i' ? 'inv' : 'char'); } return; }
  if (G.modal) return; inp.keys[k] = true;
  if (AB.ON) { const ab = AB.keyAbility(k); if (ab) inp.ab = ab; }
  if (k === ' ') { e.preventDefault(); inp.dodge = true; } if (k === '1' || k === 'q') inp.fire = true; if (k === '2' || k === 'r') inp.heal = true; if (k === 'c') inp.spell = true; if (k === 'e' || k === 'f') inp.use = true; if (k === 'h') inp.pot = true; if (k === '4' || k === 'g') inp.potMp = true; if (k === 'x' || k === '3') inp.swap = true;
});
on(window, 'keyup', e => { inp.keys[e.key.toLowerCase()] = false; });
on(window, 'blur', () => { inp.keys = {}; inp.atkDown = false; inp.block = false; });
on(canvas, 'mousedown', e => { if (!mouseOK() || G.modal || G.mode !== 'play') return; SFX.initAudio(); if (document.pointerLockElement !== canvas) { canvas.requestPointerLock && canvas.requestPointerLock(); if (!TEST) return; } if (e.button === 0) { inp.atkDown = true; inp.atkT = 0; inp.heavyFired = false; } if (e.button === 2) inp.block = true; });
on(window, 'mouseup', e => { if (!mouseOK()) return; if (e.button === 0 && inp.atkDown) { if (!inp.heavyFired) inp.light = true; inp.atkDown = false; } if (e.button === 2) inp.block = false; });
on(window, 'mousemove', e => { if (document.pointerLockElement === canvas && !G.modal) { cam.yaw -= e.movementX * .0024 * G.sens; cam.pitch = Math.max(-.5, Math.min(.85, cam.pitch + e.movementY * .002 * G.sens)); if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) Tut.note(G, 'looked'); } });
on(canvas, 'contextmenu', e => e.preventDefault());
on(canvas, 'wheel', e => { cam.dist = Math.max(2.4, Math.min(G.realm === 'world' ? 14 : 6.5, cam.dist + Math.sign(e.deltaY) * .3)); }, { passive: true });
// touch: joystick + look drag + buttons
const joy = document.getElementById('joy'), knob = joy.querySelector('i'); let joyId = null, lookId = null, lookLast = null;
on(joy, 'pointerdown', e => { e.preventDefault(); SFX.initAudio(); joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); });
on(joy, 'pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; inp.f = inp.r = 0; inp.sprint = false; knob.style.transform = ''; };
on(joy, 'pointerup', joyEnd); on(joy, 'pointercancel', joyEnd);
function joyMove(e) { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } inp.r = dx; inp.f = -dy; inp.sprint = l > 1.15; knob.style.transform = `translate(${dx * 26}px,${dy * 26}px)`; }
let lookStart = null, lastTap = null;
on(canvas, 'pointerdown', e => {
  if (!touch || e.pointerType === 'mouse' || G.modal) return;
  const right = e.clientX > innerWidth * .46, now = performance.now();
  if (right && lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 52) { inp.dodge = true; lastTap = null; return; }
  if (right) lastTap = { t: now, x: e.clientX, y: e.clientY }; else lastTap = null;
  if (lookId == null) { lookId = e.pointerId; lookLast = [e.clientX, e.clientY]; lookStart = { t: now, x: e.clientX, y: e.clientY, right }; }
});
on(window, 'pointermove', e => { if (e.pointerId !== lookId || !lookLast) return; const dx = e.clientX - lookLast[0], dy = e.clientY - lookLast[1]; lookLast = [e.clientX, e.clientY]; if (G.modal) return; cam.yaw -= dx * .0055 * G.sens; cam.pitch = Math.max(-.5, Math.min(.85, cam.pitch + dy * .004 * G.sens)); if (Math.abs(dx) + Math.abs(dy) > 2) Tut.note(G, 'looked'); });
const lookEnd = e => { if (e.pointerId !== lookId) return; if (lookStart && lookStart.right && !G.modal) { const dt = performance.now() - lookStart.t, dx = (lookLast ? lookLast[0] : e.clientX) - lookStart.x, dy = (lookLast ? lookLast[1] : e.clientY) - lookStart.y, dist = Math.hypot(dx, dy); if (dt < 240 && dist > 56) { const [fx, fz] = camFwd(), rx = fz, rz = -fx, l = dist || 1; inp.dodgeDir = { dx: rx * (dx / l) + (-fx) * (dy / l), dz: rz * (dx / l) + (-fz) * (dy / l) }; inp.dodge = true; } } lookId = null; lookLast = null; lookStart = null; }; on(window, 'pointerup', lookEnd); on(window, 'pointercancel', lookEnd);
function tbtn(id, down, up) { const b = document.getElementById(id); on(b, 'pointerdown', e => { e.preventDefault(); e.stopPropagation(); SFX.initAudio(); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (_) { } down(); }); const end = e => { b.classList.remove('on'); up && up(); }; on(b, 'pointerup', end); on(b, 'pointercancel', end); }
tbtn('bAtk', () => { if (G.modal) return; inp.atkDown = true; inp.atkT = 0; inp.heavyFired = false; }, () => { if (inp.atkDown && !inp.heavyFired) inp.light = true; inp.atkDown = false; });
tbtn('bBlk', () => { inp.block = true; }, () => { inp.block = false; });
tbtn('bDod', () => { inp.dodge = true; }); tbtn('bSwap', () => { inp.swap = true; }); tbtn('bPot', () => { inp.pot = true; }); tbtn('bPotMp', () => { inp.potMp = true; });
tbtn('bMenu', () => { if (G.mode !== 'play') return; if (G.modal === 'menu') UI.close('menu'); else if (!G.modal) UI.menu('char'); closeSpellPick(); });
// spell slot: tap casts the equipped spell; long-press or the chevron opens a picker (Fire, Heal, and any later spells)
G.spellId = 'firebolt';
function spellList() { return Object.entries(R.SPELLS); }
function setSpell(id) { if (!R.SPELLS[id]) return; G.spellId = id; if (G.save && G.save.settings) G.save.settings.spell = id; const b = document.getElementById('bSpell'); if (b) { const ic = R.SPELLS[id].ic || '✦'; const cd = b.querySelector('.cd'), ch = b.querySelector('.chev'); b.childNodes.forEach(n => { if (n.nodeType === 3) n.remove(); }); b.insertBefore(document.createTextNode(ic), b.firstChild); } closeSpellPick(); persist && G.save && persist(); }
function closeSpellPick() { const p = document.getElementById('spellPick'); if (p) { p.classList.add('hide'); p.innerHTML = ''; } }
function openSpellPick() { const p = document.getElementById('spellPick'); if (!p) return; if (!p.classList.contains('hide')) { closeSpellPick(); return; } p.classList.remove('hide'); p.innerHTML = ''; for (const [id, D] of spellList()) { const b = document.createElement('div'); b.className = 'tb' + (id === G.spellId ? ' on' : ''); b.innerHTML = (D.ic || '✦') + '<small>' + D.n + '</small>'; b.onclick = ev => { ev.stopPropagation(); setSpell(id); }; p.appendChild(b); } }
let spellTimer = 0, spellArmed = false;
(function bindSpell() {
  const b = document.getElementById('bSpell'); if (!b) return;
  on(b, 'pointerdown', e => { if (e.target && e.target.id === 'bSpellMore') return; e.preventDefault(); e.stopPropagation(); SFX.initAudio(); b.classList.add('on'); spellArmed = true; clearTimeout(spellTimer); spellTimer = setTimeout(() => { if (spellArmed) { spellArmed = false; openSpellPick(); } }, 420); try { b.setPointerCapture(e.pointerId); } catch (_) {} });
  const end = () => { b.classList.remove('on'); clearTimeout(spellTimer); if (spellArmed) { spellArmed = false; if (!G.modal) inp.spell = true; } };
  on(b, 'pointerup', end); on(b, 'pointercancel', end);
  const ch = document.getElementById('bSpellMore');
  if (ch) on(ch, 'pointerdown', e => { e.preventDefault(); e.stopPropagation(); openSpellPick(); });
  on(document, 'pointerdown', e => { const p = document.getElementById('spellPick'); if (!p || p.classList.contains('hide')) return; const t = e.target; if (p.contains(t) || (t && (t.id === 'bSpell' || t.id === 'bSpellMore' || (t.closest && t.closest('#bSpell'))))) return; closeSpellPick(); });
})();
on(document.getElementById('prompt'), 'click', () => { inp.use = true; });

// ------------------------------------------------------------------ helpers
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
function project(x, y, z) { V.set(x, y, z).project(camera); if (V.z > 1) return null; return { x: (V.x * .5 + .5) * innerWidth, y: (-V.y * .5 + .5) * innerHeight }; }
const blockClip = () => (G.stats.shield ? 'Idle_Shield_Loop' : 'Blocking');
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const camFwd = () => [Math.sin(cam.yaw), Math.cos(cam.yaw)];
function sfx(name, at, vol = 1) { if (!at) return SFX.play(name, 0, vol); const P = G.player, dx = at.x - P.x, dz = at.z - P.z, d = Math.hypot(dx, dz); if (d > 30) return; const [fx, fz] = camFwd(), right = [-fz, fx], pan = (dx * right[0] + dz * right[1]) / Math.max(1, d); SFX.play(name, pan * .8, vol * Math.max(.15, 1 - d / 30)); }
G.sfx = (n, at) => sfx(n, at);
function softTarget(range = 4.5, cone = 1.1, fromCam = false) { const P = G.player; let best = null, bs = 1e9; const ref = fromCam ? cam.yaw : (Math.hypot(inp.f, inp.r) > .2 ? moveYaw() : P.yaw); for (const e of G.enemies) { if (!e.alive || e.state === 'dormant' && !fromCam) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d > range) continue; const a = Math.abs(angDiff(Math.atan2(e.x - P.x, e.z - P.z), ref)); if (a > cone) continue; const sc = d + a * 3; if (sc < bs) { bs = sc; best = e; } } return best; }
function moveYaw() { const [x, z] = moveDir(); return Math.atan2(x, z); }
function moveDir() { const [fx, fz] = camFwd(), rx = -fz, rz = fx; let x = fx * inp.f + rx * inp.r, z = fz * inp.f + rz * inp.r; const l = Math.hypot(x, z); return l > .01 ? [x / l, z / l, Math.min(1, l)] : [0, 0, 0]; }
function skill(id, amt = 1) { const H = G.save.hero, r = R.useSkill(H, id, amt); if (r.up) { UI.msg(`${R.SKILLS[id].n} skill increased to ${H.skills[id].v}`, 'g'); sfx('skill'); G.stats = R.stats(H); } if (r.lv && r.lv.levels) onLevel(); return r; }
function gainXp(n, why) { const b = G.paleHart && G.paleHart.buff && G.paleHart.buff(); const r = R.gainXp(G.save.hero, n * (b ? 1 + b.xp : 1)); if (r.levels) onLevel(); }
function onLevel() { UI.msg('You feel stronger. A level-up awaits.', 'g'); if (TAL.ON) UI.msg(`+1 talent point (${TAL.free(G.save.hero)} to spend: Menu \u203a Talents${touch ? '' : ', N'}).`, 'g'); sfx('levelup'); G.lvlPending = true; }
// talents changed (spent or retrained): recompute stats, keep the hero's pools in range
G.onTalents = () => { const H = G.save.hero, P = G.player; G.stats = R.stats(H); if (P) { P.hp = Math.min(P.hp, G.stats.hp); P.st = Math.min(P.st, G.stats.st); } persist(); };
function maybeLevelUp(force) { const H = G.save.hero; if (!H.pending || G.modal) return; const fighting = G.enemies.some(e => e.alive && e.aggro && Math.hypot(e.x - G.player.x, e.z - G.player.z) < 14); if (fighting && !force) return; document.exitPointerLock && document.exitPointerLock(); sfx('levelup');
  UI.levelUp(H, b => { R.spendLevel(H, b); const old = G.stats; G.stats = R.stats(H); const P = G.player; P.hp = G.stats.hp; P.mp = G.stats.mp; P.st = G.stats.st; UI.msg(`${R.BOONS[b].n}: ${R.BOONS[b].d}. Health, Magicka and Stamina restored.`, 'g'); R.store(store, G.save); if (H.pending) setTimeout(() => maybeLevelUp(true), 400); }); }
G.banner = (a, b) => UI.banner(a, b);
function persist() { if (G.realm === 'world' && G.player && G.save.world) { const dp = G.deep && G.deep.inside ? G.deep.outSpot : null; /* inside Thornback Deep a reload resumes at its door */ G.save.world.x = dp ? dp.x : G.player.x; G.save.world.z = dp ? dp.z : G.player.z; G.save.world.yaw = dp ? dp.yaw : G.player.yaw; if (G.vale) G.save.world.hour = G.vale.hour; } R.store(store, G.save); }

// ------------------------------------------------------------------ player actions
const kindOf = () => KINDS[G.stats.kind] || KINDS.one;
function startAttack(heavy, ab = null) {
  const P = G.player, S = G.stats, K = kindOf(); if (K.ranged && S.kind !== 'thrown') return;
  if (S.kind === 'thrown' && !R.countItem(G.save.hero, S.ammo)) { noAmmo(); return; }
  heavy = heavy && !!K.heavy; const cost = S.wst * (heavy ? 2.4 : 1), winded = P.st < cost; P.st = Math.max(0, P.st - cost); P.stDelay = .9;
  const t = S.kind === 'thrown' ? aimTarget() : softTarget(heavy ? 5 : 4.5); if (t) P.yaw = Math.atan2(t.x - P.x, t.z - P.z); else if (Math.hypot(inp.f, inp.r) > .2 && S.kind !== 'thrown') P.yaw = Math.atan2(...moveDir().slice(0, 2)); else P.yaw = cam.yaw;
  const e = heavy ? K.heavy : K.light[P.combo % K.light.length], [clip, k, hf, endF] = e, sp = k * S.atkSpd;
  const dur = P.actor.play(clip, { once: true, speed: sp, fade: .08, force: true }); P.state = 'attack'; P.t = 0;
  P.atk = { heavy, dur, hitAt: dur * hf, chainAt: dur * Math.min(.72, hf + .22), end: dur * (endF || .9), done: false, winded, tgt: t, ab }; P.combo = heavy ? 0 : P.combo + 1; P.attacking = true; P.queued = false;
  sfx(heavy ? 'heavy' : S.kind === 'thrown' ? 'whoosh' : 'swing', null, .9);
}
// ---------------------------------------------------------------- hotbar abilities (abilities.mjs): Cleave = a wide heavy swing, Second Wind = stamina + health
function useAbility(id, canAct) {
  const P = G.player, S = G.stats, K = kindOf(), A = AB.ABILITIES[id], cd = G.abCd || (G.abCd = AB.createCooldowns()); if (!A || !P || !P.alive || G.mode !== 'play') return false;
  const why = AB.blocked(cd, id, { canAct, ranged: !!K.ranged || S.kind === 'thrown', heavy: !!K.heavy, st: P.st, stCost: S.wst * 2.4, hp: P.hp, hpMax: S.hp, stMax: S.st });
  if (why) { if (AB.REASON[why]) UI.msg(`${A.n} ${AB.REASON[why]}.`); if (why !== 'busy') sfx('pedoff'); return false; }
  AB.start(cd, id); G.abHud && G.abHud.flash(id);
  if (A.melee) { startAttack(true, id); spark(P.x, 1.1, P.z, 0xffc070, 16); G.shake = Math.max(G.shake, .12); }
  else if (id === 'rally') { const r = AB.rally(P, S); UI.num({ x: P.x, y: 2.1, z: P.z }, '+' + Math.round(r.hp), 'heal'); spark(P.x, 1.2, P.z, 0x9effa0, 14); sfx('skill'); P.stDelay = 0; }
  else if (id === 'warcry') { const A2 = AB.ABILITIES.warcry; G.cryT = A2.buff; for (const e of AB.cryTargets(P, G.enemies)) { if (e.state === 'leash') continue; if (e.elite || e.k === 'boss') { e.poise = Math.max(0, e.poise - 30); } else e.stagger(A2.stag); UI.num({ x: e.x, y: 2.2 + (e.y || 0), z: e.z }, 'Staggered!', 'crit'); } UI.num({ x: P.x, y: 2.3, z: P.z }, 'War Cry!', 'crit'); spark(P.x, 1.4, P.z, 0xffb050, 22); sfx('roar'); G.shake = Math.max(G.shake, .18); }   /* talents v1: War Cry (Blade tree) */
  return true;
}
G.useAbility = id => useAbility(id, true);
function resolveSwing() {
  const P = G.player, S = G.stats, a = P.atk; if (S.kind === 'thrown') { shoot(1, a.tgt); return; }
  const abm = AB.swingMods(a.ab);   // Cleave: wider arc, longer reach, more damage, hits every foe in the arc
  const reach = S.reach + (a.heavy ? .35 : 0) + (abm ? abm.reach : 0), arc = abm ? abm.arc : { spear: .5, dagger: .85, two: 1.3, staff: 1.15 }[S.kind] || 1.0; let hits = 0;
  for (const e of G.enemies) { if (!e.alive) continue; const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz) - e.r; if (d > reach) continue; if (Math.abs(angDiff(Math.atan2(dx, dz), P.yaw)) > arc * (a.heavy ? 1.15 : 1) && d > .6) continue;
    const m = R.meleeDamage(S, a.heavy); let amt = m.amt * (a.winded ? .5 : 1) * (.9 + Math.random() * .2) * (abm ? abm.dmg : 1) * AB.cryMul(G.cryT); if (e.state === 'stagger' && !a.heavy) amt *= 1.15; if (S.kind === 'dagger' && (e.state === 'idle' || e.state === 'dormant' || e.state === 'stagger')) amt *= 1.5;   // daggers: bonus on unaware / staggered foes
    const r = e.takeHit({ amt, kind: a.heavy ? 'heavy' : 'light', crit: m.crit, from: P, kb: (a.heavy ? 1.6 : .9) * S.stagger, poise: S.stagger }); if (!r) continue; hits++;
    UI.num({ x: e.x, y: (e.k === 'boss' ? 3.4 : 1.9) + e.y, z: e.z }, Math.max(1, Math.round(r.amt)), r.blocked ? 'blk' : m.crit ? 'crit' : ''); UI.hitMarker(m.crit); sfx(r.blocked ? 'block' : m.crit ? 'crit' : 'hit', e);
    spark(e.x, (e.k === 'boss' ? 2.6 : 1.3) + e.y, e.z, r.blocked ? 0x9fd0ff : 0xffd0a0, a.heavy ? 14 : 8); if (!r.blocked && e.st.undead) chips(e.x, (e.k === 'boss' ? 2.2 : 1.2) + e.y, e.z, a.heavy || m.crit ? 7 : 4, e.y || 0);
    if (r.staggered) { UI.num({ x: e.x, y: (e.k === 'boss' ? 3.8 : 2.3) + e.y, z: e.z }, 'Staggered!', 'crit'); spark(e.x, 1.6 + e.y, e.z, 0xffe08a, 10); G.stagHit = true; } if (m.crit) G.critHit = true; if (S.kind === 'spear' && !a.heavy && !abm) break; }
  if (hits) { G.hitstop = G.stagHit ? .15 : a.heavy ? .11 : G.critHit ? .09 : .06; G.stagHit = G.critHit = false; G.shake = Math.max(G.shake, a.heavy ? .22 : .1); skill(S.wsk, .8 + (a.heavy ? .5 : 0) + (hits - 1) * .3); }
}
// ---------------------------------------------------------------- ranged: aim (hold) -> draw -> release -> arrow / bolt / knife with gravity
const GRAV = 9.8, UPV = new THREE.Vector3(0, 1, 0);
function noAmmo() { const S = G.stats; UI.msg(`No ${R.ITEMS[S.ammo].n.toLowerCase()} left. Find more in chests or on the fallen.`); sfx('pedoff'); }
// auto-aim: nearest living foe in front of the camera (wide cone on phones, narrow on desktop)
function los(x0, z0, x1, z1) { if (G.realm === 'world' || !G.W || !G.W.grid) return true; const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / .4); for (let i = 1; i < n; i++) { const t = i / n, [tx, tz] = MAP.tileOf(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (!MAP.passable(G.W.grid, tx, tz, G.W.block)) return false; } return true; }
function aimTarget() { if (G.forceAim) return G.forceAim.alive ? G.forceAim : null; const S = G.stats, P = G.player; let best = null, bs = 1e9;
  for (const e of G.enemies) { if (!e.alive) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d > S.reach) continue; const a = Math.abs(angDiff(Math.atan2(e.x - P.x, e.z - P.z), cam.yaw)), cone = touch ? (d < 10 ? .75 : .42) : .14;
    if (a > cone || !los(P.x, P.z, e.x, e.z)) continue; const sc = d * .15 + a * 4; if (sc < bs) { bs = sc; best = e; } } return best; }
function aimPoint(t) { if (t) return new THREE.Vector3(t.x, (t.k === 'boss' ? 2.3 : 1.25) + t.y, t.z); // chest of the target
  const d = new THREE.Vector3(); camera.getWorldDirection(d); const p = camera.position.clone(); let dist = 3;   // free aim: where the crosshair meets a wall (or 30 m)
  if (G.realm === 'world' && G.vale) { for (; dist < 30; dist += .5) { const q = p.clone().addScaledVector(d, dist); if (q.y < G.vale.heightAt(q.x, q.z)) break; } return p.addScaledVector(d, Math.max(4, dist - .3)); }
  for (; dist < 30; dist += .5) { const q = p.clone().addScaledVector(d, dist), [tx, tz] = MAP.tileOf(q.x, q.z); if (!MAP.inside(tx, tz) || !MAP.passable(G.W.grid, tx, tz, G.W.block) || q.y < 0) break; }
  return p.addScaledVector(d, Math.max(4, dist - .3)); }
// launch velocity that lands on `to` under gravity
function launch(from, to, spd) { const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y, h = Math.hypot(dx, dz) || .01, t = Math.max(.05, Math.hypot(h, dy) / spd); return new THREE.Vector3(dx / t, dy / t + .5 * GRAV * t, dz / t); }
function startAim() {
  const P = G.player, S = G.stats; if (!R.countItem(G.save.hero, S.ammo)) { noAmmo(); return; }
  if (S.kind === 'crossbow' && !P.loaded) { startReload(); return; }
  P.state = 'aim'; P.t = 0; P.aim = { draw: 0, snd: false }; P.attacking = true; P.actor.play('Pistol_Aim_Neutral', { fade: .12, force: true });
}
function startReload() { const P = G.player, S = G.stats; if (!R.countItem(G.save.hero, S.ammo)) return; const want = 1.25 / S.atkSpd, full = P.actor.play('Pistol_Reload', { once: true, speed: 1, fade: .1, force: true }); if (P.actor.cur) P.actor.cur.timeScale = full / want * (P.actor.cur.timeScale || 1); P.state = 'reload'; P.t = 0; P.reloadFor = want * .95; sfx('reload', null, .8); }
function shoot(draw, tgt) {
  const P = G.player, S = G.stats, H = G.save.hero, rig = P.actor.rig; if (!R.takeItem(H, S.ammo)) { noAmmo(); return; }
  P.actor.root.updateMatrixWorld(true); const m = rig.muzzle(), from = m.pos.clone(); if (S.kind === 'thrown') { P.actor.handHolder('r').getWorldPosition(from); }
  const spd = S.kind === 'crossbow' ? 48 : S.kind === 'thrown' ? 22 : 22 + 26 * draw, aim = aimPoint(tgt && tgt.alive ? tgt : null);
  const v = launch(from, aim, spd), model = S.kind === 'bow' ? 'arrow' : S.kind === 'crossbow' ? 'bolt' : 'knife', o = G.arsenal.make(model); o.position.copy(from); scene.add(o);
  G.shots.push({ o, v, t: 0, dmg: R.rangedDamage(S, draw), stuck: 0, spin: model === 'knife', d0: from.clone() });
  sfx(S.kind === 'bow' ? 'twang' : S.kind === 'crossbow' ? 'xbow' : 'whoosh', null, .9); if (S.kind !== 'thrown') { P.st = Math.max(0, P.st - S.wst); P.stDelay = .6; }
  persist();
}
function updateShots(dt) {
  for (let i = G.shots.length - 1; i >= 0; i--) { const s = G.shots[i], o = s.o, p = o.position; s.t += dt;
    if (s.stuck) { if (s.t > s.stuck) { scene.remove(o); G.shots.splice(i, 1); } continue; }
    const steps = 3; let hit = null;
    for (let k = 0; k < steps && !hit; k++) { const h = dt / steps; s.v.y -= GRAV * h; p.addScaledVector(s.v, h);
      if (G.realm === 'world' && G.vale) { const gy = G.vale.heightAt(p.x, p.z); if (p.y < gy + .05 || s.t > 4) { hit = 'wall'; break; } }
      else { const [tx, tz] = MAP.tileOf(p.x, p.z), ceil = MAP.inside(tx, tz) ? G.W.grid.ceil[tz * MAP.W + tx] : 0;
      if (!MAP.inside(tx, tz) || !MAP.passable(G.W.grid, tx, tz, G.W.block) || p.y < .03 || p.y > ceil || s.t > 4) { hit = 'wall'; break; } }
      if (s.enemy) { const P = G.player; if (P.alive && Math.hypot(P.x - p.x, P.z - p.z) < .55 && p.y > .15 && p.y < 2.1) { hit = 'player'; break; } }
      else for (const e of G.enemies) { if (!e.alive) continue; const top = (e.k === 'boss' ? 3.4 : 1.9) + e.y; if (Math.hypot(e.x - p.x, e.z - p.z) < e.r + .22 && p.y > e.y + .1 && p.y < top) { hit = e; break; } } }
    _dir.copy(s.v).normalize(); o.quaternion.setFromUnitVectors(UPV, _dir); if (s.spin) o.rotateX(-s.t * 26);
    if (hit === 'wall') { s.stuck = s.t + 2.5; if (p.y < .03) p.y = .03; spark(p.x, p.y, p.z, 0xc8b090, 4); sfx('thunk', p, .6); continue; }
    if (hit === 'player') { const P = G.player; if (P.iframe) { UI.num({ x: P.x, y: 2, z: P.z }, 'Dodged', 'blk'); skill('acrobatics', 1.2); } else playerHit(s.dmg.amt, s.src || { x: p.x - s.v.x, z: p.z - s.v.z }, .6, 'bolt'); scene.remove(o); G.shots.splice(i, 1); continue; }
    if (hit) { const e = hit, S = G.stats, far = s.d0.distanceTo(p); const amt = s.dmg.amt * (.92 + Math.random() * .16) * (far > 12 ? 1.1 : 1);
      const r = e.takeHit({ amt, kind: 'light', crit: s.dmg.crit, from: { x: p.x - s.v.x * .05, z: p.z - s.v.z * .05 }, kb: S.kind === 'crossbow' ? 1 : .45, poise: S.kind === 'crossbow' ? 1.6 : 1 });
      if (r) { UI.num({ x: e.x, y: (e.k === 'boss' ? 3.4 : 1.9) + e.y, z: e.z }, Math.max(1, Math.round(r.amt)), r.blocked ? 'blk' : s.dmg.crit ? 'crit' : ''); UI.hitMarker(s.dmg.crit); sfx(r.blocked ? 'block' : 'hit', e); spark(p.x, p.y, p.z, r.blocked ? 0x9fd0ff : 0xffd0a0, 7); skill('marksman', .8 + Math.min(1, far / 15)); }
      scene.remove(o); G.shots.splice(i, 1); } }
}
const _dir = new THREE.Vector3();
G.enemyArrow = e => {
  const P = G.player, rig = e.a.rig, from = new THREE.Vector3();
  e.a.root.updateMatrixWorld(true);
  if (rig && rig.muzzle) { const m = rig.muzzle(); from.copy(m.pos); } else from.set(e.x, 1.4 + e.y, e.z);
  const v = launch(from, new THREE.Vector3(P.x, 1.25, P.z), 18), o = G.arsenal.make(rig && rig.kindId === 'crossbow' ? 'bolt' : 'arrow');   // Redcap cutthroats shoot crossbow bolts
  o.position.copy(from); scene.add(o);
  G.shots.push({ o, v, t: 0, dmg: { amt: e.st.dmg, crit: false }, stuck: 0, spin: false, d0: from.clone(), enemy: true, src: e });
  sfx('twang', e, .8);
};

// inventory icons: each weapon model rendered once into a small render target (cached data URL, no second WebGL context)
const ICONS = {}; let iconRig = null;
G.weaponIcons = root => { if (!G.arsenal) return; const N = 96;
  if (!iconRig) { const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xfff4e0, 0x806040, 4.5)); const dl = new THREE.DirectionalLight(0xffffff, 4.5); dl.position.set(1, 2, 3); sc.add(dl);
    iconRig = { sc, cam: new THREE.OrthographicCamera(-.5, .5, .5, -.5, .01, 10), rt: new THREE.WebGLRenderTarget(N, N, { samples: 4 }), buf: new Uint8Array(N * N * 4) }; iconRig.cam.position.set(0, 0, 5); }
  root.querySelectorAll('.wi[data-m]').forEach(el => { const id = el.dataset.m; if (!ICONS[id]) { const o = G.arsenal.make(id); if (!o) return; const sh = /^shield/.test(id);
      o.rotation.set(sh ? 0 : 0, sh ? Math.PI / 2 : .5, sh ? 0 : -Math.PI / 4); if (id === 'bow' || /bow$/.test(id) && id !== 'crossbow') o.rotation.set(0, Math.PI / 2, -Math.PI / 4); iconRig.sc.add(o); o.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()), m = Math.max(sz.x, sz.y) * .55; o.position.sub(c);
      const cm = iconRig.cam; cm.left = cm.bottom = -m; cm.right = cm.top = m; cm.updateProjectionMatrix();
      const prev = renderer.getRenderTarget(); renderer.setRenderTarget(iconRig.rt); const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(iconRig.sc, cm); renderer.readRenderTargetPixels(iconRig.rt, 0, 0, N, N, iconRig.buf); renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca);
      iconRig.sc.remove(o); const cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'), im = x.createImageData(N, N), B = iconRig.buf;
      for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) { const si = ((N - 1 - yy) * N + xx) * 4, di = (yy * N + xx) * 4; for (let k = 0; k < 3; k++) { const v = B[si + k] / 255; im.data[di + k] = 255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055); } im.data[di + 3] = B[si + 3]; }
      x.putImageData(im, 0, 0); ICONS[id] = cv.toDataURL(); }
    el.style.backgroundImage = `url(${ICONS[id]}), radial-gradient(circle,#6a5032,#2a1d10)`; }); };
G.swap = () => { const P = G.player, H = G.save.hero; if (P.state !== 'move' || P.blocking) return; if (!R.swapWeapon(H)) { UI.msg('No other weapon to swap to. Equip one from the inventory.'); return; } G.stats = R.stats(H); buildHeroActor(); UI.msg('Readied ' + R.equipped(H, 'weapon').n + '.'); sfx('click'); persist(); };
function startDodge(dir) {
  const P = G.player, S = G.stats; if (P.st < S.dodgeCost * .5) { UI.msg('Too tired to dodge.'); return; } P.st = Math.max(0, P.st - S.dodgeCost); P.stDelay = .8;
  let dx, dz, l; if (dir && (dir.dx || dir.dz)) { l = Math.hypot(dir.dx, dir.dz) || 1; dx = dir.dx / l; dz = dir.dz / l; } else { [dx, dz, l] = moveDir(); if (l < .2) { dx = -Math.sin(P.yaw); dz = -Math.cos(P.yaw); } }
  const rel = angDiff(Math.atan2(dx, dz), P.yaw), name = Math.abs(rel) < .8 ? 'Dodge_Forward' : Math.abs(rel) > 2.3 ? 'Dodge_Backward' : rel > 0 ? 'Dodge_Left' : 'Dodge_Right';
  const dur = P.actor.play(name, { once: true, speed: 1.5, fade: .06, force: true }); P.state = 'dodge'; P.t = 0; P.dodge = { dx, dz, dur: Math.min(.62, dur) }; P.attacking = false; sfx('dodge'); skill('acrobatics', .5);
}
function castFire() {
  const P = G.player, S = G.stats; if (P.cdFire > 0) return; if (P.mp < S.fireCost) { UI.msg('Not enough Magicka.'); sfx('pedoff'); return; }
  P.mp -= S.fireCost; P.cdFire = R.SPELLS.firebolt.cd; const t = softTarget(22, .45, true) || softTarget(9, 1.2); if (t) P.yaw = Math.atan2(t.x - P.x, t.z - P.z); else P.yaw = cam.yaw;
  const dur = P.actor.play('Spellcast_Shoot', { once: true, speed: 1.6, fade: .08, force: true }); P.state = 'cast'; P.t = 0; P.cast = { kind: 'fire', at: dur * .38, dur: dur * .75, done: false, tgt: t };
}
function castHeal() {
  const P = G.player, S = G.stats; if (P.cdHeal > 0) return; if (P.mp < S.healCost) { UI.msg('Not enough Magicka.'); sfx('pedoff'); return; } if (P.hp >= S.hp - .5) { UI.msg('You are already at full health.'); return; }
  P.mp -= S.healCost; P.cdHeal = R.SPELLS.heal.cd; const dur = P.actor.play('Spellcast_Raise', { once: true, speed: 1.5, fade: .08, force: true }); P.state = 'cast'; P.t = 0; P.cast = { kind: 'heal', at: dur * .45, dur: dur * .8, done: false };
}
function drink(id = 'potion_hp') { const P = G.player, H = G.save.hero, S = G.stats; if (P.cdPot > 0 || !R.countItem(H, id)) { if (!R.countItem(H, id)) UI.msg('No ' + R.ITEMS[id].n + ' left.'); return; } R.takeItem(H, id); P.cdPot = 1; const D = R.ITEMS[id]; if (D.heal) { const a = Math.min(S.hp - P.hp, D.heal); P.hp += a; UI.num({ x: P.x, y: 2, z: P.z }, '+' + Math.round(a), 'heal'); } if (D.mana) P.mp = Math.min(S.mp, P.mp + D.mana); sfx('potion'); healFx(P.x, P.z, D.heal ? 0x8ef08a : 0x7fa8ff); persist(); }
G.drink = drink;
G.equip = u => { const H = G.save.hero; if (R.equip(H, u)) { G.stats = R.stats(H); const P = G.player; if (P.alive && P.state !== 'dead') { P.state = 'move'; P.attacking = false; P.blocking = false; } buildHeroActor(); UI.msg('Equipped ' + R.ITEMS[H.inv.find(i => i.u === u).id].n + '.'); Tut.onEvent(G, 'equip'); persist(); } };

// ------------------------------------------------------------------ fx: sparks, fireballs, wisps, heal motes, gravefire
const sparkGeo = new THREE.SphereGeometry(.05, 4, 3);
function spark(x, y, z, col, n = 8) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.set(x, y, z); scene.add(m); G.fx.push({ m, v: new THREE.Vector3((Math.random() - .5) * 6, Math.random() * 4, (Math.random() - .5) * 6), t: 0, life: .35 + Math.random() * .25, g: 9 }); } }
function healFx(x, z, col) { for (let i = 0; i < 22; i++) { const s = glow(col, .35, .9); const a = Math.random() * 6.28, r = .4 + Math.random() * .5; s.position.set(x + Math.cos(a) * r, .2 + Math.random() * .6, z + Math.sin(a) * r); scene.add(s); G.fx.push({ m: s, v: new THREE.Vector3(0, 1.2 + Math.random() * 1.4, 0), t: 0, life: .9 + Math.random() * .5, g: 0, spr: 1 }); } }
function fxLight(col, x, y, z, I = 30) { const L = fxLights.find(l => !l.userData.busy) || fxLights[0]; L.userData.busy = true; L.color.set(col); L.position.set(x, y, z); L.intensity = I; return L; }
function spawnBolt(from, dir, o) {
  const grp = new THREE.Group(); const core = new THREE.Mesh(new THREE.SphereGeometry(o.r || .18, 10, 8), new THREE.MeshBasicMaterial({ color: o.core, toneMapped: false })); grp.add(core); const g1 = glow(o.col, o.big || 1.4, .9); grp.add(g1); const g2 = glow(o.col2 || o.col, (o.big || 1.4) * 2.2, .35); grp.add(g2);
  grp.position.copy(from); scene.add(grp); const L = fxLight(o.col, from.x, from.y, from.z, o.light || 26); G.bolts.push({ grp, v: dir.clone().multiplyScalar(o.speed), o, t: 0, L, trail: 0 });
}
function explode(b, x, y, z) { const o = b.o; spark(x, y, z, o.col, 18); for (let i = 0; i < 8; i++) { const s = glow(o.col, 1 + Math.random(), .8); s.position.set(x, y, z); scene.add(s); G.fx.push({ m: s, v: new THREE.Vector3((Math.random() - .5) * 5, Math.random() * 3, (Math.random() - .5) * 5), t: 0, life: .4, g: 0, spr: 1, grow: 3 }); } sfx(o.enemy ? 'frost' : 'boom', { x, z }); if (!o.enemy) G.shake = Math.max(G.shake, .18); }
G.enemyBolt = e => { const P = G.player, from = new THREE.Vector3(e.x + Math.sin(e.yaw) * .6, 1.5 + e.y, e.z + Math.cos(e.yaw) * .6), to = new THREE.Vector3(P.x + P.vx * .3, 1.2, P.z + P.vz * .3); spawnBolt(from, to.sub(from).normalize(), { speed: 10, col: 0x6fd8ff, col2: 0x2a6cff, core: 0xe8fbff, enemy: true, dmg: e.st.dmg * .9, src: e, home: 1.1, r: .14, light: 18 }); sfx('frost', e); };
G.gravefire = (x, z, e) => { const m = new THREE.Mesh(new THREE.RingGeometry(.1, 2.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3010, transparent: true, opacity: .0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.set(x, .05, z); scene.add(m); G.rings.push({ m, x, z, t: 0, at: 1.15, e, done: false }); sfx('ring', { x, z }); };
G.summon = boss => { let n = 0; for (let k = 0; k < 30 && n < 2; k++) { const a = Math.random() * 6.28, r = 2.5 + Math.random() * 2, x = boss.x + Math.sin(a) * r, z = boss.z + Math.cos(a) * r, [tx, tz] = MAP.tileOf(x, z); if (!MAP.passable(G.W.grid, tx, tz, G.W.block)) continue; const e = new Enemy(G, { k: 'minion', x: x / MAP.TILE, z: z / MAP.TILE }, R.enemyStats('minion', G.save.hero.lvl)); e.state = 'awaken'; e.t = 0; e.tEnd = e.a.play('Skeletons_Awaken_Floor', { once: true, speed: 1.6 }) * .8; e.aggro = true; G.enemies.push(e); spark(x, .3, z, 0xff5020, 14); n++; } sfx('bones', boss); };
G.telegraph = (e, t, kind) => { if (e.a.eyes) e.a.hit(e.k === 'wraith' || kind === 'bolt' ? 0x8fe0ff : 0xff5a20, 2.2); if (G.foeFx && e.k === 'thornmother' && e.state === 'attack') G.foeFx.telegraph(e, e.atk, t); };
G.foeSay = (e, txt) => UI.num({ x: e.x, y: 2.2 + (e.y || 0), z: e.z }, txt, 'blk');
G.onBossWake = boss => { setBossDoor(G.W, true); UI.banner('Vaelor, the Hollow King', 'Last warden of Vael Ithren'); sfx('roar', boss); G.boss = boss; };
G.onEnemyDeath = e => {
  const H = G.save.hero; sfx('death', e); gainXp(e.st.xp); UI.msg(`${e.st.n} destroyed. +${e.st.xp} XP`); H.kills[e.k] = (H.kills[e.k] || 0) + 1; Deeds.tally(G.save, Deeds.killMetric(e.st.undead, e.st.foe)); if (G.mm) G.mm.onKill(e); if (G.deep) G.deep.onKill(e);
  if (e.home === 'camp' && G.realm === 'world' && !G.save.world.campCleared) { const w = G.save.world; w.campKills = (w.campKills || 0) + 1; if (!G.enemies.some(m => m !== e && m.alive && m.home === 'camp')) { w.campCleared = true; Deeds.tally(G.save, 'camp'); UI.banner('Hollow Ford Camp', 'The risen reavers are at rest'); if (AQ.stateOf(G.save, 'watch')?.s === 'active') UI.msg('Hollow Ford Watch: tell Tamsin the camp is clear.', 'b'); } persist(); }
  for (const m of R.questEvent(G.save, { type: 'kill', undead: e.st.undead })) { UI.msg(m, 'b'); if (/return/.test(m)) { sfx('quest'); UI.banner('The Bone Tithe', 'Return to Cinder-Scribe Varro'); } }
  { const items = []; if (e.st.undead && Math.random() < (e.k === 'minion' ? .15 : .45)) items.push(['bone_dust', 1]); for (const d of R.rollDrops(e.k)) items.push(d);
    let gold = 0; if (G.realm === 'world') { const ring = e.ring != null ? e.ring : VL.ringAt(e.x, e.z), L = VL.rollLoot({ ring, ITEMS: R.ITEMS, bonus: e.elite ? (e.elite.named ? .45 : .25) : 0, gear: e.elite ? 1 : .12 }); if (e.elite || Math.random() < .55) { gold = L.gold; items.push(...L.items); } if (e.camp) G.onCampKill && G.onCampKill(e); }
    R.rollItems(items, { ring: G.realm === 'world' ? (e.ring != null ? e.ring : VL.ringAt(e.x, e.z)) : 1, bonus: e.elite ? (e.elite.named ? .3 : .15) : 0 });   // loot depth: gear tiers + affixes (loot.mjs)
    if (items.length || gold) { if (e.k === 'boss') { for (const [id, q, ex] of items) R.addItem(H, id, q, ex); } else { spawnDrop(e, items, gold); const best = items.find(([id]) => ['weapon', 'shield'].includes(R.ITEMS[id].t)); UI.msg(`${e.st.n} dropped ${best ? R.itemName(best[0], best[2]) : 'something'}.`, best ? 'g' : ''); } } }
  if (e.k === 'boss') { R.questEvent(G.save, { type: 'boss' }); G.boss = null; setBossDoor(G.W, false); freeHeart(G.W); G.W.chests.throne.obj.visible = true; UI.banner('The Hollow King falls', 'The Heartstone burns bright again'); sfx('quest'); for (const m of G.enemies) if (m.k === 'minion' && m.alive) m.die(); setTimeout(() => UI.msg('Take the Heartstone from the altar.', 'b'), 2500); }
  persist();
};
G.enemyStrike = (e, a) => {
  const P = G.player, S = G.stats; if (!P.alive) return; const dx = P.x - e.x, dz = P.z - e.z, d = Math.hypot(dx, dz);
  if (d > a.reach + .45) return; if (a.arc < 3 && Math.abs(angDiff(Math.atan2(dx, dz), e.yaw)) > a.arc && d > .8) return;
  if (P.iframe) { UI.num({ x: P.x, y: 2, z: P.z }, 'Dodged', 'blk'); skill('acrobatics', 1.2); return; }
  playerHit(a.dmg, e, a.name === 'spin' ? 1.6 : 1);
};
function playerHit(raw, src, kb = 1, kind = 'melee') {
  const P = G.player, S = G.stats; const facing = Math.abs(angDiff(Math.atan2(src.x - P.x, src.z - P.z), P.yaw)) < 1.35;
  if (P.blocking && facing && kind !== 'ground') { const perfect = P.blockT < (S.shield ? .26 : .34); const r = R.incoming(S, raw, { blocking: true, perfect }); P.hp -= r.amt; P.st -= r.stam; P.stDelay = 1;
    if (perfect) { sfx('perfect', src); UI.num({ x: P.x, y: 2.2, z: P.z }, S.shield ? 'Perfect block!' : 'Parried!', 'blk'); spark(P.x + Math.sin(P.yaw) * .6, 1.4, P.z + Math.cos(P.yaw) * .6, 0x9fd0ff, 16); if (src.stagger && src.k !== 'boss') src.stagger(1.1); else if (src.stagger) src.stagger(.7); skill('block', 2); G.hitstop = .12; }
    else { sfx('block', src); UI.num({ x: P.x, y: 2, z: P.z }, Math.round(r.amt) || 'Blocked', 'blk'); P.actor.play('Block_Hit', { once: true, speed: 1.5, force: true }); P.state = 'blockhit'; P.t = 0; skill('block', 1); spark(P.x + Math.sin(P.yaw) * .6, 1.4, P.z + Math.cos(P.yaw) * .6, 0xffe0a0, 8); if (P.st <= 0) { P.st = 0; P.blocking = false; UI.msg('Your guard is broken!'); P.state = 'hit'; P.t = -.4; P.actor.play('Hit_B', { once: true, force: true }); } }
    G.shake = Math.max(G.shake, .08); if (P.hp <= 0) die(); return; }
  const r = R.incoming(S, raw, {}); P.hp -= r.amt; UI.num({ x: P.x, y: 2, z: P.z }, Math.round(r.amt), 'me'); sfx('hurt'); G.shake = Math.max(G.shake, .2 * kb); hurtFlash(); skill('armor', .6);
  const l = Math.hypot(P.x - src.x, P.z - src.z) || 1; P.vx += (P.x - src.x) / l * 3.5 * kb; P.vz += (P.z - src.z) / l * 3.5 * kb;
  if (P.hp <= 0) return die(); if (P.state !== 'attack' || r.amt > S.hp * .12) { P.state = 'hit'; P.t = 0; P.atk = null; P.attacking = false; P.actor.play(Math.random() < .5 ? 'Hit_A' : 'Hit_B', { once: true, speed: 1.5, force: true }); }
}
const vign = document.createElement('div'); vign.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:7;background:radial-gradient(ellipse at center,transparent 45%,rgba(160,10,0,.55) 100%);opacity:0;transition:opacity .25s'; document.body.appendChild(vign);
function hurtFlash() { vign.style.transition = 'none'; vign.style.opacity = 1; requestAnimationFrame(() => { vign.style.transition = 'opacity .6s'; vign.style.opacity = G.player.hp / G.stats.hp < .3 ? .55 : 0; }); }
function die() { const P = G.player; P.alive = false; P.hp = 0; P.state = 'dead'; P.actor.play('Death_A', { once: true, force: true }); sfx('death'); document.exitPointerLock && document.exitPointerLock(); setTimeout(() => UI.dead(respawn), 1600); }
function respawn() { const P = G.player, S = G.stats;
  if (G.deep && G.deep.inside) { G.deep.respawn(); P.alive = true; P.hp = S.hp; P.mp = S.mp; P.st = S.st; P.state = 'move'; P.actor.play('Idle', { force: true }); vign.style.opacity = 0; return; }   /* Thornback Deep: rise at the last kindled brazier */
  if (G.realm === 'world' && G.vale) { const at = spiritHealer(P.x, P.z), d = at || (G.save.world.discovered.waystone ? DW.POIS.find(p => p.id === 'waystone') : DW.MOUTH); if (at) { P.x = at.x; P.z = at.z; } else { P.x = d.x; P.z = d.z + (d.id === 'mouth' ? -8 : 6); } P.y = G.vale.heightAt(P.x, P.z); P.vx = P.vz = 0; P.alive = true; P.hp = S.hp; P.mp = S.mp; P.st = S.st; P.state = 'move'; P.actor.play('Idle', { force: true }); vign.style.opacity = 0; UI.msg('You rise again on the grass of Dawnmere.'); return; }
  let at = MAP.SPAWN; if (G.save.ruin.solved) at = { x: 19.5, z: 26.2 }; if (G.boss || G.inArena) at = { x: 19.5, z: 19 };
  P.x = wx(at.x); P.z = wx(at.z); P.vx = P.vz = 0; P.alive = true; P.hp = S.hp; P.mp = S.mp; P.st = S.st; P.state = 'move'; P.actor.play('Idle', { force: true }); vign.style.opacity = 0;
  if (G.boss) { G.boss.hp = G.boss.max; G.boss.state = 'dormant'; G.boss.phase = 1; G.boss.x = wx(19.5); G.boss.z = wx(6); G.boss.a.play('2H_Melee_Idle'); G.boss = null; setBossDoor(G.W, false); for (const m of G.enemies) if (m.k === 'minion' && m.alive) m.die(); }
  for (const e of G.enemies) if (e.alive && e.k !== 'boss') { e.hp = e.max; e.state = 'idle'; }
  UI.msg('You rise again. Enemies have regained their strength.'); }

// ------------------------------------------------------------------ interaction
function nearestInteract() { const P = G.player; const list = (G.realm === 'world' && G.vale) ? G.vale.interact : (G.W && G.W.interact) || []; let best = null, bd = 1e9; for (const it of list) { if (it.when && !it.when()) continue; const d = Math.hypot(it.x - P.x, it.z - P.z); if (d < it.r && d < bd) { bd = d; best = it; } } return best; }
function inCombat() { const P = G.player; return !!(P && G.enemies.some(e => e.alive && e.aggro && Math.hypot(e.x - P.x, e.z - P.z) < 22)); }
function stepSound() {
  if (G.realm !== 'world') return 'step_stone';
  const P = G.player, b = DW.biomeAt(P.x, P.z), inn = DW.POIS.find(p => p.id === 'inn');
  if ((G.paleHart && G.paleHart.inside) || Math.hypot(P.x - inn.x, P.z - inn.z) < 6) return 'step_wood';
  if ((P.y || 0) < DW.WATER + .35 || b === 'water' || (b === 'shore' && G.weather && G.weather.wet > .4)) return 'step_water';
  return b === 'road' ? 'step_road' : b === 'hill' ? 'step_stone' : 'step_grass';
}
// Ashwick schedules, weather, and the soundscape: one place so the loop stays readable.
function updateAtmosphere(dt) {
  const P = G.player, V = G.vale, hour = V.hour;
  const deepIn = !!(G.deep && G.deep.inside), indoors = !!(G.paleHart && G.paleHart.inside) || deepIn, WA = deepIn ? G.deep.anchor : P;   /* Thornback Deep: critters and weather stay at its door */
  updateSpawner(dt);
  if (G.mm) G.mm.update(dt);
  if (G.foeFx == null && G.vale) G.foeFx = createFoeFx({ scene, heightAt: G.vale.heightAt, compile: o => G.compileFor(o) }) || false;
  if (G.foeFx) G.foeFx.update(dt);
  if (G.foeLearn == null && G.vale) G.foeLearn = createFoeLearn(G, { persist }) || false;
  if (G.foeLearn) G.foeLearn.update(dt);
  if (G.wild) G.wild.update({ dt, px: WA.x, pz: WA.z, hour, night: V.night || 0, threats: G.enemies.filter(e => e.alive && e.aggro).slice(0, 6) });
  for (const F of G.cacheFx || []) { const d = Math.hypot(F.C.x - P.x, F.C.z - P.z); F.sp.material.opacity = IL.isOpened(G.save, F.C.id) ? 0 : d < 14 ? (.5 + Math.sin(G.t * 5) * .3) * (1 - d / 14) : 0; }
  if (G.weather) G.weather.update({ dt, hour, px: WA.x, py: P.y || 0, pz: WA.z, sunDir: V.sunDir, baseFog: V.fogBase || .003, night: V.night || 0, interior: indoors });
  if (G.weather) { V.rain = G.weather.rain; V.fogK = G.weather.fog; }
  for (const L of G.folkLife || []) {
    if (indoors) { L.a.root.visible = false; continue; }
    const at = Life.scheduleAt(L.f, hour), dx = at.x - L.x, dz = at.z - L.z, d = Math.hypot(dx, dz);
    if (L.talkT > 0) { L.talkT -= dt; L.moving = false; }
    else if (d > 40) { L.x = at.x; L.z = at.z; L.moving = false; }   // off-screen hop (e.g. after a waystone or a long wait)
    else if (d > .4) { const sp = Math.min(d, 1.5 * dt); L.x += dx / d * sp; L.z += dz / d * sp; L.yaw = Math.atan2(dx, dz); L.moving = true; } else L.moving = false;
    const vis = at.visible || d > .6; L.a.root.visible = vis; L.it.x = L.x; L.it.z = L.z;
    L.a.root.position.set(L.x, V.heightAt(L.x, L.z), L.z); L.a.root.rotation.y = L.yaw;
    const clip = L.moving ? 'Walk' : 'Idle'; if (L.a.curName !== clip) { try { L.a.play(clip, { fade: .25 }); } catch (e) { } }
  }
  const inn = DW.POIS.find(p => p.id === 'inn'), innD = Math.hypot(P.x - inn.x, P.z - inn.z);
  const water = Math.max(0, 1 - Math.min(DW.riverDist(P.x, P.z), Math.max(0, Math.hypot((P.x - DW.LAKE.x) / DW.LAKE.rx, (P.z - DW.LAKE.z) / DW.LAKE.rz) - 1) * 100) / 70);
  if (!G.music) G.music = createValeMusic({ audio: SFX.audio });
  const tune = G.music.update({ dt, inVale: true, indoors, inn: innD < 12, combat: inCombat(), biome: DW.biomeAt(WA.x, WA.z), muted: G.muted });
  if (G.scape) G.scape.music = !tune;
  if (G.scape) G.scape.update({ realm: 'world', dt, hour, water, rain: G.weather ? G.weather.rain : 0, wind: .3 + Math.min(.6, Math.max(0, ((P.y || 0) - 18) / 30)), combat: inCombat(), inn: innD < 12, muted: G.muted });
}
function interact(it) {
  if (G.paleHart && it && it.kind && String(it.kind).startsWith('hart-')) { G.paleHart.use(it); return; }
  if (G.mm && it && String(it.kind).startsWith('mm-')) { inp.f = inp.r = 0; if (G.mm.use(it)) return; }
  if (G.deep && it && String(it.kind).startsWith('deep-')) { inp.f = inp.r = 0; if (G.deep.use(it)) return; }   // Thornback Deep: door, lever, braziers, chest, exits   // Dawnmere 2 town folk + bounty boards
  const P = G.player, H = G.save.hero; P.actor.play(it.kind === 'chest' || it.kind === 'heart' ? 'PickUp' : 'Interact', { once: true, speed: 1.6, force: true }); P.state = 'busy'; P.t = 0; P.busyFor = .5; P.yaw = Math.atan2(it.x - P.x, it.z - P.z);
  if (it.kind === 'chest') { const c = G.W.chests[it.chest]; const open = () => { c.open = true; sfx('chest', c); const L = R.lootChest(G.save, it.chest); if (L) { sfx('coins', c); document.exitPointerLock && document.exitPointerLock(); UI.loot(c.locked ? 'Locked chest' : it.chest === 'throne' ? "The Hollow King's hoard" : 'Chest', L, () => { UI.msg(`Took ${L.gold} gold${L.items.length ? ' and ' + L.items.map(([i, q]) => R.ITEMS[i].n + (q > 1 ? ' ×' + q : '')).join(', ') : ''}.`); persist(); }); } };
    if (c.locked && !G.save.ruin.chests[it.chest]) { if (!R.countItem(H, 'lockpick')) { UI.msg('Locked. You have no lockpicks.'); return; } document.exitPointerLock && document.exitPointerLock();
      UI.lockpick({ pins: c.locked, zone: G.stats.lockZone, picks: R.countItem(H, 'lockpick'), onSet: () => { sfx('click'); skill('security', .7); }, onBreak: () => { R.takeItem(H, 'lockpick'); sfx('snap'); skill('security', .3); persist(); }, onDone: ok => { if (ok) { sfx('unlock'); skill('security', 1.5); Tut.onEvent(G, 'lockdone'); open(); } } }); }
    else { Tut.onEvent(G, 'loot'); open(); } return; }
  if (it.kind === 'ped') { G.ped = MAP.pressPedestal(G.ped, it.ped); G.ped.forEach((v, i) => setPedestal(G.W, i, v)); sfx(G.ped[it.ped] ? 'ped' : 'pedoff', it);
    if (MAP.solved(G.ped)) { openGate(G.W); G.save.ruin.solved = true; persist(); sfx('gate', { x: G.W.gate.position.x, z: G.W.gate.position.z }); UI.banner('The lumen gate opens', 'The way to the antechamber is clear'); gainXp(30); Tut.onEvent(G, 'puzzle'); } return; }
  if (it.kind === 'gate') { UI.notice('Sealed lumen gate', '<p><i>An inscription runs around the glyph:</i></p><p style="font-style:italic">"Three stones keep the door. Wake one and its neighbours stir. Only when all three burn will the way open."</p><p style="font-size:14px">Touch the pedestals in the sanctum. Each touch flips that stone <b>and the ones beside it</b>.</p>'); return; }
  if (it.kind === 'heart') { takeHeart(G.W); for (const m of R.questEvent(G.save, { type: 'heartstone' })) UI.msg(m, 'b'); sfx('quest'); UI.banner('The Heartstone', R.questState(G.save, 'lumen') === 'ready' ? 'Bring it to Warden Ossia' : 'Its light pushes back the dark'); gainXp(60); persist(); return; }
  if (it.kind === 'exit') { if (Tut.canClimb(G.save)) climbOut(); else G.leave(); return; }
  if (it.kind === 'mouth') { persist(); UI.banner('Back into the ruin', ''); setTimeout(() => { const u = new URL(location.href); u.searchParams.delete('world'); u.searchParams.delete('poi'); u.searchParams.delete('entry'); location.replace(u.pathname + u.search); }, 400); return; }
  if (it.kind === 'shrine' && AQ.topics(G.save, 'shrine').length) { talkTo('shrine'); return; }
  if (it.kind === 'shrine') { const S = G.stats; P.hp = Math.min(S.hp, P.hp + S.hp * .25); P.mp = Math.min(S.mp, P.mp + S.mp * .25); UI.banner('Ember hush', 'A little light returns to you'); sfx('heal'); return; }
  if (it.kind === 'inn' || it.kind === 'villager') { talkTo(it.kind === 'inn' ? 'odran' : it.id, it.kind === 'inn'); return; }
  if (it.kind === 'drop') { takeDrop(it.d); return; }
  if (it.kind === 'book') { readBook(it.id); return; }
  if (it.kind === 'cache') { openCache(it); return; }
  if (it.kind === 'container') { const L = IL.openContainer(G.save, it.id); if (!L) return; sfx('chest', it); if (it.lid) { if (it.lid.geometry) it.lid.visible = false; else G.lids.push({ o: it.lid, k: 0 }); } document.exitPointerLock && document.exitPointerLock(); G.save.hero.gold += L.gold; for (const [id, q] of L.items) R.addItem(G.save.hero, id, q); if (L.gold) sfx('coins', it); UI.loot(IL.PLACES.find(p => p.id === it.id).n, L, () => { UI.msg(`Took ${L.gold ? L.gold + ' gold' : ''}${L.gold && L.items.length ? ' and ' : ''}${L.items.map(([i, q]) => R.ITEMS[i].n + (q > 1 ? ' ×' + q : '')).join(', ')}.`); persist(); }); persist(); return; }
  if (it.kind === 'petal') { G.vale && G.petals && G.petals[it.i] && (G.petals[it.i].visible = false); for (const m of AQ.event(G.save, { type: 'petal', i: it.i })) UI.msg(m, 'b'); sfx('quest'); persist(); return; }
  if (it.kind === 'waystone') {
    document.exitPointerLock && document.exitPointerLock();
    const sites = [{ id: 'here', n: 'Dawnmere Waystone (here)' }, { id: 'crossroads', n: 'Ember Crossroads' }];
    for (const p2 of DW.POIS) if (p2.id !== 'inn' && p2.id !== 'mirror' && (!p2.v2 || MM.ARRIVE[p2.id]) && (p2.id === 'mouth' || G.save.world.discovered[p2.id])) sites.push({ id: p2.id, n: p2.n });
    UI.waystone(sites, useWaystone);
    return;
  }
}
// ---------- Ashwick dialogue (Oblivion-style): camera frames the speaker, topics + choices, consequences saved locally
function talkCtx() { return { hour: G.vale ? G.vale.hour : 12, day: Math.floor((G.weather ? G.weather.hourTotal : 0) / 24) }; }
function talkTo(fid, atInn) {
  const P = G.player, H = G.save.hero, shrine = fid === 'shrine', f = shrine ? null : (Life.FOLK.find(x => x.id === fid) || Life.FOLK[0]);
  const L = f && G.folkLife && G.folkLife.find(x => x.f.id === f.id);
  if (L) { L.talkT = 1e9; L.yaw = Math.atan2(P.x - L.x, P.z - L.z); P.yaw = Math.atan2(L.x - P.x, L.z - P.z); }
  G.dialog = { fid, L, f }; document.exitPointerLock && document.exitPointerLock(); inp.f = inp.r = 0;
  const { hour, day } = talkCtx(), fame = Life.fameOf(G.save);
  let line = shrine ? 'A low ember glows in a stone bowl. The road is quiet.' : AQ.relNote(G.save, fid) + Life.greeting(f, { race: H.race, fame, hour, day }) + (atInn ? ' Warm stew and a clean bench. The Pale Hart keeps a fire for anyone who climbed out of that ruin.' : '');
  const name = shrine ? 'Wayside Shrine of the Ember' : f.n, tierN = { stranger: 'you are a stranger here', known: 'they know your name', hero: 'Ashwick calls you a hero' }[Life.fameTier(fame)], role = shrine ? '' : f.role + ' · ' + tierN;
  const show = (text, choiceFor) => {
    let items;
    if (choiceFor) { const o = AQ.open(G.save, fid, choiceFor); text = text || o.line; items = o.choices.map(c => ({ id: 'c:' + choiceFor + ':' + c.id, label: c.label, kind: 'c', dis: c.dis, why: c.why })); }
    else { items = AQ.topics(G.save, fid).map(t => ({ id: 'q:' + t.id, label: t.label, kind: 'q' })); if (!shrine) items.push({ id: 'rumors', label: 'Rumors', kind: 't' }); if (shrine) items.push({ id: 'rest', label: 'Rest by the ember', kind: 't' }); items.push({ id: 'bye', label: 'Goodbye', kind: 'bye' }); }
    if (G.paleHart && G.paleHart.dress) { const d = G.paleHart.dress({ fid, items, line: text }); if (d && d.line) text = d.line; }
    UI.dialog({ name, role, line: text, items, onPick });
  };
  const onPick = id => {
    sfx('click');
    if (id && String(id).startsWith('hart:') && G.paleHart && G.paleHart.onTalk) return G.paleHart.onTalk(id, { show, bye: () => onPick('bye'), line });
    if (id === 'bye') return endTalk();
    if (id === 'rest') { const S = G.stats; P.hp = Math.min(S.hp, P.hp + S.hp * .25); P.mp = Math.min(S.mp, P.mp + S.mp * .25); sfx('heal'); endTalk(); UI.banner('Ember hush', 'A little light returns to you'); return; }
    if (id === 'rumors') { const all = AQ.questGossip(G.save).concat(Life.gossip(G.save, { day, id: fid })); G.rumorI = ((G.rumorI || 0) + 1) % all.length; return show('\u201c' + all[G.rumorI] + '\u201d'); }
    if (id.startsWith('q:')) return show('', id.slice(2));
    if (id.startsWith('c:')) {
      const [, qid, cid] = id.split(':'), r = AQ.pick(G.save, fid, qid, cid), Q = AQ.QUESTS[qid];
      if (r.gold > 0) UI.msg(`+${r.gold} gold`, 'g'); if (r.gold < 0) UI.msg(`${r.gold} gold`);
      for (const [it, q] of r.items) UI.msg(`Received ${R.ITEMS[it].n}${q > 1 ? ' ×' + q : ''}.`, 'g');
      if (r.started) { UI.banner(Q.n, 'Quest started · added to your journal'); sfx('quest'); }
      if (r.done) { UI.banner(Q.n, 'Quest complete'); sfx('quest'); Deeds.tally(G.save, 'contract'); }
      if (r.xp) gainXp(r.xp);
      if (r.lore) UI.msg('Lore added to your journal: Odran\u2019s letter.', 'b');
      if (qid === 'bloom' && r.started) syncPetals();
      persist(); return show(r.line);
    }
  };
  show(line);
}
G.talkTo = (fid, inn) => talkTo(fid, inn); G.interactWith = it => interact(it); G.spawnDrop = (e, items) => spawnDrop(e, items);
function endTalk() {
  const D = G.dialog; G.dialog = null; UI.endDialog(); if (D && D.L) D.L.talkT = 1.2;
  if (G.dlgCam) { camPos.copy(G.dlgCam); G.dlgCam = null; }
}
function syncPetals() {
  if (!G.vale) return;
  if (!G.petals) {
    G.petals = AQ.PETALS.map((p, i) => {
      const g = new THREE.Group(), stem = new THREE.Mesh(new THREE.CylinderGeometry(.02, .03, .5, 4), new THREE.MeshLambertMaterial({ color: 0x3f6a2a }));
      stem.position.y = .25; g.add(stem);
      const pm = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .92, side: THREE.DoubleSide });
      for (let k = 0; k < 5; k++) { const pe = new THREE.Mesh(new THREE.CircleGeometry(.13, 6), pm); pe.position.set(Math.sin(k * 1.256) * .1, .52, Math.cos(k * 1.256) * .1); pe.rotation.set(-1.1, k * 1.256, 0); g.add(pe); }
      const glow = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .45 })); glow.position.y = .54; g.add(glow);
      g.position.set(p.x, G.vale.heightAt(p.x, p.z), p.z); scene.add(g);
      G.vale.interact.push({ kind: 'petal', i, x: p.x, z: p.z, r: 2.4, verb: 'Pick', label: 'moonpetal', when: () => AQ.petalOpen(G.save, i) });
      return g;
    });
  }
  G.petals.forEach((g, i) => { g.visible = AQ.petalOpen(G.save, i); });
}
G.ashJournal = () => {
  const J = AQ.journal(G.save); if (!J.length && G.realm !== 'world') return '';
  const row = q => `<div class="q ${q.s === 'done' ? 'done' : ''}"><h3>${q.s === 'done' ? '✓' : '◇'} ${esc(q.n)} <span style="font-size:13px;font-weight:400">· Ashwick · ${esc(q.giver)} · ${q.s === 'done' ? 'completed' : 'active'}</span></h3><div class="s">${esc(q.step)}</div><div style="font-size:14px">${esc(q.d)}</div></div>`;
  const act = J.filter(q => q.s !== 'done'), done = J.filter(q => q.s === 'done');
  const lore = G.save.ashwick && G.save.ashwick.letter && /read|told|lied/.test(G.save.ashwick.letter.c || '') ? '<div class="q"><h3>📜 Odran\u2019s letter</h3><div style="font-size:14px;font-style:italic">Ilse. Twelve winters since you went down into Vael Ithren with your lumen-lamps and your songs. If any of the lumenwrights remember the way up, I keep a fire lit. Your brother, Odran.</div></div>' : '';
  return (G.loreJournal ? G.loreJournal() : '') + (G.mm ? G.mm.journal() : '') + `<h4>Active</h4>${act.length ? act.map(row).join('') : '<p style="font-size:14px"><i>No active Ashwick tasks. Talk to the townsfolk; topics marked with a gold bar are quests.</i></p>'}${done.length ? '<h4>Completed</h4>' + done.map(row).join('') : ''}${lore}<h4>The Ember Crossroads</h4>`;
};
G.questMarks = () => AQ.markers(G.save).map(m => { if (m.npc) { const L = (G.folkLife || []).find(x => x.f.id === m.npc); if (!L) return null; return { x: L.x, z: L.z, q: m.q, label: AQ.QUESTS[m.q].n }; } return { x: m.x, z: m.z, q: m.q, label: AQ.QUESTS[m.q].n }; }).filter(Boolean).concat(G.mm ? G.mm.marks() : []);
// ---------- Pass 3: physical drops, bone chips, containers and readable lore
const chipGeo = new THREE.BoxGeometry(.06, .035, .1), chipMat = new THREE.MeshLambertMaterial({ color: 0xe8dcc0 });
function groundAt(x, z, base = 0) { return G.realm === 'world' && G.vale ? G.vale.heightAt(x, z) : base; }
function chips(x, y, z, n, base) { if (G.tier === 'low') n = Math.min(n, 3); G.chips = G.chips || []; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(chipGeo, chipMat); m.position.set(x, y, z); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); scene.add(m); G.chips.push({ m, vx: (Math.random() - .5) * 4, vy: 1.5 + Math.random() * 2.5, vz: (Math.random() - .5) * 4, t: 0, base, spin: (Math.random() - .5) * 18 }); } while (G.chips.length > 40) { const c = G.chips.shift(); scene.remove(c.m); } }
const dropMat = new THREE.MeshLambertMaterial({ color: 0x6a4a2a }), dropGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: .35, depthWrite: false });
const glowMats = VL.RARITY.map(r => new THREE.MeshBasicMaterial({ color: r.col, transparent: true, opacity: .35, depthWrite: false })), beamMats = VL.RARITY.map(r => new THREE.MeshBasicMaterial({ color: r.col, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), glowGeos = VL.RARITY.map((r, i) => new THREE.SphereGeometry(.42 + i * .06, 10, 8)), beamGeo = new THREE.CylinderGeometry(.06, .18, 7, 8, 1, true); beamGeo.translate(0, 3.5, 0); const bagGeo = new THREE.SphereGeometry(.2, 8, 6), tieGeo = new THREE.CylinderGeometry(.05, .09, .12, 6);
function spawnDrop(e, items, gold = 0, rarity = null) {
  const rar = rarity != null ? rarity : VL.rarityOf(items, R.ITEMS);
  const g = new THREE.Group(), bag = new THREE.Mesh(bagGeo, dropMat); bag.scale.set(1, .8, 1); bag.position.y = .16; g.add(bag);
  const tie = new THREE.Mesh(tieGeo, dropMat); tie.position.y = .36; g.add(tie);
  const glow = new THREE.Mesh(glowGeos[rar], glowMats[rar]); glow.position.y = .2; g.add(glow); if (rar >= 2) g.add(new THREE.Mesh(beamGeo, beamMats[rar]));   // shared per rarity: nothing to dispose per drop
  const base = e.y || 0, d = { g, glow, items, gold, rar, x: e.x, y: base + 1.1, z: e.z, base, ...IL.dropArc(Math.random()) }; g.position.set(d.x, d.y, d.z); scene.add(g);
  d.it = { kind: 'drop', d, x: d.x, z: d.z, r: 2, verb: 'Take', label: (rar ? VL.RARITY[rar].n.toLowerCase() + ' ' : '') + (items.length > 1 || gold ? 'loot' : R.ITEMS[items[0][0]].n), when: () => d.rest };
  const list = G.realm === 'world' && G.vale ? G.vale.interact : G.W.interact; list.push(d.it); d.list = list; (G.drops = G.drops || []).push(d);
}
function takeDrop(d) { const H = G.save.hero; if (d.gold) { H.gold += d.gold; UI.msg(`+${d.gold} gold`, 'g'); } for (const [id, q, ex] of d.items) { R.addItem(H, id, q, ex); const D = R.ITEMS[id]; UI.msg(`Took ${R.itemName(id, ex)}${q > 1 ? ' ×' + q : ''}.`, D.t === 'weapon' || D.t === 'shield' ? 'g' : ''); } sfx('coins', d); scene.remove(d.g); const i = d.list.indexOf(d.it); if (i >= 0) d.list.splice(i, 1); G.drops = G.drops.filter(x => x !== d); persist(); }
function clearDrops() { for (const d of G.drops || []) scene.remove(d.g); G.drops = []; for (const c of G.chips || []) scene.remove(c.m); G.chips = []; }
function updateLoot(dt) {
  for (const m of glowMats) m.opacity = .22 + Math.sin(G.t * 4) * .12;
  for (const d of G.drops || []) { if (!d.rest) { IL.stepDrop(d, dt, groundAt(d.x, d.z, d.base)); d.it.x = d.x; d.it.z = d.z; } d.g.position.set(d.x, d.y, d.z);  }
  for (let i = (G.chips || []).length - 1; i >= 0; i--) { const c = G.chips[i]; c.t += dt; c.vy -= 14 * dt; c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt; c.m.rotation.x += c.spin * dt;
    const gy = groundAt(c.m.position.x, c.m.position.z, c.base) + .02; if (c.m.position.y < gy) { c.m.position.y = gy; c.vy = Math.abs(c.vy) > 1 ? -c.vy * .3 : 0; c.vx *= .55; c.vz *= .55; c.spin *= .5; }
    if (c.t > 2.2) { scene.remove(c.m); G.chips.splice(i, 1); } }
  for (const L of G.lids || []) { L.k = Math.min(1, L.k + dt * 3); L.o.rotation.x = -1.25 * (1 - Math.pow(1 - L.k, 3)); }
}
function buildLorePlaces() {
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5530 }), dark = new THREE.MeshLambertMaterial({ color: 0x4a3420 }), iron = new THREE.MeshLambertMaterial({ color: 0x55585e }), cloth = new THREE.MeshLambertMaterial({ color: 0xcdbb94 }), page = new THREE.MeshLambertMaterial({ color: 0xf2e6cb, side: THREE.DoubleSide });
  G.lids = []; G.loreRoot = new THREE.Group(); scene.add(G.loreRoot);
  for (const p of IL.PLACES) {
    const g = new THREE.Group(), y = G.vale.heightAt(p.x, p.z); g.position.set(p.x, y, p.z); g.rotation.y = (p.x * 13 + p.z * 7) % 6.28; let lid = null;
    if (p.kind === 'book') { const post = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.0, .12), dark); post.position.y = .5; const top = new THREE.Mesh(new THREE.BoxGeometry(.6, .05, .42), wood); top.position.y = 1.02; top.rotation.x = -.35; const bk = new THREE.Mesh(new THREE.PlaneGeometry(.5, .34), page); bk.position.set(0, 1.06, .01); bk.rotation.x = -Math.PI / 2 - .35 + Math.PI / 2 - Math.PI / 2; g.add(post, top, bk); }
    else if (p.kind === 'crate' || p.kind === 'chest') { const w = p.kind === 'chest' ? .9 : .75, body = new THREE.Mesh(new THREE.BoxGeometry(w, .5, .55), p.kind === 'chest' ? dark : wood); body.position.y = .25; g.add(body); const band = new THREE.Mesh(new THREE.BoxGeometry(w + .02, .06, .57), iron); band.position.y = .32; g.add(band);
      const hinge = new THREE.Group(); hinge.position.set(0, .5, -.275); const lm = new THREE.Mesh(new THREE.BoxGeometry(w, .08, .55), p.kind === 'chest' ? dark : wood); lm.position.set(0, .04, .275); hinge.add(lm); g.add(hinge); lid = hinge; }
    else if (p.kind === 'barrel') { const body = new THREE.Mesh(new THREE.CylinderGeometry(.34, .3, .85, 10), wood); body.position.y = .43; g.add(body); for (const hy of [.18, .68]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.33, .025, 4, 12), iron); r.rotation.x = Math.PI / 2; r.position.y = hy; g.add(r); } const hinge = new THREE.Group(); hinge.position.set(0, .86, -.32); const lm = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, .05, 10), dark); lm.position.set(0, 0, .32); hinge.add(lm); g.add(hinge); lid = hinge; }
    else if (p.kind === 'sack') { const b = new THREE.Mesh(new THREE.SphereGeometry(.32, 8, 6), cloth); b.scale.set(1, 1.2, .9); b.position.y = .34; const n = new THREE.Mesh(new THREE.CylinderGeometry(.06, .12, .16, 6), cloth); n.position.y = .76; g.add(b, n); lid = n; }
    G.loreRoot.add(g);
    if (p.kind === 'book') G.vale.interact.push({ kind: 'book', id: p.id, x: p.x, z: p.z, r: 2.2, verb: 'Read', label: IL.BOOKS[p.id].n });
    else { const it = { kind: 'container', id: p.id, lid, x: p.x, z: p.z, r: 2.2, verb: 'Open', label: p.n.toLowerCase(), when: () => !IL.isOpened(G.save, p.id) }; G.vale.interact.push(it); if (lid && IL.isOpened(G.save, p.id)) lid.rotation.x = p.kind === 'sack' ? 0 : -1.25; if (p.kind === 'sack' && IL.isOpened(G.save, p.id)) lid.visible = false; }
  }
}
// ---------- MSBC-17: the vale alive. CC0 nature + wildlife, camps / patrols / grottos with ring difficulty, elites, caches
let NATURE = null; const loadNature = () => NATURE || (NATURE = import('three/addons/loaders/GLTFLoader.js').then(m => new m.GLTFLoader().loadAsync('assets/models/dawnmere/dawnmere_nature.glb')).catch(e => { console.warn('nature kit', e); return null; }));
function nearPlayers() { try { let n = 1; const P = G.player; for (const r of IthrenNet.peers.values()) { const a = r.actor && r.actor.root; if (!a || Math.hypot(a.position.x - P.x, a.position.z - P.z) < 120) n++; } return n; } catch (e) { return 1; } }
function spawnVale(k, x, z, ring, extra = {}) {
  const elite = extra.noElite ? null : VL.rollElite(k, ring), st = VL.scaleStats(R.enemyStats(k, G.save.hero.lvl + VL.RINGS[ring].lvl), ring, elite);
  const e = new Enemy(G, { k, x: x / MAP.TILE, z: z / MAP.TILE }, st); e.x = x; e.z = z; e.y = G.vale.heightAt(x, z); e.state = 'idle'; e.ring = ring; e.elite = elite; Object.assign(e, extra);
  if (elite) { e.a.root.scale.multiplyScalar(elite.scale); const ring2 = new THREE.Mesh(new THREE.RingGeometry(.7, .85, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: elite.named ? 0xffb830 : 0xd04040, transparent: true, opacity: .7, depthWrite: false })); ring2.position.y = .05; e.a.root.add(ring2); }
  G.enemies.push(e); return e;
}
G.valeSpawns = () => [...VL.CAMPS.map(c => ({ ...c, type: 'camp' })), ...VL.GROTTOS.map(g => ({ ...g, g: g.guard, type: 'grotto' })), ...VL.PATROLS.map(p => ({ ...p, x: p.path[0][0], z: p.path[0][1], type: 'patrol' }))];
function patrolPos(p, t) { const pts = p.path, segs = pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), tot = segs.reduce((a, b) => a + b, 0); let d = (t * 1.3) % tot; for (let i = 0; i < pts.length; i++) { if (d <= segs[i]) { const a = pts[i], b = pts[(i + 1) % pts.length], k = d / segs[i]; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, next: b }; } d -= segs[i]; } return { x: pts[0][0], z: pts[0][1], next: pts[1] }; }
// Shared foes (server/shared-foes.js via ithren-net.js): while the shard owns enemies, camps / grottos / patrols come from
// the server (spawn, position, target, HP, death, respawn); local AI only animates and strikes. Hits are reported and the
// server's HP wins. Death: contributors (mine=1) run the normal onEnemyDeath (their own XP + loot roll); others only see it.
// Without a server connection (offline, solo file, refused) G.netFoes stays null and the local spawner below runs unchanged.
G.netFoes = null;
const NF_ELITE = { Elite: { hp: 1.7, dmg: 1.25, xp: 2.2, scale: 1.15 }, named: { hp: 2.4, dmg: 1.45, xp: 4, scale: 1.3 } };   // = VL.rollElite
G.onNetFoes = m => {
  if (!m) {   // connection lost: drop shared foes, local spawner takes over again
    if (G.netFoes) { for (const e of G.netFoes.values()) { const i = G.enemies.indexOf(e); if (i >= 0) { e.dispose(); G.enemies.splice(i, 1); } } G.netFoes = null; G.spawnState = {}; }
    return;
  }
  if (!G.netFoes) {   // server takes over: retire the local camp spawns that aren't fighting
    G.netFoes = new Map();
    for (const st of Object.values(G.spawnState || {})) for (const e of st.live) if (!e.aggro) { const i = G.enemies.indexOf(e); if (i >= 0) { e.dispose(); G.enemies.splice(i, 1); } }
    G.spawnState = {};
  }
  if (!m.e || !G.vale || G.realm !== 'world') return;
  for (const [id, k, x, , z, hp, max, el] of m.s || []) {
    if (G.netFoes.has(id)) continue;
    const ring = VL.ringAt(x, z);
    const e = spawnVale(k, x, z, ring, { camp: null, home: 'vale', net: id, noElite: true, max, hp, sx: x, sz: z, stgt: 0 });
    if (el) { const E = { ...(el === 'Elite' ? NF_ELITE.Elite : NF_ELITE.named), named: el !== 'Elite', title: el }; e.elite = E; e.st = { ...e.st, dmg: e.st.dmg * E.dmg, xp: Math.round(e.st.xp * E.xp), n: el === 'Elite' ? 'Elite ' + e.st.n : el + ', ' + e.st.n }; e.a.root.scale.multiplyScalar(E.scale); }
    const hit = e.takeHit.bind(e), die = Enemy.prototype.die;
    e.takeHit = h => { const r = hit(h); if (r && r.amt > 0 && G.ithren) G.ithren.hitFoe(id, r.amt); return r; };
    e.die = () => { if (e.srvDead) return die.call(e); e.alive = true; e.hp = Math.max(1, e.hp); };   // server confirms deaths
    G.netFoes.set(id, e);
  }
  for (const [id, x, , z, hp, tgt] of m.u || []) { const e = G.netFoes.get(id); if (!e) continue; e.sx = x; e.sz = z; e.hp = Math.max(1, hp); e.stgt = tgt; }
  for (const id of m.g || []) { const e = G.netFoes.get(id); G.netFoes.delete(id); const i = e ? G.enemies.indexOf(e) : -1; if (i >= 0) { e.dispose(); G.enemies.splice(i, 1); } }
  for (const [id, mine] of m.d || []) {
    const e = G.netFoes.get(id); G.netFoes.delete(id); if (!e || !e.alive) continue;
    e.hp = 0; e.srvDead = true;
    if (mine) e.die(); else { e.alive = false; e.state = 'dead'; e.t = 0; e.a.play('Death_A', { once: true, fade: .1 }); if (e.aura) e.aura.visible = false; }
  }
};
function syncNetFoes(dt) {   // per frame: follow the server position; only fight the local hero when it's the server's target
  const me = G.ithren && G.ithren.me, k = 1 - Math.pow(.02, dt);
  for (const e of G.netFoes.values()) {
    if (!e.alive) continue;
    const mine = !e.stgt || e.stgt === me; e.aggroR = mine ? 13 : 0;
    if (!mine && e.state !== 'idle' && e.state !== 'stagger') { e.state = 'idle'; e.atk = null; }
    e.patrolTo = [e.sx, e.sz];
    if (Math.hypot(e.sx - e.x, e.sz - e.z) > (mine && e.stgt ? 2.5 : .3)) { e.x += (e.sx - e.x) * k; e.z += (e.sz - e.z) * k; }
  }
}
function updateSpawner(dt) {
  if (!G.vale || G.realm !== 'world' || (G.deep && G.deep.inside)) return;
  if (G.netFoes) { syncNetFoes(dt); return; }
  G.spawnT = (G.spawnT || 0) - dt; const P = G.player, now = performance.now() / 1000;
  G.spawnState = G.spawnState || {};
  for (const e of G.enemies) if (e.patrol && e.alive && !e.aggro) { const pp = patrolPos(e.patrol, now + e.patrolOff); e.patrolTo = [pp.x + e.offX, pp.z + e.offZ]; }
  if (G.spawnT > 0) return; G.spawnT = 1;
  const ring = VL.ringAt(P.x, P.z); if (G.lastRing != null && ring !== G.lastRing) UI.msg(ring > G.lastRing ? `Entering ${VL.RINGS[ring].n}. The wilds grow dangerous.` : `Back in ${VL.RINGS[ring].n}.`, ring > G.lastRing ? 'b' : ''); G.lastRing = ring;
  const players = nearPlayers(); G.crowd = players;
  for (const S of G.valeSpawns()) {
    const st = G.spawnState[S.id] || (G.spawnState[S.id] = { live: [], cleared: null }); const pos = S.type === 'patrol' ? patrolPos(S, now) : S, d = Math.hypot(pos.x - P.x, pos.z - P.z);
    st.live = st.live.filter(e => G.enemies.includes(e));
    if (st.live.length && d > 230 && !st.live.some(e => e.aggro)) { for (const e of st.live) { e.dispose(); G.enemies.splice(G.enemies.indexOf(e), 1); } st.live = []; continue; }
    if (st.live.length || d > 150) continue;
    if (st.cleared != null && now - st.cleared < VL.RESPAWN_S) continue;
    if (G.enemies.filter(e => e.alive).length > 26) continue;
    const kinds = VL.groupKinds(S.g, players); st.cleared = null; st.kills = 0;
    kinds.forEach((k, i) => { const a = i / kinds.length * 6.28, r = S.type === 'patrol' ? 2.5 : 4 + (i % 2) * 3, ox = Math.cos(a) * r, oz = Math.sin(a) * r;
      const e = spawnVale(k, pos.x + ox, pos.z + oz, S.ring, { camp: S.id, home: 'vale' }); if (S.type === 'patrol') { e.patrol = S; e.patrolOff = 0; e.offX = ox; e.offZ = oz; } st.live.push(e); });
  }
}
G.onCampKill = e => { const st = G.spawnState && G.spawnState[e.camp]; if (!st) return; if (!st.live.some(m => m !== e && m.alive)) { st.cleared = performance.now() / 1000; const S = G.valeSpawns().find(x => x.id === e.camp); if (S && S.type !== 'patrol') { UI.banner(S.n, 'Cleared · they will return in a few minutes'); sfx('quest'); if (Deeds.tally(G.save, 'camp')) persist(); } } };
// hidden caches + grottos: chests from the KayKit dungeon props (CC0), rocks from the nature kit
function buildCaches() {
  const props = {}; for (const c of (G.extra && G.extra[0] ? G.extra[0].scene.children : [])) props[c.name] = c;
  const cl = n => props[n] ? props[n].clone() : new THREE.Mesh(new THREE.BoxGeometry(.8, .5, .5), new THREE.MeshLambertMaterial({ color: 0x6a4a2a }));
  G.cacheFx = [];
  const add = (C, gold) => {
    const y = G.vale.heightAt(C.x, C.z), chest = cl(gold ? 'chest_gold' : 'chest'); chest.position.set(C.x, y, C.z); chest.rotation.y = (C.x * 7 + C.z) % 6.28; chest.scale.setScalar(gold ? 1.1 : .8); G.vale.root.add(chest);
    if (C.kind === 'cairn') for (let i = 0; i < 5; i++) G.vale.prop('rock_a', C.x + Math.cos(i * 1.3) * 1.6, C.z + Math.sin(i * 1.3) * 1.6, { s: .6 + (i % 3) * .2, yaw: i });
    if (C.kind === 'stump') G.vale.prop('bush', C.x + 1.2, C.z + .8, { s: 1.3 });
    const sp = new THREE.Mesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.MeshBasicMaterial({ color: gold ? 0xffd27a : 0xbfe6ff, transparent: true, opacity: 0, depthWrite: false })); sp.position.set(C.x, y + .9, C.z); G.vale.root.add(sp); G.cacheFx.push({ sp, C });
    G.vale.interact.push({ kind: 'cache', id: C.id, x: C.x, z: C.z, r: 2.2, verb: gold ? 'Open' : 'Search', label: gold ? C.n + ' hoard' : 'a hidden cache', ring: C.ring, gold, when: () => !IL.isOpened(G.save, C.id) });
  };
  for (const C of VL.CAMPS) { const v = G.vale; if (C.fire) { v.prop('bonfire', C.x, C.z, { s: 1.2 }); v.prop('cart_broken', C.x + 5, C.z - 3, { yaw: C.x % 6 }); const lt = new THREE.Mesh(new THREE.SphereGeometry(.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false })); lt.position.set(C.x, v.heightAt(C.x, C.z) + .9, C.z); v.root.add(lt); }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + C.x * .01; v.prop(i % 2 ? 'rock_a' : 'rock_l', C.x + Math.cos(a) * 8, C.z + Math.sin(a) * 8, { s: .6 + (i % 3) * .3, yaw: a }); }
    if (props.pillar_decorated && C.ring >= 2) { const pl = cl('pillar_decorated'); pl.position.set(C.x - 6, v.heightAt(C.x - 6, C.z + 4), C.z + 4); v.root.add(pl); } }
  for (const C of VL.CACHES) add(C, false);
  for (const Gr of VL.GROTTOS) {
    for (let i = 0; i < 9; i++) { const a = i / 9 * 5.2 + .4; G.vale.prop('rock_l', Gr.x + Math.cos(a) * 9, Gr.z + Math.sin(a) * 9, { s: .9 + (i % 3) * .3, yaw: a * 2 }); }
    for (let i = 0; i < 3; i++) { const cr = G.extra[1] && G.extra[1].scene.clone(); if (cr) { cr.position.set(Gr.x + Math.cos(i * 2) * 3.5, G.vale.heightAt(Gr.x, Gr.z), Gr.z + Math.sin(i * 2) * 3.5); cr.scale.setScalar(.8); G.vale.root.add(cr); } }
    add({ ...Gr, kind: 'grotto' }, true);
  }
}
function openCache(it) {
  if (IL.isOpened(G.save, it.id)) return; G.save.world.opened = G.save.world.opened || {}; G.save.world.opened[it.id] = true;
  const L = VL.rollLoot({ ring: it.ring || 0, ITEMS: R.ITEMS, bonus: it.gold ? .4 : .12, gear: it.gold ? 1 : .55 }); if (it.gold) { L.gold += 40 + it.ring * 30; L.items.push(['potion_hp_greater', 2]); }
  G.save.hero.gold += L.gold; for (const [id, q] of L.items) R.addItem(G.save.hero, id, q); sfx('chest', it); sfx('coins', it); document.exitPointerLock && document.exitPointerLock();
  UI.loot((L.rarity ? VL.RARITY[L.rarity].n + ' · ' : '') + (it.gold ? it.label : 'Hidden cache'), L, () => persist()); persist();
}
function readBook(id) {
  const b = IL.read(G.save, id); if (!b) return; document.exitPointerLock && document.exitPointerLock(); sfx('click');
  UI.notice(b.n, '<div class="book">' + b.pages.map((t, i) => `<p class="${i ? '' : 'first'}">${esc(t)}</p>`).join('') + `</div><p style="font-size:13px"><i>${b.first ? 'Added to the Lore section of your journal.' : 'From your journal\u2019s Lore section.'}</i></p>`);
  if (b.first) { gainXp(5); persist(); }
}
G.loreJournal = () => { const ids = IL.loreRead(G.save); if (!ids.length) return ''; return '<h4>Lore of Ithren</h4>' + ids.map(id => { const b = IL.BOOKS[id]; return `<details class="q"><summary><b>${b.kind === 'book' ? '📕' : '📜'} ${esc(b.n)}</b> <span style="font-size:13px">· ${esc(b.where)}</span></summary>${b.pages.map(t => '<p style="font-size:14px;font-style:italic">' + esc(t) + '</p>').join('')}</details>`; }).join(''); };
function valeFade() { let e = document.getElementById('valeFade'); if (!e) { e = document.createElement('div'); e.id = 'valeFade'; document.body.appendChild(e); } return e; }
// Dawnmere start hour: an explicit ?hour wins, else first light on a reveal, else the saved hour.
// (enterVale's own fallback reads a missing ?hour as 0, so callers pass the hour in.)
function valeHour(reveal) { const q = Q.get('hour'); if (q != null && q !== '' && Number.isFinite(+q)) return +q; return reveal ? 6.55 : (G.save.world.hour || 6.6); }
function climbOut() {
  // keep the realm in the URL so a reload (or iOS discarding the tab) resumes in Dawnmere, not the ruin
  try { const u = new URL(location.href); u.searchParams.set('world', '1'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) { }
  persist(); enterVale({ reveal: true, hour: valeHour(true) });
}
// Dawnmere 2: the nearest discovered town / waystone to where the hero fell (classic MMO "spirit healer")
function spiritHealer(x, z) { if (!DW.VALE2) return null; let best = null, bd = 1e9; for (const id of ['crossing', 'outpost']) { if (!G.save.world.discovered[id]) continue; const a = MM.ARRIVE[id], d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; best = a; } } const w = DW.POIS.find(p => p.id === 'waystone'); if (best && G.save.world.discovered.waystone && Math.hypot(w.x - x, w.z - z) < bd) return null; return best; }
G.travelTo = id => useWaystone(id);
function useWaystone(id) {
  if (id === 'here') return;
  if (id === 'crossroads') { G.leave(); return; }
  const p2 = DW.POIS.find(p => p.id === id); if (!p2) return;
  const fade = valeFade(); fade.classList.add('on');
  setTimeout(() => {
    const P = G.player, ar = MM.ARRIVE[p2.id]; P.x = ar ? ar.x : p2.x; P.z = ar ? ar.z : p2.z + (p2.id === 'mouth' ? -8 : 8); P.y = G.vale.heightAt(P.x, P.z); P.yaw = Math.PI; cam.yaw = P.yaw; G.camInit = false; G.vale.stream.setCenter(P.x, P.z);
    UI.banner(p2.n, 'The waystone sets you down'); persist(); fade.classList.remove('on');
  }, 400);
}
async function enterVale({ reveal = true, hour, spawn } = {}) {
  if (G.realm === 'world') return;
  G.skipRuin = false;
  const fade = valeFade(); fade.classList.add('on');
  await new Promise(r => setTimeout(r, reveal ? 650 : 60));
  for (const e of G.enemies) e.dispose(); G.enemies = []; clearDrops();
  for (const b of G.bolts) scene.remove(b.grp); G.bolts = [];
  for (const s of G.shots) scene.remove(s.o); G.shots = [];
  if (G.W && G.W.root) disposeWorld(G.W, scene);
  G.W = { interact: [], chests: {}, grid: null, arena: { x: 0, z: 0, r: 0 }, block: null };
  SFX.ambience(false); SFX.setReverb(0); fill.intensity = 0; G.realm = 'world'; G.tut = null; UI.tutorial(null);
  const hr = hour != null && Number.isFinite(+hour) ? +hour : (Number.isFinite(+Q.get('hour')) ? +Q.get('hour') : (reveal ? 6.55 : (G.save.world.hour || 6.6)));
  const [natG, wildPack] = await Promise.all([loadNature(), loadWildlife(), G.wildThreatsP || loadWildThreats(G.critters).catch(e => console.warn('wild threats', e))]); G.wildThreatsP = null;
  const vale = Vale.createVale({ scene, renderer, camera, tier: G.tier, hour: hr, nature: natG });
  G.vale = vale; G.drawWorldMap = Vale.drawWorldMap; BF.onVale();
  const P = G.player;
  const dest = Q.get('poi') && DW.POIS.find(p => p.id === Q.get('poi'));
  if (dest) { P.x = dest.x; P.z = dest.z + (dest.id === 'mouth' ? -14 : 10); P.yaw = dest.id === 'mouth' ? Math.PI : Math.PI; }
  else if (!reveal && spawn !== 'mouth' && G.save.world.x != null) { P.x = G.save.world.x; P.z = G.save.world.z; P.yaw = G.save.world.yaw || 0; }
  else { P.x = DW.MOUTH.x + 8; P.z = DW.MOUTH.z - 100; P.yaw = DW.SPAWN_YAW; }
  P.y = vale.heightAt(P.x, P.z); cam.yaw = P.yaw + (reveal ? .16 : 0); cam.pitch = reveal ? .04 : .22; cam.dist = reveal ? 9.2 : 5.4; G.camInit = false;
  G.save.world.discovered.mouth = true;
  vale._onChunkLoad = (k, data) => {
    const [pcx, pcz] = DW.chunkOf(P.x, P.z);
    const ring = Math.max(Math.abs(data.cx - pcx), Math.abs(data.cz - pcz));
    const live = G.enemies.filter(e => e.alive).length;
    if (ring > 2) return;
    if (ring > 1 && live >= 6 && !(data.enemies[0] && data.enemies[0].home === 'camp')) return;
    for (let i = 0; i < data.enemies.length; i++) {
      const d = data.enemies[i], key = k + ':' + i; if (G.worldSlain.has(key)) continue;
      if (d.home === 'camp' && (G.save.world.campCleared || (AQ.stateOf(G.save, 'watch') || {}).c === 'scout' && AQ.stateOf(G.save, 'watch').s === 'done' && i % 2)) continue;   // cleared camps stay clear; the posted watch thins them
      if (live + i >= 8 && d.home !== 'camp') break;
      const e = new Enemy(G, { k: d.k, x: d.x / MAP.TILE, z: d.z / MAP.TILE }, R.enemyStats(d.k, G.save.hero.lvl));
      e.x = d.x; e.z = d.z; e.y = d.y || vale.heightAt(d.x, d.z); e.state = 'idle'; e.chunkKey = k; e.spawnKey = key; e.home = d.home; G.enemies.push(e);
    }
  };
  vale._onChunkUnload = k => { for (let i = G.enemies.length - 1; i >= 0; i--) { const e = G.enemies[i]; if (e.chunkKey === k) { e.dispose(); G.enemies.splice(i, 1); } } };
  vale.stream.setCenter(P.x, P.z);
  G.worldNpcs = []; G.folkLife = [];
  vale.interact = vale.interact.filter(it => it.kind !== 'villager');
  for (const f of Life.FOLK) {
    try { const at = Life.scheduleAt(f, vale.hour), a = new Hero(G.folk, f.look); a.root.position.set(at.x, vale.heightAt(at.x, at.z), at.z); a.play('Idle'); a.root.visible = at.visible; scene.add(a.root); G.worldNpcs.push(a);
      const L = { f, a, x: at.x, z: at.z, yaw: 0, act: at.act, moving: false };
      L.it = { kind: 'villager', id: f.id, x: at.x, z: at.z, r: 2.6, verb: 'Talk', label: 'to ' + f.n + ', ' + f.role, when: () => L.a.root.visible }; vale.interact.push(L.it); G.folkLife.push(L);
    } catch (err) { console.warn('Ashwick folk', f.id, err); }
  }
  const town = DW.POIS.find(p => p.id === 'ashwick'), innP = DW.POIS.find(p => p.id === 'inn'), campP = DW.POIS.find(p => p.id === 'camp');
  const torches = [[-12, 12], [14, 12], [14, -14], [-12, -14], [0, 22]].map(([dx, dz]) => ({ x: town.x + dx, z: town.z + dz })).concat([{ x: innP.x + 5, z: innP.z + 5 }, { x: campP.x + 6, z: campP.z + 4 }]);
  if (DW.VALE2) for (const id of ['crossing', 'outpost']) { const T = MM.poi(id); for (const [dx, dz] of [[-6, 4], [6, 4], [-20, -4]]) torches.push({ x: T.x + dx, z: T.z + dz }); }   // flames only: weather.js caps real torch lights at the first 4 (Ashwick's)
  G.petals = null; syncPetals(); buildLorePlaces(); try { buildCaches(); } catch (e) { console.warn('caches', e); }
  G.wild = wildPack ? createWildlife({ scene, tier: G.tier, pack: wildPack }) : null; G.spawnState = {}; G.lastRing = null;
  G.weather = createWeather({ scene, renderer, tier: G.tier, torches, forced: Q.get('weather'), hourTotal: hr });
  if (reveal) { G.revealT = 5.5; UI.banner('Dawnmere Vale', 'Ithren, in the first light'); } else UI.banner('Dawnmere Vale', spawn === 'mouth' ? 'Through the Descent Gate, the road lies open' : 'The road lies open');
  persist();
  IthrenNet.connect({ G, Hero, Rig, R, scene, project });
  if (!G.paleHart) G.paleHart = createPaleHart({ THREE, scene, camera, renderer, cam, Hero, Life, UI, SFX, G, persist });
  G.paleHart.attach();
  // warm the vale for the bloom target: its first chunks, folk, the Pale Hart and one of every roaming foe (undead wear the folk
  // bodies with their own outfits, so each kind links its own programs the first time one spawns)
  if (WARMFIX) setTimeout(async () => { if (G.realm !== 'world' || G.warming) return; G.warming = true; const tmp = [];
    for (const k of ['skeleton', 'archer', 'draugr', 'wraith', 'minion', 'spider', 'rat', 'wolf', 'boar']) { try { const e = new Enemy(G, { k, x: 0, z: 0 }, R.enemyStats(k, 1)); e.a.root.position.set(G.player.x, -500, G.player.z); tmp.push(e); } catch (er) { } }
    const hid = []; if (Vale.VALEFX && G.vale) G.vale.root.traverse(o => { if (!o.visible && (o.name === 'modelTrees' || o.name === 'undergrowth' || /^vale-(stars|moon|sun)$/.test(o.name))) { o.visible = true; hid.push(o); } });   // LOD-hidden trees/bushes link their programs now, not on first sight
    try { await G.compileFor(scene); } catch (er) { } for (const o of hid) o.visible = false; for (const e of tmp) { try { e.dispose(); } catch (er) { } } G.warming = false; }, 1500);
  if (DW.VALE2 && !G.mm) { try { const MMR = await import('./vale-mmo.js'); G.mm = MMR.createMMO({ G, scene, renderer, camera, UI, R, Deeds, persist, gainXp, endTalk, hurtPlayer: (amt, src, kb, kind) => playerHit(amt, src, kb, kind), travelTo: id => useWaystone(id) }); } catch (e) { console.warn('Dawnmere 2', e); G.mm = null; } }
  if (DEEP.ON && DW.VALE2 && G.mm && !G.deep) { try { const DR = await import('./ravine-deep.js'); G.deep = DR.createDeep({ G, scene, renderer, camera, cam, UI, R, Deeds, persist, gainXp, fill, hurtPlayer: (amt, src, kb, kind) => playerHit(amt, src, kb, kind), spawnDrop: (e, items, gold) => spawnDrop(e, items, gold), sfx: (n, at) => sfx(n, at), inCombat }); } catch (e) { console.warn('Thornback Deep', e); G.deep = null; } }
  requestAnimationFrame(() => fade.classList.remove('on'));
}
G.leave = () => { persist(); UI.banner('Climbing to the Ember Crossroads', ''); G.running = false; setTimeout(() => { teardown(); location.href = '../?crossroads=' + (ENTRY.back === 'vale' && G.realm === 'world' ? 'vale' : 'ruin'); }, 450); };
G.setTier = t => { G.save.settings.tier = t; persist(); const u = new URL(location.href); u.searchParams.set('tier', t); if (G.realm === 'world') u.searchParams.set('world', '1'); teardown(); location.replace(u.toString()); };
G.setSens = s => { G.sens = s; G.save.settings.sens = s; persist(); };
G.setAdaptive = on => { G.save.settings.adaptive = on ? undefined : false; if (G.foeLearn) G.foeLearn.setOn(on); persist(); };
G.toggleMute = () => { G.muted = !G.muted; SFX.setMuted(G.muted); };
G.objective = () => { const s = G.save; if (G.realm === 'world') { for (const id of ['ashwick', 'shrine', 'waystone', 'camp']) { if (!s.world.discovered[id]) { const p2 = DW.POIS.find(p => p.id === id); return p2 ? { x: p2.x, z: p2.z } : null; } } return null; } if (s.ruin.boss && !s.hero) return null; if (s.ruin.boss) return R.countItem(s.hero, 'heartstone') ? { x: wx(MAP.EXIT.x), z: wx(MAP.EXIT.z) } : null; if (G.W && G.W.heartFree) return { x: wx(MAP.ALTAR.x), z: wx(MAP.ALTAR.z) }; if (!s.ruin.solved) { const P = G.player; return P.z > wx(34) ? { x: wx(8), z: wx(30) } : { x: wx(19.5), z: wx(28.5) }; } return { x: wx(19.5), z: wx(7) }; };

// ------------------------------------------------------------------ update
function updatePlayer(dt) {
  if (G.tutNeedBow) { G.tutNeedBow = false; const H = G.save.hero; if (H && !H.inv.some(i => R.ITEMS[i.id] && R.ITEMS[i.id].kind === 'bow')) { R.addItem(H, 'hunting_bow'); UI.msg('A hunting bow is pressed into your hands.', 'b'); } if (H && !R.countItem(H, 'arrows')) R.addItem(H, 'arrows', 20); persist(); }
  const P = G.player, S = G.stats, A = P.actor, pose = A.rig ? A.rig.pose : {}; const prevX = P.x, prevZ = P.z; P.t += dt;
  if (P.state !== 'aim') { pose.aim = Math.max(0, (pose.aim || 0) - dt * 4.5); pose.draw = Math.max(0, (pose.draw || 0) - dt * 9); }
  pose.atk = P.state === 'attack' || P.state === 'cast';
  if (P.state !== 'attack') pose.thrust = Math.max(0, (pose.thrust || 0) - dt * 5); pose.nock = Math.min(1, (pose.nock || 0) + dt * 2.5); pose.loaded = P.loaded ? 1 : 0;
  A.update(dt);
  P.cdFire = Math.max(0, P.cdFire - dt); P.cdHeal = Math.max(0, P.cdHeal - dt); P.cdPot = Math.max(0, P.cdPot - dt); P.stDelay -= dt;
  if (!P.alive) { A.root.position.set(P.x, P.y || 0, P.z); return; }
  // regen
  if (P.stDelay <= 0 && !P.blocking && !(inp.sprint || inp.keys.shift)) { const b = G.paleHart && G.paleHart.buff && G.paleHart.buff(); P.st = Math.min(S.st, P.st + S.stRegen * dt * (b ? 1 + b.st : 1)); } P.mp = Math.min(S.mp, P.mp + S.mpRegen * dt);
  const bowish = S.kind === 'bow' || S.kind === 'crossbow';
  if (inp.atkDown) { inp.atkT += dt; if (!bowish && !inp.heavyFired && inp.atkT > .34 && (P.state === 'move' || (P.state === 'attack' && P.t > P.atk.chainAt))) { inp.heavyFired = true; startAttack(true); } }
  const canAct = P.state === 'move' || (P.state === 'attack' && P.t > P.atk.chainAt) || P.state === 'blockhit' && P.t > .25;
  if (bowish) { if (inp.atkDown && P.state === 'move' && !P.blocking && !(P.cdShot > 0)) startAim(); inp.light = false; }
  if (inp.swap && P.state === 'move') G.swap();
  if (inp.dodge && (canAct || P.state === 'aim' || P.state === 'reload' || P.state === 'attack' && P.t > P.atk.hitAt) && P.state !== 'dodge') { startDodge(inp.dodgeDir); inp.dodgeDir = null; }
  else if (inp.light && canAct) startAttack(false);
  else if (inp.light && P.state === 'attack') P.queued = true;
  else if (inp.fire && canAct) { setSpell('firebolt'); castFire(); } else if (inp.heal && canAct) { setSpell('heal'); castHeal(); } else if (inp.spell && canAct) { if (G.spellId === 'heal') castHeal(); else castFire(); }
  if (AB.ON) { AB.setMods(TAL.abilityMods(G.save.hero)); if (G.cryT > 0) G.cryT -= dt; AB.tick(G.abCd || (G.abCd = AB.createCooldowns()), dt); if (inp.ab) { useAbility(inp.ab, canAct); inp.ab = null; } }
  if (inp.pot) drink('potion_hp'); if (inp.potMp) drink('potion_mp');
  if (inp.use && P.state === 'move') { const it = nearestInteract(); if (it) interact(it); }
  inp.dodge = inp.light = inp.fire = inp.heal = inp.spell = inp.pot = inp.potMp = inp.use = inp.swap = false; P.cdShot = Math.max(0, (P.cdShot || 0) - dt);
  if (inp.keys) { const k = inp.keys; if (!touch) { inp.f = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0); inp.r = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0); } else if (BF.hybrid) { const f = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0), r = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0); if (f || r || inp.kb) { inp.f = f; inp.r = r; inp.kb = !!(f || r); } } } BF.drive(inp, cam, dt);
  const [mx, mz, ml] = moveDir(); let spd = 0;
  const wantBlock = inp.block && (P.state === 'move' || P.state === 'blockhit' || P.state === 'aim' || (P.state === 'attack' && P.t > P.atk.hitAt));
  if (wantBlock && !P.blocking) { P.blocking = true; P.blockT = 0; P.state = 'move'; P.attacking = false; A.play(blockClip(), { fade: .08, force: true }); } else if (!inp.block && P.blocking) { P.blocking = false; }
  if (P.blocking) P.blockT += dt;
  switch (P.state) {
    case 'attack': { const a = P.atk; if (!a.done && P.t >= a.hitAt) { a.done = true; resolveSwing(); }
      if (S.kind === 'spear') { const u = P.t / a.hitAt; pose.thrust = u < 1 ? (u < .35 ? -u * .6 : Math.pow((u - .35) / .65, 1.6)) * (a.heavy ? 1.15 : 1) : Math.max(0, 1 - (P.t - a.hitAt) / (a.dur * .35)); } if (P.t < a.hitAt) { const t = softTarget(3.2); if (t) P.yaw += angDiff(Math.atan2(t.x - P.x, t.z - P.z), P.yaw) * Math.min(1, dt * 10); const f = a.heavy ? 2.2 : 1.6; P.vx += Math.sin(P.yaw) * f * dt * 6; P.vz += Math.cos(P.yaw) * f * dt * 6; }
      if (P.queued && P.t > a.chainAt) startAttack(false); else if (P.t > a.end) { P.state = 'move'; P.attacking = false; P.actor.cur = null; } break; }
    case 'aim': { const a = P.aim, tgt = aimTarget(); P.aimTgt = tgt; pose.aim = Math.min(1, pose.aim + dt * 5.5);
      const ap = aimPoint(tgt), dx = ap.x - P.x, dz = ap.z - P.z; P.yaw += angDiff(Math.atan2(dx, dz), P.yaw) * Math.min(1, dt * 14);
      pose.aimPitch = Math.max(-.55, Math.min(.6, Math.atan2(ap.y - 1.45, Math.hypot(dx, dz))));
      if (S.kind === 'bow' && pose.aim > .45) { if (!a.snd) { a.snd = true; sfx('draw', null, .7); } a.draw = Math.min(1, a.draw + dt * S.atkSpd / .8); pose.draw = a.draw; }
      spd = 1.9 * S.spd * ml; P.x += mx * spd * dt; P.z += mz * spd * dt; { const name = spd > .4 ? 'Walking_A' : 'Pistol_Aim_Neutral'; if (A.curName !== name) A.play(name, { fade: .15 }); }
      const ready = S.kind === 'bow' ? a.draw >= .35 : pose.aim > .8;
      if (!inp.atkDown && ready) { const d = S.kind === 'bow' ? a.draw : 1; shoot(d, tgt); P.attacking = false; pose.draw = 0; pose.nock = 0; P.cdShot = S.kind === 'bow' ? .28 / S.atkSpd : .1;
        if (S.kind === 'crossbow') { P.loaded = false; pose.loaded = 0; A.play('Pistol_Shoot', { once: true, speed: 1.4, force: true }); P.state = 'busy'; P.t = 0; P.busyFor = .32; G.reloadNext = true; }
        else { P.state = 'move'; A.cur = null; } }
      break; }
    case 'reload': { if (P.t > P.reloadFor * .6 && !P.loaded) { P.loaded = true; pose.loaded = 1; } if (P.t > P.reloadFor) { P.state = 'move'; A.cur = null; } break; }
    case 'dodge': { const d = P.dodge, k = Math.max(0, 1 - P.t / d.dur); P.iframe = P.t > .03 && P.t < d.dur * .7; const sp = 8.2 * (.35 + k) * (S.spd); P.x += d.dx * sp * dt; P.z += d.dz * sp * dt; if (P.t > d.dur) { P.state = 'move'; P.iframe = false; P.actor.cur = null; } break; }
    case 'cast': { const c = P.cast; if (!c.done && P.t >= c.at) { c.done = true; if (c.kind === 'fire') { const from = new THREE.Vector3(P.x + Math.sin(P.yaw) * .7, 1.45, P.z + Math.cos(P.yaw) * .7); const cr = S.kind === 'staff' && P.actor.rig && P.actor.rig.w.getObjectByName('crystal'); if (cr) { cr.getWorldPosition(from); from.addScaledVector(new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)), .25); } let dir; if (c.tgt && c.tgt.alive) dir = new THREE.Vector3(c.tgt.x, (c.tgt.k === 'boss' ? 2.4 : 1.2) + c.tgt.y, c.tgt.z).sub(from).normalize(); else dir = new THREE.Vector3(Math.sin(P.yaw), -Math.sin(cam.pitch - .2) * .5, Math.cos(P.yaw)).normalize();
          spawnBolt(from, dir, { speed: 19, col: 0xff7a20, col2: 0xff3a08, core: 0xfff0c0, dmg: S.fire, r: .2, big: 1.6, light: 34 }); sfx('fire'); skill('destruction', .6); }
        else { const amt = Math.min(S.hp - P.hp, S.heal); P.hp += amt; UI.num({ x: P.x, y: 2.1, z: P.z }, '+' + Math.round(amt), 'heal'); healFx(P.x, P.z, 0x8ef08a); sfx('heal'); skill('restoration', .8 + amt / S.hp * 2); vign.style.opacity = 0; } }
      if (P.t > c.dur) { P.state = 'move'; P.actor.cur = null; } break; }
    case 'hit': case 'blockhit': case 'busy': if (P.t > (P.state === 'busy' ? P.busyFor : P.state === 'hit' ? .42 : .32)) { P.state = 'move'; P.actor.cur = null; if (P.blocking) A.play(blockClip(), { force: true }); } break;
    case 'move': { if (G.reloadNext) { G.reloadNext = false; if (S.kind === 'crossbow' && !P.loaded && !P.blocking) { startReload(); break; } }
      const sprint = (inp.sprint || inp.keys.shift) && ml > .5 && P.st > 2 && !P.blocking; spd = (P.blocking ? 1.7 : sprint ? 7 : 4.6) * S.spd * ml; if (sprint) { P.st = Math.max(0, P.st - 14 * dt); P.stDelay = .5; if (Math.random() < dt * .25) skill('acrobatics', .3); }
      P.x += mx * spd * dt; P.z += mz * spd * dt;
      if (ml > .05) { const want = P.blocking ? cam.yaw : Math.atan2(mx, mz); P.yaw += angDiff(want, P.yaw) * Math.min(1, dt * 12); }
      else if (P.blocking) { const t = softTarget(6, 2); const want = t ? Math.atan2(t.x - P.x, t.z - P.z) : P.yaw; P.yaw += angDiff(want, P.yaw) * Math.min(1, dt * 8); }
      if (!P.blocking) { const name = spd > 5.5 ? 'Running_A' : spd > .4 ? (spd > 2.8 ? 'Running_A' : 'Walking_A') : 'Idle'; if (A.curName !== name || !A.cur) A.play(name, { speed: name === 'Running_A' ? Math.max(.8, spd / 5.2) : 1 }); else if (name === 'Running_A') A.cur.timeScale = Math.max(.8, spd / 5.2); }
      if (spd > .5) { G.stepT = (G.stepT || 0) + dt * spd; if (G.stepT > 1.9) { G.stepT = 0; sfx(stepSound(), null, .7); } }
      break; }
  }
  // knockback, collisions, traps
  if (P.vx || P.vz) { P.x += P.vx * dt; P.z += P.vz * dt; const f = Math.exp(-dt * 8); P.vx *= f; P.vz *= f; }
  if (G.realm === 'world' && G.vale) [P.x, P.z] = G.vale.collide(P.x, P.z, .4, prevX, prevZ);
  else if (G.W && G.W.grid) [P.x, P.z] = MAP.collide(G.W.grid, P.x, P.z, .4, G.W.block);
  for (const e of G.enemies) { if (!e.alive) continue; const dx = P.x - e.x, dz = P.z - e.z, d = Math.hypot(dx, dz), m = .4 + e.r; if (d < m && d > .001) { const push = (m - d); P.x += dx / d * push * .7; P.z += dz / d * push * .7; e.x -= dx / d * push * .3; e.z -= dz / d * push * .3; } }
  if (G.realm !== 'world' && G.W && G.W.grid) { const [tx, tz] = MAP.tileOf(P.x, P.z); for (const tr of MAP.TRAPS) { if (tz === tr.z && tx >= tr.x0 && tx <= tr.x1) { if (MAP.trapUp(tr, G.t) && !P.iframe && !(P.trapCd > 0)) { P.trapCd = .7; playerHit(16, { x: P.x - Math.sin(P.yaw), z: P.z - Math.cos(P.yaw) }, 1.4, 'ground'); sfx('spikes'); } if (MAP.trapRise(tr, G.t) && !G.trapWarn) { G.trapWarn = .3; sfx('spikes', null, .3); } } } }
  P.trapCd = (P.trapCd || 0) - dt; G.trapWarn = Math.max(0, (G.trapWarn || 0) - dt) || 0;
  P.y = G.realm === 'world' && G.vale ? G.vale.heightAt(P.x, P.z) : 0;
  A.root.position.set(P.x, P.y, P.z); A.root.rotation.y = P.yaw;
}
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
// creation camera: pick the direction around the spawn with the most open floor so the full-body preview isn't clipped
function clearRun(x0, z0, yaw, max) { const fx = Math.sin(yaw), fz = Math.cos(yaw); for (let d = .5; d <= max; d += .25) { const [tx, tz] = MAP.tileOf(x0 - fx * d, z0 - fz * d); if (!MAP.inside(tx, tz) || !MAP.passable(G.W.grid, tx, tz)) return d; } return max; }
function createYaw(p) { let best = MAP.SPAWN.face + Math.PI, bd = 0; for (let k = 0; k < 8; k++) { const y = MAP.SPAWN.face + Math.PI + k * Math.PI / 4, d = clearRun(p.x, p.z, y, 6.5) - (k ? .3 : 0); if (d > bd) { bd = d; best = y; } } return best; }
function updateCamera(dt) {
  const P = G.player, portrait = innerWidth < innerHeight, pivot = V2.set(P.x, (P.y || 0) + 1.6, P.z);
  let yaw = cam.yaw, pitch = cam.pitch + (portrait && G.mode !== 'create' ? .06 : 0), dist = cam.dist * (portrait ? 1.28 : 1); G.aimZ = (G.aimZ || 0) + ((P.state === 'aim' ? 1 : 0) - (G.aimZ || 0)) * Math.min(1, dt * 6); dist *= 1 - .38 * G.aimZ;
  if (G.revealT > 0 && G.realm === 'world') { G.revealT -= dt; const k = 1 - Math.max(0, G.revealT) / 5.5, e = 1 - (1 - k) * (1 - k); dist = (9.2 + (5.4 - 9.2) * e) * (portrait ? 1.1 : 1); pitch = .03 + (.18 - .03) * e; yaw = cam.yaw + (P.yaw - cam.yaw) * e; pivot.y += (1 - e) * 1.6; }
  if (G.mode === 'create') { const f = innerWidth > innerHeight; if (G.createYaw == null) { G.createYaw = createYaw(pivot); P.yaw = G.createYaw + Math.PI + .35; } yaw = G.createYaw + (f ? .35 : .1); pitch = .1; dist = f ? 3.4 : 4.4; pivot.y = f ? 1.2 : 1.35; }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const shoulder = G.mode === 'create' ? 0 : .45 + .25 * (G.aimZ || 0); const sx = -fz * shoulder * -1, sz = fx * shoulder * -1;
  const want = new THREE.Vector3(pivot.x - fx * dist * cp - sx, pivot.y + dist * sp + .2, pivot.z - fz * dist * cp - sz);
  // pull in front of walls / under ceilings (ruin only)
  let ok = 1; if (G.realm !== 'world' && G.W && G.W.grid) { const steps = 14; for (let i = 1; i <= steps; i++) { const t = i / steps, x = pivot.x + (want.x - pivot.x) * t, y = pivot.y + (want.y - pivot.y) * t, z = pivot.z + (want.z - pivot.z) * t, [tx, tz] = MAP.tileOf(x, z); const room = MAP.inside(tx, tz) && G.W.grid.floor[tz * MAP.W + tx]; const ceil = room ? G.W.grid.ceil[tz * MAP.W + tx] : 0; const near = [[.35, 0], [-.35, 0], [0, .35], [0, -.35]].some(([ox, oz]) => { const [ax, az] = MAP.tileOf(x + ox, z + oz); return !MAP.passable(G.W.grid, ax, az); }); if (!room || y > ceil - .3 || near) { ok = (i - 1) / steps; break; } } }
  ok = Math.max(.12, ok); const tgt = pivot.clone().lerp(want, ok); if (!G.camInit) { camPos.copy(tgt); G.camInit = true; } camPos.lerp(tgt, Math.min(1, dt * (ok < .99 ? 18 : 10)));
  camera.position.copy(camPos); if (G.shake > 0) { camera.position.x += (Math.random() - .5) * G.shake; camera.position.y += (Math.random() - .5) * G.shake; G.shake = Math.max(0, G.shake - dt * 1.4); }
  camLook.set(pivot.x + fx * 2 - sx * .3, pivot.y + (G.mode === 'create' ? 0 : .1) - Math.sin(pitch) * .6, pivot.z + fz * 2 - sz * .3); if (G.mode === 'create') { const off = innerWidth > innerHeight ? 1 : 0; camLook.set(P.x - fz * off, innerWidth > innerHeight ? 1.05 : -.15, P.z + fx * off); }
  if (G.dialog && G.realm === 'world') { const L = G.dialog.L, tx = L ? L.x : P.x + Math.sin(P.yaw) * 3, tz = L ? L.z : P.z + Math.cos(P.yaw) * 3, ty = (L ? G.vale.heightAt(L.x, L.z) : (P.y || 0)) + (L ? 1.55 : .9), dx = P.x - tx, dz = P.z - tz, dd = Math.hypot(dx, dz) || 1, ux = dx / dd, uz = dz / dd, back = portrait ? 1.9 : 1.4;
    const want2 = new THREE.Vector3(P.x + ux * back - uz * .62, (P.y || 0) + 1.78, P.z + uz * back + ux * .62); if (!G.dlgCam) G.dlgCam = camPos.clone(); G.dlgCam.lerp(want2, Math.min(1, dt * 3.5)); camera.position.copy(G.dlgCam); camLook.set(tx - ux * .1, ty + (portrait ? -.18 : 0), tz); }
  camera.lookAt(camLook); fill.position.set(camPos.x * .4 + P.x * .6, 2.8, camPos.z * .4 + P.z * .6);
  if (portrait && G.mode !== 'create' && !(G.paleHart && G.paleHart.resting && G.paleHart.resting())) { const pull = G.revealT > 0 ? Math.min(1, (5.5 - G.revealT) / 3.5) : 1; camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .16 * pull, innerWidth, innerHeight); } else camera.clearViewOffset();
  if (G.paleHart && G.paleHart.frameSleep) { G.paleHart.frameSleep(camera, camLook, dt); camera.lookAt(camLook); }
}
function updateBolts(dt) {
  const P = G.player;
  for (let i = G.bolts.length - 1; i >= 0; i--) { const b = G.bolts[i]; b.t += dt; const o = b.o, p = b.grp.position;
    if (o.home && P.alive) { const to = V.set(P.x, 1.2, P.z).sub(p).normalize(), cur = b.v.clone().normalize(), ang = Math.min(1, o.home * dt); cur.lerp(to, ang).normalize(); b.v.copy(cur.multiplyScalar(o.speed)); }
    p.addScaledVector(b.v, dt); b.L.position.copy(p); b.grp.children[1].material.opacity = .7 + Math.random() * .3;
    b.trail += dt; if (b.trail > .03) { b.trail = 0; const s = glow(o.col2 || o.col, .7, .6); s.position.copy(p); scene.add(s); G.fx.push({ m: s, v: new THREE.Vector3(0, .4, 0), t: 0, life: .35, g: 0, spr: 1 }); }
    let hit = false;
    if (G.realm === 'world' && G.vale) { if (p.y < G.vale.heightAt(p.x, p.z) + .05 || b.t > 3) hit = true; }
    else { const [tx, tz] = MAP.tileOf(p.x, p.z); const ceil = MAP.inside(tx, tz) ? G.W.grid.ceil[tz * MAP.W + tx] : 0;
    if (!MAP.passable(G.W.grid, tx, tz, G.W.block) || p.y < .05 || p.y > ceil || b.t > 3) hit = true; }
    if (!hit && !o.enemy) for (const e of G.enemies) { if (!e.alive) continue; const h = (e.k === 'boss' ? 2.6 : 1.3) + e.y; if (Math.hypot(e.x - p.x, e.z - p.z) < e.r + .45 && Math.abs(p.y - h) < (e.k === 'boss' ? 2 : 1.1)) { hit = true; break; } }
    if (!hit && o.enemy && P.alive && Math.hypot(P.x - p.x, P.z - p.z) < .65 && p.y < 2.2) { hit = true; if (P.iframe) { UI.num({ x: P.x, y: 2, z: P.z }, 'Dodged', 'blk'); skill('acrobatics', 1.2); } else playerHit(o.dmg, o.src || { x: p.x - b.v.x, z: p.z - b.v.z }, .7, 'bolt'); }
    if (hit) { explode(b, p.x, p.y, p.z); if (!o.enemy) { let any = 0; for (const e of G.enemies) { if (!e.alive) continue; const d = Math.hypot(e.x - p.x, e.z - p.z) - e.r; if (d > 2.4) continue; const amt = o.dmg * (d < .6 ? 1 : .55) * (.9 + Math.random() * .2); const r = e.takeHit({ amt, kind: 'fire', from: { x: p.x - b.v.x * .05, z: p.z - b.v.z * .05 }, kb: d < .6 ? 1.3 : .7 }); if (r) { any++; UI.num({ x: e.x, y: (e.k === 'boss' ? 3.4 : 1.9) + e.y, z: e.z }, Math.round(r.amt), 'fire'); } } if (any) { UI.hitMarker(false); skill('destruction', .5 + any * .4); G.hitstop = .05; } }
      scene.remove(b.grp); b.grp.children.forEach(c => { c.geometry && c.geometry.dispose(); c.material.dispose(); }); b.L.intensity = 0; b.L.userData.busy = false; G.bolts.splice(i, 1); } }
  for (let i = G.rings.length - 1; i >= 0; i--) { const r = G.rings[i]; r.t += dt; const k = Math.min(1, r.t / r.at); r.m.material.opacity = .25 + .5 * k * (.6 + .4 * Math.sin(r.t * 30)); r.m.scale.setScalar(.4 + .6 * k);
    if (!r.done && r.t >= r.at) { r.done = true; for (let j = 0; j < 10; j++) { const s = glow(0xff4010, 1.4, .9); const a = j / 10 * 6.28; s.position.set(r.x + Math.cos(a) * 1.6, .4, r.z + Math.sin(a) * 1.6); scene.add(s); G.fx.push({ m: s, v: new THREE.Vector3(0, 4, 0), t: 0, life: .6, g: 0, spr: 1, grow: 2 }); } spark(r.x, .4, r.z, 0xff5020, 24); sfx('boom', r); G.shake = Math.max(G.shake, .25);
      if (P.alive && Math.hypot(P.x - r.x, P.z - r.z) < 2.7) { if (P.iframe) { UI.num({ x: P.x, y: 2, z: P.z }, 'Dodged', 'blk'); skill('acrobatics', 1.5); } else playerHit(r.e.st.dmg * 1.15, { x: r.x, z: r.z }, 1.3, 'ground'); } }
    if (r.t > r.at + .4) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); G.rings.splice(i, 1); } }
  updateLoot(dt);
  for (let i = G.fx.length - 1; i >= 0; i--) { const f = G.fx[i]; f.t += dt; f.v.y -= (f.g || 0) * dt; f.m.position.addScaledVector(f.v, dt); const k = 1 - f.t / f.life; f.m.material.opacity = Math.max(0, k) * (f.spr ? .8 : 1); if (f.grow) f.m.scale.multiplyScalar(1 + f.grow * dt); if (f.t > f.life) { scene.remove(f.m); if (f.m.geometry !== sparkGeo && !f.spr) f.m.geometry.dispose(); f.m.material.dispose(); G.fx.splice(i, 1); } }
}
let flowKey = '', flowT = 0, $ret = null, $wpn = null, wpnKey = '';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function updateEnemies(dt) {
  const P = G.player;
  if (G.realm !== 'world' && G.W && G.W.grid) { const [tx, tz] = MAP.tileOf(P.x, P.z), k = tx + ',' + tz; flowT -= dt; if (k !== flowKey || flowT < 0) { flowKey = k; flowT = .5; G.flow = MAP.flowField(G.W.grid, tx, tz, G.W.block, 60); } const arena = G.W.arena; G.inArena = !!(arena && Math.hypot(P.x - arena.x, P.z - arena.z) < arena.r - 2.2); } else G.inArena = false;
  for (let i = G.enemies.length - 1; i >= 0; i--) { const e = G.enemies[i]; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d > (G.realm === 'world' ? 64 : 42) && !e.aggro && e.state !== 'leash') { e.a.root.visible = false; continue; } /* a leashing Dawnmere 2 foe keeps walking home */ e.a.root.visible = true; e.update(dt);
    if (G.realm !== 'world' && e.alive && e.k !== 'boss' && e.k !== 'wraith') { const [ex, ez] = MAP.tileOf(e.x, e.z); for (const tr of MAP.TRAPS) if (ez === tr.z && ex >= tr.x0 && ex <= tr.x1 && MAP.trapUp(tr, G.t) && !(e.trapCd > 0)) { e.trapCd = .8; const r = e.takeHit({ amt: 14, kind: 'heavy', from: { x: e.x, z: e.z + 1 }, kb: .5 }); if (r) UI.num({ x: e.x, y: 1.9, z: e.z }, Math.round(r.amt), 'me'); } e.trapCd = (e.trapCd || 0) - dt; }
    if (e.gone) { e.dispose(); G.enemies.splice(i, 1); } }
  for (let i = 0; i < G.enemies.length; i++) for (let j = i + 1; j < G.enemies.length; j++) { const a = G.enemies[i], b = G.enemies[j]; if (!a.alive || !b.alive) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), m = a.r + b.r; if (d < m && d > .001) { const p = (m - d) / 2; a.x += dx / d * p; a.z += dz / d * p; b.x -= dx / d * p; b.z -= dz / d * p; } }
}
function updateHud(dt) {
  const P = G.player, S = G.stats, H = G.save.hero; if (!H) return;
  UI.vitals({ hp: P.hp, hpM: S.hp, mp: P.mp, mpM: S.mp, st: P.st, stM: S.st, xp: H.xp, xpM: R.xpFor(H.lvl), name: H.name, lvl: R.shownLevel(H) + (H.pending ? ' ▲' : '') });
  const heading = Math.atan2(Math.sin(cam.yaw), -Math.cos(cam.yaw)), marks = []; const o = G.objective(); if (o) marks.push({ b: Math.atan2(o.x - P.x, -(o.z - P.z)), cls: 'mk' });
  for (const e of G.enemies) if (e.alive && e.aggro && Math.hypot(e.x - P.x, e.z - P.z) < 22) marks.push({ b: Math.atan2(e.x - P.x, -(e.z - P.z)), cls: 'en' });
  if (G.realm !== 'world' && (R.questState(G.save, 'lumen') === 'ready' || R.questState(G.save, 'tithe') === 'ready')) marks.push({ b: Math.atan2(wx(MAP.EXIT.x) - P.x, -(wx(MAP.EXIT.z) - P.z)), cls: 'mk q2' });
  if (G.realm === 'world') { for (const p2 of DW.POIS) { if (p2.id === 'inn' || p2.id === 'mirror') continue; if (p2.id !== 'mouth' && !G.save.world.discovered[p2.id]) continue; marks.push({ b: Math.atan2(p2.x - P.x, -(p2.z - P.z)), cls: 'mk ' + (p2.mark || '') }); } }
  if (G.realm === 'world' && G.questMarks) for (const m of G.questMarks()) marks.push({ b: Math.atan2(m.x - P.x, -(m.z - P.z)), cls: 'mk qst' });
  UI.compass(heading, marks);
  if (G.realm === 'world') {
    const found = DW.discoverPoi(P.x, P.z, G.save.world.discovered);
    for (const id of found) { G.save.world.discovered[id] = true; const p2 = DW.POIS.find(p => p.id === id); UI.banner(p2.n, 'Dawnmere Vale · discovered'); persist(); }
    const near = DW.POIS.filter(p => p.id !== 'inn' && Math.hypot(P.x - p.x, P.z - p.z) < 90).sort((a, b) => Math.hypot(P.x - a.x, P.z - a.z) - Math.hypot(P.x - b.x, P.z - b.z))[0];
    UI.region(G.deep && G.deep.inside ? G.deep.region() : near && G.save.world.discovered[near.id] ? near.n : 'Dawnmere Vale');
    for (const p2 of DW.POIS) if (Deeds.LANDMARKS.includes(p2.id) && Math.hypot(P.x - p2.x, P.z - p2.z) <= p2.discover && Deeds.visit(G.save, p2.id)) persist();   // Ledger of Deeds: landmarks visited today / this week
  } else {
    const room = G.W && G.W.grid ? MAP.roomAt(G.W.grid, P.x, P.z) : null; UI.region(room && room.n ? room.n : '');
    if (room && room.n && !G.save.ruin.seen[room.id]) { G.save.ruin.seen[room.id] = true; if (room.id !== 'entry') UI.banner(room.n, 'Vael Ithren'); persist(); }
  }
  // target bar: boss when awake, otherwise the enemy under the crosshair / last hit
  const wb = G.worldBoss && G.worldBoss.alive && G.worldBoss.aggro ? G.worldBoss : null;   // Dawnmere 2 world boss gets the big bar too
  let tg = G.boss && G.boss.alive ? G.boss : wb || softTarget(14, .35, true); if (tg && tg.alive && (tg.aggro || tg === G.boss)) UI.target({ name: tg.st.n + (tg.st.lvl ? ' · Lv ' + tg.st.lvl : ''), f: tg.hp / tg.max, boss: tg === G.boss || tg === wb }); else UI.target(null);
  if (AB.ON && G.abCd) { if (!G.abHud) G.abHud = AB.mountHotbar(document, id => { inp.ab = id; }); G.abHud && G.abHud.update(G.abCd); }
  UI.cooldowns(P.cdFire / R.SPELLS.firebolt.cd, P.cdHeal / R.SPELLS.heal.cd, R.countItem(H, 'potion_hp'), R.countItem(H, 'potion_mp'), G.spellId === 'heal' ? P.cdHeal / R.SPELLS.heal.cd : P.cdFire / R.SPELLS.firebolt.cd);
  const it = P.alive && !G.modal ? nearestInteract() : null; UI.prompt(it); G.curInteract = it;
  // weapon chip + ranged reticle (locks onto the auto-aim target)
  const ret = $ret || ($ret = document.getElementById('ret')), wp = $wpn || ($wpn = document.getElementById('wpn')), W = R.equipped(H, 'weapon'), ranged = S.ranged;
  const wk = (W ? W.n : '') + '|' + (S.ammo ? R.countItem(H, S.ammo) : '') + '|' + (H.eq.alt ? 1 : 0); if (wk !== wpnKey) { wpnKey = wk; wp.innerHTML = W ? `<b>${esc(W.n)}</b>${S.ammo ? ` <span>· ${R.countItem(H, S.ammo)} ${R.ITEMS[S.ammo].n.split(' ').pop().toLowerCase()}</span>` : ''}${H.eq.alt ? `<br><span>⇄ ${esc(R.equipped(H, 'alt').n)}</span>` : ''}` : ''; }
  const aiming = P.state === 'aim', show = ranged && P.alive && !G.modal && (aiming || !touch);
  document.getElementById('xh').style.opacity = touch || ranged ? 0 : 1;
  if (show) { const t = aiming ? P.aimTgt : aimTarget(); let x = innerWidth / 2, y = innerHeight / 2; if (t) { const q = project(t.x, (t.k === 'boss' ? 2.3 : 1.25) + t.y, t.z); if (q) { x = q.x; y = q.y; } }
    const k = aiming && S.kind === 'bow' ? 1.25 - .55 * (P.aim ? P.aim.draw : 0) : 1; ret.style.transform = `translate(${(x - innerWidth / 2).toFixed(1)}px,${(y - innerHeight / 2).toFixed(1)}px) scale(${k.toFixed(3)})`; ret.className = 'on' + (t ? ' lock' : ''); }
  else if (ret.className) ret.className = '';
  if (G.tut) Tut.tick(G, dt, inp);
  if (G.realm !== 'world') explore(P);
  if (P.hp / S.hp < .3 && P.alive) vign.style.opacity = .35 + .15 * Math.sin(G.t * 4); else if (+vign.style.opacity > 0 && vign.style.transition !== 'none') vign.style.opacity = 0;
}
function explore(P) { const [tx, tz] = MAP.tileOf(P.x, P.z); for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const x = tx + dx, z = tz + dz; if (MAP.inside(x, z)) G.explored.add(z * MAP.W + x); } }

// ------------------------------------------------------------------ loop
let last = performance.now(), raf = 0, saveT = 0;
function loop() {
  if (!G.running) return; raf = requestAnimationFrame(loop);
  const now = performance.now(); let dt = Math.min(.05, (now - last) / 1000); last = now; G.t += dt;
  const paused = !!G.modal && G.modal !== 'create';
  let gdt = paused ? 0 : dt; if (G.hitstop > 0) { G.hitstop -= dt; gdt *= .08; }
  if (G.mode === 'create') { const P = G.player; if (P.actor) { P.actor.update(dt); P.yaw += dt * .25; P.actor.root.rotation.y = P.yaw; } }
  else if (G.mode === 'play' && G.save.hero) { updatePlayer(gdt); updateEnemies(gdt); updateBolts(gdt); updateShots(gdt); if (G.worldNpcs) for (const a of G.worldNpcs) a.update(dt); if (G.realm === 'world' && G.ithren) G.ithren.tick(dt, G); if (!paused) { updateHud(dt); if (!G.modal && G.lvlPending && G.save.hero.pending) maybeLevelUp(false); } saveT += dt; if (saveT > 20) { saveT = 0; persist(); } }
  if (G.realm !== 'world' && G.W && G.W.grid) updateWorld(G.W, G.t, gdt || dt * .2, G.player || { x: 0, z: 0 }, camera);
  if (G.vale && G.player) { const VA = G.deep && G.deep.inside ? G.deep.anchor : G.player; /* Thornback Deep: the vale keeps streaming round its door */ G.vale.update(paused ? 0 : gdt || dt, VA.x, VA.z); updateAtmosphere(paused ? 0 : dt); if (G.paleHart) G.paleHart.tick(dt); if (G.deep) G.deep.tick(paused ? 0 : dt); }
  else if (G.scape && G.player) { if (G.music) { G.music.stop(); G.scape.music = true; } G.scape.update({ realm: 'ruin', dt, combat: inCombat(), muted: G.muted }); }
  if (G.player) updateCamera(dt);
  UI.updateNums(dt, project);
  if (composer) composer.render(); else renderer.render(scene, camera);
  BF.frame(dt);
  if (TEST) { window.__valeMusic = G.music; G.info = renderer.info.render; G.mem = renderer.info.memory; }
}
// ------------------------------------------------------------------ teardown (GPU, listeners, audio)
let torn = false;
function teardown() {
  if (torn) return; torn = true; G.running = false; cancelAnimationFrame(raf);
  try { IthrenNet.disconnect(); } catch (e) { }
  try { if (G.paleHart) G.paleHart.dispose(); if (G.scape) G.scape.dispose(); if (G.music) G.music.dispose(); if (G.weather) G.weather.dispose(); } catch (e) { }
  for (const [el, ev, fn, o] of G.listeners) el.removeEventListener(ev, fn, o); G.listeners = [];
  for (const e of G.enemies) e.dispose(); G.enemies = []; if (G.player && G.player.actor) { scene.remove(G.player.actor.root); G.player.actor.dispose(); }
  for (const b of G.bolts) scene.remove(b.grp); for (const s of G.shots) scene.remove(s.o); G.shots = []; if (G.arsenal) G.arsenal.dispose(); if (iconRig) iconRig.rt.dispose(); for (const f of G.fx) { scene.remove(f.m); f.m.material.dispose(); }
  if (G.worldNpcs) { for (const a of G.worldNpcs) { scene.remove(a.root); a.dispose && a.dispose(); } G.worldNpcs = []; }
  if (G.deep) { try { G.deep.dispose(); } catch (e) { } G.deep = null; }
  if (G.mm) { try { G.mm.dispose(); } catch (e) { } G.mm = null; }
  if (G.wild) { G.wild.dispose(); G.wild = null; } G.spawnState = {}; G.cacheFx = []; if (G.foeFx) { G.foeFx.dispose(); G.foeFx = null; } if (G.foeLearn) { G.foeLearn.dispose(); G.foeLearn = null; } if (G.vale) { G.vale.dispose(); G.vale = null; }
  if (G.W && G.W.root) disposeWorld(G.W, scene); disposeFolk(); disposeCritters(); for (const g of G.extra || []) g.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.dispose(); } });
  for (const b of G.baked || []) b.geo.dispose(); sparkGeo.dispose(); disposeShared();
  texCache.forEach(p => p.then(t => t.dispose())); if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); bloom.dispose && bloom.dispose(); }
  renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { } SFX.closeAudio();
}
on(window, 'pagehide', () => { try { persist(); } catch (e) { } teardown(); });
attachCloud(persist);   // after the line above: its pagehide runs first, then the cloud push (sendBeacon)
// restored from the back/forward cache after teardown (teardown removes G.listeners, so this one is added directly): reload cleanly
window.addEventListener('pageshow', e => { if (e.persisted && torn) location.reload(); });
G.teardown = teardown;
if (TEST) Object.assign(G, { MM, R, MAP, UI, inp, cam, gainXp, interact, startAttack, castFire, castHeal, startDodge, maybeLevelUp, spawnEnemies, nearestInteract, persist, store, THREE, shoot, aimTarget, startAim, enterVale, Tut, Vale, DW, IthrenNet, Life, TAL, AB, DEEP, respawn, die });
boot().catch(e => { console.error(e); UI.loading(1, 'Could not load the ruin: ' + (e && e.message || e)); });

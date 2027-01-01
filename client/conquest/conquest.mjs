// Ground Conquest runtime (page client/conquest/): one planet-surface battlefield for a war sector, Battlefront II
// (Xbox) Conquest style. Rules in conquest-core.mjs; territory result through /api/space/gof (war-battle-end).
// Kill switch ?conquest=0 (the page shows a notice and a link home; the space prompt is hidden too).
// URL: ?sector=<war sector>&token=<server battle token>&me=<faction>&foe=<power>&defend=0|1&bonus=<tickets>
//      practice (no token) = same battle, nothing reported. Test hook ?conquesttest=1 → window.__conquest.
// Budget (iPhone 13 profile, low tier): terrain 1, rocks 1, post rings 1, flags 1, soldier bodies 1, legs 1, one draw per
// gun model in use (≤ 6), tracers 1, up to three instanced infantry meshes and one local animated avatar; ≤ 12 soldiers on phones (cap 20 desktop); DPR capped at 1.5 (1 low).
// Co-op: same-faction players in the same sector share a room on the space presence socket (zone gc:<sector>:<faction>);
// the lowest presence id hosts the AI and posts and relays a snapshot at 4 Hz; guests send their hits on AI to the host.
import * as THREE from 'three';
import { roverPilotEnabled, createRoverPilot } from './rover-pilot.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './conquest-core.mjs';
import * as G from './gunplay-core.mjs';
import { dressTerrain, shadeRocks, surfaceHorizon, surfaceLighting } from './surface-art.mjs';
import * as L from './loadout-core.mjs';
import { allowsCloakLab, contestingPost, createCloak, mountCloak } from './cloak-device.mjs';
import { createCommander } from './commander.mjs';
import { buildPlayerWalker, poseWalker, setWalkerModel } from '../js/walker.js';
import { getPlayerModel } from '../js/player-model-choice.mjs';
import { hydrateWardrobe } from '../js/wardrobe-state.mjs';
import { loadConquestInfantry, conquestInfantryRoster, conquestInfantrySkin, crowdGrow } from './infantry-model.mjs';
import { SOLDIERS as SOLDIERS_ON, loadSoldierKit, createSoldierPool, makeSoldier, setSoldierClass, teamMaterial, driveSoldier, coverCrouch, CROUCH_H, CLASSES as SOLDIER_CLASSES, classOf, toneOf } from './soldier-kit.mjs';
import { loadNearTroops } from './troops-near.mjs';
import { enableOrbitReturn } from './orbit-result.mjs';
import { mountOutpostPanel } from './outpost-panel.mjs';
import { mountConquestLandmarks } from './landmarks.mjs';
import { battlefield, battlefieldStyle } from './battlefields.mjs';
import * as I from './incursion-core.mjs';
import { createWeaponFx, fxOf } from './weapon-fx.mjs';
import { buildMapDress, dressFog, gridSampler } from './map-dress.mjs';
import { DRESS } from './incursion-maps.mjs';
import { actionMotion, blendVisual, poseHeldProp, stepRecharge } from './weapon-motion.mjs';
import { createPlayerWeaponGrip } from './weapon-grip.mjs';
import * as H from './combat-core.mjs';
import { mountHalo } from './halo-player.mjs';
import { createCinematics } from './cinematics.mjs';
import { createShieldLook } from './shield-look.mjs';
import * as BFC from './battlefront-core.mjs';
import { bfMap } from './battlefront-maps.mjs';
import { buildFrontArt } from './battlefront-art.mjs';
import { mountFrontHud } from './battlefront-hud.mjs';
import { createFrontCommander } from './front-commander.mjs';
import { capitalOf } from '../space/capital-core.mjs';
import { playCutscene, orbit as csOrbit } from '../js/cutscene.mjs';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const OFF = Q.get('conquest') === '0';
const roverLab = roverPilotEnabled(Q);
const POWER = { league: { name: 'Burn League', short: 'LEAGUE', css: '#ffb35c' }, corsairs: { name: 'Rust Corsairs', short: 'CORSAIRS', css: '#ff6a5a' },
  covenant: { name: 'Ember Covenant', short: 'COVENANT', css: '#c9f27a' }, vorr: { name: 'The Vorr', short: 'VORR', css: '#8dff5a' }, lattice: { name: 'The Lattice', short: 'LATTICE', css: '#5ad1ff' } };
const SECTORS = { 'burn-drift': ['Iron Drift', 'burn'], 'burn-belt': ['Asteroid Belt', 'burn'], 'burn-moon': ['Moon Reach', 'burn'], 'ash-field': ['Ore Field', 'ashfall'],
  'ash-gate': ['Veil Gate border', 'ashfall'], 'cri-gate': ['Ashfall Gate border', 'crimson'], 'cri-shoals': ['Veil Shoals', 'crimson'] };
const SAVE_KEY = 'bc.conquest.v1';   // device-local preferences only; no credits or progress with value
// prefs also keep per-class loadouts (attachments + upgrade-tree picks) and weapon XP: in-game progression only
const cameraMode = v => v === 'first' ? 'first' : 'third';
const objOr = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
const loadPrefs = () => { try { const j = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'), c = K.OLD_CLASS[j.cls] || j.cls; return { cls: K.CLASSES[c] ? c : 'trooper', autoFire: j.autoFire !== false, autoMelee: j.autoMelee !== false, perspective: cameraMode(j.perspective), loadouts: objOr(j.loadouts), xp: objOr(j.xp) }; } catch { return { cls: 'trooper', autoFire: true, autoMelee: true, perspective: 'third', loadouts: {}, xp: {} }; } };
const savePrefs = p => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ cls: p.cls, autoFire: p.autoFire, autoMelee: p.autoMelee, perspective: p.perspective, loadouts: p.loadouts, xp: p.xp })); } catch {} };

const sector = Object.hasOwn(SECTORS, Q.get('sector')) ? Q.get('sector') : 'burn-drift';
const field = battlefield(sector) || { name: SECTORS[sector][0], terrain: '', style: 'relay' }, style = battlefieldStyle(field.style);
const postName = id => id + ' · ' + (BFMAP ? BFMAP.posts.find(p => p.id === id)?.name : style.posts[id]);
const me = POWER[Q.get('me')] && ['league', 'corsairs', 'covenant'].includes(Q.get('me')) ? Q.get('me') : 'league';
const foe = POWER[Q.get('foe')] && Q.get('foe') !== me ? Q.get('foe') : 'vorr';
let token = /^[a-z0-9]{6,24}$/.test(Q.get('token') || '') ? Q.get('token') : null;
const peacefulVisit = !token && /^[a-f0-9]{24}$/.test(Q.get('visit')||'') ? Q.get('visit') : null;
const gearLab = !token && Q.get('loadout') === 'lab' && Q.get('coop') === '0' && Q.get('practice') === '0';
// Incursions (incursion-core.mjs): "<Area> <Terrain> Incursion" names, terrain layout, squad swap, battle rating, crits.
// ?incursion=0 = the old Ground Conquest; the server's INCURSIONS=0 reaches here as ?incursion=0 from the space prompt and
// as war.incursion === false (loadMeta turns the rules off). ?terrain=<ridge|dunes|marsh|canyon|crater|flats> forces one.
let INC = Q.get('incursion') !== '0' && !peacefulVisit && !gearLab && !roverLab;
// Battlefront assaults (battlefront-core/-maps/-art/-hud.mjs): ?bf=1 (set by the space launchers) = the linked Galactic Assault
// campaign on its own large maps: the ground assault (&phase=ground) and the flagship invasion (&phase=invasion), chained by
// &stage / &link / &camp. ?battlefront=0 (and the server's BATTLEFRONT=0 → war.battlefront === false) = the Incursion as before.
const BF = BFC.bfWanted(Q) && !peacefulVisit && !gearLab && !roverLab && !OFF;
const CAMP = BF ? BFC.parseCampaign(Q) : null, BFK = CAMP?.phase || null;
const shipName = () => capitalOf(foe)?.name || 'enemy flagship';
const terrain = INC && !BF ? I.terrainFor(sector, I.dayOf(), Q.get('terrain')) : null;
const incName = BF ? (BFK === 'invasion' ? `Boarding the ${shipName()}` : `${I.AREAS[sector] || 'Frontier'} Front Assault`) : INC ? I.incursionName(sector, terrain) : null;
const battleMode = BF ? (BFK === 'invasion' ? 'Galactic Assault · ship invasion' : 'Galactic Assault · ground') : peacefulVisit ? 'Surface outpost' : gearLab ? 'Loadout Lab' : token ? (Q.get('defend') === '1' ? (INC ? 'Incursion defense' : 'Territory defense') : (INC ? 'Faction incursion' : 'Faction conquest')) : (INC ? 'Practice incursion' : 'Ground practice');
const siteName = () => (INC || BF) && incName ? incName : field.name;
document.title = siteName() + ' · ' + battleMode + ' | Far Wake';
const warBattle = !!token;   // started from a contested sector in space (faction locked); else a practice battle (side picked here)
let renown = 0, practiceAsked = false;   // server-recorded renown (class unlocks); read from /api/space/gof/war
const defend = Q.get('defend') === '1', bonus = Math.max(0, Math.min(30, +Q.get('bonus') || 0));
const TEST = Q.get('conquesttest') === '1' || Q.get('debug') === '1';
const HALO_ON = Q.get('halo') !== '0';   // Halo-style combat (combat-core + halo-player); ?halo=0 = the plain Battlefront rules
let HALO = null;
const cloak = allowsCloakLab(Q) ? createCloak() : null;
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const lowTier = touch || (navigator.hardwareConcurrency || 4) <= 4 || Q.get('tier') === 'low';
document.body.classList.toggle('touch', touch);
document.body.classList.toggle('cq-rover-lab', roverLab);

if (OFF) { $('cqLoading').innerHTML = 'Ground battles are switched off. <a href="../" style="color:#ffd79a;margin-left:8px">Return to BURN City</a>'; throw new Error('conquest off'); }

// ---------- renderer / scene
const canvas = $('cqView');
// Incursion soldiers (soldier-kit.mjs; ?soldiers=classic = the old citizen models): phones keep DPR 1 but get MSAA (cheap on tile-based
// phone GPUs), so thin limbs and rifles at range stop breaking into crawling pixels.
const SOLDIERS = SOLDIERS_ON && !peacefulVisit;
const R = new THREE.WebGLRenderer({ canvas, antialias: !lowTier || (SOLDIERS && touch), powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio || 1, lowTier ? 1 : 1.5)); R.setSize(innerWidth, innerHeight, false);
R.outputColorSpace = THREE.SRGBColorSpace;
const S = new THREE.Scene(), surf0 = K.SURFACE[SECTORS[sector][1]];
// terrain tint: the sector's ground shifted a third of the way toward the terrain's colour (marsh greener, dunes sandier)
const surf = terrain ? { ...surf0, ground: new THREE.Color(surf0.ground).lerp(new THREE.Color(I.TERRAIN[terrain].tint), .35).getHex() } : surf0;
// Incursion map dressing (incursion-maps.mjs layout + map-dress.mjs art): landmarks, lanes, ruins, trenches, wire, craters,
// battle smoke and per-terrain haze. ?mapdress=0 = the plain terrain layouts from #1169 (no props, no craters, old fog).
const MAPDRESS = Q.get('mapdress') !== '0';
const BFMAP = BF ? bfMap(BFK, sector, foe) : null, INV = BFK === 'invasion';
const DH = BFMAP ? (INV ? { color: 0x0c121c, near: 24, far: 150 } : dressFog(surf.fog, BFMAP.dress.haze)) : terrain && MAPDRESS ? dressFog(surf.fog, DRESS[terrain]?.haze) : null, fogHex = DH?.color ?? surf.fog;
S.background = new THREE.Color(INV ? 0x04060c : surf.sky); S.fog = new THREE.Fog(fogHex, DH?.near ?? 60, DH?.far ?? 260);
const FOV_WIDE = 68, FOV_SHOULDER = 36;
const C = new THREE.PerspectiveCamera(FOV_WIDE, innerWidth / innerHeight, .1, 600);
// surface art (surface-art.mjs): per-look sun/fill, painted sky dome + far ridges, grained terrain. Kill switch ?surfaceart=0 = the flat look from before.
const SURFACE_ART = Q.get('surfaceart') !== '0';
if (SURFACE_ART) { S.add(...surfaceLighting(field.style)); if (!INV) surfaceHorizon(S, field.style, surf.sky, fogHex); }   // the flagship's decks have no sky
else { S.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2a20, 1.6)); const sun = new THREE.DirectionalLight(0xfff0dc, 1.8); sun.position.set(60, 120, 40); S.add(sun); }
const growCrowd = () => crowdGrow.value.set(Math.max(1, R.getDrawingBufferSize(new THREE.Vector2()).y), SOLDIERS ? .6 : 0, .07);   // distant silhouettes ≥ ~1 px limbs (infantry-model.mjs)
growCrowd();
addEventListener('resize', () => { R.setSize(innerWidth, innerHeight, false); C.aspect = innerWidth / innerHeight; C.updateProjectionMatrix(); growCrowd(); });

const BF_CAP = BF ? BFC.tierCap({ touch, w: screen.width || innerWidth, h: screen.height || innerHeight, cores: navigator.hardwareConcurrency || 4, tier: Q.get('tier') || '' }) : 0;   // soldiers per tier (SE 16 · phones 22 · 4-core 26 · desktop 36)
const st = K.createBattle({ sector, terrain, me, foe, defend: BF ? false : defend, bonus, map: BFMAP || undefined, capMax: 40, cap: BF ? BF_CAP : lowTier ? 12 : 20, humans: 1, aim: Q.get('groundaim') !== '0', halo: HALO_ON, dress: MAPDRESS });   // ?groundaim=0 = classic AI hit roll
if (roverLab) st.units.length = 0;
const map = st.map;
const BFR = BF ? BFC.createFront(st, { stage: BFC.resumeStage(BFK, CAMP.stage), link: CAMP.link }) : null;
const CMD = Q.get('commander') === '0' ? null : BF ? createFrontCommander(st, { power: { p: me, e: foe }, front: BFC }) : createCommander(st, { power: { p: me, e: foe } });
const FLD = map.field || K.FIELD;   // Battlefront maps are larger than the classic 120 m field
// Same height field and single mesh, with mipmapped terrain grain and blended work pads.
const gy = (x, z) => K.heightAt(map, x, z), GROUND_SEGS = BF ? 136 : map.dress ? 104 : 72;   // dressed maps: a finer grid so shell craters read
{
  const g = new THREE.PlaneGeometry(FLD * 2.6, FLD * 2.6, GROUND_SEGS, GROUND_SEGS); g.rotateX(-Math.PI / 2);
  let mat;
  if (SURFACE_ART) mat = dressTerrain(g, field.style, surf.ground, style.groundAccent, st.posts, gy);
  else {   // flat vertex-coloured height field (1 draw)
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), base = new THREE.Color(surf.ground), accent = new THREE.Color(style.groundAccent), c = new THREE.Color(), r = K.rng(K.hash32(sector + ':ground'));
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, gy(x, z)); const band = .18 + .16 * Math.sin(x*.087 + Math.cos(z*.055)*2); c.copy(base).lerp(accent, band).multiplyScalar(.88 + r() * .22 + pos.getY(i) * .03); c.toArray(col, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
  }
  const m = new THREE.Mesh(g, mat);
  m.name = 'cq_ground'; m.visible = !INV; S.add(m);   // invasion: the deck plates (battlefront-art) are the floor
  if (TEST) { canvas.dataset.conquestSurface = SURFACE_ART ? field.style : 'flat'; canvas.dataset.terrain = terrain || 'classic'; }
}
// rocks (1 draw)
{
  const rocks = map.rocks.filter(o => !o.kind || o.rock);   // dressed maps: walls/sandbags/wrecks are drawn by map-dress.mjs
  const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, flatShading: true }), rocks.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  rocks.forEach((o, i) => { e.set(i, i * 2.1, 0); q.setFromEuler(e); M.compose(new THREE.Vector3(o.x, gy(o.x, o.z) + o.h * .35, o.z), q, new THREE.Vector3(o.r * 1.05, o.h, o.r)); im.setMatrixAt(i, M); });
  shadeRocks(im, style.rock, rocks);
  im.name = 'cq_rocks'; S.add(im);
}
// map dressing art (3 draws: props, ground decals, smoke billboards); built before the warm-up compile below
const DRESSART = map.dress ? buildMapDress(S, map, gy, { meshY: gridSampler(gy, FLD * 2.6, GROUND_SEGS), rockHex: style.rock }) : null;
const BFART = BF ? buildFrontArt(S, map, gy, { lowTier }) : null;   // objectives, the flagship interior, strike FX (built before the warm-up compile)
if (TEST && BFART) canvas.dataset.bfart = JSON.stringify(BFART.stats());
if (TEST) canvas.dataset.mapdress = DRESSART ? JSON.stringify(DRESSART.stats()) : 'off';
// command posts: ground rings (1 draw) + pole/flag (1 draw), coloured by owner
const SIDE_CSS = { p: POWER[me].css, e: POWER[foe].css, null: '#d8d0c0' };
const ringIM = new THREE.InstancedMesh(new THREE.RingGeometry(K.RING - .6, K.RING, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .75, depthWrite: false, side: THREE.DoubleSide }), st.posts.length);
const flagGeo = mergeGeometries([new THREE.CylinderGeometry(.08, .08, 6, 6).translate(0, 3, 0), new THREE.BoxGeometry(1.6, 1, .05).translate(.82, 5.4, 0)]);
const flagIM = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ roughness: .7 }), st.posts.length);
ringIM.name = 'cq_rings'; flagIM.name = 'cq_flags'; S.add(ringIM, flagIM);
st.posts.forEach((p, i) => { const M = new THREE.Matrix4().makeTranslation(p.x, gy(p.x, p.z) + .15, p.z); ringIM.setMatrixAt(i, M); flagIM.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, gy(p.x, p.z), p.z)); });
const tmpC = new THREE.Color();
function paintPosts() { st.posts.forEach((p, i) => { tmpC.set(SIDE_CSS[p.own]); ringIM.setColorAt(i, tmpC); flagIM.setColorAt(i, tmpC); }); ringIM.instanceColor.needsUpdate = flagIM.instanceColor.needsUpdate = true; }
ringIM.setColorAt(0, tmpC); flagIM.setColorAt(0, tmpC); paintPosts();
if (!BF) void mountConquestLandmarks(S, st.posts, gy, field.style, sector).then(stats => {
  if (TEST) canvas.dataset.conquestLandmarks = JSON.stringify(stats);
});

// soldiers: body (torso + head + arms holding the gun, 1 draw) and legs (2 instances each, 1 draw), colour per side
const MAXU = BF ? 44 : 24;   // instance slots (soldiers + co-op peers + the preview); Battlefront fields up to 40
const bodyGeo = mergeGeometries([
  new THREE.BoxGeometry(.5, .66, .3).translate(0, 1.2, 0), new THREE.SphereGeometry(.17, 10, 8).translate(0, 1.7, 0), new THREE.BoxGeometry(.36, .1, .2).translate(0, 1.72, -.12),
  new THREE.BoxGeometry(.12, .12, .5).translate(.2, 1.32, -.24), new THREE.BoxGeometry(.12, .12, .42).translate(-.12, 1.3, -.3), new THREE.BoxGeometry(.44, .2, .26).translate(0, .82, 0)]);
const legGeo = new THREE.BoxGeometry(.16, .82, .18).translate(0, -.41, 0);
const bodyIM = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: .75, metalness: .15 }), MAXU);
const legIM = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ roughness: .9, color: 0x2a2a30 }), MAXU * 2);
bodyIM.name = 'cq_bodies'; legIM.name = 'cq_legs'; bodyIM.frustumCulled = legIM.frustumCulled = false; S.add(bodyIM, legIM);
bodyIM.setColorAt(0, tmpC);
const infantry = new Map();
// Dec 28 follow-up: AI crouch at cover (crK = eased 0..1 per unit id) and far deaths (soldiers killed beyond the near pool fall in
// the crowd from where they were last seen alive, instead of vanishing); FALL_CAP extra crowd instances for the falling
const crK = new Map(), lastLive = new Map(), fallen = [], FALL_CAP = 8, FALL_LIE = 1;
if (!peacefulVisit) for (const id of conquestInfantryRoster(me, foe, { low: lowTier, soldiers: SOLDIERS })) {
  void loadConquestInfantry(MAXU + FALL_CAP, id).then(async asset => {
    // Compile before replacing the visible stand-ins. If VAT is unavailable, keep the
    // same full textured body and ordinary lighting using its baked idle geometry.
    S.add(asset.mesh);
    asset.mesh.count = 1;
    if (TEST && Q.get('stilltroops') === '1') asset.useStillModel();
    else {
      let failed = false;
      try { await R.compileAsync(asset.mesh, C, S); } catch { failed = true; }
      if (failed || (R.info.programs || []).some(p => p.diagnostics?.runnable === false)) {
        asset.useStillModel(); vatBroken = true;
      }
    }
    asset.mesh.count = 0;
    infantry.set(id, { ...asset, count: 0 });
  }).catch(() => { /* use officer or primitive fallback if an asset is unavailable */ });
}
// LOD0: full rigged soldiers for the nearest few (troops-near.mjs)
let NEAR = null, vatBroken = false, lastDraw = 0;
let KIT = null, playerSoldier = null;
if (SOLDIERS) void loadSoldierKit().then(async kit => {
  // full rigs for the nearest AI soldiers + the player's own soldier body; programs linked here, before anyone walks close
  const n = Q.get('neartroops') !== '0' ? createSoldierPool(S, kit, { lowTier, tint: { p: POWER[me].css, e: POWER[foe].css } }) : null;
  const ps = makeSoldier(kit, { cls: P.cls, material: teamMaterial(kit, POWER[me].css) }); ps.root.name = 'cq_player_soldier'; ps.root.visible = false; S.add(ps.root);
  const warm = [ps, ...(n?.slots || [])]; for (const s of warm) s.root.visible = true; try { await R.compileAsync(S, C); } catch {} for (const s of warm) s.root.visible = false;
  KIT = kit; playerSoldier = ps; NEAR = n;
}).catch(e => { console.warn('soldiers', e.message); });
else if (!peacefulVisit && Q.get('neartroops') !== '0') void loadNearTroops(S, { ids: conquestInfantryRoster(me, foe), lowTier, tint: { p: POWER[me].css, e: POWER[foe].css } }).then(async n => {
  for (const s of n.slots) s.root.visible = true; try { await R.compileAsync(S, C); } catch {} for (const s of n.slots) s.root.visible = false;   // link the skinned program before anyone walks close
  NEAR = n;
}).catch(e => console.warn('near troops', e.message));
// guns: one InstancedMesh per gun model in use (baked GLBs, barrel -Z, grip at origin)
const gunIM = new Map(), GUN_FOR = u => u.pick ? K.GUNS[u.pick.side === 'p' ? me : foe][u.pick.cls] : u.gear?.active ? K.weaponOf(u).model : K.GUNS[u.side === 'p' ? me : foe][u.cls];   // u.pick = a weapon taken off a fallen enemy
const gunSockets = new Map();
void fetch(new URL('../assets/guns/guns.json', import.meta.url)).then(r => r.ok ? r.json() : {}).then(rows => {
  for (const [id, entry] of Object.entries(rows)) {
    const m = entry?.muzzle;
    if (Array.isArray(m) && m.length === 3 && m.every(Number.isFinite)) gunSockets.set(id, m);
  }
}).catch(() => {});
const needGuns = new Set([...K.CLASS_IDS.map(c => K.GUNS[me][c]), ...K.CLASS_IDS.map(c => K.GUNS[foe][c])]);
if (gearLab) for (const c of K.CLASS_IDS) needGuns.add(K.sidearmFor(c).model);
let gunsReady = false;
const gunsLoad = peacefulVisit ? Promise.resolve() : Q.get('guns') === '0' ? Promise.resolve() : Promise.all([...needGuns].map(id => new GLTFLoader().loadAsync(`../assets/guns/${id}${lowTier ? '-lo' : ''}.glb`).then(g => {
  let mesh = null; g.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; }); if (!mesh) return;
  mesh.updateWorldMatrix(true, false); const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
  const im = new THREE.InstancedMesh(geo, mesh.material, MAXU); im.count = 0; im.frustumCulled = false; im.name = 'cq_gun_' + id; S.add(im); gunIM.set(id, im);
}).catch(e => console.warn('gun', id, e.message)))).then(() => { gunsReady = true; });
// tracers (1 draw): short-lived segments
const TR = 48, trPos = new Float32Array(TR * 6), trCol = new Float32Array(TR * 6), trLife = new Float32Array(TR);
const trGeo = new THREE.BufferGeometry(); trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3)); trGeo.setAttribute('color', new THREE.BufferAttribute(trCol, 3));
const tracers = new THREE.LineSegments(trGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .9, depthWrite: false, toneMapped: false })); tracers.frustumCulled = false; tracers.name = 'cq_tracers'; S.add(tracers);
let trI = 0;
// weapon FX (bolts, flashes, impacts; 2 draws, pooled) + per-unit last shot time for the recoil/fire animation
const FXW = createWeaponFx(S, { lowTier }), fireT = new Map();
// cutscenes (cinematics.mjs, shared client/js/cutscene.mjs): dropship landing on the first deploy, victory orbit; ?cutscenes=0 = none
const CIN = peacefulVisit || gearLab ? null : createCinematics({ S, C, gy, me, power: POWER[me], sectorName: BF ? siteName() : field.name, from: Q.get('from') || '', FXW, lowTier });
let showVictor = false;   // keep your soldier drawn for the victory scene
let shotSeen = 0, kickP = 0, kickY = 0;
const MZ = new THREE.Matrix4();
function muzzleOf(u, t, out) {
  const socket = gunSockets.get(GUN_FOR(u));
  const m = weaponMatrix(u, u.yaw, t, MZ);
  return socket ? out.fromArray(socket).applyMatrix4(m) : out.set(0, .07, -.40).applyMatrix4(m);
}
const fxType = (u, kind) => kind === 'rocket' ? 'rocket' : fxOf(GUN_FOR(u));
function fireFx(u, type, to, hit) {
  const time = performance.now() / 1000;
  fireT.set(u.id, { time, type, model: GUN_FOR(u) });
  FXW.fire(type, u.side, muzzleOf(u, time, BV), to, hit, u === P ? gunNow().flashK || 1 : 1);
  if (u === P) { const f = FXW.profile(type); kickP += f.cam; kickY += (Math.random() - .5) * f.cam * (f.shake ? 1.6 : .6); }
}
// every shot the core resolved (AI and the player) since the last frame -> bolt + muzzle flash + recoil
const SHOT_TO = new THREE.Vector3();
function consumeShots() {
  for (const s of st.shots || []) { if (s.n <= shotSeen) continue; shotSeen = s.n; const u = s.id === P.id ? P : st.units.find(v => v.id === s.id); if (!u || !u.alive) continue; fireFx(u, fxType(u, s.kind), SHOT_TO.fromArray(s.to), s.hit);
    if (s.kind === 'rocket') for (const b of st.booms || []) if (!b.drawn && Math.abs(b.x - s.to[0]) < .01 && Math.abs(b.z - s.to[2]) < .01) b.drawn = true; }   // the rocket's own blast FX replaces the boom lines
}
const BV = new THREE.Vector3(), BW = new THREE.Vector3();
function boom(x, z) { const y = gy(x, z) + .3; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; BV.set(x, y, z); BW.set(x + Math.cos(a) * 2.6, y + 1.2 + (i % 2) * 1.4, z + Math.sin(a) * 2.6); tracer(BV, BW, '#ff8a3a'); } }
function tracer(a, b, css) { const i = trI++ % TR; trPos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6); tmpC.set(css); trCol.set([tmpC.r, tmpC.g, tmpC.b, tmpC.r * .4, tmpC.g * .4, tmpC.b * .4], i * 6); trLife[i] = .09; }

// ---------- player
const prefs = loadPrefs();
const P = K.addUnit(st, 'p', prefs.cls, false);
let swapsLeft = 0, brScale = null, critMsg = null;
let incMsg = null;   // transient HUD line text (squad swap); crits use critMsg. Not the kill feed: on an iPhone SE it runs into the capture chip
function incursionOn() {   // Mount & Blade party: you lead the first friendly squad; War Thunder crits through st.crit
  if (!INC) return;
  I.leadSquad(st, P);
  st.crit = (s, v, dmg) => { const k = I.critHook(s, v, dmg); if (k && v === P) { critMsg = { k, until: performance.now() + 2600 }; } return k; };
}
function incursionOff() { INC = false; st.crit = null; st.toughK = st.spreadK = null; brScale = null; swapsLeft = 0; P.lead = false; }
const applyBR = () => { if (INC) brScale = I.applyRating(st, I.battleRating(renown, P.cls)); };
incursionOn(); applyBR(); P.name = (() => { try { return (localStorage.getItem('bc_name') || 'You').slice(0, 14); } catch { return 'You'; } })();
let camYaw = 0, camPitch = -.12, alive = false, deployedOnce = false;
// Battlefront campaign record (sessionStorage, this tab only): the practice token and your running score carry across the
// phases of one Galactic Assault, so the end card and war-battle-end report the whole campaign once
const CAMP_KEY = 'bc.bfront.v1';
let campId = CAMP?.camp || null;
function campSave() { if (!BF) return; campId ||= Math.random().toString(36).slice(2, 12).replace(/[^a-z0-9]/g, 'x').padEnd(10, 'x'); try { sessionStorage.setItem(CAMP_KEY, JSON.stringify({ camp: campId, token, kills: P.kills, deaths: P.deaths, caps: P.caps, sector, me, foe })); } catch {} }
if (BF && campId) { try { const c = JSON.parse(sessionStorage.getItem(CAMP_KEY) || 'null'); if (c && c.camp === campId && c.sector === sector && c.me === me) { if (!token && /^[a-z0-9]{6,24}$/.test(c.token || '')) { token = c.token; practiceAsked = true; } P.kills = c.kills | 0; P.deaths = c.deaths | 0; P.caps = c.caps | 0; } } catch {} }
const playerLook = buildPlayerWalker({ model: getPlayerModel(), lite: lowTier, tint: null });
playerLook.name = 'cq_selected_player';
playerLook.visible = false;
S.add(playerLook);
const shieldLook = HALO_ON && !peacefulVisit && Q.get('shieldlook') !== '0' ? createShieldLook(THREE, { reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, testTrace: TEST }) : null;
if (TEST) window.__conquestShieldSkin = () => shieldLook?.stats() || null;
function drawShieldLooks(now) {
  if (!shieldLook) return;
  shieldLook.start();
  const ownHit = shieldLook.observe(P, now);
  if (alive) shieldLook.paint(playerSoldier ? playerSoldier.root : playerLook, ownHit, now, P.id);
  for (const u of st.units) if (u.ai) shieldLook.observe(u, now);
  // Co-op avatars and distant instancing do not gain new state. Only existing
  // local shield reductions can draw, capped to one nearby NPC on phones.
  let shown = 0;
  for (const slot of NEAR?.slots || []) {
    if (!slot.unit || !slot.root.visible) continue;
    if (shieldLook.paint(slot.root, shieldLook.observe(slot.unit, now), now, slot.unit.id) && ++shown >= (lowTier ? 1 : 3)) break;
  }
}
addEventListener('bc-player-model', () => setWalkerModel(playerLook, getPlayerModel()));
addEventListener('storage', e => { if (!e.key || ['bc-equipped-character', 'bcToken', 'bcAcct'].includes(e.key)) setWalkerModel(playerLook, getPlayerModel()); });
void hydrateWardrobe();
const input = { mx: 0, my: 0, fire: false, keys: new Set() };

// ---------- HUD
const hud = $('cqHud'), feedEl = $('cqFeed');
const cloakAtPost = () => contestingPost(P, st.posts, K.RING);
const revealCloak = () => cloak?.reveal(st.t);
const cloakActivate = () => cloak?.activate(st.t, alive && P.alive && !hud.hidden && !st.over && !document.hidden && !cloakAtPost());
let cloakHud = null;
if (cloak) {
  cloakHud = mountCloak({ document, activate: cloakActivate, status: () => cloak.status(st.t), blocked: cloakAtPost });
  st.canNotice = (_u, v, d) => v !== P || cloak.detectable(st.t, d);
  addEventListener('keydown', e => {
    if (e.code === 'KeyV' && !e.repeat && !e.target.closest?.('input, textarea, select')) cloakActivate();
  });
}
$('cqNameP').textContent = POWER[me].short; $('cqNameE').textContent = POWER[foe].short;
$('cqNameP').parentElement.style.setProperty('--c', POWER[me].css); $('cqNameE').parentElement.style.setProperty('--c', POWER[foe].css);
const incEl = $('cqInc');
const postEls = st.posts.map(p => { const e = document.createElement('span'); e.className = 'post'; e.textContent = p.id; e.title = postName(p.id); e.setAttribute('aria-label',postName(p.id)); $('cqPosts').append(e); return e; });
function renderHud() {
  if (incEl) { const now = performance.now(), live = critMsg && critMsg.until > now, msg = !live && incMsg && incMsg.until > now ? incMsg : null; incEl.hidden = !INC; if (INC) { incEl.classList.toggle('crit', !!live); incEl.classList.toggle('swap', !!msg); incEl.textContent = live ? (critMsg.k === 'jam' ? '⚠ Jammed' : '⚠ Leg hit') : msg ? msg.text : `BR${brScale?.label || '1.0'} ♟${I.party(st, P).filter(u => u.alive).length} ⇄${swapsLeft}`; incEl.title = live ? I.critText(critMsg.k) : msg ? msg.title : 'Battle rating · squad alive · squad swaps left'; } }
  $('cqTkP').textContent = st.tickets.p; $('cqTkE').textContent = BF ? BFC.ticketText(st.tickets.e) : st.tickets.e;
  if (BF) { st.posts.forEach((p, i) => { postEls[i].hidden = p.lock; }); BFHUD?.render(); }   // only the stage's posts in the ticket bar
  st.posts.forEach((p, i) => { const e = postEls[i], k = Math.abs(p.prog); e.style.setProperty('--c', p.prog >= 0 ? SIDE_CSS.p : SIDE_CSS.e); e.style.setProperty('--p', Math.round(k * 100) + '%'); e.style.setProperty('--b', SIDE_CSS[p.own]); });
  const here = alive && st.posts.find(p => (P.x - p.x) ** 2 + (P.z - p.z) ** 2 <= K.RING * K.RING);
  const cap = $('cqCap');
  if (here) { cap.hidden = false; const pct = Math.round(Math.abs(here.prog) * 100), mine = here.own === 'p';
    cap.textContent = here.who === 'both' ? `Post ${here.id} · contested` : mine && here.prog >= 1 ? `Post ${here.id} · secured` : `${here.prog >= 0 ? 'Capturing' : 'Neutralising'} ${here.id} · ${pct}%`; }
  else cap.hidden = true;
  const c = K.CLASSES[P.cls], w = K.weaponOf(P); $('cqHp').style.width = Math.max(0, P.hp / c.hp * 100) + '%';
  $('cqAmmo').textContent = P.reload > 0 ? 'Reloading…' : P.rocket ? 'ROCKET ready' : `${P.mag} / ${w.mag}`; $('cqCls').textContent = P.pick ? `${POWER[P.pick.side === 'p' ? me : foe].short} ${K.CLASSES[P.pick.cls].name} · ${P.pick.mags} mag${P.pick.mags === 1 ? '' : 's'}` : P.gear?.active ? w.name : c.name;
  HALO?.renderHud();
  if (gearLab && P.gear) {
    $('cqSwap').textContent = P.gear.active ? '1' : '2';
    $('cqSwap').setAttribute('aria-pressed', String(P.gear.active));
    $('cqSwap').title = P.gear.active ? 'Switch to primary' : 'Switch to ' + K.sidearmFor(P.cls).name;
    $('cqSwap').disabled = P.reload > 0 || P.rocket || P.focus;
    $('cqThrow').textContent = '◈ ' + P.gear.charges;
    $('cqThrow').title = K.throwableFor(P.cls);
    $('cqThrow').disabled = !P.gear.charges || !!P.gear.pending;
  }
  const cd = Math.max(0, P.abT - st.t), on = P.buffT > st.t; $('cqAbTxt').textContent = on ? `${c.ab.name} · on` : cd > 0 ? `${c.ab.name} ${Math.ceil(cd)}s` : `${touch ? '★' : 'Q'} ${c.ab.name}`;
  $('cqAb').classList.toggle('cd', cd > 0);
}
// kill feed: every line the core (or the page) pushes also lands in the DOM feed for 6 s
function showFeed(text) { const d = document.createElement('div'); d.textContent = text; feedEl.append(d); while (feedEl.children.length > 4) feedEl.firstChild.remove(); setTimeout(() => d.remove(), 6000); }
{ const push = st.feed.push.bind(st.feed); st.feed.push = x => { showFeed(x.text); return push(x); }; }
// Battlefront HUD (battlefront-hud.mjs): objective line, minimap, objective pins, orbital strike button
const BF_AIM = new THREE.Vector3();
function aimGround() { for (let d = 4; d < 140; d += 1.5) { BF_AIM.copy(aimO).addScaledVector(aimD, d); if (BF_AIM.y <= gy(BF_AIM.x, BF_AIM.z) + .2 || K.solidAt(map, BF_AIM.x, BF_AIM.y, BF_AIM.z)) return { x: BF_AIM.x, z: BF_AIM.z }; } return { x: BF_AIM.x, z: BF_AIM.z }; }
const BFHUD = BF ? mountFrontHud({ st, P, C, gy, THREE, touch, css: SIDE_CSS, aimPoint: aimGround, onStrike: (x, z) => { if (net.guest) net.strikeRemote(x, z); else BFC.callStrike(st, x, z, 'player'); } }) : null;

// ---------- deploy screen (Battlefront II 2005 + Battlefield): tactical spawn map with held posts and squadmates, class tabs,
// the class soldier previewed in 3D in the main view (turntable, holding the class gun), weapon + optic + attachments + a
// small upgrade tree, a big Deploy button. Touch-first; landscape phones get map | preview | loadout columns.
function openSpawn(msg = '') {
  hud.hidden = true; $('cqSpawn').hidden = false; alive = false; releaseInput();
  if (INC && P.cls !== prefs.cls && K.unlocked(prefs.cls, renown)) P.cls = prefs.cls;   // a squad swap may have changed your class
  $('cqTitle').textContent = siteName();
  $('cqBrief').textContent = BF ? `${battleMode} · ${BFC.stageOf(st)?.name || ''} · ${BFC.stageOf(st)?.brief || ''}` : INC ? `${battleMode} · ${field.name} · ${I.TERRAIN[terrain].blurb}${brScale ? ' · BR ' + brScale.label : ''}` : field.terrain ? battleMode + ' · ' + field.terrain : battleMode;
  $('cqSub').textContent = msg || (BF ? `${POWER[me].name} attacks ${INV ? 'the ' + shipName() : POWER[foe].name + ' lines'}. Complete each objective before the clock runs out${st.bf.cut ? ': their reinforcements are cut' : ''}.` : `${POWER[me].name} ${defend ? 'defends' : 'attacks'} against ${POWER[foe].name}. Hold more command posts to bleed their reinforcements.`);
  if (!K.unlocked(P.cls, renown)) P.cls = 'trooper';
  drawClasses(); drawSides();
  const sp = $('cqSpawns'); sp.replaceChildren(); const own = K.spawnPosts(st, 'p');
  if (!own.some(p => p.id === spawnAt)) spawnAt = own[0]?.id || null;
  for (const p of st.posts) { const b = document.createElement('button'); b.type = 'button'; b.dataset.post = p.id; b.textContent = postName(p.id); b.disabled = p.own !== 'p'; b.setAttribute('aria-pressed', String(spawnAt === p.id)); b.onclick = () => pickPost(p.id); sp.append(b); }
  const wait = Math.max(0, respawnAt - performance.now()), dep = $('cqDeploy');
  dep.disabled = !spawnAt || st.tickets.p <= 0 || wait > 0; dep.textContent = !spawnAt ? 'No post to spawn at' : wait > 0 ? `Deploy in ${Math.ceil(wait / 1000)}…` : `Deploy as ${K.CLASSES[P.cls].name}`;
  $('cqCoop').textContent = gearLab ? 'Loadout Lab · solo practice · no rewards' : net.coopText();
  drawMap();
}
function pickPost(id) { if (!st.posts.some(p => p.id === id && p.own === 'p')) return; spawnAt = id; $('cqSpawns').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.post === spawnAt))); drawMap(); }
let spawnAt = null, respawnAt = 0, carIx = Math.max(0, K.CLASS_IDS.indexOf(P.cls)), treeOpen = false;
const CLASS_ICON = { trooper: '▲', heavy: '■', sniper: '◎', engineer: '✚', officer: '★', elite: '◆' };
// class tabs (one per class; locked tabs show their renown price), then the selected class: stats, ability, loadout
function drawClasses() {
  const box = $('cqClasses'); $('cqRenown').textContent = `· renown ${renown}`;
  if (!box.children.length) for (const c of Object.values(K.CLASSES)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'cls'; b.dataset.cls = c.id; b.setAttribute('role', 'option'); b.onclick = () => pickClass(c.id, true); box.append(b); }
  for (const b of box.children) { const c = K.CLASSES[b.dataset.cls], open = K.unlocked(c.id, renown);
    b.classList.toggle('locked', !open); b.innerHTML = `<i>${open ? CLASS_ICON[c.id] : '🔒'}</i><b>${c.name}</b>${open ? '' : `<small>${c.unlock}</small>`}`; b.title = open ? c.blurb : `Unlocks at ${c.unlock} renown`; }
  markCar(); drawLoadout();
}
function markCar() { [...$('cqClasses').children].forEach(b => b.setAttribute('aria-selected', String(b.dataset.cls === K.CLASS_IDS[carIx]))); }
function pickClass(id, scroll) {
  carIx = K.CLASS_IDS.indexOf(id); if (scroll) $('cqClasses').children[carIx]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (K.unlocked(id, renown) && P.cls !== id) { P.cls = id; prefs.cls = id; savePrefs(prefs); }
  markCar(); drawLoadout(); const dep = $('cqDeploy'); if (!dep.disabled) dep.textContent = `Deploy as ${K.CLASSES[P.cls].name}`;
}
function stepCar(d) { pickClass(K.CLASS_IDS[(carIx + d + K.CLASS_IDS.length) % K.CLASS_IDS.length], true); }
// the player's loadout for a class (cleaned against renown) and the weapon it produces
const loadoutOf = cls => L.clean(cls, prefs.loadouts[cls], renown);
function equipLoadout() {
  const lo = loadoutOf(P.cls), r = L.applyLoadout(P.cls, K.CLASSES[P.cls], lo);
  P.wx = r.w; P.gx = r.g; P.loadout = lo; return r;
}
const bar = (label, v, max) => `<span class="bar"><em>${label}</em><i style="--v:${Math.max(4, Math.min(100, v / max * 100)).toFixed(0)}%"></i></span>`;
function drawLoadout() {
  const id = K.CLASS_IDS[carIx], c = K.CLASSES[id], open = K.unlocked(id, renown), info = $('cqClassInfo'), box = $('cqLoadout'), tree = $('cqTree');
  const gun = K.GUNS[me][id].replace(/-/g, ' ');
  if (!open) { info.innerHTML = `<b>${c.name}</b><span>${c.blurb}</span><span class="lock">🔒 Unlocks at ${c.unlock} renown · ${Math.max(0, c.unlock - renown)} to go</span>`; box.innerHTML = ''; tree.hidden = true; return; }
  const lo = loadoutOf(id), { g, w } = L.applyLoadout(id, c, lo), xp = prefs.xp[id] | 0, left = xp - L.treeSpent(id, lo);
  info.innerHTML = `<b>${CLASS_ICON[id]} ${c.name}</b><span>HP ${c.hp} · speed ${w.speed.toFixed(1)} · ${c.blurb}</span><span class="ab">★ ${c.ab.name}: ${c.ab.text}</span>`;
  box.innerHTML = `<div class="gun"><b>${gun}</b>${bar('DMG', w.dmg / w.rate, 130)}${bar('RNG', g.fall[1], 160)}${bar('MAG', w.mag, 60)}${bar('CTRL', 1 / (g.climb * 60 + g.spread * .3), 3)}</div>` +
    L.SLOTS.map(s => { const a = L.ATTACHMENTS[s][lo[s]], n = Object.keys(L.ATTACHMENTS[s]).filter(k => L.optionOk(id, s, k, renown)).length;
      return `<button type="button" class="slot" data-slot="${s}" aria-label="${L.SLOT_NAMES[s]}: ${a.name}. Tap for the next option"><em>${L.SLOT_NAMES[s]}</em><b>${a.name}</b><small>${a.text}</small>${n > 1 ? '<i>›</i>' : ''}</button>`; }).join('') +
    `<button type="button" class="slot up" id="cqTreeBtn" aria-expanded="${treeOpen}"><em>Upgrades</em><b>${lo.tree.length}/5 · ${left} XP</b><small>Earn XP fighting as ${c.name}</small><i>${treeOpen ? '▾' : '›'}</i></button>`;
  box.querySelectorAll('.slot[data-slot]').forEach(b => b.onclick = () => cycleSlot(id, b.dataset.slot));
  $('cqTreeBtn').onclick = () => { treeOpen = !treeOpen; drawLoadout(); };
  tree.hidden = !treeOpen;
  if (treeOpen) { const T = L.TREES[id];
    tree.innerHTML = L.TREE_IDS.map(n => { const node = T[n], has = lo.tree.includes(n), can = L.canBuy(id, lo, n, left + 0) && left >= node.cost;
      return `<button type="button" class="node ${n}${has ? ' own' : ''}" data-node="${n}" ${has || can ? '' : 'disabled'} aria-pressed="${has}"><b>${node.name}</b><small>${node.text}</small><em>${has ? 'owned' : node.cost + ' XP'}</em></button>`; }).join('') +
      `<button type="button" class="node reset" id="cqRespec" ${lo.tree.length ? '' : 'disabled'}>Respec (free)</button>`;
    tree.querySelectorAll('.node[data-node]').forEach(b => b.onclick = () => buyNode(id, b.dataset.node));
    $('cqRespec').onclick = () => { prefs.loadouts[id] = { ...lo, tree: [] }; savePrefs(prefs); drawLoadout(); }; }
}
function cycleSlot(cls, slot) {
  const lo = loadoutOf(cls), opts = Object.keys(L.ATTACHMENTS[slot]).filter(k => L.optionOk(cls, slot, k, renown)); if (opts.length < 2) return;
  lo[slot] = opts[(opts.indexOf(lo[slot]) + 1) % opts.length]; prefs.loadouts[cls] = lo; savePrefs(prefs); drawLoadout();
}
function buyNode(cls, n) {
  const lo = loadoutOf(cls), left = (prefs.xp[cls] | 0) - L.treeSpent(cls, lo);
  if (!L.canBuy(cls, lo, n, left)) return; lo.tree = [...lo.tree, n]; prefs.loadouts[cls] = lo; savePrefs(prefs); drawLoadout();
}
// tactical map (2D canvas): field, cover, command posts by owner (tap one you hold to spawn), squadmates as dots; enemies
// stay hidden like Battlefield's deploy map
const mapCv = $('cqMap');
let mapT = 0;
function drawMap() {
  const r = mapCv.getBoundingClientRect(); if (r.width < 20) return; const dpr = Math.min(2, devicePixelRatio || 1);
  if (mapCv.width !== Math.round(r.width * dpr)) { mapCv.width = Math.round(r.width * dpr); mapCv.height = Math.round(r.height * dpr); }
  const x = mapCv.getContext('2d'), W = mapCv.width, H = mapCv.height, F = FLD * 1.05, sc = Math.min(W, H) / (F * 2), ox = W / 2, oz = H / 2, P2 = (px, pz) => [ox + px * sc, oz + pz * sc];
  x.clearRect(0, 0, W, H); x.fillStyle = '#16100bcc'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#ff9a4a33'; x.lineWidth = 1 * dpr; x.strokeRect(ox - FLD * sc, oz - FLD * sc, FLD * 2 * sc, FLD * 2 * sc);
  for (let gx = -FLD; gx <= FLD; gx += 40) { x.beginPath(); x.moveTo(...P2(gx, -FLD)); x.lineTo(...P2(gx, FLD)); x.moveTo(...P2(-FLD, gx)); x.lineTo(...P2(FLD, gx)); x.stroke(); }
  x.fillStyle = '#5a4a3a'; for (const o of map.rocks) { if (o.x2 !== undefined) continue; const [a, b] = P2(o.x, o.z); x.beginPath(); x.arc(a, b, Math.max(1.5 * dpr, o.r * sc), 0, 7); x.fill(); }
  x.lineCap = 'round'; for (const o of map.rocks) { if (o.x2 === undefined) continue; x.strokeStyle = o.low ? '#8a7a56' : '#6e5a46'; x.lineWidth = Math.max(1.2 * dpr, o.r * 2 * sc); x.beginPath(); x.moveTo(...P2(o.x, o.z)); x.lineTo(...P2(o.x2, o.z2)); x.stroke(); }
  x.fillStyle = POWER[me].css; for (const u of st.units) if (u.side === 'p' && u.alive && u !== P) { const [a, b] = P2(u.x, u.z); x.beginPath(); x.arc(a, b, 2.6 * dpr, 0, 7); x.fill(); }
  for (const p of st.posts) { const [a, b] = P2(p.x, p.z), rr = Math.max(11 * dpr, K.RING * sc);
    x.beginPath(); x.arc(a, b, rr, 0, 7); x.fillStyle = p.own === 'p' ? POWER[me].css : p.own === 'e' ? POWER[foe].css : '#8a8070'; x.globalAlpha = p.own === 'p' ? .9 : .55; x.fill(); x.globalAlpha = 1;
    if (p.id === spawnAt) { x.strokeStyle = '#fff'; x.lineWidth = 3 * dpr; x.beginPath(); x.arc(a, b, rr + 4 * dpr, 0, 7); x.stroke(); }
    x.fillStyle = '#0b0705'; x.font = `900 ${12 * dpr}px ui-monospace,monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.id, a, b); }
  if (BF) for (const o of BFC.activeObjectives(st)) { const [a, b] = P2(o.x, o.z), s = 8 * dpr; x.fillStyle = '#ffc85a'; x.beginPath(); x.moveTo(a, b - s); x.lineTo(a + s, b); x.lineTo(a, b + s); x.lineTo(a - s, b); x.closePath(); x.fill(); }   // open objectives
  mapCv.dataset.sc = sc / dpr; mapCv.dataset.f = F;
}
mapCv.addEventListener('pointerdown', e => {
  const r = mapCv.getBoundingClientRect(), sc = +mapCv.dataset.sc || 1, wx = (e.clientX - r.left - r.width / 2) / sc, wz = (e.clientY - r.top - r.height / 2) / sc;
  let best = null, bd = Math.max(K.RING * 1.8, 26 / sc); for (const p of st.posts) { const d = Math.hypot(p.x - wx, p.z - wz); if (p.own === 'p' && d < bd) { bd = d; best = p; } }
  if (best) pickPost(best.id);
});
setInterval(() => { if (!$('cqSpawn').hidden && performance.now() - mapT > 450) { mapT = performance.now(); drawMap(); } }, 500);
addEventListener('resize', () => { if (!$('cqSpawn').hidden) drawMap(); });
// side (faction) pick: practice battles only; a war battle is fought for the faction you belong to. Counts = real players
// in each faction's co-op room for this sector right now (/api/space/conquest/rooms)
let roomCounts = null;
function drawSides() {
  const wrap = $('cqSideWrap'), box = $('cqSides'); box.replaceChildren();
  for (const f of ['league', 'corsairs', 'covenant']) { const b = document.createElement('button'); b.type = 'button'; b.dataset.side = f; b.setAttribute('aria-pressed', String(f === me));
    const n = roomCounts?.[f] ?? null; b.innerHTML = `${POWER[f].short}<small>${n === null ? (warBattle && f !== me ? 'locked' : '') : n + ' playing'}</small>`; if (f !== me) b.style.color = POWER[f].css;
    b.disabled = warBattle ? f !== me : deployedOnce && f !== me; b.onclick = () => { if (f === me) return; const u = new URL(location.href); u.searchParams.set('me', f); if (u.searchParams.get('foe') === f) u.searchParams.set('foe', me); u.searchParams.delete('token'); location.replace(u.href); };
    box.append(b); }
  wrap.title = warBattle ? 'Your faction fights this battle' : 'Pick a side: same-side players share the battle';
}
async function loadMeta() {
  if (roverLab) return;
  try { const { warFetch } = await import('../space/gof-net.mjs'); const w = await warFetch(); if (w?.battlefront === false && BF && !deployedOnce) { const u = new URL(location.href); for (const k of ['bf', 'phase', 'stage', 'link', 'camp']) u.searchParams.delete(k); location.replace(u.href); return; } if (w?.incursion === false && INC) incursionOff(); if (w?.me) { renown = w.me.renown | 0; applyBR(); if (!alive && K.unlocked(prefs.cls, renown)) { P.cls = prefs.cls; carIx = K.CLASS_IDS.indexOf(P.cls); } } } catch {}
  try { const r = await fetch(`/api/space/conquest/rooms?sector=${sector}`, { cache: 'no-store' }); const j = await r.json(); if (j?.ok) roomCounts = j.rooms; } catch {}
  if (!$('cqSpawn').hidden) { drawClasses(); drawSides(); }
}
$('cqDeploy').onclick = () => {
  // first deploy of the battle: the dropship scene plays, then you are on the ground (later deploys are instant)
  if (CIN?.active) return;   // the landing scene is already playing
  const p = !deployedOnce && !roverLab && CIN && st.posts.find(q => q.id === spawnAt && q.own === 'p');
  if (p) { const mid = st.posts[1], L = { x: p.x - 6, z: p.z + 6 }; $('cqSpawn').hidden = true;
    if (CIN.landing(L, Math.atan2(mid.x - L.x, -(mid.z - L.z)), () => { camPos.copy(C.position); doDeploy(); })) return; $('cqSpawn').hidden = false; }
  doDeploy();
};
function doDeploy() { if (!K.unlocked(P.cls, renown)) P.cls = 'trooper'; equipLoadout(); if (INC) { swapsLeft = I.SWAPS; applyBR(); I.leadSquad(st, P); } if (!K.spawn(st, P, spawnAt)) { openSpawn('That post was lost. Pick another.'); return; } if (gearLab) K.equipSandbox(P); alive = true; deployedOnce = true; camYaw = P.yaw; $('cqSpawn').hidden = true; hud.hidden = false; askPractice(); }
// practice battles get a server token at the first deploy (records renown; nothing else); offline = unrecorded practice
async function askPractice() {
  if (warBattle || practiceAsked || Q.get('practice') === '0') return; practiceAsked = true;
  if (BF && token) return;   // a later phase of the same campaign keeps the first phase's practice token
  try { const { op } = await import('../space/gof-net.mjs'); const r = await op({ op: 'war-battle-start', practice: true, sector, me, foe }); if (r?.ok && r.battle?.token) { token = r.battle.token; campSave(); } } catch {}
}
setInterval(() => { if (!$('cqSpawn').hidden) { const d = $('cqDeploy'), wait = Math.max(0, respawnAt - performance.now()); if (wait > 0) d.textContent = `Deploy in ${Math.ceil(wait / 1000)}…`; else if (spawnAt) { d.textContent = `Deploy as ${K.CLASSES[P.cls].name}`; d.disabled = st.tickets.p <= 0; } } }, 250);
$('cqMenu').onclick = () => { if (roverLab) { location.href = '../'; return; } if (confirm('Leave the battle? It counts as a loss.')) finish({ win: 'e', why: 'left' }); };

// ---------- input: stick + look drag + fire (per pointer id), keyboard + mouse on desktop
const stick = $('cqStick'), knob = stick.firstElementChild; let stickId = null, lookId = null, lookX = 0, lookY = 0, mouseDrag = 0;
const fireHold = new Set(), zoomBtn = $('cqZoom'), autoFirePref = $('cqAutoFire'), autoMeleePref = $('cqAutoMelee');
let zoom = false, cameraYaw = null, cameraPitch = null;
autoFirePref.checked = prefs.autoFire;
autoFirePref.onchange = () => { prefs.autoFire = autoFirePref.checked; savePrefs(prefs); };
autoMeleePref.checked = prefs.autoMelee;
autoMeleePref.onchange = () => { prefs.autoMelee = autoMeleePref.checked; savePrefs(prefs); };
autoMeleePref.closest('label').hidden = !HALO_ON;
// ADS (aim down sights): the class's optic sets the zoom (iron/red dot/ACOG/sniper scope), raising takes the optic's time
let adsT = 0, crouch = false, breathHold = false, frictionOn = false, curSpread = 1;
const AIM = G.newAim();
const perspectivePref = $('cqPerspective');
const CAM_PREF = Q.get('groundcam') !== '0';   // kill switch ?groundcam=0: no camera setting, third person always
if (!CAM_PREF) perspectivePref.closest('label').hidden = true;
const firstPerson = () => CAM_PREF && prefs.perspective === 'first';
perspectivePref.value = prefs.perspective;
perspectivePref.onchange = () => { prefs.perspective = cameraMode(perspectivePref.value); setZoom(false); savePrefs(prefs); };
function setZoom(next) {
  zoom = !!next; if (!zoom) { adsT = 0; AIM.breathOn = breathHold = false; }
  zoomBtn.setAttribute('aria-pressed', String(zoom));
}
const gunNow = () => P.pick ? G.gunOf(P.pick.cls) : P.gear?.active ? G.gunOf(P.cls, true) : P.gx && P.wx?.id === P.cls ? P.gx : G.gunOf(P.cls), sightNow = () => G.sightOf(gunNow());
const breathBtn = $('cqBreath');
breathBtn.addEventListener('pointerdown', e => { e.preventDefault(); breathHold = true; breathBtn.setPointerCapture?.(e.pointerId); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) breathBtn.addEventListener(n, () => { breathHold = false; });
// optional gyro aim while aiming down sights (phones; iOS asks for motion permission on the first tick of the box)
const gyroPref = $('cqGyro'); let gyroOn = false;
gyroPref.checked = false;
gyroPref.onchange = async () => { gyroOn = false; if (!gyroPref.checked) return; try { const r = await globalThis.DeviceMotionEvent?.requestPermission?.(); if (r && r !== 'granted') { gyroPref.checked = false; return; } } catch {} gyroOn = true; };
addEventListener('devicemotion', e => {
  const r = e.rotationRate; if (!gyroOn || !zoom || !alive || !r) return; const ang = (screen.orientation?.angle ?? 0) % 360, dt = Math.min(.05, (e.interval || 16) / (e.interval > 1 ? 1000 : 1)), k = Math.PI / 180 * dt * .9;
  const yawR = ang === 90 ? r.beta : ang === 270 ? -r.beta : r.gamma, pitchR = ang === 90 ? -r.gamma : ang === 270 ? r.gamma : r.beta;
  camYaw -= (yawR || 0) * k; camPitch = Math.max(-.7, Math.min(.5, camPitch + (pitchR || 0) * k));
});
zoomBtn.onclick = () => { if (alive && P.alive && !document.hidden) setZoom(!zoom); };
const swapBtn = $('cqSwap'), throwBtn = $('cqThrow');
swapBtn.hidden = throwBtn.hidden = !gearLab;
if (gearLab) $('cqKeys').textContent += ' · X swap · G throw';
const switchSlot = () => { if (gearLab && alive && K.swapSandbox(P)) renderHud(); };
const throwGear = () => {
  if (gearLab && alive && K.queueSandboxThrow(st, P, camYaw)) {
    const p = P.gear.pending;
    tracer(new THREE.Vector3(P.x, gy(P.x, P.z) + 1.2, P.z), new THREE.Vector3(p.x, gy(p.x, p.z) + .2, p.z), '#8fe5ff');
    renderHud();
  }
};
swapBtn.onclick = switchSlot; throwBtn.onclick = throwGear;
stick.addEventListener('pointerdown', e => { e.preventDefault(); stickId = e.pointerId; stick.setPointerCapture?.(e.pointerId); moveStick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
function moveStick(e) { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); input.mx = x / l; input.my = y / l; knob.style.setProperty('--sx', input.mx * 34 + 'px'); knob.style.setProperty('--sy', input.my * 34 + 'px'); }
const fireBtn = $('cqFire');
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); fireBtn.setPointerCapture?.(e.pointerId); fireHold.add(e.pointerId); fireBtn.classList.add('on'); });
$('cqReload').addEventListener('pointerdown', e => { e.preventDefault(); reloadP(); });
function reloadP() { if (HALO?.reload()) return; K.reload(P); }
$('cqAb').addEventListener('pointerdown', e => { e.preventDefault(); useAbility(); });
function useAbility() { if (!alive) return; if (P.gear?.active && ['rocket', 'focus'].includes(K.CLASSES[P.cls].ab.id)) { feed('Switch to your primary for this ability'); return; } if (net.guest) { if (P.abT > st.t) return; const c = K.CLASSES[P.cls]; if (['supply', 'rally'].includes(c.ab.id)) net.abRemote(c.ab.id); } K.ability(st, P); }
canvas.addEventListener('pointerdown', e => {
  if (!alive || (!touch && e.pointerType === 'mouse')) return;
  if (lookId === null) { lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY; canvas.setPointerCapture?.(e.pointerId); }
});
function steerView(e) {
  const k = (touch ? .0062 : .0042) * (zoom ? Math.max(.12, C.fov / FOV_WIDE) * .95 : 1) * (frictionOn ? .55 : 1);
  camYaw += (e.clientX - lookX) * k;
  camPitch = Math.max(-.7, Math.min(.5, camPitch - (e.clientY - lookY) * k));
  lookX = e.clientX; lookY = e.clientY;
}
// Mouse events report individual button transitions; pointer capture follows a single
// pointer and cannot model whether only fire or only aim is still held during a chord.
if (!touch) {
  canvas.addEventListener('mousedown', e => {
    if (!alive || !P.alive || (e.button !== 0 && e.button !== 2)) return;
    if (!mouseDrag) { lookX = e.clientX; lookY = e.clientY; }
    mouseDrag |= e.button === 0 ? 1 : 2;
    if (e.button === 0) fireHold.add('mouse');
  });
  addEventListener('mouseup', e => {
    if (e.button === 0) { fireHold.delete('mouse'); mouseDrag &= ~1; }
    if (e.button === 2) mouseDrag &= ~2;
  }, true);
  addEventListener('mousemove', e => {
    if (!mouseDrag) return;
    mouseDrag &= e.buttons;  // recover if release happened outside the page
    if (!(mouseDrag & 1)) fireHold.delete('mouse');
    if (mouseDrag) steerView(e);
  });
}
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointermove', e => { if (e.pointerId === lookId) steerView(e); });
function lift(e) { if (e.pointerId === stickId) { stickId = null; input.mx = input.my = 0; knob.style.setProperty('--sx', '0px'); knob.style.setProperty('--sy', '0px'); } if (e.pointerId === lookId) lookId = null; fireHold.delete(e.pointerId); if (!fireHold.size) fireBtn.classList.remove('on'); }
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(n, lift, true);
function releaseInput() { setZoom(false); stickId = lookId = null; mouseDrag = 0; input.mx = input.my = 0; fireHold.clear(); input.keys.clear(); fireBtn.classList.remove('on'); knob.style.setProperty('--sx', '0px'); knob.style.setProperty('--sy', '0px'); }
addEventListener('blur', releaseInput); addEventListener('pagehide', releaseInput); document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInput(); });
addEventListener('keydown', e => { if (e.target.closest?.('input,textarea,select,summary')) return; if (e.code === 'KeyZ' && !e.repeat && alive) { if (!document.hidden) setZoom(!zoom); return; } if (gearLab && !e.repeat && e.code === 'KeyX') { switchSlot(); return; } if (gearLab && !e.repeat && e.code === 'KeyG') { throwGear(); return; } input.keys.add(e.code); if (e.code === 'KeyC' && !e.repeat && alive) crouch = !crouch; if (e.code === 'KeyR') reloadP(); if (e.code === 'KeyQ') useAbility(); if (e.code === 'Space') e.preventDefault();
  if (!alive && !$('cqSpawn').hidden) { if (e.code === 'ArrowRight') stepCar(1); else if (e.code === 'ArrowLeft') stepCar(-1); }
  if (!alive && e.code === 'Enter' && !$('cqDeploy').disabled) $('cqDeploy').click(); });
addEventListener('keyup', e => input.keys.delete(e.code));
const rover = roverLab ? createRoverPilot({ THREE, scene: S, hud: $('cqHud'), map, field: FLD, ground: gy,
  mobile: touch, clearInput: releaseInput, onFacing: yaw => { camYaw = yaw; } }) : null;
if (rover) {
  if (TEST) window.__stonefireRoverTest = rover.snapshot;
  rover.action.addEventListener('click', () => rover.toggle(P));
  addEventListener('keydown', e => {
    if (!alive || e.target.closest?.('input,textarea,select,summary')) return;
    if (['KeyZ', 'KeyC', 'KeyQ', 'KeyR', 'Space', 'KeyX', 'KeyG'].includes(e.code)) {
      // The local range has no combat controls. Leave buttons' Space activation alone.
      if (e.code === 'Space' && e.target.closest?.('button')) return;
      e.stopImmediatePropagation(); e.preventDefault();
    }
    if (e.code === 'KeyE' && !e.repeat && rover.toggle(P)) e.preventDefault();
  }, true);
  $('cqMenu').setAttribute('aria-label', 'Leave driving range');
  $('cqKeys').textContent = 'WASD move / drive · E enter / exit';
}

// ---------- player step: move relative to the camera, aim along the camera, fire with a small aim assist
const aimEnd = new THREE.Vector3(), aimO = new THREE.Vector3(), aimD = new THREE.Vector3(0, 0, -1), aimR = new THREE.Vector3(1, 0, 0), aimU = new THREE.Vector3(0, 1, 0), shotD = new THREE.Vector3();
let aimingAt = false;
const solidAt = (x, y, z) => K.solidAt(map, x, y, z);
let hmT = 0; function hitMark(kind) { const e = $('cqHitMark'); e.className = 'on' + (kind === 3 ? ' kill' : kind === 2 ? ' head' : kind === 1.5 ? ' sh' : ''); clearTimeout(hmT); hmT = setTimeout(() => { e.className = ''; }, kind === 3 ? 260 : 140); }
function playerStep(dt) {
  if (!alive) return;
  if (!P.alive && INC && swapsLeft > 0 && !net.guest && !st.over) {   // Enlisted: take over a living squadmate at once
    const u = I.swapTarget(st, P);
    if (u) { const was = u.name; swapsLeft--; I.takeOver(st, P, u); equipLoadout(); camYaw = P.yaw; hitFlash(); incMsg = { text: `⇄ Now ${was}`, title: `You took over ${was} (${K.CLASSES[P.cls].name}) · ${swapsLeft} swap${swapsLeft === 1 ? '' : 's'} left`, until: performance.now() + 3000 }; return; }
  }
  if (!P.alive) { alive = false; respawnAt = performance.now() + K.RESPAWN_S * 1000; hitFlash(); openSpawn(`You were taken down. ${st.tickets.p} reinforcements left.`); return; }
  const k = input.keys, fx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.mx, fz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) + input.my;
  if (rover?.update(P, fx, -fz, dt)) return;
  const l = Math.min(1, Math.hypot(fx, fz)), sp = K.speedOf(st, P);
  P.moving = l > .08;
  if (P.moving) { const n = Math.max(1, Math.hypot(fx, fz)), f = -fz / n, r = fx / n, step = sp * dt * l; [P.x, P.z] = K.pushOut(map, P.x + (Math.sin(camYaw) * f + Math.cos(camYaw) * r) * step, P.z + (-Math.cos(camYaw) * f + Math.sin(camYaw) * r) * step); }
  P.yaw = camYaw;
  if (roverLab) return;
  // PUBG-style gunplay (gunplay-core.mjs): bloom/recoil/sway tick, then shots leave the camera through the crosshair inside
  // the current spread circle and hit whatever capsule or cover the ray meets first (headshots, damage falloff)
  const weapon = K.weaponOf(P), gp = gunNow(), sight = G.sightOf(gp);
  const raise = G.raiseOf(gp);
  if (zoom) adsT = Math.min(raise, adsT + dt);
  G.tickAim(gp, AIM, dt); AIM.breathOn = zoom && (breathHold || k.has('ShiftLeft') || k.has('ShiftRight'));
  const adsUp = zoom && adsT >= raise * .7;
  curSpread = G.spreadNow(gp, AIM, { moving: P.moving, crouch, ads: adsUp }) * (P.focus ? .3 : 1);
  const foes = st.units.filter(v => v.side === 'e' && v.alive);
  // light aim assist: touch screens slow the look over an enemy (friction) and get a slightly wider hitbox (magnetism)
  if (touch && frames % 3 === 0) frictionOn = !!G.rayHit(aimO, aimD, foes, gy, weapon.range, { assist: .9 }).u;
  else if (!touch) frictionOn = false;
  const manual = fireHold.size > 0 || k.has('Space');
  const ready = P.cd <= 0 && P.reload <= 0 && P.mag > 0;
  const assistActive = !manual && !document.hidden && document.hasFocus() && !hud.hidden && !st.over
    && !CIN?.active && cloak?.status(st.t).phase !== 'active';
  const swung = assistActive && prefs.autoMelee && !P.rocket && P.reload <= 0 && HALO?.autoMelee();
  const auto = assistActive && !swung && (P.meleeT ?? -9) <= st.t + H.MELEE_CD - .32 && prefs.autoFire && ready && !P.rocket
    && cameraYaw === camYaw && cameraPitch === camPitch
    && G.reticleEnemy(aimO, aimD, st.units, P, gy, weapon.range, solidAt, v => K.los(map, P, v));
  if (frames % 4 === 0) { const u = auto || G.rayHit(aimO, aimD, foes, gy, weapon.range, { solid: solidAt }).u; aimingAt = !!u; HALO?.aimAt(u); }
  $('cqCross').classList.toggle('on', aimingAt);
  if ((manual || auto) && ready) {
    revealCloak();
    const rocket = P.rocket, focus = P.focus, type = rocket ? 'rocket' : fxType(P), pellets = rocket ? 1 : gp.pellets || 1;
    P.cd = weapon.rate; P.mag--; if (P.mag <= 0 && !HALO?.magOut()) P.reload = weapon.reload;
    HALO?.shotNoise(gp);   // the AI hears gunfire (suppressors carry less)
    let marked = 0;
    for (let i = 0; i < pellets; i++) {
      const [ox, oy] = G.sampleCone(curSpread, Math.random);
      shotD.copy(aimD).addScaledVector(aimR, ox).addScaledVector(aimU, oy).normalize();
      const res = G.rayHit(aimO, shotD, rocket ? [] : foes, gy, rocket ? 60 : weapon.range * 1.15, { assist: touch ? .12 : .04, solid: solidAt });
      aimEnd.set(res.point.x, res.point.y, res.point.z);
      if (rocket) { P.rocket = false; if (net.guest) { net.rocketRemote(aimEnd.x, aimEnd.z); boom(aimEnd.x, aimEnd.z); } else K.splash(st, P, aimEnd.x, aimEnd.z); }
      else if (BF && !res.u && res.point) { const t = BFC.activeObjectives(st).find(o => o.kind === 'destroy' && Math.hypot(res.point.x - o.x, res.point.z - o.z) < o.r + .6);
        if (t) { const dmg = weapon.dmg * (pellets > 1 ? 1.8 / pellets : 1); if (net.guest) net.queueObj(t.id, dmg); else BFC.hitObjective(st, t.x, null, t.z, dmg, 'p'); marked = Math.max(marked, 1); } }
      else if (res.u) { const v = res.u, d = Math.hypot(v.x - P.x, v.z - P.z), before = v.hp, shB = v.sh || 0;
        const dmg = K.playerDamage(st, P, v, d, res.head, gp, focus) / pellets * (pellets > 1 ? 1.8 : 1);
        if (net.guest) net.queueHit(v.id, dmg); else { K.hurt(st, v, dmg, P); v.sup = Math.min(K.SUP_MAX, (v.sup || 0) + .15 * (gp.supK || 1)); }
        marked = Math.max(marked, before > 0 && !v.alive ? 3 : res.head ? 2 : shB > 0 && v.hp >= before ? 1.5 : 1); /* 1.5 = the hit only took shield */ if (before > 0 && !v.alive) feed(`✖ ${v.name}${res.head ? ' · headshot' : ''}`); }
      if (i < 2 || pellets === 1) fireFx(P, type, aimEnd, !!res.u);
    }
    P.focus = false;
    if (marked) hitMark(marked);
    G.onFire(gp, AIM, { ads: adsUp, crouch });
  }
  if (P.mag <= 0 && P.reload <= 0) K.reload(P);
}
const feed = t => { st.feed.push({ t: st.t, text: t }); };
let hitT = 0; function hitFlash() { $('cqHit').classList.add('on'); clearTimeout(hitT); hitT = setTimeout(() => $('cqHit').classList.remove('on'), 120); }
let lastHp = P.hp;

// ---------- draw soldiers + guns
const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Eu = new THREE.Euler(), V1 = new THREE.Vector3(), One = new THREE.Vector3(1, 1, 1), GRIP = new THREE.Matrix4().makeTranslation(.2, 1.32, -.42);
// Incursion soldiers shoulder the rifle: grip ~30 cm ahead of the chest so the stock meets the shoulder (classic rig keeps the old hold)
if (SOLDIERS) GRIP.makeTranslation(.17, 1.33, -.26);
const sideCol = { p: new THREE.Color(POWER[me].css), e: new THREE.Color(POWER[foe].css) };
const axesY = new THREE.Vector3(0, 1, 0);
const RECOIL = new THREE.Matrix4(), RQ = new THREE.Quaternion(), RE = new THREE.Euler(), RV = new THREE.Vector3();
// Visually blend carry, walk, swap, recharge and recovery without affecting combat.
const visuals = new WeakMap(), action = {}, actionInput = {};
const playerGrip = createPlayerWeaponGrip(), playerHand = new THREE.Vector3(), playerSupport = new THREE.Vector3();
let playerHolding = false;
function stepWeaponVisual(u, dt, t) {
  const id = GUN_FOR(u), shot = fireT.get(u.id), age = shot ? t - shot.time : Infinity;
  const ready = u === P || u.target != null || age < 2;
  let v = visuals.get(u);
  if (!v) { v = { id, since: t - 1, gait: 0, phase: u.id * 2, ready: +ready, load: 0, settle: 0 }; visuals.set(u, v); }
  if (v.id !== id) { v.id = id; v.since = t; if (shot?.model !== id) fireT.delete(u.id); }
  v.gait = blendVisual(v.gait, u.moving ? 1 : 0, dt, 10);
  v.phase += dt * 9 * v.gait;
  v.ready = blendVisual(v.ready, +ready, dt, ready ? 18 : 6);
  stepRecharge(v, u.reload, u.reload > 0 ? K.weaponOf(u).reload : 0, id === 'plasma-pistol', dt);
}
function sampleHeld(u, t, sightBlend) {
  let shot = fireT.get(u.id);
  const model = GUN_FOR(u);
  if (shot?.model !== model) shot = null;
  const f = FXW.profile(shot?.type || fxType(u)), age = shot ? Math.max(0, t - shot.time) : Infinity;
  const v = visuals.get(u), compact = model === 'plasma-pistol';
  const r = 1 - (v?.ready ?? +(u === P || age < 2 || u.target != null));
  actionInput.recharge = v;
  actionInput.swapAge = t - (v?.since ?? t - 1); actionInput.move = v?.gait ?? 0; actionInput.phase = v?.phase ?? 0;
  actionInput.ads = sightBlend ?? (u === P ? (zoom ? 1 : 0) : (1 - r) * .4);
  actionInput.shotAge = age; actionInput.recovery = f.rec; actionInput.compact = compact;
  actionMotion(actionInput, action);
  action.r = r;
  return f;
}
function gunPose(u, t) {
  const f = sampleHeld(u, t), m = action, r = m.r, age = actionInput.shotAge, compact = actionInput.compact;
  const jit = f.shake && m.kick > .2 ? Math.sin(age * 145 + u.id * 3) * f.shake * m.kick * .5 : 0;
  const ma = u.meleeT ? st.t - (u.meleeT - H.MELEE_CD) : 9, sw = ma >= 0 && ma < .32 ? Math.sin(ma / .32 * Math.PI) : 0;
  const dip = m.load * (compact ? .55 : .37);
  RE.set(f.lift * m.kick - r * .55 - sw * .5 - dip - m.raise * .6 + m.bob * .045,
    jit + m.sway * .04, m.load * (compact ? .24 : -.26) + m.settle * .055);
  RQ.setFromEuler(RE);
  return RECOIL.compose(RV.set(m.sway * .032, -r * .12 + sw * .08 - dip * .22 - m.raise * .1 + m.bob * .025,
    f.kick * m.kick + r * .05 - sw * .45 + dip * .22 + m.raise * .09), RQ, One);
}
// world grip + fore-grip of a unit's gun as drawUnits places it (near-pool soldiers put their hands there)
const GM = new THREE.Matrix4(), GQ = new THREE.Quaternion(), GE = new THREE.Euler(), GV = new THREE.Vector3();
function weaponMatrix(u, yaw, t, out) {
  GE.set(0, -yaw, 0); GQ.setFromEuler(GE);
  const dip = !SOLDIERS ? 0 : u === P ? (crouch ? .4 : 0) : (crK.get(u.id) || 0) * .4;   // a crouching soldier rig (player or AI at cover) holds the rifle 40 cm lower (the player's camera drops the same)
  return out.compose(GV.set(u.x, gy(u.x, u.z) - dip, u.z), GQ, One).multiply(GRIP).multiply(gunPose(u, t));
}
function gripOf(u, grip, fore, t) {
  const id = GUN_FOR(u), socket = gunSockets.get(id);
  if (!gunIM.has(id)) return false;
  weaponMatrix(u, u.yaw, t, GM);
  grip.setFromMatrixPosition(GM);
  // Compact sidearms use a support hand under the firing hand; long models use
  // a forward support point within the model's visible receiver.
  if (id === 'plasma-pistol') fore.set(-.03, -.035, -.025);
  else fore.set(0, .01, Math.max(SOLDIERS ? -.21 : -9, (socket?.[2] || -.42) * .64));   // soldier rigs: support hand on the handguard within arm's reach
  fore.applyMatrix4(GM); return true;
}
const leanOf = (u, t) => { const shot = fireT.get(u.id), f = FXW.profile(shot?.type || fxType(u)), age = shot ? Math.max(0, t - shot.time) : 9; return age < f.rec * 4 ? -f.lift * .35 * Math.exp(-age / f.rec) : 0; };
// deploy-screen preview: the selected class soldier (your equipped avatar + that class's gun) on a slow turntable at the
// chosen spawn post, framed by cameraStep inside the empty #cqPreview cell of the deploy layout (Battlefront II class view)
const PV_GUN_S = new THREE.Vector3(1.7, 1.7, 1.7), PV = { id: -7, side: 'p', cls: 'trooper', x: 0, z: 0, yaw: 0, moving: false, alive: true, ai: false, gear: null, target: null };
function previewUnit(t) {
  if (alive || ended || peacefulVisit || $('cqSpawn').hidden) return null;
  const p = st.posts.find(q => q.id === spawnAt) || st.posts.find(q => q.own === 'p') || st.posts[1];
  PV.cls = K.CLASS_IDS[carIx] || P.cls; [PV.x, PV.z] = K.pushOut(map, p.x - 8, p.z + 9); PV.target = 1; /* just outside the post ring, clear of the squad */ PV.yaw = Math.sin(t * .35) * .7; return PV;
}
const eyeModeActive = () => alive && firstPerson();
// what a soldier rig shows (soldier-kit.mjs driveSoldier): gait + speed from the weapon visuals, rifle up when engaging, reload, crouch
function soldierState(u) {
  const v = visuals.get(u), gait = v?.gait ?? (u.moving ? 1 : 0);
  return { moving: gait, speed: gait * K.speedOf(st, u), sprint: u.buff === 'sprint' && u.buffT > st.t, crouch: u === P ? crouch : (crK.get(u.id) || 0) > .5,
    ready: u === P ? 1 : (v?.ready ?? 1), reload: u.reload > 0, reloadDur: K.weaponOf(u).reload, alive: u.alive, hp: u.hp };
}
function drawUnits(t) {
  let n = 0, nl = 0; const gunN = new Map();
  for (const asset of infantry.values()) asset.count = 0;
  const soldierBody = !!playerSoldier;   // Incursion soldier body for the player (soldier-kit.mjs) instead of the City avatar
  const equipped = soldierBody || playerLook.userData.defaultAvatar?.ready;
  const hidePlayer = !showVictor && eyeModeActive();
  playerLook.visible = !soldierBody && (alive || showVictor) && !!equipped && !hidePlayer;
  if (soldierBody) playerSoldier.root.visible = false;
  const pv = previewUnit(t), ddt = Math.min(.1, Math.max(0, t - (lastDraw || t))); lastDraw = t;
  for (const u of st.units) if (u.alive && !u.ghost) stepWeaponVisual(u, ddt, t);
  // AI crouch at cover (soldier-kit.mjs coverCrouch): eased weight for the rig, the rifle dip and the far crowd; a lower hitbox
  if (SOLDIERS) for (const u of st.units) if (u.ai && !u.ghost) {
    const v = visuals.get(u), tgt = u.alive && u.target != null ? st.units.find(q => q.id === u.target && q.alive) : null;
    const want = coverCrouch(u, map.rocks, tgt, t, v?.gait ?? (u.moving ? 1 : 0)) ? 1 : 0, k0 = crK.get(u.id) || 0, k = k0 + (want - k0) * (1 - Math.exp(-ddt * 9));
    crK.set(u.id, k); u.crouchH = k > .5 ? CROUCH_H : 0;
  }
  playerGrip.restore(); playerHolding = false;
  const near = !NEAR ? null : SOLDIERS ? NEAR.update(st.units.filter(u => u.ai && !u.ghost), C.position, ddt, soldierState, gy, (u, grip, fore) => gripOf(u, grip, fore, t))
    : NEAR.update(st.units.filter(u => u.ai && u.alive && !u.ghost), C.position, ddt, u => conquestInfantrySkin(u.side === 'p' ? me : foe, u.id), gy, (u, grip, fore) => gripOf(u, grip, fore, t));
  if (pv) playerLook.visible = !soldierBody && !!equipped;
  // a kill the near pool did not take (too far, or no free rig) falls in the far crowd where he was last seen alive
  if (SOLDIERS) for (const u of st.units) if (u.ai && !u.ghost) {
    const L = lastLive.get(u.id);
    if (u.alive) { if (L) { L.x = u.x; L.z = u.z; L.yaw = u.yaw; L.cls = u.cls; L.side = u.side; L.alive = true; } else lastLive.set(u.id, { x: u.x, z: u.z, yaw: u.yaw, cls: u.cls, side: u.side, alive: true }); }
    else if (L?.alive) { L.alive = false; if (!(u.hp > 0) && !near?.has(u.id) && fallen.length < FALL_CAP) fallen.push({ id: u.id, x: L.x, z: L.z, yaw: L.yaw, cls: L.cls, side: L.side, t0: t }); }
  }
  const list = [...(pv ? [pv] : []), ...st.units.filter(u => u.alive && !u.ghost && (u !== P || alive || showVictor)), ...net.peerUnits()].slice(0, MAXU);
  for (const u of list) {
    if (u === P && hidePlayer) continue;
    const y = gy(u.x, u.z), color = sideCol[u.side] || sideCol.p;
    if (u === P && rover?.mounted()) { playerLook.visible = false; if (soldierBody) playerSoldier.root.visible = false; continue; }
    const asset = u.ai && (infantry.get(conquestInfantrySkin(u.side === 'p' ? me : foe, u.id, SOLDIERS)) || infantry.get('army-officer') || infantry.values().next().value);
    if (soldierBody && ((u === P && (alive || showVictor)) || u === pv)) {
      const ps = playerSoldier; ps.root.visible = true; ps.root.position.set(u.x, y, u.z); ps.root.rotation.y = Math.PI - u.yaw;
      setSoldierClass(ps, KIT, u === pv ? pv.cls : P.cls);
      driveSoldier(ps, u, u === pv ? Math.min(.05, ddt) : ddt, u === pv ? { moving: 0, speed: 0, ready: .4, alive: true, hp: 100 } : soldierState(u), u === P || u === pv ? (q, grip, fore) => gripOf(q, grip, fore, t) : null);
      if (u === P) playerHolding = true;
    } else if ((u === P && equipped && (alive || showVictor)) || u === pv) {
      playerLook.position.set(u.x, y, u.z);
      playerLook.rotation.y = -u.yaw;
      const v = visuals.get(u);
      poseWalker(playerLook, v?.phase ?? t * 9, v?.gait ?? (u.moving ? 1 : 0), t, false, (v?.gait ?? 0) * K.speedOf(st, u));
      if (u === P && gripOf(u, playerHand, playerSupport, t)) {
        playerHolding = playerGrip.apply(playerLook, playerLook.userData.defaultAvatar, u.yaw, playerHand, playerSupport);
      }
    } else if (near?.has(u.id)) {
      /* full model from the near pool */
    } else if (asset) {
      Eu.set(leanOf(u, t), Math.PI - u.yaw, 0, 'YXZ'); Qt.setFromEuler(Eu);
      M4.compose(V1.set(u.x, y, u.z), Qt, One);
      asset.mesh.setMatrixAt(asset.count, M4);
      asset.mesh.setColorAt(asset.count, tmpC.set(0xffffff).lerp(color, SOLDIERS ? .32 : 0.55));
      // far crowd: cycle phase, walk blend, crouch blend, class kit + skin tone (infantry-model.mjs vatPose / look)
      asset.anim.setXYZW(asset.count++, t * 1.4 + u.id * .618, u.moving ? 1 : 0, asset.poses ? crK.get(u.id) || 0 : 0, asset.poses ? asset.look(SOLDIER_CLASSES.indexOf(classOf(u.cls)), toneOf(u.id)) : 0);
    } else {
      Eu.set(-leanOf(u, t), -u.yaw, 0, 'YXZ'); Qt.setFromEuler(Eu); M4.compose(V1.set(u.x, y, u.z), Qt, One);
      bodyIM.setMatrixAt(n, M4); bodyIM.setColorAt(n++, color);
      const sw = u.moving ? Math.sin(t * 9 + u.id) * .6 : 0;
      for (const side of [-1, 1]) { Eu.set(sw * side, -u.yaw, 0, 'YXZ'); Qt.setFromEuler(Eu); const off = V1.set(side * .12, 0, 0).applyAxisAngle(axesY, -u.yaw); M4.compose(V1.set(u.x + off.x, y + .86, u.z + off.z), Qt, One); legIM.setMatrixAt(nl++, M4); }
    }
    const gid = GUN_FOR(u), im = gunIM.get(gid);
    if (im) { const k = gunN.get(gid) || 0; if (k < MAXU) {
      if (u === pv) { Eu.set(.08, Math.PI / 2 + Math.sin(t * .6) * .35, 0); Qt.setFromEuler(Eu); M4.compose(V1.set(u.x + .95, y + 1.15 + Math.sin(t * 1.3) * .03, u.z - .25), Qt, PV_GUN_S); }   /* the class weapon on show beside the soldier */
      else weaponMatrix(u, u.yaw, t, M4);
      im.setMatrixAt(k, M4); gunN.set(gid, k + 1); } }
  }
  // far deaths: the crowd's baked death fall (pose -(1 + t/T)), then a moment on the ground
  for (let i = fallen.length - 1; i >= 0; i--) {
    const f = fallen[i], asset = infantry.get('infantry'), T = asset?.meta.deathSec || 2.5, age = t - f.t0;
    if (!asset?.poses || age > T + FALL_LIE || age < 0) { fallen.splice(i, 1); continue; }
    if (asset.count >= MAXU + FALL_CAP) continue;
    Eu.set(0, Math.PI - f.yaw, 0, 'YXZ'); Qt.setFromEuler(Eu); M4.compose(V1.set(f.x, gy(f.x, f.z), f.z), Qt, One);
    asset.mesh.setMatrixAt(asset.count, M4); asset.mesh.setColorAt(asset.count, tmpC.set(0xffffff).lerp(sideCol[f.side] || sideCol.p, .32));
    asset.anim.setXYZW(asset.count++, 0, 0, -(1 + Math.min(1, age / T)), asset.look(SOLDIER_CLASSES.indexOf(classOf(f.cls)), toneOf(f.id)));
  }
  // weapons dropped by fallen enemies (Halo pickups): the gun lying on its side where they fell
  for (const d of st.drops || []) { const gid = K.GUNS[d.side === 'p' ? me : foe][d.cls], im = gunIM.get(gid), k = gunN.get(gid) || 0; if (!im || k >= MAXU) continue;
    Eu.set(0, d.id * 2.4, Math.PI / 2, 'YXZ'); Qt.setFromEuler(Eu); M4.compose(V1.set(d.x, gy(d.x, d.z) + .07, d.z), Qt, One); im.setMatrixAt(k, M4); gunN.set(gid, k + 1); }
  for (const asset of infantry.values()) {
    asset.mesh.count = asset.count; asset.anim.needsUpdate = asset.mesh.instanceMatrix.needsUpdate = asset.mesh.instanceColor.needsUpdate = true;
  }
  bodyIM.count = n; legIM.count = nl; bodyIM.instanceMatrix.needsUpdate = legIM.instanceMatrix.needsUpdate = true; if (bodyIM.instanceColor) bodyIM.instanceColor.needsUpdate = true;
  for (const [id, im] of gunIM) { im.count = gunN.get(id) || 0; im.instanceMatrix.needsUpdate = true; }
}
// ---------- camera: persistent eye or shoulder view
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
// Shoulder mode stays third person at every zoom. First person stays at the eye and shows equipped optics when aiming.
// Aim rays still come from the current camera. Kill switch ?groundcam=0 keeps shoulder mode.
const pvBox = $('cqPreview');
let liveCameraMode = null, eyeCam = false;
let viewWeapon = null, viewAim = 0;
const viewScratch = new THREE.Vector3();
function drawViewWeapon(dt, t) {
  if (viewWeapon) viewWeapon.visible = false;
  if (!alive || !eyeCam || CIN?.active) { viewAim = 0; return; }
  viewAim = blendVisual(viewAim, zoom ? 1 : 0, dt, 15);
  if (zoom && G.scoped(sightNow().id) && !scopeEl.hidden) return;
  const src = gunIM.get(GUN_FOR(P));
  if (!src) return;
  if (!viewWeapon) {
    viewWeapon = new THREE.Mesh(src.geometry, src.material);
    viewWeapon.frustumCulled = false; viewWeapon.name = 'cq_view_weapon'; S.add(viewWeapon);
  }
  viewWeapon.geometry = src.geometry; viewWeapon.material = src.material;
  const fx = sampleHeld(P, t, viewAim);
  poseHeldProp(viewWeapon, C, null, viewScratch, action, fx, viewAim, actionInput.compact);
  viewWeapon.visible = true;
}
function cameraStep(dt) {
  if (!alive) liveCameraMode = null;
  if (!alive && !ended && !peacefulVisit && !$('cqSpawn').hidden && PV.x !== 0) {
    const r = pvBox.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    if (r.width > 40 && r.height > 40) {
      const gyy = gy(PV.x, PV.z), d = Math.max(2.4, 2.1 / (2 * Math.tan(FOV_WIDE * Math.PI / 360) * (r.height / H)));   // fill the preview cell's height
      camPos.set(PV.x + .3, gyy + 1.4, PV.z - d); C.position.copy(camPos); look.set(PV.x, gyy + .95, PV.z); C.lookAt(look);
      C.setViewOffset(W, H, (.5 - (r.left + r.width / 2) / W) * W, (.5 - (r.top + r.height / 2) / H) * H, W, H);
      if (Math.abs(C.fov - FOV_WIDE) > .01) C.fov = FOV_WIDE; C.updateProjectionMatrix(); return;
    }
  }
  if (C.view?.enabled) { C.clearViewOffset(); }
  const t = alive ? P : (st.posts.find(p => p.own === 'p') || st.posts[1]);
  const sight = alive ? sightNow() : G.SIGHTS.iron, ads = alive && zoom, fp = eyeModeActive(), k = ads ? Math.min(1, adsT / Math.max(.01, G.raiseOf(gunNow()))) : 0;
  const [swY, swP] = alive ? G.swayAt(gunNow(), AIM, performance.now() / 1000, fp && ads) : [0, 0];
  kickP *= Math.exp(-dt * 11); kickY *= Math.exp(-dt * 11);
  const vy = camYaw + AIM.ry + swY + kickY, vp = Math.max(-.85, Math.min(.65, camPitch + AIM.rp + swP + kickP));
  const y = gy(t.x, t.z), fx = Math.sin(vy), fz = -Math.cos(vy), rx = Math.cos(vy), rz = Math.sin(vy);
  const back = fp ? -.12 : 4.2 + (2.0 - 4.2) * k, side = fp ? 0 : .8 + (.62 - .8) * k, up = fp ? 1.62 - (crouch ? .45 : 0) : 2.2 + (1.85 - 2.2) * k - (crouch ? .4 : 0);
  const want = alive ? V1.set(t.x - fx * back * Math.cos(vp) + rx * side, y + up - Math.sin(vp) * (fp ? 0 : 3.2 * (back / 4.2)), t.z - fz * back * Math.cos(vp) + rz * side) : V1.set(t.x + 30 * Math.cos(performance.now() / 9000), y + 26, t.z + 30 * Math.sin(performance.now() / 9000));
  want.y = Math.max(want.y, gy(want.x, want.z) + .6);
  let clipped = false;
  if (alive && !fp) {
    // Contract the camera boom before existing cover; don't interpolate through it.
    const ey = y + 1.62 - (crouch ? .4 : 0);
    for (let i = 1; i <= 20; i++) {
      const f = i / 20;
      if (!solidAt(t.x + (want.x - t.x) * f, ey + (want.y - ey) * f, t.z + (want.z - t.z) * f)) continue;
      clipped = true;
      const safe = (i - 1) / 20;
      want.set(t.x + (want.x - t.x) * safe, ey + (want.y - ey) * safe, t.z + (want.z - t.z) * safe);
      break;
    }
  }
  const snap = alive && (clipped || liveCameraMode !== prefs.perspective || (!fp && solidAt(camPos.x, camPos.y, camPos.z)));
  if (alive) liveCameraMode = prefs.perspective;
  camPos.lerp(want, snap ? 1 : 1 - Math.exp(-dt * (alive ? (fp ? 40 : 14) : 2))); C.position.copy(camPos);
  if (alive) look.set(t.x + fx * 30 * Math.cos(vp), y + (fp ? up : 1.6) + Math.sin(vp) * 30, t.z + fz * 30 * Math.cos(vp)); else look.set(t.x, y, t.z);
  C.lookAt(look);
  aimO.copy(C.position); aimD.subVectors(look, C.position).normalize(); aimR.set(rx, 0, rz); aimU.crossVectors(aimR, aimD).normalize();
  cameraYaw = camYaw; cameraPitch = camPitch;
  eyeCam = fp;
  const fov = ads ? FOV_WIDE + ((fp ? sight.fov : FOV_SHOULDER) - FOV_WIDE) * k : FOV_WIDE;
  if (Math.abs(C.fov - fov) > .01) { C.fov += (fov - C.fov) * (1 - Math.exp(-dt * 18)); C.updateProjectionMatrix(); }
  scopeHud(ads, sight, k, fp);
}
// crosshair ticks follow the real spread; red dot / ACOG chevron / black sniper scope overlay when aimed
const ticks = $('cqTicks'), scopeEl = $('cqScope');
let lastHud = '';
function scopeHud(ads, sight, k, fp) {
  const ov = fp && ads && k > .65 ? sight.overlay : null, gap = Math.tan(curSpread * Math.PI / 180) / Math.tan(C.fov * Math.PI / 360) * innerHeight / 2;
  const label = fp ? sight.label : "Zoom";
  const key = label + (ov || '-') + Math.round(gap) + (zoom ? 1 : 0) + (alive ? 1 : 0);
  if (key === lastHud) return; lastHud = key;
  scopeEl.className = ov || ''; scopeEl.hidden = !ov;
  ticks.hidden = !alive || ov === 'scope' || ov === 'acog'; ticks.style.setProperty('--g', Math.max(3, Math.min(160, gap)).toFixed(0) + 'px');
  $('cqCross').classList.toggle('hide', ov === 'scope' || ov === 'acog');
  zoomBtn.textContent = label; zoomBtn.setAttribute('aria-label', fp ? 'Aim down sights (Z)' : 'Shoulder zoom (Z)'); breathBtn.hidden = !(ov === 'scope' && touch);
}

// ---------- co-op over the space presence socket (zone gc:<sector>:<faction>)
const net = (() => {
  const on = Q.get('coop') !== '0' && token !== 'x';
  let ws = null, id = null, open = false, peers = new Map(), hostId = null, sendT = 0, snapT = 0, lastSnap = 0, hitT = 0; const hitQ = new Map(), nadeT = new Map();
  const zone = BF ? `gc:${sector}:${me}:bf${INV ? 'i' : 'g'}` : `gc:${sector}:${me}`;   // Battlefront phases get their own rooms (server BATTLEFRONT_ZONES)
  const objQ = new Map(); let strikeQ = null, snapGap = .25, snapsSent = 0; const rows = new Map();   // snapshot clock is wall time (slow frames must not starve guests)
  // the server takes websocket frames of at most 512 bytes (server.js maxPayload), so a big snapshot (Battlefront fields up to
  // 40 soldiers) goes out as unit chunks {k:'u'} followed by the head {k:'s'} (posts, tickets, the rest of the units, bf state);
  // guests merge the chunks by unit id. Snapshot rate drops with the chunk count (≤ 4 frames/s under the relay's 6/s).
  const FRAME = 470, fits = o => JSON.stringify({ t: 'gc', d: o }).length <= FRAME;
  function splitSnap(s) {
    const u = s.u.slice(), head = { ...s, u: [], nd: (s.nd || []).slice(0, 3), dr: (s.dr || []).slice(0, 3) };
    while (!fits({ k: 's', s: head }) && (head.dr.length || head.nd.length)) { if (head.dr.length) head.dr.pop(); else head.nd.pop(); }
    while (u.length) { head.u.push(u[0]); if (!fits({ k: 's', s: head })) { head.u.pop(); break; } u.shift(); }
    const out = []; let c = [];
    for (const a of u) { c.push(a); if (!fits({ k: 'u', u: c })) { c.pop(); out.push({ k: 'u', u: c }); c = [a]; } }
    if (c.length) out.push({ k: 'u', u: c });
    out.push({ k: 's', s: head }); return out;
  }
  function url() { const u = new URL(location.origin); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; u.pathname = '/'; u.searchParams.set('mode', 'space');
    try { const g = localStorage.getItem('bc_npc_guest'); if (g) u.searchParams.set('guest', g); const t = localStorage.getItem('bcToken'); if (t) u.searchParams.set('token', t); } catch {} return u.toString(); }
  function connect() {
    if (!on || ws) return; try { ws = new WebSocket(url()); } catch { return; }
    ws.onopen = () => { open = true; }; ws.onclose = () => { ws = null; open = false; peers.clear(); setTimeout(connect, 4000); }; ws.onerror = () => {};
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t !== 'space') return;
      if (m.e === 'hello') id = m.id;
      else if (m.e === 'snap' && m.zone === zone) { const seen = new Set(); for (const q of m.peers || []) { seen.add(q.id); const o = peers.get(q.id) || { id: q.id, x: q.x, z: q.z, yaw: q.yaw }; Object.assign(o, { tx: q.x, tz: q.z, tyaw: q.yaw, a: q.a, n: q.n, hp: q.y, seen: performance.now() }); peers.set(q.id, o); } for (const k of [...peers.keys()]) if (!seen.has(k)) peers.delete(k); }
      else if (m.e === 'gc') onGc(m.from, m.d); };
  }
  const send = d => { if (open && ws.readyState === 1 && ws.bufferedAmount < 32000) ws.send(JSON.stringify({ t: 'gc', d })); };
  const isHost = () => !open || id === null || [...peers.keys()].every(k => k > id);
  function onGc(from, d) {
    if (!d || typeof d !== 'object') return;
    if (d.k === 'u' && !isHost() && from < id && Array.isArray(d.u)) { const t = performance.now(); for (const a of d.u.slice(0, 24)) if (Array.isArray(a)) rows.set(a[0], [a, t]); }
    else if (d.k === 's' && !isHost() && from < id && d.s && Array.isArray(d.s.u)) { const t = performance.now(); for (const a of d.s.u) if (Array.isArray(a)) rows.set(a[0], [a, t]);
      for (const [k, v] of rows) if (t - v[1] > 2500) rows.delete(k);
      K.applySnapshot(st, { ...d.s, u: [...rows.values()].map(v => v[0]) }); if (BF) BFC.applyFrontSnapshot(st, d.s.bf); lastSnap = t; paintPosts(); }
    else if (d.k === 'o' && isHost() && BF && Array.isArray(d.o)) { if (!peers.get(from)) return; for (const [tid, dmg] of d.o.slice(0, 6)) { const t = st.bf.targets.get(String(tid)); if (t && !t.dead) BFC.hitObjective(st, t.x, null, t.z, Math.max(0, Math.min(120, +dmg || 0)), 'p'); } }
    else if (d.k === 'b' && isHost() && BF) { const g = peers.get(from); if (g && Math.hypot(+d.x - g.x, +d.z - g.z) <= 150) BFC.callStrike(st, +d.x, +d.z, 'player'); }
    else if (d.k === 'h' && isHost() && Array.isArray(d.h)) { const shooter = peers.get(from); if (!shooter) return; const by = { name: shooter.n || 'Ally', kills: 0, ai: false };
      for (const [uid, dmg] of d.h.slice(0, 12)) { const v = st.units.find(u => u.id === uid && u.ai); if (v && Math.hypot(v.x - shooter.x, v.z - shooter.z) <= 125) K.hurt(st, v, Math.max(0, Math.min(90, +dmg || 0)), by); } }
    else if ((d.k === 'a' || d.k === 'r') && isHost()) { const g = st.units.find(u => u.ghost && u.id === 1000 + from); if (!g) return;
      if (d.k === 'r' && Math.hypot(+d.x - g.x, +d.z - g.z) <= 40) K.splash(st, g, +d.x, +d.z);
      if (d.k === 'a' && ['supply', 'rally'].includes(d.ab)) { g.cls = d.ab === 'supply' ? 'engineer' : 'officer'; g.abT = 0; K.ability(st, g); } }
    else if (d.k === 'd' && d.to === id && alive) K.hurt(st, P, Math.max(0, Math.min(45, +d.dmg || 0)), null);
    else if (d.k === 'n' && isHost() && st.halo) { const g = st.units.find(u => u.ghost && u.id === 1000 + from), now = performance.now(); if (!g || (nadeT.get(from) || 0) > now) return; nadeT.set(from, now + 1500);   // a guest's grenade (rate-limited)
      g.nades = 1; H.throwNade(st, g, +d.yaw || 0, Math.max(-.2, Math.min(.9, +d.p || 0)), 15, 1.5); }
  }
  return {
    get guest() { return open && !isHost(); }, get snapsSent() { return snapsSent; }, get host() { return isHost(); }, get peers() { return peers; }, get id() { return id; }, connect,
    coopText: () => !on ? '' : open ? (peers.size ? `Co-op: ${peers.size} ${POWER[me].short.toLowerCase()} pilot${peers.size > 1 ? 's' : ''} in this battle${isHost() ? ' · you run the AI' : ''}` : 'Co-op room open · same-faction pilots who start this battle join you') : 'Co-op: connecting…',
    // guest shots at AI are resolved locally by the gunplay ray (same rules); the host applies the damage
    // guest hits are batched (≤ 4 frames/s, under the relay's 6/s cap): [[unit id, damage], …]
    queueHit(id, dmg) { dmg = Math.round(Math.max(0, Math.min(90, dmg))); if (dmg) hitQ.set(id, (hitQ.get(id) || 0) + dmg); },
    rocketRemote(x, z) { send({ k: 'r', x: +x.toFixed(1), z: +z.toFixed(1) }); },
    queueObj(tid, dmg) { objQ.set(tid, (objQ.get(tid) || 0) + Math.round(Math.max(0, Math.min(120, dmg)))); },
    strikeRemote(x, z) { strikeQ = { k: 'b', x: +x.toFixed(1), z: +z.toFixed(1) }; },
    abRemote(ab) { send({ k: 'a', ab }); },
    nadeRemote(yaw, p) { send({ k: 'n', yaw: +yaw.toFixed(3), p: +p.toFixed(3) }); },
    peerUnits: () => [...peers.values()].map(o => ({ id: 1000 + o.id, side: 'p', cls: 'trooper', x: o.x, z: o.z, yaw: o.yaw || 0, moving: !!o.a, alive: true })),
    step(dt) {
      if (!on) return; connect(); if (id !== null) st.selfGhost = 1000 + id;
      for (const o of peers.values()) { const k = 1 - Math.exp(-dt * 8); o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.yaw = o.tyaw; }
      if ((sendT += dt) >= .2 && open) { sendT = 0; ws.send(JSON.stringify({ t: 'st', zone, x: alive ? P.x : 0, y: alive ? P.hp : 0, z: alive ? P.z : 0, yaw: P.yaw, pitch: 0, a: P.moving ? 1 : 0, n: P.name })); }
      if (isHost() && peers.size && performance.now() - snapT >= snapGap * 1000) { snapT = performance.now(); snapsSent++; const s = K.snapshot(st); if (BF) s.bf = BFC.frontSnapshot(st); const parts = splitSnap(s); snapGap = .25 * parts.length; for (const m of parts) send(m); }
      if (!isHost() && (hitQ.size || objQ.size || strikeQ) && (hitT += dt) >= .25) { hitT = 0; if (hitQ.size) send({ k: 'h', h: [...hitQ].slice(0, 12) }); else if (objQ.size) { send({ k: 'o', o: [...objQ].slice(0, 6) }); objQ.clear(); } else { send(strikeQ); strikeQ = null; } hitQ.clear(); }
      // host: human allies count for captures and AI targeting as ghost units on side p
      if (isHost()) { st.units = st.units.filter(u => !u.ghost); for (const o of peers.values()) if (o.hp > 0) { const g = { id: 1000 + o.id, side: 'p', cls: 'trooper', ai: false, ghost: true, x: o.x, z: o.z, yaw: o.yaw, hp: 100, alive: true, moving: !!o.a, name: o.n || 'Ally', kills: 0, deaths: 0, caps: 0, cd: 0, mag: 30, reload: 0, abT: 0, buff: null, buffT: 0 }; st.units.push(g); }
        K.setHumans(st, 1 + peers.size); }   // real players take AI slots on our side
    },
    // host: AI damage dealt to a ghost (another human) goes to that player
    ghostHits() { if (!isHost()) return; for (const g of st.units) if (g.ghost && g.hp < 100) { send({ k: 'd', to: g.id - 1000, dmg: Math.round(100 - Math.max(0, g.hp)) }); } },
    lastSnap: () => lastSnap,
  };
})();

// ---------- Halo-style combat, player side (halo-player.mjs): shields, melee, grenades, pickups, aim marking
if (HALO_ON && !peacefulVisit) HALO = mountHalo({ S, st, P, C, gy, touch, gearLab, FXW, net, feed, hitMark, alive: () => alive, manualTouchMelee: () => !prefs.autoMelee, onAttack: revealCloak, yaw: () => camYaw, pitch: () => camPitch, kick: k => { kickP += k; kickY += (Math.random() - .5) * k; },
  foeName: d => `${POWER[d.side === 'p' ? me : foe].short} ${K.CLASSES[d.cls].name}`, ownName: () => K.CLASSES[P.cls].name, onSwap: () => renderHud() });
// ---------- loop
let last = performance.now(), ended = false, frames = 0;
const stats = { draws: [], fps: [] };
let camOv = null;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; frames++;
  if (roverLab) {
    // Reuse the viewport and input, but never step war or scoring logic in the range.
    st.t += dt; playerStep(dt); drawUnits(now / 1000); cameraStep(dt); R.render(S, C);
    return;
  }
  net.step(dt);
  playerStep(dt); HALO?.step(dt); DRESSART?.update(now / 1000);
  if (cloak && (!P.alive || cloakAtPost())) revealCloak();
  cloakHud?.paint();
  if (!net.guest) { CMD?.update(dt); K.step(st, dt); net.ghostHits(); }
  else { st.t += dt; if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { P.reload = 0; P.mag = K.weaponOf(P).mag; } } else if (P.cd > 0) P.cd -= dt; if (BF) BFC.tickGuestStrikes(st); }
  if (BF) { BFART.update(now / 1000, st); bfFx(); }
  if (gearLab) K.tickSandboxThrow(st, P);
  HALO?.draw(dt);
  if (st.booms?.length) { for (const b of st.booms) if (!b.drawn) { b.drawn = true; boom(b.x, b.z); } }
  if (P.hp < lastHp && alive) hitFlash(); lastHp = P.hp;
  consumeShots(); FXW.update(dt);
  for (let i = 0; i < TR; i++) if (trLife[i] > 0) { trLife[i] -= dt; if (trLife[i] <= 0) trPos.fill(0, i * 6, i * 6 + 6); }
  trGeo.attributes.position.needsUpdate = trGeo.attributes.color.needsUpdate = true;
  if (frames % 6 === 0) paintPosts();
  drawUnits(now / 1000); if (!CIN?.step(dt) && !phaseCam(dt)) cameraStep(dt);
  drawViewWeapon(dt, now / 1000);
  drawShieldLooks(now / 1000);
  if (camOv) { C.position.fromArray(camOv.p); C.lookAt(...camOv.t); }   // test hook only (?conquesttest=1 view())
  R.render(S, C);
  if (frames % 4 === 0) renderHud();
  BFHUD?.drawPins();
  if (frames % 30 === 0) { stats.draws.push(R.info.render.calls); stats.fps.push(Math.round(1 / Math.max(dt, 1e-3))); if (stats.draws.length > 40) { stats.draws.shift(); stats.fps.shift(); } }
  if (st.over && !ended) finish(st.over);
}
// ---------- end of battle: report once (server validates the token, battle length and caps), show the result
async function finish(over) {
  if (BF && over.why === 'phase' && !ended) return phaseBreak(over);
  if (ended) return; ended = true; st.over = st.over || over; alive = false; hud.hidden = true; $('cqSpawn').hidden = true; releaseInput();
  const won = over.win === 'p'; $('cqEnd').hidden = false;
  if (won && CIN && deployedOnce) { showVictor = P.alive; CIN.victory(P.alive ? P : st.posts[1], () => { showVictor = false; }); }   // the end card waits under the scene (CSS)
  $('cqEndTitle').textContent = won ? 'Victory' : 'Defeat';
  $('cqEndSub').textContent = `${siteName()} · ${over.why === 'tickets' ? (won ? 'the enemy ran out of reinforcements' : 'your reinforcements ran out') : over.why === 'posts' ? (won ? 'every post is yours' : 'all posts lost') : over.why === 'left' ? 'you left the field' : over.why === 'objectives' ? 'every objective complete: the assault is won' : 'time ran out'} · tickets ${st.tickets.p} / ${BF ? BFC.ticketText(st.tickets.e) : st.tickets.e} · ${P.kills} kills`;
  // medals (BF2-style end screen awards; cosmetic, computed here)
  if (!gearLab && deployedOnce) { const xp = L.xpFor({ kills: P.kills, caps: P.caps, won }); prefs.xp[P.cls] = (prefs.xp[P.cls] | 0) + xp; savePrefs(prefs); $('cqEndSub').textContent += ` · +${xp} ${K.CLASSES[P.cls].name} weapon XP`; }   // weapon XP for the class you ended on (device-local, in-game only)
  const md = K.medals(st, P), mbox = $('cqMedals'); mbox.replaceChildren(...md.map(m => { const e = document.createElement('span'); e.textContent = m; return e; }));
  const w = $('cqEndWar');
  if (!token) { w.textContent = BF ? 'Practice assault (not recorded). Assaults launched from a contested sector in space move the war map.' : INC ? 'Practice incursion (not recorded). Incursions launched from a contested sector in space move the war map.' : 'Practice battle (not recorded). Ground assaults from a contested sector in space move the war map.'; enableOrbitReturn(sector); return; }
  w.textContent = 'Reporting to fleet command…';
  try {
    const { op, why } = await import('../space/gof-net.mjs');
    const r = await op({ op: 'war-battle-end', token, won, kills: P.kills, caps: P.caps });
    if (r.ok) { const x = r.result, rn = `+${x.renown} renown (${x.total})${INC ? ' · party ' + (1 + I.party(st, P).length) + ' strong' : ''}`, nu = K.CLASS_IDS.filter(c => !K.unlocked(c, renown) && K.unlocked(c, x.total)).map(c => K.CLASSES[c].name);
      renown = x.total;
      w.textContent = (x.practice ? `Practice · ${rn}` : x.won ? `+${x.xp} war XP · +${x.inf} influence in ${SECTORS[sector][0]}${x.flip ? ' · the sector is now held by ' + POWER[x.flip.to].name : ''} · ${rn}` : `+${x.xp} war XP · ${POWER[foe].name} gained ground in ${SECTORS[sector][0]} · ${rn}`) + (nu.length ? ` · Unlocked: ${nu.join(', ')}` : ''); }
    else w.textContent = why(r.reason);
    if(r.ok&&r.result?.secured) w.textContent+=' · Outpost open: revisit from orbit to upgrade the market and mine.';
  } catch { w.textContent = 'Fleet command unreachable: result not recorded.'; }
  finally { enableOrbitReturn(sector); }
}
// ---------- Battlefront phase break: the layer above/below changes (generator down → the flagship invasion; reactor down →
// back to the planet with the enemy's reinforcements cut). A title card over a slow orbit of what just fell, then the next map.
let phaseCs = null, phaseAt = null, bfFxSeen = 0;
function phaseCam(dt) {
  if (!phaseCs) return false;
  if (!phaseCs.step(dt)) return false;
  const a = phaseAt.a0 + phaseCs.k * 1.4, p = INV ? csOrbit(phaseAt, a, 17 - phaseCs.k * 3, 4.5 + phaseCs.k * 2) : csOrbit(phaseAt, a, 26 - phaseCs.k * 6, 12 + phaseCs.k * 8);   // under the deck ceiling inside the flagship
  C.position.set(p.x, p.y, p.z); C.lookAt(phaseAt.x, phaseAt.y + 3, phaseAt.z); return true;
}
function phaseBreak(over) {
  ended = true; alive = false; hud.hidden = true; $('cqSpawn').hidden = true; releaseInput();
  campSave();
  const href = BFC.nextPhaseUrl(location.href, over, st.bf.link, campId), toShip = over.next === 'invasion';
  const wreck = [...st.bf.targets.values()].filter(t => t.dead).pop() || P;
  phaseAt = { x: wreck.x, y: gy(wreck.x, wreck.z), z: wreck.z, a0: camYaw + Math.PI };
  const go = () => { phaseCs = null; location.assign(href); };
  phaseCs = playCutscene({ id: 'bf-' + over.next, full: 6, short: 3, title: toShip ? 'SHIELDS DOWN' : 'REACTOR CRITICAL', sub: toShip ? `The ${shipName()} is open · boarding party launching` : `The ${shipName()} is breaking up · back to the surface: their reinforcements are cut`, titleAt: .15, bodyClass: 'cq-cut', force: true, onEnd: go });
  if (!phaseCs) { if (!net.peers.size || net.guest) go(); else { const n0 = net.snapsSent, t0 = performance.now(), wait = () => net.snapsSent >= n0 + 2 || performance.now() - t0 > 5000 ? go() : setTimeout(wait, 200); wait(); } }   // co-op host: two snapshots carry the break to the guests first
  if (TEST) window.__bfNext = href;
}
// destroyed objectives + strikes: explosions from the weapon-FX flash pool (0 draws)
function bfFx() {
  const L = st.bf.fx; for (let i = 0; i < L.length; i++) { const f = L[i]; if (f.seenAt) continue; f.seenAt = performance.now();
    BV.set(f.x, gy(f.x, f.z) + 1.2, f.z); FXW.explode(BV, f.k === 'strike' ? 9 : Math.max(6, (f.r || 3) * 2)); if (f.k === 'wreck') { BV.y += 3; FXW.explode(BV, 7); } bfFxSeen++; }
}
$('cqAgain').onclick = () => { const u = new URL(location.href); if (BF) for (const k of ['phase', 'stage', 'link', 'camp']) u.searchParams.delete(k); u.searchParams.delete('token'); u.searchParams.delete('defend'); u.searchParams.delete('bonus'); location.replace(u.href); };

// ---------- warm programs, then show the spawn screen
(async () => {
  await Promise.race([gunsLoad, new Promise(r => setTimeout(r, 8000))]);
  const hidden = []; S.traverse(o => { if (o.isInstancedMesh && o.count === 0) { hidden.push([o, o.count]); o.count = 1; } });
  try { await R.compileAsync(S, C); } catch {} for (const [o, n] of hidden) o.count = n;
  $('cqLoading').hidden = true;
  if(peacefulVisit){
    const center=st.posts[1], y=gy(center.x,center.z);
    const terrainPost=new THREE.Group();S.add(terrainPost);
    function drawSite(v){
      for(const o of [...terrainPost.children]){terrainPost.remove(o);o.geometry.dispose();o.material.dispose();}
      const block=(x,z,h,color)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(4,h,4),new THREE.MeshStandardMaterial({color,roughness:.7}));b.position.set(x,gy(x,z)+h*.5,z);terrainPost.add(b);};
      block(center.x-5,center.z,2+1.7*v.post,0x629cc6);
      block(center.x+5,center.z,2+1.7*v.mine,0xe29b51);
      R.render(S,C);
    }
    C.position.set(center.x+22,y+25,center.z+26);C.lookAt(center.x,y,center.z);R.render(S,C);
    mountOutpostPanel({sector,name:SECTORS[sector][0],visit:peacefulVisit,orbit:Q.get('orbit'),draw:drawSite});
    return;
  }
  spawnAt = K.spawnPosts(st, 'p')[0]?.id || null; openSpawn(); requestAnimationFrame(frame); loadMeta();
})();
if (TEST) window.__conquest = { st, P, net, stats,
  // Battlefront test hooks (?conquesttest=1): state, finish the current stage, call a strike, HUD text
  bf: () => BF ? { phase: BFK, stage: st.bf.stage, stages: st.bf.stages.length, link: BFC.linkStr(st.bf.link), cut: st.bf.cut, air: st.bf.air, tickets: { ...st.tickets }, objectives: BFC.activeObjectives(st), strikes: st.bf.strikes.length, fx: bfFxSeen, cap: st.cap, onDuty: { p: st.units.filter(u => u.side === 'p' && !u.bench).length, e: st.units.filter(u => u.side === 'e' && !u.bench).length }, alive: { p: st.units.filter(u => u.side === 'p' && u.alive).length, e: st.units.filter(u => u.side === 'e' && u.alive).length }, strategy: CMD?.stats?.(), roles: [...new Set(st.units.filter(u => u.ai && !u.bench && u.bfRole).map(u => u.side + ':' + u.bfRole))], hud: BFHUD?.stats(), art: BFART?.stats(), zone: BF ? `gc:${sector}:${me}:bf${INV ? 'i' : 'g'}` : null, next: window.__bfNext || null, over: st.over } : null,
  bfClear: () => { if (!BF) return false; for (const o of BFC.activeObjectives(st)) { if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); p.own = 'p'; p.prog = 1; for (const u of st.units) if (u.side === 'e' && u.alive && Math.hypot(u.x - p.x, u.z - p.z) < K.RING * 1.6) K.hurt(st, u, 999, P); } else BFC.hitObjective(st, o.x, null, o.z, 1e6, 'p'); } return true; },
  bfStrike: (x, z) => BF ? BFC.callStrike(st, x ?? P.x, z ?? P.z - 20, 'player') : false, dress: () => DRESSART ? { ...DRESSART.stats(), fog: [S.fog.near, S.fog.far] } : null, view: (p, t) => { camOv = p ? { p, t } : null; }, gy,
    perf: n => new Promise(res => { R.info.autoReset = false; R.info.reset(); const f0 = frames; const chk = () => { if (frames - f0 >= n) { const k = frames - f0, o = { calls: +(R.info.render.calls / k).toFixed(1), tris: Math.round(R.info.render.triangles / k), programs: R.info.programs.length, frames: k }; R.info.autoReset = true; res(o); } else setTimeout(chk, 50); }; chk(); }), incursion: () => ({ on: INC, name: incName, terrain, br: brScale, swaps: swapsLeft, squad: P.squad, lead: !!P.lead, party: I.party(st, P).map(u => ({ name: u.name, alive: u.alive, cls: u.cls })), crit: critMsg, msg: incMsg }), K, aimZoom: () => ({ zoom, auto: prefs.autoFire, yaw: camYaw, fov: C.fov, position: C.position.toArray() }), cmd: () => CMD?.stats() || null, ability: useAbility, pick: pickClass, step: stepCar, get renown() { return renown; }, set renown(v) { renown = v; drawClasses(); }, get token() { return token; }, deploy: () => $('cqDeploy').click(), finish, aim: (yaw, pitch = camPitch) => { camYaw = yaw; camPitch = pitch; AIM.rp = AIM.ry = 0; }, tp: (x, z) => { [P.x, P.z] = K.pushOut(map, x, z); }, fire: on => { if (on) fireHold.add('test'); else fireHold.delete('test'); }, guns: () => [...gunIM.keys()], gun: () => ({ ...AIM, spread: curSpread, sight: sightNow().id, ads: zoom, adsT, crouch, fov: C.fov, scope: scopeEl.className }), crouch: on => { crouch = !!on; }, breath: on => { breathHold = !!on; }, fx: () => FXW.stats(), preview: () => ({ pv: previewUnit(performance.now() / 1000), ready: !!playerLook.userData.defaultAvatar?.ready, vis: playerSoldier ? playerSoldier.root.visible : playerLook.visible, ended, alive }), shots: () => (st.shots || []).length, aimOn: () => st.aim !== false, near: () => NEAR?.stats() || null, soldiers: () => ({ on: SOLDIERS, kit: !!KIT, player: playerSoldier ? { visible: playerSoldier.root.visible, cls: playerSoldier.cls, tris: KIT.tris[playerSoldier.cls] } : null, near: NEAR?.stats() || null, msaa: R.getContextAttributes()?.antialias, grow: crowdGrow.value.toArray(), crouched: [...crK].filter(([, k]) => k > .5).map(([id]) => id), fallen: fallen.map(f => ({ id: f.id, age: +(lastDraw - f.t0).toFixed(2) })), crowdPoses: !!infantry.get('infantry')?.poses }), cine: () => CIN && { active: CIN.active, kind: CIN.kind, ship: !!CIN.ship, shipVisible: !!CIN.ship?.visible, fov: C.fov, cam: C.position.toArray().map(v => +v.toFixed(1)), shipAt: CIN.ship ? CIN.ship.position.toArray().map(v => +v.toFixed(1)) : null, shipSize: CIN.ship ? new THREE.Box3().setFromObject(CIN.ship).getSize(new THREE.Vector3()).toArray().map(v => +v.toFixed(1)) : null }, skipCine: () => CIN?.skip(), halo: () => HALO && { ...HALO.state(), melee: HALO.melee, nade: HALO.nade, pick: HALO.pick }, vatBroken: () => vatBroken, modelSockets: () => Object.fromEntries(gunSockets), crowdDetail: () => [...infantry.values()].map(a => ({ count: a.mesh.count, still: a.mesh.material.customProgramCacheKey() !== 'vat-soldier' })), weaponPose: () => {
  const matrix = weaponMatrix(P, P.yaw, lastDraw, new THREE.Matrix4()).toArray();
  return { holding: playerHolding, ...visuals.get(P), ...action, matrix, first: !!viewWeapon?.visible };
}, models: () => ({ player: playerLook.userData.avatarSkin.model, body: playerSoldier ? 'soldier' : 'avatar', playerVisible: playerSoldier ? playerSoldier.root.visible : playerLook.visible, infantry: [...infantry.values()].reduce((n, a) => n + a.mesh.count, 0), cast: Object.fromEntries([...infantry].map(([id, a]) => [id, a.mesh.count])), fallback: bodyIM.count }), get alive() { return alive; } };

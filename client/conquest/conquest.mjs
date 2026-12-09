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
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './conquest-core.mjs';
import { createCommander } from './commander.mjs';
import { buildPlayerWalker, poseWalker, setWalkerModel } from '../js/walker.js';
import { getPlayerModel } from '../js/player-model-choice.mjs';
import { hydrateWardrobe } from '../js/wardrobe-state.mjs';
import { loadConquestInfantry, conquestInfantryRoster, conquestInfantrySkin } from './infantry-model.mjs';
import { enableOrbitReturn } from './orbit-result.mjs';
import { mountOutpostPanel } from './outpost-panel.mjs';
import { mountConquestLandmarks } from './landmarks.mjs';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const OFF = Q.get('conquest') === '0';
const POWER = { league: { name: 'Burn League', short: 'LEAGUE', css: '#ffb35c' }, corsairs: { name: 'Rust Corsairs', short: 'CORSAIRS', css: '#ff6a5a' },
  covenant: { name: 'Ember Covenant', short: 'COVENANT', css: '#c9f27a' }, vorr: { name: 'The Vorr', short: 'VORR', css: '#8dff5a' }, lattice: { name: 'The Lattice', short: 'LATTICE', css: '#5ad1ff' } };
const SECTORS = { 'burn-drift': ['Iron Drift', 'burn'], 'burn-belt': ['Asteroid Belt', 'burn'], 'burn-moon': ['Moon Reach', 'burn'], 'ash-field': ['Ore Field', 'ashfall'],
  'ash-gate': ['Veil Gate border', 'ashfall'], 'cri-gate': ['Ashfall Gate border', 'crimson'], 'cri-shoals': ['Veil Shoals', 'crimson'] };
const SAVE_KEY = 'bc.conquest.v1';   // device-local preferences only; no credits or progress with value
const loadPrefs = () => { try { const j = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'), c = K.OLD_CLASS[j.cls] || j.cls; return { cls: K.CLASSES[c] ? c : 'trooper', autoFire: j.autoFire === true }; } catch { return { cls: 'trooper', autoFire:false }; } };
const savePrefs = p => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ cls: p.cls, autoFire: p.autoFire === true })); } catch {} };

const sector = SECTORS[Q.get('sector')] ? Q.get('sector') : 'burn-drift';
const me = POWER[Q.get('me')] && ['league', 'corsairs', 'covenant'].includes(Q.get('me')) ? Q.get('me') : 'league';
const foe = POWER[Q.get('foe')] && Q.get('foe') !== me ? Q.get('foe') : 'vorr';
let token = /^[a-z0-9]{6,24}$/.test(Q.get('token') || '') ? Q.get('token') : null;
const peacefulVisit = !token && /^[a-f0-9]{24}$/.test(Q.get('visit')||'') ? Q.get('visit') : null;
const gearLab = !token && Q.get('loadout') === 'lab' && Q.get('coop') === '0' && Q.get('practice') === '0';
const warBattle = !!token;   // started from a contested sector in space (faction locked); else a practice battle (side picked here)
let renown = 0, practiceAsked = false;   // server-recorded renown (class unlocks); read from /api/space/gof/war
const defend = Q.get('defend') === '1', bonus = Math.max(0, Math.min(30, +Q.get('bonus') || 0));
const TEST = Q.get('conquesttest') === '1' || Q.get('debug') === '1';
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const lowTier = touch || (navigator.hardwareConcurrency || 4) <= 4 || Q.get('tier') === 'low';
document.body.classList.toggle('touch', touch);

if (OFF) { $('cqLoading').innerHTML = 'Ground Conquest is switched off. <a href="../" style="color:#ffd79a;margin-left:8px">Return to BURN City</a>'; throw new Error('conquest off'); }

// ---------- renderer / scene
const canvas = $('cqView');
const R = new THREE.WebGLRenderer({ canvas, antialias: !lowTier, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio || 1, lowTier ? 1 : 1.5)); R.setSize(innerWidth, innerHeight, false);
R.outputColorSpace = THREE.SRGBColorSpace;
const S = new THREE.Scene(), surf = K.SURFACE[SECTORS[sector][1]];
S.background = new THREE.Color(surf.sky); S.fog = new THREE.Fog(surf.fog, 60, 260);
const FOV_WIDE = 68, FOV_ZOOM = 43;
const C = new THREE.PerspectiveCamera(FOV_WIDE, innerWidth / innerHeight, .1, 600);
S.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2a20, 1.6));
const sun = new THREE.DirectionalLight(0xfff0dc, 1.8); sun.position.set(60, 120, 40); S.add(sun);
addEventListener('resize', () => { R.setSize(innerWidth, innerHeight, false); C.aspect = innerWidth / innerHeight; C.updateProjectionMatrix(); });

const st = K.createBattle({ sector, me, foe, defend, bonus, cap: lowTier ? 12 : 20, humans: 1 });
const map = st.map;
const CMD = Q.get('commander') === '0' ? null : createCommander(st, { power: { p: me, e: foe } });
// terrain (1 draw): vertex-coloured height field
{
  const g = new THREE.PlaneGeometry(K.FIELD * 2.6, K.FIELD * 2.6, 72, 72); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), base = new THREE.Color(surf.ground), c = new THREE.Color(), r = K.rng(K.hash32(sector + ':ground'));
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, K.heightAt(map, x, z)); c.copy(base).multiplyScalar(.82 + r() * .3 + pos.getY(i) * .03); c.toArray(col, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true })); m.name = 'cq_ground'; S.add(m);
}
const gy = (x, z) => K.heightAt(map, x, z);
// rocks (1 draw)
{
  const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(surf.ground).multiplyScalar(.7), roughness: .95, flatShading: true }), map.rocks.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  map.rocks.forEach((o, i) => { e.set(i, i * 2.1, 0); q.setFromEuler(e); M.compose(new THREE.Vector3(o.x, gy(o.x, o.z) + o.h * .35, o.z), q, new THREE.Vector3(o.r * 1.05, o.h, o.r)); im.setMatrixAt(i, M); });
  im.name = 'cq_rocks'; S.add(im);
}
// command posts: ground rings (1 draw) + pole/flag (1 draw), coloured by owner
const SIDE_CSS = { p: POWER[me].css, e: POWER[foe].css, null: '#d8d0c0' };
const ringIM = new THREE.InstancedMesh(new THREE.RingGeometry(K.RING - .6, K.RING, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .75, depthWrite: false, side: THREE.DoubleSide }), 3);
const flagGeo = mergeGeometries([new THREE.CylinderGeometry(.08, .08, 6, 6).translate(0, 3, 0), new THREE.BoxGeometry(1.6, 1, .05).translate(.82, 5.4, 0)]);
const flagIM = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ roughness: .7 }), 3);
ringIM.name = 'cq_rings'; flagIM.name = 'cq_flags'; S.add(ringIM, flagIM);
st.posts.forEach((p, i) => { const M = new THREE.Matrix4().makeTranslation(p.x, gy(p.x, p.z) + .15, p.z); ringIM.setMatrixAt(i, M); flagIM.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, gy(p.x, p.z), p.z)); });
const tmpC = new THREE.Color();
function paintPosts() { st.posts.forEach((p, i) => { tmpC.set(SIDE_CSS[p.own]); ringIM.setColorAt(i, tmpC); flagIM.setColorAt(i, tmpC); }); ringIM.instanceColor.needsUpdate = flagIM.instanceColor.needsUpdate = true; }
ringIM.setColorAt(0, tmpC); flagIM.setColorAt(0, tmpC); paintPosts();
void mountConquestLandmarks(S, st.posts, gy).then(stats => {
  if (TEST) canvas.dataset.conquestLandmarks = JSON.stringify(stats);
});

// soldiers: body (torso + head + arms holding the gun, 1 draw) and legs (2 instances each, 1 draw), colour per side
const MAXU = 24;
const bodyGeo = mergeGeometries([
  new THREE.BoxGeometry(.5, .66, .3).translate(0, 1.2, 0), new THREE.SphereGeometry(.17, 10, 8).translate(0, 1.7, 0), new THREE.BoxGeometry(.36, .1, .2).translate(0, 1.72, -.12),
  new THREE.BoxGeometry(.12, .12, .5).translate(.2, 1.32, -.24), new THREE.BoxGeometry(.12, .12, .42).translate(-.12, 1.3, -.3), new THREE.BoxGeometry(.44, .2, .26).translate(0, .82, 0)]);
const legGeo = new THREE.BoxGeometry(.16, .82, .18).translate(0, -.41, 0);
const bodyIM = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: .75, metalness: .15 }), MAXU);
const legIM = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ roughness: .9, color: 0x2a2a30 }), MAXU * 2);
bodyIM.name = 'cq_bodies'; legIM.name = 'cq_legs'; bodyIM.frustumCulled = legIM.frustumCulled = false; S.add(bodyIM, legIM);
bodyIM.setColorAt(0, tmpC);
const infantry = new Map();
if (!peacefulVisit) for (const id of conquestInfantryRoster(me, foe)) {
  void loadConquestInfantry(MAXU, id).then(asset => {
    infantry.set(id, { ...asset, count: 0 }); S.add(asset.mesh);
  }).catch(() => { /* use officer or primitive fallback if an asset is unavailable */ });
}
// guns: one InstancedMesh per gun model in use (baked GLBs, barrel -Z, grip at origin)
const gunIM = new Map(), GUN_FOR = u => u.gear?.active ? K.weaponOf(u).model : K.GUNS[u.side === 'p' ? me : foe][u.cls];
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
const BV = new THREE.Vector3(), BW = new THREE.Vector3();
function boom(x, z) { const y = gy(x, z) + .3; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; BV.set(x, y, z); BW.set(x + Math.cos(a) * 2.6, y + 1.2 + (i % 2) * 1.4, z + Math.sin(a) * 2.6); tracer(BV, BW, '#ff8a3a'); } }
function tracer(a, b, css) { const i = trI++ % TR; trPos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6); tmpC.set(css); trCol.set([tmpC.r, tmpC.g, tmpC.b, tmpC.r * .4, tmpC.g * .4, tmpC.b * .4], i * 6); trLife[i] = .09; }

// ---------- player
const prefs = loadPrefs();
const P = K.addUnit(st, 'p', prefs.cls, false); P.name = (() => { try { return (localStorage.getItem('bc_name') || 'You').slice(0, 14); } catch { return 'You'; } })();
let camYaw = 0, camPitch = -.12, alive = false, deployedOnce = false;
const playerLook = buildPlayerWalker({ model: getPlayerModel(), lite: lowTier, tint: null });
playerLook.name = 'cq_selected_player';
playerLook.visible = false;
S.add(playerLook);
addEventListener('bc-player-model', () => setWalkerModel(playerLook, getPlayerModel()));
addEventListener('storage', e => { if (!e.key || ['bc-equipped-character', 'bcToken', 'bcAcct'].includes(e.key)) setWalkerModel(playerLook, getPlayerModel()); });
void hydrateWardrobe();
const input = { mx: 0, my: 0, fire: false, keys: new Set() };

// ---------- HUD
const hud = $('cqHud'), feedEl = $('cqFeed');
$('cqNameP').textContent = POWER[me].short; $('cqNameE').textContent = POWER[foe].short;
$('cqNameP').parentElement.style.setProperty('--c', POWER[me].css); $('cqNameE').parentElement.style.setProperty('--c', POWER[foe].css);
const postEls = st.posts.map(p => { const e = document.createElement('span'); e.className = 'post'; e.textContent = p.id; $('cqPosts').append(e); return e; });
function renderHud() {
  $('cqTkP').textContent = st.tickets.p; $('cqTkE').textContent = st.tickets.e;
  st.posts.forEach((p, i) => { const e = postEls[i], k = Math.abs(p.prog); e.style.setProperty('--c', p.prog >= 0 ? SIDE_CSS.p : SIDE_CSS.e); e.style.setProperty('--p', Math.round(k * 100) + '%'); e.style.setProperty('--b', SIDE_CSS[p.own]); });
  const here = alive && st.posts.find(p => (P.x - p.x) ** 2 + (P.z - p.z) ** 2 <= K.RING * K.RING);
  const cap = $('cqCap');
  if (here) { cap.hidden = false; const pct = Math.round(Math.abs(here.prog) * 100), mine = here.own === 'p';
    cap.textContent = here.who === 'both' ? `Post ${here.id} · contested` : mine && here.prog >= 1 ? `Post ${here.id} · secured` : `${here.prog >= 0 ? 'Capturing' : 'Neutralising'} ${here.id} · ${pct}%`; }
  else cap.hidden = true;
  const c = K.CLASSES[P.cls], w = K.weaponOf(P); $('cqHp').style.width = Math.max(0, P.hp / c.hp * 100) + '%';
  $('cqAmmo').textContent = P.reload > 0 ? 'Reloading…' : P.rocket ? 'ROCKET ready' : `${P.mag} / ${w.mag}`; $('cqCls').textContent = P.gear?.active ? w.name : c.name;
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

// ---------- spawn screen
function openSpawn(msg = '') {
  hud.hidden = true; $('cqSpawn').hidden = false; alive = false; releaseInput();
  $('cqTitle').textContent = `${SECTORS[sector][0]} · Ground Conquest`;
  $('cqSub').textContent = msg || `${POWER[me].name} ${defend ? 'defends' : 'attacks'} against ${POWER[foe].name}. Hold more command posts to bleed their reinforcements.`;
  if (!K.unlocked(P.cls, renown)) P.cls = 'trooper';
  drawClasses(); drawSides();
  const sp = $('cqSpawns'); sp.replaceChildren(); const own = K.spawnPosts(st, 'p');
  for (const p of st.posts) { const b = document.createElement('button'); b.type = 'button'; b.dataset.post = p.id; b.textContent = 'Post ' + p.id; b.disabled = p.own !== 'p'; b.setAttribute('aria-pressed', String(spawnAt === p.id)); b.onclick = () => { spawnAt = p.id; openSpawn(msg); }; sp.append(b); }
  if (!own.some(p => p.id === spawnAt)) spawnAt = own[0]?.id || null;
  sp.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.post === spawnAt)));
  const wait = Math.max(0, respawnAt - performance.now()), dep = $('cqDeploy');
  dep.disabled = !spawnAt || st.tickets.p <= 0 || wait > 0; dep.textContent = !spawnAt ? 'No post to spawn at' : wait > 0 ? `Deploy in ${Math.ceil(wait / 1000)}…` : `Deploy as ${K.CLASSES[P.cls].name}`;
  $('cqCoop').textContent = gearLab ? 'Loadout Lab · solo practice · no rewards' : net.coopText();
}
let progScroll = 0, spawnAt = null, respawnAt = 0, carIx = Math.max(0, K.CLASS_IDS.indexOf(P.cls));
// class carousel: one card per class, scroll-snapped (swipe), ‹ › buttons, ←/→ keys; locked cards show their renown price
function drawClasses() {
  const box = $('cqClasses'); $('cqRenown').textContent = `· renown ${renown}`;
  if (!box.children.length) {
    for (const c of Object.values(K.CLASSES)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'cls'; b.dataset.cls = c.id; b.setAttribute('role', 'option'); b.onclick = () => pickClass(c.id, true); box.append(b); }
    const dots = document.createElement('div'); dots.className = 'dots'; dots.id = 'cqDots'; dots.innerHTML = K.CLASS_IDS.map(() => '<i></i>').join(''); box.parentElement.after(dots);
    let t = 0; box.addEventListener('scroll', () => { clearTimeout(t); if (performance.now() < progScroll) return; t = setTimeout(() => { const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth + 8)); if (i !== carIx) { carIx = Math.max(0, Math.min(K.CLASS_IDS.length - 1, i)); const id = K.CLASS_IDS[carIx]; if (K.unlocked(id, renown)) pickClass(id, false); else markCar(); } }, 90); }, { passive: true });
  }
  for (const b of box.children) { const c = K.CLASSES[b.dataset.cls], open = K.unlocked(c.id, renown), gun = K.GUNS[me][c.id].replace(/-/g, ' ');
    b.classList.toggle('locked', !open); b.disabled = false;
    b.innerHTML = `<b>${open ? '' : '🔒 '}${c.name}</b><span class="st">HP ${c.hp} · speed ${c.speed} · ${gun}</span><span>${c.blurb}</span><span class="ab">★ ${c.ab.name}: ${c.ab.text}</span>${open ? '' : `<span class="ab">Unlocks at ${c.unlock} renown (${Math.max(0, c.unlock - renown)} to go)</span>`}`; }
  markCar();
}
function markCar() { const box = $('cqClasses'); [...box.children].forEach((b, i) => b.setAttribute('aria-selected', String(b.dataset.cls === P.cls))); [...($('cqDots')?.children || [])].forEach((d, i) => d.classList.toggle('on', i === carIx)); }
function pickClass(id, scroll) {
  carIx = K.CLASS_IDS.indexOf(id); if (scroll) progScroll = performance.now() + 900; if (scroll) $('cqClasses').children[carIx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  if (!K.unlocked(id, renown)) { markCar(); return; }
  if (P.cls !== id) { P.cls = id; prefs.cls = id; savePrefs(prefs); }
  markCar(); const dep = $('cqDeploy'); if (!dep.disabled) dep.textContent = `Deploy as ${K.CLASSES[id].name}`;
}
function stepCar(d) { pickClass(K.CLASS_IDS[(carIx + d + K.CLASS_IDS.length) % K.CLASS_IDS.length], true); }
$('cqPrev').onclick = () => stepCar(-1); $('cqNext').onclick = () => stepCar(1);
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
  try { const { warFetch } = await import('../space/gof-net.mjs'); const w = await warFetch(); if (w?.me) { renown = w.me.renown | 0; if (!alive && K.unlocked(prefs.cls, renown)) { P.cls = prefs.cls; carIx = K.CLASS_IDS.indexOf(P.cls); } } } catch {}
  try { const r = await fetch(`/api/space/conquest/rooms?sector=${sector}`, { cache: 'no-store' }); const j = await r.json(); if (j?.ok) roomCounts = j.rooms; } catch {}
  if (!$('cqSpawn').hidden) { drawClasses(); drawSides(); }
}
$('cqDeploy').onclick = () => { if (!K.unlocked(P.cls, renown)) P.cls = 'trooper'; if (!K.spawn(st, P, spawnAt)) { openSpawn('That post was lost. Pick another.'); return; } if (gearLab) K.equipSandbox(P); alive = true; deployedOnce = true; camYaw = P.yaw; $('cqSpawn').hidden = true; hud.hidden = false; askPractice(); };
// practice battles get a server token at the first deploy (records renown; nothing else); offline = unrecorded practice
async function askPractice() {
  if (warBattle || practiceAsked || Q.get('practice') === '0') return; practiceAsked = true;
  try { const { op } = await import('../space/gof-net.mjs'); const r = await op({ op: 'war-battle-start', practice: true, sector, me, foe }); if (r?.ok && r.battle?.token) token = r.battle.token; } catch {}
}
setInterval(() => { if (!$('cqSpawn').hidden) { const d = $('cqDeploy'), wait = Math.max(0, respawnAt - performance.now()); if (wait > 0) d.textContent = `Deploy in ${Math.ceil(wait / 1000)}…`; else if (spawnAt) { d.textContent = `Deploy as ${K.CLASSES[P.cls].name}`; d.disabled = st.tickets.p <= 0; } } }, 250);
$('cqMenu').onclick = () => { if (confirm('Leave the battle? It counts as a loss.')) finish({ win: 'e', why: 'left' }); };

// ---------- input: stick + look drag + fire (per pointer id), keyboard + mouse on desktop
const stick = $('cqStick'), knob = stick.firstElementChild; let stickId = null, lookId = null, lookX = 0, lookY = 0;
const fireHold = new Set(), zoomBtn = $('cqZoom'), autoFirePref = $('cqAutoFire');
let zoom = false, cameraYaw = null, cameraPitch = null;
autoFirePref.checked = prefs.autoFire;
autoFirePref.onchange = () => { prefs.autoFire = autoFirePref.checked; savePrefs(prefs); };
function setZoom(next) {
  zoom = !!next;
  zoomBtn.setAttribute('aria-pressed', String(zoom));
}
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
$('cqReload').addEventListener('pointerdown', e => { e.preventDefault(); K.reload(P); });
$('cqAb').addEventListener('pointerdown', e => { e.preventDefault(); useAbility(); });
function useAbility() { if (!alive) return; if (P.gear?.active && ['rocket', 'focus'].includes(K.CLASSES[P.cls].ab.id)) { feed('Switch to your primary for this ability'); return; } if (net.guest) { if (P.abT > st.t) return; const c = K.CLASSES[P.cls]; if (['supply', 'rally'].includes(c.ab.id)) net.abRemote(c.ab.id); } K.ability(st, P); }
canvas.addEventListener('pointerdown', e => {
  if (!alive) return;
  if (!touch && e.button === 0) { fireHold.add('mouse'); }
  if (touch || e.button === 2 || e.button === 0) { if (lookId === null) { lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY; canvas.setPointerCapture?.(e.pointerId); } }
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointermove', e => { if (e.pointerId !== lookId) return; const k = (touch ? .0062 : .0042) * (zoom ? .66 : 1); camYaw += (e.clientX - lookX) * k; camPitch = Math.max(-.7, Math.min(.5, camPitch - (e.clientY - lookY) * k)); lookX = e.clientX; lookY = e.clientY; });
function lift(e) { if (e.pointerId === stickId) { stickId = null; input.mx = input.my = 0; knob.style.setProperty('--sx', '0px'); knob.style.setProperty('--sy', '0px'); } if (e.pointerId === lookId) lookId = null; fireHold.delete(e.pointerId); if (e.pointerType === 'mouse') fireHold.delete('mouse'); if (!fireHold.size) fireBtn.classList.remove('on'); }
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(n, lift, true);
function releaseInput() { setZoom(false); stickId = lookId = null; input.mx = input.my = 0; fireHold.clear(); input.keys.clear(); fireBtn.classList.remove('on'); knob.style.setProperty('--sx', '0px'); knob.style.setProperty('--sy', '0px'); }
addEventListener('blur', releaseInput); addEventListener('pagehide', releaseInput); document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInput(); });
addEventListener('keydown', e => { if (e.target.closest?.('input,textarea')) return; if (e.code === 'KeyZ' && !e.repeat && alive) { if (!document.hidden) setZoom(!zoom); return; } if (gearLab && !e.repeat && e.code === 'KeyX') { switchSlot(); return; } if (gearLab && !e.repeat && e.code === 'KeyG') { throwGear(); return; } input.keys.add(e.code); if (e.code === 'KeyR') K.reload(P); if (e.code === 'KeyQ') useAbility(); if (e.code === 'Space') e.preventDefault();
  if (!alive && !$('cqSpawn').hidden) { if (e.code === 'ArrowRight') stepCar(1); else if (e.code === 'ArrowLeft') stepCar(-1); }
  if (!alive && e.code === 'Enter' && !$('cqDeploy').disabled) $('cqDeploy').click(); });
addEventListener('keyup', e => input.keys.delete(e.code));

// ---------- player step: move relative to the camera, aim along the camera, fire with a small aim assist
const AIM_CONE = Math.cos((touch ? 9 : 5) * Math.PI / 180), muzzle = new THREE.Vector3(), aimEnd = new THREE.Vector3(), autoPoint = new THREE.Vector3();
function traceAutoTarget(v) {
  if (!K.los(map, C.position, v) || cameraYaw !== camYaw || cameraPitch !== camPitch) return false;
  // A conservative second trace blocks the full rendered cover radius for assisted shots.
  for (const a of [C.position, P]) {
    const dx = v.x - a.x, dz = v.z - a.z, l2 = dx * dx + dz * dz || 1;
    for (const o of map.rocks) {
      const t = Math.max(0, Math.min(1, ((o.x-a.x)*dx + (o.z-a.z)*dz) / l2));
      if ((a.x+dx*t-o.x)**2 + (a.z+dz*t-o.z)**2 < (o.r*1.1)**2) return false;
    }
  }
  const y = gy(v.x, v.z) + 1.26;
  // Also reject intervening terrain. The normal rock trace deliberately works in X/Z.
  for (let i = 1; i < 12; i++) {
    const t = i / 12, a = C.position, x = a.x + (v.x - a.x) * t, z = a.z + (v.z - a.z) * t;
    if (gy(x, z) > a.y + (y - a.y) * t) return false;
  }
  autoPoint.set(v.x, y, v.z).project(C);
  return autoPoint.z >= -1 && autoPoint.z <= 1 && Math.abs(autoPoint.x) <= .07 && Math.abs(autoPoint.y) <= .09;
}
function playerStep(dt) {
  if (!alive) return;
  if (!P.alive) { alive = false; respawnAt = performance.now() + K.RESPAWN_S * 1000; hitFlash(); openSpawn(`You were taken down. ${st.tickets.p} reinforcements left.`); return; }
  const k = input.keys, fx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.mx, fz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) + input.my;
  const l = Math.min(1, Math.hypot(fx, fz)), sp = K.speedOf(st, P);
  P.moving = l > .08;
  if (P.moving) { const n = Math.max(1, Math.hypot(fx, fz)), f = -fz / n, r = fx / n, step = sp * dt * l; [P.x, P.z] = K.pushOut(map, P.x + (Math.sin(camYaw) * f + Math.cos(camYaw) * r) * step, P.z + (-Math.cos(camYaw) * f + Math.sin(camYaw) * r) * step); }
  P.yaw = camYaw;
  // target under the crosshair (aim assist cone), else fire into the distance
  const weapon = K.weaponOf(P);
  const fwd = { x: Math.sin(camYaw), z: -Math.cos(camYaw) }; let best = null, bd = 0, auto = null, error = Infinity;
  const aimedAuto = zoom && prefs.autoFire && !document.hidden && !hud.hidden && !st.over;
  if (aimedAuto) C.updateMatrixWorld();
  for (const v of st.units) { if (v.side === 'p' || !v.alive) continue; const dx = v.x - P.x, dz = v.z - P.z, d = Math.hypot(dx, dz); if (d > weapon.range || d < .5) continue; const c = (dx * fwd.x + dz * fwd.z) / d; if (c <= AIM_CONE || !K.los(map, P, v)) continue;
    if (c > bd) { bd = c; best = v; }
    if (aimedAuto && traceAutoTarget(v)) { const d2 = autoPoint.x ** 2 + autoPoint.y ** 2; if (d2 < error) { error = d2; auto = v; } } }
  $('cqCross').classList.toggle('on', aimedAuto ? !!auto : !!best);
  const manual = fireHold.size > 0 || k.has('Space');
  if (!manual) best = auto;
  const firing = manual || !!auto;
  if (firing && P.cd <= 0 && P.reload <= 0 && P.mag > 0) {
    muzzle.set(P.x + Math.cos(camYaw) * .25, gy(P.x, P.z) + 1.35, P.z + Math.sin(camYaw) * .25);
    const rocket = P.rocket;
    if (best) { const before = best.hp, d = net.guest ? net.hitRemote(best, P) : K.shoot(st, P, best, .15); if (rocket && net.guest) boom(best.x, best.z); aimEnd.set(best.x + (d > 0 ? 0 : (Math.random() - .5) * 1.4), gy(best.x, best.z) + 1.3, best.z); if (d > 0 && before > 0 && !best.alive) feed(`✖ ${best.name}`); }
    else { P.cd = weapon.rate; P.mag--; if (P.mag <= 0) P.reload = weapon.reload; const far = rocket ? 34 : 70; aimEnd.set(P.x + fwd.x * far, gy(P.x, P.z) + 1.3 + Math.sin(camPitch) * 30, P.z + fwd.z * far);
      if (rocket) { P.rocket = false; const bx = P.x + fwd.x * far, bz = P.z + fwd.z * far; if (net.guest) { net.rocketRemote(bx, bz); boom(bx, bz); } else K.splash(st, P, bx, bz); } }
    tracer(muzzle, aimEnd, rocket ? '#ff7a3a' : '#ffe08a');
  }
  if (P.mag <= 0 && P.reload <= 0) K.reload(P);
}
const feed = t => { st.feed.push({ t: st.t, text: t }); };
let hitT = 0; function hitFlash() { $('cqHit').classList.add('on'); clearTimeout(hitT); hitT = setTimeout(() => $('cqHit').classList.remove('on'), 120); }
let lastHp = P.hp;

// ---------- draw soldiers + guns
const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Eu = new THREE.Euler(), V1 = new THREE.Vector3(), One = new THREE.Vector3(1, 1, 1), GRIP = new THREE.Matrix4().makeTranslation(.2, 1.32, -.42);
const sideCol = { p: new THREE.Color(POWER[me].css), e: new THREE.Color(POWER[foe].css) };
const axesY = new THREE.Vector3(0, 1, 0);
function drawUnits(t) {
  let n = 0, nl = 0; const gunN = new Map();
  for (const asset of infantry.values()) asset.count = 0;
  const equipped = playerLook.userData.defaultAvatar?.ready;
  playerLook.visible = alive && !!equipped;
  const list = [...st.units.filter(u => u.alive && !u.ghost && (u !== P || alive)), ...net.peerUnits()].slice(0, MAXU);
  for (const u of list) {
    const y = gy(u.x, u.z), color = sideCol[u.side] || sideCol.p;
    const asset = u.ai && (infantry.get(conquestInfantrySkin(u.side === 'p' ? me : foe, u.id)) || infantry.get('army-officer'));
    if (u === P && equipped && alive) {
      playerLook.position.set(u.x, y, u.z);
      playerLook.rotation.y = -u.yaw;
      poseWalker(playerLook, t * 9, u.moving ? 1 : 0, t, false, u.moving ? K.speedOf(st, u) : 0);
    } else if (asset) {
      Eu.set(0, Math.PI - u.yaw, 0); Qt.setFromEuler(Eu);
      M4.compose(V1.set(u.x, y, u.z), Qt, One);
      asset.mesh.setMatrixAt(asset.count, M4);
      asset.mesh.setColorAt(asset.count, tmpC.set(0xffffff).lerp(color, 0.55));
      asset.anim.setXY(asset.count++, t * 1.4 + u.id * .618, u.moving ? 1 : 0);
    } else {
      Eu.set(0, -u.yaw, 0); Qt.setFromEuler(Eu); M4.compose(V1.set(u.x, y, u.z), Qt, One);
      bodyIM.setMatrixAt(n, M4); bodyIM.setColorAt(n++, color);
      const sw = u.moving ? Math.sin(t * 9 + u.id) * .6 : 0;
      for (const side of [-1, 1]) { Eu.set(sw * side, -u.yaw, 0, 'YXZ'); Qt.setFromEuler(Eu); const off = V1.set(side * .12, 0, 0).applyAxisAngle(axesY, -u.yaw); M4.compose(V1.set(u.x + off.x, y + .86, u.z + off.z), Qt, One); legIM.setMatrixAt(nl++, M4); }
    }
    const gid = GUN_FOR(u), im = gunIM.get(gid);
    if (im) { const k = gunN.get(gid) || 0; if (k < MAXU) { Eu.set(0, -u.yaw, 0); Qt.setFromEuler(Eu); M4.compose(V1.set(u.x, y, u.z), Qt, One).multiply(GRIP); im.setMatrixAt(k, M4); gunN.set(gid, k + 1); } }
  }
  for (const asset of infantry.values()) {
    asset.mesh.count = asset.count; asset.anim.needsUpdate = asset.mesh.instanceMatrix.needsUpdate = asset.mesh.instanceColor.needsUpdate = true;
  }
  bodyIM.count = n; legIM.count = nl; bodyIM.instanceMatrix.needsUpdate = legIM.instanceMatrix.needsUpdate = true; if (bodyIM.instanceColor) bodyIM.instanceColor.needsUpdate = true;
  for (const [id, im] of gunIM) { im.count = gunN.get(id) || 0; im.instanceMatrix.needsUpdate = true; }
}
// AI shots → tracers (the core doesn't draw): compare magazines each frame
const lastMag = new Map();
function aiTracers() {
  for (const u of st.units) { if (!u.ai || !u.alive) continue; const m = lastMag.get(u.id); if (m !== undefined && u.mag < m && u.target != null) { const v = st.units.find(x => x.id === u.target) || (u.target === P.id ? P : null); if (v) tracer(V1.set(u.x, gy(u.x, u.z) + 1.35, u.z).clone(), new THREE.Vector3(v.x + (Math.random() - .5), gy(v.x, v.z) + 1.2, v.z), u.side === 'p' ? '#ffd08a' : '#9dff7a'); } lastMag.set(u.id, u.mag); }
}

// ---------- camera: over the right shoulder
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
function cameraStep(dt) {
  const t = alive ? P : (st.posts.find(p => p.own === 'p') || st.posts[1]);
  const y = gy(t.x, t.z), fx = Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = Math.sin(camYaw);
  const want = alive ? V1.set(t.x - fx * 4.2 * Math.cos(camPitch) + rx * .8, y + 2.2 - Math.sin(camPitch) * 3.2, t.z - fz * 4.2 * Math.cos(camPitch) + rz * .8) : V1.set(t.x + 30 * Math.cos(performance.now() / 9000), y + 26, t.z + 30 * Math.sin(performance.now() / 9000));
  want.y = Math.max(want.y, gy(want.x, want.z) + .6);
  camPos.lerp(want, 1 - Math.exp(-dt * (alive ? 14 : 2))); C.position.copy(camPos);
  if (alive) look.set(t.x + fx * 30, y + 1.6 + Math.sin(camPitch) * 30, t.z + fz * 30); else look.set(t.x, y, t.z);
  C.lookAt(look);
  cameraYaw = camYaw; cameraPitch = camPitch;
  const fov = FOV_WIDE + (FOV_ZOOM - FOV_WIDE) * Number(alive && zoom);
  if (Math.abs(C.fov - fov) > .01) { C.fov += (fov - C.fov) * (1 - Math.exp(-dt * 18)); C.updateProjectionMatrix(); }
}

// ---------- co-op over the space presence socket (zone gc:<sector>:<faction>)
const net = (() => {
  const on = Q.get('coop') !== '0' && token !== 'x';
  let ws = null, id = null, open = false, peers = new Map(), hostId = null, sendT = 0, snapT = 0, lastSnap = 0, hitT = 0; const hitQ = new Map();
  const zone = `gc:${sector}:${me}`;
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
    if (d.k === 's' && !isHost() && from < id) { K.applySnapshot(st, d.s); lastSnap = performance.now(); paintPosts(); }
    else if (d.k === 'h' && isHost() && Array.isArray(d.h)) { const shooter = peers.get(from); if (!shooter) return; const by = { name: shooter.n || 'Ally', kills: 0, ai: false };
      for (const [uid, dmg] of d.h.slice(0, 12)) { const v = st.units.find(u => u.id === uid && u.ai); if (v && Math.hypot(v.x - shooter.x, v.z - shooter.z) <= 125) K.hurt(st, v, Math.max(0, Math.min(90, +dmg || 0)), by); } }
    else if ((d.k === 'a' || d.k === 'r') && isHost()) { const g = st.units.find(u => u.ghost && u.id === 1000 + from); if (!g) return;
      if (d.k === 'r' && Math.hypot(+d.x - g.x, +d.z - g.z) <= 40) K.splash(st, g, +d.x, +d.z);
      if (d.k === 'a' && ['supply', 'rally'].includes(d.ab)) { g.cls = d.ab === 'supply' ? 'engineer' : 'officer'; g.abT = 0; K.ability(st, g); } }
    else if (d.k === 'd' && d.to === id && alive) K.hurt(st, P, Math.max(0, Math.min(45, +d.dmg || 0)), null);
  }
  return {
    get guest() { return open && !isHost(); }, get host() { return isHost(); }, get peers() { return peers; }, get id() { return id; }, connect,
    coopText: () => !on ? '' : open ? (peers.size ? `Co-op: ${peers.size} ${POWER[me].short.toLowerCase()} pilot${peers.size > 1 ? 's' : ''} in this battle${isHost() ? ' · you run the AI' : ''}` : 'Co-op room open · same-faction pilots who start this battle join you') : 'Co-op: connecting…',
    // guest shots at AI: resolve hit chance locally (same rules), the host applies the damage
    // guest hits are batched (≤ 4 frames/s, under the relay's 6/s cap): [[unit id, damage], …]
    hitRemote(v, u) { const c = K.CLASSES[u.cls]; u.cd = c.rate; u.mag--; if (u.mag <= 0) u.reload = c.reload;
      if (u.rocket) { u.rocket = false; this.rocketRemote(v.x, v.z); return K.ROCKET_DMG; }
      const focus = u.focus; u.focus = false; const d = Math.hypot(v.x - u.x, v.z - u.z); const p = Math.max(.08, Math.min(.95, c.acc + .15 + (focus ? .3 : 0) - d / c.range * .45)); if (Math.random() > p) return 0;
      const dmg = Math.round(c.dmg * (focus ? 2 : 1) * (u.buff === 'rally' && u.buffT > st.t ? 1.25 : 1)); hitQ.set(v.id, (hitQ.get(v.id) || 0) + dmg); return dmg; },
    rocketRemote(x, z) { send({ k: 'r', x: +x.toFixed(1), z: +z.toFixed(1) }); },
    abRemote(ab) { send({ k: 'a', ab }); },
    peerUnits: () => [...peers.values()].map(o => ({ id: 1000 + o.id, side: 'p', cls: 'trooper', x: o.x, z: o.z, yaw: o.yaw || 0, moving: !!o.a, alive: true })),
    step(dt) {
      if (!on) return; connect();
      for (const o of peers.values()) { const k = 1 - Math.exp(-dt * 8); o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.yaw = o.tyaw; }
      if ((sendT += dt) >= .2 && open) { sendT = 0; ws.send(JSON.stringify({ t: 'st', zone, x: alive ? P.x : 0, y: alive ? P.hp : 0, z: alive ? P.z : 0, yaw: P.yaw, pitch: 0, a: P.moving ? 1 : 0, n: P.name })); }
      if (isHost() && peers.size && (snapT += dt) >= .25) { snapT = 0; send({ k: 's', s: K.snapshot(st) }); }
      if (!isHost() && hitQ.size && (hitT += dt) >= .25) { hitT = 0; send({ k: 'h', h: [...hitQ].slice(0, 12) }); hitQ.clear(); }
      // host: human allies count for captures and AI targeting as ghost units on side p
      if (isHost()) { st.units = st.units.filter(u => !u.ghost); for (const o of peers.values()) if (o.hp > 0) { const g = { id: 1000 + o.id, side: 'p', cls: 'trooper', ai: false, ghost: true, x: o.x, z: o.z, yaw: o.yaw, hp: 100, alive: true, moving: !!o.a, name: o.n || 'Ally', kills: 0, deaths: 0, caps: 0, cd: 0, mag: 30, reload: 0, abT: 0, buff: null, buffT: 0 }; st.units.push(g); }
        K.setHumans(st, 1 + peers.size); }   // real players take AI slots on our side
    },
    // host: AI damage dealt to a ghost (another human) goes to that player
    ghostHits() { if (!isHost()) return; for (const g of st.units) if (g.ghost && g.hp < 100) { send({ k: 'd', to: g.id - 1000, dmg: Math.round(100 - Math.max(0, g.hp)) }); } },
    lastSnap: () => lastSnap,
  };
})();

// ---------- loop
let last = performance.now(), ended = false, frames = 0;
const stats = { draws: [], fps: [] };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; frames++;
  net.step(dt);
  playerStep(dt);
  if (!net.guest) { CMD?.update(dt); K.step(st, dt); net.ghostHits(); }
  else { st.t += dt; if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { P.reload = 0; P.mag = K.CLASSES[P.cls].mag; } } else if (P.cd > 0) P.cd -= dt; }
  if (gearLab) K.tickSandboxThrow(st, P);
  if (st.booms?.length) { for (const b of st.booms) if (!b.drawn) { b.drawn = true; boom(b.x, b.z); } }
  if (P.hp < lastHp && alive) hitFlash(); lastHp = P.hp;
  aiTracers();
  for (let i = 0; i < TR; i++) if (trLife[i] > 0) { trLife[i] -= dt; if (trLife[i] <= 0) trPos.fill(0, i * 6, i * 6 + 6); }
  trGeo.attributes.position.needsUpdate = trGeo.attributes.color.needsUpdate = true;
  if (frames % 6 === 0) paintPosts();
  drawUnits(now / 1000); cameraStep(dt);
  R.render(S, C);
  if (frames % 4 === 0) renderHud();
  if (frames % 30 === 0) { stats.draws.push(R.info.render.calls); stats.fps.push(Math.round(1 / Math.max(dt, 1e-3))); if (stats.draws.length > 40) { stats.draws.shift(); stats.fps.shift(); } }
  if (st.over && !ended) finish(st.over);
}
// ---------- end of battle: report once (server validates the token, battle length and caps), show the result
async function finish(over) {
  if (ended) return; ended = true; st.over = st.over || over; alive = false; hud.hidden = true; $('cqSpawn').hidden = true; releaseInput();
  const won = over.win === 'p'; $('cqEnd').hidden = false;
  $('cqEndTitle').textContent = won ? 'Victory' : 'Defeat';
  $('cqEndSub').textContent = `${SECTORS[sector][0]} · ${over.why === 'tickets' ? (won ? 'the enemy ran out of reinforcements' : 'your reinforcements ran out') : over.why === 'posts' ? (won ? 'every post is yours' : 'all posts lost') : over.why === 'left' ? 'you left the field' : 'time ran out'} · tickets ${st.tickets.p} / ${st.tickets.e} · ${P.kills} kills`;
  // medals (BF2-style end screen awards; cosmetic, computed here)
  const md = K.medals(st, P), mbox = $('cqMedals'); mbox.replaceChildren(...md.map(m => { const e = document.createElement('span'); e.textContent = m; return e; }));
  const w = $('cqEndWar');
  if (!token) { w.textContent = 'Practice battle (not recorded). Ground assaults from a contested sector in space move the war map.'; enableOrbitReturn(sector); return; }
  w.textContent = 'Reporting to fleet command…';
  try {
    const { op, why } = await import('../space/gof-net.mjs');
    const r = await op({ op: 'war-battle-end', token, won, kills: P.kills, caps: P.caps });
    if (r.ok) { const x = r.result, rn = `+${x.renown} renown (${x.total})`, nu = K.CLASS_IDS.filter(c => !K.unlocked(c, renown) && K.unlocked(c, x.total)).map(c => K.CLASSES[c].name);
      renown = x.total;
      w.textContent = (x.practice ? `Practice · ${rn}` : x.won ? `+${x.xp} war XP · +${x.inf} influence in ${SECTORS[sector][0]}${x.flip ? ' · the sector is now held by ' + POWER[x.flip.to].name : ''} · ${rn}` : `+${x.xp} war XP · ${POWER[foe].name} gained ground in ${SECTORS[sector][0]} · ${rn}`) + (nu.length ? ` · Unlocked: ${nu.join(', ')}` : ''); }
    else w.textContent = why(r.reason);
    if(r.ok&&r.result?.secured) w.textContent+=' · Outpost open: revisit from orbit to upgrade the market and mine.';
  } catch { w.textContent = 'Fleet command unreachable: result not recorded.'; }
  finally { enableOrbitReturn(sector); }
}
$('cqAgain').onclick = () => { const u = new URL(location.href); u.searchParams.delete('token'); u.searchParams.delete('defend'); u.searchParams.delete('bonus'); location.replace(u.href); };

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
if (TEST) window.__conquest = { st, P, net, stats, aimZoom: () => ({ zoom, auto: prefs.autoFire, fov: C.fov, position: C.position.toArray() }), cmd: () => CMD?.stats() || null, ability: useAbility, pick: pickClass, step: stepCar, get renown() { return renown; }, set renown(v) { renown = v; drawClasses(); }, get token() { return token; }, deploy: () => $('cqDeploy').click(), finish, aim: (yaw, pitch = camPitch) => { camYaw = yaw; camPitch = pitch; }, tp: (x, z) => { [P.x, P.z] = K.pushOut(map, x, z); }, fire: on => { if (on) fireHold.add('test'); else fireHold.delete('test'); }, guns: () => [...gunIM.keys()], models: () => ({ player: playerLook.userData.avatarSkin.model, playerVisible: playerLook.visible, infantry: [...infantry.values()].reduce((n, a) => n + a.mesh.count, 0), cast: Object.fromEntries([...infantry].map(([id, a]) => [id, a.mesh.count])), fallback: bodyIM.count }), get alive() { return alive; } };

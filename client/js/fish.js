import { lakeDeckHeightAt } from './lake-deck-support.mjs';
import { mountWalkInShop } from './walk-in-shop.mjs';
import { atShopCounter } from './walk-in-shop-core.mjs';
import {resolveLakeCast,estatesLakeWaterAt,nearEstatesLakeShore} from './lake-casting-geometry.mjs';
import {nearbyEstatesFishingSpot} from './estates-lake-fishing-adapter.mjs';
// Lake fishing: dock + Tackle & Bait shop, cast / bobber / bite / reel minigame, fish log.
// Lake coins are a free in-game score: NO real value, cannot be bought with XRP, cannot be withdrawn.
// Signed in: server rolls + stores progress (anti-script limits). Guests: same rules locally (localStorage).
import * as THREE from 'three';
import { resolveFightTap, journalAchievements, challengeBoard, xpForCatch, anglerProgress, rodUnlockLevel, BOATS, boatById, feedingSpotBonus, SPECIES, SHOP, gearTier as tier, roll, fishRequirements } from './fishing-rules.mjs';
import { BITE_MS, biteRemaining, lineFeedback } from './fishing-feedback.mjs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { emberHarborEnabled, paintDockTimber, emberPierRailsEnabled, fishingPierEdgeParts, fishingPierSiteEnabled, buildFishingPierSite, fishingPierMatteMaterial } from './dock-timber.mjs';
import { POCKET_COURT_DAYLIGHT_GLSL } from './street-prop-art.mjs';
const RN = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'], RC = ['#c8d0dc', '#5aff9a', '#4aa8ff', '#c06bff', '#ffb020'];
import { trustedServer } from './trusted-server.mjs';   // ?citysrv= only via the shared allowlist (sends the bearer token)
const Q = new URLSearchParams(location.search), SRV = trustedServer(Q.get('citysrv')), LS = localStorage;
const tok = () => { try { return LS.bcToken || '' } catch (e) { return '' } };
const api = (p, b) => fetch(SRV + '/api/fish/' + p, { method: b ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok() }, body: b ? JSON.stringify(b) : undefined }).then(r => r.json());
const W = () => window.__city, $ = id => document.getElementById(id);
const night = () => { const h = (new Date().getUTCHours() + 17) % 24; return h >= 19 || h < 6 };
const weather = () => { const t = ($('wchip')?.textContent || '').toLowerCase(); return /storm|crash/.test(t) ? 'storm' : /green|rainbow|gold/.test(t) ? 'bull' : '' };
const isAboard = () => !!(window.__boat && window.__boat.active);
const isDeep = () => Boolean(window.__boat?.getDeepWater());
let prof = (() => { try { return JSON.parse(LS.bcFish || 'null') } catch (e) { return null } })() || { coins: 0, rod: 'basic', rods: ['basic'], bait: { worm: -1 }, log: {}, creel: [], n: 0, xp: 0, boats: ['skiff'], selectedBoat: 'skiff' };
prof.boats = [...new Set(['skiff', ...(Array.isArray(prof.boats) ? prof.boats.filter(id => BOATS.some(b => b.id === id)) : [])])];
if (!prof.boats.includes(prof.selectedBoat)) prof.selectedBoat = 'skiff';
prof.xp = Math.max(0, Math.floor(Number(prof.xp) || 0));
const saveLocal = () => { LS.bcFish = JSON.stringify(prof) };
let bait = 'worm';
// ---------- world: dock + shop on the city shore ----------
let dock = null, shopPos = null, shop = null, bobber = null, rod = null, feedingSpots = [];
// Fallback skin palette for species without a custom painter.
// Palette order is back, belly, pattern (plain, stripes, spots, lateral line, patches), accent.
const LOOK = {
  smelt: ['#768ea1', '#e3f1ff', 0], pumpkinseed: ['#287c83', '#ffc463', 2, '#e34f21'],
  crappie: ['#45534d', '#e9e0c3', 2, '#182b24'], walleye: ['#696c36', '#ebdfad', 4, '#a48743'],
  char: ['#304f75', '#ffe7bd', 2, '#ff7755'], burbot: ['#584b36', '#c1a784', 4, '#33261a'],
  redfish: ['#a45133', '#f3cc9e', 1, '#5d3640'], muskie: ['#343b32', '#b5a778', 1, '#161d1d'],
  grouper: ['#48332a', '#a98672', 4, '#6c443d'], tuna: ['#154b83', '#ceebef', 3, '#44b9d4'],
  oarfish: ['#8195ba', '#d9eaf5', 3, '#e55d8c'], alligatorgar: ['#394343', '#9a9c6f', 2, '#4b7068']
};
// ---------- fish models: per-species body shape, fins and hand-painted skin (shared geometry + material per species) ----------
// shape: L length, H height, W width, pk where the body is deepest (0 nose..1 tail), nz nose bluntness, tl tail type, d dorsal style, plus extras
const SHAPE = {
  smelt: { L: .85, H: .16, W: .12, pk: .38, nz: .7, tl: 'fork', d: 'one' },
  pumpkinseed: { L: .72, H: .5, W: .19, pk: .43, nz: .5, tl: 'round', d: 'spiny' },
  crappie: { L: .91, H: .43, W: .18, pk: .43, nz: .55, tl: 'fork', d: 'spiny' },
  walleye: { L: 1.24, H: .28, W: .17, pk: .42, nz: .7, tl: 'fork', d: 'spiny' },
  char: { L: 1.28, H: .27, W: .18, pk: .42, nz: .63, tl: 'fork', d: 'one', ad: 1 },
  burbot: { L: 1.56, H: .26, W: .2, pk: .23, nz: .47, tl: 'round', d: 'ridge', bar: 1 },
  redfish: { L: 1.42, H: .32, W: .22, pk: .38, nz: .55, tl: 'round', d: 'spiny' },
  muskie: { L: 1.85, H: .22, W: .18, pk: .34, nz: .84, tl: 'fork', d: 'rear' },
  grouper: { L: 1.55, H: .47, W: .32, pk: .36, nz: .35, tl: 'round', d: 'spiny' },
  tuna: { L: 1.82, H: .34, W: .27, pk: .36, nz: .68, tl: 'lunate', d: 'one' },
  oarfish: { L: 2.52, H: .19, W: .1, pk: .19, nz: .51, tl: 'deep', d: 'ridge' },
  alligatorgar: { L: 2.06, H: .29, W: .26, pk: .38, nz: .76, tl: 'round', d: 'rear', snout: .36, teeth: 1 },
  sunfish: { L: .75, H: .48, W: .2, pk: .42, nz: .4, tl: 'round', d: 'spiny' }, goldentrout: { L: 1.15, H: .28, W: .16, pk: .4, nz: .7, tl: 'fork', d: 'one', ad: 1 }, swordfish: { L: 1.9, H: .24, W: .2, pk: .35, nz: .9, tl: 'lunate', d: 'sail', bill: .9 }, anglerfish: { L: 1.15, H: .42, W: .28, pk: .35, nz: .3, tl: 'deep', d: 'ridge', teeth: 1 }, minnow: { L: 1, H: .22, W: .14, pk: .38, nz: .7, tl: 'fork', d: 'one' }, shiner: { L: 1, H: .24, W: .12, pk: .4, nz: .7, tl: 'fork', d: 'one' }, dace: { L: 1, H: .22, W: .13, pk: .38, nz: .75, tl: 'fork', d: 'one' },
  bluegill: { L: .8, H: .42, W: .13, pk: .42, nz: .45, tl: 'square', d: 'spiny' }, perch: { L: 1, H: .3, W: .16, pk: .38, nz: .6, tl: 'square', d: 'two' }, carp: { L: 1.05, H: .34, W: .2, pk: .4, nz: .5, tl: 'fork', d: 'long', bar: 2 },
  trout: { L: 1.1, H: .26, W: .16, pk: .4, nz: .65, tl: 'square', d: 'one', ad: 1 }, bass: { L: 1.05, H: .32, W: .19, pk: .38, nz: .55, tl: 'square', d: 'two', mouth: 1 },
  catfish: { L: 1.15, H: .24, W: .24, pk: .25, nz: .35, tl: 'round', d: 'small', bar: 8, ad: 1, flat: 1 }, pike: { L: 1.35, H: .2, W: .15, pk: .55, nz: 1.15, tl: 'fork', d: 'rear', duck: 1 },
  eel: { L: 2, H: .12, W: .11, pk: .3, nz: .7, tl: 'eel', d: 'eel' }, gar: { L: 1.5, H: .16, W: .15, pk: .5, nz: 1.4, tl: 'round', d: 'rear', snout: .45 },
  koi: { L: 1.05, H: .32, W: .2, pk: .38, nz: .5, tl: 'fork', d: 'long', bar: 2, longfin: 1 }, cod: { L: 1.1, H: .3, W: .2, pk: .32, nz: .5, tl: 'square', d: 'three', bar: 1 },
  sturgeon: { L: 1.5, H: .2, W: .2, pk: .3, nz: 1.3, tl: 'shark', d: 'rear', bar: 4, scute: 1, flat: 1 }, snapper: { L: 1, H: .38, W: .17, pk: .4, nz: .65, tl: 'fork', d: 'spiny' },
  salmon: { L: 1.15, H: .28, W: .17, pk: .42, nz: .7, tl: 'fork', d: 'one', ad: 1 }, leviathan: { L: 1.5, H: .3, W: .22, pk: .3, nz: .5, tl: 'deep', d: 'ridge', teeth: 1 },
  marlin: { L: 1.4, H: .3, W: .15, pk: .35, nz: .8, tl: 'lunate', d: 'sail', bill: .55 }, whaleshark: { L: 1.5, H: .3, W: .36, pk: .3, nz: .25, tl: 'shark', d: 'shark', flat: 1 } };
// skin painters: paint one side (x = head->tail 0..256, y = back 0 -> belly 64); mirrored for the other side. G = glow layer for rare fish.
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
function grad(x, stops) { const g = x.createLinearGradient(0, 0, 0, 64); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, 256, 64) }
const dots = (x, n, col, y0, y1, r0, r1, x0 = 0, x1 = 256) => { x.fillStyle = col; for (let i = 0; i < n; i++) { x.beginPath(); x.arc(rnd(x0, x1), rnd(y0, y1), rnd(r0, r1), 0, 7); x.fill() } };
const bars = (x, n, col, x0, x1, top, bot, w) => { x.fillStyle = col; for (let i = 0; i < n; i++) { const cx = x0 + (x1 - x0) * (i + .5) / n; x.beginPath(); x.moveTo(cx - w, top); x.lineTo(cx + w, top); x.lineTo(cx + w * .3, bot); x.lineTo(cx - w * .3, bot); x.fill() } };
const band = (x, col, y, h, x0 = 20, x1 = 250) => { x.fillStyle = col; x.fillRect(x0, y - h / 2, x1 - x0, h) };
const SKIN = {
  sunfish: x => { grad(x, ['#9a4e18', '#f2a43a', '#ffd67a', '#fff0b8']); bars(x, 6, 'rgba(120,35,20,.55)', 45, 220, 2, 55, 10); dots(x, 10, '#f7e8a8', 8, 42, 2, 4) },
  goldentrout: x => { grad(x, ['#74500e', '#b68c20', '#e7c85d', '#fff2bd']); dots(x, 100, '#fff4a3', 2, 38, 1, 2.6); band(x, '#e85c3c', 30, 5, 30, 245) },
  swordfish: x => { grad(x, ['#0a2858', '#163c79', '#6aa4c9', '#d8f1ff']); band(x, '#43d5ff', 30, 3); bars(x, 5, 'rgba(8,24,60,.6)', 40, 200, 0, 28, 5) },
  anglerfish: x => { grad(x, ['#100c25', '#20163c', '#4a3b70', '#7764a6']); dots(x, 80, '#aaff55', 4, 38, 1, 2.8); band(x, '#aaff55', 27, 2, 30, 245) },
  minnow: x => { grad(x, ['#5d6440', '#8b9070', '#c9ccbf', '#eceee6']); band(x, '#3a3d2a', 30, 4) },
  shiner: x => { grad(x, ['#5f7f74', '#a8c0c0', '#e8eef2', '#ffffff']); band(x, '#f2c8d8', 30, 3); band(x, '#7a9aa0', 26, 1.5) },
  dace: x => { grad(x, ['#3e4a52', '#7d8b94', '#d4dade', '#f2f4f5']); band(x, '#2c3238', 28, 2) },
  bluegill: x => { grad(x, ['#2f4f2a', '#4f7a46', '#9a9a50', '#ff9a3c']); bars(x, 7, 'rgba(25,45,30,.45)', 40, 220, 2, 52, 9); x.fillStyle = '#10161a'; x.beginPath(); x.ellipse(52, 30, 8, 6, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(80,170,200,.35)'; x.fillRect(10, 36, 40, 4) },
  perch: x => { grad(x, ['#3d4a18', '#8f9a2e', '#d9cf5c', '#f4ecc4']); bars(x, 7, 'rgba(30,38,12,.75)', 45, 225, 0, 46, 9) },
  carp: x => { grad(x, ['#5c4a22', '#9a7a3a', '#c9a456', '#efdca8']) },
  trout: x => { grad(x, ['#3e5a2e', '#7a8a4a', '#d8d0b0', '#f6f2e6']); band(x, 'rgba(255,79,160,.75)', 30, 9, 30, 245); dots(x, 140, '#121410', 0, 34, 1, 2.4) },
  bass: x => { grad(x, ['#3a4a1a', '#7a8a2e', '#c8b860', '#f2ecd0']); x.fillStyle = 'rgba(25,32,10,.8)'; for (let i = 0; i < 26; i++) { x.beginPath(); x.ellipse(40 + i * 8, 30 + Math.sin(i * 1.7) * 3, 6, 5 + rnd(0, 3), rnd(0, 3), 0, 7); x.fill() } },
  catfish: x => { grad(x, ['#3c4a58', '#6f8496', '#aebcc6', '#f4f4f0']); dots(x, 26, 'rgba(20,24,30,.8)', 8, 40, 1.2, 2.4, 30, 240) },
  pike: x => { grad(x, ['#2c3c16', '#4f6a24', '#a6b05a', '#efeccc']); x.fillStyle = 'rgba(232,236,170,.85)'; for (let r = 0; r < 4; r++) for (let i = 0; i < 18; i++) { x.beginPath(); x.ellipse(40 + i * 11 + r * 4, 10 + r * 9 + rnd(-1, 1), 4, 2.2, rnd(-.3, .3), 0, 7); x.fill() } },
  eel: x => { grad(x, ['#3a3a26', '#5a5a3a', '#9a9468', '#e8e0b0']); band(x, 'rgba(200,210,230,.25)', 30, 2) },
  gar: x => { grad(x, ['#3a4630', '#6a7a5a', '#b8b898', '#e6e4cc']); dots(x, 70, '#1c2216', 2, 42, 1.4, 3, 20, 250) },
  koi: x => { grad(x, ['#ffffff', '#fbf8f2', '#ffffff', '#ffffff']); x.fillStyle = '#ff5a10'; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(rnd(25, 215), rnd(0, 26), rnd(14, 26), rnd(8, 14), rnd(0, 3), 0, 7); x.fill() } dots(x, 5, '#111', 0, 20, 3, 6, 60, 230) },
  cod: x => { grad(x, ['#5a5030', '#8a7a4c', '#cdc39e', '#f2ece0']); dots(x, 220, 'rgba(70,58,30,.7)', 0, 38, .8, 2.2); band(x, '#f4f0e0', 22, 2, 30, 245) },
  sturgeon: x => { grad(x, ['#4a5058', '#7a828c', '#b0b6bc', '#ecedee']) },
  snapper: x => { grad(x, ['#b81e14', '#e0402a', '#ff7a60', '#ffd0c0']); dots(x, 40, 'rgba(255,200,150,.35)', 5, 40, 1, 2) },
  salmon: x => { grad(x, ['#34485e', '#6b8aa4', '#d6dee6', '#fafcfd']); dots(x, 60, '#0e1418', 0, 20, 1, 2.2); band(x, 'rgba(150,255,200,.18)', 28, 8) },
  leviathan: x => { grad(x, ['#120a2e', '#2a1a5a', '#4a2a8a', '#7a5aff']) },
  marlin: x => { grad(x, ['#0c1e5a', '#1a3a8a', '#b8c8e0', '#f2f6ff']); x.fillStyle = 'rgba(120,200,255,.7)'; for (let i = 0; i < 14; i++) x.fillRect(50 + i * 13, 14, 3, 30) },
  whaleshark: x => { grad(x, ['#1e2a38', '#34485a', '#4a5e70', '#e8ecee']); x.strokeStyle = 'rgba(230,240,245,.5)'; x.lineWidth = 1; for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(30 + i * 14, 0); x.lineTo(30 + i * 14, 44); x.stroke() } dots(x, 160, '#eef2f4', 0, 44, 1, 2.3) } };
const GLOW = { trout: x => band(x, '#ff4fa0', 30, 6, 30, 245), leviathan: x => { x.strokeStyle = '#ff4a10'; x.lineWidth = 2.2; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(30 + i * 24, 4); x.bezierCurveTo(40 + i * 24, 20, 20 + i * 24, 30, 36 + i * 24, 48); x.stroke() } band(x, '#ff6a20', 30, 2) },
  snapper: x => { x.strokeStyle = '#ff7a10'; x.lineWidth = 1.2; for (let i = 0; i < 14; i++) { x.beginPath(); x.moveTo(rnd(20, 240), rnd(5, 45)); x.lineTo(rnd(20, 240), rnd(5, 45)); x.stroke() } },
  marlin: x => { x.fillStyle = '#5ad8ff'; for (let i = 0; i < 14; i++) x.fillRect(50 + i * 13, 16, 2, 26) }, salmon: x => band(x, '#7affc0', 28, 3), goldentrout: x => { x.fillStyle = '#fff4a3'; for (let i = 0; i < 50; i++) { x.beginPath(); x.arc(20 + i * 4.2, 10 + (i % 4) * 10, 1.2, 0, 7); x.fill() } }, anglerfish: x => { x.strokeStyle = '#aaff55'; x.lineWidth = 3; x.beginPath(); x.moveTo(130, 8); x.quadraticCurveTo(160, -8, 174, 14); x.stroke(); x.fillStyle = '#aaff55'; x.beginPath(); x.arc(174, 14, 5, 0, 7); x.fill() } };
const FIN = { sunfish: '#f28b32', goldentrout: '#d4a82c', swordfish: '#1a4c8a', anglerfish: '#8b70bb', minnow: '#7a7d60', shiner: '#c8d0d0', dace: '#6a747a', bluegill: '#3a5a3a', perch: '#e0782a', carp: '#a8743a', trout: '#7a7050', bass: '#5a6a2a', catfish: '#4a5868', pike: '#c86a2a', eel: '#3a3a28', gar: '#6a6a40', koi: '#ffffff', cod: '#7a6a44', sturgeon: '#6a7078', snapper: '#ff5a3a', salmon: '#5a6a7a', leviathan: '#ff3a00', marlin: '#1a3a8a', whaleshark: '#2a3a4a' };
const SCALY = { eel: 0, catfish: 0, sturgeon: 0, whaleshark: 0, leviathan: .5, marlin: .3 };
let FG = {}; const FM = {};
function finShape(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return new THREE.ShapeGeometry(s).rotateY(-Math.PI / 2) }   // shape x -> +z (toward tail), y up
const TAILS = { fork: [[0, 0], [.32, .36], [.4, .38], [.22, 0], [.4, -.38], [.32, -.36]], deep: [[0, 0], [.3, .48], [.42, .52], [.2, 0], [.42, -.52], [.3, -.48]], square: [[0, .08], [.3, .32], [.36, .26], [.34, 0], [.36, -.26], [.3, -.32], [0, -.08]],
  round: [[0, .08], [.22, .26], [.34, .16], [.37, 0], [.34, -.16], [.22, -.26], [0, -.08]], lunate: [[0, 0], [.2, .5], [.34, .6], [.16, 0], [.34, -.6], [.2, -.5]], shark: [[0, .05], [.4, .5], [.46, .46], [.28, 0], [.3, -.2], [.18, -.22], [0, -.05]], eel: [[0, .06], [.2, .04], [.26, 0], [.2, -.04], [0, -.06]] };
function fishGeo(id) { if (FG[id]) return FG[id]; const S = SHAPE[id] || SHAPE.minnow, L = 1.6 * S.L, NS = 30, NT = 18, pos = [], uv = [], idx = [];
  const prof = s => { let p = s < S.pk ? Math.pow(Math.sin(Math.PI / 2 * s / S.pk), S.nz) : Math.pow(Math.cos(Math.PI / 2 * (s - S.pk) / (1 - S.pk)), .85); if (S.tl === 'eel') p = s < .1 ? Math.pow(s / .1, .6) : 1 - (s - .1) * .75; return Math.max(p, s > .5 ? .16 * (S.tl === 'eel' ? .4 : 1) : .02) };
  for (let i = 0; i <= NS; i++) { const s = i / NS, p = prof(s), z = -L / 2 + s * L; for (let j = 0; j <= NT; j++) { const a = j / NT * Math.PI * 2, cy = Math.cos(a), sx = Math.sin(a), belly = cy < 0 ? (S.flat ? .7 : .92) : 1;
      let w = S.W * p, h = S.H * p * belly; if (S.duck && s < .18) { h *= .6 + s * 2; w *= 1.1 } pos.push(sx * w, cy * h, z); uv.push(s, j / NT) } }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + NT + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); body.setIndex(idx); body.computeVertexNormals();
  const ts = S.H / .3 * (S.tl === 'eel' ? 1 : 1), tail = finShape(TAILS[S.tl]).scale(1, ts, ts), fins = [], top = s => S.H * prof(s) * .97, zat = s => -L / 2 + s * L, bot = s => -S.H * prof(s) * (S.flat ? .68 : .9);
  const dor = (s0, s1, h, sw = .5) => { const a = zat(s0), b = zat(s1), y0 = top(s0), y1 = top(s1); fins.push(finShape([[a, y0 - .02], [a + (b - a) * sw * .5, y0 + h], [a + (b - a) * sw, y0 + h * .85], [b, y1 + h * .15], [b, y1 - .02]]).rotateY(Math.PI).scale(-1, 1, -1)) };
  const anal = (s0, s1, h) => { const a = zat(s0), b = zat(s1); fins.push(finShape([[a, bot(s0) + .02], [a + (b - a) * .3, bot(s0) - h], [b, bot(s1) - h * .3], [b, bot(s1) + .02]]).rotateY(Math.PI).scale(-1, 1, -1)) };
  const d = S.d, H = S.H; if (d === 'one') dor(.36, .55, H * .7); else if (d === 'two') { dor(.3, .5, H * .75); dor(.53, .72, H * .55) } else if (d === 'three') { dor(.25, .4, H * .55); dor(.43, .6, H * .5); dor(.63, .8, H * .4) }
  else if (d === 'spiny') dor(.28, .78, H * .65, .4); else if (d === 'long') dor(.3, .75, H * (S.longfin ? .9 : .55), .3); else if (d === 'small') dor(.3, .4, H * .7); else if (d === 'rear') dor(.66, .82, H * .7); else if (d === 'eel') dor(.3, 1, H * .5, .2);
  else if (d === 'sail') dor(.18, .75, H * 1.5, .35); else if (d === 'shark') dor(.38, .55, H * 1.1, .6); else if (d === 'ridge') { for (let k = 0; k < 6; k++) dor(.2 + k * .1, .27 + k * .1, H * .5, .3) }
  if (S.ad) dor(.76, .82, H * .25); if (d === 'eel') anal(.45, 1, H * .5); else anal(.62, .78, H * (S.longfin ? .7 : .45));
  const finG = mergeGeometries(fins.map(g => { g.deleteAttribute('uv'); return g.toNonIndexed() })); finG.computeVertexNormals();
  const side = finShape([[0, 0], [.1, -.05 * ts], [.3 * Math.min(1.5, ts), -.12 * ts], [.24, 0]]).rotateY(Math.PI).scale(-1, 1, -1);
  const extra = []; if (S.bill) extra.push(new THREE.ConeGeometry(.04, S.bill * L, 6).rotateX(-Math.PI / 2).translate(0, H * .05, -L / 2 - S.bill * L / 2 + .03));
  if (S.snout) extra.push(new THREE.CylinderGeometry(.02, .045, S.snout * L * .5, 6).rotateX(-Math.PI / 2).translate(0, 0, -L / 2 - S.snout * L * .2));
  if (S.bar) for (let k = 0; k < S.bar; k++) { const sx = k % 2 ? 1 : -1, row = Math.floor(k / 2), len = .25 - row * .05; extra.push(new THREE.CylinderGeometry(.006, .012, len, 4).translate(0, -len / 2, 0).rotateX(-.6 - row * .25).rotateZ(sx * (.35 + row * .25)).translate(sx * S.W * .25, -H * .1 - row * .02, -L / 2 + .06)) }
  if (S.scute) for (let r = -1; r <= 1; r++) for (let i = 0; i < 12; i++) { const s = .12 + i * .06, a = r * 1.2; extra.push(new THREE.ConeGeometry(.025, .06, 4).translate(Math.sin(a) * S.W * prof(s), Math.cos(a) * S.H * prof(s), zat(s))) }
  const ex = extra.length ? mergeGeometries(extra.map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g.index ? g.toNonIndexed() : g })) : null; if (ex) ex.computeVertexNormals();
  const ez = zat(S.bill ? .1 : .09), ey = H * .3;
  return FG[id] = { body, tail, fin: finG, side, ex, L, eye: { x: S.W * prof(.1) * .92, y: ey * prof(.1) / Math.max(.1, prof(.25)) * .6 + H * .05, z: ez, r: .035 + S.H * .08 }, sideZ: zat(S.pk * .8 + .05), sideY: -H * .35, tailZ: L / 2 - .02 } }
const EYEG = new THREE.SphereGeometry(1, 10, 8), PUPG = new THREE.SphereGeometry(.55, 8, 6), PUPM = new THREE.MeshBasicMaterial({ color: 0x050505 });
const IRIS = { koi: '#c8a040', pike: '#d8c040', bass: '#a06020', snapper: '#ffcc40', leviathan: '#ff3a00', catfish: '#202020' };
function fishMat(id, r) { if (FM[id]) return FM[id]; const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d'), side = document.createElement('canvas'); side.width = 256; side.height = 64; const y = side.getContext('2d');
  if (SKIN[id]) SKIN[id](y);
  else if (LOOK[id]) {
    const [back, belly, pattern, accent] = LOOK[id];
    grad(y, [back, back, belly]);
    if (pattern === 1) bars(y, 6, accent, 34, 215, 10, 39, 8);
    if (pattern === 2) dots(y, 70, accent, 3, 42, 1, 3, 30, 235);
    if (pattern === 3) band(y, accent, 26, 3);
    if (pattern === 4) dots(y, 36, accent, 8, 41, 3, 7, 35, 220);
  } else SKIN.minnow(y);
  const sc = SCALY[id] ?? 1; if (sc) { y.strokeStyle = `rgba(0,0,0,${.13 * sc})`; y.lineWidth = .8; for (let row = 0; row < 12; row++) for (let i = 0; i < 44; i++) { y.beginPath(); y.arc(14 + i * 5.6 + (row % 2) * 2.8, row * 5.4, 3.4, .2 * Math.PI, .8 * Math.PI); y.stroke() } y.fillStyle = `rgba(255,255,255,${.06 * sc})`; for (let i = 0; i < 300; i++) y.fillRect(rnd(10, 250), rnd(0, 60), 1.5, 1) }
  if (id === 'carp' || id === 'koi') { y.strokeStyle = 'rgba(60,40,10,.35)'; y.lineWidth = 1; for (let row = 0; row < 7; row++) for (let i = 0; i < 24; i++) { y.beginPath(); y.arc(20 + i * 10 + (row % 2) * 5, row * 9, 6, .15 * Math.PI, .85 * Math.PI); y.stroke() } }
  if (id === 'sturgeon') { y.fillStyle = '#e8ecef'; for (let i = 0; i < 14; i++) { y.beginPath(); y.moveTo(30 + i * 15, 18); y.lineTo(34 + i * 15, 14); y.lineTo(38 + i * 15, 18); y.lineTo(34 + i * 15, 22); y.fill() } }
  y.strokeStyle = 'rgba(0,0,0,.35)'; y.lineWidth = 1.5; y.beginPath(); y.moveTo(44, 6); y.quadraticCurveTo(52, 30, 44, 54); y.stroke();   // gill cover
  y.fillStyle = 'rgba(0,0,0,.25)'; y.fillRect(8, 0, 30, 4);   // darker head top
  // mirror the side onto the far side: v 0 back -> .5 belly -> 1 back (texture is u = head->tail, v around)
  x.drawImage(side, 0, 0); x.save(); x.translate(0, 128); x.scale(1, -1); x.drawImage(side, 0, 0); x.restore();   // back at both edges, belly in the middle
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  let em = null; const gl = GLOW[id]; if (gl && (r >= 1 || id === 'trout')) { const e = document.createElement('canvas'); e.width = 256; e.height = 128; const g = e.getContext('2d'), sd = document.createElement('canvas'); sd.width = 256; sd.height = 64; const h = sd.getContext('2d'); h.fillStyle = '#000'; h.fillRect(0, 0, 256, 64); gl(h);
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128); g.globalAlpha = .3; g.drawImage(cv, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter'; g.drawImage(sd, 0, 0); g.save(); g.translate(0, 128); g.scale(1, -1); g.drawImage(sd, 0, 0); g.restore(); em = new THREE.CanvasTexture(e) }
  const silver = /minnow|shiner|dace|salmon|marlin|trout|cod/.test(id), glow = r >= 3, fc = FIN[id] || '#888';
  return FM[id] = { body: new THREE.MeshStandardMaterial({ map: tex, metalness: silver ? .45 : .2, roughness: silver ? .28 : .42, emissive: new THREE.Color('#ffffff'), emissiveMap: em || tex, emissiveIntensity: em ? (r >= 4 ? 1.3 : 1) : .28 }),   // non-glow fish keep a soft self-lit skin so colours read at night
    fin: new THREE.MeshStandardMaterial({ color: fc, side: THREE.DoubleSide, transparent: true, opacity: id === 'koi' ? .55 : .8, roughness: .5, depthWrite: false, emissive: new THREE.Color(fc), emissiveIntensity: glow ? .45 : .2 }),
    ex: new THREE.MeshStandardMaterial({ color: id === 'sturgeon' ? '#d8dce0' : id === 'marlin' ? '#1a2a5a' : FIN[id] || '#666', roughness: .5 }),
    eye: new THREE.MeshStandardMaterial({ color: IRIS[id] || '#d8d0b0', roughness: .2, metalness: .3 }) } }
function buildFish(id, r, kg) { const G = fishGeo(id), M = fishMat(id, r), g = new THREE.Group(); g.add(new THREE.Mesh(G.body, M.body), new THREE.Mesh(G.fin, M.fin)); if (G.ex) g.add(new THREE.Mesh(G.ex, M.ex));
  const tail = new THREE.Mesh(G.tail, M.fin); tail.position.z = G.tailZ; g.add(tail);
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(G.side, M.fin); f.position.set(sx * .1, G.sideY, G.sideZ); f.rotation.set(0, sx * .5, sx * 1.2); g.add(f);
    const e = new THREE.Mesh(EYEG, M.eye); e.scale.setScalar(G.eye.r); e.position.set(sx * G.eye.x, G.eye.y, G.eye.z); g.add(e); const pu = new THREE.Mesh(PUPG, PUPM); pu.position.set(sx * .6, 0, -.1); e.add(pu) }
  const sz = Math.max(.5, Math.min(2.6, .55 + Math.cbrt(Math.max(.02, kg)) * .55)) / Math.sqrt((SHAPE[id] || SHAPE.minnow).L); g.scale.setScalar(sz); g.userData.tail = tail; return g }
const ROD_LOOK = { basic: [0x8a5a2b, 0], carbon: [0x1c1c22, 0x2a6aff], pro: [0x2a6aff, 0x2ad0ff], legend: [0xff7a18, 0xff3a00] };
const castFrom = new THREE.Vector3(), castTo = new THREE.Vector3();
const LN = 24;   // fishing line points (sagging curve, not a straight stick)
// two-tone float with a little antenna, tilts on nibbles and plunges on a bite
const BOBG = (() => { const top = new THREE.SphereGeometry(.3, 12, 8, 0, 6.283, 0, Math.PI / 2), bot = new THREE.SphereGeometry(.3, 12, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), st = new THREE.CylinderGeometry(.025, .025, .5, 5).translate(0, .45, 0); return { top, bot, st } })();
const BOBM = { top: new THREE.MeshStandardMaterial({ color: 0xff2a1a, roughness: .35, emissive: 0x3a0500 }), bot: new THREE.MeshStandardMaterial({ color: 0xf4f4ee, roughness: .4 }), st: new THREE.MeshBasicMaterial({ color: 0xffe14a }) };
function mkBobber() { const g = new THREE.Group(); g.add(new THREE.Mesh(BOBG.top, BOBM.top), new THREE.Mesh(BOBG.bot, BOBM.bot), new THREE.Mesh(BOBG.st, BOBM.st)); return g }
function mkLine(S) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LN * 3), 3).setUsage(THREE.DynamicDrawUsage)); const l = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: .75 })); l.frustumCulled = false; l.visible = false; S.add(l); return { line: l, lg } }
// line from rod tip a to b: quadratic sag (slack) plus a small high-frequency shiver when taut
function setLine(lg, a, b, sag, vib, t) { const pa = lg.attributes.position; for (let i = 0; i < LN; i++) { const k = i / (LN - 1), w = 4 * k * (1 - k), sh = vib ? Math.sin(t * 60 + k * 18) * vib * w : 0;
  pa.setXYZ(i, a.x + (b.x - a.x) * k + sh, Math.max(.02, a.y + (b.y - a.y) * k - sag * w), a.z + (b.z - a.z) * k + sh * .7) } pa.needsUpdate = true }
function mkRod(look) { const rg = new THREE.Group(), rm = new THREE.MeshStandardMaterial({ color: look[0], roughness: .5, emissive: look[1] || 0, emissiveIntensity: look[1] ? .7 : 0 }), seg = [];
  for (let i = 0; i < 4; i++) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(.034 - i * .007, .046 - i * .008, .62, 6).translate(0, .31, 0), rm); g.add(m); g.position.y = i ? .62 : 0; (i ? seg[i - 1] : rg).add(g); seg.push(g) }
  const reelM = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .08, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: .8 })); reelM.position.set(.05, .25, 0); rg.add(reelM);
  const tip = new THREE.Object3D(); tip.position.y = .62; seg[3].add(tip); return { rg, rm, seg, tip } }
// progressive bend: each segment curls a bit more toward the tip, like a real blank under load
const bendRod = (seg, b) => seg.forEach((g, i) => { if (i) g.rotation.x = b * (.25 + .3 * i) });
const ROD_IDX = ['basic', 'carbon', 'pro', 'legend'];
function build() {
  const c = W(), e = window.__estate; if (!e) return; const { lakeC, dir, side } = e;
  const shoreAt = u => { const p = lakeC.clone().addScaledVector(side, u).addScaledVector(dir, -e.D * 2); for (let k = 0; k < 300; k++) { if (e.inLake(p.x, p.z)) return p; p.addScaledVector(dir, 1) } return p };
  const base = shoreAt(-55), yaw = Math.atan2(dir.x, dir.z), g = [];
  const harborArt=emberHarborEnabled(Q,window.__cityScene),siteArt=fishingPierSiteEnabled(Q,window.__cityScene);
  const P=(w,h,d,x,y,z,role,index=0)=>{
    const geo=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
    g.push(harborArt?paintDockTimber(THREE,geo,role,index):geo);
  };
  if(!siteArt){
    for(let z=-2,i=0;z<22;z+=1.1,i++)P(4.2,.18,.9,0,1.1,z,'plank',i);
    for(const x of [-1.9,1.9])for(let z=0;z<22;z+=5)P(.35,2.2,.35,x,.3,z,'pile');
    for(const part of fishingPierEdgeParts(emberPierRailsEnabled(Q,window.__cityScene)))P(...part);
  }
  const geo=siteArt?buildFishingPierSite(THREE,mergeGeometries,c.TIER==='low'):mergeGeometries(g);
  g.forEach(part=>part.dispose());
  // Reuse the bounded neutral daytime diffuse grade for the single public
  // pier: the old lake Lambert lighting otherwise turns even warm wood navy.
  // No emissive, scene light, texture or new draw; legacy piers retain Lambert.
  const material=siteArt?fishingPierMatteMaterial(THREE,c.U,POCKET_COURT_DAYLIGHT_GLSL):new THREE.MeshLambertMaterial(harborArt?{color:0xffffff,vertexColors:true}:{color:0x8a6440});
  const dm = new THREE.Mesh(geo,material); dm.name='city-fishing-pier';dm.position.copy(base).setY(0); dm.rotation.y = yaw; c.S.add(dm);
  dock = { base, tip: base.clone().addScaledVector(dir, 20).setY(1.2), yaw, dir, side };
  // Moving feeding schools reward anglers who explore the lake rather than casting from one spot.
  feedingSpots = [];
  for (const [u, v] of [[-150, -40], [150, 35], [0, 95]]) {
    const p = lakeC.clone().addScaledVector(side, u).addScaledVector(dir, v);
    for (let k = 0; k < 45 && !e.inLake(p.x, p.z); k++) p.lerp(lakeC, 0.12);
    if (!e.inLake(p.x, p.z)) continue;
    const mat = new THREE.MeshBasicMaterial({ color: 0x71ffd0, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.55, 32), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(p.x, 0.24, p.z); c.S.add(mesh);
    feedingSpots.push({ mesh, p: p.clone(), target: p.clone(), moveAt: performance.now() / 1000 + 10 + Math.random() * 12 });
  }
  // Tackle & Bait shop: enter on foot through the lakeside doorway.
  shopPos = base.clone().addScaledVector(dir, -14).addScaledVector(side, 9).setY(0);
  shop = mountWalkInShop({scene:c.S, id:'tackle', position:shopPos, yaw, label:'TACKLE & BAIT', pick:c.pick});
  (window.__interactors ||= []).push(p => atShopCounter(shop.layout,p)
    ? {d:-1,label:'Tackle & Bait counter',act:openCounter} : null);
  bobber = mkBobber(); bobber.visible = false; c.S.add(bobber);
  const R0 = mkRod(ROD_LOOK.basic), { rg, rm, seg, tip } = R0; rg.position.set(.32, 1.05, -.15); rg.rotation.x = -.9; rg.visible = false; c.avatar.add(rg);
  const { line, lg } = mkLine(c.S);
  const fm = new THREE.Mesh(new THREE.SphereGeometry(.35, 10, 8).scale(1, .55, 2.1), new THREE.MeshStandardMaterial({ color: 0xc8d0dc, emissive: 0x222222, metalness: .6, roughness: .3 })); fm.visible = false; c.S.add(fm);
  const NDp = 28, dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NDp * 3), 3)); const drops = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xcfefff, size: .22, transparent: true, opacity: .9, depthWrite: false })); drops.frustumCulled = false; drops.visible = false; c.S.add(drops);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); ring.visible = false; c.S.add(ring);
  for(const object of [bobber,line,fm,drops,ring]) object.userData.estatesKeep=true;
  rod = { rg, rm, seg, tip, line, lg, fm, swing: 0, lift: 0, pull: 0, drops, dv: new Float32Array(NDp * 3), ring, from: new THREE.Vector3(), r: 0 };
  window.__fishWorld = { dock, shopPos, shoreAt, shop };
  const decks = window.__decks = window.__decks || []; decks.push({ base, dir, side, v0: -3, v1: 21.6, hw: 2.1, h: 1.2 });
  window.__deckAt = (x, z, maxY) => lakeDeckHeightAt(decks, x, z, maxY);
}
// ---------- UI ----------
const css = document.createElement('style'); css.textContent = `#fBar{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom));display:none;gap:8px;z-index:31}#fBar button,#fUI button{font:700 15px system-ui;padding:11px 16px;min-height:44px;touch-action:manipulation;border-radius:12px;border:1px solid #7dffb066;background:#0b1a12e6;color:#dfffe9}
#fUI{position:fixed;left:0;right:0;margin:0 auto;bottom:calc(140px + env(safe-area-inset-bottom));width:min(92vw,360px);box-sizing:border-box;z-index:32;background:#08120ce8;border:1px solid #7dffb055;border-radius:14px;padding:12px;color:#e8fff0;font:14px system-ui;display:none;text-align:center}
#fUI .bar{position:relative;height:26px;border-radius:8px;background:#1a2a20;margin:10px 0;overflow:hidden}#fUI .zone{position:absolute;top:0;bottom:0;background:#3dff8a88}#fUI .mk{position:absolute;top:-2px;bottom:-2px;width:5px;background:#fff;border-radius:3px}
#fPanel{position:fixed;inset:0;margin:auto;width:min(94vw,420px);height:min(80vh,560px);box-sizing:border-box;overflow:auto;z-index:85;background:#07100bf5;border:1px solid #7dffb055;border-radius:16px;padding:14px;color:#e8fff0;font:14px system-ui;display:none}
#fPanel .x{position:absolute;right:10px;top:8px;background:none;border:0;color:#fff;font-size:20px}#fPanel .g{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}#fPanel .c{border:1px solid #ffffff1a;border-radius:10px;padding:6px 8px;font-size:12px}#fPanel button.b{margin:3px 0;width:100%;padding:9px;border-radius:10px;border:1px solid #7dffb066;background:#12301e;color:#dfffe9;font-weight:700}
#fUI .fMeter{height:6px;margin:5px 0 11px;border-radius:6px;background:#19352a;overflow:hidden}
#fUI .fMeter>i{display:block;height:100%;background:var(--f-meter,#62e9b4);transform-origin:left;transform:scaleX(var(--f-progress,0))}
#fUI[data-reel=run] .zone{background:#ff945488}#fUI[data-reel=run] #fReel{border-color:#ff9454}
#fReel,#fHook,#fCancel{min-height:44px}#fCancel{min-width:44px;vertical-align:middle}#fReel:focus-visible,#fHook:focus-visible,#fGo:focus-visible,#fAimCancel:focus-visible,#fCancel:focus-visible{outline:2px solid #fff;outline-offset:2px}
#fUI .fAimActions{display:flex;gap:8px}#fGo{flex:1;min-width:0;font-size:18px}#fAimCancel{flex:none;background:#132018;border-color:#9ab7a28c;color:#e8fff0}
@media (max-height:460px){#fUI{bottom:calc(78px + env(safe-area-inset-bottom));width:min(62vw,330px);padding:6px 10px}#fUI .bar{height:18px;margin:5px 0}#fUI .fMeter{margin-bottom:5px}}
.nv{font-size:11px;opacity:.7}`; document.head.append(css);
const bar = document.createElement('div'); bar.id = 'fBar'; bar.innerHTML = '<button id="fCast">🎣 Fish</button><button id="fShop">🛒 Tackle & Bait</button>'; document.body.append(bar);
const ui = document.createElement('div'); ui.id = 'fUI'; document.body.append(ui);
// Stop control: built once and only shown/hidden, so a reel panel rebuild (innerHTML) or the fight ending never swaps the button out from under a tap
let stopShown = false; const stopBtn = document.createElement('button'); stopBtn.id = 'fCancel'; stopBtn.type = 'button'; stopBtn.textContent = '×'; stopBtn.setAttribute('aria-label', 'Stop fishing'); stopBtn.onclick = () => stop();
function stopCtl(on) { stopShown = !!on; stopBtn.style.display = on ? '' : 'none'; if (on && stopBtn.parentNode !== ui) ui.append(stopBtn) }
new MutationObserver(() => { if (stopShown && stopBtn.parentNode !== ui) ui.append(stopBtn) }).observe(ui, { childList: true });
// Commit actions on the same native button click for touch, mouse, and keyboard.
const conveyFocus = (from, to) => { if (from) to.focus({ preventScroll: true }) };
const panel = document.createElement('div'); panel.id = 'fPanel'; document.body.append(panel);
const NV = '<div class="nv">🪙 Lake coins: free in-game points with no real value. Not sold for XRP, not withdrawable.</div>';
// ---------- fishing flow ----------
let state = 'idle', cur = null;
let FISHOK = false;
// cast = aim: a power meter swings; release in the gold band for a Perfect cast (wider reel zone on this fish)
const ripple = (p, a) => window.__lakeRipple && window.__lakeRipple(p.x, p.z, a);
let aimT = 0; const FL = { on: 0, t0: 0, dur: 1, h: 3 };   // bobber flight
function doCast() {
  if (state !== 'idle' || !FISHOK) return;
  stopCtl(false);
  const focused = document.activeElement === $('fCast');
  state = 'aim'; aimT = performance.now(); ui.style.display = 'block';
  ui.innerHTML = `<b>🎯 Aim your cast</b> <span class="nv">tap in the gold band for a Perfect cast</span><div class="bar"><div class="zone" style="left:0;width:100%;background:linear-gradient(90deg,#3dff8a33,#3dff8a99)"></div><div class="zone" style="left:72%;width:14%;background:#ffc64acc"></div><div class="mk" id="fMk"></div></div><div class="fAimActions"><button id="fGo" type="button">🎣 Cast!</button><button id="fAimCancel" type="button" aria-label="Cancel cast">Cancel</button></div>`;
  const go = $('fGo'); go.onclick = () => castAt(aimPow()); $('fAimCancel').onclick = stop; conveyFocus(focused, go) }
const aimPow = () => { const u = ((performance.now() - aimT) / 1300) % 2; return u < 1 ? u : 2 - u };
let castGen = 0;   // bumps on every cast: timers/awaits from a cancelled cast must not act on the next one
async function castAt(pow) {
  if (state !== 'aim') return; const focused = document.activeElement === $('fGo'); const gen = ++castGen; cur = null; if (bait !== 'worm' && !(prof.bait[bait] > 0)) bait = 'worm';   // used up: fall back to worms (the server does the same)
  const c = W(), e = window.__estate, fw = new THREE.Vector3(); c.C.getWorldDirection(fw); fw.y = 0; fw.normalize();
  const from = isAboard() ? window.__boat.pos : c.P.pos, perfect = pow >= .72 && pow <= .86; let dist = 6 + 20 * pow, tgt = from.clone().addScaledVector(fw, dist);
  const estatesActive=Boolean(window.__estatesIslandLive?.active);
  const target=resolveLakeCast({origin:from,direction:fw,power:pow,inWater:estatesActive?(x,z)=>estatesLakeWaterAt({x,z}):(x,z)=>e.inLake(x,z)});
  if(!target){state='idle';ui.style.display='none';msg('Aim toward open water to cast.');return;}
  dist=target.distance;tgt.set(target.x,from.y,target.z);
  const spotDistance = feedingSpots.reduce((best, s) => Math.min(best, Math.hypot(tgt.x - s.p.x, tgt.z - s.p.z)), Infinity);
  const activityBonus = feedingSpotBonus(spotDistance, 9), activeFeeding = activityBonus > 1;
  state = 'wait'; rod.swing = 1; rod.tip.getWorldPosition(castFrom); castTo.copy(tgt).setY(0.45); bobber.position.copy(castFrom); bobber.visible = true; FL.t0 = performance.now() / 1000 + .28; FL.dur = .55 + dist / 32; FL.h = 2 + dist * .16; FL.on = 1; ui.style.display = 'block';
  ui.innerHTML = `${perfect ? '<b style="color:#ffc64a">✨ Perfect cast!</b><br>' : ''}${activeFeeding ? '<b style=color:#71ffd0>🐟 Feeding frenzy! Wider reel zone</b><br>' : ''}🎣 Watch the bobber… <div class="nv">bait: ${bait} · hook too early and it spooks</div><button id="fHook">Hook!</button> <button id="fStop">Reel in</button>`; ui.querySelector('#fStop').onclick = stop; ui.querySelector('#fHook').onclick = hook; conveyFocus(focused, $('fHook'));
  let nc = null;
  if (tok()) { const r = await api('cast', { bait, deep: isDeep(), onBoat: isAboard(), boatId: window.__boat?.cur?.id, weather: weather(), near: FISHOK ? 1 : 0, x: Math.round(from.x), z: Math.round(from.z) }).catch(() => ({ error: 'offline' })); if (gen !== castGen || state !== 'wait') return; if (r.error) { msg(r.error === 'too_fast' ? 'Easy! Wait a few seconds between casts.' : r.error === 'not_near_water' ? 'Get closer to the water to fish.' : r.error === 'hourly_limit' ? 'The fish need a rest (hourly limit). Try later.' : 'Server busy, try again.'); return } nc = { ...r, srv: true } }
  else { const f = roll(prof.rod, prof.bait[bait] > 0 || bait === 'worm' ? bait : 'worm', { night: night(), deep: isDeep(), weather: weather(), boatId: window.__boat?.cur?.id, onBoat: isAboard() }); nc = { fish: f, wait: 2500 + Math.random() * 6000, hits: f.hits, zone: f.zone, r: f.r } }
  if (state !== 'wait' || gen !== castGen) return; cur = nc; cur.perfect = perfect; if (perfect) cur.zone = Math.min(.6, cur.zone * 1.4); if (activeFeeding) { cur.zone = Math.min(.6, cur.zone * activityBonus); if (!cur.srv) cur.wait = Math.max(1400, cur.wait * .78); }
  cur.t0 = cur.srv ? performance.now() : Math.max(performance.now(), (FL.t0 + FL.dur) * 1000); cur.nib = [.5 + Math.random() * .15, .78 + Math.random() * .1].filter(() => Math.random() < .85).map(k => k * cur.wait); spawnStalker(); setTimeout(() => { if (gen === castGen) bite() }, Math.max(0, cur.t0 - performance.now()) + cur.wait) }
function bite() {
  if (state !== 'wait' || !cur) return;
  const focused = ui.contains(document.activeElement), gen = castGen;
  state = 'bite'; cur.biteT = performance.now();
  ui.innerHTML = '<b role="status">Float under! Hook now.</b><div id="fBiteMeter" class="fMeter" aria-hidden="true" style="--f-progress:1;--f-meter:#ffd075"><i></i></div><button id="fHook">Hook it!</button>';
  $('fHook').onclick = hook; stopCtl(true); conveyFocus(focused, $('fHook')); ripple(bobber.position, 1.4);
  setTimeout(() => { if (state === 'bite' && gen === castGen) { msg('It got away… (hook faster)'); land(false) } }, BITE_MS);
}
function hook() {
  if (state === 'wait') { ripple(bobber.position, 1); STK.on = 0; streak = 0; msg(cur ? '💨 Too early! The fish spooked. Wait for the big dip.' : 'Too early!'); return }
  if (state !== 'bite') return;
  if (biteRemaining(performance.now(), cur.biteT) <= 0) { msg('It got away… (hook faster)'); land(false); return }
  state = 'reel'; cur.hit = 0; cur.miss = 0; cur.tension = 0; cur.rodTier = tier(SHOP.rods, prof.rod); cur.z0 = Math.random() * (1 - cur.zone);
  cur.spd = 0.7 + 0.35 * cur.r; cur.ph = 0; cur.run = 0; cur.nextRun = performance.now() + 1500 + Math.random() * 1500;
  const focused = ui.contains(document.activeElement);
  ui.innerHTML = '<b id="fCue" role="status"></b> <span id="fCount" class="nv"></span><div class="bar" aria-hidden="true"><div id="fZone" class="zone"></div><div class="mk" id="fMk"></div></div><div id="fTensionLabel" class="nv"></div><div id="fTension" class="fMeter" role="progressbar" aria-label="Line tension" aria-valuemin="0" aria-valuemax="100"><i></i></div><button id="fReel" style="width:70%">Reel</button>';
  $('fReel').onclick = tapReel; stopCtl(true); conveyFocus(focused, $('fReel')); drawReel();
}
function drawReel() {
  if (state !== 'reel') return;
  const run = cur.run > performance.now(), key = run ? 'run' : 'reel';
  if (ui.dataset.reel !== key || !$('fCue').textContent) {
    ui.dataset.reel = key;
    $('fCue').textContent = run ? 'Fish is running. Wait.' : 'Reel when the marker is in the band.';
  }
  $('fCount').textContent = cur.hit + '/' + cur.hits + ' · misses ' + cur.miss + '/3';
  $('fZone').style.left = cur.z0 * 100 + '%';
  $('fZone').style.width = cur.zone * 100 + '%';
  const pct = Math.min(100, Math.round(cur.tension * 100)), tension = $('fTension');
  $('fTensionLabel').textContent = 'Line tension ' + pct + '%';
  tension.setAttribute('aria-valuenow', pct);
  tension.style.setProperty('--f-progress', pct / 100);
  tension.style.setProperty('--f-meter', pct >= 75 ? '#ff7456' : pct >= 45 ? '#ffc76a' : '#62e9b4');
}
function tapReel() { if (state !== 'reel') return; const m = (Math.sin(cur.ph) + 1) / 2, running = cur.run > performance.now();
  const result = resolveFightTap({ position: m, zoneStart: cur.z0, zoneWidth: cur.zone, running, tension: cur.tension || 0, rodTier: cur.rodTier || 0, rarity: cur.r || 0 });
  cur.tension = result.tension;
  if (result.hit) { cur.hit++; rod.pull = 1; cur.z0 = Math.random() * (1 - cur.zone); ripple(bobber.position, .7) }
  else { cur.miss++; rod.pull = running ? .4 : .15 }
  if (result.broke || cur.miss >= 3) { msg('Line snapped!'); land(false) } else if (cur.hit >= cur.hits) land(true); else drawReel() }
// fish shadows: ambient fish cruising the shallows + the one stalking your bobber (slot 0)
const STK = { on: 0, x: 0, z: 0, hd: 0, sz: 1, a0: 0, r0: 12 }, AMB = [];
function spawnStalker() { const b = castTo; STK.on = 1; STK.a0 = Math.random() * 6.283; STK.r0 = 9 + Math.random() * 5; STK.sz = .7 + .38 * (cur.r || 0) + Math.random() * .2; STK.x = b.x + Math.cos(STK.a0) * STK.r0; STK.z = b.z + Math.sin(STK.a0) * STK.r0 }
function fishingClock(now) {
  if (state === 'bite') $('fBiteMeter')?.style.setProperty('--f-progress', biteRemaining(now, cur.biteT));
  if (state === 'wait' && cur && !FL.on) {
      if (cur.nib && cur.nib.length && now - cur.t0 > cur.nib[0]) { cur.nib.shift(); cur.dip = now; ripple(bobber.position, .45); const nb = ui.querySelector('.nv'); if (nb) nb.textContent = '…a nibble. Not yet!' }
  }
  if (state === 'reel' && cur) {
    const run = cur.run > now;
      if (!run && now > cur.nextRun && cur.r > 0) { cur.run = now + 700 + 180 * cur.r; cur.nextRun = cur.run + Math.max(1200, 3200 - 350 * cur.r) + Math.random() * 1200; ripple(bobber.position, 1.1); drawReel() }
      else if (cur.run && now > cur.run && cur.runShown !== cur.run) { cur.runShown = cur.run; drawReel() }
      if (now - cur.biteT > 17500) { msg('It wore you out and slipped away…'); land(false) }
  }
}
const bobberWater = (x, z, e) => window.__estatesIslandLive?.active ? estatesLakeWaterAt({ x, z }) : e.inLake(x, z, -1);
function shadows(t, dt, near) { const FS = window.__lakeFish, e = window.__estate; if (!e) return; const bx = bobber.position.x, bz = bobber.position.z, now = performance.now();
  if (STK.on && cur && (state === 'wait' || state === 'bite' || state === 'reel')) { let tx, tz;
    if (state === 'wait') { const k = Math.max(0, Math.min(1, (now - cur.t0) / cur.wait)), rr = 1.1 + (STK.r0 - 1.1) * Math.pow(1 - k, .8), a = STK.a0 + k * 5.5; tx = bx + Math.cos(a) * rr; tz = bz + Math.sin(a) * rr;
      if ((cur.r || 0) >= 3 && !cur.teased && k > .3) { cur.teased = 1; leapFish(STK.x, STK.z, 'carp', 0, cur.r >= 4 ? 80 : 20, 1); const nb = ui.querySelector('.nv'); if (nb) nb.textContent = '😮 Something BIG just jumped…' }
    }
    else if (state === 'bite') { tx = bx; tz = bz }
    else { const run = cur.run > now, a = t * (run ? 2.6 : 1.2) + STK.a0, me = isDeep() ? window.__boat.pos : W().P.pos, pr = Math.min(.75, cur.hit / Math.max(1, cur.hits) * .8), cx = castTo.x + (me.x - castTo.x) * pr, cz = castTo.z + (me.z - castTo.z) * pr; tx = cx + Math.cos(a) * (run ? 4 : 1.6); tz = cz + Math.sin(a) * (run ? 4 : 1.6); if (!bobberWater(tx, tz, e)) { tx = castTo.x; tz = castTo.z }
    }
    const dx = tx - STK.x, dz = tz - STK.z, d = Math.hypot(dx, dz), sp = Math.min(d, dt * (state === 'reel' ? 9 : 5)); if (d > .01) { STK.x += dx / d * sp; STK.z += dz / d * sp; STK.hd = Math.atan2(dz, dx) }
    if (FS?.[0]) { if (bobberWater(STK.x, STK.z, e)) FS[0].set(STK.x, STK.z, STK.hd, STK.sz); else FS[0].w = 0 } } else { STK.on = 0; if (FS?.[0]) FS[0].w = 0 }
  if (!FS?.length) return;
  // ambient: a few fish around whoever is fishing (or near the dock), drifting between random points
  const ax = near ? near.x : dock.tip.x, az = near ? near.z : dock.tip.z;
  if (!AMB.length) for (let i = 0; i < FS.length - 1; i++) AMB.push({ x: ax, z: az, tx: ax, tz: az, hd: 0, sz: .5 + Math.random() * .7, sp: .8 + Math.random() * 1.2, w: 0 });
  AMB.forEach((f, i) => { let dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz);
    if (d < .5 || Math.hypot(f.x - ax, f.z - az) > 45) { for (let k = 0; k < 8; k++) { const a = Math.random() * 6.283, r = 6 + Math.random() * 26, x = ax + Math.cos(a) * r, z = az + Math.sin(a) * r; if (e.inLake(x, z, -2)) { f.tx = x; f.tz = z; if (!f.w || Math.hypot(f.x - ax, f.z - az) > 45) { f.x = x + 3; f.z = z } break } } dx = f.tx - f.x; dz = f.tz - f.z; d = Math.hypot(dx, dz) || 1 }
    const sp = f.sp * dt * (1 + .3 * Math.sin(t * 2 + i)); f.x += dx / d * sp; f.z += dz / d * sp; f.hd += (Math.atan2(dz, dx) - f.hd + Math.PI * 3) % (Math.PI * 2) - Math.PI > 0 ? dt * 2 : -dt * 2; f.hd = Math.atan2(dz, dx);
    f.w = e.inLake(f.x, f.z, -1) ? f.sz : 0; FS[i + 1].set(f.x, f.z, f.hd, f.w) }) }
// catch streak (just for fun, no coin effect) + leaping fish
let streak = 0, srvBest = 0; const STKS = () => streak >= 2 ? `<div style="color:#ffb020;font-weight:800;margin-top:4px">🔥 ${streak} catch streak${streak >= 5 ? ' · on fire!' : ''}${srvBest && streak >= srvBest ? ' · new weekly best!' : ''}</div>` : '';
const LEAP = { list: [], next: 0, meshes: {} };
function leapFish(x, z, id = 'minnow', r = 0, kg = .3, big = 0) { const c = W(); if (!c) return; const key = id + (big ? 'b' : ''); let m = LEAP.meshes[key];
  if (!m) { m = LEAP.meshes[key] = buildFish(id, r, kg); m.visible = false; c.S.add(m) } if (LEAP.list.some(l => l.m === m)) return;
  const a = Math.random() * 6.283, len = big ? 4 : 2 + Math.random() * 1.5; LEAP.list.push({ m, t: 0, dur: big ? 1.15 : .75, x0: x, z0: z, x1: x + Math.cos(a) * len, z1: z + Math.sin(a) * len, h: big ? 2.6 : 1 + Math.random() * .8 });
  ripple({ x, z }, big ? 1.3 : .6) }
function leaps(t) { const dt = Math.min(.05, t - (leaps.lt || t)); leaps.lt = t; const e = window.__estate;
  for (let i = LEAP.list.length - 1; i >= 0; i--) { const l = LEAP.list[i]; l.t += dt; const k = l.t / l.dur, m = l.m;
    if (k >= 1) { m.visible = false; ripple({ x: l.x1, z: l.z1 }, l.h > 2 ? 1.5 : .7); if (l.h > 2 && rod) splash(new THREE.Vector3(l.x1, .3, l.z1)); LEAP.list.splice(i, 1); continue }
    m.visible = true; m.position.set(l.x0 + (l.x1 - l.x0) * k, .2 + Math.sin(k * Math.PI) * l.h, l.z0 + (l.z1 - l.z0) * k); m.rotation.set(0, Math.atan2(l.x0 - l.x1, l.z0 - l.z1), 0); m.rotateX((k - .5) * 2.4); if (m.userData.tail) m.userData.tail.rotation.y = Math.sin(t * 30) * .7 }
  // now and then an ambient fish jumps near whoever is fishing
  if (FISHOK && e && t > LEAP.next) { LEAP.next = t + 7 + Math.random() * 12; const f = AMB[Math.floor(Math.random() * AMB.length)];
    if (f && f.w > 0) { const sp = ['minnow', 'bluegill', 'perch', 'shiner', 'trout'][Math.floor(Math.random() * 5)]; leapFish(f.x, f.z, sp, sp === 'trout' ? 1 : 0, .4) } } }
async function land(ok) { const was = cur, gen = castGen; if (!was) return; stopCtl(false); was.bob = bobber.position.clone(); state = 'idle'; bobber.visible = false;
  let f = null; if (was.srv) { const r = await api('reel', { cid: was.cid, ok }).catch(() => ({})); if (r.fish) { f = r.fish; prof = r.profile; W()._ft = r.today; if (r.streak) { streak = r.streak.cur - 1; srvBest = r.streak.wbest } } else if (ok && gen === castGen && state === 'idle') return msg(r.error === 'timing' ? 'Too slow, it slipped off.' : 'Server busy.') }
  else { if (bait !== 'worm' && prof.bait[bait] > 0) prof.bait[bait]--; if (ok) { f = was.fish; const L = prof.log[f.id] || { n: 0, best: 0 }; L.n++; L.best = Math.max(L.best, f.kg); prof.log[f.id] = L; prof.creel.push([f.id, f.kg, f.val]); prof.n++; prof.xp += xpForCatch(f) } saveLocal() }
  if (!ok) { streak = 0; return } if (!f) return; if (!was.srv) { const saved = guestDailyCatches(); saved.catches.push({ sp: f.id, kg: f.kg }); try { LS.bcFishChallengeLog = JSON.stringify({ day: saved.day, catches: saved.catches }) } catch (e) { } } if (gen !== castGen || state !== 'idle') return; streak++; rod.lift = 1; rod.r = f.r; if (rod.fm) W().S.remove(rod.fm); rod.fm = buildFish(f.id, f.r, f.kg); W().S.add(rod.fm); rod.from.copy(was.bob || bobber.position).setY(.3); rod.fm.position.copy(rod.from); splash(rod.from); window.__citySend && window.__citySend({ t: 'fc' }); dispatchEvent(new CustomEvent('bc-fish-catch', { detail: { today: (was.srv && W()._ft) || 0 } })); ui.style.display = 'none'; await new Promise(r => setTimeout(r, 1100)); if (gen !== castGen || state !== 'idle') return; ui.style.display = 'block'; ui.innerHTML = `<div style="color:${RC[f.r]};font-weight:800">${RN[f.r]}</div><div style="font-size:20px;font-weight:800">🐟 ${f.name}</div>${f.kg} kg · worth ${f.val} 🪙<div class="nv">✓ added to your creel & fish log</div>${STKS()}`; clearTimeout(land.k); land.k = setTimeout(() => { if (state === 'idle') ui.style.display = 'none' }, 2600) }
function splash(p) { const a = rod.drops.geometry.attributes.position, v = rod.dv, n = rod.r < 0 ? 6 : 10 + rod.r * 4; for (let i = 0; i < a.count; i++) { const on = i < n, ang = Math.random() * 6.283, sp = 1 + Math.random() * 2.5; a.setXYZ(i, p.x, on ? .3 : -50, p.z); v[i * 3] = Math.cos(ang) * sp; v[i * 3 + 1] = on ? 3 + Math.random() * 4 : 0; v[i * 3 + 2] = Math.sin(ang) * sp } a.needsUpdate = true; rod.drops.visible = true;
  ripple(p, 1.7); rod.ring.position.copy(p).setY(.3); rod.ring.scale.setScalar(.5); rod.ring.material.opacity = .8; rod.ring.visible = true }
function stop() { stopCtl(false); ++castGen; cur = null; state = 'idle'; FL.on = 0; STK.on = 0; bobber.visible = false; ui.style.display = 'none' }
function msg(t) { stopCtl(false); state = 'idle'; bobber.visible = false; ui.style.display = 'block'; ui.innerHTML = t + '<br><button id="fOk">OK</button>'; ui.querySelector('#fOk').onclick = () => ui.style.display = 'none' }
// ---------- shop + log ----------
async function refresh() { if (!tok()) return; const r = await api('state').catch(() => null); if (!r || !r.rod) return; prof = r;
  // one-time: bring this browser's guest progress into the wallet profile (server validates + caps it)
  let g = null; try { g = JSON.parse(LS.bcFish || 'null') } catch (e) { } const has = g && (g.coins > 0 || (g.rods || []).length > 1 || Object.keys(g.log || {}).length);
  if (has && LS.bcFishImp !== '1') { const q = await api('import', { guest: g }).catch(() => null); if (q && (q.ok || q.error === 'already_imported' || q.error === 'profile_not_new')) LS.bcFishImp = '1'; if (q && q.ok) { prof = q.profile; msg('🎣 Your guest fishing progress was moved to your wallet profile.') } } }
const SN = id => (SPECIES.find(s => s[0] === id) || [0, id])[1];
async function topHtml() { try { const r = await fetch(SRV + '/api/fish/top').then(r => r.json()); const t = r.top || [];
  return '<h4 style="margin:10px 0 4px">🏆 Biggest catch this week</h4>' + (t.length ? t.map((e, i) => `<div class="c" style="margin:3px 0">${i + 1}. ${e.who} · <b>${e.kg} kg</b> ${SN(e.sp)}</div>`).join('') : '<div class="nv">No signed-in catches yet this week. Be the first!</div>') + '<h4 style="margin:10px 0 4px">🔥 Longest catch streak this week</h4>' + ((r.streaks || []).length ? r.streaks.map((e, i) => `<div class="c" style="margin:3px 0">${i + 1}. ${e.who} · <b>${e.n} in a row</b></div>`).join('') : '<div class="nv">No streaks yet. Land 2+ fish in a row without one getting away!</div>') + '<div class="nv">Signed-in anglers only · resets Monday (UTC)</div>' } catch (e) { return '' } }
const putTop = () => topHtml().then(h => { const e = panel.querySelector('#fTop'); if (e) e.innerHTML = h });
function openCounter() {
  const c=W();
  if (shop && c?.getMode()==='explore' && !isAboard() && !window.__estatesIslandLive?.active && atShopCounter(shop.layout,c.P.pos)) return openShop();
}
async function openShop() { await refresh(); const v = prof.creel.reduce((a, f) => a + f[2], 0), angler = anglerProgress(prof.xp);
  const levelText = `<p style="margin:8px 0 4px">🎣 <b>Angler Level ${angler.level}</b> · ${angler.xp} XP${angler.nextLevelAt === null ? ' · MAX LEVEL' : ` · ${angler.nextLevelAt - angler.xp} XP to Level ${angler.level + 1}`}</p>`;
  const levelBar = `<div class="xpbar" role="progressbar" aria-label="Angler experience progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(angler.progress * 100)}" style="height:8px;border-radius:6px;background:#ffffff14;overflow:hidden;margin:4px 0 10px"><div style="height:100%;width:${Math.round(angler.progress * 100)}%;background:linear-gradient(90deg,#31b8ff,#ffb020)"></div></div>`;
  const boatHtml = `<h4>🚤 Private Dock · Your Fleet</h4><div class="nv">Choose which owned boat spawns at your personal dock. Larger boats unlock fish in the marked basin and support heavier catches.</div>${BOATS.map(b => { const owned = prof.boats.includes(b.id), selected = prof.selectedBoat === b.id; return `<div class="c" style="margin:5px 0;border-color:${selected ? '#7dffb0aa' : '#ffffff22'}"><b>${selected ? '✓ ' : ''}${b.name}</b> · ${b.price ? `${b.price} 🪙` : 'starter boat'}<br><span class="nv">${b.description} Holds up to ${b.capacityKg} kg.</span><br>${owned ? `<button class="b" data-boat="${b.id}">${selected ? 'Spawned at dock' : 'Select & spawn'}</button>` : `<button class="b" data-buy-boat="${b.id}" ${prof.coins < b.price ? 'disabled' : ''}>Buy · ${b.price} 🪙</button>`}</div>` }).join('')}`;
  panel.innerHTML = `<button class="x" aria-label="Close">✕</button><h3 style="margin:0 0 6px">🎣 Tackle & Bait</h3>${NV}<p>🪙 <b>${prof.coins}</b> lake coins · creel: ${prof.creel.length} fish (${v} 🪙)</p>${levelText}${levelBar}<button class="b" id="fSell">Sell all fish (+${v} 🪙)</button>
   <h4>Rods</h4>${SHOP.rods.map(r => { const req = rodUnlockLevel(r[0]), locked = !prof.rods.includes(r[0]) && angler.level < req; return `<button class="b" data-rod="${r[0]}" ${locked ? 'disabled' : ''}>${prof.rod === r[0] ? '✓ ' : ''}${r[1]} · ${prof.rods.includes(r[0]) ? (prof.rod === r[0] ? 'equipped' : 'equip') : locked ? `🔒 Angler Lv. ${req}` : r[2] + ' 🪙'}</button>` }).join('')}
   ${boatHtml}<h4>Bait <span class="nv">(using: ${bait})</span></h4><div class="nv" style="margin:4px 0 8px">Bait tips: Worms favor common small fish · Shrimp favors bottom-feeders · Glow Lures favor select rare fish · Burn Fly favors predators.</div>${SHOP.baits.map(b => { if (b[0] === 'worm') return `<button class="b" data-use="worm">${bait === 'worm' ? '✓ ' : ''}${b[1]} · free</button>`; const mx = Math.min(50, Math.floor(prof.coins / b[2])), have = prof.bait[b[0]] || 0;
     return `<div class="c" style="margin:4px 0"><b>${b[1]}</b> · ${b[2]} 🪙 each · have ${have}${have ? ` <button class="b" style="width:auto;padding:4px 10px" data-use="${b[0]}">${bait === b[0] ? '✓ using' : 'use'}</button>` : ''}<br>${mx >= 1 ? `<input type="range" min="1" max="${mx}" value="1" data-q="${b[0]}" style="width:60%;vertical-align:middle"> <button class="b" style="width:auto;padding:6px 10px" data-bait="${b[0]}">Buy 1 · ${b[2]} 🪙</button>` : '<span class="nv">Not enough lake coins yet</span>'}</div>` }).join('')}
   <button class="b" id="fLog2">📖 Fish Journal</button><button class="b" id="fChallenges">🎯 Daily Challenges</button><div id="fTop"></div>`;
  panel.style.display = 'block'; panel.querySelector('.x').onclick = () => panel.style.display = 'none'; panel.querySelector('#fLog2').onclick = openLog; panel.querySelector('#fChallenges').onclick = openChallenges; putTop();
  panel.querySelector('#fSell').onclick = async () => { if (tok()) { const r = await api('sell', {}); if (r.profile) prof = r.profile } else { prof.coins += v; prof.creel = []; saveLocal() } openShop() };
  panel.querySelectorAll('[data-rod]').forEach(b => b.onclick = () => buy('rod', b.dataset.rod)); panel.querySelectorAll('[data-boat]').forEach(b => b.onclick = () => buy('boat', b.dataset.boat)); panel.querySelectorAll('[data-buy-boat]').forEach(b => b.onclick = () => buy('boat', b.dataset.buyBoat)); panel.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { bait = b.dataset.use; openShop() });
  panel.querySelectorAll('[data-q]').forEach(r => { const id = r.dataset.q, it = SHOP.baits.find(x => x[0] === id), btn = panel.querySelector(`[data-bait="${id}"]`); r.oninput = () => btn.textContent = `Buy ${r.value} · ${r.value * it[2]} 🪙` });
  panel.querySelectorAll('[data-bait]').forEach(b => b.onclick = () => { const r = panel.querySelector(`[data-q="${b.dataset.bait}"]`); buy('bait', b.dataset.bait, r ? +r.value : 1) }) }
async function buy(kind, id, qty = 1) { qty = Math.max(1, Math.min(50, qty | 0)); if (kind === 'rod' && !prof.rods.includes(id) && anglerProgress(prof.xp).level < rodUnlockLevel(id)) return alert(`Reach Angler Level ${rodUnlockLevel(id)} to unlock this rod.`); if (tok()) { const r = await api('buy', { kind, id, qty: kind === 'bait' ? qty : 1 }); if (r.error) return alert(r.error === 'not_enough_coins' ? 'Not enough lake coins.' : r.error === 'level_locked' ? `Reach Angler Level ${r.requiredLevel} to unlock this rod.` : 'Could not buy.'); prof = r.profile }
  else { const it = kind === 'boat' ? BOATS.find(x => x.id === id) : (kind === 'rod' ? SHOP.rods : SHOP.baits).find(x => x[0] === id); if (!it) return; if (kind === 'rod' && prof.rods.includes(id)) prof.rod = id; else if (kind === 'boat' && prof.boats.includes(id)) prof.selectedBoat = id; else { const cost = kind === 'rod' ? it[2] : kind === 'boat' ? it.price : it[2] * qty; if (prof.coins < cost) return alert('Not enough lake coins.'); prof.coins -= cost; if (kind === 'rod') { prof.rods.push(id); prof.rod = id } else if (kind === 'boat') { prof.boats = [...new Set([...prof.boats, id])]; prof.selectedBoat = id } else prof.bait[id] = (prof.bait[id] || 0) + qty } saveLocal() }
  if (kind === 'bait') bait = id; openShop() }
function openLog() { const got = Object.keys(prof.log).filter(id => SPECIES.some(s => s[0] === id)).length;
  const achievements = journalAchievements(prof.log, SPECIES);
  const earned = achievements.filter(a => a.unlocked).length;
  panel.innerHTML = `<button class="x" aria-label="Close">✕</button><h3 style="margin:0 0 6px">📖 Fish Journal · ${got}/${SPECIES.length}</h3><div class="nv">Check each species for the gear and conditions it needs. The blue ring on the city lake marks the deep basin.</div><button class="b" id="fChallenges" style="margin-top:8px">🎯 View Daily Challenges</button>
  <h4 style="margin:10px 0 5px">🏅 Angler milestones · ${earned}/${achievements.length}</h4><div class="g">${achievements.map(a => `<div class="c" style="border-color:${a.unlocked ? '#ffb02088' : '#ffffff22'}"><b style="color:${a.unlocked ? '#ffb020' : '#b8c0cc'}">${a.unlocked ? '✓ ' : '○ '}${a.title}</b><br><span class="nv">${a.detail}</span><br><b>${a.progress}/${a.goal}</b> ${a.unlocked ? '· unlocked' : '· in progress'}</div>`).join('')}</div>
  <h4 style="margin:10px 0 5px">🐟 Species discoveries</h4><div class="g" style="margin-top:8px">${[...SPECIES].sort((a, b) => a[2] - b[2]).map(s => { const L = prof.log[s[0]], requirements = fishRequirements(s);
    return `<div class="c" style="border-color:${RC[s[2]]}55"><b style="color:${L ? RC[s[2]] : '#666'}">${s[1]}</b><br>${RN[s[2]]}${L ? ` · ×${L.n} · best ${L.best} kg` : ' · undiscovered'}<br><span class="nv">${requirements.length ? requirements.join(' · ') : 'Any tackle'}</span></div>` }).join('')}</div>`;
  panel.insertAdjacentHTML('beforeend', '<div id="fTop"></div>'); putTop(); panel.style.display = 'block'; ui.style.display = 'none'; panel.querySelector('.x').onclick = () => panel.style.display = 'none'; panel.querySelector('#fChallenges').onclick = openChallenges }

function guestDailyCatches() {
  const day = new Date().toISOString().slice(0, 10);
  let saved = null; try { saved = JSON.parse(LS.bcFishChallengeLog || 'null') } catch (e) { }
  if (!saved || saved.day !== day || !Array.isArray(saved.catches)) saved = { day, catches: [] };
  return saved;
}
async function openChallenges() {
  let board;
  if (tok()) {
    const r = await api('challenges').catch(() => null);
    if (!r || !Array.isArray(r.items)) { msg('Daily challenges are temporarily unavailable.'); return }
    board = r;
  } else {
    const saved = guestDailyCatches();
    board = challengeBoard(saved.catches, saved.day);
  }
  const done = board.items.filter(a => a.unlocked).length;
  panel.innerHTML = `<button class="x" aria-label="Close">✕</button><h3 style="margin:0 0 6px">🎯 Daily Fishing Challenges</h3><div class="nv">Resets at 00:00 UTC · ${board.day} · ${done}/${board.items.length} complete</div><div class="g" style="margin-top:10px">${board.items.map(a => `<div class="c" style="border-color:${a.unlocked ? '#5aff9a88' : '#ffffff22'}"><b style="color:${a.unlocked ? '#5aff9a' : '#e8edf5'}">${a.unlocked ? '✓ ' : '○ '}${a.title}</b><br><span class="nv">${a.species ? 'Catch today’s featured species: ' + SN(a.species) : a.detail}</span><br><b>${a.progress}/${a.goal}</b> ${a.unlocked ? '· complete' : '· in progress'}</div>`).join('')}</div><div class="nv" style="margin-top:10px">${tok() ? 'Progress uses server-recorded catches for your signed-in profile.' : 'Guest progress is saved in this browser on this device.'}</div>`;
  panel.style.display = 'block'; ui.style.display = 'none'; panel.querySelector('.x').onclick = () => panel.style.display = 'none';
}
bar.querySelector('#fCast').onclick = doCast; bar.querySelector('#fShop').onclick = openCounter;
// ---------- per-frame: show buttons when in reach, animate bobber + reel marker ----------
function tick() { requestAnimationFrame(tick); if (window.__cityPaused) return; const c = W(), e = window.__estate; if (!c || !e || !dock) return; const t = performance.now() / 1000, m = c.getMode();
  const p = isAboard() ? window.__boat.pos : c.P.pos, walk = m === 'explore';
  const spotDt = Math.min(0.05, t - (tick.spotT || t)); tick.spotT = t;
  feedingSpots.forEach((s, i) => {
    if (t >= s.moveAt) {
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2;
        const q = e.lakeC.clone().addScaledVector(e.side, Math.cos(a) * (24 + Math.random() * 105)).addScaledVector(e.dir, Math.sin(a) * (8 + Math.random() * 43));
        if (e.inLake(q.x, q.z)) { s.target.copy(q); break; }
      }
      s.moveAt = t + 14 + Math.random() * 18;
    }
    s.p.lerp(s.target, 1 - Math.exp(-spotDt * 0.18));
    s.mesh.position.set(s.p.x, 0.24, s.p.z);
    s.mesh.scale.setScalar(0.92 + 0.12 * Math.sin(t * 2.2 + i * 2));
    s.mesh.material.opacity = 0.18 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.8 + i));
  });
  const nearDock = p.distanceTo(dock.tip) < 6 || (p.distanceTo(dock.base) < 22 && Math.abs(p.clone().sub(dock.base).dot(dock.side)) < 3), shore = !e.inLake(p.x, p.z) && e.inLake(p.x, p.z, 4);
  const island=window.__estatesIslandLive;
  const estateSpot=island?.active?nearbyEstatesFishingSpot({
    spots:island.manifest.fishingSpots??[],position:{x:p.x-650,z:p.z},activeIsland:true
  }):null;
  const estateShore=island?.active && nearEstatesLakeShore({x:p.x,z:p.z});
  const canFish = walk && (island?.active ? Boolean(estateSpot || estateShore) : (nearDock || shore || isAboard())); FISHOK = canFish; const nearShop = walk && !isAboard() && !island?.active && atShopCounter(shop.layout,p);
  bar.style.display = canFish || nearShop ? 'flex' : 'none'; bar.querySelector('#fCast').style.display = canFish ? '' : 'none'; bar.querySelector('#fShop').style.display = nearShop ? '' : 'none';
  if (!canFish && state !== 'idle' && !isAboard()) stop();
  { const show = canFish || state !== 'idle' || rod.lift > 0; rod.rg.visible = show; const lk = ROD_LOOK[prof.rod] || ROD_LOOK.basic; rod.rm.color.setHex(lk[0]); rod.rm.emissive.setHex(lk[1]); rod.rm.emissiveIntensity = lk[1] ? .6 + .3 * Math.sin(t * 3) : 0;
    const dt = Math.min(.05, t - (tick.lt0 || t)); tick.lt0 = t; tick.dtv = dt; rod.swing = Math.max(0, rod.swing - dt * 1.6); rod.pull = Math.max(0, rod.pull - dt * 4);
    const sw = rod.swing > 0 ? (rod.swing > .55 ? -(1 - rod.swing) * 4 : (rod.swing - .55) * 2) : 0; rod.rg.rotation.x = -.9 + sw + rod.pull * .5;
    const run = state === 'reel' && cur && cur.run > performance.now(), feel = lineFeedback({ bite: state === 'bite', reeling: state === 'reel', running: run, tension: cur?.tension }), bend = state === 'bite' ? .45 + Math.sin(t * 22) * .18 : state === 'reel' ? (.22 + feel.pull * .63 + rod.pull * .24 + Math.sin(t * (run ? 14 : 9)) * .08) : rod.lift > 0 ? .55 : rod.swing > .55 ? -.25 : .04; bendRod(rod.seg, bend);
    const tp = new THREE.Vector3(); rod.tip.getWorldPosition(tp);
    if (FL.on && bobber.visible) { const k = (t - FL.t0) / FL.dur; if (k <= 0) { castFrom.copy(tp); bobber.position.copy(tp) } else if (k < 1) { bobber.position.lerpVectors(castFrom, castTo, k); bobber.position.y = castFrom.y + (castTo.y - castFrom.y) * k + Math.sin(k * Math.PI) * FL.h; bobber.rotation.set(k * 8, 0, 0) }
      else { FL.on = 0; bobber.position.copy(castTo); bobber.rotation.set(0, 0, 0); ripple(castTo, .9); if (rod) { const r0 = rod.r; rod.r = -1; splash(castTo); rod.r = r0 } } } else if (rod.swing > .55 && !bobber.visible) castFrom.copy(tp);
    if (rod.lift > 0) { rod.lift = Math.max(0, rod.lift - dt * .6); const e = 1 - rod.lift, hang = tp.clone().add(new THREE.Vector3(0, -1.1, 0)); rod.fm.visible = true;
      if (e < .2) { const k = e / .2; rod.fm.position.copy(rod.from).setY(.3 + Math.sin(k * Math.PI / 2) * 2.2); rod.fm.rotation.set(-1.2 + k * .6, t * 3, Math.sin(t * 30) * .5) }   // burst up out of the water
      else if (e < .7) { const k = (e - .2) / .5, top = rod.from.clone().setY(2.5); rod.fm.position.lerpVectors(top, hang, k); rod.fm.position.y += Math.sin(k * Math.PI) * 2; rod.fm.rotation.set(Math.sin(t * 24) * .6, t * 4, k * 6.283) }   // flip + wiggle along the line
      else { rod.fm.position.copy(hang); rod.fm.rotation.set(Math.PI / 2, 0, Math.sin(t * 16) * .5) }
      if (rod.fm.userData.tail) rod.fm.userData.tail.rotation.y = Math.sin(t * (e < .7 ? 26 : 14)) * .6;
      if (!rod.lift) rod.fm.visible = false }
    if (rod.drops.visible) { const a = rod.drops.geometry.attributes.position, v = rod.dv; let alive = 0; for (let i = 0; i < a.count; i++) { v[i * 3 + 1] -= 9.8 * dt; const y = a.getY(i) + v[i * 3 + 1] * dt; a.setXYZ(i, a.getX(i) + v[i * 3] * dt, Math.max(.2, y), a.getZ(i) + v[i * 3 + 2] * dt); if (y > .2) alive++ } a.needsUpdate = true; if (!alive) rod.drops.visible = false }
    if (rod.ring.visible) { const m = rod.ring.material; m.opacity -= dt * .7; rod.ring.scale.addScalar(dt * 3); if (m.opacity <= 0) rod.ring.visible = false }
    const end = rod.lift > 0 ? rod.fm.position : bobber.visible ? bobber.position : null; rod.line.visible = show && !!end;
    if (end) {
      const d = tp.distanceTo(end), sag = rod.lift > 0 ? 0 : FL.on ? .3 : feel.sag * Math.min(1, d * .22);
      rod.line.material.color.setHex(feel.cue === 'strain' ? 0xffa15d : feel.cue === 'tight' ? 0xffebc3 : 0xe8f4ff);
      setLine(rod.lg, tp, end, sag, feel.shiver, t);
    } }
  fishingClock(performance.now());
  if (bobber.visible && !FL.on) { const now = performance.now(), nib = cur && cur.dip && now - cur.dip < 450 ? 1 - (now - cur.dip) / 450 : 0;
    if (state === 'bite') { bobber.position.y = -0.05 + Math.sin(t * 20) * 0.1; bobber.rotation.set(Math.sin(t * 17) * .5, 0, Math.cos(t * 13) * .4) }
    else if (state === 'reel') { const run = cur && cur.run > now, k = Math.min(1, dt0(t) * (run ? 5 : 3)); bobber.position.x += (STK.x - bobber.position.x) * k; bobber.position.z += (STK.z - bobber.position.z) * k; bobber.position.y = (run ? .05 : .3) + Math.sin(t * 16) * .08; bobber.rotation.set(run ? .9 : .4 + Math.sin(t * 11) * .2, Math.atan2(bobber.position.x - p.x, bobber.position.z - p.z), 0);
      if (t - (tick.th || 0) > (run ? .45 : 1.1)) { tick.th = t; ripple(bobber.position, run ? .9 : .5); if (run || Math.random() < .4) { const r0 = rod.r; rod.r = -1; splash(bobber.position); rod.r = r0 } } }
    else { bobber.position.y = 0.42 + Math.sin(t * 2.2) * 0.05 - nib * .18; bobber.rotation.set(Math.sin(t * 1.7) * .06 + nib * .6, 0, Math.cos(t * 1.3) * .06) } }
  pub(t, p);
  { const dt2 = Math.min(.05, t - (tick.lt || t)); tick.lt = t; shadows(t, dt2, canFish ? p : null);
    const bt = window.__boat; if (bt && bt.active && bt.cur && Math.abs(bt.cur.v || 0) > 2 && t - (tick.wk || 0) > .28) { tick.wk = t; ripple(bt.pos, Math.min(1.3, Math.abs(bt.cur.v) / 12)) }
    if (state === 'aim') { const mk = $('fMk'); if (mk) mk.style.left = (aimPow() * 100) + '%' } }
  if (state === 'reel') { cur.ph += 0.05 * cur.spd * 2.2 * Math.min(3, 60 * Math.min(.05, t - (tick.lr || t))); tick.lr = t; const mk = $('fMk'); if (mk) mk.style.left = ((Math.sin(cur.ph) + 1) / 2 * 100) + '%' } else tick.lr = 0; leaps(t); remotes(t, dt0()) }
const dt0 = () => tick.dtv || .016;
// ---------- what other players see: my fishing pose goes out on the city channel (tiny, on change) ----------
const PUB = { s: -1, t: 0, x: 0, z: 0 };
function pub(t, p) { const s = state === 'wait' ? (FL.on ? 1 : 1) : state === 'bite' ? 2 : state === 'reel' ? 3 : 0, b = FL.on ? castTo : bobber.position, moved = s === 3 && Math.hypot(b.x - PUB.x, b.z - PUB.z) > 1.2 && t - PUB.t > 1;
  if (s === PUB.s && !moved && !(s && t - PUB.t > 20)) return; if (!window.__citySend) return; PUB.s = s; PUB.t = t; PUB.x = b.x; PUB.z = b.z;
  window.__citySend(s ? { t: 'fs', s, x: Math.round(b.x * 10) / 10, z: Math.round(b.z * 10) / 10, rd: Math.max(0, ROD_IDX.indexOf(prof.rod)) } : { t: 'fs', s: 0 }) }
// ---------- other anglers: rod in hand, curved line, bobber, bites, fights and catches ----------
const RG = new Map(); let rgCatch = new Map();
addEventListener('bc-peer-catch', e => { const m = e.detail || {}; if (m.pid) rgCatch.set(m.pid, { sp: SPECIES.some(x => x[0] === m.sp) ? m.sp : 'minnow', kg: Math.max(.05, Math.min(500, +m.kg || .3)), r: Math.max(0, Math.min(4, m.r | 0)), t: performance.now() / 1000 }) });
function gearFor(id) { let g = RG.get(id); if (g) return g; const c = W(), hold = new THREE.Group(), R0 = mkRod(ROD_LOOK.basic); R0.rg.position.set(.32, 1.05, -.15); R0.rg.rotation.x = -.9; hold.add(R0.rg); c.S.add(hold);
  const bob = mkBobber(); bob.visible = false; c.S.add(bob); const L = mkLine(c.S); g = { hold, ...R0, bob, ...L, s: 0, bx: 0, bz: 0, fl: 0, sw: 0, rd: -1, lift: 0, fm: null, from: new THREE.Vector3() }; RG.set(id, g); return g }
function dropGear(id) { const g = RG.get(id); if (!g) return; const S = W().S; S.remove(g.hold); S.remove(g.bob); S.remove(g.line); g.lg.dispose(); if (g.fm) S.remove(g.fm); RG.delete(id) }
const _tp = new THREE.Vector3();
function remotes(t, dt) { const P = window.__peers; if (!P) return; const cam = W().C.position, live = new Set();
  const list = [...P.values()].filter(q => (q.fs || RG.has(q.id)) && (q.md === 'w' || q.md === 'b') && q.g.position.distanceTo(cam) < 160).sort((a, b) => a.g.position.distanceToSquared(cam) - b.g.position.distanceToSquared(cam)).slice(0, W().MOBILE ? 4 : 8);
  for (const q of list) { const f = q.fs || [0, 0, 0, 0], s = f[0], ck = rgCatch.get(q.id); if (!s && !RG.has(q.id) && !ck) continue; const g = gearFor(q.id); live.add(q.id);
    if (g.rd !== f[3]) { g.rd = f[3]; const lk = ROD_LOOK[ROD_IDX[f[3]] || 'basic']; g.rm.color.setHex(lk[0]); g.rm.emissive.setHex(lk[1]); g.rm.emissiveIntensity = lk[1] ? .7 : 0 }
    if (s && (s !== g.s || Math.hypot(f[1] - g.bx, f[2] - g.bz) > .3)) { if (!g.s) { g.sw = 1; g.fl = t + .28; g.tx = f[1]; g.tz = f[2]; g.bob.visible = true; g.lift = 0; if (g.fm) g.fm.visible = false } if (g.s !== s && s === 2) ripple({ x: f[1], z: f[2] }, 1.3); g.bx = f[1]; g.bz = f[2] }
    if (!s && g.s) g.off = t + 3;
    if (!s && ck && t - ck.t < 4 && g.off && t < g.off) { g.off = 0; g.lift = 1; const S = W().S; if (g.fm) S.remove(g.fm); g.fm = buildFish(ck.sp, ck.r, ck.kg); S.add(g.fm); g.from.set(g.bob.position.x, .3, g.bob.position.z); const r0 = rod.r; rod.r = ck.r; splash(g.from); rod.r = r0; ripple(g.from, 1.4); rgCatch.delete(q.id);
      if (q.tag) { const b = document.createElement('div'); b.className = 'pbub'; b.textContent = `🐟 ${SN(ck.sp)} · ${ck.kg} kg`; q.tag.prepend(b); setTimeout(() => b.remove(), 4500) } }
    if (!s && g.off && t > g.off && !g.lift) { g.off = 0; g.bob.visible = false } g.s = s;
    const P0 = q.g.position, by = q.md === 'b' ? .3 : 0, tx = g.bob.visible ? g.bob.position.x : g.bx, tz = g.bob.visible ? g.bob.position.z : g.bz, yaw = (s || g.lift || g.off) ? Math.atan2(-(tx - P0.x), -(tz - P0.z)) : (q.wk ? q.wk.rotation.y : 0);
    if ((s || g.lift || g.off) && q.wk) q.wk.rotation.y = yaw; g.hold.position.set(P0.x, P0.y + by, P0.z); g.hold.rotation.y = yaw; g.hold.visible = !!(s || g.lift > 0 || g.off);
    g.sw = Math.max(0, g.sw - dt * 1.6); const sw = g.sw > 0 ? (g.sw > .55 ? -(1 - g.sw) * 4 : (g.sw - .55) * 2) : 0; g.rg.rotation.x = -.9 + sw + (s === 3 ? .35 + Math.sin(t * 3) * .15 : 0);
    bendRod(g.seg, s === 2 ? .45 + Math.sin(t * 22) * .18 : s === 3 ? .6 + Math.sin(t * 7) * .2 : g.lift > 0 ? .55 : .04); g.tip.getWorldPosition(_tp);
    if (g.bob.visible) { const B = g.bob.position, k = g.fl ? (t - g.fl) / (.55 + Math.hypot(g.tx - P0.x, g.tz - P0.z) / 32) : 2;
      if (g.fl && k <= 0) B.copy(_tp); else if (g.fl && k < 1) { if (k < .05 || !g.f0) g.f0 = _tp.clone(); B.set(g.f0.x + (g.tx - g.f0.x) * k, g.f0.y * (1 - k) + .45 * k + Math.sin(k * Math.PI) * 3, g.f0.z + (g.tz - g.f0.z) * k) }
      else { if (g.fl) { g.fl = 0; g.f0 = null; ripple({ x: g.tx, z: g.tz }, .8) } const kk = Math.min(1, dt * 3); B.x += (g.bx - B.x) * kk; B.z += (g.bz - B.z) * kk;
        if (s === 2) { B.y = -.05 + Math.sin(t * 20) * .1; g.bob.rotation.set(Math.sin(t * 17) * .5, 0, Math.cos(t * 13) * .4) } else if (s === 3) { B.x += Math.sin(t * 2.3 + q.id) * dt * 2; B.y = .25 + Math.sin(t * 16) * .08; g.bob.rotation.set(.5, 0, 0); if (t - (g.th || 0) > 1) { g.th = t; ripple(B, .6) } } else { B.y = .42 + Math.sin(t * 2.2 + q.id) * .05; g.bob.rotation.set(Math.sin(t * 1.7) * .06, 0, 0) } } }
    if (g.lift > 0) { g.lift = Math.max(0, g.lift - dt * .45); const e = 1 - g.lift, hang = _tp.clone().add(new THREE.Vector3(0, -1.1, 0)), m = g.fm; g.bob.visible = false;
      if (e < .2) { const k = e / .2; m.position.copy(g.from).setY(.3 + Math.sin(k * Math.PI / 2) * 2.2); m.rotation.set(-1.2 + k * .6, t * 3, Math.sin(t * 30) * .5) } else if (e < .6) { const k = (e - .2) / .4, top = g.from.clone().setY(2.5); m.position.lerpVectors(top, hang, k); m.position.y += Math.sin(k * Math.PI) * 2; m.rotation.set(Math.sin(t * 24) * .6, t * 4, k * 6.283) } else { m.position.copy(hang); m.rotation.set(Math.PI / 2, 0, Math.sin(t * 16) * .5) }
      if (m.userData.tail) m.userData.tail.rotation.y = Math.sin(t * 20) * .6; if (!g.lift) m.visible = false }
    const end = g.lift > 0 && g.fm ? g.fm.position : g.bob.visible ? g.bob.position : null; g.line.visible = g.hold.visible && !!end;
    if (end) setLine(g.lg, _tp, end, g.lift > 0 ? 0 : s === 1 && !g.fl ? Math.min(2.2, .06 * _tp.distanceTo(end) + .25) : s === 1 ? .3 : s === 2 ? .12 : 0, s === 3 ? .02 : 0, t) }
  for (const id of [...RG.keys()]) if (!live.has(id)) dropGear(id) }
window.__fish = { rg: () => RG.size, openShop:openCounter, openLog, doCast, prof: () => prof, roll, buildFish, boats: BOATS, boatById };
(function boot() { if (!window.__ready || !W() || !window.__estate) return setTimeout(boot, 500); build(); refresh(); requestAnimationFrame(tick) })();

// ---------- keyboard fishing (PC): F starts a cast at the water; Space/F then casts, hooks, reels and dismisses; Esc reels in ----------
// PC = real mouse as the primary pointer and not a phone/tablet. Android often reports any-pointer:fine (stylus, desktop mode), so don't trust that alone.
const PCK = !/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) && matchMedia('(pointer:fine)').matches && matchMedia('(hover:hover)').matches;
{ const lab = (id, k) => { const b = ui.querySelector('#' + id) || bar.querySelector('#' + id); if (b && !b.dataset.k) { b.dataset.k = 1; b.insertAdjacentHTML('beforeend', ` <kbd style="font:700 11px system-ui;padding:0 5px;border:1px solid #fff6;border-radius:4px;margin-left:4px;opacity:.85">${k}</kbd>`) } };
  if (PCK) { new MutationObserver(() => { lab('fGo', 'Space'); lab('fAimCancel', 'Esc'); lab('fHook', 'Space'); lab('fReel', 'Space'); lab('fOk', 'Space'); lab('fStop', 'Esc') }).observe(ui, { childList: true });
  lab('fCast', 'F') }   // key hints only on PC; keys still work with a phone + Bluetooth keyboard
  addEventListener('keydown', ev => { if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return; const c = ev.code, act = c === 'Space' || c === 'KeyF', okUp = ui.style.display !== 'none' && ui.querySelector('#fOk');
    if (state === 'idle' && !okUp) { if (c === 'KeyF' && !ev.repeat && FISHOK && bar.style.display !== 'none' && bar.querySelector('#fCast').style.display !== 'none' && !(window.__drone && window.__drone.on)) { doCast(); ev.preventDefault(); ev.stopImmediatePropagation() } return }
    if (c === 'Escape' && state !== 'idle') { stop(); ev.preventDefault(); ev.stopImmediatePropagation(); return }
    // A focused Cancel/Stop button owns native Space activation on release.
    if (c === 'Space' && ((state === 'aim' && document.activeElement === $('fAimCancel')) || ((state === 'bite' || state === 'reel') && document.activeElement === stopBtn))) { ev.stopImmediatePropagation(); return }
    if (!act) return; ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.repeat) return;   // swallow Space so you don't jump mid-cast
    if (okUp && state === 'idle') { ui.style.display = 'none'; return }
    if (state === 'aim') castAt(aimPow()); else if (state === 'wait' || state === 'bite') hook(); else if (state === 'reel') tapReel() }, true);
  addEventListener('keyup', ev => { if ((ev.code === 'Space' || ev.code === 'KeyF') && state !== 'idle') ev.stopImmediatePropagation() }, true) }

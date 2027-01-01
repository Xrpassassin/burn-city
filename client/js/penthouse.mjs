// PYRETHEUM Penthouse — holder-only VIP lounge in the existing FIREKEEPER PENTHOUSE shell of the BURN Tower interior.
// Hooks (tower-interior.js): build(api) while the tower scene is built, interact(id) for 'vip…' stations, enter() from the
// lift menu. The server decides access (GET /api/tower/penthouse: Xaman token + on-ledger Firekeepers / 589 Protocol holdings);
// this module only shows the result. Crew talk through the existing NPC chat (npc-chat.mjs -> /api/npcs/chat, holder-checked
// again on the server). One perk: the VIP toast (POST /api/tower/penthouse/perk, one per wallet per day, cosmetic flair).
// Kill switch ?penthouse=0. Test hooks ?penthousetest=1 (or ?debug=1) -> window.__penthouse.
import { loungeGolfEnabled, atMat, bayBlocked, buildBay, mat, playGolf } from './penthouse-golf.mjs';
import { buildPlayerWalker, poseWalker } from './walker.js';
import { buildFolkNpc } from './folk-npc.mjs';
import { openNpcChat } from './npc-chat.mjs';
import { ROOM, VIP_CREW, VIP_LINKS, VIP_COLLECTIONS, crewById, phxDay } from './penthouse-core.mjs';

const Q = new URLSearchParams(location.search);
export const on = Q.get('penthouse') !== '0';
let A = null, crew = [], access = null, busy = false;
const state = { built: false, inside: false, lastAccess: null, lastPerk: null, opened: [] };
const tok = () => { try { return localStorage.bcToken || ''; } catch { return ''; } };
const base = () => (A?.SRV || '').replace(/\/$/, '');

// Only a successful VIP lift visit can enable the bay. Neither a bouncer
// conversation nor a separate private residence arrival grants that visit.
let bay=null, endGolf=null, visit=false, generation=0;
export function leaveBay(){
  generation++;
  visit=false;
  if(bay)bay.visible=false;
  endGolf?.();endGolf=null;
}
addEventListener('bc:wallet-changed',leaveBay);
addEventListener('storage',e=>{
  if(e.key===null||e.key==='bcToken'||e.key==='bcAcct')leaveBay();
});
addEventListener('burntower:close',leaveBay);
addEventListener('pagehide',leaveBay);
export function blocksBay(x,z,r){return visit&&bayBlocked(x,z,r)}
function canPlay(){
  return visit&&access?.allowed===true&&A.inTower()&&atMat(A.P)&&!endGolf;
}

// ---------------------------------------------------------------- build (inside tower-interior's build(), before flushStatics)
export function build(api) {
  if (!on || state.built) return; A = api; state.built = true;
  const { THREE, M, box, station, MEZZ } = api, y = ROOM.y;
  if(loungeGolfEnabled(Q,window.__cityScene)){
    const golf=station('vip-golf','Play Ember Links · Free practice',mat.x,y,mat.z,mat.r);
    golf.available=canPlay;
  }
  // Skyline window on the east wall: one canvas-textured plane (1 draw, no light), the neon City at night behind dark glass.
  const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 384); sky.addColorStop(0, '#07050d'); sky.addColorStop(.6, '#2a0f14'); sky.addColorStop(1, '#561a10'); g.fillStyle = sky; g.fillRect(0, 0, 1024, 384);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const w = 14 + rnd() * 34, h = 60 + rnd() * 250, x = rnd() * 1024; g.fillStyle = `rgb(${10 + rnd() * 14},${8 + rnd() * 8},${12 + rnd() * 10})`; g.fillRect(x, 384 - h, w, h);
    for (let wy = 384 - h + 6; wy < 380; wy += 9) for (let wx = x + 3; wx < x + w - 3; wx += 6) if (rnd() < .3) { g.fillStyle = rnd() < .7 ? '#ffb45a' : '#ff5a2a'; g.fillRect(wx, wy, 2, 3); } }
  g.fillStyle = '#ff6a2a55'; g.fillRect(0, 372, 1024, 12);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 3.2), new THREE.MeshBasicMaterial({ map: tex, fog: false, toneMapped: true }));
  win.position.set(ROOM.x1 - .24, y + 2.15, 0); win.rotation.y = -Math.PI / 2; win.matrixAutoUpdate = false; win.updateMatrix(); api.scene.add(win);
  box(ROOM.x1 - .3, ROOM.x1 - .22, y + .5, y + .56, -6.3, 6.3, M.gold, false); box(ROOM.x1 - .3, ROOM.x1 - .22, y + 3.74, y + 3.8, -6.3, 6.3, M.gold, false);
  for (const z of [-3.1, 0, 3.1]) box(ROOM.x1 - .3, ROOM.x1 - .22, y + .5, y + 3.8, z - .03, z + .03, M.metal, false);
  // Bar counter in the north-east corner (merged statics: same materials as the tower, 0 extra programs).
  box(44.0, 44.8, y, y + 1.08, -6.4, -3.2, M.metal); box(43.9, 44.9, y + 1.08, y + 1.14, -6.5, -3.1, M.gold, false);
  station('vip-toast', 'VIP toast at the bar', 43.6, y, -4.8, 2.0, [1.2, 1.4, 3.2]);
  // Crew: posed walkers (hover mage / Gas Mask Guy), only drawn when you are in their room.
  for (const spec of VIP_CREW) {
    // Dec 28, 2026: the host (Saffron) and the fixer (Marlowe) were floating hover-mage robes; they stand on realistic folk bodies
    // now (folk-npc.mjs, CC0). Their programs link once the body loads, while they are still hidden (no stall on entering the room).
    const w = spec.folk ? buildFolkNpc({ suit: spec.suit, accent: 0xd7a65e, skin: spec.folk.skin, sex: spec.folk.sex, armor: spec.folk.armor, hairStyle: spec.folk.hair, hair: spec.folk.hairCol, height: spec.folk.height,
      onReady: (hero, g) => { const v = g.visible; g.visible = true; void api.warm(); g.visible = v; } })   // compileAsync collects programs synchronously
      : buildPlayerWalker({ suit: spec.suit, accent: 0xd7a65e, skin: crew.length % 2, lite: api.TOUCH, model: spec.model });
    const fy = spec.vip ? y : 0; w.position.set(spec.post.x, fy, spec.post.z); w.rotation.y = spec.post.yaw; w.visible = false; api.scene.add(w);
    const st = station('vip:' + spec.id, (spec.vip ? 'Talk to ' : 'Velvet rope · ') + spec.name, spec.post.x, fy, spec.post.z, 2.3, [1, 1.9, 1]);
    crew.push({ spec, w, st, ph: Math.random() * 6 });
  }
  // Tick: pose + cull crew (penthouse crew only inside the room, the bouncer only in the lift lobby).
  const tick = new THREE.Object3D(); tick.userData.tick = (dt, t) => {
    const p = api.P.pos, inRoom = p.x > ROOM.x0 - .5 && p.y > MEZZ - 1 && p.y < MEZZ + 3, inLobby = p.y < 2 && p.z < -12;
    state.inside = inRoom;
    for (const cm of crew) { const v = cm.spec.vip ? inRoom : inLobby; cm.w.visible = v; if (v) poseWalker(cm.w, cm.ph, 0, t, false, 0, false, null); }
  };
  api.animated.push(tick);
}

// ---------------------------------------------------------------- server calls
async function checkAccess() {
  if (!tok()) return { allowed: false, reason: 'signin' };
  try {
    const r = await fetch(base() + '/api/tower/penthouse', { headers: { authorization: 'Bearer ' + tok() }, cache: 'no-store' });
    if (r.status === 401) return { allowed: false, reason: 'signin' };
    const j = await r.json().catch(() => null);
    return j && typeof j === 'object' ? j : { allowed: false, reason: 'error' };
  } catch { return { allowed: false, reason: 'error' }; }
}

// ---------------------------------------------------------------- UI
function panelEl(title, lines, buttons) {
  const p = document.createElement('div'); p.className = 'burn-tower-panel ph-panel';
  Object.assign(p.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 'min(420px,calc(100vw - 24px))', maxHeight: 'min(78dvh,620px)', overflowY: 'auto', padding: '16px 16px 12px', background: 'linear-gradient(145deg,#1a0d10f7,#08070af7)', border: '1px solid #8a5a2c', borderRadius: '14px', boxShadow: '0 20px 60px #000a', color: '#efe3d2', zIndex: 10, pointerEvents: 'auto', boxSizing: 'border-box' });
  const h = document.createElement('h2'); h.textContent = title; Object.assign(h.style, { margin: '0 0 8px', fontSize: '16px', letterSpacing: '.12em', color: '#e6bd74', fontFamily: 'Georgia,serif' }); p.appendChild(h);
  for (const l of lines) { const e = document.createElement('p'); e.textContent = l; Object.assign(e.style, { margin: '0 0 10px', fontSize: '13px', lineHeight: '1.5', color: '#d8c8b4' }); p.appendChild(e); }
  const row = document.createElement('div'); Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '8px' });
  for (const [label, fn, quiet] of buttons) { const b = A.btn(label, quiet); b.style.flex = '1 1 140px'; b.addEventListener('click', fn); row.appendChild(b); }
  p.appendChild(row); return p;
}
const ROASTS = [
  'No NFT, no entry. That wallet is emptier than the dance floor at a bear market.',
  'Cute outfit. Shame the ledger says you hold zero Firekeepers and zero 589s.',
  'I checked the list twice. You are not on it. You are barely on the ground floor.',
];
function bouncer(reason) {
  const tank = crewById('vip-bouncer'), roast = ROASTS[Math.floor(Date.now() / 60000) % ROASTS.length];
  const how = reason === 'signin' ? 'Sign in with Xaman in Burn City first, so the server can check your wallet on the ledger.'
    : reason === 'ledger_unavailable' || reason === 'error' ? 'The ledger check is down right now, so nobody gets waved through. Try again in a minute.'
    : reason === 'closed' ? 'The penthouse is closed tonight.'
    : 'Hold a Firekeepers or a 589 Protocol NFT in the wallet you sign in with, then ride the private lift up. The server checks the ledger every time.';
  A.showPanel(panelEl('VELVET ROPE · ' + tank.name.toUpperCase(), [`“${reason === 'ledger_unavailable' || reason === 'error' ? 'Systems are down, champ. Rope stays up.' : roast}”`, how], [
    ['TALK TO TANK', () => { A.closePanel(); talk('vip-bouncer'); }],
    ['FIREKEEPERS', () => open(VIP_LINKS.fk), true], ['589 PROTOCOL', () => open(VIP_LINKS['589']), true],
    ['CLOSE', () => A.closePanel(), true]]));
}
const open = u => window.open(u, '_blank', 'noopener,noreferrer');
function talk(id) {
  const c = crewById(id); if (!c) return false;
  state.opened.push(id);
  return openNpcChat({ id: c.id, name: c.name, role: c.role });
}

export async function enter() {
  if (!on || !A || busy || !A.inTower()) return;
  busy = true;
  const request=generation;
  try {
    A.closePanel(); A.toast('Checking the list…');
    const a = await checkAccess();
    // A response started in a previous visit cannot enter the new room.
    if(request!==generation||!A.inTower())return;
    state.lastAccess = a; access = a.allowed ? a : null;
    if (!a.allowed) { A.travelTo('lift-ground'); bouncer(a.reason || 'not_holder'); return; }
    if(!A.travelTo('penthouse'))return;
    const arrival=generation;
    if(a.allowed===true&&A.inTower()&&loungeGolfEnabled(Q,window.__cityScene)&&
       A.P.pos.x>=ROOM.x0&&A.P.pos.x<=ROOM.x1&&Math.abs(A.P.pos.y-ROOM.y)<.1){
      if(!bay){bay=buildBay(A.THREE);A.scene.add(bay)}
      bay.visible=visit=true;
    }
    await A.warm();   // crew models may have finished loading since the tower opened: link their programs now, not mid-look
    if(arrival!==generation||!A.inTower())return;
    const n = a.nft || {}, fl = flair();
    A.toast(`Welcome up, ${n.name || 'holder'}${n.collection && n.name !== n.collection + ' holder' ? ' · ' + n.collection : ''}${fl ? ' · ✦ ' + fl : ''}`);
  } finally { busy = false; }
}
function flair() { try { const f = JSON.parse(localStorage.bcVipFlair || 'null'); return f && f.day === phxDay(Date.now()) ? f.flair : ''; } catch { return ''; } }
async function toastPerk() {
  if (busy) return; busy = true;
  try {
    const r = await fetch(base() + '/api/tower/penthouse/perk', { method: 'POST', headers: { authorization: 'Bearer ' + tok(), 'content-type': 'application/json' }, body: JSON.stringify({ perk: 'toast' }), cache: 'no-store' });
    const j = await r.json().catch(() => ({})); state.lastPerk = { status: r.status, ...j };
    if (r.ok && j.ok) { try { localStorage.bcVipFlair = JSON.stringify({ day: j.day, flair: j.flair }); } catch { }
      A.toast(`🥂 Rook raises a glass to ${j.nft?.name || 'you'} · flair: ✦ ${j.flair} (today)`); }
    else if (j.error === 'daily_limit') A.toast('🥂 One VIP toast a day, legend. Come back tomorrow.');
    else if (r.status === 401 || r.status === 403) bouncer(r.status === 401 ? 'signin' : 'not_holder');
    else A.toast('The bar is busy. Try the toast again in a moment.');
  } catch { A.toast('The bar is busy. Try the toast again in a moment.'); }
  finally { busy = false; }
}
export function interact(id) {
  if (!on || !A || typeof id !== 'string') return false;
  if(id==='vip-golf'){
    if(!canPlay()||document.getElementById('towerGolf'))return false;
    endGolf=playGolf(A.root(),A.city.input,()=>{endGolf=null});
    return true;
  }
  if (id === 'vip-toast') { toastPerk(); return true; }
  if (!id.startsWith('vip:')) return false;
  const cid = id.slice(4);
  if (cid === 'vip-bouncer') { if (access) { A.toast('Tank nods. “You’re on the list. Lift’s that way.”'); return true; } checkAccess().then(a => { state.lastAccess = a; if (a.allowed) { access = a; A.toast('Tank lifts the rope. “Go on up, VIP.” · Use the lift: PENTHOUSE'); } else bouncer(a.reason || 'not_holder'); }); return true; }
  return talk(cid);
}

if (on && (Q.get('penthousetest') === '1' || Q.get('debug') === '1')) window.__penthouse = { enter, interact, talk, state, crew: () => crew.map(c => ({ id: c.spec.id, visible: c.w.visible, x: c.w.position.x, y: c.w.position.y, z: c.w.position.z, folk: c.w.userData.folkNpc ? !!c.w.userData.defaultAvatar?.hero : null })), collections: VIP_COLLECTIONS };

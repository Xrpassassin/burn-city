import { battlefield } from '../conquest/battlefields.mjs';
import { incursionName, terrainFor, dayOf } from '../conquest/incursion-core.mjs';
import { beginOrbitDescent, orbitStorage } from './orbit-return.mjs';
// Faction War v1 client (lazy, created by gof.mjs; rules in war-core.mjs, authority in server/space-gof.mjs +
// server/space-war-pvp.js). Kill switch ?war=0 (server SPACE_WAR=0). Adds no draw calls and no programs: everything is
// DOM (rank badge, leader markers in the existing gof marker layer) or 2D canvas on the datapad sector map.
// - polls /api/space/gof/war every 20 s while flying (and right after war ops), never in the City
// - HUD badge: your faction + war rank, and the sector you are in (owner, ⚔ PvP when contested)
// - squad leaders: HUD markers in your system; "Fly with <leader>" prompt for your own faction's leader (server-checked)
// - datapad sector map: every sector as a ring in its owner's colour, share pie, front lines, leaders, recent flips
// - PvP: while you hold FIRE with an enemy-faction pilot in your nose cone inside a contested sector, one shot burst per
//   850 ms goes over the space presence socket; the server decides hits, knock-outs and credit
import * as WR from './war-core.mjs';
import { SYSTEMS } from './gof-core.mjs';
import { warFetch, gofView, why } from './gof-net.mjs';
import { formatRange, spaceState } from '../js/space-roam-core.mjs';

// ?pvp=0 (server SPACE_PVP=0): no PvP shots (war map, ranks, leaders stay). The server also refuses shots from/into the
// 700 m docking bubbles (ISS, Burn Station) and for 10 s after leaving one or entering a flight zone (space-war-pvp.js).
const PVP_ON = new URLSearchParams(location.search).get('pvp') !== '0';
const POLL_MS = 20000, SHOT_MS = 850, CONE = Math.cos(20 * Math.PI / 180), RANGE = 880;
// Wingmen in PvP (Dec 9 2026): hostile pilots' wingmen are targets too, and your wingmen fight back at hostile pilots and
// wingmen (server/space-war-pvp.js `w` / `from`). ?wingpvp=0 = pilots only (as before); ?wingshare=0 also turns it off.
const WING_PVP = (() => { const q = new URLSearchParams(location.search); return q.get('wingpvp') !== '0' && q.get('wingshare') !== '0'; })();
const WING_SHOT_MS = 1250, SEE = 2500, WCLS = ['fighter', 'interceptor', 'gunship', 'support'];
const fwdOf = (yaw = 0, pitch = 0) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
const css = `#bcWarBadge{position:fixed;left:max(10px,env(safe-area-inset-left));top:0;transform:translateY(var(--wy,60vh));z-index:45;pointer-events:none;
font:700 10.5px/1.25 system-ui;color:#ffe3c2;background:#140a05b8;border:1px solid #ff9a4a66;border-radius:8px;padding:4px 7px;max-width:min(46vw,190px);text-shadow:0 1px 2px #000}
#bcWarBadge b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--fc,#ffd79a);letter-spacing:.04em}
#bcWarBadge span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;opacity:.92}
#bcWarBadge span.hot{color:#ff9a7a}#bcWarBadge[hidden]{display:none}
body:not(.bc-space) #bcWarBadge,body.bc-bst #bcWarBadge,body.bc-iss #bcWarBadge{display:none}`;

const CONQUEST_OFF = new URLSearchParams(location.search).get('conquest') === '0';
// Incursions: ?incursion=0 here or the server's INCURSIONS=0 (war view incursion:false) = the old "Ground assault" prompt + page
const INCURSION_OFF = new URLSearchParams(location.search).get('incursion') === '0';   // ?conquest=0 hides the ground-battle prompt
export function createFactionWar({ city, war, system, setFlight, getFlight, say, op, capWon = () => false }) {
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);
  const badge = document.createElement('div'); badge.id = 'bcWarBadge'; badge.hidden = true; badge.setAttribute('data-gm-avoid', ''); badge.setAttribute('aria-live', 'polite');
  badge.innerHTML = '<b></b><span></span>'; document.body.append(badge);
  let view = null, fireCheckAt = 0, fetchedAt = 0, busy = false, lastShot = 0, lastHit = -Infinity, descending = false, pvpOff = null, hits = 0, downs = 0, shots = 0, lastSector = null;
  const mmo = () => window.__citySpace?.mmo || null;
  const tell = (t, key = 'war') => say(t, key);   // notify lane (the Space War corner caption would grow into the waypoint picker)
  async function poll(force = false) {
    if (busy || (!force && performance.now() - fetchedAt < POLL_MS)) return; busy = true;
    const v = await warFetch(); busy = false; fetchedAt = performance.now();
    if (v) { const prev = view; view = { ...v, serverTimeAt: performance.now() }; announce(prev, v); }
  }
  function announce(prev, v) {   // a sector flipped since the last poll: one caption line
    if (!prev) return; const seen = new Set(prev.log.map(l => l.t + l.s)); const fresh = v.log.filter(l => !seen.has(l.t + l.s)).slice(-1)[0];
    if (fresh) tell(`⚑ ${WR.SECTOR[fresh.s].name} fell to ${WR.POWERS[fresh.to].short}`);
    const pr = prev.me?.rank, r = v.me?.rank; if (pr && r && r.i > pr.i) tell(`★ Promoted: ${r.name} (${WR.POWERS[v.me.faction].short})`);
  }
  const shares = id => view?.sectors.find(s => s.id === id) || null;
  const myFaction = () => gofView()?.faction || view?.me?.faction || null;
  // ---- HUD badge
  function hud(f) {
    if (!view?.on) { badge.hidden = true; return; }
    const me = view.me, F = myFaction(), sec = WR.sectorAt(system(), f), sv = sec && shares(sec.id);
    badge.hidden = false; badge.style.setProperty('--fc', F ? WR.POWERS[F].css : '#ffd79a');
    const top = badge.firstChild, sub = badge.lastChild;
    const t1 = F && me?.rank ? `◆ ${WR.POWERS[F].tag} · ${me.rank.name}` : 'No faction · war map on 📟';
    const t2 = sec ? (sec.home ? `${sec.name} · safe zone` : `${sec.name} · ${WR.POWERS[sv?.own]?.short || '?'}${sv?.hot ? (PVP_ON ? ' · ⚔ PvP' : ' · contested') : ' hold'}`) : (SYSTEMS[system()]?.short || '') + ' · open space';
    if (top.textContent !== t1) top.textContent = t1;
    if (sub.textContent !== t2) { sub.textContent = t2; sub.className = sv?.hot ? 'hot' : ''; }
    if ((placeT -= 1) <= 0) { placeT = 20; place(); }
    if (sec?.id !== lastSector) { lastSector = sec?.id || null; if (sec && !sec.home && sv?.hot && F) tell(`⚔ ${sec.name}: contested · faction PvP on`); }
  }
  // sits just above the left thumb stick (phones) or the bottom button row (desktop): the top band is full of flight HUD
  let placeT = 0;
  function place() {
    const h = badge.offsetHeight || 34, stick = document.getElementById('bcSpStick'), r = stick?.getBoundingClientRect();
    let y = r && r.height > 0 ? r.top - h - 10 : (document.querySelector('#bcSpaceHud .bot')?.getBoundingClientRect().top || innerHeight - 90) - h - 10;
    y = Math.max(80, Math.min(innerHeight - h - 8, y)); badge.style.setProperty('--wy', Math.round(y) + 'px');
  }
  // ---- squad leaders (closed-form positions from the shared map; same math as the server)
  function leaders(tSec) {
    if (!view) return [];
    const focus = Object.fromEntries(view.leaders.map(l => [WR.LEADERS.find(L => L.id === l.id)?.power, l.sector]));
    return WR.LEADERS.map(L => WR.leaderAt({ focus }, L, tSec)).filter(p => p.system === system());
  }
  const serverSec = () => view ? (view.serverTimeAt ? view.serverTime / 1000 + (performance.now() - view.serverTimeAt) / 1000 : Date.now() / 1000) : Date.now() / 1000;
  function marks(f) {
    return leaders(serverSec()).map(p => { const L = WR.LEADERS.find(x => x.id === p.id); return { id: 'war:' + L.id, name: `★ ${L.call} (${WR.POWERS[L.power].short})`, p, c: WR.POWERS[L.power].css }; });
  }
  function prompts(f) {
    const F = myFaction(), offered = []; if (!view?.on) return offered;
    if (F && !view.me?.wing) for (const p of leaders(serverSec())) { const L = WR.LEADERS.find(x => x.id === p.id); if (L.power !== F) continue; const d = Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z);
      if (d < 1200) offered.push({ id: 'war-wing:' + L.id, action: 'gof-war-wing', leader: L.id, label: `Fly with ${L.call}'s wing`, sub: formatRange(d) }); }
    const surface = ground(f, F); if (surface) offered.push(surface);
    return offered;
  }
  const prompt = f => prompts(f)[0] || null;
  // ---- Ground Conquest entry (client/conquest/): inside a contested, non-home sector, drop to the surface and fight for it.
  // Members fight a war battle for their faction (server token, moves the sector); others get a practice battle (renown only).
  function ground(f, F) {
    if (CONQUEST_OFF) return null;
    const sec=WR.sectorAt(system(),f),sv=sec&&shares(sec.id);
    if(!sec||sec.home)return null;
    const field = battlefield(sec.id) || { name: sec.name, terrain: 'surface' };
    if(sv?.outpost&&F&&sv.own===F)return {id:'war-surface:'+sec.id,action:'gof-war-ground',sector:sec.id,
      outpost:true,contested:!!sv.hot,label:`Surface outpost: ${field.name}`,sub:sv.hot?'Trading post, mine, or ground defense':'Trading post and mine'};
    if(!sv?.hot&&!(F&&capWon(sec.id)))return null;   // a flagship win (capital-battle.mjs) unlocks the ground battle for 30 min even when the sector cooled down
    return { id: 'war-ground:' + sec.id, action: 'gof-war-ground', sector: sec.id, label: (F ? 'Ground assault: ' : 'Practice battle: ') + field.name, sub: (F ? 'Conquest' : 'Practice') + ' · ' + field.terrain, ...(incOn() && { label: (F ? 'Incursion: ' : 'Practice incursion: ') + incursionName(sec.id, terrainFor(sec.id, dayOf())), sub: field.name + ' · ' + (F ? 'Faction incursion' : 'Practice') }) };
  }
  function eligibleForDescent(sector, f) {
    const vitals = war?.stats?.().player;
    return f && !war?.inCombat?.() && (!vitals || vitals.hull >= vitals.max[0]) && performance.now() - Math.max(lastHit, lastShot || -Infinity) > 15000 && WR.sectorAt(system(), f)?.id === sector;
  }
  function surfaceChoice(name) {
    return new Promise(resolve=>{
      const d=document.createElement('dialog');d.setAttribute('aria-label','Surface destination');
      d.style.cssText='color:#fff0dc;background:#141726;border:1px solid #ffad63;border-radius:12px;padding:18px;max-width:min(88vw,380px);z-index:10000';
      const form=document.createElement('form');form.method='dialog';
      const label=document.createElement('h2');label.textContent=name;form.append(label);
      for(const [value,text] of [['visit','Visit trading post and mine'],['fight','Defend territory'],['cancel','Stay in orbit']]){
        const button=document.createElement('button');button.value=value;button.textContent=text;
        button.style.cssText='display:block;width:100%;min-height:44px;margin:6px 0;color:#fff0dc;background:#222c42;border:1px solid #d08d5a;border-radius:7px';
        form.append(button);
      }
      d.append(form);document.body.append(d);d.addEventListener('close',()=>{resolve(d.returnValue);d.remove();},{once:true});d.showModal();
    });
  }
  async function groundGo(p, flight) {
    if (descending) return;
    const current = () => getFlight ? getFlight() : flight;
    const F = myFaction(), sv = shares(p.sector);
    const route=ground(current(),F);
    if (route?.sector !== p.sector || !eligibleForDescent(p.sector, current())) { tell('Clear space combat, repair hull damage, and stay in the sector to land'); return; }
    descending = true;
    try {
      let visit=!!route.outpost;
      if(route.outpost&&route.contested){
        const choice=await surfaceChoice(battlefield(p.sector)?.name || WR.SECTOR[p.sector].name);
        if(choice!=='visit'&&choice!=='fight')return;
        visit=choice==='visit';
      }
      const approach=current();
      if(!eligibleForDescent(p.sector,approach)||myFaction()!==F){tell('Landing aborted: remain in this sector and clear orbit combat');return;}
      if(visit){
        const v=await op({op:'outpost-visit',sector:p.sector,x:approach.x,y:approach.y,z:approach.z});
        if(!v.ok){tell(why(v.reason));return;}
        const f=current();
        if(!eligibleForDescent(p.sector,f)){void op({op:'outpost-leave',sector:p.sector,visit:v.visit.token});tell('Landing aborted: remain inside the sector');return;}
        go({sector:p.sector,me:F,visit:v.visit.token},f);
        return;
      }
      if (!F) {
        const foe = sv?.own && !WR.POWERS[sv.own].joinable ? sv.own : 'vorr';
        go({ sector: p.sector, me: 'league', foe }, current());
        return;
      }
      const r = await op({ op: 'war-battle-start', sector: p.sector, x:approach.x, y:approach.y, z:approach.z });
      if (!r.ok) { tell(why(r.reason)); return; }
      const b = r.battle, f = current();
      if (!eligibleForDescent(b.sector, f)) {
        void op({ op: 'war-battle-end', token: b.token, won: false, kills: 0, caps: 0 });
        tell('Landing aborted: leave space combat and stay inside the sector');
        return;
      }
      go({ sector: b.sector, me: b.me, foe: b.foe, token: b.token, defend: b.defend ? 1 : 0, bonus: b.bonus | 0 }, f);
    } finally { descending = false; }
  }
  function incOn() { return !INCURSION_OFF && view?.incursion !== false; }
  function go(q, flight) {
    if (!incOn()) q = { ...q, incursion: 0 };
    // Battlefront assaults (client/conquest/battlefront-*.mjs): attacks open the linked Galactic Assault; ?battlefront=0 or the
    // server's BATTLEFRONT=0 (war view battlefront:false) keep the Incursion. Outpost visits and defences are unchanged.
    else if (!q.visit && !+q.defend && view?.battlefront !== false && !/[?&]battlefront=0\b/.test(location.search)) q = { ...q, bf: 1 };
    tell('⬇ Dropping to the surface…');
    const u = new URL('./conquest/', location.href);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, String(v));
    const orbit = beginOrbitDescent(orbitStorage(), q.sector, flight);
    if (orbit) u.searchParams.set('orbit', orbit);
    location.assign(u.href);
  }
  async function act(p, f) {
    if (p.action === 'gof-war-ground') { await groundGo(p, f); return true; }
    if (p.action !== 'gof-war-wing') return false;
    const r = await op({ op: 'war-wing', leader: p.leader, x: f.x, y: f.y, z: f.z });
    if (r.war) { view = { ...r.war, serverTimeAt: performance.now() }; }
    tell(r.ok ? `★ Flying with ${WR.LEADERS.find(L => L.id === p.leader).call}: ×1.5 war XP + influence for 15 min` : why(r.reason));
    return true;
  }
  // ---- PvP: pick the enemy pilot in the nose cone, one burst per SHOT_MS while firing; the server decides
  const wingShotAt = []; let peerFoesOn = false, wingShots = 0;
  function setFoes(list) { if (!WING_PVP || !war?.ev?.setPeerFoes) return; if (list.length || peerFoesOn) war.ev.setPeerFoes(list); peerFoesOn = list.length > 0; }
  function pvp(f) {
    const m = mmo(); if (!PVP_ON || !m?.send || !view?.on) { setFoes([]); return; }
    if (!pvpOff && m.onEvent) pvpOff = m.onEvent(onEvent);
    const now = performance.now();
    if (now < fireCheckAt) return; fireCheckAt = now + 150;   // war.stats() is not free: poll it at ~7 Hz
    const F = myFaction(), sec = F && WR.sectorAt(system(), f);
    if (!F || !sec || !shares(sec.id)?.hot) { setFoes([]); return; }
    // hostile pilots (and, with wing PvP, their wingmen) within SEE: stand-ins in Space War for aim, markers and your wingmen
    const foes = [];
    for (const q of m.list()) {
      const qf = WR.powerOfTag(q.tag); if (!qf || qf === F || !WR.POWERS[qf].joinable) continue;
      if (Math.hypot(q.x - f.x, q.y - f.y, q.z - f.z) < SEE) foes.push({ key: 'p' + q.id, id: q.id, x: q.x, y: q.y, z: q.z, hull: q.ship, n: q.n, dir: fwdOf(q.yaw, q.pitch) });
      if (WING_PVP) for (const w of q.wings || []) if (Math.hypot(w.x - f.x, w.y - f.y, w.z - f.z) < SEE)
        foes.push({ key: `w${q.id}:${w.w}`, id: q.id, w: w.w, x: w.x, y: w.y, z: w.z, hull: w.hull, cls: WCLS[w.c], dir: fwdOf(w.yaw, w.pitch) });
    }
    setFoes(foes);
    if (!foes.length) return;
    // your own burst: the nearest hostile pilot or wingman in the nose cone, one per SHOT_MS while FIRE is held
    if (now - lastShot >= SHOT_MS && war?.stats?.().firing) {
      const fwd = fwdOf(f.yaw, f.pitch);
      let best = null, bd = RANGE;
      for (const q of foes) {
        const dx = q.x - f.x, dy = q.y - f.y, dz = q.z - f.z, d = Math.hypot(dx, dy, dz); if (d > bd || d < 1) continue;
        if ((fwd.x * dx + fwd.y * dy + fwd.z * dz) / d < CONE) continue; best = q; bd = d;
      }
      if (best) { lastShot = now; shots++; m.send({ t: 'pvp', target: best.id, ...(best.w != null && { w: best.w }) }); }
    }
    // your wingmen fight back: each one shooting a hostile pilot / wingman sends its own burst (server checks its pose)
    if (WING_PVP) for (const s of war?.ev?.wingPvp?.() || []) {
      if (now - (wingShotAt[s.from] || 0) < WING_SHOT_MS) continue;
      wingShotAt[s.from] = now; wingShots++; m.send({ t: 'pvp', ...s });
    }
  }
  function onEvent(e) {
    const me = mmo()?.myId?.();
    if (e.e === 'pvpHit' && e.w != null) {   // a wingman was hit (yours, or one your side shot)
      if (e.from === me) { hits++; war?.ev?.peerFoeHp?.(e.to, e.w, e.hp); if (e.fw == null) tell(`Hit wingman · ${Math.max(0, e.hp)}% left`); }
      else if (e.to === me) tell(`⚠ Your wingman is under fire · ${Math.max(0, e.hp)}%`, 'war-wing');
    }
    else if (e.e === 'pvpHit') { if (e.from === me) { hits++; war?.ev?.peerFoeHp?.(e.to, null, e.hp); tell(e.fw != null ? `Your wingman hit · ${Math.max(0, e.hp)}% hull left` : `Hit · ${Math.max(0, e.hp)}% hull left`); } else if (e.to === me) { lastHit = performance.now(); tell(`⚠ Under fire · hull ${Math.max(0, e.hp)}%`); } }
    else if (e.e === 'pvpWingDown') {
      if (e.to === me) { war?.ev?.wingDown?.(e.w); tell(`✖ ${e.killer} shot down one of your wingmen · ejected`); }
      else if (e.from === me) tell(`✖ A wingman of ${e.victim} is down`);
    }
    else if (e.e === 'pvpDown') {
      if (e.from === me) tell(e.credited ? `✖ ${e.victim} knocked out · +${e.xp} war XP` : `✖ ${e.victim} knocked out (no credit: same pilot or daily cap)`);
      else if (e.to === me) { lastHit = performance.now(); downs++; tell(`✖ Knocked out by ${e.killer} · limping to a safe zone`); limpHome(); }
      else tell(`⚔ ${e.killer} knocked out ${e.victim}`);
      poll(true);
    }
  }
  function limpHome() {   // no credit loss: a short hop to the system's safe home sector
    const home = WR.SECTORS.find(s => s.system === system() && s.home); if (!home || !setFlight) return;
    setFlight(spaceState({ x: home.at.x + 520, y: home.at.y + 60, z: home.at.z + 520 }, Math.atan2(-520, 520), 0, 40));
  }
  // ---- datapad sector map overlay: a schematic (real sector coordinates cluster too tightly at map scale); offsets in
  // sector-map units around each system dot (systems sit at SYSTEMS[id].map * mapK)
  const LAYOUT = { 'burn-home': [0, 16], 'burn-drift': [32, -6], 'burn-belt': [16, -32], 'burn-moon': [-24, -26],
    'ash-rig': [-30, 12], 'ash-field': [2, 28], 'ash-spire': [32, -20], 'ash-gate': [-30, -26],
    'cri-redline': [30, 12], 'cri-shoals': [-2, 28], 'cri-hive': [-32, -20], 'cri-gate': [30, -26] };
  function draw(g, fit, mapK) {
    if (!view) return;
    const at = s => { const S0 = SYSTEMS[s.system], o = LAYOUT[s.id] || [0, 0]; return fit.to(S0.map.x * mapK + o[0], S0.map.z * mapK + o[1]); };
    // front lines: adjacent sectors held by different powers (dashed red), including across the gates
    g.save(); g.lineWidth = 2; g.setLineDash([3, 4]); g.strokeStyle = '#ff5a3a88';
    const done = new Set();
    for (const s of WR.SECTORS) for (const n of WR.NEAR[s.id]) { const k = [s.id, n].sort().join(); if (done.has(k)) continue; done.add(k);
      const a = shares(s.id), b = shares(n); if (!a || !b || a.own === b.own) continue; const p = at(s), q = at(WR.SECTOR[n]); g.beginPath(); g.moveTo(p.u, p.v); g.lineTo(q.u, q.v); g.stroke(); }
    g.restore();
    g.textBaseline = 'middle'; g.textAlign = 'center';
    const here = WR.sectorAt(system(), window.__citySpace?.roam?.state?.()?.local || null);
    for (const s of WR.SECTORS) {
      const v = shares(s.id); if (!v) continue; const p = at(s), R = s.home ? 8 : 12;
      // share pie, then an owner ring (thicker when contested); your sector gets a white halo
      let a0 = -Math.PI / 2; for (const pw of WR.ranked(v.c)) { const a1 = a0 + v.c[pw] / 100 * Math.PI * 2; g.fillStyle = WR.POWERS[pw].css + 'cc'; g.beginPath(); g.moveTo(p.u, p.v); g.arc(p.u, p.v, R, a0, a1); g.closePath(); g.fill(); a0 = a1; }
      g.lineWidth = v.hot ? 3 : 2; g.strokeStyle = WR.POWERS[v.own].css; g.beginPath(); g.arc(p.u, p.v, R + 2, 0, Math.PI * 2); g.stroke();
      if (here?.id === s.id) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(p.u, p.v, R + 6, 0, Math.PI * 2); g.stroke(); }
      g.font = '700 11px ui-monospace,monospace'; g.fillStyle = '#1a0b03'; if (s.home) g.fillText('⌂', p.u, p.v + 1); else if (v.hot) g.fillText('⚔', p.u, p.v + 1);
      g.font = '600 9px ui-monospace,monospace'; g.fillStyle = v.hot ? '#ffb09a' : '#d8b08a'; g.fillText(s.name.replace(/ (approach|border)$/, ''), p.u, p.v + R + 10);
    }
    // squad leaders: a star in their power's colour beside the sector they are pushing
    const per = {}; for (const l of view.leaders) { const s = WR.SECTOR[l.sector], L = WR.LEADERS.find(x => x.id === l.id); if (!s || !L) continue; const p = at(s), k = per[l.sector] = (per[l.sector] || 0) + 1;
      g.font = '700 12px ui-monospace,monospace'; g.fillStyle = WR.POWERS[L.power].css; g.fillText('★', p.u + 15 + (k - 1) * 9, p.v - 12); }
    g.textAlign = 'left';
  }
  const hideStationNames = () => !!view?.on;
  // legend + rank lines for the STATS tab
  function statLines() {
    if (!view?.on) return [];
    const me = view.me, F = myFaction(), out = [];
    if (F && me?.rank) out.push([`War rank · ${me.rank.name} (${WR.POWERS[F].short}) · ${me.rank.xp} XP`, (me.rank.next ? `${me.rank.next.at - me.rank.xp} XP to ${me.rank.next.name} · ` : '') + me.rank.perkText]);
    else out.push(['War rank · join a faction at its home station', 'Ranks: Recruit → Trooper → Sergeant → Squad Leader → Lieutenant → Commander']);
    if (me) out.push([`Today · ${me.today.xp} war XP · ${me.today.inf} influence · ${me.today.pvp} PvP`, me.wing ? `Flying with ${WR.LEADERS.find(L => L.id === me.wing.id)?.name}` : (me.switchAt > Date.now() && me.last ? `Faction switch locked until ${new Date(me.switchAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '')]);
    const held = {}; for (const s of view.sectors) held[s.own] = (held[s.own] || 0) + 1;
    out.push(['Territory · ' + WR.POWER_IDS.map(p => `${WR.POWERS[p].short} ${held[p] || 0}`).join(' · '), 'Contested (⚔ PvP): ' + (view.sectors.filter(s => s.hot).map(s => WR.SECTOR[s.id].name).join(', ') || 'none')]);
    out.push(['Squad leaders', view.leaders.map(l => { const L = WR.LEADERS.find(x => x.id === l.id); return `${L.name} → ${WR.SECTOR[l.sector].name}`; }).join(' · ')]);
    const lg = view.log.slice(-3).reverse(); if (lg.length) out.push(['Front news', lg.map(l => `${WR.SECTOR[l.s].name}: ${WR.POWERS[l.to].short} took it`).join(' · ')]);
    return out;
  }
  function frame(dt, f) { poll(); hud(f); pvp(f); }
  function hide() { badge.hidden = true; }
  poll(true);
  function where(kind, id) {
    if (kind === 'sector') return WR.SECTOR[id]?.at || null;
    if (kind === 'leader') { const L = WR.LEADERS.find(x => x.id === id); if (!L || !view) return null; const focus = Object.fromEntries(view.leaders.map(l => [WR.LEADERS.find(y => y.id === l.id)?.power, l.sector])); return WR.leaderAt({ focus }, L, serverSec()); }
    return null;
  }
  return { frame, hide, marks, prompt, prompts, act, draw, statLines, where, hideStationNames, refresh: () => poll(true), get view() { return view; },
    stats: () => ({ on: !!view?.on, faction: myFaction(), rank: view?.me?.rank?.name || null, sector: lastSector, hot: view?.sectors.filter(s => s.hot).map(s => s.id) || [], shots, hits, downs, wingShots, peerFoes: peerFoesOn, wing: view?.me?.wing || null }) };
}

// Galaxy on Fire economy + KOTOR saga, server-authoritative (/api/space/gof). The client only renders; every credit,
// cargo unit, ship, mission, faction join and story choice is applied here with the pure rules in
// client/space/gof-core.mjs + saga-core.mjs (daily caps, cooldowns, rep gates). In-game credits only: nothing here
// touches XRP, payments or wagers. SPACE_GOF=0 closes it (503). Saves: DATA_DIR/space-gof.json (player keys hashed).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import * as G from '../client/space/gof-core.mjs';
import * as SG from '../client/space/saga-core.mjs';
import * as RC from '../client/space/races-core.mjs';
import * as WR from '../client/space/war-core.mjs';
import * as CB from '../client/space/capital-core.mjs';
import { CINDER_SECTOR, CINDER_CYCLE, cinderScene, cinderLanes, cinderSharedTarget } from '../client/js/cinder-batteries-core.mjs';
import {cleanOutposts,secureOutpost,outpostOp,outpostView} from './space-outposts.mjs';

export const LIMITS = Object.freeze({ perMin: 90, ipPerMin: 240, players: 50000, warPlayers: 3000 });

export function createSpaceGof({ file = null, now = () => Date.now(), log = console, salt = 'space-gof', cinderSupply = () => null } = {}) {
  G.setRacesOn(process.env.SPACE_RACES !== '0');
  let store = { players: {} };
  if (file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j.players === 'object') store = j; } catch { /* first run */ } }
  // shared NPC world (races-core): fleet ships alive, border skirmishes, convoy raids, price shocks
  let world = RC.cleanWorld(store.world, now() / 1000);
  const W = () => { world = RC.stepWorld(world, now() / 1000); return world; };
  const shockFn = (st, g) => RC.shockAt(world, st, g, now());
  // Faction War (war-core.mjs): 12-sector territory map, closed-form AI pushes, per-player war XP (tiny records, capped)
  const warOn = () => process.env.SPACE_WAR !== '0';
  let war = WR.cleanWar(store.war, now() / 1000);
  store.outposts=cleanOutposts(store.outposts,now());
  const outpostsOn=()=>warOn()&&process.env.SPACE_CONQUEST!=='0'&&process.env.SPACE_OUTPOSTS!=='0';
  const visits=new Map(), VISIT_TTL=20*60_000;
  if (!store.warp || typeof store.warp !== 'object') store.warp = {};
  // Capital ships (capital-core.mjs, Dec 10 2026): one flagship battle per contested sector, server-owned phases; a destroyed
  // flagship flips the sector to the winning member faction, leaves a debris field and unlocks a ground battle there.
  // SPACE_CAPSHIPS=0 (or SPACE_WAR=0) = no flagships: war-cap answers `closed`, the war view carries no `cap`.
  const capOn = () => warOn() && process.env.SPACE_CAPSHIPS !== '0';
  store.cap = CB.cleanCap(store.cap, now());
  const capSyncAt = new Map();
  const cinderPilotAt = new Map();
  let cinderWindow = null; // One bounded, transient snapshot shared by both camera views for each wave.
  function cinderSnapshot(t) {
    if (process.env.SPACE_GOF === '0' || process.env.SPACE_CINDER_SHOW === '0' || !capOn()) return null;
    const scene = cinderScene(store.cap.b[CINDER_SECTOR], t, CB.CAP.idleMs);
    if (!scene) return null;
    const round = Math.floor((t - scene.at) / CINDER_CYCLE);
    if (cinderWindow?.id !== scene.id || cinderWindow.round !== round)
      cinderWindow = { id: scene.id, round, lanes: cinderLanes(cinderSupply(), t), assistBeat: null };
    scene.until = Math.min(scene.until, scene.at + (round + 1)*CINDER_CYCLE);
    scene.lanes = cinderWindow.lanes;
    if (process.env.SPACE_CINDER_SHARED_ASSIST === '1' && scene.lanes.length) {
      scene.sharedAssist = true;
      scene.assistRound = round;
      scene.assistBeat = cinderWindow.assistBeat;
    }
    return scene;
  }
  function capState(t) {   // lazy housekeeping on every read: finished battles become debris + cooldown, idle ones reset
    const c = store.cap; let changed = false;
    for (const [s, b] of Object.entries(c.b)) {
      if (CB.phaseAt(b, t) === 'down' && t - b.boomAt > 60e3) { delete c.b[s]; changed = true; }
      else if (CB.idle(b, t)) { delete c.b[s]; changed = true; }
    }
    for (const s of Object.keys(c.cd)) if (c.cd[s] <= t) { delete c.cd[s]; changed = true; }
    for (const s of Object.keys(c.won)) if (c.won[s].until <= t) { delete c.won[s]; changed = true; }
    const live = c.d.filter(d => CB.debrisLive(d, t)); if (live.length !== c.d.length) { c.d = live; changed = true; }
    if (changed) touch();
    return c;
  }
  function capView(key, t) {
    if (!capOn()) return null;
    const c = capState(t), w = WAR();
    // flagships present: every contested, non-home sector off cooldown (owned by its sector owner), plus running battles
    const ships = CB.SECTOR_IDS.filter(s => c.b[s] || (!c.cd[s] && WR.contested(w, s))).map(s => ({ s, own: c.b[s]?.own || w.own[s] }));
    return { on: true, ships, b: Object.values(c.b).map(b => CB.viewBattle(b, t, key)), d: c.d.map(d => ({ ...d })), cd: { ...c.cd }, won: { ...c.won } };
  }
  function capOp(key, s, body) {
    const t = now(); if (!capOn()) return { ok: false, reason: 'closed' };
    const sec = WR.SECTOR[body.sector]; if (!sec || sec.home) return { ok: false, reason: 'bad_sector' };
    if (s.system !== sec.system) return { ok: false, reason: 'wrong_system', cap: capView(key, t) };
    const prev = capSyncAt.get(key) || 0; if (t - prev < CB.CAP.syncMs) return { ok: false, reason: 'slow_down', cap: capView(key, t) };
    capSyncAt.set(key, t); if (capSyncAt.size > 5000) capSyncAt.clear();
    const c = capState(t), w = WAR();
    let bat = c.b[sec.id];
    if (!bat) {
      if (c.cd[sec.id]) return { ok: false, reason: 'cooldown', cap: capView(key, t) };
      if (!WR.contested(w, sec.id) || !CB.CAPITALS[w.own[sec.id]]) return { ok: false, reason: 'not_contested', cap: capView(key, t) };
      bat = CB.newBattle(sec.id, w.own[sec.id], t);
    }
    if (s.faction && s.faction === bat.own) return { ok: false, reason: 'own_ship', cap: capView(key, t) };
    const r = CB.syncBattle(bat, key, s.faction, { x: Number(body.x), y: Number(body.y), z: Number(body.z), kills: body.kills, board: body.board === true, part: body.part }, t);
    c.b[sec.id] = r.bat; touch();
    if (process.env.SPACE_CINDER_SHARED_ASSIST === '1' && sec.id === CINDER_SECTOR && r.ok && Object.hasOwn(r.bat.by, key)) {
      if (cinderPilotAt.size >= 128) for (const [id, seen] of cinderPilotAt) if (t - seen > 6500) cinderPilotAt.delete(id);
      if (cinderPilotAt.size < 128 || cinderPilotAt.has(key)) cinderPilotAt.set(key, t);
    }
    let flip = null, xp = 0;
    for (const e of r.events) if (e.e === 'core') {
      const b = r.bat, at = b.boomAt;
      c.d.push({ s: b.s, own: b.own, at, seed: b.seed, win: b.win }); if (c.d.length > CB.CAP.debrisMax) c.d.splice(0, c.d.length - CB.CAP.debrisMax);
      c.cd[b.s] = at + (b.win ? CB.CAP.winCdMs : CB.CAP.practiceCdMs);
      if (b.win) {
        for (let i = 0; i < 3 && war.own[b.s] !== b.win; i++) { const p = WR.push(WAR(), b.s, b.win, 40, { why: 'capital', from: b.own }, t / 1000); war = p.w; flip = p.flip || flip; }
        c.won[b.s] = { f: b.win, foe: b.own, until: at + CB.CAP.groundMs };
        for (const [k, rec] of Object.entries(b.by)) if (rec.f === b.win && rec.d > 0) { const a = warAct(k, b.win, 'capital', null); if (k === key) xp = a?.xp || 0; }
      }
      touch();
    }
    return { ok: r.ok, ...(r.reason && { reason: r.reason }), events: r.events, flip, xp, cap: capView(key, t) };
  }
  const WAR = () => { const w = WR.stepWar(war, now() / 1000); if (w !== war) { war = w; touch(); } return war; };
  let dirty = false, timer = null;
  const flush = () => { timer = null; if (!dirty || !file) return; dirty = false; store.world = world; store.war = war; store.cap = store.cap || {}; try { writeFileSync(file + '.tmp', JSON.stringify(store)); renameSync(file + '.tmp', file); } catch (e) { log.error?.('[space-gof] save failed', e.message); } };
  const touch = () => { dirty = true; if (!timer) { timer = setTimeout(flush, 2000); timer.unref?.(); } };
  const digest = s => createHash('sha256').update(salt + ':' + s).digest('hex').slice(0, 32);
  // acct (Xaman-verified) > guest id (bc_npc_guest, same as NPC chat) > ip
  function playerKey({ acct, guest, ip }) {
    if (acct) return 'a' + digest('a:' + acct);
    if (typeof guest === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(guest)) return 'g' + digest('g:' + guest);
    return 'i' + digest('i:' + ip);
  }
  function load(key) {
    const s = G.migrate(store.players[key]?.s); s.saga = SG.cleanSaga(s.saga); return s;
  }
  function save(key, s) {
    store.players[key] = { s, at: now() }; touch();
    const keys = Object.keys(store.players);
    if (keys.length > LIMITS.players) { keys.sort((a, b) => store.players[a].at - store.players[b].at); for (const k of keys.slice(0, keys.length - LIMITS.players)) delete store.players[k]; }
  }
  const hits = new Map();
  function limited(k, n) { const t = now(), h = (hits.get(k) || []).filter(x => t - x < 60e3); h.push(t); hits.set(k, h); if (hits.size > 20000) hits.clear(); return h.length > n; }

  const warRec = key => WR.cleanPlayer(store.warp[key]?.r);
  function warSave(key, r) {
    store.warp[key] = { r, at: now() }; touch();
    const keys = Object.keys(store.warp);
    // over the cap: drop throwaway records first (no war XP, no class unlock earned: e.g. one-off practice guests), oldest first
    if (keys.length > LIMITS.warPlayers) { const keep = k => { const x = store.warp[k].r; return Object.keys(x?.xp || {}).length || (x?.rn | 0) >= 150 ? 1 : 0; };
      keys.sort((a, b) => keep(a) - keep(b) || store.warp[a].at - store.warp[b].at); for (const k of keys.slice(0, keys.length - LIMITS.warPlayers)) delete store.warp[k]; }
  }
  const okPos = b => [b?.x, b?.y, b?.z].every(v => Number.isFinite(Number(v)) && Math.abs(Number(v)) < 2e4) ? { x: Number(b.x), y: Number(b.y), z: Number(b.z) } : null;
  // one war action by a faction member: XP + influence (daily-capped), influence pushed into `sectorId` (taken from `from` first)
  function warAct(key, faction, kind, sectorId, from = null) {
    if (!warOn() || !WR.POWERS[faction]?.joinable) return null;
    const t = now(), a = WR.award(warRec(key), faction, kind, t); let flip = null;
    if (sectorId && a.inf > 0) { const r = WR.push(WAR(), sectorId, faction, a.inf, { why: kind, from: WR.POWERS[from] && from !== faction ? from : null }, t / 1000); war = r.w; flip = r.flip; }
    warSave(key, a.rec);
    return { xp: a.xp, inf: sectorId ? a.inf : 0, sector: sectorId, flip };
  }
  // where a mission/turn-in counts: the contested sector in this system where the player's faction is strongest
  function missionSector(system, f) {
    const w = WAR(), list = WR.SECTORS.filter(x => x.system === system && !x.home && (w.c[x.id][f] > 0 || WR.NEAR[x.id].some(n => w.own[n] === f)));
    list.sort((a, b) => (WR.contested(w, b.id) - WR.contested(w, a.id)) || ((w.c[b.id][f] || 0) - (w.c[a.id][f] || 0)));
    return list[0]?.id || null;
  }
  // hooks on successful economy ops (body = the op request, before/after = GoF saves)
  function warHook(key, before, after, body, r) {
    const f = after.faction; if (!warOn() || !f) return null;
    const t = now();
    switch (body.op) {
      case 'kill': { const sec = WR.sectorAt(after.system, okPos(body)); return warAct(key, f, 'kill', sec && !sec.home ? sec.id : null, String(body.faction || '')); }
      case 'complete': {
        const res = warAct(key, f, 'mission', missionSector(after.system, f));
        const m = r.mission, pay = WR.rankFor(warRec(key).xp[f] || 0).perks.pay;
        if (res && m && pay > 0 && (m.faction === f || STATIONS_FACTION(m.station) === f) && r.paid > 0) { const g = G.grant(after, Math.round(r.paid * pay), t); r.state = g.state; res.bonus = g.got; }
        return res;
      }
      case 'raid': { const cv = RC.CONVOYS.find(c => c.id === body.convoy); if (!cv) return null; const at = RC.convoyAt(cv, t / 1000), sec = WR.sectorAt(at.system, at);
        return warAct(key, f, 'raid', sec && !sec.home ? sec.id : null, cv.owner); }
      case 'join': { const rec = warRec(key); rec.sw = { f, at: t }; warSave(key, rec); return null; }
      default: return null;
    }
  }
  const STATIONS_FACTION = id => G.STATIONS[id]?.faction || null;
  function warViewFor(key, s) {
    const t=now(), w=WR.warView(WAR(),t/1000);
    if(outpostsOn())for(const sec of w.sectors){const site=store.outposts[sec.id]; sec.outpost=!!site&&site.faction===sec.own;}
    return {on:warOn(),incursion:process.env.INCURSIONS!=='0',battlefront:process.env.BATTLEFRONT!=='0'&&process.env.INCURSIONS!=='0',...w,me:WR.playerView(warRec(key),s.faction,t),serverTime:t,...(capOn()&&{cap:capView(key,t)})};
  }
  function visitOp(key,s,b) {
    const t=now(), bad=reason=>({ok:false,reason}),sec=typeof b.sector==='string'&&Object.hasOwn(WR.SECTOR,b.sector)?WR.SECTOR[b.sector]:null;
    if(!outpostsOn())return bad('closed');
    if(!sec||sec.home)return bad('bad_sector');
    const site=store.outposts[sec.id];
    if(!site||!s.faction||WAR().own[sec.id]!==s.faction||site.faction!==s.faction)return bad('outpost_not_controlled');
    if(s.system!==sec.system)return bad('wrong_system');
    if(b.op==='outpost-visit'){
      const pos=okPos(b);
      if(!pos||WR.sectorAt(s.system,pos)?.id!==sec.id||s.docked)return bad('too_far');
      // One short surface pass per pilot. Tokens are account/guest-bound and never grant control.
      for(const [k,v] of visits)if(v.until<=t)visits.delete(k);
      if(visits.size>=LIMITS.warPlayers&&!visits.has(key))return bad('slow_down');
      const visit={token:randomBytes(12).toString('hex'),sector:sec.id,faction:s.faction,until:t+VISIT_TTL};
      visits.set(key,visit);
      return {ok:true,visit,outpost:outpostView(site,s,t)};
    }
    const visit=visits.get(key);
    if(!visit||visit.until<=t||visit.token!==b.visit||visit.sector!==sec.id||visit.faction!==s.faction||s.docked)
      return bad('outpost_visit_expired');
    if(b.op==='outpost-status')return {ok:true,outpost:outpostView(site,s,t)};
    if(b.op==='outpost-leave'){visits.delete(key);return {ok:true};}
    const r=outpostOp(site,s,b,t);
    if(!r.ok)return {...r,outpost:outpostView(site,s,t)};
    store.outposts[sec.id]=r.site;
    save(key,r.state);
    return {ok:true,ore:r.ore,total:r.total,outpost:outpostView(r.site,r.state,t),view:viewOf(r.state)};
  }
  // war-only ops (no GoF state change except through warAct)
  function warOp(key, s, body) {
    const t = now();
    if (!warOn()) return { ok: false, reason: 'closed' };
    switch (body.op) {
      case 'war-wing': {   // fly with a same-faction squad leader: same system, within WAR.wingKm of where the server says they are
        const L = WR.LEADERS.find(x => x.id === body.leader); if (!L) return { ok: false, reason: 'bad_leader' };
        if (L.power !== s.faction) return { ok: false, reason: 'not_member' };
        const at = WR.leaderAt(WAR(), L, t / 1000), p = okPos(body); if (!p) return { ok: false, reason: 'bad_pos' };
        if (at.system !== s.system || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > WR.WAR.wingKm * 1000) return { ok: false, reason: 'too_far' };
        const rec = warRec(key); rec.wing = { id: L.id, until: t + WR.WAR.wingMs }; warSave(key, rec); return { ok: true, wing: rec.wing };
      }
      case 'war-battle-start': {   // Ground battles ("Incursions" in the UI; internal ids stay conquest): your faction vs the sector's owner (or its top challenger when you hold it);
        // practice:true = anyone, any joinable side, no territory/XP (renown only), own daily cap
        if (process.env.SPACE_CONQUEST === '0') return { ok: false, reason: 'closed' };
        const sec = WR.SECTOR[body.sector]; if (!sec || sec.home) return { ok: false, reason: 'bad_sector' };
        const rec = WR.rollDay(warRec(key), t), id = randomBytes(6).toString('hex');
        if (body.practice === true) {
          // space:true = a space Conquest battle (client/space/space-conquest.mjs): same renown rules, its own daily count
          // and its own kill switch (SPACE_CONQUEST_SPACE=0); never territory or war XP
          const sp = body.space === true;
          if (sp && process.env.SPACE_CONQUEST_SPACE === '0') return { ok: false, reason: 'closed' };
          const me = WR.POWERS[body.me]?.joinable ? body.me : 'league', foe = WR.POWERS[body.foe] && body.foe !== me ? body.foe : (WR.challenger(WAR(), sec.id) === me ? 'vorr' : WR.challenger(WAR(), sec.id) || 'vorr');
          if (sp ? rec.sc >= WR.WAR.spaceDay : rec.pd >= WR.WAR.practiceDay) return { ok: false, reason: 'daily_cap' };
          rec.bt = { id, s: sec.id, me, foe, at: t, p: 1, ...(sp ? { sp: 1 } : {}) }; warSave(key, rec);
          return { ok: true, battle: { token: id, sector: sec.id, name: sec.name, system: sec.system, me, foe, defend: false, bonus: 0, practice: true, ...(sp ? { space: true } : {}), renown: rec.rn } };
        }
        if (!WR.POWERS[s.faction]?.joinable) return { ok: false, reason: 'not_member' };
        const w = WAR(), me = s.faction, foe = w.own[sec.id] === me ? WR.challenger(w, sec.id) : w.own[sec.id];
        if (!foe) return { ok: false, reason: 'no_enemy' };
        if (rec.bd >= WR.WAR.battleDay) return { ok: false, reason: 'daily_cap' };
        const rk = WR.rankFor(rec.xp[me] || 0);
        const position=okPos(body),site=s.system===sec.system&&!s.docked&&position&&WR.sectorAt(s.system,position)?.id===sec.id;
        rec.bt = { id, s: sec.id, me, foe, at: t, ...(site?{site:1}:{}) }; warSave(key, rec);
        return { ok: true, battle: { token: id, sector: sec.id, name: sec.name, system: sec.system, me, foe, defend: w.own[sec.id] === me, bonus: rk.perks.tickets, renown: rec.rn } };
      }
      case 'war-battle-end': {   // one result per token, inside a plausible battle length; a war win shifts the sector; renown for both kinds
        const rec = WR.rollDay(warRec(key), t), bt = rec.bt;
        if (!bt || bt.id !== body.token) return { ok: false, reason: 'no_battle' };
        const secs = (t - bt.at) / 1000; rec.bt = null;
        if (secs < WR.WAR.battleMinS || secs > WR.WAR.battleMaxS || (!bt.p && bt.me !== s.faction)) { warSave(key, rec); return { ok: false, reason: secs < WR.WAR.battleMinS ? 'battle_short' : 'expired' }; }
        const won = body.won === true, got = WR.renownFor(secs, { kills: body.kills, caps: body.caps, won });
        const rn = Math.max(0, Math.min(got.rn, WR.RENOWN.day - rec.rd, WR.RENOWN.max - rec.rn)); rec.rn += rn; rec.rd += rn;
        if (bt.p) { if (bt.sp) rec.sc++; else rec.pd++; warSave(key, rec); return { ok: true, result: { won, practice: true, ...(bt.sp ? { space: true } : {}), sector: bt.s, renown: rn, total: rec.rn, kills: got.kills, caps: got.caps } }; }
        rec.bd++; warSave(key, rec);
        const res = warAct(key, bt.me, won ? 'battle' : 'battleLoss', won ? bt.s : null, bt.foe);
        let flip = res?.flip || null;
        if (!won) { const r = WR.push(WAR(), bt.s, bt.foe, 3, { why: 'ground', from: bt.me }, t / 1000); war = r.w; flip = r.flip; touch(); }
        let secured=false;
        if(outpostsOn()&&bt.site===1&&s.system===WR.SECTOR[bt.s]?.system&&won&&war.own[bt.s]===bt.me){
          store.outposts[bt.s]=secureOutpost(store.outposts[bt.s],bt.me,t);
          secured=true;touch();
        }
        return { ok: true, result: { won, secured, sector: bt.s, xp: res?.xp || 0, inf: res?.inf || 0, flip, own: war.own[bt.s], renown: rn, total: warRec(key).rn, kills: got.kills, caps: got.caps } };
      }
      default: return { ok: false, reason: 'bad_op' };
    }
  }
  function viewOf(s) {
    const t = now(); W(); const v = G.view(s, t, shockFn), sg = s.saga;
    v.saga = { obj: sg.obj, side: sg.side, align: sg.align, label: SG.alignLabel(sg.align, s.faction), flags: { ...sg.flags }, comp: { ...sg.comp }, kills: sg.kills,
      objectives: SG.objectives(sg), node: sg.node ? SG.present(sg.node, sg, s.credits, s.faction, s.rep) : null,
      perks: SG.ALIGN_PERKS.map(p => ({ ...p, on: SG.perkOn(p, sg.align) })) };
    v.serverTime = t;
    return v;
  }
  // apply a saga choice/event result to the economy (credits through the daily-capped grant, costs through spend)
  function applySaga(s, r) {
    s = { ...s, saga: r.saga };
    if (r.rep) s = { ...G.adjustRep(s, r.rep), saga: s.saga };
    let got = 0;
    if (r.credits > 0) { const g = G.grant(s, r.credits, now()); s = { ...g.state, saga: s.saga }; got = g.got; }
    else if (r.credits < 0) { const p = G.spend(s, -r.credits); if (!p.ok) return { ok: false, reason: 'credits' }; s = { ...p.state, saga: s.saga }; got = r.credits; }
    return { ok: true, state: s, got };
  }
  function sagaEvent(s, ev) {
    const r = SG.worldEvent(s.saga, ev, s); let next = { ...s, saga: r.saga };
    if (r.take) { const t = G.takeCargo(next, r.take); if (!t) return { state: s }; next = { ...t, saga: r.saga }; }
    return { state: next, node: r.node || null, spawn: r.spawn || null };
  }

  function op(s, body) {
    const t = now(), a = body.op;
    switch (a) {
      case 'jump': return G.jump(s, String(body.to || ''), t);
      case 'dock': { const r = G.dock(s, String(body.station || ''), t); if (!r.ok) return r; const e = sagaEvent(r.state, { kind: 'dock', station: body.station }); return { ok: true, state: e.state, node: e.node }; }
      case 'undock': return G.undock(s);
      case 'trade': return G.trade(s, String(body.good || ''), body.side, body.qty | 0, t, shockFn);
      case 'mine': return G.mine(s, Number(body.rock), t);
      case 'ship': return G.buyShip(s, String(body.ship || ''), {move:body.move,from:body.from,quote:body.quote,expected:body.expected});
      case 'upgrade': return G.upgrade(s, String(body.slot || ''), body.ship, body.level);
      case 'fit-weapon': return G.fitWeapon(s,body.ship,body.bank,body.level,body.activate===true);
      case 'accept': return G.accept(s, String(body.mission || ''), t);
      case 'abandon': return G.abandon(s, String(body.mission || ''));
      case 'complete': return G.complete(s, String(body.mission || ''), t);
      case 'kill': { const r = G.kill(s, body.faction, t); if (!r.ok) return r; let st = r.state;
        if (typeof body.tag === 'string' && body.tag.startsWith('fleet:')) { const f = RC.FLEETS.find(x => x.id === body.tag.slice(6)); if (f && f.system === s.system) world = RC.fleetLoss(W(), f.id, t / 1000); } if (typeof body.tag === 'string' && body.tag.startsWith('saga:')) st = { ...st, saga: SG.sagaKill(st.saga) }; return { ok: true, state: st }; }
      case 'raid-start': if (process.env.SPACE_RACES === '0') return { ok: false, reason: 'closed' }; return RC.raidStart(s, W(), String(body.convoy || ''), { x: Number(body.x), y: Number(body.y), z: Number(body.z), system: s.system }, t);
      case 'raid': { if (process.env.SPACE_RACES === '0') return { ok: false, reason: 'closed' }; const r = RC.raidFinish(s, W(), String(body.convoy || ''), body.mode, t); if (!r.ok) return r; world = r.world; touch(); return { ok: true, state: r.state, got: r.got, witnesses: r.witnesses, dest: r.dest }; }
      case 'join': return G.joinFaction(s, String(body.faction || ''), t);
      case 'leave': return G.leaveFaction(s);
      case 'talk': {   // talking to a station crew member: does the saga have a conversation for them?
        const npc = Object.entries(SG.CAST).find(([, c]) => c.crew && c.crew === body.npc)?.[0]; if (!npc) return { ok: true, state: s, node: null };
        if (s.system !== 'burn') return { ok: true, state: s, node: null };
        const id = SG.talkNode(s.saga, npc); if (!id) return { ok: true, state: s, node: null };
        return { ok: true, state: { ...s, saga: { ...s.saga, node: id } }, node: id };
      }
      case 'reach': {   // arrived at a saga marker in the CURRENT server-side system
        const p = { x: Number(body.x), y: Number(body.y), z: Number(body.z) }; if (![p.x, p.y, p.z].every(Number.isFinite)) return { ok: false, reason: 'bad_pos' };
        const e = sagaEvent(s, { kind: 'reach', system: s.system, ...p }); return { ok: true, state: e.state, node: e.node, spawn: e.spawn };
      }
      case 'choose': {
        const r = SG.choose(s.saga, String(body.node || ''), body.i | 0, s.credits); if (!r.ok) return r;
        const ap = applySaga(s, r); if (!ap.ok) return ap;
        return { ok: true, state: ap.state, node: r.next, dax: r.dax, events: r.events, got: ap.got };
      }
      case 'close': return { ok: true, state: { ...s, saga: { ...s.saga, node: null } } };   // walked away mid-conversation (safe: the objective is unchanged)
      default: return { ok: false, reason: 'bad_op' };
    }
  }

  async function handle(req, res, url, { json, body, who, ip }) {
    if (!url.pathname.startsWith('/api/space/gof')) return false;
    // Anonymous presentation snapshot; does not load a pilot, advance the war, or persist.
    if (url.pathname === '/api/space/gof/cinder') {
      if (req.method !== 'GET') { json(res, 405, { ok: false }); return true; }
      const t = now();
      json(res, 200, { ok: true, serverTime: t, scene: cinderSnapshot(t) });
      return true;
    }
    if (url.pathname === '/api/space/gof/races' && process.env.SPACE_RACES !== '0' && process.env.SPACE_GOF !== '0') {   // fleets/convoys/bases for one system (positions = f(server time))
      if (limited('ip:' + ip, LIMITS.ipPerMin)) { json(res, 429, { ok: false, error: 'slow_down' }); return true; }
      const sys = G.SYSTEMS[url.searchParams.get('system')] ? url.searchParams.get('system') : 'burn';
      json(res, 200, { ok: true, ...RC.systemView(W(), sys, now() / 1000) }); return true;
    }
    if (process.env.SPACE_GOF === '0') { json(res, 503, { ok: false, error: 'closed' }); return true; }
    const acct = (() => { try { return who()?.acct || null; } catch { return null; } })();
    const guest = req.headers['x-bc-guest'] || url.searchParams.get('guest');
    const key = playerKey({ acct, guest: typeof guest === 'string' ? guest : null, ip });
    if (limited('p:' + key, LIMITS.perMin) || limited('ip:' + ip, LIMITS.ipPerMin)) { json(res, 429, { ok: false, error: 'slow_down' }); return true; }
    let s = load(key);
    if (url.pathname === '/api/space/gof/war') { json(res, 200, { ok: true, war: warViewFor(key, s) }); return true; }
    if (req.method === 'GET') { json(res, 200, { ok: true, view: viewOf(s) }); return true; }
    if (req.method !== 'POST') { json(res, 405, { ok: false }); return true; }
    let b; try { b = await body(); } catch { json(res, 400, { ok: false, error: 'bad_body' }); return true; }
    b = b && typeof b === 'object' ? b : {};
    s = load(key);
    if (b.op === 'cinder-assist') {
      const t = now(), scene = cinderSnapshot(t);
      const last = cinderPilotAt.get(key);
      if (!scene?.sharedAssist || b.id !== scene.id || b.round !== scene.assistRound) {
        json(res, 409, { ok: false, reason: 'wave_unavailable' }); return true;
      }
      if ((!acct && (typeof guest !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(guest))) ||
          s.system !== 'burn' || s.docked || !Object.hasOwn(store.cap.b[CINDER_SECTOR].by, key) ||
          !Number.isFinite(last) || t - last > 6500) {
        json(res, 409, { ok: false, reason: 'join_battle' }); return true;
      }
      const beat = cinderSharedTarget(scene, t);
      if (beat < 0) { json(res, 409, { ok: false, reason: scene.assistBeat == null ? 'wave_unavailable' : 'already_queued' }); return true; }
      cinderWindow.assistBeat = beat;
      json(res, 200, { ok: true, serverTime: t, scene: cinderSnapshot(t) }); return true;
    }
    if(typeof b.op==='string'&&b.op.startsWith('outpost-')){const r=visitOp(key,load(key),b);json(res,r.ok?200:409,r);return true;}
    if (b.op === 'war-cap') { const r = capOp(key, s, b); json(res, r.ok ? 200 : 409, r); return true; }   // flagship battle sync (small reply, no full war view)
    if (typeof b.op === 'string' && b.op.startsWith('war-')) { const r = warOp(key, s, b); json(res, r.ok ? 200 : 409, { ...r, war: warViewFor(key, s) }); return true; }
    if (b.op === 'join' && warOn()) { const until = WR.switchBlocked(warRec(key), String(b.faction || ''), now()); if (until) { json(res, 409, { ok: false, reason: 'switch_cooldown', until, view: viewOf(s) }); return true; } }
    const before = s, r = op(s, b);
    if (r.ok) { try { r.war = warHook(key, before, r.state, b, r); } catch (e) { log.error?.('[space-gof] war hook', e.message); } if(['jump','dock','leave','join'].includes(b.op))visits.delete(key); s = r.state; save(key, s); }
    const { state, ...rest } = r;
    json(res, r.ok ? 200 : 409, { ...rest, view: viewOf(s) });
    return true;
  }
  // cosmetic tag + public name bits for space presence (server/space-mmo.js), by the same player key
  function tagOf({ acct, guest, ip }) { const s = store.players[playerKey({ acct, guest, ip })]?.s; return s ? G.tagFor(G.migrate(s)) : ''; }
  // Faction War PvP (server/space-war-pvp.js, over the space presence socket): faction by the same player key, PvP zone check, kill credit
  const warPvp = {
    on: warOn,
    faction: ident => { const s = store.players[playerKey(ident)]?.s; return s && G.FACTIONS[s.faction] ? s.faction : null; },
    key: ident => playerKey(ident),
    zone: (system, pos) => warOn() ? WR.pvpZone(WAR(), system, pos)?.id || null : null,
    kill(killerIdent, victimIdent, sectorId) {
      const k = playerKey(killerIdent), v = playerKey(victimIdent), kf = warPvp.faction(killerIdent), vf = warPvp.faction(victimIdent), t = now();
      if (!kf || !vf || kf === vf || k === v) return null;
      const rec = WR.rollDay(warRec(k), t), vk = v.slice(0, 40);
      if ((rec.vic[vk] || 0) > t - WR.WAR.pvpSameMs) return { credited: false, reason: 'same_victim' };
      if (rec.pk >= WR.WAR.pvpDay) return { credited: false, reason: 'daily_cap' };
      rec.pk++; rec.vic[vk] = t; const ks = Object.keys(rec.vic); if (ks.length > 8) delete rec.vic[ks[0]]; warSave(k, rec);
      const res = warAct(k, kf, 'pvp', sectorId, vf);
      return { credited: true, ...res };
    },
  };
  return { handle, tagOf, warPvp, op: (key, body) => { let s = load(key); const r = op(s, body); if (r.ok) save(key, r.state); return { ...r, view: viewOf(r.ok ? r.state : s) }; }, flush, playerKey };
}

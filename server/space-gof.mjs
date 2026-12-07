// Galaxy on Fire economy + KOTOR saga, server-authoritative (/api/space/gof). The client only renders; every credit,
// cargo unit, ship, mission, faction join and story choice is applied here with the pure rules in
// client/space/gof-core.mjs + saga-core.mjs (daily caps, cooldowns, rep gates). In-game credits only: nothing here
// touches XRP, payments or wagers. SPACE_GOF=0 closes it (503). Saves: DATA_DIR/space-gof.json (player keys hashed).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as G from '../client/space/gof-core.mjs';
import * as SG from '../client/space/saga-core.mjs';
import * as RC from '../client/space/races-core.mjs';

export const LIMITS = Object.freeze({ perMin: 90, ipPerMin: 240, players: 50000 });

export function createSpaceGof({ file = null, now = () => Date.now(), log = console, salt = 'space-gof' } = {}) {
  G.setRacesOn(process.env.SPACE_RACES !== '0');
  let store = { players: {} };
  if (file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j.players === 'object') store = j; } catch { /* first run */ } }
  // shared NPC world (races-core): fleet ships alive, border skirmishes, convoy raids, price shocks
  let world = RC.cleanWorld(store.world, now() / 1000);
  const W = () => { world = RC.stepWorld(world, now() / 1000); return world; };
  const shockFn = (st, g) => RC.shockAt(world, st, g, now());
  let dirty = false, timer = null;
  const flush = () => { timer = null; if (!dirty || !file) return; dirty = false; store.world = world; try { writeFileSync(file + '.tmp', JSON.stringify(store)); renameSync(file + '.tmp', file); } catch (e) { log.error?.('[space-gof] save failed', e.message); } };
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
      case 'ship': return G.buyShip(s, String(body.ship || ''));
      case 'upgrade': return G.upgrade(s, String(body.slot || ''));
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
    if (req.method === 'GET') { json(res, 200, { ok: true, view: viewOf(s) }); return true; }
    if (req.method !== 'POST') { json(res, 405, { ok: false }); return true; }
    let b; try { b = await body(); } catch { json(res, 400, { ok: false, error: 'bad_body' }); return true; }
    const r = op(s, b || {});
    if (r.ok) { s = r.state; save(key, s); }
    const { state, ...rest } = r;
    json(res, r.ok ? 200 : 409, { ...rest, view: viewOf(s) });
    return true;
  }
  // cosmetic tag + public name bits for space presence (server/space-mmo.js), by the same player key
  function tagOf({ acct, guest, ip }) { const s = store.players[playerKey({ acct, guest, ip })]?.s; return s ? G.tagFor(G.migrate(s)) : ''; }
  return { handle, tagOf, op: (key, body) => { let s = load(key); const r = op(s, body); if (r.ok) save(key, r.state); return { ...r, view: viewOf(r.ok ? r.state : s) }; }, flush, playerKey };
}

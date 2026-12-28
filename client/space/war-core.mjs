// Faction War v1 (pure; shared by the client and server/space-gof.mjs). Kill switches: client ?war=0, server SPACE_WAR=0.
// A territory map of 12 sectors across the three star systems. Every sector is held by one of the five powers (the
// joinable Burn League / Rust Corsairs / Ember Covenant and the two NPC races, the Vorr and the Lattice). Influence is a
// share table per sector (integers summing to 100). Player actions (kills, missions, convoy raids, PvP, ground battles)
// push their faction's share; every power's AI squads push on a slow closed-form schedule (one step per WAR.tickS of
// server time, computed lazily on the next request, bounded catch-up), and the Vorr and Lattice surge harder when they
// have lost ground ("push back"). Home sectors (the five home stations/bases) never flip and are PvP safe zones.
// War XP and ranks are per faction (Recruit -> Commander), with small in-game perks. In-game credits/XP only.
import { SYSTEMS, STATIONS, FACTIONS, hash32, dayKey } from './gof-core.mjs';
import { RACES } from './races-core.mjs';

const P = (x, y, z) => Object.freeze({ x, y, z });
export const POWERS = Object.freeze({
  league: Object.freeze({ id: 'league', name: FACTIONS.league.name, short: 'League', tag: 'LEAGUE', css: '#ffb35c', joinable: true }),
  corsairs: Object.freeze({ id: 'corsairs', name: FACTIONS.corsairs.name, short: 'Corsairs', tag: 'CORSAIR', css: '#ff6a5a', joinable: true }),
  covenant: Object.freeze({ id: 'covenant', name: FACTIONS.covenant.name, short: 'Covenant', tag: 'EMBER', css: '#c9f27a', joinable: true }),
  vorr: Object.freeze({ id: 'vorr', name: 'The Vorr', short: 'Vorr', tag: 'VORR', css: RACES.vorr.css, joinable: false }),
  lattice: Object.freeze({ id: 'lattice', name: 'The Lattice', short: 'Lattice', tag: 'LATTICE', css: RACES.lattice.css, joinable: false }),
});
export const POWER_IDS = Object.freeze(Object.keys(POWERS));
// faction tag (space presence label "CORSAIR · Specialist") -> power id
export const powerOfTag = tag => POWER_IDS.find(k => POWERS[k].tag === String(tag || '').split(' ')[0]) || null;

const S = (id, system, name, at, r, home, start) => Object.freeze({ id, system, name, at: P(...at), r, home, start: Object.freeze(start) });
export const SECTORS = Object.freeze([
  S('burn-home', 'burn', 'Burn Station approach', [-1150, 430, -950], 1300, 'league', { league: 100 }),
  S('burn-drift', 'burn', 'Iron Drift', [1300, 470, -1500], 1100, null, { league: 55, corsairs: 45 }),
  S('burn-belt', 'burn', 'Asteroid Belt', [2600, 700, -4600], 1700, null, { corsairs: 50, league: 30, covenant: 20 }),
  S('burn-moon', 'burn', 'Moon Reach', [4300, 2000, -8400], 2200, null, { lattice: 45, league: 35, corsairs: 20 }),
  S('ash-rig', 'ashfall', 'Ashfall Rig', [-900, 620, -2400], 1100, 'covenant', { covenant: 100 }),
  S('ash-field', 'ashfall', 'Ore Field', [1600, 520, -3100], 1300, null, { covenant: 52, lattice: 48 }),
  S('ash-spire', 'ashfall', 'Lattice Spire', [3600, 900, -6800], 1500, 'lattice', { lattice: 100 }),
  S('ash-gate', 'ashfall', 'Veil Gate border', [-2400, 800, -4600], 1800, null, { vorr: 40, lattice: 30, corsairs: 30 }),
  S('cri-redline', 'crimson', 'Redline Haven', [2600, 820, -4600], 1100, 'corsairs', { corsairs: 100 }),
  S('cri-hive', 'crimson', 'Vorr Hive', [-1200, 1400, -8600], 1600, 'vorr', { vorr: 100 }),
  S('cri-gate', 'crimson', 'Ashfall Gate border', [1900, 650, -300], 1800, null, { vorr: 55, lattice: 45 }),
  S('cri-shoals', 'crimson', 'Veil Shoals', [-1300, 950, -3300], 1600, null, { corsairs: 55, vorr: 45 }),
]);
export const SECTOR = Object.freeze(Object.fromEntries(SECTORS.map(s => [s.id, s])));
export const HOME_OF = Object.freeze(Object.fromEntries(SECTORS.filter(s => s.home).map(s => [s.home, s.id])));
// adjacency: every pair inside a system, plus the gate crossings between systems
const GATE_LINKS = [['burn-drift', 'ash-field'], ['burn-home', 'cri-gate'], ['ash-gate', 'cri-gate'], ['burn-belt', 'cri-shoals']];
export const NEAR = Object.freeze(Object.fromEntries(SECTORS.map(s => [s.id, Object.freeze([
  ...SECTORS.filter(o => o !== s && o.system === s.system).map(o => o.id),
  ...GATE_LINKS.filter(l => l.includes(s.id)).map(l => l[0] === s.id ? l[1] : l[0])])])));

export const WAR = Object.freeze({ tickS: 1800, maxCatchup: 96, flipMargin: 4, contested: 20, surgeEvery: 8, surge: 4, logMax: 12,
  switchMs: 24 * 3600e3, dayXp: 1200, dayInf: 150, pvpDay: 15, pvpSameMs: 10 * 60e3, wingMs: 15 * 60e3, wingKm: 1.6,
  battleDay: 6, battleMinS: 60, battleMaxS: 1800, practiceDay: 12, spaceDay: 10 });   // spaceDay: space Conquest battles (practice, renown only)
// Ground Conquest renown (class unlocks; in-game only, never currency): per battle from the server-clamped report
export const RENOWN = Object.freeze({ kill: 2, capture: 10, win: 25, loss: 5, perBattle: 120, day: 400, max: 1e6, killEveryS: 5, capEveryS: 20 });
// renown for one reported battle: kills/captures clamped by the battle's real length (server clock)
export function renownFor(secs, rep) {
  const k = Math.max(0, Math.min(Math.floor(secs / RENOWN.killEveryS), Math.round(+rep?.kills || 0))), c = Math.max(0, Math.min(Math.floor(secs / RENOWN.capEveryS) + 1, Math.round(+rep?.caps || 0)));
  return { kills: k, caps: c, rn: Math.min(RENOWN.perBattle, k * RENOWN.kill + c * RENOWN.capture + (rep?.won === true ? RENOWN.win : RENOWN.loss)) };
}
export const XP = Object.freeze({ kill: 8, mission: 25, raid: 20, pvp: 30, battle: 60, battleLoss: 20, capital: 80 });
export const INF = Object.freeze({ kill: 1, mission: 4, raid: 5, pvp: 3, battle: 12, battleLoss: 0, capital: 0 });   // capital: the flagship's fall flips the sector itself
export const RANKS = Object.freeze([[0, 'Recruit'], [150, 'Trooper'], [400, 'Sergeant'], [900, 'Squad Leader'], [1800, 'Lieutenant'], [3500, 'Commander']]);
// small perks: faction mission pay bonus, influence multiplier, extra ground-battle reinforcement tickets
const PERKS = [[0, 1, 0], [0, 1, 0], [.03, 1, 0], [.06, 1.1, 10], [.09, 1.2, 15], [.12, 1.25, 20]];
export function rankFor(xp = 0) {
  let i = 0; for (let k = 0; k < RANKS.length; k++) if (xp >= RANKS[k][0]) i = k;
  const [pay, inf, tickets] = PERKS[i], next = RANKS[i + 1] || null;
  return { i, name: RANKS[i][1], xp, next: next ? { at: next[0], name: next[1] } : null, perks: { pay, inf, tickets } };
}
export const perkText = r => [r.perks.pay ? `+${Math.round(r.perks.pay * 100)}% faction mission pay` : '', r.perks.inf > 1 ? `+${Math.round((r.perks.inf - 1) * 100)}% influence` : '', r.perks.tickets ? `+${r.perks.tickets} ground tickets` : ''].filter(Boolean).join(' · ') || 'No perks yet';

// AI squad leaders: one named wing leader per power. They fly to their power's current push target ("focus") and
// orbit it; same-faction pilots can fly with them for bonus influence/XP (server-checked: same sector, within WAR.wingKm).
export const LEADERS = Object.freeze([
  Object.freeze({ id: 'voss', power: 'league', name: 'Wing Leader Aria Voss', call: 'Voss', ship: 'talon' }),
  Object.freeze({ id: 'dane', power: 'corsairs', name: '"Red" Kasimir Dane', call: 'Red Dane', ship: 'cor-brute' }),
  Object.freeze({ id: 'rook', power: 'covenant', name: 'Ember-Sister Talya Rook', call: 'Rook', ship: 'warden' }),
  Object.freeze({ id: 'kthrax', power: 'vorr', name: "Swarm-Lord K'thrax", call: "K'thrax", ship: 'vorr-reaver' }),
  Object.freeze({ id: 'arbiter', power: 'lattice', name: 'Arbiter Node-7', call: 'Node-7', ship: 'lattice-sentinel' }),
]);

const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// the sector a point in a system belongs to (home sectors win ties), else null (open space outside the war map)
export function sectorAt(system, pos) {
  if (!pos || ![pos.x, pos.y, pos.z].every(Number.isFinite)) return null;
  let best = null, bd = Infinity;
  for (const s of SECTORS) { if (s.system !== system) continue; const d = d3(pos, s.at); if (d > s.r) continue; const k = d / s.r - (s.home ? 1 : 0); if (k < bd) { bd = k; best = s; } }
  return best;
}

// ---------- world state: { v, at (sec), epoch, c:{sector:{power:share}}, own:{sector:power}, focus:{power:sector}, log:[] }
export function newWar(tSec) {
  return { v: 1, epoch: Math.floor(tSec / WAR.tickS), c: Object.fromEntries(SECTORS.map(s => [s.id, { ...s.start }])), own: Object.fromEntries(SECTORS.map(s => [s.id, top(s.start)])),
    focus: Object.fromEntries(POWER_IDS.map(p => [p, HOME_OF[p]])), log: [] };
}
function top(c) { let b = null; for (const p of POWER_IDS) if ((c[p] || 0) > (c[b] || 0) || b === null && (c[p] || 0) > 0) b = p; return b; }
export function cleanWar(raw, tSec) {
  const w = newWar(tSec); if (!raw || typeof raw !== 'object' || raw.v !== 1) return w;
  for (const s of SECTORS) {
    if (s.home) continue; const c = raw.c?.[s.id]; if (!c || typeof c !== 'object') continue;
    const out = {}; let sum = 0; for (const p of POWER_IDS) { const v = Math.max(0, Math.min(100, Math.round(+c[p] || 0))); if (v) { out[p] = v; sum += v; } }
    if (sum !== 100) continue; w.c[s.id] = out; w.own[s.id] = POWERS[raw.own?.[s.id]] && out[raw.own[s.id]] ? raw.own[s.id] : top(out);
  }
  for (const p of POWER_IDS) if (SECTOR[raw.focus?.[p]]) w.focus[p] = raw.focus[p];
  const e = Math.floor(+raw.epoch); if (Number.isFinite(e) && e <= w.epoch && e > w.epoch - 10 * WAR.maxCatchup) w.epoch = e;
  if (Array.isArray(raw.log)) w.log = raw.log.filter(l => l && SECTOR[l.s] && POWERS[l.to]).slice(-WAR.logMax).map(l => ({ t: +l.t || 0, s: l.s, from: POWERS[l.from] ? l.from : null, to: l.to, why: String(l.why || '').slice(0, 24) }));
  return w;
}
const copyW = w => ({ ...w, c: Object.fromEntries(Object.entries(w.c).map(([k, v]) => [k, { ...v }])), own: { ...w.own }, focus: { ...w.focus }, log: w.log.slice() });
export const sharesOf = (w, id) => SECTORS.length && w.c[id] || {};
export function ranked(c) { return POWER_IDS.filter(p => c[p] > 0).sort((a, b) => c[b] - c[a] || POWER_IDS.indexOf(a) - POWER_IDS.indexOf(b)); }
export function contested(w, id) { const s = SECTOR[id]; if (!s || s.home) return false; const c = w.c[id], r = ranked(c); return r.length > 1 && (c[r[1]] >= WAR.contested || c[r[0]] < 60); }
export function challenger(w, id) { const own = w.own[id]; return ranked(w.c[id]).find(p => p !== own) || null; }
// PvP is allowed only inside a contested (non-home) sector
export function pvpZone(w, system, pos) { const s = sectorAt(system, pos); return s && contested(w, s.id) ? s : null; }

// move `amt` share points in sector `id` to `power`, taken from `from` first (if given) then from the largest others
export function push(w0, id, power, amt, why = '', tSec = 0) {
  const s = SECTOR[id]; amt = Math.max(0, Math.min(40, Math.round(amt))); if (!s || s.home || !POWERS[power] || !amt) return { w: w0, flip: null, moved: 0 };
  const w = copyW(w0), c = w.c[id], fromP = POWERS[why?.from] ? why.from : null; let moved = 0;
  const take = p => { if (p === power || !(c[p] > 0)) return false; c[p]--; if (!c[p]) delete c[p]; c[power] = (c[power] || 0) + 1; moved++; return true; };
  while (moved < amt) { if (fromP && take(fromP)) continue; const r = ranked(c).filter(p => p !== power); if (!r.length) break; take(r[0]); }
  const own = w.own[id], lead = ranked(c)[0]; let flip = null;
  if (lead !== own && (c[lead] || 0) >= (c[own] || 0) + WAR.flipMargin) { w.own[id] = lead; flip = { t: Math.round(tSec), s: id, from: own, to: lead, why: String(why?.why || why || '').slice(0, 24) }; w.log.push(flip); if (w.log.length > WAR.logMax) w.log.splice(0, w.log.length - WAR.logMax); }
  return { w, flip, moved };
}
const owned = (w, p) => SECTORS.filter(s => w.own[s.id] === p).length;
const START_OWNED = Object.freeze(Object.fromEntries(POWER_IDS.map(p => [p, SECTORS.filter(s => top(s.start) === p).length])));
// one AI step for epoch e: every power pushes its best target (deterministic from the epoch + current map)
export function aiStep(w0, e) {
  let w = w0;
  for (const p of POWER_IDS) {
    let best = null, bs = -Infinity;
    for (const s of SECTORS) {
      if (s.home) continue; const mine = w.c[s.id][p] || 0, nearOwn = NEAR[s.id].filter(n => w.own[n] === p).length;
      if (!nearOwn && w.own[s.id] !== p) continue;
      const score = hash32(`${e}:${p}:${s.id}`) % 100 + nearOwn * 12 + (w.own[s.id] === p ? (contested(w, s.id) ? 25 : -40) : 20);
      if (score > bs) { bs = score; best = s.id; }
    }
    if (!best) continue;
    // rubber band: powers that lost ground push harder, over-extended ones thin out (no AI snowball)
    const race = !POWERS[p].joinable, n = owned(w, p), lost = Math.max(0, START_OWNED[p] - n), over = Math.max(0, n - START_OWNED[p]);
    const amt = Math.max(1, 2 + (race ? 1 : 0) + Math.min(3, lost) * 2 - over * 2) + (race && over < 2 && e % WAR.surgeEvery === 0 ? WAR.surge : 0);
    w = push(w, best, p, amt, { why: race ? (e % WAR.surgeEvery === 0 ? 'surge' : 'push') : 'squads', from: w.own[best] === p ? challenger(w, best) : w.own[best] }, e * WAR.tickS).w;
    w.focus = { ...w.focus, [p]: best };
  }
  // garrisons mop up: each held sector's owner absorbs one point from the weakest other power (stray shares fade)
  for (const s of SECTORS) { if (s.home) continue; const r = ranked(w.c[s.id]); if (r.length > 1) w = push(w, s.id, w.own[s.id], 1, { why: 'hold', from: r[r.length - 1] }, e * WAR.tickS).w; }
  return w;
}
// lazy catch-up to server time; at most WAR.maxCatchup steps (a long-idle server skips ahead instead of looping)
export function stepWar(w0, tSec) {
  const target = Math.floor(tSec / WAR.tickS); if (target <= w0.epoch) return w0;
  let w = w0, e = Math.max(w0.epoch, target - WAR.maxCatchup);
  while (e < target) { e++; w = aiStep(w, e); }
  return { ...w, epoch: target };
}
// where a squad leader flies now: orbiting their power's focus sector
export function leaderAt(w, L, tSec) {
  const sid = w.focus[L.power] || HOME_OF[L.power], s = SECTOR[sid], a = tSec * .012 + (hash32(L.id) % 628) / 100, r = s.r * .42;
  return { id: L.id, power: L.power, sector: sid, system: s.system, x: s.at.x + Math.cos(a) * r, y: s.at.y + Math.sin(a * .7) * 80, z: s.at.z + Math.sin(a) * r, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) };
}
// compact public view (one per tick; ~1.5 KB)
export function warView(w, tSec) {
  return { epoch: w.epoch, next: (w.epoch + 1) * WAR.tickS - tSec, sectors: SECTORS.map(s => ({ id: s.id, own: w.own[s.id], c: w.c[s.id], hot: contested(w, s.id), home: s.home || null })),
    focus: w.focus, log: w.log.slice(-8), leaders: LEADERS.map(L => { const p = leaderAt(w, L, tSec); return { id: L.id, sector: p.sector, system: p.system }; }) };
}

// ---------- per-player war record (server): { xp:{power:n}, d (day), dx, di, pk, sw:{f,at}, wing:{id,until}, vic:{key:ms}, bt, bd }
export function cleanPlayer(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
  const xp = {}; for (const p of POWER_IDS) if (POWERS[p].joinable && r.xp?.[p] > 0) xp[p] = int(r.xp[p], 0, 1e7);
  const vic = {}; for (const [k, v] of Object.entries(r.vic || {}).slice(-8)) if (/^[a-z0-9]{1,40}$/i.test(k)) vic[k] = int(v, 0, 9e15);
  return { xp, d: int(r.d, 0, 1e7), dx: int(r.dx, 0, 1e6), di: int(r.di, 0, 1e6), pk: int(r.pk, 0, 1e4), bd: int(r.bd, 0, 1e4), pd: int(r.pd, 0, 1e4), sc: int(r.sc, 0, 1e4), rn: int(r.rn, 0, RENOWN.max), rd: int(r.rd, 0, 1e5),
    sw: r.sw && POWERS[r.sw.f]?.joinable ? { f: r.sw.f, at: int(r.sw.at, 0, 9e15) } : null,
    wing: r.wing && LEADERS.some(L => L.id === r.wing.id) ? { id: r.wing.id, until: int(r.wing.until, 0, 9e15) } : null,
    bt: r.bt && typeof r.bt.id === 'string' && SECTOR[r.bt.s] ? { id: r.bt.id.slice(0, 24), s: r.bt.s, me: r.bt.me, foe: r.bt.foe, at: int(r.bt.at, 0, 9e15), ...(r.bt.p ? { p: 1 } : {}), ...(r.bt.p && r.bt.sp === 1 ? { sp: 1 } : {}), ...(r.bt.site === 1 && !r.bt.p ? {site:1} : {}) } : null, vic };
}
export function rollDay(rec, ms) { const d = dayKey(ms); if (rec.d !== d) { rec.d = d; rec.dx = 0; rec.di = 0; rec.pk = 0; rec.bd = 0; rec.pd = 0; rec.sc = 0; rec.rd = 0; } return rec; }
export function wingOn(rec, faction, ms) { const L = rec.wing && LEADERS.find(x => x.id === rec.wing.id); return !!(L && L.power === faction && rec.wing.until > ms); }
// grant war XP + influence for one action, inside the daily caps; returns { rec, xp, inf }
export function award(rec0, faction, kind, ms) {
  const rec = rollDay(cleanPlayer(rec0), ms); if (!POWERS[faction]?.joinable || !(kind in XP)) return { rec, xp: 0, inf: 0 };
  const rk = rankFor(rec.xp[faction] || 0), wing = wingOn(rec, faction, ms) ? 1.5 : 1;
  const xp = Math.max(0, Math.min(WAR.dayXp - rec.dx, Math.round(XP[kind] * wing)));
  const inf = Math.max(0, Math.min(WAR.dayInf - rec.di, Math.round(INF[kind] * rk.perks.inf * wing)));
  rec.xp[faction] = (rec.xp[faction] || 0) + xp; rec.dx += xp; rec.di += inf;
  return { rec, xp, inf };
}
// one faction switch per WAR.switchMs: joining a DIFFERENT faction than the last one joined waits out the cooldown
export function switchBlocked(rec, f, ms) { const sw = rec?.sw; return sw && sw.f !== f && ms - sw.at < WAR.switchMs ? sw.at + WAR.switchMs : 0; }
export function playerView(rec0, faction, ms) {
  const rec = rollDay(cleanPlayer(rec0), ms), rk = rankFor(rec.xp[faction] || 0);
  return { faction: faction || null, xp: rec.xp, rank: faction ? { ...rk, perkText: perkText(rk) } : null, today: { xp: rec.dx, inf: rec.di, pvp: rec.pk, battles: rec.bd, practice: rec.pd, space: rec.sc, renown: rec.rd }, renown: rec.rn,
    switchAt: rec.sw ? rec.sw.at + WAR.switchMs : 0, last: rec.sw?.f || null, wing: rec.wing && rec.wing.until > ms ? rec.wing : null, battle: rec.bt };
}
// home-station sector for a joinable faction (used for PvP knock-outs and conquest returns)
export const homeOf = f => SECTOR[HOME_OF[f]] || null;
export const stationSystem = id => STATIONS[id]?.system || null;
export const SYSTEM_IDS = Object.freeze(Object.keys(SYSTEMS));

// NPC races + fleets + convoys v1 (pure; shared by the client and server/space-gof.mjs).
// Two non-joinable races (the Vorr aliens, the Lattice machines), each with a home base, patrol fleets on closed-form
// routes, a raiding fleet at the Ashfall–Crimson border, and freighter convoys for every faction and race on trade routes
// between stations/bases (across gates). The SERVER owns fleet strength (ships alive), border skirmish results, convoy
// raids, price shocks and rep; positions are a pure function of server time so every client agrees without streaming.
import { SYSTEMS, STATIONS, GOODS, hash32, bumpRep, grant, cargoFree, dayKey } from './gof-core.mjs';

const P = (x, y, z) => Object.freeze({ x, y, z });
export const RACES = Object.freeze({
  vorr: Object.freeze({ id: 'vorr', name: 'the Vorr', short: 'Vorr', tag: 'VORR', color: 0x8dff5a, css: '#8dff5a', joinable: false, startRep: -15,
    blurb: 'Insectile hive-aliens. Territorial, they burn anything near the Hive and raid Lattice drones at the border.',
    home: Object.freeze({ id: 'vorr-hive', name: 'Vorr Hive', system: 'crimson', pos: P(-1200, 1400, -8600), model: 'vorr-hive' }) }),
  lattice: Object.freeze({ id: 'lattice', name: 'the Lattice', short: 'Lattice', tag: 'LATTICE', color: 0x5ad1ff, css: '#5ad1ff', joinable: false, startRep: 0,
    blurb: 'A machine consensus mining the Ashfall Belt. Neutral until provoked; at war with the Vorr.',
    home: Object.freeze({ id: 'lattice-spire', name: 'Lattice Spire', system: 'ashfall', pos: P(3600, 900, -6800), model: 'lattice-capital' }) }),
});
// who hates whom (rep: hurting X raises X's rivals a little)
export const RIVALS = Object.freeze({ league: ['corsairs', 'vorr'], covenant: ['lattice'], corsairs: ['league', 'vorr'], vorr: ['lattice', 'league', 'corsairs'], lattice: ['vorr', 'covenant'] });
export const HOSTILE_REP = -10, HOSTILE_MS = 10 * 60e3;

// ---- patrol fleets (ships = registry model ids, see race-models.mjs)
const F = (id, race, system, route, ships, speed = 70) => Object.freeze({ id, race, system, route: Object.freeze(route.map(p => P(...p))), ships: Object.freeze(ships), max: ships.length, speed, kind: 'patrol' });
export const FLEETS = Object.freeze([
  F('vorr-guard', 'vorr', 'crimson', [[-1200, 1300, -7600], [-300, 1100, -8200], [-1200, 1500, -9500], [-2100, 1200, -8400]], ['vorr-stinger', 'vorr-stinger', 'vorr-stinger', 'vorr-reaver']),
  F('vorr-hunt', 'vorr', 'crimson', [[-1300, 950, -3300], [200, 800, -1500], [1500, 700, -500], [-400, 900, -2600]], ['vorr-stinger', 'vorr-stinger', 'vorr-reaver'], 85),
  F('vorr-raid', 'vorr', 'ashfall', [[-2600, 800, -5000], [-1500, 700, -4300], [-2200, 900, -3600]], ['vorr-stinger', 'vorr-stinger', 'vorr-reaver'], 80),
  F('lattice-guard', 'lattice', 'ashfall', [[3600, 900, -5800], [4400, 1000, -6800], [3600, 900, -7800], [2800, 800, -6800]], ['lattice-drone', 'lattice-drone', 'lattice-drone', 'lattice-sentinel']),
  F('lattice-mine', 'lattice', 'ashfall', [[2200, 600, -3400], [1100, 500, -2700], [1900, 450, -2500]], ['lattice-drone', 'lattice-drone', 'lattice-sentinel'], 60),
  F('lattice-raid', 'lattice', 'crimson', [[2000, 650, 100], [1300, 700, -800], [2300, 600, -900]], ['lattice-drone', 'lattice-drone', 'lattice-sentinel'], 75),
]);
// border zones: fleets of opposing sides within RANGE of the centre fight (tracers client-side, skirmish losses server-side)
export const BORDERS = Object.freeze([
  Object.freeze({ id: 'ashfall-gate', system: 'ashfall', at: P(-2400, 800, -4600), r: 1800, sides: Object.freeze(['vorr', 'lattice', 'corsairs']) }),
  Object.freeze({ id: 'crimson-gate', system: 'crimson', at: P(1900, 650, -300), r: 1800, sides: Object.freeze(['vorr', 'lattice']) }),
  Object.freeze({ id: 'crimson-pirates', system: 'crimson', at: P(-1300, 950, -3300), r: 1600, sides: Object.freeze(['vorr', 'corsairs']) }),
]);
export const SKIRMISH_S = 600, REGEN_S = 300;

// ---- convoys: a freighter + escorts on a looped multi-leg trade route (legs may cross gates)
const place = (sys, ref) => typeof ref === 'string' ? (STATIONS[ref]?.pos || RACES[ref]?.home?.pos || SYSTEMS[sys].gates[ref.replace('gate:', '')]) : ref;
const C = (id, owner, freighter, cargo, stops, escorts, name) => Object.freeze({ id, owner, freighter, name, cargo: Object.freeze(cargo), stops: Object.freeze(stops.map(s => Object.freeze(s))), escorts: Object.freeze(escorts), speed: 95, dwell: 45, kind: 'convoy' });
export const CONVOYS = Object.freeze([
  // [system, from, to]: from/to = station id | race id | 'gate:<system>'; a 'gate:' end jumps to the next leg
  C('cv-league', 'league', 'frt-star', ['meds', 'circuits'], [['burn', 'burn-station', 'gate:ashfall'], ['ashfall', 'gate:burn', 'ashfall-rig'], ['ashfall', 'ashfall-rig', 'gate:burn'], ['burn', 'gate:ashfall', 'burn-station']], ['lea-escort', 'lea-escort'], 'League medical run'),
  C('cv-covenant', 'covenant', 'frt-bulk', ['ore', 'alloys'], [['ashfall', 'ashfall-rig', 'gate:crimson'], ['crimson', 'gate:ashfall', 'redline'], ['crimson', 'redline', 'gate:ashfall'], ['ashfall', 'gate:crimson', 'ashfall-rig']], ['cov-escort', 'cov-escort'], 'Covenant ore train'),
  C('cv-covenant2', 'covenant', 'frt-felipe', ['alloys', 'fuel'], [['ashfall', 'ashfall-rig', 'gate:burn'], ['burn', 'gate:ashfall', 'burn-station'], ['burn', 'burn-station', 'gate:ashfall'], ['ashfall', 'gate:burn', 'ashfall-rig']], ['cov-escort'], 'Covenant alloy barge'),
  C('cv-corsairs', 'corsairs', 'frt-old', ['relics', 'fuel'], [['crimson', 'redline', 'gate:burn'], ['burn', 'gate:crimson', 'burn-station'], ['burn', 'burn-station', 'gate:crimson'], ['crimson', 'gate:burn', 'redline']], ['cor-brute', 'cor-skiff'], 'Corsair smuggler run'),
  C('cv-vorr', 'vorr', 'frt-flatbed', ['relics'], [['crimson', 'vorr', 'gate:ashfall'], ['crimson', 'gate:ashfall', 'vorr']], ['vorr-stinger', 'vorr-reaver'], 'Vorr relic hauler'),
  C('cv-lattice', 'lattice', 'frt-rigger', ['alloys', 'circuits'], [['ashfall', 'lattice', P(1600, 520, -3100)], ['ashfall', P(1600, 520, -3100), 'lattice']], ['lattice-drone', 'lattice-sentinel'], 'Lattice ore rigger'),
]);
export const RAID = Object.freeze({ perDay: 4, lootRep: -8, destroyRep: -15, witnessRep: -6, rivalRep: 4, lootUnits: 4, destroyUnits: 8, minFightMs: 12000, priceShock: .18, shockMs: 3600e3, nearM: 2200 });

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function routeHeading(a, b) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  return { yaw: Math.atan2(x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
}
function loopAt(route, speed, t, phase = 0) {
  const seg = route.map((p, i) => dist(p, route[(i + 1) % route.length])), total = seg.reduce((a, b) => a + b, 0);
  let s = ((t * speed + phase * total) % total + total) % total;
  for (let i = 0; i < route.length; i++) { if (s <= seg[i]) { const a = route[i], b = route[(i + 1) % route.length], k = s / seg[i]; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, ...routeHeading(a, b) }; } s -= seg[i]; }
  return { ...route[0], yaw: 0, pitch: 0 };
}
export function fleetAt(f, tSec) { return { ...loopAt(f.route, f.speed, tSec, (hash32(f.id) % 1000) / 1000), system: f.system }; }
export function convoyLegs(cv) { return cv.stops.map(([sys, from, to]) => { const a = place(sys, from), b = place(sys, to); return { sys, a, b, len: dist(a, b), to }; }); }
export function convoyCycle(cv) { return convoyLegs(cv).reduce((s, l) => s + l.len / cv.speed + (String(l.to).startsWith('gate:') ? 0 : cv.dwell), 0); }
// where the convoy is: { system, x,y,z, yaw, leg, cycle, docked }
export function convoyAt(cv, tSec) {
  const legs = convoyLegs(cv), T = convoyCycle(cv), off = (hash32(cv.id) % 997) / 997 * T, tt = tSec + off, cycle = Math.floor(tt / T);
  let s = ((tt % T) + T) % T;
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i], run = L.len / cv.speed, stay = String(L.to).startsWith('gate:') ? 0 : cv.dwell;
    if (s <= run) { const k = s / run; return { system: L.sys, x: L.a.x + (L.b.x - L.a.x) * k, y: L.a.y + (L.b.y - L.a.y) * k, z: L.a.z + (L.b.z - L.a.z) * k, ...routeHeading(L.a, L.b), leg: i, cycle, docked: false }; }
    s -= run; if (s <= stay) return { system: L.sys, ...L.b, yaw: 0, leg: i, cycle, pitch: 0, docked: true }; s -= stay;
  }
  return { system: legs[0].sys, ...legs[0].a, yaw: 0, leg: 0, cycle, pitch: 0, docked: true };
}
// the station a convoy is delivering to on its current leg (prices there move when it is raided)
export function convoyDest(cv, leg) { for (let i = 0; i < cv.stops.length; i++) { const to = cv.stops[(leg + i) % cv.stops.length][2]; if (typeof to === 'string' && STATIONS[to]) return to; } return null; }

// ---- server world state: fleet ships alive, convoy raids, price shocks. Lazy, closed-form catch-up.
export function newWorld(tSec) { return { v: 1, at: tSec, alive: Object.fromEntries(FLEETS.map(f => [f.id, f.max])), regenAt: Object.fromEntries(FLEETS.map(f => [f.id, tSec])), epoch: Math.floor(tSec / SKIRMISH_S), raided: {}, shocks: [], log: [] }; }
export function cleanWorld(raw, tSec) {
  const w = newWorld(tSec); if (!raw || typeof raw !== 'object') return w;
  for (const f of FLEETS) { const n = raw.alive?.[f.id]; if (Number.isSafeInteger(n)) w.alive[f.id] = Math.max(0, Math.min(f.max, n)); const r = raw.regenAt?.[f.id]; if (Number.isFinite(r)) w.regenAt[f.id] = Math.min(tSec, r); }
  if (Number.isSafeInteger(raw.epoch)) w.epoch = Math.min(raw.epoch, Math.floor(tSec / SKIRMISH_S));
  for (const [k, v] of Object.entries(raw.raided || {})) if (/^cv-[a-z0-9]+:\d+$/.test(k) && Number.isFinite(v)) w.raided[k] = v;
  w.shocks = (Array.isArray(raw.shocks) ? raw.shocks : []).filter(s => s && STATIONS[s.station] && s.until > tSec * 1000).slice(-20);
  w.log = (Array.isArray(raw.log) ? raw.log : []).slice(-12);
  return w;
}
// advance regen + border skirmishes to tSec (at most 12 epochs of catch-up)
export function stepWorld(w0, tSec) {
  const w = { ...w0, alive: { ...w0.alive }, regenAt: { ...w0.regenAt }, log: [...w0.log] };
  for (const f of FLEETS) { const n = Math.floor((tSec - w.regenAt[f.id]) / REGEN_S); if (n > 0) { w.alive[f.id] = Math.min(f.max, w.alive[f.id] + n); w.regenAt[f.id] += n * REGEN_S; } if (w.alive[f.id] >= f.max) w.regenAt[f.id] = tSec; }
  const now = Math.floor(tSec / SKIRMISH_S);
  for (let e = Math.max(w.epoch + 1, now - 11); e <= now; e++) {
    for (const b of BORDERS) {
      const t = e * SKIRMISH_S, near = FLEETS.filter(f => f.system === b.system && b.sides.includes(f.race) && w.alive[f.id] > 0 && dist(fleetAt(f, t), b.at) < b.r * 1.6);
      if (near.length < 1) continue;
      const races = [...new Set(near.map(f => f.race))];
      if (races.length < 2 && !(b.sides.includes('corsairs'))) continue;
      const h = hash32(b.id + ':' + e); if (races.length < 2 && h % 2) continue;   // vs pirates only: half the epochs nobody loses a ship
      const loser = near[(h >>> 1) % near.length]; if (w.alive[loser.id] <= 1) continue;   // skirmishes thin fleets, never wipe them (players can)
      w.alive[loser.id] = Math.max(0, w.alive[loser.id] - 1); if (w.regenAt[loser.id] > t) w.regenAt[loser.id] = t;
      w.log.push({ e, border: b.id, lost: loser.id }); if (w.log.length > 12) w.log.shift();
    }
  }
  w.epoch = now; w.at = tSec;
  return w;
}
export const raidKey = (cvId, cycle) => cvId + ':' + cycle;
export function shockAt(w, stationId, good, nowMs) { let k = 1; for (const s of w?.shocks || []) if (s.station === stationId && s.goods.includes(good) && s.until > nowMs) k += s.k; return Math.min(1.5, k); }
// witnesses: fleets of the owner's race (or League/Covenant convoys' own stations' faction patrols, none yet) near the raid
export function witnesses(cv, pos, tSec) { return FLEETS.filter(f => f.race === cv.owner && f.system === pos.system && dist(fleetAt(f, tSec), pos) < RAID.nearM).map(f => f.id); }
export function isHostile(state, faction, nowMs) {
  const rep = Number(state?.rep?.[faction]) || 0; return rep <= HOSTILE_REP || (state?.hostile?.[faction] || 0) > nowMs;
}
// public snapshot for one system (client renders it; positions it computes itself from server time)
export function systemView(w, system, tSec) {
  return { system, serverTime: tSec, fleets: FLEETS.filter(f => f.system === system).map(f => ({ id: f.id, race: f.race, alive: w.alive[f.id], max: f.max })),
    convoys: CONVOYS.map(cv => { const at = convoyAt(cv, tSec); return { id: cv.id, owner: cv.owner, system: at.system, raided: !!w.raided[raidKey(cv.id, at.cycle)], cycle: at.cycle }; }).filter(c => c.system === system),
    bases: Object.values(RACES).filter(r => r.home.system === system).map(r => ({ race: r.id, ...r.home })), log: w.log.slice(-5), shocks: w.shocks.filter(s => STATIONS[s.station]?.system === system) };
}

// ---- player actions against fleets/convoys (pure; the server applies them to its saved state + world)
const fail = reason => ({ ok: false, reason });
const cvById = id => CONVOYS.find(c => c.id === id);
const day = (s, now) => { const k = dayKey(now); return s.day?.key === k ? { ...s.day } : { key: k, earned: 0, missions: 0, ore: 0, kills: 0, raids: 0 }; };
// starting a raid (opening fire on a convoy): must be in its system and near it; marks you hostile with the owner at once
export function raidStart(state, world, cvId, pos, nowMs) {
  const cv = cvById(cvId); if (!cv) return fail('unknown');
  const t = nowMs / 1000, at = convoyAt(cv, t), key = raidKey(cv.id, at.cycle);
  if (state.system !== at.system) return fail('wrong_system');
  if (![pos?.x, pos?.y, pos?.z].every(Number.isFinite) || dist(pos, at) > RAID.nearM) return fail('too_far');
  if (world.raided[key]) return fail('already_raided');
  if (day(state, nowMs).raids >= RAID.perDay) return fail('daily_cap');
  const s = { ...state, hostile: { ...(state.hostile || {}), [cv.owner]: nowMs + HOSTILE_MS }, raid: { cv: cv.id, cycle: at.cycle, at: nowMs } };
  return { ok: true, state: s, escorts: cv.escorts, freighter: cv.freighter, at };
}
// finishing it: mode 'loot' (escorts down, cargo taken) or 'destroy' (freighter destroyed: more cargo, bigger rep hit)
export function raidFinish(state, world, cvId, mode, nowMs) {
  const cv = cvById(cvId); if (!cv) return fail('unknown');
  if (mode !== 'loot' && mode !== 'destroy') return fail('bad_mode');
  const t = nowMs / 1000, at = convoyAt(cv, t), key = raidKey(cv.id, at.cycle);
  if (!state.raid || state.raid.cv !== cv.id || state.raid.cycle !== at.cycle) return fail('no_raid');
  if (nowMs - state.raid.at < RAID.minFightMs) return fail('too_soon');
  if (world.raided[key]) return fail('already_raided');
  let s = { ...state, cargo: { ...state.cargo }, basis: { ...state.basis }, rep: { ...state.rep }, day: day(state, nowMs), raid: null };
  const wit = witnesses(cv, { ...at, system: at.system }, t);
  bumpRep(s, cv.owner, (mode === 'destroy' ? RAID.destroyRep : RAID.lootRep) + (wit.length ? RAID.witnessRep : 0));
  for (const r of RIVALS[cv.owner] || []) bumpRep(s, r, RAID.rivalRep);
  s.hostile = { ...(s.hostile || {}), [cv.owner]: nowMs + HOSTILE_MS * (mode === 'destroy' || wit.length ? 2 : 1) };
  s.day.raids++;
  // cargo drop into the hold (what fits); it sells like any other cargo (profit counts toward the daily earn cap)
  let units = mode === 'destroy' ? RAID.destroyUnits : RAID.lootUnits; const got = {};
  for (const g of cv.cargo) { const room = Math.floor(cargoFree(s) / GOODS[g].vol), n = Math.min(room, Math.ceil(units / cv.cargo.length)); if (n > 0) { s.cargo[g] = (s.cargo[g] || 0) + n; got[g] = n; } }
  for (const m of s.missions || []) if (m.type === 'raid' && m.target === cv.owner && m.progress < m.units) m.progress = m.units;
  const dest = convoyDest(cv, at.leg);
  const w = { ...world, raided: { ...world.raided, [key]: nowMs }, shocks: [...world.shocks], log: [...world.log, { e: Math.floor(t / SKIRMISH_S), raid: cv.id, mode }].slice(-12) };
  if (dest) w.shocks.push({ station: dest, goods: [...cv.cargo], k: RAID.priceShock, until: nowMs + RAID.shockMs });
  return { ok: true, state: s, world: w, got, witnesses: wit, dest };
}
// a fleet ship destroyed by a player (tag 'fleet:<id>'): one fewer alive until it regenerates
export function fleetLoss(world, fleetId, tSec) {
  const f = FLEETS.find(x => x.id === fleetId); if (!f || world.alive[f.id] <= 0) return world;
  const w = { ...world, alive: { ...world.alive, [f.id]: world.alive[f.id] - 1 }, regenAt: { ...world.regenAt } }; if (w.alive[f.id] === f.max - 1) w.regenAt[f.id] = tSec; return w;
}

// Galaxy on Fire v1 rules (pure, no three.js/DOM; shared by the client and server/space-gof.mjs).
// Three linked star systems with jump gates, a drifting commodity market at Burn Station + two outposts, a cargo hold,
// asteroid mining, a hangar of 4 hulls with weapon/shield/engine/cargo slots, a mission board and League/Corsair
// reputation. The SERVER owns this state (credits, cargo, ships, missions); the client only renders and asks.
// Credits here are in-game only: no XRP, no wagers, no real money anywhere in this module.

export const GOF_VERSION = 1;
export const DAY_OFFSET = 7 * 3600;                   // Phoenix day (UTC-7, no DST) for daily caps
export const CAPS = Object.freeze({ earnedPerDay: 8000, missionsPerDay: 10, orePerDay: 150, killsPerDay: 80, activeMissions: 3,
  mineGapMs: 2500, killGapMs: 1200, jumpGapMs: 4000, courierMinMs: 30000, credits: 9_999_999 });

// ---------- systems + gates (zone-local metres, same frame as space-roam-core; content kept clear of the Burn-system bodies)
const P = (x, y, z) => Object.freeze({ x, y, z });
export const SYSTEMS = Object.freeze({
  burn: Object.freeze({ id: 'burn', name: 'Burn system', short: 'Burn', tint: 0xffffff, danger: 1, blurb: 'Home. Burn Station, the ISS, Earth and BURN City below.',
    map: P(0, 0, 0), gates: Object.freeze({ ashfall: P(2300, 420, 400), crimson: P(-2600, 620, -300) }), stations: Object.freeze(['burn-station']) }),
  ashfall: Object.freeze({ id: 'ashfall', name: 'Ashfall Belt', short: 'Ashfall', tint: 0xffc89a, danger: 1, blurb: 'Frontier mining belt. Ore is cheap at the Rig; miners pay well for food and medicine.',
    map: P(1, 0, -.6), gates: Object.freeze({ burn: P(0, 420, 900), crimson: P(-3200, 760, -5600) }), stations: Object.freeze(['ashfall-rig']),
    field: Object.freeze({ x: 1600, y: 520, z: -3100, r: 900, rocks: 36 }) }),
  crimson: Object.freeze({ id: 'crimson', name: 'Crimson Veil', short: 'Crimson', tint: 0xff8a9a, danger: 3, blurb: 'Pirate nebula. Redline Haven trades anything, no questions. Corsair patrols hunt here.',
    map: P(-1, 0, -.6), gates: Object.freeze({ burn: P(0, 420, 900), ashfall: P(2600, 600, 300) }), stations: Object.freeze(['redline']),
    pirates: Object.freeze({ zone: 'veil', at: P(-1600, 900, -3400) }) }),
});
export const LINKS = Object.freeze([['burn', 'ashfall'], ['ashfall', 'crimson'], ['crimson', 'burn']]);
export const linked = (a, b) => LINKS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
export const GATE_PROMPT = 260;
// where a jump from `from` lands in `to`: 260 m out of the arrival gate, nose away from it
export function arrivalPoint(from, to) {
  const g = SYSTEMS[to]?.gates?.[from]; if (!g) return null;
  const l = Math.hypot(g.x, g.z) || 1, ox = -g.x / l, oz = -g.z / l;   // step toward the system centre
  const p = { x: g.x + ox * 260, y: g.y + 20, z: g.z + oz * 260 };
  return { ...p, yaw: Math.atan2(ox, -oz) };
}

// ---------- stations (Burn Station is the walkable hub; the outposts are docked through their terminal)
export const STATIONS = Object.freeze({
  'burn-station': Object.freeze({ id: 'burn-station', name: 'Burn Station', system: 'burn', faction: 'league', pos: P(-1150, 430, -950), radius: 175,
    sells: Object.freeze(['rations', 'water', 'meds', 'circuits', 'fuel']), shipyard: true,
    mod: Object.freeze({ rations: 90, water: 95, fuel: 108, alloys: 118, meds: 86, circuits: 90, ore: 124, relics: 110 }) }),
  'ashfall-rig': Object.freeze({ id: 'ashfall-rig', name: 'Ashfall Rig', system: 'ashfall', faction: 'covenant', pos: P(-900, 620, -2400), radius: 70,
    sells: Object.freeze(['water', 'fuel', 'alloys', 'ore']), shipyard: false,
    mod: Object.freeze({ rations: 132, water: 74, fuel: 84, alloys: 78, meds: 138, circuits: 122, ore: 82, relics: 116 }) }),
  redline: Object.freeze({ id: 'redline', name: 'Redline Haven', system: 'crimson', faction: 'corsairs', pos: P(2600, 820, -4600), radius: 80,
    sells: Object.freeze(['relics', 'fuel', 'alloys']), shipyard: true,
    mod: Object.freeze({ rations: 124, water: 128, fuel: 96, alloys: 104, meds: 152, circuits: 142, ore: 106, relics: 72 }) }),
});
export const DOCK_PROMPT = 320;

// ---------- goods (8)
export const GOODS = Object.freeze(Object.fromEntries([
  ['rations', 'Ration crates', 14, 1], ['water', 'Water ice', 18, 1], ['fuel', 'Fuel cells', 26, 1], ['alloys', 'Refined alloys', 48, 2],
  ['meds', 'Medical packs', 55, 1], ['circuits', 'Avionics chips', 80, 1], ['ore', 'Ashfall ore', 30, 1], ['relics', 'Salvaged relics', 120, 2],
].map(([id, name, base, vol]) => [id, Object.freeze({ id, name, base, vol })])));

export function hash32(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = (v, lo, hi, d = lo) => Number.isSafeInteger(v) ? clamp(v, lo, hi) : d;

// Price drift: two slow sines per station+good (3 h and ~67 min periods), ±17 % at most. Deterministic in server time.
export function drift(stationId, good, tSec) {
  const h = hash32(stationId + ':' + good), a = (h & 1023) / 1023 * Math.PI * 2, b = (h >>> 10 & 1023) / 1023 * Math.PI * 2;
  return 1 + .12 * Math.sin(tSec / 10800 * Math.PI * 2 + a) + .05 * Math.sin(tSec / 4000 * Math.PI * 2 + b);
}
export const repOf = (s, f) => clamp(Number(s?.rep?.[f]) || 0, -100, 100);
// perks from the saga's Light/Dark alignment (saga-core.mjs ALIGN_PERKS); kept here so prices never need the saga module
export function perks(align = 0) {
  return { trust: align >= 30, beacon: align >= 60, feared: align <= -30, ledger: align <= -60 };
}
// quote = { buy, sell } per unit at a station for a good (buy = what the player pays)
export function quote(stationId, good, tSec, state = null, shock = 1) {
  const st = STATIONS[stationId], g = GOODS[good]; if (!st || !g) return null;
  const rep = repOf(state, st.faction), pk = perks(state?.saga?.align || 0);
  const mid = g.base * (st.mod[good] ?? 100) / 100 * drift(stationId, good, tSec) * shock;   // shock: raided convoys raise prices at their destination
  const repK = rep * .0008;   // ±8 % at ±100
  const buy = st.sells.includes(good) ? Math.max(2, Math.round(mid * 1.05 * (1 - repK))) : null;
  const sell = Math.max(1, Math.floor(mid * .95 * (1 + repK) * (pk.feared && st.faction === 'corsairs' ? 1.06 : 1)));
  return { buy, sell };
}
export function market(stationId, tSec, state = null, shockFn = null) {
  return Object.keys(GOODS).map(id => ({ id, name: GOODS[id].name, vol: GOODS[id].vol, ...quote(stationId, id, tSec, state, shockFn ? shockFn(stationId, id) : 1), held: state?.cargo?.[id] || 0, shock: shockFn ? shockFn(stationId, id) > 1 : false }));
}

// ---------- ships + equipment (hull ids are the frontier/Space War ids, so their models + combat classes apply)
export const SHIPS = Object.freeze(Object.fromEntries([
  ['cb1', 'CB1 Explorer', 0, { hull: 100, cargo: 20, speed: 1, mounts:1, cls: 'Fighter' }],
  ['talon', 'Talon Fighter', 1200, { hull: 150, cargo: 16, speed: 1.08, mounts:2, cls: 'Fighter' }],
  ['prospector', 'Prospector Hauler', 1800, { hull: 145, cargo: 48, speed: .92, mounts:1, cls: 'Gunship' }],
  ['raptor', 'Raptor Interceptor', 2600, { hull: 180, cargo: 24, speed: 1.14, mounts:3, cls: 'Interceptor' }],
  // Dec 26 2026 terminal shipyards: the hangar's tier-III hulls (pilot-market.mjs Striker 2,150 needs Talon, Zenith 3,300
  // needs Warden; same prices + prerequisites). The Warden is sold here too so the Zenith's ladder exists at the terminals.
  ['warden', 'Warden Gunship', 2400, { hull: 260, cargo: 24, speed: .95, mounts:3, cls: 'Gunship' }],
  ['striker', 'Striker Heavy Fighter', 2150, { hull: 215, cargo: 20, speed: 1.1, mounts:3, cls: 'Fighter', requires: 'talon' }],
  ['zenith', 'Zenith Battlecruiser', 3300, { hull: 330, cargo: 40, speed: .9, mounts:3, cls: 'Gunship', requires: 'warden' }],
].map(([id, name, price, s]) => [id, Object.freeze({ id, name, price, ...s })])));
// kill switch (server env SPACE_GOF_T3=0, or ?gofships=0 for a local client): the three Dec 26 hulls leave the terminal
// shipyards. Hulls already bought stay owned and flyable (validShip keeps every SHIPS id).
export const T3_HULLS = Object.freeze(['warden', 'striker', 'zenith']);
export const t3On = () => { try { if (globalThis.process?.env?.SPACE_GOF_T3 === '0') return false; return new URLSearchParams(globalThis.location?.search || '').get('gofships') !== '0'; } catch { return true; } };
export const forSale = () => Object.values(SHIPS).filter(x => t3On() || !T3_HULLS.includes(x.id));
// Tier-III hulls need their line's previous hull owned first (same rule as pilot-market hullUnlocked).
export const shipUnlocked = (s, id) => { const sh = SHIPS[id]; return !!sh && (!sh.requires || !!s?.ships?.[sh.requires]); };
export const SLOTS = Object.freeze(['weapon', 'shield', 'engine', 'cargo']);
export const EQUIP = Object.freeze({
  weapon: Object.freeze({ name: 'Weapon', cost: Object.freeze([0, 0, 450, 1100]), mk: Object.freeze([0, 1, 1.25, 1.55]), frontier: Object.freeze([null, 'gun-basic', 'gun-ion', 'gun-lance']) }),
  shield: Object.freeze({ name: 'Shield', cost: Object.freeze([0, 0, 400, 1000]), mk: Object.freeze([0, 0, 30, 70]), frontier: Object.freeze([null, 'shield-basic', 'shield-vector', 'shield-bastion']) }),
  engine: Object.freeze({ name: 'Engine', cost: Object.freeze([0, 0, 350, 900]), mk: Object.freeze([0, 1, 1.12, 1.25]), frontier: Object.freeze([null, 'boost-basic', 'boost-ion', 'boost-fusion']) }),
  cargo: Object.freeze({ name: 'Cargo bay', cost: Object.freeze([0, 0, 300, 800]), mk: Object.freeze([0, 0, 10, 24]), frontier: Object.freeze([null, null, null, null]) }),
});
export const WEAPON_MODS=Object.freeze(['','Pulse cannon','Ion cannon','Lance cannon']);
const validShip=id=>typeof id==='string'&&Object.hasOwn(SHIPS,id);
const cleanEq=(raw)=>Object.fromEntries(SLOTS.map(k=>[k,int(raw?.[k],1,3,1)]));
const hullEq=(s,id)=>cleanEq(id===s?.ship?s?.eq:s?.eqByShip?.[id]);
function weaponBays(s,id,eq=hullEq(s,id)){
  const n=SHIPS[id].mounts,raw=s?.weaponByShip?.[id],used=new Set();
  const banks=Array.from({length:n},(_,i)=>{
    const k=raw?int(raw.banks?.[i],0,eq.weapon,0):i===0?eq.weapon:0;
    if(k&&used.has(k))return 0;
    if(k)used.add(k);return k;
  });
  if(!banks.some(Boolean))banks[0]=eq.weapon;
  const requested=int(raw?.active,0,n-1,0),active=banks[requested]?requested:banks.findIndex(Boolean);
  return {banks,active};
}
export const activeWeaponLevel=s=>{const id=validShip(s?.ship)?s.ship:'cb1',w=weaponBays(s,id);return w.banks[w.active];};
export function shipStats(s) {
  const sh = SHIPS[s?.ship] || SHIPS.cb1, eq = s?.eq || {};
  const lv = k => int(eq[k], 1, 3, 1);
  return { id: sh.id, name: sh.name, cls: sh.cls, hull: sh.hull, shield: EQUIP.shield.mk[lv('shield')], dps: EQUIP.weapon.mk[activeWeaponLevel(s)],
    speed: +(sh.speed * EQUIP.engine.mk[lv('engine')]).toFixed(3), cargo: sh.cargo + EQUIP.cargo.mk[lv('cargo')],
    mineYield: 2 + (lv('weapon') >= 3 ? 1 : 0) };
}
export const cargoUsed = s => Object.entries(s?.cargo || {}).reduce((a, [k, n]) => a + (GOODS[k]?.vol || 0) * (n | 0), 0) + (s?.missions || []).reduce((a, m) => a + (m.type === 'courier' && !m.done ? m.units : 0), 0);
export const cargoFree = s => shipStats(s).cargo - cargoUsed(s);
export function shipPrice(id, s, stationId) {
  const sh = SHIPS[id]; if (!sh) return null;
  const st = STATIONS[stationId], pk = perks(s?.saga?.align || 0);
  return Math.round(sh.price * (pk.trust && st?.faction === 'league' ? .95 : 1));
}
export function upgradePrice(slot, s, stationId) {
  const e = Object.hasOwn(EQUIP,slot)?EQUIP[slot]:null; if (!e) return null;
  const cur = int(s?.eq?.[slot], 1, 3, 1); if (cur >= 3) return null;
  const st = STATIONS[stationId], pk = perks(s?.saga?.align || 0);
  return Math.round(e.cost[cur + 1] * (pk.trust && st?.faction === 'league' ? .95 : 1));
}

// ---------- galaxy factions (3): rep with each, one joined faction at a time, rank from rep, a home station, faction-only
// missions and a cosmetic tag over the player (space presence). Joining is unlocked by rep >= JOIN_REP or the story point
// (saga mission 3 reached), done at the home station, server-saved.
export const FACTIONS = Object.freeze({
  league: Object.freeze({ id: 'league', name: 'Burn League', tag: 'LEAGUE', home: 'burn-station', kind: 'lawful', color: '#ffb35c', blurb: 'The lawful fleet of Burn Station. Patrols, convoys and order.' }),
  corsairs: Object.freeze({ id: 'corsairs', name: 'Rust Corsairs', tag: 'CORSAIR', home: 'redline', kind: 'pirate', color: '#ff6a5a', blurb: 'Pirates of the Crimson Veil. Raids, smuggling and Redline\'s black market.' }),
  covenant: Object.freeze({ id: 'covenant', name: 'Ember Covenant', tag: 'EMBER', home: 'ashfall-rig', kind: 'burn-cult traders', color: '#c9f27a', blurb: 'Burn-cult free traders of the Ashfall Belt. Every deal feeds the flame.' }),
});
// rep is also kept with the two NPC races (races-core.mjs: non-joinable): start Vorr -15 (hostile), Lattice 0 (neutral)
export const RACE_REP = Object.freeze({ vorr: -15, lattice: 0 });
export const REP_KEYS = Object.freeze([...Object.keys(FACTIONS), ...Object.keys(RACE_REP)]);
const PIRATE = new Set(['corsairs', 'raiders', 'syndicate']);
export const RANKS = Object.freeze([[0, 'Initiate'], [25, 'Specialist'], [50, 'Lieutenant'], [75, 'Captain']]);
export const JOIN_REP = 25;
export const rankOf = rep => RANKS.reduce((a, [at, n]) => rep >= at ? n : a, RANKS[0][1]);
export function joinOpen(s, f) {
  const F = FACTIONS[f]; if (!F) return { ok: false, reason: 'bad_faction' };
  if (s?.faction === f) return { ok: false, reason: 'member' };
  const story = (s?.saga && ['m3', 'm4', 'm5', 'done'].includes(s.saga.obj)) || false;
  if (repOf(s, f) < JOIN_REP && !story) return { ok: false, reason: 'locked', need: JOIN_REP };
  if (repOf(s, f) < -10) return { ok: false, reason: 'rep_low' };
  return { ok: true, via: repOf(s, f) >= JOIN_REP ? 'rep' : 'story' };
}
export function tagFor(s) {
  const F = FACTIONS[s?.faction]; if (!F) return '';
  return `${F.tag} · ${rankOf(repOf(s, s.faction))}`;
}
export function canDock(s, stationId) {
  const st = STATIONS[stationId]; if (!st) return { ok: false, reason: 'unknown_station' };
  if ((s?.system || 'burn') !== st.system) return { ok: false, reason: 'wrong_system' };
  const rep = repOf(s, st.faction);
  if (rep < -40 && !(st.faction === 'corsairs' && perks(s?.saga?.align || 0).feared)) return { ok: false, reason: 'hostile', rep };
  return { ok: true };
}
export const bumpRep = (s, f, d) => { s.rep = { ...s.rep, [f]: clamp(repOf(s, f) + d, -100, 100) }; };

// ---------- mission board (4 per station per 30-min epoch, deterministic)
export const MISSION_TYPES = Object.freeze({
  courier: Object.freeze({ name: 'Courier', base: 150 }), bounty: Object.freeze({ name: 'Bounty', base: 210 }),
  defend: Object.freeze({ name: 'Defend', base: 250 }), mining: Object.freeze({ name: 'Mining contract', base: 130 }),
  escort: Object.freeze({ name: 'Convoy escort', base: 200 }), raid: Object.freeze({ name: 'Convoy raid', base: 240 }),
});
// SPACE_RACES=0 on the server (or setRacesOn(false)) keeps the board to the v1 contracts
let racesOn = true; export const setRacesOn = v => { racesOn = !!v; };
export const boardEpoch = tSec => Math.floor(tSec / 1800);
export const FACTION_JOBS = Object.freeze({
  league: Object.freeze({ type: 'bounty', system: 'ashfall', units: 4, title: 'League patrol: down 4 corsairs in the Ashfall Belt' }),
  corsairs: Object.freeze({ type: 'courier', to: 'burn-station', units: 6, title: 'Corsair run: slip 6 crates past Burn Station customs' }),
  covenant: Object.freeze({ type: 'mining', units: 12, title: 'Ember offering: deliver 12 Ashfall ore to the Rig' }),
});
export function board(stationId, epoch, member = null) {
  const st = STATIONS[stationId]; if (!st) return [];
  const r = rng(hash32(stationId + '#' + epoch)), out = [];
  const types = st.faction === 'corsairs' ? ['courier', 'mining', 'courier', 'mining'] : st.faction === 'covenant' ? ['mining', 'courier', 'defend', 'mining'] : ['courier', 'bounty', 'mining', 'defend'];
  const others = Object.keys(STATIONS).filter(x => x !== stationId);
  types.forEach((type, i) => {
    const d = i === 0 ? 1 : 1 + Math.floor(r() * 3), id = `${stationId}:${epoch}:${i}`;   // the first job on every board is ★1 (always open to a newcomer)
    const m = { id, type, giver: stationId, faction: st.faction, diff: d, pay: MISSION_TYPES[type].base * d };
    if (type === 'courier') { m.to = others[Math.floor(r() * others.length)]; m.units = 2 + d * 2; m.title = `Deliver ${m.units} sealed crates to ${STATIONS[m.to].name}`; }
    else if (type === 'mining') { m.units = 4 + d * 3; m.title = `Deliver ${m.units} Ashfall ore to ${st.name}`; }
    else { m.system = type === 'defend' ? st.system === 'burn' ? 'ashfall' : st.system : 'crimson'; m.units = 1 + d; m.foe = 'corsairs';
      m.title = type === 'defend' ? `Defend the ${SYSTEMS[m.system].name} lanes: down ${m.units} raiders` : `Bounty: down ${m.units} pirates in ${SYSTEMS[m.system].name}`; }
    m.rep = { [st.faction]: 3 * d, ...(type === 'bounty' || type === 'defend' ? { corsairs: -2 * d } : {}), ...(st.faction === 'corsairs' ? { league: -d } : {}) };
    out.push(Object.freeze(m));
  });
  // race + convoy work (races-core.mjs): League hunts the Vorr, the Covenant purges Lattice drones, Redline pays for League convoys
  if (racesOn) {
  const extra = st.faction === 'league' ? { type: 'bounty', foe: 'vorr', system: 'crimson', title: 'Vorr incursion: down 3 Vorr ships in the Crimson Veil', units: 3 }
    : st.faction === 'covenant' ? { type: 'bounty', foe: 'lattice', system: 'ashfall', title: 'Purge 3 Lattice drones in the Ashfall Belt', units: 3 }
    : { type: 'raid', target: 'league', title: 'Raid a Burn League convoy (loot or destroy it)', units: 1 };
  const d5 = 1 + Math.floor(r() * 3), esc = st.faction !== 'corsairs';
  out.push(Object.freeze({ id: `${stationId}:${epoch}:r`, giver: stationId, faction: st.faction, diff: d5, pay: MISSION_TYPES[extra.type].base * d5, ...extra,
    rep: { [st.faction]: 3 * d5, ...(extra.foe ? { [extra.foe]: -2 * d5 } : {}), ...(extra.target ? { [extra.target]: -2 * d5 } : {}) } }));
  if (esc) out.push(Object.freeze({ id: `${stationId}:${epoch}:e`, type: 'escort', giver: stationId, faction: st.faction, diff: 1, pay: MISSION_TYPES.escort.base, foe: 'corsairs', system: st.system === 'burn' ? 'ashfall' : st.system, units: 2,
    title: `Escort the ${st.faction === 'league' ? 'League' : 'Covenant'} convoy: down 2 raiders on its route`, rep: { [st.faction]: 4 } }));
  }
  const fj = FACTION_JOBS[st.faction];
  if (member === st.faction && fj) out.push(Object.freeze({ id: `${stationId}:${epoch}:f`, giver: stationId, faction: st.faction, diff: 3, pay: MISSION_TYPES[fj.type].base * 3 + 120,
    factionOnly: true, foe: 'corsairs', ...fj, rep: { [st.faction]: 8 } }));
  return out;
}
// whether this player may take it: rep with the giver ≥ 20 for difficulty 3, ≥ -10 otherwise; dark "Black Ledger" opens Redline's
export function missionOpen(s, m) {
  if (m.factionOnly && s?.faction !== m.faction) return { ok: false, reason: 'members_only' };
  const rep = repOf(s, m.faction), pk = perks(s?.saga?.align || 0);
  if (m.faction === 'corsairs' && pk.ledger) return { ok: true };
  if (rep < -10) return { ok: false, reason: 'rep_low', need: -10 };
  if (m.diff >= 3 && rep < 20) return { ok: false, reason: 'rep_low', need: 20 };
  return { ok: true };
}
export function missionPay(s, m) { return Math.round(m.pay * (perks(s?.saga?.align || 0).beacon && m.faction === 'league' ? 1.1 : 1)); }

// ---------- state + migration
export function dayKey(ms) { return Math.floor((ms / 1000 - DAY_OFFSET) / 86400); }
export function defaultState() {
  return { v: GOF_VERSION, credits: 600, ship: 'cb1', ships: { cb1: 1 }, eq: cleanEq(), eqByShip: {}, weaponByShip: {}, cargo: {}, basis: {},
    system: 'burn', docked: null, dockedAt: 0, jumpedAt: 0, rep: { league: 0, corsairs: 0, covenant: 0, ...RACE_REP }, hostile: {}, raids: 0, faction: null, joinedAt: 0, missions: [], done: 0,
    day: { key: 0, earned: 0, missions: 0, ore: 0, kills: 0, raids: 0 }, cd: { mine: 0, kill: 0 }, saga: null };
}
// Accepts any older or junk shape and returns a valid v1 state. v0 (pre-versioned) saves were { credits, cargo, ship }.
export function migrate(raw) {
  const d = defaultState(); if (!raw || typeof raw !== 'object') return d;
  if (Number.isSafeInteger(raw.v) && raw.v > GOF_VERSION) return { ...d, futureVersion: raw.v };
  const s = { ...d };
  s.credits = int(raw.credits, 0, CAPS.credits, d.credits);
  s.ships = { cb1: 1 }; for (const k of Object.keys(raw.ships || {})) if (validShip(k)) s.ships[k] = 1;
  s.ship = validShip(raw.ship) && s.ships[raw.ship] ? raw.ship : (validShip(raw.ship) && raw.v == null ? (s.ships[raw.ship] = 1, raw.ship) : 'cb1');
  s.eq=cleanEq(raw.eq);
  for(const id of Object.keys(s.ships)){
    if(id!==s.ship)s.eqByShip[id]=cleanEq(raw.eqByShip?.[id]);
    s.weaponByShip[id]=weaponBays({weaponByShip:raw.weaponByShip},id,hullEq(s,id));
  }
  s.system = SYSTEMS[raw.system] ? raw.system : 'burn';
  s.docked = STATIONS[raw.docked] && STATIONS[raw.docked].system === s.system ? raw.docked : null;
  s.dockedAt = int(raw.dockedAt, 0, 9e15, 0); s.jumpedAt = int(raw.jumpedAt, 0, 9e15, 0);
  s.rep = {}; for (const f of REP_KEYS) s.rep[f] = clamp(Number(raw.rep?.[f] ?? RACE_REP[f] ?? 0) || 0, -100, 100);
  s.hostile = {}; for (const f of REP_KEYS) if (Number.isFinite(raw.hostile?.[f])) s.hostile[f] = raw.hostile[f];
  s.faction = FACTIONS[raw.faction] ? raw.faction : null; s.joinedAt = int(raw.joinedAt, 0, 9e15, 0);
  s.done = int(raw.done, 0, 1e7, 0);
  s.day = { key: int(raw.day?.key, 0, 1e9, 0), earned: int(raw.day?.earned, 0, 1e9, 0), missions: int(raw.day?.missions, 0, 1e4, 0), ore: int(raw.day?.ore, 0, 1e6, 0), kills: int(raw.day?.kills, 0, 1e6, 0), raids: int(raw.day?.raids, 0, 1e4, 0) };
  s.cd = { mine: int(raw.cd?.mine, 0, 9e15, 0), kill: int(raw.cd?.kill, 0, 9e15, 0) };
  s.missions = (Array.isArray(raw.missions) ? raw.missions : []).filter(m => m && MISSION_TYPES[m.type] && typeof m.id === 'string').slice(0, CAPS.activeMissions)
    .map(m => ({ ...m, progress: int(m.progress, 0, 999, 0), acceptedAt: int(m.acceptedAt, 0, 9e15, 0) }));
  s.cargo = {}; s.basis = {};
  let room = shipStats(s).cargo - cargoUsed({ ...s, cargo: {} });
  for (const k of Object.keys(GOODS)) {
    const n = Math.min(int(raw.cargo?.[k], 0, 999, 0), Math.floor(Math.max(0, room) / GOODS[k].vol));
    if (n) { s.cargo[k] = n; room -= n * GOODS[k].vol; s.basis[k] = clamp(Number(raw.basis?.[k]) || 0, 0, 10000); }
  }
  s.raid = raw.raid && typeof raw.raid.cv === 'string' && Number.isSafeInteger(raw.raid.cycle) ? { cv: raw.raid.cv.slice(0, 20), cycle: raw.raid.cycle, at: int(raw.raid.at, 0, 9e15, 0) } : null;
  s.saga = raw.saga && typeof raw.saga === 'object' ? raw.saga : null;   // saga-core.cleanSaga validates it
  return s;
}

// ---------- actions (all pure: (state, args, nowMs) → { ok, state, ... } | { ok:false, reason }). The server applies them.
const fail = reason => ({ ok: false, reason });
function rollDay(s, now) { const k = dayKey(now); if (s.day.key !== k) s.day = { key: k, earned: 0, missions: 0, ore: 0, kills: 0, raids: 0 }; return s; }
const copy = s => ({ ...s, cargo: { ...s.cargo }, basis: { ...s.basis }, rep: { ...s.rep }, hostile: { ...(s.hostile || {}) }, day: { ...s.day }, cd: { ...s.cd }, eq: { ...s.eq }, eqByShip:{...s.eqByShip},weaponByShip:{...s.weaponByShip}, ships: { ...s.ships }, missions: s.missions.map(m => ({ ...m })) });
// credits that count toward the daily earn cap; returns what was actually granted
function earn(s, amount) {
  const room = Math.max(0, CAPS.earnedPerDay - s.day.earned), got = Math.max(0, Math.min(Math.round(amount), room, CAPS.credits - s.credits));
  s.day.earned += got; s.credits += got; return got;
}
export function grant(state, amount, now) { const s = rollDay(copy(state), now); const got = earn(s, amount); return { ok: true, state: s, got }; }
export function spend(state, amount) { if (!(amount >= 0) || state.credits < amount) return fail('credits'); return { ok: true, state: { ...copy(state), credits: state.credits - Math.round(amount) } }; }

export function jump(state, to, now) {
  const s = copy(state);
  if (!SYSTEMS[to] || to === s.system) return fail('bad_system');
  if (!linked(s.system, to)) return fail('no_gate');
  if (now - s.jumpedAt < CAPS.jumpGapMs) return fail('cooldown');
  s.system = to; s.docked = null; s.jumpedAt = now;
  return { ok: true, state: s, arrival: arrivalPoint(state.system, to) };
}
export function dock(state, stationId, now) {
  const can = canDock(state, stationId); if (!can.ok) return { ...can, ok: false };
  const s = copy(state); s.docked = stationId; s.dockedAt = now;
  return { ok: true, state: s };
}
export function undock(state) { const s = copy(state); s.docked = null; return { ok: true, state: s }; }

export function trade(state, good, side, qty, now, shockFn = null) {
  const s = rollDay(copy(state), now), g = GOODS[good];
  if (!s.docked) return fail('not_docked');
  if (!g || !(side === 'buy' || side === 'sell')) return fail('bad_good');
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 99) return fail('bad_qty');
  const q = quote(s.docked, good, now / 1000, s, shockFn ? shockFn(s.docked, good) : 1);
  if (side === 'buy') {
    if (!q.buy) return fail('not_sold_here');
    if (cargoFree(s) < g.vol * qty) return fail('hold_full');
    const total = q.buy * qty; if (s.credits < total) return fail('credits');
    const held = s.cargo[good] || 0;
    s.basis[good] = ((s.basis[good] || 0) * held + total) / (held + qty);
    s.credits -= total; s.cargo[good] = held + qty;
    return { ok: true, state: s, total, unit: q.buy };
  }
  const held = s.cargo[good] || 0; if (held < qty) return fail('not_enough');
  const basis = (s.basis[good] || 0) * qty, gross = q.sell * qty;
  // profit over what was paid counts toward the daily earn cap; past the cap a sale returns its cost basis only
  const profit = Math.max(0, Math.round(gross - basis)), got = earn(s, profit), back = gross - profit, total = back + got;
  s.credits = Math.min(CAPS.credits, s.credits + back);
  s.cargo[good] = held - qty; if (!s.cargo[good]) { delete s.cargo[good]; delete s.basis[good]; }
  return { ok: true, state: s, total, unit: q.sell, capped: got < profit };
}

export function mine(state, rock, now) {
  const s = rollDay(copy(state), now), f = SYSTEMS[s.system]?.field;
  if (!f) return fail('no_field');
  if (!Number.isSafeInteger(rock) || rock < 0 || rock >= f.rocks) return fail('bad_rock');
  if (now - s.cd.mine < CAPS.mineGapMs) return fail('cooldown');
  if (s.day.ore >= CAPS.orePerDay) return fail('daily_cap');
  const y = Math.min(shipStats(s).mineYield, CAPS.orePerDay - s.day.ore, Math.floor(cargoFree(s) / GOODS.ore.vol));
  if (y <= 0) return fail('hold_full');
  const held = s.cargo.ore || 0; s.basis.ore = (s.basis.ore || 0) * held / (held + y);   // mined ore costs nothing
  s.cargo.ore = held + y; s.day.ore += y; s.cd.mine = now;
  return { ok: true, state: s, ore: y };
}

// Surface mines share the normal ore quota and ship capacity. Only the server
// supplies the amount drawn from the secured site's bounded stock.
export function loadOutpostOre(state,available,now){
  const s=rollDay(copy(state),now);
  if(now-s.cd.mine<CAPS.mineGapMs)return fail('cooldown');
  if(s.day.ore>=CAPS.orePerDay)return fail('daily_cap');
  const y=Math.min(available,CAPS.orePerDay-s.day.ore,Math.floor(cargoFree(s)/GOODS.ore.vol));
  if(!Number.isSafeInteger(y)||y<=0)return fail('hold_full');
  const held=s.cargo.ore||0;
  s.basis.ore=(s.basis.ore||0)*held/(held+y);s.cargo.ore=held+y;s.day.ore+=y;s.cd.mine=now;
  return {ok:true,state:s,ore:y};
}

export function buyShip(state,id,{move=[],from,quote,expected}={}) {
  const s=copy(state),st=STATIONS[s.docked];
  if(!st?.shipyard)return fail('no_shipyard');
  if(!validShip(id))return fail('bad_ship');
  if(!s.ships[id]&&!forSale().some(x=>x.id===id))return fail('bad_ship');
  if(!s.ships[id]&&!shipUnlocked(s,id))return fail('locked_hull');
  if(!Array.isArray(move)||move.length>SLOTS.length||new Set(move).size!==move.length||move.some(x=>!SLOTS.includes(x)))return fail('bad_transfer');
  if((move.length||from!==undefined)&&from!==s.ship)return fail('loadout_changed');
  const owned=!!s.ships[id],old=s.ship,source=hullEq(s,old),target=hullEq(s,id);
  if(id===old)return move.length?fail('bad_transfer'):{ok:true,state:s,swapped:true};
  if(move.length&&owned)return fail('bad_transfer');
  const price=owned?0:shipPrice(id,s,s.docked);
  if(quote!==undefined&&quote!==price)return fail('loadout_changed');
  if(s.credits<price)return fail('credits');
  const sourceGuns=weaponBays(s,old,source);
  if(expected!==undefined&&move.some(slot=>expected?.[slot]!==source[slot]))return fail('loadout_changed');
  if(move.includes('weapon')&&sourceGuns.banks.some((gun,i)=>gun&&i>=SHIPS[id].mounts))return fail('incompatible_mounts');
  for(const slot of move){target[slot]=source[slot];source[slot]=1;}
  if(cargoUsed(s)>SHIPS[id].cargo+EQUIP.cargo.mk[target.cargo])return fail('hold_full');
  if(move.includes('weapon')){
    s.weaponByShip[id]={banks: Array.from({length:SHIPS[id].mounts},(_,i)=>sourceGuns.banks[i]||0),active:sourceGuns.active};
    s.weaponByShip[old]={banks:[1],active:0};
  }
  s.eqByShip[old]=source;delete s.eqByShip[id];
  s.eq=target;s.ship=id;s.ships[id]=1;s.credits-=price;
  return {ok:true,state:s,total:price,swapped:owned,moved:move};
}
export function upgrade(state,slot,id=state.ship,expected) {
  const s=copy(state);if(!s.docked)return fail('not_docked');
  if(!validShip(id)||!s.ships[id])return fail('bad_ship');
  if(!SLOTS.includes(slot))return fail('bad_slot');
  const eq=hullEq(s,id);
  if(expected!==undefined&&expected!==eq[slot])return fail('loadout_changed');
  const price=upgradePrice(slot,{...s,eq},s.docked);if(price==null)return fail('maxed');
  if(s.credits<price)return fail('credits');
  const w=weaponBays(s,id,eq);
  s.credits-=price;eq[slot]++;
  if(slot==='weapon'){w.banks[w.active]=eq.weapon;s.weaponByShip[id]=w;}
  if(id===s.ship)s.eq=eq;else s.eqByShip[id]=eq;
  return {ok:true,state:s,total:price,level:eq[slot]};
}
export function fitWeapon(state,id,bank,level,activate=false) {
  const s=copy(state);
  if(!s.docked)return fail('not_docked');
  if(!validShip(id)||!s.ships[id])return fail('bad_ship');
  const eq=hullEq(s,id),w=weaponBays(s,id,eq);
  if(!Number.isSafeInteger(bank)||bank<0||bank>=w.banks.length||
    !Number.isSafeInteger(level)||level<0||level>eq.weapon)return fail('bad_slot');
  if(level&&w.banks.some((n,i)=>i!==bank&&n===level))return fail('weapon_already_fitted');
  w.banks[bank]=level;
  if(!w.banks.some(Boolean))return fail('last_weapon');
  if(activate||!w.banks[w.active])w.active=level?bank:w.banks.findIndex(Boolean);
  s.weaponByShip[id]=w;
  return {ok:true,state:s};
}

export function accept(state, missionId, now) {
  const s = copy(state); if (!s.docked) return fail('not_docked');
  if (s.missions.length >= CAPS.activeMissions) return fail('too_many');
  if (s.missions.some(m => m.id === missionId)) return fail('taken');
  const m = board(s.docked, boardEpoch(now / 1000), s.faction).find(x => x.id === missionId); if (!m) return fail('gone');
  const open = missionOpen(s, m); if (!open.ok) return { ...open, ok: false };
  if (m.type === 'courier' && cargoFree(s) < m.units) return fail('hold_full');
  s.missions.push({ ...m, progress: 0, acceptedAt: now });
  return { ok: true, state: s, mission: m };
}
export function abandon(state, missionId) {
  const s = copy(state), m = s.missions.find(x => x.id === missionId); if (!m) return fail('unknown');
  s.missions = s.missions.filter(x => x !== m); bumpRep(s, m.faction, -2);
  return { ok: true, state: s };
}
// a pirate kill reported by the client: rate + daily capped; advances bounty/defend missions in the same system
export function kill(state, faction, now) {
  const s = rollDay(copy(state), now);
  if (now - s.cd.kill < CAPS.killGapMs) return fail('cooldown');
  if (s.day.kills >= CAPS.killsPerDay) return fail('daily_cap');
  s.cd.kill = now; s.day.kills++;
  const f = String(faction || 'corsairs');
  const matches = m => (m.foe || 'corsairs') === 'corsairs' ? PIRATE.has(f) : m.foe === f;
  for (const m of s.missions) if ((m.type === 'bounty' || m.type === 'defend' || m.type === 'escort') && m.system === s.system && m.progress < m.units && matches(m)) m.progress++;
  if (f === 'vorr') { bumpRep(s, 'vorr', -3); bumpRep(s, 'lattice', 1); bumpRep(s, 'league', 1); }
  else if (f === 'lattice') { bumpRep(s, 'lattice', -3); bumpRep(s, 'vorr', 1); bumpRep(s, 'covenant', 1); }
  else if (f === 'traders') { /* an unarmed convoy freighter: the raid op (races-core raidFinish) applies the rep */ }
  else if (FACTIONS[f] && f !== 'corsairs') { bumpRep(s, f, -3); }
  else bumpRep(s, 'corsairs', -1);
  return { ok: true, state: s, faction: f.slice(0, 16) };
}
export function missionReady(s, m, now) {
  if (m.type === 'courier') return s.docked === m.to && now - m.acceptedAt >= CAPS.courierMinMs;
  if (m.type === 'mining') return s.docked === m.giver && (s.cargo.ore || 0) >= m.units;
  return m.progress >= m.units;   // bounty / defend / escort / raid
}
export function complete(state, missionId, now) {
  const s = rollDay(copy(state), now), m = s.missions.find(x => x.id === missionId);
  if (!m) return fail('unknown');
  if (!missionReady(s, m, now)) return fail('not_ready');
  if (s.day.missions >= CAPS.missionsPerDay) return fail('daily_cap');
  if (m.type === 'mining') { s.cargo.ore -= m.units; if (!s.cargo.ore) { delete s.cargo.ore; delete s.basis.ore; } }
  s.missions = s.missions.filter(x => x !== m);
  for (const [f, d] of Object.entries(m.rep || {})) bumpRep(s, f, d);
  s.day.missions++; s.done++;
  const got = earn(s, missionPay(s, m));
  return { ok: true, state: s, paid: got, mission: m };
}

export function joinFaction(state, f, now) {
  const open = joinOpen(state, f); if (!open.ok) return { ...open, ok: false };
  if (state.docked !== FACTIONS[f].home) return fail('not_at_home');
  const s = copy(state); if (s.faction) bumpRep(s, s.faction, -20);
  s.faction = f; s.joinedAt = now; bumpRep(s, f, 5);
  for (const o of Object.keys(FACTIONS)) if (o !== f && (f === 'corsairs' || o === 'corsairs')) bumpRep(s, o, -5);
  return { ok: true, state: s, via: open.via };
}
export function leaveFaction(state) { if (!state.faction) return fail('none'); const s = copy(state); bumpRep(s, s.faction, -20); s.faction = null; return { ok: true, state: s }; }

// public view for the client (no cooldown internals)
export function view(s, now, shockFn = null) {
  const t = now / 1000;
  return { v: s.v, credits: s.credits, ship: s.ship, ships: Object.keys(s.ships), eq: { ...s.eq }, stats: shipStats(s), cargo: { ...s.cargo }, used: cargoUsed(s),
    system: s.system, docked: s.docked, rep: { ...s.rep }, faction: s.faction, tag: tagFor(s),
    factions: Object.values(FACTIONS).map(F => ({ ...F, rep: repOf(s, F.id), rank: rankOf(repOf(s, F.id)), member: s.faction === F.id, join: joinOpen(s, F.id) })), missions: s.missions.map(m => ({ ...m, ready: missionReady(s, m, now) })), done: s.done,
    day: { ...s.day, caps: { earned: CAPS.earnedPerDay, missions: CAPS.missionsPerDay, ore: CAPS.orePerDay } },
    market: s.docked ? market(s.docked, t, s, shockFn) : null, hostile: Object.fromEntries(Object.entries(s.hostile || {}).filter(([, v]) => v > now)), board: s.docked ? board(s.docked, boardEpoch(t), s.faction).map(m => ({ ...m, open: missionOpen(s, m), taken: s.missions.some(x => x.id === m.id), pay: missionPay(s, m) })) : null,
    shipyard: s.docked && STATIONS[s.docked].shipyard ? forSale().concat(Object.values(SHIPS).filter(x => s.ships[x.id] && !forSale().includes(x))).map(x => ({ id: x.id, name: x.name, price: shipPrice(x.id, s, s.docked), owned: !!s.ships[x.id], cargo: x.cargo, hull: x.hull, cls: x.cls, mounts: x.mounts,
      ...(x.requires && { requires: x.requires, requiresName: SHIPS[x.requires].name, locked: !s.ships[x.id] && !shipUnlocked(s, x.id) }) })) : null,
    activeWeapon:activeWeaponLevel(s),
    hangar:s.docked?Object.keys(s.ships).filter(validShip).map(id=>{
      const eq=hullEq(s,id),guns=weaponBays(s,id,eq),fit={...s,ship:id,eq};
      return {id,name:SHIPS[id].name,stats:shipStats(fit),guns,upgrades:SLOTS.map(k=>({slot:k,name:EQUIP[k].name,level:eq[k],price:upgradePrice(k,fit,s.docked)}))};
    }):null,
    upgrades: s.docked ? SLOTS.map(k => ({ slot: k, name: EQUIP[k].name, level: s.eq[k], price: upgradePrice(k, s, s.docked) })) : null };
}

// small helpers the saga uses through the server (rep deltas, goods taken by a story delivery)
export function adjustRep(state, delta) { const s = copy(state); for (const [f, d] of Object.entries(delta || {})) if (FACTIONS[f]) bumpRep(s, f, Math.round(d) || 0); return s; }
export function takeCargo(state, goods) {
  const s = copy(state);
  for (const [g, k] of Object.entries(goods || {})) { if ((s.cargo[g] || 0) < k) return null; s.cargo[g] -= k; if (!s.cargo[g]) { delete s.cargo[g]; delete s.basis[g]; } }
  return s;
}

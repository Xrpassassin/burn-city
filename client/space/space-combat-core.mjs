// Space War core (pure, no three.js; unit-tested in space-combat-core.test.mjs).
// Galaxy-on-Fire-style dogfights + a Mount & Blade-style squadron for Orbital Frontier:
// ship classes, pirate factions/patrols, the troop tree (Recruit → T2 class → Veteran → Elite),
// wages, wounds, party cap by player level, tactic orders and the battle step itself.
// Everything is single-player and browser-local: in-game credits only, no wallet, no payments.
// Steering is a small seek/arrive/separation boid (Craig Reynolds' published steering behaviours,
// written from the equations; no third-party code).
import { BODIES } from '../js/space-roam-core.mjs';
import { raccoonSlot } from './space-escorts-core.mjs';

export const SAVE_KEY = 'burn-city.space-war.v1';
const BOLT_SPEED_ = 1500;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const len = (x, y, z) => Math.hypot(x, y, z);
export const dist = (a, b) => len(a.x - b.x, a.y - b.y, a.z - b.z);
export function norm(v) { const l = len(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// ---------- ship classes ----------
const cls = (id, name, blurb, m) => Object.freeze({ id, name, blurb, ...m });
export const CLASSES = Object.freeze({
  fighter: cls('fighter', 'Fighter', 'Balanced dogfighter. Special: Overdrive (double fire rate).',
    { hull: 1, shield: 1, speed: 1, turn: 1.15, dmg: 1, rate: 6, range: 760, special: 'overdrive', cd: 14, color: 0x5fd3ff }),
  interceptor: cls('interceptor', 'Interceptor', 'Fastest hull, light guns. Special: homing missile pair.',
    { hull: .8, shield: .9, speed: 1.22, turn: 1.3, dmg: .8, rate: 7, range: 700, special: 'missiles', cd: 9, color: 0x7dffb0 }),
  gunship: cls('gunship', 'Gunship', 'Slow and tanky with heavy cannons. Special: flak barrage.',
    { hull: 1.55, shield: 1.3, speed: .82, turn: .8, dmg: 1.9, rate: 3, range: 860, special: 'barrage', cd: 12, color: 0xffc35a }),
  support: cls('support', 'Support', 'Repairs the squadron. Special: repair pulse; passive drone repairs.',
    { hull: 1.1, shield: 1.4, speed: .95, turn: .95, dmg: .7, rate: 5, range: 720, special: 'repair', cd: 16, color: 0xd59bff }),
});
// Orbital Frontier hulls (pilot-market.mjs ITEMS) → combat class.
export const HULL_CLASS = Object.freeze({ cb1: 'fighter', talon: 'fighter', raptor: 'interceptor', prospector: 'gunship',
  warden: 'gunship', mender: 'support', vanguard: 'support', striker: 'fighter', zenith: 'gunship' });
export const classOfHull = id => CLASSES[HULL_CLASS[id] || 'fighter'];

// ---------- weapon types (Dec 9 2026; Derrik: plasma, acid, continuous laser beam) ----------
// The fitted gun (pilot-market.mjs ITEMS, `wtype`) picks how your shots fly; its `power` still sets the damage per second.
// bolt   = the classic pulse bolt (Pulse emitter, Twin ion cannons, Plasma lance).
// plasma = slow glowing bolts, ~half the fire rate, each bursts on impact and splashes nearby hostile hulls.
// acid   = slower globs with a light direct hit; the target corrodes: damage over time, no shield regen, and it takes
//          more damage from every source while it fizzes.
// beam   = hold-to-fire continuous beam (hitscan against hull boxes): no travel time, shorter reach, builds heat and
//          locks out for a moment when it overheats.
// All four draw through the same pooled InstancedMeshes (bolts, flashes) with instance colour/scale: no new programs.
export const WEAPON_TYPES = Object.freeze({
  bolt: Object.freeze({ id: 'bolt', name: 'Pulse bolts', speed: BOLT_SPEED_, rateK: 1 }),
  plasma: Object.freeze({ id: 'plasma', name: 'Plasma bursts', speed: 950, rateK: .5, splash: 55, splashK: .7 }),
  acid: Object.freeze({ id: 'acid', name: 'Acid globs', speed: 780, rateK: .6, directK: .6, dotK: .55, dotS: 4, amp: .2 }),
  beam: Object.freeze({ id: 'beam', name: 'Burn beam', rangeK: .82, heatS: 3.2, cool: .45, resume: .3, cone: .985 }),
});
export const WTYPE_IDS = Object.freeze(Object.keys(WEAPON_TYPES));   // wire order (presence / tracer kinds): append only
export const WEAPONS = { on: true };   // ?weapontypes=0 (client) / SPACE_WEAPONTYPES=0 (server) = every gun fires bolts
// Player combat numbers from the frontier ship stats (getShipStats) + hull id.
export function playerLoadout(stats, hullId) {
  const c = classOfHull(hullId);
  const dps = Math.max(14, (stats?.weapon || 0) * 1.2) * c.dmg;
  const wtype = WEAPONS.on && WEAPON_TYPES[stats?.weaponType] ? stats.weaponType : 'bolt';
  return { cls: c.id, maxHull: Math.round((stats?.hull || 100) * (c.id === 'gunship' ? 1.1 : 1)),
    maxShield: Math.round((20 + (stats?.shield || 0)) * c.shield), dps, rate: Math.max(1.5, c.rate * (WEAPON_TYPES[wtype].rateK || 1)), range: c.range, special: c.special, cd: c.cd, wtype };
}

// ---------- factions + patrols ----------
export const FACTIONS = Object.freeze({
  corsairs: Object.freeze({ id: 'corsairs', name: 'Rust Corsairs', color: 0xff6a3d }),
  raiders: Object.freeze({ id: 'raiders', name: 'Veil Raiders', color: 0xd36bff }),
  syndicate: Object.freeze({ id: 'syndicate', name: 'Iron Syndicate', color: 0xffd447 }),
  // NPC races + convoy escorts (client/space/races-core.mjs, space-races.mjs); spawned only by spawnTypes, never by zone patrols
  vorr: Object.freeze({ id: 'vorr', name: 'Vorr', color: 0x8dff5a }),
  lattice: Object.freeze({ id: 'lattice', name: 'Lattice', color: 0x5ad1ff }),
  league: Object.freeze({ id: 'league', name: 'Burn League', color: 0xffb35c }),
  covenant: Object.freeze({ id: 'covenant', name: 'Ember Covenant', color: 0xc9f27a }),
  traders: Object.freeze({ id: 'traders', name: 'Convoy', color: 0xd8d0c0 }),
});
const foe = (id, faction, name, c, hull, shield, dps, speed, credits, xp) => Object.freeze({ id, faction, name, cls: c, hull, shield, dps, speed, credits, xp });
export const ENEMIES = Object.freeze(Object.fromEntries([
  foe('cor-skiff', 'corsairs', 'Corsair Skiff', 'fighter', 42, 10, 5, 300, 28, 12),
  foe('cor-brute', 'corsairs', 'Corsair Brute', 'gunship', 110, 30, 8, 225, 70, 28),
  foe('rai-dart', 'raiders', 'Raider Dart', 'interceptor', 36, 16, 6, 380, 40, 16),
  foe('rai-hex', 'raiders', 'Raider Hexer', 'support', 72, 40, 4, 300, 60, 24),
  foe('syn-lancer', 'syndicate', 'Syndicate Lancer', 'fighter', 70, 40, 9, 320, 75, 30),
  foe('syn-dread', 'syndicate', 'Syndicate Dreadnought', 'gunship', 230, 80, 14, 210, 170, 60),
  foe('vorr-stinger', 'vorr', 'Vorr Stinger', 'fighter', 50, 10, 6, 340, 35, 14),
  foe('vorr-reaver', 'vorr', 'Vorr Reaver', 'gunship', 140, 40, 10, 230, 80, 32),
  foe('lattice-drone', 'lattice', 'Lattice Drone', 'interceptor', 40, 25, 5, 390, 30, 12),
  foe('lattice-sentinel', 'lattice', 'Lattice Sentinel', 'support', 120, 80, 6, 260, 70, 30),
  foe('lea-escort', 'league', 'League Escort', 'fighter', 70, 30, 7, 330, 0, 14),
  foe('cov-escort', 'covenant', 'Covenant Escort', 'gunship', 120, 30, 8, 240, 0, 20),
  // convoy freighters: unarmed, slow, tough (raid targets; a destroyed freighter = a 'destroy' raid)
  ...[['frt-star', 'League Star Freighter'], ['frt-bulk', 'Covenant Bulk Hauler'], ['frt-felipe', 'Covenant Ore Barge'], ['frt-old', 'Corsair Blockade Runner'], ['frt-flatbed', 'Vorr Relic Hauler'], ['frt-rigger', 'Lattice G9 Rigger']]
    .map(([id, n]) => foe(id, 'traders', n, 'gunship', 420, 60, 0, 110, 0, 20)),
].map(e => [e.id, e])));
// Patrol zones: the belt and Iron Drift (corsairs), the Veil (raiders), the Moon (syndicate).
const moon = BODIES.find(b => b.id === 'moon'), belt = BODIES.find(b => b.id === 'belt');
const zone = (id, faction, name, x, y, z, radius, minLevel, pool) => Object.freeze({ id, faction, name, x, y, z, radius, minLevel, pool: Object.freeze(pool) });
export const ZONES = Object.freeze([
  zone('drift', 'corsairs', 'Iron Drift pirates', 1300, 470, -1500, 900, 1, ['cor-skiff', 'cor-skiff', 'cor-brute']),
  zone('belt', 'corsairs', 'Belt corsairs', belt.x, belt.y + 120, belt.z + belt.radius * .55, 1300, 1, ['cor-skiff', 'cor-brute', 'cor-skiff', 'rai-dart']),
  zone('veil', 'raiders', 'Veil raiders', -2100, 1050, -4400, 1100, 2, ['rai-dart', 'rai-dart', 'rai-hex', 'cor-skiff']),
  zone('moon', 'syndicate', 'Syndicate blockade', moon.x - 900, moon.y - 600, moon.z + moon.radius + 700, 1400, 3, ['syn-lancer', 'syn-lancer', 'syn-dread', 'rai-hex']),
]);
// Orbital Frontier hostile sites (pilot-sortie.mjs SITES) → faction patrol.
export const SITE_ZONE = Object.freeze({ drifter: 'drift', raider: 'veil', corsair: 'belt' });

export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Pick 2..5 enemy types for a patrol, scaled by player level. Deterministic for a seed.
export function patrolFor(zoneId, level = 1, seed = 1) {
  const z = ZONES.find(x => x.id === zoneId); if (!z) return [];
  const r = rng(seed), n = clamp(2 + Math.floor((level - 1) / 2) + (r() < .35 ? 1 : 0), 2, 5);
  const out = [];
  for (let i = 0; i < n; i++) out.push(z.pool[Math.min(z.pool.length - 1, Math.floor(r() * (i === 0 ? 2 : z.pool.length)))]);
  return out;
}
export function zoneAt(p, level = 99) {
  let best = null, bd = Infinity;
  for (const z of ZONES) { const d = dist(p, z); if (d < z.radius && d < bd && level >= z.minLevel) { best = z; bd = d; } }
  return best;
}

// ---------- player progression ----------
export const PLAYER_LEVELS = Object.freeze([0, 60, 150, 280, 450, 670, 940, 1260, 1640, 2080, 2600, 3200]);
export const levelFromXp = (xp, table = PLAYER_LEVELS) => { let l = 1; for (let i = 1; i < table.length; i++) if (xp >= table[i]) l = i + 1; return l; };
export const partyCap = level => Math.min(6, 3 + Math.floor((Math.max(1, level) - 1) / 3));

// ---------- troop tree (M&B style) ----------
const troop = (id, name, tier, c, cost, wage, up, upCost, hull, dps) => Object.freeze({ id, name, tier, cls: c, cost, wage, upgrades: Object.freeze(up), upCost, hull, dps });
export const TROOPS = Object.freeze(Object.fromEntries([
  troop('recruit', 'Recruit Pilot', 1, 'fighter', 40, 2, ['wingman', 'scout', 'gunner', 'medic'], 30, 55, 4),
  troop('wingman', 'Wingman', 2, 'fighter', 150, 4, ['vet-wingman'], 90, 75, 6),
  troop('scout', 'Scout', 2, 'interceptor', 150, 4, ['vet-hunter'], 90, 60, 5.5),
  troop('gunner', 'Gunner', 2, 'gunship', 170, 5, ['vet-bulwark'], 90, 115, 7),
  troop('medic', 'Field Medic', 2, 'support', 160, 4, ['vet-tender'], 90, 85, 3.5),
  troop('vet-wingman', 'Veteran Wingman', 3, 'fighter', 0, 7, ['ace'], 200, 100, 9),
  troop('vet-hunter', 'Veteran Hunter', 3, 'interceptor', 0, 7, ['phantom'], 200, 80, 8.5),
  troop('vet-bulwark', 'Veteran Bulwark', 3, 'gunship', 0, 8, ['dreadnought'], 200, 160, 10),
  troop('vet-tender', 'Veteran Tender', 3, 'support', 0, 7, ['archon'], 200, 115, 5),
  troop('ace', 'Elite Ace', 4, 'fighter', 0, 12, [], 0, 135, 13),
  troop('phantom', 'Elite Phantom', 4, 'interceptor', 0, 12, [], 0, 105, 12),
  troop('dreadnought', 'Elite Dreadnought', 4, 'gunship', 0, 13, [], 0, 220, 14),
  troop('archon', 'Elite Archon', 4, 'support', 0, 12, [], 0, 155, 7),
].map(t => [t.id, t])));
// Troop level from XP; the next tier needs this troop level.
export const TROOP_LEVELS = Object.freeze([0, 20, 50, 90, 140, 200, 270, 350, 440, 540, 650, 780]);
export const TIER_LEVEL = Object.freeze({ 2: 3, 3: 6, 4: 9 });
export const troopLevel = xp => levelFromXp(xp, TROOP_LEVELS);
const NAMES = ['Kade', 'Juno', 'Rhee', 'Vasko', 'Ilya', 'Teo', 'Mika', 'Sable', 'Dax', 'Wren', 'Orla', 'Pike', 'Zara', 'Bram', 'Lio', 'Nell', 'Cato', 'Rue', 'Fenn', 'Yara'];
export const WOUND_MS = 120000;
export const PAYDAY_S = 360;   // wages every 6 minutes of flight time

export function createSave(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const troops = [];
  const seen = new Set();
  for (const t of Array.isArray(s.troops) ? s.troops.slice(0, 12) : []) {
    if (!t || !TROOPS[t.type] || !Number.isSafeInteger(t.uid) || seen.has(t.uid)) continue;
    seen.add(t.uid);
    troops.push({ uid: t.uid, type: t.type, name: String(t.name || 'Pilot').slice(0, 16), xp: Number.isSafeInteger(t.xp) && t.xp > 0 ? Math.min(t.xp, 99999) : 0,
      wounded: Number.isFinite(t.wounded) && t.wounded > 0 ? t.wounded : 0 });
  }
  const crewWounded = {};
  for (const [k, v] of Object.entries(s.crewWounded || {})) if (typeof k === 'string' && Number.isFinite(v) && v > 0) crewWounded[k] = v;
  return { v: 1, xp: Number.isSafeInteger(s.xp) && s.xp > 0 ? Math.min(s.xp, 999999) : 0, troops,
    tactic: TACTICS[s.tactic] ? s.tactic : 'follow', payClock: Number.isFinite(s.payClock) ? clamp(s.payClock, 0, PAYDAY_S) : 0,
    unpaid: !!s.unpaid, nextUid: Math.max(1, Number.isSafeInteger(s.nextUid) ? s.nextUid : 1, ...troops.map(t => t.uid + 1)),
    hireSeed: Number.isSafeInteger(s.hireSeed) ? s.hireSeed : 7, kills: Number.isSafeInteger(s.kills) ? s.kills : 0, crewWounded };
}
export const playerLevel = save => levelFromXp(save.xp);

// Tavern board at the ISS: 4 offers, refreshed when hireSeed changes (after each payday).
export function tavernOffers(save) {
  const r = rng(save.hireSeed * 7919 + 3), level = playerLevel(save), out = [];
  for (let i = 0; i < 4; i++) {
    const vet = level >= 3 && r() < .3;
    const type = vet ? ['wingman', 'scout', 'gunner', 'medic'][Math.floor(r() * 4)] : 'recruit';
    out.push({ slot: i, type, name: NAMES[Math.floor(r() * NAMES.length)], cost: TROOPS[type].cost, xp: vet ? TROOP_LEVELS[TIER_LEVEL[2] - 1] : 0 });
  }
  return out;
}
const fail = (save, credits, error) => ({ ok: false, save, credits, error });

export function hireTroop(save0, slot, credits, crewCount = 0, now = 0) {
  const save = createSave(save0), offer = tavernOffers(save)[slot];
  if (!offer) return fail(save, credits, 'no-offer');
  if (save.troops.length + crewCount >= partyCap(playerLevel(save))) return fail(save, credits, 'party-full');
  if (!Number.isSafeInteger(credits) || credits < offer.cost) return fail(save, credits, 'insufficient-credits');
  save.troops.push({ uid: save.nextUid++, type: offer.type, name: offer.name, xp: offer.xp, wounded: 0 });
  save.hireSeed = (save.hireSeed * 31 + slot + 1 + (now % 97)) % 1000003;   // that offer is taken: reshuffle the board
  return { ok: true, save, credits: credits - offer.cost };
}
export function dismissTroop(save0, uid) { const save = createSave(save0); save.troops = save.troops.filter(t => t.uid !== uid); return save; }

export function upgradeOptions(t) {
  const spec = TROOPS[t?.type]; if (!spec || !spec.upgrades.length) return [];
  const need = TIER_LEVEL[spec.tier + 1];
  return spec.upgrades.map(id => ({ id, name: TROOPS[id].name, cls: TROOPS[id].cls, cost: spec.upCost, needLevel: need, ready: troopLevel(t.xp) >= need }));
}
export function upgradeTroop(save0, uid, to, credits) {
  const save = createSave(save0), t = save.troops.find(x => x.uid === uid);
  if (!t) return fail(save, credits, 'unknown-troop');
  const opt = upgradeOptions(t).find(o => o.id === to);
  if (!opt) return fail(save, credits, 'not-an-upgrade');
  if (!opt.ready) return fail(save, credits, 'level-required');
  if (!Number.isSafeInteger(credits) || credits < opt.cost) return fail(save, credits, 'insufficient-credits');
  t.type = to;
  return { ok: true, save, credits: credits - opt.cost };
}
export const wagesDue = save => createSave(save).troops.reduce((n, t) => n + TROOPS[t.type].wage, 0);
// Advance the payday clock by flight seconds; pays automatically. Unpaid squadrons fight at reduced morale until paid.
export function tickWages(save0, dt, credits) {
  const save = createSave(save0);
  save.payClock += Math.max(0, dt);
  if (save.payClock < PAYDAY_S) return { save, credits, paid: null };
  save.payClock = 0; save.hireSeed = (save.hireSeed * 17 + 11) % 1000003;
  const due = wagesDue(save);
  if (credits >= due) { save.unpaid = false; return { save, credits: credits - due, paid: due }; }
  save.unpaid = due > 0; return { save, credits, paid: 0, short: due };
}
export function payNow(save0, credits) {
  const save = createSave(save0), due = wagesDue(save);
  if (!save.unpaid) return { ok: true, save, credits };
  if (credits < due) return fail(save, credits, 'insufficient-credits');
  save.unpaid = false; return { ok: true, save, credits: credits - due };
}
export const isWounded = (t, now) => t.wounded > now;
export function healAll(save0) { const save = createSave(save0); save.troops.forEach(t => { t.wounded = 0; }); save.crewWounded = {}; return save; }
// Troops that launch: not wounded, up to the party cap (named crew fill seats first).
export function launchable(save, now, crewCount = 0) {
  const cap = Math.max(0, partyCap(playerLevel(save)) - crewCount);
  return save.troops.filter(t => !isWounded(t, now)).slice(0, cap);
}
// Combat numbers for a troop (level adds 3%/level on top of the tier stats; unpaid = -20% damage).
export function troopCombat(t, unpaid = false) {
  const spec = TROOPS[t.type], c = CLASSES[spec.cls], lv = troopLevel(t.xp), k = 1 + .03 * (lv - 1);
  return { cls: spec.cls, maxHull: Math.round(spec.hull * k), maxShield: Math.round(spec.hull * .45 * c.shield * k), dps: spec.dps * 1.5 * k * (unpaid ? .8 : 1),
    speed: 330 * c.speed, turn: 1.6 * c.turn, range: c.range * .85, rate: Math.max(2, c.rate - 2) };
}
// Named Orbital Frontier pilots (pilot-crew.mjs) fly as heroes in the same battles.
export const CREW_CLASS = Object.freeze({ Interceptor: 'interceptor', Vanguard: 'gunship', Prospector: 'support' });
export function crewCombat(spec, level = 1) {
  const c = CLASSES[CREW_CLASS[spec.role] || 'fighter'], k = 1 + .05 * (level - 1);
  return { cls: c.id, maxHull: Math.round(95 * c.hull * k), maxShield: Math.round(45 * c.shield * k), dps: (5 + spec.stats.damage * 2.2) * k,
    speed: 340 * c.speed, turn: 1.7 * c.turn, range: c.range * .9, rate: Math.max(2, c.rate - 1) };
}

// ---------- tactics ----------
export const TACTICS = Object.freeze({
  follow: Object.freeze({ id: 'follow', key: '1', label: 'Follow me', short: 'Follow' }),
  attack: Object.freeze({ id: 'attack', key: '2', label: 'Attack my target', short: 'Attack' }),
  hold: Object.freeze({ id: 'hold', key: '3', label: 'Hold position', short: 'Hold' }),
  free: Object.freeze({ id: 'free', key: '4', label: 'Free fire', short: 'Free' }),
});
const FOLLOW_GUARD = 420, HOLD_GUARD = 520, FREE_RANGE = 2600;

// Formation slot i behind the player (V formation).
export function formationSlot(player, i) {
  const d = player.dir, side = i % 2 ? -1 : 1, row = Math.floor(i / 2) + 1;
  // wide echelon beside and just behind the player, clear of the chase camera (58 m back, 15 m up)
  const right = norm({ x: -d.z, y: 0, z: d.x });
  return { x: player.x - d.x * 12 * row + right.x * side * 48 * row, y: player.y - d.y * 12 * row + 4 + 5 * row, z: player.z - d.z * 12 * row + right.z * side * 48 * row };
}
// Raccoon wingmen (space-escorts-core.mjs) keep their own tight diamond under the pilot's tail; everyone else flies the V.
export function wingSlot(player, w) { return w && w.raccoon ? raccoonSlot(player, w.rslot) : formationSlot(player, w ? w.slot : 0); }
function nearest(from, list, maxD = Infinity, around = from) {
  let best = null, bd = maxD;
  for (const e of list) { if (e.hull <= 0) continue; const d = dist(around, e); if (d < bd) { bd = d; best = e; } }
  return best;
}
// What a wingman wants this frame: { target, point } (pure, tested per tactic).
export function wingIntent(w, tactic, b) {
  const p = b.player, foes = b.ships.filter(s => s.team === 'enemy' && s.hull > 0);
  if (tactic === 'attack') {
    const t = (b.playerTarget && b.playerTarget.hull > 0 && b.playerTarget.team === 'enemy') ? b.playerTarget : nearest(p, foes, FREE_RANGE);
    return { target: t, point: t || wingSlot(p, w) };
  }
  if (tactic === 'hold') {
    const a = b.anchor || p, t = nearest(a, foes, HOLD_GUARD);
    return { target: t, point: t || { x: a.x + Math.cos(b.time * .3 + w.slot * 1.7) * 160, y: a.y + 30 + 12 * w.slot, z: a.z + Math.sin(b.time * .3 + w.slot * 1.7) * 160 } };
  }
  if (tactic === 'free') { const t = nearest(w, foes, FREE_RANGE); return { target: t, point: t || wingSlot(p, w) }; }
  // follow: stay in formation, engage only what threatens the player
  const t = nearest(p, foes, FOLLOW_GUARD);
  return { target: t, point: t && dist(t, p) < FOLLOW_GUARD * .8 ? t : wingSlot(p, w) };
}
// Enemy AI: chase the nearest ally (player weighted), break off when too close.
// b.relation(a, t) (shared server battles only, server/space-patrol.js): who may target whom. When unset (every client
// battle), enemies hunt the ally team as before.
export function enemyIntent(e, b) {
  const allies = b.relation ? b.ships.filter(s => s.hull > 0 && b.relation(e, s)) : b.ships.filter(s => s.team === 'ally' && s.hull > 0);
  let best = null, bd = 2200;
  for (const a of allies) { const d = dist(e, a) * (a.kind === 'player' ? .8 : 1); if (d < bd) { bd = d; best = a; } }
  if (e.flee) return { target: null, point: e.flee };   // capital battle lost: escorts scatter (capital-battle.mjs)
  if (!best) return { target: null, point: e.home || e };
  if (e.evade > 0) return { target: best, point: { x: e.x + e.dir.x * 300 + (e.uid % 2 ? 120 : -120), y: e.y + 80, z: e.z + e.dir.z * 300 } };
  return { target: best, point: { x: best.x + (best.dir?.x || 0) * 60, y: best.y + (best.dir?.y || 0) * 60, z: best.z + (best.dir?.z || 0) * 60 } };
}

// Goal ships (Dec 27 2026, space Conquest: client/space/space-conquest.mjs): AI on either side that fights FOR a control
// beacon instead of following the player (allies) or hunting from a patrol home (enemies). s.goal = {x,y,z}: engage the
// nearest hostile within GOAL_AGGRO of the ship or of its beacon, otherwise circle the beacon (inside its capture ring).
export const GOAL_AGGRO = 900, GOAL_ORBIT = 170;
export function goalIntent(s, b) {
  const g = s.goal || s.home || s;   // militia without an order hold where they dropped in (never the player's formation)
  let best = null, bd = GOAL_AGGRO;
  for (const o of b.ships) {
    if (o.hull <= 0 || o.team === s.team || o.remotePatrol || o.peerFoe || (o.team !== 'ally' && o.team !== 'enemy')) continue;
    const d = Math.min(dist(o, s), dist(o, g) + 150) * (o.kind === 'player' ? .85 : 1);
    if (d < bd) { bd = d; best = o; }
  }
  if (best) return { target: best, point: best };
  const a = b.time * .22 + (s.uid % 7) * .9, r = GOAL_ORBIT + (s.uid % 3) * 40;
  return { target: null, point: { x: g.x + Math.cos(a) * r, y: g.y + 25 * Math.sin(a * 1.7), z: g.z + Math.sin(a) * r } };
}

// ---------- damage ----------
export function applyDamage(s, dmg) {
  const n = Math.max(0, dmg), soak = Math.min(s.shield, n);
  s.shield -= soak; s.hull = Math.max(0, s.hull - (n - soak)); s.lastHit = 0;
  return s.hull <= 0;
}
export const SHIELD_REGEN_DELAY = 4, SHIELD_REGEN = .06;   // fraction of max per second

// Lead a moving target for a projectile of speed v (first-order intercept).
export function leadPoint(from, t, v) {
  const tv = t.vel || { x: 0, y: 0, z: 0 };
  const dx = t.x - from.x, dy = t.y - from.y, dz = t.z - from.z;
  const time = Math.min(2, len(dx, dy, dz) / v);
  return { x: t.x + tv.x * time, y: t.y + tv.y * time, z: t.z + tv.z * time };
}
// Auto-aim: best enemy within a cone ahead of the player (cosine >= coneCos) and in range.
export function aimAssist(player, ships, range, coneCos = .9) {
  let best = null, bs = -Infinity;
  for (const s of ships) {
    if (s.team !== 'enemy' || s.hull <= 0) continue;
    const d = dist(player, s); if (d > range * 1.15) continue;
    const c = dot(player.dir, norm({ x: s.x - player.x, y: s.y - player.y, z: s.z - player.z }));
    if (c < coneCos) continue;
    const score = c * 2 - d / range;
    if (score > bs) { bs = score; best = s; }
  }
  return best;
}
// Segment-sphere test for fast bolts.
export function segHit(a, b, c, r) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp(((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / l2, 0, 1);
  return len(a.x + abx * t - c.x, a.y + aby * t - c.y, a.z + abz * t - c.z) <= r;
}

// ---------- hull hitboxes (Dec 9, 2026: "my hits were not registering") ----------
// Bolts used to test a class sphere (fighter 11 m, gunship 16 m …) while the drawn hulls are 13–72 m long and up to 38 m
// wide, so shots that visibly struck a freighter's bow, a skiff's wingtip or a dreadnought's flank passed through.
// Now every ship with a model is an oriented box of its real size, posed exactly like drawModels() poses the mesh
// (Matrix4.lookAt along s.dir with world up, no roll; the GLBs are centred with the nose at −Z). [W, H, L] in metres from
// the baked GLBs (client/assets/space/ships/ships.glb + races/*.glb; space-combat-core.test.mjs re-reads the files).
// Ships without a model (CB1, unknown ids) keep the class sphere. Same code on the client and in server/space-patrol.js.
export const HULL_DIMS = Object.freeze({
  talon: [15.2, 4, 15], raptor: [7.9, 3, 16], prospector: [10.8, 4.6, 26], warden: [13.7, 7.1, 27], mender: [21.9, 21.9, 20], vanguard: [38.3, 9.5, 30], striker: [10.8, 5.7, 18], zenith: [15.9, 15.3, 34],
  'cor-skiff': [24.3, 4.7, 13], 'cor-brute': [27.9, 8.1, 20], 'rai-dart': [7.2, 4.5, 15], 'rai-hex': [16.3, 4, 16], 'syn-lancer': [16.5, 4.7, 16], 'syn-dread': [32.7, 6, 30],
  'vorr-stinger': [14, 3.1, 14], 'vorr-reaver': [24, 26.1, 24], 'lattice-drone': [10.9, 4.3, 12], 'lattice-sentinel': [30, 3, 30],
  'frt-star': [29.4, 12.6, 66], 'frt-bulk': [32.6, 15.5, 46], 'frt-felipe': [27.8, 27.8, 50], 'frt-old': [37.3, 15.6, 54], 'frt-flatbed': [38.2, 14.3, 72], 'frt-rigger': [60, 39, 46.7],
});
// wingmen fly their class's hull (same map as space-ship-models.mjs ALLY_MODEL)
const MIN_HALF = 3.5;
export const ALLY_HULL = Object.freeze({ fighter: 'talon', interceptor: 'raptor', gunship: 'warden', support: 'mender' });
export const hullOf = s => s.hullId || (s.kind === 'enemy' ? s.type : s.kind === 'wing' ? ALLY_HULL[s.cls] : null);
// Segment a→b against ship s (box of its hull, or its sphere) inflated by pad. Returns the hit fraction 0..1 along a→b, or -1.
export function hullHit(a, b, s, pad = 2) {
  const dims = HULL_DIMS[hullOf(s)], f = s.dir;
  if (!dims || !f) { const r = (s.radius || 11) + pad; return segHit(a, b, s, r) ? segT(a, b, s) : -1; }
  // basis exactly as Matrix4.lookAt(P, P + dir, UP): z = -dir, x = up × z, y = z × x
  const zl = len(f.x, f.y, f.z) || 1, zx = -f.x / zl, zy = -f.y / zl, zz = -f.z / zl;
  let xx = zz, xz = -zx, xl = Math.hypot(xx, xz); if (xl < 1e-4) { xx = 1; xz = 0; xl = 1; }
  xx /= xl; xz /= xl; const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  const rx = a.x - s.x, ry = a.y - s.y, rz = a.z - s.z, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const o = [rx * xx + rz * xz, rx * yx + ry * yy + rz * yz, rx * zx + ry * zy + rz * zz], d = [dx * xx + dz * xz, dx * yx + dy * yy + dz * yz, dx * zx + dy * zy + dz * zz];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const h = Math.max(dims[k] / 2, MIN_HALF) + pad;   // thin hulls (a 4 m tall skiff) keep a fair slab
    if (Math.abs(d[k]) < 1e-9) { if (o[k] < -h || o[k] > h) return -1; continue; }
    let u = (-h - o[k]) / d[k], v = (h - o[k]) / d[k]; if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return -1;
  }
  return t0;
}
function segT(a, b, c) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz || 1;
  return clamp(((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / l2, 0, 1);
}
// kill switch for the box test (the client sets it from ?spacehits=0; the shared server never does)
export const HITS = { box: true };

// ---------- battle ----------
export const BOLT_SPEED = BOLT_SPEED_, MISSILE_SPEED = 650, MAX_BOLTS = 180, MAX_ENEMIES = 10;
const RADIUS = { fighter: 11, interceptor: 9, gunship: 16, support: 13 };
export function createBattle() {
  return { time: 0, ships: [], bolts: [], events: [], player: null, playerTarget: null, anchor: null, uid: 1, tactic: 'follow', rewards: { credits: 0, xp: 0 } };
}
function ship(b, o) {
  const s = { uid: b.uid++, vel: { x: 0, y: 0, z: 0 }, dir: o.dir || { x: 0, y: 0, z: -1 }, cool: (b.uid % 7) * .04, lastHit: 99, evade: 0, specialCd: 0,
    radius: RADIUS[o.cls] || 11, ...o };
  s.hull = s.maxHull; s.shield = s.maxShield; b.ships.push(s); return s;
}
export function setPlayer(b, flight, loadout, vit) {
  let p = b.player;
  if (!p) { p = b.player = ship(b, { kind: 'player', team: 'ally', cls: loadout.cls, maxHull: loadout.maxHull, maxShield: loadout.maxShield, dps: loadout.dps, rate: loadout.rate, range: loadout.range }); }
  Object.assign(p, { cls: loadout.cls, maxHull: loadout.maxHull, maxShield: loadout.maxShield, dps: loadout.dps, rate: loadout.rate, range: loadout.range, radius: RADIUS[loadout.cls] + 2 });
  if (vit) { p.hull = Math.min(vit.hull, p.maxHull); p.shield = Math.min(vit.shield, p.maxShield); }
  syncPlayer(b, flight, 0);
  return p;
}
export function syncPlayer(b, f, dt) {
  const p = b.player; if (!p || !f) return;
  const d = { x: Math.sin(f.yaw) * Math.cos(f.pitch), y: Math.sin(f.pitch), z: -Math.cos(f.yaw) * Math.cos(f.pitch) };
  if (dt > 0) p.vel = { x: (f.x - p.x) / dt, y: (f.y - p.y) / dt, z: (f.z - p.z) / dt };
  if (dt > 0 && len(p.vel.x, p.vel.y, p.vel.z) > 3000) p.vel = { x: d.x * f.speed, y: d.y * f.speed, z: d.z * f.speed };
  p.x = f.x; p.y = f.y; p.z = f.z; p.dir = d; p.speed = f.speed;
}
export function addWing(b, o, slot) {
  const p = b.player, at = o && o.raccoon ? raccoonSlot(p, o.rslot) : formationSlot(p, slot);
  return ship(b, { kind: 'wing', team: 'ally', slot, x: at.x, y: at.y, z: at.z, dir: { ...p.dir }, ...o });
}
export function spawnPatrol(b, zoneOrId, level = 1, seed = 1, near = null) {
  const z = typeof zoneOrId === 'string' ? ZONES.find(x => x.id === zoneOrId) : zoneOrId; if (!z) return [];
  const types = patrolFor(z.id, level, seed), r = rng(seed * 13 + 5), lv = 1 + .08 * Math.max(0, level - z.minLevel), out = [];
  const c = near || z;
  for (const id of types) {
    if (b.ships.filter(s => s.team === 'enemy' && !s.turret).length >= MAX_ENEMIES) break;
    const e = ENEMIES[id], a = r() * Math.PI * 2, R = 700 + r() * 300;
    const at = { x: c.x + Math.cos(a) * R, y: c.y + (r() - .5) * 160, z: c.z + Math.sin(a) * R };
    out.push(ship(b, { kind: 'enemy', team: 'enemy', type: id, faction: e.faction, cls: e.cls, x: at.x, y: at.y, z: at.z, home: { x: c.x, y: c.y, z: c.z },
      maxHull: Math.round(e.hull * lv), maxShield: Math.round(e.shield * lv), dps: e.dps * 1.15 * lv, speed: e.speed, turn: 1.25 * CLASSES[e.cls].turn,
      range: CLASSES[e.cls].range * .8, rate: Math.max(2, CLASSES[e.cls].rate - 2), credits: Math.round(e.credits * lv), xp: Math.round(e.xp * lv),
      dir: norm({ x: (b.player?.x ?? c.x) - at.x, y: 0, z: (b.player?.z ?? c.z) - at.z }) }));
  }
  return out;
}
// Capital-ship turret (Dec 10 2026, capital-battle.mjs): an enemy 'ship' pinned to a flagship hardpoint. Turrets swivel,
// lead and miss like every AI gunner (skill 1.35: big guns are sloppier against fighters), don't count toward MAX_ENEMIES,
// and are drawn by the flagship renderer (capPart), not Space War.
export const TURRET = Object.freeze({ hull: 160, shield: 0, dps: 9, rate: 1.1, range: 1300, turn: 1.6, skill: 1.35, credits: 30, xp: 12 });
export function addTurret(b, o) {
  return ship(b, { kind: 'enemy', team: 'enemy', type: 'cap-turret', cls: 'gunship', turret: true, capPart: true, maxHull: TURRET.hull, maxShield: TURRET.shield, dps: TURRET.dps,
    speed: 0, turn: TURRET.turn, range: TURRET.range, rate: TURRET.rate, skill: TURRET.skill, credits: TURRET.credits, xp: TURRET.xp, radius: 14, dir: { x: 0, y: 1, z: 0 }, ...o });
}
// Explicit ship list (race fleets, convoys): same stats path as patrols. Returns the ships spawned.
// opt (space Conquest, Dec 27 2026): team 'ally' = militia (kind 'ally', own cap MAX_ALLY_AI, never paid for or credited);
// scale = stat multiplier for battle-rating matchmaking (default 1: every other caller keeps the unscaled ship).
export const MAX_ALLY_AI = 6;
export function spawnTypes(b, types, near, level = 1, seed = 1, opt = {}) {
  const r = rng(seed * 7 + 3), out = [], ally = opt.team === 'ally';
  for (const id of types) {
    const e = ENEMIES[id]; if (!e) continue;
    if (!ally && b.ships.filter(s => s.team === 'enemy' && !s.turret).length >= MAX_ENEMIES) break;
    if (ally && b.ships.filter(s => s.kind === 'ally' && s.hull > 0).length >= MAX_ALLY_AI) break;
    const a = r() * Math.PI * 2, R = 260 + r() * 240, at = { x: near.x + Math.cos(a) * R, y: near.y + (r() - .5) * 120, z: near.z + Math.sin(a) * R };
    const lv = Math.max(.5, Math.min(3, +opt.scale || 1));
    out.push(ship(b, { kind: ally ? 'ally' : 'enemy', team: ally ? 'ally' : 'enemy', type: id, faction: e.faction, cls: e.cls, x: at.x, y: at.y, z: at.z, home: { x: near.x, y: near.y, z: near.z },
      maxHull: Math.round(e.hull * lv), maxShield: Math.round(e.shield * lv), dps: e.dps * 1.15 * lv, speed: e.speed, turn: 1.25 * CLASSES[e.cls].turn, range: CLASSES[e.cls].range * .8, rate: Math.max(2, CLASSES[e.cls].rate - 2),
      credits: ally ? 0 : Math.round(e.credits * lv), xp: ally ? 0 : Math.round(e.xp * lv), dir: norm({ x: (b.player?.x ?? near.x) - at.x, y: 0, z: (b.player?.z ?? near.z) - at.z }) }));
  }
  return out;
}
// ---------- AI gunnery (Dec 10 2026; Derrik: "AI are aiming too well, they should miss a few more shots") ----------
// Before: perfect first-order lead + a tiny fixed wobble, so pirates landed ~90 % of bolts on a weaving pilot.
// Now every AI gun (pirates, wingmen, server shells, capital-ship turrets) aims like a person:
//  - reaction delay: a fresh target is tracked for `react` seconds before the first shot;
//  - lagged velocity estimate: the lead uses the target's velocity as the gunner last read it (smoothed), so a
//    jinking pilot is led to where it WAS going, and the lead time itself is misjudged by up to ±leadErr;
//  - aim error (radians, ~normal) that grows with range, with how hard the target is turning across the sight
//    line and with the gunner's skill (`s.skill`: 1 = basic pirate; < 1 steadier, > 1 sloppier);
//  - flinch: now and then a shot goes wide (`flinch` chance, ×flinchK error).
// Tuned with /workspace/work/cap/hitsim.mjs → basic pirates land ~30–40 % at mid range on a weaving pilot (test band
// 25–45 %). `?aimfix=0` (client) / SPACE_AIMFIX=0 (server) = the old deterministic wobble.
export const AIM = { on: true, react: [.35, .8], track: 3.8, leadErr: .1, base: .003, rangeK: .003, near: 8, turnK: .15, crossK: .01, flinch: .14, flinchK: 3.5, rand: Math.random };
const gauss = () => { const r = AIM.rand; return (r() + r() + r() + r() - 2) * 1.73; };   // ~N(0,1), bounded ±3.5
export function aiAim(s, t, speed, dt = 0) {
  const tv = t.vel || { x: 0, y: 0, z: 0 };
  if (!s.tv || s.tvFor !== t) { s.tv = { x: tv.x * .5, y: tv.y * .5, z: tv.z * .5 }; s.tvFor = t; }
  const d = dist(s, t), time = Math.min(2, d / speed) * (1 + AIM.leadErr * (AIM.rand() * 2 - 1));
  const aim = { x: t.x + s.tv.x * time, y: t.y + s.tv.y * time, z: t.z + s.tv.z * time };
  // how far the target's real motion strays from the gunner's estimate, as an angle seen from the gun
  const miss = len(tv.x - s.tv.x, tv.y - s.tv.y, tv.z - s.tv.z) * time / Math.max(60, d);
  // crossing speed: how fast the target sweeps across the sight (rad/s); a hard crosser is hard to track
  const u = norm({ x: t.x - s.x, y: t.y - s.y, z: t.z - s.z }), along = dot(tv, u);
  const cross = len(tv.x - u.x * along, tv.y - u.y * along, tv.z - u.z * along) / Math.max(60, d);
  const sk = s.skill ?? (s.team === 'ally' ? .8 : 1);
  let sigma = (AIM.base + AIM.rangeK * d / 600 + AIM.near / Math.max(60, d) + AIM.turnK * miss + AIM.crossK * cross) * sk;
  if (AIM.rand() < AIM.flinch * sk) sigma *= AIM.flinchK;
  return { aim, sigma };
}
// called every AI step: the gunner's read of the target's velocity catches up at `track` per second
function aiTrack(s, t, dt) {
  if (!t) { s.tvFor = null; return; }
  const tv = t.vel || { x: 0, y: 0, z: 0 };
  if (!s.tv || s.tvFor !== t) { s.tv = { x: tv.x * .5, y: tv.y * .5, z: tv.z * .5 }; s.tvFor = t; s.react = AIM.react[0] + AIM.rand() * (AIM.react[1] - AIM.react[0]); }
  const k = clamp(AIM.track * dt, 0, 1);
  s.tv.x += (tv.x - s.tv.x) * k; s.tv.y += (tv.y - s.tv.y) * k; s.tv.z += (tv.z - s.tv.z) * k;
  if (s.react > 0) s.react -= dt;
}
function fire(b, s, target, opts = {}) {
  if (b.bolts.length >= MAX_BOLTS) return;
  const kind = opts.kind && opts.kind !== 'bolt' && WEAPON_TYPES[opts.kind]?.speed ? opts.kind : null;
  const speed = opts.missile ? MISSILE_SPEED : kind ? WEAPON_TYPES[kind].speed : BOLT_SPEED;
  const ai = AIM.on && target && s.kind !== 'player' && !s.shell && opts.spread === undefined && !opts.missile;   // server wing shells keep the old wobble (their pose is the client's)
  const A = ai ? aiAim(s, target, speed) : null;
  let aim = A ? A.aim : target ? leadPoint(s, target, speed) : { x: s.x + s.dir.x * 100, y: s.y + s.dir.y * 100, z: s.z + s.dir.z * 100 };
  let d = norm({ x: aim.x - s.x, y: aim.y - s.y, z: aim.z - s.z });
  if (A) d = norm({ x: d.x + gauss() * A.sigma, y: d.y + gauss() * A.sigma, z: d.z + gauss() * A.sigma });
  else {
    const spread = opts.spread ?? (s.kind === 'player' ? .006 : s.team === 'ally' ? .018 : .028);   // wingmen a little steadier than pirates
    const j = (k) => (Math.sin(b.time * 91.7 + s.uid * 13.1 + k) * spread);
    d = norm({ x: d.x + j(1), y: d.y + j(2), z: d.z + j(3) });
  }
  const dmg = opts.dmg ?? s.dps / s.rate;
  const reach = Math.min(opts.missile ? speed * 3.2 : s.range * 1.2, b.maxRange || Infinity);   // b.maxRange: shared-server cap
  b.bolts.push({ x: s.x + d.x * (s.radius + 4), y: s.y + d.y * (s.radius + 4), z: s.z + d.z * (s.radius + 4), d, speed, dmg, team: s.team, from: s.uid,
    life: reach / speed, missile: !!opts.missile, target: opts.missile ? target : null, ...(kind && { kind }), ...(kind === 'acid' && { dot: s.dps * WEAPON_TYPES.acid.dotK }), ...(b.relation && { owner: s }) });
}
// hostile test shared by bolts, splash and beams (server: b.relation; client: teams)
const hostileTo = (b, owner, team, s) => s.hull > 0 && (b.relation ? b.relation(owner, s) : s.team !== team);
const amp = s => s.corrode > 0 ? 1 + WEAPON_TYPES.acid.amp : 1;
// the continuous beam: called every step while it exists (heat cools when the trigger is up)
function beam(b, p, input, lockedTarget) {
  const T = WEAPON_TYPES.beam, dt = b.dt || 0;
  p.heat = p.heat || 0;
  if (p.overheat && p.heat <= T.resume) p.overheat = false;
  const on = !!input.fire && !p.overheat && p.hull > 0 && !(p.jam > 0);
  if (!on) { p.heat = Math.max(0, p.heat - T.cool * dt); p.beamOn = false; return; }
  p.heat = Math.min(1, p.heat + dt / T.heatS); if (p.heat >= 1) { p.overheat = true; b.events.push({ type: 'overheat', by: p.uid }); }
  p.beamOn = true;
  const range = Math.min(p.range * T.rangeK, b.maxRange || Infinity);
  // gentle magnetism onto the assisted / locked ship in a narrow cone (the bolt guns lead their target the same way)
  let dir = p.dir;
  const t = lockedTarget?.hull > 0 ? lockedTarget : b.assist && p === b.player ? b.assist : aimAssist(p, b.ships, range, T.cone);
  if (t && dist(p, t) < range) { const to = norm({ x: t.x - p.x, y: t.y - p.y, z: t.z - p.z }); if (dot(to, p.dir) > T.cone) dir = to; }
  const a = { x: p.x + dir.x * (p.radius + 3), y: p.y + dir.y * (p.radius + 3), z: p.z + dir.z * (p.radius + 3) }, e = { x: p.x + dir.x * range, y: p.y + dir.y * range, z: p.z + dir.z * range };
  let hit = null, ht = 2;
  for (const s of b.ships) { if (s === p || !hostileTo(b, p, p.team, s)) continue; const k = hullHit(a, e, s, 1.5); if (k >= 0 && k < ht) { ht = k; hit = s; } }
  const contact = input.sceneContact;
  const propT = contact && p === b.player ? hullHit(a, e, contact, 0) : -1;
  const propHit = propT >= 0 && propT < ht;
  if (propHit) { hit = null; ht = propT; b.events.push({ type: 'sceneContact', id: contact.id }); }
  const end = (hit || propHit) ? { x: a.x + (e.x - a.x) * ht, y: a.y + (e.y - a.y) * ht, z: a.z + (e.z - a.z) * ht } : e;
  (b.beams ||= []).push({ a, e: end, from: p.uid, team: p.team, hit: !!hit || propHit, owner: p });
  if (!hit) return;
  p.beamAcc = (p.beamAcc || 0) + dt; p.beamDmg = (p.beamDmg || 0) + (hit.remotePatrol ? 0 : p.dps * dt * amp(hit));
  if (!hit.remotePatrol) { const dead = applyDamage(hit, p.dps * dt * amp(hit)); if (dead) { b.events.push({ type: 'hit', ship: hit, at: end, team: p.team, damage: p.beamDmg, by: p.uid, kind: 'beam' }); p.beamDmg = 0; p.beamAcc = 0; kill(b, hit, p.uid); return; } }
  if (p.beamAcc >= .1) {   // report the beam's damage as ~10 hit events a second (flashes, server `dealt`, fight joins)
    b.events.push({ type: 'hit', ship: hit, at: end, team: p.team, damage: p.beamDmg, by: p.uid, kind: 'beam', ...(hit.remotePatrol && { predicted: true }) });
    p.beamAcc = 0; p.beamDmg = 0;
  }
}
function steer(s, point, dt, speedCap) {
  const want = norm({ x: point.x - s.x, y: point.y - s.y, z: point.z - s.z });
  const k = clamp((s.turn || 1.4) * dt, 0, 1);
  s.dir = norm({ x: s.dir.x + (want.x - s.dir.x) * k, y: s.dir.y + (want.y - s.dir.y) * k, z: s.dir.z + (want.z - s.dir.z) * k });
  const d = dist(s, point);
  const v = clamp(speedCap ?? s.speed, 40, 900) * clamp(d / 160, .35, 1);
  s.vel = { x: s.dir.x * v, y: s.dir.y * v, z: s.dir.z * v };
}
// Raccoon escorts (Dec 27 2026): steer() arrives by slowing with distance, so at cruise a formation ship settles ~100 m
// behind its slot (v = cap·d/160 only matches the player's speed there) and the small raccoon hulls were never on screen.
// Feed the player's speed forward instead: aim a little ahead of the slot and close the along-track error.
export function escortSteer(s, slot, p, dt) {
  const ps = p.speed || 0, pd = p.dir || { x: 0, y: 0, z: -1 }, L = Math.max(60, ps * .6);
  const want = norm({ x: slot.x + pd.x * L - s.x, y: slot.y + pd.y * L - s.y, z: slot.z + pd.z * L - s.z });
  const k = clamp((s.turn || 1.4) * 1.6 * dt, 0, 1);
  s.dir = norm({ x: s.dir.x + (want.x - s.dir.x) * k, y: s.dir.y + (want.y - s.dir.y) * k, z: s.dir.z + (want.z - s.dir.z) * k });
  const ex = slot.x - s.x, ey = slot.y - s.y, ez = slot.z - s.z, along = ex * pd.x + ey * pd.y + ez * pd.z;
  const lat = len(ex - pd.x * along, ey - pd.y * along, ez - pd.z * along);
  const v = clamp(ps + along * 1.8 + lat * .8, 40, Math.max(s.speed || 300, ps * 1.6));
  s.vel = { x: s.dir.x * v, y: s.dir.y * v, z: s.dir.z * v };
}
function separate(b, s, dt) {
  for (const o of b.ships) {
    if (o === s || o.hull <= 0 || o.team !== s.team || o.remotePatrol || o.shell) continue;
    const dx = s.x - o.x, dy = s.y - o.y, dz = s.z - o.z, d = len(dx, dy, dz), R = s.raccoon || o.raccoon ? 16 : 34;   // small raccoon ships fly a tight echelon
    if (d > 0 && d < R) { const k = (R - d) / d * 2.5 * dt; s.x += dx * k; s.y += dy * k; s.z += dz * k; }
  }
}
function avoidBodies(s) {
  for (const body of BODIES) {
    if (!body.margin) continue;
    const dx = s.x - body.x, dy = s.y - body.y, dz = s.z - body.z, d = len(dx, dy, dz), m = body.radius + body.margin;
    if (d < m) { const k = m / (d || 1); s.x = body.x + dx * k; s.y = body.y + dy * k; s.z = body.z + dz * k; }
  }
}
export function firePilot(b, p, input, lockedTarget = b.playerTarget) {
  if (p && p.hull > 0) {
    const assist = aimAssist(p, b.ships, p.range);
    if (p === b.player) b.assist = assist;
    const wt = p.wtype && WEAPON_TYPES[p.wtype] && WEAPONS.on ? p.wtype : 'bolt';
    if (wt === 'beam') beam(b, p, input, lockedTarget && dot(p.dir, norm({ x: lockedTarget.x - p.x, y: lockedTarget.y - p.y, z: lockedTarget.z - p.z })) > .8 ? lockedTarget : null);
    else if (input.fire && p.cool <= 0 && !(p.jam > 0)) {
      const t = assist || (lockedTarget && dot(p.dir, norm({ x: lockedTarget.x - p.x, y: lockedTarget.y - p.y, z: lockedTarget.z - p.z })) > .8 ? lockedTarget : null);
      const over = p.over > 0 ? 2 : 1, T = WEAPON_TYPES[wt];
      fire(b, p, t, { dmg: p.dps / p.rate * (over > 1 ? 1.15 : 1) * (input.dmgScale || 1) * (T.directK || 1), kind: wt }); p.cool = 1 / (p.rate * over);
      b.events.push({ type: 'shot', kind: wt, by: p.uid }); b.shots = (b.shots || 0) + 1;
    }
    if (input.special && p.specialCd <= 0) {
      const tgt = lockedTarget || assist || nearest(p, b.ships.filter(s => s.team === 'enemy'), 1500);
      const c = CLASSES[p.cls];
      if (c.special === 'overdrive') p.over = 4;
      else if (c.special === 'missiles') { if (tgt) { fire(b, p, tgt, { missile: true, dmg: p.dps * 1.6 }); fire(b, p, tgt, { missile: true, dmg: p.dps * 1.6, spread: .08 }); } }
      else if (c.special === 'barrage') for (let i = 0; i < 9; i++) fire(b, p, tgt, { dmg: p.dps * .45, spread: .07 + i * .002 });
      else if (c.special === 'repair') for (const o of b.ships) if (o.team === 'ally' && o.hull > 0 && dist(o, p) < 600) { o.hull = Math.min(o.maxHull, o.hull + o.maxHull * .35); o.shield = o.maxShield; }
      p.specialCd = c.cd; b.events.push({ type: 'special', id: c.special });
    }
  }
}
// Player input: { fire, special, target (ship or null) }. Returns events since last step.
export function stepBattle(b, dt, input = {}) {
  dt = clamp(dt, 0, .08); b.time += dt; b.events = []; b.dt = dt; b.beams = [];
  const p = b.player;
  // acid: damage over time + corrosion (no shield regen, +20 % damage taken), ticked here, reported every .25 s
  for (const s of b.ships) {
    if (s.corrode > 0) s.corrode = Math.max(0, s.corrode - dt);
    const ac = s.acid; if (!ac || s.hull <= 0 || s.remotePatrol) continue;
    const d = ac.dps * Math.min(dt, ac.t); ac.t -= dt; ac.acc = (ac.acc || 0) + d; ac.tick = (ac.tick || 0) + dt;
    const dead = applyDamage(s, d);
    if (dead || ac.tick >= .25 || ac.t <= 0) { b.events.push({ type: 'hit', ship: s, at: { x: s.x, y: s.y, z: s.z }, team: ac.team, damage: ac.acc, by: ac.by, kind: 'acid', dot: true }); ac.acc = 0; ac.tick = 0; }
    if (dead) kill(b, s, ac.by);
    if (ac.t <= 0 || dead) s.acid = null;
  }
  if (input.target !== undefined) b.playerTarget = input.target;
  if (b.playerTarget && b.playerTarget.hull <= 0) b.playerTarget = null;
  for (const s of b.ships) {
    if (s.hull <= 0 || s.remotePatrol) continue;
    if (s.shell) { s.cool -= dt; continue; }   // server wing shells (space-patrol.js): pose from presence, fired by the server, no AI
    s.cool -= dt; s.specialCd = Math.max(0, s.specialCd - dt); s.lastHit += dt; s.evade = Math.max(0, s.evade - dt); s.over = Math.max(0, (s.over || 0) - dt);
    if (s.lastHit > SHIELD_REGEN_DELAY && !(s.corrode > 0)) s.shield = Math.min(s.maxShield, s.shield + s.maxShield * SHIELD_REGEN * dt);
    if (s.jam > 0) s.jam = Math.max(0, s.jam - dt);   // weapons jammed by a component crit (space Conquest)
    if (s.kind === 'player') continue;
    const intent = s.goal || s.kind === 'ally' ? goalIntent(s, b) : s.team === 'ally' ? wingIntent(s, b.tactic, b) : enemyIntent(s, b);
    s.target = intent.target;
    if (s.turret) {   // capital-ship turret (capital-battle.mjs): fixed on the hull, swivels toward its target, never moves
      s.vel = { x: 0, y: 0, z: 0 };
      if (s.target) { const want = norm({ x: s.target.x - s.x, y: s.target.y - s.y, z: s.target.z - s.z }), k = clamp((s.turn || 1) * dt, 0, 1); s.dir = norm({ x: s.dir.x + (want.x - s.dir.x) * k, y: s.dir.y + (want.y - s.dir.y) * k, z: s.dir.z + (want.z - s.dir.z) * k }); }
    } else {
    const chasing = intent.point === intent.target && intent.target;
    // in formation, match the player's speed; chasing, close in but don't ram
    const cap = !chasing && s.team === 'ally' ? Math.max(120, (p?.speed || 0) * 1.15 + dist(s, intent.point) * .9) : s.speed;
    const standoff = chasing ? { x: intent.point.x - s.dir.x * 140, y: intent.point.y - s.dir.y * 140, z: intent.point.z - s.dir.z * 140 } : intent.point;
    if (!chasing && s.raccoon && p && (p.speed || 0) > 40) escortSteer(s, intent.point, p, dt);   // raccoons hold their wingtip slot
    else steer(s, standoff, dt, cap);
    s.x += s.vel.x * dt; s.y += s.vel.y * dt; s.z += s.vel.z * dt;
    separate(b, s, dt); avoidBodies(s);
    if (s.team === 'enemy' && s.target && dist(s, s.target) < 90) s.evade = 1.1;
    }
    const t = s.target;
    if (AIM.on) aiTrack(s, t, dt);
    if (t && s.cool <= 0 && !(AIM.on && s.react > 0)) {
      const d = dist(s, t), c = dot(s.dir, norm({ x: t.x - s.x, y: t.y - s.y, z: t.z - s.z }));
      if (d < s.range && c > (s.team === 'ally' ? .8 : .86)) { fire(b, s, t); s.cool = 1 / s.rate; s.shotAt = b.time; s.shotT = t; b.events.push({ type: 'shot', ai: true, by: s.uid, ship: s }); }   // ai shot: muzzle flash on the client
    }
    if (s.cls === 'support' && s.specialCd <= 0) {   // drone repairs: patch the most damaged friend nearby
      const hurt = b.ships.filter(o => o.team === s.team && !o.remotePatrol && (!b.relation || o.group === s.group) && o.hull > 0 && o.hull < o.maxHull && dist(o, s) < 450).sort((a, c) => a.hull / a.maxHull - c.hull / c.maxHull)[0];
      if (hurt) { hurt.hull = Math.min(hurt.maxHull, hurt.hull + 14); s.specialCd = 6; b.events.push({ type: 'heal', ship: hurt, by: s }); }
    }
  }
  firePilot(b, p, input);
  // bolts
  const keep = [];
  for (const o of b.bolts) {
    if (o.missile && o.target && o.target.hull > 0) {
      const want = norm({ x: o.target.x - o.x, y: o.target.y - o.y, z: o.target.z - o.z }), k = clamp(3.2 * dt, 0, 1);
      o.d = norm({ x: o.d.x + (want.x - o.d.x) * k, y: o.d.y + (want.y - o.d.y) * k, z: o.d.z + (want.z - o.d.z) * k });
    }
    const a = { x: o.x, y: o.y, z: o.z };
    o.x += o.d.x * o.speed * dt; o.y += o.d.y * o.speed * dt; o.z += o.d.z * o.speed * dt; o.life -= dt;
    let hit = null, ht = 2;
    for (const s of b.ships) {
      if (s.hull <= 0 || (b.relation ? !b.relation(o.owner, s) : s.team === o.team)) continue;
      if (!HITS.box) { if (segHit(a, o, s, s.radius + (o.missile ? 6 : 2))) { hit = s; break; } continue; }
      const t = hullHit(a, o, s, o.missile ? 6 : 2.5); if (t >= 0 && t < ht) { ht = t; hit = s; }   // nearest hull along the path
    }
    const contact = input.sceneContact;
    if (contact && o.from === p?.uid && (!hit || HITS.box)) {
      const propT = hullHit(a, o, contact, 0);
      if (propT >= 0 && propT < ht) {
        b.events.push({ type: 'sceneContact', id: contact.id });
        continue; // local landmark swallows the effect; no damage, score, or actor result.
      }
    }
    if (hit) {
      if (ht <= 1) { o.x = a.x + (o.x - a.x) * ht; o.y = a.y + (o.y - a.y) * ht; o.z = a.z + (o.z - a.z) * ht; }   // impact point on the hull
      // a shared (server) ship: this bolt is only the local picture; the server's own bolt decides the damage and reports it
      // back as `dealt` (space-combat.mjs). Show the contact as a predicted spark instead of swallowing it silently.
      const at = { x: o.x, y: o.y, z: o.z }, T = o.kind && WEAPON_TYPES[o.kind];
      if (T?.splash || o.kind === 'acid') b.events.push({ type: 'burst', kind: o.kind, at, team: o.team, ...(hit.remotePatrol && { predicted: true }) });
      if (hit.remotePatrol) { b.events.push({ type: 'hit', predicted: true, ship: hit, at, team: o.team, damage: 0, by: o.from, kind: o.kind }); continue; }
      const dmg = o.dmg * amp(hit), dead = applyDamage(hit, dmg);
      b.events.push({ type: 'hit', ship: hit, at, team: o.team, damage: dmg, by: o.from, ...(o.kind && { kind: o.kind }) });
      if (o.kind === 'acid' && !dead) { const A = WEAPON_TYPES.acid; hit.acid = { dps: Math.max(o.dot || 0, hit.acid?.t > 0 ? hit.acid.dps : 0), t: A.dotS, by: o.from, team: o.team }; hit.corrode = A.dotS; }
      if (dead) kill(b, hit, o.from);
      if (T?.splash) for (const s2 of b.ships) {   // plasma burst: falloff damage to other hostile hulls nearby
        if (s2 === hit || s2.remotePatrol || !hostileTo(b, o.owner, o.team, s2)) continue;
        const d2 = dist(s2, at); if (d2 >= T.splash) continue;
        const sd = o.dmg * T.splashK * (1 - d2 / T.splash) * amp(s2), dd = applyDamage(s2, sd);
        b.events.push({ type: 'hit', ship: s2, at: { x: s2.x, y: s2.y, z: s2.z }, team: o.team, damage: sd, by: o.from, kind: 'plasma', splash: true });
        if (dd) kill(b, s2, o.from);
      }
      continue;
    }
    if (o.life > 0) keep.push(o);
  }
  b.bolts = keep;
  if (b.ships.some(s => s.hull <= 0 && s.kind !== 'player')) b.ships = b.ships.filter(s => s.hull > 0 || s.kind === 'player');
  return b.events;
}
function kill(b, s, by) {
  if (s.kind === 'enemy') {
    b.rewards.credits += s.credits; b.rewards.xp += s.xp;
    b.events.push({ type: 'kill', ship: s, by, credits: s.credits, xp: s.xp, at: { x: s.x, y: s.y, z: s.z } });
  } else if (s.kind === 'wing') b.events.push({ type: 'wingDown', ship: s, at: { x: s.x, y: s.y, z: s.z } });
  else if (s.kind === 'ally') b.events.push({ type: 'allyDown', ship: s, by, at: { x: s.x, y: s.y, z: s.z } });   // Conquest militia (never the player)
  else b.events.push({ type: 'playerDown', at: { x: s.x, y: s.y, z: s.z } });
}
export const enemiesLeft = b => b.ships.filter(s => s.team === 'enemy' && s.hull > 0).length;
// Death: small credit loss (10%, max 200), nothing permanent.
export const deathPenalty = credits => Math.min(200, Math.floor(Math.max(0, credits) * .1));
// Spread a kill's XP over the player (full) and every launched wingman that is alive (full; M&B style).
export function awardKill(save0, xp, wingUids) {
  const save = createSave(save0);
  save.xp += xp; save.kills += 1;
  for (const t of save.troops) if (wingUids.includes(t.uid)) t.xp = Math.min(99999, t.xp + xp);
  return save;
}

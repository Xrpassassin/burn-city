// Space Conquest (Dec 27 2026; Derrik: "take good ideas from … Conquest mode in the original Xbox Battlefront II as well as
// Mount and Blade Warband, Enlisted and War Thunder"). Pure rules shared by the runtime (space-conquest.mjs) and tests.
// No three.js, no DOM. Ideas only; nothing is copied from those games.
//
//  - Battlefront II Conquest: three control beacons (A ours, B neutral, C theirs), reinforcement tickets for each side,
//    capture by holding ships inside a beacon's ring (contested = frozen, more ships = faster), the side holding fewer
//    beacons bleeds tickets, every ship lost costs its side a ticket, you redeploy at a beacon you own, a side at 0
//    tickets loses (time cap: more tickets wins).
//  - Enlisted: when your ship goes down and a squadron wingman is still flying, you take over that wingman's ship at once
//    (they eject) instead of a long redeploy.
//  - Mount & Blade: your squadron is the army you bring; militia only fill the empty slots, so a bigger, better-trained
//    squadron fights more of the battle. Renown per battle comes from the server (war-battle-end).
//  - War Thunder: battle rating (BR) from your hull tier + pilot level picks the enemy roster and its stat scale; hits on
//    your bare hull can crit a component (engine: throttle capped; guns: jammed for a moment).
export const FIELD = Object.freeze({
  id: 'ashen-verge', name: 'Ashen Verge', system: 'burn', sector: 'burn-drift',   // sector: the server token's nominal war sector (practice-only, renown only)
  at: Object.freeze({ x: -5900, y: 250, z: -3100 }), promptR: 2600, leaveR: 5200,
  beacons: Object.freeze([
    Object.freeze({ id: 'A', name: 'Ember Relay', x: -5000, y: 150, z: -2200, start: 'ally' }),
    Object.freeze({ id: 'B', name: 'Verge Hub', x: -5900, y: 250, z: -3100, start: null }),
    Object.freeze({ id: 'C', name: 'Cinder Spire', x: -6800, y: 350, z: -4000, start: 'enemy' }),
  ]),
});
export const CQ = Object.freeze({
  tickets: 60, bleedS: 3, captureR: 320, rate: .2, crowdK: .35, maxCrowd: 4, maxS: 420,
  startS: 4,             // countdown before beacons start counting (both fleets drop in)
  aiEveryS: 2,           // commander re-picks goals
  reinforceS: 5,         // a side tops its AI back up at most this often
  critChance: .14, critMinDmg: 5, engineS: 6, jamS: 2.5, critCdS: 4, engineCap: .45,
});
const SIDES = ['ally', 'enemy'];
export const other = side => side === 'ally' ? 'enemy' : 'ally';
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- battle rating (War Thunder-style matchmaking) ----
// tier = ship-yard-core tierOf(hull) (1..3); level = Space War pilot level (1..12). BR 1.0 … 4.0 in half steps.
export function battleRating(tier = 1, level = 1) {
  const t = clamp(Math.round(+tier || 1), 1, 3), l = clamp(Math.round(+level || 1), 1, 12);
  return Math.min(4, t + Math.floor((l - 1) / 4) * .5);
}
// enemy roster per BR band: who drops in, how many fly at once, and a stat scale inside the band
export const ROSTERS = Object.freeze([
  Object.freeze({ upTo: 1.5, faction: 'corsairs', name: 'Rust Corsairs', pool: Object.freeze(['cor-skiff', 'cor-skiff', 'cor-brute', 'rai-dart']), alive: 4 }),
  Object.freeze({ upTo: 2.5, faction: 'raiders', name: 'Veil Raiders', pool: Object.freeze(['rai-dart', 'rai-dart', 'rai-hex', 'cor-brute']), alive: 5 }),
  Object.freeze({ upTo: 9, faction: 'syndicate', name: 'Iron Syndicate', pool: Object.freeze(['syn-lancer', 'syn-lancer', 'syn-dread', 'rai-hex']), alive: 6 }),
]);
export function matchFor(br) {
  const i = ROSTERS.findIndex(r => br <= r.upTo), r = ROSTERS[i < 0 ? ROSTERS.length - 1 : i];
  const lo = i <= 0 ? 1 : ROSTERS[i - 1].upTo + .5;
  return { ...r, br, scale: +(1 + .12 * Math.max(0, br - lo)).toFixed(2) };
}
// Mount & Blade: your squadron fills the friendly side first; militia take whatever slots are left (≥ 1)
export function militiaWanted(enemyAlive, wingsUp) { return clamp(enemyAlive - 1 - Math.min(3, Math.max(0, wingsUp | 0)), 1, 4); }
export const MILITIA = Object.freeze({ league: 'lea-escort', covenant: 'cov-escort' });
export const militiaType = faction => MILITIA[faction] || MILITIA.league;

// ---- battle state ----
export function createConquest({ bonus = 0 } = {}) {
  const T = CQ.tickets + clamp(Math.round(+bonus || 0), 0, 20);
  return { t: 0, over: null, tickets: { ally: T, enemy: T }, t0: { ally: T, enemy: T }, bleed: { ally: 0, enemy: 0 },
    beacons: FIELD.beacons.map(b => ({ id: b.id, own: b.start, p: b.start === 'ally' ? 1 : b.start === 'enemy' ? -1 : 0 })),
    caps: 0, kills: 0, deaths: 0, swaps: 0 };
}
export const beaconAt = id => FIELD.beacons.find(b => b.id === id) || null;
export const owned = (st, side) => st.beacons.filter(b => b.own === side).length;
// ships: [{ team: 'ally'|'enemy', x, y, z, me? }] → per beacon { ally, enemy, me }
export function presence(ships) {
  return FIELD.beacons.map(B => {
    const c = { ally: 0, enemy: 0, me: false };
    for (const s of ships) { if (s.team !== 'ally' && s.team !== 'enemy') continue; if (d3(s, B) <= CQ.captureR) { c[s.team]++; if (s.me) c.me = true; } }
    return c;
  });
}
// one step: capture progress, ownership changes, ticket bleed, time cap. Returns events.
export function stepConquest(st, dt, ships) {
  const ev = [];
  if (st.over) return ev;
  dt = clamp(+dt || 0, 0, .5); st.t += dt;
  if (st.t < CQ.startS) return ev;
  const pres = presence(ships);
  st.beacons.forEach((b, i) => {
    const c = pres[i], a = c.ally, e = c.enemy;
    b.contested = a > 0 && e > 0; b.who = a > 0 && !e ? 'ally' : e > 0 && !a ? 'enemy' : null; b.me = c.me;
    if (!b.who) return;
    const n = b.who === 'ally' ? a : e, k = CQ.rate * (1 + CQ.crowdK * (Math.min(CQ.maxCrowd, n) - 1)) * dt * (b.who === 'ally' ? 1 : -1);
    const before = b.own; b.p = clamp(b.p + k, -1, 1);
    // neutralise first (progress crosses 0), then capture at ±1
    if (b.own === 'ally' && b.p <= 0) b.own = null;
    if (b.own === 'enemy' && b.p >= 0) b.own = null;
    if (b.p >= 1) b.own = 'ally'; else if (b.p <= -1) b.own = 'enemy';
    if (b.own !== before) {
      if (b.own) { ev.push({ e: 'capture', id: b.id, side: b.own, me: b.own === 'ally' && c.me }); if (b.own === 'ally' && c.me) st.caps++; }
      else ev.push({ e: 'neutral', id: b.id, from: before });
    }
  });
  // bleed: the side holding fewer beacons loses 1 ticket per bleedS × the difference
  const diff = owned(st, 'ally') - owned(st, 'enemy');
  if (diff) {
    const lose = diff > 0 ? 'enemy' : 'ally';
    st.bleed[lose] += dt * Math.abs(diff) / CQ.bleedS;
    while (st.bleed[lose] >= 1) { st.bleed[lose] -= 1; st.tickets[lose] = Math.max(0, st.tickets[lose] - 1); }
  }
  checkOver(st, ev);
  if (!st.over && st.t >= CQ.maxS) end(st, ev, st.tickets.ally > st.tickets.enemy ? 'ally' : 'enemy', 'time');
  return ev;
}
function end(st, ev, win, why) { st.over = { win, why, at: st.t }; ev.push({ e: 'over', win, why }); }
function checkOver(st, ev) {
  if (st.over) return;
  if (st.tickets.enemy <= 0) end(st, ev, 'ally', 'tickets');
  else if (st.tickets.ally <= 0) end(st, ev, 'enemy', 'tickets');
}
// a ship of `side` was destroyed (AI, wingman or you): one ticket
export function loss(st, side, mine = false) {
  const ev = []; if (st.over || !SIDES.includes(side)) return ev;
  st.tickets[side] = Math.max(0, st.tickets[side] - 1);
  if (side === 'enemy' && mine) st.kills++;
  if (side === 'ally' && mine) st.deaths++;
  checkOver(st, ev); return ev;
}
// You went down. Enlisted first (a wingman's ship), then BFII redeploy at an owned beacon, else the battle is lost.
// wings: count of squadron wingmen still flying; from: where you died (nearest owned beacon to it).
export function onPlayerDown(st, wings, from) {
  const ev = loss(st, 'ally', true);
  if (st.over) return { mode: 'over', ev };
  if (wings > 0) { st.swaps++; return { mode: 'swap', ev }; }
  const at = spawnBeacon(st, 'ally', from);
  if (at) return { mode: 'respawn', at, ev };
  end(st, ev, 'enemy', 'routed'); return { mode: 'over', ev };
}
// nearest beacon owned by `side` to a point (respawn / reinforcement point); null when the side owns none
export function spawnBeacon(st, side, near) {
  let best = null, bd = Infinity;
  st.beacons.forEach((b, i) => { if (b.own !== side) return; const B = FIELD.beacons[i], d = near ? d3(near, B) : i; if (d < bd) { bd = d; best = B; } });
  return best;
}
// where a side's reinforcements drop in: an owned beacon nearest its own end of the field, else its end beacon's far side
export function dropPoint(st, side) {
  const home = side === 'ally' ? FIELD.beacons[0] : FIELD.beacons[FIELD.beacons.length - 1];
  const b = spawnBeacon(st, side, home); if (b) return { x: b.x, y: b.y, z: b.z };
  const away = side === 'ally' ? -1 : 1, d = FIELD.beacons[2], a = FIELD.beacons[0];
  const ux = (d.x - a.x), uz = (d.z - a.z), L = Math.hypot(ux, uz) || 1;
  return { x: home.x + ux / L * 900 * away, y: home.y + 120, z: home.z + uz / L * 900 * away };
}
// Commander: each AI ship of a side gets a beacon. Front line first (beacons it does not own, nearest its own end),
// one in three defends the owned beacon under attack (or holds B). Deterministic per (side, index, state).
export function aiGoal(st, side, i) {
  const order = side === 'ally' ? [0, 1, 2] : [2, 1, 0];
  const want = order.filter(k => st.beacons[k].own !== side);
  const threatened = order.filter(k => st.beacons[k].own === side && (st.beacons[k].who === other(side) || st.beacons[k].contested));
  let k;
  if (!want.length) k = threatened[0] ?? order[(i % 2) + 1];   // we hold everything: guard (B, then their end)
  else if (i % 3 === 2 && threatened.length) k = threatened[0];
  else if (i % 3 === 2) k = order[1];
  else k = want[i % 2 === 1 && want[1] != null ? 1 : 0];
  const B = FIELD.beacons[k]; return { id: B.id, x: B.x, y: B.y, z: B.z };
}
// War Thunder component crit on a hull hit (shield already down): null or { kind: 'engine'|'guns', s }
export function rollCrit(dmg, rnd = Math.random) {
  if (!(dmg >= CQ.critMinDmg) || rnd() >= CQ.critChance) return null;
  return rnd() < .55 ? { kind: 'engine', s: CQ.engineS } : { kind: 'guns', s: CQ.jamS };
}
// what goes to the server's war-battle-end (it clamps kills/caps by battle time and caps renown per battle/day)
export const report = st => ({ won: st.over?.win === 'ally', kills: st.kills, caps: st.caps });
// credits the client adds after a server-confirmed result: 2 per renown point, at most 200 (Space War award cap)
export const creditsFor = result => result && result.ok !== false && Number.isFinite(+result.renown) ? clamp(Math.round(+result.renown * 2), 0, 200) : 0;
export const fmtClock = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const nearField = (p, r = FIELD.promptR) => !!p && d3(p, FIELD.at) < r;
export const leftField = p => !!p && d3(p, FIELD.at) > FIELD.leaveR;

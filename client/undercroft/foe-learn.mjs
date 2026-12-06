// Dawnmere self-learning foes: pure learner, player model, director and tactic planner (no three, no DOM).
// Runs in the browser on any device; nothing is sent anywhere and no AI service is used.
// - Player model: running averages of the hero's habits (attack rate, heavy/Cleave share, ranged share, dodge rate, block
//   share, which way they strafe, whether they keep their distance, whether they back off at low health, heals at low health).
//   It is updated from 4 Hz samples, so habits fade as the player changes.
// - Tactics: each foe faction has a set of tactics (press, flank, bait, harass, guard, swarm, delay, cutoff; ranged foes
//   kite, skirmish, close). A contextual multi-armed bandit (Thompson sampling on Beta posteriors) picks one per foe per
//   engagement window (~8 s), with the player-style context as 4 bits. Reward = damage dealt to the hero, minus damage taken,
//   plus forcing a heal, plus staying alive. Faction-wide evidence is shared at half weight with every context (backoff).
//   Posteriors decay toward the prior on every update and are capped, so memory stays small and foes keep adapting.
// - Boss tempo: the Thornmother learns which wind-up timing of each telegraphed attack the player fails to dodge (earlier or
//   later, never shorter than T.minWind and always with the telegraph), and leans her pounce/bite mix toward what lands.
// - Director: tracks fight outcomes (won and with how much health, deaths) and nudges aggression, damage and how many foes
//   may swing at once, inside fixed caps; after repeated deaths it backs off (mercy) and foes fall back to plain pressing.
// Kill switch: ?learnai=0 (foes behave exactly as #774 foe-ai). Options toggle "Adaptive foes" (save.settings.adaptive).
export const LEARNAI = !/[?&]learnai=0(&|$)/.test((globalThis.location && globalThis.location.search) || '');
export const VERSION = 1;
export const T = { hz: 3.3, window: 8, cap: 60, decay: .992, share: .5, minWind: .4, maxCtx: 6, ewma: .06, evEwma: .12, tempoCap: 40 };

// ---------------------------------------------------------------- tactics per group
export const TACTICS = {
  redcap: ['press', 'flank', 'bait', 'harass', 'guard', 'swarm', 'delay', 'cutoff'],
  beast: ['press', 'flank', 'harass', 'swarm', 'cutoff'],
  brood: ['press', 'flank', 'swarm', 'delay'],
  undead: ['press', 'flank', 'guard', 'delay', 'cutoff'],
  ranged: ['kite', 'skirmish', 'close'],
  archer: ['kite', 'skirmish'],
};
export const DESC = { press: 'presses straight in', flank: 'circles to your back', bait: 'hangs just out of reach and punishes your swing', harass: 'hits and backs off', guard: 'guards against your swings', swarm: 'waits for the pack, then rushes together', delay: 'holds its strike past your dodge', cutoff: 'cuts you off and runs you down', kite: 'keeps range', skirmish: 'shoots and slips sideways', close: 'rushes in with a blade' };
const GROUP = { brigand: 'redcap', skeleton: 'undead', draugr: 'undead', minion: 'undead', wolf: 'beast', boar: 'beast', spider: 'brood', rat: 'brood', cutthroat: 'ranged', archer: 'archer' };
// foes with their own brain (bosses, the alpha, the chief, wraiths) are not tactic-learned
export const groupOf = k => GROUP[k] || null;
export const BASE_TACTIC = { kite: 1, press: 1 };

// ---------------------------------------------------------------- small seeded RNG + Beta sampling
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function gauss(rand) { let u = 0, v = 0; while (u < 1e-12) u = rand(); v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v); }
function gamma(k, rand) {   // Marsaglia-Tsang
  if (k < 1) return gamma(k + 1, rand) * Math.pow(Math.max(rand(), 1e-12), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = gauss(rand); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rand();
    if (u < 1 - .0331 * x * x * x * x || Math.log(u) < .5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
export function sampleBeta(a, b, rand) { const x = gamma(a, rand), y = gamma(b, rand); return x / (x + y || 1); }

// ---------------------------------------------------------------- bandit tables
// table: { arm: [alpha, beta] }; alpha/beta start at 1 (uniform prior) and stay within [1, T.cap]
export const arms = names => Object.fromEntries(names.map(n => [n, [1, 1]]));
export function thompson(tbl, names, rand, prior = null, share = T.share) {
  let best = names[0], bv = -1;
  for (const n of names) { const c = tbl[n] || [1, 1], p = prior && prior[n] || [1, 1]; const v = sampleBeta(c[0] + (p[0] - 1) * share, c[1] + (p[1] - 1) * share, rand); if (v > bv) { bv = v; best = n; } }
  return best;
}
export function reward(tbl, arm, r, decay = T.decay, cap = T.cap) {
  r = Math.max(0, Math.min(1, +r || 0));
  for (const k of Object.keys(tbl)) { const c = tbl[k]; c[0] = 1 + (c[0] - 1) * decay; c[1] = 1 + (c[1] - 1) * decay; }
  const c = tbl[arm] || (tbl[arm] = [1, 1]); c[0] += r; c[1] += 1 - r;
  const s = c[0] + c[1]; if (s > cap) { const k = (cap - 2) / (s - 2); c[0] = 1 + (c[0] - 1) * k; c[1] = 1 + (c[1] - 1) * k; }
  return tbl;
}
export const mean = c => c[0] / (c[0] + c[1]);

// ---------------------------------------------------------------- player model
export function newModel() { return { atk: 0, heavy: 0, ranged: 0, dodge: 0, block: 0, strafe: 0, dist: 0, retreat: 0, heal: 0, n: 0 }; }
// s: one 4 Hz sample while a fight is on: { dt, atk: 0|1 new attack, heavy, rangedAtk, dodged: 0|1, blocking, lat (m/s, + = to the hero's right),
//    rad (m/s, + = away from the nearest foe), dist (m to the nearest engaged foe), hpF, healed: 0|1 }
export function observe(m, s) {
  const a = T.ewma, e = T.evEwma, dt = s.dt || .25, rate = x => x / dt;
  m.n = Math.min(1e6, m.n + 1);
  m.atk += (rate(s.atk ? 1 : 0) - m.atk) * a; m.dodge += (rate(s.dodged ? 1 : 0) - m.dodge) * a;
  if (s.atk) { m.heavy += ((s.heavy ? 1 : 0) - m.heavy) * e; m.ranged += ((s.rangedAtk ? 1 : 0) - m.ranged) * e; }
  m.block += ((s.blocking ? 1 : 0) - m.block) * a;
  if (Math.abs(s.lat || 0) > .8) m.strafe += (Math.sign(s.lat) - m.strafe) * a;
  if (s.dist != null) m.dist += ((s.dist > 6 ? 1 : 0) - m.dist) * a;
  if (s.hpF < .35) { m.retreat += (((s.rad || 0) > 1 ? 1 : 0) - m.retreat) * e; m.heal += ((s.healed ? 1 : 0) - m.heal) * e; }
  return m;
}
// 4-bit player-style context: ranged/kiting, heavy (Cleave) hitter, blocker, dodger
export function ctxOf(m) { return (m.ranged > .4 || m.dist > .55 ? 8 : 0) | (m.heavy > .33 ? 4 : 0) | (m.block > .22 ? 2 : 0) | (m.dodge > .22 ? 1 : 0); }
export function styleOf(m) {
  const out = [];
  if (m.strafe > .3) out.push('strafes right'); else if (m.strafe < -.3) out.push('strafes left');
  if (m.heavy > .33) out.push('leans on heavy swings / Cleave'); if (m.ranged > .4 || m.dist > .55) out.push('kites at range');
  if (m.block > .22) out.push('blocks a lot'); if (m.dodge > .22) out.push('dodges a lot');
  if (m.retreat > .5) out.push('backs off at low health'); if (m.heal > .3) out.push('heals at low health');
  return out;
}

// ---------------------------------------------------------------- learner state (the save block)
export function newState() { return { v: VERSION, m: newModel(), b: {}, t: {}, d: newDirector() }; }
function groupTable(S, g) { const names = TACTICS[g]; const G = S.b[g] || (S.b[g] = { all: arms(names), c: {}, u: {} }); for (const n of names) if (!G.all[n]) G.all[n] = [1, 1]; return G; }
function ctxTable(S, g, ctx) {
  const G = groupTable(S, g), k = String(ctx);
  if (!G.c[k]) { const keys = Object.keys(G.c); if (keys.length >= T.maxCtx) { keys.sort((p, q) => (G.u[p] || 0) - (G.u[q] || 0)); delete G.c[keys[0]]; delete G.u[keys[0]]; } G.c[k] = arms(TACTICS[g]); }
  return G.c[k];
}
export function pickTactic(S, g, ctx, rand, { explore = true } = {}) {
  if (!TACTICS[g]) return null; const G = groupTable(S, g), C = ctxTable(S, g, ctx), names = TACTICS[g];
  if (!explore) return names[0];
  return thompson(C, names, rand, G.all);
}
export function learn(S, g, ctx, tactic, r) {
  if (!TACTICS[g] || !TACTICS[g].includes(tactic)) return;
  const G = groupTable(S, g), C = ctxTable(S, g, ctx); reward(C, tactic, r); reward(G.all, tactic, r); G.u[String(ctx)] = (G.u[String(ctx)] || 0) + 1;
}
// reward for one foe's engagement window: dealtF / takenF are fractions of the hero's / the foe's max health
export function rewardOf({ dealtF = 0, takenF = 0, died = false, heals = 0, killedHero = false }) {
  const r = .45 + 1.6 * dealtF - .5 * takenF + .12 * Math.min(2, heals) + (died ? -.1 : .05) + (killedHero ? .15 : 0);
  return Math.max(0, Math.min(1, r));
}
// best tactic so far for a group/context (for HUD/debug and the report)
export function bestOf(S, g, ctx) { const G = S.b[g]; if (!G) return null; const C = G.c[String(ctx)] || G.all; let b = null, bv = -1; for (const [n, c] of Object.entries(C)) { const p = G.all[n] || [1, 1], a = c[0] + (p[0] - 1) * T.share, bb = c[1] + (p[1] - 1) * T.share, v = a / (a + bb); if (v > bv) { bv = v; b = n; } } return b; }

// ---------------------------------------------------------------- boss tempo (Thornmother): timing arms per telegraphed attack
export const TEMPO = [1.12, 1, .88, .76];   // animation speed multipliers: > 1 strikes earlier, < 1 later (longer telegraph)
const TEMPO_N = TEMPO.map(String);
// returns the speed multiplier to use; never makes the wind-up shorter than T.minWind seconds
export function tempoPick(S, atk, wind, sp, rand) {
  const tb = S.t[atk] || (S.t[atk] = arms(TEMPO_N)), ok = TEMPO_N.filter(n => wind / (sp * +n) >= T.minWind - 1e-9);
  const pick = thompson(tb, ok.length ? ok : ['1'], rand); return +pick;
}
export function tempoLearn(S, atk, mult, landed) { const tb = S.t[atk] || (S.t[atk] = arms(TEMPO_N)); const k = String(mult); if (!TEMPO_N.includes(k)) return; reward(tb, k, landed, T.decay, T.tempoCap); }
export function landRate(S, atk) { const tb = S.t[atk]; if (!tb) return .5; let a = 0, b = 0; for (const c of Object.values(tb)) { a += c[0] - 1; b += c[1] - 1; } return (a + 1) / (a + b + 2); }
// pounce share for the Thornmother's in-range attack pick: leans toward whichever lands more, within [.2, .5] (default .35)
export function pounceShare(S) { const p = landRate(S, 'pounce'), b = landRate(S, 'bite'); return Math.max(.2, Math.min(.5, .35 + (p - b) * .5)); }

// ---------------------------------------------------------------- director
export function newDirector() { return { L: 0, p: .6, deaths: 0, fights: 0 }; }
export const DIR = { target: .62, rate: .45, ewma: .3 };
// one fight ended: won (all engaged foes dead or gone, hero alive), hpF = hero health fraction at the end, died
export function fightEnd(D, { won = false, hpF = 0, died = false } = {}) {
  const p = died ? 0 : won ? .45 + .55 * Math.max(0, Math.min(1, hpF)) : .4;
  D.p += (p - D.p) * DIR.ewma; D.fights = Math.min(1e6, D.fights + 1);
  D.deaths = died ? Math.min(9, D.deaths + 1) : 0;
  D.L = Math.max(-1, Math.min(1, D.L + (p - DIR.target) * DIR.rate));
  if (D.deaths >= 2) D.L = Math.min(D.L, -.5);   // mercy after two deaths in a row
  return D;
}
// knobs the runtime applies; all capped. explore=false means foes just press (no learned tricks) while the player struggles
export function knobs(D, on = true) {
  if (!on || !D) return { cdMul: 1, dmgMul: 1, tokens: 99, explore: true, L: 0 };
  const L = Math.max(-1, Math.min(1, D.L || 0));
  return { cdMul: 1 - .12 * L, dmgMul: 1 + .08 * L, tokens: L > .35 ? 3 : L < -.35 ? 1 : 2, explore: !(D.deaths >= 2 || L <= -.75), L };
}

// ---------------------------------------------------------------- tactic planner (pure; runtime and node sim share it)
// o: { d, reach, cdReady, pAtk (hero mid-swing), pHeavy, pRecover (hero swing ended < .6 s ago), pDodge (hero rolling), pBlock,
//      b (bearing hero->foe), pYaw (hero facing), strafe (model, + right), allies (engaged kin near the hero), tIn (s in this tactic),
//      afterAtk (s since this foe's last swing ended), canGuard, now (s, game clock) }
// mem: per-foe scratch (wait timers). Returns null (= baseline #774 behaviour) or an intent:
//   { go: 'strike' | 'hold' | 'back' | 'orbit' | 'guard', b (target bearing around the hero), r (target distance), spd (x foe speed), lead (s) }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export function plan(tactic, o, mem = {}) {
  const R = o.reach, inR = o.d < R;
  switch (tactic) {
    case 'press': case 'kite': return null;
    case 'flank': {   // get round to the hero's back, the short way (the way they are not strafing on a tie), then go in
      const behind = wrap(o.pYaw + Math.PI), off = wrap(behind - o.b);
      if (Math.abs(off) < .9 || o.tIn > 3.5) return { go: 'strike', spd: 1 };
      const dir = Math.abs(Math.abs(off) - Math.PI) < .35 ? (o.strafe > 0 ? -1 : 1) : Math.sign(off);
      return { go: 'orbit', b: o.b + dir * .8, r: Math.max(R * 1.5, Math.min(o.d, 4.5)), spd: 1.05 };
    }
    case 'bait': {    // hang just outside reach; step back from a swing; punish the recovery
      if (o.pAtk && o.d < R + 1.6) return { go: 'back', b: o.b, r: R + 1.7, spd: 1.1 };
      if (o.pRecover || o.tIn > 4.2) return { go: 'strike', spd: 1.1 };
      return { go: 'hold', b: o.b + Math.sin(o.tIn * 1.7) * .25, r: R + 1.1, spd: .8 };
    }
    case 'harass': {  // strike, then back off for a moment
      if (o.afterAtk < 1.3) return { go: 'back', b: o.b, r: R + 2.6, spd: 1.1 };
      return { go: 'strike', spd: 1 };
    }
    case 'guard': {   // raise a guard (or side-step) against swings, strike between them
      if (o.pAtk && o.d < R + 1.3) {   // a guard lasts .9 s and needs 1.8 s between raises, so there are always openings
        if (o.canGuard && (o.now || 0) - (mem.gAt == null ? -9 : mem.gAt) > 1.8) { mem.gAt = o.now || 0; return { go: 'guard' }; }
        if (!o.canGuard) return { go: 'orbit', b: o.b + (o.strafe > 0 ? -.9 : .9), r: Math.max(o.d, R + .4), spd: 1 };
      }
      return { go: 'strike', spd: .9 };
    }
    case 'swarm': {   // wait at a distance for kin, then go in together
      if (o.allies < 2 && o.tIn < 3.5 && !inR) return { go: 'hold', b: o.b + Math.sin(o.tIn) * .3, r: 5.5, spd: .9 };
      return { go: 'strike', spd: 1.08 };
    }
    case 'delay': {   // walk into reach, then hold the swing a beat (longer while the hero is rolling)
      if (!inR) { mem.wait = null; return { go: 'strike', spd: 1 }; }
      if (mem.wait == null) mem.wait = .3 + ((mem.seed || 0) % 5) * .06;
      if (o.pDodge) mem.wait = Math.max(mem.wait, .15);
      if (mem.wait > 0) return { go: 'hold', b: o.b, r: Math.min(o.d, R * .9), spd: .5 };
      return { go: 'strike', spd: 1 };
    }
    case 'cutoff': return { go: 'strike', spd: o.d > 4 ? 1.12 : 1, lead: Math.min(1, o.d / 6) };
    case 'skirmish': {   // ranged: after a shot, slip sideways
      if (o.afterAtk < 1.2) return { go: 'orbit', b: o.b + (o.strafe > 0 ? -.7 : .7), r: Math.max(6, Math.min(o.d, 12)), spd: 1 };
      return null;
    }
    case 'close': {      // ranged foe gives up range and fights with a blade against shield-turtles
      if (o.d > 2.2) return { go: 'strike', spd: 1.05, melee: true };
      return { go: 'strike', spd: 1, melee: true };
    }
  }
  return null;
}

// ---------------------------------------------------------------- save cleaning (used by rpg-core validate; import-free values only)
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const r2 = v => Math.round(v * 100) / 100;
const cleanArms = (raw, names, cap = T.cap) => { const o = {}; for (const n of names) { const c = raw && raw[n]; let a = Array.isArray(c) ? num(c[0], 1, cap, 1) : 1, b = Array.isArray(c) ? num(c[1], 1, cap, 1) : 1; const s = a + b; if (s > cap) { const k = (cap - 2) / (s - 2); a = 1 + (a - 1) * k; b = 1 + (b - 1) * k; } o[n] = [r2(a), r2(b)]; } return o; };
export function cleanLearn(raw) {
  const s = newState(); if (!raw || typeof raw !== 'object') return s;
  if (raw.m && typeof raw.m === 'object') { const m = raw.m; s.m = { atk: num(m.atk, 0, 9, 0), heavy: num(m.heavy, 0, 1, 0), ranged: num(m.ranged, 0, 1, 0), dodge: num(m.dodge, 0, 9, 0), block: num(m.block, 0, 1, 0), strafe: num(m.strafe, -1, 1, 0), dist: num(m.dist, 0, 1, 0), retreat: num(m.retreat, 0, 1, 0), heal: num(m.heal, 0, 1, 0), n: Math.floor(num(m.n, 0, 1e6, 0)) }; for (const k of Object.keys(s.m)) if (k !== 'n') s.m[k] = Math.round(s.m[k] * 1000) / 1000; }
  if (raw.b && typeof raw.b === 'object') for (const [g, G] of Object.entries(raw.b)) { if (!TACTICS[g] || !G || typeof G !== 'object') continue; const names = TACTICS[g], o = { all: cleanArms(G.all, names), c: {}, u: {} };
    if (G.c && typeof G.c === 'object') for (const [k, c] of Object.entries(G.c)) { if (!/^\d{1,2}$/.test(k) || +k > 15 || Object.keys(o.c).length >= T.maxCtx) continue; o.c[k] = cleanArms(c, names); o.u[k] = Math.floor(num(G.u && G.u[k], 0, 1e6, 0)); }
    s.b[g] = o; }
  if (raw.t && typeof raw.t === 'object') for (const a of ['bite', 'pounce']) if (raw.t[a]) s.t[a] = cleanArms(raw.t[a], TEMPO_N, T.tempoCap);
  if (raw.d && typeof raw.d === 'object') s.d = { L: r2(num(raw.d.L, -1, 1, 0)), p: r2(num(raw.d.p, 0, 1, .6)), deaths: Math.floor(num(raw.d.deaths, 0, 9, 0)), fights: Math.floor(num(raw.d.fights, 0, 1e6, 0)) };
  return s;
}
// compact copy for storing (2-decimal posteriors); same shape cleanLearn reads
export function packLearn(S) { return cleanLearn(S); }

// Chicken Academy: persistent per-wallet chicken, server-authoritative training, races, seeds and shop (docs/chicken-run.md).
// One JSON row per wallet in the shared accounts sqlite file (table chickens). Identity = the Xaman sign-in bearer token (payments.checkToken).
// Free soft currency only ("seeds"). NO XRPL / payment / payout code lives here; shop prices are a per-currency map so a token
// adapter can be registered later (core.registerCurrency). Kill switch: CHICKEN_ACADEMY=0.
// Routes: GET /api/chicken · POST /api/chicken/{name,train/start,train/finish,race/start,race/finish,shop/buy,use,equip}
'use strict';
const crypto = require('crypto');
const Sessions = require('./auth-sessions');
const Core = require('./chicken-run-core');
const ChickenPay = require('./chicken-pay');   // CHICKEN token orders (flag CHICKEN_PAY, default off)
const { Drills } = Core;

let db = null;
function open() {
  if (db) return db;
  db = Sessions._db();
  db.exec('CREATE TABLE IF NOT EXISTS chickens (acct TEXT PRIMARY KEY, v INTEGER NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL);');
  return db;
}
const enabled = () => process.env.CHICKEN_ACADEMY !== '0';
const clock = { now: () => Date.now() };

function load(acct) {
  const r = open().prepare('SELECT data FROM chickens WHERE acct=?').get(acct);
  if (r) { try { return JSON.parse(r.data); } catch {} }
  return Core.newChicken(clock.now());
}
function save(acct, c) {
  const d = open(), now = clock.now(), text = JSON.stringify(c);
  d.prepare('INSERT INTO chickens (acct, v, at, data) VALUES (?,1,?,?) ON CONFLICT(acct) DO UPDATE SET v=v+1, at=excluded.at, data=excluded.data').run(acct, now, text);
}
// other players' chickens that can appear as "ghost" rivals: public name, stats and hat only
function ghostFor(acct, race, c) {
  const rows = open().prepare('SELECT acct, data FROM chickens WHERE acct<>? ORDER BY at DESC LIMIT 60').all(acct);
  let best = null, bestD = Infinity; const mine = Core.totalStats(c);
  for (const r of rows) {
    let g; try { g = JSON.parse(r.data); } catch { continue; }
    if (!g || !g.stats || !Core.leagueOpen(g, race.league) || (g.raced | 0) < 1) continue;
    const d = Math.abs(Core.totalStats(g) - mine);
    if (d < bestD) { bestD = d; best = { name: String(g.name || 'Clucky').slice(0, 16), stats: g.stats, hat: g.equipped?.hat || null }; }
  }
  return best ? [best] : [];
}

// pending drills / races (RAM only: a restart just means the player taps start again; energy is charged on finish)
const pending = new Map();
const PENDING_MS = 5 * 60e3;
function sweep(now) { for (const [k, v] of pending) if (now - v.t0 > PENDING_MS) pending.delete(k); }

const hits = new Map();
function slow(key, n, ms) {
  const t = clock.now(), a = (hits.get(key) || []).filter(x => t - x < ms); a.push(t); hits.set(key, a);
  if (hits.size > 2000) for (const [k, v] of hits) if (!v.length || t - v.at(-1) > ms) hits.delete(k);
  return a.length > n;
}

function view(c, now) {
  Core.regen(c, now);
  return {
    name: c.name, level: Core.level(c), stats: Object.fromEntries(Core.STATS.map(k => [k, +c.stats[k].toFixed(2)])), cap: Core.STAT_CAP,
    seeds: c.seeds, energy: c.energy, energyMax: Core.energyMax(c), nextEnergyMs: c.energy >= Core.energyMax(c) ? 0 : Math.max(0, Core.ENERGY.regenMs - (now - c.energyAt)),
    league: c.league, won: c.won, cups: c.cups, items: c.items, equipped: c.equipped, fx: c.fx, trained: c.trained, raced: c.raced, wins: c.wins,
  };
}
const catalog = () => ({
  ...ChickenPay.catalogExtra(),
  currencies: Object.values(Core.CURRENCIES).filter(x => x.sync !== false || (x.id === 'chicken' && ChickenPay.enabled())).map(x => ({ id: x.id, label: x.label, async: x.sync === false })),
  items: Object.values(Core.ITEMS),
  leagues: Core.LEAGUES.map(id => ({ id, name: Core.LEAGUE_INFO[id].name, races: Object.values(Core.RACES).filter(r => r.league === id) })),
  drills: Drills.DRILLS, drillDuration: Drills.DURATION, obstacles: Drills.OBSTACLES, energy: Core.ENERGY,
});

// ---- actions (pure of HTTP; return { status, d })
const err = (status, error, extra) => ({ status, d: { error, ...extra } });
function act(acct, name, b, now = clock.now()) {
  sweep(now);
  const c = load(acct); Core.regen(c, now);
  const done = (extra = {}) => { save(acct, c); return { status: 200, d: { ok: true, chicken: view(c, now), ...extra } }; };
  switch (name) {
    case 'get': return { status: 200, d: { chicken: view(c, now), catalog: catalog(), now } };
    case 'name': {
      const n = Core.cleanName(b.name); if (!n) return err(400, 'bad_name');
      c.name = n; return done();
    }
    case 'train/start': {
      if (!Drills.DRILLS.includes(b.drill)) return err(400, 'bad_drill');
      if (c.energy < Core.ENERGY.train) return err(409, 'tired', { chicken: view(c, now) });
      for (const [k, v] of pending) if (v.acct === acct && v.kind === 'train') pending.delete(k);
      const id = crypto.randomBytes(9).toString('base64url'); pending.set(id, { kind: 'train', acct, drill: b.drill, t0: now });
      return { status: 200, d: { ok: true, id, drill: b.drill, duration: Drills.DURATION } };
    }
    case 'train/finish': {
      const p = pending.get(String(b.id)); if (!p || p.kind !== 'train' || p.acct !== acct) return err(404, 'no_such_drill');
      const el = (now - p.t0) / 1000;
      if (el < Drills.DURATION * 0.85) return err(429, 'too_fast');         // pending kept: a real run can still finish
      pending.delete(String(b.id));                                          // one-shot: replaying the id gets 404
      const j = Drills.judge(p.drill, b.taps); if (!j) return err(400, 'bad_input_log');
      if (c.energy < Core.ENERGY.train) return err(409, 'tired');
      const r = Core.applyTraining(c, p.drill, j.cleared);
      return done({ result: { drill: p.drill, cleared: j.cleared, hits: j.hits, ...r } });
    }
    case 'race/start': {
      const race = Object.hasOwn(Core.RACES, String(b.race)) ? Core.RACES[b.race] : null; if (!race) return err(400, 'bad_race');
      if (!Core.leagueOpen(c, race.league)) return err(403, 'league_locked');
      if (c.energy < Core.ENERGY.race) return err(409, 'tired', { chicken: view(c, now) });
      for (const [k, v] of pending) if (v.acct === acct && v.kind === 'race') pending.delete(k);
      const rivals = Core.buildRivals(race, ghostFor(acct, race, c));
      const pellet = c.fx.pellet > 0, racers = Core.raceTimeline(race, c, rivals, { boosts: 0, pellet });
      const id = crypto.randomBytes(9).toString('base64url');
      pending.set(id, { kind: 'race', acct, race: race.id, rivals, pellet, t0: now });
      return { status: 200, d: { ok: true, id, race, pellet, maxBoosts: Core.MAX_BOOSTS, racers: racers.map(({ id, name, human, you, hat, ends, total }) => ({ id, name, human, you: !!you, hat, ends, total })) } };
    }
    case 'race/finish': {
      const p = pending.get(String(b.id)); if (!p || p.kind !== 'race' || p.acct !== acct) return err(404, 'no_such_race');
      const boosts = Number.isInteger(b.boosts) ? Math.min(Core.MAX_BOOSTS, Math.max(0, b.boosts)) : 0;
      const race = Core.RACES[p.race], racers = Core.raceTimeline(race, c, p.rivals, { boosts, pellet: p.pellet }), me = racers[0];
      if ((now - p.t0) / 1000 < me.total * 0.85) return err(429, 'too_fast');   // can't finish before the run takes
      pending.delete(String(b.id));
      if (c.energy < Core.ENERGY.race) return err(409, 'tired');
      const place = Core.placeOf(racers), r = Core.applyRace(c, race, place);
      return done({ result: { race: race.id, place, ...r, boosts, racers: racers.map(({ id, name, human, you, total }) => ({ id, name, human, you: !!you, total })) } });
    }
    case 'shop/buy': {
      const r = Core.buy(c, String(b.item), b.currency === undefined ? 'seeds' : String(b.currency));
      return r.error ? err(r.error === 'unknown_item' ? 404 : 409, r.error, { chicken: view(c, now) }) : done({ bought: r });
    }
    case 'use': { const r = Core.useFood(c, String(b.item), now); return r.error ? err(409, r.error) : done(); }
    case 'equip': { const r = Core.equip(c, b.item === null ? null : String(b.item), String(b.slot)); return r.error ? err(409, r.error) : done(); }
  }
  return err(404, 'unknown_action');
}

async function readBody(req, cap) {
  let b = ''; for await (const x of req) { b += x; if (b.length > cap) return { tooBig: true }; }
  try { const o = JSON.parse(b || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
// returns true when handled
async function handle(req, res, url, { json, checkToken }) {
  const p = url.pathname;
  if (p !== '/api/chicken' && !p.startsWith('/api/chicken/')) return false;
  if (!enabled()) return json(res, 503, { error: 'academy_off', off: true }), true;
  const u = checkToken((req.headers.authorization || '').replace(/^Bearer /, '')); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }), true;
  if (slow('ch:' + u.acct, 60, 60e3)) return json(res, 429, { error: 'slow_down' }), true;
  const name = p === '/api/chicken' ? 'get' : p.slice('/api/chicken/'.length);
  if ((name === 'get') !== (req.method === 'GET')) return json(res, 405, { error: 'method' }), true;
  let b = {};
  if (req.method === 'POST') { b = await readBody(req, 8 * 1024); if (b.tooBig) return json(res, 413, { error: 'too_big' }), true; }
  if (name === 'shop/order' || name === 'shop/order/verify' || name === 'shop/order/status') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method' }), true;
    const now = clock.now(); let r;
    if (name === 'shop/order') { const c = load(u.acct); Core.regen(c, now); r = await ChickenPay.createOrder(u.acct, String(b.item), c); }
    else if (name === 'shop/order/verify') { r = await ChickenPay.verify(u.acct, b.id, typeof b.txid === 'string' ? b.txid : '', { load, save }); if (r.d?.ok && !r.d.already) r.d.chicken = view(load(u.acct), now); }
    else r = ChickenPay.status(u.acct, b.id);
    return json(res, r.status, r.d), true;
  }
  const r = act(u.acct, name, b);
  return json(res, r.status, r.d), true;
}
module.exports = { handle, act, view, catalog, load, _clock: clock, _pending: pending, _reset: () => { db = null; pending.clear(); hits.clear(); } };

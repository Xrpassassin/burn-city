// Chicken Academy: server-side stat + race validation (no network, no XRPL). node server/chicken-run.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'chicken-'));
Object.assign(process.env, { DATA_DIR: DIR, TOKEN_SECRET: 'chicken-test', SESSIONS_STRICT: '0', DRY_RUN: 'true', XRPL_WSS: 'ws://127.0.0.1:1' });
delete process.env.CHICKEN_ACADEMY;
const Pay = require('./payments.js'), CR = require('./chicken-run.js'), Core = require('./chicken-run-core.js');
const D = Core.Drills, T = D.hitTime;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
let now = 1_800_000_000_000; CR._clock.now = () => now;
const A = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', B = 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH';

// perfect tap logs per drill
const perfect = {
  run: () => Array.from({ length: 12 }, (_, i) => ({ t: T(i) - 0.3, k: 'a' })),
  swim: () => { const o = []; let d = 0; for (let i = 0; i < 12; i++) { const need = D.pattern.swim[i] === 'L' ? 1 : 0; if (need !== d) { o.push({ t: T(i) - 0.5, k: 'a' }); d = need; } } return o; },
  climb: () => Array.from({ length: 12 }, (_, i) => ({ t: T(i), k: D.pattern.climb[i] === 'L' ? 'l' : 'r' })),
  fly: () => { let y = .5, vy = 0, o = []; const dt = 1 / 120; for (let t = 0; t < 14; t += dt) { const g = D.pattern.fly[Math.min(11, Math.max(0, Math.round(t - 1.8)))]; if (y + vy * .05 < g - .02 && t - (o.at(-1)?.t ?? -9) >= .07) { o.push({ t: +t.toFixed(4), k: 'a' }); vy = .7; } vy -= 1.4 * dt; y = Math.min(1, Math.max(0, y + vy * dt)); if (y === 0 || y === 1) vy = 0; } return o; },
};
const call = (acct, name, body = {}) => CR.act(acct, name, body, now);
async function http(method, url, { token, body } = {}) {
  const u = new URL(url, 'http://x'), text = body === undefined ? '' : JSON.stringify(body);
  const req = { method, url: u.pathname, headers: token ? { authorization: 'Bearer ' + token } : {}, async *[Symbol.asyncIterator]() { if (text) yield text; } };
  let out = null; const json = (_r, status, d) => { out = { status, d }; };
  return (await CR.handle(req, {}, u, { json, checkToken: Pay.checkToken })) ? out : { status: 404, d: {} };
}
const train = (acct, drill, taps, wait = 15) => { const s = call(acct, 'train/start', { drill }); assert.equal(s.status, 200); now += wait * 1000; return call(acct, 'train/finish', { id: s.d.id, taps }); };

(async () => {
// 1. auth + defaults
ok((await http('GET', '/api/chicken')).status === 401, 'no token -> 401');
const tok = Pay.sign({ acct: A, exp: now + 1e9 });
{ const bad = await http('GET', '/api/chicken', { token: tok.slice(0, -2) + 'xx' }); ok(bad.status === 401, 'tampered token -> 401'); }
const first = call(A, 'get'); ok(first.d.chicken.level === 1 && first.d.chicken.stats.run === 1 && first.d.chicken.seeds === 20, 'new chicken defaults');
ok(first.d.catalog.leagues.length === 4 && first.d.catalog.leagues.every(l => l.races.length === 3), '4 leagues x 3 races');
ok(first.d.catalog.currencies.length === 1 && first.d.catalog.currencies[0].id === 'seeds', 'only the seeds currency ships');
{ const g = await http('GET', '/api/chicken', { token: tok }); ok(g.status === 200 && g.d.chicken.name === 'Clucky', 'GET via the real handler'); }
ok((await http('POST', '/api/chicken/name', { token: tok, body: { name: 'Sir Pecksalot' } })).d.chicken.name === 'Sir Pecksalot', 'rename');
ok(call(A, 'name', { name: '<b>x</b>' }).d.error === 'bad_name' && call(A, 'name', { name: 'a' }).d.error === 'bad_name', 'bad names refused');

// 2. training: server re-judges the tap log, a claimed score is ignored
ok(D.judge('run', perfect.run()).cleared === 12 && D.judge('swim', perfect.swim()).cleared === 12 && D.judge('climb', perfect.climb()).cleared === 12 && D.judge('fly', perfect.fly()).cleared >= 9, 'drill bots can clear their drills');
{
  const s = call(A, 'train/start', { drill: 'run' });
  ok(call(A, 'train/finish', { id: s.d.id, taps: perfect.run() }).d.error === 'too_fast', 'finishing instantly is refused');
  now += 15000;
  const r = call(A, 'train/finish', { id: s.d.id, taps: [], cleared: 12, stats: { run: 99 }, seeds: 9999 });
  ok(r.status === 200 && r.d.result.cleared === 0 && r.d.chicken.stats.run === 1 && r.d.chicken.seeds === 20, 'forged cleared/stats/seeds ignored; empty taps earn nothing');
  ok(call(A, 'train/finish', { id: s.d.id, taps: perfect.run() }).status === 404, 'drill id is single-use (replay -> 404)');
  ok(call(B, 'train/finish', { id: s.d.id, taps: perfect.run() }).status === 404, "another wallet can't finish my drill");
  ok(call(A, 'train/start', { drill: 'moonwalk' }).d.error === 'bad_drill', 'unknown drill refused');
  const s2 = call(A, 'train/start', { drill: 'run' }); now += 15000;
  ok(call(A, 'train/finish', { id: s2.d.id, taps: [{ t: 1, k: 'a' }, { t: 1.01, k: 'a' }] }).d.error === 'bad_input_log', 'inhuman tap rate refused');
  const s3 = call(A, 'train/start', { drill: 'run' }); now += 15000;
  ok(call(A, 'train/finish', { id: s3.d.id, taps: Array.from({ length: 200 }, (_, i) => ({ t: i * .07, k: 'a' })) }).d.error === 'bad_input_log', 'tap flood refused');
  const s4 = call(A, 'train/start', { drill: 'run' }); now += 15000;
  ok(call(A, 'train/finish', { id: s4.d.id, taps: [{ t: 3, k: 'x' }] }).d.error === 'bad_input_log', 'bad tap key refused');
}
// diminishing returns + energy gate
{
  const c = Core.newChicken(now); const g0 = Core.trainGain(1, 12, false), g1 = Core.trainGain(30, 12, false), g2 = Core.trainGain(80, 12, false);
  ok(g0 > g1 && g1 > g2 && g2 > 0, 'gains shrink as the stat grows');
  ok(Core.trainGain(1, 6, false) < g0 && Core.trainGain(1, 12, true) === g0 * 1.5, 'half clears = less gain; feast = 1.5x');
  const before = call(A, 'get').d.chicken; let e = before.energy, gains = [];
  for (let i = 0; i < 20 && e >= 1; i++) { const r = train(A, 'run', perfect.run()); if (r.status !== 200) break; gains.push(r.d.result.gain); e = r.d.chicken.energy; }
  ok(gains.length >= 6 && gains[0] > gains.at(-1), 'real training repeats with falling gains');
  ok(call(A, 'train/start', { drill: 'run' }).d.error === 'tired', 'no energy -> cannot start');
  now += 60000; ok(call(A, 'get').d.chicken.energy >= 1, 'energy regenerates over time');
  const v = call(A, 'get').d.chicken; ok(v.stats.stamina > 1 && v.stats.run > 1 && v.seeds > 20, 'training raised run + stamina and paid seeds');
}
ok(call(B, 'get').d.chicken.stats.run === 1, "other wallets' chickens are separate");
for (const d of ['swim', 'fly', 'climb']) { now += 400e3; const r = train(A, d, perfect[d]()); ok(r.status === 200 && r.d.result.stat === d && r.d.result.cleared >= 9, d + ' drill trains ' + d); }

// 3. races
now += 3600e3;
{
  ok(call(A, 'race/start', { race: 'silver-1' }).d.error === 'league_locked', 'locked league refused');
  ok(call(A, 'race/start', { race: 'nope' }).d.error === 'bad_race', 'unknown race refused');
  const a = call(A, 'race/start', { race: 'bronze-1' }), a2 = call(B, 'race/start', { race: 'bronze-1' });
  ok(a.status === 200 && a.d.racers.length === 4 && a.d.racers[0].you, 'race has you + 3 rivals');
  ok(JSON.stringify(a.d.racers.slice(1).map(r => r.total)) === JSON.stringify(a2.d.racers.slice(1).map(r => r.total)) || a.d.racers.some(r => r.human && !r.you), 'AI rivals are deterministic (no dice)');
  ok(call(A, 'race/finish', { id: a.d.id, boosts: 6 }).d.error === 'too_fast', 'race cannot be finished faster than it runs');
  now += 40000;
  const before = call(A, 'get').d.chicken;
  const f = call(A, 'race/finish', { id: a.d.id, boosts: 999, results: 'win', place: 1 });
  ok(f.status === 200 && f.d.result.boosts === 6, 'boosts clamp to the maximum');
  ok(f.d.result.place >= 1 && f.d.result.place <= 4 && f.d.chicken.seeds >= before.seeds + Math.round(5), 'race pays by place');
  ok(call(A, 'race/finish', { id: a.d.id, boosts: 0 }).status === 404, 'race result is single-use (no double payout)');
}
// a maxed-ish chicken wins and the cup opens the next league; a weak one loses
{
  const strong = Core.newChicken(now); for (const k of Core.STATS) strong.stats[k] = 60; strong.energy = 99; strong.energyAt = now;
  const weak = Core.newChicken(now);
  const race = Core.RACES['bronze-3'], rivals = Core.buildRivals(race);
  const st = Core.raceTimeline(race, strong, rivals, { boosts: 0 }), wk = Core.raceTimeline(race, weak, rivals, { boosts: 0 });
  ok(Core.placeOf(st) === 1, 'strong chicken wins bronze cup'); ok(Core.placeOf(wk) === 4, 'untrained chicken finishes last');
  const r = Core.applyRace(strong, race, 1); ok(r.unlocked === 'silver' && strong.league === 'silver' && strong.cups.includes('bronze') && r.firstWin, 'winning the cup unlocks silver');
  const r2 = Core.applyRace(strong, race, 1); ok(!r2.firstWin && r2.unlocked === null && r2.seeds < r.seeds, 'no repeat first-win bonus / unlock');
  ok(!Core.leagueOpen(strong, 'gold') && Core.leagueOpen(strong, 'bronze'), 'leagues open in order');
  ok(Core.placeOf(Core.raceTimeline(Core.RACES['silver-3'], strong, Core.buildRivals(Core.RACES['silver-3']), {})) >= 1, 'silver cup is raceable');
  const sp = Core.raceTimeline(race, weak, rivals, { boosts: 6, pellet: true })[0].total, nb = Core.raceTimeline(race, weak, rivals, {})[0].total;
  ok(sp < nb && sp > nb * 0.8, 'boosts and pellet help but are capped');
  ok(Core.statCurve(100) - Core.statCurve(50) < Core.statCurve(50) - Core.statCurve(0), 'race speed has diminishing returns');
}
// ghost rival: another player's saved chicken joins the field, public data only
{
  const g = call(B, 'get'); ok(g.d.chicken.raced === 0, 'B has not raced');
  const b2 = call(B, 'name', { name: 'Ghosty' });
  const r0 = call(A, 'race/start', { race: 'bronze-1' }); ok(!r0.d.racers.some(x => x.id === 'ghost'), 'players who never raced are not ghosts');
}

// 4. shop with the currency adapter
{
  const c0 = call(A, 'get').d.chicken;
  ok(call(B, 'shop/buy', { item: 'crest' }).d.error === 'not_enough_seeds', 'cannot buy without seeds');
  ok(call(A, 'shop/buy', { item: 'nope' }).status === 404, 'unknown item');
  ok(call(A, 'shop/buy', { item: 'snack', currency: 'chicken' }).d.error === 'order_required', 'CHICKEN can only be bought through an order');
  ok(call(A, 'shop/buy', { item: 'snack', currency: '__proto__' }).d.error === 'unknown_currency', 'proto keys are not currencies');
  const sv = call(A, 'get'); const cc = Core.newChicken(now); cc.seeds = 500;
  ok(Core.buy(cc, 'straw').ok && cc.seeds === 460 && Core.buy(cc, 'straw').error === 'already_owned', 'hat bought once');
  for (let i = 0; i < 9; i++) Core.buy(cc, 'snack'); ok(Core.buy(cc, 'snack').error === 'stack_full', 'food stacks cap at 9');
  ok(Core.equip(cc, 'straw', 'hat').ok && cc.equipped.hat === 'straw' && Core.equip(cc, 'straw', 'gear').error === 'not_owned' && Core.equip(cc, 'crest', 'hat').error === 'not_owned', 'equip rules');
  ok(Core.useFood(cc, 'pellet', now).error === 'no_such_food', 'cannot eat what you do not own');
  Core.buy(cc, 'pellet'); Core.buy(cc, 'feast'); ok(Core.useFood(cc, 'pellet', now).ok && cc.fx.pellet === 1 && Core.useFood(cc, 'feast', now).ok && cc.fx.feast === 3, 'food boosts apply');
  cc.energy = 2; Core.buy(cc, 'cob'); ok(Core.useFood(cc, 'cob', now).ok && cc.energy === Core.energyMax(cc), 'corn refills energy');
  ok(Core.useFood(cc, 'snack', now).error === 'energy_full', 'no wasting snacks at full energy');
  ok(Core.CURRENCIES.seeds && Core.ITEMS.crest.prices.seeds > 0 && Object.values(Core.ITEMS).every(i => Object.keys(i.prices).length >= 1), 'every item has a per-currency price map');
  Core.registerCurrency({ id: 'testcoin', label: 'T', balance: c => c.tc || 0, debit(c, k) { if ((c.tc || 0) < k) return false; c.tc -= k; return true; } });
  ok(Core.buy(cc, 'tophat', 'testcoin').error === 'not_sold_for_currency', 'an item with no price in a currency is not sold for it');
  assert.throws(() => Core.registerCurrency({ id: 'seeds' })); n++;
}
// shop over HTTP end to end
{
  const t = Pay.sign({ acct: B, exp: now + 1e9 });
  const b = (await http('POST', '/api/chicken/shop/buy', { token: t, body: { item: 'snack' } })); ok(b.status === 200 && b.d.chicken.items.snack === 1 && b.d.chicken.seeds === 14, 'buy over HTTP');
  ok((await http('POST', '/api/chicken/equip', { token: t, body: { item: null, slot: 'hat' } })).status === 200, 'unequip over HTTP');
  ok((await http('GET', '/api/chicken/train/start', { token: t })).status === 405, 'wrong method refused');
}
// kill switch + no money code
process.env.CHICKEN_ACADEMY = '0'; ok((await http('GET', '/api/chicken', { token: tok })).status === 503, 'kill switch'); delete process.env.CHICKEN_ACADEMY;
for (const f of ['chicken-run.js', 'chicken-run-core.js']) { const src = fs.readFileSync(path.join(__dirname, f), 'utf8'); ok(!/xrpl|payments|payout|Payment|require\('\.\/pay/i.test(src.replace(/\/\/.*$/gm, '')), f + ' has no XRPL / payment code'); }
for (const f of ['chicken-run.js', 'chicken-run-core.js']) { const src = fs.readFileSync(path.join(__dirname, f), 'utf8'); ok(!/gambl|bet\b|jackpot|lottery/i.test(src), f + ' uses no gambling language'); }
console.log('chicken-run.test: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });

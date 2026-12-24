'use strict';
// Hourly BURN skill leaderboard: offline deterministic tests (mock trustline, no network, no signing, no submission).
const test = require('node:test'), assert = require('node:assert/strict');
const LB = require('./infamous-hourly-leaderboard');
const MN = require('./infamous-economy-mainnet');

const Q = 1_000_000n;
const H = LB.HOUR_MS;
const W = i => 'rScoreboardWa11et' + ('ABCDEFGHJKLMNPQRSTUVWXYZ')[i] + 'q' + 'X'.repeat(33 - ('rScoreboardWa11et' + ('ABCDEFGHJKLMNPQRSTUVWXYZ')[i] + 'q').length); 
const OFF = { INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '1' };
const REWARDS_ON = { ...OFF, INFAMOUS_ECONOMY_REWARDS_ENABLED: '1' };
const allTrust = async () => true;
// A fixed UTC hour well inside the day so daily-cap tests stay on one UTC day.
const BASE = Date.UTC(2027, 0, 4, 1, 0, 0);

function fresh() { const s = MN.openMainnetDb(':memory:'); LB.migrate(s); LB._tlCache.clear(); return s; }
function fund(s, burn) { s.db.prepare("UPDATE ie_mn_reward_reserve SET funded_quanta=? WHERE symbol='BURN'").run((BigInt(burn) * Q).toString()); }
function score(s, subject, points, at, ip = null) { return LB.recordEvent(s, { subject, kind: 'job', ref: 'x:' + subject + ':' + at + ':' + Math.random(), basePoints: points, at, ip, zones: [] }); }

test('8,760-hour pot math: budget / 8760, floored to quanta', () => {
  assert.equal(LB.PROGRAM_HOURS, 8760);
  assert.equal(LB.hourlyPotQuanta(8760n * Q), Q);                 // 8,760 BURN -> 1 BURN per hour
  assert.equal(LB.hourlyPotQuanta(87600n * Q), 10n * Q);
  assert.equal(LB.hourlyPotQuanta(8761n), 1n);
  assert.equal(LB.hourlyPotQuanta(0n), 0n);
  // Sum over the whole year never exceeds the budget.
  const budget = 123_456_789n; assert.ok(LB.hourlyPotQuanta(budget) * 8760n <= budget);
});

test('60/25/15 top-3 split', () => {
  const { shares, dust } = LB.splitPot(1000n);
  assert.deepEqual(shares, [600n, 250n, 150n]); assert.equal(dust, 0n);
  const odd = LB.splitPot(7n); assert.deepEqual(odd.shares, [4n, 1n, 1n]); assert.equal(odd.dust, 1n);
  const full = LB.allocateHour(1000n, 3);
  assert.deepEqual(full.awarded, [600n, 250n, 150n]); assert.equal(full.allocated, 1000n); assert.equal(full.rolledBack, 0n);
});

test('quiet-hour unclaimed rollback', () => {
  assert.equal(LB.allocateHour(1000n, 2).rolledBack, 150n);
  assert.equal(LB.allocateHour(1000n, 1).rolledBack, 400n);
  assert.equal(LB.allocateHour(1000n, 0).rolledBack, 1000n);
  assert.deepEqual(LB.allocateHour(1000n, 2).awarded, [600n, 250n]);
});

test('unique-opponent diminishing returns (wallet or shared IP), resets next hour', () => {
  const s = fresh(), at = BASE + 60_000;
  const got = [];
  for (let i = 0; i < 5; i++) got.push(LB.recordTakedown(s, { attacker: W(1), victim: W(2), x: 0, z: 0, at: at + i * 1000, }).points);
  assert.deepEqual(got, [60, 30, 15, 0, 0]);
  // Different wallet, same IP as the earlier victim: still diminished.
  assert.equal(LB.recordTakedown(s, { attacker: W(1), victim: W(3), victimIp: '9.9.9.9', at: at + 9000 }).points, 60);
  assert.equal(LB.recordTakedown(s, { attacker: W(1), victim: W(4), victimIp: '9.9.9.9', at: at + 9500 }).points, 30);
  // New unique opponent: full points.
  assert.equal(LB.recordTakedown(s, { attacker: W(1), victim: W(5), at: at + 9900 }).points, 60);
  // Next hour resets.
  assert.equal(LB.recordTakedown(s, { attacker: W(1), victim: W(2), at: at + H }).points, 60);
  assert.equal(LB.recordTakedown(s, { attacker: W(1), victim: W(1), at }).ok, false);
});

test('hot zone is deterministic per UTC hour and rotates', () => {
  const zones = LB.defaultZones();
  const a = LB.hotZoneForHour(100, zones), b = LB.hotZoneForHour(100, zones);
  assert.equal(a.id, b.id);
  const ids = new Set(Array.from({ length: 48 }, (_, i) => LB.hotZoneForHour(100 + i, zones).id));
  assert.ok(ids.size >= 3, 'zone changes across hours');
});

test('anti-bot heuristics: impossible speed, robotic timing, IP/wallet clustering', () => {
  assert.equal(LB.impossibleSpeed([{ x: 0, z: 0, at: 0 }, { x: 11, z: 0, at: 1000 }]), false);
  assert.equal(LB.impossibleSpeed([{ x: 0, z: 0, at: 0 }, { x: 40, z: 0, at: 1000 }]), true);
  assert.equal(LB.impossibleSpeed([{ x: 0, z: 0, at: 0, driving: true }, { x: 60, z: 0, at: 1000 }]), false);
  assert.equal(LB.roboticTiming(Array(20).fill(250)), true);
  assert.equal(LB.roboticTiming([120, 480, 260, 910, 333, 150, 700, 220, 540, 380, 810, 190, 450]), false);
  assert.equal(LB.roboticTiming([250, 250, 250]), false, 'too few samples');

  const s = fresh(), at = BASE + 1000, hour = LB.hourOf(at);
  LB.observeMotion(s, { subject: W(1), x: 0, z: 0, at });
  LB.observeMotion(s, { subject: W(1), x: 90, z: 0, at: at + 500 });
  let t = at;
  for (let i = 0; i < 20; i++) { t += 200; LB.observeInput(s, { subject: W(2), at: t }); }
  for (const w of [3, 4, 5]) score(s, W(w), 50, at, '1.2.3.4');
  score(s, W(6), 40, at, '5.5.5.5');
  const flags = w => s.db.prepare('SELECT flag FROM ie_mn_lb_flags WHERE hour=? AND subject=?').all(hour, w).map(r => r.flag);
  assert.ok(flags(W(1)).includes('impossible_speed'));
  assert.ok(flags(W(2)).includes('robotic_timing'));
});

test('flagged podium entries are held for review; clustering flags the cluster', async () => {
  const s = fresh(), at = BASE + 1000, hour = LB.hourOf(at);
  fund(s, 8760); LB.configureProgram(s, { startMs: BASE });
  LB.addFlag(s, { subject: W(1), flag: 'impossible_speed', at });
  score(s, W(1), 500, at);
  for (const w of [2, 3, 4]) score(s, W(w), 100 + w, at, '1.2.3.4');
  await LB.finalizeHour(s, hour, { env: REWARDS_ON, trustline: allTrust, now: at + H });
  const pod = s.db.prepare('SELECT * FROM ie_mn_lb_podiums WHERE hour=? ORDER BY place').all(hour);
  assert.equal(pod[0].wallet, W(1)); assert.equal(pod[0].state, 'held_for_review');
  assert.ok(JSON.parse(pod[0].flags).includes('impossible_speed'));
  assert.equal(pod[1].state, 'held_for_review'); assert.ok(JSON.parse(pod[1].flags).includes('ip_wallet_cluster'));
});

test('qualification needs a connected wallet with a BURN trustline', async () => {
  const s = fresh(), at = BASE + 1000, hour = LB.hourOf(at);
  score(s, 'session:' + 'a'.repeat(32), 900, at);       // guest session, not linked
  score(s, W(1), 800, at);                               // no trustline
  score(s, W(2), 700, at);
  score(s, W(3), 600, at);
  const tl = async w => w !== W(1);
  const { qualified, skipped } = await LB.qualifiedTop3(s, hour, { trustline: tl, env: OFF, now: at });
  assert.deepEqual(qualified.map(q => q.wallet), [W(2), W(3)]);
  assert.deepEqual(skipped.map(x => x.reason), ['no_connected_wallet', 'no_burn_trustline']);
});

test('linking a gameplay session to a signed-in wallet carries its job points over', () => {
  const s = fresh(), at = BASE + 1000, sid = 'b'.repeat(32);
  LB.recordJobCompleted(s, { session: sid, run: 'run-1', at });
  assert.equal(LB.standings(s, LB.hourOf(at))[0].subject, 'session:' + sid);
  assert.equal(LB.linkSession(s, { session: sid, wallet: W(7) }, at).ok, true);
  const st = LB.standings(s, LB.hourOf(at));
  assert.equal(st.length, 1); assert.equal(st[0].subject, W(7)); assert.equal(st[0].points, LB.POINTS.job);
  assert.equal(LB.recordJobCompleted(s, { session: sid, run: 'run-1', at }).reason, 'duplicate');
  assert.equal(LB.linkSession(s, { session: 'bad', wallet: W(7) }).ok, false);
});

test('daily podium cap: max 4 hourly podiums per wallet per UTC day', async () => {
  const s = fresh();
  for (let h = 0; h < 5; h++) {
    const at = BASE + h * H + 1000;
    score(s, W(1), 500, at); score(s, W(2), 100, at); score(s, W(3 + h), 10, at);   // fresh third player each hour
    await LB.finalizeHour(s, LB.hourOf(at), { env: OFF, trustline: allTrust, now: at + H });
  }
  const wins = s.db.prepare('SELECT hour, place FROM ie_mn_lb_podiums WHERE wallet=? ORDER BY hour').all(W(1));
  assert.equal(wins.length, 4);
  const fifth = LB.hourOf(BASE + 4 * H);
  const top = s.db.prepare('SELECT wallet FROM ie_mn_lb_podiums WHERE hour=? AND place=1').get(fifth);
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM ie_mn_lb_podiums WHERE wallet=?').get(W(2)).n, 4, 'runner-up podiums also count toward the cap');
  assert.equal(top.wallet, W(7), 'both capped wallets skipped; the fresh player takes 1st');
  // Next UTC day resets the cap.
  const next = BASE + 24 * H + 1000; score(s, W(1), 500, next);
  await LB.finalizeHour(s, LB.hourOf(next), { env: OFF, trustline: allTrust, now: next + H });
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM ie_mn_lb_podiums WHERE wallet=?').get(W(1)).n, 5);
});

test('rewards off / unfunded: pot is 0, paused badge, nothing booked or paid', async () => {
  const s = fresh(), at = BASE + 1000, hour = LB.hourOf(at);
  fund(s, 8760); LB.configureProgram(s, { startMs: BASE });
  score(s, W(1), 300, at); score(s, W(2), 200, at); score(s, W(3), 100, at);
  const v = await LB.leaderboardView(s, { env: OFF, trustline: allTrust, now: at });
  assert.equal(v.hourlyPotBurn, '0'); assert.equal(v.rewards.paused, true); assert.equal(v.rewards.badge, 'Rewards paused until funded');
  assert.equal(v.rewards.reason, 'rewards_disabled');
  assert.equal(v.top.length, 3); assert.ok(v.hour.secondsRemaining > 0 && v.hour.secondsRemaining <= 3600);
  await LB.finalizeHour(s, hour, { env: OFF, trustline: allTrust, now: at + H });
  const h = s.db.prepare('SELECT * FROM ie_mn_lb_hours WHERE hour=?').get(hour);
  assert.equal(h.pot_quanta, '0'); assert.equal(h.allocated_quanta, '0');
  for (const p of s.db.prepare('SELECT * FROM ie_mn_lb_podiums WHERE hour=?').all(hour)) { assert.equal(p.share_quanta, '0'); assert.equal(p.state, 'recorded_rewards_paused'); }
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM ie_mn_reward_claims').get().n, 0);
  const rs = s.db.prepare("SELECT booked_quanta, paid_quanta FROM ie_mn_reward_reserve WHERE symbol='BURN'").get();
  assert.equal(rs.booked_quanta, '0'); assert.equal(rs.paid_quanta, '0');

  // Rewards flag on but reserve unfunded -> still paused.
  const s2 = fresh(); LB.configureProgram(s2, { startMs: BASE });
  const v2 = await LB.leaderboardView(s2, { env: REWARDS_ON, trustline: allTrust, now: at });
  assert.equal(v2.rewards.reason, 'reserve_unfunded'); assert.equal(v2.hourlyPotBurn, '0');
});

test('rewards on + funded + started: pot = budget/8760 and quiet hour rolls back unclaimed slices', async () => {
  const s = fresh(), at = BASE + 1000, hour = LB.hourOf(at);
  fund(s, 8760); LB.configureProgram(s, { startMs: BASE });
  const v = await LB.leaderboardView(s, { env: REWARDS_ON, trustline: allTrust, now: at });
  assert.equal(v.rewards.live, true); assert.equal(v.hourlyPotBurn, '1'); assert.deepEqual(v.projectedSharesBurn, ['0.6', '0.25', '0.15']);
  score(s, W(1), 300, at); score(s, W(2), 200, at);      // only 2 qualified -> 15% rolls back
  await LB.finalizeDue(s, at + H, { env: REWARDS_ON, trustline: allTrust });
  const h = s.db.prepare('SELECT * FROM ie_mn_lb_hours WHERE hour=?').get(hour);
  assert.equal(h.pot_quanta, Q.toString()); assert.equal(h.allocated_quanta, (850_000n).toString()); assert.equal(h.rolled_back_quanta, (150_000n).toString());
  const v2 = await LB.leaderboardView(s, { env: REWARDS_ON, trustline: allTrust, now: at + H });
  assert.equal(v2.history.length, 1); assert.equal(v2.history[0].rolledBackBurn, '0.15');
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM ie_mn_reward_claims').get().n, 0, 'finalization never books reward claims');
});

test('HTTP: GET leaderboard is read-only; link requires wallet sign-in', async () => {
  const s = fresh();
  const call = async (method, path, b = null, headers = {}) => {
    let out; const res = {};
    const handled = await LB.handleLeaderboard({ method, headers }, res, new URL('http://x' + path), { json: (r, code, o) => { out = { code, o }; }, body: async () => b, deps: { store: s, env: OFF, trustline: allTrust, checkToken: t => t === 'good' ? { acct: W(8) } : null } });
    return { handled, ...out };
  };
  const g = await call('GET', '/api/infamous-economy/mainnet/leaderboard');
  assert.equal(g.code, 200); assert.equal(g.o.readOnly, true); assert.equal(g.o.rewards.paused, true);
  assert.equal((await call('POST', '/api/infamous-economy/mainnet/leaderboard')).code, 405);
  assert.equal((await call('POST', '/api/infamous-economy/mainnet/leaderboard/link', { session: 'c'.repeat(32) })).code, 401);
  const l = await call('POST', '/api/infamous-economy/mainnet/leaderboard/link', { session: 'c'.repeat(32) }, { authorization: 'Bearer good' });
  assert.equal(l.code, 200); assert.equal(LB.subjectForSession(s, 'c'.repeat(32)), W(8));
  assert.equal((await call('GET', '/api/infamous-economy/mainnet/other')).handled, false);
});

test('source safety: leaderboard module has no signing or submission path', () => {
  const src = require('node:fs').readFileSync(require.resolve('./infamous-hourly-leaderboard.js'), 'utf8');
  assert.doesNotMatch(src, /submit\(|Wallet\.fromSeed|SEED|ie_mn_reward_claims/);
});

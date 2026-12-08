// node client/space/war-core.test.mjs (in npm run test:orbital)
import assert from 'node:assert/strict';
import * as W from './war-core.mjs';
import { SYSTEMS, STATIONS } from './gof-core.mjs';
import { RACES } from './races-core.mjs';

const T0 = 1.8e9;
// map shape: 5 homes (one per power, at the real stations/bases), every sector in a real system, shares sum to 100
assert.equal(W.SECTORS.filter(s => s.home).length, 5);
for (const p of W.POWER_IDS) assert.ok(W.HOME_OF[p], 'home for ' + p);
for (const s of W.SECTORS) { assert.ok(SYSTEMS[s.system]); assert.equal(Object.values(s.start).reduce((a, b) => a + b, 0), 100, s.id); assert.ok(W.NEAR[s.id].length >= 2, s.id); }
for (const [f, st] of [['league', 'burn-station'], ['covenant', 'ashfall-rig'], ['corsairs', 'redline']]) { const s = W.sectorAt(STATIONS[st].system, STATIONS[st].pos); assert.equal(s?.home, f, 'station sits in its home sector ' + st); }
for (const r of Object.values(RACES)) assert.equal(W.sectorAt(r.home.system, r.home.pos)?.home, r.id, 'race base in its home sector');
assert.equal(W.sectorAt('burn', { x: 99999, y: 0, z: 0 }), null);
assert.equal(W.sectorAt('burn', { x: NaN, y: 0, z: 0 }), null);
assert.equal(W.powerOfTag('CORSAIR · Specialist'), 'corsairs'); assert.equal(W.powerOfTag(''), null);

// push: moves exactly amt points, from `from` first, flips with hysteresis, never touches homes
let w = W.newWar(T0);
const d0 = { ...w.c['burn-drift'] };
let r = W.push(w, 'burn-drift', 'corsairs', 8, { why: 'test', from: 'league' }, T0);
assert.equal(r.moved, 8); assert.equal(r.w.c['burn-drift'].corsairs, d0.corsairs + 8); assert.equal(r.w.c['burn-drift'].league, d0.league - 8);
assert.deepEqual(w.c['burn-drift'], d0, 'push is pure');
assert.equal(r.flip?.to, 'corsairs', '53 vs 47 clears the flip margin');
assert.equal(W.push(w, 'burn-home', 'corsairs', 30, 'x', T0).moved, 0, 'home sectors never move');
r = W.push(w, 'burn-drift', 'corsairs', 6, { from: 'league' }, T0); assert.equal(r.flip, null, '51 vs 49 is inside the flip margin: no flip'); assert.equal(r.w.own['burn-drift'], 'league');
for (const s of W.SECTORS) { const sum = Object.values(r.w.c[s.id]).reduce((a, b) => a + b, 0); assert.equal(sum, 100); }

// AI schedule: deterministic, closed-form catch-up bounded, shares stay valid, no power wiped, front lines stay alive
const a1 = W.stepWar(W.newWar(T0), T0 + 86400 * 2), a2 = W.stepWar(W.stepWar(W.newWar(T0), T0 + 86400), T0 + 86400 * 2);
assert.deepEqual(a1.c, a2.c, 'same result stepping in one go or in two');
let t = T0; w = W.newWar(T0); let minHot = 99;
for (let d = 0; d < 21; d++) {
  t += 86400; const ms0 = performance.now(); w = W.stepWar(w, t); assert.ok(performance.now() - ms0 < 200, 'a full day catch-up stays cheap');
  for (const s of W.SECTORS) { const c = w.c[s.id], sum = Object.values(c).reduce((a, b) => a + b, 0); assert.equal(sum, 100, s.id); if (s.home) assert.equal(c[s.home], 100); assert.ok(c[w.own[s.id]] > 0); }
  const own = {}; for (const s of W.SECTORS) own[w.own[s.id]] = (own[w.own[s.id]] || 0) + 1;
  for (const p of W.POWER_IDS) assert.ok(own[p] >= 1, p + ' keeps its home');
  assert.ok(Math.max(...Object.values(own)) <= 7, 'no AI snowball');
  minHot = Math.min(minHot, W.SECTORS.filter(s => W.contested(w, s.id)).length);
}
assert.ok(minHot >= 1, 'some sector is always contested');
const big = W.stepWar(W.newWar(T0), T0 + 86400 * 400); assert.equal(big.epoch, Math.floor((T0 + 86400 * 400) / W.WAR.tickS), 'long idle skips ahead');
assert.ok(w.log.length <= W.WAR.logMax);
// clean: junk and tampered shares fall back to the default map
const cw = W.cleanWar({ v: 1, epoch: 'x', c: { 'burn-drift': { league: 90, corsairs: 90 }, 'burn-home': { vorr: 100 } }, own: { 'burn-drift': 'nobody' }, log: [{ s: 'nope' }] }, T0);
assert.deepEqual(cw.c['burn-drift'], W.SECTOR['burn-drift'].start); assert.equal(cw.c['burn-home'].league, 100); assert.equal(cw.log.length, 0);
const rt = W.cleanWar(JSON.parse(JSON.stringify(w)), t); assert.deepEqual(rt.c, w.c); assert.deepEqual(rt.own, w.own);
// PvP only in contested sectors, never at a home
w = W.newWar(T0);
assert.equal(W.pvpZone(w, 'burn', STATIONS['burn-station'].pos), null);
assert.equal(W.pvpZone(w, 'burn', W.SECTOR['burn-drift'].at)?.id, 'burn-drift');
w = W.push(w, 'burn-drift', 'league', 40, { from: 'corsairs' }, T0).w; assert.equal(W.pvpZone(w, 'burn', W.SECTOR['burn-drift'].at), null, 'a held sector is not a PvP zone');
// leaders orbit their power's focus sector
for (const L of W.LEADERS) { const p = W.leaderAt(w, L, T0); assert.ok(W.SECTOR[p.sector]); assert.ok(Math.hypot(p.x - W.SECTOR[p.sector].at.x, p.z - W.SECTOR[p.sector].at.z) < W.SECTOR[p.sector].r); }
assert.ok(JSON.stringify(W.warView(w, T0)).length < 2600, 'public view stays small');

// ranks, perks, awards with daily caps, wing bonus, faction switch cooldown
assert.equal(W.rankFor(0).name, 'Recruit'); assert.equal(W.rankFor(900).name, 'Squad Leader'); assert.equal(W.rankFor(1e6).name, 'Commander'); assert.equal(W.rankFor(1e6).next, null);
assert.ok(W.rankFor(3500).perks.pay > W.rankFor(400).perks.pay);
let rec = {}, ms = T0 * 1000, got = 0;
for (let i = 0; i < 400; i++) { const a = W.award(rec, 'league', 'mission', ms); rec = a.rec; got += a.xp; }
assert.equal(got, W.WAR.dayXp, 'daily XP cap'); assert.ok(rec.di <= W.WAR.dayInf);
assert.equal(W.award(rec, 'league', 'mission', ms + 86400e3).xp, W.XP.mission, 'cap resets the next day');
assert.equal(W.award({}, 'vorr', 'kill', ms).xp, 0, 'races are not joinable');
assert.equal(W.award({}, 'league', 'nonsense', ms).xp, 0);
const wingRec = { wing: { id: 'voss', until: ms + 60e3 } };
assert.equal(W.award(wingRec, 'league', 'mission', ms).xp, Math.round(W.XP.mission * 1.5)); assert.equal(W.award(wingRec, 'corsairs', 'mission', ms).xp, W.XP.mission, 'another faction\'s leader gives no bonus');
assert.equal(W.switchBlocked({ sw: { f: 'league', at: ms } }, 'corsairs', ms + 3600e3), ms + W.WAR.switchMs);
assert.equal(W.switchBlocked({ sw: { f: 'league', at: ms } }, 'league', ms + 1), 0, 'rejoining the same faction is free');
assert.equal(W.switchBlocked({ sw: { f: 'league', at: ms } }, 'corsairs', ms + W.WAR.switchMs + 1), 0);
const cl = W.cleanPlayer({ xp: { league: -5, vorr: 99, covenant: 12.4 }, sw: { f: 'vorr' }, vic: Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['k' + i, i])) });
assert.deepEqual(cl.xp, { covenant: 12 }); assert.equal(cl.sw, null); assert.ok(Object.keys(cl.vic).length <= 8);
assert.ok(JSON.stringify(W.cleanPlayer(rec)).length < 400, 'a player record stays tiny');
console.log('war-core ok');

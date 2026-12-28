// node server/space-conquest.test.mjs — Ground Conquest server ops: war-battle-start / war-battle-end (war + practice),
// renown (class unlocks) clamps and caps, tokens, battle length, daily caps, kill switches, the co-op relay over the
// space presence socket (zone, rate, size, off) and the faction-pick room counts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSpaceGof } from './space-gof.mjs';
import * as WR from '../client/space/war-core.mjs';
import * as K from '../client/conquest/conquest-core.mjs';
const require = createRequire(import.meta.url);
const Pvp = require('./space-war-pvp.js');

let t = Date.UTC(2026, 11, 8, 15);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-')), file = path.join(dir, 'space-gof.json');
const g0 = createSpaceGof({ file, now: () => t });
const KA = g0.playerKey({ guest: 'gCqMember01' }), KP = g0.playerKey({ guest: 'gCqPractice1' });
g0.op(KA, { op: 'dock', station: 'burn-station' }); g0.op(KP, { op: 'undock' }); g0.flush();
const d0 = JSON.parse(fs.readFileSync(file, 'utf8')); d0.players[KA].s.rep = { league: 30 }; fs.writeFileSync(file, JSON.stringify(d0));
const g = createSpaceGof({ file, now: () => t });
const json = (o, code, body) => { o.code = code; o.body = body; };
let ipN = 1;
async function hop(guest, b, dt = 1500) { const x = { code: 0, body: null }; t += dt; await g.handle({ method: 'POST', headers: { 'x-bc-guest': guest } }, x, new URL('http://x/api/space/gof'), { json, body: async () => b, who: () => null, ip: '10.4.' + (ipN++ % 200) + '.1' }); return x; }
async function view(guest) { const x = { code: 0, body: null }; t += 10; await g.handle({ method: 'GET', headers: { 'x-bc-guest': guest } }, x, new URL('http://x/api/space/gof/war'), { json, body: async () => null, who: () => null, ip: '10.5.0.' + (ipN++ % 200) }); return x.body.war; }
assert.ok((await hop('gCqMember01', { op: 'join', faction: 'league' })).body.ok);

// sector lists stay in step: relay zones cover every non-home war sector × joinable faction
const nonHome = WR.SECTORS.filter(s => !s.home).map(s => s.id).sort();
assert.deepEqual([...Pvp.WAR_SECTORS].sort(), nonHome, 'space-war-pvp WAR_SECTORS = war-core non-home sectors');
assert.equal(Pvp.CONQUEST_ZONES.length, nonHome.length * 3);

// ---- war battle: members only, not home sectors, token once, plausible length
let r = await hop('gCqPractice1', { op: 'war-battle-start', sector: 'burn-drift' }); assert.equal(r.body.reason, 'not_member');
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-home' }); assert.equal(r.body.reason, 'bad_sector');
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'nowhere' }); assert.equal(r.body.reason, 'bad_sector');
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-drift' }); assert.ok(r.body.ok, JSON.stringify(r.body).slice(0, 200));
const b1 = r.body.battle; assert.equal(b1.me, 'league'); assert.ok(b1.foe && b1.foe !== 'league'); assert.match(b1.token, /^[a-z0-9]{6,24}$/); assert.equal(b1.renown, 0);
r = await hop('gCqMember01', { op: 'war-battle-end', token: b1.token, won: true, kills: 5 }, 10_000); assert.equal(r.body.reason, 'battle_short', 'a 10 s battle does not count');
r = await hop('gCqMember01', { op: 'war-battle-end', token: b1.token, won: true }); assert.equal(r.body.reason, 'no_battle', 'token spent even when too short');
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-drift' }); const b2 = r.body.battle;
r = await hop('gCqMember01', { op: 'war-battle-end', token: 'wrongtoken1', won: true }, 120_000); assert.equal(r.body.reason, 'no_battle');
// win after 2 min: war XP + influence; kills clamped by length (120 s / 5 = 24), renown capped per battle
const xp0 = (await view('gCqMember01')).me.xp.league || 0;
r = await hop('gCqMember01', { op: 'war-battle-end', token: b2.token, won: true, kills: 9999, caps: 9999 }, 1000);
assert.ok(r.body.ok, JSON.stringify(r.body).slice(0, 300)); const res = r.body.result;
assert.equal(res.won, true); assert.equal(res.xp, WR.XP.battle); assert.ok(res.kills <= 25 && res.caps <= 8, 'kills/caps clamped by battle length');
assert.equal(res.renown, WR.RENOWN.perBattle, 'renown capped per battle'); assert.equal(res.total, WR.RENOWN.perBattle);
let me = (await view('gCqMember01')).me; assert.equal(me.xp.league, xp0 + WR.XP.battle); assert.equal(me.renown, WR.RENOWN.perBattle); assert.equal(me.today.battles, 1);
// a loss pushes the foe in that sector and still earns the small renown
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-drift' }); const b3 = r.body.battle; const foeShare0 = (await view('gCqMember01')).sectors.find(s => s.id === 'burn-drift').c[b3.foe] || 0;
r = await hop('gCqMember01', { op: 'war-battle-end', token: b3.token, won: false, kills: 0, caps: 0 }, 90_000);
assert.ok(r.body.ok); assert.equal(r.body.result.xp, WR.XP.battleLoss); assert.equal(r.body.result.renown, WR.RENOWN.loss);
assert.ok(((await view('gCqMember01')).sectors.find(s => s.id === 'burn-drift').c[b3.foe] || 0) >= foeShare0, 'loss gives the foe ground');
// a battle older than battleMaxS expired
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-belt' }); const b4 = r.body.battle;
r = await hop('gCqMember01', { op: 'war-battle-end', token: b4.token, won: true }, (WR.WAR.battleMaxS + 5) * 1000); assert.equal(r.body.reason, 'expired');

// ---- practice: anyone, any joinable side, renown only, no territory, own daily cap
const wv0 = JSON.stringify((await view('gCqPractice1')).sectors);
r = await hop('gCqPractice1', { op: 'war-battle-start', sector: 'ash-field', practice: true, me: 'corsairs', foe: 'lattice' });
assert.ok(r.body.ok); const p1 = r.body.battle; assert.equal(p1.practice, true); assert.equal(p1.me, 'corsairs'); assert.equal(p1.foe, 'lattice');
r = await hop('gCqPractice1', { op: 'war-battle-start', sector: 'ash-field', practice: true, me: 'vorr', foe: 'vorr' }); assert.equal(r.body.battle.me, 'league', 'races are not a playable side'); assert.notEqual(r.body.battle.foe, 'league');
const p2 = r.body.battle;   // replaced p1 (one live battle per player)
r = await hop('gCqPractice1', { op: 'war-battle-end', token: p1.token, won: true }, 70_000); assert.equal(r.body.reason, 'no_battle', 'a new start replaces the old token');
r = await hop('gCqPractice1', { op: 'war-battle-end', token: p2.token, won: true, kills: 4, caps: 1 }, 70_000);
assert.ok(r.body.ok); assert.equal(r.body.result.practice, true); assert.equal(r.body.result.renown, 4 * WR.RENOWN.kill + WR.RENOWN.capture + WR.RENOWN.win);
assert.equal(r.body.result.xp, undefined, 'practice gives no war XP');
let pv = await view('gCqPractice1'); assert.equal(pv.me.faction, null); assert.equal(pv.me.renown, r.body.result.total); assert.equal(pv.me.today.practice, 1);
// practice daily cap
const rec = () => JSON.parse(JSON.stringify(g.flush() || 0)) && JSON.parse(fs.readFileSync(file, 'utf8')).warp[KP].r;
for (let i = 1; i < WR.WAR.practiceDay; i++) { const s0 = await hop('gCqPractice1', { op: 'war-battle-start', sector: 'ash-field', practice: true }); assert.ok(s0.body.ok); const e0 = await hop('gCqPractice1', { op: 'war-battle-end', token: s0.body.battle.token, won: false }, 61_000); assert.ok(e0.body.ok, JSON.stringify(e0.body)); }
r = await hop('gCqPractice1', { op: 'war-battle-start', sector: 'ash-field', practice: true }); assert.equal(r.body.reason, 'daily_cap');
// daily renown cap: total renown today never exceeds RENOWN.day
assert.ok((await view('gCqPractice1')).me.today.renown <= WR.RENOWN.day);
// tampered records are cleaned on load (renown clamp, unknown keys dropped)
const clean = WR.cleanPlayer({ rn: 9e99, rd: -4, pd: 'x', bt: { id: 'abc', s: 'burn-drift', me: 'league', foe: 'vorr', at: 1, p: 1 }, junk: 1 });
assert.equal(clean.rn, WR.RENOWN.max); assert.equal(clean.rd, 0); assert.equal(clean.pd, 0); assert.equal(clean.bt.p, 1); assert.equal(clean.junk, undefined);
// record stays tiny
g.flush(); assert.ok(JSON.stringify(rec()).length < 400, 'per-player war record stays small');
// unlocks follow renown (client table)
assert.ok(K.unlocked('trooper', 0) && K.unlocked('heavy', 0) && K.unlocked('sniper', 0) && !K.unlocked('engineer', 0));
assert.ok(K.unlocked('engineer', 150) && !K.unlocked('officer', 399) && K.unlocked('elite', 900));

// record cap: a flood of one-off practice guests never evicts a member's war record (throwaways go first)
for (let i = 0; i < 3005; i++) await hop('gCqFlood' + String(i).padStart(5, '0'), { op: 'war-battle-start', sector: 'burn-moon', practice: true }, 5);
g.flush(); const warp = JSON.parse(fs.readFileSync(file, 'utf8')).warp; assert.ok(Object.keys(warp).length <= 3000); assert.ok(warp[KA]?.r?.xp?.league > 0, 'member record kept');
// ---- kill switches
process.env.SPACE_CONQUEST = '0';
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-drift' }); assert.equal(r.body.reason, 'closed');
delete process.env.SPACE_CONQUEST;
process.env.SPACE_WAR = '0';
r = await hop('gCqMember01', { op: 'war-battle-start', sector: 'burn-drift', practice: true }); assert.equal(r.body.reason, 'closed');
delete process.env.SPACE_WAR;

// ---- space Conquest (client/space/space-conquest.mjs): practice + space:true, own daily count, own kill switch, renown only
{
  const SG = 'gCqSpace0001';
  r = await hop(SG, { op: 'war-battle-start', sector: 'burn-drift', practice: true, space: true, me: 'league', foe: 'corsairs' });
  assert.ok(r.body.ok && r.body.battle.space === true && r.body.battle.practice === true, JSON.stringify(r.body).slice(0, 200));
  const tk = r.body.battle.token;
  r = await hop(SG, { op: 'war-battle-end', token: tk, won: true, kills: 999, caps: 999 }, 120_000);
  assert.ok(r.body.ok && r.body.result.space === true && r.body.result.practice === true);
  assert.ok(r.body.result.kills <= 120 / 5 && r.body.result.caps <= 120 / 20 + 1, 'kills/caps clamped by battle time');
  assert.ok(r.body.result.renown > 0 && r.body.result.renown <= WR.RENOWN.perBattle); assert.equal(r.body.result.xp, undefined, 'no war XP'); assert.equal(r.body.result.flip, undefined, 'no territory');
  let v = await view(SG); assert.equal(v.me.today.space, 1); assert.equal(v.me.today.practice, 0, 'ground practice count untouched');
  for (let i = 1; i < WR.WAR.spaceDay; i++) { const s0 = await hop(SG, { op: 'war-battle-start', sector: 'burn-drift', practice: true, space: true }); assert.ok(s0.body.ok); await hop(SG, { op: 'war-battle-end', token: s0.body.battle.token, won: false }, 70_000); }
  r = await hop(SG, { op: 'war-battle-start', sector: 'burn-drift', practice: true, space: true }); assert.equal(r.body.reason, 'daily_cap', 'space battles have their own daily cap');
  r = await hop(SG, { op: 'war-battle-start', sector: 'burn-drift', practice: true }); assert.ok(r.body.ok, 'ground practice still open after the space cap');
  process.env.SPACE_CONQUEST_SPACE = '0'; r = await hop('gCqSpace0002', { op: 'war-battle-start', sector: 'burn-drift', practice: true, space: true }); assert.equal(r.body.reason, 'closed');
  r = await hop('gCqSpace0002', { op: 'war-battle-start', sector: 'burn-drift', practice: true }); assert.ok(r.body.ok, 'SPACE_CONQUEST_SPACE=0 leaves ground practice alone'); delete process.env.SPACE_CONQUEST_SPACE;
  process.env.SPACE_CONQUEST = '0'; r = await hop('gCqSpace0003', { op: 'war-battle-start', sector: 'burn-drift', practice: true, space: true }); assert.equal(r.body.reason, 'closed'); delete process.env.SPACE_CONQUEST;
  assert.equal(WR.cleanPlayer({ sc: 5, bt: { id: 'abc', s: 'burn-drift', p: 1, sp: 1, at: 1 } }).bt.sp, 1); assert.equal(WR.cleanPlayer({ bt: { id: 'abc', s: 'burn-drift', sp: 1, at: 1 } }).bt.sp, undefined, 'sp only on practice tokens');
}

// ---- co-op relay (presence socket): only inside a gc: zone, ≤ 6 frames/s, size capped, untouched payload
let rt = 1000;
const relay = Pvp.create({ runtime: () => null, now: () => rt });
const mk = (id, zone) => ({ id, zone, shard: zone ? {} : null, sent: [] });
const A = mk(1, 'gc:burn-drift:league'), B = mk(2, 'gc:burn-drift:league'), C = mk(3, 'gc:burn-drift:corsairs'), D = mk(4, 'sys:burn');
const all = [A, B, C, D], io = p => ({ send: (q, o) => q.sent.push(o), peers: () => all });
const frame = d => JSON.stringify({ t: 'gc', d });
assert.equal(relay.message(A, frame({ k: 's', s: { t: 1 } }), {}, io(A)), 'gc');
assert.deepEqual(B.sent.at(-1), { t: 'space', e: 'gc', from: 1, d: { k: 's', s: { t: 1 } } }); assert.equal(C.sent.length, 0, 'other faction room gets nothing'); assert.equal(D.sent.length, 0); assert.equal(A.sent.length, 0, 'no echo');
assert.equal(relay.message(D, frame({ k: 'h', h: [[1, 10]] }), {}, io(D)), 'gc_zone', 'flight zones cannot relay');
for (let i = 0; i < 5; i++) assert.equal(relay.message(A, frame({ k: 'h', h: [] }), {}, io(A)), 'gc');
assert.equal(relay.message(A, frame({ k: 'h', h: [] }), {}, io(A)), 'gc_rate', '7th frame in a second is dropped');
rt += 1001; assert.equal(relay.message(A, frame({ k: 'h', h: [] }), {}, io(A)), 'gc');
assert.equal(relay.message(A, frame({ k: 's', pad: 'x'.repeat(2100) }), {}, io(A)), null, 'oversize frames are not relayed');
rt += 1001; assert.equal(relay.message(A, '{"t":"gc","d":null}', {}, io(A)), 'gc_bad');
process.env.SPACE_CONQUEST = '0'; rt += 1001; assert.equal(relay.message(A, frame({ k: 's' }), {}, io(A)), 'gc_off'); delete process.env.SPACE_CONQUEST;
// host snapshot of a full battle fits the relay cap
const bst = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 24 }); for (let i = 0; i < 300; i++) K.step(bst, .1);
assert.ok(frame({ k: 's', s: K.snapshot(bst) }).length < 2000, 'a 24-soldier snapshot fits in one relay frame');

// ---- faction-pick room counts from presence stats
assert.deepEqual(Pvp.rooms({ 'gc:burn-drift:league': [3, 1], 'gc:burn-drift:covenant': [2], 'sys:burn': [9] }, 'burn-drift'), { league: 4, corsairs: 0, covenant: 2 });
assert.equal(Pvp.rooms({}, 'burn-home'), null); assert.equal(Pvp.rooms({}, '../x'), null);
// presence accepts the Conquest zones
const Mmo = require('./space-mmo.js'); assert.ok(Mmo.stats && typeof Mmo.attach === 'function');
console.log('space-conquest server tests passed');
process.exit(0);

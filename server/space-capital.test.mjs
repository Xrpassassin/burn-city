// node server/space-capital.test.mjs — capital-ship battles (capital-core.mjs + space-gof.mjs `war-cap`): flagship per
// contested sector, escort pool, boarding, shield generator, reactor core, sector flip to the winning member faction,
// debris + cooldown + ground unlock, practice battles, rates, persistence, kill switch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSpaceGof } from './space-gof.mjs';
import * as WR from '../client/space/war-core.mjs';
import * as CB from '../client/space/capital-core.mjs';

let t = Date.UTC(2026, 11, 10, 12);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-')), file = path.join(dir, 'space-gof.json');
const json = (o, code, body) => { o.code = code; o.body = body; };
let ipN = 1;
async function call(g, guest, method, p, b = null, dt = 1500) { const o = { code: 0, body: null }; t += dt; await g.handle({ method, headers: { 'x-bc-guest': guest } }, o, new URL('http://x' + p), { json, body: async () => b, who: () => null, ip: '10.9.' + (ipN++ % 250) + '.1' }); return o; }

// three pilots: a League member (the defender of burn-drift), a Corsair member and a factionless pilot, all in the Burn system
let g = createSpaceGof({ file, now: () => t });
const K = { lea: g.playerKey({ guest: 'gCapLeague01' }), cor: g.playerKey({ guest: 'gCapCorsair1' }), free: g.playerKey({ guest: 'gCapFree0001' }) };
g.op(K.lea, { op: 'dock', station: 'burn-station' }); g.op(K.cor, { op: 'undock' }); g.op(K.free, { op: 'undock' }); g.flush();
let d0 = JSON.parse(fs.readFileSync(file, 'utf8'));
d0.players[K.lea].s.rep = { league: 30 }; d0.players[K.cor].s = { ...d0.players[K.cor].s, rep: { corsairs: 30 }, system: 'crimson', docked: 'redline' };
fs.writeFileSync(file, JSON.stringify(d0));
g = createSpaceGof({ file, now: () => t });
assert.ok((await call(g, 'gCapLeague01', 'POST', '/api/space/gof', { op: 'join', faction: 'league' })).body.ok);
assert.ok((await call(g, 'gCapCorsair1', 'POST', '/api/space/gof', { op: 'join', faction: 'corsairs' })).body.ok);
g.flush(); d0 = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const k of [K.lea, K.cor]) d0.players[k].s = { ...d0.players[k].s, system: 'burn', docked: null };
fs.writeFileSync(file, JSON.stringify(d0));
g = createSpaceGof({ file, now: () => t });
const cap = (guest, b, dt) => call(g, guest, 'POST', '/api/space/gof', { op: 'war-cap', ...b }, dt).then(o => o.body);
const warView = async guest => (await call(g, guest, 'GET', '/api/space/gof/war', null, 10)).body.war;

// war view: burn-drift (League 55 / Corsairs 45, contested) fields the League flagship
let w = await warView('gCapCorsair1');
assert.equal(w.cap.on, true);
const drift = w.cap.ships.find(s => s.s === 'burn-drift'); assert.ok(drift, JSON.stringify(w.cap.ships)); assert.equal(drift.own, 'league');
assert.ok(!w.cap.ships.some(s => WR.SECTOR[s.s].home), 'no flagship battles in home sectors');
assert.ok(JSON.stringify(w).length < 5000, 'war view stays small with the cap block');
const pose = CB.capitalPose('burn-drift'), L = CB.CAPITALS.league, near = { x: pose.x + 600, y: pose.y, z: pose.z }, hangar = CB.hangarAt(pose, L);

// the defenders can't attack their own flagship; too far / wrong sector / home sectors are refused
let r = await cap('gCapLeague01', { sector: 'burn-drift', ...near }); assert.equal(r.reason, 'own_ship');
r = await cap('gCapCorsair1', { sector: 'burn-drift', x: pose.x + 9000, y: pose.y, z: pose.z }); assert.equal(r.reason, 'too_far');
r = await cap('gCapCorsair1', { sector: 'burn-home', ...near }); assert.equal(r.reason, 'bad_sector');
r = await cap('gCapCorsair1', { sector: 'ash-field', ...near }); assert.equal(r.reason, 'wrong_system');

// escort phase: a shared pool (12, +4 per extra pilot); at most 3 kills per sync; one sync per 0.9 s
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...near, kills: 2 }); assert.ok(r.ok, JSON.stringify(r));
let b = r.cap.b.find(x => x.s === 'burn-drift'); assert.equal(b.ph, 'escort'); assert.equal(b.pool0, 12); assert.equal(b.pool, 10);
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...near, kills: 3 }, 100); assert.equal(r.reason, 'slow_down');
r = await cap('gCapFree0001', { sector: 'burn-drift', ...near, kills: 50 }); assert.ok(r.ok);
b = r.cap.b.find(x => x.s === 'burn-drift'); assert.equal(b.pool0, 16, 'a second pilot grows the pool'); assert.equal(b.pool, 16 - 2 - 3, 'kills capped at 3 per sync'); assert.equal(b.pilots, 2);
// boarding is refused while the escorts still fly; a generator claim before boarding too
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, board: true }); assert.equal(r.cap.b[0].me.b, false);
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...near, part: 'gen' }); assert.equal(r.reason, 'phase');
let hangarOpen = false;
for (let i = 0; i < 10 && !hangarOpen; i++) { r = await cap('gCapCorsair1', { sector: 'burn-drift', ...near, kills: 3 }); hangarOpen = r.events.some(e => e.e === 'hangar'); }
assert.ok(hangarOpen); b = r.cap.b.find(x => x.s === 'burn-drift'); assert.equal(b.ph, 'board'); assert.equal(b.pool, 0);
// board: only near the hangar mouth
r = await cap('gCapCorsair1', { sector: 'burn-drift', x: hangar.x + 2000, y: hangar.y, z: hangar.z, board: true }); assert.equal(r.cap.b[0].me.b, false);
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, board: true }); assert.ok(r.events.some(e => e.e === 'boarded')); assert.equal(r.cap.b[0].me.b, true);
// the shield generator needs time inside (≥ 20 s), then the shield drops for everyone
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, part: 'gen' }); assert.equal(r.reason, 'too_soon');
t += 20e3; r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, part: 'gen' }); assert.ok(r.ok); assert.ok(r.events.some(e => e.e === 'shield'));
w = await warView('gCapFree0001'); assert.equal(w.cap.b.find(x => x.s === 'burn-drift').ph, 'reactor');
// a pilot who never boarded can't claim the core
r = await cap('gCapFree0001', { sector: 'burn-drift', ...near, part: 'core' }); assert.equal(r.reason, 'too_soon');
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, part: 'core' }); assert.equal(r.reason, 'too_soon');
t += 15e3; r = await cap('gCapCorsair1', { sector: 'burn-drift', ...hangar, part: 'core' });
assert.ok(r.ok, JSON.stringify(r)); const core = r.events.find(e => e.e === 'core'); assert.equal(core.win, 'corsairs');
assert.equal(r.xp, WR.XP.capital, 'the winners get capital war XP');
w = await warView('gCapCorsair1');
assert.equal(w.sectors.find(s => s.id === 'burn-drift').own, 'corsairs', 'the sector flipped to the winning faction');
assert.ok(w.log.some(l => l.s === 'burn-drift' && l.to === 'corsairs' && l.why === 'capital'));
const bd = w.cap.b.find(x => x.s === 'burn-drift'); assert.equal(bd.ph, 'escape'); assert.ok(bd.boomIn > 20 && bd.boomIn <= 22);
assert.equal(w.cap.d.length, 1); assert.equal(w.cap.d[0].own, 'league'); assert.ok(w.cap.cd['burn-drift'] > t); assert.equal(w.cap.won['burn-drift'].f, 'corsairs'); assert.equal(w.cap.won['burn-drift'].foe, 'league');
// after the boom: 'down'; a minute later the battle record is gone, the sector is on cooldown (no flagship), debris stays
t += 23e3; w = await warView('gCapCorsair1'); assert.equal(w.cap.b.find(x => x.s === 'burn-drift').ph, 'down');
t += 61e3; w = await warView('gCapCorsair1'); assert.ok(!w.cap.b.some(x => x.s === 'burn-drift')); assert.ok(!w.cap.ships.some(s => s.s === 'burn-drift'));
r = await cap('gCapCorsair1', { sector: 'burn-drift', ...near }); assert.equal(r.reason, 'cooldown');
assert.equal(CB.debrisField(w.cap.d[0]).length, CB.CHUNKS);
assert.deepEqual(CB.debrisField(w.cap.d[0]), CB.debrisField(w.cap.d[0]), 'debris layout is deterministic (every client agrees)');
// ground battle from the won sector: the winners own it now, the war-battle-start op takes the old owner as the foe
r = (await call(g, 'gCapCorsair1', 'POST', '/api/space/gof', { op: 'war-battle-start', sector: 'burn-drift', ...near })).body;
assert.ok(r.ok, JSON.stringify(r).slice(0, 200)); assert.equal(r.battle.me, 'corsairs'); assert.equal(r.battle.defend, true);

// persistence: cooldown, debris and the ground unlock survive a restart
g.flush(); g = createSpaceGof({ file, now: () => t });
w = await warView('gCapCorsair1'); assert.equal(w.cap.d.length, 1); assert.ok(w.cap.cd['burn-drift']); assert.equal(w.cap.won['burn-drift'].f, 'corsairs');

// practice: only factionless pilots fought → the flagship still dies, but no flip and a short cooldown
w = await warView('gCapFree0001');
const other = w.cap.ships.find(s => WR.SECTOR[s.s].system === 'burn');
if (other) {
  const p2 = CB.capitalPose(other.s), C2 = CB.CAPITALS[other.own], h2 = CB.hangarAt(p2, C2), own0 = w.sectors.find(s => s.id === other.s).own;
  for (let i = 0; i < 8; i++) await cap('gCapFree0001', { sector: other.s, ...h2, kills: 3 });
  await cap('gCapFree0001', { sector: other.s, ...h2, board: true }); t += 21e3; await cap('gCapFree0001', { sector: other.s, ...h2, part: 'gen' });
  t += 16e3; r = await cap('gCapFree0001', { sector: other.s, ...h2, part: 'core' }); assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.events.find(e => e.e === 'core').win, null);
  w = await warView('gCapFree0001'); assert.equal(w.sectors.find(s => s.id === other.s).own, own0, 'practice wins move no territory');
  assert.ok(w.cap.cd[other.s] - t < CB.CAP.practiceCdMs + 30e3);
}

// idle battles reset after 10 min without syncs
let bat = CB.newBattle('burn-belt', 'corsairs', 0); assert.ok(!CB.idle(bat, 60e3)); assert.ok(CB.idle(bat, CB.CAP.idleMs + 1));
// junk in the store is dropped
const clean = CB.cleanCap({ b: { 'burn-home': { own: 'league', ph: 'escort' }, nope: {}, 'burn-belt': { own: 'xx' } }, d: [{ s: 'burn-belt', own: 'league', at: 0 }, null], cd: { 'burn-belt': 1 } }, 1e9);
assert.deepEqual(clean.b, {}); assert.equal(clean.d.length, 0); assert.deepEqual(clean.cd, {});
// geometry helpers
const P = CB.capitalPose('cri-gate'), l = [30, -20, 140], back = CB.toLocal(P, CB.toWorld(P, l));
assert.ok(back.every((v, i) => Math.abs(v - l[i]) < 1e-6));
assert.ok(CB.inHull(P, CB.CAPITALS.vorr, P)); assert.ok(!CB.inHull(P, CB.CAPITALS.vorr, { x: P.x + 3000, y: P.y, z: P.z }));
for (const c of Object.values(CB.CAPITALS)) { assert.ok(c.turrets.length <= 6 && c.escorts.length); assert.ok(CB.shieldK({ x: 0, y: 0, z: 0, yaw: 0 }, c, { x: c.hangar[0], y: c.hangar[1], z: c.hangar[2] }) < 1, c.id + ' hangar inside the shield'); }

// kill switch
process.env.SPACE_CAPSHIPS = '0';
r = await cap('gCapCorsair1', { sector: 'burn-belt', ...near }); assert.equal(r.reason, 'closed');
w = await warView('gCapCorsair1'); assert.equal(w.cap, undefined);
delete process.env.SPACE_CAPSHIPS;
console.log('space-capital: ok');

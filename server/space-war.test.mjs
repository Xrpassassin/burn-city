// node server/space-war.test.mjs — Faction War server side: war view, hooks on kills/missions/raids, faction-switch
// cooldown, squad-leader wing, PvP over the presence socket (zone/faction/aim/range/rate/protection/credit), kill switch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSpaceGof } from './space-gof.mjs';
import * as WR from '../client/space/war-core.mjs';
const require = createRequire(import.meta.url);

let t = Date.UTC(2026, 11, 8, 12);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-')), file = path.join(dir, 'space-gof.json');
const g = createSpaceGof({ file, now: () => t });
const res = () => ({ code: 0, body: null });
const json = (o, code, body) => { o.code = code; o.body = body; };
let ipN = 1;
async function call(guest, method, p, b = null) { const o = res(); t += 1500; await g.handle({ method, headers: { 'x-bc-guest': guest } }, o, new URL('http://x' + p), { json, body: async () => b, who: () => null, ip: '10.0.0.' + (ipN++ % 200) }); return o; }
const post = (guest, b) => call(guest, 'POST', '/api/space/gof', b);

// public war view: 12 sectors, leaders, my (empty) record
let r = await call('gWarPilotA01', 'GET', '/api/space/gof/war');
assert.equal(r.code, 200); assert.equal(r.body.war.sectors.length, 12); assert.equal(r.body.war.leaders.length, 5); assert.equal(r.body.war.me.faction, null);
assert.ok(JSON.stringify(r.body).length < 3500, 'war view stays small');

// make two pilots members of different factions (saga shortcut: rep >= 25 by direct save edit is not possible, so use the
// real join path: missions/rep are slow, so seed rep through the op API's adjustRep-equivalent: dock + join with rep)
const KA = g.playerKey({ guest: 'gWarPilotA01' }), KB = g.playerKey({ guest: 'gWarPilotB01' });
const disk = () => JSON.parse(fs.readFileSync(file, 'utf8'));
g.op(KA, { op: 'dock', station: 'burn-station' }); g.op(KB, { op: 'undock' }); g.flush();
const d0 = disk(); d0.players[KA].s.rep = { league: 30 }; d0.players[KB].s = { ...d0.players[KB].s, rep: { corsairs: 30 }, system: 'crimson', docked: 'redline' };
fs.writeFileSync(file, JSON.stringify(d0));
const g2 = createSpaceGof({ file, now: () => t });
const gA = (b) => { t += 1500; return g2.op(KA, b); };
async function hop(guest, b) { const x = res(); t += 1500; await g2.handle({ method: 'POST', headers: { 'x-bc-guest': guest } }, x, new URL('http://x/api/space/gof'), { json, body: async () => b, who: () => null, ip: '10.2.' + (ipN++ % 200) + '.1' }); return x; }
async function view(guest) { const x = res(); t += 10; await g2.handle({ method: 'GET', headers: { 'x-bc-guest': guest } }, x, new URL('http://x/api/space/gof/war'), { json, body: async () => null, who: () => null, ip: '10.3.0.' + (ipN++ % 200) }); return x.body.war; }

r = (await hop('gWarPilotA01', { op: 'join', faction: 'league' })).body; assert.ok(r.ok, JSON.stringify(r).slice(0, 200)); assert.equal(r.view.faction, 'league');
r = (await hop('gWarPilotB01', { op: 'join', faction: 'corsairs' })).body; assert.ok(r.ok);
// handle() path: switching to another faction within 24 h is refused; the cooldown is per player
const o = res(); t += 1500; await g2.handle({ method: 'POST', headers: { 'x-bc-guest': 'gWarPilotA01' } }, o, new URL('http://x/api/space/gof'), { json, body: async () => ({ op: 'join', faction: 'corsairs' }), who: () => null, ip: '10.1.1.1' });
assert.equal(o.code, 409); assert.equal(o.body.reason, 'switch_cooldown'); assert.ok(o.body.until > t);

// kills inside a war sector push influence and give XP (through handle so the hook runs)
gA({ op: 'undock' });
const drift = WR.SECTOR['burn-drift'].at;
let w0 = await view('gWarPilotA01'); const lea0 = w0.sectors.find(s => s.id === 'burn-drift').c.league || 0;
for (let i = 0; i < 3; i++) { const k = await hop('gWarPilotA01', { op: 'kill', faction: 'corsairs', tag: '', ...drift }); assert.equal(k.code, 200); assert.equal(k.body.war.xp, WR.XP.kill); assert.equal(k.body.war.sector, 'burn-drift'); }
let w1 = await view('gWarPilotA01'); assert.ok(w1.sectors.find(s => s.id === 'burn-drift').c.league >= lea0 + 3 - 1, 'kills moved influence (AI may have stepped)');
assert.equal(w1.me.rank.name, 'Recruit'); assert.equal(w1.me.xp.league, 3 * WR.XP.kill);
// a kill at the home station gives XP but moves no influence; a kill with no position too
let k = await hop('gWarPilotA01', { op: 'kill', faction: 'corsairs', ...WR.SECTOR['burn-home'].at }); assert.equal(k.body.war.sector, null);
k = await hop('gWarPilotA01', { op: 'kill', faction: 'corsairs' }); assert.equal(k.body.war.inf, 0);

// squad leader wing: must be your faction's leader and near where the server says they are
const L = WR.LEADERS.find(x => x.power === 'league'), at = WR.leaderAt(g2Warp(), L, t / 1000);
function g2Warp() { return { focus: Object.fromEntries((w1.leaders || []).map(x => [WR.LEADERS.find(y => y.id === x.id).power, x.sector])) }; }
let wg = await hop('gWarPilotA01', { op: 'war-wing', leader: 'dane', x: 0, y: 0, z: 0 }); assert.equal(wg.body.reason, 'not_member');
if (at.system === 'burn') {
  wg = await hop('gWarPilotA01', { op: 'war-wing', leader: L.id, x: at.x + 50000, y: at.y, z: at.z }); assert.equal(wg.code, 409);
  const now2 = WR.leaderAt(g2Warp(), L, (t + 1500) / 1000);
  wg = await hop('gWarPilotA01', { op: 'war-wing', leader: L.id, x: now2.x + 30, y: now2.y, z: now2.z }); assert.equal(wg.code, 200, JSON.stringify(wg.body).slice(0, 200)); assert.ok(wg.body.war.me.wing);
}

// PvP over the presence socket
const Mmo = require('./space-mmo.js'), Pvp = require('./space-war-pvp.js');
const pvp = Pvp.create({ runtime: () => g2.warPvp, now: () => t, isSafe: (p, tt) => Pvp.inSafe(p, tt) && !p.duel });   // the duel spot may sit inside the moving ISS bubble: duelists opt out
const fakeWs = () => { const h = {}, ws = { readyState: 1, bufferedAmount: 0, sent: [], send: m => ws.sent.push(JSON.parse(m)), on: (e, f) => { (h[e] ||= []).push(f); }, close: () => { ws.closed = true; }, emit: (e, d) => (h[e] || []).forEach(f => f(d)) }; return ws; };
const wa = fakeWs(), wb = fakeWs(), wc = fakeWs();
const pa = Mmo.attach(wa, new URL('http://x/?mode=space'), { ident: { guest: 'gWarPilotA01' }, pvp }), pb = Mmo.attach(wb, new URL('http://x/?mode=space'), { ident: { guest: 'gWarPilotB01' }, pvp }), pc = Mmo.attach(wc, new URL('http://x/?mode=space'), { ident: { guest: 'gNobody0001' }, pvp });
pa.duel = pb.duel = pc.duel = true;
// find a contested sector in the burn system for the duel
const wv = await view('gWarPilotA01'); let hot = wv.sectors.find(s => s.hot && WR.SECTOR[s.id].system === 'burn');
if (!hot) { // force one: push corsairs into the drift
  for (let i = 0; i < 12; i++) await hop('gWarPilotB01', { op: 'kill', faction: 'league', ...drift });
  hot = (await view('gWarPilotA01')).sectors.find(s => s.hot && WR.SECTOR[s.id].system === 'burn');
}
assert.ok(hot, 'a contested burn sector exists'); const H = WR.SECTOR[hot.id].at;
// B in Burn: the GoF save says crimson, but presence position is what PvP uses (zone = sys:burn shard)
const st = (ws, o) => { ws.emit('message', JSON.stringify({ t: 'st', zone: 'sys:burn', yaw: 0, pitch: 0, ship: 'talon', ...o })); for (const q of [pa, pb, pc]) if (q.ws === ws) q.seen = t + Pvp.HIT_MS + 1; };   // presence stamps Date.now(); the test clock is t
st(wa, { x: H.x, y: H.y, z: H.z }); st(wb, { x: H.x, y: H.y, z: H.z - 300 }); st(wc, { x: H.x, y: H.y, z: H.z - 200 });
// spawn protection: a pilot who just entered the flight zone can't be shot for SPAWN_MS
assert.equal((() => { t += Pvp.HIT_MS + 1; return pvp.message(pa, JSON.stringify({ t: 'pvp', target: pb.id }), { guest: 'gWarPilotA01' }, { send: () => {}, peers: () => pa.shard.players }); })(), 'protected', 'spawn protection on entering the zone');
t += Pvp.SPAWN_MS; st(wa, { x: H.x, y: H.y, z: H.z }); st(wb, { x: H.x, y: H.y, z: H.z - 300 }); st(wc, { x: H.x, y: H.y, z: H.z - 200 });
const shoot = (ws, target) => { t += Pvp.HIT_MS + 1; ws.emit('message', JSON.stringify({ t: 'pvp', target })); };
const outcome = (ws, target) => { t += Pvp.HIT_MS + 1; return pvp.message(ws === wa ? pa : ws === wb ? pb : pc, JSON.stringify({ t: 'pvp', target }), ws === wa ? { guest: 'gWarPilotA01' } : ws === wb ? { guest: 'gWarPilotB01' } : { guest: 'gNobody0001' }, { send: (p, m) => p.ws.send(JSON.stringify(m)), peers: () => pa.shard.players }); };
const refresh = () => { st(wa, { x: H.x, y: H.y, z: H.z }); st(wb, { x: H.x, y: H.y, z: H.z - 300 }); st(wc, { x: H.x, y: H.y, z: H.z - 200 }); };
assert.equal(outcome(wa, pc.id), 'faction', 'unaligned pilots are never PvP targets');
refresh(); assert.equal(outcome(wa, pb.id), 'hit'); assert.equal(wb.sent.filter(m => m.e === 'pvpHit').at(-1).hp, Pvp.HP - Pvp.DMG.talon);
assert.equal(pvp.message(pa, JSON.stringify({ t: 'pvp', target: pb.id }), { guest: 'gWarPilotA01' }, { send: () => {}, peers: () => pa.shard.players }), 'rate', 'one burst per HIT_MS');
refresh(); st(wa, { x: H.x, y: H.y, z: H.z, yaw: Math.PI }); assert.equal(outcome(wa, pb.id), 'aim', 'must face the target');
refresh(); st(wb, { x: H.x, y: H.y, z: H.z - 1000 }); assert.equal(outcome(wa, pb.id), "range");
refresh(); st(wb, { x: WR.SECTOR['burn-home'].at.x, y: WR.SECTOR['burn-home'].at.y, z: WR.SECTOR['burn-home'].at.z }); st(wa, { x: WR.SECTOR['burn-home'].at.x, y: WR.SECTOR['burn-home'].at.y, z: WR.SECTOR['burn-home'].at.z + 300 }); assert.equal(outcome(wa, pb.id), 'not_contested', 'home stations are safe zones');
t += Pvp.UNDOCK_MS;   // B left the Burn Station bubble: undock protection runs out
// docking ports are safe: the moving ISS bubble (closed form) and Burn Station; leaving one protects you for UNDOCK_MS
{ const R = await import('../client/js/space-roam-core.mjs'), I = R.issSpacePosition(t / 1000).pos;
  assert.equal(Pvp.inSafe({ zone: 'sys:burn', x: I.x + 300, y: I.y, z: I.z }, t), true, 'ISS docking bubble');
  assert.equal(Pvp.inSafe({ zone: 'sys:burn', x: I.x + Pvp.SAFE_R + 50, y: I.y, z: I.z }, t), false);
  assert.equal(Pvp.inSafe({ zone: 'sys:ashfall', x: I.x, y: I.y, z: I.z }, t), false, 'other systems have no ISS');
  refresh(); pb.safeAt = t; assert.equal(outcome(wa, pb.id), 'protected', 'undock protection');
  pa.duel = false; const A0 = { x: pa.x, y: pa.y, z: pa.z }; Object.assign(pa, { x: I.x, y: I.y, z: I.z + 200 }); pa.seen = t + 1; t += Pvp.HIT_MS + 1; assert.equal(pvp.message(pa, JSON.stringify({ t: 'pvp', target: pb.id }), { guest: 'gWarPilotA01' }, { send() {}, peers: () => pa.shard.players }), 'safe_zone', 'no shooting from a docking bubble'); Object.assign(pa, A0); pa.duel = true; t += Pvp.UNDOCK_MS;
  process.env.SPACE_PVP = '0'; refresh(); assert.equal(outcome(wa, pb.id), 'off', 'SPACE_PVP=0'); delete process.env.SPACE_PVP; }
refresh(); const me0 = (await view('gWarPilotA01')).me, xp0 = me0.xp.league || 0; let last = null;
for (let i = 0; i < 12 && last !== 'kill'; i++) { refresh(); last = outcome(wa, pb.id); }
assert.equal(last, 'kill'); const down = wb.sent.filter(m => m.e === 'pvpDown').at(-1); assert.ok(down.credited); assert.equal(down.sector, hot.id);
assert.equal((await view('gWarPilotA01')).me.xp.league, xp0 + Math.round(WR.XP.pvp * (me0.wing ? 1.5 : 1)), 'pvp XP (x1.5 while flying with the squad leader)');
refresh(); assert.equal(outcome(wa, pb.id), 'protected', 'spawn protection after a knock-out');
// a second kill on the same victim within 10 min is not credited
t += Pvp.PROTECT_MS; let last2 = null; for (let i = 0; i < 12 && last2 !== 'kill'; i++) { refresh(); last2 = outcome(wa, pb.id); }
assert.equal(wb.sent.filter(m => m.e === 'pvpDown').at(-1).credited, false);
// regen: an untouched pilot heals back over time (closed form)
pb.pvp = { hp: 10, hitAt: t, regenFrom: t, protect: 0 }; assert.equal(Math.round(pvp._hp(pb, t + 4000)), 10); assert.ok(pvp._hp(pb, t + 30000) >= 100 - 1e-9);
// junk frames are ignored cheaply; non-pvp frames return null
assert.equal(pvp.message(pa, 'x'.repeat(500), {}, { send() {}, peers: () => [] }), null);
assert.equal(pvp.message(pa, JSON.stringify({ t: 'st', zone: 'sys:burn' }), {}, { send() {}, peers: () => [] }), null);
// kill switch
process.env.SPACE_WAR = '0';
refresh(); assert.equal(outcome(wa, pb.id), 'off');
const off = await hop('gWarPilotA01', { op: 'kill', faction: 'corsairs', ...drift }); assert.equal(off.body.war, null);
assert.equal((await hop('gWarPilotA01', { op: 'war-wing', leader: 'voss' })).body.reason, 'closed');
delete process.env.SPACE_WAR;
// persistence: war map + records survive a restart; records are tiny
g2.flush(); const d1 = disk(); assert.ok(d1.war && d1.war.v === 1); assert.ok(JSON.stringify(d1.warp).length < 3000);
const g3 = createSpaceGof({ file, now: () => t }); const x = res(); await g3.handle({ method: 'GET', headers: { 'x-bc-guest': 'gWarPilotA01' } }, x, new URL('http://x/api/space/gof/war'), { json, body: async () => null, who: () => null, ip: '10.9.9.9' });
assert.equal(x.body.war.me.xp.league, (await view('gWarPilotA01')).me.xp.league);
console.log('space-war server tests passed');
process.exit(0);

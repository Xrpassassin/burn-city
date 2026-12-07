// node server/space-gof.test.mjs — server authority for GoF + saga, persistence/migration, rate limits, space presence rooms
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSpaceGof } from './space-gof.mjs';
import * as SG from '../client/space/saga-core.mjs';
const require = createRequire(import.meta.url);

let t = Date.UTC(2026, 11, 7, 12);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gof-')), file = path.join(dir, 'space-gof.json');
const g = createSpaceGof({ file, now: () => t });
const K = g.playerKey({ guest: 'gTestPilot001' });
const run = b => { t += 5000; return g.op(K, b); };

// economy loop through the server: dock, buy, jump, dock, sell
let r = run({ op: 'dock', station: 'burn-station' }); assert.ok(r.ok);
r = run({ op: 'trade', good: 'meds', side: 'buy', qty: 4 }); assert.ok(r.ok); const after = r.view.credits; assert.ok(after < 600);
assert.equal(run({ op: 'jump', to: 'nowhere' }).ok, false);
r = run({ op: 'jump', to: 'ashfall' }); assert.ok(r.ok); assert.ok(r.arrival); assert.equal(r.view.system, 'ashfall');
assert.equal(run({ op: 'dock', station: 'burn-station' }).reason, 'wrong_system', 'cannot dock in another system');
r = run({ op: 'mine', rock: 2 }); assert.ok(r.ok); assert.equal(r.view.cargo.ore, 2);
r = run({ op: 'dock', station: 'ashfall-rig' }); assert.ok(r.ok);
r = run({ op: 'trade', good: 'meds', side: 'sell', qty: 4 }); assert.ok(r.ok); assert.ok(r.view.credits > after);
// a client cannot sell what it doesn't hold or invent credits
assert.equal(run({ op: 'trade', good: 'relics', side: 'sell', qty: 1 }).reason, 'not_enough');
assert.equal(run({ op: 'grant', credits: 99999 }).reason, 'bad_op');
console.log('ok economy through the server');

// saga: talking to the commander opens m1; choices are validated against the current node
r = run({ op: 'jump', to: 'burn' }); r = run({ op: 'talk', npc: 'bst-commander' }); assert.equal(r.node, 'm1_sela'); assert.equal(r.view.saga.node.choices.length, 4);
assert.equal(run({ op: 'choose', node: 'm4_krell', i: 3 }).reason, 'not_here');
r = run({ op: 'choose', node: 'm1_sela', i: 0 }); assert.ok(r.ok); assert.equal(r.view.saga.align, 8);
r = run({ op: 'choose', node: 'm1_sela2', i: 0 }); assert.equal(r.view.saga.obj, 'm1_dax');
r = run({ op: 'talk', npc: 'bst-ace' }); assert.equal(r.node, 'm1_dax'); r = run({ op: 'choose', node: 'm1_dax', i: 0 });
assert.ok(r.view.saga.comp.recruited); assert.equal(r.view.saga.obj, 'm2');
// dock at Ashfall Rig opens Vey's conversation automatically
run({ op: 'jump', to: 'ashfall' }); r = run({ op: 'dock', station: 'ashfall-rig' }); assert.equal(r.node, 'm2_vey');
const before = r.view.credits; r = run({ op: 'choose', node: 'm2_vey', i: 0 }); assert.equal(r.view.credits, before - 150, 'paid Vey 150');
r = run({ op: 'choose', node: 'm2_logs', i: 0 }); assert.equal(r.view.saga.obj, 'm3');
// reach the wreck in the right (server-side) system → spawn; saga kills; reach again → conversation
run({ op: 'undock' }); run({ op: 'jump', to: 'crimson' });
r = run({ op: 'reach', x: SG.WRECK.x, y: SG.WRECK.y, z: SG.WRECK.z }); assert.equal(r.spawn.n, 3);
for (let i = 0; i < 3; i++) assert.ok(run({ op: 'kill', faction: 'corsairs', tag: 'saga:m3' }).ok);
r = run({ op: 'reach', x: SG.WRECK.x, y: SG.WRECK.y, z: SG.WRECK.z }); assert.equal(r.node, 'm3_wreck');
console.log('ok saga through the server');

// factions: story point (m3) unlocks joining at the home station; tag comes from the server save
r = run({ op: 'join', faction: 'corsairs' }); assert.equal(r.reason, 'not_at_home');
run({ op: 'close' }); r = run({ op: 'dock', station: 'redline' }); assert.ok(r.ok);
r = run({ op: 'close' }); r = run({ op: 'join', faction: 'corsairs' }); assert.ok(r.ok, r.reason); assert.equal(r.view.faction, 'corsairs');
assert.match(g.tagOf({ guest: 'gTestPilot001' }), /^CORSAIR · /);
assert.equal(r.view.saga.label, SG.alignLabel(r.view.saga.align, 'corsairs'));
console.log('ok factions');

// persistence + migration of an old/junk save
g.flush(); const disk = JSON.parse(fs.readFileSync(file, 'utf8')); assert.ok(Object.keys(disk.players).length === 1);
assert.ok(!JSON.stringify(disk).includes('gTestPilot001'), 'player keys are hashed');
const k2 = g.playerKey({ guest: 'gOldSave0001' }); disk.players[k2] = { s: { credits: 77, cargo: { ore: 3 } }, at: t };
fs.writeFileSync(file, JSON.stringify(disk));
const g2 = createSpaceGof({ file, now: () => t }); const v = g2.op(k2, { op: 'undock' }).view;
assert.equal(v.credits, 77); assert.equal(v.cargo.ore, 3); assert.equal(v.v, 1); assert.equal(v.saga.obj, 'm1');
console.log('ok persistence + migration');

// rate limit + kill switch through handle()
const res = () => ({ code: 0, body: null });
const json = (o, code, body) => { o.code = code; o.body = body; };
const req = { method: 'GET', headers: { 'x-bc-guest': 'gRateLimit01' } };
let last; for (let i = 0; i < 95; i++) { last = res(); await g.handle(req, last, new URL('http://x/api/space/gof'), { json, body: async () => ({}), who: () => null, ip: '9.9.9.9' }); }
assert.equal(last.code, 429);
process.env.SPACE_GOF = '0'; last = res(); await g.handle(req, last, new URL('http://x/api/space/gof'), { json, body: async () => ({}), who: () => null, ip: '1.1.1.1' }); assert.equal(last.code, 503); delete process.env.SPACE_GOF;
console.log('ok limits + kill switch');

// space presence: zones, room cap, tags from the server, kill switch
const Mmo = require('./space-mmo.js');
const fakeWs = () => { const h = {}, ws = { readyState: 1, bufferedAmount: 0, sent: [], send: m => ws.sent.push(JSON.parse(m)), on: (e, f) => { h[e] = f; }, close: () => { ws.closed = true; }, emit: (e, d) => h[e]?.(d) }; return ws; };
const socks = [];
for (let i = 0; i < 18; i++) { const ws = fakeWs(); Mmo.attach(ws, new URL('http://x/?mode=space'), { tagOf: () => 'LEAGUE · Initiate', ident: {} }); ws.emit('message', JSON.stringify({ t: 'st', zone: 'sys:burn', x: i, y: 0, z: 0, yaw: 0, n: 'Pilot' + i + '<b>', ship: 'talon' })); socks.push(ws); }
const inside = fakeWs(); Mmo.attach(inside, new URL('http://x/?mode=space'), {}); inside.emit('message', JSON.stringify({ t: 'st', zone: 'bst', x: 1, y: 0, z: 2, lv: 1 }));
await new Promise(r => setTimeout(r, 30)); Mmo._tick();
assert.deepEqual(Mmo.stats()['sys:burn'], [16, 2], 'rooms cap at 16');
const snap = socks[0].sent.filter(m => m.e === 'snap').at(-1); assert.equal(snap.peers.length, 15); assert.equal(snap.peers[0].tag, 'LEAGUE · Initiate'); assert.ok(!/</.test(snap.peers[0].n));
assert.equal(inside.sent.filter(m => m.e === 'snap').at(-1).peers.length, 0, 'station interior is its own zone');
socks[1].emit('message', JSON.stringify({ t: 'st', zone: 'sys:ashfall', x: 0, y: 0, z: 0 })); Mmo._tick();
assert.equal(socks[0].sent.filter(m => m.e === 'snap').at(-1).peers.length, 14, 'jumped pilots leave the system');
process.env.SPACE_MMO = '0'; const off = fakeWs(); Mmo.attach(off, new URL('http://x/?mode=space'), {}); assert.ok(off.closed); delete process.env.SPACE_MMO;
console.log('ok space presence');
console.log('space-gof server tests passed');
process.exit(0);

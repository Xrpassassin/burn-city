// Space Fleet over the real City presence socket: ship-state field (index 15), pad uniqueness, ship cap, docking ports +
// queue + release on close, kill switch. node test/space-fleet-sim.js
const fs = require('fs'), path = require('path'), os = require('os'), xrpl = require('xrpl');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcfleet-'));
Object.assign(process.env, { DATA_DIR: DIR, PORT: '0', TOKEN_SECRET: 'fleetsecret', XRPL_WSS: 'ws://127.0.0.1:1', TREASURY_ADDRESS: xrpl.Wallet.generate().classicAddress, DRY_RUN: 'true', BURN_JOB_IN_SERVER: 'false' });
const Fleet = require('../server/space-fleet');
const Srv = require('../server/server'), WS = require('ws');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 5000, every = 20) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() >= end) return v || undefined; await wait(every); } };
const open = (url, ip) => { const w = new WS(url, { headers: { 'fly-client-ip': ip } }); w.msgs = []; w.on('message', d => { try { w.msgs.push(JSON.parse(d)); } catch (e) { } }); return w; };
(async () => {
  const port = await new Promise(r => Srv.server.listening ? r(Srv.server.address().port) : Srv.server.on('listening', () => r(Srv.server.address().port)));
  const url = 'ws://127.0.0.1:' + port + '/?mode=city';
  const conns = [1, 2, 3, 4, 5, 6].map(i => open(url, '10.8.0.' + i));
  await until(() => conns.every(w => w.msgs.some(m => m.t === 'w')));
  const ids = conns.map(w => w.msgs.find(m => m.t === 'w')?.id);
  ok(ids.every(Boolean), 'six pilots joined');
  console.log('ship state rides the City snapshot');
  const sp = (w, sh, x = 1) => w.send(JSON.stringify({ t: 'p', x, y: 300, z: 2, r: 0, md: 'f', ...(sh ? { sh } : {}) }));
  sp(conns[0], [205, 300.44, -622, 1.234, .1, 2]); sp(conns[1], [210, 310, -600, 0, 0, 2]); sp(conns[2], [0, 0, 0, 'x', 0, 0]); sp(conns[3]);
  const last = w => [...w.msgs].reverse().find(m => m.t === 's' && m.p.length >= 3);
  const row = (s, id) => s && s.p.find(p => p[0] === id);
  let snap = await until(() => { const s = last(conns[5]); return s && row(s, ids[1])?.[15] ? s : null; });
  ok(snap && row(snap, ids[0])[15].join() === '205,300.4,-622,1.23,0.1,2', 'ship field rounded + stored at index 15');
  ok(row(snap, ids[1])[15][5] !== 2, 'a pad already flown from is swapped for a free one (server-side uniqueness)');
  ok(row(snap, ids[2])[15] === 0, 'junk ship state is dropped');
  ok(row(snap, ids[3])[15] === 0, 'walkers carry 0');
  sp(conns[0], [99999, 99999, 0, 0, 0, 9]); snap = await until(() => { const s = last(conns[5]); return s && row(s, ids[0])?.[15]?.[0] === 2000 ? s : null; });
  ok(snap && row(snap, ids[0])[15][1] === 1300 && row(snap, ids[0])[15][5] === 5, 'positions and pad index are clamped');
  sp(conns[4], [220, 320, -610, .5, 0, 3, 2]); snap = await until(() => { const s = last(conns[5]); return s && row(s, ids[4])?.[15]?.length === 7 ? s : null; });
  ok(snap && row(snap, ids[4])[15][6] === 2, 'flown hull index rides the ship field (index 6)');
  sp(conns[4], [220, 320, -610, .5, 0, 3, 40]); snap = await until(() => { const s = last(conns[5]); return s && row(s, ids[4])?.[15]?.[6] === 8 ? s : null; });   // FLEET_HULLS has 9 entries since Dec 26 2026 (striker, zenith)
  ok(!!snap, 'hull index clamped to the known hulls');
  sp(conns[4], [220, 320, -610, .5, 0, 3, 0]); snap = await until(() => { const s = last(conns[5]); return s && row(s, ids[4])?.[15]?.length === 6 ? s : null; });
  ok(!!snap, 'CB1 (hull 0) keeps the 6-field form');
  console.log('docking ports + queue');
  Fleet._reset();
  const dock = (w, st = 'iss') => w.send(JSON.stringify({ t: 'dock', st }));
  const lastDock = w => [...w.msgs].reverse().find(m => m.t === 'dock');
  for (let i = 0; i < 5; i++) { dock(conns[i]); await wait(30); }
  await until(() => conns.slice(0, 5).every(w => lastDock(w)));
  const slots = conns.slice(0, 5).map(w => lastDock(w).slot);
  ok(slots.slice(0, 4).sort().join() === '0,1,2,3', 'four ISS ports handed out, each once');
  ok(slots[4] === -1 && lastDock(conns[4]).queue === 1, 'fifth ship queues (holding pattern)');
  dock(conns[5], 'bst'); ok((await until(() => lastDock(conns[5])))?.slot === 0, 'Burn Station has its own ports');
  conns[1].send(JSON.stringify({ t: 'undock' })); await wait(80);
  conns[4].msgs.length = 0; dock(conns[4]); ok((await until(() => lastDock(conns[4])))?.slot === slots[1], 'a released port goes to the queue head');
  conns[0].close(); await wait(120);
  const s = Fleet.dockState(); ok(!s.iss.includes(ids[0]), 'a closed socket frees its port');
  dock(conns[2], 'bst'); await wait(80); ok(!Fleet.dockState().iss.includes(ids[2]) && Fleet.dockState().bst.includes(ids[2]), 'asking another station moves your port');
  console.log('kill switch');
  process.env.SPACE_FLEET = '0'; conns[3].msgs.length = 0; dock(conns[3]); const off = await until(() => lastDock(conns[3]));
  ok(off && off.slot === 0 && off.off === 1, 'SPACE_FLEET=0 answers port 0 with no queue');
  await wait(400); sp(conns[3], [1, 2, 3, 0, 0, 0], 7); snap = await until(() => { const q = last(conns[3]); return q && row(q, ids[3])?.[3] === 7 ? q : null; }); ok(snap && row(snap, ids[3])[15] === 0, 'SPACE_FLEET=0 drops the ship field'); if (!snap) console.log(JSON.stringify(row(last(conns[5]), ids[3])), conns[3].readyState, JSON.stringify(conns[3].msgs.slice(-3)).slice(0,300));
  delete process.env.SPACE_FLEET;
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

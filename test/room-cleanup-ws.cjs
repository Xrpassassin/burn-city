'use strict';
// Run manually: node test/room-cleanup-ws.cjs (uses the real 25-second disconnect grace).
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const WebSocket = require('ws');

(async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'burn-room-cleanup-'));
  // Do not inherit production credentials or enable network/payment workers.
  const child = spawn(process.execPath, ['-e', "const s=require('./server/server').server;s.once('listening',()=>console.log('ROOM_SMOKE_PORT='+s.address().port));process.on('message',()=>process.send(require('./server/cod').M.kind));"], {
    cwd: join(__dirname, '..'), env: { PATH:process.env.PATH, NODE_PATH:process.env.NODE_PATH, PORT:'0', DATA_DIR:dataDir, DRY_RUN:'true', ECO_NO_WS:'1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc']
  });
  const sockets = [];
  let startup = '';
  child.stdout.on('data', d => { startup += d; });
  child.stderr.on('data', d => { startup += d; });
  const poll = async (read, ms = 5000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const result = await read();
      if (result) return result;
      if (child.exitCode !== null) throw new Error(startup);
      await delay(250); // stay below the live server HTTP rate limit throughout 25s grace
    }
    throw new Error('Room smoke poll timed out: ' + startup.slice(-3000));
  };
  try {
    const port = await poll(() => startup.match(/ROOM_SMOKE_PORT=(\d+)/)?.[1]);
    const health = async () => {
      const r = await fetch('http://127.0.0.1:'+port+'/health');
      assert.equal(r.status, 200, 'health endpoint rejected the smoke request');
      return r.json();
    };
    const connect = async (query, isInit = m => m.t === 'init') => {
      const ws = new WebSocket('ws://127.0.0.1:'+port+'/?'+query);
      const seen = []; ws.on('message', d => seen.push(JSON.parse(String(d))));
      sockets.push(ws);
      const init = await poll(() => seen.find(isInit));
      return { ws, init, seen };
    };
    const close = async ws => { const closed=once(ws,'close'); ws.close(); await closed; };
    const rpgInit = m => m.t === 'ithren' && m.e === 'init';
    const old = await connect('mode=ithren', rpgInit);
    const bystander = await connect('mode=ithren', rpgInit);
    const oldClosed = once(old.ws,'close');
    const resumed = await connect('mode=ithren&resume='+old.init.rk, rpgInit);
    assert.equal((await oldClosed)[0], 4001);
    assert.deepEqual(resumed.init, old.init);
    resumed.ws.send(JSON.stringify({t:'st',n:'StillHere',x:10,z:10}));
    await poll(() => bystander.seen.some(m => m.e === 'snap' && m.peers.some(q => q.name === 'StillHere')));
    await close(resumed.ws); await close(bystander.ws);
    const z = await connect('mode=zombie');
    const t = await connect('mode=tron&create=1');
    assert.ok(z.init.rk);
    assert.equal((await health()).rooms, 2);
    await close(z.ws);
    assert.equal((await health()).players, 2, 'Zombie player is kept during reconnect grace');
    const r = await connect('mode=zombie&resume='+z.init.rk);
    assert.equal(r.init.rk, z.init.rk);
    assert.equal(r.init.room, z.init.room);
    assert.equal(r.init.me, z.init.me);
    await close(r.ws);
    await poll(async () => (await health()).rooms === 1, 30000);
    assert.equal((await health()).players, 1);
    const activeMap = once(child,'message'); child.send('active_map');
    assert.equal((await activeMap)[0], 'classic', 'procedural arena no longer held by the module-level map binding');
    assert.equal(t.ws.readyState, WebSocket.OPEN, 'active room is untouched');
    const fresh = await connect('mode=zombie&resume='+z.init.rk);
    assert.notEqual(fresh.init.room, z.init.room);
    assert.notEqual(fresh.init.rk, z.init.rk);
    const ended = once(fresh.ws,'close'); fresh.ws.send(JSON.stringify({t:'leave'})); await ended;
    await poll(async () => (await health()).rooms === 1);
    await close(t.ws);
    await poll(async () => (await health()).rooms === 0);
    console.log('room-cleanup-ws: Ithren socket replacement preserves live presence; reconnect grace, inactive Zombie release, fresh key, deliberate leave, active and empty TRON room OK');
  } finally {
    for (const ws of sockets) ws.terminate();
    if (child.exitCode === null) { const exited = once(child,'exit'); child.kill(); await exited; }
    await rm(dataDir, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

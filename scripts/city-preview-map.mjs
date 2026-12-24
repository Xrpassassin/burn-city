import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import { buildFightLayout, publicLayout, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';
import { CITY_PULSE } from '../client/js/city-pulse-spec.mjs';

// Run before and after the citywide browser suite. The same committed geometry
// must back the client feed and welcome snapshots; stale players still cannot fight.
const origin = process.argv[2] || 'http://127.0.0.1:8382';
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname), 'local preview only');
const snapshot = text => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
const committed = snapshot(fs.readFileSync(new URL('../client/data.js', import.meta.url), 'utf8'));
const expected = buildFightLayout(committed);
const status = await fetch(origin + '/api/eco').then(r => r.json());
assert.equal(status.fixture, 'committed-city-snapshot');
assert.equal(status.ok, true);
assert.equal(status.warm.validated, false, 'fixture must not pretend to validate ledger');
const served = snapshot(await fetch(origin + '/data.js').then(r => r.text()));
assert.equal(buildFightLayout(served).v, expected.v, 'client serves committed map');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function connect(){
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/?mode=city');
  const rows = [];
  ws.on('message', raw => rows.push(JSON.parse(raw)));
  const wait = async fn => {
    for (let i=0;i<100;i++) {
      const match = rows.find(fn);
      if (match) return match;
      await delay(40);
    }
    assert.fail('missing room response');
  };
  return { ws, rows, wait, send: message => ws.send(JSON.stringify(message)) };
}
const a=connect(), b=connect();
try {
  const [wa, wb] = await Promise.all([a.wait(m=>m.t==='w'),b.wait(m=>m.t==='w')]);
  assert.deepEqual(wa.fightLayout, publicLayout(expected), 'welcome is authoritative committed geometry');
  assert.deepEqual(wb.fightLayout, wa.fightLayout);
  const v=wa.fightLayout.v, stale=(v+1)>>>0;
  const p={x:4,y:0,z:54}, q={x:8.2,y:0,z:54};
  assert.ok(isMapped(expected,p) && isMapped(expected,q) && !segmentBlocked(expected.index,p,q));
  const pose = (c, point, layoutV) => c.send({t:'p',...point,r:0,md:'w',layoutV});
  pose(a,p,stale); pose(b,q,v);
  await a.wait(m=>m.t==='s' && m.p.some(r=>r[0]===wa.id&&r[3]===p.x&&r[5]===p.z)
    && m.p.some(r=>r[0]===wb.id&&r[3]===q.x&&r[5]===q.z));
  a.send({t:'wanted',op:'street-start',origin:p,layoutV:stale});
  b.send({t:'wanted',op:'street-start',origin:q,layoutV:v});
  await a.wait(m=>m.t==='wanted-kit'&&m.event==='ready');
  await b.wait(m=>m.t==='wanted-kit'&&m.event==='ready');
  await delay(1000);
  a.send({t:'wanted',op:'pulse-fire',target:wb.id,layoutV:stale});
  await delay(650);
  assert.ok(!a.rows.some(m=>m.t==='wanted-kit' && m.event==='fired'), 'stale map consumes no ammo');
  assert.ok(!b.rows.some(m=>m.t==='wanted'&&m.why==='strike'), 'stale map cannot cause damage');
  pose(a,p,v); pose(b,q,v);
  a.send({t:'wanted',op:'pulse-fire',target:wb.id,layoutV:v});
  await a.wait(m=>m.t==='wanted-kit'&&m.event==='fired'&&m.rounds===CITY_PULSE.capacity-1);
  await b.wait(m=>m.t==='wanted'&&m.id===wb.id&&m.why==='strike'&&Math.abs(m.shield-(50-CITY_PULSE.damage*0.4))<0.05);
  console.log('Committed preview layout '+v+'; stale strike denied, current strike accepted');
} finally {a.ws.close();b.ws.close();}

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {WebSocket,WebSocketServer}=require('ws');
const Space=require('../server/space-mmo');
const W=require('../client/space/space-combat-core.mjs');
const Patrol=require('../server/space-patrol');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,max=8000){
  const start=Date.now();
  do {const v=fn();if(v)return v;await sleep(30);}while(Date.now()-start<max);
  assert.fail('timed out waiting for shared patrol');
}
const burn='sys:burn',coord=W.ZONES.find(z=>z.id==='drift');
const state=(p,extra={})=>({t:'st',zone:burn,war:1,ship:'warden',yaw:0,pitch:0,x:p.x,y:p.y,z:p.z,...extra});
function pilot(ws){
  const frames=[], kills=[];
  ws.on('message',msg=>{const m=JSON.parse(msg);if(m.e==='snap')frames.push(m);if(m.e==='patrolKill')kills.push(m);});
  return {ws,frames,kills,last:()=>frames.at(-1), send:m=>ws.send(JSON.stringify(m))};
}
test('two real Space sockets share roster, movement, HP and one defeat reward; other sectors and private requests are isolated',async()=>{
  const srv=new WebSocketServer({port:0});await once(srv,'listening');
  srv.on('connection',(ws,req)=>Space.attach(ws,new URL(req.url,'http://test')));
  const create=()=>pilot(new WebSocket('ws://127.0.0.1:'+srv.address().port+'/?mode=space'));
  const a=create(),b=create(),c=create();let heartbeat;
  try{
    await Promise.all([a,b,c].map(p=>once(p.ws,'open')));
    a.send(state(coord));b.send(state({x:coord.x+1000,y:coord.y,z:coord.z}));c.send(state(coord,{zone:'sys:ashfall'}));
    const as=await waitFor(()=>a.last()?.patrol.length&&a.last());
    const bs=await waitFor(()=>b.frames.find(f=>f.patrolEpoch===as.patrolEpoch&&f.patrol?.length));
    assert.deepEqual(bs.patrol,as.patrol);
    await waitFor(()=>c.last()?.zone==='sys:ashfall');assert.equal(c.last().patrol,undefined);
    const target=as.patrol[0],id=target.id;
    // Presence doesn't accept a spawn/HP/kill from either client.
    c.send({t:'engage',site:'drifter'});
    b.send({t:'kill',id,xp:99999});
    b.send({t:'engage',site:'story:private-boss'});
    const attacker=()=>{
      const e=a.last()?.patrol.find(e=>e.id===id);if(!e)return;
      // Stay just behind the target and retarget from authoritative positions.
      a.send(state({x:e.x+e.vel.x*.1,y:e.y+e.vel.y*.1,z:e.z+e.vel.z*.1+135},{trigger:1}));
    };
    heartbeat=setInterval(()=>{attacker();b.send(state({x:coord.x+1000,y:coord.y,z:coord.z}));},160);
    const moved=await waitFor(()=>a.frames.find(f=>f.patrol?.some(e=>e.id===id&&Math.hypot(e.x-target.x,e.y-target.y,e.z-target.z)>5)));
    assert.equal(moved.patrolEpoch,as.patrolEpoch);
    await waitFor(()=>a.frames.some(s=>s.patrol?.some(e=>e.id===id&&e.hull+e.shield<target.hull+target.shield)),12000);
    const death=await waitFor(()=>a.kills.find(k=>k.id===id),15000);
    const observed=await waitFor(()=>b.kills.find(k=>k.id===id));
    assert.equal(death.credit,true);
    assert.equal(observed.credit,false);
    assert.equal(c.kills.length,0);
    await waitFor(()=>a.last()?.patrol.every(e=>e.id!==id)&&b.last()?.patrol.every(e=>e.id!==id));
    assert.equal(a.kills.filter(k=>k.id===id).length,1);
    assert.equal(b.kills.filter(k=>k.id===id).length,1);
  }finally{
    clearInterval(heartbeat);
    for(const p of [a,b,c])p.ws.terminate();
    await new Promise(ok=>srv.close(ok));
  }
});

test('defeated patrol is not recreated before cooldown and respawns with fresh IDs for a shard',()=>{
  const world=Patrol.createPatrol(),p={...coord,id:1,zone:burn,seen:1000,ship:'cb1',war:true,yaw:0,pitch:0};
  const tick=now=>{p.seen=now;Patrol.tickPatrol(world,[p],now,()=>{});};
  tick(1000);
  const first=new Set(Patrol.snapshot(world).map(e=>e.id));
  assert.ok(first.size>=2);
  for(const s of world.groups.get(coord.id))s.hull=0;
  tick(1200);
  assert.equal(Patrol.snapshot(world).length,0);
  tick(1200+Patrol.RESPAWN_MS-1);
  assert.equal(Patrol.snapshot(world).length,0);
  tick(1200+Patrol.RESPAWN_MS);
  const second=Patrol.snapshot(world);
  assert.ok(second.length>=2&&second.every(e=>!first.has(e.id)));
  const another=Patrol.createPatrol();
  assert.equal(Patrol.snapshot(another).length,0);
  assert.notEqual(another.epoch,world.epoch);
});

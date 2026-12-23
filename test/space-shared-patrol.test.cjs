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
  for(const s of world.groups.get(coord.id).foes)s.hull=0;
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

// ---- Phase 2 (built on #842): lock-and-fire joining, rival factions, explicit caps
const site=require('../client/space/pilot-sortie.mjs').SITES.find(s=>s.id==='drifter');
function pilotAt(id,at,extra={}){return {id,zone:burn,seen:0,ship:'warden',war:true,yaw:0,pitch:0,...at,...extra};}
function aimAt(p,t){const dx=t.x-p.x,dy=t.y-p.y,dz=t.z-p.z;p.yaw=Math.atan2(dx,-dz);p.pitch=Math.atan2(dy,Math.hypot(dx,dz));}
test('shared patrols are calm until you lock on and fire; the join is announced once, only to you',()=>{
  const world=Patrol.createPatrol(),sent=[];
  // far enough from every ship that pirates do not spot us (CAPS.aggro), inside the zone so the group spawns
  const far={x:coord.x,y:coord.y,z:coord.z};
  const a=pilotAt(1,far),b=pilotAt(2,{x:far.x+40,y:far.y,z:far.z});
  const tick=(now,ps=[a,b])=>{for(const p of ps)p.seen=now;Patrol.tickPatrol(world,ps,now,(p,m)=>sent.push([p.id,m]));};
  tick(1000);
  const g=world.groups.get('drift');assert.ok(g&&g.foes.length>=2,'zone patrol spawned and is shared');
  // climb out of the zone (the group stays while anyone is within 5 km) so the pirates gathering at its centre cannot spot us
  for(const p of [a,b])p.y+=1500;
  assert.equal(g.hostile.size,0,'nobody is hostile yet');
  assert.deepEqual(Patrol.hostileTo(world,a),[]);
  // a locks the nearest ship but holds fire: still calm
  const t=g.foes[0];a.lock=t.uid;tick(1050);assert.equal(g.hostile.size,0,'a lock alone does not start a fight');
  // move a within lock range, nose on the target, trigger held: a joins, b does not
  Object.assign(a,{x:t.x,y:t.y+Patrol.CAPS.aggro+50,z:t.z});aimAt(a,t);a.trigger=true;
  tick(1100);
  assert.ok(g.hostile.has(1)&&!g.hostile.has(2));
  assert.deepEqual(Patrol.hostileTo(world,a),[g.gid]);
  const joins=sent.filter(([,m])=>m.e==='patrolJoin');
  assert.equal(joins.length,1);assert.equal(joins[0][0],1);assert.equal(joins[0][1].why,'lock');assert.equal(joins[0][1].faction,'corsairs');
  for(let i=1;i<10;i++)tick(1100+i*50);
  assert.equal(sent.filter(([,m])=>m.e==='patrolJoin'&&m.g===g.gid&&m.why!=='hit').length,1,'one toast per group');
  // a lock beyond CAPS.lock never joins
  const c=pilotAt(3,{x:t.x,y:t.y+Patrol.CAPS.lock+400,z:t.z},{trigger:true,lock:t.uid});aimAt(c,t);
  tick(1700,[a,b,c]);assert.ok(!g.hostile.has(3),'lock range is capped');
});
test('pirates spot pilots within CAPS.aggro; an old engage request only spawns the site patrol',()=>{
  const world=Patrol.createPatrol(),sent=[];
  const a=pilotAt(1,{x:site.x,y:site.y,z:site.z+site.range+200});
  a.seen=1000;Patrol.tickPatrol(world,[a],1000,(p,m)=>sent.push(m));
  const g=world.groups.get('site:drifter');assert.ok(g,'hostile site patrol spawns on approach, no prompt');
  const f=g.foes[0];Object.assign(a,{x:f.x+Patrol.CAPS.aggro-100,y:f.y,z:f.z});
  a.seen=1050;Patrol.tickPatrol(world,[a],1050,(p,m)=>sent.push(m));
  assert.ok(g.hostile.has(1));assert.equal(sent.find(m=>m.e==='patrolJoin').why,'spotted');
  assert.equal(Patrol.requestEngage(world,a,'story:private-boss',1100),false);
});
test('rival factions fight each other with authoritative bolts',()=>{
  const world=Patrol.createPatrol();
  const a=pilotAt(1,{x:coord.x,y:coord.y,z:coord.z});   // inside the zone (the patrol spawns 700+ m out), then out of the fight
  let now=1000;const why=[];const tick=()=>{a.seen=now;Patrol.tickPatrol(world,[a],now,(p,m)=>{if(m.e==='patrolJoin')why.push(m.why+':'+m.faction+':'+now);});now+=200;};
  tick();
  const host=world.groups.get('drift');assert.ok(host);
  a.y+=1500;   // out of the zone: the groups stay (within 5 km) but nobody can spot us
  for(const [i,s] of host.foes.entries()){Object.assign(s,{x:coord.x-600+i*30,y:coord.y,z:coord.z});s.home={x:coord.x-600,y:coord.y,z:coord.z};}
  now=1000+Patrol.SKIRMISH_FIRST_MS;tick();
  const rival=[...world.groups.values()].find(g=>g.rivalFor==='drift');
  assert.ok(rival,'a rival skirmish group arrives');assert.ok(Patrol.RIVALS.corsairs.includes(rival.faction));
  assert.equal(world.b.relation(host.foes[0],rival.foes[0]),true);
  assert.equal(world.b.relation(host.foes[0],host.foes[1]),false,'never their own group');
  const hp=g=>g.foes.reduce((n,s)=>n+Math.max(0,s.hull)+Math.max(0,s.shield),0),h0=hp(host),r0=hp(rival);
  // pull them together so the fight resolves quickly
  for(const s of rival.foes){s.x=host.foes[0].x+300;s.y=host.foes[0].y;s.z=host.foes[0].z;}
  for(let i=0;i<150;i++)tick();
  assert.ok(hp(host)<h0&&hp(rival)<r0,`both sides took damage (${h0}->${hp(host)}, ${r0}->${hp(rival)})`);
  assert.equal(host.hostile.size,0,'the pilot who stayed out is not dragged in: '+why);
});
test('explicit caps: bolts per second, bolt reach and per-bolt damage',()=>{
  const world=Patrol.createPatrol();
  const a=pilotAt(1,{x:coord.x,y:coord.y+1500,z:coord.z},{ship:'vanguard',trigger:true});
  let now=1000,special=0;
  const tick=()=>{a.seen=now;a.trigger=true;a.special=(special++%2===0);Patrol.tickPatrol(world,[a],now,()=>{});now+=240;};
  let peak=0;
  for(let i=0;i<40;i++){tick();peak=Math.max(peak,a.boltWin.length);}
  assert.ok(peak<=Patrol.CAPS.boltsPerSec,`bolts/s ${peak} <= ${Patrol.CAPS.boltsPerSec}`);
  const shell=world.b.ships.find(s=>s.uid===-1);
  assert.ok(shell.rate<=Patrol.CAPS.rate&&shell.dps<=Patrol.CAPS.dps&&shell.range<=Patrol.CAPS.reach);
  for(const o of world.b.bolts.filter(o=>o.from===-1))assert.ok(o.life*o.speed<=Patrol.CAPS.reach+1e-6,'bolt reach capped');
});
test('SPACE_PATROL=0 is the server kill switch',()=>{
  process.env.SPACE_PATROL='0';try{assert.equal(Patrol.ON(),false);}finally{delete process.env.SPACE_PATROL;}
  assert.equal(Patrol.ON(),true);
});

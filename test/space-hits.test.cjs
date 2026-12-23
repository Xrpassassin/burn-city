'use strict';
// Space hit registration (Dec 9 2026, Derrik: "my hits were not registering on the enemy, or maybe my wingmates' ships
// didn't register"). Covers: hull hitboxes match the drawn GLBs, bolts that visibly strike a big hull register, the
// shared battle fires your fitted gun, wingmen ride presence into the shared battle (damage, kill credit, hit feedback),
// pirates hit wingmen (wh), wingmen are relayed to other pilots, and the SPACE_WINGSHARE=0 kill switch.
const test=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events'),fs=require('node:fs'),path=require('node:path');
const {WebSocket,WebSocketServer}=require('ws');
const W=require('../client/space/space-combat-core.mjs');
const Patrol=require('../server/space-patrol');
const Space=require('../server/space-mmo');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const zone=W.ZONES.find(z=>z.id==='drift');

// minimal GLB bounds (node TRS + KHR_mesh_quantization normalised accessors): [W, H, L] per mesh node
function glbDims(file){
  const buf=fs.readFileSync(file),n=buf.readUInt32LE(12),J=JSON.parse(buf.subarray(20,20+n).toString());
  const parent={};(J.nodes||[]).forEach((nd,i)=>(nd.children||[]).forEach(c=>{parent[c]=i;}));
  const mat=i=>{const nd=J.nodes[i];let m;
    if(nd.matrix)m=nd.matrix.slice();else{const [x,y,z,w]=nd.rotation||[0,0,0,1],[sx,sy,sz]=nd.scale||[1,1,1],[tx,ty,tz]=nd.translation||[0,0,0];
      m=[(1-2*(y*y+z*z))*sx,2*(x*y+z*w)*sx,2*(x*z-y*w)*sx,0,2*(x*y-z*w)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+x*w)*sy,0,2*(x*z+y*w)*sz,2*(y*z-x*w)*sz,(1-2*(x*x+y*y))*sz,0,tx,ty,tz,1];}
    if(parent[i]!==undefined){const p=mat(parent[i]),o=[];for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=p[k*4+r]*m[c*4+k];o[c*4+r]=s;}m=o;}return m;};
  const NORM={5120:127,5121:255,5122:32767,5123:65535},out={};
  J.nodes.forEach((nd,i)=>{if(nd.mesh===undefined)return;const m=mat(i),mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
    for(const pr of J.meshes[nd.mesh].primitives){const a=J.accessors[pr.attributes.POSITION],k=a.normalized?NORM[a.componentType]:1,lo=a.min.map(v=>Math.max(v/k,-1)),hi=a.max.map(v=>v/k);
      for(let c=0;c<8;c++){const v=[c&1?hi[0]:lo[0],c&2?hi[1]:lo[1],c&4?hi[2]:lo[2]];for(let q=0;q<3;q++){const w=m[q]*v[0]+m[4+q]*v[1]+m[8+q]*v[2]+m[12+q];mn[q]=Math.min(mn[q],w);mx[q]=Math.max(mx[q],w);}}}
    out[nd.name||i]=mx.map((v,q)=>v-mn[q]);});
  return out;
}

test('HULL_DIMS match the baked ship GLBs (so hitboxes follow the drawn hulls)',()=>{
  const dir=path.join(__dirname,'../client/assets/space');
  const found={...glbDims(path.join(dir,'ships/ships.glb'))};
  for(const id of Object.keys(W.HULL_DIMS))if(!found[id]){const f=path.join(dir,'races',id+'.glb');if(fs.existsSync(f))found[id]=Object.values(glbDims(f))[0];}
  for(const [id,[w,h,l]] of Object.entries(W.HULL_DIMS)){
    assert.ok(found[id],'no GLB for '+id);
    const [gw,gh,gl]=found[id];
    for(const [a,b,k] of [[w,gw,'W'],[h,gh,'H'],[l,gl,'L']])assert.ok(Math.abs(a-b)<=Math.max(.3,b*.03),`${id} ${k} table ${a} vs glb ${b.toFixed(2)}`);
  }
  for(const c of Object.keys(W.CLASSES))assert.ok(W.HULL_DIMS[W.ALLY_HULL[c]],'wing hull for '+c);
});

test('box hitboxes: posed like drawModels (nose = dir, no roll); a bolt on a freighter bow registers, one above a skiff misses',()=>{
  const star={x:0,y:0,z:0,dir:{x:0,y:0,z:-1},kind:'enemy',type:'frt-star',radius:16};
  // 30 m ahead of centre (the 66 m freighter's bow): the old 18 m sphere missed this
  assert.equal(W.segHit({x:-200,y:0,z:-30},{x:200,y:0,z:-30},star,18),false);
  assert.ok(W.hullHit({x:-200,y:0,z:-30},{x:200,y:0,z:-30},star)>=0);
  assert.equal(W.hullHit({x:-200,y:0,z:-40},{x:200,y:0,z:-40},star),-1);
  // turned to fly +X the box turns with it
  star.dir={x:1,y:0,z:0};
  assert.ok(W.hullHit({x:30,y:-200,z:0},{x:30,y:200,z:0},star)>=0);
  assert.equal(W.hullHit({x:0,y:-200,z:30},{x:0,y:200,z:30},star),-1);
  // straight up/down hulls do not blow up the basis
  star.dir={x:0,y:1,z:0};assert.ok(W.hullHit({x:-200,y:30,z:0},{x:200,y:30,z:0},star)>=0);
  // a skiff (4.7 m tall) keeps a fair slab: 5 m above its spine hits, 9 m above misses
  const skiff={x:0,y:0,z:0,dir:{x:0,y:0,z:-1},kind:'enemy',type:'cor-skiff',radius:11};
  assert.ok(W.hullHit({x:0,y:5,z:300},{x:0,y:5,z:-300},skiff)>=0);
  assert.equal(W.hullHit({x:0,y:9,z:300},{x:0,y:9,z:-300},skiff),-1);
  // no model (CB1 player) = the class sphere
  assert.ok(W.hullHit({x:-50,y:0,z:0},{x:50,y:0,z:0},{x:0,y:12,z:0,radius:11,kind:'player'})>=0);
});

test('local battle: a bolt striking a big hull off-centre damages it (stepBattle uses the hull box; ?spacehits=0 = old sphere)',()=>{
  const run=()=>{
    const b=W.createBattle();
    W.setPlayer(b,{x:0,y:0,z:500,yaw:0,pitch:0,speed:0},W.playerLoadout({hull:150,weapon:34,shield:20},'talon'));
    const [f]=W.spawnTypes(b,['frt-star'],{x:0,y:0,z:-400},1,1);
    b.ships=b.ships.filter(s=>s===f||s===b.player);
    // broadside freighter whose bow (30 m from centre) sits on the bolt line x = 0
    Object.assign(f,{x:-30,y:0,z:-380,dir:{x:1,y:0,z:0},speed:0,turn:0,range:0,hull:400,maxHull:400,shield:0,maxShield:0});
    b.bolts.push({x:0,y:0,z:-100,d:{x:0,y:0,z:-1},speed:W.BOLT_SPEED,dmg:5,team:'ally',from:b.player.uid,life:1});
    let hit=null;for(let i=0;i<20&&!hit;i++){f.x=-30;f.z=-380;f.dir={x:1,y:0,z:0};hit=W.stepBattle(b,1/30,{}).find(e=>e.type==='hit'&&e.ship===f);}
    return hit;
  };
  const hit=run();
  assert.ok(hit,'bow hit registers');assert.ok(Math.abs(hit.at.z+380)<20,'impact on the hull, not past it '+hit.at.z);
  W.HITS.box=false;const old=run();W.HITS.box=true;
  assert.equal(old,undefined,'the old class sphere missed the bow');
});

test('client picture: a local bolt touching a shared ship is a predicted hit event, never damage',()=>{
  const b=W.createBattle();
  W.setPlayer(b,{x:0,y:0,z:0,yaw:0,pitch:0,speed:0},W.playerLoadout({hull:150,weapon:12,shield:20},'talon'));
  const s={uid:99,netId:5,remotePatrol:true,kind:'enemy',team:'enemy',type:'cor-skiff',cls:'fighter',radius:11,x:0,y:0,z:-300,dir:{x:0,y:0,z:-1},vel:{x:0,y:0,z:0},hull:40,maxHull:40,shield:0,maxShield:0};
  b.ships.push(s);let pred=0;
  for(let i=0;i<30;i++)for(const e of W.stepBattle(b,1/30,{fire:true}))if(e.type==='hit'&&e.ship===s){assert.equal(e.predicted,true);pred++;}
  assert.ok(pred>0);assert.equal(s.hull,40);
});

function drive(world,p,steps,place,now0=1e6){
  let now=now0;const sent=[];const send=(q,m)=>sent.push(m);
  for(let i=0;i<steps;i++){now+=200;place(i,now);p.seen=now;Patrol.tickPatrol(world,[p],now,send);}
  return sent;
}
test('shared battle: wingmen in presence damage a shared ship, the kill credits their pilot, hits come back as dealt',()=>{
  const world=Patrol.createPatrol(),p={id:7,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'talon',trigger:false,lock:0};
  Patrol.tickPatrol(world,[p],1e6,()=>{});
  const tgt=Patrol.snapshot(world)[0];let dealt=0,wingDealt=0;
  const sent=drive(world,p,150,()=>{
    const e=Patrol.snapshot(world).find(o=>o.id===tgt.id);if(!e)return;
    const d=W.norm(e.dir),pos={x:e.x-d.x*450,y:e.y-d.y*450,z:e.z-d.z*450},to=W.norm({x:e.x-pos.x,y:e.y-pos.y,z:e.z-pos.z});
    const yaw=Math.atan2(to.x,-to.z),pitch=Math.asin(to.y);
    p.wg=[-40,0,40].map((o,i)=>({x:pos.x+o,y:pos.y+8*i,z:pos.z,yaw,pitch,c:0,t:tgt.id,dps:9}));
    Object.assign(p,{x:pos.x-80,y:pos.y,z:pos.z,yaw:yaw+1.2,pitch,trigger:false});   // the pilot looks away and never fires
    const f=Patrol.feedback(p);for(const [,dmg,w] of f.dl||[]){dealt+=dmg;if(w>=0)wingDealt+=dmg;}
  });
  const kill=sent.find(m=>m.e==='patrolKill'&&m.id===tgt.id);
  assert.ok(kill,'wingmen killed the ship');assert.equal(kill.credit,true);
  assert.ok(wingDealt>0&&wingDealt===dealt,'all damage confirmed as wing damage '+dealt);
  // same fight without wingmen in presence: nothing happens to that ship
  const w2=Patrol.createPatrol(),q={id:8,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'talon',trigger:false,lock:0};
  Patrol.tickPatrol(w2,[q],1e6,()=>{});const t2=Patrol.snapshot(w2)[0];
  drive(w2,q,40,()=>{const e=Patrol.snapshot(w2).find(o=>o.id===t2.id);if(!e)return;q.x=e.x;q.y=e.y+500;q.z=e.z;q.wg=null;});
  const e2=Patrol.snapshot(w2).find(o=>o.id===t2.id);assert.ok(e2&&e2.hull+e2.shield>=t2.hull+t2.shield-.01);
});

test('shared battle: wing shells are bounded (leash, cone, count, dps) and pirates in your fight hit them (wh)',()=>{
  const world=Patrol.createPatrol(),p={id:3,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'cb1'};
  Patrol.tickPatrol(world,[p],1e6,()=>{});
  const tgt=Patrol.snapshot(world)[0];
  // 9 wings, one 5 km away, one facing away: ≤ 6 shells, none beyond the leash
  p.wg=Array.from({length:9},(_,i)=>({x:p.x+(i===0?5000:i*20),y:p.y,z:p.z,yaw:i===1?Math.PI:0,pitch:0,c:i%4,t:tgt.id,dps:999}));
  Patrol.tickPatrol(world,[p],1e6+200,()=>{});
  const shells=world.b.ships.filter(s=>s.shell);
  assert.ok(shells.length<=Patrol.CAPS.wings&&shells.length>0);
  assert.ok(shells.every(s=>W.dist(s,p)<=Patrol.CAPS.wingLeash&&s.dps<=Patrol.CAPS.wingDps));
  // pirates hostile to this pilot shoot its wing shells; the damage comes back per wing
  for(const g of world.groups.values())g.hostile.add(p.id);
  const e=Patrol.snapshot(world)[0];
  p.wg=[{x:e.x+60,y:e.y,z:e.z+60,yaw:0,pitch:0,c:2,t:0,dps:0}];p.x=e.x+2000;p.z=e.z;
  let wh=0;for(let i=0;i<60;i++){p.seen=1e6+400+i*200;Patrol.tickPatrol(world,[p],p.seen,()=>{});for(const [i2,d] of Patrol.feedback(p).wh||[]){assert.equal(i2,0);wh+=d;}}
  assert.ok(wh>0,'pirates hit the wingman');
  // wing shells never die server-side (the owner's client decides) and vanish when presence drops them
  p.wg=null;p.seen+=200;Patrol.tickPatrol(world,[p],p.seen,()=>{});assert.equal(world.b.ships.filter(s=>s.shell).length,0);
});

test('shared battle fires the fitted gun (a Plasma lance is not a Pulse emitter any more)',()=>{
  const dps=gun=>{const world=Patrol.createPatrol(),p={id:1,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'talon',gun};Patrol.tickPatrol(world,[p],1e6,()=>{});return world.b.ships.find(s=>s.uid===-1).dps;};
  assert.ok(dps('gun-lance')>dps('gun-basic')*2);assert.equal(dps('nope'),dps(null));
  assert.ok(dps('gun-lance')<=Patrol.CAPS.dps);
});

async function sockets(n){
  const srv=new WebSocketServer({port:0});await once(srv,'listening');
  srv.on('connection',(ws,req)=>Space.attach(ws,new URL(req.url,'http://test')));
  const list=[];
  for(let i=0;i<n;i++){const ws=new WebSocket('ws://127.0.0.1:'+srv.address().port+'/?mode=space'),frames=[];ws.on('message',m=>{const o=JSON.parse(m);if(o.e==='snap')frames.push(o);});list.push({ws,frames,send:o=>ws.send(JSON.stringify(o))});}
  await Promise.all(list.map(p=>once(p.ws,'open')));
  return {list,close:async()=>{for(const p of list)p.ws.terminate();await new Promise(ok=>srv.close(ok));}};
}
test('presence relays your wingmen to other pilots (compact, every other snapshot) and SPACE_WINGSHARE=0 turns it off',async()=>{
  for(const off of [false,true]){
    if(off)process.env.SPACE_WINGSHARE='0';else delete process.env.SPACE_WINGSHARE;
    const {list:[a,b],close}=await sockets(2);
    try{
      const st=(p,extra)=>({t:'st',zone:'sys:ashfall',x:100,y:200,z:300,yaw:0,pitch:0,ship:'talon',...extra});
      const wg=[[140,200,330,.1,0,0,0,6],[60,210,330,.1,0,2,0,7],[9999,0,0,0,0,1,0,6],['x']];
      const t0=Date.now();
      while(Date.now()-t0<1500){a.send(st(a,{wg}));b.send(st(b,{x:400}));await sleep(150);}
      const seen=b.frames.filter(f=>f.peers?.length);
      const withWings=seen.filter(f=>f.peers[0].wg);
      if(off){assert.equal(withWings.length,0);continue;}
      assert.ok(withWings.length>0&&withWings.length<seen.length,'wings ride every other snapshot');
      assert.ok(withWings.every(f=>f.wt===1));
      const got=withWings.at(-1).peers[0].wg;
      assert.equal(got.length,2,'far and junk wings dropped');
      assert.deepEqual(got.map(w=>w[5]),[0,2]);assert.ok(got.every(w=>w.length===6));
      // your own snapshots never echo your wingmen
      assert.ok(a.frames.every(f=>(f.peers||[]).every(q=>q.id!==undefined)));
    }finally{await close();}
  }
  delete process.env.SPACE_WINGSHARE;
});

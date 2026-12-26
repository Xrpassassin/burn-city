'use strict';
// Space weapon types (plasma / acid / beam) + Faction War PvP with wingmen (Dec 9 2026, Derrik asked).
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../client/space/space-combat-core.mjs');
const M=require('../client/space/pilot-market.mjs');
const Patrol=require('../server/space-patrol');
const Pvp=require('../server/space-war-pvp');
const loadoutFor=(gun,ship='talon')=>W.playerLoadout(M.getShipStats(M.createMarketState({ship,inventory:{[gun]:1,[ship]:1},fitted:{weapon:gun}})),ship);
function arena(gun,types,place){
  const b=W.createBattle(),lo=loadoutFor(gun);
  W.setPlayer(b,{x:0,y:0,z:0,yaw:0,pitch:0,speed:0},lo);b.player.wtype=lo.wtype;b.player.hull=b.player.maxHull=1e9;
  const foes=W.spawnTypes(b,types,{x:0,y:0,z:-400},1,7);
  foes.forEach((f,i)=>Object.assign(f,{dps:0,cool:99,shell:true},place(i)));   // shell: no AI (a target dummy)
  return {b,foes,lo};
}
const run=(b,steps,input,cb)=>{const ev=[];for(let i=0;i<steps;i++){cb?.(i);ev.push(...W.stepBattle(b,1/30,typeof input==='function'?input(i):input));}return ev;};

test('weapon items: priced, sold, fitted gun sets the shot type; kill switch = bolts',()=>{
  for(const [id,wt,price] of [['gun-plasma','plasma',980],['gun-acid','acid',1150],['gun-beam','beam',1400]]){
    const it=M.ITEMS[id];assert.equal(it.slot,'weapon');assert.equal(it.wtype,wt);assert.equal(it.price,price);
    assert.ok(Object.values(M.STATIONS).some(s=>s.gear.includes(id)),id+' is sold somewhere');
    assert.equal(loadoutFor(id).wtype,wt);
    assert.ok(Patrol.GUNS.has(id),'shared battle accepts '+id);
  }
  assert.equal(loadoutFor('gun-lance').wtype,'bolt');
  assert.ok(loadoutFor('gun-plasma').rate<loadoutFor('gun-lance').rate,'plasma fires slower (bigger shots)');
  W.WEAPONS.on=false;assert.equal(loadoutFor('gun-beam').wtype,'bolt');W.WEAPONS.on=true;
  assert.deepEqual(W.WTYPE_IDS.slice(0,4),['bolt','plasma','acid','beam'],'wire order is append-only');
});

test('plasma: slow glowing bolts that burst and splash nearby hostile hulls',()=>{
  const {b,foes}=arena('gun-plasma',['cor-skiff','cor-skiff'],i=>({x:i*30,y:0,z:-400,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:1},hull:400,maxHull:400,shield:0,maxShield:0}));
  b.player.dir=W.norm(foes[0]);
  const ev=run(b,40,{fire:true,target:foes[0]},()=>{});
  const bolt=b.bolts.find(o=>o.kind==='plasma');assert.ok(!bolt||bolt.speed===W.WEAPON_TYPES.plasma.speed);
  assert.ok(ev.some(e=>e.type==='burst'&&e.kind==='plasma'),'burst event');
  assert.ok(ev.some(e=>e.type==='hit'&&e.splash&&e.ship===foes[1]),'neighbour 30 m away takes splash');
  assert.ok(foes[1].hull<400);
  // a neighbour outside the splash radius is untouched
  const far=arena('gun-plasma',['cor-skiff','cor-skiff'],i=>({x:i*120,y:0,z:-400,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:1},hull:400,maxHull:400,shield:0,maxShield:0}));
  far.b.player.dir=W.norm(far.foes[0]);run(far.b,40,{fire:true,target:far.foes[0]});assert.equal(far.foes[1].hull,400);
});

test('acid: globs corrode (damage over time after you stop, no shield regen, +20 % damage taken)',()=>{
  const {b,foes}=arena('gun-acid',['syn-dread'],()=>({x:0,y:0,z:-400,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:1},hull:2000,maxHull:2000,shield:50,maxShield:300}));
  const f=foes[0];b.player.dir=W.norm(f);
  run(b,25,{fire:true,target:f});
  assert.ok(f.corrode>0&&f.acid?.t>0,'corroding');
  const h0=f.hull,s0=f.shield;const ev=run(b,60,{fire:false});
  assert.ok(f.hull<h0,'acid keeps eating the hull after you stop firing');assert.ok(f.shield<=s0+1e-9,'no shield regen while corroding');
  assert.ok(ev.some(e=>e.type==='hit'&&e.kind==='acid'&&e.dot),'dot reports hits');
  // corroded ships take more damage from everyone
  assert.equal(W.WEAPON_TYPES.acid.amp,.2);
  run(b,200,{fire:false});assert.equal(f.acid,null,'wears off');assert.equal(f.corrode,0);
  // DoT kills credit the shooter
  const k=arena('gun-acid',['cor-skiff'],()=>({x:0,y:0,z:-400,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:1},hull:60,maxHull:60,shield:0,maxShield:0}));
  k.b.player.dir=W.norm(k.foes[0]);const ke=run(k.b,150,i=>({fire:i<6,target:k.foes[0]}));
  const kill=ke.find(e=>e.type==='kill');assert.ok(kill);assert.equal(kill.by,k.b.player.uid);
});

test('beam: hold-to-fire hitscan, no bolts, heat → overheat lockout → resumes, shorter reach',()=>{
  const {b,foes}=arena('gun-beam',['syn-dread'],()=>({x:0,y:0,z:-450,vel:{x:0,y:0,z:0},dir:{x:1,y:0,z:0},hull:5000,maxHull:5000,shield:0,maxShield:0}));
  const f=foes[0];b.player.dir={x:0,y:0,z:-1};
  const ev=run(b,30,{fire:true});
  assert.equal(b.bolts.length,0,'no bolts');assert.ok(b.beams.length===1&&b.beams[0].hit,'beam touches the hull');
  assert.ok(Math.abs(b.beams[0].e.z+450)<20,'beam ends on the hull');
  assert.ok(f.hull<5000&&ev.some(e=>e.type==='hit'&&e.kind==='beam'));
  let k=0;while(!b.player.overheat&&k++<400)run(b,1,{fire:true});assert.equal(b.player.overheat,true,'overheats');
  assert.ok(k>=W.WEAPON_TYPES.beam.heatS*30*.6,'after a few seconds of continuous fire');
  const h=f.hull;run(b,15,{fire:true});assert.equal(f.hull,h,'locked out while overheated');assert.equal(b.beams.length,0);
  run(b,60,{fire:false});assert.equal(b.player.overheat,false,'cools and resumes');
  // beyond its reach the beam does nothing
  const far=arena('gun-beam',['syn-dread'],()=>({x:0,y:0,z:-760,vel:{x:0,y:0,z:0},dir:{x:1,y:0,z:0},hull:500,maxHull:500,shield:0,maxShield:0}));
  far.b.player.dir={x:0,y:0,z:-1};run(far.b,30,{fire:true});assert.equal(far.foes[0].hull,500);
});

test('balance: every premium gun beats the Pulse emitter; each type has its niche',()=>{
  const ttk=(gun,types,{R=30,w=0}={})=>{
    const b=W.createBattle(),lo=loadoutFor(gun);W.setPlayer(b,{x:0,y:0,z:0,yaw:0,pitch:0,speed:0},lo);b.player.wtype=lo.wtype;b.player.hull=b.player.maxHull=1e9;
    const foes=W.spawnTypes(b,types,{x:0,y:0,z:-400},1,7);let t=0;
    const pos=(i,t)=>{const a=w*t+i*2.1;return {x:Math.cos(a)*R,y:Math.sin(i*2.7)*R*.3,z:-450+Math.sin(a)*R,vel:{x:-Math.sin(a)*R*w,y:0,z:Math.cos(a)*R*w},dir:W.norm({x:-Math.sin(a),y:.01,z:Math.cos(a)})};};
    for(;t<40;t+=1/30){foes.forEach((f,i)=>{if(f.hull>0)Object.assign(f,pos(i,t),{dps:0,cool:9,shell:true});});const alive=foes.filter(f=>f.hull>0);if(!alive.length)break;
      b.player.dir=W.norm(alive[0]);W.stepBattle(b,1/30,{fire:true,target:alive[0]});}
    return t;
  };
  const pack=['cor-skiff','cor-skiff','cor-skiff','rai-dart'];
  const L={pack:ttk('gun-lance',pack,{R:20}),dread:ttk('gun-lance',['syn-dread']),dart:ttk('gun-lance',['rai-dart'],{R:200,w:.8})};
  for(const g of ['gun-plasma','gun-acid','gun-beam'])for(const [k,types,o] of [['pack',pack,{R:20}],['dread',['syn-dread'],{}]]){
    const t=ttk(g,types,o);assert.ok(t<ttk('gun-basic',types,o)*.6,g+' beats the basic gun on '+k);assert.ok(t<L[k]*1.3&&t>L[k]*.5,`${g} ${k} ${t.toFixed(1)} vs lance ${L[k].toFixed(1)}`);
  }
  assert.ok(ttk('gun-plasma',pack,{R:20})<L.pack,'plasma beats the lance on a tight pack');
  assert.ok(ttk('gun-beam',['rai-dart'],{R:200,w:.8})<L.dart,'the beam beats the lance on an evasive dart');
  assert.ok(ttk('gun-acid',['syn-dread'])<L.dread,'acid beats the lance on a shielded dreadnought');
});

test('shared battle: the fitted beam / acid / plasma work server-side (dealt, ac flag, tracer kinds, beams)',()=>{
  const zone=W.ZONES.find(z=>z.id==='drift');
  for(const gun of ['gun-beam','gun-acid','gun-plasma']){
    const world=Patrol.createPatrol(),p={id:5,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'talon',gun};
    Patrol.tickPatrol(world,[p],1e6,()=>{});const tgt=Patrol.snapshot(world)[0];
    let dealt=0,kinds=new Set(),beams=0,ac=0;
    for(let i=0;i<40;i++){const now=1e6+200*(i+1),e=Patrol.snapshot(world).find(o=>o.id===tgt.id);if(!e)break;
      const d=W.norm(e.dir),pos={x:e.x-d.x*300,y:e.y-d.y*300,z:e.z-d.z*300},to=W.norm({x:e.x-pos.x,y:e.y-pos.y,z:e.z-pos.z});
      Object.assign(p,{...pos,yaw:Math.atan2(to.x,-to.z),pitch:Math.asin(to.y),trigger:true,lock:tgt.id,seen:now});
      Patrol.tickPatrol(world,[p],now,()=>{});
      for(const [,dmg] of Patrol.feedback(p).dl||[])dealt+=dmg;
      Patrol.tracerKinds(world).forEach(k=>kinds.add(W.WTYPE_IDS[k]));beams+=Patrol.beamSnapshot(world).length;ac+=Patrol.snapshot(world).filter(o=>o.ac).length;}
    assert.ok(dealt>0,gun+' dealt '+dealt);
    if(gun==='gun-beam')assert.ok(beams>0,'beam in the snapshot');
    if(gun==='gun-acid')assert.ok(ac>0&&kinds.has('acid'),'corroding flag + acid tracers');
    if(gun==='gun-plasma')assert.ok(kinds.has('plasma'));
  }
});

// ---- Faction War PvP with wingmen (server/space-war-pvp.js `w` / `from`)
function pvpWorld(){
  let t=1e9;const kills=[];
  const runtime={on:()=>true,faction:id=>id?.f||null,zone:()=> 'burn-drift',kill:(a,b,z)=>{kills.push([a.f,b.f,z]);return {credited:true,xp:5,inf:1};}};
  const pvp=Pvp.create({runtime:()=>runtime,now:()=>t,isSafe:()=>false});
  const shard={players:new Set()},sent=[];
  const mk=(id,f,pos,wg)=>{const p={id,zone:'sys:burn',shard,ship:'talon',yaw:0,pitch:0,seen:t,zoneAt:0,safeAt:0,name:'P'+id,ident:{f},wg,...pos};shard.players.add(p);return p;};
  const a=mk(1,'league',{x:0,y:0,z:0}),b=mk(2,'corsairs',{x:0,y:0,z:-600},[{x:0,y:0,z:-300,yaw:Math.PI,pitch:0,c:0},{x:40,y:0,z:-320,yaw:Math.PI,pitch:0,c:2}]);
  a.wg=[{x:20,y:0,z:-60,yaw:0,pitch:0,c:2}];
  const shoot=(p,o,dt=Pvp.HIT_MS+1)=>{t+=dt;for(const q of shard.players)q.seen=t;return pvp.message(p,JSON.stringify({t:'pvp',...o}),p.ident,{send:(q,m)=>sent.push([q.id,m]),peers:()=>shard.players});};
  return {pvp,a,b,shoot,sent,kills,shard,adv:ms=>{t+=ms;}};
}
test('PvP: hostile pilots shoot each other\'s wingmen; a wingman goes down after its own pool; no reward',()=>{
  const {a,b,shoot,sent,kills}=pvpWorld();
  assert.equal(shoot(a,{target:2,w:0}),'hit');
  const hit=sent.find(([,m])=>m.e==='pvpHit'&&m.w===0);assert.ok(hit);assert.ok(sent.some(([id,m])=>id===2&&m.e==='pvpHit'&&m.w===0),'owner told');
  let out='hit',n=1;while(out==='hit'&&n<20){out=shoot(a,{target:2,w:0});n++;}
  assert.equal(out,'wing_down');assert.equal(n,Math.ceil(Pvp.WING_HP/Pvp.DMG.talon));
  assert.ok(sent.some(([id,m])=>id===2&&m.e==='pvpWingDown'&&m.w===0));
  assert.equal(kills.length,0,'no war credit for wingmen');
  assert.equal(shoot(a,{target:2,w:5}),'no_wing');
  // out of range / out of the nose cone
  b.wg[1]={...b.wg[1],z:-2000};assert.equal(shoot(a,{target:2,w:1}),'range');
});
test('PvP: your wingmen fight back from their own pose (cone, rate), can knock a pilot out (counts as yours)',()=>{
  const {a,b,shoot,kills}=pvpWorld();
  // b's wingman 0 sits 300 m from a, nose toward +Z (yaw π) = toward a
  assert.equal(shoot(b,{target:1,from:0}),'hit');
  assert.equal(shoot(b,{target:1,from:0},10),'rate','one burst per wingman per WING_HIT_MS');
  assert.equal(shoot(b,{target:1,from:1},10),'hit','another wingman has its own clock');
  b.wg[0]={...b.wg[0],yaw:0};assert.equal(shoot(b,{target:1,from:0},Pvp.WING_HIT_MS+1),'aim','wingman nose cone');
  b.wg[0]={...b.wg[0],yaw:Math.PI};
  let out='hit';for(let i=0;i<30&&out==='hit';i++)out=shoot(b,{target:1,from:i%2},Pvp.WING_HIT_MS+1);
  assert.equal(out,'kill');assert.deepEqual(kills.at(-1),['corsairs','league','burn-drift']);
  // wingman vs wingman
  const w2=pvpWorld();assert.equal(w2.shoot(w2.b,{target:1,w:0,from:0}),'hit');
});
test('PvP wingmen: same faction never; SPACE_WINGPVP=0 = pilots only',()=>{
  const w=pvpWorld();w.b.ident={f:'league'};assert.equal(w.shoot(w.a,{target:2,w:0}),'faction');
  const v=pvpWorld();process.env.SPACE_WINGPVP='0';
  try{assert.equal(v.shoot(v.a,{target:2,w:0}),'off');assert.equal(v.shoot(v.b,{target:1,from:0}),'off');assert.equal(v.shoot(v.a,{target:2}),'hit','pilots still fight');}
  finally{delete process.env.SPACE_WINGPVP;}
});

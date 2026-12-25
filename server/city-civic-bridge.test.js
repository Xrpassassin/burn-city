'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCivicRoomBridge,HEARTBEAT_MS}=require('./city-civic-bridge');
const {makeResidents}=require('./city-residents');
const {makeSharedTraffic}=require('./city-shared-traffic');
const {EventEmitter}=require('node:events');
const vm=require('node:vm'),fs=require('node:fs');
const wanted=require('./city-wanted');
const {roomKey}=require('./city-room');
const clone=x=>JSON.parse(JSON.stringify(x));
const makeRoom=({now=1000,key='xrpl',citywide=true,resident=true,traffic=true,interaction=true}={})=>({
  key,wanted:{citywide},
  ...(resident?{residents:makeResidents(()=>{}, {now,view:()=>({v:1}),map:()=>true,blocked:()=>false})}:{}),
  ...(traffic?{movingTraffic:makeSharedTraffic(()=>{}, {now,view:()=>({v:1}),validate:()=>true,clear:()=>true,interaction})}:{})
});
const dex={x:4,y:0,z:55.2},calloway={x:-9,y:0,z:55.2},courier={x:38.75,y:0,z:0};
test('actual entity callbacks accepted once, rejected/duplicate/unknown do not append',()=>{
  const b=createCivicRoomBridge({enabled:true}),r=makeRoom();
  assert.equal(b.welcome(r,1000).revision,0);
  assert.equal(b.confront(r,'unknown',dex,1000),false);
  assert.equal(b.confront(r,'dex',{x:300,y:0,z:2},1000),false);
  assert.equal(b.contact(r,'unknown',courier,1000),'unavailable');
  assert.equal(b.confront(r,'dex',dex,1000),true);
  assert.equal(b.confront(r,'dex',dex,1200),false);
  assert.equal(b.contact(r,'xrp-courier-1',courier,1200),'accepted');
  assert.equal(b.contact(r,'xrp-courier-1',courier,1200),'busy');
  const p=b.packet(r,1200);
  assert.deepEqual(p.civic.history.map(e=>[e.seq,e.target,e.kind]),[
    [1,'dex','resident-confront'],[2,'xrp-courier-1','courier-stop']
  ]);
  assert.equal(p.civic.lastSeq,2);
  assert.equal(r.residents.snapshot().find(row=>row[0]==='dex')[7],'startled');
  assert.deepEqual(r.residents.snapshot().find(row=>row[0]==='calloway').slice(7),['observing',1],'witness linked to real accepted civic sequence, not courier event');
  assert.equal(b.packet(r,1201),null);
});
test('wrapper preserves feature-off and rejected originals, only proven known target receipts',()=>{
  const off=createCivicRoomBridge(),r=makeRoom();
  assert.equal(off.confront(r,'calloway',calloway,1000),true);
  assert.equal(off.contact(r,'xrp-courier-1',courier,1000),'accepted');
  assert.equal(r.residents.snapshot().find(row=>row[0]==='dex')[7],'normal','feature off has original unmodified independent route');
  assert.equal(off.welcome(r,1000),null);assert.equal(off.packet(r,1000),null);
  const b=createCivicRoomBridge({enabled:true});
  for(const room of [makeRoom({key:'solana'}),makeRoom({citywide:false}),makeRoom({resident:false,traffic:false}),makeRoom({resident:false,interaction:false})]){
    assert.equal(b.welcome(room,1000),null);assert.equal(b.packet(room,1000),null);
  }
  let calls=0;
  const verify={key:'xrpl',wanted:{citywide:true},residents:{confront:()=>{calls++;return true;}}};
  assert.equal(b.confront(verify,'unknown',dex,1000),true,'do not alter original callback result');
  assert.equal(b.confront(verify,{},dex,1000),true);
  assert.equal(b.welcome(verify,1000).lastSeq,0);
  assert.equal(b.confront(verify,'dex',dex,1000),true);
  assert.equal(b.confront(verify,'dex',dex,1000),true,'same exact callback receipt deduped without changing result');
  assert.equal(calls,4);
  assert.equal(b.welcome(verify,1000).lastSeq,1);
});
test('receipt on effective revision or five-second heartbeat, monotonic clock, detached state',()=>{
  const b=createCivicRoomBridge({enabled:true}),r=makeRoom();
  const initial=b.welcome(r,1000);
  assert.equal(b.packet(r,1000+HEARTBEAT_MS-1),null);
  assert.deepEqual(b.packet(r,1000+HEARTBEAT_MS).civic,initial);
  assert.equal(b.packet(r,999),null,'backwards clock does not repeat receipt');
  assert.equal(b.confront(r,'calloway',{...calloway,x:-7},6010),true);
  const p=b.packet(r,6010);
  assert.equal(p.civic.lastSeq,1);
  p.civic.history[0].target='forged';
  assert.equal(b.packet(r,6011),null);
  assert.equal(b.welcome(r,6011).history[0].target,'calloway');
  // Second welcome advances effective state, but must not clear the cursor
  // for the earlier observer who has not yet seen that recovery revision.
  const newcomer=b.welcome(r,16010);
  assert.equal(newcomer.districts[0].strain,8);
  const existing=b.packet(r,16010);assert.deepEqual(existing.civic,newcomer);
});
test('singleton retains history when room objects are discarded and catches up without generating unrelated activity',()=>{
  const b=createCivicRoomBridge({enabled:true}),original=makeRoom();
  b.welcome(original,1000);assert.equal(b.confront(original,'dex',dex,1000),true);
  const saved=b.packet(original,1000).civic;
  const replacement=makeRoom({now:1500});
  const reconnect=b.welcome(replacement,1500);assert.deepEqual(reconnect,saved);
  assert.equal(b.packet(replacement,1501),null);
  const later=makeRoom({now:32000});
  const settled=b.welcome(later,32000);
  assert.equal(settled.lastSeq,1);assert.equal(settled.districts[0].strain,0);
  assert.deepEqual(settled.history.map(e=>[e.kind,e.cause]),[['resident-confront',null],['district-calm','event:1']]);
  assert.equal(b.welcome(makeRoom({key:'sui',now:32000}),32000),null);
});

// A local in-memory WebSocket harness executes the actual city.js module
// against original makeWanted, makeResidents and city geometry. Network,
// unrelated profile/entitlement/chat/ledger dependencies are inert in test.
// This proves server wiring, not a browser or multiplanet deployment.
function cityHarness(enabled){
  let now=1000000;
  const env={CITY_CIVIC_SIM:enabled?'1':'0',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1',CITY_INFAMOUS_PULSE:'0',
    CITY_INFAMOUS_CURB:'0',CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_OFFICER:'1',CITY_SHARED_TRAFFIC:'0',AMM_NEARBY:'0'};
  const deps={
    './city-wanted':{...wanted,infamousEnabled:key=>wanted.infamousEnabled(key,env),
      infamousStreetsEnabled:()=>wanted.infamousStreetsEnabled(env),infamousPulseEnabled:()=>wanted.infamousPulseEnabled(env),
      makeWanted:(clients,emit,dirty,opts)=>wanted.makeWanted(clients,emit,dirty,{...opts,skill:false})},
    './city-residents':{makeResidents:(mark,opts)=>makeResidents(mark,{...opts,now})},
    './city-room':{roomKey},
    './flair':{init(){},tier(){return 0;},isOg(){return false;}},
    './eco':{data:()=>null},
    './player-look':{authorizedPm:()=> 'm',DEFAULT_PM:'m'},
    './space-fleet':{shipState:()=>0,release(){},dock(){}},
    './fish':{BOATS:[]},'./payments':{},'./social':{db:{prepare:()=>({all:()=>[]})},clean:s=>s},
    './nft':{charFor:()=>null},'./scam':{},'./hate':{},'./jetpack':{allowsFreeCity:()=>false,ownsCity:()=>false},
    './npc-world.mjs':{canonicalNpcProfile:()=>null},'./amm-nearby-watch':{createNearbyWatch:()=>null}
  };
  const timer=new Map(),m={exports:{}},file=require.resolve('./city');
  const requireLocal=id=>Object.prototype.hasOwnProperty.call(deps,id)?deps[id]:require(id);
  const DateMock=class extends Date{static now(){return now;}};
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:requireLocal,module:m,exports:m.exports,Buffer,
    process:{env},Date:DateMock,setInterval:(fn,ms)=>{timer.set(ms,fn);return {unref(){}};}},
    {filename:file});
  const connect=(city='xrpl')=>{
    const ws=new EventEmitter();ws.readyState=1;ws.bufferedAmount=0;ws.received=[];
    ws.send=x=>ws.received.push(JSON.parse(x));
    ws.close=()=>{ws.readyState=3;ws.emit('close');};
    m.exports.attach(ws,'/?mode=city&city='+city,null,'test-ip',{landingCities:['xrpl','solana','sui']});
    ws.welcome=ws.received.find(x=>x.t==='w');
    return ws;
  };
  const msg=(ws,value,delta=0)=>{now+=delta;ws.emit('message',JSON.stringify(value));};
  const tick=(delta=0)=>{now+=delta;timer.get(333)();};
  return {connect,msg,tick,roomCount:m.exports.roomCount};
}
function enterAndConfront(h,actor){
  const layoutV=actor.welcome.fightLayout.v;
  const row=actor.welcome.residents.find(r=>r[0]==='calloway');
  assert.ok(row,'actual shared resident is mapped');
  const origin={x:row[1],y:0,z:row[3]+1.2},p={t:'p',...origin,r:0,md:'w',layoutV};
  h.msg(actor,p);
  h.msg(actor,{t:'wanted',op:'street-start',origin,layoutV},50);
  assert.ok(actor.received.some(m=>m.t==='wanted'&&m.active&&m.why==='street-start'));
  h.msg(actor,p,50);
  h.msg(actor,{t:'wanted',op:'resident-confront',npc:'calloway',layoutV},600);
  assert.ok(actor.received.some(m=>m.t==='wanted'&&m.active&&m.why==='resident-confront'),'actual authoritative wanted/resident guard accepted interaction');
}
test('actual city.js server wiring: two recipients, accepted guard, forged packet rejected, passive player safe, room recreated',()=>{
  const h=cityHarness(true),actor=h.connect(),observer=h.connect();
  assert.equal(actor.welcome.civic.revision,0);assert.deepEqual(actor.welcome.civic,observer.welcome.civic);
  h.msg(observer,{t:'civic',civic:{revision:99999,history:[{kind:'forged'}]}});
  enterAndConfront(h,actor);h.tick();
  const a=actor.received.filter(m=>m.t==='civic').at(-1),b=observer.received.filter(m=>m.t==='civic').at(-1);
  assert.deepEqual(a,b);assert.equal(a.room,'xrpl');assert.equal(a.civic.lastSeq,1);
  assert.equal(a.civic.history[0].kind,'resident-confront');
  assert.equal(a.civic.history[0].target,'calloway');
  assert.equal(a.civic.districts[0].strain,12);
  const residentRow=ws=>ws.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='dex');
  assert.deepEqual(residentRow(actor),residentRow(observer));
  assert.deepEqual(residentRow(actor).slice(7),['observing',a.civic.lastSeq]);
  const officer=ws=>ws.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='rowan-hale');
  assert.deepEqual(officer(actor),officer(observer));assert.deepEqual(officer(actor).slice(7),['responding',a.civic.lastSeq,'approach']);
  assert.equal(residentRow(actor)[5],0);
  assert.ok(!observer.received.some(m=>m.t==='wanted'&&m.id===observer.welcome.id&&m.active),'passive observer remains out of pursuit');
  assert.ok(actor.received.filter(m=>m.t==='s').every(m=>!Object.hasOwn(m,'civic')),'no repeated civic payload on pose frames');
  assert.ok(!JSON.stringify(a).includes(actor.welcome.name));assert.ok(!JSON.stringify(a).includes('test-ip'));
  h.msg(actor,{t:'wanted',op:'resident-confront',npc:'unknown',layoutV:actor.welcome.fightLayout.v},600);h.tick();
  h.msg(actor,{t:'wanted',op:'resident-confront',npc:'calloway',layoutV:actor.welcome.fightLayout.v},600);h.tick();
  assert.equal(actor.received.filter(m=>m.t==='civic').length,1,'actual cooldown rejects receipt');
  actor.close();observer.close();assert.equal(h.roomCount(),0);
  const next=h.connect();assert.equal(next.welcome.civic.lastSeq,1);assert.equal(next.welcome.civic.history[0].id,a.civic.history[0].id);
  const another=h.connect('solana');assert.equal(another.welcome.room,'solana');assert.ok(!Object.hasOwn(another.welcome,'civic'));
  // Do not invent incidents during elapsed-clock recovery.
  h.tick(30000);const calm=next.received.filter(m=>m.t==='civic').at(-1);
  assert.equal(calm.civic.lastSeq,1);assert.equal(calm.civic.districts[0].strain,0);
  assert.equal(calm.civic.history.at(-1).cause,'event:1');
  assert.ok(another.received.every(m=>m.t!=='civic'));
});
test('actual city.js feature-off leaves accepted confrontation intact and emits no civic payload',()=>{
  const h=cityHarness(false),actor=h.connect(),observer=h.connect();
  assert.ok(!Object.hasOwn(actor.welcome,'civic'));enterAndConfront(h,actor);h.tick();
  assert.equal(actor.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='rowan-hale')[7],'acknowledging','civic flag off leaves original stationary behavior');h.tick(10000);
  for(const ws of [actor,observer])assert.ok(ws.received.every(m=>m.t!=='civic'&&!Object.hasOwn(m,'civic')));
});

test('actual city.js two passive visitors race one recovered resident: one check-in, one cause, no pursuit',()=>{
  const h=cityHarness(true),actor=h.connect(),visitor=h.connect(),other=h.connect(),sol=h.connect('solana');
  enterAndConfront(h,actor);h.tick(3700);
  const layoutV=visitor.welcome.fightLayout.v, row=visitor.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='calloway');
  assert.equal(row[7],'normal','same citizen recovered before check-in');
  const pose={t:'p',x:row[1],y:0,z:row[3]+1.2,r:0,md:'w',layoutV};
  const request={t:'civic-support',npc:'calloway',causeSeq:1,layoutV};
  const result=ws=>ws.received.filter(m=>m.t==='civic-support-result').at(-1);
  // Active actor and absent/stale/forged positions cannot resolve a cause.
  h.msg(actor,request);assert.equal(result(actor).seq,null);
  h.msg(visitor,request);assert.equal(result(visitor).seq,null);
  h.msg(visitor,{...pose,x:100},800);h.msg(visitor,request);assert.equal(result(visitor).seq,null);
  h.msg(visitor,pose,800);h.msg(other,pose);h.msg(sol,request);assert.equal(result(sol).seq,null);
  h.msg(visitor,request);h.msg(other,request);h.tick();
  assert.equal(result(visitor).seq,2);assert.equal(result(other).seq,null);
  const latest=ws=>ws.received.filter(m=>m.t==='civic').at(-1).civic;
  const a=latest(visitor),b=latest(other);assert.deepEqual(a,b);assert.equal(a.districts[0].strain,8);assert.equal(a.lastSeq,2);
  assert.equal(a.history.filter(e=>e.kind==='resident-support').length,1);assert.equal(a.history.at(-1).cause,'event:1');
  const resident=ws=>ws.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='calloway');
  assert.deepEqual(resident(visitor),resident(other));assert.deepEqual(resident(visitor).slice(7),['reassured',2]);
  assert.equal(resident(visitor)[5],0);assert.ok(!JSON.stringify(a).includes(visitor.welcome.name));
  h.msg(other,pose,1000);h.msg(other,request);assert.equal(result(other).seq,null);h.tick();assert.equal(latest(other).lastSeq,2);
  for(const ws of [visitor,other,sol])assert.ok(!ws.received.some(m=>m.t==='wanted'&&m.id===ws.welcome.id&&m.active));
  assert.ok(sol.received.every(m=>m.t!=='civic'));
  const held=resident(visitor);h.tick(7000);assert.equal(resident(visitor)[7],'normal');assert.equal(resident(visitor).length,8);assert.ok(Math.abs(resident(visitor)[1]-held[1])<1.1);
});

test('peaceful check-in requires latest truthful ground presence and confirmed civic capability',()=>{
  const h=cityHarness(true),actor=h.connect(),visitor=h.connect();enterAndConfront(h,actor);h.tick(3700);
  const layoutV=visitor.welcome.fightLayout.v,r=visitor.received.filter(m=>m.t==='s').at(-1).residents.find(r=>r[0]==='calloway');
  const pose={t:'p',x:r[1],y:0,z:r[3]+1.2,r:0,md:'w',layoutV},request={t:'civic-support',npc:'calloway',causeSeq:1,layoutV};
  const result=()=>visitor.received.filter(m=>m.t==='civic-support-result').at(-1).seq;
  h.msg(visitor,{...pose,layoutV:layoutV+1});h.msg(visitor,request);assert.equal(result(),null,'stale layout');
  h.msg(visitor,{...pose,md:'f'},800);h.msg(visitor,request);assert.equal(result(),null,'flight never qualifies');
  h.msg(visitor,{...pose,j:1},800);h.msg(visitor,request);assert.equal(result(),null,'raw jet thrust fails even for unsigned guest');
  h.msg(visitor,pose,800);h.msg(visitor,request,6501);assert.equal(result(),null,'stale ground pose rejected');
  h.msg(visitor,pose,800);h.msg(visitor,{...request,x:pose.x});assert.equal(result(),null,'action cannot supply coordinates');
  h.tick();assert.equal(visitor.received.filter(m=>m.t==='civic').at(-1).civic.lastSeq,1);
  const off=cityHarness(false),a=off.connect(),b=off.connect();enterAndConfront(off,a);off.tick(4000);
  off.msg(b,pose);off.msg(b,request);assert.equal(b.received.filter(m=>m.t==='civic-support-result').at(-1).seq,null);
  assert.ok(b.received.every(m=>m.t!=='civic'&&!Object.hasOwn(m,'civic')));
});

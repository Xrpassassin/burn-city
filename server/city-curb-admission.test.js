'use strict';
// Actual City.js router, real Wanted guard and curb lease authority. The wire
// sequence is the real failed desktop native session (job 160184016857).
const test=require('node:test'),assert=require('node:assert/strict');
const {makeResidents}=require('./city-residents');
const {EventEmitter}=require('node:events'),vm=require('node:vm'),fs=require('node:fs');
const wanted=require('./city-wanted'),{roomKey}=require('./city-room');
const {makeCurbClaimBudget,submitCurbClaim}=require('../client/js/city-curb-confirm.mjs');
function cityHarness(enabled,residents=true){
  let now=1000000;
  const env={CITY_CIVIC_SIM:enabled?'1':'0',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1',CITY_INFAMOUS_PULSE:'0',
    CITY_INFAMOUS_CURB:'1',CITY_SHARED_RESIDENT:residents?'1':'0',CITY_SHARED_RESIDENT_OFFICER:'1',CITY_SHARED_TRAFFIC:'0',AMM_NEARBY:'0'};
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

const origin={x:219.56316170667787,y:0,z:11.381918512397224};
const pose=(layoutV,r=3.03)=>({t:'p',x:219.6,y:0,z:11.4,r,b:0,bt:'skiff',k:0,md:'w',j:0,pm:'h',layoutV});
const lease=(ws,id)=>ws.received.filter(m=>m.t==='s').at(-1)?.cv?.find(r=>r[0]===id);
const claim={t:'cv',op:'claim-active',id:'curb-21'};
function replayPrefix(h,actor,transmit){
 const layoutV=actor.welcome.fightLayout.v;
 // Prior packet22578.952 -> 26317.927. This 3.739s gap forces the existing
 // server window to restart at t=0 regardless of earlier attachment timing.
 transmit(pose(layoutV,2.76),0);transmit(pose(layoutV,2.89),3739);
 transmit(pose(layoutV,2.98),352);transmit(pose(layoutV,2.98),14);
 transmit({t:'wanted',op:'street-start',origin,layoutV},0);
 transmit(pose(layoutV),434);
 return layoutV;
}
test('exact prior native wire replay drops seventh packet before real curb handler',()=>{
 const h=cityHarness(false),actor=h.connect(),observer=h.connect();assert.equal(actor.welcome.curbVehicles,true);
 const lv=replayPrefix(h,actor,(m,dt)=>h.msg(actor,m,dt));
 h.msg(actor,pose(lv),9);h.msg(actor,claim,1);
 assert.ok(actor.received.some(m=>m.t==='wanted'&&m.active&&m.why==='street-start'));
 assert.equal(actor.received.filter(m=>m.t==='cv').length,0,'seventh packet silently dropped by unchanged real ingress');
 h.tick();assert.ok(!lease(observer,claim.id)?.[1],'no conflicting or hidden seat claim');
 // Exact same eligible curb and active chase after window turnover: handler
 // accepts, disproving invalid geometry/lease or a racing observer.
 h.msg(actor,pose(lv),1100);h.msg(actor,claim,1);
 assert.ok(actor.received.some(m=>m.t==='cv'&&m.op==='granted'&&m.id===claim.id));h.tick();assert.equal(lease(observer,claim.id)[1],actor.welcome.id);
});
test('new single native intent admission replays same preceding traffic and submits exactly one real claim pair',()=>{
 const budget=makeCurbClaimBudget(),h=cityHarness(false),actor=h.connect(),observer=h.connect();let t=0;const wire=[];
 function send(m,dt){t+=dt;budget.note(t);wire.push(m);h.msg(actor,m,dt)}
 const lv=replayPrefix(h,actor,send),pending={op:'claim-active',car:{publicId:claim.id},submitted:null};
 const start=t;const attempt=(dt)=>submitCurbClaim(pending,(op,id)=>{
   const now=t+dt;if(!budget.allows(2,now))return false;send(pose(lv),dt);send({t:'cv',op,id},0);return true;
 },t+dt);
 assert.equal(attempt(9),false,'same native request queues before even its urgent pose');assert.equal(t,start);assert.equal(wire.filter(m=>m.t==='cv').length,0);
 assert.equal(budget.allows(3,t+9),false,'defer only ordinary unnecessary heartbeat while queued');
 assert.equal(attempt(301),true,'fresh pair admitted after local window clears');assert.equal(attempt(0),false,'no resubmit');
 assert.equal(wire.filter(m=>m.t==='cv').length,1);assert.deepEqual(wire.at(-2),pose(lv));assert.deepEqual(wire.at(-1),claim);
 assert.ok(actor.received.some(m=>m.t==='cv'&&m.op==='granted'&&m.id===claim.id));h.tick();assert.equal(lease(observer,claim.id)[1],actor.welcome.id);
 assert.equal(actor.received.filter(m=>m.t==='wanted'&&m.why==='theft').length,0,'active pursuit is not restarted');
 assert.ok(!observer.received.some(m=>m.t==='wanted'&&m.id===observer.welcome.id&&m.active),'passive observer safe');
 h.msg(actor,{t:'cv',op:'release',id:claim.id},1000);h.tick();assert.equal(lease(observer,claim.id)?.[1]||0,0,'normal release stays server-owned');
});

for(const residents of [true,false])test(`real City welcome carries current occupied handoff or vacant lease atomically for late join and reconnect (residents ${residents?'on':'off'})`,()=>{
 const h=cityHarness(false,residents),actor=h.connect(),observer=h.connect();
 assert.equal(!!observer.welcome.residents,residents,'exercise the intended presence policy');
 assert.deepEqual(actor.welcome.cv,[]);assert.deepEqual(observer.welcome.cv,[]);
 const lv=actor.welcome.fightLayout.v;
 h.msg(actor,pose(lv));
 h.msg(actor,{t:'wanted',op:'street-start',origin,layoutV:lv});
 h.msg(actor,claim,1);h.tick();
 const grant=actor.received.find(m=>m.t==='cv'&&m.op==='granted');
 assert.ok(grant);assert.ok([-1,1].includes(grant.handoffDirection));
 const r=lease(observer,claim.id);assert.ok(r?.[6]);assert.equal(r[6][1],0);assert.equal(r[6][2],grant.handoffDirection);
 h.tick(800);const early=h.connect(),e=early.welcome.cv.find(r=>r[0]===claim.id);
 // Pose snapshots are dirty-only; with residents off, the prior observer can
 // still hold the grant-time snapshot. Joining marks the room dirty, so flush
 // at the exact welcome clock before comparing all lease and handoff fields.
 h.tick();assert.deepEqual(e,lease(observer,claim.id));assert.equal(e[6][1],800);
 h.tick(1200);const late=h.connect(),l=late.welcome.cv.find(r=>r[0]===claim.id);
 assert.equal(l[1],actor.welcome.id);assert.equal(l[5],1);assert.ok(l[6][1]>=2000);
 assert.deepEqual(l[6].slice(2),r[6].slice(2),'late join retains original bay and direction');
 h.tick(2001);observer.close();const rejoin=h.connect(),q=rejoin.welcome.cv.find(r=>r[0]===claim.id);
 assert.equal(q[1],actor.welcome.id);assert.equal(q[5],1);assert.equal(q.length,6,'expired cinematic cannot restore occupied NPC');
 assert.notEqual(rejoin.welcome.id,observer.welcome.id,'fresh socket id');
 h.msg(actor,{t:'cv',op:'release',id:claim.id},1);h.tick();
 const vacant=h.connect().welcome.cv.find(r=>r[0]===claim.id);
 assert.equal(vacant[1],0);assert.equal(vacant[5],1);assert.equal(vacant.length,6);
 h.tick(45001);assert.deepEqual(h.connect().welcome.cv,[],'reset only restores authored occupied bay');
 const sol=h.connect('solana');assert.equal(sol.welcome.curbVehicles,undefined);assert.equal(sol.welcome.cv,undefined);
});

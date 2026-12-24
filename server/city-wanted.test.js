const test=require('node:test');
const assert=require('node:assert/strict');
const {makeWanted,infamousEnabled}=require('./city-wanted');
const {COURT,COVER,inContestStreet,moveContest,clearContestLine}=require('../client/js/city-wanted-rules.mjs');
const players=[
  {id:1,x:4,y:0,z:54,md:'w',seen:true,posAt:1000},
  {id:2,x:5,y:0,z:54,md:'w',seen:true,posAt:1000},
  {id:3,x:5,y:0,z:54,md:'w',seen:true,posAt:1000},
];
function setup() {
  const [a,b,c]=players.map(p=>({...p}));
  const events=[];
  const system=makeWanted(new Map([[1,a],[2,b],[3,c]]),x=>events.push(x),()=>{});
  return {a,b,c,system,events};
}
test('Cannot opt in by a client toggle, theft claim, wrong NPC, far-away or nonwalking presence',()=>{
  const {a,b,c,system}=setup();
  system.handle(a,{op:'toggle'},1000);
  system.handle(a,{op:'theft'},1600);
  system.handle(a,{op:'challenge',npc:'banker'},2200);
  a.x=72;system.handle(a,{op:'challenge',npc:'plaza-patrol'},2800);
  b.md='f';system.handle(b,{op:'challenge',npc:'plaza-patrol'},2500);
  system.handle(c,{op:'challenge',npc:'plaza-patrol'},9000); // no fresh observation
  assert.deepEqual(system.roster(),[]);
});
test('Same-room participants both must challenge; shield soaks pulse and strike; passive cannot attack or be hit',()=>{
  const {a,b,c,system,events}=setup();
  const challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);
  assert.deepEqual(system.roster()[0].slice(0,3),[1,100,50]);
  assert.equal(events[0].why,'challenge');
  system.handle(a,{op:'strike',target:c.id},3000);
  system.handle(c,{op:'strike',target:a.id},3000);
  assert.equal(events.length,1);
  system.handle(b,challenge,3100);
  system.handle(a,{op:'strike',target:b.id},4400);assert.deepEqual(system.roster()[1].slice(0,3),[2,100,32]);
  system.handle(a,{op:'strike',target:b.id},5100);assert.equal(events.length,4);
  for(const p of [a,b])system.input(p,[0,0],7601);
  system.tick(7601);assert.deepEqual(system.roster()[0].slice(0,3),[1,100,36]);
  system.handle(b,{op:'leave'},7650);
  system.handle(a,{op:'strike',target:b.id},8100);assert.equal(events.at(-1).why,'leave');
  system.disconnect(a.id);assert.deepEqual(system.roster(),[]);
});
test('Trusted theft hook starts once; disconnect/expiry clears bounded in-memory state',()=>{
  const {a,b,system,events}=setup();
  system.carStolen({...a},1300);
  assert.deepEqual(system.roster(),[]);
  system.carStolen(a,1300);system.carStolen(a,1500);
  assert.equal(events.length,1);assert.equal(events[0].why,'theft');
  system.tick(61300);assert.deepEqual(system.roster(),[]);
  b.posAt=62000;system.carStolen(b,62000);
  system.disconnect(b.id);
  assert.deepEqual(system.roster(),[]);
});

test('Heat is server-derived, caps at three, speeds up only the participant patrol, and clears on leaving',()=>{
  const {a,b,c,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol',heat:3};
  system.handle(a,challenge,1100);system.handle(b,challenge,1100);
  const heat=p=>system.roster().find(r=>r[0]===p.id)?.[4];
  const action=(time,target=b,op='strike')=>{
    a.posAt=b.posAt=c.posAt=time;
    [a,b,c].forEach(p=>system.input(p,[0,0],time));
    system.handle(a,{op,target:target.id,heat:3},time);
  };
  assert.equal(heat(a),1);
  action(2000,b,'heat');action(2600,c);
  assert.equal(heat(a),1);assert.equal(heat(c),undefined);
  action(3200);
  assert.equal(heat(a),2);assert.equal(heat(b),1);
  action(3800); // strike cooldown
  assert.equal(heat(a),2);
  action(4800);action(6400);action(8000);
  assert.equal(heat(a),3);
  assert.deepEqual(events.filter(e=>e.why==='heat').map(e=>e.heat),[2,3]);
  system.tick(8000);
  assert.ok(events.some(e=>e.why==='pulse'&&e.id===a.id));
  let pulses=events.filter(e=>e.why==='pulse'&&e.id===a.id).length;
  for(const p of [a,b,c]){p.posAt=11500;system.input(p,[0,0],11500);}
  system.tick(11500);
  assert.equal(events.filter(e=>e.why==='pulse'&&e.id===a.id).length,pulses+1);
  assert.equal(events.filter(e=>e.why==='pulse'&&e.id===b.id).length,1);
  system.handle(a,{op:'leave'},11501);
  assert.equal(heat(a),undefined);assert.equal(events.at(-1).heat,0);
  system.handle(a,challenge,11502);assert.equal(heat(a),1);
});
test('Only validated direction is integrated, time is server-owned, and activation and stand down keep the current street coordinate',()=>{
  const {a,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);
  assert.deepEqual(system.position(a),{x:4,y:0,z:54});
  system.input(a,[101,0],1150);system.tick(1300);
  assert.deepEqual(system.position(a),{x:4,y:0,z:54});
  for(let t=1301;t<1400;t++)system.input(a,[100,0],t);
  system.tick(1400);
  assert.ok(Math.abs(system.position(a).x-4.46)<1e-8);
  system.tick(2400);
  assert.ok(Math.abs(system.position(a).x-4.46)<1e-8,'stale intent stops moving');
  system.handle(a,{op:'leave'},2500);
  assert.equal(system.position(a),undefined);
  assert.deepEqual(events.at(-1).pos,{x:4.46,y:0,z:54});
});
test('Fixed geometry blocks edge movement, physical cover and a nearby strike through a wall',()=>{
  const q=COVER[0];
  const south={x:q.x,y:COURT.y,z:q.z+1.9},north={x:q.x,y:COURT.y,z:q.z-1.9};
  assert.equal(clearContestLine(south,north),false);
  assert.equal(clearContestLine({...south,x:5},{...north,x:5}),true);
  let p=south;
  for(let i=0;i<50;i++)p=moveContest(p,0,-1,.34);
  assert.ok(p.z>=q.z+q.hz+.34,'cannot cross the cover');
  for(let i=0;i<50;i++)p=moveContest(p,1,0,.34);
  assert.ok(p.x<=COURT.x+COURT.hx-.34,'cannot walk off the edge');
  assert.equal(p.y,COURT.y);
  const {a,b,events,system}=setup(),challenge={op:'challenge',npc:'plaza-patrol'};
  Object.assign(a,south);Object.assign(b,north);
  system.handle(a,challenge,1100);system.handle(b,challenge,1100);
  const now=2700,p1=system.position(a),p2=system.position(b);
  assert.ok(Math.hypot(p1.x-p2.x,p1.z-p2.z)<5);
  assert.equal(clearContestLine(p1,p2),false);
  system.handle(a,{op:'strike',target:b.id},now);
  assert.equal(events.some(e=>e.why==='strike'),false);
});
test('Independent rival strikes share a victim grace window and never affect passive spectators',()=>{
  const {a,b,c,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);system.handle(b,challenge,1100);system.handle(c,challenge,1100);
  const n=2700;
  assert.ok(Math.hypot(system.position(c).x-system.position(b).x,system.position(c).z-system.position(b).z)<5);
  assert.ok(clearContestLine(system.position(c),system.position(b)));
  system.handle(a,{op:'strike',target:b.id},n);
  system.handle(c,{op:'strike',target:b.id},n+10);
  assert.equal(events.filter(e=>e.id===b.id&&e.why==='strike').length,1);
  system.handle(b,{op:'leave'},n+20);
  system.handle(a,{op:'strike',target:b.id},n+2000);
  assert.equal(events.filter(e=>e.id===b.id&&e.why==='strike').length,1);
});

test('Only production BURN City defaults on; switch off always succeeds, Solana/Sui never opt in',()=>{
  const prod={FLY_APP_NAME:'burn-city-game'};
  assert.equal(infamousEnabled('xrpl',prod),true);
  assert.equal(infamousEnabled('xrpl',{...prod,CITY_INFAMOUS:'0'}),false);
  assert.equal(infamousEnabled('xrpl',{...prod,DRY_RUN:'true'}),false);
  assert.equal(infamousEnabled('xrpl',{FLY_APP_NAME:'burn-city-staging'}),false);
  assert.equal(infamousEnabled('xrpl',{CITY_INFAMOUS:'1'}),true);
  for (const id of ['solana','sui','ethereum','base'])assert.equal(infamousEnabled(id,{...prod,CITY_INFAMOUS:'1'}),false);
});
test('Combat is capped at eight seats even in a full presence room; leaving or disconnect frees capacity',()=>{
  const players=Array.from({length:60},(_,id)=>({id,x:4,y:0,z:54,md:'w',seen:true,posAt:1000}));
  const system=makeWanted(new Map(players.map(p=>[p.id,p])),()=>{},()=>{});
  const action={op:'challenge',npc:'plaza-patrol'};
  for(const p of players)system.handle(p,action,1100);
  assert.equal(system.roster().length,8);
  assert.ok(system.roster().every(row=>row[5].x===4&&row[5].z===54),'never spreads players onto new seats');
  system.disconnect(0);
  system.handle(players[59],action,1700);
  assert.equal(system.roster().length,8);
  assert.ok(system.position(players[59]));
  assert.equal(system.position(players[58]),undefined);
});

test('Alternate entries require a nearby designated sedan or a fresh NPC warning and deliberate escalation',()=>{
  const a={...players[0]}, b={...players[1]}, events=[], replies=[];
  const s=makeWanted(new Map([[a.id,a],[b.id,b]]),m=>events.push(m),()=>{},{
    knownNpc:id=>['nia','maya'].includes(id),reply:(c,m)=>replies.push([c.id,m.kind,m.npc])
  });
  const act=(c,op,fields,now)=>{c.posAt=now;s.handle(c,{op,...fields},now)};
  act(a,'take-parked-car',{car:'plaza-parked-sedan'},1100);
  a.x=11;a.z=58.2;
  act(a,'take-parked-car',{car:'some-player-car'},1700);
  act(a,'theft',{car:'plaza-parked-sedan'},2300);
  assert.equal(events.length,0);
  act(a,'take-parked-car',{car:'plaza-parked-sedan'},2900);
  assert.equal(events[0].why,'theft');
  act(a,'leave',{},3000);
  assert.deepEqual(events.at(-1).pos,{x:11,y:0,z:58.2});
  act(a,'cross-npc',{npc:'nia'},3500);
  act(a,'warn-npc',{npc:'nobody'},4100);
  act(a,'warn-npc',{npc:'nia'},4700);
  assert.deepEqual(replies.at(-1),[a.id,'warning','nia']);
  act(b,'cross-npc',{npc:'nia'},4800);
  act(a,'cross-npc',{npc:'maya'},5300);
  act(a,'warn-npc',{npc:'nia'},5900);
  act(a,'cross-npc',{npc:'nia'},21500);
  act(a,'warn-npc',{npc:'maya'},22100);
  a.x=30;
  act(a,'cross-npc',{npc:'maya'},22700);
  assert.equal(s.roster().length,0);
  act(a,'warn-npc',{npc:'maya'},23300);
  assert.equal(s.roster().length,0);
  act(a,'cross-npc',{npc:'maya'},23900);
  assert.deepEqual(replies.at(-1),[a.id,'outside','maya']);
  assert.equal(s.roster().length,0);
  a.x=10;
  act(a,'warn-npc',{npc:'maya'},24500);
  act(a,'cross-npc',{npc:'maya'},25100);
  assert.equal(events.at(-1).why,'provocation');
  assert.deepEqual(events.at(-1).pos,{x:10,y:0,z:58.2});
  assert.deepEqual(s.roster().map(row=>row[0]),[a.id]);
});

test('Only the street footprint is eligible; roofs, parked geometry and outside locations fail closed',()=>{
  for(const p of [{x:4,y:.3,z:54},{x:17,y:0,z:54},{x:11,y:0,z:56}]){
    const {a,system}=setup();
    Object.assign(a,p);
    assert.equal(inContestStreet(a),false);
    system.handle(a,{op:'challenge',npc:'plaza-patrol'},1100);
    assert.equal(system.position(a),undefined);
  }
});

test('Exact local trigger point only replaces rounded presence within the same safe court',()=>{
  const {a,system}=setup(), action={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,{...action,origin:{x:7,y:0,z:54}},1100);
  assert.equal(system.position(a),undefined);
  const origin={x:4.044,y:0,z:54.015};
  system.handle(a,{...action,origin},1700);
  assert.deepEqual(system.position(a),origin);
});

test('citywide stays active beyond Plaza, validates presence and keeps unverified areas out of PvP',()=>{
  const [a,b,c]=players.map(p=>({...p}));
  const events=[], replies=[];
  const wanted=makeWanted(new Map([[1,a],[2,b],[3,c]]),e=>events.push(e),()=>{},{
    citywide:true, reply:(p,e)=>replies.push([p.id,e]), knownNpc:n=>n==='citizen',
  });
  const pose=(p,x,z,t,extra={})=>wanted.roam(p,{md:'w',x,y:0,z,...extra},t);
  wanted.handle(a,{op:'challenge',npc:'plaza-patrol',origin:{x:4.04,y:0,z:54}},1000);
  assert.deepEqual(wanted.position(a),{x:4.04,y:0,z:54});
  assert.equal(wanted.input(a,[100,0],1010),false);
  assert.equal(pose(a,300,54,1250),false);
  assert.deepEqual(replies.at(-1)[1].pos,{x:4.04,y:0,z:54});
  assert.equal(pose(a,7,54,1300,{sh:[1]}),false);
  const {cityBlocked,mapped,layout}=require('./city-blockers');
  const step={x:6,y:0,z:54};
  const clear=mapped(step)&&!cityBlocked({x:4.04,y:0,z:54},step);
  assert.equal(pose(a,step.x,step.z,1600),clear);
  wanted.tick(8000);
  assert.equal(wanted.roster()[0][2],50,'a stale layout does not take a patrol pulse');
  Object.assign(c,{x:5,y:0,z:54,posAt:9000});
  wanted.handle(a,{op:'strike',target:c.id,layoutV:layout().v},9000);
  assert.equal(events.some(e=>e.id===c.id&&e.why==='strike'),false,'passive players stay immune');
  const hold=wanted.position(a);
  wanted.handle(a,{op:'leave'},9100);
  assert.equal(wanted.position(a),undefined);
  assert.equal(events.at(-1).why,'leave');
  assert.deepEqual(events.at(-1).pos,hold);
  assert.equal(a.x,hold.x);
});

test('citywide only authoritative trusted theft opens at a distant parked location',()=>{
  const [a,b]=players.map(p=>({...p}));
  a.x=350;b.x=351;
  const drivers=new Set(),events=[];
  const wanted=makeWanted(new Map([[1,a],[2,b]]),e=>events.push(e),()=>{},{citywide:true,canDrive:c=>drivers.has(c.id)});
  wanted.handle(a,{op:'take-parked-car',car:'untrusted'},1100);
  assert.equal(wanted.position(a),undefined);
  assert.equal(wanted.carStolen({...a},1200),false);
  assert.equal(wanted.carStolen(a,1300),true);
  assert.equal(wanted.carStolen(a,1301),true);
  assert.equal(events.length,1);
  assert.equal(wanted.roam(a,{md:'w',x:361,y:0,z:54},1550),false);
  drivers.add(a.id);
  assert.equal(wanted.roam(a,{md:'w',x:361,y:0,z:54},1600),true);
  assert.equal(wanted.roam(a,{md:'w',x:500,y:0,z:54},1610),false);
});

test('street start is intentional, in-place in outer districts, and citywide-gated',()=>{
  const [a,b,c]=players.map(p=>({...p}));
  const origin={x:192.03,y:.02,z:13.98};
  Object.assign(a,{x:192,y:0,z:14});
  const clients=new Map([[1,a],[2,b],[3,c]]);
  const legacy=makeWanted(clients,()=>{},()=>{});
  legacy.handle(a,{op:'street-start',origin},1100);
  assert.equal(legacy.position(a),undefined);
  const system=makeWanted(clients,()=>{},()=>{},{citywide:true});
  a.md='f';
  system.handle(a,{op:'street-start',origin},1700);
  assert.equal(system.position(a),undefined);
  a.md='w';
  system.handle(a,{op:'street-start',origin:{...origin,x:400}},2300);
  assert.equal(system.position(a),undefined);
  system.handle(a,{op:'street-start',origin},8500);
  assert.equal(system.position(a),undefined);
  a.posAt=9000;
  system.handle(a,{op:'street-start',origin,target:b.id},9200);
  assert.deepEqual(system.position(a),origin);
  assert.equal(system.position(b),undefined);
  system.handle(a,{op:'leave'},9400);
  assert.equal(system.position(a),undefined);
  assert.deepEqual([a.x,a.y,a.z],[origin.x,origin.y,origin.z]);
});

test('shared resident action needs active citywide player, a fresh accepted layout pose, and server reaction; passive players unaffected',()=>{
  const {layout}=require('./city-blockers'), layoutV=layout().v;
  const a={id:1,x:-7.5,y:0,z:55.2,md:'w',seen:true,posAt:1000};
  const b={id:2,x:-7.5,y:0,z:55.2,md:'w',seen:true,posAt:1000};
  const events=[],calls=[];let driving=false,accept=false;
  const system=makeWanted(new Map([[1,a],[2,b]]),e=>events.push(e),()=>{}, {citywide:true,canDrive:()=>driving,confrontResident:(id,pos,now)=>{calls.push([id,{...pos},now]);return accept;}});
  const action={op:'resident-confront',npc:'calloway',layoutV,origin:{x:100,y:10,z:100}};
  const pose={x:a.x,y:a.y,z:a.z,md:'w',layoutV};
  system.handle(b,action,1100);assert.equal(calls.length,0);
  system.handle(a,{op:'street-start',layoutV},1100);assert.equal(system.roster()[0][4],1);
  system.handle(a,action,1700);assert.equal(calls.length,0,'activation alone is not accepted roaming pose');
  assert.equal(system.roam(a,{...pose,layoutV:layoutV+1},1800),true);
  system.handle(a,action,2300);assert.equal(calls.length,0,'packet cannot overwrite accepted pose layout');
  assert.equal(system.roam(a,pose,2400),true);
  driving=true;system.handle(a,action,2900);assert.equal(calls.length,0);
  assert.equal(system.roam(a,pose,3000),true);driving=false;
  system.handle(a,action,3500);assert.equal(calls.length,0,'a released driving pose cannot confront before a fresh foot pose');
  assert.equal(system.roam(a,pose,3600),true);
  system.handle(a,action,4100);assert.equal(calls.length,1);assert.equal(system.roster()[0][4],1);
  accept=true;assert.equal(system.roam(a,pose,4200),true);
  system.handle(a,action,4700);assert.deepEqual(calls.at(-1),['calloway',{x:-7.5,y:0,z:55.2},4700]);
  assert.equal(events.at(-1).why,'resident-confront');assert.equal(system.roster()[0][4],2);
  assert.equal(system.roster().length,1);assert.equal(system.position(b),undefined);
  assert.deepEqual(system.position(a),{x:-7.5,y:0,z:55.2});
  system.handle(a,action,11000);assert.equal(calls.length,2,'stale accepted pose rejects');
});

test('shared-only existing snapshot readiness waits for accepted fresh foot pose and unchanged action cooldown',()=>{
  const {layout}=require('./city-blockers'),layoutV=layout().v;
  const a={id:1,x:-7.5,y:0,z:55.2,md:'w',seen:true,posAt:1000};
  const clients=new Map([[1,a]]);let driving=false,preview=true;
  const events=[],calls=[];
  const system=makeWanted(clients,e=>events.push(e),()=>{},{citywide:true,canDrive:()=>driving,residentPreview:()=>preview,confrontResident:(id,pos,now)=>{calls.push(now);return true;}});
  const pose={x:a.x,y:a.y,z:a.z,md:'w',layoutV},action={op:'resident-confront',npc:'calloway',layoutV};
  const ready=now=>system.roster(now)[0]?.[6];
  system.handle(a,{op:'street-start',layoutV},1100);
  assert.equal(ready(1100),null,'entry does not certify a subsequent active pose');
  assert.equal(ready(1800),null,'elapsed cooldown alone is insufficient');
  assert.equal(system.roam(a,pose,2000),true);
  assert.equal(ready(2000),layoutV,'valid active foot position confirms readiness without extra message');
  system.handle(a,action,2100);assert.equal(calls.length,1);
  assert.equal(ready(2100),null,'same action cooldown remains enforced');
  system.handle(a,action,2200);assert.equal(calls.length,1,'early action still ignored');
  assert.equal(ready(2600),layoutV);
  assert.equal(system.roam(a,{...pose,layoutV:layoutV+1},2700),true);assert.equal(ready(2700),null,'stale accepted layout invalidates readiness');
  assert.equal(system.roam(a,pose,2800),true);assert.equal(ready(2800),layoutV);
  driving=true;system.invalidateResidentPose(a);assert.equal(ready(2900),null,'claim invalidates foot authority before any drive heartbeat');
  driving=false;assert.equal(ready(3000),null,'release cannot revive the pre-claim foot pose');
  assert.equal(system.roam(a,pose,3100),true);assert.equal(ready(3100),layoutV);
  assert.equal(ready(9600),null,'stale foot heartbeat expires');
  preview=false;assert.equal(system.roster(3200)[0].length,6,'flag-off preserves the exact roster wire shape');
  preview=true;system.handle(a,{op:'leave'},3300);assert.deepEqual(system.roster(3300),[]);
});

test('courier flag-down requires explicit active fresh foot authority; two participants race one bounded exchange',()=>{
 const {layout}=require('./city-blockers'),layoutV=layout().v;
 const {makeSharedTraffic}=require('./city-shared-traffic');
 const car=makeSharedTraffic(()=>{}, {interaction:true,now:1000});
 const players=[1,2,3].map(id=>({id,x:38.75,y:0,z:0,md:'w',seen:true,posAt:1000}));
 const [a,b,c]=players,events=[],replies=[];let driving=false;
 const system=makeWanted(new Map(players.map(p=>[p.id,p])),e=>events.push(e),()=>{}, {citywide:true,canDrive:p=>p===a&&driving,residentPreview:()=>true,contactCourier:(id,pos,at)=>car.contact(id,pos,at),reply:(p,m)=>replies.push([p.id,m.kind])});
 const action={op:'courier-stop',car:'xrp-courier-1',layoutV},pose={x:a.x,y:0,z:0,md:'w',layoutV};
 system.handle(c,action,1100);assert.equal(car.snapshot()[0][5],'rolling');
 for(const p of [a,b])system.handle(p,{op:'street-start',layoutV},1100);
 system.handle(a,action,1600);assert.equal(car.snapshot()[0][5],'rolling','entry alone cannot contact');
 for(const p of [a,b])assert.equal(system.roam(p,pose,1650),true);
 driving=true;system.handle(a,action,2100);assert.equal(car.snapshot()[0][5],'rolling');driving=false;
 system.invalidateResidentPose(a);assert.equal(system.roam(a,pose,2150),true);assert.equal(system.roam(b,pose,2150),true);
 system.handle(a,action,2600);system.handle(b,action,2600);
 // The sedan has moved 8m from the initial pose by now; both requests fail
 // unless actual accepted players are near its current position.
 assert.ok(replies.every(r=>r[1]==='courier-unavailable'));assert.equal(car.snapshot()[0][5],'rolling');
 assert.equal(system.roster(2600).length,2);assert.equal(system.position(c),undefined);
 const raceCar=makeSharedTraffic(()=>{}, {interaction:true,now:5000});
 const raceEvents=[],raceReplies=[];
 const racers=[{...a,posAt:5000},{...b,posAt:5000},{...c,posAt:5000}];
 const race=makeWanted(new Map(racers.map(p=>[p.id,p])),e=>raceEvents.push(e),()=>{}, {citywide:true,residentPreview:()=>true,contactCourier:(id,pos,at)=>raceCar.contact(id,pos,at),reply:(p,m)=>raceReplies.push([p.id,m.kind])});
 for(const p of racers.slice(0,2)){race.handle(p,{op:'street-start',layoutV},5000);assert.equal(race.roam(p,pose,5500),true);}
 const snapshot=race.roster(5500).map(r=>r.slice(0,6));race.handle(racers[0],action,5600);race.handle(racers[1],action,5600);race.handle(racers[2],action,5600);
 assert.equal(raceEvents.filter(e=>e.why==='courier-stop').length,1);assert.deepEqual(raceReplies,[[2,'courier-busy']]);
 assert.equal(raceCar.snapshot()[0][5],'braking');assert.deepEqual(race.roster(5600).map(r=>r.slice(0,6)),snapshot);
 assert.equal(race.position(racers[2]),undefined);
 race.disconnect(1);raceCar.tick(6500);assert.equal(raceCar.snapshot()[0][5],'stopped');
});

test('one-action active-only curb claim cannot reactivate a released or expired pursuit',()=>{
  const {a,b,system,events}=setup();
  assert.equal(system.carStolen(a,1100,true),false);
  assert.deepEqual(system.roster(),[]);
  system.handle(a,{op:'challenge',npc:'plaza-patrol'},1200);
  const before=system.roster();
  assert.equal(system.carStolen({...a},1300,true),false,'the same session/client is required');
  assert.equal(system.carStolen(b,1300,true),false,'passive bystander remains outside the contest');
  assert.equal(system.carStolen(a,1300,true),true);
  assert.deepEqual(system.roster(),before,'single action never resets the existing pursuit');
  assert.equal(system.carStolen(a,61200,true),false,'expired state cannot claim even before room tick');
  system.handle(a,{op:'leave'},1500);
  a.posAt=1600;
  assert.equal(system.carStolen(a,1600,true),false);
  assert.equal(system.position(a),undefined);
  assert.equal(events.filter(e=>e.active).length,1);
  assert.equal(system.carStolen(a,1700),true,'explicit confirmed theft still opts in');
});

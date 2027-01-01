// Actual isolated city WebSocket server, public lease authority and shared
// traffic. Test guest input follows existing pose/lease protocol, not mocked clocks.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficRow} from '../client/js/city-shared-traffic-core.mjs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
const [origin,mode]=process.argv.slice(2);assert.ok(origin&&['base','continuity','no-wanted','off'].includes(mode));
const enabled=mode!=='off',wanted=mode==='base'||mode==='continuity',clients=[];
const captureIPC=mode==='base'&&process.connected;let requestedCapture=null;
if(captureIPC)process.on('message',m=>{if(m?.op==='captured-held'&&Number.isInteger(m.revision))requestedCapture=m.revision;});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,why,ms=12000){const limit=Date.now()+ms;while(Date.now()<limit){const v=fn();if(v)return v;await sleep(25);}assert.fail(why);}
const send=(c,m)=>c.ws.send(JSON.stringify(m));
function open(key='xrpl'){
 const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+key),c={ws,w:null,s:null,rows:new Map(),rowTimes:new Map(),events:[],closed:null};clients.push(c);
 ws.on('close',()=>{c.closed=Date.now();});
 ws.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='w')c.w=m;if(m.t==='s')c.s=m;
  if(m.t==='w'||m.t==='s'){
   assert.equal(m.room,key);assert.equal(Object.hasOwn(m,'movingTraffic'),enabled&&key==='xrpl');assert.equal(Object.hasOwn(m,'movingTrafficAt'),enabled&&key==='xrpl');
   if(enabled&&key==='xrpl'){const r=sharedTrafficRow(m.movingTraffic);assert.ok(r);assert.equal(r[6],SHARED_COURIER_DRIVER.id);assert.ok(['rolling-passive','holding-passive'].includes(r[5]));assert.ok(!m.cv?.some(v=>v[0]===r[0]));const rowAt=m.movingTrafficAt,prior=c.rowTimes.get(r[4]),latest=[...c.rowTimes.values()].at(-1);
   assert.ok(Number.isSafeInteger(rowAt)&&rowAt>0);if(prior!==undefined)assert.equal(rowAt,prior);else if(latest!==undefined)assert.ok(rowAt>=latest);
   c.rowTimes.set(r[4],rowAt);c.rows.set(r[4],r);}
  }
  if(['cv','wanted','wanted-dialog','wanted-correct'].includes(m.t)){c.events.push(m);if(captureIPC&&c===clients[0]&&(m.t==='wanted'&&m.id===c.w?.id||m.t==='cv'))console.log('raw owner receipt',JSON.stringify({at:Date.now(),t:m.t,op:m.op,active:m.active,why:m.why,health:m.health,shield:m.shield,pose:m.pose}));}
 });return c;
}
const ground=(c,x=0,z=44)=>({t:'p',x,y:0,z,r:0,md:'w',layoutV:c.w?.fightLayout?.v});
const lease=(c,id)=>c.s?.cv?.find(r=>r[0]===id);
try{
 const a=open(),b=open(),sol=open('solana'),sui=open('sui');
 await wait(()=>clients.every(c=>c.w),'all room welcomes');assert.equal(a.w.wantedCitywide===true,wanted);assert.equal(b.w.wantedCitywide===true,wanted);
 for(const c of clients)send(c,ground(c));
 await wait(()=>clients.every(c=>c.s?.p?.some(r=>r[0]===c.w.id)),'ordinary ground presence');
 if(!wanted)for(const c of [a,b]){assert.equal(Object.hasOwn(c.w,'wantedPreview'),false);assert.equal(Object.hasOwn(c.s,'wanted'),false);assert.equal(c.events.some(e=>e.t==='wanted'),false,'ordinary shared traffic never activates Wanted');}
 if(enabled){await wait(()=>[...a.rows.keys()].filter(k=>b.rows.has(k)).length>=3,'shared rolling revisions');for(const [k,r] of a.rows)if(b.rows.has(k)){assert.deepEqual(b.rows.get(k),r);assert.equal(a.rowTimes.get(k),b.rowTimes.get(k));}}
 if(wanted){
  // Unknown moving, garage, local, and private identities cannot create a lease
  // or activate passive observers. Actual public curb identity remains exclusive.
  for(const id of [SHARED_TRAFFIC.id,'traffic-0','loaner-0','owned-0']){send(b,{t:'cv',op:'claim',id});await sleep(400);await wait(()=>b.events.some(e=>e.t==='cv'&&e.id===id&&e.op==='denied'),'unknown lease denied');}
  const bay=CITY_CURB_FLEET[0],p=ground(a,bay.x+2.15*Math.cos(bay.yaw),bay.z-2.15*Math.sin(bay.yaw));
  if(captureIPC){
   // Admit the real driver just ahead of the approaching courier, not at a
   // random lap phase. At 5m/s, 45–60m provides time for the normal claim/
   // handoff and two accepted driving steps before the car reaches the ring.
   const approaching=await wait(()=>{const r=b.s?.movingTraffic?.[0];if(r?.[5]!=='rolling-passive')return null;const remaining=((1.48-Math.atan2(r[2],r[1])+2*Math.PI)%(2*Math.PI))*SHARED_TRAFFIC.radius;return remaining>=45&&remaining<=60?{r,remaining}:null;},'actual courier approaching occupied bay',50000);
   console.log('Actual approach-phase raw admission',JSON.stringify(approaching));
  }
  send(a,p);await sleep(400);send(a,{t:'wanted',op:'street-start',origin:{x:p.x,y:p.y,z:p.z},layoutV:p.layoutV});
  await wait(()=>a.events.some(e=>e.t==='wanted'&&e.active&&e.id===a.w.id),'actual active street overlay');
  send(a,p);await sleep(400);send(a,{t:'cv',op:'claim-active',id:bay.id});
  await wait(()=>a.events.some(e=>e.t==='cv'&&e.op==='granted'&&e.id===bay.id),'authored curb grant');
  await wait(()=>lease(b,bay.id)?.[1]===a.w.id,'passive peer same exclusive seat');
  // Keep the initial seat still for its existing transition. Move the known
  // lease to the checked ring near the canonical route; wait for courier yield.
  await sleep(1400);
  const drive=(x,z,yaw)=>send(a,{...p,x,z,cv:[x,z,yaw]});
  drive(bay.x,42,bay.yaw);await sleep(500);
  await wait(()=>Math.abs(lease(b,bay.id)?.[3]-42)<.05,'first accepted lease motion');
  drive(bay.x,SHARED_TRAFFIC.radius,bay.yaw);await sleep(500);
  // Courier might be passing the target right now. Existing correction keeps
  // lease at the prior clear position; retry once it is clear, without a new claim.
  for(let i=0;i<12&&Math.abs(lease(b,bay.id)?.[3]-SHARED_TRAFFIC.radius)>.05;i++){drive(bay.x,SHARED_TRAFFIC.radius,bay.yaw);await sleep(500);}
  await wait(()=>Math.abs(lease(b,bay.id)?.[3]-SHARED_TRAFFIC.radius)<.05,'known lease settles on existing route');
  // Ordinary seated pose heartbeats keep the existing lease while the real
  // courier approaches. No synthetic occupancy or accelerated clock.
  let held;const due=Date.now()+50000;
  while(Date.now()<due){
    const r=b.s?.movingTraffic?.[0];if(r?.[5]==='holding-passive'&&a.rows.has(r[4])){held=r;break;}
    drive(bay.x,SHARED_TRAFFIC.radius,bay.yaw);await sleep(500);
  }
  assert.ok(held,'actual shared actor holds before known occupied lease');assert.deepEqual(a.rows.get(held[4]),held);
  const before=lease(b,bay.id).slice(0,6),eventCount=a.events.length;
  drive(held[1],held[2],bay.yaw);
  await wait(()=>a.events.slice(eventCount).some(e=>e.t==='cv'&&e.op==='correct'&&e.id===bay.id),'actual server rejects moving lease into courier');
  assert.deepEqual(lease(b,bay.id).slice(0,6),before,'collision preserves exclusive lease and prior clear pose');
  if(captureIPC){
   // Negotiate the newest genuine held revision. A conservative clearance
   // step can settle farther after first hold, so do not pin the first wire
   // row forever. Owner and lease pose must remain exactly unchanged.
   let announced=null,matched=false;const deadline=Date.now()+50000;
   while(!matched&&Date.now()<deadline&&process.connected){
    const row=b.s?.movingTraffic?.[0],live=lease(b,bay.id);
    assert.deepEqual(live?.slice(0,6),before,'real occupied lease unchanged throughout capture');
    assert.equal(row?.[5],'holding-passive');assert.equal(row[0],held[0]);assert.equal(row[6],held[6]);
    if(a.s?.movingTraffic?.[0]?.[4]===row[4]&&a.rows.has(row[4])){
     assert.deepEqual(a.s.movingTraffic[0],row);assert.deepEqual(a.rows.get(row[4]),row);
     if(announced!==row[4]){announced=row[4];process.send({op:'held-row',row});}
     if(requestedCapture!==null){
      if(requestedCapture===row[4]){held=row;matched=true;process.send({op:'capture-confirmed',revision:held[4]});break;}
      process.send({op:'capture-stale',revision:requestedCapture,current:row[4]});requestedCapture=null;
     }
    }
    drive(bay.x,SHARED_TRAFFIC.radius,bay.yaw);await sleep(250);
   }
   assert.ok(matched,'parent acknowledged actual current held row while lease occupied');
   assert.deepEqual(lease(b,bay.id).slice(0,6),before);
   console.log('Actual common capture acknowledged before real lease release',JSON.stringify({held,lease:before}));
  }
  send(a,{t:'cv',op:'release',id:bay.id});
  await wait(()=>lease(b,bay.id)?.[1]===0,'released car remains actual occupancy');
  await wait(()=>b.s?.movingTraffic?.[0]?.[5]==='holding-passive','released car still blocks same route');
  // Claim by the original active player must still pass ordinary claim guards.
  const late=open();await wait(()=>late.w,'late welcome');const current=late.w.movingTraffic[0];await wait(()=>b.rows.has(current[4]),'observer saw late welcome revision');assert.deepEqual(b.rows.get(current[4]),current);
  assert.equal(late.w.cv.find(r=>r[0]===bay.id)[1],0);assert.ok(!late.w.cv.some(r=>r[0]===SHARED_TRAFFIC.id));
  if(mode==='continuity'){
   // All XRPL viewers leave before the ordinary 45s reset: the old room's
   // public lease registry is destroyed, while the two other chains remain.
   for(const c of [a,b,late])c.ws.close();
   await wait(()=>[a,b,late].every(c=>c.closed),'all old XRPL sockets closed');
   const emptyAt=Date.now();await sleep(3000);
   const first=open(),second=open();await wait(()=>first.w&&second.w,'two fresh XRPL welcomes');
   const row=first.w.movingTraffic[0];assert.equal(row[0],held[0]);assert.equal(row[6],held[6]);assert.equal(row[5],'rolling-passive');assert.ok(row[4]>held[4],'process-local base actor revision not reset');
   assert.deepEqual(first.w.cv,[]);assert.deepEqual(second.w.cv,[],'no old released occupancy or custody in fresh room');
   assert.ok(![a,b,late].some(c=>c.w.id===first.w.id||c.w.id===second.w.id));
   const travel=((Math.atan2(row[2],row[1])-Math.atan2(held[2],held[1])+2*Math.PI)%(2*Math.PI))*SHARED_TRAFFIC.radius;
   assert.ok(travel>10&&travel<25,'real empty interval travel only, no stale obstacle, debt or east reset');
   send(first,ground(first));send(second,ground(second));
   await wait(()=>first.s?.p?.length===2&&second.s?.p?.length===2,'only two new XRPL guests remain');
   assert.deepEqual(first.s.wanted,[]);assert.deepEqual(second.s.wanted,[]);assert.ok(!first.s.cv.length&&!second.s.cv.length);
   await wait(()=>[...first.rows].some(([k,r])=>k>row[4]&&second.rows.has(k)&&second.rows.get(k)[5]==='rolling-passive'),'both fresh observers see continued actor');
   for(const [k,r] of first.rows)if(second.rows.has(k)){assert.deepEqual(second.rows.get(k),r);assert.equal(first.rowTimes.get(k),second.rowTimes.get(k));}
   assert.ok(!sol.closed&&!sui.closed);console.log('Actual empty XRPL room preserves one courier actor; old lease/active states gone, fresh guests and other chains unchanged',JSON.stringify({held,fresh:row,travel,emptyMs:Date.now()-emptyAt}));
  }else{
   // Lease reset is the existing timer; after clearance the same identity moves.
   const resume=await wait(()=>{const r=b.s?.movingTraffic?.[0];return r?.[5]==='rolling-passive'&&r[4]>held[4]&&a.rows.has(r[4])&&r;},'same actor resumes after existing curb reset',50000);
   assert.deepEqual(a.rows.get(resume[4]),resume);assert.ok(Math.hypot(resume[1]-held[1],resume[2]-held[2])<4,'no accumulated travel debt on resume');
   console.log('Actual shared traffic yielded to real occupied/released lease, denied overlap and resumed',JSON.stringify({held,resume}));
  }
  assert.equal(b.events.some(e=>e.t==='wanted'&&e.active&&e.id===b.w.id),false);
  assert.equal(late.events.some(e=>e.t==='wanted'&&e.active&&e.id===late.w.id),false);
 }
 for(const c of [sol,sui])assert.equal(Object.hasOwn(c.w,'movingTraffic'),false);
 console.log('Base traffic '+mode+' ordinary room authority, cross-chain isolation and passive safety passed');
}finally{clients.forEach(c=>c.ws.close());if(process.connected)process.disconnect();}

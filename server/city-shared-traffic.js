'use strict';
// One moving base-city scenery identity. Optional roadside exchange is bounded and
// server-controlled; no ownership, damage, vehicle lease or driving.
const { ensure, cityBlocked } = require('./city-blockers');
const { isMapped, segmentBlocked } = require('../client/js/city-layout-core.mjs');
const { shopOccludes, makeWalkInShop } = require('../client/js/walk-in-shop-core.mjs');
const { findJunctions } = require('../client/js/traffic-core.mjs');
const { CITY_CURB_FLEET } = require('../client/js/city-curb-fleet.mjs');
const { LOANERS } = require('../client/js/city-loaner-core.mjs');
const {advanceClear,clearLeaseSweep}=require('./city-traffic-occupancy');
const { COURIER_CONTACT, SHARED_TRAFFIC, SHARED_COURIER_DRIVER, sharedTrafficRing, sharedTrafficFootprint, sharedTrafficWire } = require('../client/js/city-shared-traffic-core.mjs');
function checkedMovingRoute(full=ensure().full){
  const i=sharedTrafficRing(full?.streets);
  if(i<0||!full.index||findJunctions(full.streets).some(j=>j.s.includes(i)))return false;
  const shops=(full.shops||[]).map(s=>makeWalkInShop({x:s.x,y:s.y||0,z:s.z},s.yaw||0));
  const curb=CITY_CURB_FLEET.map(c=>{const s=LOANERS.find(v=>v.type===c.type);return {...c,r:Math.hypot(s.len/2,s.width/2)+.25};});
  const n=256,foot=sharedTrafficFootprint(0);
  let previous=foot;
  for(let j=0;j<=n;j++){
    const points=j===n?foot:sharedTrafficFootprint(j*2*Math.PI/n);
    for(let k=0;k<points.length;k++){
      const p=points[k],prev=previous[k];
      if(Math.abs(Math.hypot(p.x,p.z)-SHARED_TRAFFIC.streetRadius)>2.4||!isMapped(full,p)||segmentBlocked(full.index,prev,p)||curb.some(c=>Math.hypot(c.x-p.x,c.z-p.z)<=c.r)||shops.some(s=>shopOccludes(s,{...prev,y:1},{...p,y:1})))return false;
    }
    previous=points;
  }
  return true;
}
// Dedicated service courier slows at the existing south ring approach only
// when the interaction is enabled. The geometry and plain visual preview
// remain unchanged. Piecewise distance-to-time mapping avoids frame/tick drift.
const L=2*Math.PI*SHARED_TRAFFIC.radius, A=L/4-8, B=L/4+8, crawl=.85, cruise=SHARED_TRAFFIC.speed;
const approachAt=A/cruise, exitAt=approachAt+(B-A)/crawl, lapTime=exitAt+(L-B)/cruise;
function serviceTime(distance){
  const n=Math.floor(distance/L),d=distance-n*L;
  return n*lapTime+(d<A?d/cruise:d<B?approachAt+(d-A)/crawl:exitAt+(d-B)/cruise);
}
function serviceCruise(distance,seconds){
  const t=serviceTime(distance)+seconds;
  const laps=Math.floor(t/lapTime),r=t-laps*lapTime;
  return laps*L+(r<approachAt?r*cruise:r<exitAt?A+(r-approachAt)*crawl:B+(r-exitAt)*cruise);
}
function serviceSpeed(distance){const d=distance%L;return d>=A&&d<B?crawl:cruise;}
// A base-city presence preview is independent of Wanted. Preserve
// every explicitly enabled legacy preview's capability and timing, including
// the old citywide admission. No implicit contact, schedule or ownership.
// Keep this off by default until every dynamic city actor has shared custody.
function sharedTrafficPolicy(room,citywide,env=process.env){
  if(room!=='xrpl')return null;
  if(env.CITY_SHARED_TRAFFIC!==undefined){
    if(env.CITY_SHARED_TRAFFIC!=='1'||citywide!==true)return null;
    return {interaction:env.CITY_SHARED_TRAFFIC_CONTACT==='1',driver:env.CITY_SHARED_TRAFFIC_DRIVER==='1',schedule:env.CITY_SHARED_TRAFFIC_SCHEDULE==='1'};
  }
  return env.CITY_SHARED_TRAFFIC_BASE==='1'&&env.CITY_SHARED_TRAFFIC_DRIVER!=='0'?{baseDriver:true}:null;
}
function makeSharedTraffic(mark,{view=()=>ensure().full,validate=checkedMovingRoute,clear=(a,b)=>!cityBlocked(a,b),now=Date.now(),interaction=false,driver=false,schedule=false,baseDriver=false,leaseRows=()=>[]}={}){
  const seated=interaction&&driver===true, scheduled=seated&&schedule===true;
  const passiveSeat=baseDriver===true&&!interaction, namedSeat=seated||passiveSeat;
  const dwellSeconds=9;
  let nextStop=L/4, dwell=0;
  let layout=null,valid=false,key='',row=null,rowAt=null,revision=0,t=now,travel=0,exchange=null,exchangeSpeed=SHARED_TRAFFIC.speed,held=false;
  const {brakeMs,holdMs,departMs,range}=COURIER_CONTACT, total=brakeMs+holdMs+departMs;
  // Integrate an authored cinematic brake / passenger-side conversation pause /
  // departure from server time, never from an input or client frame rate.
  function travelDuring(ms){
    const b=Math.min(brakeMs,Math.max(0,ms));
    const d=Math.min(departMs,Math.max(0,ms-brakeMs-holdMs));
    return exchangeSpeed*(b-b*b/(2*brakeMs)+d*d/(2*departMs))/1000;
  }
  // The actual authored road is an isolated loop. Stop at its checked south
  // service approach; do not call it a parking bay or invent a connection.
  // Large clock jumps skip whole complete cycles analytically.
  function scheduleAdvance(seconds){
    while(seconds>0){
      if(dwell>0){
        const used=Math.min(dwell,seconds);
        dwell-=used;seconds-=used;
      }else{
        // A manual roadside exchange can carry the sedan just past the stop.
        if(travel>nextStop)nextStop+=L*Math.ceil((travel-nextStop)/L);
        const laps=Math.floor(seconds/(lapTime+dwellSeconds));
        if(laps>0){travel+=laps*L;nextStop+=laps*L;seconds-=laps*(lapTime+dwellSeconds);}
        const due=Math.max(0,serviceTime(nextStop)-serviceTime(travel));
        if(seconds<due){travel=serviceCruise(travel,seconds);seconds=0;}
        else{travel=nextStop;nextStop+=L;seconds-=due;dwell=dwellSeconds;}
      }
    }
  }
  function moveRoute(seconds){
    if(passiveSeat){
      if(seconds<=0)return;
      const expected=travel+seconds*SHARED_TRAFFIC.speed,rows=leaseRows(t);
      const next=advanceClear(travel,expected,rows);
      // A previously obstructed car can make a sub-step of clearance when a
      // lease heartbeat lands just after the room tick. Keep its brake/phase
      // held while the existing 0.2m occupancy step ahead remains blocked.
      // This is only presentation classification: actual motion is still
      // exactly next, and neither lease admission nor collision is changed.
      held=next<expected-1e-6||(held&&advanceClear(next,next+.2,rows)<next+.2-1e-6);
      travel=next;
    }else if(scheduled)scheduleAdvance(seconds);
    else travel=interaction?serviceCruise(travel,seconds):travel+seconds*SHARED_TRAFFIC.speed;
  }
  function tick(at){
    const previous=t;t=Math.max(t,at);
    const next=view();
    if(next!==layout){layout=next;valid=validate(layout);}
    if(exchange!==null){
      travel+=travelDuring(t-exchange)-travelDuring(previous-exchange);
      if(t-exchange>=total){moveRoute(Math.max(0,t-exchange-total)/1000);exchange=null;}
    }else moveRoute((t-previous)/1000);
    const phase=passiveSeat?(held?'holding-passive':'rolling-passive'):exchange===null?(dwell>0?'service-stop':'rolling'):t-exchange<brakeMs?'braking':t-exchange<brakeMs+holdMs?'stopped':'departing';
    const wire=valid?sharedTrafficWire(travel,revision):null;
    const k=JSON.stringify(wire?[...wire.slice(0,4),...(interaction||passiveSeat?[phase]:[]),...(namedSeat?[SHARED_COURIER_DRIVER.id]:[])]:null);
    if(k!==key){key=k;row=wire?[...wire.slice(0,4),++revision,...(interaction||passiveSeat?[phase]:[]),...(namedSeat?[SHARED_COURIER_DRIVER.id]:[])]:null;rowAt=row?t:null;mark();}
  }
  tick(now);
  function contact(id,pos,at){
    if(!interaction||id!==SHARED_TRAFFIC.id||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||Math.abs(pos.y)>.7)return 'unavailable';
    tick(at);
    if(!row||Math.hypot(pos.x-row[1],pos.z-row[2])>range||!clear(pos,{x:row[1],y:0,z:row[2]}))return 'unavailable';
    if(exchange!==null||dwell>0)return 'busy';
    exchangeSpeed=serviceSpeed(travel);exchange=t;tick(t);return 'accepted';
  }
  return {tick,contact,interaction,baseDriver:passiveSeat,clearLeaseMove:(id,from,to,at)=>{
    if(!passiveSeat)return true;
    tick(at);return !valid||clearLeaseSweep(id,from,to,row?[row]:[]);
  },snapshot:()=>row?[row.slice()]:[],
    // Exact generation clock for this existing revision, never the packet
    // send/receive time or a later no-change tick. Atomic row and timestamp.
    packet:()=>({movingTraffic:row?[row.slice()]:[],...(passiveSeat&&row?{movingTrafficAt:rowAt}:{})})};
}
// One optional base-city actor lives for the life of this server process, not
// the life of a viewer's room. No timer, database, player record or retained
// room/lease reference while empty. On the next real welcome, elapsed travel
// is advanced analytically by makeSharedTraffic/advanceClear with no blockers.
// Existing legacy contact/schedule modes still use independent room actors.
function createBaseTrafficContinuity(){
  let room=null,actor=null;
  function attach(next,at){
    if(next?.key!=='xrpl'||!Number.isFinite(at)||room&&room!==next)return null;
    room=next;
    if(!actor)actor=makeSharedTraffic(()=>{if(room)room.dirty=true;},{baseDriver:true,now:at,leaseRows:n=>room?.vehicles?.snapshot(n)||[]});
    else actor.tick(at);
    return actor;
  }
  function detach(previous,at){
    if(!room||room!==previous||room.clients?.size>0)return false;
    // Finish the occupied interval against its last actual lease footprints.
    // After detachment the new empty-room interval has no destroyed leases.
    if(Number.isFinite(at))actor.tick(at);
    room=null;
    return true;
  }
  return {attach,detach};
}
module.exports={makeSharedTraffic,checkedMovingRoute,serviceCruise,serviceSpeed,sharedTrafficPolicy,createBaseTrafficContinuity};

'use strict';
// One moving scenery identity. Optional roadside exchange is bounded and
// server-controlled; no ownership, damage, vehicle lease or driving.
const { ensure, cityBlocked } = require('./city-blockers');
const { isMapped, segmentBlocked } = require('../client/js/city-layout-core.mjs');
const { shopOccludes, makeWalkInShop } = require('../client/js/walk-in-shop-core.mjs');
const { findJunctions } = require('../client/js/traffic-core.mjs');
const { CITY_CURB_FLEET } = require('../client/js/city-curb-fleet.mjs');
const { LOANERS } = require('../client/js/city-loaner-core.mjs');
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
function makeSharedTraffic(mark,{view=()=>ensure().full,validate=checkedMovingRoute,clear=(a,b)=>!cityBlocked(a,b),now=Date.now(),interaction=false,driver=false,schedule=false}={}){
  const seated=interaction&&driver===true, scheduled=seated&&schedule===true;
  const dwellSeconds=9;
  let nextStop=L/4, dwell=0;
  let layout=null,valid=false,key='',row=null,revision=0,t=now,travel=0,exchange=null,exchangeSpeed=SHARED_TRAFFIC.speed;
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
    if(scheduled)scheduleAdvance(seconds);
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
    const phase=exchange===null?(dwell>0?'service-stop':'rolling'):t-exchange<brakeMs?'braking':t-exchange<brakeMs+holdMs?'stopped':'departing';
    const wire=valid?sharedTrafficWire(travel,revision):null;
    const k=JSON.stringify(wire?[...wire.slice(0,4),...(interaction?[phase]:[]),...(seated?[SHARED_COURIER_DRIVER.id]:[])]:null);
    if(k!==key){key=k;row=wire?[...wire.slice(0,4),++revision,...(interaction?[phase]:[]),...(seated?[SHARED_COURIER_DRIVER.id]:[])]:null;mark();}
  }
  tick(now);
  function contact(id,pos,at){
    if(!interaction||id!==SHARED_TRAFFIC.id||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||Math.abs(pos.y)>.7)return 'unavailable';
    tick(at);
    if(!row||Math.hypot(pos.x-row[1],pos.z-row[2])>range||!clear(pos,{x:row[1],y:0,z:row[2]}))return 'unavailable';
    if(exchange!==null||dwell>0)return 'busy';
    exchangeSpeed=serviceSpeed(travel);exchange=t;tick(t);return 'accepted';
  }
  return {tick,contact,interaction,snapshot:()=>row?[row.slice()]:[]};
}
module.exports={makeSharedTraffic,checkedMovingRoute,serviceCruise,serviceSpeed};

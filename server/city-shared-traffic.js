'use strict';
// One visual-only moving identity. No inbound messages, ownership, damage,
// vehicle claims, or player effects. Existing room heartbeat is sufficient.
const { ensure } = require('./city-blockers');
const { isMapped, segmentBlocked } = require('../client/js/city-layout-core.mjs');
const { shopOccludes, makeWalkInShop } = require('../client/js/walk-in-shop-core.mjs');
const { findJunctions } = require('../client/js/traffic-core.mjs');
const { CITY_CURB_FLEET } = require('../client/js/city-curb-fleet.mjs');
const { LOANERS } = require('../client/js/city-loaner-core.mjs');
const { SHARED_TRAFFIC, sharedTrafficRing, sharedTrafficFootprint, sharedTrafficWire } = require('../client/js/city-shared-traffic-core.mjs');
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
function makeSharedTraffic(mark,{view=()=>ensure().full,validate=checkedMovingRoute,now=Date.now()}={}){
  let layout=null,valid=false,key='',row=null,revision=0,t=now;
  const started=now;
  function tick(at){
    t=Math.max(t,at);
    const next=view();
    if(next!==layout){layout=next;valid=validate(layout);}
    const wire=valid?sharedTrafficWire((t-started)*SHARED_TRAFFIC.speed/1000,revision):null;
    const k=JSON.stringify(wire?.slice(0,4)||null);
    if(k!==key){key=k;row=wire?[...wire.slice(0,4),++revision]:null;mark();}
  }
  tick(now);
  return {tick,snapshot:()=>row?[row.slice()]:[]};
}
module.exports={makeSharedTraffic,checkedMovingRoute};

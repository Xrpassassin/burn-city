'use strict';
const {createHash}=require('node:crypto');
const {NW_LAYOUT_V,NW_OFFICER_PATH,NW_CURB,NW_FAR,NW_PACE,NW_CROSS_ZONE,NW_JUNCTION,nwCrosswalk,nwPoint}=require('../client/js/city-officer-nw-crossing-core.mjs');
const {STOP,findJunctions,distToStreet,streetAt,mOn,streetLen}=require('../client/js/traffic-core.mjs');
const {footprintsOverlap,leaseFootprints,clearCurbZoneSweep}=require('./city-traffic-occupancy');
const {SHARED_TRAFFIC,sharedTrafficRow}=require('../client/js/city-shared-traffic-core.mjs');
// Exact canonical geometry for the independent all-tier (including the
// renderer-only road blockers) route survey; never infer new routes from
// nearby geometry or authorize a newer layout by version alone.
const CERTIFIED='e3b07f42665877e34db8a42449814bfab6a69f5569418137793aede5359ff100';
function checkedNWRoute(full,checkLeg){
 if(full?.v!==NW_LAYOUT_V||!Array.isArray(full.streets)||!Array.isArray(full.boxes)||!Array.isArray(full.shops)||createHash('sha256').update(JSON.stringify([full.bounds,full.streets,full.boxes,full.shops])).digest('hex')!==CERTIFIED)return false;
 const streets=full.streets,juncs=findJunctions(streets).filter(j=>Math.hypot(j.x-NW_JUNCTION.x,j.z-NW_JUNCTION.z)<.2&&j.s.length===2).map(j=>{
  const xw=[];for(const si of j.s){const s=streets[si];if(s.type!=='ring'||s.r!==62||Math.hypot(s.c.x,s.c.z)>.1)continue;
   const m=mOn(s,j.x,j.z),len=streetLen(s);
   for(const side of [1,-1])xw.push({...streetAt(s,(m+side*(STOP-1.6)+len)%len),street:si,side});}
  return {...j,signal:true,xw};
 });
 if(!nwCrosswalk({streets,juncs}))return false;
 for(let i=1;i<NW_OFFICER_PATH.length;i++){
  const [x0,z0]=NW_OFFICER_PATH[i-1],[x1,z1]=NW_OFFICER_PATH[i];if(!checkLeg({x0,z0,x1,z1}))return false;
  const steps=Math.ceil(Math.hypot(x1-x0,z1-z0)/.05);for(let k=0;k<=steps;k++){
   const x=x0+(x1-x0)*k/steps,z=z0+(z1-z0)*k/steps;
   if(streets.some(s=>!(i===NW_OFFICER_PATH.length-1&&s.type==='ring'&&s.r===62&&Math.hypot(s.c.x,s.c.z)<.1)&&distToStreet(s,x,z)<2.92-1e-8))return false;
  }
 }
 return true;
}
// The sole existing canonical moving courier lives on a disjoint radius38.75
// lane. Still validate its actual authority row and footprint; unknown
// coverage, malformed rows, stale/missing enabled receipt all fail closed.
function nwCoverage(rows,moving,at){
 const cars=leaseFootprints(rows);if(!cars||!moving||typeof moving.enabled!=='boolean'||!Array.isArray(moving.rows))return null;
 if(!moving.enabled){if(moving.rows.length)return null;}
 else{
  if(!Number.isSafeInteger(at)||!Number.isSafeInteger(moving.at)||moving.at>at||at-moving.at>1500)return null;
  const r=sharedTrafficRow(moving.rows);if(!r)return null;
  const radius=Math.hypot(r[1],r[2])+Math.hypot(SHARED_TRAFFIC.len,SHARED_TRAFFIC.width)*.5+.35;
  if(radius>=Math.hypot(NW_CROSS_ZONE.x,NW_CROSS_ZONE.z)-Math.hypot(NW_CROSS_ZONE.len,NW_CROSS_ZONE.width)*.5)return null;
 }
 return {occupied:cars.some(c=>footprintsOverlap(c,NW_CROSS_ZONE,.35)),driver:rows.some(r=>r[1]>0)};
}
function makeOfficerNWCrossing(now,leaseRows,movingRows){
 let active=false,done=false,last=now,distance=0,direction=1,phase='walk',holdUntil=0,reservation=false;
 const coverage=at=>nwCoverage(leaseRows(at),movingRows(at),at);
 const ready=at=>!active&&!done&&at>=now+8000&&coverage(at)?.driver===true;
 function begin(at){if(!ready(at))return false;active=true;last=at;return true;}
 function tick(at,routeValid){
  if(!active||!Number.isFinite(at)||at<last)return null;
  const dt=Math.min(.5,(at-last)/1000);last=at;
  // If the layout changes mid-crossing pause and hide the unverified route,
  // but retain the existing reservation until the exact safe route returns
  // and the actor actually exits, or the whole empty room is disposed.
  if(routeValid!==true)return null;
  if(phase==='walk'){
   const target=direction>0?NW_CURB:0;
   distance=direction>0?Math.min(target,distance+dt*NW_PACE):Math.max(target,distance-dt*NW_PACE);
   if(distance===target){phase=direction>0?'wait':'home';holdUntil=at+2000;}
  }else if(phase==='wait'){
   const q=coverage(at);if(q&&!q.occupied){phase='cross';reservation=true;}
  }else if(phase==='cross'){
   const q=coverage(at);
   // Missing or conflicting occupancy cannot revoke a body already protected
   // on the road. No debt or movement until authoritative coverage clears.
   if(q&&!q.occupied){
    const target=direction>0?NW_FAR:NW_CURB;
    distance=direction>0?Math.min(target,distance+dt*NW_PACE):Math.max(target,distance-dt*NW_PACE);
    if(distance===target){reservation=false;phase=direction>0?'far-rest':'walk';holdUntil=at+3000;}
   }
  }else if(phase==='far-rest'&&at>=holdUntil){direction=-1;phase='wait';}
  else if(phase==='home'&&at>=holdUntil){active=false;done=true;return null;}
  return {...nwPoint(distance,direction),phase,distance,direction,moving:Number(phase==='walk'||phase==='cross')};
 }
 return {ready,begin,tick,active:()=>active,reserved:()=>active&&reservation,clearLeaseMove:(id,from,to)=>!(active&&reservation)||clearCurbZoneSweep(id,from,to,NW_CROSS_ZONE)};
}
module.exports={checkedNWRoute,nwCoverage,makeOfficerNWCrossing};

'use strict';
const {WEST_OFFICER_PATH,WEST_CROSS_ZONE,WEST_CURB,WEST_FAR,WEST_PACE,westPoint,westCrosswalk}=require('../client/js/city-officer-crossing-core.mjs');
const {STOP,findJunctions,distToStreet,streetAt,mOn,streetLen}=require('../client/js/traffic-core.mjs');
const {footprintsOverlap,leaseFootprints,clearCurbZoneSweep}=require('./city-traffic-occupancy');
// Existing live layout + exact known ring crossing, along the native-checked
// route. Approaches must remain outside every road's asphalt corridor.
function checkedWestRoute(full,checkLeg){
  if(!full?.streets)return false;
  // Only construct the existing canonical ring's two zebra endpoints from
  // the very same traffic-core projection; no full lane/turn graph rebuild
  // or expensive global connector conflict scan on the room tick.
  const streets=full.streets,juncs=findJunctions(streets).filter(j=>Math.hypot(j.x+62,j.z)<.2&&j.s.length===2).map(j=>{
    const xw=[];for(const si of j.s){const s=streets[si];if(s.type!=='ring'||s.r!==62||Math.hypot(s.c.x,s.c.z)>.1)continue;
      const m=mOn(s,j.x,j.z),len=streetLen(s);
      for(const side of [1,-1]){const p=streetAt(s,(m+side*(STOP-1.6)+len)%len);xw.push({...p,street:si,side});}}
    return {...j,signal:true,xw};
  });
  if(!westCrosswalk({streets,juncs}))return false;
  for(let i=1;i<WEST_OFFICER_PATH.length;i++){
    const [x0,z0]=WEST_OFFICER_PATH[i-1],[x1,z1]=WEST_OFFICER_PATH[i];
    if(!checkLeg({x0,z0,x1,z1}))return false;
    if(i<WEST_OFFICER_PATH.length-1){
      const samples=Math.ceil(Math.hypot(x1-x0,z1-z0)/.25);
      for(let k=0;k<=samples;k++)if(full.streets.some(s=>distToStreet(s,x0+(x1-x0)*k/samples,z0+(z1-z0)*k/samples)<2.85))return false;
    }
  }
  return true;
}
const clear=rows=>{const cars=leaseFootprints(rows);return !!cars&&!cars.some(c=>footprintsOverlap(c,WEST_CROSS_ZONE,.35));};
function makeOfficerCrossing(now,leaseRows){
  let active=false,done=false,last=now,distance=0,direction=1,phase='walk',holdUntil=0,valid=false,reservation=false;
  const ready=at=>!active&&!done&&at>=now+8000;
  function begin(at){if(!ready(at))return false;active=true;last=at;return true;}
  function tick(at,routeValid){
    if(!active||!Number.isFinite(at)||at<last)return null;
    const dt=Math.min(.5,(at-last)/1000);last=at;valid=routeValid===true;
    if(!valid){reservation=false;return null;}
    if(phase==='walk'){
      const target=direction>0?WEST_CURB:0;
      distance=direction>0?Math.min(target,distance+dt*WEST_PACE):Math.max(target,distance-dt*WEST_PACE);
      if(distance===target){phase=direction>0?'wait':'home';holdUntil=at+2000;}
    }else if(phase==='wait'){
      // No time debt and no fabricated traffic: read the same canonical
      // occupied lease footprints used by the existing shared courier.
      if(clear(leaseRows(at))){phase='cross';reservation=true;}
    }else if(phase==='cross'){
      // Existing lease movement rejects entry into the zone while reserved.
      // A stale/malformed/changed occupancy snapshot still holds movement.
      if(clear(leaseRows(at))){
        reservation=true;
        const target=direction>0?WEST_FAR:WEST_CURB;
        distance=direction>0?Math.min(target,distance+dt*WEST_PACE):Math.max(target,distance-dt*WEST_PACE);
        if(distance===target){reservation=false;phase=direction>0?'far-rest':'walk';holdUntil=at+3000;}
      }
    }else if(phase==='far-rest'&&at>=holdUntil){direction=-1;phase='wait';}
    else if(phase==='home'&&at>=holdUntil){active=false;done=true;return null;}
    const point=westPoint(distance,direction);
    return {...point,phase,distance,direction,moving:Number(phase==='walk'||phase==='cross')};
  }
  return {ready,begin,tick,active:()=>active,reserved:()=>active&&valid&&reservation,
    clearLeaseMove:(id,from,to)=>!(active&&valid&&reservation)||clearCurbZoneSweep(id,from,to,WEST_CROSS_ZONE)};
}
module.exports={checkedWestRoute,makeOfficerCrossing};

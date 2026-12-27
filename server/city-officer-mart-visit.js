'use strict';
const {canonicalMartForLayout,MART_LOCATION}=require('../client/js/city-aion-mart-core.mjs');
const {MART_CURB,MART_FAR,MART_END,MART_PACE,MART_CROSS_ZONE,martPoint}=require('../client/js/city-officer-mart-visit-core.mjs');
const {chooseNpcShop,readPublicEconomy}=require('../client/js/city-npc-economy-core.mjs');
const {footprintsOverlap,leaseFootprints,clearCurbZoneSweep}=require('./city-traffic-occupancy');
const {FIELD_LOCKER}=require('../client/js/city-aion-field-locker-core.mjs');
// Route is validated by the actual server-owned location plus ordinary
// resident walking blocker checks. No new geometry or public action.
function checkedMartRoute(full,checkLeg){
 const spec=canonicalMartForLayout(full,'xrpl');if(!spec)return false;
 return spec.route.slice(1).every((b,i)=>{const a=spec.route[i];return checkLeg({x0:a.x,z0:a.z,x1:b.x,z1:b.z});});
}
const clear=rows=>{const cars=leaseFootprints(rows);return !!cars&&!cars.some(c=>footprintsOverlap(c,MART_CROSS_ZONE,.35));};
// Process-local brand: only the real route machine can create an acquisition
// receipt. A client, copied JSON, or stale restarted room cannot forge one.
const authenticatedArrivals=new WeakSet();
const isAuthenticatedMartArrival=r=>!!r&&authenticatedArrivals.has(r);
const authenticatedLockerReturns=new WeakSet();
const isAuthenticatedMartLockerReturn=r=>!!r&&authenticatedLockerReturns.has(r);
function makeOfficerMartVisit(now,leaseRows,{acquisition=false,storage=false}={}){
 let active=false,done=false,last=now,distance=0,direction=1,phase='walk',holdUntil=0,valid=false,reservation=false,hadInvalid=false,arrivalState=null,arrivalInvalid=false,lockerArrival=null,lockerInvalid=false;
 // A real local completed duty is the only eligibility trigger. Reconnecting
 // or opening an empty new room with a historic balance never invents a visit.
 function ready(at,duty,raw){
  if(active||done||!duty||!Number.isSafeInteger(at)||at<duty.completedAt)return false;
  const econ=readPublicEconomy(raw);
  if(!econ||!econ.state.lastDuty||['npc','seq','target','startedAt','completedAt'].some(k=>econ.state.lastDuty[k]!==duty[k]))return false;
  const choice=chooseNpcShop(econ.state,{npc:'rowan-hale',eligible:['mart'],need:'supplies'});
  return choice?.shop==='mart';
 }
 function begin(at,duty,raw){
  if(!ready(at,duty,raw))return false;
  if(acquisition){
   const econ=readPublicEconomy(raw),choice=chooseNpcShop(econ.state,{npc:'rowan-hale',eligible:['mart'],need:'supplies'});
   arrivalState={duty:Object.freeze({...econ.state.lastDuty}),visitSeq:econ.state.revision,departedAt:at,method:choice.method};
  }
  active=true;last=at;return true;
 }
 function tick(at,routeValid,lockerValid=false){
  if(!active||!Number.isFinite(at)||at<last)return null;
  const elapsed=at-last,dt=Math.min(.5,elapsed/1000);last=at;valid=routeValid===true;let arrival=null,lockerReturn=null;
  // An invalid map or missed normal room tick must never earn a purchase,
  // even if ordinary read-only walking may resume later.
  if(acquisition&&elapsed>1200)arrivalInvalid=true;
  if(storage&&(!lockerValid||!valid||elapsed>1200))lockerInvalid=true;
  if(!valid){reservation=false;hadInvalid=true;arrivalInvalid=true;return null;}
  // After an invalid map snapshot, no crossing pose reappears on occupied
  // road. Wait invisibly without accruing movement or reserving stale space.
  if(hadInvalid&&phase==='cross'&&!clear(leaseRows(at)))return null;
  hadInvalid=false;
  if(phase==='walk'){
   const target=direction>0?(distance<MART_CURB?MART_CURB:MART_END):(distance>MART_FAR?MART_FAR:0);
   distance=direction>0?Math.min(target,distance+dt*MART_PACE):Math.max(target,distance-dt*MART_PACE);
   if(distance===target){
    if(target===MART_CURB||target===MART_FAR)phase='wait';
    else if(direction>0){
     phase='counter';holdUntil=at+6000;
     if(arrivalState&&!arrivalInvalid&&at-arrivalState.departedAt>=MART_END/MART_PACE*1000-1&&at-arrivalState.departedAt<=300000){
      arrival=Object.freeze({...arrivalState,arrivedAt:at,layoutV:MART_LOCATION.layoutV,counter:MART_LOCATION.counter});
      authenticatedArrivals.add(arrival);if(storage&&!lockerInvalid)lockerArrival=arrival;
     }
     // Never emit a second receipt at the same counter or on the return.
     arrivalState=null;
    }
    else{phase='home';holdUntil=at+2000;
     // Exact genuine route endpoint only, after the same authenticated
     // counter arrival and valid completed return; no new route or movement.
     if(storage&&lockerArrival&&!lockerInvalid&&at-lockerArrival.arrivedAt>=6000+MART_END/MART_PACE*1000-1&&at-lockerArrival.arrivedAt<=300000){
       lockerReturn=Object.freeze({arrival:lockerArrival,returnedAt:at,layoutV:FIELD_LOCKER.layoutV,endpoint:FIELD_LOCKER.endpoint,locker:FIELD_LOCKER});authenticatedLockerReturns.add(lockerReturn);
     }
     lockerArrival=null;
    }
   }
  }else if(phase==='wait'){
   if(clear(leaseRows(at))){phase='cross';reservation=true;}
  }else if(phase==='cross'){
   if(clear(leaseRows(at))){
    reservation=true;const target=direction>0?MART_FAR:MART_CURB;
    distance=direction>0?Math.min(target,distance+dt*MART_PACE):Math.max(target,distance-dt*MART_PACE);
    if(distance===target){reservation=false;phase='walk';}
   }
  }else if(phase==='counter'&&at>=holdUntil){direction=-1;phase='walk';}
  else if(phase==='home'&&at>=holdUntil){active=false;done=true;return null;}
  const q=martPoint(distance,direction);
  return {...q,phase,distance,direction,moving:Number(['walk','cross'].includes(phase)),...(arrival?{arrival}:{}),...(lockerReturn?{lockerReturn}:{})};
 }
 return {ready,begin,tick,canPlan:()=>!active&&!done,active:()=>active,reserved:()=>active&&valid&&reservation,
  clearLeaseMove:(id,from,to)=>!(active&&valid&&reservation)||clearCurbZoneSweep(id,from,to,MART_CROSS_ZONE)};
}
module.exports={checkedMartRoute,makeOfficerMartVisit,isAuthenticatedMartArrival,isAuthenticatedMartLockerReturn};

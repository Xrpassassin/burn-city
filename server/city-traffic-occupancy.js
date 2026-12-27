'use strict';
// Shared collision/occupancy prerequisite for one checked base-city vehicle.
// Only known public curb leases and the canonical courier can participate.
// Anonymous per-device traffic, garage loaners and arbitrary client IDs never
// acquire server identity/ownership through this geometry helper.
const {CITY_CURB_FLEET}=require('../client/js/city-curb-fleet.mjs');
const {LOANERS}=require('../client/js/city-loaner-core.mjs');
const {SHARED_TRAFFIC,sharedTrafficPose,sharedTrafficRow}=require('../client/js/city-shared-traffic-core.mjs');
const curbSpecs=new Map(CITY_CURB_FLEET.map(b=>[b.id,LOANERS.find(s=>s.type===b.type)]));
const validPose=o=>o&&[o.x,o.z,o.yaw,o.len,o.width].every(Number.isFinite)&&o.len>0&&o.width>0;
const axes=o=>[[Math.sin(o.yaw),Math.cos(o.yaw)],[Math.cos(o.yaw),-Math.sin(o.yaw)]];
function footprintsOverlap(a,b,margin=.15){
  if(!validPose(a)||!validPose(b))return true;
  const dx=b.x-a.x,dz=b.z-a.z;
  if(Math.hypot(dx,dz)>Math.hypot(a.len,a.width)*.5+Math.hypot(b.len,b.width)*.5+margin)return false;
  const aa=axes(a),bb=axes(b);
  const radius=(o,uv,ax)=>Math.abs(uv[0][0]*ax[0]+uv[0][1]*ax[1])*o.len*.5+Math.abs(uv[1][0]*ax[0]+uv[1][1]*ax[1])*o.width*.5;
  return [...aa,...bb].every(ax=>Math.abs(dx*ax[0]+dz*ax[1])<=radius(a,aa,ax)+radius(b,bb,ax)+margin);
}
function curbFootprint(id,pose){
  const spec=curbSpecs.get(id);if(!spec)return null;
  const p={x:pose?.x,z:pose?.z,yaw:pose?.yaw,len:spec.len,width:spec.width};
  return validPose(p)?p:null;
}
function leaseFootprints(rows){
  if(!Array.isArray(rows)||rows.length>curbSpecs.size)return null;
  const result=[],ids=new Set();
  for(const row of rows){
    if(!Array.isArray(row)||![6,7].includes(row.length)||ids.has(row[0])||!Number.isSafeInteger(row[1])||row[1]<0||row[5]!==1)return null;
    const p=curbFootprint(row[0],{x:row[2],z:row[3],yaw:row[4]});if(!p)return null;
    ids.add(row[0]);result.push(p);
  }
  return result;
}
const courierAt=distance=>({...sharedTrafficPose(distance/SHARED_TRAFFIC.radius),len:SHARED_TRAFFIC.len,width:SHARED_TRAFFIC.width});
// A car follows its existing lane up to the last conservatively clear short
// step. Current known lease rows are authoritative; invalid occupancy holds
// rather than allowing a speculative sweep. One loop suffices to find any
// stationary blocker on that loop even after a long server-clock gap.
function advanceClear(distance,requested,rows){
  if(!Number.isFinite(distance)||!Number.isFinite(requested)||requested<distance)return distance;
  const blockers=leaseFootprints(rows);if(!blockers)return distance;
  if(!blockers.length)return requested;
  const sweep=Math.min(requested-distance,2*Math.PI*SHARED_TRAFFIC.radius),steps=Math.ceil(sweep/.2);
  if(steps<=0)return distance;
  let clear=distance;
  for(let i=1;i<=steps;i++){
    const next=distance+sweep*i/steps;
    const pose=courierAt(next);
    if(blockers.some(b=>footprintsOverlap(pose,b,.35)))return clear;
    clear=next;
  }
  return requested;
}
// The same authoritative footprint protects the existing lease move from
// entering courier space. Short-step the accepted lease move and orientation;
// unknown lease ID or malformed moving receipt fails closed in this preview.
function clearLeaseSweep(id,from,to,rows){
  const a=curbFootprint(id,from),b=curbFootprint(id,to),r=sharedTrafficRow(rows);
  if(!a||!b||!r||!['rolling-passive','holding-passive'].includes(r[5]))return false;
  const courier={x:r[1],z:r[2],yaw:r[3],len:SHARED_TRAFFIC.len,width:SHARED_TRAFFIC.width};
  return clearCurbZoneSweep(id,from,to,courier,.25);
}
function clearCurbZoneSweep(id,from,to,zone,margin=.35){
  const a=curbFootprint(id,from),b=curbFootprint(id,to);
  if(!a||!b||!validPose(zone))return false;
  const turn=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
  const steps=Math.max(1,Math.ceil((Math.hypot(b.x-a.x,b.z-a.z)+Math.abs(turn)*a.len*.5)/.15));
  if(steps>192)return false;
  for(let i=1;i<=steps;i++){
    const f=i/steps,p={...a,x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,yaw:a.yaw+turn*f};
    if(footprintsOverlap(p,zone,margin))return false;
  }
  return true;
}
module.exports={footprintsOverlap,leaseFootprints,advanceClear,clearLeaseSweep,clearCurbZoneSweep};

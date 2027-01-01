// Bounded shared moving traffic: one dedicated sedan, not an ambient,
// curb, or privately owned car. Wire pose is authoritative; no drive/claim.
// Optional bounded fictional roadside exchange, separate from any driving.
import { LANE, VEHICLES } from './traffic-core.mjs';
export const SHARED_TRAFFIC=Object.freeze({id:'xrp-courier-1',type:0,color:0xb65f39,streetRadius:40,radius:40-LANE,speed:5,len:VEHICLES[0].len,width:VEHICLES[0].w});
export const SHARED_COURIER_DRIVER=Object.freeze({id:'xrp-courier-elias-mercer',name:'Elias Mercer',role:'City courier'});
export const COURIER_CONTACT=Object.freeze({range:5.5,brakeMs:700,holdMs:12000,departMs:700});
// A visible named driver can describe an authoritative lane hold without
// suggesting an action, parking, ownership, or a second NPC. Legacy service
// labels retain their existing role text.
export function sharedCourierNameplate(visual){
  if(visual?.driver!==SHARED_COURIER_DRIVER.id||!Number.isSafeInteger(visual.revision)||visual.revision<1)return null;
  if(visual.phase==='holding-passive')return 'Waiting for lane';
  return ['stopped','service-stop'].includes(visual.phase)?SHARED_COURIER_DRIVER.role:null;
}
// The held plate sits above the front cabin, still within the sedan roof.
// Legacy role plates stay on the original car centre. This is a fixed world
// attachment, not a screen clamp or camera/road/driver position change.
export function sharedCourierNameplateAnchor(visual){
  if(!sharedCourierNameplate(visual)||![visual.x,visual.z,visual.yaw].every(Number.isFinite))return null;
  const lead=visual.phase==='holding-passive' ? .35 : 0;
  return {x:visual.x+Math.sin(visual.yaw)*lead,y:1.9,z:visual.z+Math.cos(visual.yaw)*lead};
}
const COURIER_PHASES=['rolling','braking','stopped','departing','service-stop','rolling-passive','holding-passive'];
const TAU=Math.PI*2,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function sharedTrafficRing(streets){
  return (streets||[]).findIndex(s=>s.type==='ring'&&Math.abs(s.r-SHARED_TRAFFIC.streetRadius)<.01&&Math.hypot(s.c.x,s.c.z)<.01);
}
// Only an isolated one-lane-in-this-direction loop may be reserved. A
// different/connected road preview must not display the fixed-route car.
export function sharedTrafficLane(graph){
  const i=sharedTrafficRing(graph?.streets);
  if(i<0)return null;
  return graph.road?.find(l=>l.street===i&&l.dir===1&&l.li===0&&l.loop&&l.sib?.length===1&&l.outs?.length===1&&l.outs[0]===l)||null;
}
export function sharedTrafficPose(angle){
  const a=angle%TAU,r=SHARED_TRAFFIC.radius;
  return {x:Math.cos(a)*r,z:Math.sin(a)*r,yaw:wrap(-a)};
}
export function sharedTrafficWire(distance,revision){
  const p=sharedTrafficPose(distance/SHARED_TRAFFIC.radius);
  return [SHARED_TRAFFIC.id,Math.round(p.x*10)/10,Math.round(p.z*10)/10,Math.round(p.yaw*1000)/1000,revision];
}
export function sharedTrafficRow(rows){
  if(!Array.isArray(rows)||rows.length!==1)return null;
  const r=rows[0];
  if(!Array.isArray(r)||![5,6,7].includes(r.length)||r.length>=6&&!COURIER_PHASES.includes(r[5])||r.length===7&&r[6]!==SHARED_COURIER_DRIVER.id||['service-stop','rolling-passive','holding-passive'].includes(r[5])&&r.length!==7||r[0]!==SHARED_TRAFFIC.id||!r.slice(1,4).every(Number.isFinite)||!Number.isSafeInteger(r[4])||r[4]<1)return null;
  const [,x,z,yaw]=r;
  if(Math.abs(Math.hypot(x,z)-SHARED_TRAFFIC.radius)>.15||Math.abs(yaw)>Math.PI+.001||Math.abs(wrap(yaw+Math.atan2(z,x)))>.015)return null;
  return r;
}
// The old socket cannot publish after a new welcome; the city connection
// owns that gate. Within the same connection reject older/conflicting rows.
export function sharedTrafficReceipt(enabled,previous,rows,welcome,online){
  const capability=Array.isArray(rows);
  const nextEnabled=welcome?capability:enabled;
  const row=nextEnabled&&online!==false?sharedTrafficRow(rows):null;
  if(row&&!welcome&&previous&&(row[4]<previous[4]||(row[4]===previous[4]&&(row.length!==previous.length||row.some((v,i)=>v!==previous[i])))))
    return {enabled:nextEnabled,row:null};
  return {enabled:nextEnabled,row};
}
// Interpolate only within the authored lane, not across chords or beyond a
// server receipt. Never invent progression while disconnected.
export function sharedTrafficVisual(previous,row,dt){
  const r=row&&sharedTrafficRow([row]);
  if(!r)return null;
  const target=Math.atan2(r[2],r[1]),from=previous?.angle;
  const angle=Number.isFinite(from)&&r[4]>=previous.revision&&dt<.5?from+wrap(target-from)*(1-Math.exp(-12*Math.max(0,dt))):target;
  return {...sharedTrafficPose(angle),angle,revision:r[4],phase:r[5]||null,driver:r[6]||null};
}
// The existing city HUD can describe a nearby visible roadside exchange.
// Match the last rendered phase to the current validated receipt: no stale,
// inferred, or off-camera action cue. This is presentation-only.
export function sharedCourierNearbyPhase(p,row,visual,visible){
  if(!visible||!p||!Array.isArray(row)||![6,7].includes(row.length)||row[0]!==SHARED_TRAFFIC.id||!Number.isSafeInteger(row[4])||!visual||row[4]<visual.revision||row[5]!==visual.phase||(row[6]||null)!==visual.driver)return null;
  if(!['braking','stopped','departing','service-stop'].includes(visual.phase)||![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.y)>.7)return null;
  return Math.hypot(p.x-row[1],p.z-row[2])<=8&&Math.hypot(p.x-visual.x,p.z-visual.z)<=8?visual.phase:null;
}
// A folded ground footprint for static route verification. Corners, midpoints
// and center correspond across angle samples, with .10m chassis margin.
export function sharedTrafficFootprint(angle){
  const p=sharedTrafficPose(angle),fx=Math.sin(p.yaw),fz=Math.cos(p.yaw),rx=-fz,rz=fx;
  return [-SHARED_TRAFFIC.len/2-.1,0,SHARED_TRAFFIC.len/2+.1].flatMap(a=>
    [-SHARED_TRAFFIC.width/2-.1,0,SHARED_TRAFFIC.width/2+.1].map(s=>({x:p.x+fx*a+rx*s,y:0,z:p.z+fz*a+rz*s})));
}

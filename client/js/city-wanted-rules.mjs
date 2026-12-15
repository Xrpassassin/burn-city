// BURN City fictional gameplay only. The public preview is disabled unless the room advertises it.
export const POST = Object.freeze({ id:'plaza-patrol', name:'Marshal Vale', x:4, y:0, z:54, range:12 });
// A designated NPC-owned prop, never another player's vehicle or a garage loaner.
export const PARKED_CAR = Object.freeze({id:'plaza-parked-sedan',x:11,y:0,z:56,range:3.4});
export const PROVOCATION_WINDOW = 15000;
export const HEALTH = 100;
export const SHIELD = 50;
export const DURATION = 60000;
// Index zero is passive. Only completed, eligible strikes raise a participant's heat.
export const HEAT_INTERVAL = Object.freeze([0,6500,5000,3500]);
export const MAX_HEAT = HEAT_INTERVAL.length - 1;
// Street-level pilot: only the known flat, open plaza. Do not infer authoritative
// combat geometry from an unknown city district or from a client report.
export const COURT = Object.freeze({x:4.5,y:0,z:52,hx:10.5,hz:10});
export const CONTEST_CAPACITY=8;
export const COVER=Object.freeze([
  // Parked interaction prop (long axis east–west after its city-scene rotation).
  Object.freeze({x:PARKED_CAR.x,z:PARKED_CAR.z,hx:2.5,hz:1.1}),
  // Conservative bounds around the small plaza-side prop observed in the actual scene.
  Object.freeze({x:6.75,z:56.25,hx:.8,hz:.8}),
]);
export const CONTEST_SPEED = 4.6;
const PAD=.36;
export function inContestStreet({x,y,z}){
  return Number.isFinite(x)&&Number.isFinite(z)&&Number.isFinite(y)&&Math.abs(y-COURT.y)<=.1&&
    Math.abs(x-COURT.x)<=COURT.hx-PAD&&Math.abs(z-COURT.z)<=COURT.hz-PAD&&
    !COVER.some(q=>Math.abs(x-q.x)<q.hx+PAD&&Math.abs(z-q.z)<q.hz+PAD);
}
export function moveContest(from, x, z, dt){
  const l=Math.max(1,Math.hypot(x,z));
  const dx=x/l*CONTEST_SPEED*Math.min(dt,.34),dz=z/l*CONTEST_SPEED*Math.min(dt,.34);
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.22));
  let a=from.x,b=from.z;
  const free=(x,z)=>inContestStreet({x,y:from.y,z});
  for(let i=0;i<n;i++){if(free(a+dx/n,b))a+=dx/n;if(free(a,b+dz/n))b+=dz/n;}
  return {x:a,y:from.y,z:b};
}
// Liang-Barsky slab test on the ground plane. A touching edge counts as a hit.
export function segmentHitsBox(a,b,box){
  if(!box||![box.x,box.z,box.hx,box.hz].every(n=>typeof n==='number'&&Number.isFinite(n)))return false;
  let t0=0,t1=1;
  for(const [start,end,mid,half] of [[a.x,b.x,box.x,box.hx],[a.z,b.z,box.z,box.hz]]){
    const delta=end-start,lo=mid-half,hi=mid+half;
    if(!delta){if(start<lo||start>hi)return false;continue;}
    const u=(lo-start)/delta,v=(hi-start)/delta;
    t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));
    if(t0>t1)return false;
  }
  return true;
}
export function clearContestLine(a,b){
  return !COVER.some(q=>segmentHitsBox(a,b,q));
}

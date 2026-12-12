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
// The plaza contest has its own fixed, data-only floor. Shared by server and renderer;
// never infer combat walls from the dynamic city scene or from a client report.
export const DECK = Object.freeze({x:4,y:12,z:54,hx:13,hz:10});
export const COVER = Object.freeze([
  Object.freeze({x:.5,z:48,hx:2.8,hz:.55,h:2.1}),
  Object.freeze({x:7.5,z:60,hx:2.8,hz:.55,h:2.1}),
  Object.freeze({x:-3.8,z:57,hx:.6,hz:2.1,h:2.1}),
  Object.freeze({x:11.8,z:51,hx:.6,hz:2.1,h:2.1}),
]);
export const ENTRY_SPOTS = Object.freeze([
  [-2,0],[2,0],[-7,-6],[7,6],[-7,6],[7,-6],[-9,0],[9,0],
].map(([x,z])=>Object.freeze({x:DECK.x+x,y:DECK.y,z:DECK.z+z})));
export const CONTEST_SPEED = 4.6;
const PAD=.36;
export function moveContest(from, x, z, dt){
  const l=Math.max(1,Math.hypot(x,z));
  const dx=x/l*CONTEST_SPEED*Math.min(dt,.34),dz=z/l*CONTEST_SPEED*Math.min(dt,.34);
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.22));
  let a=from.x,b=from.z;
  function free(px,pz){
    return Math.abs(px-DECK.x)<=DECK.hx-PAD&&Math.abs(pz-DECK.z)<=DECK.hz-PAD&&
      !COVER.some(q=>Math.abs(px-q.x)<q.hx+PAD&&Math.abs(pz-q.z)<q.hz+PAD);
  }
  for(let i=0;i<n;i++){if(free(a+dx/n,b))a+=dx/n;if(free(a,b+dz/n))b+=dz/n;}
  return {x:a,y:DECK.y,z:b};
}
export function clearContestLine(a,b){
  return !COVER.some(q=>{
    let t0=0,t1=1;
    for(const [start,end,mid,half] of [[a.x,b.x,q.x,q.hx],[a.z,b.z,q.z,q.hz]]){
      const delta=end-start,lo=mid-half,hi=mid+half;
      if(!delta){if(start<lo||start>hi)return false;continue;}
      const u=(lo-start)/delta,v=(hi-start)/delta;
      t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));
      if(t0>t1)return false;
    }
    return true;
  });
}

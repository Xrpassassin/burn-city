import {strikeVehicleWear,tirePerformance} from './city-vehicle-wear.mjs';
// Local driving sandbox; no peer, NPC, inventory or combat authority.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const LOANERS=Object.freeze([
 Object.freeze({name:'Comet hatchback',type:1,len:3.7,width:1.72,max:20,accel:8.5,turn:2.3,body:78,color:0x7ed0dd}),
 Object.freeze({name:'Ember sedan',type:0,len:4.3,width:1.8,max:25,accel:6.8,turn:1.8,body:92,color:0xda7844}),
 Object.freeze({name:'Mesa SUV',type:2,len:4.6,width:1.9,max:19,accel:6,turn:1.6,body:115,color:0x789677}),
 Object.freeze({name:'Forge pickup',type:3,len:5.2,width:1.95,max:17,accel:5.4,turn:1.44,body:135,color:0xb9bcd1}),
 Object.freeze({name:'Harbor cargo van',type:4,len:5.05,width:2.02,max:16,accel:5.1,turn:1.38,body:125,color:0xced2bf}),
 Object.freeze({name:'Metro taxi',type:5,len:4.42,width:1.83,max:22,accel:6.3,turn:1.74,body:102,color:0xe8b944}),
 Object.freeze({name:'Atlas box truck',type:6,len:6.72,width:2.48,max:14,accel:3.8,turn:1.07,body:185,color:0x9daab8}),
 Object.freeze({name:'Crosstown bus',type:7,len:9.1,width:2.49,max:13,accel:3.25,turn:.81,body:220,color:0x669b9c})
]);

// Chassis probes along the full length; the same footprint gates driving, parking and recall.
function poseContact(car,x,z,yaw,hit) {
 const r=car.spec.width/2+.10;
 const end=car.spec.len/2-r+.10;
 const n=Math.max(3,2*Math.ceil(end/(r*.45))+1);
 const sx=Math.sin(yaw),sz=Math.cos(yaw);
 for(let i=0;i<n;i++){
  const m=end*(1-2*i/(n-1)),px=x+sx*m,pz=z+sz*m;
  const contact=hit(px,pz,r);
  if(contact)return {contact,m,px,pz,r};
 }
 return null;
}
export function poseClear(car,x,z,yaw,hit) {return !poseContact(car,x,z,yaw,hit);}

// Outward normal of an oriented obstacle. Relative velocity is supplied by traffic only.
export function boxContact(dx,dz,fx,fz,width,length,r){
 const side=dx*fz-dz*fx,along=dx*fx+dz*fz;
 let u=side-clamp(side,-width/2,width/2),v=along-clamp(along,-length/2,length/2);
 if(u*u+v*v>=r*r)return null;
 if(u===0&&v===0){
  if(width/2-Math.abs(side)<length/2-Math.abs(along))u=Math.sign(side)||1;
  else v=Math.sign(along)||1;
 }
 const d=Math.hypot(u,v);
 return {nx:(u*fz+v*fx)/d,nz:(-u*fx+v*fz)/d};
}
export function stepLoaner(car,dt,throttle,steer,hit) {
 if (!Number.isFinite(dt)||dt<=0||car.body<=0) return false;
 dt=Math.min(.1,dt);
 car.scrapeCooldown=Math.max(0,(car.scrapeCooldown||0)-dt);
 const t=clamp(Number.isFinite(throttle)?throttle:0,-1,1);
 const s=clamp(Number.isFinite(steer)?steer:0,-1,1);
 const spec=car.spec, health=clamp(car.body/spec.body,0,1);
 const tires=car.wear?tirePerformance(car.wear):null;
 const limit=spec.max*(.42+.58*health)*(tires?.speed??1);
 if(Math.abs(t)<.06) car.speed*=Math.exp(-3.5*dt);
 else if(car.speed*t<-.1) car.speed+=Math.sign(t)*Math.min(Math.abs(car.speed),17*Math.abs(t)*dt);
 else car.speed+=t*spec.accel*(.5+.5*health)*dt;
 car.speed=clamp(car.speed,-limit*.28,limit);
 if(Math.abs(car.speed)<.035){car.speed=0;return false;}
 // Chassis faces local +Z, so driver/camera right is (-cos(yaw), +sin(yaw)).
 // Positive input (D / right stick) must decrease yaw. Reverse naturally
 // reverses the nose rotation; existing tire drift stays in world-yaw space.
 const turn=((-s*spec.turn*(tires?.turn??1))+(tires?.pull??0))*Math.sign(car.speed)*Math.min(1,Math.abs(car.speed)/3.6)*dt;
 const slices=Math.max(1,Math.ceil(Math.abs(car.speed)*dt/.32),Math.ceil(Math.abs(turn)/.09));
 const distance=car.speed*dt/slices;
 for(let i=0;i<slices;i++){
  const yaw=car.yaw+turn/slices,x=car.x+Math.sin(yaw)*distance,z=car.z+Math.cos(yaw)*distance;
  const probe=poseContact(car,x,z,yaw,hit);
  if(probe){
   const {contact,m,px,pz}=probe;
   const fx=Math.sin(yaw),fz=Math.cos(yaw);
   const hard=contact!==true&&Number.isFinite(contact.nx)&&Number.isFinite(contact.nz);
   const ux=hard?contact.nx:-Math.sign(car.speed)*fx,uz=hard?contact.nz:-Math.sign(car.speed)*fz;
   const h=dt/slices;
   const vx=(px-car.x-Math.sin(car.yaw)*m)/h-(contact.vx||0);
   const vz=(pz-car.z-Math.cos(car.yaw)*m)/h-(contact.vz||0);
   const normal=Math.max(0,-(vx*ux+vz*uz));
   const tangent=Math.abs(vx*uz-vz*ux);
   const boundary=contact.boundary===true;
   const scrape=normal<4&&tangent>=4;
   const damage=boundary?0:Math.min(car.body,Math.round(
    .115*Math.max(0,normal-2)**2+(car.scrapeCooldown>0?0:.22*Math.max(0,tangent-4))));
   if(scrape&&damage)car.scrapeCooldown=.24;
   // Contact is measured against the actual surface, not merely the direction of travel.
   const relFront=-(ux*fx+uz*fz),relRight=-(ux*fz-uz*fx);
   const zone=Math.abs(relFront)>=Math.abs(relRight)?(relFront>=0?0:1):(relRight>=0?2:3);
   if(damage){
    car.body-=damage;
    if(car.wear)strikeVehicleWear(car,{normal,relRight,along:m});
    const zones=car.damageZones??=[0,0,0,0];
    zones[zone]=clamp(zones[zone]+damage/Math.min(46,spec.body*.48),0,1);
   }
   car.lastImpact={kind:boundary?'edge':normal>=8?'crash':tangent>=4?'scrape':'bump',zone,damage,normal,x:px-ux*probe.r,z:pz-uz*probe.r,nx:ux,nz:uz};
   // Permit glancing contact to slide along the surface only if the full next pose is clear.
   if(hard&&!boundary&&car.body>0&&normal<6&&tangent>2&&Math.abs(car.speed)>2){
    const dn=(x-car.x)*ux+(z-car.z)*uz;
    const sx=x-Math.min(0,dn)*ux+ux*.015,sz=z-Math.min(0,dn)*uz+uz*.015;
    if(poseClear(car,sx,sz,car.yaw,hit)){
     car.x=sx;car.z=sz;car.speed*=damage ? .83 : .94;return true;
    }
   }
   car.speed=0;
   return true;
  }
  car.x=x;car.z=z;car.yaw=yaw;
 }
 return false;
}

// The existing exit speed restriction is also the HUD's readiness cue.
// Forward or reverse: the actual exit action remains locked above 1 m/s.
export const loanerNeedsBrake = speed => Math.abs(speed)>1;
export const loanerExitLabel = car => (loanerNeedsBrake(car.speed)?'Brake to exit ':'Exit ')+car.spec.name;

// Keep collision-free exits slightly past the chassis, then behind/front.
export function loanerExit(car, clear) {
 const x=Math.sin(car.yaw),z=Math.cos(car.yaw), w=car.spec.width*.5+1;
 for (const [along,side] of [[0,w],[0,-w],[-car.spec.len*.5-1,0],[car.spec.len*.5+1,0],[0,w+1],[0,-w-1]]) {
  const px=car.x+x*along+z*side,pz=car.z+z*along-x*side;
  if(clear(px,pz))return {x:px,z:pz};
 }
 return null;
}

// Recall searches existing curb poses; it does not move the walker or repair the car.
export function chooseRecallBay(car, player, bays, hit, exitClear) {
 if(!car||car.body<=0||Math.abs(car.speed)>.1)return null;
 const sorted=bays.map(q=>({q,d:Math.hypot(q.x-player.x,q.z-player.z)}))
   .filter(({q,d})=>Number.isFinite(q.yaw)&&d>=4&&d<=28).sort((a,b)=>a.d-b.d);
 for(const {q,d} of sorted){
  if(![0,1,2,3].every(m=>poseClear(car,q.x+Math.sin(q.yaw)*m,q.z+Math.cos(q.yaw)*m,q.yaw,hit)))continue;
  if(!loanerExit({...car,...q},exitClear))continue;
  return {x:q.x,z:q.z,yaw:q.yaw,d};
 }
 return null;
}

// Chase camera (GTA-style): it pulls back as the car speeds up, and when a building would sit
// between the car and the camera it slides in only as far as needed (no jump to a fixed close
// spot) and rises a little to look over the roof line. Pure, node-tested; `?chasecam=classic`
// keeps the old fixed 6.5 m / 2 m switch in city-loaners.mjs.
export const CHASE_CAM=Object.freeze({near:6.5,far:9,fullSpeed:28,min:2,height:3.4,blockedHeight:5.1,inRate:20,outRate:3});
export function chaseCamBack(speed){
 const k=Math.min(1,Math.abs(Number(speed)||0)/CHASE_CAM.fullSpeed);
 return CHASE_CAM.near+(CHASE_CAM.far-CHASE_CAM.near)*k*k*(3-2*k);
}
// clearAt(d) -> true when the camera spot d metres behind the car is free. At most 4 probes.
export function fitChaseCam(want,clearAt){
 if(clearAt(want))return want;
 let lo=CHASE_CAM.min,hi=want;
 for(let i=0;i<3;i++){const mid=(lo+hi)/2;if(clearAt(mid))lo=mid;else hi=mid;}
 return lo;
}
// Ease the camera distance: pull in fast (never through a wall), ease back out slowly (no pop).
export function easeChaseCam(cur,target,dt){
 if(!Number.isFinite(cur))return target;
 const rate=target<cur?CHASE_CAM.inRate:CHASE_CAM.outRate;
 return cur+(target-cur)*(1-Math.exp(-rate*Math.max(0,dt)));
}
// The camera trails its target a little at speed, so probe from where it actually is (up to 3 m
// past the wanted spot) and clamp it there: the lag must never carry it into a wall either.
export function chaseCamReach(want,along){return Math.min(want+3,Math.max(want,Number(along)||0));}
export function chaseCamHeight(dist,want){
 const span=Math.max(1e-3,want-CHASE_CAM.min),t=Math.max(0,Math.min(1,(want-dist)/span));
 return CHASE_CAM.height+(CHASE_CAM.blockedHeight-CHASE_CAM.height)*t;
}

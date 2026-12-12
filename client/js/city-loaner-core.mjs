// Local driving sandbox; no peer, NPC, inventory or combat authority.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const LOANERS=Object.freeze([
 Object.freeze({name:'Comet hatchback',type:1,len:3.7,width:1.72,max:20,accel:8.5,turn:2.3,body:78,color:0x7ed0dd}),
 Object.freeze({name:'Ember sedan',type:0,len:4.3,width:1.8,max:25,accel:6.8,turn:1.8,body:92,color:0xda7844}),
 Object.freeze({name:'Mesa SUV',type:2,len:4.6,width:1.9,max:19,accel:6,turn:1.6,body:115,color:0x789677}),
 Object.freeze({name:'Forge pickup',type:3,len:5.2,width:1.95,max:17,accel:5.4,turn:1.44,body:135,color:0xb9bcd1})
]);

export function poseClear(car, x, z, yaw, hit) {
 const r=car.spec.width/2+.13, end=car.spec.len/2-r+.14;
 const sx=Math.sin(yaw)*end,sz=Math.cos(yaw)*end;
 return !hit(x-sx,z-sz,r)&&!hit(x,z,r)&&!hit(x+sx,z+sz,r);
}
export function stepLoaner(car,dt,throttle,steer,hit) {
 if (!Number.isFinite(dt)||dt<=0||car.body<=0) return false;
 dt=Math.min(.1,dt);
 const t=clamp(Number.isFinite(throttle)?throttle:0,-1,1);
 const s=clamp(Number.isFinite(steer)?steer:0,-1,1);
 const spec=car.spec, health=clamp(car.body/spec.body,0,1);
 const limit=spec.max*(.42+.58*health);
 if(Math.abs(t)<.06) car.speed*=Math.exp(-3.5*dt);
 else if(car.speed*t<-.1) car.speed+=Math.sign(t)*Math.min(Math.abs(car.speed),17*Math.abs(t)*dt);
 else car.speed+=t*spec.accel*(.5+.5*health)*dt;
 car.speed=clamp(car.speed,-limit*.28,limit);
 if(Math.abs(car.speed)<.035){car.speed=0;return false;}
 const turn=s*spec.turn*Math.sign(car.speed)*Math.min(1,Math.abs(car.speed)/3.6)*dt;
 const slices=Math.max(1,Math.ceil(Math.abs(car.speed)*dt/.32),Math.ceil(Math.abs(turn)/.09));
 const distance=car.speed*dt/slices;
 for(let i=0;i<slices;i++){
  const yaw=car.yaw+turn/slices,x=car.x+Math.sin(yaw)*distance,z=car.z+Math.cos(yaw)*distance;
  if(!poseClear(car,x,z,yaw,hit)){
   const impact=Math.abs(car.speed);
   if(impact>3.1)car.body=Math.max(0,car.body-Math.round((impact-3.1)*2.15));
   car.speed=0;
   return true;
  }
  car.x=x;car.z=z;car.yaw=yaw;
 }
 return false;
}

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

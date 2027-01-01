// Original deterministic, cosmetic nearshore waterbirds. No AI/physics,
// multiplayer identity, boat or economy changes. Local shoreline certificate
// uses actual Estates lake geometry, independent of raised bridge queries.
export const WATERBIRD_BUDGET=Object.freeze({low:{gull:1,duck:2},medium:{gull:3,duck:3},high:{gull:4,duck:4}});
export const waterbirdsEnabled=(query,city)=>city==='xrpl'&&!query.has('nobirds')&&query.get('estateswaterbirds')!=='0';
const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=t=>t*t*(3-2*t),mix=(a,b,t)=>a+(b-a)*t;
const fract=x=>x-Math.floor(x);
const CYCLES=Object.freeze({
 gull:Object.freeze([{start:0,end:.42,a:1.65,b:1.65,mode:'cruise',ha:1,hb:1},{start:.42,end:.60,a:1.65,b:.23,mode:'landing',ha:1,hb:0},{start:.60,end:.80,a:.23,b:.23,mode:'swimming',ha:0,hb:0},{start:.80,end:1,a:.23,b:1.65,mode:'takeoff',ha:0,hb:1}]),
 duck:Object.freeze([{start:0,end:.55,a:.20,b:.20,mode:'swimming',ha:0,hb:0},{start:.55,end:.69,a:.20,b:1.7,mode:'takeoff',ha:0,hb:1},{start:.69,end:.87,a:1.7,b:1.7,mode:'cruise',ha:1,hb:1},{start:.87,end:1,a:1.7,b:.20,mode:'landing',ha:1,hb:0}])
});
// Integral of a smoothstep speed ramp: continuous position and velocity
// across stage edges and the cycle boundary; no state snapping.
const integral=(s,f)=>((s.end-s.start)*(s.a*f+(s.b-s.a)*(f*f*f-.5*f*f*f*f)));
function phaseAt(kind,t){
 const segments=CYCLES[kind],s=segments.find(x=>t>=x.start&&t<x.end)||segments.at(-1),f=clamp((t-s.start)/(s.end-s.start),0,1);
 const total=segments.reduce((n,x)=>n+integral(x,1),0);let traveled=0;for(const x of segments){if(x===s)break;traveled+=integral(x,1);}
 traveled+=integral(s,f);return {mode:s.mode,progress:f,flight:mix(s.ha,s.hb,smooth(f)),angle:traveled/total*TAU};
}
function world(frame,u,v){return {x:frame.base.x+frame.side.x*u+frame.dir.x*v,z:frame.base.z+frame.side.z*u+frame.dir.z*v};}
const finiteFrame=f=>f&&[f.base?.x,f.base?.z,f.side?.x,f.side?.z,f.dir?.x,f.dir?.z,f.waterY].every(Number.isFinite)&&Math.abs(Math.hypot(f.side.x,f.side.z)-1)<.002&&Math.abs(Math.hypot(f.dir.x,f.dir.z)-1)<.002&&Math.abs(f.side.x*f.dir.x+f.side.z*f.dir.z)<.002;
export function waterbirdTrackClear(track,frame,isWater,isBlocked){
 if(!finiteFrame(frame)||!track||![track.u,track.v,track.ru,track.rv].every(Number.isFinite)||track.ru<=0||track.rv<=0||typeof isWater!=='function'||typeof isBlocked!=='function')return false;
 // All possible water landing points remain on actual water, in separate
 // lateral shoreline strips. No track comes within 5m of the optional
 // promenade foundation or within 10m of the central boat lane.
 for(let i=0;i<96;i++){const a=i/96*TAU,u=track.u+Math.cos(a)*track.ru,v=track.v+Math.sin(a)*track.rv;
  if(Math.abs(u)<13.6||v<10||v>32)return false;
  for(const [du,dv] of [[0,0],[.8,0],[-.8,0],[0,.8],[0,-.8]]){const w=world(frame,u+du,v+dv);if(!isWater(w.x,w.z)||isBlocked(w.x,w.z))return false;}
 }
 return true;
}
export function planWaterbirdFlocks({frame,tier='medium',isWater,isBlocked,seed=4181}={}){
 if(!finiteFrame(frame)||typeof isWater!=='function'||typeof isBlocked!=='function')return [];
 const budget=WATERBIRD_BUDGET[tier]||WATERBIRD_BUDGET.medium;let s=seed>>>0;const rnd=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
 const result=[];
 for(const kind of ['gull','duck'])for(let i=0;i<budget[kind];i++){
  const sign=(kind==='gull'?i%2:1-i%2)?1:-1,sideRank=Math.floor(i/2),phase=(i/budget[kind]+(kind==='gull'?.12:.23)+rnd()*.045)%1;
  const tr={id:kind+'-'+i,kind,u:sign*(kind==='gull'?21.8+sideRank*2.3:18.6+sideRank*3.0),v:(kind==='gull'?22.5:18.8)+sideRank*3.1,
   ru:kind==='gull'?5.5+rnd()*1.2:2.5+rnd()*.7,rv:kind==='gull'?4.8+rnd()*.8:2.8+rnd()*.8,
   clockwise:sign,cycle:kind==='gull'?32+rnd()*7:48+rnd()*12,phase,heading:TAU*rnd(),height:kind==='gull'?3.8+rnd()*1.6:1.8+rnd()*1.0,
   draft:kind==='gull'?.108:.120,immersion:kind==='gull'?.028:.025,scale:.92+rnd()*.16,flapPhase:rnd()*TAU};
  // Try one slightly more lateral substitute if a particular nearshore
  // location is invalid; never move into dry ground or the central channel.
  let chosen=null;for(const shift of [0,2.1,4.2]){const a={...tr,u:tr.u+sign*shift};if(waterbirdTrackClear(a,frame,isWater,isBlocked)){chosen=a;break;}}
  if(chosen)result.push(Object.freeze(chosen));
 }
 return Object.freeze(result);
}
function at(track,frame,t){
 const phase=fract(t/track.cycle+track.phase),s=phaseAt(track.kind,phase),a=track.heading+track.clockwise*s.angle*2,u=track.u+Math.cos(a)*track.ru,v=track.v+Math.sin(a)*track.rv,xy=world(frame,u,v);
 const bob=(.012*Math.sin(t*1.8+track.flapPhase))*(1-s.flight);
 const rise=track.height*s.flight+(.26*Math.sin(a*2+track.flapPhase))*s.flight;
 const immersion=track.immersion*track.scale*(1-s.flight);
 return {...xy,u,v,y:frame.waterY+track.draft*track.scale-immersion+bob+rise,flight:s.flight,mode:s.mode,progress:s.progress,phase};
}
export function sampleWaterbird(track,frame,t){
 if(!finiteFrame(frame)||!track||!Number.isFinite(t)||!CYCLES[track.kind]||![track.u,track.v,track.ru,track.rv,track.phase,track.cycle,track.heading,track.clockwise,track.height,track.draft,track.immersion,track.scale,track.flapPhase].every(Number.isFinite)||track.cycle<=0||track.scale<=0)return null;
 const a=at(track,frame,t),prev=at(track,frame,t-.025),next=at(track,frame,t+.025);
 const dx=next.x-prev.x,dz=next.z-prev.z,dy=next.y-prev.y,velocity=Math.hypot(dx,dz)/.05,yaw=Math.atan2(dx,dz);
 const flight=a.flight,kind=track.kind,glide=kind==='gull'&&a.mode==='cruise'?(Math.sin(t*.58+track.flapPhase)>.1):false;
 // Wings fold gradually against the flanks on water; powered takeoff and
 // landing use stronger strokes than steady flight. No synchronized flock.
 const fold=1-smooth(clamp(flight*3.6,0,1)),flapHz=kind==='gull'?2.8:5.1,
 intensity=(1-fold)*(glide?.05:a.mode==='takeoff'?.80:a.mode==='landing'?.62:.48),
 flap=Math.sin(t*TAU*flapHz+track.flapPhase)*intensity+(glide?.08:0);
 return {...a,yaw,pitch:clamp(-Math.atan2(dy,Math.hypot(dx,dz)),-.30,.30)*flight,roll:track.clockwise*flight*.14*(glide?1:.65),fold,flap,glide,velocity,scale:track.scale};
}

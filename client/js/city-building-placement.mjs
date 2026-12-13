// Data-only city block placement. Renderer and future room collision maps can
// run the same placement without importing Three.js or a DOM.
const rng=seed=>()=> (seed=(seed*1664525+1013904223)>>>0)/4294967296;
const awayFromPark=(park,x,z,w)=>!park||Math.abs(x-park.x)>=park.hx+w+2||Math.abs(z-park.z)>=park.hz+w+2;
const clearOf=(colliders,x,z,w)=>!colliders.some(c=>Math.hypot(c.x-x,c.z-z)<c.r+w+2);
const HB=[.1,.16,.24,.34,.46,.6];

export function placeDistrictBuildings(n,{colliders,poolSegs,segD,onRoad,park,densityScale,emit}){
 const act=n.active!=null?n.active:n.holders!=null?n.holders/10:0,dens=Math.min(1,Math.log10(1+act)/3.3);
 const add=(s)=>{emit(s);colliders.push({x:s.x,z:s.z,r:s.w*1.02,h:s.h});};
 let holders=0;
 if(n.top&&n.top.length&&!n.minor){
  const count=n.top.length;
  n.top.forEach(([b,role],j)=>{
   for(let tr=0;tr<8;tr++){
    const a=(j+tr*.37)/count*Math.PI*2+.3,bw=1.6+b*.35;
    const r=Math.max(n.w*2.9,n.w*2.05+bw*1.02+2.2)+(j%2)*4.5+tr*1.5;
    const x=n.pos.x+Math.cos(a)*r,z=n.pos.z+Math.sin(a)*r;
    if(poolSegs.some(([p,q])=>segD(x,z,p,q)<bw+2)||onRoad(x,z,bw*1.02+1)||!clearOf(colliders,x,z,bw))continue;
    add({x,z,w:bw,h:4+n.h*HB[b],rot:a,holder:{b,role,j}});holders++;break;
   }
  });
 }
 const cap=Math.round((n.name==='XRP'?70:n.minor?Math.min(14,2+12*dens):Math.min(56,8+48*dens))*densityScale*(holders?.6:1));
 const rnd=rng([...n.name].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7));
 const span=(n.distR-n.w*2.5-2)*(1-.35*dens);
 for(let i=0,tries=0;i<cap&&tries<cap*12;tries++){
  const a=rnd()*Math.PI*2,r0=n.w*2.5+rnd()*span;
  const w=1.1+rnd()*(n.minor?1.4:2.4),h=3+Math.pow(rnd(),1.6)*n.h*(n.minor?.5:holders?.22:.55);
  const r=Math.max(r0,n.w*2.05+w*1.02+2.2),x=n.pos.x+Math.cos(a)*r,z=n.pos.z+Math.sin(a)*r;
  if(!awayFromPark(park,x,z,w)||Math.abs(Math.hypot(x,z)-81)<9||
    poolSegs.some(([p,q])=>segD(x,z,p,q)<w+2.2)||onRoad(x,z,w*1.02+1)||!clearOf(colliders,x,z,w))continue;
  add({x,z,w,h,rot:rnd()*Math.PI});i++;
 }
 return dens;
}

export function placeStreetInfill({colliders,streets,poolSegs,segD,hubs,districtRadius,maxRadius,cap,park,inLake,emit}){
 const rnd=rng(90210);
 const streetDistance=(s,x,z)=>s.type==='ring'?Math.abs(Math.hypot(x-s.c.x,z-s.c.z)-s.r):segD(x,z,s.a,s.b);
 let placed=0;
 for(let tries=0;tries<cap*17&&placed<cap;tries++){
  const a=rnd()*6.2832,r=95+Math.sqrt(rnd())*(maxRadius-95),x=Math.cos(a)*r,z=Math.sin(a)*r;
  const ds=streets.reduce((m,s)=>Math.min(m,streetDistance(s,x,z)),1e9),w=1.6+rnd()*2.6;
  if(ds>34&&rnd()<.85)continue;
  if(ds<4.8+w*1.02+1||hubs.some(n=>Math.hypot(x-n.pos.x,z-n.pos.z)<(districtRadius(n))+(w+2)))continue;
  if(poolSegs.some(([p,q])=>segD(x,z,p,q)<w+2.2)||!clearOf(colliders,x,z,w)||
     !awayFromPark(park,x,z,w)||inLake(x,z,w*1.2+3))continue;
  const near=Math.max(0,1-ds/34),h=3.5+Math.pow(rnd(),1.8)*(10+22*near)*(1-.45*(r-95)/(maxRadius-95+1));
  let rot=rnd()*Math.PI,best=1e9;
  for(const s of streets){
   const d=streetDistance(s,x,z);
   if(d<best){best=d;rot=s.type==='ring'?Math.atan2(z-s.c.z,x-s.c.x):Math.atan2(s.b.x-s.a.x,s.b.z-s.a.z);}
  }
  emit({x,z,w,h,rot,palette:(rnd()*8)|0,shade:.8+rnd()*.3});
  colliders.push({x,z,r:w*1.02,h});placed++;
 }
 return placed;
}

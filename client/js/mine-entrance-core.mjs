import {buildMineRock,mineRockCollider} from './mine-rock-facade.mjs';
import {XRPL_LAKE_PREFERENCE} from './city-fixed-geography.mjs';
// Deterministic, non-overlapping walk-up site; no mutation, no random placement.
export const ROAD_HALF=4.8;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function roadDistance(p,s){
 if(s.type==='ring')return Math.abs(dist(p,s.c)-s.r);
 const dx=s.b.x-s.a.x,dz=s.b.z-s.a.z,l=dx*dx+dz*dz;
 const t=l?Math.max(0,Math.min(1,((p.x-s.a.x)*dx+(p.z-s.a.z)*dz)/l)):0;
 return Math.hypot(p.x-s.a.x-t*dx,p.z-s.a.z-t*dz);
}
export function connectedRoads(streets){
 const linked=new Set(streets.map((s,i)=>s.type==='ring'&&dist(s.c,{x:0,z:0})<2&&Math.abs(s.r-62)<3?i:-1).filter(i=>i>=0));
 let changed=true;
 while(changed){changed=false;for(let i=0;i<streets.length;i++){if(linked.has(i))continue;
 const a=streets[i];for(const j of linked){const b=streets[j];
 if((a.type==='line'&&[a.a,a.b].some(p=>roadDistance(p,b)<2))||
 (b.type==='line'&&[b.a,b.b].some(p=>roadDistance(p,a)<2))){linked.add(i);changed=true;break;}
 }}}
 return linked;
}
export function pickMineSite({streets,colliders,props,park,isWet=()=>false,estate,prefer={x:210,z:170},exclude=()=>false}){
 const obstacles=[...colliders.filter(c=>c.r>0),...(props?.items||[]).map(([x,z,r])=>({x,z,r:Math.max(.15,r)})),...(props?.lights||[]).map(([x,z])=>({x,z,r:.35}))];
 const clear=(p,r,skip=-1)=>{
 if(exclude(p,r))return false;
 if(obstacles.some(o=>dist(p,o)<r+o.r+.45))return false;
 if(streets.some((s,i)=>i!==skip&&roadDistance(p,s)<ROAD_HALF+r))return false;
 if(park&&Math.abs(p.x-park.x)<park.hx+r&&Math.abs(p.z-park.z)<park.hz+r)return false;
 if(estate?.roadO&&estate?.dir){const dx=p.x-estate.roadO.x,dz=p.z-estate.roadO.z,along=dx*estate.dir.x+dz*estate.dir.z,lateral=Math.abs(dx*estate.dir.z-dz*estate.dir.x);if(along>-r-2&&along<estate.roadLen+r&&lateral<7.5+r)return false;}
 if(estate?.beach?.contains?.(p.x,p.z,r)||estate?.inLake?.(p.x,p.z,r)||estate?.inCityIsland?.(p.x,p.z))return false;
 for(let i=0;i<12;i++){const a=i*Math.PI/6;if(isWet(p.x+r*Math.cos(a),p.z+r*Math.sin(a)))return false;}
 return !isWet(p.x,p.z);
 };
 const results=[];
 for(const i of connectedRoads(streets)){
 const s=streets[i],length=s.type==='ring'?2*Math.PI*s.r:dist(s.a,s.b),n=Math.ceil(length/7);
 for(let k=0;k<n;k++){const t=(k+.5)/n;let road,normal;
 if(s.type==='ring'){const a=t*Math.PI*2;normal={x:Math.cos(a),z:Math.sin(a)};road={x:s.c.x+s.r*normal.x,z:s.c.z+s.r*normal.z};}
 else {if(t*length<12||(1-t)*length<12)continue;const dx=(s.b.x-s.a.x)/length,dz=(s.b.z-s.a.z)/length;normal={x:-dz,z:dx};road={x:s.a.x+t*(s.b.x-s.a.x),z:s.a.z+t*(s.b.z-s.a.z)};}
 for(const sign of [1,-1])for(const radius of [13,11])for(const gap of [8,12,16]){
 const nx=normal.x*sign,nz=normal.z*sign,at=d=>({x:road.x+nx*d,z:road.z+nz*d});
 const center=at(ROAD_HALF+gap+radius),front={x:-nx,z:-nz};
 if(dist(center,{x:0,z:0})<120||dist(center,{x:0,z:0})>315||Math.abs(center.z)>285||!clear(center,radius+1.8))continue;
 const walkStart=at(ROAD_HALF),mouth=at(ROAD_HALF+gap-.15),approach=at(ROAD_HALF+gap-2.2),path=[];
 let open=true;
 for(let d=ROAD_HALF;d<=ROAD_HALF+gap-.2;d+=.75){const p=at(d);if(!clear(p,1.55,i)){open=false;break;}if(d>=ROAD_HALF+2)path.push({...p,r:1.2,h:0});}
 if(!open||!clear(approach,1.55,i))continue;
 results.push({center,front,road,walkStart,mouth,approach,radius,gap,yaw:Math.atan2(front.x,front.z),roadIndex:i,path,
 score:dist(center,prefer)+(13-radius)*12+gap*.3});
 }}}
 results.sort((a,b)=>a.score-b.score||a.roadIndex-b.roadIndex||a.center.x-b.center.x||a.center.z-b.center.z);
 return results[0]||null;
}
export function entranceDistance(site,p){
 if(!site||!Number.isFinite(p.y)||Math.abs(p.y)>.25)return Infinity;
 const dx=p.x-site.center.x,dz=p.z-site.center.z,forward=dx*site.front.x+dz*site.front.z,side=dx*site.front.z-dz*site.front.x;
 if(forward<site.radius+.7||Math.abs(side)>1.8)return Infinity;
 const d=dist(p,site.approach);return d<=2.4?d:Infinity;
}
export function mountainColliders(site,surface=buildMineRock(site.radius).surface){
 return [mineRockCollider({...site,yaw:site.yaw??0},surface)];
}

// The early site depends only on the canonical roads, full-size launchpad
// keep-out, tower colliders, skatepark, and deterministic lake frame.
// It deliberately stays behind the city relative to the lake and highway.
export function canonicalMineSite({streets,colliders,launchpad,park,lakeAngle=XRPL_LAKE_PREFERENCE,inLake}){
 const dir={x:Math.cos(lakeAngle),z:Math.sin(lakeAngle)},lights=[];
 // Same deterministic pole positions as the actual street renderer. No quality
 // density or random scenery is consulted.
 for(const s of streets){
  const length=s.type==='ring'?2*Math.PI*s.r:dist(s.a,s.b),count=Math.round(length/16);
  for(let i=0;i<count;i++){
   const u=i/count;let p;
   if(s.type==='ring')p={x:s.c.x+Math.cos(u*6.283)*(s.r+4.4),z:s.c.z+Math.sin(u*6.283)*(s.r+4.4)};
   else if(length>0)p={x:s.a.x+(s.b.x-s.a.x)*u+(s.b.z-s.a.z)/length*4.4,z:s.a.z+(s.b.z-s.a.z)*u-(s.b.x-s.a.x)/length*4.4};
   if(p&&!streets.some(r=>roadDistance(p,r)<ROAD_HALF-2))lights.push([p.x,p.z]);
  }
 }
 const canonical=colliders.filter(c=>c.node);
 if(launchpad)canonical.push({x:launchpad.x,z:launchpad.z,r:42,h:0});
 return pickMineSite({streets,colliders:canonical,props:{lights},park,estate:{inLake},isWet:inLake,
 prefer:{x:-230*dir.x,z:-230*dir.z},
 exclude:(p,r)=>p.x*dir.x+p.z*dir.z+r> -20});
}
// Reservations are scenery keep-outs only, never physical player collision.
// Late actual collision and render use the exact same chosen site.
export function reserveMineSite(site,colliders){
 if(!site)return [];
 const reservations=[{...site.center,r:site.radius+.8,h:0},...site.path];
 colliders.push(...reservations);return reservations;
}
export function releaseMineReservations(colliders,reservations){
 for(const c of reservations){const i=colliders.indexOf(c);if(i!==-1)colliders.splice(i,1);}
}
// Fail closed on any unexpected late obstruction rather than selecting another
// quality-specific site or leaving an invisible mountain collider.
export function validateMineSite(site,{streets,colliders,reservations,estate,isWet,props}){
 if(!site)return false;
 const own=new Set(reservations),others=colliders.filter(c=>!own.has(c)&&c.r>0);
 const path=[site.walkStart,...site.path,site.approach];
 const test=(p,r,ignoreRoad=-1)=>{
  if(others.some(o=>dist(p,o)<r+o.r+.1))return false;
  if(streets.some((s,i)=>i!==ignoreRoad&&roadDistance(p,s)<ROAD_HALF+r))return false;
  if(estate?.inLake?.(p.x,p.z,r)||estate?.beach?.contains?.(p.x,p.z,r)||estate?.inCityIsland?.(p.x,p.z))return false;
  if(estate?.roadO&&estate.dir){const dx=p.x-estate.roadO.x,dz=p.z-estate.roadO.z,a=dx*estate.dir.x+dz*estate.dir.z,l=Math.abs(dx*estate.dir.z-dz*estate.dir.x);if(a>-r-2&&a<estate.roadLen+r&&l<7.5+r)return false;}
  if((props?.items||[]).some(([x,z,rr])=>dist(p,{x,z})<r+Math.max(.15,rr)))return false;
  if((props?.lights||[]).some(([x,z])=>dist(p,{x,z})<r+.35))return false;
  return !isWet(p.x,p.z);
 };
 return test(site.center,site.radius+.65)&&path.every(p=>test(p,1.05,site.roadIndex));
}

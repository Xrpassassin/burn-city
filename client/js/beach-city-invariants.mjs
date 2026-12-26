// Partial, renderer-free reconstruction of the public XRPL city's real
// geography from published server snapshots. No client positions or quality
// claims are used. This is an audit/building block, NOT movement authority.
import {rawCityGeography} from './city-layout-core.mjs';
import {placeDistrictBuildings,placeStreetInfill} from './city-building-placement.mjs';
import {openLots} from './launchpad-core.mjs';
import {safeTokenName} from './safe-html.mjs';
import {beachLakeFrame} from './beach-layout-core.mjs';
import {canonicalMineSite,reserveMineSite} from './mine-entrance-core.mjs';
import {XRPL_LAKE_PREFERENCE,XRPL_LAUNCHPAD_CENTER,XRPL_SKATEPARK,launchpadKeepOutRadius} from './city-fixed-geography.mjs';

export const BEACH_CITY_INVARIANT_VERSION=1;
// Independently reconstruct all supported renderer density profiles; a caller
// may not pick a smaller collision set by claiming a particular graphics tier.
export const BEACH_CITY_TIERS=Object.freeze({low:Object.freeze({density:.3,infill:160,lotCap:4}),medium:Object.freeze({density:.6,infill:520,lotCap:8}),high:Object.freeze({density:1,infill:1000,lotCap:8}),highMobile:Object.freeze({density:.8,infill:1000,lotCap:8})});
const coord=p=>({x:p.x,z:p.z});
const segD=(x,z,p,q)=>{const dx=q.x-p.x,dz=q.z-p.z,l=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/l));return Math.hypot(p.x+u*dx-x,p.z+u*dz-z);};
const circle=c=>({x:c.x,z:c.z,r:c.r,h:c.h});
const nodeShape=n=>({name:n.name,pos:coord(n.pos),w:n.w,h:n.h,distR:n.distR,minor:!!n.minor,promoted:!!n.promoted});
const roadShape=s=>s.type==='ring'?{type:'ring',c:coord(s.c),r:s.r}:{type:'line',a:coord(s.a),b:coord(s.b),...(s.ave?{ave:s.ave}:{})};
const circleKey=c=>JSON.stringify([c.x,c.z,c.r,c.h]);

export function buildBeachCityInvariants(eco,launchpad,options={}){
  try{return derive(eco,launchpad,options);}catch{return null;}
}
function derive(eco,launchpad,{room='xrpl'}={}){
  if(room!=='xrpl'||!Array.isArray(launchpad?.lots)||!Array.isArray(launchpad?.graduated)||launchpad.lots.some(l=>!l||typeof l.ticker!=='string')||launchpad.graduated.some(t=>typeof t!=='string'))return null;
  const frame=rawCityGeography(eco);if(!frame)return null;
  const {nodes,pools,streets,DR}=frame,base=nodes.filter(n=>!n.promoted),by=new Map(nodes.map(n=>[n.name,n]));
  if(!base.length||!streets.length||!DR.size)return null;
  const park={x:XRPL_SKATEPARK.x,z:XRPL_SKATEPARK.z,hx:XRPL_SKATEPARK.hx,hz:XRPL_SKATEPARK.hz};
  const launchpadCenter={...XRPL_LAUNCHPAD_CENTER},lake=beachLakeFrame(base,[launchpadCenter],XRPL_LAKE_PREFERENCE);
  const inLake=(x,z,pad=0)=>lake.inside(x,z,lake.lakeC,pad);
  // The actual renderer includes all tower circles before launchpad/mine reserve.
  const towers=nodes.map(n=>({x:n.pos.x,z:n.pos.z,r:n.w*1.05,h:n.h*.42,node:n}));
  const mine=canonicalMineSite({streets,colliders:towers,launchpad:launchpadCenter,park,lakeAngle:XRPL_LAKE_PREFERENCE,inLake});
  const land=nodes.map(nodeShape),roads=streets.map(roadShape);
  const onRoad=(x,z,pad=0)=>streets.some(s=>(s.type==='ring'?Math.abs(Math.hypot(x-s.c.x,z-s.c.z)-s.r):segD(x,z,s.a,s.b))<4.8+pad);
  const allPools=pools.map(p=>[by.get(p.a).pos,by.get(p.b).pos]);
  const basePools=pools.filter(p=>!by.get(p.a).promoted&&!by.get(p.b).promoted).map(p=>[by.get(p.a).pos,by.get(p.b).pos]);
  const maxRadius=Math.max(...[...DR].map(([n,r])=>Math.hypot(n.pos.x,n.pos.z)+r*.9));
  const placedNames=new Set(nodes.map(n=>n.name)),ecoNodes=eco.nodes.filter(n=>placedNames.has(safeTokenName(n.name)));
  // Existing heroTower() overwrites n.top (raw holder-band array) with the
  // numeric roof height before satsFor(). Preserve the resulting effective
  // absence of holder bands; do not repair or change renderer placement here.
  const effectiveSatelliteNode=n=>({...n,top:[]});
  const tierKnown={};
  for(const [name,q] of Object.entries(BEACH_CITY_TIERS)){
    const lots=openLots(launchpad,ecoNodes,q.lotCap),colliders=towers.map(c=>({...c}));
    colliders.push({...launchpadCenter,r:launchpadKeepOutRadius(lots.length),h:0});
    const reserves=reserveMineSite(mine,colliders),fixed=colliders.map(circle);
    for(const n of base)placeDistrictBuildings(effectiveSatelliteNode(n),{colliders,poolSegs:basePools,segD,onRoad,park,densityScale:q.density,emit:()=>{}});
    placeStreetInfill({colliders,streets,poolSegs:basePools,segD,hubs:nodes,districtRadius:n=>DR.get(n)||n.distR,maxRadius,cap:q.infill,park,inLake,emit:()=>{}});
    for(const n of nodes.filter(n=>n.promoted))placeDistrictBuildings(effectiveSatelliteNode(n),{colliders,poolSegs:allPools,segD,onRoad,park,densityScale:q.density,emit:()=>{}});
    const known=colliders.map(circle);if(known.some(c=>![c.x,c.z,c.r,c.h].every(Number.isFinite)))return null;
    tierKnown[name]={lotCount:lots.length,launchpadRadius:launchpadKeepOutRadius(lots.length),mineReservations:reserves.map(circle),fixed,known};
  }
  const sets=Object.values(tierKnown).map(t=>new Set(t.known.map(circleKey))),all=Object.values(tierKnown).flatMap(t=>t.known),union=new Map(all.map(c=>[circleKey(c),c]));
  const common=[...union].filter(([k])=>sets.every(s=>s.has(k))).map(([,c])=>c);
  // Deliberately no inferred parking origin, no avatar admission, no authority
  // flag that could become true just because these deterministic sets match.
  return {version:BEACH_CITY_INVARIANT_VERSION,room,authority:false,missing:['late-decoration-colliders','current-server-vehicle-occupancy'],nodes:land,roads,park,launchpadCenter,lake:{best:lake.best,cityEdge:lake.cityEdge,lakeC:lake.lakeC,k0:lake.k0,D:lake.D,Wd:lake.Wd},mine,tierKnown,common,knownUnion:[...union.values()]};
}

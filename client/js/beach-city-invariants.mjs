// Partial, renderer-free reconstruction of the public XRPL city's real
// geography from published server snapshots. No client positions or quality
// claims are used. This is an audit/building block, NOT movement authority.
import {rawCityGeography,CORE,RING} from './city-layout-core.mjs';
import {placeDistrictBuildings,placeStreetInfill} from './city-building-placement.mjs';
import {openLots} from './launchpad-core.mjs';
import {safeTokenName} from './safe-html.mjs';
import {beachLakeFrame,buildBeachLayout,clearBeachPedestrianSegment,BEACH_LAKE_RHO_DERIVATIVE_BOUND} from './beach-layout-core.mjs';
import {preEstateSceneryEnvelopes} from './city-scenery-geography.mjs';
import {BEACH_PEDESTRIAN,certifyBeachDisplayClearance} from './beach-vehicle-clearance.mjs';
import {canonicalMineSite,reserveMineSite} from './mine-entrance-core.mjs';
import {XRPL_LAKE_PREFERENCE,XRPL_LAUNCHPAD_CENTER,XRPL_SKATEPARK,launchpadKeepOutRadius} from './city-fixed-geography.mjs';

export const BEACH_CITY_INVARIANT_VERSION=3;
// Independently reconstruct all supported renderer density profiles; a caller
// may not pick a smaller collision set by claiming a particular graphics tier.
export const BEACH_CITY_TIERS=Object.freeze({low:Object.freeze({density:.3,infill:160,lotCap:4}),medium:Object.freeze({density:.6,infill:520,lotCap:8}),high:Object.freeze({density:1,infill:1000,lotCap:8}),highMobile:Object.freeze({density:.8,infill:1000,lotCap:8})});
const coord=p=>({x:p.x,z:p.z});
const segD=(x,z,p,q)=>{const dx=q.x-p.x,dz=q.z-p.z,l=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/l));return Math.hypot(p.x+u*dx-x,p.z+u*dz-z);};
const circle=c=>({x:c.x,z:c.z,r:c.r,h:c.h});
const nodeShape=n=>({name:n.name,pos:coord(n.pos),w:n.w,h:n.h,distR:n.distR,minor:!!n.minor,promoted:!!n.promoted});
const roadShape=s=>s.type==='ring'?{type:'ring',c:coord(s.c),r:s.r}:{type:'line',a:coord(s.a),b:coord(s.b),...(s.ave?{ave:s.ave}:{})};
const circleKey=c=>JSON.stringify([c.x,c.z,c.r,c.h]);
const validCircle=c=>c&&[c.x,c.z,c.r].every(Number.isFinite)&&c.r>=0;
const placementShape=l=>({best:l.best,cityEdge:l.cityEdge,lakeC:l.lakeC,k0:l.k0,dir:l.dir,side:l.side,roadO:l.roadO,hwOff:l.hwOff,hwJoin:l.hwJoin,junction:l.junction,origin:l.origin,controlPoints:l.controlPoints,route:l.route});
// A sampled point test alone can miss a grazing circle between two samples.
// Verify the entire straight centerline against conservative physical circles,
// and the full .42m pedestrian disk against the continuous dry lake shape.
// For lake normalized vectors, norm is 1-Lipschitz; angle along any segment
// of length δ from q changes by at most δ/(|q|-δ).  rho(angle) has the shared
// derivative bound. All points of the swept disk lie within radius
// .42 + half a sample interval of one sample, so the following inequalities
// certify every point, not merely the sample coordinates. The city-island
// ellipse uses the ordinary norm Lipschitz bound in its own normalized plane.
export function certifyContinuousStaticSegment(layout,colliders,a,b){
 if(!layout?.cityIsland||!Array.isArray(colliders)||colliders.some(c=>!validCircle(c))||!a||!b||![a.x,a.z,b.x,b.z].every(Number.isFinite))return null;
 if(!clearBeachPedestrianSegment(layout,colliders,[],a,b))return null;
 const {D,Wd,lakeC,rho,loc,cityIsland}=layout,body=BEACH_PEDESTRIAN.radius,eps=1e-6,d=Math.hypot(b.x-a.x,b.z-a.z);
 if(![D,Wd,cityIsland.islandRadiusX,cityIsland.islandRadiusZ].every(n=>Number.isFinite(n)&&n>0))return null;
 const steps=Math.max(1,Math.ceil(d/.3)),reach=body+d/(2*steps)+eps,delta=reach/Math.min(D,Wd)+eps,di=reach/Math.min(cityIsland.islandRadiusX,cityIsland.islandRadiusZ)+eps;
 let water=Infinity,island=Infinity,circle=Infinity;
 for(const c of colliders)if(c.r>0)circle=Math.min(circle,segD(c.x,c.z,a,b)-c.r-body);
 if(circle<=eps)return null;
 for(let k=0;k<=steps;k++){
  const t=k/steps,[u,v]=loc(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,lakeC),x=u/Wd,z=v/D,n=Math.hypot(x,z);
  if(n<=delta)return null;
  const w=n-rho(Math.atan2(z,x))-delta*(1+BEACH_LAKE_RHO_DERIVATIVE_BOUND/(n-delta));
  const i=Math.hypot((u-cityIsland.islandX)/cityIsland.islandRadiusX,(v-cityIsland.islandZ)/cityIsland.islandRadiusZ)-1-di;
  water=Math.min(water,w);island=Math.min(island,i);
  if(!(water>eps&&island>eps))return null;
 }
 return {bodyRadius:body,waterNormalizedSlack:water,islandNormalizedSlack:island,circleClearance:circle===Infinity?null:circle};
}

// Each candidate in both existing ordered searches only becomes harder to
// accept as blockers are added. First require identical highway choice at
// the lower/upper bounds (parking search origin depends on that choice),
// then identical parking choice. The real pre-Estate collision set lies
// between common circles and union+conservative late scenery. If these
// extremes disagree, return no placement, not an invented compromise.
// This is a static geometry audit; not proof of runtime occupancy, terrain
// or synchronized resident state, and never an admission decision.
export function certifyPreEstateBeachPlacement({nodes,avoid,lakePref,common,knownUnion,envelopes}={}){
 try{
  if(!Array.isArray(nodes)||!nodes.length||!Array.isArray(avoid)||!Array.isArray(common)||!Array.isArray(knownUnion)||!Array.isArray(envelopes)||!envelopes.length||[...common,...knownUnion].some(c=>!validCircle(c))||envelopes.some(c=>!validCircle(c)||!Number.isFinite(c.searchR)||c.searchR<c.r))return null;
  const upperKeys=new Set(knownUnion.map(circleKey));if(common.some(c=>!upperKeys.has(circleKey(c))))return null;
  const inputs={nodes,avoid,lakePref},upper=knownUnion.concat(envelopes.map(c=>({x:c.x,z:c.z,r:c.searchR})));
  const lo=buildBeachLayout({...inputs,colliders:common}),hi=buildBeachLayout({...inputs,colliders:upper});
  if(!lo.placementFound||!hi.placementFound||!lo.hwJoin||lo.hwJoin!==hi.hwJoin||lo.route.length!==37||hi.route.length!==37)return null;
  if(JSON.stringify(placementShape(lo))!==JSON.stringify(placementShape(hi)))return null;
  const p=(lane,z)=>({x:hi.origin.x+hi.side.x*lane+hi.dir.x*z,z:hi.origin.z+hi.side.z*lane+hi.dir.z*z});
  const lanes=[-1.15,0,1.15].map(lane=>({lane,clearance:certifyContinuousStaticSegment(hi,upper,p(lane,2.8),p(lane,24))}));
  if(lanes.some(l=>!l.clearance))return null;
  return {scope:'pre-estate-static-placement',geometry:placementShape(hi),lowerCount:common.length,upperCount:upper.length,lanes,range:[2.8,24],authority:false};
 }catch{return null;}
}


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
  const knownUnion=[...union.values()],envelopes=preEstateSceneryEnvelopes({core:CORE,by:name=>by.get(name),ring:RING,hub:lake.hub});
  const preEstatePlacement=certifyPreEstateBeachPlacement({nodes:base,avoid:[launchpadCenter],lakePref:XRPL_LAKE_PREFERENCE,common,knownUnion,envelopes});
  // Never grant movement authority just because default static placement is
  // certified. Post-Estate props and dynamic vehicle occupancy remain unknown.
  const displayVehicles=preEstatePlacement?certifyBeachDisplayClearance(preEstatePlacement.geometry):null;
  const missing=[...(!preEstatePlacement?['pre-estate-search-agreement']:[]),...(!displayVehicles?.parkedClear||!displayVehicles?.arrivalClear?['display-vehicle-clearance']:[]),'post-estate-colliders','current-server-vehicle-occupancy'];
  return {version:BEACH_CITY_INVARIANT_VERSION,room,authority:false,missing,nodes:land,roads,park,launchpadCenter,lake:{best:lake.best,cityEdge:lake.cityEdge,lakeC:lake.lakeC,k0:lake.k0,D:lake.D,Wd:lake.Wd},mine,tierKnown,common,knownUnion,preEstateEnvelopes:envelopes,preEstatePlacement,displayVehicles};
}

// Renderer-free extraction of estate.js's actual lake/highway/public beach placement.
// This does NOT grant server authority: callers must supply the complete canonical
// city input geometry, including the launchpad avoid point and collision circles.
import { CITY_LAKE_DIMENSIONS, createEstatesCityLakeGeometry } from './estates-city-lake-geometry.mjs';
import { buildBeachAccessRoute } from './beach-traffic-route.mjs';
import { XRPL_LAKE_PREFERENCE } from './city-fixed-geography.mjs';
import {BEACH_PEDESTRIAN} from './beach-vehicle-clearance.mjs';
const point=(x=0,y=0,z=0)=>({x,y,z});
const xyz=p=>point(p.x,p.y??0,p.z);
const add=(a,b,t)=>point(a.x+b.x*t,a.y+b.y*t,a.z+b.z*t);
const sub=(a,b)=>point(a.x-b.x,a.y-b.y,a.z-b.z);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const length=p=>Math.sqrt(dot(p,p));
const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&(p.y==null||Number.isFinite(p.y));
// The lake radial multiplier is the sum of these exact three sinusoidal
// terms. Keep the arithmetic order of the existing geometry, and expose
// the derivative upper bound from the same amplitudes/frequencies.
const RHO_TERMS=Object.freeze([Object.freeze([.12,3,1.3]),Object.freeze([.07,5,.4]),Object.freeze([.035,9,2.1])]);
const lakeRho=a=>1+RHO_TERMS[0][0]*Math.sin(RHO_TERMS[0][1]*a+RHO_TERMS[0][2])+RHO_TERMS[1][0]*Math.sin(RHO_TERMS[1][1]*a+RHO_TERMS[1][2])+RHO_TERMS[2][0]*Math.sin(RHO_TERMS[2][1]*a+RHO_TERMS[2][2]);
export const BEACH_LAKE_RHO_DERIVATIVE_BOUND=RHO_TERMS.reduce((sum,[amp,freq])=>sum+amp*freq,0);

// The centripetal non-uniform cubic used in the bundled Three.js CatmullRomCurve3
// (Three.js MIT license: client/vendor/three/LICENSE). Preserve exact order of
// arithmetic, end extrapolation and division sampling, but no renderer dependency.
export function beachCurveSamples(points,steps=36){
  if(!Array.isArray(points)||points.length<2||points.some(p=>!finite(p))||!Number.isInteger(steps)||steps<1||steps>4096)return [];
  const ps=points.map(xyz),last=ps.length-1;
  const sq=(a,b)=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z;};
  function axis(a,b,c,d,s,u,v,w){let x=(b-a)/s-(c-a)/(s+u)+(c-b)/u,y=(c-b)/u-(d-b)/(u+v)+(d-c)/v;x*=u;y*=u;const c2=-3*b+3*c-2*x-y,c3=2*b-2*c+x+y,w2=w*w;return b+x*w+c2*w2+c3*(w2*w);}
  return Array.from({length:steps+1},(_,i)=>{
    const p=last*(i/steps);let j=Math.floor(p),w=p-j;if(w===0&&j===last){j=last-1;w=1;}
    const b=ps[j],c=ps[j+1],a=j>0?ps[j-1]:add(sub(ps[0],ps[1]),ps[0],1),d=j+2<ps.length?ps[j+2]:add(sub(ps[last],ps[last-1]),ps[last],1);
    let s=Math.pow(sq(a,b),.25),u=Math.pow(sq(b,c),.25),v=Math.pow(sq(c,d),.25);if(u<1e-4)u=1;if(s<1e-4)s=u;if(v<1e-4)v=u;
    return {x:axis(a.x,b.x,c.x,d.x,s,u,v,w),z:axis(a.z,b.z,c.z,d.z,s,u,v,w)};
  });
}
export function beachLakeFrame(nodes,avoid=[],lakePref){
  // Old angular search was overwritten unconditionally by this preference.
  const best=lakePref??XRPL_LAKE_PREFERENCE;
  const maxR=Math.max(0,...nodes.filter(n=>n.pos).map(n=>length(xyz(n.pos))+(n.w||6)*2));
  const dir=point(Math.cos(best),0,Math.sin(best)),side=point(-dir.z,0,dir.x),yaw=Math.atan2(dir.x,dir.z);
  const hub=nodes.filter(n=>n.pos&&!n.minor&&n.distR).sort((a,b)=>dot(xyz(b.pos),dir)-dot(xyz(a.pos),dir))[0];
  const cityEdge=hub?add(point(hub.pos.x,0,hub.pos.z),dir,hub.distR*.98):point(dir.x*maxR,dir.y*maxR,dir.z*maxR);
  const D=CITY_LAKE_DIMENSIONS.depthRadius,Wd=CITY_LAKE_DIMENSIONS.widthRadius,rho=lakeRho;
  const loc=(x,z,c)=>{const dx=x-c.x,dz=z-c.z;return [dx*side.x+dz*side.z,dx*dir.x+dz*dir.z];};
  const inside=(x,z,c,pad=0)=>{const [u,v]=loc(x,z,c),a=Math.atan2(v/D,u/Wd);return Math.hypot(u/(Wd+pad),v/(D+pad))<rho(a);};
  const blockers=nodes.filter(n=>n.pos).map(n=>[n.pos.x,n.pos.z,(n.distR||n.w*2||10)+6]).concat(avoid.map(p=>[p.x,p.z,40]));
  let k0=6;for(;k0<400;k0+=4){const c=add(cityEdge,dir,k0+D);if(!blockers.some(([x,z,r])=>inside(x,z,c,r)))break;}k0+=24;
  const lakeC=add(cityEdge,dir,k0+D),nearV=D*rho(-Math.PI/2),farV=D*rho(Math.PI/2);
  return {best,maxR,dir,side,yaw,hub,cityEdge,D,Wd,rho,loc,inside,k0,lakeC,nearV,farV};
}
export function beachRect(p,c,dir,side,halfW,minZ,maxZ,pad=0){const dx=p.x-c.x,dz=p.z-c.z,u=dx*side.x+dz*side.z,v=dx*dir.x+dz*dir.z;return Math.hypot(Math.max(0,Math.abs(u)-halfW),Math.max(0,minZ-v,v-maxZ))<pad;}
export function buildBeachLayout({nodes,avoid=[],colliders=[],lakePref}){
  const f=beachLakeFrame(nodes,avoid,lakePref),{hub,cityEdge,dir,side,k0,D,farV,loc,inside,lakeC}=f;
  const toFar=k0+D+farV,lotC=add(cityEdge,dir,toFar+26+65);
  const cityIsland=createEstatesCityLakeGeometry({islandRadiusX:CITY_LAKE_DIMENSIONS.islandRadiusX,islandRadiusZ:CITY_LAKE_DIMENSIONS.islandRadiusZ,waterWidth:20});
  const inCityIsland=(x,z)=>{const [u,v]=loc(x,z,lakeC);return cityIsland.isIsland(u,v);};
  const isDry=(x,z)=>!inside(x,z,lakeC,0)&&!inCityIsland(x,z);
  let hwOff=0,roadO=xyz(cityEdge),hwJoin=null;
  if(hub){const rings=nodes.filter(n=>n.pos&&!n.minor&&n.distR&&n!==hub).flatMap(n=>(n.name==='XRP'?[40,62]:[n.distR*.98,n.distR*.62]).map(r=>[n,r]));
    const endA=dot(sub(lotC,cityEdge),dir)-70,near=c=>c.r>0&&Math.hypot(c.x-hub.pos.x,c.z-hub.pos.z)<hub.distR*2.2;
    const clear=(o,z0)=>{for(let z=z0;z<endA;z+=2){const x=o.x+dir.x*z,y=o.z+dir.z*z;if(Math.hypot(x-hub.pos.x,y-hub.pos.z)<hub.distR+22)return false;for(const c of colliders)if(c.r>0&&Math.hypot(x-c.x,y-c.z)<c.r+(near(c)?22:8))return false;}return true;};
    search:for(let L=hub.distR+24;L<hub.distR+120;L+=4){const o=add(cityEdge,side,L);for(let b=0;b<=90;b+=.5){const q=add(o,dir,-b);for(const [n,r] of rings)if(Math.abs(Math.hypot(q.x-n.pos.x,q.z-n.pos.z)-r)<.6&&clear(o,-b)){hwOff=L;roadO=q;hwJoin=n.name;break search;}}}
    if(!hwJoin){hwOff=hub.distR+26;roadO=add(cityEdge,side,hwOff);}
  }
  let junction=add(roadO,dir,Math.max(12,k0-34)),origin=add(junction,side,33),placementFound=false;
  parking:for(const shift of [0,12,-12,24,-24,36,-36])for(const across of [33,-33,45,-45,57,-57,69,-69,81,-81,105,-105,129,-129,153,-153])for(const along of [0,6,12,18,24,30,36,42,-6,-12,-18,-24,-30,-36,-42]){
    const j=add(junction,dir,shift),candidate=add(add(j,side,across),dir,along);
    if(colliders.some(c=>c.r>0&&(beachRect(c,candidate,dir,side,21,-10.5,10.5,c.r+.75)||beachRect(c,candidate,dir,side,2,2,26,c.r+.75))))continue;
    let dry=true;for(const x of [-21,-10,0,10,21])for(const z of [-10.5,0,10.5,26])if(!isDry(candidate.x+side.x*x+dir.x*z,candidate.z+side.z*x+dir.z*z))dry=false;
    if(!dry)continue;
    const trial=buildBeachAccessRoute({junction:j,parking:candidate,dir,side}),samples=beachCurveSamples(trial,36);
    if(samples.some(p=>!isDry(p.x,p.z)||colliders.some(c=>c.r>0&&Math.hypot(p.x-c.x,p.z-c.z)<c.r+4.5)))continue;
    origin=candidate;junction=j;placementFound=true;break parking;
  }
  const controlPoints=buildBeachAccessRoute({junction,parking:origin,dir,side}),route=beachCurveSamples(controlPoints,36);
  return {...f,lotC,roadO,hwJoin,hwOff,junction,origin,placementFound,controlPoints,route,isDry,inCityIsland,cityIsland};
}

// Versioned *input identity*, not a client authority credential. Future server
// adoption must build its own complete canonical inputs and compare against the
// actual geometry it supports. Missing or differing inputs fail closed.
export const BEACH_LAYOUT_VERSION=1;
export function beachLayoutIdentity(inputs){
  const {nodes,avoid,colliders,lakePref}=inputs||{};
  if(!Array.isArray(nodes)||!nodes.length||!Array.isArray(avoid)||!Array.isArray(colliders)||lakePref!=null&&!Number.isFinite(lakePref))return null;
  if(nodes.some(n=>!n||n.pos&&!finite(n.pos)||[n.w,n.distR].some(v=>v!=null&&!Number.isFinite(v)))||avoid.some(p=>!finite(p))||colliders.some(c=>!finite(c)||!Number.isFinite(c.r)))return null;
  // Colliders are tested by existence, not order. Every exact input coordinate
  // and radius is retained; no rounding can accidentally admit a shifted layout.
  return JSON.stringify([BEACH_LAYOUT_VERSION,lakePref??XRPL_LAKE_PREFERENCE,nodes.map(n=>[n.name??null,n.pos?xyz(n.pos):null,n.w??null,n.distR??null,!!n.minor]),avoid.map(xyz),colliders.map(c=>[c.x,c.z,c.r]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2])]);
}
export function beachLayoutAgreement(canonical,comparison){
  const a=beachLayoutIdentity(canonical),b=beachLayoutIdentity(comparison);
  if(!a||a!==b)return null;
  const layout=buildBeachLayout(canonical);
  if(!layout.placementFound||!layout.hwJoin||layout.route.length!==37)return null;
  // Static placement is insufficient if even one existing visitor lane fails
  // continuous pedestrian clearance. Dynamic occupancy is checked separately
  // at action time; this result is geometry only, never movement authority.
  const p=(lane,z)=>add(add(layout.origin,layout.side,lane),layout.dir,z);
  if(![-1.15,0,1.15].every(lane=>clearBeachPedestrianSegment(layout,canonical.colliders,[],p(lane,2.8),p(lane,24))))return null;
  return layout;
}
// A future authoritative resident segment must also have a server-owned vehicle
// occupancy view. Empty means known clear; missing means unknown and rejected.
// This checker intentionally uses only the original pedestrian corridor, not
// cosmetic parking extensions or road shoulders.
export function clearBeachPedestrianSegment(layout,colliders,occupied,a,b){
  if(!layout?.placementFound||!layout.hwJoin||!Array.isArray(colliders)||!Array.isArray(occupied)||!finite(a)||!finite(b)||[...colliders,...occupied].some(c=>!finite(c)||!Number.isFinite(c.r)))return false;
  const {origin,dir,side,isDry}=layout;
  const obstacles=colliders.concat(occupied),distance=Math.hypot(b.x-a.x,b.z-a.z);
  if(!Number.isFinite(distance)||distance>25)return false;
  const steps=Math.max(1,Math.ceil(distance/.3));
  for(let i=0;i<=steps;i++){
    const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,dx=x-origin.x,dz=z-origin.z,u=dx*side.x+dz*side.z,v=dx*dir.x+dz*dir.z;
    if(Math.abs(u)>BEACH_PEDESTRIAN.halfWidth||v<BEACH_PEDESTRIAN.minZ||v>BEACH_PEDESTRIAN.maxZ||!isDry(x,z)||obstacles.some(c=>c.r>0&&Math.hypot(x-c.x,z-c.z)<c.r+BEACH_PEDESTRIAN.radius))return false;
  }
  return true;
}

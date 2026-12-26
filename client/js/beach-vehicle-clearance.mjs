// Source-derived geometry for existing cosmetic beach display cars only.
// No vehicle lease, gameplay collision response, client phase, or authority.
import {BEACH_PARK} from './beach-parking-plan.mjs';
export const BEACH_PEDESTRIAN=Object.freeze({radius:.42,halfWidth:BEACH_PARK.walkHalfWidth-.42,start:2.8,minZ:2.45,maxZ:25});
export const BEACH_DISPLAY=Object.freeze({
 parked:Object.freeze({width:2.5,height:1.46,len:4.4}),
 arrival:Object.freeze({width:2.2,height:1.275,len:4}),
});
const TYPES=[8,0,null,4,9,3];
export function beachFleetSlots(){
 return TYPES.flatMap((type,i)=>type===null?[]:[{slot:i,type,x:(i-2.5)*6.2,z:-4,paintIndex:i%4}]);
}
const finite=p=>p&&[p.x,p.z].every(Number.isFinite);
const validBox=b=>finite(b)&&[b.yaw,b.width,b.len].every(Number.isFinite)&&b.width>0&&b.len>0;
const dot=(a,b)=>a.x*b.x+a.z*b.z;
const diff=(a,b)=>({x:a.x-b.x,z:a.z-b.z});
const axes=b=>[{x:Math.sin(b.yaw),z:Math.cos(b.yaw)},{x:Math.cos(b.yaw),z:-Math.sin(b.yaw)}];
const corners=b=>{const [f,s]=axes(b);return [[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>({x:b.x+f.x*u*b.len/2+s.x*v*b.width/2,z:b.z+f.z*u*b.len/2+s.z*v*b.width/2}));};
function segmentDistance(p,a,b){
 const d=diff(b,a),q=diff(p,a),t=Math.max(0,Math.min(1,dot(q,d)/(dot(d,d)||1)));
 return Math.hypot(q.x-t*d.x,q.z-t*d.z);
}
// Separating axes detect overlap; otherwise the shortest distance between
// disjoint convex rectangles is a vertex-to-edge distance (including ends).
export function beachBoxDistance(a,b){
 if(!validBox(a)||!validBox(b))return null;
 const aa=axes(a),bb=axes(b),delta=diff(b,a);
 const extent=(box,ax,v)=>Math.abs(dot(ax[0],v))*box.len/2+Math.abs(dot(ax[1],v))*box.width/2;
 if([...aa,...bb].every(v=>Math.abs(dot(delta,v))<=extent(a,aa,v)+extent(b,bb,v)))return 0;
 const A=corners(a),B=corners(b);let min=Infinity;
 for(const [p,q] of [[A,B],[B,A]])for(const v of p)for(let i=0;i<4;i++)min=Math.min(min,segmentDistance(v,q[i],q[(i+1)%4]));
 return Number.isFinite(min)?min:null;
}
function framePoint(g,across,along){
 return {x:g.origin.x+g.side.x*across+g.dir.x*along,z:g.origin.z+g.side.z*across+g.dir.z*along};
}
function validFrame(g){
 return g&&finite(g.origin)&&finite(g.dir)&&finite(g.side)&&Math.abs(Math.hypot(g.dir.x,g.dir.z)-1)<1e-9&&Math.abs(Math.hypot(g.side.x,g.side.z)-1)<1e-9&&Math.abs(dot(g.dir,g.side))<1e-9&&Math.abs(g.side.x+g.dir.z)<1e-9&&Math.abs(g.side.z-g.dir.x)<1e-9;
}
// cover *every* allowed pedestrian center and its .42m disk, not just the
// authored lanes. followBeachRoute is linear per segment with heading along
// that segment; translating the oriented chassis along its longitudinal axis
// creates one longer rectangle, exactly covering every arrival/depart pose.
// Departure reverses heading by π, which leaves the rectangle unchanged.
export function certifyBeachDisplayClearance(g,{halfWidth=BEACH_PEDESTRIAN.halfWidth}={}){
 if(!validFrame(g)||!Number.isFinite(halfWidth)||halfWidth<=0||!Array.isArray(g.route)||g.route.length<2||g.route.length>4097||g.route.some(p=>!finite(p)))return null;
 const yaw=Math.atan2(g.dir.x,g.dir.z),q=BEACH_PEDESTRIAN;
 const corridor={...framePoint(g,0,(q.minZ+q.maxZ)/2),yaw,width:halfWidth*2,len:q.maxZ-q.minZ};
 const parked=beachFleetSlots().map(s=>({...framePoint(g,-s.x,s.z),yaw,width:BEACH_DISPLAY.parked.width,len:BEACH_DISPLAY.parked.len}));
 const parkedDist=parked.map(p=>beachBoxDistance(corridor,p));
 const sweeps=[];
 for(let i=1;i<g.route.length;i++){
  const a=g.route[i-1],b=g.route[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
  if(!Number.isFinite(len)||len<1e-9)return null;
  sweeps.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2,yaw:Math.atan2(dx,dz),width:BEACH_DISPLAY.arrival.width,len:BEACH_DISPLAY.arrival.len+len});
 }
 const distances=sweeps.map(p=>beachBoxDistance(corridor,p));
 if([...parkedDist,...distances].some(v=>!Number.isFinite(v)))return null;
 const parkedClearance=Math.min(...parkedDist)-q.radius,arrivalClearance=Math.min(...distances)-q.radius,eps=1e-6;
 return {scope:'display-vehicle-static-sweep',authority:false,parkedCount:parked.length,sweepCount:sweeps.length,parkedClearance,arrivalClearance,parkedClear:parkedClearance>eps,arrivalClear:arrivalClearance>eps,corridor:{halfWidth,minZ:q.minZ,maxZ:q.maxZ,bodyRadius:q.radius}};
}

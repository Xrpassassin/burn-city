// Browser fixture only: reconstruct the exact prior actual curb-5 road
// reachability stress path from the real mounted traffic graph, not a server
// command or NPC path. Original movement API remains sole lease authority.
import A from 'node:assert/strict';
import {buildGraph,findJunctions,lanePoint} from '../client/js/traffic-core.mjs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
import {LOANERS} from '../client/js/city-loaner-core.mjs';
import {NW_CROSS_ZONE as zone,nwRenderedGeometry} from '../client/js/city-officer-nw-crossing-core.mjs';
export function certifiedDrive(streets){
 A.ok(nwRenderedGeometry({streets}));const G=buildGraph(streets,findJunctions(streets)),bay=CITY_CURB_FLEET.find(x=>x.id==='curb-5'),spec=LOANERS.find(x=>x.type===bay.type),pathIDs=[95,174,18,176,20,182,22,206,24,188,26];
 const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),P=(x,z,yaw)=>({x,y:0,z,yaw}),points=[];
 const push=p=>{if(!points.length||gap(points.at(-1),p)>1e-7)points.push(p);else points.at(-1).yaw=p.yaw;};
 for(let i=1;i<pathIDs.length;i++)A.ok(G.lanes[pathIDs[i-1]].outs.includes(G.lanes[pathIDs[i]]));
 const start=31.4,seed=lanePoint(G.lanes[95],start,{}),startYaw=Math.atan2(seed.hx,seed.hz),span=4.5;
 const x0=bay.x,z0=bay.z,x3=seed.x,z3=seed.z,x1=x0+Math.sin(bay.yaw)*span,z1=z0+Math.cos(bay.yaw)*span,x2=x3-Math.sin(startYaw)*span,z2=z3-Math.cos(startYaw)*span;
 for(let k=0;k<=100;k++){const t=k/100,u=1-t,x=u*u*u*x0+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3,z=u*u*u*z0+3*u*u*t*z1+3*u*t*t*z2+t*t*t*z3,dx=3*u*u*(x1-x0)+6*u*t*(x2-x1)+3*t*t*(x3-x2),dz=3*u*u*(z1-z0)+6*u*t*(z2-z1)+3*t*t*(z3-z2);push(P(x,z,Math.atan2(dx,dz)));}
 for(const [i,id] of pathIDs.entries()){const l=G.lanes[id],from=i===0?start:0,until=i===pathIDs.length-1?Math.min(3,l.L):l.L,N=Math.ceil((until-from)/.2);for(let k=0;k<=N;k++){const p=lanePoint(l,from+(until-from)*k/N,{});push(P(p.x,p.z,Math.atan2(p.hx,p.hz)));}}
 const cum=[0];for(let i=1;i<points.length;i++)cum.push(cum.at(-1)+gap(points[i],points[i-1]));
 const at=s=>{s=Math.max(0,Math.min(cum.at(-1),s));let i=1;while(i<cum.length-1&&cum[i]<s)i++;const a=points[i-1],b=points[i],t=(s-cum[i-1])/(cum[i]-cum[i-1]);return P(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,0);};
 const n=Math.ceil(cum.at(-1)/.2),samples=[];for(let i=0;i<=n;i++){const s=cum.at(-1)*i/n,p=at(s),a=at(s-.55),b=at(s+.55);p.yaw=i===0?bay.yaw:Math.atan2(b.x-a.x,b.z-a.z);p.s=s;samples.push(p);}
 const holdIndex=948,entryIndex=933,clearIndex=963;A.equal(samples.length,1011);A.ok(Math.abs(samples[holdIndex].x+40.13334084769)<.002&&Math.abs(samples[holdIndex].z-45.64926882912)<.002);
 const lanes=pathIDs.map(id=>{const l=G.lanes[id];return {id,kind:l.kind,L:l.L,begin:[l.xs[0],l.zs[0]],end:[l.xs.at(-1),l.zs.at(-1)]};});
 const distance=samples.slice(1).reduce((n,p,i)=>n+gap(p,samples[i]),0);
 return {bay,spec,points:samples,zone,holdIndex,entryIndex,clearIndex,lanes,distance};
}

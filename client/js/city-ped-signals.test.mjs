import assert from 'node:assert/strict';
import { buildGraph, CYCLE, distToStreet, signalState, SIG } from './traffic-core.mjs';
import { pedSignalAspect, planPedSignals } from './city-ped-signals-plan.mjs';

const line=(x,z,ex,ez)=>({type:'line',a:{x,z},b:{x:ex,z:ez}});
const avenues=[line(-60,0,60,0),line(0,-60,0,60)];
const graph=buildGraph(avenues,[{x:0,z:0,s:[0,1],off:0}]);
const placements=planPedSignals(graph,{tier:'low'});
assert(placements.length>=2,'both approaches have places for a complete crossing');
assert.deepEqual(placements,planPedSignals(graph,{tier:'low'}),'placement is deterministic');
for(const {ends,junction,group,street,x,z} of placements){
  assert.equal(ends.length,2);
  assert.equal(group,graph.juncs[junction].grp.get(street),'head uses the phase of the crossed street');
  for(const e of ends){
    assert(avenues.every(s=>distToStreet(s,e.x,e.z)>=4.98),'the poles stay beyond both sidewalks');
    assert((x-e.x)*Math.sin(e.yaw)+(z-e.z)*Math.cos(e.yaw)>0,'each signal faces across the road');
  }
}
assert.equal(planPedSignals(graph,{free:()=>false}).length,0);
const flashing={...graph,juncs:graph.juncs.map(j=>({...j,flash:1}))};
assert.equal(planPedSignals(flashing).length,0,'no WALK signal at priority junctions');
const xw=graph.juncs[0].xw[0];
const crowded={...graph,juncs:Array.from({length:70},(_,i)=>({
  id:i,x:0,z:100*i,off:i,signal:true,grp:new Map([[0,0]]),xw:[{...xw,x:80+i*30,z:100*i}]
}))};
assert.equal(planPedSignals(crowded,{tier:'low'}).length,24,'mobile cap is honored');
for(const group of [0,1]){
  let sawWalk=false,sawFlash=false;
  for(let t=0;t<CYCLE;t+=.1){
    const p=signalState(3,t,group),d=pedSignalAspect(3,t,group);
    assert.equal(d==='walk',p.walk);
    if(d==='walk'){assert.equal(p.thru,'r');sawWalk=true;}
    if(d==='dark'){assert(p.fdw);sawFlash=true;}
  }
  assert(sawWalk&&sawFlash);
}
assert.equal(pedSignalAspect(0,SIG.LEFT+.5,0),'hand','moving car phase never displays WALK');
console.log('Pedestrian heads: curb placement, paired orientation, mobile cap, and traffic phase parity passed');

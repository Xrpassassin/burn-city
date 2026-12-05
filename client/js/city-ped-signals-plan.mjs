import { distToStreet, signalState } from './traffic-core.mjs';

// Paint/layout in the live traffic graph is the source of truth. A priority or
// flashing junction never displays a WALK indication.
export function planPedSignals(graph,{tier='medium',free=()=>true}={}) {
  const caps={low:24,medium:42,high:66},cap=caps[tier]??caps.medium;
  const result=[],claimed=[];
  const junctions=graph.juncs.filter(j=>j.signal&&!j.flash)
    .sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));
  // First cover one zebra crossing per junction; then dress its other approaches.
  const lists=junctions.map(j=>j.xw.filter(w=>j.grp.has(w.street)).sort((a,b)=>
    Number(graph.streets[a.street].type==='ring')-Number(graph.streets[b.street].type==='ring')));
  for(let pass=0;lists.some(l=>pass<l.length)&&result.length<cap;pass++){
    for(let i=0;i<junctions.length&&result.length<cap;i++){
      const j=junctions[i],w=lists[i][pass];
      if(!w)continue;
      const ends=[];
      for(const side of [-1,1]){
        const nx=-w.tz*side,nz=w.tx*side;
        for(const along of [1.03,1.65,2.22]){
          const x=w.x+w.tx*along*w.side+nx*5.12,z=w.z+w.tz*along*w.side+nz*5.12;
          if(graph.streets.some(s=>distToStreet(s,x,z)<4.98)||!free(x,z,.2)||
            claimed.some(p=>Math.hypot(x-p.x,z-p.z)<1.8))continue;
          ends.push({x,z,yaw:Math.atan2(-nx,-nz)});break;
        }
      }
      if(ends.length!==2)continue;
      claimed.push(...ends);result.push({ends,off:j.off,group:j.grp.get(w.street),junction:j.id,street:w.street,x:w.x,z:w.z});
    }
  }
  return result;
}
export function pedSignalAspect(off,t,group) {
  const state=signalState(off,t,group);
  if(state.walk)return 'walk';
  if(state.fdw)return Math.floor(t*2.5)%2?'dark':'hand';
  return 'hand';
}

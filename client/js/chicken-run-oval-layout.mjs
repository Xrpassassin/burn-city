import {FINISH} from './chicken-run-core.mjs';

// Counterclockwise stadium starting next to the waterfront grandstand. Its centreline
// is 140 m, including the bends, not a straight disguised by moving scenery.
export const OVAL_STRAIGHT=31;
export const OVAL_RADIUS=(FINISH-2*OVAL_STRAIGHT)/(2*Math.PI);
export const OVAL_HALF_WIDTH=4.1;
export const TRACK_BASE_Y=1.12;
export const STANDS=Object.freeze({x:-19.8,z:0,halfX:2.8,halfZ:12,deck:.25});
export const DECK_WORLD_Y=TRACK_BASE_Y+STANDS.deck;
export const APPROACH_START_Y=.08;
export const approachLength=offset=>offset+6+STANDS.x-STANDS.halfX+.30;
export const approachY=(v,offset)=>APPROACH_START_Y+(DECK_WORLD_Y-APPROACH_START_Y)*Math.max(0,Math.min(1,v/approachLength(offset)));
export function cargoElevation(progress){
  if(progress<=109||progress>=135)return 0;
  if(progress<112)return (progress-109)*.12;
  if(progress<124)return .36+(progress-112)*.25;
  if(progress<=126)return 3.36;
  return 3.36*(135-progress)/9;
}
export function ovalPose(progress,lateral=0){
  const h=OVAL_STRAIGHT/2, r=OVAL_RADIUS, arc=Math.PI*r;
  const station=progress+OVAL_STRAIGHT+arc+8, d=((station%FINISH)+FINISH)%FINISH;
  let x,z,dx,dz;
  if(d<OVAL_STRAIGHT){x=r;z=-h+d;dx=0;dz=1;}
  else if(d<OVAL_STRAIGHT+arc){
    const a=(d-OVAL_STRAIGHT)/r;x=r*Math.cos(a);z=h+r*Math.sin(a);dx=-Math.sin(a);dz=Math.cos(a);
  }else if(d<OVAL_STRAIGHT*2+arc){x=-r;z=h-(d-OVAL_STRAIGHT-arc);dx=0;dz=-1;}
  else {
    const a=(d-OVAL_STRAIGHT*2-arc)/r;x=-r*Math.cos(a);z=-h-r*Math.sin(a);dx=Math.sin(a);dz=-Math.cos(a);
  }
  return {x:x+lateral*dz,z:z-lateral*dx,dx,dz,yaw:Math.atan2(dx,dz)};
}

export function findChickenWaterfront({shoreAt,inLake,dir,side,decks=[],colliders=[],blocked=()=>false}={}){
  const sign=side.z*dir.x-side.x*dir.z>=0?1:-1;
  const axis={x:side.x*sign,z:side.z*sign}, cross={x:axis.z,z:-axis.x};
  const overDeck=(p,pad)=>decks.some(d=>{
    const x=p.x-d.base.x,z=p.z-d.base.z,v=x*d.dir.x+z*d.dir.z,u=x*d.side.x+z*d.side.z;
    return v>d.v0-pad&&v<d.v1+pad&&Math.abs(u)<d.hw+pad;
  });
  const clear=(p,pad)=>!overDeck(p,pad)&&!blocked(p.x,p.z)&&!colliders.some(c=>Math.hypot(p.x-c.x,p.z-c.z)<c.r+pad);
  // Scan both sides of the existing docks. Avoid all object/boat/deck
  // footprints and require a dry approach and fully wet circuit footprint.
  for(const across of [38,62,84,104,-205,126,-228,158,178,-248,206,232,-268,0,-18]){
    const shore=shoreAt(across);if(!shore)continue;
    for(const offset of [24,27,31]){
      const x=shore.x+cross.x*offset,z=shore.z+cross.z*offset;
      const toWorld=(u,v)=>({x:x+cross.x*u+axis.x*v,z:z+cross.z*u+axis.z*v});
      const gates=[-offset-6,-offset-2].map(u=>toWorld(u,0));
      if(gates.some(p=>inLake(p.x,p.z)))continue;
      let ok=true;
      for(let s=0;s<FINISH&&ok;s+=2){
        for(const lateral of [-5,0,5]){
          const v=ovalPose(s,lateral), p=toWorld(v.x,v.z);
          if(!clear(p,4)||!inLake(p.x,p.z)){ok=false;break;}
        }
      }
      if(!ok)continue;
      for(let u=-offset-6;u<=STANDS.x+STANDS.halfX+.5&&ok;u+=1.5){
        const half=u>=STANDS.x-STANDS.halfX-.5?STANDS.halfZ:2.5;
        const rails=half===2.5?[-half,0,half]:[-half,-half/2,0,half/2,half];
        if(rails.some(v=>!clear(toWorld(u,v),2)))ok=false;
      }
      if(ok)return {x,z,axis,cross,yaw:Math.atan2(axis.x,axis.z),shore,offset,toWorld};
    }
  }
  return null;
}

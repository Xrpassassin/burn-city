// Resolve a dry, unobstructed arrival near the selected district or wallet.
// No unbounded searches and no teleport if there is no safe candidate.
export function districtArrival(target,{colliders=[],wet=()=>false,ground=()=>0,limit=900,clearance=.85,preferRoad=()=>false,floor=1.5,ceiling=180}={}){
  if(!target||!Number.isFinite(target.x)||!Number.isFinite(target.z))return null;
  const vertical=clearance>=8;
  // Same top formula the drone uses for its own push-out (drone.js).
  // The drone's own collision uses node.h+2 / h*2+1, but only in races; outside races it flies through towers. A tower collider stores
  // h = node.h*.42, so use the real node height (or 2.4h) to keep a jumped drone above the rooftop.
  const topOf=c=>c.node?(c.node.h||0)+2:(c.h||0)*2.4;
  function droneHeight(x,z,gy,list,{clearance,floor,ceiling}){
    let need=Math.max(gy+floor,floor);
    for(const c of list){if(!(c.r>0))continue;if(Math.hypot(c.x-x,c.z-z)<c.r+clearance)need=Math.max(need,topOf(c)+2);}
    return need<=ceiling?need:null;
  }
  const inner=Math.max(0,target.inner??0),outer=Math.max(inner,target.outer??inner+20);
  // Drone mode asks for a large clearance (12 m); crowded districts can have no safe spot inside their ring,
  // so keep searching outward in ~6 m steps up to 60 m from the district centre. Other modes are unchanged.
  const reach=clearance>=8?Math.max(outer,60):outer, extra=Math.max(0,Math.ceil((reach-outer)/6)), rings=8+extra;
  let fallback=null;
  for(let ring=0;ring<=rings;ring++){
    const radius=ring<=8?inner+(outer-inner)*ring/8:outer+(reach-outer)*(ring-8)/extra;
    for(let i=0;i<(radius===0?1:24);i++){
      const angle=(i*15+ring*7.5)*Math.PI/180,x=target.x+Math.cos(angle)*radius,z=target.z+Math.sin(angle)*radius;
      if(Math.max(Math.abs(x),Math.abs(z))>limit-clearance||wet(x,z))continue;
      const gy=ground(x,z);
      if(!Number.isFinite(gy))continue;
      let arrival;
      if(vertical){
        // Drone: find the lowest clear floating height at this spot, from just above the ground up to the ceiling.
        // A spot inside a footprint is fine if the drone can hover above that prop's top.
        const fly=droneHeight(x,z,gy,colliders,{clearance,floor,ceiling});
        if(fly==null)continue;
        arrival={x,y:gy,z,fly};
      }else{
        if(colliders.some(c=>c.r>0&&Math.hypot(c.x-x,c.z-z)<c.r+clearance))continue;
        arrival={x,y:gy,z};
      }
      if(preferRoad(x,z))return arrival;
      fallback??=arrival;
    }
    // Search a couple of nearby rings for a street; otherwise take the nearest clear spot.
    if(fallback&&ring>=2)return fallback;
  }
  return fallback;
}

export function moveWithinCity(mode,target,city){
  const {camera,orbit,player,avatar,skate,jet,clearTransient=()=>{}}=city;
  if(!target||![target.x,target.y,target.z].every(Number.isFinite))return false;
  const {x,y,z}=target;
  if(mode==='fly'){
    // Keep camera orientation and flight mode; raise only if the arrival needs clearance.
    // A drone arrival height (target.fly) is used as is, higher or lower; otherwise keep the current height unless it needs clearance.
    camera.position.set(x,Number.isFinite(target.fly)?target.fly:Math.max(camera.position.y,y+4),z);
    return true;
  }
  if(mode==='orbit'){
    const dx=x-orbit.target.x,dy=y+3-orbit.target.y,dz=z-orbit.target.z;
    orbit.target.set(x,y+3,z);
    camera.position.set(camera.position.x+dx,camera.position.y+dy,camera.position.z+dz);
    return true;
  }
  if(mode!=='explore'||!player?.pos)return false;
  const airborne=!!jet?.fly&&!player.onGround;
  const nextY=airborne?Math.max(y+2,player.pos.y):y;
  const dx=x-player.pos.x,dy=nextY-player.pos.y,dz=z-player.pos.z;
  clearTransient();
  player.pos.set(x,nextY,z);player.vel.set(0,0,0);
  player.onGround=!airborne;player.spawned=1;player.near=null;
  jet?.v?.set(0,0,0);
  if(skate?.active&&skate.state){
    const s=skate.state;
    s.pos.copy(player.pos);s.vel.set(0,0,0);s.air=false;s.grind=null;s.manual=0;s.flip=null;s.grab=0;
  }
  avatar?.position.copy(player.pos);
  camera.position.set(camera.position.x+dx,camera.position.y+dy,camera.position.z+dz);
  return true;
}

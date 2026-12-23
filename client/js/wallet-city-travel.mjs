// Resolve a dry, unobstructed arrival near the selected district or wallet.
// No unbounded searches and no teleport if there is no safe candidate.
export function districtArrival(target,{colliders=[],wet=()=>false,ground=()=>0,limit=900,clearance=.85,preferRoad=()=>false}={}){
  if(!target||!Number.isFinite(target.x)||!Number.isFinite(target.z))return null;
  const inner=Math.max(0,target.inner??0),outer=Math.max(inner,target.outer??inner+20);
  let fallback=null;
  for(let ring=0;ring<=8;ring++){
    const radius=inner+(outer-inner)*ring/8;
    for(let i=0;i<(radius===0?1:24);i++){
      const angle=(i*15+ring*7.5)*Math.PI/180,x=target.x+Math.cos(angle)*radius,z=target.z+Math.sin(angle)*radius;
      if(Math.max(Math.abs(x),Math.abs(z))>limit-clearance||wet(x,z))continue;
      if(colliders.some(c=>c.r>0&&Math.hypot(c.x-x,c.z-z)<c.r+clearance))continue;
      const y=ground(x,z);
      if(!Number.isFinite(y))continue;
      const arrival={x,y,z};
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
    camera.position.set(x,Math.max(camera.position.y,y+4),z);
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

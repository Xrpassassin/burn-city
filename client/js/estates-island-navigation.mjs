// Walkable-world navigation and proximity interactions for Estates Island.
// Pure geometry: the host supplies world position + desired movement and applies the result
// to its character/camera. No auth, ownership, networking, or physics engine is implied.
const finite = n => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function validPoint(p, label='position') {
  if (!p || !finite(p.x) || !finite(p.y) || !finite(p.z)) {
    throw new TypeError(label + ' must contain finite x/y/z');
  }
}
function insideEllipse(x, z, rx, rz) {
  return (x*x)/(rx*rx) + (z*z)/(rz*rz) <= 1;
}
function circleRectOverlap(x, z, radius, rect) {
  const nx=clamp(x,rect.x-rect.halfW,rect.x+rect.halfW);
  const nz=clamp(z,rect.z-rect.halfD,rect.z+rect.halfD);
  const dx=x-nx,dz=z-nz;
  return dx*dx+dz*dz < radius*radius;
}

export function createEstatesIslandNavigation({manifest, playerRadius=0.65, collisionPadding=0.15,yardBlocks=()=>false}={}) {
  if (!manifest || !Array.isArray(manifest.lots) || !Array.isArray(manifest.vegetation) || !manifest.bounds) {
    throw new TypeError('Estates Island scene manifest is required');
  }
  if (!finite(playerRadius) || playerRadius<=0) throw new TypeError('playerRadius must be positive');
  if (!finite(collisionPadding) || collisionPadding<0) throw new TypeError('collisionPadding must be non-negative');

  const radius=playerRadius+collisionPadding;
  const ground=manifest.terrain.find(item=>item.id==='island-ground');
  if(!ground) throw new TypeError('Island ground descriptor is required');
  const rx=ground.dimensions.width/2-radius-0.5;
  const rz=ground.dimensions.depth/2-radius-0.5;
  const allLotsById=new Map(manifest.lots.filter(l=>l.propertyId).map(l=>[l.propertyId,l]));
  const baseLots=manifest.lots.filter(l=>!l.blockId);
  const makeBuilding=l=>({
    id:l.id, propertyId:l.propertyId, address:l.address, tier:l.tier,
    x:l.position.x,z:l.position.z,
    halfW:l.buildingFootprint.width/2+radius,
    halfD:l.buildingFootprint.depth/2+radius
  });
  const buildings=baseLots.filter(l=>l.buildingFootprint).map(makeBuilding);
  const buildingCount=manifest.lots.filter(l=>l.buildingFootprint).length;
  const trees=manifest.vegetation.map(t=>({
    id:t.id,x:t.position.x,z:t.position.z,
    r:Math.max(t.dimensions.width,t.dimensions.depth)*0.28+radius
  }));
  // Collision geometry follows visible landmark parts. The overlook deck remains walkable;
  // only its railings block movement.
  const landmarkBlockers=[];
  for(const item of manifest.landmarks??[]) {
    const {x,z}=item.position,d=item.dimensions;
    const rect=(id,cx,cz,width,depth)=>landmarkBlockers.push({id,x:cx,z:cz,halfW:width/2,halfD:depth/2});
    if(item.style==='kiosk'||item.style==='market') {
      rect(item.id+'-counter',x,z,d.width,d.depth);
    } else if(item.style==='plaza') {
      rect(item.id+'-marker',x,z,1.4,1.4);
      for(const side of [-1,1]) rect(item.id+'-bench-'+side,x+side*4,z+2.5,2.8,.75);
    } else if(item.style==='overlook') {
      for(const side of [-1,1]) rect(item.id+'-rail-'+side,x+side*(d.width/2-.15),z,.18,d.depth);
      for(const side of [-1,1]) rect(item.id+'-rail-front-'+side,x+side*d.width*.25,z+d.depth/2-.12,d.width*.5,.18);
    } else if(item.style==='trailhead') {
      rect(item.id+'-post',x,z,.28,.28);
      rect(item.id+'-sign',x,z+.22,d.width,.22);
    }
  }

  // Street fixtures are physical, but their 0.2-0.3m bases are measured
  // separately from buildings and roads. Do not block an entire lot or route.
  const streetBlockers=(manifest.streetFurniture||[]).map(item=>({
    x:item.position.x,z:item.position.z,r:(item.collisionRadius||.22)+radius
  }));
  function onWalkableLand(x,z) {
    if (insideEllipse(x,z,rx,rz)) return true;
    // Keep the two designed bridge corridors walkable while blocking the lake ring.
    const primary=Math.abs(x)<=6.2 && z>=128 && z<=188;
    const service=Math.abs(x+91)<=3.9 && z>=91 && z<=135;
    // Public cross-city bridge joins the island's north approach to the city-side gate.
    const cityBridge=x>=-220 && x<=0 && z>=183 && z<=193;
    // Water is still blocked. The explicit north causeway and released blocks
    // are walkable only if the caller mounted an approved expansion layout.
    return primary || service || cityBridge ||
      (manifest.expansion?.isWalkable(x,z,radius)??false) ||
      (!!manifest.expansion&&Math.abs(x)<=5.2&&z>=-145&&z<=-138);
  }
  function collides(x,z) {
    for (const b of buildings) {
      if (Math.abs(x-b.x)<b.halfW && Math.abs(z-b.z)<b.halfD) return true;
    }
    for(const b of manifest.expansion?.collisionLots(x,z,Math.max(10,radius+8))??[]){
      const f=b.buildingFootprint;
      if(f&&Math.abs(x-b.position.x)<f.width/2+radius&&Math.abs(z-b.position.z)<f.depth/2+radius)return true;
    }
    for (const blocker of landmarkBlockers) {
      if(circleRectOverlap(x,z,radius,blocker)) return true;
    }
    for(const p of streetBlockers){
      const dx=x-p.x,dz=z-p.z;
      if(dx*dx+dz*dz<p.r*p.r)return true;
    }
    for (const t of trees) {
      const dx=x-t.x,dz=z-t.z;
      if (dx*dx+dz*dz<t.r*t.r) return true;
    }
    return false;
  }
  function isBlocked(x,z) { return !onWalkableLand(x,z) || collides(x,z) || yardBlocks(x,z); }
  // Keep public destinations discoverable without promising that arbitrary straight lines
  // are traversable. A destination's accessible perimeter is sampled deterministically.
  function accessibleApproach({x,z},clearance=3) {
    if(!finite(x)||!finite(z)||!finite(clearance)||clearance<=0) throw new TypeError('invalid approach target');
    if(!isBlocked(x,z)) return Object.freeze({x,y:0,z});
    for(let ring=clearance;ring<=clearance+12;ring+=1) {
      for(let i=0;i<32;i++) {
        const angle=i*Math.PI/16;
        const px=x+Math.cos(angle)*ring,pz=z+Math.sin(angle)*ring;
        if(!isBlocked(px,pz)) return Object.freeze({x:px,y:0,z:pz});
      }
    }
    return null;
  }

  function move(position, delta) {
    validPoint(position,'position'); validPoint(delta,'delta');
    const distance=Math.hypot(delta.x,delta.z);
    const steps=Math.max(1,Math.ceil(distance/Math.max(0.25,playerRadius*0.6)));
    const sx=delta.x/steps, sz=delta.z/steps;
    let x=position.x,z=position.z, blockedX=false,blockedZ=false;
    for(let i=0;i<steps;i++) {
      const tx=x+sx,tz=z+sz;
      if(!isBlocked(tx,z)) x=tx; else blockedX=true;
      if(!isBlocked(x,tz)) z=tz; else blockedZ=true;
    }
    // Invalid/outside spawn points cannot be moved deeper into blocked terrain.
    if(isBlocked(x,z) && !isBlocked(position.x,position.z)) { x=position.x; z=position.z; }
    return Object.freeze({position:Object.freeze({x,y:finite(position.y)?position.y:0,z}),blockedX,blockedZ,moved:Math.hypot(x-position.x,z-position.z)>1e-6});
  }

  function propertyApproach(propertyId, clearance=3) {
    if(typeof propertyId!=='string'||!propertyId) throw new TypeError('invalid property id');
    if(!finite(clearance)||clearance<=0) throw new TypeError('invalid clearance');
    const lot=allLotsById.get(propertyId);
    if(!lot) return null;
    const footprint=lot.buildingFootprint;
    if(!footprint) return accessibleApproach(lot.position,clearance);
    // Sample the exterior perimeter, not the inaccessible building centre.
    const offsetX=footprint.width/2+radius+clearance;
    const offsetZ=footprint.depth/2+radius+clearance;
    const candidates=[
      [0,offsetZ],[offsetX,0],[0,-offsetZ],[-offsetX,0],
      [offsetX,offsetZ],[-offsetX,offsetZ],[offsetX,-offsetZ],[-offsetX,-offsetZ]
    ];
    for(const [dx,dz] of candidates) {
      const x=lot.position.x+dx,z=lot.position.z+dz;
      if(!isBlocked(x,z)) return Object.freeze({x,y:0,z});
    }
    return accessibleApproach(lot.position,clearance);
  }

  function nearbyProperty(position, interactionRadius=8) {
    validPoint(position);
    if(!finite(interactionRadius)||interactionRadius<=0) throw new TypeError('interactionRadius must be positive');
    let best=null,bestD=interactionRadius;
    const near=manifest.expansion?.collisionLots(position.x,position.z,interactionRadius+12)??[];
    for(const lot of near.length?[...baseLots,...near]:baseLots) {
      // Interact from the accessible edge of the building, not its blocked centre.
      // Large mansions must be inspectable without walking through their colliders.
      const footprint=lot.buildingFootprint;
      const dx=Math.max(0,Math.abs(position.x-lot.position.x)-(footprint?.width??0)/2);
      const dz=Math.max(0,Math.abs(position.z-lot.position.z)-(footprint?.depth??0)/2);
      const d=Math.hypot(dx,dz);
      if(d<=bestD){best=lot;bestD=d;}
    }
    if(!best)return null;
    return Object.freeze({
      lotId:best.id,propertyId:best.propertyId??null,address:best.address,
      tier:best.tier,assigned:Boolean(best.propertyId),distance:bestD,
      interaction:'inspect-property'
    });
  }

  function isWalkable(position) {
    validPoint(position);
    return onWalkableLand(position.x,position.z)&&!collides(position.x,position.z);
  }

  return Object.freeze({
    move, nearbyProperty, isWalkable, accessibleApproach, propertyApproach,
    get collisionCount(){return buildingCount+trees.length+landmarkBlockers.length+streetBlockers.length;},
    get buildingColliderCount(){return buildingCount;},
    get treeColliderCount(){return trees.length;},
    get landmarkColliderCount(){return landmarkBlockers.length;}
  });
}

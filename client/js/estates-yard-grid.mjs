import {homeDoorSpots} from './estates-home-door.mjs';

// Shared Estates layout foundation. Integer (x,z) represents the southwest
// corner of a 1 m square, in lot-local coordinates. The origin never moves
// when an upgrade unlocks more squares. Nothing here grants ownership.
export const YARD_GRID_VERSION = 1;
export const YARD_MAX_LEVEL = 5;
const REACH = 6;
const CLEARANCE = 1;
const CARDINAL = [[1,0],[-1,0],[0,1],[0,-1]];
const key = (x,z) => x+':'+z;
const overlaps = (a,b,p=0) =>
  a.x0<b.x1+p && a.x1>b.x0-p && a.z0<b.z1+p && a.z1>b.z0-p;
function footprint({ position:{x,z}, dimensions:d, orientation }) {
  const w=orientation==='x'?d.length:d.width;
  const depth=orientation==='x'?d.width:(d.length??d.depth);
  if(!Number.isFinite(w)||!Number.isFinite(depth)) return null;
  return {x0:x-w/2,x1:x+w/2,z0:z-depth/2,z1:z+depth/2};
}
function obstacles(scene) {
  return [...scene.roads,...scene.access,...scene.landmarks,...scene.streetFurniture,...scene.vegetation].map(o=>{
    if(o.dimensions.radius) {
      const {x,z}=o.position,r=o.dimensions.radius;
      return {x0:x-r,x1:x+r,z0:z-r,z1:z+r};
    }
    return footprint(o);
  }).filter(Boolean);
}
function structureSetback(lot,door) {
  const {x,z}=lot.position, {width,depth}=lot.buildingFootprint;
  const shell={x0:x-width/2-1,x1:x+width/2+1,z0:z-depth/2-1,z1:z+depth/2+1};
  // Leave the approach from the south lot edge to the front door unbuildable.
  return [shell,{x0:door.x-1.5,x1:door.x+1.5,z0:shell.z1,z1:z+lot.dimensions.depth/2+1}];
}

export function planEstateYards(scene) {
  if(scene?.id!=='estates-island') throw new TypeError('Estates Island scene is required');
  const reserved=scene.lots.map(footprint);
  const publicAreas=obstacles(scene);
  const ground=scene.terrain.find(t=>t.id==='island-ground').dimensions;
  const rx=ground.width/2-1.5,rz=ground.depth/2-1.5;
  const candidates=new Map(), yards=new Map();
  const doors=new Map(homeDoorSpots(scene.lots).map(door=>[door.propertyId,door]));
  const fitsGround=box=>[box.x0,box.x1].every(x=>[box.z0,box.z1].every(z=>(x/rx)**2+(z/rz)**2<=1));

  for(const [i,lot] of scene.lots.entries()) {
    if(!lot.propertyId) continue;
    const base=reserved[i], {x,z}=lot.position;
    const blocked=[...publicAreas,...structureSetback(lot,doors.get(lot.propertyId))];
    const yard={origin:{x,z},cells:new Map(),fringe:new Map()};
    yards.set(lot.propertyId,yard);
    for(let cx=base.x0-REACH;cx<base.x1+REACH;cx++) for(let cz=base.z0-REACH;cz<base.z1+REACH;cz++) {
      const box={x0:cx,z0:cz,x1:cx+1,z1:cz+1};
      if(!fitsGround(box)||blocked.some(b=>overlaps(box,b,CLEARANCE))) continue;
      const distance=Math.max(base.x0-cx,cx+1-base.x1,base.z0-cz,cz+1-base.z1,0);
      const cell={x:cx-x,z:cz-z};
      const local=key(cell.x,cell.z);
      if(!distance) {
        yard.cells.set(local,{...cell,level:0});
      } else if(!reserved.some((b,j)=>j!==i&&overlaps(box,b,CLEARANCE))) {
        const global=key(cx,cz);
        const claims=candidates.get(global)??[];
        claims.push({yard,cell,local,distance,id:lot.propertyId});
        candidates.set(global,claims);
      }
    }
  }

  // Resolve contested land before consulting upgrades. No upgrade order or
  // wallet activity can take space from another property.
  for(const claims of candidates.values()) {
    claims.sort((a,b)=>a.distance-b.distance || (a.id<b.id?-1:a.id>b.id?1:0));
    const {yard,cell,local}=claims[0];
    yard.fringe.set(local,cell);
  }
  for(const yard of yards.values()) {
    // Flood only from buildable base squares, so a road or a neighboring lot
    // can't leave a detached patch advertised as part of this yard.
    const queue=[...yard.cells.values()].map(cell=>({cell,distance:0}));
    const layers=[];
    for(let i=0;i<queue.length;i++) {
      const {cell,distance}=queue[i];
      for(const [dx,dz] of CARDINAL) {
        const local=key(cell.x+dx,cell.z+dz);
        const next=yard.fringe.get(local);
        if(!next) continue;
        yard.fringe.delete(local);
        queue.push({cell:next,distance:distance+1});
        layers.push(next);
      }
    }
    // Incremental quotas spread the pre-reserved footprint over existing
    // prestige levels even where there is only one usable direction to grow.
    for(const [i,cell] of layers.entries()) {
      yard.cells.set(key(cell.x,cell.z),{...cell,level:Math.floor(i*YARD_MAX_LEVEL/layers.length)+1});
    }
    delete yard.fringe;
  }
  return yards;
}

// The caller must supply the verified level, not the local appearance preview.
export function yardHasCell(yard, x, z, verifiedLevel) {
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||
     !Number.isSafeInteger(verifiedLevel)||verifiedLevel<0||verifiedLevel>YARD_MAX_LEVEL) return false;
  const cell=yard?.cells.get(key(x,z));
  return !!cell&&cell.level<=verifiedLevel;
}

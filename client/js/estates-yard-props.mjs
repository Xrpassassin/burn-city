import {yardHasCell} from './estates-yard-grid.mjs';
import {yardPieceFootprint} from './estates-yard-assets.mjs';

export const YARD_PROP_LIMIT=128;

function propCells(prop,yard,level) {
  if(!prop||typeof prop.id!=='string'||!/^[a-z0-9-]{1,48}$/.test(prop.id)||
     !yardHasCell(yard,prop.x,prop.z,level)) return null;
  const footprint=yardPieceFootprint(prop.kind,prop.rotation);
  if(!footprint)return null;
  const [width,depth]=footprint;
  const cells=[];
  for(let dx=0;dx<width;dx++) for(let dz=0;dz<depth;dz++) {
    const x=prop.x+dx,z=prop.z+dz;
    if(!yardHasCell(yard,x,z,level)) return null;
    cells.push(x+':'+z);
  }
  return cells;
}

// Adopt only trusted defaults from the upgrade-prop catalog. Overrides
// move/rotate by stable id, never copy or change the identity of a default.
// Future authoritative save handlers must read the level and defaults from
// the server; this pure composition helper grants no edit rights by itself.
export function composeEstateYardProps({yard,level,defaults=[],moves=[],placed=[]}) {
  if(!Array.isArray(defaults)||!Array.isArray(moves)||!Array.isArray(placed)||
     defaults.length+placed.length>YARD_PROP_LIMIT||moves.length>defaults.length) return null;
  const defaultById=new Map(defaults.map(p=>[p?.id,p]));
  const byId=new Map();
  for(const move of moves) {
    if(!defaultById.has(move?.id)||byId.has(move.id)) return null;
    byId.set(move.id,move);
  }
  const props=[...defaults.map(p=>{
    const move=byId.get(p?.id);
    return move?{id:p.id,kind:p.kind,x:move.x,z:move.z,rotation:move.rotation}:p;
  }),...placed];
  const ids=new Set(), occupied=new Set(), result=[];
  for(const p of props) {
    const footprint=propCells(p,yard,level);
    if(!footprint||ids.has(p.id)||footprint.some(k=>occupied.has(k))) return null;
    ids.add(p.id);
    for(const k of footprint) occupied.add(k);
    result.push({id:p.id,kind:p.kind,x:p.x,z:p.z,rotation:p.rotation});
  }
  return result;
}

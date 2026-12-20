// Cedar planning only: immutable parcel IDs, never geometry mutations or sales.
// A production caller must re-check sponsorship, availability and exclusive
// parcel membership in the same transaction that creates the purchase hold.
import {ESTATE_LOTS_PER_BLOCK} from './estates-expansion-layout.mjs';
const BLOCK_COLS=4,COLS=4,MAX_BATCH=150;
const fail=error=>({ok:false,error});
const key=(x,z)=>x+':'+z;
function cedarCells(expansion){
 const location=new Map(),at=new Map(),rows=ESTATE_LOTS_PER_BLOCK/COLS;
 for(const block of expansion.blocks.filter(b=>b.tier==='trailer')){
  for(const [j,lot] of block.lots.entries()){
   const dx=(block.index%BLOCK_COLS)*COLS+j%COLS;
   const dz=Math.floor(block.index/BLOCK_COLS)*rows+Math.floor(j/COLS);
   const cell=key(dx,dz);
   if(location.has(lot.propertyId)||at.has(cell))return null;
   location.set(lot.propertyId,[dx,dz]);at.set(cell,lot.propertyId);
  }
 }
 const neighbors=id=>{
  const [x,z]=location.get(id);
  return [[x-1,z],[x+1,z],[x,z-1],[x,z+1]].map(([a,b])=>at.get(key(a,b))).filter(Boolean);
 };
 return {location,neighbors};
}
function connected(ids,neighbors){
 if(!ids.size)return false;
 const first=ids.values().next().value,seen=new Set([first]),pending=[first];
 for(const id of pending)for(const adjacent of neighbors(id))
  if(ids.has(adjacent)&&!seen.has(adjacent)){seen.add(adjacent);pending.push(adjacent);}
 return seen.size===ids.size;
}

function extensionSnapshot({expansion,areas,areaId,actor,verifiedSponsor,availableIds}){
 if(!Array.isArray(expansion?.blocks)||!Array.isArray(areas)||!Array.isArray(availableIds))return fail('invalid_extension');
 const graph=cedarCells(expansion);
 if(!graph)return fail('invalid_catalog');
 const claimed=new Set(),index=new Map();
 for(const area of areas){
  if(!area?.id||index.has(area.id)||!Array.isArray(area.propertyIds)||!area.propertyIds.length)return fail('invalid_area');
  index.set(area.id,area);
  for(const id of area.propertyIds){
   if(!graph.location.has(id))return fail('invalid_area');
   if(claimed.has(id))return fail('overlapping_areas');
   claimed.add(id);
  }
 }
 const own=index.get(areaId);
 if(!own||!actor||own.sponsor!==actor||verifiedSponsor!==true)return fail('verified_sponsor_required');
 if(!connected(new Set(own.propertyIds),graph.neighbors))return fail('invalid_area');
 return {ok:true,graph,own,claimed,available:new Set(availableIds)};
}

function extensionProposal(own,requestedIds){
 return {ok:true,areaId:own.id,additionalPropertyIds:[...requestedIds].sort(),totalParcels:own.propertyIds.length+requestedIds.length,
  previewOnly:true,purchaseRequired:true};
}

export function rehearseCedarExtension({requestedIds,...options}={}){
 if(!Array.isArray(requestedIds)||!requestedIds.length||requestedIds.length>MAX_BATCH||
    new Set(requestedIds).size!==requestedIds.length)return fail('invalid_extension');
 const snapshot=extensionSnapshot(options);
 if(!snapshot.ok)return snapshot;
 const {graph,own,claimed,available}=snapshot;
 for(const id of requestedIds){
  if(!graph.location.has(id))return fail('unknown_parcel');
  if(claimed.has(id))return fail('area_already_claimed');
  if(!available.has(id))return fail('parcel_unavailable');
 }
 if(!connected(new Set([...own.propertyIds,...requestedIds]),graph.neighbors))return fail('extension_must_adjoin');
 return extensionProposal(own,requestedIds);
}

// Suggest the closest available lots around a verified area's boundary. Never
// walk through an unavailable or another project's lot, even if it appears free
// in the availability feed. Call again on a freshly surveyed layout to grow.
export function planCedarExtension({quantity,...options}={}){
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>MAX_BATCH)return fail('invalid_extension');
 const snapshot=extensionSnapshot(options);
 if(!snapshot.ok)return snapshot;
 const {graph,own,claimed,available}=snapshot;
 const frontier=[...own.propertyIds].sort(),seen=new Set(frontier),additions=[];
 for(let i=0;i<frontier.length;i++){
  for(const id of graph.neighbors(frontier[i])){
   if(seen.has(id)||claimed.has(id)||!available.has(id))continue;
   seen.add(id);frontier.push(id);additions.push(id);
   if(additions.length===quantity)return extensionProposal(own,additions);
  }
 }
 return fail('insufficient_adjacent_parcels');
}

// Choose one connected footprint from a snapshot of available parcels.
// These IDs are a proposal, not a hold. A caller cannot use this result as
// evidence of availability after the snapshot changes.
export function planCedarFootprint({expansion,availableIds,excludedIds=[],quantity}={}){
 if(!Array.isArray(expansion?.blocks)||!Array.isArray(availableIds)||!Array.isArray(excludedIds)||
    !Number.isSafeInteger(quantity)||quantity<1||quantity>MAX_BATCH)return fail('invalid_footprint');
 const graph=cedarCells(expansion);
 if(!graph)return fail('invalid_catalog');
 const excluded=new Set(excludedIds);
 const free=new Set(availableIds.filter(id=>graph.location.has(id)&&!excluded.has(id)));
 const seen=new Set();
 for(const id of [...free].sort()){
  if(seen.has(id))continue;
  const footprint=[id];
  seen.add(id);
  for(let i=0;i<footprint.length&&footprint.length<quantity;i++){
   for(const adjacent of graph.neighbors(footprint[i])){
    if(!free.has(adjacent)||seen.has(adjacent))continue;
    seen.add(adjacent);
    footprint.push(adjacent);
    if(footprint.length===quantity)break;
   }
  }
  if(footprint.length===quantity)return {ok:true,propertyIds:footprint.sort(),previewOnly:true};
 }
 return fail('insufficient_connected_parcels');
}

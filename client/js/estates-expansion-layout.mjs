import {cedarLotSite,cedarStreetPlan} from './estates-expansion-cedar.mjs';
// An opt-in planning catalog. Nothing in this module creates a listing or
// confers ownership. Version/ordinal are permanent allocation coordinates.
export const EXPANSION_LAYOUT_VERSION=1;
export const ESTATES_LEGACY_COUNTS=Object.freeze({trailer:10,apartment:3,starter:10,family:6,mansion:4});
export const ESTATE_TIER_LIMIT=1000;
export const ESTATE_LOTS_PER_BLOCK=40;
export const ESTATE_BLOCK_CAP=4;
const COLUMNS=4, ROWS=10, BLOCK_COLS=4, DX=27, DZ=24, W=COLUMNS*DX+8,H=ROWS*DZ+12;
const START_Z=-272;
export const EXPANSION_DISTRICTS=Object.freeze([
 ['trailer','cedar-trailer-parks','Cedar Trailer Parks',-2],
 ['apartment','crosswind-commons','Crosswind Apartments',-1],
 ['starter','maple-home-district','Maple Starter Homes',0],
 ['family','willow-home-district','Willow Family Homes',1],
 ['mansion','crescent-mansion-district','Crescent Mansion District',2]
].map(([tier,id,label,column])=>Object.freeze({tier,id,label,x:column*(W*BLOCK_COLS+32),z:START_Z-6})));
const BY_TIER=new Map(EXPANSION_DISTRICTS.map(d=>[d.tier,d]));
const FOOTPRINTS=Object.freeze({
 trailer:Object.freeze({width:6,depth:5,height:3}),
 apartment:Object.freeze({width:7,depth:8,height:10}),
 starter:Object.freeze({width:8,depth:7,height:5}),
 family:Object.freeze({width:10,depth:9,height:6}),
 mansion:Object.freeze({width:13,depth:11,height:8})
});
const CEDAR_HOME=Object.freeze({width:9,depth:4.6,height:3});
const LOT_SIZE=Object.freeze({width:20,depth:18,height:.3});
const point=(x,y,z)=>Object.freeze({x,y,z});
const area=(minX,maxX,minZ,maxZ)=>Object.freeze({minX,maxX,minZ,maxZ});
const rect=(id,kind,position,dimensions,material)=>Object.freeze({id,kind,position,dimensions:Object.freeze(dimensions),material});
const road=(id,x,z,width,depth)=>rect(id,'expansion-road',point(x,.045,z),{width,depth,height:.09},'asphalt');
const closer=(p,b)=>Math.hypot(Math.max(b.minX-p.x,0,p.x-b.maxX),Math.max(b.minZ-p.z,0,p.z-b.maxZ));
const within=(b,x,z,r=0)=>x>=b.minX+r&&x<=b.maxX-r&&z>=b.minZ+r&&z<=b.maxZ-r;
const own=(o,k)=>Object.hasOwn(o,k);

function requestedCounts(released) {
 if(released==null)return {};
 if(typeof released!=='object'||Array.isArray(released))throw new TypeError('Released Estates inventory must be a tier count object');
 for(const [tier,total] of Object.entries(released)){
   if(!own(ESTATES_LEGACY_COUNTS,tier))throw new TypeError('Unknown Estates expansion tier '+tier);
   if(!Number.isSafeInteger(total)||total<ESTATES_LEGACY_COUNTS[tier]||total>ESTATE_TIER_LIMIT)throw new RangeError('Invalid Estates inventory total for '+tier);
 }
 return released;
}

export function estateExpansionProperty(tier,ordinal) {
 const d=BY_TIER.get(tier);
 if(!d||!Number.isSafeInteger(ordinal)||ordinal<=ESTATES_LEGACY_COUNTS[tier]||ordinal>ESTATE_TIER_LIMIT)
  throw new RangeError('Invalid Estates expansion allocation');
 const n=String(ordinal).padStart(4,'0');
 return Object.freeze({id:tier+'-'+n,tier,address:d.label+' '+n,district:d.id,layout:Object.freeze({version:EXPANSION_LAYOUT_VERSION,ordinal})});
}

function blockSite(d,index) {
 const row=Math.floor(index/BLOCK_COLS),col=index%BLOCK_COLS;
 const x=d.x+(col-(BLOCK_COLS-1)/2)*W,z=START_Z-(row+.5)*H;
 return {x,z,bounds:area(x-W/2,x+W/2,z-H/2,z+H/2)};
}

function expansionBlock(d,index,properties) {
 const {x,z,bounds}=blockSite(d,index),id='expansion-'+d.tier+'-block-'+index;
 const lots=properties.map((property,j)=>{
   const row=Math.floor(j/COLUMNS),col=j%COLUMNS;
   const cedar=d.tier==='trailer'?cedarLotSite(bounds,x,j):null;
   const lx=cedar?.x??x+(col-(COLUMNS-1)/2)*DX,lz=cedar?.z??z+(row-(ROWS-1)/2)*DZ;
   const dimensions=cedar?{width:cedar.width,depth:cedar.depth,height:LOT_SIZE.height}:LOT_SIZE;
   return Object.freeze({...rect('estate-lot-'+property.id,'property-lot',point(lx,.15,lz),dimensions,'lot-boundary'),
     blockId:id,propertyId:property.id,address:property.address,tier:property.tier,district:property.district,buildingFootprint:cedar?CEDAR_HOME:FOOTPRINTS[property.tier]});
 });
 const cedar=d.tier==='trailer'?cedarStreetPlan({bounds,x,lots}):null;
 const roads=cedar?[]:[
  road(id+'-main',x,z,5,H),
  road(id+'-west',bounds.minX+2,z,4,H),
  road(id+'-east',bounds.maxX-2,z,4,H),
  ...Array.from({length:ROWS+1},(_,i)=>road(id+'-street-'+i,x,z+(i-ROWS/2)*DZ,W,3.6)),
 ];
 const terrain=rect(id+'-ground','expansion-ground',point(x,-.11,z),{width:W,depth:H,height:.22},'grass');
 return Object.freeze({id,index,tier:d.tier,district:d.id,bounds,lots:Object.freeze(lots),terrain,roads:Object.freeze(roads),...(cedar&&{cedar})});
}

/** Released counts are totals, not additions. Missing tiers add no lots. */
export function buildEstateExpansion({released={},legacyProperties=[]}={}) {
 const configured=requestedCounts(released);
 if(!Array.isArray(legacyProperties))throw new TypeError('Legacy Estates inventory must be an array');
 const known=new Set(legacyProperties.map(p=>p?.id)),properties=[],blocks=[],districts=[],lotById=new Map();
 for(const d of EXPANSION_DISTRICTS){
   const total=configured[d.tier]??ESTATES_LEGACY_COUNTS[d.tier],added=total-ESTATES_LEGACY_COUNTS[d.tier];
   if(!added)continue;
   const local=[];
   for(let j=0;j<added;j++){
     const property=estateExpansionProperty(d.tier,ESTATES_LEGACY_COUNTS[d.tier]+1+j);
     if(known.has(property.id))throw new Error('Estate expansion ID collides with legacy inventory: '+property.id);
     known.add(property.id);properties.push(property);local.push(property);
   }
   const districtBlocks=[];
   for(let j=0;j<local.length;j+=ESTATE_LOTS_PER_BLOCK){
     const block=expansionBlock(d,j/ESTATE_LOTS_PER_BLOCK,local.slice(j,j+ESTATE_LOTS_PER_BLOCK));
     blocks.push(block);districtBlocks.push(block);
     for(const lot of block.lots)lotById.set(lot.propertyId,lot);
   }
   districts.push(Object.freeze({...d,added,total,arrival:point(districtBlocks[0].terrain.position.x,0,START_Z+4),blocks:Object.freeze(districtBlocks)}));
 }
 // A north causeway goes over the existing water; a connector links the first
 // block of every released district. It never fills or moves the old shoreline.
 const corridors=[],connectorRoads=[];
 if(districts.length){
   const x=[0];
   for(const district of districts){
     const firstRow=district.blocks.filter(b=>b.index<BLOCK_COLS);
     for(const b of firstRow)x.push(b.bounds.minX,b.bounds.maxX);
   }
   const west=Math.min(...x),east=Math.max(...x);
   corridors.push(area(-6,6,START_Z+3,-139),area(west,east,START_Z-4,START_Z+10));
   connectorRoads.push(road('estates-north-causeway',0,(START_Z+3-139)/2,12,-139-START_Z-3),
     road('estates-north-connector',(west+east)/2,START_Z+3,east-west,14));
 }
 const fixed=Object.freeze(blocks),coords=[...fixed.map(b=>b.bounds),...corridors],lots=Object.freeze(fixed.flatMap(b=>b.lots));
 // Coordinates address the lattice directly. Walking and per-frame collision
 // don't visit every parcel, even in the synthetic 5,000-property case.
 const spatial=(x,z,radius=0,district=null)=>{
   const out=[];
   for(const d of districts){
     if(district&&d.id!==district)continue;
     const left=d.x-W*BLOCK_COLS/2;
     const loC=Math.max(0,Math.floor((x-radius-left)/W)),hiC=Math.min(BLOCK_COLS-1,Math.floor((x+radius-left)/W));
     const loR=Math.max(0,Math.floor((START_Z-z-radius)/H)),hiR=Math.min(Math.floor((d.blocks.length-1)/BLOCK_COLS),Math.floor((START_Z-z+radius)/H));
     for(let col=loC;col<=hiC;col++)for(let row=loR;row<=hiR;row++){
       const b=d.blocks[row*BLOCK_COLS+col];if(b)out.push(b);
     }
   }
   return out;
 };
 const land=(x,z)=>corridors.some(b=>within(b,x,z))||spatial(x,z,.00001).some(b=>within(b.bounds,x,z));
 const bounds=coords.length?area(Math.min(-145,...coords.map(b=>b.minX)),Math.max(145,...coords.map(b=>b.maxX)),
    Math.min(-155,...coords.map(b=>b.minZ)),155):area(-145,145,-155,155);
 return Object.freeze({
   version:EXPANSION_LAYOUT_VERSION,districts:Object.freeze(districts),properties:Object.freeze(properties),blocks:fixed,lots,bounds,
   corridors:Object.freeze(corridors),connectorRoads:Object.freeze(connectorRoads),
   lotFor:id=>lotById.get(id)??null,
   isWalkable(x,z,r=0){
     if(!land(x,z))return false;
     return !r||Array.from({length:8},(_,i)=>i*Math.PI/4).every(a=>land(x+Math.cos(a)*r,z+Math.sin(a)*r));
   },
   // Collision queries include both neighbors at a seam, independent of the visual window.
   collisionLots(x,z,margin=10){return spatial(x,z,margin).filter(b=>closer({x,z},b.bounds)<=margin).flatMap(b=>b.lots);},
   nearbyBlocks(p,{radius=112,maxBlocks=ESTATE_BLOCK_CAP,district=null}={}){
     if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z)||!Number.isFinite(radius)||radius<0||!Number.isSafeInteger(maxBlocks)||maxBlocks<1||maxBlocks>ESTATE_BLOCK_CAP)return [];
     return spatial(p.x,p.z,radius,district).flatMap(b=>{
       const distance=closer(p,b.bounds);
       return distance<=radius?[[b,distance]]:[];
     }).sort((a,b)=>a[1]-b[1]||a[0].id.localeCompare(b[0].id)).slice(0,maxBlocks).map(([b])=>b);
   }
 });
}

/** Read-only tool for projecting alternatives; it never mutates the input. */
export function previewEstateExpansion(catalog,released={}){
 if(!Array.isArray(catalog?.properties)||!Array.isArray(catalog?.tiers))throw new TypeError('Estate catalog required');
 const plan=buildEstateExpansion({released,legacyProperties:catalog.properties});
 return Object.freeze({
  ...plan,
  catalog:Object.freeze({...catalog,saleStatus:'expansion_preview_not_for_sale',
    properties:Object.freeze([...catalog.properties,...plan.properties])})
 });
}

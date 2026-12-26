import {renderCedarStreets} from './estates-expansion-cedar-render.mjs';
import {renderEstateHouses,setEstateHouseNight} from './estates-house-design.mjs';
import {disposeEstateSurfaceMaterial} from './estates-material-fidelity.mjs';
import {ESTATE_BLOCK_CAP} from './estates-expansion-layout.mjs';
import {visibleEstateBlock} from './estates-expansion-visibility.mjs';

const COLORS=Object.freeze({trailer:0xcf8459,apartment:0x73c5c5,starter:0x86b77d,family:0x7b9fc2,mansion:0xd1b368});
const LOD_COLORS=Object.freeze({trailer:0xc8b9a6,apartment:0x7f9fb3,starter:0x9eb29d,family:0x8da1b8,mansion:0xcab892});

const closer=(p,b)=>Math.hypot(Math.max(b.minX-p.x,0,p.x-b.maxX),Math.max(b.minZ-p.z,0,p.z-b.maxZ));

const settle=(T,parent,list,color,name)=>{
 if(!list.length)return 0;
 const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({color,roughness:.91});
 const node=new T.InstancedMesh(geo,mat,list.length),t=new T.Object3D();
 node.name=name;
 list.forEach((b,i)=>{
   const p=b.position,d=b.dimensions;t.position.set(p.x,p.y,p.z);t.scale.set(d.width,d.height,d.depth);
   t.updateMatrix();node.setMatrixAt(i,t.matrix);
 });
 node.instanceMatrix.needsUpdate=true;node.computeBoundingSphere?.();parent.add(node);
 return 1;
};

function renderLodHouses(T,parent,lots,tier){
 if(!lots.length)return 0;
 const list=lots.map(lot=>{
   const f=lot.buildingFootprint||{width:6,depth:5,height:3};
   return {
     position:{x:lot.position.x,y:f.height/2+.15,z:lot.position.z},
     dimensions:{width:f.width,depth:f.depth,height:f.height}
   };
 });
 return settle(T,parent,list,LOD_COLORS[tier]??0xc8b9a6,'district-houses-lod-'+tier);
}

function disposeGroup(group){
 const geo=new Set(),mats=new Set(),instanced=new Set();
 group.traverse?.(n=>{
   if(n.geometry)geo.add(n.geometry);
   if(n.isInstancedMesh)instanced.add(n);
   for(const m of Array.isArray(n.material)?n.material:n.material?[n.material]:[])mats.add(m);
 });
 for(const node of instanced)node.dispose?.();
 for(const geometry of geo)geometry.dispose?.();
 for(const mat of mats)disposeEstateSurfaceMaterial(mat);
 group.parent?.remove(group);
}

function borders(block){
 const out=[];
 for(const lot of block.lots){
  const {width:w,depth:d}=lot.dimensions,{x,z}=lot.position;
  // Two wide yard edges, spaced apart to remain readable on mobile GPUs.
  for(const s of [-1,1])out.push({position:{x,y:.018,z:z+s*(d/2-.5)},dimensions:{width:w-1,height:.036,depth:.45}});
 }
 return out;
}

function lotSignature(block,isLotVisible){
 const ids=[];
 for(const lot of block.lots){
   if(isLotVisible(lot.propertyId))ids.push(lot.propertyId);
 }
 return ids.join(',');
}

function countDrawCalls(group){
 let calls=0;
 group.traverse?.(n=>{if(n.isMesh||n.isInstancedMesh||n.isLineSegments)calls++;});
 return calls;
}

/**
 * Stream only the nearest expansion blocks (bounded budget for phones) with:
 * - Reveal-on-settlement (never renders unpurchased trailers)
 * - Instanced assets + LOD silhouettes for far blocks
 * - Incremental updates when new lots settle (never rebuilds unchanged blocks or the island)
 */
export function createEstatesExpansionRenderer({
 THREE,scene,expansion,preview=false,live=false,maxBlocks=ESTATE_BLOCK_CAP,
 isLotVisible=()=>true,lodDistance=140
}={}){
 if(preview!==true&&live!==true)throw new Error('Expansion renderer requires explicit preview:true or live:true mode');
 if(typeof isLotVisible!=='function'||!scene?.add||!THREE?.InstancedMesh||!THREE.Object3D||!expansion?.nearbyBlocks||
    !Number.isSafeInteger(maxBlocks)||maxBlocks<1||maxBlocks>ESTATE_BLOCK_CAP||
    !Number.isFinite(lodDistance)||lodDistance<0)throw new TypeError('Invalid Estates expansion renderer options');

 const root=new THREE.Group();
 root.name=live?'estates-expansion-live':'estates-expansion-preview-no-sales';
 scene.add(root);

 const connector=new THREE.Group();
 connector.name='estates-expansion-connector';
 root.add(connector);

 let currentExpansion=expansion;
 let currentIsVisible=isLotVisible;
 let connectorSig='';
 function syncConnector(){
   const sig=(currentExpansion.connectorRoads||[]).map(r=>r.id+':'+r.dimensions.width+':'+r.dimensions.depth+':'+r.position.x+':'+r.position.z).join('|');
   if(sig===connectorSig)return false;
   while(connector.children.length){
     const child=connector.children[0];
     disposeGroup(child);
   }
   connectorSig=sig;
   if(currentExpansion.connectorRoads?.length){
     settle(THREE,connector,currentExpansion.connectorRoads,0x4f504f,'north-causeway-and-access-road');
   }
   return true;
 }
 syncConnector();

 const active=new Map();
 let disposed=false,night=false,last=null,changed=false;
 let blockMounts=0,blockUpdates=0,blockDisposals=0;

 function mountBlock(plannedBlock,useLod,isUpdate=false){
   const sig=lotSignature(plannedBlock,currentIsVisible);
   const block=visibleEstateBlock(plannedBlock,currentIsVisible);
   const group=new THREE.Group();
   group.name=block.id;
   root.add(group);
   settle(THREE,group,[block.terrain],0x607650,'district-grass');
   if(block.cedar)renderCedarStreets(THREE,group,block.cedar);
   else{
     settle(THREE,group,block.roads,0x44474a,'district-streets');
     settle(THREE,group,borders(block),COLORS[block.tier]??0xd9ae63,'district-lot-markers');
   }
   if(block.lots.length){
     if(useLod)renderLodHouses(THREE,group,block.lots,block.tier);
     else renderEstateHouses(THREE,group,block.lots);
   }
   if(night&&!useLod)setEstateHouseNight(group,true);
   active.set(block.id,{group,block,sig,lod:useLod});
   if(isUpdate)blockUpdates++; else blockMounts++;
 }

 function update(position,{district=null,radius=112,force=false}={}){
   if(disposed||!Number.isFinite(position?.x)||!Number.isFinite(position?.z))return false;
   if(!force&&last&&last.district===district&&last.radius===radius&&Math.hypot(last.x-position.x,last.z-position.z)<4)return false;
   last={x:position.x,z:position.z,district,radius};
   const ids=new Set();
   const want=currentExpansion.nearbyBlocks(position,{radius,maxBlocks,district});
   changed=false;
   for(const b of want)ids.add(b.id);
   for(const [id,rec] of active){
     if(!ids.has(id)){
       disposeGroup(rec.group);
       active.delete(id);
       blockDisposals++;
       changed=true;
     }
   }
   for(const b of want){
     const dist=closer(position,b.bounds);
     const useLod=dist>lodDistance;
     const existing=active.get(b.id);
     const sig=lotSignature(b,currentIsVisible);
     if(!existing){
       mountBlock(b,useLod,false);
       changed=true;
     } else if(existing.sig!==sig||existing.lod!==useLod){
       disposeGroup(existing.group);
       blockDisposals++;
       mountBlock(b,useLod,true);
       changed=true;
     }
   }
   return changed;
 }

 /** Incrementally apply newly settled lots/expansion without rebuilding unchanged blocks or the legacy island. */
 function syncState({expansion:nextExpansion=currentExpansion,isLotVisible:nextVisible=currentIsVisible,position=last}={}){
   if(disposed)return false;
   if(typeof nextVisible!=='function'||!nextExpansion?.nearbyBlocks)throw new TypeError('Invalid syncState payload');
   currentExpansion=nextExpansion;
   currentIsVisible=nextVisible;
   const connChanged=syncConnector();
   const blocksChanged=position?update(position,{district:position.district??last?.district??null,radius:position.radius??last?.radius??112,force:true}):false;
   return connChanged||blocksChanged;
 }

 function getStats(){
   let lodBlocks=0,detailedBlocks=0,visibleLots=0;
   for(const rec of active.values()){
     if(rec.lod)lodBlocks++; else detailedBlocks++;
     visibleLots+=rec.block.lots.length;
   }
   return Object.freeze({
     mode:live?'live':'preview',
     activeBlocks:active.size,
     maxBlocks,
     lodBlocks,
     detailedBlocks,
     visibleLots,
     drawCallEstimate:countDrawCalls(root),
     blockMounts,
     blockUpdates,
     blockDisposals,
     islandRebuilds:0,
   });
 }

 return Object.freeze({
   root,
   update,
   syncState,
   getStats,
   preview:!live,
   live:!!live,
   setNight(value){
     if(disposed)return false;
     night=!!value;
     for(const r of active.values())if(!r.lod)setEstateHouseNight(r.group,night);
     return true;
   },
   get visibleLots(){return Object.freeze([...active.values()].flatMap(r=>r.block.lots));},
   get activeBlocks(){return Object.freeze([...active.keys()]);},
   dispose(){
     if(disposed)return false;
     disposed=true;
     disposeGroup(root);
     active.clear();
     return true;
   }
 });
}

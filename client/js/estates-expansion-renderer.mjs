import {renderCedarStreets} from './estates-expansion-cedar-render.mjs';
import {renderEstateHouses,setEstateHouseNight} from './estates-house-design.mjs';
import {disposeEstateSurfaceMaterial} from './estates-material-fidelity.mjs';
import {ESTATE_BLOCK_CAP} from './estates-expansion-layout.mjs';
import {visibleEstateBlock} from './estates-expansion-visibility.mjs';
const COLORS=Object.freeze({trailer:0xcf8459,apartment:0x73c5c5,starter:0x86b77d,family:0x7b9fc2,mansion:0xd1b368});
const settle=(T,parent,list,color,name)=>{
 if(!list.length)return;
 const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({color,roughness:.91});
 const node=new T.InstancedMesh(geo,mat,list.length),t=new T.Object3D();
 node.name=name;
 list.forEach((b,i)=>{
   const p=b.position,d=b.dimensions;t.position.set(p.x,p.y,p.z);t.scale.set(d.width,d.height,d.depth);
   t.updateMatrix();node.setMatrixAt(i,t.matrix);
 });
 node.instanceMatrix.needsUpdate=true;node.computeBoundingSphere?.();parent.add(node);
};
function disposeBlock(group){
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

/**
 * Render only the four nearest blocks (or a tighter phone budget).
 * This is deliberately a read-only expansion renderer, not the sales UI.
 */
export function createEstatesExpansionRenderer({THREE,scene,expansion,preview=false,maxBlocks=ESTATE_BLOCK_CAP,isLotVisible=()=>true}={}){
 if(preview!==true)throw new Error('Expansion renderer requires explicit read-only preview mode');
 if(typeof isLotVisible!=='function'||!scene?.add||!THREE?.InstancedMesh||!THREE.Object3D||!expansion?.nearbyBlocks||
    !Number.isSafeInteger(maxBlocks)||maxBlocks<1||maxBlocks>ESTATE_BLOCK_CAP)throw new TypeError('Invalid Estates expansion renderer options');
 const root=new THREE.Group();root.name='estates-expansion-preview-no-sales';scene.add(root);
 const connector=new THREE.Group();connector.name='estates-expansion-preview-connector';root.add(connector);
 settle(THREE,connector,expansion.connectorRoads,0x4f504f,'north-causeway-and-access-road');
 const active=new Map();let disposed=false,night=false,last=null,changed=false;
 function mount(plannedBlock){
   const block=visibleEstateBlock(plannedBlock,isLotVisible);
   const group=new THREE.Group();group.name=block.id;root.add(group);
   settle(THREE,group,[block.terrain],0x607650,'district-grass');
   if(block.cedar)renderCedarStreets(THREE,group,block.cedar);
   else{
     settle(THREE,group,block.roads,0x44474a,'district-streets');
     settle(THREE,group,borders(block),COLORS[block.tier]??0xd9ae63,'district-lot-markers');
   }
   renderEstateHouses(THREE,group,block.lots);
   if(night)setEstateHouseNight(group,true);
   active.set(block.id,{group,block});
 }
 function update(position,{district=null,radius=112}={}){
   if(disposed||!Number.isFinite(position?.x)||!Number.isFinite(position?.z))return false;
   if(last&&last.district===district&&last.radius===radius&&Math.hypot(last.x-position.x,last.z-position.z)<4)return false;
   last={x:position.x,z:position.z,district,radius};
   const ids=new Set(),want=expansion.nearbyBlocks(position,{radius,maxBlocks,district});changed=false;
   for(const b of want)ids.add(b.id);
   for(const [id,rec] of active)if(!ids.has(id)){disposeBlock(rec.group);active.delete(id);changed=true;}
   for(const b of want)if(!active.has(b.id)){mount(b);changed=true;}
   return changed;
 }
 return Object.freeze({
   root,update,preview:true,
   setNight(value){if(disposed)return false;night=!!value;for(const r of active.values())setEstateHouseNight(r.group,night);return true;},
   get visibleLots(){return Object.freeze([...active.values()].flatMap(r=>r.block.lots));},
   get activeBlocks(){return Object.freeze([...active.keys()]);},
   dispose(){if(disposed)return false;disposed=true;disposeBlock(root);active.clear();return true;}
 });
}

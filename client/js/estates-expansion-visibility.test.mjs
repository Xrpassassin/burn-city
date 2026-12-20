import test from 'node:test';
import assert from 'node:assert/strict';
import {buildEstateExpansion} from './estates-expansion-layout.mjs';
import {issuedEstateLotVisibility,visibleEstateBlock} from './estates-expansion-visibility.mjs';
const plan=buildEstateExpansion({released:{trailer:160}});
function projected(ids){
 const filter=issuedEstateLotVisibility(ids);
 return plan.blocks.map(b=>visibleEstateBlock(b,filter));
}
test('0, 1, 17, and 150 issued titles reveal exactly their homes and driveways',()=>{
 const ids=plan.properties.map(p=>p.id);
 for(const n of [0,1,17,150]){
  const blocks=projected(ids.slice(0,n));
  const lots=blocks.flatMap(b=>b.lots.map(l=>l.propertyId));
  const driveways=blocks.flatMap(b=>b.cedar.driveways.map(d=>d.propertyId)).sort();
  assert.deepEqual(lots,ids.slice(0,n));
  assert.deepEqual(driveways,ids.slice(0,n));
  assert.equal(blocks[0].cedar.roads,plan.blocks[0].cedar.roads,'public roads do not move');
 }
});
test('sparse issued lots reveal by exact ID, not prefix or block count; later titles do not move old homes',()=>{
 const first=['trailer-0014','trailer-0159'],added=['trailer-0051','trailer-0130'];
 const old=projected(first).flatMap(b=>b.lots);
 assert.deepEqual(old.map(l=>l.propertyId),first);
 const later=projected([...first,...added,'trailer-0999','trailer-0014']).flatMap(b=>b.lots);
 assert.equal(later.length,4);
 for(const lot of old)assert.equal(later.find(p=>p.propertyId===lot.propertyId),lot);
 assert.throws(()=>issuedEstateLotVisibility([{propertyId:first[0],status:'reserved'}]),/issued expansion lot IDs/);
});
test('the real preview renderer mounts only issued home and driveway geometry',async ()=>{
 const THREE=await import('../vendor/three/build/three.module.min.js');
 const {createEstatesExpansionRenderer}=await import('./estates-expansion-renderer.mjs');
 const first=plan.blocks[0],origin=first.terrain.position,id=first.lots[6].propertyId;
 for(const ids of [[],[id]]){
  const scene=new THREE.Scene();
  const view=createEstatesExpansionRenderer({THREE,scene,expansion:plan,preview:true,maxBlocks:1,isLotVisible:issuedEstateLotVisibility(ids)});
  try{
   view.update(origin);
   assert.deepEqual(view.visibleLots.map(l=>l.propertyId),ids);
   const block=view.root.getObjectByName(first.id);
   assert.ok(block.getObjectByName('cedar-asphalt'),'road infrastructure remains visible');
   assert.equal(Boolean(block.getObjectByName('cedar-concrete')),ids.length>0);
   let house=false;
   block.traverse(n=>{if(n.name.startsWith('estates-houses-'))house=true;});
   assert.equal(house,ids.length>0);
  }finally{view.dispose();}
 }
});

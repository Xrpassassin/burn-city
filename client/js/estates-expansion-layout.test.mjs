import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {ESTATES_LEGACY_COUNTS,ESTATE_LOTS_PER_BLOCK,buildEstateExpansion,estateExpansionProperty,previewEstateExpansion} from './estates-expansion-layout.mjs';
import {createEstatesExpansionRenderer} from './estates-expansion-renderer.mjs';
import {buildEstatesIslandScene} from './estates-island-scene.mjs';
import {createEstatesIslandNavigation} from './estates-island-navigation.mjs';
const catalog=JSON.parse(readFileSync(new URL('../data/estate-catalog.json',import.meta.url),'utf8'));
const input=JSON.stringify(catalog),legacy=buildEstatesIslandScene({catalog});
const legacyOptions={legacyProperties:catalog.properties};
assert.equal(legacy.lots.length,33);
assert.equal(buildEstateExpansion(legacyOptions).properties.length,0,'no inventory expansion by default');
for(const [tier,count] of Object.entries(ESTATES_LEGACY_COUNTS))assert.equal(count,catalog.properties.filter(p=>p.tier===tier).length);

const preview=previewEstateExpansion(catalog,{trailer:1000});
assert.equal(preview.catalog.saleStatus,'expansion_preview_not_for_sale');
assert.equal(JSON.stringify(catalog),input,'no production catalog changes');
assert.equal(preview.catalog.properties.filter(p=>p.tier==='trailer').length,1000);
assert.equal(preview.properties.length,990);
assert.equal(preview.blocks.length,Math.ceil(990/ESTATE_LOTS_PER_BLOCK));
assert.deepEqual(preview.properties[0],{id:'trailer-0011',tier:'trailer',address:'Cedar Trailer Parks 0011',district:'cedar-trailer-parks',layout:{version:1,ordinal:11}});
assert.equal(preview.properties.at(-1).id,'trailer-1000');
const incremental=buildEstateExpansion({released:{trailer:42,starter:35},...legacyOptions});
const grown=buildEstateExpansion({released:{trailer:1000,starter:1000,family:1000,apartment:1000,mansion:1000},...legacyOptions});
assert.equal(grown.properties.length+catalog.properties.length,5000);
assert.equal(new Set(grown.properties.map(p=>p.id)).size,grown.properties.length);
for(const p of incremental.properties){
 assert.deepEqual(grown.properties.find(x=>x.id===p.id),p,'address and allocation never change');
 assert.deepEqual(grown.lotFor(p.id),incremental.lotFor(p.id),'physical lot never moves on release');
}
assert.equal(new Set(grown.districts.map(d=>d.id)).size,5);
assert.ok(grown.blocks.every(b=>b.lots.every(l=>l.district===b.district&&l.tier===b.tier)));
for(const block of grown.blocks)for(const l of block.lots){
 const a=l.position,w=l.dimensions.width/2,z=l.dimensions.depth/2;
 assert.ok(a.x-w>=block.bounds.minX&&a.x+w<=block.bounds.maxX&&a.z-z>=block.bounds.minZ&&a.z+z<=block.bounds.maxZ);
 for(const b of block.lots){
  if(l===b)continue;
  assert.ok(Math.abs(a.x-b.position.x)>=w+b.dimensions.width/2||Math.abs(a.z-b.position.z)>=z+b.dimensions.depth/2);
 }
}
assert.throws(()=>buildEstateExpansion({released:{trailer:1001}}),RangeError);
assert.throws(()=>buildEstateExpansion({released:{trailer:9}}),RangeError);
assert.throws(()=>buildEstateExpansion({released:{trailer:32.5}}),RangeError);
assert.throws(()=>buildEstateExpansion({released:{mystery:100}}),TypeError);
assert.throws(()=>buildEstateExpansion({released:{trailer:11},legacyProperties:[{id:'trailer-0011'}]}),/collides/);
assert.throws(()=>estateExpansionProperty('trailer',10),RangeError);

// Four adjacent Cedar blocks form the sample 150-new-lot neighborhood.
const park=previewEstateExpansion(catalog,{trailer:160});
assert.equal(park.lots.length,150);
assert.equal(park.blocks.length,4);
for(const [i,b] of park.blocks.entries()){
 const {roads,turnarounds,driveways}=b.cedar;
 assert.equal(roads.length,4);assert.equal(turnarounds.length,2);
 assert.equal(driveways.length,b.lots.length);
 assert.equal(new Set(driveways.map(d=>d.propertyId)).size,b.lots.length);
 const feeder=roads.find(r=>r.id==='feeder');
 assert.equal(feeder.points[0].x,b.bounds.minX);
 assert.equal(feeder.points[1].x,b.bounds.maxX);
 if(i>0){
  const previous=park.blocks[i-1].cedar.roads.find(r=>r.id==='feeder');
  assert.deepEqual(previous.points[1],feeder.points[0],'feeder connects across each block edge');
 }
 for(const [j,r] of roads.filter(r=>r.id.endsWith('-court')).entries()){
  assert.equal(r.width,6.4);
  assert.equal(r.points[0].z,feeder.points[0].z,'court joins the feeder');
  assert.equal(new Set(r.points.map(p=>p.x)).size>2,true,'court curves rather than repeating a grid line');
  const g=turnarounds[j];
  assert.deepEqual(r.points.at(-1),{x:g.x,z:g.z});
  assert.ok(g.radius>=10&&g.z-g.radius>b.bounds.minZ,'bulb fits inside the block');
  for(const lot of b.lots){
   const x=Math.max(Math.abs(lot.position.x-g.x)-lot.dimensions.width/2,0);
   const z=Math.max(Math.abs(lot.position.z-g.z)-lot.dimensions.depth/2,0);
   assert.ok(Math.hypot(x,z)>g.radius+1,'no driveway bulb consumes a yard');
  }
  for(const d of driveways.filter(d=>Math.sign(d.curbX-b.terrain.position.x)===Math.sign(g.x-b.terrain.position.x))){
   assert.ok(r.points.some(p=>p.x===d.curbX&&p.z===d.z),'the drive connects to the actual curved road');
   assert.ok(Math.abs(d.x2-d.curbX)<r.width/2,'the drive overlaps the paved edge');
  }
 }
}
assert.ok(grown.blocks.filter(b=>b.tier!=='trailer').every(b=>!b.cedar&&b.roads.length>0));

const scene=buildEstatesIslandScene({catalog,expansion:grown});
assert.deepEqual(scene.lots.slice(0,33),legacy.lots,'legacy lot IDs/coordinates unchanged');
assert.deepEqual(scene.objects,legacy.objects,'objects start with original island only');
assert.deepEqual(scene.fishingSpots,legacy.fishingSpots);
assert.deepEqual(scene.spawn,legacy.spawn);
assert.equal(scene.lots.length,5000);
const nav=createEstatesIslandNavigation({manifest:scene});
assert.equal(nav.buildingColliderCount,5000);
const expandedLot=grown.lotFor('trailer-1000'),arrival=nav.propertyApproach('trailer-1000');
assert.ok(arrival&&nav.isWalkable(arrival));
assert.equal(nav.isWalkable(expandedLot.position),false,'far-off building collider is always authoritative');
assert.equal(nav.nearbyProperty(arrival)?.propertyId,expandedLot.propertyId);
assert.ok(nav.isWalkable({x:0,y:0,z:-210}),'north causeway traverses water');
assert.equal(nav.isWalkable({x:20,y:0,z:-210}),false,'water away from causeway still blocks');
const one=grown.blocks[0],two=grown.blocks[1],x=one.bounds.maxX,z=two.terrain.position.z;
assert.equal(one.bounds.maxX,two.bounds.minX,'adjacent blocks share an edge');
assert.ok(grown.isWalkable(x,z,.8),'walkable street does not gain a seam at block edge');
assert.ok(nav.move({x:x-.6,y:0,z},{x:1.2,y:0,z}).position.x>x,'player can actually cross the streamed block edge');

const world=new THREE.Scene();
assert.throws(()=>createEstatesExpansionRenderer({THREE,scene:world,expansion:grown}),/read-only preview/);
const previewWorld=createEstatesExpansionRenderer({THREE,scene:world,expansion:grown,preview:true,maxBlocks:3});
assert.equal(previewWorld.activeBlocks.length,0);
const p={x:one.terrain.position.x,z:one.terrain.position.z};
previewWorld.update(p);
assert.ok(previewWorld.activeBlocks.length>0&&previewWorld.activeBlocks.length<=3);
assert.ok(previewWorld.visibleLots.length<=3*ESTATE_LOTS_PER_BLOCK);
const old=previewWorld.root.children.find(x=>x.name===one.id);
assert.ok(old.getObjectByName('cedar-asphalt')?.geometry.attributes.position.count>0);
assert.ok(old.getObjectByName('cedar-concrete')?.geometry.attributes.position.count>0);
let disposed=0;old.traverse(x=>x.geometry?.addEventListener('dispose',()=>disposed++));
assert.equal(previewWorld.update(p),false,'stationary frame does not rebuild geometry');
previewWorld.update(arrival,{district:'cedar-trailer-parks'});
assert.ok(previewWorld.activeBlocks.includes(expandedLot.blockId));
assert.ok(disposed>0&&!old.parent,'retired blocks release GPU resources');
assert.ok(previewWorld.setNight(true));
assert.ok(previewWorld.dispose());assert.equal(world.children.length,0);
assert.equal(previewWorld.update(p),false);
console.log('Estates growth: 1,000 trailers, 5,000 mixed allocations, stable lots and addresses, navigable block seams, bounded rendering passed');

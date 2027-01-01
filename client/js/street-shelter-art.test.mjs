import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
const mergeGeometries=parts=>{
 const g=new THREE.BufferGeometry();
 for(const key of ['position','normal','color']){
   assert.ok(parts.every(p=>!p.index&&!p.attributes.uv&&p.attributes[key].itemSize===3));
   const arrays=parts.map(p=>p.attributes[key].array),merged=new Float32Array(arrays.reduce((n,x)=>n+x.length,0));
   let offset=0;for(const a of arrays){merged.set(a,offset);offset+=a.length;}
   g.setAttribute(key,new THREE.BufferAttribute(merged,3));
 }
 return g;
};
import {streetShelterEnabled,streetShelterPlan,buildStreetShelterSolid,buildStreetShelterGlass,streetShelterMaterial} from './street-shelter-art.mjs';
test('ordinary shelter plan stays in exact original occupied envelope with clear street entrance',()=>{
 for(const city of ['xrpl','solana','sui'])for(const flag of [null,'0','1','bad']){
  const q=new URLSearchParams();if(flag!==null)q.set('streetshelter',flag);
  assert.equal(streetShelterEnabled(q,city),city==='xrpl'&&(flag===null||flag==='1'));
 }
 const plan=streetShelterPlan();
 for(const b of plan.boxes){
   assert.ok(b.x-b.w/2>=-2.100001&&b.x+b.w/2<=2.100001&&b.y-b.h/2>=-.000001&&b.y+b.h/2<=3.210001&&b.z-b.d/2>=-.725001&&b.z+b.d/2<=1.100001);
   // At pedestrian height, retain only existing rear post, seat, and weather
   // plane positions. Front and existing sidewalk approach remain open.
   if(b.y-b.h/2<2.4)assert.ok(b.z-b.d/2>=.399999,'no new front obstacle');
 }
 assert.equal(plan.boxes.filter(b=>b.w===.12&&b.h===2.54&&b.z===.9).length,2);
 for(const b of plan.boxes.filter(b=>b.w===.12&&b.h===2.54))assert.ok(Math.hypot(b.w/2,b.d/2)<=.12&&Math.abs(b.x)===1.95);
 assert.equal(plan.boxes.filter(b=>b.w===3.4&&b.y===.48).length,5);
 for(const b of plan.boxes.filter(b=>b.w===3.4&&b.y===.48))assert.equal(b.y+b.h/2,.52);
 assert.deepEqual(plan.glass,{w:4,h:2.2,d:.05,x:0,y:1.3,z:1.05,color:0x9fd8ff});
});
test('actual geometry deterministic, finite, single instanced solid and original rear glass, bounded cost',()=>{
 const a=buildStreetShelterSolid(THREE,mergeGeometries),b=buildStreetShelterSolid(THREE,mergeGeometries),g=buildStreetShelterGlass(THREE);
 for(const key of ['position','normal','color']){assert.deepEqual(a.attributes[key].array,b.attributes[key].array);assert.ok(a.attributes[key].array.every(Number.isFinite))}
 assert.ok(a.attributes.position.count/3<=360);assert.equal(g.attributes.position.count/3,12);
 a.computeBoundingBox();g.computeBoundingBox();assert.ok(a.boundingBox.min.x>=-2.100001&&a.boundingBox.max.x<=2.100001&&a.boundingBox.max.y<2.8);
 const U={day:{value:1},storm:{value:0}},m=streetShelterMaterial(THREE,U);
 assert.equal(m.type,'MeshStandardMaterial');assert.equal(m.emissive.getHex(),0);assert.equal(m.userData.pocketCourtGrade.value,.58);assert.equal(m.vertexColors,true);assert.equal(m.transparent,false);
 for(const o of [a,b,g,m])o.dispose();
});

import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {PORTICO,PORTICO_POSTS,COURTYARD_ROAD_PAD,streetPorticoEnabled,streetPorticoIndex,streetPorticoApproach,streetPorticoApproachCandidates,streetPorticoPlan,buildStreetPorticoGeometry,buildStreetPorticoGlass,streetPorticoMaterial} from './street-portico-art.mjs';
test('ordinary and explicit XRPL pick one existing shelter only if its original sidewalk is clear',()=>{
 assert.equal(streetPorticoEnabled(new URLSearchParams('emberportico=1'),'xrpl'),true);
 assert.equal(streetPorticoEnabled(new URLSearchParams(),'xrpl'),true);
 for(const [s,city] of [['emberportico=0','xrpl'],['emberportico=bad','xrpl'],['emberportico=','xrpl'],['emberportico=1','solana'],['','solana'],['emberportico=1','sui'],['','sui']])assert.equal(streetPorticoEnabled(new URLSearchParams(s),city),false);
 const p={x:0,z:0,yaw:0};
 const clear=(x,z)=>Math.abs(z+5.9)>=4.8+COURTYARD_ROAD_PAD;
 const r=streetPorticoApproach(p,clear);
 assert.ok(r&&r.start.z<-.7&&Math.abs(r.start.z+5.9)>=3);
 assert.equal(streetPorticoApproachCandidates(p).length,15);
 assert.equal(streetPorticoApproach(p,()=>false),null);
 assert.equal(streetPorticoIndex([],clear),-1);
 const refs=[{x:8,z:0,yaw:0},{x:2,z:0,yaw:0}];const copy=JSON.stringify(refs);
 assert.equal(streetPorticoIndex(refs,clear),1);assert.equal(JSON.stringify(refs),copy);
});
test('two rear supports and original seat retain exact authored collisions and playable dimensions',()=>{
 assert.deepEqual(PORTICO_POSTS,[{x:-1.95,z:.9,r:.12,height:2.6},{x:1.95,z:.9,r:.12,height:2.6}]);
 const {boxes}=streetPorticoPlan(),seat=boxes.filter(p=>p.color===PORTICO.timber);
 assert.equal(seat.length,5);
 for(const p of seat){assert.equal(p.w,3.4);assert.equal(p.y+p.h/2,.52);assert.ok(p.z-p.d/2>=.399&&p.z+p.d/2<=.901);}
 assert.ok(PORTICO.ridge>PORTICO.eave&&PORTICO.ridge<=3.21);
});
test('actual Three.js roof, stone columns, weather back panel and material have bounded vertex buffers',()=>{
 const solid=buildStreetPorticoGeometry(THREE,parts=>{
   const g=new THREE.BufferGeometry();
   for(const name of ['position','normal','color']){
     assert.ok(parts.every(p=>!p.index&&!p.attributes.uv&&p.attributes[name].itemSize===3));
     const arrays=parts.map(p=>p.attributes[name].array),a=new Float32Array(arrays.reduce((n,x)=>n+x.length,0));
     let offset=0;for(const x of arrays){a.set(x,offset);offset+=x.length;}
     g.setAttribute(name,new THREE.BufferAttribute(a,3));
   }return g;
 });
 const glass=buildStreetPorticoGlass(THREE);solid.computeBoundingBox();glass.computeBoundingBox();
 const bounds=solid.boundingBox.clone().union(glass.boundingBox);
 assert.ok(bounds.min.x>=-2.201&&bounds.max.x<=2.201&&bounds.min.z>=-.851&&bounds.max.z<=1.251&&bounds.min.y>=-.001&&bounds.max.y<=3.211);
 assert.ok(solid.attributes.position.count/3<1800);assert.equal(glass.attributes.position.count/3,12);
 assert.ok(Object.values(solid.attributes).every(a=>a.array.every(Number.isFinite)));
 // Old rear pane unchanged: width 4, height 2.2, depth .05 at z=1.05.
 assert.ok(Math.abs(glass.boundingBox.min.x+2)<1e-6&&Math.abs(glass.boundingBox.max.x-2)<1e-6&&Math.abs(glass.boundingBox.min.y-.2)<1e-6&&Math.abs(glass.boundingBox.max.y-2.4)<1e-6&&Math.abs(glass.boundingBox.min.z-1.025)<1e-6&&Math.abs(glass.boundingBox.max.z-1.075)<1e-6);
 const U={day:{value:1},storm:{value:0}},m=streetPorticoMaterial(THREE,U);assert.equal(m.emissive.getHex(),0);assert.ok(m.roughness>.8);
 solid.dispose();glass.dispose();m.dispose();
});

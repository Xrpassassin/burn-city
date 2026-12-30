import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { dexSurveyReceipt } from './citizens-core.mjs';
import { makeLifeLayer, makeDexFieldMap, makeDexSurveyPresentation, stepDexSurvey } from './citizens-life.mjs';
registerHooks({resolve(s,c,n){if(s==='three')return {url:new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return n(s,c);}});
globalThis.self??=globalThis;globalThis.ProgressEvent??=class extends Event {};
globalThis.Image??=class {set src(v){this.height=1;setTimeout(()=>this.onload?.());}addEventListener(){}removeEventListener(){}};
globalThis.document??={createElementNS:()=>({}),createElement:()=>({getContext:()=>null})};
globalThis.fetch=async u=>{try{return new Response(readFileSync(fileURLToPath((typeof u==='string'?u:u.url).split('?')[0])));}catch{return new Response('',{status:404});}};
const THREE=await import('three'),{GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const row=['dex',4,0,57.5,0,0,26,'normal','aion-routine',1,'role-preference'];
assert.equal(dexSurveyReceipt(row),true);
for(const bad of [null,[],['dex',4,0,57.4,0,0,26,'normal','aion-routine',1,'role-preference'],row.map((x,i)=>i===5?1:x),row.map((x,i)=>i===7?'startled':x),row.map((x,i)=>i===9?0:x),row.map((x,i)=>i===10?'rest-need':x),row.map((x,i)=>i===0?'calloway':x),row.concat(3)])assert.equal(dexSurveyReceipt(bad),false);
const a={named:{id:'dex'},authorityBound:true,hidden:false,x:4,z:57.5,v:0,walkWeight:0,yaw:0,pace:1,habit:0,still:2,curious:.6};
let prior=0;
for(let i=0;i<90;i++){const w=stepDexSurvey(a,row,1/60);assert.ok(w>=prior&&w<=1&&w-prior<.13);prior=w;}
assert.ok(prior>.99);
for(const props of [{interrupted:true},{enabled:false}]){assert.equal(stepDexSurvey(a,row,1/60,props),0);for(let i=0;i<90;i++)stepDexSurvey(a,row,1/60);}
for(const [key,v] of [['x',5],['z',57.2],['v',.5],['walkWeight',.5]]){const old=a[key];a[key]=v;for(let i=0;i<90;i++)stepDexSurvey(a,row,1/60);assert.equal(a.dexSurveyW,0,key+' visual arrival not ready');a[key]=old;}
for(let i=0;i<90;i++)stepDexSurvey(a,row,1/60);assert.ok(a.dexSurveyW>.99);
a.authorityBound=false;assert.equal(stepDexSurvey(a,row,1/60),0);a.authorityBound=true;
const warn=console.warn;console.warn=()=>{};let g;
try{g=await new GLTFLoader().loadAsync(new URL('../assets/citizens/trekker.gltf',import.meta.url).href);}finally{console.warn=warn;}
const root=g.scene,bones={};root.traverse(o=>{if(o.isBone)bones[o.name.replace('.','')]=o;});
const mixer=new THREE.AnimationMixer(root),idle=mixer.clipAction(g.animations.find(a=>a.name==='Idle'));idle.play();mixer.update(0);
const s={model:'trekker',root,bones,agent:a};
const layer=makeLifeLayer(THREE),present=makeDexSurveyPresentation(THREE),vec=()=>new THREE.Vector3(),wp=b=>b.getWorldPosition(vec());
const shape=makeDexFieldMap(THREE),bounds=shape.geometry.boundingBox;
assert.ok(bounds.max.x-bounds.min.x<=.181&&bounds.max.z-bounds.min.z<=.131&&bounds.max.y-bounds.min.y<.02);
assert.ok(shape.geometry.attributes.position.count/3<240&&shape.material.vertexColors&&!shape.material.map&&shape.material.emissive.getHex()===0);
shape.geometry.dispose();shape.material.dispose();
for(const yaw of [0,Math.PI/2,Math.PI, -Math.PI/2]){
 a.yaw=yaw;root.rotation.y=yaw;root.updateMatrixWorld(true);
 const base={left:wp(bones.handL),right:wp(bones.handR),feet:[wp(bones.footL),wp(bones.footR)],root:root.position.clone(),head:wp(bones.head),headQ:bones.head.quaternion.clone()};
 for(let i=0;i<90;i++)stepDexSurvey(a,row,1/60);
 layer(s,a,1/60,2000,null);root.updateMatrixWorld(true);present.sync([s]);
 const card=root.getObjectByName('dex-field-map'),hand=wp(bones.handL),cardPos=wp(card),delta=hand.clone().sub(base.left),forward=delta.x*Math.sin(yaw)+delta.z*Math.cos(yaw);
 assert.ok(card?.visible&&card.parent===bones.handL,'card bound to exact free wrist');
 assert.ok(cardPos.distanceTo(hand)<.09&&Math.abs(cardPos.y-hand.y-.038)<.0001);
 assert.ok(delta.y>.14&&delta.y<.45&&forward>.19&&forward<.65,'real hand up/forward '+delta.toArray());
 assert.ok(bones.head.quaternion.angleTo(base.headQ)>.09,'actual map glance');
 assert.ok(root.position.distanceTo(base.root)<1e-8&&wp(bones.handR).distanceTo(base.right)<1e-6);
 for(const [i,b] of [bones.footL,bones.footR].entries())assert.ok(wp(b).distanceTo(base.feet[i])<1e-6,'authored feet unchanged');
 present.sync([]);assert.equal(root.getObjectByName('dex-field-map'),undefined,'far LOD detach');
 present.sync([s]);assert.equal(root.getObjectByName('dex-field-map'),card,'same single mesh reused');
 // Residual higher-priority recoil must never display a card on a pose the
 // life layer did not actually apply. Preserve current receipt, only suppress presentation.
 layer.restore(s);a.sharedReactionW=1;layer(s,a,1/60,2100,null);present.sync([s]);assert.equal(root.getObjectByName('dex-field-map'),undefined);assert.equal(s.dexSurveyPoseW,0);
 layer.restore(s);a.sharedReactionW=0;layer(s,a,1/60,2150,null);present.sync([s]);assert.equal(root.getObjectByName('dex-field-map'),card);
 assert.equal(stepDexSurvey(a,row,1/60,{interrupted:true}),0);present.sync([s]);assert.equal(root.getObjectByName('dex-field-map'),undefined,'chat interruption detach');
 layer.restore(s);root.updateMatrixWorld(true);assert.ok(wp(bones.handL).distanceTo(base.left)<1e-6&&wp(bones.handR).distanceTo(base.right)<1e-6);
 console.log('actual Dex rig survey',JSON.stringify({yaw,raise:delta.y,forward,cardDistance:cardPos.distanceTo(hand),triangles:card.geometry.attributes.position.count/3}));
}
console.log('PASS exact survey receipt, weight lifecycle, real trekker rig, one map, interrupts and LOD');

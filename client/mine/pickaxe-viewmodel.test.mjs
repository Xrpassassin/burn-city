import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {PICKAXES} from './core.mjs';
import {buildPickaxeGeometry,pickaxePose,fitPickaxe,createMinePickaxe} from './pickaxe-viewmodel.mjs';

assert.deepEqual(PICKAXES.map(p=>p.name),['Basic','Reinforced','Gold-bound','Emerald Edge','Diamond Edge']);
const signatures=new Set(),geometrySignatures=new Set(),sizes=[];
let worst=[Infinity,Infinity,-Infinity,-Infinity];
for(let tier=0;tier<PICKAXES.length;tier++){
 const g=buildPickaxeGeometry(tier),p=g.getAttribute('position'),c=g.getAttribute('color');
 assert.equal(p.count,c.count);assert.ok(p.count%3===0&&p.count>0&&p.count<4800);
 assert.ok([...p.array,...c.array].every(Number.isFinite));assert.ok([...c.array].every(x=>x>=0&&x<=1));
 geometrySignatures.add(createHash('sha256').update(Buffer.from(p.array.buffer)).digest('hex'));
 signatures.add(createHash('sha256').update(Buffer.from(p.array.buffer)).update(Buffer.from(c.array.buffer)).digest('hex'));sizes.push(p.count/3);
 const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial()),camera=new THREE.PerspectiveCamera(67,1,.05,75);
 for(const aspect of [.65,1,1.3,2,3,4])for(const active of [false,true])for(const p of [0,.12,.25,.38,.5,.72,.9,1]){
  camera.aspect=aspect;camera.updateProjectionMatrix();camera.add(mesh);camera.updateMatrixWorld(true);
  fitPickaxe(mesh,aspect,67,pickaxePose(p,active));mesh.updateMatrixWorld(true);
  const r=[Infinity,Infinity,-Infinity,-Infinity],b=g.boundingBox;
  for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
   const v=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld).project(camera);
   r[0]=Math.min(r[0],v.x);r[1]=Math.min(r[1],v.y);r[2]=Math.max(r[2],v.x);r[3]=Math.max(r[3],v.y);
  }
  worst=[Math.min(worst[0],r[0]),Math.min(worst[1],r[1]),Math.max(worst[2],r[2]),Math.max(worst[3],r[3])];
  assert.ok(r[0]>.25&&r[1]>-.7&&r[2]<.99&&r[3]<.5,JSON.stringify({tier,aspect,active,p,r}));
 }
 g.dispose();mesh.material.dispose();
}
assert.equal(signatures.size,PICKAXES.length);assert.equal(geometrySignatures.size,PICKAXES.length,'distinct forged head silhouettes, not just recolors');
assert.notDeepEqual(pickaxePose(.38,true),pickaxePose(0,false));
assert.deepEqual(pickaxePose(.38,false),pickaxePose(0,false),'cancellation is immediate');
assert.deepEqual(pickaxePose(.38,true,true),pickaxePose(0,false),'reduced motion remains still');
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(67,1.3,.05,75),view=createMinePickaxe(scene,camera);
assert.equal(camera.children.filter(x=>x.isMesh).length,1,'one merged draw object');
for(let i=0;i<5;i++){view.update(i,.35,true);assert.equal(view.read().tier,i);assert.ok(view.read().triangles<=1500);}
view.update(999,.35,true);assert.equal(view.read().tier,4,'invalid visual tier cannot synthesize equipment');
console.log('All original mining tool silhouettes, color data and safe responsive projections passed',{worst,sizes});
// The direct grip loads before the accepted extraction, then swings toward
// the reticle. It must remain readable on portrait and short landscape.
let directWorst=[Infinity,Infinity,-Infinity,-Infinity];
for(let tier=0;tier<PICKAXES.length;tier++){
 const geometry=buildPickaxeGeometry(tier),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
 const camera=new THREE.PerspectiveCamera(67,1,.05,75);camera.add(mesh);
 for(const aspect of [.42,.46,.65,1,1.5,1.8,3,4]){
  camera.aspect=aspect;camera.updateProjectionMatrix();
  for(let k=0;k<=100;k++){
   const pose=pickaxePose(k/100,true,false,true);
   fitPickaxe(mesh,aspect,67,pose);camera.updateMatrixWorld(true);
   const r=[Infinity,Infinity,-Infinity,-Infinity],b=geometry.boundingBox;
   for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
    const v=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld).project(camera);
    r[0]=Math.min(r[0],v.x);r[1]=Math.min(r[1],v.y);r[2]=Math.max(r[2],v.x);r[3]=Math.max(r[3],v.y);
   }
   directWorst=[Math.min(directWorst[0],r[0]),Math.min(directWorst[1],r[1]),Math.max(directWorst[2],r[2]),Math.max(directWorst[3],r[3])];
   assert.ok(r[0]>-.45&&r[1]>-1.2&&r[2]<1.1&&r[3]<.65,JSON.stringify({tier,aspect,pose,r}));
  }
 }
 geometry.dispose();mesh.material.dispose();
}
const rest=pickaxePose(0,false,false,true),load=pickaxePose(.38,true,false,true),strike=pickaxePose(1,true,false,true);
assert.ok(load.x>rest.x&&load.z>rest.z&&load.lift>rest.lift);
assert.ok(strike.x<rest.x&&strike.z<rest.z&&strike.reach===1);
for(const p of [0,.38,.73,1]){
 assert.deepEqual(pickaxePose(p,false,false,true),rest,'cancel returns to neutral');
 assert.deepEqual(pickaxePose(p,true,true,true),rest,'reduced motion stays neutral');
}
console.log('All direct fitted-tool poses across eight aspect ratios and five tiers passed',{directWorst});

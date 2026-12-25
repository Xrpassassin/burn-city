import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { makeLifeLayer, stepSharedWitnessGesture, clearSharedWitnessGesture } from './citizens-life.mjs';
registerHooks({resolve(s,c,n){if(s==='three')return {url:new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return n(s,c);}});
globalThis.self??=globalThis;globalThis.ProgressEvent??=class extends Event {};
globalThis.Image??=class {set src(v){this.height=1;setTimeout(()=>this.onload?.());}addEventListener(){}removeEventListener(){}};
globalThis.document??={createElementNS:()=>({}),createElement:()=>({getContext:()=>null})};
globalThis.fetch=async u=>{try{return new Response(readFileSync(fileURLToPath((typeof u==='string'?u:u.url).split('?')[0])));}catch{return new Response('',{status:404});}};
const THREE=await import('three'),{GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const dt=1/60;
{
 const a={};assert.equal(stepSharedWitnessGesture(a,'normal',9,dt),0);
 assert.equal(stepSharedWitnessGesture(a,'observing',undefined,dt),0);
 let prev=0,peak=0;
 for(let f=0;f<420;f++){
  const w=stepSharedWitnessGesture(a,'observing',19,dt);
  assert.ok(Math.abs(w-prev)<.12&&w>=0&&w<=1,'bounded continuous arm blend');
  prev=w;peak=Math.max(peak,w);
  if(f>300)assert.ok(w<.01,'one shot no replay on repeated snapshot');
 }
 assert.ok(peak>.95);
 clearSharedWitnessGesture(a);assert.equal(a.sharedWitnessW,0);
 for(let f=0;f<100;f++)assert.equal(stepSharedWitnessGesture(a,'observing',19,dt),0,'same event after detach cannot replay');
 for(let f=0;f<75;f++)stepSharedWitnessGesture(a,'observing',20,dt);
 assert.ok(a.sharedWitnessW>.9,'another actual event gets its own gesture');
 for(let f=0;f<60;f++)stepSharedWitnessGesture(a,'normal',undefined,dt);
 assert.ok(a.sharedWitnessW<.01,'normal recovery returns arm to authored animation');
}
const vec=()=>new THREE.Vector3(), wp=b=>b.getWorldPosition(vec());
const layer=makeLifeLayer(THREE);
for(const model of ['exec-navy','casual-m-b','keys-portrait']){
 const warn=console.warn;console.warn=()=>{};let g;
 try{g=await new GLTFLoader().loadAsync(new URL('../assets/citizens/'+model+'.gltf',import.meta.url).href);}finally{console.warn=warn;}
 const root=g.scene,bones={};root.traverse(o=>{if(o.isBone)bones[o.name.replace('.','')]=o;});
 const mixer=new THREE.AnimationMixer(root),idle=mixer.clipAction(g.animations.find(a=>a.name==='Idle'));idle.play();mixer.update(0);
 root.rotation.y=Math.PI/2;root.updateMatrixWorld(true);
 const s={root,bones,protectedArm:model==='exec-navy'?null:'R',handsBusy:model==='keys-portrait'};
 const a={yaw:Math.PI/2,pace:1,still:2,sharedObserveW:1,sharedWitnessW:0};
 const base={left:wp(bones.handL),right:wp(bones.handR),feet:[wp(bones.footL),wp(bones.footR)],root:root.position.clone(),leftArm:bones.upperarmL.quaternion.clone(),rightArm:bones.upperarmR.quaternion.clone()};
 a.sharedWitnessW=1;layer(s,a,dt,1000,null);root.updateMatrixWorld(true);
 const wrist=wp(bones.handL),raise=wrist.y-base.left.y,travel=wrist.distanceTo(base.left);
 assert.ok(root.position.distanceTo(base.root)<1e-8,'no root displacement');
 for(const [i,b] of [bones.footL,bones.footR].entries())assert.ok(wp(b).distanceTo(base.feet[i])<1e-6,'authored foot contact unchanged');
 assert.ok(wp(bones.handR).distanceTo(base.right)<1e-6&&bones.upperarmR.quaternion.angleTo(base.rightArm)<1e-6,'occupied/other hand stays authored');
 if(s.handsBusy){assert.ok(travel<1e-6,'keys-holding model has no arm gesture');}
 else {
  assert.ok(raise>.07&&raise<.45&&travel<.65,model+' controlled hand raise '+raise+' / '+travel);
  assert.ok(bones.upperarmL.quaternion.angleTo(base.leftArm)>.3,'actual scanned upper arm moves');
  assert.ok(wrist.x-base.left.x>.12,'free hand moves forward toward authoritative facing, not through torso');
 }
 layer.restore(s);root.updateMatrixWorld(true);
 assert.ok(wp(bones.handL).distanceTo(base.left)<1e-6&&wp(bones.handR).distanceTo(base.right)<1e-6,'rig/slot restores exact authored bones');
 console.log('actual witness rig',model,JSON.stringify({raise,travel,feet:base.feet.map(v=>v.toArray()),protected:s.protectedArm,handsBusy:s.handsBusy}));
}

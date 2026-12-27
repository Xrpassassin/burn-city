// Actual shipped scanned armatures, real Three mixer/pose, no GPU. Verifies
// protected wrists, feet, authored pose restoration and no root movement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { makeLifeLayer } from './citizens-life.mjs';
registerHooks({resolve(s,c,n){if(s==='three')return {url:new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return n(s,c);}});
globalThis.self??=globalThis;globalThis.ProgressEvent??=class extends Event {};
globalThis.Image??=class {set src(v){this.height=1;setTimeout(()=>this.onload?.());}addEventListener(){}removeEventListener(){}};
globalThis.document??={createElementNS:()=>({}),createElement:()=>({getContext:()=>null})};
globalThis.fetch=async u=>{try{return new Response(readFileSync(fileURLToPath((typeof u==='string'?u:u.url).split('?')[0])));}catch{return new Response('',{status:404});}};
const THREE=await import('three'),{GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const dt=1/60,t=1_000_000,wp=b=>b.getWorldPosition(new THREE.Vector3());
const layer=makeLifeLayer(THREE);
for(const model of ['trekker','exec-navy','casual-m-b','keys-portrait']){
 const warn=console.warn;console.warn=()=>{};let g;
 try{g=await new GLTFLoader().loadAsync(new URL('../assets/citizens/'+model+'.gltf',import.meta.url).href);}finally{console.warn=warn;}
 const root=g.scene,bones={};root.traverse(o=>{if(o.isBone)bones[o.name.replace('.','')]=o;});
 const mixer=new THREE.AnimationMixer(root),idle=mixer.clipAction(g.animations.find(a=>a.name==='Idle'));idle.play();mixer.update(0);
 root.rotation.order='YXZ';root.rotation.y=Math.PI/2;root.updateMatrixWorld(true);
 const s={root,bones,protectedArm:['casual-m-b','keys-portrait'].includes(model)?'R':null,handsBusy:model==='keys-portrait'};
 const a={yaw:Math.PI/2,pace:1,habit:0,still:2,walkWeight:0,mind:{_shared:true,profile:{courage:.1,patience:.5},episodes:Array.from({length:3},(_,i)=>({kind:'danger',at:t-i})),revision:1}};
 const base=Object.fromEntries(['chest','neck','head','upperarmL','forearmL','upperarmR','forearmR','hips','thighL','footL','footR','handL','handR'].map(k=>[k,{pos:wp(bones[k]),rot:bones[k].quaternion.clone()}]));
 const angle=k=>bones[k].quaternion.clone().normalize().angleTo(base[k].rot.clone().normalize()),travel=k=>wp(bones[k]).distanceTo(base[k].pos);
 for(let n=0;n<120;n++){layer.restore(s);mixer.update(0);layer(s,a,dt,1000+n*16,null,t+n*16);}
 root.updateMatrixWorld(true);
 assert.equal(a.affectVisual.sample.affect,'frightened');assert.ok(a.affectVisual.values[5]>.99);
 assert.ok(angle('neck')>.04&&angle('head')>.07,model+' real head/neck reaction');
 assert.ok(travel('footL')<1e-6&&travel('footR')<1e-6&&angle('hips')<1e-6&&angle('thighL')<1e-6,model+' legs remain authored');
 if(s.protectedArm){assert.ok(travel('handR')<1e-6&&angle('chest')<1e-6,model+' protected wrist anchored');}
 else assert.ok(angle('chest')>.08&&angle('chest')<.1,model+' torso posture');
 if(s.handsBusy)assert.ok(travel('handL')<1e-6,model+' busy hands remain authored');
 else assert.ok(angle('upperarmL')>.22&&travel('handL')>.05&&travel('handL')<.55,model+' restrained free arm');
 console.log('actual affect rig',model,JSON.stringify({chest:angle('chest'),neck:angle('neck'),head:angle('head'),leftWrist:travel('handL'),rightWrist:travel('handR'),leftFoot:travel('footL'),rightFoot:travel('footR')}));
 layer.restore(s);root.updateMatrixWorld(true);
 for(const key of Object.keys(base))assert.ok(angle(key)<1e-6&&travel(key)<1e-6,model+' exact restore '+key);
 // Canonical higher-priority witness pose owns the same rig; affect never
 // overrides the genuine accepted response or accumulates into the mixer.
 a.sharedObserveW=1;a.sharedWitnessW=1;layer(s,a,dt,4000,null,t+4000);root.updateMatrixWorld(true);
 assert.ok(angle('chest')<1e-6);layer.restore(s);root.updateMatrixWorld(true);assert.ok(travel('handR')<1e-6);
}

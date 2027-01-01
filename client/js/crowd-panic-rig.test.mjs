// Existing shipped citizen armatures and actual Walk clip, CPU-only Three
// mixer. Proves raised arms are local to a free wrist and restore exactly.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
import {makeLifeLayer} from './citizens-life.mjs';
registerHooks({resolve(s,c,n){if(s==='three')return {url:new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,shortCircuit:true};return n(s,c);}});
globalThis.self??=globalThis;globalThis.ProgressEvent??=class extends Event{};
globalThis.Image??=class{set src(v){this.height=1;setTimeout(()=>this.onload?.());}addEventListener(){}removeEventListener(){}};
globalThis.document??={createElementNS:()=>({}),createElement:()=>({getContext:()=>null})};
globalThis.fetch=async u=>{try{return new Response(readFileSync(fileURLToPath((typeof u==='string'?u:u.url).split('?')[0])));}catch{return new Response('',{status:404});}};
const THREE=await import('three'),{GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
const layer=makeLifeLayer(THREE),dt=1/60,wp=b=>b.getWorldPosition(new THREE.Vector3());
for(const model of ['trekker','exec-navy','casual-m-b','keys-portrait']){
 const warn=console.warn;console.warn=()=>{};let g;try{g=await new GLTFLoader().loadAsync(new URL('../assets/citizens/'+model+'.gltf',import.meta.url).href);}finally{console.warn=warn;}
 const root=g.scene,bones={};root.traverse(o=>{if(o.isBone)bones[o.name.replace('.','')]=o;});
 const mixer=new THREE.AnimationMixer(root),walk=mixer.clipAction(g.animations.find(a=>a.name==='Walk'));walk.play();
 root.rotation.order='YXZ';root.rotation.y=Math.PI/2;
 const s={root,bones,protectedArm:['casual-m-b','keys-portrait'].includes(model)?'R':null,handsBusy:model==='keys-portrait'};
 const a={yaw:Math.PI/2,pace:1,habit:1,still:0,walkWeight:1,crowdPanicPose:{flinch:.9,hurry:.6,root:.015}};
 let maxFeetRoot=0,maxFreeWrist=0,maxHead=0;
 for(let i=0;i<24;i++){
  layer.restore(s);mixer.setTime(i*walk.getClip().duration/24);root.rotation.x=0;root.updateMatrixWorld(true);
  const base=Object.fromEntries(['neck','head','upperarmL','forearmL','upperarmR','forearmR','hips','thighL','footL','footR','handL','handR'].map(k=>[k,{pos:wp(bones[k]),rot:bones[k].quaternion.clone()}]));
  const angle=k=>bones[k].quaternion.clone().normalize().angleTo(base[k].rot.clone().normalize()),travel=k=>wp(bones[k]).distanceTo(base[k].pos);
  layer(s,a,dt,i*16,null);root.updateMatrixWorld(true);
  assert.ok(travel('footL')<1e-6&&travel('footR')<1e-6&&angle('hips')<1e-6&&angle('thighL')<1e-6,model+' actual walk foot/hip bones unchanged');
  maxHead=Math.max(maxHead,angle('head'));assert.ok(angle('head')>.02);
  if(s.protectedArm)assert.ok(travel('handR')<1e-6&&angle('forearmR')<1e-6,model+' held wrist stays authored');
  if(s.handsBusy)assert.ok(travel('handL')<1e-6,model+' both occupied hands unchanged');
  else{const d=travel('handL');maxFreeWrist=Math.max(maxFreeWrist,d);assert.ok(angle('forearmL')>.6&&d>.03&&d<.9,model+' controlled protective forearm');}
  layer.restore(s);root.updateMatrixWorld(true);for(const k of Object.keys(base))assert.ok(angle(k)<1e-6&&travel(k)<1e-6,model+' exact clip restore '+k);
  if(i===0&&!s.handsBusy){
   let previous=Infinity;for(const w of [0,.1,.3,.6,.9,1]){
    layer.restore(s);a.chatW=w;layer(s,a,dt,1,null);root.updateMatrixWorld(true);
    const arm=angle('forearmL');assert.ok(arm<=previous+1e-6,model+' chat progressively fades protective arm '+w);previous=arm;
   }assert.ok(previous<1e-6,'native chat pose takes over without lingering forearm offset');delete a.chatW;layer.restore(s);root.updateMatrixWorld(true);
  }
  // Same whole-body tilt applied by the production near/far renderer.
  for(const angle of [-.05,.075]){root.rotation.x=angle;root.updateMatrixWorld(true);for(const f of ['footL','footR'])maxFeetRoot=Math.max(maxFeetRoot,Math.abs(wp(bones[f]).y-base[f].pos.y));}
  root.rotation.x=0;root.updateMatrixWorld(true);
 }
 console.log('actual walking panic rig',model,JSON.stringify({maxFeetRoot,maxFreeWrist,maxHead,protected:s.protectedArm,handsBusy:s.handsBusy}));
 assert.ok(maxFeetRoot<.045,model+' bounded visual foot contact drift from whole-body root tilt '+maxFeetRoot);
}

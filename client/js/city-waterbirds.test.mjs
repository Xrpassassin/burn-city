import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../vendor/three/build/three.module.min.js';
import {WATERBIRD_BUDGET,waterbirdsEnabled,planWaterbirdFlocks,waterbirdTrackClear,sampleWaterbird} from './city-waterbirds-plan.mjs';
import {makeWaterbirdGeometry,makeWaterbirdMaterial,installCityWaterbirds} from './city-waterbirds-render.mjs';
import {planBirdFlocks} from './city-birds-plan.mjs';
const frame={base:{x:234.09163836635742,z:21.57013180993524},dir:{x:.9393727128473789,z:.34289780745545134},side:{x:-.34289780745545134,z:.9393727128473789},waterY:.22};
const inv=(x,z)=>{const dx=x-frame.base.x,dz=z-frame.base.z;return {u:dx*frame.side.x+dz*frame.side.z,v:dx*frame.dir.x+dz*frame.dir.z};};
const isWater=(x,z)=>inv(x,z).v>9,isBlocked=(x,z)=>Math.abs(inv(x,z).u)<8.8;
const plan=tier=>planWaterbirdFlocks({frame,tier,isWater,isBlocked});
test('ordinary XRPL default art candidate, reversible flag and old bird disable remain',()=>{
 assert.ok(waterbirdsEnabled(new URLSearchParams(),'xrpl'));assert.ok(waterbirdsEnabled(new URLSearchParams('estatesraisedbridge=1&estatespromenade=1'),'xrpl'));
 for(const x of ['nobirds','estateswaterbirds=0'])assert.equal(waterbirdsEnabled(new URLSearchParams(x),'xrpl'),false);
 assert.equal(waterbirdsEnabled(new URLSearchParams(),'sol'),false);
 const nodes=[{pos:{x:180,z:120},distR:60}];for(const [tier,n] of [['low',0],['medium',8],['high',18]])assert.equal(planBirdFlocks({nodes,tier}).length,n);
});
test('deterministic bounded species counts and shoreline-only certified loops',()=>{
 for(const tier of ['low','medium','high']){const a=plan(tier),b=plan(tier),cap=WATERBIRD_BUDGET[tier];assert.deepEqual(a,b);assert.equal(a.length,cap.gull+cap.duck);
  for(const kind of ['gull','duck'])assert.equal(a.filter(x=>x.kind===kind).length,cap[kind]);
  for(const bird of a){assert.ok(waterbirdTrackClear(bird,frame,isWater,isBlocked));for(let t=0;t<bird.cycle;t+=.037){const s=sampleWaterbird(bird,frame,t);assert.ok(isWater(s.x,s.z)&&!isBlocked(s.x,s.z));assert.ok(Math.abs(s.u)>=13.6&&s.v>=10&&s.v<=32);assert.ok(s.y>=.22+.055&&s.y<=6.3);assert.ok(s.fold>=0&&s.fold<=1&&Math.abs(s.flap)<=.85&&s.velocity>.05);}}
 }
 assert.equal(planWaterbirdFlocks({frame,tier:'high',isWater:()=>false,isBlocked}).length,0);
 assert.equal(planWaterbirdFlocks({frame,tier:'medium',isWater,isBlocked:()=>true}).length,0);
 assert.equal(planWaterbirdFlocks({frame:{...frame,waterY:NaN},isWater,isBlocked}).length,0);
 assert.equal(waterbirdTrackClear({u:NaN},frame,isWater,isBlocked),false);
});
test('every bird independently swims, lands, takes off and flies, with actual feather folds and no cycle teleport',()=>{
 const ds=plan('medium');
 for(const b of ds){const modes=new Set(),folds=[],flaps=[],ys=[],speeds=[];let last=null,maxStep=0;
  for(let t=0;t<=b.cycle+.04;t+=.025){const s=sampleWaterbird(b,frame,t);modes.add(s.mode);folds.push(s.fold);flaps.push(s.flap);ys.push(s.y);speeds.push(s.velocity);
   if(s.mode==='swimming'){assert.ok(s.y-(b.kind==='gull'?.091:.111)*b.scale<frame.waterY+.003,'lower belly enters actual water plane');assert.ok(Math.abs(s.y-(frame.waterY+(b.draft-b.immersion)*b.scale))<.014&&s.fold===1&&s.flap===0,'body afloat, wings folded');}
   if(last){const d=Math.hypot(s.x-last.x,s.y-last.y,s.z-last.z);maxStep=Math.max(d,maxStep);assert.ok(d<.25,'continuous actual path');}last=s;
  }
  assert.deepEqual([...modes].sort(),['cruise','landing','swimming','takeoff']);assert.ok(Math.min(...folds)<.01&&Math.max(...folds)===1);assert.ok(Math.max(...ys)-Math.min(...ys)>1.7);assert.ok(Math.max(...speeds)>1.5*Math.min(...speeds));assert.ok(Math.max(...flaps)-Math.min(...flaps)>.8);
  const a=sampleWaterbird(b,frame,0),q=sampleWaterbird(b,frame,b.cycle);assert.ok(Math.hypot(a.x-q.x,a.y-q.y,a.z-q.z)<.04,'closed path');assert.ok(maxStep>.01);
 }
 assert.ok(ds.some(b=>b.kind==='gull'&&Array.from({length:100},(_,i)=>sampleWaterbird(b,frame,i*.37)).some(s=>s.glide)));
 const t0=ds.map(b=>sampleWaterbird(b,frame,0));assert.ok(new Set(t0.map(x=>x.mode)).size>=2,'not synchronized');
});
test('original gull and mallard geometry has solid body/head/bill, real bilateral feather wings, distinct colors and bounded tiers',()=>{
 for(const [kind,maxSpan,minLength] of [['gull',1.38,.68],['duck',1.02,.60]])for(const low of [true,false]){
  const g=makeWaterbirdGeometry(kind,low),p=g.attributes.position,n=g.attributes.normal,w=g.attributes.bcWing,c=g.attributes.color,box=g.boundingBox;
  assert.equal(p.count,n.count);assert.equal(w.count,p.count);assert.equal(c.count,p.count);assert.ok(g.userData.triangles<=(low?560:860));assert.ok(box.max.x-box.min.x<=maxSpan);assert.ok(box.max.z-box.min.z>=minLength);
  let left=0,right=0,body=0,up=0,down=0;const colors=new Set();for(let i=0;i<p.count;i++){assert.ok([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)].every(Number.isFinite));if(w.getX(i)<-.5)left++;else if(w.getX(i)>.5)right++;else body++;if(w.getX(i)&&n.getY(i)>.5)up++;if(w.getX(i)&&n.getY(i)<-.5)down++;colors.add([c.getX(i),c.getY(i),c.getZ(i)].map(v=>Math.round(v*255)).join(','));}
  assert.ok(left===right&&left>80&&body>600&&up>30&&down>30&&colors.size>8);
  const m=makeWaterbirdMaterial(g.userData.root,{day:{value:.8},storm:{value:0}}),sh={uniforms:{},vertexShader:'#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>'};m.onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('bcBirdRotate(objectNormal,bcWing)')&&sh.vertexShader.includes('transformed=pivot+bcBirdRotate')&&sh.vertexShader.includes('bcBirdPose'));
  assert.ok(!m.map&&m.vertexColors&&m.roughness>.8);g.dispose();m.dispose();
 }
});
test('actual Three instanced lifecycle waits for ready shore, two draws all tiers, real matrix/wing updates, no lights/collision or texture',()=>{
 for(const tier of ['low','medium','high']){
  const scene=new T.Scene(),anim=[],U={day:{value:.85},storm:{value:0}};let ready=false;const api=installCityWaterbirds({scene,frame,tier,anim,isWater,isBlocked,ready:()=>ready,U});
  assert.equal(api.count,0);assert.equal(api.ready,false);assert.equal(anim.length,1);anim[0](9);assert.equal(api.count,0);
  ready=true;anim[0](10);assert.equal(api.count,plan(tier).length);assert.equal(api.draws,2);assert.ok(api.triangles<=(tier==='low'?1600:tier==='medium'?5000:6500));
  const a=api.states(),meshes=scene.getObjectByName('estates-waterfront-waterbirds').children;assert.equal(meshes.length,2);const before=meshes.map(m=>Array.from(m.instanceMatrix.array));assert.ok(meshes.every(m=>m.isInstancedMesh&&m.frustumCulled&&m.boundingSphere?.radius>0&&!m.castShadow&&!m.receiveShadow&&!m.material.map));
  for(const m of meshes){const kind=m.name.endsWith('gull')?'gull':'duck';for(const track of api.tracks.filter(x=>x.kind===kind))for(let t=0;t<track.cycle;t+=.23){const f=sampleWaterbird(track,frame,t);assert.ok(m.boundingSphere.center.distanceTo(new T.Vector3(f.x,f.y,f.z))+.9*track.scale<=m.boundingSphere.radius+1e-6,'full flapping sphere remains within conservative cull bound');}}
  anim[0](10.5);anim[0](11);const b=api.states();assert.ok(a.some((x,i)=>Math.hypot(x.x-b[i].x,x.y-b[i].y,x.z-b[i].z)>.03));
  assert.ok(meshes.some((m,i)=>m.instanceMatrix.array.some((value,j)=>value!==before[i][j])));
  for(const m of meshes){const key=m.name.endsWith('gull')?'gull':'duck',states=b.filter(x=>x.kind===key),pose=m.geometry.getAttribute('bcBirdPose'),matrix=new T.Matrix4(),v=new T.Vector3();for(let i=0;i<states.length;i++){m.getMatrixAt(i,matrix);v.setFromMatrixPosition(matrix);assert.ok(v.distanceTo(new T.Vector3(states[i].x,states[i].y,states[i].z))<.0001);assert.ok(Math.abs(pose.getX(i)-states[i].fold)<1e-6&&Math.abs(pose.getY(i)-states[i].flap)<1e-6);}}
  assert.equal(scene.children.filter(o=>o.isLight).length,0);api.dispose();assert.equal(anim.length,0);assert.equal(scene.children.length,0);
 }
});

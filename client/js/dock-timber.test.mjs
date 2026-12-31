import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {emberHarborEnabled,paintDockTimber,emberPierRailsEnabled,fishingPierEdgeParts} from './dock-timber.mjs';
test('harbor finish is explicit opt-in for XRPL only',()=>{
  for(const q of ['','embervista=1','emberharbor=1','embervista=0&emberharbor=1','embervista=1&emberharbor=0'])assert.equal(emberHarborEnabled(new URLSearchParams(q),'xrpl'),false);
  const q=new URLSearchParams('embervista=1&emberharbor=1');
  assert.equal(emberHarborEnabled(q,'xrpl'),true);
  for(const id of ['solana','sui',undefined])assert.equal(emberHarborEnabled(q,id),false);
});
test('weathered timber changes only original vertex colors',()=>{
  const geo=new THREE.BoxGeometry(4.2,.18,.9).translate(0,1.1,-2);
  const signature=()=>Object.fromEntries(['position','normal','uv'].map(k=>[k,[...geo.attributes[k].array]]));
  const before=signature(), index=[...geo.index.array];
  assert.equal(paintDockTimber(THREE,geo,'plank',0),geo);
  assert.deepEqual(signature(),before);assert.deepEqual([...geo.index.array],index);
  assert.equal(geo.attributes.color.count,geo.attributes.position.count);
  assert.ok([...geo.attributes.color.array].every(v=>Number.isFinite(v)&&v>0&&v<=1));
  const c=geo.attributes.color,n=geo.attributes.normal;
  const top=[],below=[];for(let i=0;i<c.count;i++){if(n.getY(i)>.5)top.push(c.getX(i));if(n.getY(i)<-.5)below.push(c.getX(i));}
  assert.ok(Math.min(...top)>Math.max(...below),'sun-faded tops should be visibly distinct from sheltered underside');
  const other=paintDockTimber(THREE,geo.clone(),'plank',1),pile=paintDockTimber(THREE,geo.clone(),'pile'),edge=paintDockTimber(THREE,geo.clone(),'edge');
  assert.notDeepEqual([...c.array],[...other.attributes.color.array]);
  assert.ok(Math.max(...pile.attributes.color.array)<Math.max(...edge.attributes.color.array));
  assert.ok(Math.max(...edge.attributes.color.array)<Math.max(...c.array));
  for(const g of [other,pile,edge])assert.deepEqual([...g.attributes.position.array],before.position);
});


test('new fishing-only rail structure requires an explicit XRPL harbor sub-preview',()=>{
  for(const q of ['','emberpierrails=1','embervista=1&emberpierrails=1','embervista=1&emberharbor=1','embervista=1&emberharbor=1&emberpierrails=0'])assert.equal(emberPierRailsEnabled(new URLSearchParams(q),'xrpl'),false);
  const q=new URLSearchParams('embervista=1&emberharbor=1&emberpierrails=1');
  assert.equal(emberPierRailsEnabled(q,'xrpl'),true);
  assert.equal(emberPierRailsEnabled(q,'solana'),false);
});
test('airy posts and handrails stay entirely within the old fishing edge envelope',()=>{
  assert.deepEqual(fishingPierEdgeParts(false),[[.15,.9,22,-2.05,1.6,10,'edge'],[.15,.9,22,2.05,1.6,10,'edge']]);
  const parts=fishingPierEdgeParts(true);
  assert.equal(parts.length,24);assert.equal((parts.length-2)*12,264);
  for(const [w,h,d,x,y,z] of parts){
    const cx=Math.sign(x)*2.05, eps=1e-8;
    assert.ok(x-w/2>=cx-.075-eps&&x+w/2<=cx+.075+eps);
    assert.ok(y-h/2>=1.15-eps&&y+h/2<=2.05+eps);
    assert.ok(z-d/2>=-1-eps&&z+d/2<=21+eps);
  }
  for(const sign of [-1,1]){
    const side=parts.filter(p=>p[3]===sign*2.05);
    assert.equal(side.filter(p=>p[6]==='edge').length,10);
    assert.equal(side.filter(p=>p[6]==='rail').length,2);
    const occupied=side.reduce((sum,[w,h,d])=>sum+w*h*d,0);
    assert.ok(occupied<.35*(.15*.9*22),'most of the former wall is visually open');
  }
  const rail=paintDockTimber(THREE,new THREE.BoxGeometry(.13,.11,22),'rail');
  const c=rail.attributes.color;assert.ok([...c.array].every(v=>Number.isFinite(v)&&v>0&&v<=1));
  assert.ok(c.getZ(0)>c.getX(0),'restrained cool marine-gray rail differs from warm wood');
});

import {registerHooks} from 'node:module';
import {fishingPierSiteEnabled,fishingPierSitePlan,buildFishingPierSite,FISHING_PIER_ENVELOPE} from './dock-timber.mjs';
const hook=registerHooks({resolve(specifier,context,next){if(specifier==='three')return next(new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,context);return next(specifier,context);}});
const {mergeGeometries}=await import('../vendor/three/examples/jsm/utils/BufferGeometryUtils.js');
hook.deregister();
test('whole fishing-pier finish defaults only in XRPL with exact old-preview rollback',()=>{
 assert.equal(fishingPierSiteEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(fishingPierSiteEnabled(new URLSearchParams('emberpier=0'),'xrpl'),false);
 for(const q of ['emberharbor=0','emberharbor=1','emberpierrails=0','emberpierrails=1','embervista=1&emberharbor=1&emberpierrails=1'])
  assert.equal(fishingPierSiteEnabled(new URLSearchParams(q),'xrpl'),false,'preserve authored old harbor A/B');
 assert.equal(fishingPierSiteEnabled(new URLSearchParams('emberharbor=1&emberpier=1'),'xrpl'),true);
 assert.equal(fishingPierSiteEnabled(new URLSearchParams('emberpier=1'),'sui'),false);
});
test('new boards occupy the old deck exactly, rails clear both end accesses, and below-deck ties/piles stay inside envelope',()=>{
 const e=FISHING_PIER_ENVELOPE,eps=1e-6,near=(a,b)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b);
 for(const low of [true,false]){
  const p=fishingPierSitePlan(low);assert.equal(p.planks.length,low?110:120);
  near(p.planks[0].z-p.planks[0].d/2,e.minZ);
  near(p.planks.at(-1).z+p.planks.at(-1).d/2,e.maxZ);
  for(let i=0;i<p.planks.length;i++){
   const a=p.planks[i];near(a.w,4.2);near(a.y+a.h/2,1.19);near(a.y-a.h/2,1.01);
   if(i){const b=p.planks[i-1];near(a.z-a.d/2-(b.z+b.d/2),.008);}
  }
  assert.equal(p.piles.length,20);assert.ok(p.piles.every(x=>x.r===.175&&Math.abs(x.x)===1.9&&[0,5,10,15,20].includes(x.z)));
  for(const x of [-1.9,1.9])for(const z of [0,5,10,15,20]){const group=p.piles.filter(a=>a.x===x&&a.z===z);near(Math.min(...group.map(a=>a.y-a.h/2)),-.8);near(Math.max(...group.map(a=>a.y+a.h/2)),1.4);}
  assert.ok(p.beams.every(a=>a.y+a.h/2<=1.031&&Math.abs(a.x)+a.w/2<=2.1+eps&&a.z-a.d/2>=e.minZ-eps&&a.z+a.d/2<=e.maxZ+eps));
  assert.equal(p.rails.length,26);
  for(const a of p.rails){assert.ok(a.x-a.w/2>=Math.sign(a.x)*2.05-.075-eps&&a.x+a.w/2<=Math.sign(a.x)*2.05+.075+eps);assert.ok(a.y-a.h/2>=1.15-eps&&a.y+a.h/2<=2.05+eps&&a.z-a.d/2>=-1-eps&&a.z+a.d/2<=21+eps);}
  for(const x of [-2.05,2.05]){
   const a=p.rails.filter(r=>r.x===x),volume=a.reduce((n,r)=>n+r.w*r.h*r.d,0);
   assert.equal(a.filter(r=>r.role==='post').length,10);assert.equal(a.filter(r=>r.role==='handrail').length,1);assert.equal(a.filter(r=>r.role==='rail').length,2);
   assert.ok(volume<.25*(.15*.9*22),'open rail replaces the prior opaque edge, with no end barrier');
  }
  assert.ok(p.fasteners.every(a=>Math.abs(a.x)<2.1&&a.z>e.minZ&&a.z<e.maxZ&&a.y<1.192));
 }
});
test('actual Three merged civic pier geometry has exact old outer bounds and a bounded single draw',()=>{
 const old=[];
 for(let z=-2;z<22;z+=1.1)old.push(new THREE.BoxGeometry(4.2,.18,.9).translate(0,1.1,z));
 for(const x of [-1.9,1.9])for(let z=0;z<22;z+=5)old.push(new THREE.BoxGeometry(.35,2.2,.35).translate(x,.3,z));
 for(const [w,h,d,x,y,z] of fishingPierEdgeParts(false))old.push(new THREE.BoxGeometry(w,h,d).translate(x,y,z));
 const prior=mergeGeometries(old);prior.computeBoundingBox();old.forEach(g=>g.dispose());
 for(const low of [true,false]){
  const g=buildFishingPierSite(THREE,mergeGeometries,low),t=g.index.count/3,b=g.boundingBox;
  for(const axis of ['x','y','z'])for(const key of ['min','max'])assert.ok(Math.abs(b[key][axis]-prior.boundingBox[key][axis])<1e-5,'actual prior visual envelope');
  for(const k of ['position','normal','uv','color'])assert.ok(g.attributes[k].array.every(Number.isFinite));
  assert.equal(g.attributes.color.count,g.attributes.position.count);
  assert.ok(new Set([...g.attributes.color.array].map(n=>n.toFixed(4))).size>100,'subtle varied weathering rather than a flat single shade');
  const second=buildFishingPierSite(THREE,mergeGeometries,low);
  for(const k of ['position','normal','uv','color'])assert.deepEqual(g.attributes[k].array,second.attributes[k].array);
  assert.deepEqual(g.index.array,second.index.array);
  const pos=g.attributes.position,a=new THREE.Vector3(),v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<g.index.count;i+=3){a.fromBufferAttribute(pos,g.index.getX(i));v.fromBufferAttribute(pos,g.index.getX(i+1)).sub(a);w.fromBufferAttribute(pos,g.index.getX(i+2)).sub(a);assert.ok(v.cross(w).lengthSq()>1e-15,'no degenerate actual face');}
  console.log('whole fishing pier triangles',low,t,'legacy',prior.index.count/3,'vertex bytes',g.attributes.color.array.byteLength);
  assert.ok(t<=(low?5100:7600),'single-pier bounded triangle count');
  g.dispose();second.dispose();
 }
 prior.dispose();
});


test('public pier matte material preserves pigment and shared weather uniforms with a scoped diffuse recovery',async()=>{
  const {fishingPierMatteMaterial}=await import('./dock-timber.mjs');
  const {POCKET_COURT_DAYLIGHT_GLSL,pocketCourtyardMaterial}=await import('./street-prop-art.mjs');
  const U={day:{value:.05},storm:{value:.28}}, m=fishingPierMatteMaterial(THREE,U,POCKET_COURT_DAYLIGHT_GLSL);
  const other=pocketCourtyardMaterial(THREE,U);
  assert.equal(m.type,'MeshLambertMaterial');assert.equal(m.vertexColors,true);
  assert.equal(m.color.getHex(),0xffffff);assert.equal(m.emissive.getHex(),0);
  assert.equal(m.map,null);assert.equal(m.roughness,undefined);assert.equal(m.metalness,undefined);
  assert.notEqual(m.customProgramCacheKey(),other.customProgramCacheKey());
  assert.equal(other.type,'MeshStandardMaterial');
  const shader={uniforms:{},fragmentShader:THREE.ShaderLib.lambert.fragmentShader};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.bcCourtDaylight,U.day);
  assert.equal(shader.uniforms.bcCourtStorm,U.storm);
  assert.equal(shader.uniforms.bcCourtGrade,m.userData.pocketCourtGrade);
  assert.equal(shader.uniforms.bcCourtGrade.value,1);
  assert.ok(shader.fragmentShader.includes(POCKET_COURT_DAYLIGHT_GLSL));
  assert.ok(shader.fragmentShader.includes('reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.04,.028,.028) * (1.-smoothstep(.42,.85,bcCourtDaylight));'));
  assert.equal(shader.fragmentShader.split('reflectedLight.indirectDiffuse +=').length,2);
  assert.equal(shader.fragmentShader.split('#include <aomap_fragment>').length,2);
  assert.equal(shader.fragmentShader.split('#include <opaque_fragment>').length,2);
  m.dispose();other.dispose();
});

import {motorboatPierEnabled,motorboatPierPlan,buildMotorboatPier,MOTORBOAT_PIER_ENVELOPE} from './dock-timber.mjs';
test('motorboat dock default and rollback do not interfere with explicit harbor comparisons',()=>{
 assert.equal(motorboatPierEnabled(new URLSearchParams(),'xrpl'),true);
 for(const q of ['motorboatpier=0','emberharbor=0','emberharbor=1','embervista=1&emberharbor=1&emberpierrails=1'])assert.equal(motorboatPierEnabled(new URLSearchParams(q),'xrpl'),false);
 assert.equal(motorboatPierEnabled(new URLSearchParams('emberharbor=1&motorboatpier=1'),'xrpl'),true);
 assert.equal(motorboatPierEnabled(new URLSearchParams('motorboatpier=1'),'sui'),false);
});
test('motorboat deck has realistic board spacing, open boarding edges, and unchanged support dimensions',()=>{
 const e=MOTORBOAT_PIER_ENVELOPE,eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
 for(const low of [true,false]){
  const p=motorboatPierPlan(low);
  assert.equal(p.planks.length,low?70:80);
  eq(p.planks[0].z-p.planks[0].d/2,e.minZ);eq(p.planks.at(-1).z+p.planks.at(-1).d/2,e.maxZ);
  p.planks.forEach((o,i)=>{
   eq(o.y+o.h/2,1.19);eq(o.y-o.h/2,1.01);eq(o.w,3.4);assert.ok(o.d>.21&&o.d<.27);
   if(i)eq(o.z-o.d/2-(p.planks[i-1].z+p.planks[i-1].d/2),.008);
  });
  assert.equal(p.piles.length,16);
  for(const x of [-1.6,1.6])for(const z of [0,5,10,15]){
   const pair=p.piles.filter(o=>o.x===x&&o.z===z);assert.equal(pair.length,2);eq(Math.min(...pair.map(o=>o.y-o.h/2)),e.minY);eq(Math.max(...pair.map(o=>o.y+o.h/2)),e.maxY);assert.ok(pair.every(o=>o.r===.175));
  }
  for(const o of p.framing){assert.ok(Math.abs(o.x)+o.w/2<=1.8+1e-6);assert.ok(o.z-o.d/2>=e.minZ-1e-6&&o.z+o.d/2<=e.maxZ+1e-6);assert.ok(o.y+o.h/2<=1.19+1e-6);}
  assert.ok(p.fasteners.every(o=>o.y<1.192&&Math.abs(o.x)<1.7&&o.z>e.minZ&&o.z<e.maxZ));
 }
});
test('motorboat dock is deterministic, bounded, finite and one existing indexed colored draw',()=>{
 const old=[];for(let z=-2;z<16;z+=1.1)old.push(new THREE.BoxGeometry(3.6,.18,.9).translate(0,1.1,z));for(let z=0;z<16;z+=5)for(const x of [-1.6,1.6])old.push(new THREE.BoxGeometry(.35,2.2,.35).translate(x,.3,z));
 const prior=mergeGeometries(old);prior.computeBoundingBox();old.forEach(g=>g.dispose());
 for(const low of [true,false]){
  const g=buildMotorboatPier(THREE,mergeGeometries,low),again=buildMotorboatPier(THREE,mergeGeometries,low);
  for(const axis of ['x','y','z'])for(const key of ['min','max'])assert.ok(Math.abs(g.boundingBox[key][axis]-prior.boundingBox[key][axis])<1e-5,'old motorboat visual bounds '+axis+key);
  for(const k of ['position','normal','uv','color']){assert.ok(g.attributes[k].array.every(Number.isFinite));assert.deepEqual(g.attributes[k].array,again.attributes[k].array);}
  assert.equal(g.attributes.color.count,g.attributes.position.count);assert.deepEqual(g.index.array,again.index.array);
  assert.ok(new Set([...g.attributes.color.array].map(n=>n.toFixed(4))).size>100);
  const p=g.attributes.position,a=new THREE.Vector3(),v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<g.index.count;i+=3){a.fromBufferAttribute(p,g.index.getX(i));v.fromBufferAttribute(p,g.index.getX(i+1)).sub(a);w.fromBufferAttribute(p,g.index.getX(i+2)).sub(a);assert.ok(v.cross(w).lengthSq()>1e-15);}
  console.log('motorboat pier triangles',low,g.index.count/3,'legacy',prior.index.count/3);
  assert.ok(g.index.count/3<=(low?1700:2800));g.dispose();again.dispose();
 }
 prior.dispose();
});

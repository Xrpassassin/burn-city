import assert from 'node:assert/strict';
import test from 'node:test';
import {estatesRoadArtEnabled,estatesRoadProfile,estatesRoadArtProfile,ESTATES_SHARED_BRIDGE_ART,installEstatesRoadArt,applyEstatesRoadArt} from './estates-road-art.mjs';
import {buildEstatesIslandScene} from './estates-island-scene.mjs';
import {readFileSync} from 'node:fs';
const U=Object.fromEntries(['day','wet','t','storm','flash','sunD'].map(k=>[k,{value:1}]));
test('ordinary XRPL only, separate rollback',()=>{
 for(const [q,city,expect] of [['','xrpl',true],['estateroadart=0','xrpl',false],['estateroadart=1','solana',false],['','sui',false]])assert.equal(estatesRoadArtEnabled(new URLSearchParams(q),city),expect);
});
test('road cap profiles use exact existing manifest dimensions; no service bridge or path conversion',()=>{
 const source=buildEstatesIslandScene({catalog:JSON.parse(readFileSync(new URL('../data/estate-catalog.json',import.meta.url)))});
 for(const item of source.objects){const p=estatesRoadProfile(item.id);if(!p)continue;assert.equal(p.axis,item.orientation);assert.equal(p.width,item.dimensions.width);assert.equal(p.length,item.dimensions.length);}
 assert.equal(estatesRoadProfile('service-bridge'),null);
 assert.equal(estatesRoadProfile('path-shore-north'),null);
});
test('original material keeps side lighting; shared weather uniforms; true local metre positions',()=>{
 const mat={};assert.equal(installEstatesRoadArt(mat,U,estatesRoadProfile('road-main-east-west')),true);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>'};
 mat.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcEstateDay,U.day);assert.equal(shader.uniforms.bcEstateWet,U.wet);
 assert.match(shader.vertexShader,/bcEstP=position; bcEstTop=normal.y/);
 assert.deepEqual(shader.uniforms.bcEstGap0.value,{x:-56,y:4.3});
 assert.deepEqual(shader.uniforms.bcEstGap1.value,{x:0,y:5.3});
 assert.match(shader.fragmentShader,/estateGap\(v,bcEstGap0\)/);
 const m2={};installEstatesRoadArt(m2,U,estatesRoadProfile('primary-bridge'));assert.equal(m2.customProgramCacheKey(),mat.customProgramCacheKey(),'one standard material program for every road profile');
 assert.match(shader.fragmentShader,/outgoingLight=mix\(outgoingLight,c,step\(\.99,bcEstTop\)\*deckMask\)/);
 const proxy={};installEstatesRoadArt(proxy,U,{axis:'z',width:8,length:42,deckTop:.8});const ps={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>',uniforms:{}};proxy.onBeforeCompile(ps);assert.equal(ps.uniforms.bcEstDeckTop.value,.8);assert.match(ps.fragmentShader,/abs\(bcEstP.y-bcEstDeckTop\)/);
 assert.match(shader.fragmentShader,/vec3\(\.036,\.039,\.046\)/);
 assert.doesNotMatch(shader.fragmentShader,/v--56/);
});
test('missing weather capabilities fails closed and leaves structural shared material unchanged',()=>{
 let disposed=0;const old={clone:()=>({dispose(){disposed++}})},mesh={material:old};
 assert.equal(applyEstatesRoadArt(mesh,{},estatesRoadProfile('primary-bridge')),false);
 assert.equal(mesh.material,old);assert.equal(disposed,1);
 assert.equal(applyEstatesRoadArt(mesh,U,estatesRoadProfile('primary-bridge')),true);assert.notEqual(mesh.material,old);
});
test('gateway static merge leaves exactly six deck-top vertices eligible, no post faces',async()=>{
 const T=await import('../vendor/three/build/three.module.min.js');
 const source=[new T.BoxGeometry(.7,6,.7).translate(-4.5,3,0),new T.BoxGeometry(.7,6,.7).translate(4.5,3,0),new T.BoxGeometry(8,.5,40).translate(0,.55,0)];
 let deckVertices=0;
 for(let n=0;n<source.length;n++){const geo=source[n].toNonIndexed(),p=geo.attributes.position,normal=geo.attributes.normal;let count=0;
  for(let i=0;i<p.count;i++)if(normal.getY(i)>=.99&&Math.abs(p.getY(i)-.8)<.015)count++;
  assert.equal(count,n===2?6:0);deckVertices+=count;geo.dispose();source[n].dispose();
 }
 assert.equal(deckVertices,6);
});

test('async static batch uses identical profile for all four equal material roads and shared stone deck group',()=>{
 const ids=['road-main-north-south','road-main-east-west','road-east-loop','road-west-loop'];
 assert.ok(ids.every(id=>estatesRoadArtProfile(id)===estatesRoadArtProfile(ids[0])));
 assert.equal(estatesRoadArtProfile('primary-bridge').mode,2);
 assert.equal(estatesRoadArtProfile('estates-city-bridge-deck'),ESTATES_SHARED_BRIDGE_ART);
 assert.equal(estatesRoadArtProfile('estates-island-connector-deck'),ESTATES_SHARED_BRIDGE_ART);
 assert.equal(estatesRoadArtProfile('service-bridge'),null);
 const compile=id=>{const m={};assert.ok(installEstatesRoadArt(m,U,estatesRoadArtProfile(id),{originX:650}));const s={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <opaque_fragment>',uniforms:{}};m.onBeforeCompile(s);return {s,key:m.customProgramCacheKey()};};
 const a=compile(ids[0]);for(const id of ids.slice(1)){const b=compile(id);assert.deepEqual(b,a);}
 assert.equal(a.s.uniforms.bcEstOriginX.value,650);
 assert.match(a.s.vertexShader,/bcEstWorld=\(modelMatrix\*vec4\(position,1.\)\).xyz/);
 assert.match(a.s.fragmentShader,/q=bcEstWorld-vec3\(bcEstOriginX,0.,0.\)/);
 assert.match(a.s.fragmentShader,/abs\(q.y-.18\)<.009/);assert.match(a.s.fragmentShader,/abs\(q.y-.16\)<.009/);
 assert.match(a.s.fragmentShader,/abs\(q.y-.29\)<.009/);assert.match(a.s.fragmentShader,/abs\(q.y-.33\)<.009/);
});
test('all shared footprint bounds correspond to existing exact manifest box caps',()=>{
 const source=buildEstatesIslandScene({catalog:JSON.parse(readFileSync(new URL('../data/estate-catalog.json',import.meta.url)))});
 for(const [id,center,top] of [['road-main-north-south',[0,0],.16],['road-main-east-west',[0,8],.18],['road-east-loop',[56,8],.16],['road-west-loop',[-56,8],.16],['primary-bridge',[0,159],.8]]){
  const o=source.objects.find(x=>x.id===id);assert.deepEqual([o.position.x,o.position.z],center);assert.ok(Math.abs(o.position.y+o.dimensions.height/2-top)<.00001);
 }
 const live=readFileSync(new URL('./estates-island-live.mjs',import.meta.url),'utf8');
 assert.match(live,/addBox\('estates-city-bridge-deck', -105, .12, 188, 210, .34, 10, stone\)/);
 assert.match(live,/addBox\('estates-island-connector-deck', 0, .16, 173.5, 10, .34, 29, stone\)/);
 assert.match(live,/addBox\('estates-gate-sign', -205, 7.3, 188, .45, .8, 7.2, stone\)/);
 assert.ok(Math.abs(.12+.34/2-.29)<1e-9);assert.ok(Math.abs(.16+.34/2-.33)<1e-9);assert.ok(7.3+.8/2>7);
});

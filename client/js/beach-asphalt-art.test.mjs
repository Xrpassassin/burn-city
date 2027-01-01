import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {airportLotSurfacePixels,AIRPORT_LOT_SURFACE_METRES} from './airport-forecourt.mjs';
import {beachAsphaltEnabled,beachAsphaltPixels,makeBeachAsphaltMap,projectBeachAsphaltUV,BEACH_ASPHALT_PERIOD,beachRoadBase,installBeachRoadLighting,installBeachPaintLighting,BEACH_PAINT} from './beach-asphalt-art.mjs';
test('asphalt defaults only on actual XRPL beach placement; independent rollback and preview unchanged',()=>{
 for(const [q,city,park,expected] of [['','xrpl',true,true],['emberasphalt=0','xrpl',true,false],['emberasphalt=1','sui',true,false],['emberasphalt=1','xrpl',false,false],['emberasphalt=1','xrpl',true,true],['','xrpl',false,false],['','solana',true,false]])assert.equal(beachAsphaltEnabled(new URLSearchParams(q),city,park),expected);
});
test('original bounded deterministic asphalt texture, neutral opaque and mipmapped',()=>{
 const a=beachAsphaltPixels(),b=beachAsphaltPixels();
 assert.deepEqual(a,b);assert.deepEqual(a,airportLotSurfacePixels());assert.equal(BEACH_ASPHALT_PERIOD,AIRPORT_LOT_SURFACE_METRES);assert.equal(a.length,128*128*4);let sum=0;const tones=new Set();
 for(let i=0;i<a.length;i+=4){const r=a[i];assert.ok(r>=182&&r<=255);assert.equal(r,a[i+1]);assert.equal(r,a[i+2]);assert.equal(a[i+3],255);sum+=r;tones.add(r);}
 assert.ok(tones.size>30&&sum/(a.length/4)>220&&sum/(a.length/4)<236);
 const t=makeBeachAsphaltMap(THREE);assert.equal(t.generateMipmaps,true);assert.equal(t.wrapS,THREE.RepeatWrapping);assert.equal(t.wrapT,THREE.RepeatWrapping);assert.equal(t.minFilter,THREE.LinearMipmapLinearFilter);assert.equal(t.anisotropy,1);assert.equal(t.image.data.length,65536);t.dispose();
});
test('lot and rotated world approach project to the exact same metre phase, no vertex/index changes',()=>{
 const local=new THREE.BoxGeometry(12,.075,12),world=local.clone(),yaw=.73,origin=[48,-31];
 world.rotateY(yaw).translate(origin[0],0,origin[1]);
 const p0=[...local.attributes.position.array],p1=[...world.attributes.position.array],i0=[...local.index.array],i1=[...world.index.array];
 projectBeachAsphaltUV(THREE,local);
 projectBeachAsphaltUV(THREE,world,(x,z)=>{const a=x-origin[0],b=z-origin[1];return {x:a*Math.cos(yaw)-b*Math.sin(yaw),z:a*Math.sin(yaw)+b*Math.cos(yaw)}});
 for(let i=0;i<local.attributes.uv.array.length;i++)assert.ok(Math.abs(local.attributes.uv.array[i]-world.attributes.uv.array[i])<2e-6);
 assert.deepEqual([...local.attributes.position.array],p0);assert.deepEqual([...world.attributes.position.array],p1);assert.deepEqual([...local.index.array],i0);assert.deepEqual([...world.index.array],i1);
 const strip=new THREE.BufferGeometry();strip.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,BEACH_ASPHALT_PERIOD,0,0,0,0,BEACH_ASPHALT_PERIOD],3));strip.setIndex([0,1,2]);projectBeachAsphaltUV(THREE,strip);assert.deepEqual([...strip.attributes.uv.array],[0,0,1,0,0,1]);local.dispose();world.dispose();strip.dispose();
});

test('material contract uses canonical base, real shared weather references and airport paint palette',()=>{
 assert.deepEqual(beachRoadBase(0,0,.75),[.036,.039,.046]);
 const day=beachRoadBase(1,0,.75),rain=beachRoadBase(1,1,.75);
 for(let i=0;i<3;i++){assert.ok(Math.abs(day[i]-[.036,.039,.046][i]*2.5)<1e-12);assert.ok(Math.abs(rain[i]-(day[i]*.5+(day[i]*.65+[.02,.03,.05][i])*.5))<1e-12);}
 assert.deepEqual(BEACH_PAINT.amber,[.31,.22,.06]);assert.deepEqual(BEACH_PAINT.white,[.29,.29,.27]);
 const U={day:{value:.85},wet:{value:.1},storm:{value:.2},flash:{value:0},t:{value:5},sunD:{value:new THREE.Vector3(.55,.3,-.78).normalize()}};
 const m=new THREE.MeshBasicMaterial({map:makeBeachAsphaltMap(THREE)});
 const copy=m.clone();
 installBeachRoadLighting(m,U,{low:true});installBeachRoadLighting(copy,U,{low:true});
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};
 m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcBeachDay,U.day);assert.equal(shader.uniforms.bcBeachWet,U.wet);assert.equal(shader.uniforms.storm,U.storm);assert.equal(shader.uniforms.bcBeachTime,U.t);
 assert.match(shader.fragmentShader,/vec3\(.036,.039,.046\)/);assert.match(shader.fragmentShader,/sfxStreet\(c,sfxW,e,a,v,day,wet,t\)/);
 assert.equal(m.customProgramCacheKey(),copy.customProgramCacheKey());assert.equal(m.map,copy.map);
 const oldFX=installBeachRoadLighting(new THREE.MeshBasicMaterial(),U,{low:true,query:new URLSearchParams('streetfx=0')});
 const oldShader={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};
 oldFX.onBeforeCompile(oldShader);assert.doesNotMatch(oldShader.fragmentShader,/sfxStreet/);
 const paint=new THREE.MeshBasicMaterial();installBeachPaintLighting(paint,U);
 const ps={uniforms:{},fragmentShader:THREE.ShaderLib.basic.fragmentShader};paint.onBeforeCompile(ps);assert.equal(ps.uniforms.bcBeachPaintDay,U.day);assert.match(ps.fragmentShader,/mix\(.55,1./);
 m.map.dispose();m.dispose();copy.dispose();oldFX.dispose();paint.dispose();
});

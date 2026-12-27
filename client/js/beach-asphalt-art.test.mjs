import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {beachAsphaltEnabled,beachAsphaltPixels,makeBeachAsphaltMap,projectBeachAsphaltUV,BEACH_ASPHALT_PERIOD} from './beach-asphalt-art.mjs';
test('asphalt art independent opt-in, requires existing XRPL parking preview',()=>{
 for(const [q,city,park,expected] of [['','xrpl',true,false],['emberasphalt=0','xrpl',true,false],['emberasphalt=1','sui',true,false],['emberasphalt=1','xrpl',false,false],['emberasphalt=1','xrpl',true,true]])assert.equal(beachAsphaltEnabled(new URLSearchParams(q),city,park),expected);
});
test('original bounded deterministic asphalt texture, neutral opaque and mipmapped',()=>{
 const a=beachAsphaltPixels(),b=beachAsphaltPixels();
 assert.deepEqual(a,b);assert.equal(a.length,128*128*4);let sum=0;const tones=new Set();
 for(let i=0;i<a.length;i+=4){const r=a[i];assert.ok(r>=195&&r<=255);assert.equal(r,a[i+1]);assert.equal(r,a[i+2]);assert.equal(a[i+3],255);sum+=r;tones.add(r);}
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

import assert from 'node:assert/strict';import {test} from 'node:test';import fs from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {parkFurnitureEnabled,parkBenchParts,parkLanternGeometry,PARK_BENCH_MATERIAL,PARK_LANTERN_MATERIAL} from './park-furniture-art.mjs';
test('XRPL only, explicit rollback',()=>{for(const p of [null,{id:'sui'},{id:'solana'},{id:'eth'}])for(const v of [null,'0','1','unknown']){const q=new URLSearchParams();if(v!==null)q.set('parkfurniture',v);assert.equal(parkFurnitureEnabled(q,p),p===null&&(v===null||v==='1'));}});
test('exact seat/back and original horizontal footprint, deterministic vertex colors',()=>{
 const a=parkBenchParts(THREE),b=parkBenchParts(THREE);assert.equal(a.length,b.length);let n=0,minY=Infinity,maxY=-Infinity;
 for(let i=0;i<a.length;i++){
  const g=a[i],p=g.attributes.position;assert.equal(g.index,null);assert.deepEqual(Object.keys(g.attributes).sort(),['color','normal','position']);
  for(const k of ['position','color','normal'])assert.deepEqual(g.attributes[k].array,b[i].attributes[k].array);
  n+=p.count/3;for(let j=0;j<p.count;j++){const x=p.getX(j),y=p.getY(j),z=p.getZ(j);assert.ok(Math.abs(x)<=.90001&&z>=-.26001&&z<=.25001&&y>=-.00501&&y<=1.00001&&Math.hypot(x,z)<=1);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
 }
 assert.ok(n<=240&&n>=200);assert.ok(minY>=-.00001&&maxY>=.99);console.log('bench triangles',n,'original 48');
 for(const g of [...a,...b])g.dispose();
});
test('lantern remains in existing .2m audited radius and original 3.4m post height',()=>{
 for(const low of [true,false]){
  const a=parkLanternGeometry(THREE,low),b=parkLanternGeometry(THREE,low),p=a.attributes.position;
  assert.ok(a.index);assert.deepEqual(a.index.array,b.index.array);
  for(const k of ['position','color','normal'])assert.deepEqual(a.attributes[k].array,b.attributes[k].array);
  let minY=Infinity,maxY=-Infinity,r=0;for(let i=0;i<p.count;i++){const y=p.getY(i);r=Math.max(r,Math.hypot(p.getX(i),p.getZ(i)));minY=Math.min(minY,y);maxY=Math.max(maxY,y);assert.ok(y>=-.00001&&y<=3.40001&&r<=.20001);}
  assert.ok(maxY>3.399&&minY===0);const n=a.index.count/3;assert.ok(n<=(low?216:288));console.log('lantern triangles',low,n,'original 20',r);
  a.dispose();b.dispose();
 }
});
test('natural material no added shader, emissive or actual lighting, actual transforms and route contracts unchanged',()=>{
 assert.deepEqual(PARK_BENCH_MATERIAL,{vertexColors:true});assert.deepEqual(PARK_LANTERN_MATERIAL,{vertexColors:true,roughness:.8,metalness:.17});
 const s=fs.readFileSync(new URL('./app.js',import.meta.url),'utf8');for(const k of ['_m.compose(_v.set(benches[i*3],0,benches[i*3+1]),_q.setFromEuler(new THREE.Euler(0,benches[i*3+2],0)),_s.set(1,1,1));bm.setMatrixAt(i,_m)','_m.makeTranslation(lamps[i*2],0,lamps[i*2+1]);lpm.setMatrixAt(i,_m);lg.push(lamps[i*2],3.5,lamps[i*2+1])','new THREE.Points(lgg,glowMat(0xffd9a0,1.8))','items.push([benches[i*3],benches[i*3+1],1])','items.push([lamps[i*2],lamps[i*2+1],.2])'])assert.ok(s.includes(k),k);
});

import {parkBenchDaylightMix,parkBenchMaterial} from './park-furniture-art.mjs';
test('local existing Lambert bench only: exact zero night, weather attenuation, no emissive or other material effects',()=>{
 for(const d of [0,.03,.12])for(const s of [0,.35,1])assert.equal(parkBenchDaylightMix(d,s),0);
 assert.equal(parkBenchDaylightMix(.74,0),.72);assert.ok(Math.abs(parkBenchDaylightMix(.74,.35)-.5562)<1e-12);
 assert.ok(Math.abs(parkBenchDaylightMix(.74,1)-.252)<1e-12);
 const U={day:{value:.70},storm:{value:0}},m=parkBenchMaterial(THREE,U);
 assert.equal(m.type,'MeshLambertMaterial');assert.equal(m.emissive.getHex(),0);assert.equal(m.vertexColors,true);assert.equal(m.map,null);
 const shader={fragmentShader:THREE.ShaderLib.lambert.fragmentShader,uniforms:{}};m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcBenchDay,U.day);assert.equal(shader.uniforms.bcBenchStorm,U.storm);assert.equal(shader.uniforms.bcBenchGrade,m.userData.parkBenchGrade);
 assert.ok(shader.fragmentShader.includes('outgoingLight=mix(outgoingLight,bcBenchDiffuse,bcBenchMix)'));
 assert.ok(shader.fragmentShader.includes('smoothstep(.12,.74,bcBenchDay)'));
 const lamp=new THREE.MeshStandardMaterial(PARK_LANTERN_MATERIAL);assert.equal(lamp.emissive.getHex(),0);assert.notEqual(lamp.customProgramCacheKey(),m.customProgramCacheKey());
 lamp.dispose();m.dispose();
});

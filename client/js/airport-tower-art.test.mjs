import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {airportTowerEnabled,airportTowerParts,airportTowerMask,airportTowerMaterial,airportTowerDaylightMix} from './airport-tower-art.mjs';
test('existing XRPL airport only, default-on and exact explicit rollback',()=>{
 for(const city of ['xrpl','solana','sui','eth','base',null])
  for(const val of [null,'0','1','unknown']){
   const q=new URLSearchParams();if(val!==null)q.set('atctower',val);
   assert.equal(airportTowerEnabled(q,city),city==='xrpl'&&(val===null||val==='1'));
  }
});
test('actual solid and glass geometry stays in the original tower envelope, deterministic and bounded',()=>{
 for(const low of [true,false]){
  const a=airportTowerParts(THREE,{low}),b=airportTowerParts(THREE,{low});
  assert.equal(a.glass.length,1);assert.equal(a.solid.length,b.solid.length);
  const aa=[...a.solid,...a.glass],bb=[...b.solid,...b.glass];let tris=0,minY=Infinity,maxY=-Infinity,maxR=0,mastR=0;
  for(let k=0;k<aa.length;k++){
   const g=aa[k],p=g.attributes.position;
   assert.equal(g.index,null);assert.deepEqual(Object.keys(g.attributes).sort(),['color','normal','position']);assert.equal(g.groups.length,0);
   for(const key of ['position','normal','color']){
    const at=g.attributes[key];assert.equal(at.count,p.count);assert.equal(at.itemSize,3);assert.ok(at.array.every(Number.isFinite));
    assert.deepEqual(at.array,bb[k].attributes[key].array);
   }
   tris+=p.count/3;
   for(let i=0;i<p.count;i++){
    const r=Math.hypot(p.getX(i),p.getZ(i)),y=p.getY(i);
    maxR=Math.max(maxR,r);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    if(y<=42)mastR=Math.max(mastR,r);
    assert.ok(y>=-1e-5&&y<=55.50001,'above-ground and original antenna base');
    assert.ok(r<=7.20001,'all crown parts remain within original disc');
    if(y<=42)assert.ok(r<=4.40001,'all lower geometry inside exact unchanged mast collider');
   }
  }
  assert.equal(minY,0);assert.equal(maxY,55.5);assert.ok(maxR>=7.1&&mastR>=4.1);
  // Six original cylinders = 360 triangles. New parts are merged into the
  // same two existing batches with no additional materials, texture or beacon.
  assert.ok(tris<=360+(low?1400:2250),String(tris));
  console.log('actual tower geometry',{low,tris,delta:tris-360,maxR,mastR,minY,maxY});
  for(const g of [...aa,...bb])g.dispose();
 }
});
test('existing placement, collider, rotating beacon and six gate contract remain separate from art',()=>{
 const src=readFileSync(new URL('./airport.js',import.meta.url),'utf8');
 assert.ok(src.includes("const TW_ = { x: 140, z: -600 };"));
 assert.ok(src.includes("c.colliders.push({ x: TW_.x, z: TW_.z, r: 4.4, h: 51 });"));
 assert.ok(src.includes("beacon.position.set(TW_.x, 56, TW_.z);"));
 assert.ok(src.includes("beacon.rotation.y = t * 2.2;"));
 assert.ok(src.includes("const GATES = [-90, -54, -18, 18, 54, 90].map"));
 assert.ok(src.includes("if(towerArt) T.push(...towerArt.solid.map(g=>g.translate(TW_.x,0,TW_.z)));"));
 assert.ok(src.includes("...(towerArt?towerArt.glass.map(g=>g.translate(TW_.x,0,TW_.z))"));
 assert.ok(src.includes("if(towerArt) for(const g of [...towerArt.solid,...towerArt.glass])g.dispose();"));
});

test('daylight diffuse treatment is exactly tower-masked, no new emissive or scene light',()=>{
 const a=airportTowerParts(THREE,{low:true}),ordinary=new THREE.BoxGeometry(4,4,4).toNonIndexed(),parts=[ordinary,...a.solid];
 airportTowerMask(THREE,parts,a.solid);
 assert.ok(ordinary.attributes.bcAtcGrade.array.every(x=>x===0));
 assert.ok(a.solid.every(g=>g.attributes.bcAtcGrade.array.every(x=>x===1)));
 for(const day of [0,.03,.12])for(const storm of [0,.35,1])assert.equal(airportTowerDaylightMix(day,storm),0);
 assert.equal(airportTowerDaylightMix(.90,0),.78);
 assert.ok(Math.abs(airportTowerDaylightMix(.90,.35)-.60255)<1e-12);
 assert.ok(Math.abs(airportTowerDaylightMix(.90,1)-.273)<1e-12);
 const original=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.12}),u={day:{value:.88},storm:{value:0}},m=airportTowerMaterial(original,u);
 assert.notEqual(original,m);for(const k of ['vertexColors','roughness','metalness','opacity','transparent','emissiveIntensity'])assert.equal(m[k],original[k]);
 assert.equal(m.emissive.getHex(),original.emissive.getHex());
 const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};
 m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.bcAtcDay,u.day);assert.equal(shader.uniforms.bcAtcStorm,u.storm);
 assert.ok(shader.vertexShader.includes('vBcAtcGrade=bcAtcGrade'));
 assert.ok(shader.fragmentShader.includes('if(vBcAtcGrade>.5)'));
 assert.ok(shader.fragmentShader.includes('outgoingLight=mix(outgoingLight,bcDiffuse,bcMix)'));
 assert.ok(shader.fragmentShader.includes('smoothstep(.12,.9,bcAtcDay)'));
 for(const g of [...parts,...a.glass])g.dispose();original.dispose();m.dispose();
});

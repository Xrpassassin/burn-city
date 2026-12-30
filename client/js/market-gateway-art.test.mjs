import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {HALF, CW, LANES_BLVD} from './market-boulevard-core.mjs';
import {gatewayArtEnabled, gatewayStonePlan, makeGatewayStoneGeometry, GATEWAY_STONE_MATERIAL, paintGatewaySign} from './market-gateway-art.mjs';
const span=2*HALF-1.2;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} vs ${b}`);
test('three authored piers and full header are within the old frame; lanes and sidewalk unchanged',()=>{
 const p=gatewayStonePlan(span);assert.ok(p.length>50&&p.length<80);assert.throws(()=>gatewayStonePlan(NaN));
 for(const b of p){
  const lo=b.y-b.h/2,hi=b.y+b.h/2;
  assert.ok(lo>=-1e-6&&hi<=13.2+1e-6);
  if(lo<9.8-1e-6){const piers=[-span/2,0,span/2];assert.ok(piers.some(x=>Math.abs(b.x-x)+b.w/2<=.400001));assert.ok(Math.abs(b.z)+b.d/2<=.400001);assert.ok(Math.hypot(Math.abs(b.x-piers.sort((a,c)=>Math.abs(b.x-a)-Math.abs(b.x-c))[0])+b.w/2,Math.abs(b.z)+b.d/2)<.7);}
  else {assert.ok(Math.abs(b.x)+b.w/2<=(span+1.2)/2+1e-6);assert.ok(Math.abs(b.z)+b.d/2<=.500001);}
 }
 for(const x of [-span/2,0,span/2]){
  // Each pier supports a continuous visible core from ground to original beam.
  for(let y=.01;y<9.8;y+=.025)assert.ok(p.some(b=>Math.abs(b.x-x)<b.w/2&&Math.abs(b.z)<b.d/2&&Math.abs(b.y-y)<b.h/2+1e-8),`missing pier core ${x}/${y}`);
 }
 for(const side of [-1,1])for(const lane of LANES_BLVD){assert.ok([-span/2,0,span/2].every(x=>Math.abs(x-side*lane)>.7+1.2));assert.ok(lane<CW+2.5);}
 const g=makeGatewayStoneGeometry(THREE,span);const {min,max}=g.boundingBox;
 close(min.x,-HALF);close(max.x,HALF);close(min.y,0);close(max.y,13.2);close(min.z,-.5);close(max.z,.5);g.dispose();
});
test('deterministic indexed geometry with normalized colors and finite bounds, no extra material or custom shading',()=>{
 const a=makeGatewayStoneGeometry(THREE,span),b=makeGatewayStoneGeometry(THREE,span);
 assert.equal(a.index.count/3,gatewayStonePlan(span).length*12);assert.ok(a.index.count/3<=960);assert.equal(a.groups.length,0);
 for(const k of ['position','normal','color']){assert.deepEqual(a.attributes[k].array,b.attributes[k].array);assert.ok(a.attributes[k].array.every(Number.isFinite));}
 assert.ok(a.attributes.color.array.every(x=>x>=0&&x<=1));assert.deepEqual(a.index.array,b.index.array);assert.ok(a.index.array.every(i=>i<a.attributes.position.count));assert.equal(a.attributes.uv,undefined);
 const m=new THREE.MeshStandardMaterial(GATEWAY_STONE_MATERIAL);assert.ok(m.vertexColors&&m.roughness>=.8&&m.metalness<.1);assert.equal(m.emissive.getHex(),0);assert.equal(m.map,null);assert.equal(m.transparent,false);assert.equal(m.onBeforeCompile,THREE.Material.prototype.onBeforeCompile);
 a.dispose();b.dispose();m.dispose();
 assert.equal(gatewayArtEnabled(new URLSearchParams()),true);assert.equal(gatewayArtEnabled(new URLSearchParams('marketgateway=0')),false);
});
test('same sign semantics and bounded canvas coordinates, no external assets',()=>{
 const seen=[];const g={fillRect(){},strokeRect(){},fillText(...a){seen.push(a);},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){}};paintGatewaySign(g);
 assert.deepEqual(seen.map(s=>s[0]),['CIRCLE OF MEMES','MARKET STREET  ·  KINGS ROW  ·  GRINDER YARDS  ·  DEGEN STRIP  ·  THE WATCHLINE']);assert.ok(seen.every(([,x,y,w])=>x===512&&y>=10&&y<150&&w<1024));
});

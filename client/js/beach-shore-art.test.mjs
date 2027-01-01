import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {emberShoreEnabled,colorShoreBand,shorelineColor,SHORE_TONES} from './beach-shore-art.mjs';
const W=330,D=130,stops=[0,4,11,20,25];
function ring(n,k){
 return Array.from({length:n},(_,i)=>{
   const a=i/n*Math.PI*2,r=1+.12*Math.sin(3*a+1.3)+.07*Math.sin(5*a+.4)+.035*Math.sin(9*a+2.1);
   return new THREE.Vector2(Math.cos(a)*W*r+Math.sign(Math.cos(a))*k,Math.sin(a)*D*r+Math.sign(Math.sin(a))*k);
 });
}
test('only explicit XRPL vista shoreline preview, never default or another chain',()=>{
 for(const [q,city,expected] of [['','xrpl',false],['embershore=1','xrpl',false],['embervista=1&embershore=1','sui',false],['embervista=1&embershore=0','xrpl',false],['embervista=1&embershore=1','xrpl',true]])assert.equal(emberShoreEnabled(new URLSearchParams(q),city),expected);
});
for(const n of [64,120])test('unchanged '+n+' point shoreline geometry with exact shared RGB seams',()=>{
 const seams=new Map();
 for(let j=0;j<4;j++){
   const inner=stops[j],outer=stops[j+1],a=ring(n,inner),b=ring(n,outer);
   const shape=new THREE.Shape(b);shape.holes.push(new THREE.Path(a));
   const g=new THREE.ShapeGeometry(shape),p=g.attributes.position;
   const indices=g.index.array.slice(),positions=p.array.slice(),normals=g.attributes.normal.array.slice(),uv=g.attributes.uv.array.slice();
   assert.ok(colorShoreBand(THREE,g,inner,outer,a,b,W,D));
   assert.deepEqual(g.index.array,indices);assert.deepEqual(p.array,positions);assert.deepEqual(g.attributes.normal.array,normals);assert.deepEqual(g.attributes.uv.array,uv);
   assert.equal(g.attributes.color.count,p.count);
   for(let i=0;i<p.count;i++){
     const k=p.getX(i)+','+p.getY(i),c=g.attributes.color;
     const rgb=[c.getX(i),c.getY(i),c.getZ(i)];assert.ok(rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
     if(seams.has(k))assert.deepEqual(seams.get(k),rgb,'adjacent bands exact per-vertex seam colours');
     else seams.set(k,rgb);
   }
   g.dispose();
 }
 assert.equal(seams.size,5*n,'four contiguous original bands share exactly five contours');
});
test('deterministic earth tones, unsupported geometry fails closed without partial color attribute',()=>{
 const c=shorelineColor(THREE,11,10,10,W,D);assert.deepEqual(c.toArray(),shorelineColor(THREE,11,10,10,W,D).toArray());
 assert.equal(Object.keys(SHORE_TONES).length,5);
 const g=new THREE.PlaneGeometry(2,2);assert.equal(colorShoreBand(THREE,g,0,4,ring(64,0),ring(64,4),W,D),false);
 assert.equal(g.attributes.color,undefined);g.dispose();
});

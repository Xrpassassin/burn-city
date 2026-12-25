import assert from 'node:assert/strict';
import {makeRockPixels,rockReflectance,ROCK_TEXTURE_SIZE,stoneVertexColors} from './rock-texture.mjs';
import {meshChunk} from './mesh.mjs';
import {Mine,CELL,CHUNK} from './core.mjs';
const a=makeRockPixels(),b=makeRockPixels();
assert.equal(a.length,ROCK_TEXTURE_SIZE**2*4);assert.deepEqual(a,b);
let min=255,max=0;for(let i=0;i<a.length;i+=4){min=Math.min(min,a[i]);max=Math.max(max,a[i]);assert.equal(a[i],a[i+1]);assert.equal(a[i],a[i+2]);assert.equal(a[i+3],255);}
assert.ok(max-min>40,'mineral texture actually varies');
for(const x of [0,.123,.32,.88,1])for(const y of [0,.243,.78,1]){assert.equal(rockReflectance(x,y),rockReflectance(x+1,y));assert.equal(rockReflectance(x,y),rockReflectance(x,y+1));}
// Adjacent face corners in the same normal plane must retain exactly shared UVs.
const mine=new Mine(),uvsByCorner=new Map();let shared=0;
for(const cx of [-1,0])for(const cz of [-1,0]){
 const mesh=meshChunk((...p)=>mine.cell(...p),cx,0,cz);
 assert.equal(mesh.uvs.length,mesh.positions.length/3*2);
 for(let i=0;i<mesh.positions.length/3;i++){
  const k=[...mesh.positions.slice(i*3,i*3+3),...mesh.normals.slice(i*3,i*3+3)].join(',');
  const uv=[...mesh.uvs.slice(i*2,i*2+2)],old=uvsByCorner.get(k);
  if(old){assert.deepEqual(old,uv);shared++}else uvsByCorner.set(k,uv);
 }
}
assert.ok(shared>0);console.log('Original tile deterministic, wrap periodic; coplanar chunk UV seams verified', {min,max,shared});

// Real mesh generator, deliberately identical cells at two different depths.
function tintAt(material,d) {
 const mesh=meshChunk((x,y,z)=>x===1&&y===d&&z===1?material:'empty',0,Math.floor(d/CHUNK),0);
 assert.equal(mesh.faces,6);
 const original=new Float32Array(mesh.colors),tint=stoneVertexColors(mesh,CELL);
 assert.deepEqual(mesh.colors,original);assert.equal(tint.length,original.length);
 assert.ok(tint.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const ratio=tint.reduce((n,v,i)=>n+v/original[i],0)/tint.length;
 return ratio;
}
const shallowRock=tintAt('rock',3),deepRock=tintAt('rock',24);
const shallowOre=tintAt('iron',3),deepOre=tintAt('iron',24);
assert.ok(deepRock<shallowRock&&deepRock<.94,'deep rock darkens without blacking out');
assert.ok(shallowOre>1&&deepOre>1&&deepOre>deepRock,'ore preserves contrast at depth');
console.log('Depth artwork tint is bounded and leaves underlying geometry colors immutable', {shallowRock,deepRock,shallowOre,deepOre});

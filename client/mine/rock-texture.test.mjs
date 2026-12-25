import assert from 'node:assert/strict';
import {makeRockPixels,rockReflectance,ROCK_TEXTURE_SIZE} from './rock-texture.mjs';
import {meshChunk} from './mesh.mjs';
import {Mine} from './core.mjs';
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

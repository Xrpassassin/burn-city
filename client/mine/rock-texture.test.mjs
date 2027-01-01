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

import {makeRockDetailPixels,rockDetailSample,rockDetailAttributes,installRockDetail,ROCK_DETAIL_MAP_GLSL,ROCK_DETAIL_COLOR_GLSL} from './rock-texture.mjs';
import {MATERIALS} from './core.mjs';
const detail=makeRockDetailPixels();assert.equal(detail.length,a.length);assert.deepEqual(detail,makeRockDetailPixels());
let low=255,high=0,vein=0,background=0;for(let i=0;i<detail.length;i+=4){low=Math.min(low,detail[i]);high=Math.max(high,detail[i]);if(detail[i+1]>110)vein++;if(detail[i+1]<60)background++;assert.equal(detail[i],detail[i+2]);assert.equal(detail[i+3],255);}
assert.ok(high-low>80&&vein>detail.length/4*.16&&background>detail.length/4*.12,'visible fracture relief and distributed mineral deposits '+JSON.stringify({low,high,vein,background}));
for(const u of [-.2,0,.12,.33,.78,1])for(const v of [0,.16,.51,.94,1]){assert.deepEqual(rockDetailSample(u,v),rockDetailSample(u+1,v));assert.deepEqual(rockDetailSample(u,v),rockDetailSample(u,v-1));}
// Every exposed face uses its exact original identity. All inputs immutable;
// matching coplanar rock corners retain exact matching color and UV.
let seams=0;const rockCorners=new Map();
for(const cx of [-1,0])for(const cz of [-1,0]){
 const m=meshChunk((...p)=>mine.cell(...p),cx,0,cz),before=JSON.stringify(m);
 const d=rockDetailAttributes(m,CELL,MATERIALS);assert.equal(JSON.stringify(m),before);
 assert.equal(d.colors.length,m.colors.length);assert.equal(d.uvs.length,m.uvs.length);assert.equal(d.oreMask.byteLength,m.positions.length/3);
 for(let i=0;i<d.oreMask.length;i++){
  const key=m.cells[Math.floor(i/4)].material;
  assert.equal(d.oreMask[i],key==='rock'||key==='bedrock'?0:255);
  const sig=[key,...m.positions.slice(i*3,i*3+3),...m.normals.slice(i*3,i*3+3)].join(',');
  const value=[...d.colors.slice(i*3,i*3+3),...d.uvs.slice(i*2,i*2+2)];
  if(rockCorners.has(sig)){assert.deepEqual(value,rockCorners.get(sig));seams++}else rockCorners.set(sig,value);
 }
 assert.ok(d.colors.every(v=>v>=0&&v<=1&&Number.isFinite(v)));
}
assert.ok(seams>40);
// Explicit every ore type coverage, including deeper gem colors; no mask on rock.
for(const key of Object.keys(MATERIALS).filter(k=>k!=='empty')){
 const m=meshChunk((x,y,z)=>x===1&&y===24&&z===1?key:'empty',0,3,0);
 const d=rockDetailAttributes(m,CELL,MATERIALS);assert.equal(m.faces,6);
 assert.ok(d.oreMask.every(v=>v===(['rock','bedrock'].includes(key)?0:255)));
}
const THREE=await import('../vendor/three/build/three.module.min.js'),material=new THREE.MeshStandardMaterial({vertexColors:true});
const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
installRockDetail(material);material.onBeforeCompile(shader);
assert.ok(shader.vertexShader.includes('attribute float rockOre;')&&shader.vertexShader.includes('vRockOre=rockOre;'));
assert.ok(shader.fragmentShader.includes(ROCK_DETAIL_MAP_GLSL)&&shader.fragmentShader.includes(ROCK_DETAIL_COLOR_GLSL));
assert.ok(shader.fragmentShader.indexOf('vec4 bcRock')<shader.fragmentShader.indexOf('vec3 bcMineral'));
assert.equal((ROCK_DETAIL_MAP_GLSL.match(/texture2D/g)||[]).length,1);
assert.notEqual(material.customProgramCacheKey(),new THREE.MeshStandardMaterial().customProgramCacheKey());material.dispose();
console.log('Detailed rock tile same bytes and one sample, periodic fracture/mineral field, exact per-face ore and same-material seams',{low,high,vein,background,seams});

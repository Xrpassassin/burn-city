import assert from 'node:assert/strict';
import {RELIEF_SIZE,RELIEF_METERS,MAX_SLOPE,reliefSample,makeRockReliefPixels,rockReliefUVs,ROCK_RELIEF_NORMAL_GLSL} from './rock-relief.mjs';
import {installRockDetail,ROCK_DETAIL_MAP_GLSL,ROCK_DETAIL_COLOR_GLSL} from './rock-texture.mjs';
import {meshChunk} from './mesh.mjs';
import {Mine,CELL} from './core.mjs';

const start=performance.now(),a=makeRockReliefPixels(),elapsed=Math.round(performance.now()-start);
assert.equal(a.byteLength,RELIEF_SIZE**2*4);assert.deepEqual(a,makeRockReliefPixels());
assert.ok(a.byteLength<=1024*1024,'single tile <= 1 MiB before mipmaps');
for(const u of [-.38,0,.11,.51,.98,1])for(const v of [-.9,0,.24,.84,1]){
 const s=reliefSample(u,v),t=reliefSample(u+1,v-1);
 assert.ok(s.every((x,i)=>Number.isFinite(x)&&Math.abs(x-t[i])<1e-10));
 assert.ok(Math.abs(s[0])<.12&&s[1]>=0&&s[1]<=1&&s[2]>=0&&s[2]<=1);
}
let low=255,high=0,ore=0,metal=0,raised=0,n=RELIEF_SIZE**2,meanX=0,meanY=0;
for(let k=0;k<a.length;k+=4){
 low=Math.min(low,a[k]);high=Math.max(high,a[k]);if(a[k+1]<30)ore++;if(a[k+1]>110)metal++;
 const dx=(a[k+2]/255*2-1)*MAX_SLOPE,dy=(a[k+3]/255*2-1)*MAX_SLOPE;
 assert.ok(Math.abs(dx)<=MAX_SLOPE+1e-7&&Math.abs(dy)<=MAX_SLOPE+1e-7);
 if(Math.abs(dx)+Math.abs(dy)>.25)raised++;meanX+=dx;meanY+=dy;
}
assert.ok(high-low>70&&ore>n*.12&&metal>n*.10&&raised>n*.25);
assert.ok(Math.abs(meanX/n)<.01&&Math.abs(meanY/n)<.01,'periodic signed slopes have no directional bias');
console.log('1MiB deterministic texture, bounded mip-safe slopes and mineral distribution',{elapsed,low,high,ore,metal,raised,n,meanX:meanX/n,meanY:meanY/n});
const mine=new Mine(),seams=new Map();let shared=0;
for(const cx of [-1,0])for(const cz of [-1,0]){
 const mesh=meshChunk((...p)=>mine.cell(...p),cx,0,cz),original=JSON.stringify(mesh),uv=rockReliefUVs(mesh);
 assert.equal(JSON.stringify(mesh),original);assert.equal(uv.length,mesh.uvs.length);
 for(let i=0;i<mesh.positions.length/3;i++){
  const p=Array.from(mesh.positions.slice(i*3,i*3+3)),n=Array.from(mesh.normals.slice(i*3,i*3+3)),value=Array.from(uv.slice(i*2,i*2+2)),key=[...p,...n].join(',');
  assert.ok(value.every(Number.isFinite));if(Math.abs(n[1])<.5)assert.ok(Math.abs(value[1]-p[1]/RELIEF_METERS)<1e-6);
  if(seams.has(key)){assert.deepEqual(value,seams.get(key));shared++;}else seams.set(key,value);
 }
}
assert.ok(shared>40);console.log('Relief UV same-plane seams and aligned wall elevation',{shared});
const THREE=await import('../vendor/three/build/three.module.min.js');
const material=new THREE.MeshStandardMaterial({vertexColors:true}),legacy=new THREE.MeshStandardMaterial({vertexColors:true});
installRockDetail(material,{relief:true});installRockDetail(legacy);
function shader(m){const o={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};m.onBeforeCompile(o);return o.fragmentShader}
const newShader=shader(material),oldShader=shader(legacy);
assert.ok(newShader.includes(ROCK_RELIEF_NORMAL_GLSL)&&newShader.includes(ROCK_DETAIL_MAP_GLSL)&&newShader.includes(ROCK_DETAIL_COLOR_GLSL));
assert.ok(!newShader.includes('#include <normal_fragment_maps>')&&oldShader.includes('#include <normal_fragment_maps>'));
assert.equal((ROCK_RELIEF_NORMAL_GLSL.match(/texture2D/g)||[]).length,0);
assert.notEqual(material.customProgramCacheKey(),legacy.customProgramCacheKey());
material.dispose();legacy.dispose();console.log('Relief reuses sampled texel for normal, original rollback unaffected');

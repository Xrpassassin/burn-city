import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const hooks=registerHooks({
  resolve(specifier,context,next){
    if(specifier==='three')return next(new URL('../vendor/three/build/three.module.min.js',import.meta.url).href,context);
    if(specifier.startsWith('three/addons/'))return next(new URL('../vendor/three/examples/jsm/'+specifier.slice('three/addons/'.length),import.meta.url).href,context);
    return next(specifier,context);
  }
});
const {buildCityTreeGeometry}=await import('./street-tree-geometry.mjs');
const THREE=await import('three');
const counts=new Map();
for(const kind of ['oak','willow'])for(const low of [true,false]){
  const g=buildCityTreeGeometry({kind,low});
  g.computeBoundingBox();
  const {position,normal,color}=g.attributes;
  const triangleCount=position.count/3; counts.set(kind+low,triangleCount);
  assert.equal(position.count,normal.count);
  assert.equal(position.count,color.count);
  assert(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
  assert(color.array.every(c=>Number.isFinite(c)&&c>=0&&c<=1.5));
  assert(g.boundingBox.min.y<=0&&g.boundingBox.min.y>-.25);
  assert(g.boundingBox.max.y>=4.5&&g.boundingBox.max.y<6.3);
  assert(g.boundingBox.max.x-g.boundingBox.min.x<6.5&&g.boundingBox.max.z-g.boundingBox.min.z<6.5);
  // Branching shade trees stay lean: well under PR #767's 3,900 desktop / 1,500 mobile triangles.
  if(low)assert(triangleCount>=150&&triangleCount<=350,'mobile tree triangle budget: '+triangleCount);
  else assert(triangleCount>=300&&triangleCount<=750,'desktop tree triangle budget: '+triangleCount);
  const site=buildCityTreeGeometry({kind,low,site:true});site.computeBoundingBox();
  for(const k of ['x','y','z']){
    assert.ok(site.boundingBox.min[k]>=g.boundingBox.min[k]-1e-6&&site.boundingBox.max[k]<=g.boundingBox.max[k]+1e-6,'site canopy stays within prior visual envelope');
  }
  assert.ok(site.attributes.position.array.every(Number.isFinite)&&site.attributes.normal.array.every(Number.isFinite));
  const ts=site.attributes.position.count/3;
  assert.equal(ts,low?340:694,'planted canopy complexity exact');
  assert.ok(ts<=(low?350:750),'planted tree cap '+ts);
  const sp=site.attributes.position,a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  for(let i=0;i<sp.count;i+=3){a.fromBufferAttribute(sp,i);b.fromBufferAttribute(sp,i+1).sub(a);c.fromBufferAttribute(sp,i+2).sub(a);assert.ok(b.cross(c).lengthSq()>1e-12,'nondegenerate constrained site canopy');}
  console.log('site canopy triangles',kind,low,ts);
  site.dispose();
  g.dispose();
}
for(const kind of ['oak','willow'])assert(counts.get(kind+true)<counts.get(kind+false)*.6);
hooks.deregister();
console.log('Street trees: valid packed geometry, compact footprint, lean desktop/mobile triangle budgets passed',
  Object.fromEntries([...counts].map(([k,v])=>[k,v])));

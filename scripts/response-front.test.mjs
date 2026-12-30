import {test} from 'node:test';
import {registerHooks} from 'node:module';

const threeRoot=new URL('../client/vendor/three/',import.meta.url);
const hook=registerHooks({
  resolve(specifier,context,next){
    if(specifier==='three')specifier=new URL('build/three.module.min.js',threeRoot).href;
    else if(specifier.startsWith('three/addons/'))specifier=new URL('examples/jsm/'+specifier.slice('three/addons/'.length),threeRoot).href;
    return next(specifier,context);
  },
});
const THREE=await import('three');
const {mergeGeometries}=await import('three/addons/utils/BufferGeometryUtils.js');
hook.deregister();
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate the real builders without starting the city event loop.
const src=readFileSync(new URL('../client/js/events.js',import.meta.url),'utf8');
const build=source=>Function('THREE','mergeGeometries',
  src.slice(src.indexOf('function colored('),src.indexOf('\n',src.indexOf('const wheels ='))) +
  source.slice(source.indexOf('// Static +Z fascia'),source.indexOf('const LIGHTBAR')) +
  'return MODELS;')(THREE,mergeGeometries);

const models=build(src);
const original=build(src.replace(/, \.\.\.cabFront\((true|false)\)/g,''));

for(const kind of ['police','fire','ambulance'])test(kind+' baked body',()=>{
  const g=models[kind](), old=original[kind]();
  g.computeBoundingBox();
  old.computeBoundingBox();
  const {position,color}=g.attributes;
  const start=old.attributes.position.count;
  assert.equal(start/3,kind==='fire'?420:220);
  assert.equal(g.index,null);
  assert.equal(g.groups.length,0);
  for(const [name,a] of Object.entries(old.attributes)){
    assert.deepEqual(g.attributes[name].array.subarray(0,a.array.length),a.array);
  }
  const bounds=[...g.boundingBox.min,...g.boundingBox.max];
  console.log(kind,position.count/3,bounds.map(n=>+n.toFixed(5)));
  assert.deepEqual(g.boundingBox.min,old.boundingBox.min);
  assert.deepEqual(bounds.slice(3,5),old.boundingBox.max.toArray().slice(0,2));
  const extra=(position.count-start)/3;
  if(kind==='police')return assert.equal(extra,0);
  assert(extra>0&&extra<200);
  const nose=old.boundingBox.max.z;
  assert(Math.abs(g.boundingBox.max.z-nose-.027)<1e-6);
  const tint=new THREE.Color(),lamps=[0,0];
  let slats=0;
  for(let i=start;i<position.count;i++){
    const z=position.getZ(i),x=position.getX(i);
    assert(z>nose-.14&&z<=nose+.03);
    const hex=tint.fromBufferAttribute(color,i).getHex();
    if(hex===0xfff3ce){
      assert(Math.abs(x)>.5&&position.getY(i)>.9&&z>nose);
      lamps[Number(x>0)]++;
    }
    if(hex===0x82909a)slats++;
  }
  assert.deepEqual(lamps,[36,36]);
  assert.equal(slats,144);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {beachPaversEnabled,beachPaverPixels,makeBeachPaverMap,projectBeachPaverUV} from './beach-paver-art.mjs';
test('explicit XRPL parking preview gate, default-off and disabled across other worlds',()=>{
 for(const [q,city,parking,expected] of [['','xrpl',true,false],['emberpavers=1','sui',true,false],['emberpavers=1','xrpl',false,false],['emberpavers=0','xrpl',true,false],['emberpavers=1','xrpl',true,true]])assert.equal(beachPaversEnabled(new URLSearchParams(q),city,parking),expected);
});
test('tiny deterministic opaque mipmapped map with restrained staggered joints',()=>{
 const a=beachPaverPixels(),b=beachPaverPixels();assert.deepEqual(a,b);assert.equal(a.length,128*128*4);
 for(let i=0;i<a.length;i+=4){assert.equal(a[i],a[i+1]);assert.equal(a[i],a[i+2]);assert.equal(a[i+3],255);assert.ok(a[i]>=199&&a[i]<=245);}
 const value=(x,y)=>a[4*(y*128+x)];
 assert.ok(value(0,32)<value(32,32)-20);assert.ok(value(32,96)<value(0,96)-20);
 assert.ok(value(15,0)<value(15,20)-20);assert.ok(value(15,127)<value(15,100)-20);
 const tex=makeBeachPaverMap(THREE);assert.equal(tex.generateMipmaps,true);assert.equal(tex.wrapS,THREE.RepeatWrapping);assert.equal(tex.wrapT,THREE.RepeatWrapping);assert.equal(tex.minFilter,THREE.LinearMipmapLinearFilter);assert.equal(tex.anisotropy,1);assert.equal(tex.image.data.length,65536);tex.dispose();
});
test('top UVs continuous across adjacent slabs; positions, normals, indices, count unchanged',()=>{
 const boxes=[new THREE.BoxGeometry(4,.07,3).translate(0,.115,8.8),new THREE.BoxGeometry(4,.07,3).translate(0,.115,11.8)];
 const ends=[];
 for(const g of boxes){
  const p=g.attributes.position,n=g.attributes.normal,idx=g.index.array.slice(),pos=p.array.slice(),norm=n.array.slice();
  projectBeachPaverUV(g);
  assert.deepEqual(p.array,pos);assert.deepEqual(n.array,norm);assert.deepEqual(g.index.array,idx);
  const u=g.attributes.uv;
  for(let i=0;i<p.count;i++)if(n.getY(i)>.5){
    assert.ok(Math.abs(u.getX(i)-p.getX(i)/1.6)<1e-6);assert.ok(Math.abs(u.getY(i)-p.getZ(i)/1.2)<1e-6);
    if(Math.abs(p.getZ(i)-10.3)<1e-5)ends.push([p.getX(i),u.getX(i),u.getY(i)]);
  }
  g.dispose();
 }
 assert.equal(ends.length,4);
 for(const x of [-2,2]){const [a,b]=ends.filter(p=>p[0]===x);assert.ok(Math.abs(a[2]-b[2])<1e-6);}
});

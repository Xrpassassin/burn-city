import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/build/three.module.min.js';
import {buildStreetManhole,MANHOLE_ENVELOPE,manholeArtEnabled} from './street-manhole-art.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('original cover default only in XRPL with explicit rollback',()=>{
  assert.equal(manholeArtEnabled(new URLSearchParams(),'xrpl'),true);
  assert.equal(manholeArtEnabled(new URLSearchParams('manholeart=0'),'xrpl'),false);
  for(const scene of ['solana','sui','ethereum','base',undefined])assert.equal(manholeArtEnabled(new URLSearchParams('manholeart=1'),scene),false);
});
test('same 0.9m footprint and 35mm thickness; deterministic finite geometry with +96 triangles',()=>{
  const g=buildStreetManhole(T),other=buildStreetManhole(T),{radius,low,high}=MANHOLE_ENVELOPE,b=g.boundingBox;
  for(const k of ['x','z']){near(b.min[k],-radius);near(b.max[k],radius);}
  near(b.min.y,low);near(b.max.y,high);
  const legacy=new T.CylinderGeometry(.45,.45,.03,16),inner=new T.CylinderGeometry(.38,.38,.035,16);
  assert.equal((legacy.index.count+inner.index.count)/3,128);
  assert.equal(g.attributes.position.count/3,224);
  assert.deepEqual(Object.keys(g.attributes).sort(),['color','normal','position']);
  for(const [k,a] of Object.entries(g.attributes)){assert.ok(a.array.every(Number.isFinite));assert.deepEqual(a.array,other.attributes[k].array);}
  const pos=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<pos.count;i+=3){
    const a=new T.Vector3().fromBufferAttribute(pos,i),b=new T.Vector3().fromBufferAttribute(pos,i+1),c=new T.Vector3().fromBufferAttribute(pos,i+2),normal=new T.Vector3().fromBufferAttribute(n,i);
    const winding=b.sub(a).cross(c.sub(a));assert.ok(winding.length()>1e-8&&winding.dot(normal)>0);near(normal.length(),1);
  }
  g.dispose();other.dispose();legacy.dispose();inner.dispose();
});
test('actual recessed gasket, top lid, external bevel and no doubled coplanar surfaces',()=>{
  const g=buildStreetManhole(T),mat=new T.MeshBasicMaterial({side:T.FrontSide}),m=new T.Mesh(g,mat);
  const ray=new T.Raycaster(new T.Vector3(0,1,0),new T.Vector3(0,-1,0));
  // The prior disc was opaque and nearly flush. The new gasket is shallower
  // than the top without making any physical opening in the actual road.
  const height=(r,angle=.08)=>{
    ray.ray.origin.set(Math.sin(angle)*r,1,Math.cos(angle)*r);
    const hits=ray.intersectObject(m);assert.equal(hits.length,1,`one top face at ${r}`);return hits[0].point.y;
  };
  near(height(.10),MANHOLE_ENVELOPE.high);
  near(height(.31),MANHOLE_ENVELOPE.high);
  assert.ok(height(.416)<.014&&height(.416)>.008);
  assert.ok(height(.438)<.014&&height(.438)>.006);
  g.dispose();mat.dispose();
});

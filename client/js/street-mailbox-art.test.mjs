import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {mailboxCapEnabled,MAILBOX_CAP,mailboxRolledCap,buildStreetMailbox} from './street-mailbox-art.mjs';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const merge=parts=>{
 const out=new THREE.BufferGeometry();
 for(const k of ['position','normal','color']){
  const arrays=parts.map(p=>p.attributes[k].array),a=new Float32Array(arrays.reduce((n,b)=>n+b.length,0));let o=0;
  for(const b of arrays){a.set(b,o);o+=b.length;}
  out.setAttribute(k,new THREE.BufferAttribute(a,3));
 }
 return out;
};
function originalMailbox(){
 const box=(w,h,d,x,y,z,hex)=>{
  const raw=new THREE.BoxGeometry(w,h,d).translate(x,y,z),g=raw.toNonIndexed();raw.dispose();
  const c=new THREE.Color(hex),a=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
  g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;
 };
 const parts=[box(.54,.79,.45,0,.576,0,0x354b5a),box(.56,.11,.48,0,1.01,0,0x405967),box(.36,.046,.022,0,.89,-.237,0x151d22),box(.24,.075,.024,0,.735,-.237,0xc6c8b8),...[-.16,.16].map(x=>box(.105,.21,.28,x,.11,0,0x3d4243))];
 const g=merge(parts);parts.forEach(p=>p.dispose());return g;
}
test('rolled cap default only in original XRPL city, with explicit old model rollback',()=>{
 assert.equal(mailboxCapEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(mailboxCapEnabled(new URLSearchParams('mailcap=0'),'xrpl'),false);
 assert.equal(mailboxCapEnabled(new URLSearchParams('mailcap=1'),'solana'),false);
 assert.equal(mailboxCapEnabled(new URLSearchParams(),'sui'),false);
});
test('rolled crown exactly fits prior cap envelope, finite smooth normals and valid winding',()=>{
 const g=mailboxRolledCap(THREE),b=g.boundingBox,{width,depth,baseY,height,segments}=MAILBOX_CAP;
 near(b.min.x,-width/2);near(b.max.x,width/2);near(b.min.z,-depth/2);near(b.max.z,depth/2);near(b.min.y,baseY);near(b.max.y,baseY+height);
 assert.equal(g.attributes.position.count/3,4*segments+2);
 const p=g.attributes.position,n=g.attributes.normal;
 for(let i=0;i<p.count;i+=3){
  const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);
  const normal=new THREE.Vector3().fromBufferAttribute(n,i),w=b.clone().sub(a).cross(c.clone().sub(a));
  assert.ok(w.length()>1e-8&&w.dot(normal)>0,'non-degenerate outward triangle');
  for(let j=0;j<3;j++){const v=new THREE.Vector3().fromBufferAttribute(n,i+j);near(v.length(),1);}
 }
 assert.ok(Object.values(g.attributes).every(a=>a.array.every(Number.isFinite)));g.dispose();
});
test('rollback is exact prior mesh, only cap vertices/normals differ and 22 tris added; body/slot/label/legs unchanged',()=>{
 const prior=originalMailbox(),old=buildStreetMailbox(THREE,merge,false),newer=buildStreetMailbox(THREE,merge,true);
 for(const k of ['position','normal','color']){
  assert.deepEqual(old.attributes[k].array,prior.attributes[k].array);
  const a=old.attributes[k].array,b=newer.attributes[k].array;
  assert.deepEqual(a.slice(0,36*3),b.slice(0,36*3),'body unchanged');
  assert.deepEqual(a.slice(72*3),b.slice((36+102)*3),'slot/label/legs unchanged');
 }
 assert.equal(old.attributes.position.count/3,72);assert.equal(newer.attributes.position.count/3,94);
 old.computeBoundingBox();newer.computeBoundingBox();
 for(const k of ['x','y','z']){near(old.boundingBox.min[k],newer.boundingBox.min[k]);near(old.boundingBox.max[k],newer.boundingBox.max[k]);}
 for(const g of [prior,old,newer])g.dispose();
});

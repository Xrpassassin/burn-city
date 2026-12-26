import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {buildCivicScoutGeometry,buildPatrolArt,useCivicScoutArt,CIVIC_SCOUT_MAX_RADIUS} from './civic-scout-art.mjs';
test('original decorative scout is deterministic, compact, bounded, one opaque instanced material',()=>{
 const a=buildCivicScoutGeometry(THREE),b=buildCivicScoutGeometry(THREE),p=a.attributes.position,c=a.attributes.color;
 assert.equal(p.count/3,162);assert.ok(p.count/3<=180);assert.equal(c.count,p.count);
 for(const k of ['position','color','normal'])assert.deepEqual(a.attributes[k].array,b.attributes[k].array);
 let bright=0;const v=new THREE.Vector3(),u=new THREE.Vector3(),w=new THREE.Vector3(),normal=new THREE.Vector3();
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i);assert.ok(Number.isFinite(v.length())&&v.length()<=CIVIC_SCOUT_MAX_RADIUS);
  const r=c.getX(i),g=c.getY(i),blue=c.getZ(i);assert.ok([r,g,blue].every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  if(r>.5&&r>g*1.25&&g>blue*1.1)bright++;
 }
 for(let i=0;i<p.count;i+=3){
  v.fromBufferAttribute(p,i);u.fromBufferAttribute(p,i+1).sub(v);w.fromBufferAttribute(p,i+2).sub(v);
  assert.ok(normal.crossVectors(u,w).length()>1e-7,'nondegenerate triangle');
 }
 assert.ok(bright>0&&bright/p.count<.12,'only a tiny restrained warm accent');
 assert.ok(a.boundingBox.max.y-a.boundingBox.min.y<.23,'slender view silhouette');
 assert.ok(a.boundingSphere.radius<CIVIC_SCOUT_MAX_RADIUS);
 const art=buildPatrolArt(THREE,true);assert.equal(art.material.type,'MeshBasicMaterial');assert.equal(art.material.vertexColors,true);
 assert.equal(art.material.transparent,false);assert.equal(art.material.depthWrite,true);assert.equal(art.material.map,null);
});
test('citywide only, exact rollback and legacy checkpoint marker',()=>{
 for(const citywide of [false,true])for(const rollback of [false,true])assert.equal(useCivicScoutArt(citywide,rollback),citywide&&!rollback);
 const old=buildPatrolArt(THREE,false),reference=new THREE.OctahedronGeometry(.46),mat=new THREE.MeshBasicMaterial({color:0xff754d});
 assert.equal(old.geometry.attributes.position.count/3,8);
 for(const k of Object.keys(reference.attributes))assert.deepEqual(old.geometry.attributes[k].array,reference.attributes[k].array);
 assert.equal(old.material.type,mat.type);assert.equal(old.material.color.getHex(),mat.color.getHex());assert.equal(old.material.vertexColors,mat.vertexColors);
});

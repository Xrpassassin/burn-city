import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {PLANTER_PROFILE,streetPlanterEnabled,buildStreetPlanter,planterSoilHeight} from './street-planter-art.mjs';
test('default civic art only in XRPL; explicit full site rollback',()=>{
 assert.equal(streetPlanterEnabled(new URLSearchParams(),'xrpl'),true);
 assert.equal(streetPlanterEnabled(new URLSearchParams('emberplanter=0'),'xrpl'),false);
 assert.equal(streetPlanterEnabled(new URLSearchParams('emberplanter=1'),'sui'),false);
 for(const v of ['0','1'])assert.equal(streetPlanterEnabled(new URLSearchParams('emberfurniture='+v),'xrpl'),false,'preserve explicit legacy civic preview');
 assert.equal(streetPlanterEnabled(new URLSearchParams('emberfurniture=1&emberplanter=1'),'xrpl'),true);
});
test('whole 2.4x1.2m site, ledge unchanged, all accents inside old horizontal envelope',()=>{
 assert.equal(Math.max(...PLANTER_PROFILE.map(p=>p[2])),.55);
 assert.equal(Math.max(...PLANTER_PROFILE.map(p=>p[0])),1.2);
 assert.equal(Math.max(...PLANTER_PROFILE.map(p=>p[1])),.6);
 for(const low of [true,false]){
  const g=buildStreetPlanter(THREE,low),b=buildStreetPlanter(THREE,low),p=g.attributes.position;
  for(const k of ['position','normal','color'])assert.deepEqual(g.attributes[k].array,b.attributes[k].array);
  assert.ok(p.array.every(Number.isFinite)&&g.attributes.normal.array.every(Number.isFinite)&&g.attributes.color.array.every(Number.isFinite));
  assert.ok(g.boundingBox.min.y>=0&&g.boundingBox.max.y<=.67,'low decorative plant tips');
  const a=new THREE.Vector3(),v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
   assert.ok(Math.abs(p.getX(i))<=1.200001&&Math.abs(p.getZ(i))<=.600001,'whole site stays within original skate footprint');
   if(p.getY(i)>.550001)assert.ok(Math.abs(p.getX(i))<=1.016&&Math.abs(p.getZ(i))<=.416,'foliage cannot overhang the coping');
  }
  for(let i=0;i<p.count;i+=3){
   a.fromBufferAttribute(p,i);v.fromBufferAttribute(p,i+1).sub(a);w.fromBufferAttribute(p,i+2).sub(a);
   assert.ok(v.cross(w).lengthSq()>1e-14,'no degenerate art face');
  }
  const n=p.count/3;console.log('actual civic planter triangles',low,n);
  assert.equal(n,low?446:638);
  assert.ok(n<=(low?460:650),'bounded low/high triangles');
  // Profile faces + underside precede the actual soil grid.
  const start=(16*(PLANTER_PROFILE.length-1)+6)*3,end=start+(low?56:100)*3;
  let center=null;
  for(let i=start;i<end;i+=3){
   const a=[p.getX(i),p.getY(i),p.getZ(i)],b=[p.getX(i+1),p.getY(i+1),p.getZ(i+1)],c=[p.getX(i+2),p.getY(i+2),p.getZ(i+2)];
   const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
   const u=((b[2]-c[2])*-c[0]+(c[0]-b[0])*-c[2])/det,v=((c[2]-a[2])*-c[0]+(a[0]-c[0])*-c[2])/det;
   if(u>=0&&v>=0&&u+v<=1)center=u*a[1]+v*b[1]+(1-u-v)*c[1];
  }
  assert.ok(center>.505&&center<.55,'actual rendered soil reaches shortest tree base');
  assert.ok(new Set(Array.from(g.attributes.color.array,x=>x.toFixed(4))).size>100,'whole soil and stone vary');
  g.dispose();b.dispose();
 }
 for(const x of [-1.015,-.6,0,.6,1.015])for(const z of [-.415,-.2,0,.2,.415])assert.ok(planterSoilHeight(x,z)>.46&&planterSoilHeight(x,z)<.55);
 assert.ok(planterSoilHeight(0,0)>.505,'soil meets unchanged shortest tree base');
});

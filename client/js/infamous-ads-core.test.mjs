import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PerspectiveCamera,Vector3} from '../vendor/three/build/three.module.min.js';
import {createCityOptics,citySightZoom,effectiveCityFov,scopedCitySight,ADS_LOWER_MS} from './infamous-ads-core.mjs';
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b);
const camera=()=>{const c=new PerspectiveCamera(58,1.2,.15,4000);c.position.set(3,2,9);c.lookAt(3,2,8);c.updateMatrixWorld();return c;};
const width=c=>new Vector3(3.5,2,-1).project(c).x-new Vector3(2.5,2,-1).project(c).x;
test('real perspective projection magnifies the scene despite every raw-FOV restore, then lowers to exact original settings',()=>{
 const c=camera(),o=createCityOptics(),raw=c.fov,base=c.zoom,pose=c.position.toArray(),q=c.quaternion.toArray(),wide=width(c);
 let prev=wide;
 for(const at of [0,30,55,110,165,205,220]){
  o.step(c,true,'scope',at);
  // The City drone performs precisely this harmless raw-FOV reset before draw.
  c.fov=raw;c.updateProjectionMatrix();
  assert.ok(width(c)>=prev-1e-8);prev=width(c);
 }
 near(c.getEffectiveFOV(),8);near(effectiveCityFov(raw,c.zoom),8);
 near(width(c)/wide,citySightZoom(raw,base,'scope')/base);
 assert.ok(width(c)>wide*7);near(o.lookScale(),Math.max(.12,base/c.zoom));
 assert.deepEqual(c.position.toArray(),pose);assert.deepEqual(c.quaternion.toArray(),q);
 assert.deepEqual([c.fov,c.near,c.far],[58,.15,4000]);
 const held=c.zoom;o.step(c,false,'scope',1000);near(c.zoom,held);
 for(let t=1045;t<=1000+ADS_LOWER_MS;t+=45){const prior=c.zoom;o.step(c,false,'scope',t);assert.ok(c.zoom<=prior+1e-8);}
 assert.equal(c.zoom,base);near(width(c),wide);assert.equal(o.lookScale(),1);assert.equal(o.state().active,false);
});
test('changing an aimed optic reversibly interpolates instead of snapping, preserves configured zoom and never widens a narrower base',()=>{
 const c=camera();c.zoom=1.4;c.updateProjectionMatrix();const o=createCityOptics();
 o.step(c,true,'acog',0);o.step(c,true,'acog',195);near(c.getEffectiveFOV(),18);
 const prev=c.zoom;o.step(c,true,'scope',200);near(c.zoom,prev);
 o.step(c,true,'scope',310);assert.ok(c.zoom>prev&&c.getEffectiveFOV()>8);
 o.step(c,true,'scope',420);near(c.getEffectiveFOV(),8);
 o.step(c,false,'scope',430);o.step(c,false,'scope',610);near(c.zoom,1.4);
 const wide=camera();wide.zoom=10;wide.updateProjectionMatrix();
 assert.equal(citySightZoom(wide.fov,wide.zoom,'scope'),10);
 assert.equal(scopedCitySight('dot'),false);assert.equal(scopedCitySight('acog'),true);assert.equal(scopedCitySight('scope'),true);
});
test('cancel and camera handoff restore only our camera ownership, not another owner’s projection',()=>{
 const a=camera(),b=camera(),o=createCityOptics();a.zoom=1.25;a.updateProjectionMatrix();b.zoom=1.6;b.updateProjectionMatrix();
 o.step(a,true,'scope',0);o.step(a,true,'scope',220);assert.ok(a.zoom>1.25);
 o.step(b,true,'dot',250);near(a.zoom,1.25);near(b.zoom,1.6);
 o.step(b,true,'dot',450);o.step(b,false,'dot',451,false);near(b.zoom,1.6);
 o.step(a,true,'scope',500);o.step(a,true,'scope',720);a.zoom=2;a.updateProjectionMatrix();
 assert.equal(o.step(a,true,'scope',740).lost,true);assert.equal(a.zoom,2);o.release();assert.equal(a.zoom,2);
 o.step(a,true,'scope',900);o.step(a,true,'scope',1120);o.release();assert.equal(a.zoom,2);
 assert.equal(o.step(null,true,'scope',1300).amount,0);
});
test('transition is wall-clock bounded, monotone and continuity-safe when interrupted mid-raise',()=>{
 const c=camera(),o=createCityOptics();o.step(c,true,'scope',0);o.step(c,true,'scope',100);
 const mid=c.zoom;assert.ok(mid>1&&mid<citySightZoom(c.fov,1,'scope'));
 o.step(c,false,'scope',100);near(c.zoom,mid);o.step(c,false,'scope',190);assert.ok(c.zoom<mid&&c.zoom>1);
 o.step(c,true,'scope',190);const re=c.zoom;o.step(c,true,'scope',180);near(c.zoom,re);
 o.step(c,true,'scope',410);near(c.getEffectiveFOV(),8);o.step(c,false,'scope',500);o.step(c,false,'scope',900);assert.equal(c.zoom,1);
});

test('input event primes real wall-clock raise/lower without waiting for a delayed renderer frame',()=>{
 const c=camera(),o=createCityOptics();
 // User input starts at t=30, independently of the previous display frame.
 o.step(c,true,'scope',30);near(c.zoom,1);
 o.step(c,true,'scope',140);assert.ok(c.zoom>1&&c.getEffectiveFOV()>8);
 o.step(c,true,'scope',250);near(c.getEffectiveFOV(),8);
 const full=c.zoom;
 o.step(c,false,'scope',300);near(c.zoom,full);
 o.step(c,false,'scope',480);near(c.zoom,1);
 o.step(c,true,'scope',490);o.release();o.step(c,false,'scope',900);near(c.zoom,1);
});

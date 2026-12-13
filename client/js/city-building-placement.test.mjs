import assert from 'node:assert/strict';
import {test} from 'node:test';
import {placeDistrictBuildings,placeStreetInfill} from './city-building-placement.mjs';

const base={name:'BURN',pos:{x:210,z:30},w:3,h:35,distR:60,holders:1000,top:[[2,'amm'],[0,null]]};
const street={type:'ring',c:{x:0,z:0},r:135};
const wet=(x,z)=>x<-100&&z>0;
const onRoad=(x,z,pad)=>Math.abs(Math.hypot(x,z)-135)<4.8+pad;
function scene(scale,cap){
 const colliders=[{x:210,z:30,r:3.15,h:14.7}], district=[], infill=[];
 const common={colliders,poolSegs:[],segD:()=>Infinity,park:{x:0,z:100,hx:12,hz:20}};
 placeDistrictBuildings(base,{...common,onRoad,densityScale:scale,emit:s=>district.push(s)});
 const placed=placeStreetInfill({...common,streets:[street],hubs:[base],districtRadius:n=>n.distR,maxRadius:420,cap,inLake:wet,emit:s=>infill.push(s)});
 return {colliders,district,infill,placed};
}
test('city renderer and collision consumer can reproduce the same footprint with no render dependencies',()=>{
 for(const [scale,cap] of [[.33,40],[.66,80],[1,150]]){
  const first=scene(scale,cap);
  assert.deepEqual(scene(scale,cap),first);
  assert.ok(first.district.some(s=>s.holder?.role==='amm'));
  assert.equal(first.infill.length,cap);
  assert.equal(first.placed,cap);
  assert.deepEqual(first.colliders.slice(1),[...first.district,...first.infill].map(({x,z,w,h})=>({x,z,r:w*1.02,h})));
  assert.ok(first.infill.every(s=>!wet(s.x,s.z)&&!onRoad(s.x,s.z,s.w*1.02+1)));
 }
});

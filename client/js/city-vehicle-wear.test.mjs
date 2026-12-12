import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LOANERS,stepLoaner} from './city-loaner-core.mjs';
import {decodeStreetFleet} from './traffic-art.mjs';
import {fleetWearSurface,strikeVehicleWear,tirePerformance,vehicleWearLabel} from './city-vehicle-wear.mjs';
const make=()=>({wear:{glass:0,flats:[0,0,0,0]},spec:LOANERS[0],x:0,z:0,yaw:0,speed:17,body:78});
test('light bump leaves parts intact, moderate hit cracks glass, severe centered hit breaks glass but not tires',()=>{
 const car=make();
 strikeVehicleWear(car,{normal:5.99,relRight:1,along:1});assert.equal(car.wear.glass,0);
 strikeVehicleWear(car,{normal:7,relRight:1,along:1});assert.equal(car.wear.glass,1);
 strikeVehicleWear(car,{normal:12,relRight:0,along:1});assert.equal(car.wear.glass,2);
 assert.deepEqual(car.wear.flats,[0,0,0,0]);
});
test('actual glancing corner impact breaks glass and deflates one nearby tire; driving remains possible',()=>{
 const car=make();
 let hit=false;
 for(let i=0;i<12&&!hit;i++)hit=stepLoaner(car,.025,1,0,(x,z,r)=>{
  const dx=x-.8,dz=z-3,d=Math.hypot(dx,dz);
  return d<r+.45?{nx:dx/d,nz:dz/d}:null;
 });
 assert.ok(hit&&car.body<78);
 assert.equal(car.wear.glass,2);assert.deepEqual(car.wear.flats,[1,0,0,0]);
 assert.equal(vehicleWearLabel(car.wear),' · Glass broken · 1 flat tire');
 assert.ok(tirePerformance(car.wear).speed<1);
 for(let i=0;i<60;i++)stepLoaner(car,.05,1,0,()=>null);
 assert.ok(car.speed>1&&car.yaw>0);
 assert.deepEqual(car.wear.flats,[1,0,0,0]);
});
test('area edges do not damage components',()=>{
 const car=make();
 assert.ok(stepLoaner(car,.05,1,0,()=>({boundary:true})));
 assert.equal(car.body,78);assert.equal(car.wear.glass,0);assert.deepEqual(car.wear.flats,[0,0,0,0]);
});
test('all ten bundled fleet styles contain glass and tire surfaces with non-painted triangles',()=>{
 const raw=readFileSync(new URL('../assets/traffic/street-fleet.bin',import.meta.url));
 for(const [i,part] of decodeStreetFleet(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength)).entries()){
  const map=part.paint.map((v,k)=>fleetWearSurface(...part.color.slice(k*3,k*3+3),v));
  assert.ok(map.includes(1)&&map.includes(2),'class '+i);
  for(let t=0;t<part.indices.length;t+=3){
   const a=map[part.indices[t]],b=map[part.indices[t+1]],c=map[part.indices[t+2]];
   assert.ok(a===b&&b===c,'uniform surface triangle '+i);
  }
 }
});

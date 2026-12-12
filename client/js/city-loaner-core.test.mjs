import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LOANERS,chooseRecallBay,loanerExit,poseClear,stepLoaner} from './city-loaner-core.mjs';
const free=()=>false;
const newCar=(spec=LOANERS[0],patch={})=>({spec,x:0,z:0,yaw:0,speed:0,body:spec.body,...patch});
const run=(car,d=30,throttle=1,steer=0,hit=free)=>{
 for(let i=0;i<d;i++)stepLoaner(car,.1,throttle,steer,hit);
};
test('four city chassis have distinct acceleration, top-speed, steering and body condition',()=>{
 assert.equal(LOANERS.length,4);
 for(const field of ['name','type','accel','max','turn','body'])assert.equal(new Set(LOANERS.map(c=>c[field])).size,4);
 const healthy=newCar(),hurt=newCar(LOANERS[0],{body:35});
 run(healthy);run(hurt);
 assert.ok(healthy.speed>hurt.speed&&healthy.z>hurt.z&&hurt.z>0);
});
test('steers, brakes on reverse input, then reverses; no infinitely held momentum',()=>{
 const car=newCar();run(car,10,1,1);
 assert.ok(car.x>0&&car.yaw>0);
 run(car,13,0);
 assert.ok(Math.abs(car.speed)<.2);
 const z=car.z,x=car.x;run(car,10,-1);
 assert.ok(car.speed<0&&(car.x-x)*Math.sin(car.yaw)+(car.z-z)*Math.cos(car.yaw)<0);
});
test('checks full chassis and substeps at speed against a thin barrier; hard impacts lose condition',()=>{
 const car=newCar(LOANERS[0],{speed:20});
 const hit=(x,z,r)=>z+r>2.6;
 assert.equal(stepLoaner(car,.1,1,0,hit),true);
 assert.equal(car.speed,0);
 assert.ok(car.body<car.spec.body&&poseClear(car,car.x,car.z,car.yaw,hit));
 const body=car.body;car.speed=.8;
 assert.equal(stepLoaner(car,.1,1,0,hit),true);
 assert.equal(car.body,body);
});
test('disabled vehicle stops, exit never chooses a blocked point',()=>{
 const car=newCar(LOANERS[3],{body:0});
 run(car);assert.equal(car.z,0);assert.equal(car.speed,0);
 assert.ok(loanerExit(car,(x,z)=>x<0).x<0);
 assert.ok(loanerExit(car,(x,z)=>z<-3).z<-3);
 assert.equal(loanerExit(car,()=>false),null);
});
test('recall skips close, far, occupied or boxed-in bays without moving or repairing the vehicle',()=>{
 const car=newCar(LOANERS[0],{body:39});
 const bays=[{x:0,z:1,yaw:0},{x:0,z:33,yaw:0},{x:0,z:7,yaw:0},{x:12,z:7,yaw:0},{x:15,z:7,yaw:0}];
 const result=chooseRecallBay(car,{x:0,z:0},bays,(x,z,r)=>Math.abs(x)<2, x=>x>15.1);
 assert.equal(result.x,15);
 assert.equal(car.x,0);assert.equal(car.body,39);
 assert.equal(chooseRecallBay(car,{x:0,z:0},bays,()=>true,()=>true),null);
 assert.equal(chooseRecallBay({...car,body:0},{x:0,z:0},bays,()=>false,()=>true),null);
 assert.equal(chooseRecallBay({...car,speed:1},{x:0,z:0},bays,()=>false,()=>true),null);
});

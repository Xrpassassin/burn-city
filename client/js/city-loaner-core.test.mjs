import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LOANERS,chooseRecallBay,loanerExit,loanerNeedsBrake,loanerExitLabel,poseClear,boxContact,stepLoaner,CHASE_CAM,chaseCamBack,fitChaseCam,easeChaseCam,chaseCamHeight,chaseCamReach} from './city-loaner-core.mjs';
const free=()=>false;
const newCar=(spec=LOANERS[0],patch={})=>({spec,x:0,z:0,yaw:0,speed:0,body:spec.body,...patch});
const run=(car,d=30,throttle=1,steer=0,hit=free)=>{
 for(let i=0;i<d;i++)stepLoaner(car,.1,throttle,steer,hit);
};
test('eight city chassis have distinct acceleration, top-speed, steering and body condition',()=>{
 assert.equal(LOANERS.length,8);
 for(const field of ['name','type','accel','max','turn','body'])assert.equal(new Set(LOANERS.map(c=>c[field])).size,8);
 const healthy=newCar(),hurt=newCar(LOANERS[0],{body:35});
 run(healthy);run(hurt);
 assert.ok(healthy.speed>hurt.speed&&healthy.z>hurt.z&&hurt.z>0);
});
test('steers, brakes on reverse input, then reverses; no infinitely held momentum',()=>{
 const car=newCar();run(car,10,1,1);
 assert.ok(car.x<0&&car.yaw<0);
 run(car,13,0);
 assert.ok(Math.abs(car.speed)<.2);
 const z=car.z,x=car.x;run(car,10,-1);
 assert.ok(car.speed<0&&(car.x-x)*Math.sin(car.yaw)+(car.z-z)*Math.cos(car.yaw)<0);
});
test('driver-right and left follow the chase camera at every cardinal heading, including natural reverse steering',()=>{
 for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2])for(const steer of [-1,1]){
  const fx=Math.sin(yaw),fz=Math.cos(yaw),rx=-fz,rz=fx;
  for(const throttle of [-1,1]){
   const car=newCar(LOANERS[0],{yaw});
   run(car,8,throttle,steer);
   const side=car.x*rx+car.z*rz,forward=car.x*fx+car.z*fz,turn=Math.atan2(Math.sin(car.yaw-yaw),Math.cos(car.yaw-yaw));
   assert.ok(steer*side>0,'car moves toward selected side of initial driver/camera view');
   assert.ok(throttle*forward>0,'forward/reverse unchanged');
   assert.ok(-steer*throttle*turn>0,'front axle turns toward steering side with conventional reverse yaw');
  }
 }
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
test('moving exit cue agrees with the exact unchanged forward/reverse brake threshold',()=>{
 const car=newCar();
 for(const speed of [0,.5,-.5,1,-1]){
  car.speed=speed;assert.equal(loanerNeedsBrake(speed),false);assert.equal(loanerExitLabel(car),'Exit Comet hatchback');
 }
 for(const speed of [1.00001,-1.00001,3,-3,car.spec.max]){
  car.speed=speed;assert.equal(loanerNeedsBrake(speed),true);assert.equal(loanerExitLabel(car),'Brake to exit Comet hatchback');
 }
 assert.equal(loanerExitLabel({...car,spec:LOANERS[3],speed:1.1}),'Brake to exit Forge pickup');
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
const wall=(nx,nz,limit,extra={})=>(x,z,r)=>-nx*x-nz*z+r>limit?{nx,nz,...extra}:null;
test('a faster head-on collision leaves more nose damage than a slower hit or glancing scrape',()=>{
 const head=newCar(undefined,{speed:18}), low=newCar(undefined,{speed:8});
 const obstacle=wall(0,-1,2.4);
 assert.ok(stepLoaner(head,.1,1,0,obstacle));
 assert.ok(stepLoaner(low,.1,1,0,obstacle));
 assert.equal(head.lastImpact.kind,'crash');
 assert.ok(head.damageZones[0]>low.damageZones[0]);
 assert.equal(head.damageZones[1],0);
 const graze=newCar(undefined,{yaw:.16,speed:18});
 const sideWall=wall(-1,0,1.37);
 assert.ok(stepLoaner(graze,.1,1,0,sideWall));
 assert.equal(graze.lastImpact.kind,'scrape');
 assert.equal(graze.lastImpact.zone,2);
 assert.ok(graze.lastImpact.damage>0&&graze.lastImpact.damage<low.lastImpact.damage);
 assert.ok(graze.speed>0&&poseClear(graze,graze.x,graze.z,graze.yaw,sideWall));
});
test('head-on traffic is harder than catching a car moving away; road bounds do not damage',()=>{
 const follow=newCar(undefined,{speed:15}),opposite=newCar(undefined,{speed:15}),edge=newCar(undefined,{speed:15});
 stepLoaner(follow,.1,1,0,wall(0,-1,2.4,{vz:9}));
 stepLoaner(opposite,.1,1,0,wall(0,-1,2.4,{vz:-9}));
 stepLoaner(edge,.1,1,0,(x,z,r)=>z+r>2.4?{boundary:true}:null);
 assert.ok(follow.lastImpact.damage>0&&opposite.lastImpact.damage>follow.lastImpact.damage);
 assert.equal(edge.lastImpact.kind,'edge');
 assert.equal(edge.body,edge.spec.body);
});
test('vehicle collision normals handle rotated side and rounded corner; bus has no center-to-nose gaps',()=>{
 assert.deepEqual(boxContact(0,-1.3,1,0,2,4,.5),{nx:0,nz:-1});
 const corner=boxContact(1.2,2.2,0,1,2,4,.5);
 assert.ok(Math.abs(corner.nx-Math.SQRT1_2)<1e-8&&Math.abs(corner.nz-Math.SQRT1_2)<1e-8);
 assert.equal(boxContact(1.5,2.5,0,1,2,4,.5),null);
 const bus=newCar(LOANERS[7]);
 for(let z=-4;z<=4;z+=.25){
  const hit=(x,pz,r)=>Math.hypot(x-.91,pz-z)<r+.03;
  assert.ok(!poseClear(bus,0,0,0,hit), 'side of bus at '+z);
 }
});
test('chase camera pulls back with speed and slides in smoothly when a building is in the way',()=>{
 assert.equal(chaseCamBack(0),CHASE_CAM.near);
 assert.ok(chaseCamBack(14)>CHASE_CAM.near&&chaseCamBack(14)<CHASE_CAM.far);
 assert.equal(chaseCamBack(-40),CHASE_CAM.far,'reverse at speed too');
 assert.equal(fitChaseCam(7,()=>true),7,'open street keeps the full distance');
 let probes=0;const fit=fitChaseCam(8,d=>{probes++;return d<=4.6;});
 assert.ok(fit<=4.6&&fit>3.8,'stops just short of the wall: '+fit);assert.ok(probes<=4);
 assert.equal(fitChaseCam(8,()=>false),CHASE_CAM.min,'fully boxed in: closest spot');
 assert.equal(easeChaseCam(NaN,6.5,.016),6.5);
 const inFast=easeChaseCam(8,3,1/30),outSlow=easeChaseCam(3,8,1/30);
 assert.ok(8-inFast>outSlow-3,'pulls in faster than it eases out');
 assert.ok(outSlow-3<1,'no pop back out in one frame');
 assert.equal(chaseCamHeight(8,8),CHASE_CAM.height);
 assert.equal(chaseCamHeight(CHASE_CAM.min,8),CHASE_CAM.blockedHeight);
 assert.equal(chaseCamReach(7,8.5),8.5,'probe from where a trailing camera really is');
 assert.equal(chaseCamReach(7,20),10,'at most 3 m past the wanted spot');
 assert.equal(chaseCamReach(7,2),7);
 const loaners=readFileSync(new URL('./city-loaners.mjs',import.meta.url),'utf8');
 assert.match(loaners,/chasecam'\)==='classic'/,'?chasecam=classic kill switch');
 assert.match(loaners,/if\(over>0\)/,'trailing camera clamped short of walls');
});

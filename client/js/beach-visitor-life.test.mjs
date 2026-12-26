import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BEACH_VISITORS,createBeachVisitorWorld,beachVisitPhase,beachDestination,updateBeachVisitor} from './beach-visitor-life.mjs';
import {npcProfile,createNpcMind,learnNpc} from './npc-life-core.mjs';
import {initMotion,stepMotion,MOTION} from './citizens-motion.mjs';
const world=createBeachVisitorWorld({origin:{x:20,z:20},dir:{x:0,z:1},side:{x:1,z:0},isDry:(x,z)=>z<=46});
const actor=p=>initMotion({beach:p,hidden:true,n:{...world.point(p.lane,2.8),yaw:0},...world.point(p.lane,2.8),mind:createNpcMind(npcProfile(p.id,p)),yaw:0,walkWeight:0},.5,.4,.6);
test('three distinct existing credited crowd models, no added assets',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../assets/citizens/models.json',import.meta.url)));
 assert.equal(world.profiles.length,3);
 assert.equal(new Set(world.profiles.map(x=>x.modelId)).size,3);
 for(const p of world.profiles){const model=manifest.models.find(m=>m.id===p.modelId);assert.ok(model&&!model.namedOnly&&model.license==='CC-BY-4.0');}
});
test('rejects water and obstacles and uses narrower safe destination if far one blocked',()=>{
 assert.equal(createBeachVisitorWorld({origin:{x:0,z:0},dir:{x:0,z:1},side:{x:1,z:0},isDry:()=>false}),null);
 assert.equal(createBeachVisitorWorld({origin:{x:0,z:0},dir:{x:0,z:1},side:{x:1,z:0},colliders:[{x:0,z:10,r:4}]}),null);
 assert.equal(world.segment(world.point(0,12),world.point(0,26)),false);
 assert.equal(world.segment(world.point(0,12),world.point(2.1,16)),false);
 const w=createBeachVisitorWorld({origin:{x:0,z:0},dir:{x:0,z:1},side:{x:1,z:0},isDry:(x,z)=>z<=20});
 assert.equal(w.profiles.length,3);
 assert.equal(beachDestination(BEACH_VISITORS[0],null,w).zAlong,18);
});
test('learned danger changes destinations and a witnessed incident sends visitor back',()=>{
 const a=actor(BEACH_VISITORS[0]), first=beachDestination(a.beach,a.mind,world);
 for(let i=0;i<4;i++)learnNpc(a.mind,'danger',first.id,Date.now()+i*120001);
 assert.notEqual(beachDestination(a.beach,a.mind,world).id,first.id);
 updateBeachVisitor(a,world,22,false);
 a.lifeAvoid=a.beachTarget.id;
 updateBeachVisitor(a,world,23,false);
 assert.equal(a.beachReturning,true);
 assert.match(a.lifeState,/parking/);
});
test('whole visit cycle: grounded safe path, natural speed, visit memory, no teleport while visible; chat pauses',()=>{
 for(const p of BEACH_VISITORS){
   const a=actor(p); let seen=false,arrived=false,returned=false,visits=0, prior=null, paused=0;
   for(let frame=0;frame<100*30;frame++){
     const t=frame/30, visible=updateBeachVisitor(a,world,t,false,(m,k,id)=>{if(k==='visit'){visits++;learnNpc(m,k,id,Date.now());}});
     if(!visible){if(seen&&!a.beachReturning)assert.fail('visitor vanished without returning');prior=null;continue;}
     seen=true;arrived ||= a.arrived;returned ||= a.beachReturning;
     const M={...MOTION,snap:Infinity,maxSpeed:p.speed};
     if(a.arrived&&!a.beachReturning&&paused<1){
       updateBeachVisitor(a,world,t,true);assert.equal(a.n.x,a.x);assert.equal(a.n.z,a.z);paused=1;
     }
     const old={x:a.x,z:a.z};stepMotion(a,a.n.x,a.n.z,a.n.yaw,1/30,null,M);
     if(!world.segment(old,a)){a.x=old.x;a.z=old.z;a.v=0;}
     assert.ok(world.safe(a));
     if(prior)assert.ok(Math.hypot(a.x-prior.x,a.z-prior.z)<=p.speed/30+.001,'no visible teleport');
     prior={x:a.x,z:a.z};
   }
   assert.ok(seen&&arrived&&returned&&a.hidden);assert.equal(visits,1);
   assert.equal(beachVisitPhase(0,p).stage,'away');assert.equal(beachVisitPhase(99,p).stage,'away');
 }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startDrill,stepDrill,drillAligned,settleDrill,stowableOre} from './pilot-drill-core.mjs';
import {createMarketState,addCargo,getStationQuote} from './pilot-market.mjs';

const clamp=x=>Math.max(-1,Math.min(1,x));
const guide=s=>({x:clamp(-2.05*s.x-.40*s.vx),y:clamp(-2.05*s.y-.40*s.vy)});
const sim=(s,i,max=1900)=>{for(let tick=0;tick<max&&s.status==='cutting';tick++)s=stepDrill(s,i(s),.025);return s;};
test('the first drill can extract every ore grade with controlled alignment',()=>{
 for(const [ore,units] of [['iron',7],['cobalt',6],['iridium',4]])for(const seed of [0,1.7,3.9,8.2]){
   const result=sim(startDrill(ore,units,1,0,seed),guide);
   assert.equal(result.status,'complete',ore);
   assert.equal(result.loose,units);assert.equal(result.core,ore!=='iron');
   assert.ok(result.integrity>.92);
 }
});
test('leaving the reticle outside stalls extraction and can fracture a field',()=>{
 const result=sim(startDrill('iridium',4,1,0,3),()=>({x:1,y:1}));
 assert.equal(result.status,'fracture');assert.equal(result.loose,0);assert.equal(result.core,false);
 assert.equal(stepDrill(result,{x:-1},.03),result);
 const idle=sim(startDrill('iridium',4,1,0,3),()=>({x:0,y:0}));
 assert.notEqual(idle.status,'complete','difficult veins should need manual correction');
});
test('upgraded drills widen tolerance and accelerate progress and wing assists help',()=>{
 const starter=sim(startDrill('cobalt',6,1,0,2),guide);
 const upgraded=sim(startDrill('cobalt',6,4,.45,2),guide);
 assert.ok(upgraded.t<starter.t*.72);assert.ok(upgraded.radius>starter.radius);
 assert.equal(startDrill('iron',7,0),null);assert.equal(startDrill('fake',7),null);
});
test('anchor requires the nose to face the target',()=>{
 const f={x:0,y:0,z:0,yaw:0,pitch:0};assert.ok(drillAligned(f,{x:0,y:0,z:-5}));
 assert.ok(!drillAligned(f,{x:0,y:0,z:5}));
});

test('early retraction stows only recovered ore; fracture preserves existing cargo',()=>{
 const original=createMarketState();
 const first=settleDrill({...startDrill('iron',7),loose:3},original);
 assert.equal(first.ore,3);assert.equal(first.spent,3);assert.equal(first.market.cargo.iron,3);
 assert.deepEqual(original.cargo,{});
 const crash=settleDrill({...startDrill('iridium',4),status:'fracture',loose:3},first.market);
 assert.equal(crash.market,first.market);assert.equal(crash.ore,0);assert.equal(crash.spent,4);
});
test('fitted cargo hold limits including intact cores, which stations buy but never sell',()=>{
 const hold=addCargo(createMarketState(),'cobalt',8).state;
 const s={...startDrill('iridium',4),loose:4,core:true,status:'complete'};
 assert.equal(stowableOre(hold,'iridium'),4);
 const result=settleDrill(s,hold);
 assert.equal(result.ore,4);assert.equal(result.core,false);
 assert.equal(getStationQuote('helios','intact-core').buy,null);
 assert.equal(settleDrill(s,createMarketState()).market.cargo['intact-core'],1);
});

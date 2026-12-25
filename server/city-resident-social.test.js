'use strict';
const assert=require('node:assert/strict');
const {npcProfile}=require('../client/js/npc-life-core.mjs');
const {checkedRoute,makeResidents}=require('./city-residents');
const {ROUTES,checkedSocialRoute,localMinute,scheduleStage,makeSocialVisit}=require('./city-resident-social');
const [m,r]=ROUTES.map(x=>npcProfile(x.id));
assert.equal(m.name,'Morgan Gray');assert.equal(r.name,'Rowan Gray');
assert.equal(m.job,'Groundskeeper');assert.equal(r.job,'Groundskeeper');
assert.deepEqual(Array.from({length:1440},(_,i)=>i).filter(i=>[m,r].every(p=>scheduleStage(p,i)==='social')),Array.from({length:61},(_,i)=>1272+i));
assert.equal(localMinute(Date.UTC(2026,11,25,4,12)),1272);
assert.ok(ROUTES.every(route=>checkedSocialRoute(route)));
assert.ok(ROUTES.every(route=>checkedRoute({route:{...route,z0:60,z1:60}})),'old route was mapped but unsafe in live traffic');
assert.ok(ROUTES.every(route=>!checkedSocialRoute({...route,z0:60,z1:60})));
const {socialRouteOffAsphalt}=require('../client/js/citizens-core.mjs');
const {ensure}=require('./city-blockers');
assert.ok(ROUTES.every(route=>socialRouteOffAsphalt(route,ensure().full.streets)));
assert.equal(socialRouteOffAsphalt(ROUTES[0],[{type:'line',a:{x:8,z:40},b:{x:8,z:70}}]),false,'crossing connector invalidates whole lane even with clear endpoints');

assert.deepEqual(makeResidents(()=>{},{now:0}).snapshot().map(x=>x[0]),['calloway','dex']);
let min=1272,blocked=false;
const visit=makeSocialVisit({now:0,minute:()=>min,check:route=>!blocked&&checkedSocialRoute(route)});
let s=visit.tick(0,'a'),last=s.rows;
assert.equal(s.rows.length,2);assert.deepEqual(s.rows.map(x=>x[1]),[7,15]);
for(let t=250;t<=4000;t+=250){
  s=visit.tick(t,'a');const a=s.rows[0],b=s.rows[1];
  assert.ok(b[1]-a[1]>=1.59,'independent lanes remain separated');
  for(let i=0;i<2;i++)assert.ok(Math.abs(s.rows[i][1]-last[i][1])<=.5,'no jump between ticks');
  last=s.rows;
}
assert.deepEqual(s.rows.map(x=>[x[0],x[1],x[3],x[4],x[5],x[6],x[7]]),[['resident-19',10,54,Math.PI/2,0,'social','meeting'],['resident-123',11.6,54,-Math.PI/2,0,'social','meeting']]);
const same=visit.tick(4000,'a');assert.equal(same.revision,s.revision);
min=1333;s=visit.tick(4500,'a');assert.ok(s.rows[0][1]<10&&s.rows[1][1]>11.6);assert.notEqual(s.rows[0][7],'meeting');assert.equal(s.rows[0][6],'rest');
for(let t=4750;t<=9000;t+=250){s=visit.tick(t,'a');assert.ok(s.rows[1][1]-s.rows[0][1]>=1.59);}
blocked=true;s=visit.tick(9250,'b');assert.deepEqual(s.rows,[]);
blocked=false;min=1272;s=visit.tick(9500,'c');assert.equal(s.rows.length,2);assert.ok(s.rows[0][1]<=7.6&&s.rows[1][1]>=14.3);
const previous=visit.snapshot();visit.tick(1000,'c');assert.deepEqual(visit.snapshot(),previous,'stale clock cannot advance');
const badMinute=makeSocialVisit({now:0,minute:()=>NaN});assert.ok(badMinute.tick(0,'a').rows.every(x=>x[7]!=='meeting'));
console.log('Social visit foundation: canonical identity and 61-minute overlap; actual map; pause/facing; bounded separated exit; atomic blocked pair; monotonic clock; unchanged default named NPCs.');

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

// Autonomous preview uses actual prior held encounters and current accepted
// nearby disturbance. The same event may be handled differently by a
// familiar partner; a withdrawn partner changes the other's available goal.
{
 const {sharedSocialPair,sharedSocialActivity}=require('../client/js/citizens-core.mjs');
 const source=['dex',4,0,54,0,0,42,'startled'];
 const wire=rows=>rows.map((r,i)=>[...r.slice(0,6),i+1,'normal',...r.slice(6)]);
 const make=()=>{let min=1272,t=0;const visit=makeSocialVisit({now:0,minute:()=>min,decisions:true});visit.tick(t,'map');return {
 visit,advance(ms=4000){for(let end=t+ms;t<end;)visit.tick(t+=250,'map');return visit.snapshot();},
 schedule(v){min=v;},at:()=>t};};
 const fresh=make();fresh.advance();assert.ok(fresh.visit.snapshot().rows.every(r=>r[7]==='meeting'));
 assert.equal(fresh.visit.considerIncident(1,source,fresh.at()-1,()=>false),null,'stale accepted-time rejected');
 assert.equal(fresh.visit.considerIncident(1,[...source.slice(0,7),'normal'],fresh.at(),()=>false),null,'unaccepted incident rejected');
 const decision=fresh.visit.considerIncident(1,source,fresh.at(),()=>false);
 assert.equal(decision.choice,'defer');assert.equal(decision.initiator,'resident-19');
 const before=fresh.visit.snapshot().rows;
 const leaving=fresh.advance(750).rows;
 assert.ok(leaving[0][1]<before[0][1]&&leaving[1][1]>before[1][1],'one choice changes both real paths');
 assert.ok(leaving.every(r=>r[7]==='defer'&&r[8]===1&&r[9]==='resident-19'));
 assert.deepEqual(leaving.map(r=>r[10]),['nearby-disturbance','partner-deferred']);
 assert.ok(sharedSocialPair(wire(leaving)));
 assert.deepEqual(wire(leaving).map(r=>sharedSocialActivity(r,r[0])),['Taking space · plaza','Giving Morgan space']);
 assert.equal(fresh.visit.considerIncident(1,source,fresh.at(),()=>false),null,'duplicate cannot extend decision');
 const quiet=fresh.advance(4000).rows;
 assert.deepEqual(quiet.map(r=>[r[1],r[5],r[7]]),[[7,0,'defer'],[15,0,'defer']]);
 fresh.advance(12000);assert.ok(fresh.visit.snapshot().rows.every(r=>r[7]==='meeting'&&r.length===8),'bounded decision resumes actual meeting only while schedule allows');
 const outside=make();outside.schedule(600);outside.advance();
 assert.equal(outside.visit.considerIncident(1,source,outside.at(),()=>false),null);
 const unseen=make();unseen.advance();
 assert.equal(unseen.visit.considerIncident(1,source,unseen.at(),()=>true),null,'blocked source cannot inform choice');
 const disabled=makeSocialVisit({now:0,minute:()=>1272});for(let t=0;t<=4000;t+=250)disabled.tick(t,'map');
 assert.equal(disabled.considerIncident(1,source,4000,()=>false),null);
 assert.ok(disabled.snapshot().rows.every(r=>r[7]==='meeting'&&r.length===8));
 // With Morgan's actual sightline obstructed, Rowan is the independent
 // direct observer. Same event and geometry; only actual prior meetings
 // (recorded by the room itself) change the decision.
 const rowanOnly=(from)=>from.x<11;
 const novice=make();novice.advance();
 assert.equal(novice.visit.considerIncident(7,source,novice.at(),rowanOnly).choice,'defer');
 const familiar=make();
 for(let i=0;i<4;i++){
   familiar.schedule(1272);familiar.advance(4000);
   assert.ok(familiar.visit.snapshot().rows.every(r=>r[7]==='meeting'));
   if(i<3){familiar.schedule(0);familiar.advance(121000);}
 }
 const chosen=familiar.visit.considerIncident(7,source,familiar.at(),rowanOnly);
 assert.deepEqual(chosen,{seq:7,initiator:'resident-123',choice:'continue',reason:'social-utility'});
 familiar.advance(750);assert.ok(familiar.visit.snapshot().rows.every(r=>r[7]==='meeting'),'earlier real social encounters change future choice');
 console.log('Autonomous choice: real previous meetings, duplicate/false/blocked/off guards, partner changes route, bounded recovery, same event with different relationship chooses continue.');
}

// No completed help memory from a busy/recovered target or obstructed path.
{
 const source=['dex',4,0,54,0,0,41,'startled'];
 let stage=600,t=0,available=true,accepted=0,routeAllowed=true;
 const visit=makeSocialVisit({now:0,minute:()=>stage,decisions:true,help:true,check:r=>r.x0!==5.8||routeAllowed,
  helpTarget:()=>available?source:null,acceptHelp:()=>{accepted++;return true;}});
 const advance=ms=>{for(let end=t+ms;t<end;)visit.tick(t+=250,'layout');};
 visit.tick(0,'layout');routeAllowed=false;
 assert.equal(visit.considerIncident(1,source,t,()=>false),null,'extra path blocked at decision');
 routeAllowed=true;available=false;
 assert.equal(visit.considerIncident(2,source,t,()=>false),null,'already recovered/busy recipient cannot accept');
 available=true;
 assert.equal(visit.considerIncident(3,source,t,()=>false).choice,'help');
 assert.equal(visit.considerIncident(3,source,t,()=>false),null,'duplicate cannot replay');
 advance(500);assert.ok(visit.snapshot().rows[0][1]<7);
 available=false;advance(2500);
 assert.equal(accepted,0,'recipient recovered before arrival, no fictitious help memory');
 assert.ok(visit.snapshot().rows[0].length===8);
 stage=0;advance(4000);available=true;
 assert.equal(visit.considerIncident(4,source,t,()=>false).choice,'continue','failed help cannot tip future rest choice');
}

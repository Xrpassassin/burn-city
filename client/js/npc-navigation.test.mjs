import assert from 'node:assert/strict';
import { createNpcNavigation } from './npc-navigation.mjs';
const drain = nav => { for(let i=0;i<1000&&nav.stats.queued;i++)nav.pump(50);assert.equal(nav.stats.queued,0); };
const obstacles=[{x:0,z:0,r:5,h:8}];
const nav=createNpcNavigation({colliders:()=>obstacles});
const a=nav.agent('resident-1',-12,0);
assert.equal(nav.request(a,{x:12,z:0}),true);drain(nav);
assert.equal(a.status,'moving');assert.ok(a.path.length>2,'route detours around building');
let previous={x:a.x,z:a.z};
for(let i=0;i<1000&&a.status!=='arrived';i++){nav.advance(a,.1,2,i*100);assert.ok(nav.segment(previous,a));assert.ok(Math.hypot(a.x,a.z)>=5.48);assert.ok(Math.hypot(a.x-previous.x,a.z-previous.z)<=.201,'no recovery teleport');previous={x:a.x,z:a.z};}
assert.equal(a.status,'arrived');
// Every actor has independent state, a route, and a deterministic tie-break.
const b=nav.agent('resident-2',-12,0);nav.request(b,{x:12,z:0});drain(nav);assert.notEqual(a.path,b.path);assert.equal(b.index,0);
// A newly placed obstacle invalidates the next segment and holds the NPC safely.
const live=[];const dynamic=createNpcNavigation({colliders:()=>live});const c=dynamic.agent('resident-3',0,0);dynamic.request(c,{x:10,z:0});drain(dynamic);live.push({x:1,z:0,r:.5,h:2});
dynamic.advance(c,.1,10,10);assert.equal(c.status,'blocked');assert.equal(c.x,0);assert.equal(dynamic.retry(c,100),false);assert.equal(dynamic.retry(c,2000),true);drain(dynamic);assert.equal(c.status,'moving');
// Water is not navigable, and disconnected goals never produce a fake straight line.
const water=createNpcNavigation({isForbidden:(x,z)=>Math.abs(x)<2,maxVisited:200});const d=water.agent('traveler-4',-5,0);water.request(d,{x:5,z:0});drain(water);assert.equal(d.status,'unreachable');assert.equal(d.x,-5);
// Touching diagonal corners cannot be cut by the grid or movement integration.
const corner=createNpcNavigation({colliders:()=>[{x:1,z:0,r:.6,h:2},{x:0,z:1,r:.6,h:2}]});assert.equal(corner.segment({x:0,z:0},{x:2,z:2}),false);
const invalid=nav.agent('resident-5',0,0);nav.request(invalid,{x:20,z:0});assert.equal(invalid.status,'unreachable');
assert.equal(nav.request(a,{x:NaN,z:0}),false);
console.log('NPC navigation: obstacles, independent routes, live replanning, water, no corner cutting or teleports passed');

// A yielded long search must not hold up cheap routes behind it on a slow
// render thread. Real layout/tower circles and recorded short Dex endpoints
// make the scheduler regression deterministic without using a timing race.
const {readFileSync}=await import('node:fs');
const {buildFightLayout}=await import('./city-layout-core.mjs');
const text=readFileSync(new URL('../data.js',import.meta.url),'utf8');
const layout=buildFightLayout(JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1)));
const towers=layout.nodes.map(n=>({x:n.x,z:n.z,r:n.w*1.05,h:n.h*.42}));
const options={colliders:()=>towers};
const fair=createNpcNavigation(options);
const points=layout.streets.filter(s=>s.a&&s.b).flatMap(s=>[s.a,s.b]).map(p=>fair.stand(p)).filter(Boolean);
const specs=[];
for(const p of points)for(const q of points){
  if(specs.length>=12||Math.hypot(p.x-q.x,p.z-q.z)<180||fair.segment(p,q))continue;
  specs.push({id:'long-'+specs.length,start:p,goal:q});
}
assert.equal(specs.length,12);
const short={start:{x:-136.73536506790845,z:164.16845567650617},goal:{x:-139.69094715455833,z:161.16918243134668}};
assert.ok(fair.segment(short.start,short.goal));
for(let i=0;i<12;i++)specs.push({id:'short-'+i,...short});
function requestSpec(n,s){const a=n.agent(s.id,s.start.x,s.start.z);assert(n.request(a,s.goal));return a;}
function oneResume(n){let t=0;n.pump(2,()=>t+=1.1);}
const fairJobs=specs.map(s=>requestSpec(fair,s));
for(let i=0;i<specs.length;i++)oneResume(fair);
assert.ok(fairJobs.slice(12).every(a=>a.status==='moving'),'every short route first-served after at most one queue pass');
assert.ok(fairJobs.slice(0,12).some(a=>a.status==='queued'),'long searches still in progress when short tail is served');
for(let i=0;i<1500&&fair.stats.queued;i++)oneResume(fair);
assert.equal(fair.stats.queued,0);
let standaloneExpansions=0;
for(let i=0;i<specs.length;i++){
  const single=createNpcNavigation(options),job=requestSpec(single,specs[i]);drain(single);
  assert.deepEqual({status:fairJobs[i].status,path:fairJobs[i].path},{status:job.status,path:job.path},'each route matches its isolated completion on identical geometry');
  standaloneExpansions+=single.stats.expanded;
}
assert.equal(fair.stats.expanded,standaloneExpansions,'no duplicated expansion work');
const small=createNpcNavigation(options),long=requestSpec(small,specs[0]);
small.pump(2,()=>0);assert.equal(long.status,'queued');assert.equal(small.stats.expanded,64,'lone yielded job resumed just once');
small.cancel(long);
assert.equal(long.status,'idle');assert.equal(long.path,null);small.pump(2,()=>0);
assert.equal(small.stats.queued,0);assert.equal(small.stats.expanded,64,'cancelled search never resumed');
const cap=createNpcNavigation(options),direct=Array.from({length:10},(_,i)=>requestSpec(cap,{id:'cap-'+i,...short}));
cap.pump(2,()=>0);assert.equal(direct.filter(a=>a.status==='moving').length,8);
oneResume(cap);assert.equal(direct.filter(a=>a.status==='moving').length,9);
oneResume(cap);assert.equal(direct.filter(a=>a.status==='moving').length,10);
assert.equal(cap.stats.queued,0);
const replace=createNpcNavigation(options),old=requestSpec(replace,specs[0]);
replace.pump(2,()=>0);assert.equal(old.status,'queued');
const oldVersion=old.version;assert.ok(replace.request(old,specs[0].start));assert.equal(old.version,oldVersion+1);
replace.pump(2,()=>0);assert.deepEqual(old.path,[specs[0].start]);assert.equal(old.status,'moving');
assert.equal(replace.stats.queued,0);assert.equal(replace.stats.expanded,64,'superseded old generator did not resume');
console.log('NPC navigation: fair first service, identical isolated routes, deadline/8-resume cap, cancellation and replacement passed');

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

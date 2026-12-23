'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const load=()=>import('../client/js/wallet-city-travel.mjs');
const vec=(x=0,y=0,z=0)=>({x,y,z,set(x,y,z){Object.assign(this,{x,y,z});},copy(v){this.set(v.x,v.y,v.z);}});
const xyz=v=>[v.x,v.y,v.z];
test('arrival stays dry, outside colliders and within movement bounds',async()=>{
 const {districtArrival}=await load();
 const colliders=[{x:899,z:0,r:5}];
 const p=districtArrival({x:899,z:0,inner:0,outer:18},{colliders,wet:(x,z)=>z<0,ground:()=>3});
 assert.ok(p&&p.x<=899.15&&p.z>=0&&Math.hypot(p.x-899,p.z)>=5.85);
 assert.equal(p.y,3);
 assert.equal(districtArrival({x:0,z:0,inner:0,outer:20},{wet:()=>true}),null);
 assert.equal(districtArrival({x:NaN,z:0}),null);
});
test('walking snaps both avatar and camera; active skate physics does not snap back',async()=>{
 const {moveWithinCity}=await load();
 const player={pos:vec(5,0,7),vel:vec(2,3,4)},avatar={position:vec()},camera={position:vec(5,3,14)};
 const skate={active:true,state:{pos:vec(5,0,7),vel:vec(2,3,4),grind:{},air:true}};
 assert.equal(moveWithinCity('explore',{x:18,y:0,z:20},{player,avatar,camera,skate}),true);
 assert.deepEqual(xyz(player.pos),[18,0,20]);assert.deepEqual(xyz(avatar.position),[18,0,20]);assert.deepEqual(xyz(camera.position),[18,3,27]);
 assert.deepEqual(xyz(skate.state.pos),[18,0,20]);assert.deepEqual(xyz(skate.state.vel),[0,0,0]);assert.equal(skate.state.grind,null);assert.equal(skate.active,true);
});
test('drone, orbit view and airborne jetpack retain their movement state',async()=>{
 const {moveWithinCity}=await load();const camera={position:vec(0,45,5)},orbit={target:vec(0,5,0)};
 const player={pos:vec(6,20,9),vel:vec(),onGround:false};const jet={on:true,fly:true,v:vec(1,1,1)};
 const dest={x:50,y:0,z:80};
 assert.equal(moveWithinCity('fly',dest,{camera,player}),true);assert.deepEqual(xyz(camera.position),[50,45,80]);assert.deepEqual(xyz(player.pos),[6,20,9]);
 camera.position.set(0,45,5);assert.equal(moveWithinCity('orbit',dest,{camera,orbit}),true);assert.deepEqual(xyz(camera.position),[50,43,85]);assert.deepEqual(xyz(orbit.target),[50,3,80]);
 assert.equal(moveWithinCity('explore',dest,{camera,player,jet}),true);assert.deepEqual(xyz(player.pos),[50,20,80]);assert.equal(jet.fly,true);assert.equal(jet.on,true);
 assert.equal(moveWithinCity('tour',dest,{camera,player}),false);
});
test('drone clearance keeps searching outward up to 60 m; walking search is unchanged',async()=>{
 const {districtArrival}=await load();
 // a big blocker covering the district ring out to ~40 m, open beyond
 const colliders=[{x:0,z:0,r:30,h:200}];   // taller than the ceiling, so the drone cannot hover over it
 const t={x:0,z:0,inner:8,outer:26};
 assert.equal(districtArrival(t,{colliders,ground:()=>0,clearance:.85}),null);
 const d=districtArrival(t,{colliders,ground:()=>0,clearance:12});
 assert.ok(d,'drone finds a spot outside the crowded ring');
 const dist=Math.hypot(d.x,d.z);assert.ok(dist>=42&&dist<=60.001,'within 60 m: '+dist);
 // nothing safe even at 60 m
 assert.equal(districtArrival(t,{colliders:[{x:0,z:0,r:80,h:200}],ground:()=>0,clearance:12}),null);
});
test('drone jumps use the lowest clear height above the district centre before widening; ground and ceiling limits kept',async()=>{
 const {districtArrival,moveWithinCity}=await load();
 const t={x:0,z:0,inner:0,outer:26};
 // a tall tower covering the centre: drone hovers above its top instead of moving away
 const tower=[{x:0,z:0,r:20,h:30}];
 const d=districtArrival(t,{colliders:tower,ground:()=>0,clearance:12});
 assert.ok(d&&Math.hypot(d.x,d.z)<1e-6,'stays over the centre');assert.equal(d.fly,74);   // top = 30*2.4, +2 margin
 // tower above the ceiling: must widen horizontally instead
 const huge=[{x:0,z:0,r:20,h:120}];
 const w=districtArrival(t,{colliders:huge,ground:()=>0,clearance:12,ceiling:180});
 assert.ok(w&&Math.hypot(w.x,w.z)>20,'widens when no clear height below the ceiling');assert.ok(Math.hypot(w.x,w.z)<=60);
 // node-based collider top = node.h + 2
 const n=districtArrival(t,{colliders:[{x:0,z:0,r:20,h:1,node:{h:50}}],ground:()=>0,clearance:12});assert.equal(n.fly,54);
 // open ground: lowest height is the floor above ground
 const o=districtArrival(t,{colliders:[],ground:()=>3,clearance:12});assert.equal(o.fly,4.5);
 // moveWithinCity applies fly exactly, higher or lower, and keeps fly mode
 const camera={position:vec(0,140,5)};assert.equal(moveWithinCity('fly',{x:10,y:0,z:10,fly:20},{camera}),true);assert.deepEqual(xyz(camera.position),[10,20,10]);
 camera.position.set(0,10,5);assert.equal(moveWithinCity('fly',{x:10,y:0,z:10},{camera}),true);assert.deepEqual(xyz(camera.position),[10,10,10]);
});

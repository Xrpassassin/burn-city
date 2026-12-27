import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {buildFightLayout} from './city-layout-core.mjs';
import {canonicalMartForLayout,bindVisibleMart} from './city-aion-mart-core.mjs';
import {makeWalkInShop,MAIN_STREET_WALLS,MAIN_STREET_FIXTURES} from './walk-in-shop-core.mjs';
const require=createRequire(import.meta.url),server=require('../../server/city-blockers');
const raw=readFileSync(new URL('../data.js',import.meta.url),'utf8'),eco=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)),full=buildFightLayout(eco);
const spec=canonicalMartForLayout(full,'xrpl');
function visible(){
 const a=spec.anchor,s={id:'mart',x:a.x,z:a.z,yaw:a.yaw,door:spec.door,layout:makeWalkInShop(a,a.yaw,{walls:MAIN_STREET_WALLS,furniture:MAIN_STREET_FIXTURES.mart})};
 return {scene:'xrpl',eco,shops:[s],streets:full.streets,colliders:[],taken:[{x:a.x+Math.sin(a.yaw)*4.5,z:a.z+Math.cos(a.yaw)*4.5,r:6.4}],props:[],lights:[],groundAt:()=>0,wet:()=>false};
}
test('exact current server canonical mart location does not enter fight shops or authorize a visit',()=>{
 assert.equal(full.v,1773016600);assert.ok(spec);assert.equal(spec.id,'mart');assert.equal(spec.scene,'xrpl');assert.equal(spec.visitAuthority,false);assert.equal(spec.shopAuthority,false);
 assert.equal(full.shops.length,0);assert.equal(server.layout().shops.length,0);
 assert.deepEqual(server.aionMartLocation('xrpl'),spec);assert.equal(server.aionMartLocation('sui'),null);assert.equal(server.aionMartLocation(),null);
 assert.ok(Object.isFrozen(spec)&&Object.isFrozen(spec.route)&&spec.route.every(Object.isFrozen));
 assert.deepEqual(spec.route.at(-1),spec.counter);assert.notDeepEqual(spec.approach,spec.door);
});
test('unknown scene/version/canonical road fails closed without fallback',()=>{
 assert.equal(canonicalMartForLayout(full,'sol'),null);assert.equal(canonicalMartForLayout({...full,v:1},'xrpl'),null);
 assert.equal(canonicalMartForLayout({...full,streets:[]},'xrpl'),null);
 const view=visible();assert.equal(bindVisibleMart({...view,scene:'sui'}),null);
 assert.equal(bindVisibleMart({...view,eco:{nodes:[],pools:[]}}),null);
});
test('actual mounted door and shell identity must match server registry',()=>{
 const v=visible();assert.deepEqual(bindVisibleMart(v),spec);
 v.shops[0].x+=.5;assert.equal(bindVisibleMart(v),null);v.shops[0].x-=.5;
 v.shops[0].door={x:0,z:0};assert.equal(bindVisibleMart(v),null);v.shops[0].door=spec.door;
 v.shops[0].layout.solids.push([...spec.solids.at(-1)]);assert.deepEqual(bindVisibleMart(v),spec);
 v.shops[0].layout.solids.at(-1)[0]+=.1;assert.equal(bindVisibleMart(v),null);
 assert.equal(bindVisibleMart({...visible(),shops:[]}),null);
});
test('actual route blockers, flood or shifted floor prevent a local binding',()=>{
 const v=visible();assert.equal(bindVisibleMart({...v,colliders:[{x:10,z:65.1,r:.5}]}),null);
 assert.equal(bindVisibleMart({...v,wet:(x,z)=>z>64}),null);
 assert.equal(bindVisibleMart({...v,groundAt:(x,z)=>z>64?.2:0}),null);
 assert.equal(bindVisibleMart({...v,props:[[4,58.8,.5]]}),null);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CIVILIZATIONS,PAUSED_UNIVERSE_MODES,previewCivilizations} from '../client/js/universe-catalog.mjs';
import {layoutUniverse,towerDimensions} from '../client/js/universe-layout.mjs';

test('one shared catalog has stable destination ids and only Solana and Sui enabled for the pilot',()=>{
 assert.deepEqual(CIVILIZATIONS.map(x=>x.id),['xrpl','solana','sui','ethereum','avalanche','base','bnb']);
 assert.deepEqual(CIVILIZATIONS.filter(x=>x.pilot).map(x=>x.id),['solana','sui']);
 assert.equal(new Set(CIVILIZATIONS.map(x=>x.destinationId)).size,7);
 assert.deepEqual(PAUSED_UNIVERSE_MODES,['blacktide','eternal-grind','homefront']);
});
test('distinct scales drive tower height and footprint; no cap fallback from liquidity',()=>{
 assert.ok(towerDimensions({marketCapUsd:1e9}).h>towerDimensions({marketCapUsd:1e8}).h);
 assert.ok(towerDimensions({liquidityUsd:1e6}).w>towerDimensions({liquidityUsd:1e4}).w);
 assert.equal(towerDimensions({liquidityUsd:1e7}).h,towerDimensions({liquidityUsd:1e5}).h);
});
test('rendering never creates placeholder projects or synthetic rails for unobserved pairs',()=>{
 const s={native:{id:'solana'},projects:[{id:'alpha'},{id:'beta'}],pools:[{a:'alpha',b:'beta',liquidityUsd:1,volume24hUsd:null},{a:'alpha',b:'nonexistent',liquidityUsd:5}]};
 const l=layoutUniverse(s,{x:0,z:0});
 assert.deepEqual(l.towers.map(t=>t.id),['solana','alpha','beta']);
 assert.deepEqual(l.rails.map(p=>[p.a.id,p.b.id,p.heat]),[['alpha','beta',null]]);
});

test('wave two preview assigns stable destination IDs without orbital transforms',()=>{
 assert.deepEqual(previewCivilizations().map(c=>c.id),['xrpl','solana','sui']);
 assert.deepEqual(previewCivilizations(true).map(c=>c.id),['xrpl','solana','sui','ethereum','base']);
 for(const c of previewCivilizations(true)){
  assert.equal(c.destinationId,'civilization:'+c.id);
  for(const p of ['position','orbit','orientation','rotation'])assert.equal(c[p],undefined);
 }
});

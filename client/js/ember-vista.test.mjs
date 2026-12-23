import test from 'node:test';
import assert from 'node:assert/strict';
import {emberVistaEnabled,emberVistaStrength,emberVistaCore,emberRailEnabled,EMBER_RAIL_CORE_WHITE,EMBER_RAIL_CORE_GAIN,emberArchitectureEnabled,EMBER_LANDMARK_TRIM,emberFireEnabled,emberFireStyle,emberWaterEnabled,emberBlackHoleEnabled} from './ember-vista.mjs';
test('cinematic grade is opt-in and XRPL only',()=>{
 for(const s of ['', 'embervista', 'embervista=0','embervista=true'])assert.equal(emberVistaEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberVistaEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberVistaEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
});
test('preview preserves night, full daylight, and storm identity',()=>{
 assert.equal(emberVistaStrength(0,0),0);
 assert.equal(emberVistaStrength(1,0),0);
 assert.equal(emberVistaStrength(.32,0),1);
 assert.ok(emberVistaStrength(.32,1)<.07);
 assert.equal(emberVistaStrength(NaN,0),0);
 for(let i=0;i<=100;i++){const v=emberVistaStrength(i/100,0);assert.ok(v>=0&&v<=1);}
});
test('other districts retain their existing hues rather than sharing fire cores',()=>{
 assert.ok(emberVistaCore('BURN'));assert.ok(emberVistaCore('XRPyro'));
 for(const k of ['XRP','IMM','IMG','RACC','666',undefined])assert.equal(emberVistaCore(k),false);
});

test('engineered rails stay inside the optional XRPL art direction',()=>{
 for(const s of ['', 'emberrails=1', 'embervista=1&emberrails=0','embervista=0&emberrails=1'])assert.equal(emberRailEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberRailEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberRailEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
 assert.ok(EMBER_RAIL_CORE_WHITE>=0&&EMBER_RAIL_CORE_WHITE<.55);
 assert.ok(EMBER_RAIL_CORE_GAIN>0&&EMBER_RAIL_CORE_GAIN<1);
});

test('landmark architecture is independently comparable, default off and XRPL-only',()=>{
 for(const s of ['', 'emberarchitecture=1','embervista=0&emberarchitecture=1','embervista=1&emberarchitecture=0'])assert.equal(emberArchitectureEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberArchitectureEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberArchitectureEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
 assert.ok(Object.values(EMBER_LANDMARK_TRIM).every(n=>n>0&&n<.45));
});

test('landmark fire polish is opt-in, comparable and leaves all other fire districts unchanged',()=>{
 for(const s of ['', 'emberfire=1','embervista=0&emberfire=1','embervista=1&emberfire=0'])assert.equal(emberFireEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberFireEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberFireEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
 const original={plume:1,embers:1,light:1,sheath:1};
 for(const name of ['BURN','XRPyro','XRP','IMG','FUSE',undefined])assert.deepEqual(emberFireStyle(false,name),original);
 for(const name of ['XRP','IMG','FUSE',undefined])assert.deepEqual(emberFireStyle(true,name),original);
 assert.deepEqual(emberFireStyle(true,'BURN'),emberFireStyle(true,'XRPyro'));
 assert.ok(Object.values(emberFireStyle(true,'BURN')).every(value=>value>=.3&&value<1),'soften glow, do not remove the fire');
});

test('waterfront grade is independently comparable, default off and XRPL only',()=>{
 for(const s of ['', 'emberwater=1','embervista=0&emberwater=1','embervista=1&emberwater=0'])assert.equal(emberWaterEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberWaterEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberWaterEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
});

test('black hole material polish is independently comparable, default off and XRPL only',()=>{
 for(const s of ['', 'emberblackhole=1','embervista=0&emberblackhole=1','embervista=1&emberblackhole=0'])assert.equal(emberBlackHoleEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberBlackHoleEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberBlackHoleEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
});

import {emberLandscapeEnabled,EMBER_FOLIAGE} from './ember-vista.mjs';
test('grounded landscape is independently comparable, default off and XRPL only',()=>{
 for(const s of ['', 'emberlandscape=1','embervista=0&emberlandscape=1','embervista=1&emberlandscape=0'])assert.equal(emberLandscapeEnabled(new URLSearchParams(s),null),false);
 assert.equal(emberLandscapeEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberLandscapeEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
 assert.ok(EMBER_FOLIAGE.every(c=>((c>>8)&255)>(c>>16)&&((c>>8)&255)>(c&255)));
});

import {emberStreetEnabled} from './ember-vista.mjs';
test('street surface preview is opt-in, XRPL-only and independently comparable',()=>{
 for(const q of ['', 'emberstreet=1','embervista=0&emberstreet=1','embervista=1&emberstreet=0'])assert.equal(emberStreetEnabled(new URLSearchParams(q),null),false);
 assert.equal(emberStreetEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberStreetEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
});

import {emberHubEnabled,emberHubRibVertex} from './ember-vista.mjs';
test('civic tower ribs are opt-in and contained inside the unchanged ground collider',()=>{
 for(const q of ['', 'emberhub=1','embervista=0&emberhub=1','embervista=1&emberhub=0'])assert.equal(emberHubEnabled(new URLSearchParams(q),null),false);
 assert.equal(emberHubEnabled(new URLSearchParams('embervista=1'),null),true);
 assert.equal(emberHubEnabled(new URLSearchParams('embervista=1'),{id:'solana'}),false);
 for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
  const pos=emberHubRibVertex(x,y,z,11,52.5);
  assert.ok(Math.hypot(pos[0],pos[2])<=11*1.05);
  assert.ok(pos[1]>=.5&&pos[1]<=52.5);
 }
 assert.ok(emberHubRibVertex(.5,-.5,.5,11,52.5)[0]>emberHubRibVertex(.5,.5,.5,11,52.5)[0]);
});

import {emberCrownEnabled,emberCrownEligible,emberCrownProfile} from './ember-vista.mjs';
test('metallurgical roof cores remain explicit opt-in and built-out fire landmarks only',()=>{
 for(const q of ['','embercrown=1','embervista=1','embervista=1&embercrown=0','embervista=1&emberarchitecture=0&embercrown=1'])assert.equal(emberCrownEnabled(new URLSearchParams(q),null),false);
 const q=new URLSearchParams('embervista=1&embercrown=1');
 assert.equal(emberCrownEnabled(q,null),true);assert.equal(emberCrownEnabled(q,{id:'solana'}),false);
 for(const k of ['BURN','XRPyro'])for(let tier=0;tier<=4;tier++)assert.equal(emberCrownEligible(k,tier,false,false,false),tier>=2);
 for(const k of ['IMM','XRP','IMG','BCHAMP'])assert.equal(emberCrownEligible(k,4,false,false,false),false);
 for(const [plain,pencil,minor] of [[true,false,false],[false,true,false],[false,false,true]])assert.equal(emberCrownEligible('BURN',4,plain,pencil,minor),false);
});
test('stepped spire profile stays within unchanged maximum radius and exact height',()=>{
 for(const r of [0.3,1.6,2.5])for(const h of [4,19,40]){
  const p=emberCrownProfile(r,h);
  assert.deepEqual(p[0],[0,-h/2]);assert.deepEqual(p.at(-1),[0,h/2]);
  assert.equal(Math.max(...p.map(([x])=>x)),r);
  assert.ok(p.every(([x,y],i)=>x>=0&&x<=r&&y>=-h/2&&y<=h/2&&(i===0||y>=p[i-1][1])));
  assert.ok(p.slice(2).some(([x,y],i)=>x===p[i+1][0]&&y>p[i+1][1]),'a real vertical shaft, not just a smoother cone');
 }
});

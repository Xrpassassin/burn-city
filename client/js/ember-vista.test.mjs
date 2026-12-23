import test from 'node:test';
import assert from 'node:assert/strict';
import {emberVistaEnabled,emberVistaStrength,emberVistaCore,emberRailEnabled,EMBER_RAIL_CORE_WHITE,EMBER_RAIL_CORE_GAIN,emberArchitectureEnabled,EMBER_LANDMARK_TRIM} from './ember-vista.mjs';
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

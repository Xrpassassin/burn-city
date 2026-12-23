import test from 'node:test';
import assert from 'node:assert/strict';
import {emberVistaEnabled,emberVistaStrength,emberVistaCore} from './ember-vista.mjs';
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

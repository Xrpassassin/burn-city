import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityBloomClarityEnabled,cityBloomThreshold} from './city-bloom-clarity.mjs';
test('default XRPL clarity with real URL rollback and independent labs/chains',()=>{
 const q=x=>new URLSearchParams(x);
 assert.equal(cityBloomClarityEnabled(q(''),null),true);
 assert.equal(cityBloomClarityEnabled(q('embervista=1'),null),true);
 assert.equal(cityBloomClarityEnabled(q('cityclarity=0'),null),false);
 assert.equal(cityBloomClarityEnabled(q('graphicslab=1'),null),false);
 assert.equal(cityBloomClarityEnabled(q('cityclarity=1'),{id:'solana'}),false);
});
test('smooth bounded cutoff, night and nonpublic rendering unchanged',()=>{
 assert.equal(cityBloomThreshold(0),.5);
 assert.equal(cityBloomThreshold(.08),.5);
 assert.equal(cityBloomThreshold(.32),.56);
 assert.ok(Math.abs(cityBloomThreshold(1)-.60)<1e-10);
 assert.equal(cityBloomThreshold(1,false),.5);
 assert.equal(cityBloomThreshold(NaN),.5);
 let prev=.5;
 for(let i=0;i<=1000;i++){const v=cityBloomThreshold(i/1000);assert.ok(v>=prev&&v<=.6000000001&&v-prev<.002);prev=v;}
});

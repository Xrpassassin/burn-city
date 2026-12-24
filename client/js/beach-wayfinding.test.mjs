import test from 'node:test';
import assert from 'node:assert/strict';
import {beachWayfindingEnabled,beachWayfindingMarks} from './beach-wayfinding.mjs';
test('wayfinding only enabled for explicit XRPL parking preview',()=>{
 assert.equal(beachWayfindingEnabled(new URLSearchParams(), 'xrpl',true),false);
 assert.equal(beachWayfindingEnabled(new URLSearchParams('emberwayfinding=1'),'sui',true),false);
 assert.equal(beachWayfindingEnabled(new URLSearchParams('emberwayfinding=1'),'xrpl',false),false);
 assert.equal(beachWayfindingEnabled(new URLSearchParams('emberwayfinding=1'),'xrpl',true),true);
});
test('both labels fit existing four metre dry walkway, away from crossing and shoreline end',()=>{
 const m=beachWayfindingMarks(26);
 assert.deepEqual(m.map(x=>[x.label,x.reverse]),[['WATERFRONT',false],['PARKING',true]]);
 for(const x of m){assert.ok(x.width<4&&x.z-x.depth/2>10.5&&x.z+x.depth/2<26);}
 assert.ok(m[0].z+m[0].depth/2<m[1].z-m[1].depth/2);
 assert.equal(beachWayfindingMarks(20).length,1);
});

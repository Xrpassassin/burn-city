import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STATION,railPoint,canBoard} from '../client/js/universe-transit-core.mjs';
test('rail carries a personal pod up and back to a station',()=>{
 const s=railPoint(0), mid=railPoint(.5), e=railPoint(1);
 assert.ok(mid.y>s.y+25);
 assert.deepEqual([s.x,s.z],[STATION.x,STATION.z]);
 assert.ok(Math.hypot(s.x-e.x,s.z-e.z)<1e-6);
});
test('boarding is on foot, near the station, and unavailable in a conflicting experience',()=>{
 const x={mode:'explore',player:STATION,blocked:false,riding:false};
 assert.equal(canBoard(x),true);
 for(const o of [{mode:'fly'},{blocked:true},{riding:true},{player:{x:0,z:0}}])assert.equal(canBoard({...x,...o}),false);
});

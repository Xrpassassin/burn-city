import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newYardRun,stepYard} from './roost-yard-core.mjs';
test('swimming needs strokes, while steering and strokes can reach each buoy',()=>{
 let s=newYardRun('swimming');
 for(let i=0;i<120;i++)s=stepYard(s);
 assert.equal(s.z,0);
 for(let i=0;!s.done&&i<500;i++){
   const goal=s.z<8?-1:s.z<16?1:0;
   s=stepYard(s,{action:i%28===0,left:s.x>goal+.07,right:s.x<goal-.07},.04);
 }
 assert.equal(s.done,true);assert.equal(s.cleared,3);
});
test('floor running cannot clear airborne hoops, flaps generate altitude',()=>{
 let s=newYardRun('flying');
 for(let i=0;!s.done&&i<500;i++)s=stepYard(s,{},.04);
 assert.equal(s.done,true);assert.equal(s.cleared,0);
 s=stepYard(newYardRun('flying'),{action:true},.04);
 assert(s.y>0&&s.vy>0);
});
test('climb climbs only on action, claims each band once and ends at the platform',()=>{
 let s=newYardRun('climbing');
 for(let i=0;i<15;i++)s=stepYard(s,{up:true});
 assert.equal(s.y,0);
 for(let i=0;i<15;i++)s=stepYard(s,{action:true});
 assert.equal(s.done,true);assert.equal(s.cleared,3);assert.equal(s.y,9);
 assert.equal(stepYard(s,{action:true}),s);
});
test('timed flaps can clear every ring without maximum altitude, and analog input scales motion',()=>{
 let s=newYardRun('flying'),last=-10;
 for(let i=0;i<800&&!s.done;i++){
   const t=i/60, action=s.y<2.8&&t-last>.23&&(s.y<1.8||s.vy<=0);
   if(action)last=t;
   s=stepYard(s,{action});
 }
 assert.equal(s.done,true);assert.equal(s.cleared,3);
 const n=newYardRun('swimming');
 const fine=stepYard(n,{steer:.25,throttle:.5},.04),full=stepYard(n,{steer:1,throttle:1},.04);
 assert.equal(fine.x/full.x,.25);
 assert.equal(fine.z/full.z,.5);
});

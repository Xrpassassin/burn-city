import {test} from 'node:test';
import assert from 'node:assert/strict';
import {socialResidentSlots,sharedSocialReceipt,sharedSocialPair,sharedSocialActivity,sharedResidentRequired,sharedResidentChatAvailable,pickNear} from './citizens-core.mjs';
import {npcProfile} from './npc-life-core.mjs';
const ids=['resident-19','resident-123'];
const calm=[
 ['resident-19',7,0,60,0,0,2,'normal','rest','idle'],
 ['resident-123',15,0,60,0,0,3,'normal','rest','idle']
];
const hold=[
 ['resident-19',10,0,60,Math.PI/2,0,4,'normal','social','meeting'],
 ['resident-123',11.6,0,60,-Math.PI/2,0,5,'normal','social','meeting']
];
test('reserve exactly two existing crowd slots with canonical models, including low tier',()=>{
 for(const count of [39,40,42,100,123,124,140,320]){
  const slots=socialResidentSlots(count,10);
  assert.equal(slots.length,2);
  assert.deepEqual(slots.map(s=>s[1]),ids);
  assert.equal(slots[0][0],19);
  assert.ok(slots[1][0]<count&&slots[1][0]!==19);
  assert.equal(slots[1][0]%10,123%10,'same model modulo as the full crowd');
  if(count>123)assert.equal(slots[1][0],123);
  const locals=Array.from({length:count},(_,i)=>'resident-'+i),next=locals.slice();
  for(const [slot,id] of slots)next[slot]=id;
  assert.equal(next.length,count);assert.equal(new Set(next).size,count);
 }
 assert.deepEqual(socialResidentSlots(19,10),[]);
 assert.deepEqual(socialResidentSlots(40,0),[]);
});
test('paired authority never falls back offline, flag-off restores ordinary cosmetic NPCs',()=>{
 assert.equal(sharedSocialReceipt(undefined,true,true,true),true);
 assert.equal(sharedSocialReceipt(true,undefined,false,false),true);
 assert.equal(sharedSocialReceipt(true,true,true,false),true);
 assert.equal(sharedSocialReceipt(true,false,true,true),false);
 assert.equal(sharedResidentRequired(ids[0],null,true,true),true);
 assert.equal(sharedResidentRequired(ids[0],null,true,false),false);
 assert.equal(sharedResidentChatAvailable(ids[0],{},calm,true,true),false);
 // A reserved low-quality slot is not available under its displaced cosmetic ID either.
 assert.equal(sharedResidentChatAvailable('resident-33',{sharedSocialId:ids[1]},calm,true,true),false);
 assert.equal(sharedResidentChatAvailable('resident-33',{sharedSocialId:ids[1]},null,true,false),true);
 assert.equal(sharedResidentChatAvailable('calloway',{authorityBound:true,hidden:false},[['calloway',-9,0,54,0,0,1,'normal']],true,true),true);
});
test('only the exact bounded valid pair may be rendered; no orphan meeting',()=>{
 assert.deepEqual(sharedSocialPair(calm),calm);assert.deepEqual(sharedSocialPair(hold),hold);
 assert.equal(sharedSocialPair([hold[0]]),null);
 assert.equal(sharedSocialPair([...hold,hold[0]]),null);
 assert.equal(sharedSocialPair([[...hold[0].slice(0,8),'work','meeting'],hold[1]]),null);
 assert.equal(sharedSocialPair([[...hold[0].slice(0,5),1,...hold[0].slice(6)],hold[1]]),null);
 assert.equal(sharedSocialPair([hold[0],[...hold[1].slice(0,1),10.1,...hold[1].slice(2)]]),null);
 assert.equal(sharedSocialPair([hold[0],[...hold[1].slice(0,9),'fake']]),null);
 assert.equal(sharedSocialPair([null,hold[1]]),null);
 assert.equal(sharedSocialActivity(hold[0],ids[0]),'Meeting Rowan');
 assert.equal(sharedSocialActivity(hold[1],ids[1]),'Meeting Morgan');
 assert.equal(npcProfile(ids[0]).name,'Morgan Gray');assert.equal(npcProfile(ids[1]).name,'Rowan Gray');
 assert.equal(sharedSocialActivity([...hold[0].slice(0,8),'work','walking'],ids[0]),'Groundskeeper shift');
 assert.deepEqual(pickNear([{x:1,z:0},{x:5,z:0,sharedSocial:true}],0,0,1,10),[1]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {BEACH_VISITORS} from '../client/js/beach-visitor-life.mjs';
import {canonicalNpcProfile,createNpcWorld} from './npc-world.mjs';
import {buildPrompt,memoryReply,createNpcChat} from './npc-chat.mjs';
const A='rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY',B='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const now=Date.UTC(2026,11,23,18);
test('beach identities are canonical, existing quorum/private memory policy unchanged',()=>{
 const world=createNpcWorld({clock:()=>now});
 try{
 for(const v of BEACH_VISITORS){
   const p=canonicalNpcProfile(v.id);assert.equal(p.name,v.name);assert.equal(p.personality,v.personality);assert.equal(p.role,'traveler');
   const e={npc:v.id,kind:'visit',place:'beach:'+v.id+':0'};
   assert.equal(world.report(A,e).status,'pending');assert.equal(world.report(A,e).status,'pending');assert.equal(world.report(B,e).status,'confirmed');
   const g={npc:v.id,kind:'greeting',place:e.place};assert.equal(world.report(A,g).status,'personal');
 }
 assert.equal(world.snapshot().npcs.length,3);assert.equal(world.personal(A).length,3);assert.deepEqual(world.personal(B),[]);
 assert.equal(canonicalNpcProfile('beach-not-real'),null);
 assert.ok(!JSON.stringify(world.snapshot()).includes(A));
 }finally{world.close();}
});
test('beach answers are contextual without a provider; truthful routine and no new paid requests',async()=>{
 const world=createNpcWorld({clock:()=>now});
 try{
 const p=canonicalNpcProfile('beach-lyra');
 assert.match(p.hobby,/photograph/i);
 assert.match(buildPrompt({profile:p,now}),/Visiting the public beach/);
 assert.match(memoryReply({profile:p,text:'Where is the beach path?',now}),/public beach path connects the parking area to the waterfront/);
 const chat=createNpcChat({world,clock:()=>now,env:{NPC_CHAT_PROVIDER:'off'},fetcher:async()=>assert.fail('no provider')});
 const response=await chat.chat({npcId:p.id,text:'Where is the beach path?',guest:'guest-beach123',ip:'127.0.0.1'});
 assert.equal(response.status,200);assert.equal(response.body.ai,false);assert.match(response.body.reply,/public beach path/);assert.equal(response.body.npc.id,p.id);
 }finally{world.close();}
});

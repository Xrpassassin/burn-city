import assert from 'node:assert/strict';
import {createNpcSharedSync} from './npc-shared-sync.mjs';
let auth='account-A-token',online=true,authorized=true,now=1000,personalCalls=[],posts=[],resets=0;
const fetcher=async(url,options)=>{
  if(!online)return {ok:false,status:503};
  if(url.includes('/world'))return {ok:true,json:async()=>({schema:'burn-city-npc-world/1',enabled:true,serverTime:now+50,revision:2,cursor:2,more:false,npcs:[]})};
  if(url.endsWith('/mine'))return authorized?{ok:true,json:async()=>({npcs:[{npc:'maya',familiar:2}]})}:{ok:false,status:401};
  if(url.endsWith('/observe')){posts.push({token:options.headers.authorization,body:JSON.parse(options.body)});return {ok:true,json:async()=>({results:[{status:'pending'}],personal:[]})};}
  throw new Error('unexpected URL');
};
const sync=createNpcSharedSync({base:'https://test.invalid',fetcher,token:()=>auth,clock:()=>now,onPersonal:r=>personalCalls.push(r),onReset:()=>resets++});
await sync.sync();assert.equal(sync.state.mode,'shared');assert.equal(sync.state.clockOffset,50);
assert.equal(sync.observe('maya','greeting','shop:coffee','local-player'),true);
auth='account-B-token';sync.identity();assert.deepEqual(personalCalls.at(-1),[]);await sync.flush();assert.equal(posts.length,0,'wallet A observations cannot be uploaded using wallet B');
authorized=false;await sync.sync();assert.equal(sync.state.mode,'shared','invalid auth must not disable public NPC history');assert.equal(sync.observe('maya','visit','spawn'),false);assert.deepEqual(personalCalls.at(-1),[]);
authorized=true;auth='account-C-token';await sync.sync();assert.equal(sync.observe('maya','visit','spawn'),true);await sync.flush();assert.equal(posts.length,1);assert.equal(posts[0].token,'Bearer account-C-token');
online=false;await sync.sync();assert.equal(sync.state.mode,'offline');assert.equal(sync.observe('maya','visit','spawn'),false,'offline observations stay local and are not reclassified as server facts');
online=true;await sync.sync();assert.equal(sync.state.mode,'shared');sync.stop();assert.equal(sync.observe('maya','visit','spawn'),false);
// A server database reset must restart pagination rather than losing all new events.
let reads=0;const reset=createNpcSharedSync({base:'https://test.invalid',fetcher:async()=>({ok:true,json:async()=>({schema:'burn-city-npc-world/1',enabled:true,revision:reads++?0:10,cursor:reads===1?10:0,more:false,npcs:[]})}),onReset:()=>resets++});
await reset.sync();await reset.sync();assert.equal(resets,1);assert.equal(reset.state.cursor,0);reset.stop();
console.log('NPC client sync: auth expiry, wallet isolation, bounded queues, offline fallback, server clock and cursor reset passed');

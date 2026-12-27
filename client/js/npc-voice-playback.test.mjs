import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadNpcVoiceBytes,createNpcVoicePlayback} from './npc-voice-playback.mjs';
const clip={path:'/assets/npc-voices/'+'a'.repeat(64)+'.mp3',bytes:3};
const response=(body,options={})=>new Response(body,{status:200,headers:{'content-type':'audio/mpeg'},...options});
test('bounded local fetch, no credentials, no redirects, exactly declared bytes',async()=>{
 const bytes=await loadNpcVoiceBytes(clip,{fetcher:async(path,opts)=>{
  assert.equal(path,clip.path);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.ok(opts.signal);
  return response(new Uint8Array([1,2,3]));
 }});assert.deepEqual(bytes,new Uint8Array([1,2,3]));
});
test('refuses invalid path, MIME, size, partial status, oversized and incomplete stream',async()=>{
 for(const invalid of ['https://example.invalid/a.mp3','/assets/npc-voices/../a.mp3'])await assert.rejects(loadNpcVoiceBytes({...clip,path:invalid},{fetcher:()=>{assert.fail('no fetch');}}));
 for(const r of [response('abc',{headers:{'content-type':'text/html'}}),response('abc',{headers:{'content-type':'audio/mpeg','content-length':'4'}}),response('abcd'),response('ab'),response('abc',{status:206})])await assert.rejects(loadNpcVoiceBytes(clip,{fetcher:async()=>r}));
});
test('aborted request never returns bytes',async()=>{
 const ctl=new AbortController();ctl.abort();await assert.rejects(loadNpcVoiceBytes(clip,{signal:ctl.signal,fetcher:async(_,{signal})=>{assert.equal(signal.aborted,true);return response('abc');}}));
});

test('empty or rejected production pack exits before touching environment',async()=>{
 const args={city:()=>assert.fail('city evaluated'),visible:()=>assert.fail('visibility evaluated'),fetcher:()=>assert.fail('network evaluated')};
 assert.equal(await createNpcVoicePlayback({...args,rows:[]}),null);
 assert.equal(await createNpcVoicePlayback({...args,rows:[{}]}),null);
});

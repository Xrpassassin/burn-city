import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {BEACH_VISITORS} from './beach-visitor-life.mjs';
import {NPC_VOICE_PROFILES,NPC_VOICE_BUDGET,voiceClipKey,validateVoiceManifest,selectVoiceClip,matchesVoiceBytes,makeVoiceSession} from './npc-voice-catalog.mjs';
const crypto=webcrypto;
// Non-audio bytes exercise manifest admission/checksum and adapter lifecycle.
// They are NOT fixtures claiming to be ElevenLabs media or decodable speech.
const bytes=new Uint8Array([1,2,3]);
const bind=i=>({provider:'elevenlabs',modelId:'review-model',providerVoiceId:'test-voice-'+i,settingsRevision:'render-1',language:'en',format:'mp3'});
async function row(p=NPC_VOICE_PROFILES[0],i=0,binding=bind(p.id)){
 const line=p.lines[i],key=await voiceClipKey(p.id,line.cue,binding,crypto);
 return {npcId:p.id,...line,binding,...key,contentHash:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,seconds:1,reviewed:true};
}
const validate=rows=>validateVoiceManifest(rows,crypto);
const request=r=>({npcId:r.npcId,cue:r.cue,text:r.text});
test('exact existing profiles, model rigs and authored lines',()=>{
 for(const p of NPC_VOICE_PROFILES){
  const source=p.id.startsWith('beach-')?BEACH_VISITORS.find(v=>v.id===p.id):JSON.parse(readFileSync(new URL(`../data/citizens/${p.id}.json`,import.meta.url),'utf8'));
  assert.equal(p.modelId,source.modelId);assert.deepEqual(p.lines.map(l=>l.text),source.dialogue);
 }
 assert.equal(new Set(NPC_VOICE_PROFILES.map(p=>p.voice)).size,3);
});
test('stable cache key binds exact text, profile, voice, model, language and settings',async()=>{
 const p=NPC_VOICE_PROFILES[0],b=bind('a'),cue=p.lines[0].cue,a=await voiceClipKey(p.id,cue,b,crypto);
 assert.deepEqual(a,await voiceClipKey(p.id,cue,{...b},crypto));
 assert.equal(a.textHash,createHash('sha256').update(p.lines[0].text).digest('hex'));
 for(const change of [{modelId:'other'},{providerVoiceId:'other'},{settingsRevision:'render-2'}])assert.notEqual(a.key,(await voiceClipKey(p.id,cue,{...b,...change},crypto)).key);
 assert.notEqual(a.key,(await voiceClipKey(p.id,p.lines[1].cue,b,crypto)).key);
 for(const change of [{language:'es'},{provider:'other'},{format:'wav'},{providerVoiceId:'https://bad.invalid'},{providerVoiceId:undefined},{modelId:null},{userText:'private'}])assert.equal(await voiceClipKey(p.id,cue,{...b,...change},crypto),null);
 assert.equal(await voiceClipKey('unknown',cue,b,crypto),null);
});
test('bounded manifest and strict exact source match',async()=>{
 const rows=await Promise.all(NPC_VOICE_PROFILES.flatMap(p=>p.lines.map((_,i)=>row(p,i))));
 const manifest=await validate(rows);assert.equal(manifest.count,8);assert.equal(manifest.bytes,24);
 assert.equal((await validate([])).count,0);
 for(const bad of [{text:'my private chat'},{reviewed:false},{path:'https://bad.invalid'},{path:'/assets/npc-voices/../other.mp3'},{contentHash:'bad'},{key:'a'.repeat(64)},{textHash:'a'.repeat(64)},{bytes:NPC_VOICE_BUDGET.clipBytes+1},{bytes:-1},{seconds:9},{seconds:NaN},{playerId:'private'},{binding:{...rows[0].binding,text:'private'}}])assert.equal(await validate([{...rows[0],...bad}]),null);
 assert.equal(await validate([...rows,rows[0]]),null);assert.equal(await validate([rows[0],rows[0]]),null);
 assert.equal(await validate([rows[0],await row(NPC_VOICE_PROFILES[1],0,rows[0].binding)]),null,'shared provider voice rejected');
 assert.equal(await validate([rows[0],await row(NPC_VOICE_PROFILES[0],1,bind('different'))]),null,'inconsistent voice rejected');
});
test('exact line/mute/identity failure preserves subtitle-only route',async()=>{
 const r=await row(),m=await validate([r]),q={...request(r),soundOn:true,visible:true};
 assert.equal(selectVoiceClip(m,q).key,r.key);
 for(const delta of [{soundOn:false},{visible:false},{npcId:'dex'},{cue:'unknown'},{text:r.text+' '},{text:'wallet or player text'}])assert.equal(selectVoiceClip(m,{...q,...delta}),null);
 assert.equal(selectVoiceClip(await validate([]),q),null);assert.equal(selectVoiceClip(null,q),null);assert.equal(selectVoiceClip({find:()=>r},q),null);
 assert.equal(await matchesVoiceBytes(m.find(r.npcId,r.cue),bytes,crypto),true);
 assert.equal(await matchesVoiceBytes(m.find(r.npcId,r.cue),new Uint8Array([3,2,1]),crypto),false);
});
test('no load on mute, miss or unreviewed conversation; stop on mute/close',async()=>{
 const r=await row(),m=await validate([r]);let on=false,show=true,loads=0,starts=0,stops=0;
 const session=makeVoiceSession({manifest:m,load:async()=>{loads++;return bytes;},start:()=>{starts++;return()=>stops++;},soundOn:()=>on,visible:()=>show,crypto});
 assert.equal(await session.speak(request(r)),false);assert.equal(loads,0);on=true;
 assert.equal(await session.speak({...request(r),text:'private input'}),false);assert.equal(loads,0);
 assert.equal(await session.speak(request(r)),true);assert.equal(starts,1);on=false;session.sync();assert.equal(stops,1);session.sync();assert.equal(stops,1);
 on=true;assert.equal(await session.speak(request(r)),true);show=false;session.sync();assert.equal(stops,2);session.cancel();assert.equal(stops,2);
});
test('pending request aborts, late bytes and corrupt data never play; rejection is silent',async()=>{
 const r=await row(),m=await validate([r]);let resolve,signal,starts=0;
 const session=makeVoiceSession({manifest:m,load:(_,{signal:s})=>{signal=s;return new Promise(r=>resolve=r);},start:()=>{starts++;return()=>{};},soundOn:()=>true,visible:()=>true,crypto});
 const a=session.speak(request(r));session.cancel();assert.equal(signal.aborted,true);resolve(bytes);assert.equal(await a,false);assert.equal(starts,0);
 const b=session.speak(request(r));resolve(new Uint8Array([9,9,9]));assert.equal(await b,false);assert.equal(starts,0);
 for(const [load,start] of [[async()=>{throw Error('offline');},()=>{}],[async()=>bytes,()=>{throw Error('decode');}]]){
  const f=makeVoiceSession({manifest:m,load,start,soundOn:()=>true,visible:()=>true,crypto});assert.equal(await f.speak(request(r)),false);
 }
});

test('decoded late result cannot start after mute or replacement',async()=>{
 const r=await row(),m=await validate([r]);let on=true,finish,preparing,starts=0;
 const entered=new Promise(r=>preparing=r);
 const session=makeVoiceSession({manifest:m,load:async()=>bytes,prepare:()=>{preparing();return new Promise(r=>finish=r);},start:()=>{starts++;return()=>{};},soundOn:()=>on,visible:()=>true,crypto});
 const a=session.speak(request(r));await entered;on=false;session.sync();finish({decoded:true});assert.equal(await a,false);assert.equal(starts,0);
});

test('new request supersedes unresolved old decode, not just previous audio',async()=>{
 const a=await row(),b=await row(NPC_VOICE_PROFILES[0],1),m=await validate([a,b]);let finish,entered;
 const prepared=new Promise(r=>entered=r),heard=[];
 const session=makeVoiceSession({manifest:m,load:async()=>bytes,prepare:clip=>clip.cue===a.cue?(entered(),new Promise(r=>finish=r)):bytes,start:clip=>{heard.push(clip.cue);return()=>{};},soundOn:()=>true,visible:()=>true,crypto});
 const pending=session.speak(request(a));await prepared;assert.equal(await session.speak(request(b)),true);finish(bytes);assert.equal(await pending,false);assert.deepEqual(heard,[b.cue]);
});

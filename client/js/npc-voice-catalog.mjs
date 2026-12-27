// Exact licensed offline voice catalog. No provider request, player text, or
// persistent application cache. Each line is exact existing authored dialogue.
const profile=(id,modelId,voice,acting,dialogue)=>Object.freeze({id,modelId,voice,acting,lines:Object.freeze(dialogue.map(([cue,text])=>Object.freeze({cue,text})))});
export const NPC_VOICE_PROFILES=Object.freeze([
 profile('calloway','exec-navy','calloway-01','Fictional middle-aged adult; composed, brisk, professional, measured pauses.',[
  ['meeting',"Can't stop, I'm late for a meeting."],['busy','Busy day in the city.'],['evening','Good evening.']]),
 profile('dex','trekker','dex-01','Fictional young adult; easygoing, curious, energetic outdoors tone; conversational pace.',[
  ['walk',"I've walked every street in this city twice."],['hike','Nice day for a hike.'],['wind-farm',"The wind farm's quite a sight from up close."]]),
 profile('beach-mira','casual-w','beach-mira-01','Fictional adult; warm, observant, relaxed waterfront visitor; gentle conversational delivery.',[
  ['pier','Have you tried the fishing pier nearby?'],['boats','I come down here to watch the boats.']])
]);
const validated=new WeakSet();
const PROFILES=new Map(NPC_VOICE_PROFILES.map(p=>[p.id,p]));
const MAX_CLIP=96*1024,MAX_COUNT=8,MAX_TOTAL=MAX_CLIP*MAX_COUNT;
export const NPC_VOICE_BUDGET=Object.freeze({clips:MAX_COUNT,clipBytes:MAX_CLIP,totalBytes:MAX_TOTAL,maxSeconds:8});
const TOKEN=/^[A-Za-z0-9_-]{1,100}$/;
const SHA=/^[a-f0-9]{64}$/;
const encoder=new TextEncoder();
async function digest(text,crypto=globalThis.crypto){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',typeof text==='string'?encoder.encode(text):text));
 return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}
const fixedLine=(npcId,cue)=>{const p=PROFILES.get(npcId),line=p?.lines.find(l=>l.cue===cue);return line?{p,line}:null;};
// Only offline-reviewed profile/cue pairs. The selected provider voice and
// rendering settings must be pinned; these values are IDs, never credentials.
const exactKeys=(obj,keys)=>obj&&typeof obj==='object'&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const tokenId=v=>typeof v==='string'&&TOKEN.test(v);
const KOKORO_MODEL='kokoro-82m-v1-onnx';
const KOKORO_REVISION='q8-1939ad2a8e416c0acfeecc08a694d14ef25f2231-mp3-norm19';
const KOKORO_VOICES=new Map([['calloway','am_michael'],['dex','am_puck'],['beach-mira','af_heart']]);
function validBinding(b,npcId){
 if(!exactKeys(b,['provider','modelId','providerVoiceId','settingsRevision','language','format'])||!tokenId(b.modelId)||!tokenId(b.providerVoiceId)||!tokenId(b.settingsRevision)||b.language!=='en'||b.format!=='mp3')return false;
 return b.provider==='elevenlabs'||(b.provider==='kokoro'&&b.modelId===KOKORO_MODEL&&b.settingsRevision===KOKORO_REVISION&&KOKORO_VOICES.get(npcId)===b.providerVoiceId);
}
export async function voiceClipKey(npcId,cue,binding,crypto=globalThis.crypto){
 const match=fixedLine(npcId,cue);if(!match||!validBinding(binding,npcId))return null;
 const {p,line}=match,textHash=await digest(line.text,crypto);
 const key=await digest(JSON.stringify(['npc-voice-v1',npcId,p.voice,binding.provider,binding.providerVoiceId,binding.modelId,binding.language,binding.format,binding.settingsRevision,textHash]),crypto);
 return Object.freeze({key,textHash,path:`/assets/npc-voices/${key}.mp3`});
}
// Require a complete reviewed manifest, one binding for each covered character,
// and distinct provider voices. Reject rather than partially accepting bad rows.
export async function validateVoiceManifest(rows,crypto=globalThis.crypto){
 if(!Array.isArray(rows)||rows.length>MAX_COUNT)return null;
 const clips=new Map(),bindings=new Map(),voiceOwners=new Map();let total=0;
 try{
  for(const row of rows){
   const match=fixedLine(row?.npcId,row?.cue);if(!match||!exactKeys(row,['npcId','cue','text','binding','key','textHash','path','contentHash','bytes','seconds','reviewed'])||!validBinding(row.binding,row.npcId)||row.text!==match.line.text||row.reviewed!==true||typeof row.contentHash!=='string'||!SHA.test(row.contentHash)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>MAX_CLIP||!Number.isFinite(row.seconds)||row.seconds<=0||row.seconds>NPC_VOICE_BUDGET.maxSeconds)return null;
   const computed=await voiceClipKey(row.npcId,row.cue,row.binding,crypto);
   if(!computed||row.key!==computed.key||row.path!==computed.path||row.textHash!==computed.textHash)return null;
   const binding=JSON.stringify([row.binding.provider,row.binding.providerVoiceId,row.binding.modelId,row.binding.language,row.binding.format,row.binding.settingsRevision]);
   const voice=`${row.binding.provider}:${row.binding.providerVoiceId}`,old=bindings.get(row.npcId),owner=voiceOwners.get(voice),id=`${row.npcId}:${row.cue}`;
   if((old&&old!==binding)||(owner&&owner!==row.npcId)||clips.has(id))return null;
   total+=row.bytes;if(total>MAX_TOTAL)return null;
   bindings.set(row.npcId,binding);voiceOwners.set(voice,row.npcId);
   clips.set(id,Object.freeze({npcId:row.npcId,cue:row.cue,text:match.line.text,key:computed.key,path:computed.path,contentHash:row.contentHash,bytes:row.bytes,seconds:row.seconds}));
  }
 }catch{return null;}
 // No mutable manifest map exposed to callers.
 const manifest=Object.freeze({count:clips.size,bytes:total,find(npcId,cue){return clips.get(`${npcId}:${cue}`)||null;}});
 validated.add(manifest);return manifest;
}
// A speech request is admissible only for an exact, public authored line.
// Arbitrary NPC AI replies or private conversation text are never voice-cache
// candidates, even if they mention the same character or use a valid cue.
export function selectVoiceClip(manifest,{npcId,cue,text,soundOn=false,visible=false}={}){
 const match=fixedLine(npcId,cue);
 if(soundOn!==true||visible!==true||!match||text!==match.line.text||!validated.has(manifest))return null;
 const clip=manifest?.find(npcId,cue);
 return clip?.text===text?clip:null;
}
// Actual bytes are checked before decode. The city adapter is same-origin,
// nonredirecting and byte-bounded; its application session cache is not persistent.
export async function matchesVoiceBytes(clip,bytes,crypto=globalThis.crypto){
 if(!clip||!(bytes instanceof Uint8Array)||bytes.byteLength!==clip.bytes||bytes.byteLength>MAX_CLIP)return false;
 try{return await digest(bytes,crypto)===clip.contentHash;}catch{return false;}
}
// Session gate: one voice at a time, latest request wins, stop on mute/close.
// Existing dialogue/subtitle rendering is always independent of audio. The
// supplied adapter prepares/decodes verified bytes asynchronously, then starts
// synchronously and returns a stop handle (or throws).
// The city adapter uses this gate to play only the reviewed static clips.
export function makeVoiceSession({manifest,load,prepare=(_clip,bytes)=>bytes,start,soundOn,visible,crypto=globalThis.crypto}){
 let token=0,stop=null,pending=null;
 function cancel(){token++;pending?.abort();pending=null;const end=stop;stop=null;try{end?.();}catch{}}
 const permitted=()=>{try{return soundOn()===true&&visible()===true;}catch{return false;}};
 async function speak(request){
  cancel();if(!permitted())return false;
  const clip=selectVoiceClip(manifest,{...request,soundOn:true,visible:true});if(!clip)return false;
  const epoch=token,controller=new AbortController();pending=controller;
  try{
   const bytes=await load(clip,{signal:controller.signal});
   if(epoch!==token||!permitted()||!await matchesVoiceBytes(clip,bytes,crypto)||epoch!==token||!permitted())return false;
   const prepared=await prepare(clip,bytes,{signal:controller.signal});
   if(epoch!==token||!permitted())return false;
   const handle=start(clip,prepared);if(typeof handle!=='function')return false;
   if(epoch!==token||!permitted()){try{handle();}catch{}return false;}
   stop=handle;return true;
  }catch{return false;}finally{if(pending===controller)pending=null;}
 }
 function sync(){if(!permitted())cancel();}
 return Object.freeze({speak,cancel,sync});
}

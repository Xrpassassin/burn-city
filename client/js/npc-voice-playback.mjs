// Actual city dialogue adapter. Disabled/empty pack is a no-op. Only the
// existing exact reviewed subtitle may select a local clip. Never send text,
// player identity, wallet, memory or chat history to any voice service.
import {NPC_VOICE_PROFILES,NPC_VOICE_BUDGET,validateVoiceManifest,makeVoiceSession} from './npc-voice-catalog.mjs';
const MAX=NPC_VOICE_BUDGET.clipBytes;
const timeout=6000;
// Read only the declared bounded clip, reject redirects, wrong MIME, partial
// body, oversized response, missing stream or offline. Hash before decode.
export async function loadNpcVoiceBytes(clip,{signal,fetcher=globalThis.fetch}={}){
 if(!clip||!/^\/assets\/npc-voices\/[a-f0-9]{64}\.mp3$/.test(clip.path)||!Number.isInteger(clip.bytes)||clip.bytes<=0||clip.bytes>MAX)throw Error('invalid voice asset');
 const ctl=new AbortController(),abort=()=>ctl.abort();
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,timeout);let reader;
 try{
  const r=await fetcher(clip.path,{signal:ctl.signal,credentials:'omit',redirect:'error',cache:'force-cache'});
  const length=r.headers.get('content-length');
  if(!r.ok||r.status!==200||r.redirected||!/^audio\/mpeg(?:\s*;|$)/i.test(r.headers.get('content-type')||'')||(length!==null&&(!/^\d+$/.test(length)||Number(length)!==clip.bytes))||!r.body)throw Error('voice response rejected');
  reader=r.body.getReader();const bytes=new Uint8Array(clip.bytes);let at=0;
  while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||at+value.byteLength>bytes.length)throw Error('voice exceeds declared length');bytes.set(value,at);at+=value.byteLength;}
  if(at!==bytes.length||ctl.signal.aborted)throw Error('voice incomplete');return bytes;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);try{await reader?.cancel();}catch{}}
}
const exactCue=(id,text)=>NPC_VOICE_PROFILES.find(p=>p.id===id)?.lines.find(line=>line.text===text)?.cue||null;
// Context is the city's actual user-unlocked AudioContext/master, never a
// separate sound output. A new cue interrupts the previous line. The small
// session cache stores verified bytes only, bounded by the reviewed pack.
export async function createNpcVoicePlayback({rows,city,visible,fetcher=globalThis.fetch,doc=globalThis.document,win=globalThis.window}){
 const manifest=await validateVoiceManifest(rows);if(!manifest?.count)return null;
 let audioContext=null,requestVisible=null,observer=null,watch=null,turn=0;
 const cache=new Map();let cacheBytes=0;
 const audio=()=>city()?.audio?.();
 const allowed=()=>{const a=audio();return city()?.soundOn?.()===true&&a?.on===true&&a?.AC?.state==='running'&&!!a.master;};
 const isVisible=()=>!doc.hidden&&doc.hasFocus()&&visible()===true&&requestVisible?.()===true&& !doc.querySelector('#bcGameMenu.on,#bcGameMenu.vis');
 const clearWatch=()=>{if(watch!==null)clearInterval(watch);watch=null;};
 const session=makeVoiceSession({manifest,soundOn:allowed,visible:isVisible,
  load:(clip,{signal})=>cache.get(clip.key)||loadNpcVoiceBytes(clip,{signal,fetcher}),
  prepare:async(clip,bytes)=>{
   const a=audio();if(!allowed())throw Error('city audio unavailable');
   const buffer=await a.AC.decodeAudioData(bytes.slice().buffer);
   if(!Number.isFinite(buffer.duration)||buffer.duration<=0||buffer.duration>NPC_VOICE_BUDGET.maxSeconds||Math.abs(buffer.duration-clip.seconds)>.15||buffer.numberOfChannels>2)throw Error('voice decode outside review');
   if(!cache.has(clip.key)&&cacheBytes+bytes.byteLength<=manifest.bytes){cache.set(clip.key,bytes);cacheBytes+=bytes.byteLength;}
   return {context:a.AC,master:a.master,buffer};
  },
  start:(_clip,decoded)=>{
   const a=audio();if(!allowed()||a.AC!==decoded.context||a.master!==decoded.master)throw Error('city audio changed');
   const node=a.AC.createBufferSource(),gain=a.AC.createGain();node.buffer=decoded.buffer;gain.gain.value=.8;node.connect(gain).connect(a.master);
   const generation=turn;
   const clean=()=>{try{node.disconnect();gain.disconnect();}catch{}if(generation===turn)clearWatch();};node.onended=clean;
   try{node.start();}catch(error){clean();throw error;}
   return()=>{try{node.stop();}catch{}clean();};
  }
 });
 function cancel(){turn++;requestVisible=null;clearWatch();session.cancel();}
 const sync=()=>{if(!allowed()||!isVisible())cancel();};
 function attachContext(){const next=audio()?.AC;if(next===audioContext)return;audioContext?.removeEventListener('statechange',sync);audioContext=next;audioContext?.addEventListener('statechange',sync);}
 // City mute toggle updates this element only after the real context resumes.
 // Observer sees synchronous mute state, cancelling before the fade can replay.
 const sound=doc.getElementById('audio');
 if(sound){observer=new win.MutationObserver(sync);observer.observe(sound,{attributes:true,attributeFilter:['aria-pressed','data-sound-status']});}
 doc.addEventListener('visibilitychange',sync);win.addEventListener('blur',cancel);win.addEventListener('pagehide',cancel);
 return Object.freeze({
  async speak(npcId,text,stillVisible){cancel();const cue=exactCue(npcId,text);if(!cue||typeof stillVisible!=='function')return false;
   requestVisible=stillVisible;attachContext();const generation=turn;
   if(!allowed()||!isVisible()){cancel();return false;}
   // Only a pending/playing approved line has a bounded checker; no idle loop.
   watch=setInterval(sync,100);
   const ok=await session.speak({npcId,cue,text});if(!ok&&generation===turn)cancel();return ok;},
  cancel,sync,
  dispose(){cancel();observer?.disconnect();audioContext?.removeEventListener('statechange',sync);doc.removeEventListener('visibilitychange',sync);win.removeEventListener('blur',cancel);win.removeEventListener('pagehide',cancel);cache.clear();cacheBytes=0;}
 });
}

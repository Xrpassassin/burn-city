// Original, reviewed ambient cues. Enabled by the player's own gesture,
// never a remote music provider call. A separate opt-in level feeds the
// actual city AudioContext/master, yielding to radio and other game modes.
import {mausoleumProfile} from './civic-mausoleum.mjs';

const BASE='/assets/ambient-music/';
const track=(id,title,sha)=>Object.freeze({id,title,path:BASE+id+'.mp3',sha,bytes:720710,seconds:60.029388});
export const AMBIENT_TRACKS=Object.freeze({
 'city-dusk':track('city-dusk','Ember Harbor','e3f810f4e57a0e1c060f3e1e4bf9f2f823444c99cbaaca7fdffaf61662ace1df'),
 'classical-plaza':track('classical-plaza','Marble Groves','22f038666611361f6394b040bee1b4a2eaee864409a9d5a720e93c7edbd77578'),
 harbor:track('harbor','Harbor Light Breeze','b43c18c3ab4c0bdea153b8491519dda65639e10d5f9032ff5e926e760ecaff9f'),
 pursuit:track('pursuit','Concrete Rush','6bcfbda297677f08f84809cfe212ae75ba07c8e21bab7b43ae159f0f560e5e3d'),
});
const DEFAULT_VOLUME=.18,MAX_VOLUME=.45,FADE=2.5,SILENCE_MS=6500,RETRY_MS=30000;
export function ambientVolume(value){return typeof value==='number'&&Number.isFinite(value)?Math.max(0,Math.min(MAX_VOLUME,value)):DEFAULT_VOLUME;}
export function ambientZone(w,query){
 const c=w.__city,p=c?.P?.pos;
 if(w.__cityScene!=='xrpl'||!w.__ready||!p||![p.x,p.z,p.y].every(Number.isFinite)||
    c.getMode?.()!=='explore'||w.__cityPaused||w.__burnTowerOpen||w.__estatesIslandLive?.active||w.__estateInteriorId||
    w.__wildsTravelLocked?.()||c.privateLayer?.active||w.__universeRailActive?.()||w.__exploreLock?.()||
    (w.__citySpace?.state?.()?.stage||'parked')!=='parked'||w.__fleetShip?.())return null;
 if(w.__cityWanted?.active===true)return w.__cityWanted.citywide===true?'pursuit':null;
 if(w.__estate?.beach?.placementFound===true&&w.__estate.beach.contains?.(p.x,p.z))return 'harbor';
 // Only the exact issued-asset identities whose real monument is enabled,
 // and only inside its existing world-space district radius; no guessed POI.
 let nearest=Infinity,plaza=false;
 for(const n of c.E?.nodes||[]){
  if(!mausoleumProfile(n,query,null)||!n.pos||!Number.isFinite(n.distR)||n.distR<=0)continue;
  const d=Math.hypot(p.x-n.pos.x,p.z-n.pos.z);
  if(d<=n.distR&&d<nearest){nearest=d;plaza=true;}
 }
 return plaza?'classical-plaza':'city-dusk';
}
export function createZoneLatch(){
 let current=null,candidate=null,since=0;
 return {update(raw,now){
  if(!raw){current=candidate=null;return null;}
  if(!current){current=candidate=raw;since=now;return current;}
  if(raw===current){candidate=current;since=now;return current;}
  if(raw!==candidate){candidate=raw;since=now;}
  if(now-since>=(raw==='pursuit'?500:2400)){current=raw;since=now;}
  return current;
 }};
}
export async function loadAmbientBytes(track,{fetcher=globalThis.fetch,signal}={}){
 if(!track||AMBIENT_TRACKS[track.id]!==track)throw Error('unreviewed ambient cue');
 const ctl=new AbortController(),abort=()=>ctl.abort();
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,10000);let reader;
 try{
  const r=await fetcher(track.path,{signal:ctl.signal,credentials:'omit',redirect:'error',cache:'force-cache'});
  const len=r.headers.get('content-length');
  if(r.status!==200||!r.ok||r.redirected||!/^audio\/mpeg(?:\s*;|$)/i.test(r.headers.get('content-type')||'')||
    (len!==null&&(!/^\d+$/.test(len)||Number(len)!==track.bytes))||!r.body)throw Error('ambient response rejected');
  reader=r.body.getReader();const bytes=new Uint8Array(track.bytes);let at=0;
  while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||at+value.byteLength>bytes.length)throw Error('ambient oversize');bytes.set(value,at);at+=value.byteLength;}
  if(at!==bytes.length||ctl.signal.aborted)throw Error('ambient incomplete');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==track.sha||ctl.signal.aborted)throw Error('ambient hash mismatch');
  return bytes;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);try{await reader?.cancel();}catch{}}
}

function safeSetting(storage,key,defaultValue){
 try{const v=storage?.getItem(key);return v===null||v===undefined?defaultValue:v;}catch{return defaultValue;}
}
const writeSetting=(storage,key,value)=>{try{storage?.setItem(key,value);}catch{}};

// Director owns at most current + fading outgoing decoded buffers. A change
// while a fade/decode is pending waits or aborts, never allocates a third.
// Ambient music intentionally breathes: each one-minute cue fades to silence,
// rests for six seconds, then repeats only if the player remains in that zone.
export function makeAmbientDirector({win=globalThis.window,doc=globalThis.document,storage,
   query=new URLSearchParams(win.location.search),radio=()=>false,notify=()=>{},loader=loadAmbientBytes,
   now=()=>performance.now()}={}){
 if(query.has('ambient')&&query.get('ambient')!=='1')return null;
 if(storage===undefined)try{storage=win.localStorage;}catch{}
 let enabled=safeSetting(storage,'bc_ambient_music','0')==='1';
 let v=safeSetting(storage,'bc_ambient_level',null),volume=ambientVolume(v===null?undefined:Number(v));
 let gesture=false,pageVisible=true,context=null,master=null,bus=null,meter=null,rawMeter=null,current=null,outgoing=null,pending=null;
 let target=null,lastStatus='off',retryAt=0,restAt=0,tickTimer=null,observer=null,dead=false,epoch=0,inFlight=false,lastLevel=null;
 const zoneLatch=createZoneLatch(),failed=new Set();
 const playback=()=>win.__city?.audio?.();
 const allowed=()=>{
  const a=playback();
  return enabled&&gesture&&volume>0&&pageVisible&&!doc.hidden&&!radio()&&win.__city?.soundOn?.()===true&&
   a?.on===true&&a.AC?.state==='running'&&!!a.master;
 };
 const view=()=>({enabled,volume,status:lastStatus,track:current?.id||null,title:current?AMBIENT_TRACKS[current.id].title:null});
 function report(status){lastStatus=status;notify(view());}
 function disconnect(slot){
  if(!slot)return;
  if(slot.source){slot.source.onended=null;try{slot.source.stop();}catch{}try{slot.source.disconnect();slot.gain.disconnect();}catch{}}
  if(slot.timer!==null)clearTimeout(slot.timer);
  slot.source=slot.gain=slot.buffer=null;slot.timer=null;
 }
 function stopAll(){
  epoch++;pending?.ctl.abort();pending=null;disconnect(current);disconnect(outgoing);current=outgoing=null;
  if(bus){try{bus.disconnect();meter.disconnect();}catch{}}bus=meter=rawMeter=null;context=master=null;lastLevel=null;
  target=null;restAt=0;zoneLatch.update(null,now());
 }
 function suspend(){stopAll();if(enabled)report(radio()?'radio playing':'paused');}
 function attachGraph(){
  const a=playback();
  if(context===a.AC&&master===a.master&&bus)return true;
  stopAll();context=a.AC;master=a.master;
  bus=context.createGain();meter=context.createAnalyser();meter.fftSize=256;rawMeter=new Float32Array(meter.fftSize);
  lastLevel=volume*(win.__npcChatOpen===true ? .16 : 1);bus.gain.value=lastLevel;bus.connect(meter);meter.connect(master);
  return true;
 }
 function setLevel(){
  const next=volume*(win.__npcChatOpen===true ? .16 : 1);
  if(bus&&context&&next!==lastLevel)try{const t=context.currentTime;bus.gain.cancelScheduledValues(t);bus.gain.setTargetAtTime(next,t,.12);lastLevel=next;}catch{}
 }
 function retire(slot){
  if(!slot)return;
  if(slot.timer!==null)clearTimeout(slot.timer);
  if(!slot.source){disconnect(slot);return;}
  const t=context.currentTime,g=slot.gain.gain;
  try{
   if(typeof g.cancelAndHoldAtTime==='function')g.cancelAndHoldAtTime(t);
   else{const level=Math.max(0,Math.min(1,(t-slot.startedAt)/FADE,(slot.endAt-t)/FADE));g.cancelScheduledValues(t);g.setValueAtTime(level,t);}
   g.linearRampToValueAtTime(0,t+FADE);
  }catch{}
  slot.timer=setTimeout(()=>{disconnect(slot);if(outgoing===slot)outgoing=null;},(FADE+.12)*1000);
 }
 function beginSlot(id,buffer){
  if(!allowed()||!context||outgoing)return false;
  const slot={id,buffer,source:null,gain:null,timer:null,startedAt:context.currentTime,endAt:context.currentTime+buffer.duration};
  const s=context.createBufferSource(),g=context.createGain(),t=slot.startedAt;
  s.buffer=buffer;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+FADE);
  g.gain.setValueAtTime(1,slot.endAt-FADE);g.gain.linearRampToValueAtTime(0,slot.endAt);
  s.connect(g);g.connect(bus);slot.source=s;slot.gain=g;
  s.onended=()=>{
   if(slot===current){try{s.disconnect();g.disconnect();}catch{}slot.source=slot.gain=null;restAt=now()+SILENCE_MS;report('resting');}
   else if(slot===outgoing){disconnect(slot);outgoing=null;}
  };
  try{s.start();}catch(error){disconnect(slot);throw error;}
  const previous=current;current=slot;restAt=0;
  if(previous){if(previous.source){outgoing=previous;retire(previous);}else disconnect(previous);}
  report('playing');return true;
 }
 function request(id){
  if(pending||inFlight||outgoing||!AMBIENT_TRACKS[id]||failed.has(id))return;
  if(current?.id===id&&current.buffer&&!current.source){
   if(now()>=restAt)try{beginSlot(id,current.buffer);}catch{stopAll();failed.add(id);report('unavailable');}
   return;
  }
  const marker=++epoch,ctl=new AbortController(),ctx=context,track=AMBIENT_TRACKS[id];
  pending={id,ctl};inFlight=true;
  report('loading');
  (async()=>{
   try{
    const bytes=await loader(track,{signal:ctl.signal});
    if(marker!==epoch||ctl.signal.aborted||!allowed()||target!==id||context!==ctx)return;
    const buffer=await ctx.decodeAudioData(bytes.buffer);
    if(marker!==epoch||ctl.signal.aborted||!allowed()||target!==id||context!==ctx)return;
    if(buffer.numberOfChannels!==2||!Number.isFinite(buffer.duration)||Math.abs(buffer.duration-track.seconds)>.2||
      buffer.sampleRate>48000||buffer.length>48000*61||!beginSlot(id,buffer))throw Error('ambient decode outside review');
   }catch(error){if(marker===epoch&&!ctl.signal.aborted){failed.add(id);report(current?.source?'playing':'unavailable');}}
   finally{inFlight=false;if(marker===epoch)pending=null;}
  })();
 }
 function sync(){
  if(dead)return;
  if(!allowed()){
   if(current||outgoing||pending||bus)stopAll();
   const status=!enabled?'off':!gesture?'awaiting gesture':volume===0?'muted':radio()?'radio playing':!win.__city?.soundOn?.()?'city sound off':'paused';
   if(status!==lastStatus)report(status);return;
  }
  const raw=ambientZone(win,query);
  if(!raw){if(current||outgoing||pending||bus)stopAll();if(lastStatus!=='paused')report('paused');return;}
  if(!context&&now()<retryAt)return;
  try{attachGraph();setLevel();}catch{stopAll();retryAt=now()+RETRY_MS;report('unavailable');return;}
  target=zoneLatch.update(raw,now());
  // Complete an in-flight decode before starting another. Abort a fetch
  // immediately but retain its marker until the promise settles.
  if(pending&&pending.id!==target){pending.ctl.abort();return;}
  if(outgoing||pending||inFlight||now()<retryAt)return;
  if(current?.id===target&&current.source){if(lastStatus!=='playing')report('playing');return;}
  if(current?.id===target&&now()<restAt)return;
  if(failed.has(target)){if(!current?.source&&lastStatus!=='unavailable')report('unavailable');return;}
  request(target);
 }
 function setEnabled(on,event){
  if(event?.isTrusted!==true)return false;
  gesture=true;enabled=!!on;writeSetting(storage,'bc_ambient_music',enabled?'1':'0');
  if(!enabled){stopAll();clearInterval(tickTimer);tickTimer=null;}
  else if(tickTimer===null)tickTimer=setInterval(sync,250);
  failed.clear();retryAt=0;sync();return true;
 }
 function setVolume(value,event){
  if(event?.isTrusted!==true)return false;
  gesture=true;volume=ambientVolume(value);writeSetting(storage,'bc_ambient_level',String(volume));setLevel();sync();notify(view());return true;
 }
 const unlock=e=>{if(e.isTrusted&&!gesture){gesture=true;sync();}};
 const vis=()=>{if(doc.hidden)suspend();else sync();};
 const hide=()=>{pageVisible=false;suspend();};const show=()=>{pageVisible=true;sync();};
 win.addEventListener('pointerdown',unlock,true);win.addEventListener('keydown',unlock,true);
 doc.addEventListener('visibilitychange',vis);win.addEventListener('pagehide',hide);win.addEventListener('pageshow',show);
 const sound=doc.getElementById('audio');
 if(sound&&win.MutationObserver){observer=new win.MutationObserver(sync);observer.observe(sound,{attributes:true,attributeFilter:['aria-pressed','data-sound-status']});}
 if(enabled)tickTimer=setInterval(sync,250);report(enabled?'awaiting gesture':'off');
 return Object.freeze({setEnabled,setVolume,suspend,view,
  snapshot(){
   let rms=0;if(meter&&rawMeter){meter.getFloatTimeDomainData(rawMeter);rms=Math.sqrt(rawMeter.reduce((sum,x)=>sum+x*x,0)/rawMeter.length);}
   return {...view(),target,pending:pending?.id||null,activeSources:Number(!!current?.source)+Number(!!outgoing?.source),decodedBuffers:Number(!!current?.buffer)+Number(!!outgoing?.buffer),gain:bus?.gain.value||0,rms};
  },
  destroy(){dead=true;clearInterval(tickTimer);observer?.disconnect();win.removeEventListener('pointerdown',unlock,true);win.removeEventListener('keydown',unlock,true);doc.removeEventListener('visibilitychange',vis);win.removeEventListener('pagehide',hide);win.removeEventListener('pageshow',show);stopAll();}
 });
}

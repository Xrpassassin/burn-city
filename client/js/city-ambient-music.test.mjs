import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ambientZone,createZoneLatch,ambientVolume,AMBIENT_TRACKS,loadAmbientBytes,BINAURAL_TEXTURE,binauralPeak,binauralLimiterCurve} from './city-ambient-music.mjs';
import {MAUSOLEUM_KEYS} from './civic-mausoleum.mjs';
const q=new URLSearchParams();
const w=()=>{
 const pos={x:0,y:0,z:52};
 return {__cityScene:'xrpl',__ready:true,__city:{getMode:()=> 'explore',P:{pos},E:{nodes:[{name:'BURN',key:MAUSOLEUM_KEYS.BURN,pos:{x:100,z:100},distR:30},{name:'IMM',key:MAUSOLEUM_KEYS.IMM,pos:{x:-100,z:-100},distR:15}]}},__estate:{beach:{placementFound:true,contains:(x,z)=>x>300&&z>300}}};
};
test('exact real enabled monument identity and existing district radius',()=>{
 const root=w();assert.equal(ambientZone(root,q),'city-dusk');
 Object.assign(root.__city.P.pos,{x:100,z:100});assert.equal(ambientZone(root,q),'classical-plaza');
 assert.equal(ambientZone(root,new URLSearchParams('mausoleum=0')),'city-dusk');
 root.__city.E.nodes[0].key='unverified-BURN';assert.equal(ambientZone(root,q),'city-dusk');
 Object.assign(root.__city.P.pos,{x:-100,z:-100});assert.equal(ambientZone(root,q),'classical-plaza');assert.equal(ambientZone(root,new URLSearchParams('immmausoleum=0')),'city-dusk');
 assert.equal(ambientZone(root,new URLSearchParams('immmausoleum=1')),'classical-plaza');
 root.__city.E.nodes.push({name:'IMG',key:MAUSOLEUM_KEYS.IMG,pos:{x:50,z:-50},distR:10});Object.assign(root.__city.P.pos,{x:50,z:-50});assert.equal(ambientZone(root,q),'classical-plaza');assert.equal(ambientZone(root,new URLSearchParams('imgmausoleum=0')),'city-dusk');
});
test('actual beach predicate and active citywide pursuit override',()=>{
 const root=w();Object.assign(root.__city.P.pos,{x:301,z:301});
 assert.equal(ambientZone(root,q),'harbor');root.__estate.beach.placementFound=false;assert.equal(ambientZone(root,q),'city-dusk');
 root.__cityWanted={active:true,citywide:true};assert.equal(ambientZone(root,q),'pursuit');
 root.__cityWanted.citywide=false;assert.equal(ambientZone(root,q),null);
 root.__cityWanted.active=false;assert.equal(ambientZone(root,q),'city-dusk');
});
test('fails closed outside public city, orbit, and other modes',()=>{
 for(const patch of [{__cityScene:'solana'},{__ready:false},{__cityPaused:true},{__burnTowerOpen:true},{__estateInteriorId:'house'}, {__estatesIslandLive:{active:true}}, {__wildsTravelLocked:()=>true},{__universeRailActive:()=>true},{__exploreLock:()=>true},{__citySpace:{state:()=>({stage:'flight'})}},{__fleetShip:()=>({})}]){
  const root=Object.assign(w(),patch);assert.equal(ambientZone(root,q),null);
 }
 const a=w();a.__city.getMode=()=> 'orbit';assert.equal(ambientZone(a,q),null);
 const b=w();b.__city.privateLayer={active:true};assert.equal(ambientZone(b,q),null);
 const c=w();c.__city.P.pos.x=NaN;assert.equal(ambientZone(c,q),null);
});
test('hysteresis is stable with pursuit fast, no flap on zone border',()=>{
 const z=createZoneLatch();assert.equal(z.update('city-dusk',0),'city-dusk');
 assert.equal(z.update('harbor',250),'city-dusk');assert.equal(z.update('city-dusk',1000),'city-dusk');
 assert.equal(z.update('harbor',1200),'city-dusk');assert.equal(z.update('harbor',3599),'city-dusk');assert.equal(z.update('harbor',3600),'harbor');
 assert.equal(z.update('pursuit',4000),'harbor');assert.equal(z.update('pursuit',4499),'harbor');assert.equal(z.update('pursuit',4500),'pursuit');
 assert.equal(z.update('harbor',5000),'pursuit');assert.equal(z.update('harbor',7400),'harbor');
 assert.equal(z.update(null,7450),null);assert.equal(z.update('city-dusk',7475),'city-dusk');
});
test('volume independent, quiet, bounded',()=>{
 assert.equal(ambientVolume(undefined),.18);assert.equal(ambientVolume(NaN),.18);
 assert.equal(ambientVolume(-1),0);assert.equal(ambientVolume(5),.45);assert.equal(ambientVolume(.07),.07);
});
const bytes=async(t)=>new Uint8Array(await readFile(new URL('../'+t.path.slice(1),import.meta.url)));
const response=(body,headers={})=>new Response(body,{headers:{'Content-Type':'audio/mpeg',...headers}});
test('all four genuine reviewed local MP3s exactly match reviewed byte count and SHA',async()=>{
 for(const t of Object.values(AMBIENT_TRACKS)){
  const data=await bytes(t);let request;
  const result=await loadAmbientBytes(t,{fetcher:async(path,options)=>(request={path,options},response(data,{'Content-Length':String(data.length)}))});
  assert.equal(result.length,t.bytes);assert.deepEqual(result,data);assert.equal(request.path,t.path);
  assert.equal(request.options.credentials,'omit');assert.equal(request.options.redirect,'error');assert.equal(request.options.cache,'force-cache');
 }
});
test('rejects wrong content, truncated or expanded response and non-reviewed path',async()=>{
 const t=AMBIENT_TRACKS.harbor,d=await bytes(t),tampered=d.slice();tampered[300]^=1;
 for(const r of [()=>response(d.slice(0,-1)),()=>response(new Uint8Array(d.length+1)),()=>response(tampered),()=>response(d,{'Content-Type':'text/plain'}),()=>response(d,{'Content-Length':'0'}),()=>new Response(null,{status:404})]){
  await assert.rejects(()=>loadAmbientBytes(t,{fetcher:async()=>r()}));
 }
 await assert.rejects(()=>loadAmbientBytes({...t,path:'/music/playlist.json'},{fetcher:async()=>{throw Error('must not fetch');}}));
 const c=new AbortController();c.abort();await assert.rejects(()=>loadAmbientBytes(t,{signal:c.signal,fetcher:async()=>response(d)}));
});

import {makeAmbientDirector} from './city-ambient-music.mjs';
const flush=()=>new Promise(r=>setImmediate(r));
function harness({remembered=false,loader}={}){
 const root=new EventTarget(),doc=new EventTarget(),data=new Map(),sources=[],oscillators=[],mergers=[],gains=[],limiters=[];
 const p=()=>({value:0,setTargetAtTime(x){this.value=x;},cancelScheduledValues(){},cancelAndHoldAtTime(){},setValueAtTime(x){this.value=x;},linearRampToValueAtTime(x){this.value=x;}});
 const node=()=>({links:[],connect(target,output=0,input=0){this.links.push({target,output,input});return target;},disconnect(){this.disconnected=true;}});
 const context={state:'running',currentTime:0,destination:{channelCount:2,maxChannelCount:2},decodeAudioData:async()=>({duration:60.029388,numberOfChannels:2,sampleRate:44100,length:2646000}),
  createGain:()=>{const g={...node(),gain:{...p(),value:1},connect(target,output=0,input=0){if(this.links.length===0)this.firstConnectValue=this.gain.value;this.links.push({target,output,input});return target;}};gains.push(g);return g;},createChannelMerger:count=>{const m={...node(),count};mergers.push(m);return m;},createWaveShaper(){const limiter={...node()};limiters.push(limiter);return limiter;},
  createOscillator(){const o={...node(),frequency:p(),start(){this.started=true;},stop(){this.stopped=true;}};oscillators.push(o);return o;},createAnalyser:()=>({...node(),fftSize:256,getFloatTimeDomainData(arr){arr.fill(h.rms);}}),
  createBufferSource(){const s={...node(),start(){this.started=true;},stop(){this.stopped=true;},onended:null};sources.push(s);return s;}};
 Object.assign(root,w());root.__city.audio=()=>({AC:context,on:true,master:master});root.__city.soundOn=()=>h.soundOn;
 root.location={search:''};doc.hidden=false;doc.getElementById=()=>null;
 const master=node(),h={soundOn:true,radio:false,clock:0,root,doc,context,sources,oscillators,mergers,gains,limiters,master,rms:.01,loads:0};
 if(remembered)data.set('bc_ambient_music','1');
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const d=makeAmbientDirector({win:root,doc,storage,radio:()=>h.radio,now:()=>h.clock,loader:async(...args)=>{h.loads++;return loader?loader(...args):new Uint8Array([1]);}});
 return {...h,d,setSound:v=>h.soundOn=v,setRadio:v=>h.radio=v,setClock:v=>h.clock=v,setRms:v=>h.rms=v,getLoads:()=>h.loads};
}
test('remembered preference does not load before trusted gesture; stops entirely when radio takes over',async()=>{
 const h=harness({remembered:true});const gesture={isTrusted:true};
 try{
  assert.equal(h.getLoads(),0);assert.equal(h.d.view().status,'awaiting gesture');
  assert.equal(h.d.setEnabled(true,{isTrusted:false}),false);assert.equal(h.getLoads(),0);
  h.d.setEnabled(true,gesture);await flush();assert.equal(h.getLoads(),1);assert.equal(h.d.snapshot().activeSources,1);
  h.root.__npcChatOpen=true;h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().gain,.18*.16);
  h.root.__npcChatOpen=false;h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().gain,.18);
  h.setRadio(true);h.d.suspend();h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().activeSources,0);assert.equal(h.d.snapshot().decodedBuffers,0);
  assert.equal(h.d.view().status,'radio playing');assert.equal(h.getLoads(),1);
 }finally{h.d.destroy();}
});
test('canceled decode cannot restart on mute or superseded enable; one in-flight decode only',async()=>{
 const h=harness(),gesture={isTrusted:true};const gates=[];
 h.context.decodeAudioData=()=>new Promise(resolve=>gates.push(resolve));
 try{
  h.d.setEnabled(true,gesture);await flush();assert.equal(gates.length,1);
  h.d.setEnabled(false,gesture);h.d.setEnabled(true,gesture);assert.equal(h.getLoads(),1);
  gates[0]({duration:60.029388,numberOfChannels:2,sampleRate:44100,length:2646000});await flush();assert.equal(h.sources.length,0);
  h.d.setVolume(.18,gesture);await flush();assert.equal(gates.length,2);
  h.setSound(false);h.d.setVolume(.18,gesture);gates[1]({duration:60.029388,numberOfChannels:2,sampleRate:44100,length:2646000});
  await flush();assert.equal(h.d.snapshot().activeSources,0);assert.equal(h.sources.length,0);
 }finally{h.d.destroy();}
});
test('natural ending leaves a quiet six-second interval and reuses the one decoded buffer',async()=>{
 const h=harness(),gesture={isTrusted:true};
 try{
  h.d.setEnabled(true,gesture);await flush();assert.equal(h.sources.length,1);
  h.sources[0].onended();assert.equal(h.d.view().status,'resting');assert.equal(h.d.snapshot().activeSources,0);assert.equal(h.d.snapshot().decodedBuffers,1);
  h.setClock(6499);h.d.setVolume(.18,gesture);assert.equal(h.sources.length,1);
  h.setClock(6500);h.d.setVolume(.18,gesture);assert.equal(h.sources.length,2);assert.equal(h.getLoads(),1);assert.equal(h.d.snapshot().decodedBuffers,1);
 }finally{h.d.destroy();}
});
test('failure gives no automatic request churn and accepts a later explicit retry',async()=>{
 const h=harness({loader:async()=>{throw Error('fixture missing');}}),gesture={isTrusted:true};
 try{
  h.d.setEnabled(true,gesture);await flush();assert.equal(h.d.view().status,'unavailable');assert.equal(h.getLoads(),1);
  h.setClock(300000);for(let i=0;i<5;i++)h.d.setVolume(.18,gesture);
  assert.equal(h.getLoads(),1);assert.equal(h.d.snapshot().activeSources,0);
  h.d.setEnabled(false,gesture);h.d.setEnabled(true,gesture);await flush();assert.equal(h.getLoads(),2);
 }finally{h.d.destroy();}
});
test('boundary transitions never allocate a third decoded/playing source',async()=>{
 const seen=[],h=harness({loader:async t=>{seen.push(t.id);return new Uint8Array([1]);}}),gesture={isTrusted:true};
 try{
  h.d.setEnabled(true,gesture);await flush();
  assert.deepEqual(seen,['city-dusk']);assert.equal(h.d.snapshot().activeSources,1);
  Object.assign(h.root.__city.P.pos,{x:301,z:301});h.setClock(100);h.d.setVolume(.18,gesture);
  h.setClock(2500);h.d.setVolume(.18,gesture);await flush();
  assert.deepEqual(seen,['city-dusk','harbor']);assert.equal(h.d.snapshot().activeSources,2);assert.equal(h.d.snapshot().decodedBuffers,2);
  Object.assign(h.root.__city.P.pos,{x:100,z:100});h.setClock(3000);h.d.setVolume(.18,gesture);
  h.setClock(5500);h.d.setVolume(.18,gesture);await flush();
  assert.equal(seen.length,2);assert.equal(h.d.snapshot().activeSources,2);
  h.sources[0].onended();assert.equal(h.d.snapshot().activeSources,1);
  h.d.setVolume(.18,gesture);await flush();
  assert.deepEqual(seen,['city-dusk','harbor','classical-plaza']);assert.equal(h.d.snapshot().decodedBuffers,2);
  h.setRadio(true);h.d.suspend();assert.equal(h.d.snapshot().activeSources,0);assert.equal(h.d.snapshot().decodedBuffers,0);
 }finally{h.d.destroy();}
});
test('explicit rollback creates no director and service worker never precaches score files',async()=>{
 assert.equal(makeAmbientDirector({query:new URLSearchParams('ambient=0')}),null);
 const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8'),pre=sw.slice(sw.indexOf('const PRECACHE ='),sw.indexOf("self.addEventListener"));
 assert.match(pre,/'js\/city-ambient-music\.mjs'/);
 for(const track of Object.values(AMBIENT_TRACKS))assert.ok(!pre.includes(track.path.slice(1)),track.id);
 assert.match(sw,/if \(u\.pathname\.startsWith\('\/assets\/ambient-music\/'\)\) return;/);
});


test('original binaural pair is exactly 5 Hz apart; gain is conservative and hard capped',()=>{
 assert.equal(BINAURAL_TEXTURE.leftHz,220);assert.equal(BINAURAL_TEXTURE.rightHz,225);assert.equal(BINAURAL_TEXTURE.rightHz-BINAURAL_TEXTURE.leftHz,5);
 assert.equal(BINAURAL_TEXTURE.maxPeak,.0009);assert.equal(BINAURAL_TEXTURE.hardPeak,.00099);assert.equal(BINAURAL_TEXTURE.scoreRatio,.06);assert.equal(BINAURAL_TEXTURE.fadeIn,.25);
 for(const rms of [NaN,Infinity,-1,0,.0009])assert.equal(binauralPeak(rms),0);
 for(const rms of [.001,.002,.005,.02,1])assert.ok(binauralPeak(rms)>0&&binauralPeak(rms)<=.0009&&binauralPeak(rms)<=rms*.06);
 assert.equal(binauralPeak(.01),.0006);
 const curve=binauralLimiterCurve();assert.equal(curve.length,16385);assert.equal(curve[curve.length>>1],0);assert.ok(curve.every(x=>Math.abs(x)<.001));assert.ok(Math.abs(curve[0]+.00099)<1e-9&&Math.abs(curve.at(-1)-.00099)<1e-9);
});
test('headphone choice is explicit, session-only, and cannot start the score or ordinary city tone',async()=>{
 const h=harness(),gesture={isTrusted:true};
 try{
  assert.equal(h.d.snapshot().binauralEnabled,false);assert.equal(h.d.setBinaural(true,{isTrusted:false}),false);
  h.d.setBinaural(true,gesture);assert.equal(h.d.snapshot().binauralEnabled,true);assert.equal(h.getLoads(),0);assert.equal(h.oscillators.length,0);
  h.d.setEnabled(true,gesture);await flush();h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().track,'city-dusk');assert.equal(h.oscillators.length,0);
  h.root.__cityWanted={active:true,citywide:true};h.setClock(600);h.d.setVolume(.18,gesture);assert.equal(h.oscillators.length,0);
 }finally{h.d.destroy();}
 const fresh=harness({remembered:true});try{assert.equal(fresh.d.view().binauralEnabled,false);assert.equal(fresh.oscillators.length,0);assert.equal(fresh.getLoads(),0);}finally{fresh.d.destroy();}
});
test('calm stereo channels use native separate inputs, measured score cap and independent immediate off',async()=>{
 const h=harness(),gesture={isTrusted:true};Object.assign(h.root.__city.P.pos,{x:100,z:100});
 try{
  h.d.setEnabled(true,gesture);await flush();h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().track,'classical-plaza');assert.equal(h.oscillators.length,0);
  h.d.setBinaural(true,gesture);assert.equal(h.d.snapshot().binauralActive,true);assert.equal(h.oscillators.length,2);assert.equal(h.mergers.length,1);
  assert.deepEqual(h.oscillators.map(x=>[x.frequency.value,x.type,x.started]),[[220,'sine',true],[225,'sine',true]]);
  const m=h.mergers[0],g=m.links[0].target;assert.equal(m.count,2);assert.deepEqual(h.oscillators.map(x=>x.links),[[{target:m,output:0,input:0}],[{target:m,output:0,input:1}]]);assert.equal(g.channelCount,2);assert.equal(g.channelCountMode,'explicit');const limiter=h.limiters[0];assert.equal(g.links.length,1);assert.equal(g.links[0].target,limiter);assert.equal(limiter.channelCount,2);assert.equal(limiter.links.length,1);assert.equal(limiter.links[0].target,h.master);assert.ok(limiter.curve.every(x=>Math.abs(x)<.001));assert.equal(g.firstConnectValue,0,'native default gain one muted before any connection');assert.ok(g.gain.value<=BINAURAL_TEXTURE.maxPeak);
  assert.ok(Math.abs(h.d.snapshot().binauralPeak-.0006)<1e-9);assert.equal(h.d.snapshot().activeSources,1);assert.equal(h.getLoads(),1);
  h.setRms(.0015);h.d.setVolume(.18,gesture);assert.ok(Math.abs(h.d.snapshot().binauralPeak-.00009)<1e-9);assert.equal(h.oscillators.length,2);
  h.d.setBinaural(false,gesture);assert.equal(h.d.snapshot().binauralActive,false);assert.equal(h.d.snapshot().binauralPeak,0);assert.ok(h.oscillators.every(o=>o.stopped&&o.disconnected));assert.ok(m.disconnected&&g.disconnected&&limiter.disconnected);assert.equal(h.d.snapshot().activeSources,1);
 }finally{h.d.destroy();}
});
test('calm binaural stops on chat, raw pursuit/zone, quiet/ending, radio, mute and context loss',async()=>{
 const gesture={isTrusted:true};
 for(const [label,block] of [
  ['chat',h=>{h.root.__npcChatOpen=true}],['pursuit',h=>{h.root.__cityWanted={active:true,citywide:true}}],['leave calm',h=>Object.assign(h.root.__city.P.pos,{x:0,z:52})],['quiet score',h=>h.setRms(0)],['ending fade',h=>{h.context.currentTime=58}],['radio',h=>h.setRadio(true)],['volume mute',h=>h.d.setVolume(0,gesture)],['city mute',h=>h.setSound(false)],['context loss',h=>{h.context.state='suspended'}],['hidden',h=>{h.doc.hidden=true}],['private zone',h=>{h.root.__cityPaused=true}]
 ]){
  const h=harness();Object.assign(h.root.__city.P.pos,{x:301,z:301});
  try{
   h.d.setEnabled(true,gesture);await flush();h.d.setBinaural(true,gesture);assert.equal(h.d.snapshot().track,'harbor');assert.equal(h.d.snapshot().binauralActive,true,label);
   block(h);if(label!=='volume mute')h.d.setVolume(.18,gesture);assert.equal(h.d.snapshot().binauralActive,false,label);assert.ok(h.oscillators.every(o=>o.stopped&&o.disconnected),label);
  }finally{h.d.destroy();}
 }
 const h=harness();Object.assign(h.root.__city.P.pos,{x:301,z:301});try{h.d.setEnabled(true,gesture);await flush();h.d.setBinaural(true,gesture);assert.equal(h.d.snapshot().binauralActive,true);h.sources[0].onended();assert.equal(h.d.view().status,'resting');assert.equal(h.d.snapshot().binauralActive,false);assert.ok(h.oscillators.every(o=>o.stopped&&o.disconnected));}finally{h.d.destroy();}
});
test('mono, denied audio and missing score remain silent without hidden retries or extra sources',async()=>{
 const gesture={isTrusted:true};
 for(const kind of ['mono','denied','missing']){
  const h=harness({loader:kind==='missing'?async()=>{throw Error('missing');}:undefined});Object.assign(h.root.__city.P.pos,{x:301,z:301});
  if(kind==='mono')h.context.destination.channelCount=1;if(kind==='denied')h.context.state='suspended';
  try{h.d.setEnabled(true,gesture);await flush();h.d.setBinaural(true,gesture);h.d.setVolume(.18,gesture);assert.equal(h.oscillators.length,0,kind);assert.equal(h.d.snapshot().binauralActive,false,kind);if(kind==='mono')assert.equal(h.d.view().binauralBlocked,true);if(kind==='missing')assert.equal(h.d.view().status,'unavailable');}finally{h.d.destroy();}
 }
});

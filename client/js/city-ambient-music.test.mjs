import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ambientZone,createZoneLatch,ambientVolume,AMBIENT_TRACKS,loadAmbientBytes} from './city-ambient-music.mjs';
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
 Object.assign(root.__city.P.pos,{x:-100,z:-100});assert.equal(ambientZone(root,q),'city-dusk');
 assert.equal(ambientZone(root,new URLSearchParams('immmausoleum=1')),'classical-plaza');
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
 const root=new EventTarget(),doc=new EventTarget(),data=new Map(),sources=[];
 const p=()=>({value:0,setTargetAtTime(x){this.value=x;},cancelScheduledValues(){},cancelAndHoldAtTime(){},setValueAtTime(x){this.value=x;},linearRampToValueAtTime(x){this.value=x;}});
 const node=()=>({connect(){},disconnect(){}});
 const context={state:'running',currentTime:0,decodeAudioData:async()=>({duration:60.029388,numberOfChannels:2,sampleRate:44100,length:2646000}),
  createGain:()=>({...node(),gain:p()}),createAnalyser:()=>({...node(),fftSize:256,getFloatTimeDomainData(arr){arr.fill(.001);}}),
  createBufferSource(){const s={...node(),start(){this.started=true;},stop(){this.stopped=true;},onended:null};sources.push(s);return s;}};
 Object.assign(root,w());root.__city.audio=()=>({AC:context,on:true,master:master});root.__city.soundOn=()=>h.soundOn;
 root.location={search:''};doc.hidden=false;doc.getElementById=()=>null;
 const master=node(),h={soundOn:true,radio:false,clock:0,root,doc,context,sources,loads:0};
 if(remembered)data.set('bc_ambient_music','1');
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const d=makeAmbientDirector({win:root,doc,storage,radio:()=>h.radio,now:()=>h.clock,loader:async(...args)=>{h.loads++;return loader?loader(...args):new Uint8Array([1]);}});
 return {...h,d,setSound:v=>h.soundOn=v,setRadio:v=>h.radio=v,setClock:v=>h.clock=v,getLoads:()=>h.loads};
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

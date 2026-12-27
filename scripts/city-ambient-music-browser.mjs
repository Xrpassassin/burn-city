// Actual public city, authentic input, actual decoded four local files and
// native WebAudio analyser. Debug walk-to is the existing game placement
// helper for different world districts, never a mocked zone or audio graph.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]).origin,out=process.argv[3];
if(out)fs.mkdirSync(out,{recursive:true});
const radioFixture=fs.readFileSync(new URL('../client/assets/ambient-music/city-dusk.mp3',import.meta.url));
const peakWorklet=`class TexturePeak extends AudioWorkletProcessor { constructor(){super();this.blocks=0;this.nonzero=0;this.peak=[0,0];this.port.onmessage=e=>{this.post();if(e.data==='stop')this.done=true;};} post(){this.port.postMessage({blocks:this.blocks,nonzero:this.nonzero,peak:[...this.peak]});} process(inputs,outputs){let nonzero=false;for(let c=0;c<2;c++){const data=inputs[0]?.[c]||[];for(const x of data){const v=Math.abs(x);if(v>0)nonzero=true;if(v>this.peak[c])this.peak[c]=v;}}if(nonzero)this.nonzero++;this.blocks++;for(const channel of outputs[0]||[])channel.fill(0);if(this.blocks%16===0||this.peak.some(v=>v>.001))this.post();return !this.done;}} registerProcessor('bc-texture-peak-test',TexturePeak);`;
const snaps=new Map(['/data.js','/burned.js','/launchpad.js'].map(p=>[p,fs.readFileSync(new URL('../client'+p,import.meta.url))]));
// Worklet script fetches are outside Playwright's ordinary page routing on
// some Chromium builds. Serve a unique transient same-origin fixture from
// the isolated test checkout; never ship or precache it.
const peakPath='/__binaural-peak-test-'+process.pid+'.mjs';
const peakFile=new URL('../client'+peakPath,import.meta.url);
fs.writeFileSync(peakFile,peakWorklet,{flag:'wx'});
const cleanPeak=()=>{try{fs.unlinkSync(peakFile);}catch{}};process.once('exit',cleanPeak);
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [name,width,height,touch] of [['desktop',960,640,false],['phone',390,844,true]]){
  if(process.env.AMBIENT_NATIVE_ONLY&&name!==process.env.AMBIENT_NATIVE_ONLY)continue;
  const c=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  let missing=false;const hits=[],audio=[];
  await c.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),w=>w.close());
  await c.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
   if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});
   if(u.pathname==='/music/playlist.json')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{title:'Test-only original radio fixture',src:'/__ambient-radio-test.mp3'}])});
   if(u.pathname==='/__ambient-radio-test.mp3'){audio.push('radio');return r.fulfill({status:200,contentType:'audio/mpeg',body:radioFixture});}
   if(u.pathname.startsWith('/assets/ambient-music/')&&u.pathname.endsWith('.mp3')){hits.push(u.pathname);assert.equal(r.request().method(),'GET');assert.equal(u.search,'');assert.equal(r.request().headers()['authorization'],undefined);if(missing)return r.abort();}
   return r.continue();
  });
  // Observe, never replace, AudioNode starts/stops. Nonzero analysis is
  // independently exposed by the actual ambient bus's native analyser.
  await c.addInitScript(peakPath=>{
   const nativeStart=AudioBufferSourceNode.prototype.start,nativeStop=AudioBufferSourceNode.prototype.stop;
   const trace=window.__ambientTestTrace=[],owned=new WeakSet();
   // Observe the two actual original sine oscillators, production channel
   // merger and gain, not a synthetic stereo buffer or mocked analyser.
   const nativeConnect=AudioNode.prototype.connect,nativeOscStart=OscillatorNode.prototype.start,nativeOscStop=OscillatorNode.prototype.stop;
   const mergers=new WeakMap(),oscillators=new WeakMap(),pairs=[],textureTrace=window.__binauralTestTrace=[];
   let pair=null,monitorReady=false;
   window.__binauralSetupMonitor=async()=>{
    const ctx=window.__city.audio().AC;
    // Continuous sample-level monitor inside the real audio render thread,
    // registered before any pair can start. Output is always zero.
    const probe=await fetch(peakPath);if(!probe.ok)throw Error('native peak fixture HTTP '+probe.status);await ctx.audioWorklet.addModule(peakPath);monitorReady=true;
   };
   function watchPeak(node){
    const stats={blocks:0,nonzero:0,peak:[0,0]};if(!monitorReady)return{stats,missing:true};
    const ctx=node.context,probe=new AudioWorkletNode(ctx,'bc-texture-peak-test',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'});
    probe.port.onmessage=e=>{const v=e.data;stats.blocks=Math.max(stats.blocks,v.blocks);stats.nonzero=Math.max(stats.nonzero,v.nonzero);stats.peak=stats.peak.map((n,i)=>Math.max(n,v.peak[i]));};
    nativeConnect.call(node,probe);nativeConnect.call(probe,ctx.destination);return{stats,probe};
   }
   window.__binauralPeakReports=()=>pairs.map(p=>({pre:p.pre?.stats,post:p.post?.stats,missing:!!(p.pre?.missing||p.post?.missing),stopped:p.stops||0}));
   AudioNode.prototype.connect=function(target,...args){
    const result=nativeConnect.call(this,target,...args);
    if(this.context instanceof AC&&this instanceof OscillatorNode&&target instanceof ChannelMergerNode&&this.type==='sine'&&[220,225].includes(this.frequency.value)){
     let m=mergers.get(target);if(!m){m={osc:[],merger:target};mergers.set(target,m);}
     m.osc.push({node:this,hz:this.frequency.value,output:args[0]??0,input:args[1]??0});oscillators.set(this,m);
    }
    if(this instanceof ChannelMergerNode&&target instanceof GainNode&&mergers.get(this)?.osc.length===2){pair=mergers.get(this);pair.gain=target;pairs.push(pair);textureTrace.push({kind:'stereo',inputs:pair.osc.map(o=>[o.hz,o.output,o.input]),channels:target.channelCount});}
    if(this===pair?.gain&&target instanceof WaveShaperNode){pair.limiter=target;pair.pre=watchPeak(this);pair.post=watchPeak(target);}
    return result;
   };
   OscillatorNode.prototype.start=function(...args){const ret=nativeOscStart.apply(this,args);if(oscillators.has(this))textureTrace.push({kind:'start',hz:this.frequency.value});return ret;};
   OscillatorNode.prototype.stop=function(...args){const ret=nativeOscStop.apply(this,args);const m=oscillators.get(this);if(m){textureTrace.push({kind:'stop',hz:this.frequency.value});m.stops=(m.stops||0)+1;if(m.stops===2)setTimeout(()=>{for(const p of [m.pre,m.post]){try{p?.probe?.port.postMessage('stop');p?.probe?.disconnect();}catch{}}},350);}return ret;};
   window.__binauralTestMeasure=()=>{
    if(!pair?.limiter)return null;
    if(!pair.probe){const ctx=pair.limiter.context,split=ctx.createChannelSplitter(2),analysers=[ctx.createAnalyser(),ctx.createAnalyser()],silent=ctx.createGain();silent.gain.value=0;nativeConnect.call(silent,ctx.destination);nativeConnect.call(pair.limiter,split);analysers.forEach((a,i)=>{a.fftSize=32768;nativeConnect.call(split,a,i);nativeConnect.call(a,silent);});pair.probe={split,analysers,silent};}
    const measure=a=>{const x=new Float32Array(a.fftSize);a.getFloatTimeDomainData(x);let sum=0,peak=0,first=-1,last=-1,n=0;for(let i=0;i<x.length;i++){sum+=x[i]*x[i];peak=Math.max(peak,Math.abs(x[i]));if(i>0&&x[i-1]<=0&&x[i]>0){const at=i-1+(-x[i-1])/(x[i]-x[i-1]);if(first===-1)first=at;last=at;n++;}}return {hz:n>2?(n-1)*a.context.sampleRate/(last-first):0,rms:Math.sqrt(sum/x.length),peak};};
    return {inputs:pair.osc.map(o=>[o.hz,o.output,o.input]),channels:pair.gain.channelCount,left:measure(pair.probe.analysers[0]),right:measure(pair.probe.analysers[1]),pairs:pairs.length};
   };
   const AC=window.AudioContext||window.webkitAudioContext,nativeResume=AC.prototype.resume;
   window.__binauralDenyResume=false;AC.prototype.resume=function(){return window.__binauralDenyResume?Promise.reject(new DOMException('Controlled native resume refusal','NotAllowedError')):nativeResume.call(this);};
   const mediaPlay=HTMLMediaElement.prototype.play;window.__ambientRadioTrace=[];
   HTMLMediaElement.prototype.play=function(...args){
    if(this.src.endsWith('/__ambient-radio-test.mp3'))this.addEventListener('playing',()=>window.__ambientRadioTrace.push({readyState:this.readyState,paused:this.paused,currentTime:this.currentTime}),{once:true});
    return mediaPlay.apply(this,args);
   };
   AudioBufferSourceNode.prototype.start=function(...args){const ret=nativeStart.apply(this,args);if(this.buffer?.duration>59&&this.buffer?.duration<61&&this.buffer?.numberOfChannels===2){owned.add(this);let peak=0;const ch=this.buffer.getChannelData(0);for(let i=0;i<ch.length;i+=32)peak=Math.max(peak,Math.abs(ch[i]));trace.push({kind:'start',channels:this.buffer.numberOfChannels,duration:this.buffer.duration,peak,length:this.buffer.length,sampleRate:this.buffer.sampleRate,state:this.context.state,at:performance.now()});}return ret;};
   AudioBufferSourceNode.prototype.stop=function(...args){const ret=nativeStop.apply(this,args);if(owned.has(this))trace.push({kind:'stop',at:performance.now()});return ret;};
  },peakPath);
  const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(40000);
  const act=locator=>touch?locator.tap():locator.click();
  const shot=async n=>{if(out)await p.screenshot({path:out+'/'+name+'-'+n+'.png',timeout:90000});};
  const snap=()=>p.evaluate(()=>window.__cityAmbientMusic?.snapshot());
  const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:70000,polling:150});
  const ready=()=>p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__bcMenu&&window.__cityWanted?.citywide===true&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000,polling:150});
  const path='/?q=low&synccompile=1&mode=explore&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.85&citysrv='+encodeURIComponent(base);
  const music=()=>p.locator('#music');
  const openAudio=async()=>{await act(p.locator('#bcMenuGear'));await act(p.locator('#gmTab-audio'));await p.waitForFunction(()=>document.querySelector('#bcGameMenu.vis #gmPane-audio:not([hidden])'));};
  const closeSettings=async()=>{if(await p.locator('#gmClose').isVisible())await act(p.locator('#gmClose'));};
  const openMusic=async()=>{await openAudio();await act(p.locator('[data-proxy=musicBtn]'));await music().waitFor({state:'visible'});};
  const closeMusic=async()=>{await act(music().locator('.x'));await music().waitFor({state:'hidden'});await closeSettings();};
  const sound=async state=>{await openAudio();if((await p.locator('#gm_audio').isChecked())!==state)await act(p.locator('#gm_audio'));await wait(s=>window.__city?.soundOn?.()===s,state);await closeSettings();};
  async function waitTrack(id){
   const h=await wait(id=>{const a=window.__cityAmbientMusic?.snapshot();return a?.track===id&&a.status==='playing'&&a.rms>.0003&&a.activeSources===1&&a.decodedBuffers===1?a:null;},id);
   const v=await h.jsonValue();assert.ok(v.gain>0&&v.gain<=.45,v);assert.ok(v.activeSources>=1);return v;
  }
  async function waitTone(label){
   const result=await wait(()=>{const a=window.__cityAmbientMusic.snapshot();if(!a.binauralActive||a.binauralPeak<=0||a.binauralPeak>.001)return null;const v=window.__binauralTestMeasure();return v?.left.rms>.00001&&v.right.rms>.00001&&Math.abs(v.left.hz-220)<.45&&Math.abs(v.right.hz-225)<.45?v:null;});
   const v=await result.jsonValue();assert.deepEqual(v.inputs,[[220,0,0],[225,0,1]]);assert.equal(v.channels,2);assert.ok(v.left.peak<=.0011&&v.right.peak<=.0011);assert.ok(v.right.hz-v.left.hz>4.5&&v.right.hz-v.left.hz<5.5);
   console.log(name,'actual stereo headphone texture '+label,JSON.stringify({signal:v,score:await snap()}));return v;
  }
  async function noTone(){await wait(()=>!window.__cityAmbientMusic.snapshot().binauralActive&&window.__cityAmbientMusic.snapshot().binauralPeak===0);}
  async function place(zone){
   const loc=await p.evaluate(async id=>{
    const c=window.__city,e=window.__estate,{ambientZone}=await import('/js/city-ambient-music.mjs'),q=new URLSearchParams(location.search);
    let points=[];
    if(id==='city-dusk')points=[[0,52],[4,55],[-3,54]];
    else if(id==='harbor'){const v=e.beach.origin;for(let r=0;r<9;r+=1)for(let k=0;k<16;k++)points.push([v.x+r*Math.cos(k*Math.PI/8),v.z+r*Math.sin(k*Math.PI/8)]);}
    else{
     const n=c.E.nodes.find(n=>n.key==='rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000');
     if(!n)return null;for(const r of [.9,.8,.7,.6])for(let k=0;k<16;k++)points.push([n.pos.x+n.distR*r*Math.cos(k*Math.PI/8),n.pos.z+n.distR*r*Math.sin(k*Math.PI/8)]);
    }
    const point=points.find(([x,z])=>!c.colliders.some(o=>o.r>0&&Math.hypot(o.x-x,o.z-z)<o.r+.5)&&!e.inLake(x,z)&&ambientZone({__city:{...c,P:{pos:{x,z,y:0}}},__cityScene:window.__cityScene,__ready:window.__ready,__cityWanted:window.__cityWanted,__estate:e},q)===id);
    if(!point)return null;return window.__walkTo(...point)?{point,zone:ambientZone(window,q)}:null;
   },zone);assert.equal(loc?.zone,zone,JSON.stringify(loc));console.log(name,'placed via existing helper',JSON.stringify(loc));return loc;
  }
  async function walk(){
   const before=await p.evaluate(()=>window.__city.P.pos.toArray());
   if(touch){
    // Native touchStart/move/end via CDP on the real left stick.
    const b=await p.locator('#joy').boundingBox();assert.ok(b);
    const x=b.x+b.width/2,y=b.y+b.height/2,session=await c.newCDPSession(p);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-28}]});
    await p.waitForTimeout(950);await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach();
   }else{
    // Keyboard state is sampled by the actual city render loop. On software
    // renderers a fixed wall-clock tap can be entirely between two frames.
    // Hold the real key until that loop produces the original movement
    // threshold, fail if it never does, and always release the real key.
    await p.keyboard.down('KeyW');
    try{await p.waitForFunction(v=>{
     const city=window.__city;
     return city.input.keys.KeyW===1&&Math.hypot(city.P.pos.x-v[0],city.P.pos.z-v[2])>.1;
    },before,{timeout:40000,polling:150});}finally{await p.keyboard.up('KeyW');}
    assert.equal(await p.evaluate(()=>window.__city.input.keys.KeyW),0,'native W released');
   }
   const after=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(before[0]-after[0],before[2]-after[2])>.1,JSON.stringify({before,after}));console.log(name,'native input movement',JSON.stringify({before,after}));
  }
  try{
   await p.goto(base+path,{waitUntil:'domcontentloaded'});await ready();await p.bringToFront();
   assert.equal((await snap()).enabled,false);assert.equal((await snap()).binauralEnabled,false);assert.deepEqual(hits,[]);
   await place('city-dusk');await openMusic();const texture=p.locator('#binauralToggle');assert.equal(await texture.getAttribute('aria-pressed'),'false');assert.match(await p.locator('#binauralNote').innerText(),/Headphones only/);await texture.scrollIntoViewIfNeeded();const tb=await texture.boundingBox();assert.ok(tb.width>=44&&tb.height>=(touch?44:36));await act(texture);assert.equal(await texture.getAttribute('aria-pressed'),'true');await closeMusic();await noTone();assert.deepEqual(hits,[]);assert.deepEqual(await p.evaluate(()=>window.__binauralTestTrace),[]);
   // A real denied master resume cannot start either the score or texture.
   await p.evaluate(()=>window.__binauralDenyResume=true);await openAudio();await act(p.locator('#gm_audio'));await wait(()=>document.querySelector('#audio').dataset.soundStatus==='unavailable');await closeSettings();await noTone();assert.deepEqual(hits,[]);assert.deepEqual(await p.evaluate(()=>window.__binauralTestTrace),[]);await p.evaluate(()=>window.__binauralDenyResume=false);
   await sound(true);assert.deepEqual(hits,[]);assert.equal((await snap()).activeSources,0);
   await p.evaluate(()=>window.__binauralSetupMonitor());
   // Actual offline WebAudio malicious-unity-gain diagnostic: the identical
   // production limiter curve must bound ALL samples, with no audible output.
   const ceiling=await p.evaluate(async()=>{const {binauralLimiterCurve,BINAURAL_TEXTURE}=await import('/js/city-ambient-music.mjs'),ctx=new OfflineAudioContext(2,16384,44100),m=ctx.createChannelMerger(2),limit=ctx.createWaveShaper();limit.curve=binauralLimiterCurve();m.connect(limit).connect(ctx.destination);[220,225].forEach((hz,i)=>{const o=ctx.createOscillator();o.frequency.value=hz;o.connect(m,0,i);o.start(0)});const out=await ctx.startRendering();return [0,1].map(i=>out.getChannelData(i).reduce((v,x)=>Math.max(v,Math.abs(x)),0));});assert.ok(ceiling.every(peak=>peak>0&&peak<.001),'actual native hard ceiling under unity input');console.log(name,'actual offline unity hard-ceiling',JSON.stringify(ceiling));
   await openMusic();assert.equal(await p.locator('#ambientToggle').getAttribute('aria-pressed'),'false');
   await p.locator('#ambientToggle').scrollIntoViewIfNeeded();await shot('controls');
   assert.equal(await p.locator('.ambient-credit').innerText(),'Made with ElevenMusic · Credits');
   const bounds=await p.locator('#ambientToggle').boundingBox();assert.ok(bounds.width>=44&&bounds.height>=(touch?44:36));
   await act(p.locator('#ambientToggle'));await closeMusic();
   let v=await waitTrack('city-dusk');console.log(name,'city actual',JSON.stringify(v));await noTone();assert.deepEqual(await p.evaluate(()=>window.__binauralTestTrace),[]);await walk();
   // Actual monument and beach zones from existing geometry, never guessed.
   await place('classical-plaza');v=await waitTrack('classical-plaza');console.log(name,'plaza actual',JSON.stringify(v));await shot('plaza');await waitTone('plaza');
   await openMusic();await texture.scrollIntoViewIfNeeded();await act(texture);await noTone();assert.equal((await snap()).binauralEnabled,false);await closeMusic();await waitTrack('classical-plaza');await noTone();
   await openMusic();await texture.scrollIntoViewIfNeeded();await act(texture);await act(texture);await noTone();await act(texture);await closeMusic();await waitTone('plaza re-enabled after rapid toggles');
   await place('harbor');v=await waitTrack('harbor');console.log(name,'harbor actual',JSON.stringify(v));await shot('harbor');await waitTone('harbor');
   // Native hidden page and real mono destination both suppress the pair;
   // the user must deliberately re-enable after stereo becomes available.
   // Headless Chromium keeps even background tabs visible. Feed the real
   // production visibility handler a controlled hidden/visible document
   // signal, and measure actual audio-thread stop/resume (no fake audio).
   await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});await noTone();assert.equal((await snap()).activeSources,0);
   await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await waitTrack('harbor');await waitTone('harbor after controlled visibility');
   await p.evaluate(()=>{window.__city.audio().AC.destination.channelCount=1;});await wait(()=>window.__cityAmbientMusic.snapshot().binauralBlocked);await noTone();assert.equal((await snap()).activeSources,1);assert.match(await p.locator('#binauralNote').textContent(),/stereo texture unavailable/);await p.evaluate(()=>{window.__city.audio().AC.destination.channelCount=2;});await noTone();
   await openMusic();await texture.scrollIntoViewIfNeeded();await act(texture);await act(texture);await closeMusic();await waitTone('harbor after mono recovery');
   // Real nearby beach citizen: use the existing safe placement helper,
   // then the actual USE/key interaction. Score ducks, tone stops in calm.
   const calmCitizen=await wait(()=>{
    const c=window.__city,e=window.__estate,all=window.__npcChat?.candidates?.()||[];
    for(const a of all.filter(a=>a.id.startsWith('beach-')&&e.beach.contains(a.x,a.z))){
     for(const [dx,dz] of [[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){
      const x=a.x+dx,z=a.z+dz;if(!e.beach.contains(x,z)||e.inLake(x,z)||all.some(v=>v!==a&&Math.hypot(v.x-x,v.z-z)<1.8)||c.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;
      if(window.__walkTo(x,z,a))return {id:a.id,name:a.name};
     }
    }return null;
   });const calm=await calmCitizen.jsonValue();await wait(n=>window.__city.P.near?.label==='Talk to '+n,calm.name);
   await waitTrack('harbor');await waitTone('before real calm chat');if(touch)await act(p.locator('#tUse'));else await p.keyboard.press('KeyE');
   const calmSheet=p.getByRole('dialog',{name:'Chat with a citizen'});await calmSheet.waitFor({state:'visible'});await wait(()=>{const a=window.__cityAmbientMusic.snapshot();return a.gain<.04&&a.activeSources>0&&window.__npcChatOpen;});await noTone();console.log(name,'actual calm chat stops texture',JSON.stringify({citizen:calm.id,state:await snap()}));await act(calmSheet.getByRole('button',{name:'Close chat'}));await calmSheet.waitFor({state:'hidden'});await waitTrack('harbor');await waitTone('harbor after calm chat');
   // Native radio handoff specifically while a real texture is audible.
   await openMusic();await act(music().locator('.mplay'));await wait(()=>window.__cityMusic.playing()&&window.__cityAmbientMusic.snapshot().status==='radio playing');await noTone();assert.equal((await snap()).activeSources,0);
   await act(music().locator('.mplay'));await closeMusic();await waitTrack('harbor');await waitTone('harbor after radio');
   // Active real native citywide INFAMOUS menu and local server initiation.
   await act(p.getByRole('button',{name:'Settings',exact:true}));
   await act(p.getByRole('tab',{name:'Destinations',exact:true}));await act(p.locator('[data-city-action="infamous"]'));
   await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();await act(p.getByRole('button',{name:'Become INFAMOUS',exact:true}));await wait(()=>window.__cityWanted.active);
   v=await waitTrack('pursuit');await noTone();console.log(name,'pursuit actual',JSON.stringify(v));await act(p.getByRole('button',{name:'Stand down',exact:true}));await wait(()=>!window.__cityWanted.active);
   await waitTrack('harbor');await waitTone('harbor after pursuit');await place('city-dusk');await waitTrack('city-dusk');await noTone();
   // Native chat sheet, no AI request: opening a real nearby NPC conversation
   // lowers the independent score bus while leaving city master enabled.
   await wait(()=>{const c=window.__city,all=window.__npcChat?.candidates?.()||[],a=all.find(x=>x.id==='dex');if(!a||!c.P.onGround)return false;
    for(const [dx,dz] of [[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){const x=a.x+dx,z=a.z+dz;if(all.some(v=>v!==a&&Math.hypot(v.x-x,v.z-z)<1.8)||c.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;if(window.__walkTo(x,z,a))return true;}return false;});
   await wait(()=>window.__city.P.near?.label==='Talk to Dex');
   if(touch)await act(p.locator('#tUse'));else await p.keyboard.press('KeyE');
   const sheet=p.getByRole('dialog',{name:'Chat with a citizen'});await sheet.waitFor({state:'visible'});
   await wait(()=>{const a=window.__cityAmbientMusic.snapshot();return a.status==='playing'&&a.gain<.04&&a.activeSources>0&&window.__city.soundOn()&&window.__npcChatOpen;});await noTone();console.log(name,'chat duck',JSON.stringify(await snap()));
   await act(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});
   await wait(()=>window.__cityAmbientMusic.snapshot().gain>.12);
   // Radio uses a local original cue fixture exclusively in this test. The
   // actual radio UI must immediately release the separate ambient sources.
   await openMusic();
   const slider=p.locator('#ambientVolume');await slider.scrollIntoViewIfNeeded();const sliderBox=await slider.boundingBox();assert.ok(sliderBox&&sliderBox.width>100);
   const sx=sliderBox.x+sliderBox.width*.75,sy=sliderBox.y+sliderBox.height/2;
   if(touch)await p.touchscreen.tap(sx,sy);else await p.mouse.click(sx,sy);
   await wait(()=>window.__cityAmbientMusic.snapshot().volume>.25&&window.__cityAmbientMusic.snapshot().gain>.24);
   assert.ok((await snap()).volume<=.45);assert.equal(await p.evaluate(()=>window.__city.soundOn()),true);
   const sx2=sliderBox.x+sliderBox.width*.40;
   if(touch)await p.touchscreen.tap(sx2,sy);else await p.mouse.click(sx2,sy);
   await wait(()=>{const a=window.__cityAmbientMusic.snapshot();return a.volume>=.13&&a.volume<=.23&&a.gain<.24;});
   console.log(name,'native independent slider',JSON.stringify(await snap()));
   await act(music().locator('.mplay'));await wait(()=>window.__ambientRadioTrace.some(x=>x.readyState>=2&&!x.paused));
   await wait(()=>window.__cityMusic.playing()&&window.__cityAmbientMusic.snapshot().activeSources===0&&window.__cityAmbientMusic.snapshot().status==='radio playing');
   assert.ok(audio.includes('radio'));
   await act(music().locator('.mplay'));await wait(()=>!window.__cityMusic.playing());await closeMusic();await waitTrack('city-dusk');
   await place('harbor');await waitTrack('harbor');await waitTone('before city mute');await sound(false);await wait(()=>window.__cityAmbientMusic.snapshot().activeSources===0&&window.__cityAmbientMusic.snapshot().status==='city sound off');await noTone();assert.equal((await snap()).enabled,true);
   assert.equal((await snap()).status,'city sound off');
   // Missing local asset: no broken audio, no external/provider fallback.
   missing=true;await sound(true);await wait(()=>window.__cityAmbientMusic.snapshot().status==='unavailable');
   assert.equal((await snap()).activeSources,0);assert.equal((await snap()).decodedBuffers,0);await noTone();
   await openMusic();await act(p.locator('#ambientToggle'));await closeMusic();assert.equal((await snap()).enabled,false);
   const trace=await p.evaluate(()=>window.__ambientTestTrace);
   assert.ok(trace.filter(x=>x.kind==='start').length>=6);assert.ok(trace.filter(x=>x.kind==='start').every(x=>x.state==='running'&&x.peak>.01&&x.channels===2));
   for(const track of ['city-dusk','classical-plaza','harbor','pursuit'])assert.ok(hits.includes('/assets/ambient-music/'+track+'.mp3'),track);
   assert.deepEqual(errors,[]);
   const textureTrace=await p.evaluate(()=>window.__binauralTestTrace);assert.ok(textureTrace.filter(x=>x.kind==='stereo').length>=4);assert.equal(textureTrace.filter(x=>x.kind==='start').length,textureTrace.filter(x=>x.kind==='stop').length);assert.equal(textureTrace.filter(x=>x.kind==='start').length,2*textureTrace.filter(x=>x.kind==='stereo').length);
   await wait(()=>{const r=window.__binauralPeakReports();return r.length>0&&r.every(x=>x.pre?.blocks>0&&x.post?.blocks>0&&x.stopped===2&&!x.missing);});const samplePeaks=await p.evaluate(()=>window.__binauralPeakReports());assert.ok(samplePeaks.some(x=>x.post.nonzero>0));assert.ok(samplePeaks.every(x=>x.pre.peak.every(pk=>pk<=.000901)&&x.post.peak.every(pk=>pk<.001)),'continuous actual sample peak invariant for every start, stop and resume '+JSON.stringify(samplePeaks));console.log(name,'continuous actual sample peaks',JSON.stringify(samplePeaks));
   console.log(name,'audio graph and controls verified',JSON.stringify({hits,trace,textureTrace,radio:audio.length,final:await snap()}));
  }catch(e){console.log(name,'diagnostic',JSON.stringify({hits,audio,errors,state:await snap().catch(()=>null),texture:await p.evaluate(()=>({trace:window.__binauralTestTrace,signal:window.__binauralTestMeasure(),allPeaks:window.__binauralPeakReports()})).catch(()=>null),city:await p.evaluate(()=>({mode:window.__city?.getMode?.(),p:window.__city?.P?.pos?.toArray(),wanted:window.__cityWanted?.active,chat:window.__npcChatOpen,cityScene:window.__cityScene,near:window.__city?.P?.near?.label,sound:window.__city?.soundOn?.(),hidden:document.hidden})).catch(()=>null)}));await shot('failure').catch(()=>{});throw e;}
  finally{await c.close();}
 }
}finally{await browser.close();cleanPeak();}

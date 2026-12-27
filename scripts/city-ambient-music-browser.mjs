// Actual public city, authentic input, actual decoded four local files and
// native WebAudio analyser. Debug walk-to is the existing game placement
// helper for different world districts, never a mocked zone or audio graph.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]).origin,out=process.argv[3];
if(out)fs.mkdirSync(out,{recursive:true});
const radioFixture=fs.readFileSync(new URL('../client/assets/ambient-music/city-dusk.mp3',import.meta.url));
const snaps=new Map(['/data.js','/burned.js','/launchpad.js'].map(p=>[p,fs.readFileSync(new URL('../client'+p,import.meta.url))]));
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
  await c.addInitScript(()=>{
   const nativeStart=AudioBufferSourceNode.prototype.start,nativeStop=AudioBufferSourceNode.prototype.stop;
   const trace=window.__ambientTestTrace=[],owned=new WeakSet();
   const mediaPlay=HTMLMediaElement.prototype.play;window.__ambientRadioTrace=[];
   HTMLMediaElement.prototype.play=function(...args){
    if(this.src.endsWith('/__ambient-radio-test.mp3'))this.addEventListener('playing',()=>window.__ambientRadioTrace.push({readyState:this.readyState,paused:this.paused,currentTime:this.currentTime}),{once:true});
    return mediaPlay.apply(this,args);
   };
   AudioBufferSourceNode.prototype.start=function(...args){const ret=nativeStart.apply(this,args);if(this.buffer?.duration>59&&this.buffer?.duration<61&&this.buffer?.numberOfChannels===2){owned.add(this);let peak=0;const ch=this.buffer.getChannelData(0);for(let i=0;i<ch.length;i+=32)peak=Math.max(peak,Math.abs(ch[i]));trace.push({kind:'start',channels:this.buffer.numberOfChannels,duration:this.buffer.duration,peak,length:this.buffer.length,sampleRate:this.buffer.sampleRate,state:this.context.state,at:performance.now()});}return ret;};
   AudioBufferSourceNode.prototype.stop=function(...args){const ret=nativeStop.apply(this,args);if(owned.has(this))trace.push({kind:'stop',at:performance.now()});return ret;};
  });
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
   assert.equal((await snap()).enabled,false);assert.deepEqual(hits,[]);
   await place('city-dusk');await sound(true);assert.deepEqual(hits,[]);assert.equal((await snap()).activeSources,0);
   await openMusic();assert.equal(await p.locator('#ambientToggle').getAttribute('aria-pressed'),'false');
   await p.locator('#ambientToggle').scrollIntoViewIfNeeded();await shot('controls');
   assert.equal(await p.locator('.ambient-credit').innerText(),'Made with ElevenMusic · Credits');
   const bounds=await p.locator('#ambientToggle').boundingBox();assert.ok(bounds.width>=44&&bounds.height>=(touch?44:36));
   await act(p.locator('#ambientToggle'));await closeMusic();
   let v=await waitTrack('city-dusk');console.log(name,'city actual',JSON.stringify(v));await walk();
   // Actual monument and beach zones from existing geometry, never guessed.
   await place('classical-plaza');v=await waitTrack('classical-plaza');console.log(name,'plaza actual',JSON.stringify(v));await shot('plaza');
   await place('harbor');v=await waitTrack('harbor');console.log(name,'harbor actual',JSON.stringify(v));await shot('harbor');
   // Active real native citywide INFAMOUS menu and local server initiation.
   await place('city-dusk');await act(p.getByRole('button',{name:'Settings',exact:true}));
   await act(p.getByRole('tab',{name:'Destinations',exact:true}));await act(p.locator('[data-city-action="infamous"]'));
   await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();await act(p.getByRole('button',{name:'Become INFAMOUS',exact:true}));await wait(()=>window.__cityWanted.active);
   v=await waitTrack('pursuit');console.log(name,'pursuit actual',JSON.stringify(v));await act(p.getByRole('button',{name:'Stand down',exact:true}));await wait(()=>!window.__cityWanted.active);
   await waitTrack('city-dusk');
   // Native chat sheet, no AI request: opening a real nearby NPC conversation
   // lowers the independent score bus while leaving city master enabled.
   await wait(()=>{const c=window.__city,all=window.__npcChat?.candidates?.()||[],a=all.find(x=>x.id==='dex');if(!a||!c.P.onGround)return false;
    for(const [dx,dz] of [[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){const x=a.x+dx,z=a.z+dz;if(all.some(v=>v!==a&&Math.hypot(v.x-x,v.z-z)<1.8)||c.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;if(window.__walkTo(x,z,a))return true;}return false;});
   await wait(()=>window.__city.P.near?.label==='Talk to Dex');
   if(touch)await act(p.locator('#tUse'));else await p.keyboard.press('KeyE');
   const sheet=p.getByRole('dialog',{name:'Chat with a citizen'});await sheet.waitFor({state:'visible'});
   await wait(()=>{const a=window.__cityAmbientMusic.snapshot();return a.status==='playing'&&a.gain<.04&&a.activeSources>0&&window.__city.soundOn()&&window.__npcChatOpen;});console.log(name,'chat duck',JSON.stringify(await snap()));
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
   await sound(false);await wait(()=>window.__cityAmbientMusic.snapshot().activeSources===0&&window.__cityAmbientMusic.snapshot().status==='city sound off');assert.equal((await snap()).enabled,true);
   assert.equal((await snap()).status,'city sound off');
   // Missing local asset: no broken audio, no external/provider fallback.
   missing=true;await sound(true);await wait(()=>window.__cityAmbientMusic.snapshot().status==='unavailable');
   assert.equal((await snap()).activeSources,0);assert.equal((await snap()).decodedBuffers,0);
   await openMusic();await act(p.locator('#ambientToggle'));await closeMusic();assert.equal((await snap()).enabled,false);
   const trace=await p.evaluate(()=>window.__ambientTestTrace);
   assert.ok(trace.filter(x=>x.kind==='start').length>=6);assert.ok(trace.filter(x=>x.kind==='start').every(x=>x.state==='running'&&x.peak>.01&&x.channels===2));
   for(const track of ['city-dusk','classical-plaza','harbor','pursuit'])assert.ok(hits.includes('/assets/ambient-music/'+track+'.mp3'),track);
   assert.deepEqual(errors,[]);
   console.log(name,'audio graph and controls verified',JSON.stringify({hits,trace,radio:audio.length,final:await snap()}));
  }catch(e){console.log(name,'diagnostic',JSON.stringify({hits,audio,errors,state:await snap().catch(()=>null),city:await p.evaluate(()=>({mode:window.__city?.getMode?.(),p:window.__city?.P?.pos?.toArray(),wanted:window.__cityWanted?.active,chat:window.__npcChatOpen,cityScene:window.__cityScene,near:window.__city?.P?.near?.label,sound:window.__city?.soundOn?.(),hidden:document.hidden})).catch(()=>null)}));await shot('failure').catch(()=>{});throw e;}
  finally{await c.close();}
 }
}finally{await browser.close();}

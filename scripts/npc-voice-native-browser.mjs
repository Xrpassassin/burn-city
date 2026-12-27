// Actual city entry, native USE/tap and chat form, with test-only mocked reply
// and local silent MP3 (NOT voice, NOT a committed/released asset). No provider.
// node scripts/npc-voice-native-browser.mjs http://127.0.0.1:PORT /tmp/silence.mp3 7.56
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {NPC_VOICE_PROFILES,voiceClipKey} from '../client/js/npc-voice-catalog.mjs';
const base=new URL(process.argv[2]).origin,bytes=readFileSync(process.argv[3]),seconds=Number(process.argv[4]);
const p=NPC_VOICE_PROFILES.find(p=>p.id==='dex'),line=p.lines[1],binding={provider:'elevenlabs',modelId:'isolated-test-only',providerVoiceId:'isolated-test-only',settingsRevision:'silence-only',language:'en',format:'mp3'};
const row={npcId:p.id,...line,binding,...await voiceClipKey(p.id,line.cue,binding,webcrypto),contentHash:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,seconds,reviewed:true};
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(path=>[path,readFileSync(new URL('../client'+path,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const cases=[['desktop',960,640,false],['phone',390,844,true]];
try{for(const [name,w,h,touch] of cases){
 if(process.env.NPC_VOICE_NATIVE_ONLY&&name!==process.env.NPC_VOICE_NATIVE_ONLY)continue;
 const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 let packMode='fixture',hits=0,imports=0,requests=[],freeReply=false,late=false,holdRelease=null;
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
  if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});
  if(u.pathname==='/js/npc-voice-reviewed.mjs'){imports++;if(packMode==='empty')return r.fulfill({status:200,contentType:'text/javascript',body:'export const REVIEWED_NPC_VOICE_ROWS=[];'});return r.fulfill({status:200,contentType:'text/javascript',body:`export const REVIEWED_NPC_VOICE_ROWS=${JSON.stringify([row])};`});}
  if(u.pathname===row.path){hits++;assert.equal(r.request().method(),'GET');assert.equal(u.search,'');assert.equal(r.request().headers()['authorization'],undefined);return r.fulfill({status:200,contentType:'audio/mpeg',body:bytes});}
  if(u.pathname==='/api/npcs/chat'){const parsed=JSON.parse(r.request().postData());requests.push(parsed.npcId);assert.equal(parsed.npcId,p.id);const reply=freeReply?'A completely different public sentence.':line.text;if(late)await new Promise(resolve=>holdRelease=resolve);return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,npc:{id:p.id,name:'Dex'},reply,ai:false})});}
  return r.continue();
 });
 // Read-only observations of native Web Audio graph and trusted input, not
 // replacing decode/playback. Silence is identified by its measured duration.
 await ctx.addInitScript(({seconds})=>{
  let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296};
  const edges=new WeakMap(),started=new WeakSet(),trace=[];window.__voiceTestTrace=trace;
  const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(dst,...a){edges.set(this,dst);return connect.call(this,dst,...a)};
  const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start=function(...a){const ret=start.apply(this,a);if(this.buffer&&Math.abs(this.buffer.duration-seconds)<.15){started.add(this);const gain=edges.get(this);trace.push({kind:'start',duration:this.buffer.duration,channels:this.buffer.numberOfChannels,gain:gain?.gain?.value,master:edges.get(gain)===window.__city?.audio?.().master,running:this.context.state==='running',at:performance.now()});}return ret;};
  AudioBufferSourceNode.prototype.stop=function(...a){const ret=stop.apply(this,a);if(started.has(this))trace.push({kind:'stop',at:performance.now(),soundOn:window.__city?.soundOn?.(),menu:!!document.querySelector('#bcGameMenu.vis')});return ret;};
 },{seconds});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const press=locator=>touch?locator.tap():locator.click();const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});
 const trace=()=>page.evaluate(()=>window.__voiceTestTrace);
 const starts=()=>page.evaluate(()=>window.__voiceTestTrace.filter(e=>e.kind==='start').length);
 const stops=()=>page.evaluate(()=>window.__voiceTestTrace.filter(e=>e.kind==='stop').length);
 const ready=()=>page.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__npcChatStarted&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 const path='/?q=low&synccompile=1&mode=explore&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.85&citysrv='+encodeURIComponent(base);
 async function open(){
  await page.waitForFunction(()=>{const c=window.__city,all=window.__npcChat.candidates(),a=all.find(p=>p.id==='dex');if(!a||!c.P.onGround)return false;
   for(const [dx,dz] of [[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){const x=a.x+dx,z=a.z+dz;if(all.some(v=>v!==a&&Math.hypot(v.x-x,v.z-z)<1.8)||c.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;if(window.__walkTo(x,z,a))return true;}return false;
  },null,{timeout:60000});
  await page.waitForFunction(()=>window.__city.P.near?.label==='Talk to Dex',null,{timeout:20000});
  if(touch)await page.locator('#tUse').tap();else await page.keyboard.press('KeyE');
  await sheet.waitFor({state:'visible',timeout:10000});assert.equal(await sheet.locator('.npcc-who b').textContent(),'Dex');
 }
 async function send(text){const before=await sheet.locator('.npcc-m.npc:not(.npcc-typing)').count();await sheet.locator('input').fill(text);await press(sheet.locator('button[type=submit]'));if(late)return;
  await page.waitForFunction(n=>document.querySelectorAll('#npcChat .npcc-m.npc:not(.npcc-typing)').length>n,before,{timeout:20000});
  assert.equal(await sheet.locator('.npcc-m.npc').last().textContent(),freeReply?'A completely different public sentence.':line.text);
 }
 async function close(){await press(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});}
 async function sound(on){
  // Existing real sound control if exposed, otherwise its native settings proxy.
  const audio=page.locator('#audio');const direct=await audio.evaluate(e=>{const b=e.getBoundingClientRect(),p=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.width>0&&b.height>0&&!!p&&e.contains(p);});
  let accessible=direct;
  if(!accessible&&await page.locator('#moreBtn').isVisible()){await press(page.locator('#moreBtn'));accessible=await audio.evaluate(e=>{const b=e.getBoundingClientRect(),p=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.width>0&&b.height>0&&!!p&&e.contains(p);});if(!accessible)await press(page.locator('#moreBtn'));}
  if(accessible)await press(audio);else{await press(page.locator('#bcMenuGear'));await press(page.locator('#gmTab-audio'));await press(page.locator('#gm_audio'));await press(page.locator('#gmClose'));}
  await page.waitForFunction(on=>window.__city.soundOn()===on,on,{timeout:10000});
 }
 try{
  await page.goto(base+path,{waitUntil:'domcontentloaded'});await ready();assert.equal(await page.evaluate(()=>window.__city.soundOn()),false);
  await open();await send('Muted fixture question');assert.equal(hits,0);assert.equal(imports,0);assert.equal(await starts(),0);await close();
  await sound(true);await open();await send('Approved line fixture question');await page.waitForFunction(()=>window.__voiceTestTrace.some(e=>e.kind==='start'),null,{timeout:20000});
  assert.equal(hits,1);assert.equal(imports,1);assert.equal(await starts(),1);const first=(await trace()).find(e=>e.kind==='start');assert.ok(first.master&&first.running&&first.channels===1&&Math.abs(first.gain-.8)<.001);
  await close();await page.waitForFunction(()=>window.__voiceTestTrace.some(e=>e.kind==='stop'),null,{timeout:10000});assert.equal(await stops(),1);assert.ok((await trace()).find(e=>e.kind==='stop').at-first.at<first.duration*1000,'close interrupted live source before natural ending');
  await open();await send('Same exact reviewed line again');await page.waitForFunction(()=>window.__voiceTestTrace.filter(e=>e.kind==='start').length===2,null,{timeout:20000});assert.equal(hits,1,'verified bytes reused without second request');
  await sound(false);await page.waitForFunction(()=>window.__voiceTestTrace.filter(e=>e.kind==='stop').length===2,null,{timeout:10000});
  assert.equal(await page.evaluate(()=>window.__city.soundOn()),false);const events=await trace(),s2=events.filter(e=>e.kind==='start')[1],e2=events.filter(e=>e.kind==='stop')[1];assert.ok(e2.at-s2.at<s2.duration*1000,'mute or settings interruption occurred during actual source playback');if(await sheet.isVisible())await close();
  await sound(true);await open();freeReply=true;await send('Unknown dialogue');assert.equal(await starts(),2);assert.equal(hits,1);freeReply=false;
  late=true;await send('Late approved line');await page.waitForFunction(()=>document.querySelector('#npcChat .npcc-typing'),null,{timeout:10000});await close();assert.ok(holdRelease);holdRelease();late=false;
  await page.waitForFunction(()=>window.__npcChat.state.lastReply==='Nice day for a hike.'&&!document.querySelector('#npcChat .npcc-typing'),null,{timeout:15000});assert.equal(await starts(),2);assert.equal(hits,1);
  console.log(name,'actual native optional fixture graph',JSON.stringify({trace:await trace(),requests:requests.length,assetGets:hits,manifestGets:imports}));
  // Explicit rollback and test-only empty manifest are separately checked in ordinary
  // entry. No game voice bytes are served for either. Reuse browser context;
  // stored sound preference requires the real gesture before new audio.
  packMode='empty';await page.goto(base+path,{waitUntil:'domcontentloaded'});await ready();await open();await page.waitForFunction(()=>window.__city.soundOn(),null,{timeout:10000});await send('No actual pack installed');await page.waitForTimeout(1000);assert.equal(await starts(),0);assert.equal(hits,1);assert.equal(imports,2);await close();
  await page.goto(base+path+'&npcvoice=0',{waitUntil:'domcontentloaded'});await ready();await open();await page.waitForFunction(()=>window.__city.soundOn(),null,{timeout:10000});await send('City with explicit rollback');await page.waitForTimeout(1000);assert.equal(await starts(),0);assert.equal(hits,1);assert.equal(imports,2);await close();
  assert.deepEqual(errors,[]);console.log(name,'empty fixture and rollback no playback or audio asset load');
 }catch(e){console.log(name,'diagnostic',JSON.stringify({errors,hits,imports,requests,trace:await trace().catch(()=>[]),state:await page.evaluate(()=>({sound:window.__city?.soundOn?.(),near:window.__city?.P?.near?.label,npc:window.__npcChat?.state})).catch(()=>null)}));throw e;}
 finally{await ctx.close();}
}}finally{await browser.close();}

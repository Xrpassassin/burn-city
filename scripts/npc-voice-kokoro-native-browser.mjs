// Actual city entry with native chat gestures and a test-only exact public reply.
// The real approved manifest and static files are fetched, hashed and decoded
// by Chromium on ordinary entry. Only the separate empty-pack check is mocked.
// node scripts/npc-voice-kokoro-native-browser.mjs http://127.0.0.1:PORT
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {NPC_VOICE_PROFILES,voiceClipKey} from '../client/js/npc-voice-catalog.mjs';
const base=new URL(process.argv[2]).origin;
const raw=JSON.parse(readFileSync(new URL('../docs/npc-voice-kokoro-candidate.json',import.meta.url)));
assert.equal(raw.length,8);assert.ok(raw.every(r=>r.reviewed===false));
const {REVIEWED_NPC_VOICE_ROWS}=await import('../client/js/npc-voice-reviewed.mjs');
assert.deepEqual(REVIEWED_NPC_VOICE_ROWS,raw.map(r=>({...r,reviewed:true})));
const row=REVIEWED_NPC_VOICE_ROWS.find(r=>r.npcId==='dex'&&r.cue==='wind-farm');
const p=NPC_VOICE_PROFILES.find(p=>p.id===row.npcId),line=p.lines.find(l=>l.cue===row.cue),seconds=row.seconds;
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(path=>[path,readFileSync(new URL('../client'+path,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const cases=[['desktop',960,640,false],['phone',390,844,true]];
try{for(const [name,w,h,touch] of cases){
 if(process.env.NPC_VOICE_NATIVE_ONLY&&name!==process.env.NPC_VOICE_NATIVE_ONLY)continue;
 const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 let packMode='approved',hits=0,imports=0,requests=[],freeReply=false,late=false,holdRelease=null;
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
  if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});
  if(u.pathname==='/js/npc-voice-reviewed.mjs'){imports++;if(packMode==='empty')return r.fulfill({status:200,contentType:'text/javascript',body:'export const REVIEWED_NPC_VOICE_ROWS=[];'});return r.continue();}
  if(u.pathname===row.path){hits++;assert.equal(r.request().method(),'GET');assert.equal(u.search,'');assert.equal(r.request().headers()['authorization'],undefined);return r.continue();}
  if(u.pathname==='/api/npcs/chat'){const parsed=JSON.parse(r.request().postData());requests.push(parsed.npcId);assert.equal(parsed.npcId,p.id);const reply=freeReply?'A completely different public sentence.':line.text;if(late)await new Promise(resolve=>holdRelease=resolve);return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,npc:{id:p.id,name:'Dex'},reply,ai:false})});}
  return r.continue();
 });
 // Read-only observations of native Web Audio graph and trusted input, not
 // replacing decode/playback. Speech is identified by its measured duration and nonzero audio energy.
 await ctx.addInitScript(({seconds})=>{
  let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296};
  const edges=new WeakMap(),started=new WeakSet(),trace=[];window.__voiceTestTrace=trace;addEventListener('bc:navigation-open',e=>{if(e.detail?.id==='settings')trace.push({kind:'settings-open',at:performance.now()});});
  const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(dst,...a){edges.set(this,dst);return connect.call(this,dst,...a)};
  const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start=function(...a){const ret=start.apply(this,a);if(this.buffer&&Math.abs(this.buffer.duration-seconds)<.15){started.add(this);const gain=edges.get(this);trace.push({kind:'start',duration:this.buffer.duration,channels:this.buffer.numberOfChannels,peak:this.buffer.getChannelData(0).reduce((m,x)=>Math.max(m,Math.abs(x)),0),gain:gain?.gain?.value,master:edges.get(gain)===window.__city?.audio?.().master,running:this.context.state==='running',at:performance.now(),audioTime:this.context.currentTime,caption:document.querySelector('#npcChat .npcc-m.npc:not(.npcc-typing):last-of-type')?.textContent});const action=window.__voiceFixtureAction;window.__voiceFixtureAction=null;if(action){const point=e=>{const b=e?.getBoundingClientRect(),p=b&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b?.width>0&&b.height>0&&p&&e.contains(p)?{x:b.x+b.width/2,y:b.y+b.height/2,id:e.id||'close'}:null;};const target=action==='close'?point(document.querySelector('#npcChat .npcc-x')):point(document.getElementById('audio'))||point(document.getElementById('bcMenuGear'));if(target)window.__voiceFixtureInput(target).catch(console.error);else trace.push({kind:'missing-native-target',action});}}return ret;};
  AudioBufferSourceNode.prototype.stop=function(...a){const ret=stop.apply(this,a);if(started.has(this))trace.push({kind:'stop',at:performance.now(),audioTime:this.context.currentTime,soundOn:window.__city?.soundOn?.(),menu:!!document.querySelector('#bcGameMenu.on,#bcGameMenu.vis')});return ret;};
 },{seconds});
 const actionResults=[];
 await ctx.exposeBinding('__voiceFixtureInput',async({page},target)=>{assert.ok(Number.isFinite(target.x)&&Number.isFinite(target.y));if(touch)await page.touchscreen.tap(target.x,target.y);else await page.mouse.click(target.x,target.y);actionResults.push(target);});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const press=locator=>touch?locator.tap():locator.click();const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});
 const waitStart=n=>page.waitForFunction(n=>window.__voiceTestTrace.filter(e=>e.kind==='start').length===n,n,{timeout:20000,polling:25});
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
 async function send(text,wait=true){const before=await sheet.locator('.npcc-m.npc:not(.npcc-typing)').count();await sheet.locator('input').fill(text);await press(sheet.locator('button[type=submit]'));if(late||!wait)return;
  await page.waitForFunction(n=>document.querySelectorAll('#npcChat .npcc-m.npc:not(.npcc-typing)').length>n,before,{timeout:20000});
  assert.equal(await sheet.locator('.npcc-m.npc').last().textContent(),freeReply?'A completely different public sentence.':line.text);
 }
 async function close(){await press(sheet.getByRole('button',{name:'Close chat'}));await sheet.waitFor({state:'hidden'});}
 async function sound(on,preopened=false){
  if(preopened){await press(page.locator('#gmTab-audio'));await press(page.locator('#gm_audio'));await press(page.locator('#gmClose'));await page.waitForFunction(on=>window.__city.soundOn()===on,on,{timeout:10000});return;}
  // Existing real sound control if exposed, otherwise its native settings proxy.
  const audio=page.locator('#audio');const direct=await audio.evaluate(e=>{const b=e.getBoundingClientRect(),p=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.width>0&&b.height>0&&!!p&&e.contains(p);});
  let accessible=direct;
  if(!accessible&&await page.locator('#moreBtn').isVisible()){await press(page.locator('#moreBtn'));accessible=await audio.evaluate(e=>{const b=e.getBoundingClientRect(),p=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.width>0&&b.height>0&&!!p&&e.contains(p);});if(!accessible)await press(page.locator('#moreBtn'));}
  if(accessible&&!preopened)await press(audio);else{if(!preopened)await press(page.locator('#bcMenuGear'));await press(page.locator('#gmTab-audio'));await press(page.locator('#gm_audio'));await press(page.locator('#gmClose'));}
  await page.waitForFunction(on=>window.__city.soundOn()===on,on,{timeout:10000});
 }
 try{
  await page.goto(base+path,{waitUntil:'domcontentloaded'});await ready();assert.equal(await page.evaluate(()=>window.__city.soundOn()),false);
  await open();await send('Muted fixture question');assert.equal(hits,0);assert.equal(imports,0);assert.equal(await starts(),0);await close();
  await sound(true);await open();await page.evaluate(()=>window.__voiceFixtureAction='close');await send('Approved line fixture question',false);await waitStart(1);
  // The observed speech start provides the post-caption button rectangle to
  // a real CDP input gesture. No page click, injected event or audio mutation.
  await sheet.waitFor({state:'hidden'});
  assert.equal(hits,1);assert.equal(imports,1);assert.equal(await starts(),1);const first=(await trace()).find(e=>e.kind==='start');assert.ok(first.master&&first.running&&first.channels===1&&first.peak>.01&&first.peak<=1&&first.caption===line.text&&Math.abs(first.gain-.8)<.001);
  await page.waitForFunction(()=>window.__voiceTestTrace.some(e=>e.kind==='stop'),null,{timeout:10000});assert.equal(await stops(),1);assert.ok((await trace()).find(e=>e.kind==='stop').audioTime-first.audioTime<first.duration,'close interrupted live source before natural ending');
  await open();await page.evaluate(()=>window.__voiceFixtureAction='mute');await send('Same exact reviewed line again',false);await waitStart(2);
  await page.waitForFunction(()=>window.__voiceTestTrace.filter(e=>e.kind==='stop').length===2,null,{timeout:10000});assert.equal(actionResults.length,2);assert.equal(hits,1,'verified bytes reused without second request');
  if(actionResults[1].id!=='audio')await sound(false,true);else await page.waitForFunction(()=>window.__city.soundOn()===false,null,{timeout:10000});await page.waitForFunction(()=>window.__voiceTestTrace.filter(e=>e.kind==='stop').length===2,null,{timeout:10000});
  assert.equal(await page.evaluate(()=>window.__city.soundOn()),false);const events=await trace(),s2=events.filter(e=>e.kind==='start')[1],e2=events.filter(e=>e.kind==='stop')[1];assert.ok(e2.audioTime-s2.audioTime<s2.duration,'mute or settings interruption occurred during actual source playback');if(await sheet.isVisible())await close();
  await sound(true);await open();freeReply=true;await send('Unknown dialogue');assert.equal(await starts(),2);assert.equal(hits,1);freeReply=false;
  late=true;await send('Late approved line');await page.waitForFunction(()=>document.querySelector('#npcChat .npcc-typing'),null,{timeout:10000});await close();assert.ok(holdRelease);holdRelease();late=false;
  await page.waitForFunction(expected=>window.__npcChat.state.lastReply===expected&&!document.querySelector('#npcChat .npcc-typing'),line.text,{timeout:15000});assert.equal(await starts(),2);assert.equal(hits,1);
  console.log(name,'actual ordinary-city approved static speech graph',JSON.stringify({trace:await trace(),requests:requests.length,assetGets:hits,manifestGets:imports}));
  // Explicit rollback and test-only empty manifest are separately checked in ordinary
  // entry. No game voice bytes are served for either. Reuse browser context;
  // stored sound preference requires the real gesture before new audio.
  packMode='empty';await page.goto(base+path,{waitUntil:'domcontentloaded'});await ready();await open();await page.waitForFunction(()=>window.__city.soundOn(),null,{timeout:10000});await send('Test-only empty pack');await page.waitForTimeout(1000);assert.equal(await starts(),0);assert.equal(hits,1);assert.equal(imports,2);await close();
  await page.goto(base+path+'&npcvoice=0',{waitUntil:'domcontentloaded'});await ready();await open();await page.waitForFunction(()=>window.__city.soundOn(),null,{timeout:10000});await send('City with explicit rollback');await page.waitForTimeout(1000);assert.equal(await starts(),0);assert.equal(hits,1);assert.equal(imports,2);await close();
  assert.deepEqual(errors,[]);console.log(name,'empty fixture and rollback no playback or audio asset load');
 }catch(e){console.log(name,'diagnostic',JSON.stringify({errors,hits,imports,requests,trace:await trace().catch(()=>[]),actionResults,state:await page.evaluate(()=>({sound:window.__city?.soundOn?.(),near:window.__city?.P?.near?.label,npc:window.__npcChat?.state})).catch(()=>null)}));throw e;}
 finally{await ctx.close();}
}}finally{await browser.close();}

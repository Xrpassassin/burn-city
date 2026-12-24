// Actual city Audio settings, with output muted and media requests blocked.
// Controlled AudioContext acceptance/rejection and a held completion exercise UI races.
import {chromium} from 'playwright';import fs from 'node:fs';import assert from 'node:assert/strict';
const base=process.argv[2]||'http://127.0.0.1:8497',out=process.argv[3];if(out)fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--mute-audio']});
try{
if(!process.env.GM_AUDIO_REMEMBERED_ONLY)for(const [name,w,h,mobile] of [['portrait',375,667,true],['landscape',568,320,true],['desktop',960,640,false]]){
 if(process.env.GM_AUDIO_VIEWPORTS&&!process.env.GM_AUDIO_VIEWPORTS.split(',').includes(name))continue;
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 const media=[],metadata=[];
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/music/playlist.json'){metadata.push(u.pathname);return r.fulfill({status:200,contentType:'application/json',body:'[]'})}
  if(r.request().resourceType()==='media'||/music\//.test(u.pathname)){media.push(u.pathname);return r.abort()}return u.origin===base?r.continue():r.abort()});
 await c.addInitScript(()=>{
   const A=window.AudioContext||window.webkitAudioContext,nativeResume=A.prototype.resume;
   window.__audioMode='reject';window.__audioGates=[];
   A.prototype.resume=function(){
     const allowed=window.__audioMode==='allow';
     // Successful case uses the actual browser AudioContext while output stays
     // muted. In the rejected case never resume the context at all.
     const result=allowed?nativeResume.call(this):null; if(result)result.catch(()=>{});
     return new Promise((resolve,reject)=>window.__audioGates.push(()=>allowed?result.then(resolve,reject):reject(new DOMException('Controlled resume rejection','NotAllowedError'))));
   };
 });
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const act=async l=>mobile?l.tap():l.click();
 const shot=async tag=>{if(out)await p.screenshot({path:out+'/'+name+'-'+tag+'.png',timeout:60000})};
 const ready=()=>p.waitForFunction(()=>window.__bcMenu&&window.__ready&&document.querySelector('#loader.done'),null,{timeout:90000});
 const status=()=>p.evaluate(()=>({checked:document.querySelector('#gm_audio').checked,pressed:document.querySelector('#audio').getAttribute('aria-pressed'),status:document.querySelector('[data-id=audio]').dataset.audioState,chip:document.querySelector('#gmAudioState-audio').textContent,stored:localStorage.getItem('bc_sound'),on:window.__city.audio().on,context:window.__city.audio().AC?.state||null,gates:window.__audioGates.length}));
 // Playwright's waitForFunction takes argument before options.
 const wait=s=>p.waitForFunction(s=>document.querySelector('[data-id=audio]').dataset.audioState===s,s,{timeout:12000});
 const release=()=>p.evaluate(()=>{if(!window.__audioGates.length)throw Error('No controlled resume pending');window.__audioGates.shift()()});
 const selectAudio=async()=>{await act(p.locator('#bcMenuGear'));await act(p.locator('#gmTab-audio'));await p.waitForFunction(()=>document.querySelector('#bcGameMenu.vis #gmPane-audio:not([hidden])'))};
 try{
  await p.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1',{waitUntil:'domcontentloaded'});await ready();await selectAudio();await wait('off');
  const initial=await status();assert.equal(initial.checked,false);assert.equal(initial.on,false);assert.equal(initial.gates,0);
  assert.equal(await p.locator('#gmAudioState-musicBtn').textContent(),'Not playing');
  await shot('off');
  const geometry=await p.evaluate(()=>{const b=document.querySelector('.gm-body'),r=b.getBoundingClientRect();return {w:b.clientWidth,scroll:b.scrollWidth,left:r.left,right:r.right,controls:[...document.querySelectorAll('#gmPane-audio input,#gmPane-audio button')].map(e=>{const q=e.getBoundingClientRect();return {id:e.id||e.dataset.proxy,x:q.left,y:q.top,w:q.width,h:q.height,right:q.right,bottom:q.bottom}}),counts:['audio','gm_audio','musicBtn'].map(id=>document.querySelectorAll('#'+id).length)}});
  assert.deepEqual(geometry.counts,[1,1,1]);assert.ok(geometry.scroll<=geometry.w+1);
  for(const a of geometry.controls)assert.ok(a.w>=44&&a.h>=44&&a.x>=geometry.left-.5&&a.right<=geometry.right+.5,JSON.stringify(a));
  const [a,b]=geometry.controls;assert.ok(Math.min(a.right,b.right)-Math.max(a.x,b.x)<1||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<1);
  const control=p.locator('#gm_audio');
  await act(control);await wait('starting');const starting=await status();assert.equal(starting.checked,false);assert.equal(starting.on,false);assert.equal(starting.pressed,'false');assert.equal(starting.gates,1);
  await shot('starting');await release();await wait('unavailable');
  const rejected=await status();assert.equal(rejected.checked,false);assert.equal(rejected.on,false);assert.equal(rejected.stored,'0');assert.match(await p.locator('#gmAudioNote-audio').textContent(),/Tap to try again/);await shot('rejected');
  await p.evaluate(()=>window.__audioMode='allow');
  // Cancel while a valid resume is pending; eventual resolution cannot enable it.
  if(mobile)await act(control);else await p.keyboard.press('ArrowRight');
  await wait('starting');assert.equal((await status()).checked,false);
  if(mobile)await act(control);else await p.keyboard.press('ArrowLeft');
  await wait('off');await release();await p.waitForTimeout(180);
  assert.equal((await status()).on,false);assert.equal((await status()).checked,false);
  // A new native request can succeed. Only a running context may report On.
  await act(control);await wait('starting');await release();await wait('on');
  const enabled=await status();assert.equal(enabled.checked,true);assert.equal(enabled.on,true);assert.equal(enabled.context,'running');assert.equal(enabled.stored,'1');await shot('on');
  // Reset through the existing two-tap reset path.
  const reset=p.getByRole('button',{name:'Reset this tab to defaults'});await act(reset);await act(reset);await wait('off');
  assert.equal((await status()).stored,'0');assert.equal((await status()).on,false);
  // Existing launcher works without ever playing or downloading a song.
  await act(p.locator('[data-proxy=musicBtn]'));await p.locator('#music').waitFor({state:'visible'});assert.equal(await p.evaluate(()=>window.__cityMusic.playing()),false);
  assert.equal(await p.locator('#music .mplay').getAttribute('aria-label'),'Play');
  await act(p.locator('#music .x'));await p.locator('#music').waitFor({state:'hidden'});
  assert.equal(media.length,0);assert.ok(metadata.length<=1);assert.deepEqual(errors,[]);
  console.log(name,JSON.stringify({initial,starting,rejected,enabled,geometry,metadata:metadata.length,media:media.length}));
 }finally{await c.close()}
}
// The remembered preference is a separate fresh-browser scenario.
// Use GM_AUDIO_REMEMBERED_ONLY=1 for this bounded regression without the full matrix.
for(const firstGesture of ['audio-control','ordinary-gear']){
 const c=await browser.newContext({viewport:{width:375,height:667},hasTouch:true,isMobile:true,deviceScaleFactor:1,serviceWorkers:'block'});
 const media=[],errors=[];
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/music/playlist.json')return r.fulfill({status:200,contentType:'application/json',body:'[]'});
  if(r.request().resourceType()==='media'||/music\//.test(u.pathname)){media.push(u.pathname);return r.abort()}return u.origin===base?r.continue():r.abort()});
 await c.addInitScript(()=>{
  localStorage.setItem('bc_sound','1');window.__audioGates=[];
  const A=window.AudioContext||window.webkitAudioContext,native=A.prototype.resume;
  A.prototype.resume=function(){const result=native.call(this);result.catch(()=>{});return new Promise((resolve,reject)=>window.__audioGates.push(()=>result.then(resolve,reject)))};
 });
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
 const state=()=>p.evaluate(()=>{const real=document.querySelector('#audio'),a=window.__city.audio();return {icon:real.querySelector('svg[data-i]')?.getAttribute('data-i')||(real.textContent.includes('🔇')?'volume-off':real.textContent.includes('🔊')?'volume':''),pressed:real.getAttribute('aria-pressed'),status:real.dataset.soundStatus,stored:localStorage.getItem('bc_sound'),on:a.on,context:a.AC?.state||null,gates:window.__audioGates.length,checked:document.querySelector('#gm_audio')?.checked}});
 const wait=s=>p.waitForFunction(s=>document.querySelector('[data-id=audio]')?.dataset.audioState===s,s,{timeout:12000});
 const shot=async suffix=>{if(out)await p.screenshot({path:out+'/remembered-'+firstGesture+'-'+suffix+'.png',timeout:60000})};
 try{
  await p.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__bcMenu&&window.__ready&&document.querySelector('#loader.done'),null,{timeout:90000});
  const fresh=await state();assert.deepEqual([fresh.icon,fresh.pressed,fresh.status,fresh.stored,fresh.on,fresh.context,fresh.gates,fresh.checked],['volume-off','false','awaiting','1',false,null,0,false]);
  if(firstGesture==='audio-control'){
   // Open the real menu without any pointer/key gesture so the switch is
   // the first native activation, not a coincidental second gesture.
   await p.evaluate(()=>window.__bcMenu.open({tab:'audio'}));
   await p.waitForFunction(()=>document.querySelector('#bcGameMenu.vis #gmPane-audio:not([hidden])'));await wait('awaiting');
   assert.match(await p.locator('#gmAudioNote-audio').textContent(),/awaiting interaction/);await shot('awaiting');
   assert.equal((await state()).gates,0);
   await p.locator('#gm_audio').tap();
  }else{
   await p.locator('#bcMenuGear').tap();await p.locator('#gmTab-audio').tap();
  }
  await wait('starting');const starting=await state();assert.equal(starting.gates,1);assert.equal(starting.stored,'1');assert.equal(starting.on,false);assert.equal(starting.checked,false);
  await p.evaluate(()=>window.__audioGates.shift()());await wait('on');
  const on=await state();assert.equal(on.gates,0);assert.equal(on.on,true);assert.equal(on.context,'running');assert.equal(on.stored,'1');await shot('on');
  await p.locator('#gm_audio').tap();await wait('off');assert.equal((await state()).stored,'0');
  // Opening and closing the unplayed existing music panel cannot change
  // its status badge. No protected audio is played or requested.
  await p.locator('[data-proxy=musicBtn]').tap();await p.locator('#music').waitFor({state:'visible'});
  assert.equal(await p.evaluate(()=>window.__cityMusic.playing()),false);
  await p.locator('#music .x').tap();await p.locator('#music').waitFor({state:'hidden'});
  await p.locator('#bcMenuGear').tap();await p.locator('#gmTab-audio').tap();
  assert.equal(await p.locator('#gmAudioState-musicBtn').textContent(),'Not playing');
  assert.deepEqual(errors,[]);assert.equal(media.length,0);
  console.log('remembered '+firstGesture,JSON.stringify({fresh,starting,on,music:'not playing; no media'}));
 }finally{await c.close()}
}
}finally{await browser.close()}

// Native real standalone page, actual WebGL, mouse/keyboard and compact
// touchscreen. Only the Mine document's monotonic clock is harness-controlled:
// actual browser animation frames, DOM timers, input and compositor stay real.
// Production has no debug setter; the real animation loop triggers the reset.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {HUB,RESET_MS} from '../client/mine/core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const configs=[['desktop',960,640,false],['phone',320,568,true]];
const wait=(page,fn,arg=null)=>page.waitForFunction(fn,arg,{timeout:12000,polling:100});
const snap=page=>page.evaluate(()=>window.__mineDebug.snapshot());
const at=(s,x,d,z)=>assert.deepEqual(s.pos,{x,d,z});
const target=(s,x,d,z,m)=>assert.deepEqual([s.target.x,s.target.d,s.target.z,s.target.material],[x,d,z,m]);
async function layout(page,config){
 const [name,w,h]=config;
 const info=await page.evaluate(()=>{
  const view=document.getElementById('view').getBoundingClientRect(),nodes=[...document.querySelectorAll('button,#city-return')];
  const rect=e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.x,y:r.y,w:r.width,h:r.height,hit:e.disabled||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e};};
  const controls=nodes.map(rect);
  return {view:{x:view.x,y:view.y,w:view.width,h:view.height},controls,scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]};
 });
 assert.ok(info.view.w>=150&&info.view.h>=120,'actual large unobstructed playable view');
 for(const r of info.controls){assert.ok(r.w>=43.9&&r.h>=43.9&&r.x>=-1&&r.y>=-1&&r.x+r.w<=w+1&&r.y+r.h<=h+1&&r.hit,name+' control '+JSON.stringify(r));
  const v=info.view;assert.ok(r.x+r.w<=v.x+.5||r.x>=v.x+v.w-.5||r.y+r.h<=v.y+.5||r.y>=v.y+v.h-.5,'controls do not overlay world');}
 for(let i=0;i<info.controls.length;i++)for(let j=i+1;j<info.controls.length;j++){const a=info.controls[i],b=info.controls[j];assert.ok(a.x+a.w<=b.x+.5||a.x>=b.x+b.w-.5||a.y+a.h<=b.y+.5||a.y>=b.y+b.h-.5,'no control overlap');}
 assert.ok(info.scroll[0]<=w+1&&info.scroll[1]<=h+1,'all buttons reachable without scrolling');
 return info;
}
async function test(config){
 const [name,w,h,mobile]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 // The context-wide Playwright clock also fakes requestAnimationFrame and
 // carries its timer history into the next document. On a software-backed
 // renderer this allowed thousands of synthetic draws during readback and
 // delayed even an already-acknowledged City navigation. Patch only the
 // monotonic time read by Mine, only in its real source document. Real
 // browser frame scheduling and the City document's time stay untouched.
 await ctx.addInitScript(()=>{
  if(location.pathname!=='/mine/')return;
  const nativeNow=performance.now.bind(performance),nativeRAF=requestAnimationFrame,nativeTimer=setTimeout,nativeDate=Date.now;
  let offset=0,held=null;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>held??nativeNow()+offset});
  window.__mineFixtureClock={
   pause(){if(held!==null)throw new Error('already paused');held=performance.now();return held;},
   advance(ms){if(held===null||!Number.isFinite(ms)||ms<=0)throw new Error('invalid controlled jump');held+=ms;return held;},
   resume(){if(held===null)throw new Error('not paused');offset=held-nativeNow();held=null;},
   inspect(){return {now:performance.now(),nativeNow:nativeNow(),paused:held!==null,nativeScheduling:requestAnimationFrame===nativeRAF&&setTimeout===nativeTimer&&Date.now===nativeDate};}
  };
 });

 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
 const cdp=mobile?await ctx.newCDPSession(page):null;
 const press=async id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click();
 const shot=async label=>{
  if(!shots)return;
  const started=Date.now(),mine=label!=='standalone-city-return';
  // Capture from a fresh completed render after the preceding gameplay assertion.
  // The renderer may be software-backed in CI; wait for actual frames, not a sleep.
  const frame=mine?(await snap(page)).frames:await page.evaluate(()=>window.__city.R.info.render.frame);
  await page.waitForFunction(({mine,frame})=>{
   if(mine){const s=window.__mineDebug?.snapshot();return s&&s.frames>frame&&s.draws>0&&s.renderTriangles>0;}
   const r=window.__city?.R?.info?.render;return window.__ready&&r?.frame>frame&&r.calls>0&&r.triangles>0;
  },{mine,frame},{timeout:30000,polling:100});
  // A full-resolution capture still needs a compositor readback. Bound that
  // separately from render readiness; retain the real artifact on every path.
  await page.screenshot({path:shots+'/'+name+'-'+label+'.png',timeout:90000});
  console.log(name,'screenshot captured',JSON.stringify({label,frame,afterFrame:mine?(await snap(page)).frames:await page.evaluate(()=>window.__city.R.info.render.frame),ms:Date.now()-started}));
 };
 async function startDig(){
  if(mobile){const b=await page.locator('#dig').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:0}]});}
  else{await page.locator('#world').click({position:{x:5,y:5}});await page.keyboard.down('Space');}
  // Pending is set by the real pointer/key event, not by any injected action.
  assert.equal((await snap(page)).pending,true,'native hold started');
 }
 async function endDig(){if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up('Space');}
 async function hold(){
  const before=await snap(page);await startDig();
  try{await wait(page,n=>window.__mineDebug.snapshot().edits===n+1,before.edits);}finally{await endDig();}
  const after=await snap(page);assert.equal(after.pending,false);assert.equal(after.edits,before.edits+1);assert.ok(after.clear);return after;
 }
 async function movement(id,key){
  if(mobile)await press(id);else{await page.locator('#world').click({position:{x:5,y:5}});await page.keyboard.press(key);}
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
  return snap(page);
 }
 try{
  await page.goto(base+'/mine/?debug=1&controls=classic',{waitUntil:'domcontentloaded',timeout:45000});
  await wait(page,()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>2);
  assert.deepEqual(await page.evaluate(()=>({native:window.__mineFixtureClock.inspect().nativeScheduling,paused:window.__mineFixtureClock.inspect().paused})),{native:true,paused:false},'real native Mine frame/timer scheduling');
  let s=await snap(page);assert.deepEqual(s.pos,HUB);assert.deepEqual(s.visuals,{stone:true,pickaxe:true,hubfit:true});assert.ok(s.pickaxe?.tier===0&&s.renderTextures===1);assert.equal(s.faces,90);assert.equal(s.triangles,s.faces*2);assert.ok(s.meshChunks>0&&s.loadedChunks<=27&&s.hubFit?.drawBudget===3&&s.hubFit.triangles<=1000&&s.draws<=s.meshChunks+1+s.hubFit.drawBudget);assert.ok(s.remaining>RESET_MS-30000&&s.remaining<=RESET_MS);
  target(s,0,1,3,'iron');console.log(name,'layout',JSON.stringify(await layout(page,config)));await shot('hub');
  // A real brief tap/hold and release cannot award cargo.
  await startDig();await endDig();s=await snap(page);assert.equal(s.pending,false);assert.equal(s.edits,0);assert.equal(s.bag,0);
  s=await hold();assert.equal(s.bag,3);assert.equal(s.faces,94);assert.equal(s.target,null,'cleared face no longer in ray reach');
  s=await movement('forward','KeyW');at(s,0,2,1);s=await movement('forward','KeyW');at(s,0,2,2);
  s=await movement('forward','KeyW');at(s,0,2,2);assert.match(s.note,/Blocked/);
  for(let i=0;i<3;i++)await press('aim-down');
  s=await snap(page);target(s,0,2,3,'iron');s=await hold();assert.equal(s.bag,6);s=await movement('forward','KeyW');at(s,0,2,3);assert.equal(s.hub,false);
  for(let i=0;i<2;i++)await press('aim-down');s=await snap(page);target(s,0,3,3,'iron');
  s=await hold();assert.equal(s.bag,9);s=await movement('lower','KeyQ');at(s,0,3,3);assert.ok(s.clear);assert.equal(await page.locator('#depth').innerText(),'1.5 m');
  await shot('descended');s=await movement('rise','KeyE');at(s,0,2,3);assert.ok(s.clear);assert.equal(await page.locator('#sell').isDisabled(),true);
  // Surface during an actual held dig. For touch the second finger reaches
  // Surface while the dig pointer is still down; desktop uses native Space.
  await press('aim-down');s=await snap(page);target(s,0,4,3,'iron');
  // Native Escape before the extraction deadline must be deterministic even if
  // the runner takes over a second to resolve a locator/click. Freeze the
  // Mine's monotonic time only for this input ordering proof; actual
  // pointer/keyboard events and real rAF continue on the browser.
  const d=await page.locator('#dig').boundingBox(),b=await page.locator('#surface').boundingBox(),v=await page.locator('#world').boundingBox();
  await page.evaluate(()=>window.__mineFixtureClock.pause());
  try{
   if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0}]});
   else{await page.mouse.click(v.x+5,v.y+5);await page.keyboard.down('Space');}
   s=await snap(page);assert.equal(s.pending,true);assert.equal(s.edits,3);assert.equal(s.bag,9);
   if(mobile){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0},{x:b.x+b.width/2,y:b.y+b.height/2,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await endDig();}
   s=await snap(page);assert.equal(s.pending,false);assert.equal(s.edits,3);assert.equal(s.bag,9);assert.deepEqual(s.pos,HUB);
  }finally{await page.evaluate(()=>window.__mineFixtureClock.resume());}
  await wait(page,()=>window.__mineDebug.snapshot().hub&&!window.__mineDebug.snapshot().pending);s=await snap(page);assert.deepEqual(s.pos,HUB);assert.equal(s.bag,9);assert.equal(s.edits,3,'escape cancels uncompleted extraction');
  await press('sell');s=await snap(page);assert.equal(s.credits,36);assert.equal(s.bag,0);
  await press('upgrade');s=await snap(page);assert.equal(s.credits,12);assert.equal(s.tier,1);await wait(page,()=>document.getElementById('tool').textContent==='Reinforced pickaxe');assert.match(await page.locator('#tool').innerText(),/Reinforced/);
  await press('turn-left');s=await snap(page);target(s,3,1,0,'iron');s=await hold();assert.equal(s.bag,3);
  const saved=s;
  // Hold only the fixture's monotonic time, and cross the unchanged
  // original reset deadline exactly once. The native rAF renderer remains
  // responsible for processing the reset and producing actual new frames.
  await page.evaluate(()=>window.__mineFixtureClock.pause());
  try{
   const sample=()=>page.evaluate(()=>({snapshot:window.__mineDebug.snapshot(),clock:window.__mineFixtureClock.inspect(),wall:Date.now()}));
   const before=await sample(),preJump=before.snapshot,actualNow=before.clock.now;
   assert.equal(preJump.epoch,saved.epoch);assert.equal(preJump.deadline,saved.deadline,'original 30-minute reset deadline unchanged');
   assert.equal(before.clock.paused,true);assert.equal(before.clock.nativeScheduling,true);
   const jumpMillis=Math.ceil(preJump.deadline-actualNow)+50;
   console.log(name,'pre-reset deadline clock proof',JSON.stringify({deadline:preJump.deadline,remaining:preJump.remaining,modelNow:preJump.deadline-preJump.remaining,actualNow,nativeNow:before.clock.nativeNow,wall:before.wall,jumpMillis,epoch:preJump.epoch,frames:preJump.frames}));
   assert.ok(Number.isFinite(actualNow)&&Number.isFinite(before.wall)&&Number.isFinite(preJump.deadline)&&actualNow<preJump.deadline&&jumpMillis>50&&jumpMillis<=RESET_MS+1050,'one bounded jump from actual clock before the unchanged deadline');
   const jumpNow=await page.evaluate(ms=>window.__mineFixtureClock.advance(ms),jumpMillis);
   assert.ok(jumpNow>=preJump.deadline&&jumpNow<preJump.deadline+RESET_MS,'controlled monotonic clock crossed the original reset deadline');
   const postJump=await sample();
   assert.equal(postJump.clock.now,jumpNow);assert.equal(postJump.clock.nativeScheduling,true);
   assert.ok(postJump.snapshot.epoch===saved.epoch||postJump.snapshot.epoch===saved.epoch+1,'no more than one reset at the controlled jump');
   await wait(page,e=>window.__mineDebug.snapshot().epoch===e+1,saved.epoch);
   const reset=await snap(page);assert.equal(reset.epoch,saved.epoch+1);
   await page.evaluate(()=>{
    window.__mineNativeRafProof=null;
    const before=window.__mineDebug.snapshot(),a=window.__mineFixtureClock.inspect();
    requestAnimationFrame(t1=>requestAnimationFrame(t2=>{
     const after=window.__mineDebug.snapshot(),b=window.__mineFixtureClock.inspect();
     window.__mineNativeRafProof={before,after,a,b,nativeRaf:[t1,t2]};
    }));
   });
   await wait(page,()=>!!window.__mineNativeRafProof);
   const proof=await page.evaluate(()=>window.__mineNativeRafProof);
   assert.equal(proof.before.epoch,saved.epoch+1);assert.equal(proof.after.epoch,saved.epoch+1);
   assert.equal(proof.a.now,jumpNow);assert.equal(proof.b.now,jumpNow);assert.ok(proof.a.nativeScheduling&&proof.b.nativeScheduling);
   assert.ok(proof.nativeRaf[1]>proof.nativeRaf[0]&&proof.b.nativeNow>proof.a.nativeNow,'independent real rAF and native time advance during the controlled monotonic pause');
   assert.ok(proof.after.frames>proof.before.frames&&proof.after.draws>0&&proof.after.renderTriangles>0,'actual completed fresh renderer frame after reset');
   console.log(name,'post-reset native frame proof',JSON.stringify({deadline:preJump.deadline,actualNow:jumpNow,advance:jumpNow-actualNow,epoch:proof.after.epoch,resetFrames:reset.frames,before:proof.before.frames,after:proof.after.frames,draws:proof.after.draws,triangles:proof.after.renderTriangles,nativeRaf:proof.nativeRaf,nativeNow:[proof.a.nativeNow,proof.b.nativeNow]}));
  }finally{await page.evaluate(()=>window.__mineFixtureClock.resume());}
  await wait(page,e=>window.__mineDebug.snapshot().epoch===e+1,saved.epoch);s=await snap(page);assert.deepEqual(s.pos,HUB);assert.equal(s.tier,saved.tier);assert.equal(s.credits,saved.credits);assert.deepEqual(s.ore,saved.ore);assert.equal(s.edits,0);assert.equal(s.pending,false);assert.equal(s.faces,90);target(s,0,1,3,'iron');await shot('regenerated');
  assert.ok(s.clear&&s.draws>0&&s.loadedChunks<=27);console.log(name,'native mine',JSON.stringify(s));
  if(mobile){
   for(const [w,h] of [[375,667],[390,844],[412,915],[568,320]]){await page.setViewportSize({width:w,height:h});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));console.log(name,w,h,'layout',JSON.stringify(await layout(page,[name,w,h,true])));}
  }
  assert.deepEqual(faults,[]);
  // Standalone return: separate real document navigation from city startup.
  // The target's deferred game modules can delay DOMContentLoaded on a slow
  // renderer even after the correct HTML commits. Keep the original 30s
  // navigation bound and require actual playable explore rendering, rather
  // than a document lifecycle event that does not prove the city is usable.
  const returnLink=page.locator('#city-return'),returnHref=base+'/?mode=explore';
  assert.equal(await returnLink.evaluate(a=>a.href),returnHref,'actual standalone return link');
  const returnTarget=u=>u.href===returnHref;
  const started=Date.now();
  const [response]=await Promise.all([
   page.waitForResponse(r=>r.request().isNavigationRequest()&&r.request().frame()===page.mainFrame()&&returnTarget(new URL(r.url())),{timeout:30000}).then(r=>{console.log(name,'standalone city response',JSON.stringify({status:r.status(),ms:Date.now()-started}));return r;}),
   page.waitForURL(returnTarget,{waitUntil:'commit',timeout:30000}),
   mobile?returnLink.tap({noWaitAfter:true}):returnLink.click({noWaitAfter:true})
  ]);
  assert.ok(response.ok(),'real city document response');
  assert.match(response.headers()['content-type'],/text\/html/);
  assert.equal(page.url(),returnHref,'real city document committed');
  console.log(name,'standalone city return committed',JSON.stringify({url:page.url(),status:response.status(),ms:Date.now()-started}));
  // The actual target document must not contain any test clock. Native
  // timing must start from its own navigation, never the 30-minute Mine jump.
  const clock=await page.evaluate(()=>({scoped:Object.hasOwn(window,'__mineFixtureClock'),now:performance.now(),nativeNow:Function.prototype.toString.call(performance.now).includes('[native code]'),nativeRaf:Function.prototype.toString.call(requestAnimationFrame).includes('[native code]')}));
  assert.equal(clock.scoped,false,'no Mine fixture clock in the returned City');
  assert.ok(clock.nativeNow&&clock.nativeRaf&&clock.now>=0&&clock.now<RESET_MS/2,'real City browser time never inherits the Mine jump');
  console.log(name,'standalone City native clock',JSON.stringify(clock));

  // Same bounded city-ready allowance as the native city launcher. This is
  // stricter than DOMContentLoaded: require actual renderer calls and the
  // existing loader completion signal in precisely the requested mode.
  try{
   await page.waitForFunction(()=>window.__ready&&window.__city?.getMode?.()==='explore'&&document.querySelector('#loader.done')&&window.__city?.R?.info?.render?.calls>0&&window.__city.R.info.render.triangles>0,null,{timeout:120000,polling:150});
  }catch(err){
   // Preserve the original deadline and assertions. Failed startup should
   // leave actionable real-page evidence instead of an opaque timeout.
   const state=await page.evaluate(()=>({url:location.href,readyState:document.readyState,ready:window.__ready,mode:window.__city?.getMode?.(),loader:{className:document.querySelector('#loader')?.className,text:document.querySelector('#loader')?.innerText},render:window.__city?.R?.info?.render,now:performance.now(),resources:performance.getEntriesByType('resource').slice(-20).map(r=>({name:new URL(r.name).pathname,duration:Math.round(r.duration)}))})).catch(e=>({error:String(e)}));
   console.log(name,'standalone city return timeout evidence',JSON.stringify({state,faults,ms:Date.now()-started}));
   if(shots)await page.screenshot({path:shots+'/'+name+'-standalone-return-timeout.png',timeout:10000}).catch(()=>{});
   throw err;
  }
  const returned=await page.evaluate(()=>({title:document.title,mode:window.__city.getMode(),draws:window.__city.R.info.render.calls,tris:window.__city.R.info.render.triangles}));
  assert.match(returned.title,/BURN CITY/);assert.equal(returned.mode,'explore');assert.ok(returned.draws>0&&returned.tris>0);assert.deepEqual(faults,[]);
  console.log(name,'standalone city playable return',JSON.stringify({...returned,url:page.url(),ms:Date.now()-started}));await shot('standalone-city-return');
 }finally{await cdp?.detach();await ctx.close();}
}
try{for(const config of configs)await test(config);}finally{await browser.close();}

// Native real standalone page, actual WebGL, mouse/keyboard and compact
// touchscreen. Playwright clock is harness-only: the production timer has
// no debug setter and the reset is triggered by the real animation loop.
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
 await ctx.clock.install({time:new Date('2026-12-24T12:00:00Z')});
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
  console.log(name,'screenshot captured',JSON.stringify({label,frame,ms:Date.now()-started}));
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
  await page.goto(base+'/mine/?debug=1',{waitUntil:'domcontentloaded',timeout:45000});
  await wait(page,()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>2);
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
  // already-installed simulation clock only for this input ordering proof.
  const d=await page.locator('#dig').boundingBox(),b=await page.locator('#surface').boundingBox(),v=await page.locator('#world').boundingBox();
  await page.clock.pauseAt((await page.evaluate(()=>Date.now()))+1000);
  try{
   if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0}]});
   else{await page.mouse.click(v.x+5,v.y+5);await page.keyboard.down('Space');}
   s=await snap(page);assert.equal(s.pending,true);assert.equal(s.edits,3);assert.equal(s.bag,9);
   if(mobile){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0},{x:b.x+b.width/2,y:b.y+b.height/2,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await endDig();}
   s=await snap(page);assert.equal(s.pending,false);assert.equal(s.edits,3);assert.equal(s.bag,9);assert.deepEqual(s.pos,HUB);
  }finally{await page.clock.resume();}
  await wait(page,()=>window.__mineDebug.snapshot().hub&&!window.__mineDebug.snapshot().pending);s=await snap(page);assert.deepEqual(s.pos,HUB);assert.equal(s.bag,9);assert.equal(s.edits,3,'escape cancels uncompleted extraction');
  await press('sell');s=await snap(page);assert.equal(s.credits,36);assert.equal(s.bag,0);
  await press('upgrade');s=await snap(page);assert.equal(s.credits,12);assert.equal(s.tier,1);await wait(page,()=>document.getElementById('tool').textContent==='Reinforced pickaxe');assert.match(await page.locator('#tool').innerText(),/Reinforced/);
  await press('turn-left');s=await snap(page);target(s,3,1,0,'iron');s=await hold();assert.equal(s.bag,3);
  const saved=s;
  // Pause the harness clock before its large coalesced jump. Otherwise the
  // clock's real-time callback can race fastForward/runFor and skip rAF work.
  // The reset remains the ordinary real production tick, not a debug action.
  await page.clock.pauseAt((await page.evaluate(()=>Date.now()))+1000);
  try{
   // The model's last tick is monotonic, while the injected Playwright clock
   // may differ after pause/resume. Its remaining value is not a sample of
   // the actual clock. Sample both in the same browser evaluation and cross
   // the unchanged production deadline from the observed performance clock.
   const sample=()=>page.evaluate(()=>({snapshot:window.__mineDebug.snapshot(),now:performance.now(),wall:Date.now()}));
   const before=await sample(),preJump=before.snapshot;assert.equal(preJump.epoch,saved.epoch);assert.equal(preJump.deadline,saved.deadline,'original 30-minute reset deadline unchanged');
   const jumpMillis=Math.ceil(preJump.deadline-before.now)+50;
   console.log(name,'pre-reset deadline clock proof',JSON.stringify({deadline:preJump.deadline,remaining:preJump.remaining,modelNow:preJump.deadline-preJump.remaining,actualNow:before.now,wall:before.wall,jumpMillis,epoch:preJump.epoch,frames:preJump.frames}));
   assert.ok(Number.isFinite(before.now)&&Number.isFinite(before.wall)&&Number.isFinite(preJump.deadline)&&before.now<preJump.deadline&&jumpMillis>50&&jumpMillis<=RESET_MS+1050,'one bounded jump from actual clock before the unchanged deadline');
   await page.clock.fastForward(jumpMillis);
   const after=await sample(),postJump=after.snapshot,jumpNow=after.now;
   console.log(name,'post-reset deadline clock proof',JSON.stringify({deadline:preJump.deadline,actualNow:jumpNow,wall:after.wall,advance:jumpNow-before.now,epoch:postJump.epoch,frames:postJump.frames}));
   assert.ok(jumpNow>=preJump.deadline&&jumpNow<preJump.deadline+RESET_MS,'coalesced clock actually crossed the original reset deadline');
   assert.ok(postJump.epoch===saved.epoch||postJump.epoch===saved.epoch+1,'no more than one reset during the coalesced jump');
   // A coalesced jump may not deliver the application's first rAF on slow
   // phones. Require a real reset within bounded fixed steps, then a second
   // independently observed completed renderer frame after that reset.
   const stepped=[];let postFrames=postJump,resetFrames=postJump.epoch===saved.epoch+1?postJump.frames:null,freshRender=false;
   for(let step=0;step<8;step++){
    const probeId=step;
    await page.evaluate(id=>{window.__mineClockProbe??=[];requestAnimationFrame(t=>window.__mineClockProbe.push({id,t,now:performance.now()}));},probeId);
    await page.clock.runFor(34);postFrames=await snap(page);
    const raf=await page.evaluate(id=>window.__mineClockProbe.filter(p=>p.id===id),probeId);
    stepped.push({epoch:postFrames.epoch,frames:postFrames.frames,draws:postFrames.draws,triangles:postFrames.renderTriangles,raf});
    assert.ok(postFrames.epoch===saved.epoch||postFrames.epoch===saved.epoch+1,'exactly one reset may occur');
    if(resetFrames===null&&postFrames.epoch===saved.epoch+1)resetFrames=postFrames.frames;
    else if(resetFrames!==null&&postFrames.epoch===saved.epoch+1&&postFrames.frames>resetFrames&&postFrames.draws>0&&postFrames.renderTriangles>0&&raf.length>0){freshRender=true;break;}
   }
   console.log(name,'post-reset paused clock frame proof',JSON.stringify({before:{epoch:preJump.epoch,frames:preJump.frames,deadline:preJump.deadline},jump:{epoch:postJump.epoch,frames:postJump.frames,now:jumpNow},resetFrames,steps:stepped}));
   assert.equal(postFrames.epoch,saved.epoch+1,'production rAF actually regenerated the mine');
   assert.ok(resetFrames!==null&&freshRender,'actual completed render and independent rAF advance after the reset');

  }finally{await page.clock.resume();}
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
   page.waitForResponse(r=>r.request().isNavigationRequest()&&r.request().frame()===page.mainFrame()&&returnTarget(new URL(r.url())),{timeout:30000}),
   page.waitForURL(returnTarget,{waitUntil:'commit',timeout:30000}),
   mobile?returnLink.tap({noWaitAfter:true}):returnLink.click({noWaitAfter:true})
  ]);
  assert.ok(response.ok(),'real city document response');
  assert.match(response.headers()['content-type'],/text\/html/);
  assert.equal(page.url(),returnHref,'real city document committed');
  console.log(name,'standalone city return committed',JSON.stringify({url:page.url(),status:response.status(),ms:Date.now()-started}));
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

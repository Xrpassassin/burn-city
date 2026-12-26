import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {COURSE,bearing} from '../client/golf/course.mjs';
import {greenRead,greenReadText} from '../client/golf/physics.mjs';
const base=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const profile=[[960,640,false],[320,568,true]];
try{
 for(const [width,height,touch] of profile){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors=[],trace=[];
  page.on('pageerror',e=>{errors.push(e.message);trace.push({pageerror:e.stack||e.message})});
  page.on('console',m=>{if(m.text().startsWith('[golf-native]')||m.type()==='error')trace.push({console:m.text()})});
  page.on('framenavigated',f=>{if(f===page.mainFrame())trace.push({navigation:f.url()})});
  page.on('requestfailed',r=>{if(r.isNavigationRequest())trace.push({failedNavigation:r.url(),error:r.failure()?.errorText})});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
  await ctx.addInitScript(({touch})=>{try{localStorage.setItem('bc_guide','1');localStorage.setItem('bc-guest-human-look',touch?'human-f-2':'human')}catch{}},{touch});
  const press=el=>touch?el.tap():el.click();
  const shoot=async name=>{if(shots)await page.screenshot({path:shots+'/'+name+'-'+width+'.png'})};
  const snapshot=()=>page.evaluate(()=>window.__golfDebug());
  async function readyCity(){
   await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   return page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,mode:window.__city.getMode()}));
  }
  async function visibleField(){
   await page.waitForFunction(()=>window.__golfDebug?.().rig==='ready'&&window.__golfDebug().renderCount>5&&window.__golfDebug().calls>7,null,{timeout:60000});
   return snapshot();
  }
  async function layout(){
   const s=await visibleField();
   assert.ok(s.triangles<220000,'golf render budget '+s.triangles);
   for(const p of [s.ball,s.head,...s.feet])assert.ok(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='course',p),'unobstructed ball and golfer '+JSON.stringify(p));
   assert.ok(s.grip&&s.grip.left<.05&&s.grip.right<.05,'real hands on club');
   for(const el of await page.locator('#controls button,#controls input,#controls select,#return').all()){
    if(await el.isEnabled()){
     const b=await el.boundingBox();assert.ok(b&&b.width>=44&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1&&b.y>=0&&b.y+b.height<=height+1,'44px onscreen control '+JSON.stringify(b));
     assert.ok(await el.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===e||e.contains(hit)}),'control remains hittable')
    }
   }
  }
  async function typeNumber(id,v){const x=page.locator(id);await press(x);await x.press('ControlOrMeta+A');await x.pressSequentially(String(v));await x.press('Tab');assert.equal(Number(await x.inputValue()),v)}
  try{
   await page.goto(base+'/?'+new URLSearchParams({golf:'1',debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   const start=await readyCity();assert.equal(start.mode,'explore');
   assert.ok(Math.hypot(start.p[0]-104,start.p[2]-5)<.05);
   await press(page.locator('#bcMoveGamesOpen'));const entry=page.locator('[data-game="golf-practice"]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();
   await page.evaluate(()=>{
     const log=x=>console.info('[golf-native] '+JSON.stringify(x));
     document.addEventListener('click',e=>{if(e.target.closest?.('[data-game="golf-practice"]'))log({click:true,trusted:e.isTrusted,target:e.target.tagName,xy:[e.clientX,e.clientY]})},true);
     const launch=window.__launchGolfPractice;
     if(typeof launch==='function')window.__launchGolfPractice=function(...args){
       log({called:true,registry:window.__burnExperienceRegistry?.get('golf-practice'),pending:window.__burnExperienceRegistry?.pendingId});
       try{
         const result=launch.apply(this,args);
         Promise.resolve(result).then(r=>log({result:r?.ok,reason:r?.reason,error:r?.error?.stack||r?.error?.message}),e=>log({rejection:e?.stack||String(e)}));return result;
       }catch(e){log({thrown:e?.stack||String(e)});throw e}
     };
     const toast=window.__bcToast;
     if(typeof toast==='function')window.__bcToast=function(...args){if(/golf|wilds|return to burn city/i.test(String(args[0])))log({toast:String(args[0])});return toast.apply(this,args)};
   });
   await press(entry);
   try{await page.waitForURL('**/golf/**',{timeout:60000})}
   catch(error){console.error('GOLF_LAUNCH_DIAGNOSTIC '+JSON.stringify({trace,url:page.url(),errors}));await shoot('launch-failed');throw error}
   await visibleField();assert.equal(new URL(page.url()).searchParams.has('round'),false);assert.equal((await snapshot()).round,null);await layout();await shoot('tee');
   assert.equal(await page.locator('#club option').count(),17);assert.equal(await page.locator('#club').inputValue(),'5i');
   const sw=await page.locator('#swing').boundingBox(),ca=await page.locator('#cancel').boundingBox(),input=touch?page.touchscreen:page.mouse;
   if(touch){await input.tap(sw.x+sw.width/2,sw.y+sw.height/2);await input.tap(ca.x+ca.width/2,ca.y+ca.height/2)}
   else{await input.click(sw.x+sw.width/2,sw.y+sw.height/2);await input.click(ca.x+ca.width/2,ca.y+ca.height/2)}
   await page.waitForFunction(()=>window.__golfDebug().state.message.includes('cancelled'),null,{timeout:5000});
   assert.equal((await snapshot()).state.strokes,0);
   // Real physical shots selected through the actual controls, no scoring shortcuts.
   await typeNumber('#finePower',95);await press(page.locator('#swing'));
   await page.waitForFunction(()=>window.__golfDebug().state.phase==='moving',null,{timeout:30000});
   await shoot('flight');
   await page.waitForFunction(()=>window.__golfDebug().state.phase==='ready'&&window.__golfDebug().state.strokes===1,null,{timeout:90000});
   let s=await snapshot();assert.equal(s.state.contactCount,1);assert.ok(Math.hypot(s.state.ball.x-5,s.state.ball.z-132)<3);assert.equal(await page.locator('#club').inputValue(),'putter');
   // Camera and rig reframe at new actual lie after flight, including compact screen.
   await page.waitForFunction(()=>{const v=window.__golfDebug();return [v.ball,v.head,...v.feet].every(p=>document.elementFromPoint(p.x,p.y)?.id==='course')},null,{timeout:15000});
   await layout();await shoot('green');
   const cue=page.locator('#greenRead');await cue.waitFor({state:'visible'});
   await typeNumber('#fineAim',-1.5);await typeNumber('#finePower',41);
   const expected=greenReadText(greenRead(s.state,'putter',bearing(s.state.ball,COURSE.pin)-1.5,COURSE));
   assert.ok(expected);await page.waitForFunction(v=>document.querySelector('#greenRead')?.textContent===v,expected);
   const box=await cue.boundingBox(),field=await page.locator('#field').boundingBox();
   assert.ok(box.x>=field.x&&box.y>=field.y&&box.x+box.width<=field.x+field.width+1&&box.y+box.height<=field.y+field.height+1);
   await press(page.locator('#swing'));
   await page.waitForFunction(()=>window.__golfDebug().state.phase==='holed',null,{timeout:90000});
   await cue.waitFor({state:'hidden'});
   s=await snapshot();assert.equal(s.state.strokes,2);assert.equal(s.state.contactCount,2);assert.match(await page.locator('#result').textContent(),/Birdie/);assert.equal(await page.locator('#best').textContent(),'2');await shoot('birdie');
   await press(page.locator('#restart'));assert.equal((await snapshot()).state.strokes,0);assert.equal(await page.locator('#best').textContent(),'2');
   await page.reload({waitUntil:'domcontentloaded'});await visibleField();assert.equal(await page.locator('#best').textContent(),'2');
   await press(page.locator('#return'));await page.waitForURL(u=>u.pathname==='/'||u.pathname==='/index.html',{timeout:120000});
   const ret=await readyCity();assert.equal(ret.mode,'explore');assert.ok(Math.hypot(...ret.p.map((v,i)=>v-start.p[i]))<.05,'return exact position '+JSON.stringify({start,ret}));assert.ok(Math.abs(ret.yaw-start.yaw)<.01,'return yaw');
   assert.deepEqual(errors,[]);console.log(width+'x'+height,'actual city entry, real 2-stroke birdie, cancelled swing, local best, exact city return',JSON.stringify(ret));
  }finally{await ctx.close()}
 }
 // Default directory doesn't offer the preview.
 const c=await browser.newContext({viewport:{width:960,height:640},serviceWorkers:'block'});
 try{
   await c.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   const p=await c.newPage();await p.goto(base+'/?q=low&noguide=1',{waitUntil:'domcontentloaded'});await p.locator('#bcMoveGamesOpen').waitFor({timeout:120000});
   assert.equal(await p.locator('[data-game="golf-practice"]').count(),0);
   // Explicit green-read rollback preserves the old wind cue on the actual green.
   await p.goto(base+'/golf/?swing=1&greenread=0&debug=1',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__golfDebug?.().rig==='ready'&&window.__golfDebug().renderCount>5,null,{timeout:60000});
   await p.locator('#swingMode').click();await p.locator('#spinMode').selectOption('roll');
   await p.locator('#finePower').fill('95');await p.locator('#finePower').press('Tab');
   await p.locator('#swing').click();
   await p.waitForFunction(()=>window.__golfDebug().state.phase==='ready'&&window.__golfDebug().state.strokes===1&&document.querySelector('#club').value==='putter',null,{timeout:90000});
   assert.match(await p.locator('#windSpeed').textContent(),/no effect on putts/);
   assert.equal(await p.locator('#greenRead').isVisible(),false);
   console.log('green read rollback on actual green preserves old wind cue');
 }finally{await c.close()}
}finally{await browser.close()}

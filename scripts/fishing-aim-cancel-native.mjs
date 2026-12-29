import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const origin=new URL(process.argv[2]).origin,view=process.argv[3]||'desktop',baseline=process.env.FISH_AIM_BASELINE==='1',shots=process.env.FISH_AIM_SHOTS;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(shots&&process.env.DRY_RUN==='true');mkdirSync(shots,{recursive:true});
const touch=view!=='desktop',viewport=touch?{width:568,height:320}:{width:960,height:640};
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),errors=[],calls=[],report={view,baseline,viewport,errors,calls};
p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const path=new URL(r.url()).pathname;if(path.startsWith('/api/fish/'))calls.push({path,method:r.method()});});
await ctx.addInitScript(()=>{window.__fishAimInputs=[];for(const type of ['keydown','keyup','touchstart','click'])addEventListener(type,e=>{if(window.__fishAimInputs.length<100)window.__fishAimInputs.push({type,trusted:e.isTrusted,code:e.code,repeat:e.repeat,target:e.target?.closest('button')?.id||e.target?.id});},{capture:true,passive:true});});
const read=()=>p.evaluate(()=>{const ui=document.querySelector('#fUI'),b=document.querySelector('#fBar'),c=window.__city;const inspect=e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {id:e.id,label:e.textContent.trim(),w:r.width,h:r.height,x:r.x,y:r.y,hit:e.contains(document.elementFromPoint(x,y)),fits:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,visible:!!(r.width&&r.height&&getComputedStyle(e).visibility==='visible')};};return {at:performance.now(),uiVisible:getComputedStyle(ui).display!=='none',uiText:ui.textContent.trim(),buttons:[...ui.querySelectorAll('button')].map(inspect),fish:inspect(b.querySelector('#fCast')),profile:JSON.parse(JSON.stringify(window.__fish.prof())),stored:localStorage.bcFish??null,guest:!localStorage.bcToken,pos:c.P.pos.toArray(),ground:c.P.onGround,wanted:window.__cityWanted?.active,overflow:document.documentElement.scrollWidth>innerWidth};});
const shot=name=>p.screenshot({path:join(shots,name+'.png'),timeout:90000});
const act=async(id)=>{const b=p.locator('#'+id);await b.waitFor({state:'visible',timeout:15000});if(touch)await b.tap();else await b.click();};
const aim=async()=>{await act('fCast');await p.locator('#fGo').waitFor({state:'visible'});
 // Existing native mode transition toast can briefly cover the cast center;
 // require the actual hit target after it naturally clears, not a forced tap.
 await p.waitForFunction(()=>{const b=document.querySelector('#fGo'),r=b?.getBoundingClientRect();return !!(r&&r.width&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));},null,{timeout:15000});
 return read();};
const hidden=()=>p.locator('#fUI').waitFor({state:'hidden'});
const unchanged=(a,b)=>{assert.deepEqual(a.profile,b.profile);assert.equal(a.stored,b.stored);assert.equal(a.guest,true);assert.equal(b.guest,true);assert.ok(a.ground&&b.ground);assert.ok(Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2])<.05,'no walking away required');assert.equal(b.wanted,false);};
try{
 await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',debug:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__ready&&window.__fishWorld&&window.__fish&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 // Existing passive authorized test entry on real dock, followed by native
 // controls. No fishing state, bobber, roll, timers or result fabricated.
 assert.ok(await p.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;return window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20});}));
 await p.locator('#fCast').waitFor({state:'visible',timeout:15000});await p.waitForFunction(()=>window.__city.P.onGround);
 report.start=await read();assert.ok(report.start.guest&&report.start.fish.hit&&report.start.fish.fits&&report.start.ground);await shot('dock');
 report.aim=await aim();assert.ok(report.aim.uiVisible&&!report.aim.overflow);assert.ok(report.aim.buttons.find(b=>b.id==='fGo')?.hit);
 await shot('aim');
 if(baseline){
  assert.deepEqual(report.aim.buttons.filter(b=>b.visible).map(b=>b.id),['fGo'],'original aim has no visible cancel choice');
  if(touch){
   // The only on-panel choice is the actual cast; reel it back before
   // catching anything. This is the undesired alternative, not a fake grant.
   await act('fGo');await p.locator('#fStop').waitFor({state:'visible'});report.unwantedCast=await read();await act('fStop');await hidden();
  }else{await p.keyboard.press('Escape');await hidden();}
  report.closed=await read();unchanged(report.start,report.closed);
 }else{
  for(const id of ['fGo','fAimCancel']){const b=report.aim.buttons.find(b=>b.id===id);assert.ok(b?.visible&&b.hit&&b.fits&&b.w>=44&&b.h>=44,id+' actual native target');}
  assert.ok(report.aim.buttons.find(b=>b.id==='fGo').x+report.aim.buttons.find(b=>b.id==='fGo').w<=report.aim.buttons.find(b=>b.id==='fAimCancel').x,'separate nonoverlapping controls');
  await act('fAimCancel');await hidden();report.closed=await read();unchanged(report.start,report.closed);await shot('cancelled');
  await p.waitForTimeout(800);assert.equal((await read()).uiVisible,false,'no stale cast or bite appears');
  report.reopen=await aim();assert.ok(report.reopen.buttons.find(b=>b.id==='fAimCancel')?.hit);
  if(!touch){
   assert.equal(await p.evaluate(()=>document.activeElement.id),'fGo','existing cast focus retained');
   await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'fAimCancel','native Tab reaches Cancel');
   await p.keyboard.down('Space');await p.keyboard.down('Space');await p.keyboard.down('Space');
   await p.waitForTimeout(1000);report.spaceHeld=await read();assert.ok(report.spaceHeld.uiVisible&&report.spaceHeld.buttons.some(b=>b.id==='fAimCancel'&&b.visible),'held/repeated Space does not cast or close before release');unchanged(report.start,report.spaceHeld);assert.equal(report.spaceHeld.pos[1],report.start.pos[1]);
   await p.keyboard.up('Space');await hidden();report.spaceCancel=await read();unchanged(report.start,report.spaceCancel);assert.equal(report.spaceCancel.pos[1],report.start.pos[1]);
   await aim();await p.keyboard.press('Escape');await hidden();report.escape=await read();unchanged(report.start,report.escape);await p.keyboard.press('KeyF');await p.locator('#fGo').waitFor({state:'visible'});report.keyF=await read();assert.ok(report.keyF.uiVisible);
  }
  // Real subsequent cast still reaches watch-bobber state, then existing
  // Reel in action returns to the exact same dry dock without reward.
  if(touch)await act('fGo');else await p.keyboard.press('Space');await p.locator('#fStop').waitFor({state:'visible'});report.realCast=await read();
  assert.ok(report.realCast.buttons.some(b=>b.id==='fStop'&&b.visible&&b.hit));await act('fStop');await hidden();report.done=await read();unchanged(report.start,report.done);
 }
 assert.deepEqual(calls,[]);assert.deepEqual(errors,[]);
 report.inputs=await p.evaluate(()=>window.__fishAimInputs);assert.ok(report.inputs.some(e=>e.trusted&&e.target==='fCast'));if(!baseline)assert.ok(report.inputs.some(e=>e.trusted&&e.target==='fAimCancel'&&(touch?e.type==='touchstart':e.type==='click')));
 if(!baseline&&!touch){const repeat=report.inputs.findIndex(e=>e.trusted&&e.type==='keydown'&&e.code==='Space'&&e.repeat&&e.target==='fAimCancel');assert.ok(repeat>=0,'native repeated Space focused on Cancel');assert.ok(report.inputs.slice(repeat+1).some(e=>e.trusted&&e.type==='keyup'&&e.code==='Space'&&e.target==='fAimCancel'),'native release on Cancel');assert.ok(report.inputs.slice(repeat+1).some(e=>e.trusted&&e.type==='click'&&e.target==='fAimCancel'),'browser native button default click after held Space');}
 console.log(JSON.stringify(report));
}catch(e){report.error=e.stack;report.failure=await read().catch(()=>null);console.error(e,JSON.stringify(report.failure));await shot('failure').catch(()=>{});process.exitCode=1;}
finally{report.inputs=await p.evaluate(()=>window.__fishAimInputs).catch(()=>[]);writeFileSync(join(shots,'report.json'),JSON.stringify(report,null,2));await browser.close();}

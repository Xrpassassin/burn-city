import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]).origin,baseline=process.env.FISH_ACTIVE_BASELINE==='1',view=process.env.FISH_ACTIVE_VIEW;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true]].filter(([w,h])=>!view||view===w+'x'+h)){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block',deviceScaleFactor:.75});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());
  const p=await ctx.newPage(),errors=[],api=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/fish/'))api.push({url:r.url(),method:r.method()});});
  await ctx.addInitScript(()=>{window.__fishInputs=[];for(const type of ['click','touchstart','keydown'])addEventListener(type,e=>{if(e.isTrusted&&window.__fishInputs.length<100)window.__fishInputs.push({type,id:e.target?.closest('button')?.id,code:e.code});},true);});
  const read=()=>p.evaluate(()=>{const btn=id=>{const e=document.querySelector('#'+id);if(!e)return null;const r=e.getBoundingClientRect();return {visible:!!r.width&&!!r.height&&getComputedStyle(e).visibility==='visible',hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),x:r.x,y:r.y,w:r.width,h:r.height,disabled:e.disabled};};return {text:document.querySelector('#fUI').innerText,open:getComputedStyle(document.querySelector('#fUI')).display!=='none',fish:btn('fCast'),hook:btn('fHook'),reel:btn('fReel'),stop:btn('fCancel'),profile:JSON.parse(JSON.stringify(window.__fish.prof())),stored:localStorage.bcFish??null,position:window.__city.P.pos.toArray(),ground:window.__city.P.onGround,overflow:document.documentElement.scrollWidth>innerWidth};});
  const hit=async id=>{const b=p.locator('#'+id);await b.waitFor({state:'visible',timeout:15000});const bb=await b.boundingBox();assert.ok(bb&&bb.width>=44&&bb.height>=44);await p.waitForFunction(id=>{const b=document.querySelector('#'+id),r=b?.getBoundingClientRect();return r?.width&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));},id,{timeout:12000});if(touch)await b.tap();else await b.click();};
  // For the genuine short bite window use already measured, visible and hit-tested
  // coordinates directly on native device input, not an artificial clock or click.
  const nativeAt=async b=>{assert.ok(b?.visible&&b.hit&&b.w>=44&&b.h>=44&&b.x>=0&&b.y>=0);const x=b.x+b.w/2,y=b.y+b.h/2;if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);};
  const unchanged=(a,b)=>{assert.deepEqual(a.profile,b.profile);assert.equal(a.stored,b.stored);assert.ok(a.ground&&b.ground);assert.ok(Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])<.05);assert.equal(b.overflow,false);};
  async function cast(){await hit('fCast');await hit('fGo');await p.locator('#fStop').waitFor({state:'visible'});await p.locator('#fBiteMeter').waitFor({state:'visible',timeout:18000});}
  try{
   await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',debug:'1',weather:'clear',tod:'.85',citysrv:origin}),{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__ready&&window.__fishWorld&&window.__fish&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
   assert.ok(await p.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;return window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20});}));
   await p.locator('#fCast').waitFor({state:'visible'});await p.waitForFunction(()=>window.__city.P.onGround);
   const start=await read();await cast();const bite=await read();
   assert.ok(bite.hook?.visible&&bite.hook.hit);
   if(baseline)assert.ok(!bite.stop?.visible,'baseline bite has no stop');
   else assert.ok(bite.stop?.visible&&bite.stop.hit&&bite.stop.w>=44&&bite.stop.h>=44,'actual bite has accessible stop');
   await nativeAt(bite.hook);await p.locator('#fReel').waitFor({state:'visible'});
   const reel=await read();assert.ok(reel.stop.visible&&reel.stop.hit&&reel.fish.hit);
   await hit('fCast');const duplicate=await read();assert.ok(duplicate.reel?.visible,'still actively reeling');
   if(baseline){assert.ok(!duplicate.stop?.visible,'duplicate Fish physically removes cancel');console.log(JSON.stringify({width,height,baseline,start,bite,reel,duplicate,errors,api}));continue;}
   assert.ok(duplicate.stop?.visible&&duplicate.stop.hit,'duplicate Fish must not hide stop');
   await hit('fCancel');await p.locator('#fUI').waitFor({state:'hidden'});const after=await read();unchanged(start,after);
   await cast();const again=await read();assert.ok(again.stop?.visible&&again.stop.hit);await nativeAt(again.fish);const repeatBite=await read();assert.ok(repeatBite.hook?.visible&&repeatBite.stop?.visible&&repeatBite.stop.hit,'duplicate Fish must preserve current bite');await nativeAt(repeatBite.stop);await p.locator('#fUI').waitFor({state:'hidden'});const cancelledBite=await read();unchanged(start,cancelledBite);
   await hit('fCast');await hit('fGo');await p.locator('#fStop').waitFor({state:'visible'});await hit('fStop');await p.locator('#fUI').waitFor({state:'hidden'});unchanged(start,await read());
   if(!touch){
    await cast();await nativeAt((await read()).hook);await p.locator('#fReel').waitFor({state:'visible'});
    assert.equal(await p.evaluate(()=>document.activeElement.id),'fReel');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'fCancel');
    await p.keyboard.down('Space');await p.keyboard.down('Space');const held=await read();assert.ok(held.reel?.visible&&held.stop?.visible&&/0\/\d+ · misses 0\/3/.test(held.text),'focused held Space never hooks/reels');unchanged(start,held);await p.keyboard.up('Space');await p.locator('#fUI').waitFor({state:'hidden'});unchanged(start,await read());
    await cast();await nativeAt((await read()).hook);await p.locator('#fReel').waitFor({state:'visible'});await p.keyboard.press('Escape');await p.locator('#fUI').waitFor({state:'hidden'});unchanged(start,await read());
   }
   await cast();await p.locator('#fOk').waitFor({state:'visible',timeout:10000});const expired=await read();assert.match(expired.text,/got away/);assert.ok(!expired.stop?.visible&&!expired.hook?.visible&&!expired.reel?.visible);assert.deepEqual(expired.profile,start.profile);await hit('fOk');await p.locator('#fUI').waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);assert.deepEqual(api,[]);
   const inputs=await p.evaluate(()=>window.__fishInputs);assert.ok(inputs.some(i=>i.id==='fCancel'&&i.type===(touch?'touchstart':'click')));
   console.log(JSON.stringify({width,height,baseline,start,bite,reel,duplicate,after,repeatBite,cancelledBite,expired,inputs,errors,api}));
  }catch(e){console.error(JSON.stringify({width,height,baseline,diagnostic:await read().catch(()=>null),errors,api}),e);throw e;}
  finally{await ctx.close();}
 }
}finally{await browser.close();}

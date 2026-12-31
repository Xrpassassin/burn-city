// Native movement controls on real local practice mine. Never edit the mine,
// clock, player pose, terrain, bag, tool, or input results from test code.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {HUB} from '../client/mine/core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8683').origin,baseline=process.env.MINE_MOVE_BASELINE==='1',view=process.env.MINE_MOVE_VIEW;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true]].filter(([w,h])=>!view||view===w+'x'+h)){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),s=>s.close());
  const p=await ctx.newPage(),errors=[],requests=[];const cdp=touch?await ctx.newCDPSession(p):null;
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
  p.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))requests.push({method:r.method(),path:new URL(r.url()).pathname});});
  await ctx.addInitScript(()=>{window.__mineNative=[];for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture','click','keydown','keyup'])addEventListener(type,e=>{if(window.__mineNative.length<200)window.__mineNative.push({type,trusted:e.isTrusted,target:e.target?.closest('button')?.id||e.target?.id,id:e.pointerId,detail:e.detail,code:e.code});},{capture:true,passive:true})});
  const state=()=>p.evaluate(()=>window.__mineDebug.snapshot());
  const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:15000,polling:'raf'});
  const point=async id=>{const b=await p.locator('#'+id).boundingBox();assert.ok(b&&b.width>=44&&b.height>=44);const q={x:b.x+b.width/2,y:b.y+b.height/2};assert.ok(await p.evaluate(({id,x,y})=>document.getElementById(id).contains(document.elementFromPoint(x,y)),{id,...q}),'real control hit point '+id);return q;};
  const press=id=>touch?p.locator('#'+id).tap():p.locator('#'+id).click();
  const down=async(id,pointer=1)=>{const q=await point(id);if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...q,id:pointer}]});else{await p.mouse.move(q.x,q.y);await p.mouse.down();}return q;};
  const up=()=>touch?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):p.mouse.up();
  const audit=s=>{assert.deepEqual([s.edits,s.bag,s.credits,s.tier,s.pending,s.epoch],[0,0,0,0,false,0]);assert.ok(s.hub&&s.clear&&s.draws>0&&s.frames>0);};
  const at=(s,x,z)=>{assert.deepEqual(s.pos,{x,d:2,z});audit(s);};
  try{
   await p.goto(base+'/mine/?debug=1&controls=classic',{waitUntil:'domcontentloaded'});
   await wait(()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>2);
   const start=await state();assert.deepEqual(start.pos,HUB);audit(start);
   await down('forward');
   // Observe real rendered state while pointer remains down, not after click.
   await p.waitForTimeout(1050);
   const held=await state();
   if(baseline){at(held,0,0);await up();const released=await state();at(released,0,1);console.log(width+'x'+height+' REPRODUCED click-only walking',JSON.stringify({before:start.pos,held:held.pos,released:released.pos,heldMs:1050}));}
   else{
    at(held,0,2);assert.match(held.note,/Blocked/);
    await p.waitForTimeout(500);const wall=await state();at(wall,0,2);assert.equal(wall.note,held.note);
    await up();await p.waitForTimeout(450);const released=await state();at(released,0,2);
    // Tap commands still walk exactly one cell and never synthesize a second.
    await press('surface');at(await state(),0,0);
    await press('forward');at(await state(),0,1);
    await p.waitForTimeout(450);at(await state(),0,1);
    await press('back');at(await state(),0,0);
    // Real native keyboard click still owns one step (desktop and phone browser).
    await p.locator('#right').press('Enter');at(await state(),-1,0);
    await press('surface');at(await state(),0,0);
    // Release/cancel from an actual hold and then prove no delayed movement.
    const q=await down('left',2);
    await wait(()=>window.__mineDebug.snapshot().pos.x>0);
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});else await up();
    const cancel=await state();audit(cancel);await p.waitForTimeout(450);assert.deepEqual((await state()).pos,cancel.pos);
    await press('surface');at(await state(),0,0);
    // Surface interrupts an active repeat, not just one after release.
    const source=await down('forward',3);
    await wait(()=>window.__mineDebug.snapshot().pos.z>0);
    if(touch){
     const exit=await point('surface');
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...source,id:3},{...exit,id:4}]});
    }else await p.keyboard.press('KeyR');
    await wait(()=>window.__mineDebug.snapshot().pos.z===0);
    at(await state(),0,0);await p.waitForTimeout(450);at(await state(),0,0);await up();
    await p.waitForTimeout(450);at(await state(),0,0);
    // A new genuine press can move after the old pointer/cancel is released.
    await press('left');at(await state(),1,0);await press('surface');at(await state(),0,0);
    console.log(width+'x'+height+' PASS real hold, collision, single tap, keyboard, cancel and surface interruption',JSON.stringify({start:start.pos,held:{pos:held.pos,note:held.note,frames:held.frames,draws:held.draws},wall:wall.pos,released:released.pos,cancel:cancel.pos,final:(await state()).pos}));
   }
   const native=await p.evaluate(()=>window.__mineNative);assert.ok(native.some(e=>e.trusted&&e.type==='pointerdown'&&e.target==='forward')&&native.some(e=>e.trusted&&e.type==='pointerup'));
   if(!baseline&&touch)assert.ok(native.some(e=>e.trusted&&e.type==='pointercancel'&&e.target==='left'),'native touch cancellation reached movement button');
   assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
   console.log(width+'x'+height+' actual trusted events',JSON.stringify(native));
  }catch(e){console.log(width+'x'+height+' diagnosis',JSON.stringify(await state().catch(()=>null)),JSON.stringify(await p.evaluate(()=>window.__mineNative).catch(()=>null)));throw e;}
  finally{await ctx.close();}
 }
}finally{await browser.close();}

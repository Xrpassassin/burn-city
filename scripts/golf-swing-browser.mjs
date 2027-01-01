// Native mouse and touch drag, not synthetic DOM events; old city/putt tests run separately.
import assert from 'node:assert/strict';
import {createPractice} from '../client/golf/physics.mjs';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true],[568,320,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
  const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const cdp=touch?await ctx.newCDPSession(page):null;
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const press=el=>touch?el.tap():el.click();
  const read=()=>page.evaluate(()=>window.__golfDebug());
  const pad=page.locator('#swingPad'),ball=page.locator('#trackball');
  async function verifyShotFeedback(s){
   const shot=s.state.shot,ball=s.state.ball,d=q=>Math.hypot(q.x-shot.origin.x,q.z-shot.origin.z);
   const fmt=n=>n<10?n.toFixed(1):String(Math.round(n));
   const message=page.locator('#message');
   if(shot.outOfBounds)assert.match(await message.textContent(),/Out of bounds/);
   else{
    const lie=s.state.phase==='holed'?'Holed':await page.locator('#lie').textContent();
    assert.equal(await message.textContent(),'Carry '+fmt(d(shot.firstLanding))+' m · Total '+fmt(d(ball))+' m · '+lie);
   }
   assert.ok(await message.evaluate(el=>{const r=el.getBoundingClientRect(),field=document.querySelector('#field').getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=field.bottom-.1&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el}),'actual shot result stays visible inside the dock');
   console.log('actual measured shot feedback',width+'x'+height,await message.textContent());
  }

  const art=()=>ball.evaluate(el=>el.toDataURL());
  async function drag(points,whileHeld){
   const r=await ball.boundingBox();assert.ok(r&&r.width>=74&&Math.abs(r.width-r.height)<1);
   const p=([x,y])=>({x:r.x+x*r.width,y:r.y+y*r.height});
   try{
    for(let i=0;i<points.length;i++){
     const xy=p(points[i]);
     if(touch)await cdp.send('Input.dispatchTouchEvent',{type:i===0?'touchStart':'touchMove',touchPoints:[xy]});
     else if(i===0){await page.mouse.move(xy.x,xy.y);await page.mouse.down();}
     else await page.mouse.move(xy.x,xy.y);
     if(i===1&&whileHeld)await whileHeld(xy);
     if(i<points.length-1)await pause(i===0?90:35);
    }
   }finally{if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.mouse.up();}
  }
  try{
   await page.goto(base+'/golf/?swing=1&debug=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__golfDebug?.().rig==='ready'&&window.__golfDebug().renderCount>5,null,{timeout:60000});
   assert.equal(await page.locator('#windCue').isVisible(),true);
   const initialWind=(await read()).state.wind;assert.ok(Math.hypot(initialWind.x,initialWind.z)>1);
   assert.match(await page.locator('#windSpeed').textContent(),/m\/s/);
   const layout=await page.evaluate(()=>{const p=document.getElementById('swingPad').getBoundingClientRect(),v=document.getElementById('field').getBoundingClientRect();return {pad:{x:p.x,y:p.y,w:p.width,h:p.height},view:{bottom:v.bottom,h:v.height},scroll:document.documentElement.scrollHeight,height:innerHeight};});
   assert.ok(layout.pad.y>=layout.view.bottom&&layout.view.h>=(height<400?96:120)&&layout.pad.y+layout.pad.h<=height+1&&layout.scroll<=height+1,JSON.stringify(layout));
   for(const e of await page.locator('#controls button:visible,#controls select:visible,#controls input:visible').all())if(await e.isEnabled()){
    const r=await e.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,'native controls fit');
    assert.ok(await e.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));
   }
   if(shots)await page.screenshot({path:shots+'/gesture-tee-'+width+'.png'});
   // The visible trackball itself rotates under horizontal AND vertical thumb movement.
   const before=await art();await drag([[.5,.48],[.72,.48]]);const across=await art();assert.notEqual(across,before);assert.equal((await read()).state.strokes,0);
   await drag([[.5,.34],[.5,.64]]);assert.notEqual(await art(),across);assert.equal((await read()).state.strokes,0);
   await press(ball);assert.equal((await read()).state.strokes,0);
   if(touch){
    const r=await ball.boundingBox(),xy=(x,y)=>({x:r.x+r.width*x,y:r.y+r.height*y});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[xy(.5,.34)]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[xy(.5,.9)]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    assert.equal((await read()).state.strokes,0);
   }
   // Rotate during capture, return, then finish the old forward motion.
   const interrupted=[[.5,.34],[.5,.92],[.5,.06]];
   const meter=()=>page.locator('#gesturePower').evaluate(el=>el.style.width);
   await drag(interrupted,async xy=>{
    assert.equal(await pad.getAttribute('data-loaded'),'true');
    if(touch){
     // A secondary finger cannot take over the primary swing.
     const second={x:xy.x+12,y:xy.y-20,id:1};
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...xy,id:0},second]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...xy,id:0},{...second,y:xy.y-70}]});
     assert.equal(await meter(),'100%');
    }
    await page.setViewportSize({width:height,height:width});
    await page.waitForFunction(()=>document.querySelector('#swingPad').dataset.loaded==='false',null,{timeout:10000});
    assert.equal(await meter(),'0%');
    assert.match(await page.locator('#gestureHint').textContent(),/^Pull back/);
    await page.setViewportSize({width,height});
   });
   assert.equal((await read()).state.phase,'ready');
   const mode=page.locator('#swingMode');
   await drag(interrupted,async()=>{
    assert.equal(await pad.getAttribute('data-loaded'),'true');
    await mode.press('Enter');
    assert.equal(await pad.isVisible(),false);
    assert.equal(await meter(),'0%');
   });
   await press(mode);
   assert.equal((await read()).state.phase,'ready');
   console.log(width,'interrupted capture reset, mode switch safe',touch?'multi-touch':'mouse');
   // Only a windup: no stroke, no duplicate or accidental release.
   await drag([[.5,.34],[.5,.84],[.5,.69]]);assert.equal((await read()).state.strokes,0);assert.equal((await read()).state.phase,'ready');
   await page.locator('#spinMode').selectOption('backspin');
   await drag([[.5,.34],[.42,.90],[.47,.66],[.56,.36],[.57,.12]]);
   await page.waitForFunction(()=>window.__golfDebug().state.contactCount===1,null,{timeout:30000});
   let s=await read();assert.equal(s.state.shot.spin,'backspin');assert.deepEqual(s.state.shot.wind,initialWind);assert.ok(s.state.shot.shape>0.08&&s.state.shot.power>1&&s.state.shot.power<=100,JSON.stringify(s.state.shot));
   await page.waitForFunction(()=>['ready','holed'].includes(window.__golfDebug().state.phase),null,{timeout:90000});
   s=await read();assert.equal(s.state.contactCount,1);assert.ok(s.state.shot.firstLanding);await verifyShotFeedback(s);
   const replay=createPractice({wind:initialWind}),{id,angle,power,spin,shape}=s.state.shot;
   assert.ok(replay.start(id,angle,power,{spin,shape}));
   for(let i=0;i<100&&['moving','swing'].includes(replay.state.phase);i++)replay.advance(.25);
   // Physics uses Math.sin/cos/hypot and finite-difference terrain slopes.
   // Run an independent practice object using the very same served module
   // and JS engine as the real native shot. Exact gameplay equality remains
   // mandatory; differing Node/Chromium Math rounding must not weaken it.
   const sameEngine=await page.evaluate(async({wind,id,angle,power,spin,shape})=>{
    const {createPractice}=await import(new URL('./physics.mjs',location.href));
    const r=createPractice({wind});
    if(!r.start(id,angle,power,{spin,shape}))throw Error('independent browser replay rejected native shot');
    for(let i=0;i<100&&['moving','swing'].includes(r.state.phase);i++)r.advance(.25);
    return {ball:r.state.ball,shot:r.state.shot,strokes:r.state.strokes,phase:r.state.phase,penalties:r.state.penalties,contactCount:r.state.contactCount,shotElapsed:r.state.shotElapsed};
   },{wind:initialWind,id,angle,power,spin,shape});
   assert.deepEqual(s.state.ball,sameEngine.ball);
   assert.deepEqual(s.state.shot.firstLanding,sameEngine.shot.firstLanding);
   assert.equal(s.state.strokes,sameEngine.strokes);
   for(const k of ['phase','penalties','contactCount','shotElapsed'])assert.equal(s.state[k],sameEngine[k],k+' exact independent browser replay');
   assert.deepEqual(s.state.shot,sameEngine.shot);
   // Also independently replay in Node. Allow only roundoff of coordinates
   // between engines: 8 scaled machine epsilons (at 100m < 1.78e-13m),
   // not a gameplay distance tolerance. Match all other fields exactly.
   // Actual hosted failure was 1-2 representable steps; a 97-shot measured
   // comparison reproduced 16 roundoff-only differences, max scaled eps 1.005.
   let maxScaledEps=0;
   function checkCrossRuntime(a,b,coords,label){
    assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),label+' keys');
    for(const k of Object.keys(a)){
     if(!coords.includes(k)){assert.deepEqual(a[k],b[k],label+'.'+k);continue;}
     assert.ok(Number.isFinite(a[k])&&Number.isFinite(b[k]),label+'.'+k+' finite');
     const delta=Math.abs(a[k]-b[k]),unit=Number.EPSILON*Math.max(1,Math.abs(a[k]),Math.abs(b[k]));
     maxScaledEps=Math.max(maxScaledEps,delta/unit);
     assert.ok(delta<=8*unit,label+'.'+k+' cross-runtime roundoff: '+a[k]+' vs '+b[k]+' (scaled eps '+delta/unit+')');
    }
   }
   checkCrossRuntime(s.state.ball,replay.state.ball,['x','y','z'],'Node ball');
   checkCrossRuntime(s.state.shot.firstLanding,replay.state.shot.firstLanding,['x','z'],'Node first landing');
   assert.equal(s.state.strokes,replay.state.strokes);
   for(const k of ['phase','penalties','contactCount','shotElapsed'])assert.equal(s.state[k],replay.state[k],k+' exact Node replay');
   const {firstLanding:actualLanding,...actualShot}=s.state.shot,{firstLanding:nodeLanding,...nodeShot}=replay.state.shot;
   assert.deepEqual(actualShot,nodeShot);
   console.log(width,'exact same-browser replay; independent Node roundoff verified',JSON.stringify(s.state.shot),s.state.ball,s.state.strokes,'maxScaledEps',maxScaledEps);
   if(shots)await page.screenshot({path:shots+'/gesture-rest-'+width+'.png'});
   await press(page.locator('#restart'));const secondWind=(await read()).state.wind;assert.notDeepEqual(secondWind,initialWind);await page.locator('#spinMode').selectOption('roll');
   await drag([[.5,.34],[.5,.90],[.5,.65],[.5,.36],[.5,.12]]);
   await page.waitForFunction(()=>window.__golfDebug().state.contactCount===1,null,{timeout:30000});s=await read();assert.equal(s.state.shot.spin,'roll');assert.deepEqual(s.state.shot.wind,secondWind);assert.ok(Math.abs(s.state.shot.shape)<.05);
   await page.waitForFunction(()=>['ready','holed'].includes(window.__golfDebug().state.phase),null,{timeout:90000});
   await verifyShotFeedback(await read());await press(page.locator('#restart'));assert.match(await page.locator('#message').textContent(),/Select a club/);await press(page.locator('#swingMode'));assert.equal(await pad.isVisible(),false);assert.equal(await page.locator('#swing').isVisible(),true);
   assert.deepEqual(faults,[]);console.log(width+'x'+height,'native pull/flick; no accidental stroke; spin, curved shot, accessible controls',JSON.stringify(layout));
  }finally{await cdp?.detach();await ctx.close()}
 }
}finally{await browser.close()}

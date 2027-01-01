// Actual WebGL and native pointer/joystick buttons in the Mine's extraction
// loop. Controlled monotonic time only ensures deterministic mid-hold capture;
// real requestAnimationFrame, UI and input never substituted.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {readClassicLayout,assertClassicLayout} from './mine-classic-layout.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_FEEDBACK_SHOTS,before=process.env.MINE_FEEDBACK_BASELINE==='1';
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const configs=[['desktop',960,640,false],['portrait',320,568,true],['landscape',568,320,true]];
try{for(const [name,w,h,mobile] of configs){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await ctx.addInitScript(()=>{
  if(location.pathname!=='/mine/')return;
  const native=performance.now.bind(performance),raf=requestAnimationFrame,timer=setTimeout,date=Date.now;
  let held=null,offset=0;Object.defineProperty(performance,'now',{configurable:true,value:()=>held??native()+offset});
  window.__feedbackClock={pause(){held=performance.now();},advance(ms){if(held===null||ms<0)throw Error('invalid fixture advance');held+=ms;},resume(){offset=held-native();held=null;},native:()=>raf===requestAnimationFrame&&timer===setTimeout&&date===Date.now};
 });
 const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 try{
  await p.goto(origin+'/mine/?debug=1&controls=classic',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
  const read=()=>p.evaluate(()=>window.__mineDebug.snapshot()),press=async id=>mobile?p.locator('#'+id).tap():p.locator('#'+id).click();
  const layout=()=>p.evaluate(()=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};const box=(id)=>rect(document.getElementById(id));
   const d=document.getElementById('dig'),style=getComputedStyle(d),ctx=document.createElement('canvas').getContext('2d');ctx.font=style.font;
   const labels=[...d.querySelectorAll('span')].filter(s=>getComputedStyle(s).display!=='none'),label=labels.length?labels.map(s=>s.textContent).join(''):d.textContent;
   const textRects=e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].map(r=>({x:r.x,y:r.y,w:r.width,h:r.height}));};
   const controls=[...document.querySelectorAll('button,#city-return')].filter(e=>e.getClientRects().length).map(e=>{const r=rect(e);return {id:e.id,...r,hit:e.disabled||document.elementFromPoint(r.x+r.w/2,r.y+r.h/2)===e}});
   const prog=document.getElementById('progress'),message=document.getElementById('message'),m=rect(message),r=rect(prog);
   const overlap=Math.max(0,Math.min(m.y+m.h,r.y+r.h)-Math.max(m.y,r.y));
   return {dig:{...rect(d),label,aria:d.getAttribute('aria-label'),textWidth:ctx.measureText(label).width,padding:parseFloat(style.paddingLeft)+parseFloat(style.paddingRight),clientW:d.clientWidth,rendered:labels.flatMap(textRects).length?labels.flatMap(textRects):textRects(d),hit:document.elementFromPoint(d.getBoundingClientRect().x+d.clientWidth/2,d.getBoundingClientRect().y+d.clientHeight/2)===d},view:box('view'),reticle:rect(document.querySelector('.reticle')),target:box('target'),progress:{...r,value:prog.value,visible:r.w>0&&r.h>0,overlap},message:{...m,text:message.textContent,rendered:textRects(message),scrollW:message.scrollWidth,clientW:message.clientWidth,scrollH:message.scrollHeight,clientH:message.clientHeight},controls,scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],nativeClock:window.__feedbackClock.native()};
  });
  const shot=async label=>{if(shots)await p.screenshot({path:shots+'/'+name+'-'+(before?'before':'after')+'-'+label+'.png'});};
  const cdp=mobile?await ctx.newCDPSession(p):null;
  async function start(){const b=await p.locator('#dig').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});else{await p.mouse.move(x,y);await p.mouse.down();}assert.equal((await read()).pending,true);}
  async function stop(){if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.mouse.up();}
  const wait=fn=>p.waitForFunction(fn,null,{timeout:15000});
  const advance=ms=>p.evaluate(ms=>window.__feedbackClock.advance(ms),ms);
  function fit(l){
   assert.ok(l.nativeClock&&l.scroll[0]<=w+1&&l.scroll[1]<=h+1);
   for(const r of l.controls){assert.ok(r.w>=43.9&&r.h>=43.9&&r.hit&&r.x>=-1&&r.y>=-1&&r.x+r.w<=w+1&&r.y+r.h<=h+1,JSON.stringify(r));const v=l.view;assert.ok(r.x+r.w<=v.x+.5||r.x>=v.x+v.w-.5||r.y+r.h<=v.y+.5||r.y>=v.y+v.h-.5);}
   assert.ok(l.view.w>=150&&l.view.h>=120);
   assert.equal(l.dig.aria,'Hold to dig');assert.ok(l.dig.hit);
   if(!before){
    assert.ok(l.dig.textWidth<=l.dig.clientW-l.dig.padding+.25,'visible hold label fits '+JSON.stringify(l.dig));
    assert.ok(l.dig.rendered.length&&l.dig.rendered.every(t=>t.x>=l.dig.x+.5&&t.x+t.w<=l.dig.x+l.dig.w-.5&&t.y>=l.dig.y&&t.y+t.h<=l.dig.y+l.dig.h),'actual rendered hold label not clipped');
    const m=l.message;assert.ok(m.scrollW<=m.clientW+1&&m.scrollH<=m.clientH+1&&m.rendered.length&&m.rendered.every(t=>t.x>=m.x&&t.x+t.w<=m.x+m.w&&t.y>=m.y&&t.y+t.h<=m.y+m.h),'actual rendered status text not clipped');
   }
  }
  const initial=await layout();fit(initial);if(!before)assertClassicLayout(await readClassicLayout(p),w,h,name+' idle');if(!before)assert.equal(initial.progress.visible,false);await shot('idle');
  await p.evaluate(()=>window.__feedbackClock.pause());
  try{
   // Short native hold, capture actual mid-extraction and release before the
   // unchanged 720ms iron deadline. No award for an incomplete hold.
   await start();await advance(360);await wait(()=>Math.abs(document.getElementById('progress').value-.5)<.02);
   const mid=await layout(),pending=await read();fit(mid);if(!before)assertClassicLayout(await readClassicLayout(p),w,h,name+' active');assert.ok(pending.pending&&pending.edits===0&&pending.bag===0&&mid.progress.visible);
   if(before){assert.ok(mid.progress.overlap>0,'reproduce existing progress/status overlap');if(w<=568)assert.ok(mid.dig.textWidth>mid.dig.clientW-mid.dig.padding,'reproduce clipped hold text');}
   else{assert.equal(mid.progress.overlap,0);assert.ok(mid.progress.y+mid.progress.h+2<=mid.message.y,'progress and status separated');assert.ok(mid.progress.y>=mid.reticle.y+mid.reticle.h,'progress stays below aim');assert.match(mid.message.text,/Extracting Iron · keep holding/);}
   await shot('half-hold');await stop();await wait(()=>!window.__mineDebug.snapshot().pending&&document.getElementById('progress').value===0);
   let s=await read();assert.equal(s.edits,0);assert.equal(s.bag,0);if(!before)assert.equal((await layout()).progress.visible,false);
   // Native holds still use original mine timing, yield and movement rules.
   async function extract(expected){
    const old=(await read()).edits;await start();try{await advance(721);await wait(()=>!window.__mineDebug.snapshot().pending);}finally{await stop();}
    const v=await read();assert.equal(v.edits,old+1);assert.equal(v.bag,expected);assert.ok(v.clear);if(!before)assert.equal((await layout()).progress.visible,false);return v;
   }
   s=await extract(3);assert.match(s.note,/Recovered 3 iron/);await shot('recovered');
   await press('forward');await press('forward');assert.deepEqual((await read()).pos,{x:0,d:2,z:2});
   await press('forward');assert.match((await read()).note,/Blocked/);
   for(let i=0;i<3;i++)await press('aim-down');s=await read();assert.equal(s.target.material,'iron');await extract(6);await press('forward');assert.deepEqual((await read()).pos,{x:0,d:2,z:3});
   for(let i=0;i<2;i++)await press('aim-down');s=await read();assert.equal(s.target.material,'iron');await extract(9);await press('lower');assert.deepEqual((await read()).pos,{x:0,d:3,z:3});
   await press('surface');s=await read();assert.deepEqual(s.pos,{x:0,d:2,z:0});assert.equal(s.bag,9);
   await press('sell');s=await read();assert.equal(s.credits,36);assert.equal(s.bag,0);
   await press('upgrade');s=await read();assert.equal(s.tier,1);assert.equal(s.credits,12);
   await wait(()=>document.getElementById('tool').textContent==='Reinforced pickaxe');await shot('upgraded');
   console.log(name,before?'baseline':'fixed',JSON.stringify({initial,mid,final:{edits:s.edits,bag:s.bag,tier:s.tier,credits:s.credits,pos:s.pos},faults}));
  }finally{await p.evaluate(()=>window.__feedbackClock.resume());}
  assert.deepEqual(faults,[]);
 }finally{await ctx.close();}
}}finally{await browser.close();}

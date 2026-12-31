// Real browser + source CSS, all supported compact layouts and common system
// font fallbacks. Only the font-family is stressed; no button text, state,
// input or geometry is changed. Baseline mode is local reproduction only.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readClassicLayout,assertClassicLayout} from './mine-classic-layout.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8785').origin,baseline=process.env.MINE_CLASSIC_BASELINE==='1';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const desktop=[[960,640],[760,560]],phone=[[320,568],[360,640],[375,667],[390,844],[412,915],[500,320],[568,320],[640,360],[667,375],[736,414],[844,390]];
const fonts=['system-ui','DejaVu Sans','Liberation Sans','Noto Sans','monospace'];let samples=0,clipped=0;
try{for(const [touch,views] of [[false,desktop],[true,phone]]){
 const ctx=await browser.newContext({viewport:{width:views[0][0],height:views[0][1]},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/mine/?debug=1&controls=classic',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0);
 for(const [w,h] of views){await page.setViewportSize({width:w,height:h});for(const font of fonts){
  const style=await page.addStyleTag({content:`#mine:not(.direct) .controls button {font-family:${font==='system-ui'||font==='monospace'?font:JSON.stringify(font)+',sans-serif'} !important}`});
  try{await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));const layout=await readClassicLayout(page);++samples;const bad=layout.controls.filter(r=>r.clip);if(bad.length){clipped+=bad.length;console.log('CLIP',w,h,font,JSON.stringify(bad.map(r=>({id:r.id,w:r.w,h:r.h,runs:r.runs}))));}
   if(!baseline)assertClassicLayout(layout,w,h,`${w}x${h} ${font}`);
   const s=await page.evaluate(()=>window.__mineDebug.snapshot());assert.equal(s.controls,'classic');assert.equal(s.edits,0);assert.equal(s.bag,0);assert.equal(s.tier,0);
  }finally{await style.evaluate(n=>n.remove());}
 }}assert.deepEqual(errors,[]);await ctx.close();
}}finally{await browser.close();}
assert.equal(samples,(desktop.length+phone.length)*fonts.length);if(baseline)assert.ok(clipped>0,'at least one actual prior label clip reproduced with common font fallback');else assert.equal(clipped,0);
console.log('Classic layout font matrix',JSON.stringify({baseline,samples,clipped,viewports:desktop.length+phone.length,fonts}));

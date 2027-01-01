import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {CLUBS} from '../client/golf/physics.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const before=process.env.GOLF_CLUB_BASELINE==='1',shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true],[568,320,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin+'/golf/?round=5&debug=1',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>{const v=window.__golfDebug?.();return v?.rig==='ready'&&v.renderCount>=5&&v.calls>7&&v.cameraError<.12&&v.state.phase==='ready'},null,{timeout:60000});
  const picker=p.locator('#club');
  function layout(){return p.evaluate(()=>{
    const el=document.getElementById('club'),r=el.getBoundingClientRect(),style=getComputedStyle(el);
    const canvas=document.createElement('canvas'),x=canvas.getContext('2d');x.font=style.font;
    const label=el.selectedOptions[0]?.textContent||'',field=document.getElementById('field').getBoundingClientRect(),d=window.__golfDebug(),ball=document.getElementById('trackball'),b=ball.getBoundingClientRect();
    return {label,value:el.value,aria:el.selectedOptions[0]?.getAttribute('aria-label'),w:r.width,h:r.height,textWidth:x.measureText(label).width,oldDriverWidth:x.measureText('Drv 235m').width,font:style.font,fontFamily:style.fontFamily,clientW:el.clientWidth,padding:parseFloat(style.paddingLeft)+parseFloat(style.paddingRight),fieldH:field.height,fieldW:field.width,phase:d.state.phase,strokes:d.state.strokes,aim:document.getElementById('aim').value,power:document.getElementById('power').value,spin:document.getElementById('spinMode').value,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el,spinner:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===ball,scroll:document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1};
  })}
  const start=await layout();
  if(shots)await p.screenshot({path:shots+'/'+(before?'before':'after')+'-'+width+'.png'});
  const records=[];
  if(touch)await picker.tap();else{await picker.click();await p.keyboard.press('Escape');}
  // The native select popup is OS-managed; Playwright selects the real option.
  for(const c of CLUBS){
   await picker.selectOption(c.id);
   const r=await layout();
   assert.equal(r.value,c.id);assert.equal(r.phase,'ready');assert.equal(r.strokes,0);assert.equal(r.aim,start.aim);assert.equal(r.spin,start.spin);if(c.id!=='putter')assert.equal(r.power,start.power);
   assert.ok(r.hit&&r.spinner&&r.scroll&&r.h>=44&&r.w>=44&&r.fieldH>=height*.45,JSON.stringify(r));
   if(before)assert.equal(r.label,c.label);
   else {
     assert.equal(r.aria,c.id==='putter'?'Putter (rolls, no carry)':c.label+', rated carry '+c.carry+' metres');
     assert.equal(r.label,c.id==='putter'?'Putter':width===960?c.label+' · '+c.carry+' m':({driver:'D',pw:'PW',sw:'SW',lw:'LW'}[c.id]??c.id)+'\u202f'+c.carry+'m');
     assert.ok(r.textWidth<=r.clientW-r.padding-20, 'visible option fits native arrow reserve '+JSON.stringify(r));
   }
   records.push(r);
  }
  // The hosted Ubuntu runner's wider DejaVu Sans bold glyphs exposed the
  // native arrow collision. Repeat all real options under that font in the
  // short landscape profile, with the exact same arrow/target/viewport gate.
  const stress=[];
  if(!before&&width===568){
   const style=await p.addStyleTag({content:'#club{font-family:"DejaVu Sans",sans-serif!important;font-weight:700!important}'});
   try{
    const pre=await layout();
    for(const c of CLUBS){
     await picker.selectOption(c.id);const r=await layout();
     assert.equal(r.value,c.id);assert.equal(r.phase,'ready');assert.equal(r.strokes,0);assert.equal(r.aim,pre.aim);assert.equal(r.spin,pre.spin);
     if(c.id!=='putter')assert.equal(r.power,pre.power);
     assert.equal(r.aria,c.id==='putter'?'Putter (rolls, no carry)':c.label+', rated carry '+c.carry+' metres');
     assert.equal(r.label,c.id==='putter'?'Putter':({driver:'D',pw:'PW',sw:'SW',lw:'LW'}[c.id]??c.id)+'\u202f'+c.carry+'m');
     assert.match(r.fontFamily,/DejaVu Sans/);
     assert.ok(r.hit&&r.spinner&&r.scroll&&r.h>=44&&r.w>=44&&r.fieldH>=height*.45,JSON.stringify(r));
     assert.ok(r.textWidth<=r.clientW-r.padding-20,'wide-font visible option fits native arrow reserve '+JSON.stringify(r));
     stress.push(r);
     if(shots&&c.id==='driver')await p.screenshot({path:shots+'/after-568-wide-font-driver.png'});
     if(shots&&c.id==='3w')await p.screenshot({path:shots+'/after-568-wide-font-wood.png'});
    }
   }finally{await style.evaluate(el=>el.remove());}
  }
  if(!before){
   assert.equal(await picker.getAttribute('aria-label'),'Club, rated carry in metres (reference only)');
   assert.equal(await p.locator('#clubRated').isVisible(),true);
   assert.equal(await p.locator('#clubRated').innerText(),'Rated\ncarry');
   await picker.selectOption('driver');
   const rating=(await layout()).label,aim=p.locator('#aim'),box=await aim.boundingBox();
   const position={x:box.width*.75,y:box.height/2};
   if(touch)await aim.tap({position});else await aim.click({position});
   const aimed=await layout();assert.notEqual(aimed.aim,start.aim);assert.equal(aimed.label,rating);assert.equal(aimed.strokes,0);
   await p.locator('#spinMode').selectOption('backspin');
   const spun=await layout();assert.equal(spun.label,rating);assert.equal(spun.spin,'backspin');assert.equal(spun.strokes,0);
   if(width===320){
    await p.setViewportSize({width:960,height:640});
    await p.waitForFunction(()=>document.querySelector('#club').selectedOptions[0].textContent==='Driver · 235 m');
    const rotated=await layout();assert.equal(rotated.value,'driver');assert.equal(rotated.aim,spun.aim);assert.equal(rotated.spin,spun.spin);assert.equal(rotated.power,spun.power);assert.equal(rotated.strokes,0);
   }
   // The existing classic/legacy mode and its labels stay exactly untouched.
   await p.goto(origin+'/golf/?debug=1&swing=1&compact=0',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__golfDebug?.()?.rig==='ready',null,{timeout:60000});
   assert.deepEqual(await p.locator('#club option').allTextContents(),CLUBS.map(c=>c.label));
   assert.equal(await p.locator('#clubRated').isVisible(),false);
  }
  console.log(JSON.stringify({width,height,start,records,stress,errors}));assert.deepEqual(errors,[]);
  await ctx.close();
 }
}finally{await browser.close()}

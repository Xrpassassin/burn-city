const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const {bearing}=await import('../client/golf/course.mjs');
 const base=process.argv[2]||'http://127.0.0.1:8382';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
 for(const [width,height] of [[960,640],[390,844],[568,320]]){
  const touch=width<900;
  const p=await b.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'/golf/?round=9&debug=1');
  await p.waitForFunction(()=>window.__golfDebug,null,{timeout:60000});
  const click=s=>touch?p.tap(s):p.click(s);
  await click('#swingMode');
  if(await p.getAttribute('#holeMap','aria-expanded')==='false')await click('#holeMap');
  for(const [id,value] of [['fineAim','-18.25'],['finePower','42']]){
   await click('#'+id);
   await p.keyboard.press('Control+a');
   await p.keyboard.type(value);
   await p.waitForFunction(()=>document.querySelector('#holeMap').getAttribute('aria-busy')==='false');
   const status=await p.evaluate(()=>({
    focus:document.activeElement.id,angle:document.querySelector('#aim').value,
    power:document.querySelector('#power').value,label:document.querySelector('#holeMap').getAttribute('aria-label'),
    strokes:window.__golfDebug().state.strokes
   }));
   console.log(width,id,status);
   if(process.env.GOLF_SHOTS)await p.screenshot({path:process.env.GOLF_SHOTS+'/'+width+id+'.png'});
   assert.equal(status.focus,id);
   assert.equal(status.strokes,0);
   assert.equal(status.angle,'-18.25');
   assert.equal(status.power,id==='fineAim'?'95':'42');
   assert(status.label.includes('Aim: -18.25°')&&status.label.includes(' '+status.power+'% power.'));
  }
  await click('#swing');
  await p.waitForFunction(()=>window.__golfDebug().state.strokes===1);
  const {state,course}=await p.evaluate(()=>window.__golfDebug());
  const relative=state.shot.angle-bearing(course.tee,course.pin);
  console.log(width,'shot',relative,state.shot.power,state.strokes);
  assert(Math.abs(relative+18.25)<1e-8);
  assert.equal(state.shot.power,42);
  assert.deepEqual(errors,[],'no uncaught browser errors');
  await p.close();
 }
 }finally{await b.close()}
})();

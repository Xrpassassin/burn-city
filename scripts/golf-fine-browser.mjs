import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {bearing} from '../client/golf/course.mjs';
const base=process.argv[2]||'http://127.0.0.1:8382';
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height] of [[960,640],[390,844],[568,320]]){
  const touch=width<900;
  const p=await b.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await p.goto(base+'/golf/?debug=1&swing=1&compact=1');
  await p.waitForFunction(()=>window.__golfDebug);
  const click=s=>touch?p.tap(s):p.click(s);
  await click('#swingMode');
  await p.fill('#fineAim','1.1');
  await p.press('#fineAim','Tab');
  const inputs=await p.evaluate(()=>[fineAim.value,aim.value,fineAim.validity.valid]);
  console.log(width,inputs);
  await click('#swing');
  if(process.env.REPRO){
    await p.waitForTimeout(600);
    console.log(await p.evaluate(()=>[fineAim.validationMessage,__golfDebug().state.strokes]));
    assert.equal(inputs[2],false);
  }else{
    assert.deepEqual(inputs,['1.1','1.1',true]);
    await p.waitForFunction(()=>__golfDebug().state.strokes===1);
    const {state,course}=await p.evaluate(()=>__golfDebug());
    assert.ok(Math.abs(state.shot.angle-bearing(course.tee,course.pin)-1.1)<1e-8);
    console.log(width,state.phase,state.strokes,state.shot.angle);
  }
  if(process.env.GOLF_SHOTS)await p.screenshot({path:process.env.GOLF_SHOTS+'/fine-'+width+'.png'});
  await p.close();
 }
}finally{await b.close()}

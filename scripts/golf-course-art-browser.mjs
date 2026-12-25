// Native paired rendering at the same tee and same actual shot in both variants.
// Full golf and trackball/return suites remain independent and unchanged.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const snap=page=>page.evaluate(()=>window.__golfDebug());
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true]]){
  let baseline;
  for(const art of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   const press=e=>touch?e.tap():e.click();
   try{
    await page.goto(base+'/golf/?debug=1&swing=1&courseart='+(art?1:0),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__golfDebug?.().rig==='ready'&&window.__golfDebug().renderCount>5&&window.__golfDebug().calls>7,null,{timeout:60000});
    const tee=await snap(page);
    assert.equal(tee.courseArt.enabled,art);assert.equal(tee.state.strokes,0);
    assert.equal(tee.courseArt.textureBytes,art?524288:0);
    assert.ok(tee.triangles<220000,'existing golf budget');
    assert.ok(await page.locator('#trackball').isVisible());assert.ok(await page.locator('#windCue').isVisible());
    for(const point of [tee.ball,tee.head,...tee.feet])
     assert.ok(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='course',point),'unobstructed golfer/ball');
    const field=await page.locator('#course').screenshot();
    if(shots)await page.screenshot({path:shots+'/course-'+(art?'after':'before')+'-tee-'+width+'.png'});
    // Accessible native controls give exactly the same shot and wind on both
    // materials; the independent trackball suite still verifies real drags.
    await press(page.locator('#swingMode'));assert.equal(await page.locator('#club').inputValue(),'5i');assert.equal(await page.locator('#finePower').inputValue(),'95');assert.equal(await page.locator('#fineAim').inputValue(),'0');
    await page.locator('#spinMode').selectOption('roll');
    await page.locator('#swing').scrollIntoViewIfNeeded();await press(page.locator('#swing'));
    await page.waitForFunction(()=>['ready','holed'].includes(window.__golfDebug().state.phase)&&window.__golfDebug().state.strokes===1,null,{timeout:90000});
    const landed=await snap(page);assert.equal(landed.state.contactCount,1);assert.equal(landed.state.shot.spin,'roll');assert.ok(landed.state.shot.firstLanding);
    assert.ok(Math.hypot(landed.state.wind.x,landed.state.wind.z)>1);
    if(landed.state.phase==='ready'){
      await press(page.locator('#swingMode'));
      await page.waitForFunction(()=>{const v=window.__golfDebug();return [v.ball,v.head,...v.feet].every(p=>document.elementFromPoint(p.x,p.y)?.id==='course')},null,{timeout:15000});
    }
    if(shots)await page.screenshot({path:shots+'/course-'+(art?'after':'before')+'-approach-'+width+'.png'});
    assert.deepEqual(errors,[]);
    if(!art)baseline={tee,landed,field};
    else{
      for(const k of ['terrain','terrainVertices','trunks','foliageCounts'])assert.deepEqual(tee.courseArt[k],baseline.tee.courseArt[k],'native scene matches exact '+k);
      assert.notEqual(tee.courseArt.foliageShape,baseline.tee.courseArt.foliageShape,'real changed crown geometry');
      assert.ok(tee.calls<=baseline.tee.calls&&tee.triangles<=baseline.tee.triangles,'no draw or triangle increase at tee');
      assert.ok(!field.equals(baseline.field),'rendered scene actually changes');
      for(const k of ['ball','shot','strokes','penalties','contactCount','wind'])assert.deepEqual(landed.state[k],baseline.landed.state[k],'unchanged actual shot '+k);
      console.log(width+'x'+height,'paired native texture and varied silhouettes; identical terrain and shot',JSON.stringify({before:baseline.tee.courseArt,after:tee.courseArt,calls:[baseline.tee.calls,tee.calls],triangles:[baseline.tee.triangles,tee.triangles],landing:landed.state.shot.firstLanding,ball:landed.state.ball}));
    }
    await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:60000});
   }finally{await ctx.close()}
  }
 }
}finally{await browser.close()}

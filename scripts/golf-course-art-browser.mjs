// Native paired rendering at the same tee and same actual shot in both variants.
// Full golf and trackball/return suites remain independent and unchanged.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const snap=page=>page.evaluate(()=>window.__golfDebug());
// A projected screen coordinate alone can pass even when a fresh buffer is
// transparent. Decode the very viewport screenshot we save as evidence and
// require actual course/rig/ball pixels (no retries or visual placeholders).
async function approachPixels(page,frame,path){
 const field=await page.locator('#course').boundingBox();
 const png=await page.screenshot(path?{path}:{});
 const pixels=await page.evaluate(async({png,field,frame})=>{
  const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
  const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();
  const data=ctx.getImageData(0,0,c.width,c.height).data;
  const pixel=(x,y)=>{x=Math.floor(x);y=Math.floor(y);if(x<0||y<0||x>=c.width||y>=c.height)return null;const k=(y*c.width+x)*4;return [data[k],data[k+1],data[k+2]]};
  const colors=new Set();let blank=0,grass=0,samples=0;
  for(let y=field.y+field.height*.23;y<field.y+field.height*.83;y+=2)for(let x=field.x+field.width*.17;x<field.x+field.width*.83;x+=2){
   const p=pixel(x,y);if(!p)continue;const [r,g,b]=p;samples++;
   if(r===158&&g===183&&b===179)blank++;
   if(g>r+10&&g>b+22)grass++;
   colors.add(p.map(v=>v>>4).join(','));
  }
  const patch=(x,y,radius)=>{const out=[];for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){const p=pixel(x+dx,y+dy);if(p)out.push(p)}return out};
  const feet={x:(frame.feet[0].x+frame.feet[1].x)/2,y:(frame.feet[0].y+frame.feet[1].y)/2};
  const torso={x:(frame.head.x+feet.x)/2,y:(frame.head.y+feet.y)/2};
  const body=patch(torso.x,torso.y,Math.max(3,Math.ceil(Math.hypot(frame.head.x-feet.x,frame.head.y-feet.y)*.16)));
  const bodyLight=body.map(p=>(p[0]+p[1]+p[2])/3);
  const ball=patch(frame.ball.x,frame.ball.y,Math.max(2,Math.ceil(field.height*.017)));
  return {samples,colors:colors.size,blank:blank/samples,grass:grass/samples,bodyMin:Math.min(...bodyLight),bodyContrast:Math.max(...bodyLight)-Math.min(...bodyLight),ballHighlights:ball.filter(p=>Math.min(...p)>=138&&Math.max(...p)-Math.min(...p)<=55).length};
 },{png:png.toString('base64'),field,frame:{head:frame.head,feet:frame.feet,ball:frame.ball}});
 assert.ok(pixels.samples>100&&pixels.colors>12&&pixels.blank<.1&&pixels.grass>.2,'actual green/horizon pixels, not CSS background '+JSON.stringify(pixels));
 assert.ok(pixels.bodyMin<105&&pixels.bodyContrast>35,'actual contrasting golfer pixels '+JSON.stringify(pixels));
 assert.ok(pixels.ballHighlights>0,'actual ball-area highlight '+JSON.stringify(pixels));
 console.log('approach image evidence',JSON.stringify(pixels));
 return png;
}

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
    assert.equal(landed.state.phase,'ready','known shot leaves a green approach');assert.equal(await page.locator('#lie').textContent(),'Green');
    const classicFrame=landed.renderCount;
    await press(page.locator('#swingMode'));
    await page.waitForFunction(before=>{
     const v=window.__golfDebug(),r=document.querySelector('#field').getBoundingClientRect();
     return v.renderCount>=before+4&&v.cameraError<.12&&v.renderedViewport?.width===Math.max(1,Math.floor(r.width))&&v.renderedViewport?.height===Math.max(1,Math.floor(r.height))&&
      v.rig==='ready'&&v.golferVisible&&v.ballVisible&&v.calls>7&&document.querySelector('#swingMode').getAttribute('aria-pressed')==='true'&&
      [v.ball,v.head,...v.feet].every(p=>p&&p.z>-1&&p.z<1&&document.elementFromPoint(p.x,p.y)?.id==='course');
    },classicFrame,{timeout:15000});
    const approach=await snap(page);
    const approachImage=await approachPixels(page,approach,shots&&shots+'/course-'+(art?'after':'before')+'-approach-'+width+'.png');
    assert.deepEqual(errors,[]);
    if(!art)baseline={tee,landed,field,approachImage};
    else{
      for(const k of ['terrain','terrainVertices','trunks','foliageCounts'])assert.deepEqual(tee.courseArt[k],baseline.tee.courseArt[k],'native scene matches exact '+k);
      assert.notEqual(tee.courseArt.foliageShape,baseline.tee.courseArt.foliageShape,'real changed crown geometry');
      assert.ok(tee.calls<=baseline.tee.calls&&tee.triangles<=baseline.tee.triangles,'no draw or triangle increase at tee');
      assert.ok(!field.equals(baseline.field),'rendered tee actually changes');
      assert.ok(!approachImage.equals(baseline.approachImage),'rendered green approach actually changes');
      for(const k of ['ball','shot','strokes','penalties','contactCount','wind'])assert.deepEqual(landed.state[k],baseline.landed.state[k],'unchanged actual shot '+k);
      console.log(width+'x'+height,'paired native texture and varied silhouettes; identical terrain and shot',JSON.stringify({before:baseline.tee.courseArt,after:tee.courseArt,calls:[baseline.tee.calls,tee.calls],triangles:[baseline.tee.triangles,tee.triangles],landing:landed.state.shot.firstLanding,ball:landed.state.ball}));
    }
    await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:60000});
   }finally{await ctx.close()}
  }
 }
}finally{await browser.close()}

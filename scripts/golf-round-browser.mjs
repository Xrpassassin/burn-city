// Play the complete real original mini-round through native controls. No
// debug mutation, scoring shortcuts, fixture ball teleport or state injection.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {ROUND_PLAN,ROUND_TOTAL} from './golf-round-test-plan.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const expectedClubs=['5i','8i','3w'],expectedWinds=[{x:2.3,z:-1.4},{x:-2.2,z:1.5},{x:1.2,z:2.5}];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true],[568,320,true]]){
  const side=height<500&&width>=500;
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block',reducedMotion:'reduce'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
  await ctx.addInitScript(()=>{try{localStorage.setItem('bc_guide','1')}catch{}});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
  const cdp=touch?await ctx.newCDPSession(page):null;
  const press=e=>touch?e.tap():e.click();
  const snap=()=>page.evaluate(()=>window.__golfDebug());
  const ball=page.locator('#trackball'),pad=page.locator('#swingPad'),toggle=page.locator('#swingMode'),next=page.locator('#restart');
  async function readyCity(){
   await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   return page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,mode:window.__city.getMode()}));
  }
  async function readyHole(hole,after=0){
   await page.waitForFunction(({h,before})=>{
    const v=window.__golfDebug?.(),r=document.querySelector('#field').getBoundingClientRect();
    return v&&v.course.hole===h&&v.rig==='ready'&&v.state.phase==='ready'&&v.renderCount>=before+5&&v.calls>7&&v.cameraError<.12&&
     v.renderedViewport?.width===Math.max(1,Math.floor(r.width))&&v.renderedViewport?.height===Math.max(1,Math.floor(r.height))&&
     v.golferVisible&&v.ballVisible&&[v.ball,v.head,...v.feet].every(p=>p&&p.z>-1&&p.z<1&&document.elementFromPoint(p.x,p.y)?.id==='course');
   },{h:hole,before:after},{timeout:60000});
   const v=await snap();assert.ok(v.grip.left<.05&&v.grip.right<.05&&v.triangles<220000,'actual rig and render budget');return v;
  }
  async function layout(gesture){
   const v=await page.evaluate(()=>{
    const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
    return {field:box('field'),dock:box('controls'),wind:box('windCue'),ball:box('trackball'),scroll:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth};
   });
   assert.ok(v.scroll<=height+1&&v.scrollWidth<=width+1,'round controls no document scroll '+JSON.stringify(v));
   assert.ok(side?v.dock.x>=v.field.right-.1:v.dock.y>=v.field.bottom-.1,'round field and dock separate');
   assert.ok(v.wind.x>=v.field.x&&v.wind.right<=v.field.right+1&&v.wind.y>=v.field.y&&v.wind.bottom<=v.field.bottom+1);
   if(gesture)assert.ok(v.field.h>=height*.45&&v.ball.w>=82&&Math.abs(v.ball.w-v.ball.h)<.1,'native compact field and trackball');
   else assert.ok(v.field.h>=120,'visible course with fine controls');
   for(const el of await page.locator('#controls button:visible,#controls select:visible,#controls input:visible,#return').all()){
    const r=await el.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.x>=-.1&&r.y>=-.1&&r.x+r.width<=width+1&&r.y+r.height<=height+1,'round 44px control fits '+JSON.stringify({id:await el.getAttribute('id'),r}));
    assert.ok(await el.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),'round control hittable');
   }
   return v;
  }
  async function pixels(name){
   const field=await page.locator('#course').boundingBox(),png=await page.screenshot(shots?{path:shots+'/'+name+'-'+width+'.png'}:{});
   const stats=await page.evaluate(async({png,field})=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const x=c.getContext('2d');x.drawImage(bitmap,0,0);bitmap.close();
    const d=x.getImageData(0,0,c.width,c.height).data,colors=new Set();let n=0,grass=0,blank=0;
    for(let y=Math.floor(field.y+field.height*.2);y<field.y+field.height*.84;y+=2)for(let px=Math.floor(field.x+field.width*.15);px<field.x+field.width*.85;px+=2){
     const k=(y*c.width+px)*4,r=d[k],g=d[k+1],b=d[k+2];n++;if(g>r+10&&g>b+22)grass++;if(r===158&&g===183&&b===179)blank++;colors.add([r>>4,g>>4,b>>4].join(','));
    }
    return {n,grass:grass/n,blank:blank/n,colors:colors.size};
   },{png:png.toString('base64'),field});
   assert.ok(stats.n>100&&stats.colors>12&&stats.grass>.2&&stats.blank<.1,'actual visible new hole '+JSON.stringify(stats));return stats;
  }
  async function drag(points,cancel=false){
   const r=await ball.boundingBox();const xy=([x,y])=>({x:r.x+x*r.width,y:r.y+y*r.height});
   for(let i=0;i<points.length;i++){
    const p=xy(points[i]);if(touch)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[p]});
    else{await page.mouse.move(p.x,p.y);if(!i)await page.mouse.down()}
    if(i<points.length-1)await pause(i?35:90);
   }
   if(touch)await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
   else await page.mouse.up();
  }
  async function doubleNext(){
   const r=await next.boundingBox(),p={x:r.x+r.width/2,y:r.y+r.height/2};
   if(touch){for(let i=0;i<2;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}}
   else await page.mouse.dblclick(p.x,p.y);
  }
  try{
   let start=null;
   if(width===320){
    await page.goto(base+'/?'+new URLSearchParams({golf:'1',round:'1',debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});start=await readyCity();
    assert.equal(start.mode,'explore');assert.ok(Math.hypot(start.p[0]-104,start.p[2]-5)<.05);
    await press(page.locator('#bcMoveGamesOpen'));const entry=page.locator('[data-game="golf-practice"]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();await press(entry);await page.waitForURL(u=>u.pathname.endsWith('/golf/')&&u.searchParams.get('round')==='1',{timeout:60000});
    const ticket=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1')));assert.equal(ticket.city,'xrpl');
    assert.equal(new URL(ticket.href).searchParams.get('round'),'1');assert.equal(new URL(page.url()).searchParams.get('golfTrip'),ticket.trip);
   }else await page.goto(base+'/golf/?round=1&debug=1',{waitUntil:'domcontentloaded'});
   let total=0,lastFrame=0,initialMemory=null;const terrainHashes=[],holeIds=[],evidence=[];
   // The prior one-hole PB must remain unchanged throughout the free round.
   await page.evaluate(()=>localStorage.setItem('bc-golf-practice-v1',JSON.stringify({'ember-links':2})));
   for(let i=0;i<3;i++){
    const v=await readyHole(i+1,lastFrame);
    assert.equal(v.round.index,i);assert.equal(v.round.holes.length,i);assert.equal(v.round.total,total);
    assert.equal(v.state.strokes,0);assert.equal(v.state.contactCount,0);assert.equal(v.state.penalties,0);assert.equal(v.state.shot,null);
    assert.equal(v.state.ball.x,v.course.tee.x);assert.equal(v.state.ball.z,v.course.tee.z);
    assert.equal(v.courseArt.courseId,v.course.id);assert.equal(v.courseArt.textureBytes,524288);
    assert.deepEqual(v.state.wind,expectedWinds[i]);assert.equal(await page.locator('#club').inputValue(),expectedClubs[i]);
    assert.equal(await page.locator('#club option').count(),17);assert.equal(await page.locator('#spinMode option').count(),4);
    if(!initialMemory)initialMemory=v.gpuMemory;
    assert.ok(v.gpuMemory.geometries<=initialMemory.geometries+3&&v.gpuMemory.textures<=initialMemory.textures+1,'no retained prior-hole GPU geometry or textures');
    holeIds.push(v.course.id);terrainHashes.push(v.courseArt.terrain);
    if(!await ball.isVisible()){await press(toggle);await readyHole(i+1,v.renderCount)}
    const visible=await layout(true);const image=await pixels('round-hole-'+(i+1)+'-tee');
    evidence.push({id:v.course.id,tee:v.course.tee,pin:v.course.pin,field:visible.field,memory:v.gpuMemory,pixels:image});
    const art=await ball.evaluate(e=>e.toDataURL());
    await drag([[.5,.34],[.5,.86]],touch);assert.equal((await snap()).state.strokes,0);assert.notEqual(await ball.evaluate(e=>e.toDataURL()),art,'native spinner movement without accidental shot');
    const beforeMore=await snap();await press(toggle);await readyHole(i+1,beforeMore.renderCount);await layout(false);
    for(let j=0;j<ROUND_PLAN[i].length;j++){
     const [id,angle,power,spin]=ROUND_PLAN[i][j];
     await page.locator('#club').selectOption(id);if(id!=='putter')await page.locator('#spinMode').selectOption(spin);
     await page.locator('#fineAim').fill(String(angle));await page.locator('#fineAim').press('Tab');
     await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
     if(touch)await press(page.locator('#swing'));else await page.locator('#swing').press('Enter');
     await page.waitForFunction(n=>window.__golfDebug().state.contactCount===n,j+1,{timeout:30000});
     let state=await snap();assert.equal(state.state.shot.id,id);assert.equal(state.state.shot.power,power);assert.equal(state.state.shot.spin,spin);
     const final=j===ROUND_PLAN[i].length-1;
     await page.waitForFunction(({n,phase})=>window.__golfDebug().state.phase===phase&&window.__golfDebug().state.strokes===n,{n:j+1,phase:final?'holed':'ready'},{timeout:90000});
     state=await snap();assert.equal(state.state.penalties,0);
     if(!final)assert.equal(state.round.holes.length,i,'partial hole not yet recorded');
    }
    total+=ROUND_PLAN[i].length;
    const scored=await snap();assert.equal(scored.round.total,total);assert.equal(scored.round.holes.length,i+1);assert.equal(scored.round.holes[i].strokes,ROUND_PLAN[i].length);
    assert.equal(scored.state.ball.x,scored.course.pin.x);assert.equal(scored.state.ball.z,scored.course.pin.z);
    assert.match(await page.locator('#result').textContent(),i===2?/Round complete.*7 strokes/:/Hole [12].*2 strokes/);
    assert.equal(await page.locator('#result .round-scorecard span').count(),3);
    const rows=await page.locator('#result .round-scorecard span').allTextContents();
    assert.deepEqual(rows,ROUND_PLAN.map((p,k)=>'H'+(k+1)+' · '+(k<=i?p.length:'—')));
    const card=await page.locator('#result').boundingBox(),field=await page.locator('#field').boundingBox();
    assert.ok(card.x>=field.x&&card.y>=field.y&&card.x+card.width<=field.x+field.width+1&&card.y+card.height<=field.y+field.height+1,'scorecard within stopped course');
    if(shots)await page.screenshot({path:shots+'/round-hole-'+(i+1)+'-score-'+width+'.png'});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bc-golf-practice-v1'))['ember-links']),2);
    if(i<2){
     assert.equal(await page.locator('#best').textContent(),'—');assert.equal(await next.textContent(),'Next hole');
     assert.equal(await page.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v1')),null);
     lastFrame=scored.renderCount;
     if(i===0)await doubleNext();else await press(next);
    }else{
     assert.equal(scored.round.complete,true);assert.equal(total,ROUND_TOTAL);assert.equal(await next.textContent(),'New round');
     assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));
     assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bc-golf-round-ember-v1'))),ROUND_TOTAL);
    }
   }
   assert.equal(new Set(holeIds).size,3);assert.equal(new Set(terrainHashes).size,3,'three genuinely different native terrain geometries');
   if(width===960){
    // Start fresh, retain PB and old one-hole PB, and deliver a real trackball
    // shot in round mode. The new tee restarts wind and never reuses a score.
    const done=await snap();await press(next);const restarted=await readyHole(1,done.renderCount);
    assert.equal(restarted.round.total,0);assert.equal(restarted.round.holes.length,0);assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));
    assert.deepEqual(restarted.state.wind,expectedWinds[1]);
    if(!await ball.isVisible()){await press(toggle);await readyHole(1,restarted.renderCount)}
    await page.locator('#spinMode').selectOption('backspin');
    await drag([[.5,.34],[.42,.90],[.47,.66],[.56,.36],[.57,.12]]);
    await page.waitForFunction(()=>window.__golfDebug().state.contactCount===1,null,{timeout:30000});
    const swing=await snap();assert.equal(swing.state.shot.spin,'backspin');assert.ok(swing.state.shot.shape>.08);assert.deepEqual(swing.state.shot.wind,expectedWinds[1]);
   }
   // Returning directly from the final round card preserves the original City
   // location for the actual native small-phone entry.
   await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:120000});
   if(start){const ret=await readyCity();assert.equal(ret.mode,'explore');assert.ok(Math.hypot(...ret.p.map((v,i)=>v-start.p[i]))<.05);assert.ok(Math.abs(ret.yaw-start.yaw)<.01)}
   assert.deepEqual(errors,[]);
   console.log('round '+width+'x'+height,JSON.stringify({total,evidence,terrainHashes,exactCityReturn:!!start}));
  }finally{await cdp?.detach();await ctx.close()}
 }
}finally{await browser.close()}

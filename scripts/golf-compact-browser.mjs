// Native compact-dock viewport, real thumb/mouse gestures and accessible
// mode across the same three devices as the independent golf-swing test.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let expectedFineShot;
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
  const ball=page.locator('#trackball'),pad=page.locator('#swingPad');
  async function readyCity(){
   await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   return page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,mode:window.__city.getMode()}));
  }
  async function readyGolf(after=0){
   await page.waitForFunction(before=>{
    const v=window.__golfDebug?.(),r=document.querySelector('#field').getBoundingClientRect();
    return v&&v.rig==='ready'&&v.state.phase==='ready'&&v.renderCount>=before+5&&v.calls>7&&v.cameraError<.12&&
     v.renderedViewport?.width===Math.max(1,Math.floor(r.width))&&v.renderedViewport?.height===Math.max(1,Math.floor(r.height))&&
     v.golferVisible&&v.ballVisible&&[v.ball,v.head,...v.feet].every(p=>p&&p.z>-1&&p.z<1&&document.elementFromPoint(p.x,p.y)?.id==='course');
   },after,{timeout:60000});
   return snap();
  }
  async function layout(gesture,baseline){
   const v=await page.evaluate(()=>{
    const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
    return {field:box('field'),dock:box('controls'),spin:box('spinMode'),club:box('club'),wind:box('windCue'),ball:box('trackball'),scroll:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,viewport:{w:innerWidth,h:innerHeight}};
   });
   assert.ok(v.scroll<=height+1&&v.scrollWidth<=width+1,'no document scroll trap '+JSON.stringify(v));
   assert.ok(side?v.dock.x>=v.field.right-.1:v.dock.y>=v.field.bottom-.1,'no course/control overlap '+JSON.stringify(v));
   assert.ok(v.wind.x>=v.field.x&&v.wind.right<=v.field.right+1&&v.wind.y>=v.field.y&&v.wind.bottom<=v.field.bottom+1,'wind stays in course');
   const d=await snap();for(const p of [d.ball,d.head,...d.feet])assert.ok(p.x<v.wind.x||p.x>v.wind.right||p.y<v.wind.y||p.y>v.wind.bottom,'wind never obscures golfer or ball');
   if(gesture){
    assert.ok(v.field.h>=height*.45,'course at least 45% viewport '+JSON.stringify(v));
    assert.ok(v.field.h>=baseline.field.h*(side?1.25:1.4),'actual expanded view over legacy '+JSON.stringify({baseline,v}));
    assert.ok(v.ball.w>=82&&Math.abs(v.ball.w-v.ball.h)<.1,'large circular thumb target');
    assert.ok(await ball.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el}),'native spinner reachable');
   }else assert.ok(v.field.h>=120,'accessible panel preserves visible course');
   for(const el of await page.locator('#controls button:visible,#controls select:visible,#controls input:visible,#return').all()){
    const r=await el.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.x>=-.1&&r.x+r.width<=width+1&&r.y>=-.1&&r.y+r.height<=height+1,'44px native action fits '+JSON.stringify({id:await el.getAttribute('id'),r}));
    assert.ok(await el.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),'control hittable');
   }
   return v;
  }
  async function screenshotProof(name){
   const field=await page.locator('#course').boundingBox(),png=await page.screenshot(shots?{path:shots+'/'+name+'-'+width+'.png'}:{});
   const result=await page.evaluate(async({png,field})=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const x=c.getContext('2d');x.drawImage(bitmap,0,0);bitmap.close();
    const d=x.getImageData(0,0,c.width,c.height).data,colors=new Set();let n=0,grass=0,cleared=0;
    for(let y=Math.floor(field.y+field.height*.2);y<field.y+field.height*.84;y+=2)for(let px=Math.floor(field.x+field.width*.15);px<field.x+field.width*.85;px+=2){
     const k=(y*c.width+px)*4,r=d[k],g=d[k+1],b=d[k+2];n++;if(g>r+10&&g>b+22)grass++;if(r===158&&g===183&&b===179)cleared++;colors.add([r>>4,g>>4,b>>4].join(','));
    }
    return {n,grass:grass/n,cleared:cleared/n,colors:colors.size};
   },{png:png.toString('base64'),field});
   assert.ok(result.n>100&&result.colors>12&&result.grass>.2&&result.cleared<.1,'real drawn course screenshot '+JSON.stringify(result));
   return result;
  }
  async function drag(points,cancel=false){
   const r=await ball.boundingBox();const xy=([x,y])=>({x:r.x+x*r.width,y:r.y+y*r.height});
   for(let i=0;i<points.length;i++){
    const p=xy(points[i]);
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[p]});
    else{await page.mouse.move(p.x,p.y);if(!i)await page.mouse.down()}
    if(i<points.length-1)await pause(i?35:90);
   }
   if(touch)await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
   else await page.mouse.up();
  }
  try{
   // For the small portrait phone, enter through the native city menu first,
   // then compare optional golf preview URLs without touching its return pose.
   let start=null,legacy=base+'/golf/?debug=1&swing=1&courseart=1';
   if(width===320){
    await page.goto(base+'/?'+new URLSearchParams({golf:'1',swing:'1',courseart:'1',compact:'0',debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
    start=await readyCity();assert.equal(start.mode,'explore');assert.ok(Math.hypot(start.p[0]-104,start.p[2]-5)<.05);
    await press(page.locator('#bcMoveGamesOpen'));const entry=page.locator('[data-game="golf-practice"]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();await press(entry);await page.waitForURL(u=>u.pathname.endsWith('/golf/')&&u.searchParams.get('swing')==='1',{timeout:60000});
    const ticket=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1')));assert.equal(ticket.city,'xrpl');
    legacy=page.url();assert.equal(new URL(legacy).searchParams.get('golfTrip'),ticket.trip);
   }else await page.goto(legacy,{waitUntil:'domcontentloaded'});
   await readyGolf();
   assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('golf-compact')),false);
   const legacyBox=await page.locator('#field').boundingBox();
   const before={field:{...legacyBox,w:legacyBox.width,h:legacyBox.height}};
   await screenshotProof('compact-before');
   const compact=new URL(legacy);compact.searchParams.set('compact','1');await page.goto(compact.href,{waitUntil:'domcontentloaded'});
   const first=await readyGolf();const opened=await layout(true,before);const art=await screenshotProof('compact-after');
   const map=page.locator('#holeMap');
   if(await map.getAttribute('aria-expanded')==='false')await press(map);
   await page.waitForSelector('#holeMap .total:not(:empty)');
   assert.match(await map.getAttribute('aria-label'),/Nominal straight shot/);
   const expanded=await map.boundingBox();assert.ok(expanded.width>=44&&expanded.height>=44);
   await press(map);assert.equal(await map.getAttribute('aria-expanded'),'false');
   const collapsed=await map.boundingBox();assert.ok(collapsed.width>=44&&collapsed.height>=44);
   assert.equal(await map.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true);
   assert.equal(first.courseArt.enabled,true);assert.equal(first.state.strokes,0);assert.equal(await page.locator('#club option').count(),17);
   assert.deepEqual(await page.locator('#spinMode option').evaluateAll(e=>e.map(x=>x.value)),['neutral','check','backspin','roll']);
   const initialWind=first.state.wind;assert.ok(Math.hypot(initialWind.x,initialWind.z)>1);
   const trackBefore=await ball.evaluate(e=>e.toDataURL());
   await drag([[.5,.34],[.5,.85]],touch);assert.equal((await snap()).state.strokes,0);
   assert.notEqual(await ball.evaluate(e=>e.toDataURL()),trackBefore,'trackball rotates with actual drag');
   await press(ball);assert.equal((await snap()).state.strokes,0);
   await page.locator('#spinMode').selectOption('backspin');
   await drag([[.5,.34],[.42,.90],[.47,.66],[.56,.36],[.57,.12]]);
   await page.waitForFunction(()=>window.__golfDebug().state.contactCount===1,null,{timeout:30000});
   let s=await snap();assert.equal(s.state.shot.spin,'backspin');assert.deepEqual(s.state.shot.wind,initialWind);assert.ok(s.state.shot.shape>.08);
   await page.waitForFunction(()=>window.__golfDebug().state.phase==='ready'&&window.__golfDebug().state.strokes===1,null,{timeout:90000});
   await readyGolf();await screenshotProof('compact-rest');
   await press(page.locator('#restart'));const beforeMore=await snap();
   await press(page.locator('#swingMode'));assert.equal(await pad.isVisible(),false);assert.equal(await page.locator('#swing').isVisible(),true);
   await readyGolf(beforeMore.renderCount);const more=await layout(false,before);
   if(side){
    assert.ok(Math.abs(more.field.y-opened.field.y)<1&&Math.abs(more.field.h-opened.field.h)<1,
     'landscape More retains the same vertical course and control space '+JSON.stringify({gesture:opened.field,more:more.field}));
   }
   await screenshotProof('compact-more');
   // Actual keyboard inputs and native action, with a deterministic short
   // putt from the same fresh tee. Physics must agree across all viewports.
   await page.locator('#club').selectOption('putter');assert.equal(await page.locator('#spinMode').isEnabled(),false);
   await page.locator('#fineAim').fill('9');await page.locator('#fineAim').press('Tab');
   await page.locator('#finePower').fill('30');await page.locator('#finePower').press('Tab');
   const puttStart=(await snap()).state.ball;
   await press(map);
   await page.waitForFunction(()=>document.querySelector('#holeMap').getAttribute('aria-label')?.includes('Roll only'));
   const puttMap=await map.getAttribute('aria-label');
   await press(map);
   if(touch)await press(page.locator('#swing'));else await page.locator('#swing').press('Enter');
   await page.waitForFunction(()=>window.__golfDebug().state.phase==='ready'&&window.__golfDebug().state.strokes===1,null,{timeout:90000});
   s=await snap();assert.equal(s.state.shot.id,'putter');assert.equal(s.state.shot.spin,'neutral');assert.equal(s.state.shot.power,30);assert.equal(s.state.contactCount,1);
   const puttDistance=Number(Math.hypot(s.state.ball.x-puttStart.x,s.state.ball.z-puttStart.z).toFixed(1));
   assert.ok(puttMap.includes('Total '+puttDistance+' m'),'map estimate matches actual fine putt');
   const fineShot={ball:s.state.ball,shot:s.state.shot,strokes:s.state.strokes,contactCount:s.state.contactCount,wind:s.state.wind};
   if(expectedFineShot)assert.deepEqual(fineShot,expectedFineShot);else expectedFineShot=fineShot;
   await press(page.locator('#swingMode'));await readyGolf(s.renderCount);await layout(true,before);await screenshotProof('compact-return-trackball');
   await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:120000});
   if(start){
    const ret=await readyCity();assert.equal(ret.mode,'explore');assert.ok(Math.hypot(...ret.p.map((v,i)=>v-start.p[i]))<.05,'exact native original position');assert.ok(Math.abs(ret.yaw-start.yaw)<.01,'exact native original yaw');
   }
   assert.deepEqual(errors,[]);
   console.log('compact '+width+'x'+height,JSON.stringify({baseline:before.field,field:opened.field,dock:opened.dock,pixels:art,exactCityReturn:!!start}));
  }finally{await cdp?.detach();await ctx.close()}
 }
}finally{await browser.close()}

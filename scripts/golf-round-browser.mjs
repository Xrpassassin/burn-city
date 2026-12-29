// Play the complete real original mini-round through native controls. No
// debug mutation, scoring shortcuts, fixture ball teleport or state injection.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {ROUND_PLAN,ROUND_TOTAL,ROUND4_PLAN,ROUND4_TOTAL,ROUND5_PLAN,ROUND5_TOTAL,ROUND6_PLAN,ROUND6_TOTAL} from './golf-round-test-plan.mjs';
import {SIX_HOLES,bearing} from '../client/golf/course.mjs';
import {greenRead,greenReadText} from '../client/golf/physics.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const six=process.env.GOLF_ROUND_SIZE==='6',five=process.env.GOLF_ROUND_SIZE==='5'||six,extended=process.env.GOLF_ROUND_SIZE==='4'||five,roundFlag=six?'6':five?'5':extended?'4':'1';
const plan=six?ROUND6_PLAN:five?ROUND5_PLAN:extended?ROUND4_PLAN:ROUND_PLAN,expectedTotal=six?ROUND6_TOTAL+2:five?ROUND5_TOTAL:extended?ROUND4_TOTAL:ROUND_TOTAL;
const bestKey=six?'bc-golf-round-ember-v4-six':five?'bc-golf-round-ember-v3-five':extended?'bc-golf-round-ember-v2-four':'bc-golf-round-ember-v1';
const shotCounts=plan.map((p,i)=>p.length+(six&&i===5?2:0));
const expectedClubs=['5i','8i','3w','driver','4h','driver'],expectedWinds=[{x:2.3,z:-1.4},{x:-2.2,z:1.5},{x:1.2,z:2.5},{x:2.3,z:-1.4},{x:-2.2,z:1.5},{x:1.2,z:2.5}];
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
  const ball=page.locator('#trackball'),pad=page.locator('#swingPad'),toggle=page.locator('#swingMode'),next=page.locator('#restart'),format=page.locator('#roundFormat');
  async function readyCity(){
   await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   return page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch,mode:window.__city.getMode()}));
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
    const status=document.querySelector('#message');
    return {field:box('field'),dock:box('controls'),wind:box('windCue'),ball:box('trackball'),
     message:box('message'),messageText:status.textContent,messageScrollWidth:status.scrollWidth,messageClientWidth:status.clientWidth,
     header:getComputedStyle(document.body).gridTemplateRows,dockRows:getComputedStyle(document.querySelector('#controls')).gridTemplateRows,
     hole:window.__golfDebug().course.hole,scroll:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth};
   });
   assert.ok(v.scroll<=height+1&&v.scrollWidth<=width+1,'round controls no document scroll '+JSON.stringify(v));
   assert.ok(side?v.dock.x>=v.field.right-.1:v.dock.y>=v.field.bottom-.1,'round field and dock separate');
   assert.ok(v.wind.x>=v.field.x&&v.wind.right<=v.field.right+1&&v.wind.y>=v.field.y&&v.wind.bottom<=v.field.bottom+1);
   if(gesture){
    const compactFit=v.field.h>=height*.45&&v.ball.w>=82&&Math.abs(v.ball.w-v.ball.h)<.1;
    if(!compactFit&&shots)await page.screenshot({path:shots+'/layout-failure-round-'+roundFlag+'-hole-'+v.hole+'-'+width+'x'+height+'.png'});
    assert.ok(compactFit,'native compact field and trackball '+JSON.stringify(v));
   }
   else assert.ok(v.field.h>=120,'visible course with fine controls');
   for(const el of await page.locator('#controls button:visible,#controls select:visible,#controls input:visible,#return,#roundFormat').all()){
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
   if(width===320||five){
    await page.goto(base+'/?'+new URLSearchParams({golf:'1',...(extended?{}:{round:roundFlag}),debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});start=await readyCity();
    assert.equal(start.mode,'explore');assert.ok(Math.hypot(start.p[0]-104,start.p[2]-5)<.05);
    await press(page.locator('#bcMoveGamesOpen'));const entry=page.locator('[data-game="golf-practice"]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();await press(entry);await page.waitForURL(u=>u.pathname.endsWith('/golf/')&&u.searchParams.get('round')===(extended?null:roundFlag),{timeout:60000});
    const ticket=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1')));assert.equal(ticket.city,'xrpl');
    assert.equal(new URL(ticket.href).searchParams.get('round'),extended?null:roundFlag);assert.equal(new URL(page.url()).searchParams.get('golfTrip'),ticket.trip);
    if(five){assert.ok(Math.hypot(...ticket.pose.p.map((x,i)=>x-start.p[i]))<.05);assert.ok(Math.abs(ticket.pose.yaw-start.yaw)<.01&&Math.abs(ticket.pose.pitch-start.pitch)<.01);assert.ok(ticket.pose.zoom>=2.5&&ticket.pose.zoom<=14);}

   }else await page.goto(base+'/golf/?'+(extended?'':'round='+roundFlag+'&')+'debug=1',{waitUntil:'domcontentloaded'});
   if(extended){
    await page.waitForFunction(()=>window.__golfDebug?.().rig==='ready'&&window.__golfDebug().round===null&&window.__golfDebug().state.phase==='ready',null,{timeout:60000});
    const trip=new URL(page.url()).searchParams.get('golfTrip');
    assert.deepEqual(await format.locator('option').allTextContents(),['1 hole (free)','3 holes (free)','4 holes (free)','5 holes (free)','6 holes (free)','7 holes (free)','8 holes (free)','9 holes (free)']);
    assert.ok(await format.isEnabled());
    await format.selectOption(roundFlag);await page.waitForURL(u=>u.searchParams.get('round')===roundFlag&&u.searchParams.get('golfTrip')===trip,{timeout:60000});
    console.log('actual visible free format entry',width,JSON.stringify({tripBound:!!trip,urlRound:Number(roundFlag)}));
   }
   let total=0,lastFrame=0,initialMemory=null;const terrainHashes=[],holeIds=[],evidence=[];
   // The prior one-hole PB must remain unchanged throughout the free round.
   await page.evaluate(({extended,five,six})=>{localStorage.setItem('bc-golf-practice-v1',JSON.stringify({'ember-links':2}));if(extended)localStorage.setItem('bc-golf-round-ember-v1','7');if(five)localStorage.setItem('bc-golf-round-ember-v2-four','10');if(six)localStorage.setItem('bc-golf-round-ember-v3-five','12')},{extended,five,six});
   for(let i=0;i<plan.length;i++){
    const v=await readyHole(i+1,lastFrame);
    assert.equal(v.round.par,six?21:five?17:extended?14:10);assert.equal(v.round.index,i);assert.equal(v.round.holes.length,i);assert.equal(v.round.total,total);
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
    if(six&&i===5){
     assert.equal(visible.messageText,'Lay up or carry river. Water: +1 stroke, re-hit.');
     assert.ok(visible.messageScrollWidth<=visible.messageClientWidth,'River Reach hint is not horizontally clipped');
     if(width<=360&&height<=600)assert.ok(visible.message.h<=13.1,'full River Reach tee hint stays on one line '+JSON.stringify(visible));
    }
    evidence.push({id:v.course.id,tee:v.course.tee,pin:v.course.pin,field:visible.field,memory:v.gpuMemory,pixels:image});
    const art=await ball.evaluate(e=>e.toDataURL());
    await drag([[.5,.34],[.5,.86]],touch);assert.equal((await snap()).state.strokes,0);assert.notEqual(await ball.evaluate(e=>e.toDataURL()),art,'native spinner movement without accidental shot');
    const beforeMore=await snap();await press(toggle);await readyHole(i+1,beforeMore.renderCount);await layout(false);
    const river=six&&i===5;
    if(river){
     await page.locator('#club').selectOption('driver');await page.locator('#spinMode').selectOption('neutral');
     await page.locator('#fineAim').fill('0');await page.locator('#fineAim').press('Tab');
     await page.locator('#finePower').fill('76');await page.locator('#finePower').press('Tab');
     const map=page.locator('#holeMap');if(await map.getAttribute('aria-expanded')!=='true')await press(map);
     await page.waitForFunction(()=>document.querySelector('#holeMap .total')?.textContent==='Water hazard',null,{timeout:30000});
     if(shots)await page.screenshot({path:shots+'/river-map-hazard-'+width+'.png'});
     await press(page.locator('#swing'));await page.waitForFunction(()=>{const s=window.__golfDebug()?.state;return s?.phase==='ready'&&s.strokes===2&&s.penalties===1},null,{timeout:90000});
     const failed=(await snap()).state;assert.equal(failed.contactCount,1);assert.equal(failed.ball.x,v.course.tee.x);assert.equal(failed.ball.z,v.course.tee.z);
     assert.equal(failed.shot.firstLanding.lie,'water');assert.ok(failed.shot.waterHazard);assert.match(await page.locator('#message').textContent(),/Water hazard.*penalty/);
     if(shots)await page.screenshot({path:shots+'/river-water-reset-'+width+'.png'});
     // The explanatory penalty status also fits while playing with the actual
     // spinner, and changing the input mode never rolls back the penalty.
     if(await map.getAttribute('aria-expanded')==='true')await press(map);
     let frame=(await snap()).renderCount;await press(toggle);await readyHole(i+1,frame);
     const postWater=await layout(true);assert.match(postWater.messageText,/Water hazard.*penalty/);
     assert.ok(postWater.messageScrollWidth<=postWater.messageClientWidth,'water penalty status is not horizontally clipped');
     assert.equal((await snap()).state.strokes,2);
     if(shots)await page.screenshot({path:shots+'/river-water-reset-gesture-'+width+'.png'});
     if(width<=360&&height<=600){
      // Hosted and local Chromium use different font metrics. Exercise a
      // deliberately wider status font on the actual completed water shot,
      // requiring a real second line rather than assuming that shorter copy
      // alone is sufficient. No game state or production styles are mutated.
      assert.equal(postWater.messageText,'Water hazard. +1 penalty; re-hit from prior lie.');
      frame=(await snap()).renderCount;
      const widened=await page.addStyleTag({content:'.golf-round-six .compact-controls.gesture-mode #message{font-family:monospace!important;font-size:12px!important;letter-spacing:1px!important;line-height:13px!important}'});
      try{
       await readyHole(i+1,frame);
       const wrapped=await page.evaluate(()=>{
        const el=document.querySelector('#message'),range=document.createRange();range.selectNodeContents(el);
        return {lines:new Set([...range.getClientRects()].filter(r=>r.width>0).map(r=>r.top.toFixed(2))).size,height:el.getBoundingClientRect().height};
       });
       assert.equal(wrapped.lines,2,'wider status must actually occupy two text lines');
       assert.equal(wrapped.height,26,'complete two-line status remains visible');
       const wideLayout=await layout(true);assert.equal(wideLayout.messageText,postWater.messageText);
       assert.ok(wideLayout.messageScrollWidth<=wideLayout.messageClientWidth,'wrapped penalty status is not clipped');
       assert.equal((await snap()).state.strokes,2);assert.equal((await snap()).state.penalties,1);
       if(shots)await page.screenshot({path:shots+'/river-water-reset-wide-font-'+width+'.png'});
       console.log('actual two-line wide-font water recovery',width,JSON.stringify({wrapped,field:wideLayout.field,trackball:wideLayout.ball}));
      }finally{await widened.evaluate(el=>el.remove())}
      frame=(await snap()).renderCount;await readyHole(i+1,frame);
      const restored=await layout(true);assert.deepEqual(restored.field,postWater.field);
      assert.equal(restored.messageText,postWater.messageText);
     }
     frame=(await snap()).renderCount;await press(toggle);await readyHole(i+1,frame);await layout(false);
     assert.equal((await snap()).state.penalties,1);
    }
    for(let j=0;j<plan[i].length;j++){
     const [id,angle,power,spin]=plan[i][j];
     await page.locator('#club').selectOption(id);if(id!=='putter')await page.locator('#spinMode').selectOption(spin);
     await page.locator('#fineAim').fill(String(angle));await page.locator('#fineAim').press('Tab');
     await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
     if(id==='putter'){
      const v=await snap(),c=SIX_HOLES[i],text=greenReadText(greenRead(v.state,id,bearing(v.state.ball,c.pin)+angle,c));
      assert.ok(text,'actual ready putting green');
      const cue=page.locator('#greenRead');await cue.waitFor({state:'visible'});
      const label='Green near ball, relative to aim: '+text;
      await page.waitForFunction(({text,label})=>document.querySelector('#greenRead')?.textContent===text&&document.querySelector('#windCue')?.getAttribute('aria-label')===label,{text,label});
      assert.equal(await page.locator('#windSpeed').isVisible(),false);
      const r=await cue.boundingBox(),f=await page.locator('#field').boundingBox();
      assert.ok(r.x>=f.x&&r.y>=f.y&&r.x+r.width<=f.x+f.width+1&&r.y+r.height<=f.y+f.height+1);
      console.log('actual green read',width,i+1,text);
      if(shots)await page.screenshot({path:shots+'/green-read-'+(i+1)+'-'+width+'.png'});
     }
     if(touch)await press(page.locator('#swing'));else await page.locator('#swing').press('Enter');
     await page.waitForFunction(n=>window.__golfDebug().state.contactCount===n,j+1+(river?1:0),{timeout:30000});
     if(id==='putter')await page.locator('#greenRead').waitFor({state:'hidden'});
     let state=await snap();assert.equal(state.state.shot.id,id);if(state.state.phase!=='holed'||!state.round.complete)assert.ok(await format.isDisabled(),'cannot discard an in-progress shot or round');assert.equal(state.state.shot.power,power);assert.equal(state.state.shot.spin,spin);
     const final=j===plan[i].length-1;
     await page.waitForFunction(({n,phase})=>window.__golfDebug().state.phase===phase&&window.__golfDebug().state.strokes===n,{n:j+1+(river?2:0),phase:final?'holed':'ready'},{timeout:90000});
     state=await snap();assert.equal(state.state.penalties,river?1:0);
     if(!final)assert.equal(state.round.holes.length,i,'partial hole not yet recorded');
     if(i===3&&j===0){assert.equal(state.state.shot.firstLanding.lie,'fairway');assert.match(await page.locator('#message').textContent(),/Carry.*Total.*Fairway/);assert.ok(state.state.ball.x<0&&state.state.ball.z>160);}
     if(i===3&&j===1){assert.equal(state.state.shot.firstLanding.lie,'green');assert.match(await page.locator('#message').textContent(),/Carry.*Total.*Green/);assert.ok(Math.hypot(state.state.ball.x-state.course.pin.x,state.state.ball.z-state.course.pin.z)<1.1);}
     if(river&&j<2){assert.equal(SIX_HOLES[i].river,true);assert.equal(state.state.contactCount,j+2);assert.match(await page.locator('#message').textContent(),j===0?/Carry.*Total.*Fairway/:/Carry.*Total.*Green/);if(shots)await page.screenshot({path:shots+'/river-reach-approach-'+j+'-'+width+'.png'});}
     if(i===3&&j<2&&shots)await page.screenshot({path:shots+'/copper-ridge-approach-'+j+'-'+width+'.png'});
     if(i===4&&j===0){
      assert.equal(state.state.shot.firstLanding.lie,'fairway');assert.match(await page.locator('#message').textContent(),/Carry.*Total.*Green/);
      const d=Math.hypot(state.state.ball.x-state.course.pin.x,state.state.ball.z-state.course.pin.z);assert.ok(d>2.3&&d<2.35);
      if(shots)await page.screenshot({path:shots+'/cypress-hollow-green-'+width+'.png'});
     }
    }
    total+=shotCounts[i];
    const scored=await snap();assert.equal(scored.round.total,total);assert.equal(scored.round.holes.length,i+1);assert.equal(scored.round.holes[i].strokes,shotCounts[i]);
    assert.equal(scored.state.ball.x,scored.course.pin.x);assert.equal(scored.state.ball.z,scored.course.pin.z);
    assert.match(await page.locator('#result').textContent(),i===plan.length-1?new RegExp('Round complete.*'+expectedTotal+' strokes'):new RegExp('Hole '+(i+1)+'.*'+shotCounts[i]+' strokes'));
    assert.equal(await page.locator('#result .round-scorecard span').count(),plan.length);
    const rows=await page.locator('#result .round-scorecard span').allTextContents();
    assert.deepEqual(rows,shotCounts.map((n,k)=>'H'+(k+1)+' · '+(k<=i?n:'—')));
    const card=await page.locator('#result').boundingBox(),field=await page.locator('#field').boundingBox();
    assert.ok(card.x>=field.x&&card.y>=field.y&&card.x+card.width<=field.x+field.width+1&&card.y+card.height<=field.y+field.height+1,'scorecard within stopped course');
    if(five){const cells=await page.locator('#result .round-scorecard span').all();let previous=card.x;
     for(const cell of cells){const r=await cell.boundingBox();assert.ok(r&&r.x>=previous-.5&&r.x+r.width<=card.x+card.width+.5&&r.y>=card.y&&r.y+r.height<=card.y+card.height,'all five scorecard cells readable, nonoverlapping');previous=r.x+r.width;}
    }

    if(shots)await page.screenshot({path:shots+'/round-hole-'+(i+1)+'-score-'+width+'.png'});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bc-golf-practice-v1'))['ember-links']),2);
    if(i<plan.length-1){
     assert.equal(await page.locator('#best').textContent(),'—');assert.equal(await next.textContent(),'Next hole');assert.ok(await format.isDisabled(),'cannot silently discard a partial round');
     assert.equal(await page.evaluate(key=>localStorage.getItem(key),bestKey),null);
     lastFrame=scored.renderCount;
     if(i===0)await doubleNext();else await press(next);
    }else{
     assert.equal(scored.round.complete,true);assert.equal(total,expectedTotal);assert.equal(await next.textContent(),'New round');assert.ok(await format.isEnabled(),'finished round can choose another format');
     assert.equal(await page.locator('#best').textContent(),String(expectedTotal));
     assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),bestKey),expectedTotal);
    }
   }
   assert.equal(new Set(holeIds).size,plan.length);assert.equal(new Set(terrainHashes).size,plan.length,'genuinely different native terrain geometries');if(extended)assert.equal(await page.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v1')),'7','separate newer round leaves original mini-round PB untouched');if(five)assert.equal(await page.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v2-four')),'10','five-hole record leaves four-hole PB untouched');
   if(six)assert.equal(await page.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v3-five')),'12','six-hole record leaves five-hole PB untouched');
   if(width===960){
    // Start fresh, retain PB and old one-hole PB, and deliver a real trackball
    // shot in round mode. The new tee restarts wind and never reuses a score.
    const done=await snap();await press(next);const restarted=await readyHole(1,done.renderCount);
    assert.equal(restarted.round.total,0);assert.equal(restarted.round.holes.length,0);assert.equal(await page.locator('#best').textContent(),String(expectedTotal));
    assert.deepEqual(restarted.state.wind,expectedWinds[1]);
    if(!await ball.isVisible()){await press(toggle);await readyHole(1,restarted.renderCount)}
    await page.locator('#spinMode').selectOption('backspin');
    await drag([[.5,.34],[.42,.90],[.47,.66],[.56,.36],[.57,.12]]);
    await page.waitForFunction(()=>window.__golfDebug().state.contactCount===1,null,{timeout:30000});
    const swing=await snap();assert.equal(swing.state.shot.spin,'backspin');assert.ok(swing.state.shot.shape>.08);assert.deepEqual(swing.state.shot.wind,expectedWinds[1]);
   }
   if(extended&&touch){
    // The actual same bound native selector exposes both earlier formats and
    // their independent PBs; switching pages cannot consume the city trip.
    const trip=new URL(page.url()).searchParams.get('golfTrip');
    await format.selectOption('0');await page.waitForURL(u=>!u.searchParams.has('round')&&u.searchParams.get('golfTrip')===trip,{timeout:60000});
    await page.waitForFunction(()=>window.__golfDebug?.().round===null&&window.__golfDebug().rig==='ready'&&document.querySelector('#best').textContent==='2',null,{timeout:60000});
    await format.selectOption('1');await page.waitForURL(u=>u.searchParams.get('round')==='1'&&u.searchParams.get('golfTrip')===trip,{timeout:60000});
    await readyHole(1);assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));
    if(five){
     await format.selectOption('4');await page.waitForURL(u=>u.searchParams.get('round')==='4'&&u.searchParams.get('golfTrip')===trip,{timeout:60000});
     await readyHole(1);assert.equal(await page.locator('#best').textContent(),String(ROUND4_TOTAL));
    }
    if(six){await format.selectOption('5');await page.waitForURL(u=>u.searchParams.get('round')==='5'&&u.searchParams.get('golfTrip')===trip,{timeout:60000});await readyHole(1);assert.equal(await page.locator('#best').textContent(),String(ROUND5_TOTAL));}
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),bestKey),String(expectedTotal));
    console.log('actual native format switching preserves independent PB records and City trip',width);
   }
   // Returning directly from the final round card preserves the original City
   // location for the actual native small-phone entry.
   await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:120000});
   if(start){const ret=await readyCity();assert.equal(ret.mode,'explore');assert.ok(Math.hypot(...ret.p.map((v,i)=>v-start.p[i]))<.05);assert.ok(Math.abs(ret.yaw-start.yaw)<.01);if(five){assert.ok(Math.abs(ret.pitch-start.pitch)<.01,'same originating camera pitch');assert.ok(await page.evaluate(()=>!sessionStorage.getItem('bc_golf_return_v1')&&!sessionStorage.getItem('bc_golf_city_return_v2')&&!new URL(location.href).searchParams.has('golfReturn')),'bound return consumed once');console.log('five-hole exact City return pose',width,JSON.stringify({start,ret}));}}
   if(six&&start&&shots)await page.screenshot({path:shots+'/river-return-city-'+width+'.png'});
   assert.deepEqual(errors,[]);
   console.log('round '+roundFlag+' '+width+'x'+height,JSON.stringify({total,evidence,terrainHashes,exactCityReturn:!!start}));
  }finally{await cdp?.detach();await ctx.close()}
 }
}finally{await browser.close()}

// Actual five-hole native entry twice at each viewport. No debug state mutation,
// skip, simulated shot, or artificial camera. Only the independent visual flag
// differs; compare identical fifth-tee/green frames and real physics outcomes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {ROUND5_PLAN,ROUND5_TOTAL} from './golf-round-test-plan.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8388').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const differing=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const failures=[];
try {
 for(const [width,height,touch] of [[960,640,false],[320,568,true]]){
  let baseline;
  async function* nativeRound(grove){
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block',reducedMotion:'reduce'});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
   await ctx.addInitScript(()=>{try{localStorage.setItem('bc_guide','1')}catch{}});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   const press=e=>touch?e.tap():e.click(),snap=()=>page.evaluate(()=>window.__golfDebug());
   async function cityReady(){
    await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
    return page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch,mode:window.__city.getMode()}));
   }
   async function readyHole(h,after=0,cameraTolerance=.12){
    await page.waitForFunction(({h,after,cameraTolerance})=>{
     const v=window.__golfDebug?.(),r=document.querySelector('#field').getBoundingClientRect();
     return v&&v.course.hole===h&&v.rig==='ready'&&v.state.phase==='ready'&&v.renderCount>=after+5&&v.calls>7&&v.cameraError<cameraTolerance&&
      v.renderedViewport?.width===Math.max(1,Math.floor(r.width))&&v.renderedViewport?.height===Math.max(1,Math.floor(r.height))&&
      v.golferVisible&&v.ballVisible&&[v.ball,v.head,...v.feet].every(p=>p&&p.z>-1&&p.z<1&&document.elementFromPoint(p.x,p.y)?.id==='course');
    },{h,after,cameraTolerance},{timeout:60000});
    const v=await snap();assert.ok(v.grip.left<.05&&v.grip.right<.05&&v.triangles<220000);return v;
   }
   async function capture(name){
    const initial=await snap(),v=await readyHole(5,initial.renderCount,.001),field=await page.locator('#course').boundingBox();
    // Unobstructed native camera; fields and avatar/ball projections match
    // after both rounds have reached the same physical lie.
    const png=await page.screenshot(shots?{path:shots+'/'+name+'-'+width+'-'+(grove?'new':'old')+'.png'}:{});
    return {frame:v,field,png:png.toString('base64')};
   }
   async function frames(){
    // Identical actual fifth-tee state and warm-up for every paired window.
    const initial=await snap();await readyHole(5,initial.renderCount);
    const result=await page.evaluate(()=>new Promise(resolve=>{
     const first=window.__golfDebug();let before=0,skip=8;const times=[];
     const next=t=>{if(before){if(skip>0)skip--;else times.push(t-before)}before=t;
      if(times.length<32)requestAnimationFrame(next);else{
       const last=window.__golfDebug();const sample=v=>({renderCount:v.renderCount,calls:v.calls,triangles:v.triangles,memory:v.gpuMemory,art:v.courseArt,viewport:v.renderedViewport,ball:v.ball,head:v.head,feet:v.feet,cameraError:v.cameraError,phase:v.state.phase,strokes:v.state.strokes});resolve({times,first:sample(first),last:sample(last),visible:!document.hidden});
      }
     };requestAnimationFrame(next);
    }));
    assert.ok(result.visible&&result.times.length===32&&result.last.renderCount-result.first.renderCount>=32,'actual completed visible rendering for every timing window');
    assert.ok(result.times.every(t=>Number.isFinite(t)&&t>0));
    for(const sample of [result.first,result.last]){
     assert.equal(sample.calls,initial.calls);assert.equal(sample.triangles,initial.triangles);assert.deepEqual(sample.memory,initial.gpuMemory);assert.deepEqual(sample.art,initial.courseArt);assert.deepEqual(sample.viewport,initial.renderedViewport);
     assert.equal(sample.phase,'ready');assert.equal(sample.strokes,0);assert.ok(sample.cameraError<.12,'same settled camera');
    }
    return result;
   }
   async function comparePixels(a,b){
    assert.deepEqual(a.field,b.field);
    for(const k of ['ball','head'])assert.ok(differing(a.frame[k],b.frame[k])<.75,'matching projected '+k);
    for(let i=0;i<2;i++)assert.ok(differing(a.frame.feet[i],b.frame.feet[i])<.75,'matching foot projection');
    const data=await page.evaluate(async({a,b,field})=>{
     async function decode(s){
      const im=await createImageBitmap(new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],{type:'image/png'}));
      const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);im.close();return {rgb:ctx.getImageData(0,0,canvas.width,canvas.height).data,width:canvas.width};
     }
     const one=await decode(a),two=await decode(b);
     function score(rects){
      let n=0,sum=0,changed=0,oldLight=0,newLight=0;
      for(const [xl,xr,yl,yr] of rects)
       for(let y=Math.ceil(field.y+field.height*yl);y<field.y+field.height*yr;y+=2)
        for(let x=Math.ceil(field.x+field.width*xl);x<field.x+field.width*xr;x+=2){
         const k=(y*one.width+x)*4,delta=Math.abs(one.rgb[k]-two.rgb[k])+Math.abs(one.rgb[k+1]-two.rgb[k+1])+Math.abs(one.rgb[k+2]-two.rgb[k+2]);
         sum+=delta/3;changed+=delta>12;n++;
         oldLight+=.2126*one.rgb[k]+.7152*one.rgb[k+1]+.0722*one.rgb[k+2];newLight+=.2126*two.rgb[k]+.7152*two.rgb[k+1]+.0722*two.rgb[k+2];
        }
      return {n,mean:sum/n,fraction:changed/n,oldLight:oldLight/n,newLight:newLight/n};
     }
     return {grove:score([[.03,.37,.10,.40],[.63,.97,.10,.40]]),ground:score([[.45,.55,.85,.94]])};
    },{a:a.png,b:b.png,field:a.field});
    assert.ok(data.grove.n>100&&data.grove.mean>1&&data.grove.fraction>.02,'actual foliage silhouette changed '+JSON.stringify(data));
    assert.ok(data.ground.n>10&&data.ground.mean<.5,'unaffected foreground terrain '+JSON.stringify(data));
    return data;
   }
   try{
    const params=new URLSearchParams({golf:'1',debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',citysrv:base,...(grove?{}:{cypressgrove:'0'})});
    await page.goto(base+'/?'+params,{waitUntil:'domcontentloaded'});const start=await cityReady();assert.equal(start.mode,'explore');
    await press(page.locator('#bcMoveGamesOpen'));const entry=page.locator('[data-game="golf-practice"]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();await press(entry);await page.waitForURL(u=>u.pathname.endsWith('/golf/'));
    const trip=new URL(page.url()).searchParams.get('golfTrip');assert.ok(trip);assert.equal(new URL(page.url()).searchParams.get('cypressgrove'),grove?null:'0');
    const format=page.locator('#roundFormat');await format.selectOption('5');
    await page.waitForURL(u=>u.searchParams.get('round')==='5'&&u.searchParams.get('golfTrip')===trip);
    const rows=[],arts=[];let tee,green,frameTimes,previousFrame=0;
    for(let i=0;i<5;i++){
     const v=await readyHole(i+1,previousFrame);arts.push(v.courseArt);assert.equal(v.state.strokes,0);
     if(i===4){
      if(!await page.locator('#trackball').isVisible()){await press(page.locator('#swingMode'));await readyHole(5,v.renderCount)}
      tee=await capture('cypress-tee');
      // Pause this native round at its actual fifth tee while the other
      // unmodified round reaches exactly the same lie and camera.
      frameTimes=yield {page,cdp:await ctx.newCDPSession(page),frames,tee};
     }
     if(await page.locator('#trackball').isVisible()){await press(page.locator('#swingMode'));await readyHole(i+1,v.renderCount)}
     for(const [j,[id,angle,power,spin]] of ROUND5_PLAN[i].entries()){
      await page.locator('#club').selectOption(id);if(id!=='putter')await page.locator('#spinMode').selectOption(spin);
      await page.locator('#fineAim').fill(String(angle));await page.locator('#fineAim').press('Tab');
      await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
      if(touch)await press(page.locator('#swing'));else await page.locator('#swing').press('Enter');
      const final=j===ROUND5_PLAN[i].length-1;
      await page.waitForFunction(({n,phase})=>window.__golfDebug().state.phase===phase&&window.__golfDebug().state.strokes===n,{n:j+1,phase:final?'holed':'ready'},{timeout:90000});
      const row=await snap();assert.equal(row.state.contactCount,j+1);assert.equal(row.state.penalties,0);
      rows.push(Object.fromEntries(['ball','shot','strokes','penalties','contactCount','wind'].map(k=>[k,row.state[k]])));
      if(i===4&&j===0){assert.equal(row.state.shot.firstLanding.lie,'fairway');assert.match(await page.locator('#message').textContent(),/Carry.*Total.*Green/);green=await capture('cypress-green');}
     }
     const score=await snap();assert.equal(score.round.holes.length,i+1);assert.equal(score.round.holes[i].strokes,ROUND5_PLAN[i].length);assert.equal(score.state.ball.x,score.course.pin.x);assert.equal(score.state.ball.z,score.course.pin.z);
     previousFrame=score.renderCount;if(i<4)await press(page.locator('#restart'));
    }
    const result=await snap();assert.equal(result.round.complete,true);assert.equal(result.round.total,ROUND5_TOTAL);assert.equal(await page.locator('#best').textContent(),String(ROUND5_TOTAL));assert.equal(tee.frame.courseArt.textureBytes,524288);
    assert.deepEqual(errors,[]);
    if(!grove)baseline={rows,arts,tee,green,frameTimes};else{
     assert.deepEqual(rows,baseline.rows,'all 12 native shots unchanged');
     assert.deepEqual(arts.slice(0,4),baseline.arts.slice(0,4),'all first four actual art signatures exactly unchanged');
     for(const k of ['terrain','terrainVertices','trunks','foliageCounts','textureBytes'])assert.deepEqual(arts[4][k],baseline.arts[4][k]);
     assert.notEqual(arts[4].foliageShape,baseline.arts[4].foliageShape);
     for(const [a,b] of [[baseline.tee,tee],[baseline.green,green]]){
      assert.equal(a.frame.calls,b.frame.calls);assert.equal(a.frame.triangles,b.frame.triangles);assert.deepEqual(a.frame.gpuMemory,b.frame.gpuMemory);
     }
     const teeDiff=await comparePixels(baseline.tee,tee),greenDiff=await comparePixels(baseline.green,green);
     const oldMs=med(baseline.frameTimes),newMs=med(frameTimes);
     if(newMs>oldMs*1.15)failures.push({width,oldMs,newMs});
     console.log('matched actual Cypress grove',JSON.stringify({width,height,teeDiff,greenDiff,oldArt:baseline.arts[4],newArt:arts[4],calls:tee.frame.calls,triangles:tee.frame.triangles,memory:tee.frame.gpuMemory,oldMs,newMs,oldFrames:baseline.frameTimes,newFrames:frameTimes}));
    }
    await press(page.locator('#return'));await page.waitForURL(u=>u.origin===base&&(u.pathname==='/'||u.pathname==='/index.html'),{timeout:120000});const end=await cityReady();
    assert.equal(end.mode,'explore');assert.ok(Math.hypot(...end.p.map((v,i)=>v-start.p[i]))<.05);assert.ok(Math.abs(end.yaw-start.yaw)<.01&&Math.abs(end.pitch-start.pitch)<.01);
    assert.deepEqual(errors,[]);console.log('actual five hole City return',width,grove,JSON.stringify({start,end,total:12}));
   }finally{await ctx.close();}
  }
  // Keep both real rounds alive only at the matching fifth tee. Native CDP
  // parks the inactive page to avoid concurrent renders; no golf state,
  // camera or material is rewritten. All four original rounds still finish
  // through the actual input, art/physics and city-return assertions above.
  const park=slot=>slot.cdp.send('Page.setWebLifecycleState',{state:'frozen'});
  async function wake(slot){await slot.cdp.send('Page.setWebLifecycleState',{state:'active'});await slot.page.bringToFront();await slot.page.waitForFunction(()=>!document.hidden);}
  const oldRound=nativeRound(false),newRound=nativeRound(true);
  try{
   const oldStep=await oldRound.next();assert.equal(oldStep.done,false);const old=oldStep.value;await park(old);
   const newStep=await newRound.next();assert.equal(newStep.done,false);const fresh=newStep.value;
   const slots=[old,fresh],samples=[[],[]],windows=[];
   assert.deepEqual(old.tee.field,fresh.tee.field);
   for(const key of ['ball','head'])assert.ok(differing(old.tee.frame[key],fresh.tee.frame[key])<.75,'matched benchmark projection '+key);
   for(let i=0;i<2;i++)assert.ok(differing(old.tee.frame.feet[i],fresh.tee.frame.feet[i])<.75,'matched benchmark foot projection');
   assert.equal(old.tee.frame.calls,fresh.tee.frame.calls);assert.equal(old.tee.frame.triangles,fresh.tee.frame.triangles);assert.deepEqual(old.tee.frame.gpuMemory,fresh.tee.frame.gpuMemory);
   let active=1;
   // ABBA then BAAB cancels order bias, with 128 real samples per variant
   // (eight times the old 16-frame sample). Pool ALL samples; no retries or
   // choosing favorable windows. The original 15% median bound is unchanged.
   for(const which of [0,1,1,0,1,0,0,1]){
    if(active!==which){await park(slots[active]);await wake(slots[which]);active=which;}
    const slot=slots[which],window=await slot.frames();
    for(const sample of [window.first,window.last]){
     assert.equal(sample.calls,slot.tee.frame.calls);assert.equal(sample.triangles,slot.tee.frame.triangles);assert.deepEqual(sample.memory,slot.tee.frame.gpuMemory);assert.deepEqual(sample.art,slot.tee.frame.courseArt);
     for(const key of ['ball','head'])assert.ok(differing(sample[key],slot.tee.frame[key])<.75,'benchmark camera stayed matched '+key);
     for(let i=0;i<2;i++)assert.ok(differing(sample.feet[i],slot.tee.frame.feet[i])<.75,'benchmark feet stayed matched');
    }
    samples[which].push(...window.times);windows.push({variant:which?'new':'old',median:med(window.times),...window});
   }
   assert.equal(samples[0].length,128);assert.equal(samples[1].length,128);
   console.log('paired actual fifth-tee frame windows',JSON.stringify({width,height,order:'ABBA BAAB',oldMs:med(samples[0]),newMs:med(samples[1]),windows}));
   await park(fresh);await wake(old);
   assert.equal((await oldRound.next(samples[0])).done,true,'baseline actual round returns to city');
   await wake(fresh);
   assert.equal((await newRound.next(samples[1])).done,true,'candidate actual round returns to city');
  }finally{await oldRound.return();await newRound.return();}
 }
 assert.deepEqual(failures,[],'bounded measured software-frame cost on both paired devices');
}finally{await browser.close();}

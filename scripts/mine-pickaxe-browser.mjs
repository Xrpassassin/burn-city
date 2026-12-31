// Actual matched WebGL frames plus original native earned-upgrade route.
// Browser clock only controls test time; no fixture changes player, ore or tier.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {HUB,RESET_MS,MATERIALS,PICKAXES} from '../client/mine/core.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const wait=(p,fn,arg=null)=>p.waitForFunction(fn,arg,{timeout:12000,polling:100});
const snap=p=>p.evaluate(()=>window.__mineDebug.snapshot());
// Classic is still the original idle transform, with explicit neutral fields
// from the shared direct-mode pose contract. Do not omit those fields.
const idlePose={x:-.22,y:.24,z:-.25,lift:0,reach:0,direct:false};
const parityKeys=['pos','world','controls','target','loadedChunks','meshChunks','faces','triangles','clear','hub','edits','bag','credits','tier','ore','eye','yaw','pitch','epoch'];
function same(a,b,label){for(const k of parityKeys)assert.deepEqual(a[k],b[k],label+' '+k);}
function bounds(s,tier){const p=s.pickaxe;assert.ok(p&&p.tier===tier&&p.triangles>500&&p.triangles<=1500);const [x,y,X,Y]=p.bounds;assert.ok(x>.25&&y>-.7&&X<.99&&Y<.5,JSON.stringify(p));}
async function visualDelta(page,a,b){
 return page.evaluate(async ([left,right])=>{
  const imgs=await Promise.all([left,right].map(async s=>{const im=new Image();im.src='data:image/png;base64,'+s;await im.decode();return im;}));
  const w=imgs[0].width,h=imgs[0].height;if(w!==imgs[1].width||h!==imgs[1].height)throw Error('unmatched screenshot dimensions');
  const pixels=imgs.map(im=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(im,0,0);return g.getImageData(0,0,w,h).data;});
  const region=(x0,y0,x1,y1)=>{let changed=0,total=0;for(let y=Math.floor(h*y0);y<Math.floor(h*y1);y++)for(let x=Math.floor(w*x0);x<Math.floor(w*x1);x++){const i=(y*w+x)*4;let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(pixels[0][i+c]-pixels[1][i+c]));if(d>8)changed++;total++;}return changed/total;};
  return {right:region(.64,.33,.95,.78),center:region(.42,.42,.58,.58)};
 },[a.toString('base64'),b.toString('base64')]);
}
// The upgrade evidence is sampled from the asserted retained real WebGL
// framebuffer, after a newer settled game frame. No element layout/scroll
// stability wait: the 3D pixels and exact state are captured in one task.
async function retainedUpgradeFrame(page,previousFrames,tier,credits){
 await wait(page,({previousFrames,tier,credits})=>{const s=window.__mineDebug.snapshot();return s.frames>previousFrames&&s.hub&&!s.pending&&s.tier===tier&&s.credits===credits&&s.pickaxe?.tier===tier;},{previousFrames,tier,credits});
 const capture=await page.evaluate(()=>{
  const state=window.__mineDebug.snapshot(),world=document.getElementById('world'),copy=document.createElement('canvas');
  const attrs=world.__mineRasterEvidenceAttributes?.();
  copy.width=world.width;copy.height=world.height;const g=copy.getContext('2d');g.drawImage(world,0,0);
  const {data}=g.getImageData(0,0,copy.width,copy.height);
  let lo=255,hi=0,opaque=0,n=0;for(let i=0;i<data.length;i+=64){const l=data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;lo=Math.min(lo,l);hi=Math.max(hi,l);if(data[i+3]>250)opaque++;n++;}
  return {state,preserved:attrs?.preserveDrawingBuffer===true,raster:{width:copy.width,height:copy.height,range:hi-lo,opaque:opaque/n},image:copy.toDataURL('image/png')};
 });
 const {state,raster}=capture;
 assert.ok(capture.preserved&&raster.width>0&&raster.height>0&&raster.opaque>.95&&raster.range>20,'actual settled upgrade framebuffer captured: '+JSON.stringify(raster));
 assert.ok(state.frames>previousFrames&&state.hub&&!state.pending&&state.clear);
 assert.equal(state.tier,tier);assert.equal(state.credits,credits);assert.equal(state.bag,0);
 bounds(state,tier);assert.deepEqual(state.pickaxe.pose,idlePose);
 return {state,raster,png:Buffer.from(capture.image.split(',')[1],'base64')};
}
try{
 for(const [name,width,height,mobile] of [['desktop',960,640,false],['phone',320,568,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:'no-preference'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  // Evidence-only framebuffer retention, identical in both comparison pages.
  // Three otherwise clears its default WebGL buffer after compositing. Do not
  // change the game's renderer or any other canvas/context.
  await ctx.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,attributes,...rest){
    if(this.id==='world'&&['webgl','webgl2','experimental-webgl'].includes(type)){
     const context=Reflect.apply(original,this,[type,{...attributes,preserveDrawingBuffer:true},...rest]);
     if(context)Object.defineProperty(this,'__mineRasterEvidenceAttributes',{configurable:true,value:()=>context.getContextAttributes()});
     return context;
    }
    return Reflect.apply(original,this,[type,attributes,...rest]);
   };
  });
  await ctx.clock.install({time:new Date('2026-12-25T12:00:00Z')});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
  const cdp=mobile?await ctx.newCDPSession(page):null;
  const press=id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click();
  const shot=async label=>{if(shots)await page.screenshot({path:shots+'/'+name+'-pickaxe-'+label+'.png',timeout:60000});};
  let baseline;
  try{
   for(const enabled of [false,true]){
    await page.goto(base+'/mine/?debug=1&controls=classic&stone=1'+(enabled?'&pickaxe=1':'&pickaxe=0'),{waitUntil:'domcontentloaded',timeout:45000});
    await wait(page,()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
    const contextAttributes=await page.evaluate(()=>document.getElementById('world').__mineRasterEvidenceAttributes?.());
    assert.equal(contextAttributes?.preserveDrawingBuffer,true,'actual game WebGL context retains evidence pixels in both variants');
    const initial=await snap(page);assert.deepEqual(initial.pos,HUB);assert.equal(initial.faces,90);assert.equal(initial.target.material,'iron');
    const image=await page.locator('#world').screenshot();
    if(enabled){bounds(initial,0);assert.deepEqual(initial.pickaxe.pose,idlePose);same(initial,baseline.initial,'initial');assert.equal(initial.draws,baseline.initial.draws+1,'only one new draw');const delta=await visualDelta(page,baseline.image,image);assert.ok(delta.right>.02&&delta.center<.01,JSON.stringify(delta));console.log(name,'actual held-tool pixels',delta);}
    else{assert.equal(initial.pickaxe,null);baseline={initial,image};}
    await shot(enabled?'basic':'baseline');
    async function hold(expected,first=false){
     const before=await snap(page),d=await page.locator('#dig').boundingBox(),v=await page.locator('#world').boundingBox();
     assert.deepEqual([before.target?.x,before.target?.d,before.target?.z,before.target?.material],expected,'exact native excavation target');
     const duration=MATERIALS[before.target.material].time/PICKAXES[before.tier].speed;
     assert.ok(duration>0&&duration<RESET_MS);
     const still=enabled&&first?await page.evaluate(()=>document.getElementById('world').toDataURL('image/png')):null;
     // Observe actual running game frames BEFORE sending native input. Keep the
     // hold on normal clock, so DevTools round trips cannot miss the mid-swing.
     // This probe only reads actual snapshots, DOM progress and rendered pixels.
     await page.evaluate(async ({mobile,photoWanted})=>{
      // Match the actual Chromium math realm rather than Node's potentially
      // different last-bit Math.sin/Math.cos implementation. Independently
      // compute the expected pose from the observed DOM mining progress only.
      const {pickaxePose}=await import('/mine/pickaxe-viewmodel.mjs');
      const read=()=>window.__mineDebug.snapshot();
      let started=null,best=null,photo=null,copy=null,raf=0,running=true,photoCount=0,lastFrame=-1;
      const trace=[];
      const event=mobile?'pointerdown':'keydown';
      const start=e=>{
       if(started||!e.isTrusted||(mobile?!e.target.closest?.('#dig'):e.code!=='Space'))return;
       const state=read();started={at:performance.now(),frames:state.frames,edits:state.edits,epoch:state.epoch};
      };
      window.addEventListener(event,start,true);
      function tick(){
       if(!running)return;
       if(started){
        const state=read(),progress=document.getElementById('progress').value;
        if(state.frames>started.frames&&state.frames!==lastFrame){
         lastFrame=state.frames;
         if(trace.length<40)trace.push({frames:state.frames,pending:state.pending,progress,edits:state.edits,at:performance.now()});
         if(state.pending&&state.edits===started.edits&&state.epoch===started.epoch&&progress>0&&progress<1){
          const candidate={state,progress,expectedPose:pickaxePose(progress,true),at:performance.now()};
          const score=Math.abs(progress-.38);
          if(!best||score<Math.abs(best.progress-.38)){
           best=candidate;
           if(photoWanted&&photoCount<3&&(!photo||score<Math.abs(photo.progress-.38)-.07)){
            const world=document.getElementById('world');
            copy=document.createElement('canvas');copy.width=world.width;copy.height=world.height;
            // The evidence-only retained framebuffer is the actual latest
            // game render from this observation; encode only AFTER hold.
            copy.getContext('2d').drawImage(world,0,0);photo=candidate;photoCount++;
           }
          }
         }
        }
       }
       raf=requestAnimationFrame(tick);
      }
      raf=requestAnimationFrame(tick);
      window.__minePickaxeProbe={inputSeen:()=>started!==null,stop(includePhoto){
       running=false;cancelAnimationFrame(raf);window.removeEventListener(event,start,true);
       let image=null,raster=null;
       if(includePhoto&&copy){
        const {data}=copy.getContext('2d').getImageData(0,0,copy.width,copy.height);
        let lo=255,hi=0,opaque=0,n=0;for(let i=0;i<data.length;i+=64){const l=data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;lo=Math.min(lo,l);hi=Math.max(hi,l);if(data[i+3]>250)opaque++;n++;}
        raster={width:copy.width,height:copy.height,range:hi-lo,opaque:opaque/n};
        image=copy.toDataURL('image/png');
       }
       return {started,best,photo,trace,raster,image};
      }};
     },{mobile,photoWanted:enabled&&first});
     try{
      if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:d.x+d.width/2,y:d.y+d.height/2,id:0}]});
      else{await page.mouse.click(v.x+5,v.y+5);await page.keyboard.down('Space');}
      // The trusted event starts and remains held; normal running rAF must
      // produce the exact edit or explicitly fail, with no retry or injection.
      await page.waitForFunction(({edits,epoch})=>{const state=window.__mineDebug.snapshot();return window.__minePickaxeProbe.inputSeen()&&(state.edits>edits||!state.pending||state.epoch!==epoch);},{edits:before.edits,epoch:before.epoch},{timeout:Math.ceil(duration)+11000,polling:100});
      const after=await snap(page),afterAt=await page.evaluate(()=>performance.now()),proof=await page.evaluate(()=>window.__minePickaxeProbe.stop(true));
      assert.ok(proof.started,'trusted native input captured');
      const elapsed=afterAt-proof.started.at;
      assert.ok(proof.best,'actual in-progress animation frame observed: '+JSON.stringify({expected,duration,elapsed,trace:proof.trace,after}));
      const working=proof.best.state;
      assert.ok(working.frames>proof.started.frames,'actual game rAF executed during held sample');
      assert.ok(proof.best.progress>0&&proof.best.progress<1,'authoritative mining progress is in-flight');
      assert.equal(working.edits,before.edits);assert.equal(working.pending,true);assert.equal(working.epoch,before.epoch);
      assert.deepEqual(working.target,before.target,'working face remains fixed');
      if(enabled){
       bounds(working,0);assert.notDeepEqual(working.pickaxe.pose,idlePose,'actual accepted dig moves tool');
       assert.deepEqual(working.pickaxe.pose,proof.best.expectedPose,'observed renderer pose follows actual progress');
       if(first){
        assert.ok(proof.photo&&proof.image&&proof.raster?.opaque>.95&&proof.raster?.range>20,'actual swing framebuffer captured in observed rAF: '+JSON.stringify(proof.raster));
        assert.deepEqual(proof.photo.state.pickaxe.pose,proof.photo.expectedPose,'artifact matches real held frame');
        const swingPng=Buffer.from(proof.image.split(',')[1],'base64');
        const swingDelta=await visualDelta(page,Buffer.from(still.split(',')[1],'base64'),swingPng);
        assert.ok(swingDelta.right>.004&&swingDelta.center<.01,'actual animated framebuffer differs beside unchanged reticle: '+JSON.stringify(swingDelta));
        console.log(name,'actual held swing pixels',JSON.stringify(swingDelta));
        if(shots)writeFileSync(shots+'/'+name+'-pickaxe-actual-swing.png',swingPng);
       }
      }
      assert.equal(after.epoch,before.epoch);
      assert.ok(after.frames>working.frames,'actual running game frame settled accepted dig');
      assert.equal(after.edits,before.edits+1,'one exact native excavation: '+JSON.stringify({expected,duration,elapsed,after}));
      assert.ok(elapsed>=duration,'cannot award ore before actual tool/material extraction duration');
      assert.equal(after.pending,false);assert.ok(after.clear);
      if(enabled){assert.deepEqual(after.pickaxe.pose,idlePose,'finished dig returns to idle');bounds(after,0);}
      console.log(name,enabled?'held tool':'baseline','actual dig',JSON.stringify({expected,duration,elapsed,bag:after.bag,edits:after.edits,progress:proof.best.progress,pose:working.pickaxe?.pose,raster:proof.raster}));
      return after;
     }finally{
      if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up('Space');
      await page.evaluate(()=>{window.__minePickaxeProbe?.stop(false);delete window.__minePickaxeProbe;});
     }
    }
    const dug=await hold([0,1,3,'iron'],true);assert.equal(dug.faces,94);assert.equal(dug.bag,3);assert.equal(dug.target,null);
    for(let i=0;i<2;i++)await press('forward');
    for(let i=0;i<3;i++)await press('aim-down');
    assert.equal((await hold([0,2,3,'iron'])).bag,6);await press('forward');for(let i=0;i<2;i++)await press('aim-down');
    assert.equal((await hold([0,3,3,'iron'])).bag,9);await press('lower');const descended=await snap(page);assert.deepEqual(descended.pos,{x:0,d:3,z:3});assert.ok(descended.clear);
    await press('surface');await wait(page,()=>window.__mineDebug.snapshot().hub);const surfaced=await snap(page);assert.equal(surfaced.bag,9);
    await press('sell');const sold=await snap(page);assert.equal(sold.credits,36);
    const beforeUpgrade=enabled?await retainedUpgradeFrame(page,sold.frames,0,36):null;
    await press('upgrade');await wait(page,()=>window.__mineDebug.snapshot().tier===1&&document.getElementById('tool').textContent==='Reinforced pickaxe');
    if(enabled)await wait(page,()=>window.__mineDebug.snapshot().pickaxe?.tier===1);
    const upgraded=await snap(page);assert.equal(upgraded.credits,12);assert.equal(upgraded.tier,1);
    if(enabled){
     bounds(upgraded,1);const afterUpgrade=await retainedUpgradeFrame(page,upgraded.frames,1,12);
     for(const k of parityKeys.filter(k=>k!=='credits'&&k!=='tier'))assert.deepEqual(afterUpgrade.state[k],beforeUpgrade.state[k],'matched earned upgrade frame '+k);
     assert.equal(afterUpgrade.state.draws,beforeUpgrade.state.draws);
     assert.deepEqual([afterUpgrade.raster.width,afterUpgrade.raster.height],[beforeUpgrade.raster.width,beforeUpgrade.raster.height]);
     const delta=await visualDelta(page,beforeUpgrade.png,afterUpgrade.png);assert.ok(delta.right>.01&&delta.center<.01,JSON.stringify(delta));
     console.log(name,'actual earned upgrade pixels',JSON.stringify({delta,before:beforeUpgrade.raster,after:afterUpgrade.raster}));
     if(shots){writeFileSync(shots+'/'+name+'-pickaxe-earned-basic-frame.png',beforeUpgrade.png);writeFileSync(shots+'/'+name+'-pickaxe-earned-reinforced-frame.png',afterUpgrade.png);}
     await shot('earned-reinforced');
    }
    await page.clock.fastForward(upgraded.remaining+50);await wait(page,e=>window.__mineDebug.snapshot().epoch===e+1,upgraded.epoch);
    const reset=await snap(page);assert.deepEqual(reset.pos,HUB);assert.equal(reset.tier,1);assert.equal(reset.credits,12);assert.equal(reset.edits,0);assert.equal(reset.faces,90);assert.deepEqual(reset.ore,upgraded.ore);assert.ok(reset.remaining>RESET_MS-30000);
    if(enabled){bounds(reset,1);same(dug,baseline.dug,'dug');same(descended,baseline.descended,'descended');same(surfaced,baseline.surfaced,'surfaced');same(upgraded,baseline.upgraded,'earned upgrade');same(reset,baseline.reset,'regenerated');await shot('regenerated');}
    else Object.assign(baseline,{dug,descended,surfaced,upgraded,reset});
   }
   assert.deepEqual(errors,[]);
   await page.locator('#city-return').click();await page.waitForURL(u=>u.origin===base&&u.pathname==='/'&&u.searchParams.get('mode')==='explore',{waitUntil:'domcontentloaded'});
  }finally{await cdp?.detach();await ctx.close();}
 }
}finally{await browser.close();}

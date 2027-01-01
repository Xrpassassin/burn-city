// Run against an isolated local BURN City server: node scripts/arcade/cabinet-native.cjs http://127.0.0.1:PORT /tmp/proof
// Uses ordinary city input, real prop interaction, actual NES canvas, and never teleports an active player.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
(async()=>{
 const base=new URL(process.argv[2]).origin,shots=process.argv[3];assert.equal(new URL(base).hostname,'127.0.0.1');assert.ok(shots);mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 // Keep the existing long-route legacy regression as a rollback proof.
 const params={mode:'explore',q:'low',arcadepin:'0',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear'};
 const ready=p=>p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityProps?.ready&&window.__cityWanted?.canLeaveForPractice===true&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 async function mount(ctx){await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());}
 async function site(p){return p.evaluate(async()=>{
  const {layoutShops}=await import('/js/cityprops-core.mjs'),{arcadeApproach}=await import('/js/arcade-cabinet-core.mjs');
  const cabinet=layoutShops(window.__cityLife.shops).arcade.at(-1),at=arcadeApproach(cabinet);return {cabinet,at};
 });}
 async function getPose(p){return p.evaluate(()=>({xyz:window.__city.P.pos.toArray(),pitch:window.__city.input.yp.pitch,yaw:window.__city.input.yp.yaw,mode:window.__city.getMode(),lock:!!window.__exploreLock?.()}));}
 async function touchAt(ctx,p,selector,hold=0,delta=0,wait=null){
  const box=await p.locator(selector).boundingBox();assert.ok(box,'touch target exists '+selector);
  const x=box.x+box.width/2,y=box.y+box.height/2,cdp=await ctx.newCDPSession(p);
  try{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   if(delta)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+delta}]});
   if(wait)await wait();else if(hold)await p.waitForTimeout(hold);
  }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 }
 try{
  for(const [name,w,h,touch] of [['desktop',960,640,false],['portrait',390,844,true],['landscape',568,320,true]]){
   if(process.env.PROFILE&&name!==process.env.PROFILE)continue;
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
   await mount(ctx);
   await ctx.addInitScript(()=>{const put=CanvasRenderingContext2D.prototype.putImageData;window.__arcadeDraws=0;CanvasRenderingContext2D.prototype.putImageData=function(...a){if(this.canvas.closest('#bcArcadeCabinet'))window.__arcadeDraws++;return put.apply(this,a);};});
   const p=await ctx.newPage(),faults=[],loads=[];p.on('pageerror',e=>faults.push(e.message));p.on('request',r=>{if(/\/arcade\/|\/vendor\/jsnes-3\.1\.0\//.test(new URL(r.url()).pathname))loads.push(new URL(r.url()).pathname);});
   p.on('console',m=>{if(m.text().startsWith('[walk]'))console.log(name,m.text())});
   await p.goto(base+'/?'+new URLSearchParams(params),{waitUntil:'commit'});await ready(p);
   const {cabinet,at}=await site(p),initial=await getPose(p);
   console.log(name,initial,at);
   assert.equal(initial.mode,'explore');assert.equal(initial.lock,false);assert.deepEqual(loads,[]);
   await p.screenshot({path:shots+'/'+name+'-spawn.png'});
   // Follow the boulevard, passing the central tower on its east side.
   async function walk(axis,target,fast=true){
    const current=async()=> (await getPose(p)).xyz[axis==='x'?0:2];
    for(let n=0;n<6;n++){
     const start=await p.evaluate(axis=>{delete window.__walkMeter;return __city.P.pos[axis]},axis);
     const dist=target-start,dir=Math.sign(dist);
     if(Math.abs(dist)<(fast?1.25:.19))return;
     const run=fast&&Math.abs(dist)>5;
     // Stop the coarse touch stroke early, then remeasure after touchEnd.
     // At 5 m/s with a 50 ms frame cap, 10/50 stick travels at most
     // .05 m/frame. Six frames from crossing .16 still fit the .19 gate.
     const fineTouch=touch&&!fast;
     const trim=fineTouch&&Math.abs(dist)<=1;
     const margin=run?.75:fineTouch?(trim?.16:.55):.14;
     // City simulation advances by at most 50 ms per rendered frame. Even
     // sprinting the first 97 m takes 176 frames, irrespective of wall time.
     // Fail stalled walks early. The wall cap also covers a frozen renderer.
     const wait=async()=>{
      try{
       await p.waitForFunction(({axis,target,dir,margin,start})=>{
        const now=performance.now(),{P,input}=window.__city;
        const m=window.__walkMeter??={t:now,frames:-1,best:0,last:0,checkpoint:0};
        const progress=dir*(P.pos[axis]-start),elapsed=(now-m.t)/1000;
        m.frames++;
        if(progress>m.best+.03){m.best=progress;m.last=m.frames;}
        const arrived=dir*(target-P.pos[axis])<=margin;
        const stalled=m.frames-m.last>=90;
        if(!arrived&&!stalled&&m.frames>0&&now-m.checkpoint<10000)return false;
        m.checkpoint=now;
        const sample={axis,target,xyz:P.pos.toArray(),frames:m.frames,elapsed,
         mps:elapsed?progress/elapsed:0,focus:document.hasFocus(),hidden:document.hidden,
         keys:Object.keys(input.keys).filter(k=>input.keys[k]),joy:[input.joy.x,input.joy.y],
         run:!!(input.tb.run||input.keys.ShiftLeft||input.keys.ShiftRight),lock:!!window.__exploreLock?.(),grounded:P.onGround};
        console.log('[walk] '+JSON.stringify(sample));
        if(stalled&&!arrived)throw Error('90 frames without forward progress '+JSON.stringify(sample));
        return arrived;
       },{axis,target,dir,margin,start},{polling:'raf',timeout:420000});
      }catch(error){
       console.error('walk failure before release',name,axis,target,await p.evaluate(()=>{
        const {P,input}=__city,meter=window.__walkMeter;
        const seconds=meter?(performance.now()-meter.t)/1000:0;
        return {seconds,mps:seconds?meter.best/seconds:0,xyz:P.pos.toArray(),keys:input.keys,joy:input.joy,tb:input.tb,
         focus:document.hasFocus(),hidden:document.hidden,meter:window.__walkMeter};
       }).catch(String));
       await p.screenshot({path:shots+'/'+name+'-walk-failure.png',timeout:15000}).catch(console.error);
       throw error;
      }
     };
     const key=axis==='x'?(dir>0?'d':'a'):(dir>0?'s':'w');
     if(!touch){
      if(run)await p.keyboard.down('Shift');
      await p.keyboard.down(key);
      try{await wait()}finally{await p.keyboard.up(key);await p.keyboard.up('Shift')}
     }else{
      const center=async(sel,id)=>{const b=await p.locator(sel).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2,id}};
      const joy=await center('#joy',1),points=[joy],session=await ctx.newCDPSession(p);
      const send=type=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:points});
      try{
       await send('touchStart');
       if(run){points.push(await center('#tRun',2));await send('touchStart')}
       joy[axis==='x'?'x':'y']+=dir*(run?54:trim?10:24);
       await send('touchMove');await wait();
      }finally{await send('touchEnd');await session.detach()}
     }
     const released=await current();
     console.log('released',axis,target,{attempt:n+1,trim,margin,released,error:target-released});
     if(Math.abs(target-released)<(fast?1.25:.19))return;
    }
    assert.fail('missed waypoint '+target);
   }
   await walk('z',-18);await walk('x',15);await walk('z',19);await walk('x',1.5,false);
   await walk('z',at.z);await walk('z',at.z,false);await walk('x',at.x,false);
   // Face the cabinet with a normal camera drag.
   if(touch){
    const cdp=await ctx.newCDPSession(p);
    for(let i=0;i<2;i++){
     for(const [type,dx] of [['touchStart',0],['touchMove',157],['touchEnd',0]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:w*.39+dx,y:h*.42}]});
    }
    await cdp.detach();
   }else{
    await p.mouse.move(190,300);await p.mouse.down({button:'right'});await p.mouse.move(751,300);await p.mouse.up({button:'right'});
   }
   console.log('at cabinet',await getPose(p),await p.locator('#prompt').innerText());
   await p.waitForTimeout(900);
   await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Play Ember Catcher')&&getComputedStyle(document.querySelector('#prompt')).display!=='none',null,{timeout:90000});
   const approach=await getPose(p);assert.ok(Math.abs(approach.yaw+Math.PI/2)<.05);assert.ok(Math.hypot(approach.xyz[0]-initial.xyz[0],approach.xyz[2]-initial.xyz[2])>.6);
   assert.ok(Math.hypot(approach.xyz[0]-at.x,approach.xyz[2]-at.z)<=.4);assert.ok(Math.abs(approach.xyz[1])<.15);
   await p.screenshot({path:shots+'/'+name+'-approach.png'});
   const press=()=>touch?touchAt(ctx,p,'#tUse'):p.keyboard.press('e');
   const back=()=>touch?touchAt(ctx,p,'#bcArcadeCabinet header button'):p.keyboard.press('Escape');
   const restore=async()=>{
    await p.locator('#bcArcadeCabinet').waitFor({state:'detached'});
    assert.deepEqual(await getPose(p),approach);
    assert.ok(await p.evaluate(()=>{
     const {keys,tb,joy}=__city.input;
     return !Object.values(keys).some(Boolean)&&!Object.values(tb).some(Boolean)&&!joy.x&&!joy.y&&joy.id===null;
    }));
    await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Play Ember Catcher')&&document.querySelector('#prompt').offsetWidth);
   };
   if(!touch)for(const file of ['jsnes.min.js','ember-catcher.nes']){
    let release,hit;
    const delayed=new Promise(r=>release=r),seen=new Promise(r=>hit=r);
    await p.route('**/'+file,async r=>{hit();await delayed;await r.continue().catch(()=>{});},{times:1});
    await press();await p.locator('#bcArcadeCabinet[open]').waitFor();
    await seen;await back();await restore();release();
    await p.waitForTimeout(600);assert.equal(await p.evaluate(()=>window.__arcadeDraws),0);
    console.log('cancelled',file);
   }
   const use=async()=>{const prev=await p.evaluate(()=>window.__arcadeDraws);await press();await p.locator('#bcArcadeCabinet[open]').waitFor();await p.waitForFunction(n=>!document.querySelector('#bcArcadeCabinet .arcade-direction')?.disabled&&window.__arcadeDraws>=n+15,prev,{timeout:30000});};
   await use();
   const opened=await getPose(p);assert.equal(opened.lock,true);assert.deepEqual(opened.xyz,approach.xyz);assert.equal(opened.yaw,approach.yaw);
   const canvas=p.locator('#bcArcadeCabinet canvas');
   const score=()=>p.evaluate(()=>{const c=document.querySelector('#bcArcadeCabinet canvas');return Array.from(c.getContext('2d').getImageData(80,40,16,8).data).join(',');});
   const zero=await score();
   await p.waitForFunction(z=>{const c=document.querySelector('#bcArcadeCabinet canvas');return Array.from(c.getContext('2d').getImageData(80,40,16,8).data).join(',')!==z;},zero,{timeout:90000});
   const pixelX=()=>p.evaluate(()=>{const a=document.querySelector('#bcArcadeCabinet canvas').getContext('2d').getImageData(0,193,256,1).data;for(let i=0;i<256;i++)if(a[i*4]||a[i*4+1]||a[i*4+2])return i;return -1;});
   const one=await score();
   const before=await pixelX();assert.ok(before>=0);
   const move=()=>p.waitForFunction(x=>{const a=document.querySelector('#bcArcadeCabinet canvas').getContext('2d').getImageData(0,193,256,1).data;for(let i=0;i<256;i++)if(a[i*4]||a[i*4+1]||a[i*4+2])return i>=x+30;return false;},before,{timeout:20000});
   if(touch)await touchAt(ctx,p,'#bcArcadeCabinet .arcade-direction:nth-child(2)',0,0,move);
   else{await p.keyboard.down('ArrowRight');try{await move();}finally{await p.keyboard.up('ArrowRight');}}
   const after=await pixelX();assert.ok(after>=before+30&&after<=178);
   await p.waitForFunction(one=>{
    const c=document.querySelector('#bcArcadeCabinet canvas');
    return Array.from(c.getContext('2d').getImageData(80,40,16,8).data).join(',')!==one;
   },one,{timeout:90000});
   assert.notEqual(await score(),zero);console.log('second catch',before,after,await p.evaluate(()=>__arcadeDraws));
   const bounds=await p.evaluate(()=>{const d=document.querySelector('#bcArcadeCabinet');return [...d.querySelectorAll('button,canvas')].map(n=>{const b=n.getBoundingClientRect();return {tag:n.tagName,w:b.width,h:b.height,inside:b.left>=0&&b.top>=0&&b.right<=innerWidth+.5&&b.bottom<=innerHeight+.5};});});
   assert.ok(bounds.every(x=>x.inside&&x.w>=44&&x.h>=44),'screen/buttons must fit and touch targets >=44 '+JSON.stringify(bounds));
   await p.screenshot({path:shots+'/'+name+'-playing.png'});
   if(!touch){
    // Chromium headless shell keeps separate top-level pages focused even
    // after bringToFront(). Transfer focus between real browsing contexts
    // inside the modal instead. The ancestor document still has focus, so
    // verify the active context and trusted Window events directly.
    const paused=await p.evaluate(()=>{
     const dialog=document.querySelector('#bcArcadeCabinet');
     const back=dialog.querySelector('header button');
     back.focus();
     const frame=document.createElement('iframe');
     frame.title='Test focus target';
     frame.style.cssText='position:absolute;width:1px;height:1px;border:0;top:0;left:0';
     dialog.append(frame);
     const events=[];
     const record=e=>events.push({type:e.type,trusted:e.isTrusted,draws:window.__arcadeDraws});
     window.addEventListener('blur',record);
     window.addEventListener('focus',record);
     window.__returnCabinetFocus=()=>{
      back.focus();
      frame.remove();
      window.removeEventListener('blur',record);
      window.removeEventListener('focus',record);
      delete window.__returnCabinetFocus;
      return {events,restored:document.activeElement===back&&document.hasFocus()};
     };
     frame.contentWindow.focus();
     if(document.activeElement!==frame||!frame.contentDocument.hasFocus())throw Error('child context did not take focus');
     return window.__arcadeDraws;
    });
    await p.waitForTimeout(500);
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await p.evaluate(()=>window.__arcadeDraws),paused);
    await p.screenshot({path:shots+'/'+name+'-paused.png'});
    const transfer=await p.evaluate(()=>window.__returnCabinetFocus());
    console.log('native window focus transfer',transfer);
    assert.ok(transfer.restored);
    assert.deepEqual(transfer.events,['blur','focus'].map(type=>({type,trusted:true,draws:paused})));
    await p.waitForFunction(n=>window.__arcadeDraws>n,paused);
    // Headless tabs may stay visible even when blurred. Independently exercise
    // the visibility handler with a synthetic event in this test document.
    const hiddenDraws=await p.evaluate(()=>{
     if(!document.hasFocus()||document.hidden)throw Error('expected active document');
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event('visibilitychange'));
     return window.__arcadeDraws;
    });
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const stopped=await p.evaluate(()=>{
     const count=window.__arcadeDraws;
     delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
     return count;
    });
    assert.equal(stopped,hiddenDraws);
    await p.waitForFunction(n=>window.__arcadeDraws>n,stopped);
    console.log('synthetic visibility pause/resume',hiddenDraws,stopped);

   }
   await back();
   await p.locator('#bcArcadeCabinet').waitFor({state:'detached'});
   const returned=await getPose(p);assert.equal(returned.lock,false);assert.deepEqual(returned.xyz,approach.xyz);assert.equal(returned.yaw,approach.yaw);
   const idle=await p.evaluate(()=>window.__arcadeDraws);await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>window.__arcadeDraws),idle);
   await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Play Ember Catcher'),null,{timeout:20000});
   await use();if(touch)await touchAt(ctx,p,'#bcArcadeCabinet header button');else await p.keyboard.press('Escape');
   await p.locator('#bcArcadeCabinet').waitFor({state:'detached'});assert.deepEqual((await getPose(p)).xyz,approach.xyz);
   assert.equal(loads.filter(x=>x.endsWith('jsnes.min.js')).length,1);
   assert.equal(loads.filter(x=>x.endsWith('ember-catcher.nes')).length,touch?2:4);
   await restore();console.log("draws",idle);assert.deepEqual(faults,[]);console.log(name,JSON.stringify({initial,approach,opened,returned,before,after,bounds,loads}));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

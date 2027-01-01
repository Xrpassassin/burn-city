// Run against an isolated local BURN City server: node scripts/arcade/arcade-pin-native.cjs http://127.0.0.1:PORT /tmp/proof
// Uses ordinary city input, real prop interaction, actual NES canvas, and never teleports an active player.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
(async()=>{
 const base=new URL(process.argv[2]).origin,shots=process.argv[3];assert.equal(new URL(base).hostname,'127.0.0.1');assert.ok(shots);mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 const params={mode:'explore',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear',notrack:'1'};
 const ready=p=>p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityProps?.ready&&window.__cityWanted?.canLeaveForPractice===true&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 async function mount(ctx){
  const writes=[],blockedReads=[];
  await ctx.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url()),method=q.method();
   if(!['GET','HEAD','OPTIONS'].includes(method)){
    // The existing city eagerly requests public XRPL read RPC over HTTP POST.
    // Classify only exact known read methods/origins; block all non-read requests
    // regardless of origin. Tracking opt-out above suppresses local visit telemetry.
    let rpc;try{rpc=q.postDataJSON()?.method}catch{}
    if(method==='POST'&&u.pathname==='/'&&['https://xrplcluster.com','https://s1.ripple.com:51234'].includes(u.origin)&&['account_tx','account_lines','amm_info'].includes(rpc))
      blockedReads.push([u.origin,rpc]);
    else writes.push([method,u.origin,u.pathname]);
    return r.abort();
   }
   return u.origin===base?r.continue():r.abort();
  });
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
  return {writes,blockedReads};
 }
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
  for(const [name,w,h,touch,tier] of [['desktop',960,640,false,'high'],['portrait',390,844,true,'low'],['landscape',568,320,true,'medium']]){
   if(process.env.PROFILE&&name!==process.env.PROFILE)continue;
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
   const {writes,blockedReads}=await mount(ctx);
   await ctx.addInitScript(()=>{const put=CanvasRenderingContext2D.prototype.putImageData;window.__arcadeDraws=0;window.__arcadeGuidePaints=0;window.__arcadeGuideCenter=null;const nativeFill=CanvasRenderingContext2D.prototype.fill;CanvasRenderingContext2D.prototype.fill=function(...a){if(this.canvas.id==='minimap'&&this.fillStyle==='#c67dff'){const t=this.getTransform();window.__arcadeGuideCenter=[t.e,t.f];window.__arcadeGuidePaints++;}return nativeFill.apply(this,a);};CanvasRenderingContext2D.prototype.putImageData=function(...a){if(this.canvas.closest('#bcArcadeCabinet'))window.__arcadeDraws++;return put.apply(this,a);};});
   const p=await ctx.newPage(),faults=[],loads=[];p.on('pageerror',e=>faults.push(e.message));p.on('request',r=>{if(/\/arcade\/|\/vendor\/jsnes-3\.1\.0\//.test(new URL(r.url()).pathname))loads.push(new URL(r.url()).pathname);});
   p.on('console',m=>{if(m.text().startsWith('[walk]'))console.log(name,m.text())});
   const {ARCADE_PIN}=await import('../../client/js/city-arcade-pin-core.mjs');
   const target=ARCADE_PIN.approach;
   const requested={...params,q:tier,pos:[target.x-2,target.z-2.5,0].join(',')};
   await p.goto(base+'/?'+new URLSearchParams(requested),{waitUntil:'commit'});await ready(p);
   const {cabinet,at}=await site(p),initial=await getPose(p);
   console.log(name,initial,at);
   assert.equal(initial.mode,'explore');assert.equal(initial.lock,false);assert.deepEqual(loads,[]);
   assert.equal(await p.evaluate(()=>__city.TIER),tier);
   assert.ok(Math.hypot(at.x-target.x,at.z-target.z)<1e-8);
   assert.ok(Math.hypot(initial.xyz[0]-at.x,initial.xyz[2]-at.z)>3);
   // Navigate the actual Destinations UI. Selecting this arcade card never moves the player,
   // launches a dialog, or requests the emulator until Use at the existing cabinet.
   const activate=async node=>touch?node.tap():node.click();
   const menuOpen=async()=>{
    await activate(p.locator('#bcMoveGamesOpen'));
    const row=p.locator('[data-game="pixel-arcade"]');
    await row.waitFor({state:'visible'});return row;
   };
   const beforeMap=await p.evaluate(()=>{const m=document.querySelector('#minimap');return Array.from(m.getContext('2d').getImageData(0,0,m.width,m.height).data);});
   let arcadeRow=await menuOpen();assert.equal(await arcadeRow.count(),1);
   assert.equal(await arcadeRow.getAttribute('aria-pressed'),'false');
   assert.match(await arcadeRow.innerText(),/pin the cabinet/);
   await arcadeRow.scrollIntoViewIfNeeded();
   await p.screenshot({path:shots+'/'+name+'-directory.png'});
   await activate(arcadeRow);await p.waitForFunction(()=>!!window.__cityProps?.arcadeGuide?.active);
   assert.deepEqual(await getPose(p),initial);
   assert.equal(await p.locator('#bcArcadeCabinet').count(),0);
   assert.deepEqual(loads,[]);
   // Real paint and final raster: the player arrow shadow blends the marker's
   // violet (not exact RGB), so compare changed violet pixels only at the
   // measured draw center. The recording wrapper does not alter canvas state.
   await p.waitForFunction(()=>window.__arcadeGuidePaints>0,null,{timeout:90000});
   const raster=await p.evaluate(before=>{
    const m=document.querySelector('#minimap'),a=m.getContext('2d').getImageData(0,0,m.width,m.height).data;
    const center=window.__arcadeGuideCenter;let changed=0,near=0;
    for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
      if(Math.abs(x-center[0])+Math.abs(y-center[1])>11)continue;
      const i=(y*m.width+x)*4,[r,g,b]=[a[i],a[i+1],a[i+2]];
      const violet=r>=130&&g<200&&b>210&&r-g>20&&b-g>35;
      if(violet){near++;if(Math.abs(r-before[i])+Math.abs(g-before[i+1])+Math.abs(b-before[i+2])>40)changed++;}
    }
    return {near,changed,center,paints:window.__arcadeGuidePaints,visible:getComputedStyle(m).visibility==='visible'&&m.getClientRects().length>0};
   },beforeMap);
   console.log('Native actual minimap marker',name,JSON.stringify(raster));
   await p.screenshot({path:shots+'/'+name+'-waypoint.png'});
   assert.ok(raster.visible&&raster.paints>0&&raster.near>=6&&raster.changed>=6,'real approach marker visible '+JSON.stringify(raster));
   arcadeRow=await menuOpen();assert.equal(await arcadeRow.getAttribute('aria-pressed'),'true');assert.match(await arcadeRow.innerText(),/tap to clear/);
   await activate(arcadeRow);await p.waitForFunction(()=>!window.__cityProps?.arcadeGuide?.active);
   assert.deepEqual(await getPose(p),initial);
   arcadeRow=await menuOpen();await activate(arcadeRow);await p.waitForFunction(()=>window.__cityProps.arcadeGuide.active);
   assert.deepEqual(await getPose(p),initial);assert.deepEqual(loads,[]);

   const certified=await p.evaluate(async({at,initial})=>{
    const c=window.__city,L=window.__cityLife,{shopOccludes}=await import('/js/walk-in-shop-core.mjs'),{distToStreet}=await import('/js/traffic-core.mjs');
    const own=L.shops.find(s=>s.id==='arcade'),claim={x:own.x+Math.sin(own.yaw)*4.5,z:own.z+Math.cos(own.yaw)*4.5,r:6.4};
    const circles=[...c.colliders,...L.taken.filter(q=>Math.hypot(q.x-claim.x,q.z-claim.z)>.001||Math.abs(q.r-claim.r)>.001),...window.__props.items.map(([x,z,r])=>({x,z,r})),...window.__props.lights.map(([x,z])=>({x,z,r:.4}))].filter(q=>Number.isFinite(q.r)&&q.r>0);
    const points=[[initial.xyz[0],initial.xyz[2]],[initial.xyz[0],at.z],[at.x,at.z]];
    let tested=0,minRoad=Infinity,minCircle=Infinity;
    for(let i=1;i<points.length;i++){const [ax,az]=points[i-1],[bx,bz]=points[i],n=Math.ceil(Math.hypot(bx-ax,bz-az)/.05);for(let k=0;k<=n;k++){
     const x=ax+(bx-ax)*k/n,z=az+(bz-az)*k/n;tested++;
     const road=Math.min(...c.streets.map(s=>distToStreet(s,x,z))),near=Math.min(...circles.map(q=>Math.hypot(x-q.x,z-q.z)-q.r));
     minRoad=Math.min(minRoad,road);minCircle=Math.min(minCircle,near);
     const wall=L.shops.some(s=>[.25,1,1.65].some(y=>[-.39,0,.39].some(dx=>[-.39,0,.39].some(dz=>{const p={x:x+dx,y,z:z+dz};return shopOccludes(s.layout,p,p)}))));
     if(c.isCitySurfaceWet(x,z)||Math.abs(c.groundAt(x,z,3))>.1||road<3.15||near<.42||wall)return {ok:false,x,z,road,near,wall,tested};
    }}
    return {ok:true,tested,minRoad,minCircle};
   },{at,initial});
   assert.ok(certified.ok,JSON.stringify(certified));console.log('actual dry common approach',name,JSON.stringify(certified));
   await p.screenshot({path:shots+'/'+name+'-spawn.png'});
   // Walk a surveyed common dry route from a nearby initial launch position; no active-player teleport.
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
   await walk('z',at.z,false);await walk('x',at.x,false);
   // Face the cabinet with a normal camera drag.
   if(touch){
    const cdp=await ctx.newCDPSession(p);
    for(let i=0;i<3;i++){
     for(const [type,dx] of [['touchStart',0],['touchMove',-157],['touchEnd',0]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:w*.66+dx,y:h*.42}]});
    }
    await cdp.detach();
   }else{
    for(let i=0;i<2;i++){await p.mouse.move(720,300);await p.mouse.down({button:'right'});await p.mouse.move(270,300);await p.mouse.up({button:'right'});}
   }
   console.log('at cabinet',await getPose(p),await p.locator('#prompt').innerText());
   await p.waitForTimeout(900);
   await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Play Ember Catcher')&&getComputedStyle(document.querySelector('#prompt')).display!=='none',null,{timeout:90000});
   const approach=await getPose(p);assert.ok(Number.isFinite(approach.yaw));assert.ok(Math.hypot(approach.xyz[0]-initial.xyz[0],approach.xyz[2]-initial.xyz[2])>.6);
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
   const use=async()=>{const prev=await p.evaluate(()=>window.__arcadeDraws);await press();await p.locator('#bcArcadeCabinet[open]').waitFor();await p.waitForFunction(n=>!document.querySelector('#bcArcadeCabinet .arcade-direction')?.disabled&&window.__arcadeDraws>=n+15,prev,{timeout:30000});};
   await use();
   assert.equal(await p.evaluate(()=>window.__cityProps.arcadeGuide.active),false);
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
   await back();
   await p.locator('#bcArcadeCabinet').waitFor({state:'detached'});
   const returned=await getPose(p);assert.equal(returned.lock,false);assert.deepEqual(returned.xyz,approach.xyz);assert.equal(returned.yaw,approach.yaw);
   const idle=await p.evaluate(()=>window.__arcadeDraws);await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>window.__arcadeDraws),idle);
   await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('Play Ember Catcher'),null,{timeout:20000});
   await use();if(touch)await touchAt(ctx,p,'#bcArcadeCabinet header button');else await p.keyboard.press('Escape');
   await p.locator('#bcArcadeCabinet').waitFor({state:'detached'});assert.deepEqual((await getPose(p)).xyz,approach.xyz);
   assert.equal(loads.filter(x=>x.endsWith('jsnes.min.js')).length,1);
   assert.equal(loads.filter(x=>x.endsWith('ember-catcher.nes')).length,2);
   await restore();console.log("draws",idle);assert.deepEqual(faults,[]);assert.deepEqual(writes,[]);console.log(name,JSON.stringify({initial,approach,opened,returned,before,after,bounds,loads,writes,blockedReads}));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

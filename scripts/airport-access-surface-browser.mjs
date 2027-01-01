// Actual native straight access-road approach + real normal-ground matched canonical asphalt A/B.
// No simulated movement, remote data, or server-side writes.
import assert from 'node:assert/strict';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8611').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.AIRPORT_ACCESS_SHOTS||'airport-access-output';mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const devices=[['desktop',960,640,false],['phone',390,844,true]].filter(v=>!process.env.AIRPORT_ACCESS_DEVICE||process.env.AIRPORT_ACCESS_DEVICE===v[0]);
const wait=(p,f,arg=null,t=120000)=>p.waitForFunction(f,arg,{timeout:t,polling:100});
const shot=(p,file)=>p.screenshot({path:out+'/'+file+'.png'});
async function walk(p,ctx,touch,dir,check){
 if(!touch){
  const key='Key'+dir.toUpperCase();await p.keyboard.down(key);
  try{await wait(p,check);}finally{await p.keyboard.up(key);}
 }else{
  const b=await p.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  const cdp=await ctx.newCDPSession(p);
  assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
  const delta={w:[0,-34],s:[0,34],a:[-34,0],d:[34,0]}[dir];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+delta[0],y:y+delta[1],id:1}]});await wait(p,check);}
  finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 }
 return p.evaluate(()=>({p:__city.P.pos.toArray(),ground:__city.P.onGround,mode:__burnMode(),wet:__city.isCitySurfaceWet(__city.P.pos.x,__city.P.pos.z)}));
}
async function compare(p,device,weather){
 const r=await p.evaluate(async()=>{
  const T=await import('three');
  const c=__city,g=__airport.api.grp,m=g.getObjectByName('airport-straight-access-road'),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const live=m.material;
  // The adjacent original loop keeps exactly the shared legacy rdT texture.
  const loop=g.children[g.children.indexOf(m)+1];
  if(!loop.material.map||loop.material.map.image.width!==128||loop.material.map.image.height!==64)throw Error('legacy loop map missing');
  const rollback=loop.material.clone(),uv=m.geometry.attributes.uv;
  const canonicalUv=Array.from(uv.array),oldUv=canonicalUv.map((v,i)=>i%2===0?v/12+.5:v/8);
  const setUv=values=>{uv.array.set(values);uv.needsUpdate=true;};
  const coverage=new T.MeshBasicMaterial({color:0xff00ff,transparent:live.transparent,depthWrite:live.depthWrite});
  rollback.transparent=live.transparent;rollback.depthWrite=live.depthWrite;
  const savedTarget=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(w,h,{depthBuffer:true});
  const pose=()=>JSON.stringify([c.P.pos.toArray(),c.C.position.toArray(),c.C.quaternion.toArray(),c.input.yp.yaw,c.input.yp.pitch,m.geometry.uuid,m.position.toArray(),m.renderOrder,c.U.day.value,c.U.storm.value,c.U.wet.value]);
  const signature=pose(),bloomStrength=c.bloom.strength;
  if(!c.bloom.enabled||!(bloomStrength>0)||c.bokeh.enabled)throw Error('expected real enabled bloom and ordinary gameplay camera');
  const bright=c.bloom.renderTargetBright,brightSize=[bright.width,bright.height];
  if(!brightSize.every(n=>Number.isInteger(n)&&n>0))throw Error('actual bloom target dimensions missing');
  // Bound the edge neighborhood to the first actual separable-blur kernel's
  // furthest tap. The implementation loops i=1; i<KERNEL_RADIUS, so the
  // largest displacement is radius-1 texels on the bright target in each
  // axis. Higher mips are deliberately NOT admitted. Read the runtime shader
  // define and fail closed on a different algorithm instead of tuning pixels.
  const kernelRadius=Number(c.bloom.separableBlurMaterials?.[0]?.defines?.KERNEL_RADIUS);
  if(kernelRadius!==3)throw Error('unexpected first bloom kernel');
  const reachX=Math.ceil((kernelRadius-1)*w/bright.width),reachY=Math.ceil((kernelRadius-1)*h/bright.height);
  const hash=a=>{let k=2166136261;for(const b of a)k=Math.imul(k^b,16777619);return k>>>0;};
  const select=which=>{m.visible=which!=='blank';m.material=which==='old'?rollback:which==='coverage'?coverage:live;setUv(which==='old'?oldUv:canonicalUv);};
  const render=(which,save=false)=>{select(which);gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return {pixels,hash:hash(pixels),png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null,draws:c.R.info.render.calls,triangles:c.R.info.render.triangles,geometries:c.R.info.memory.geometries,textures:c.R.info.memory.textures};};
  const raw=which=>{select(which);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const b=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,b);c.R.setRenderTarget(savedTarget);return b;};
  const diff=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
  try{
   // Warm both real materials before measuring. One same camera and unchanged
   // scene; the game isn't advanced by this synchronous matched render.
   render('old');render('new');
   const before=render('old',true),after=render('new',true),again=render('new');
   const blank=raw('blank'),actualCoverage=raw('coverage'),rawOld=raw('old'),rawNew=raw('new'),rawAgain=raw('new');
   // Keep the exact same scene/camera, render passes, sanitize and output
   // conversion. Vary only this actual compositor's additive bloom strength.
   // This distinguishes bloom from quantization/AA or other scene leakage.
   c.bloom.strength=0;
   const zeroBefore=render('old',true),zeroAfter=render('new',true),zeroAgain=render('new');
   c.bloom.strength=bloomStrength;
   const restored=render('new');
   const footprint=new Uint8Array(w*h),actualChange=new Uint8Array(w*h);
   for(let j=0;j<footprint.length;j++){
    footprint[j]=diff(blank,actualCoverage,j*4)>1?1:0;
    actualChange[j]=diff(rawOld,rawNew,j*4)>0?1:0;
   }
   const closeToActualChange=j=>{
    const x=j%w,y=Math.floor(j/w);
    for(let yy=Math.max(0,y-reachY);yy<=Math.min(h-1,y+reachY);yy++)for(let xx=Math.max(0,x-reachX);xx<=Math.min(w-1,x+reachX);xx++)if(actualChange[yy*w+xx])return true;
    return false;
   };
   const maskRgba=new Uint8ClampedArray(w*h*4);
   let zeroOutside=0,zeroMaxOutside=0,fullExcess=0,nonCausalExcess=0;
   const exceptions=[];
   let inside=0,changed=0,outside=0,compositeInside=0,compositeOutside=0,compositeMaxOutside=0,total=0,min=255,max=0,grayOld=0,grayNew=0;
   for(let i=0;i<rawOld.length;i+=4){
    const j=i/4,oldFootprint=footprint[j]===1,rawD=diff(rawOld,rawNew,i),d=diff(before.pixels,after.pixels,i),z=diff(zeroBefore.pixels,zeroAfter.pixels,i);
    // Raw GL coordinates start at lower left; PNG rows start at upper left.
    const mi=((h-1-Math.floor(j/w))*w+j%w)*4;
    maskRgba[mi+3]=255;
    if(oldFootprint)maskRgba[mi]=maskRgba[mi+1]=maskRgba[mi+2]=255;
    if(oldFootprint){inside++;if(rawD)changed++;total+=rawD;min=Math.min(min,rawNew[i]);max=Math.max(max,rawNew[i]);grayOld+=rawOld[i];grayNew+=rawNew[i];if(d>1)compositeInside++;}
    else {
     if(rawD)outside++;
     if(d>2)compositeOutside++;
     compositeMaxOutside=Math.max(compositeMaxOutside,d);
     if(z>2)zeroOutside++;
     zeroMaxOutside=Math.max(zeroMaxOutside,z);
     if(d>5){
      fullExcess++;
      const adjacent=closeToActualChange(j),causal=z<=1&&adjacent;
      if(!causal)nonCausalExcess++;
      exceptions.push({x:j%w,y:h-1-Math.floor(j/w),full:d,zero:z,adjacent,raw:rawD});
      maskRgba[mi]=255;maskRgba[mi+1]=causal?210:0;maskRgba[mi+2]=0;
     }else if(z>5){maskRgba[mi+2]=255;}
    }
   }
   if(signature!==pose())throw Error('native grounded camera or real game state changed within matched A/B');
   const mask=document.createElement('canvas');mask.width=w;mask.height=h;
   mask.getContext('2d').putImageData(new ImageData(maskRgba,w,h),0,0);
   const footprintPng=mask.toDataURL('image/png').split(',')[1];
   for(const x of [before,after,again,zeroBefore,zeroAfter,zeroAgain,restored])delete x.pixels;
   return {before,after,zeroBefore,zeroAfter,footprintPng,exceptions,bloomStrength,brightSize,kernelRadius,reachX,reachY,zeroOutside,zeroMaxOutside,fullExcess,nonCausalExcess,zeroRepeat:zeroAfter.hash===zeroAgain.hash,restoredRepeat:after.hash===restored.hash,repeat:after.hash===again.hash,rawRepeat:hash(rawNew)===hash(rawAgain),inside,changed,outside,compositeInside,compositeOutside,compositeMaxOutside,meanDelta:total/inside,min,max,oldMean:grayOld/inside,newMean:grayNew/inside,w,h,day:c.U.day.value,storm:c.U.storm.value,wet:c.U.wet.value,sharedUniforms:['t','day','wet','storm','flash','sunD'].every(k=>live.uniforms[k]===c.streetMaterial.uniforms[k]),shader:live.isShaderMaterial};
  }finally{c.bloom.strength=bloomStrength;select('new');rollback.dispose();coverage.dispose();c.R.setRenderTarget(savedTarget);rt.dispose();c.comp.render();}
 });
 for(const k of ['before','after','zeroBefore','zeroAfter']){writeFileSync(out+'/'+device+'-'+weather+'-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 writeFileSync(out+'/'+device+'-'+weather+'-raw-footprint.png',Buffer.from(r.footprintPng,'base64'));delete r.footprintPng;
 writeFileSync(out+'/'+device+'-'+weather+'.json',JSON.stringify(r,null,2));console.log(device,weather,'native matched material',JSON.stringify(r));
 assert.ok(r.rawRepeat&&r.repeat&&r.zeroRepeat&&r.restoredRepeat);assert.ok(r.inside>500&&r.changed>300&&r.compositeInside>30,'real actual rendered roadway difference');
 // Retain exact raw isolation and the original full-composer count bound.
 // The original max=5 gate still applies to the entire same pipeline at zero
 // bloom strength. A full-strength exception is admissible only if controlled
 // intervention proves it vanished (<=1) AND it borders changed road pixels
 // within the first actual bloom blur kernel support. No blanket max relaxation.
 assert.equal(r.outside,0);
 const countBound=Math.max(5,r.inside*.01);
 assert.ok(r.compositeOutside<=countBound);
 assert.ok(r.zeroOutside<=countBound&&r.zeroMaxOutside<=5);
 assert.equal(r.nonCausalExcess,0,'full composer >5 outside without proven local bloom causality');
 if(r.compositeMaxOutside>5)assert.ok(r.fullExcess>0);
 else assert.equal(r.fullExcess,0);
 assert.ok(r.shader&&r.sharedUniforms);
 for(const key of ['draws','triangles','geometries','textures']){assert.equal(r.before[key],r.after[key],key);assert.equal(r.zeroBefore[key],r.zeroAfter[key],'zero-bloom '+key);}
 assert.ok(r.newMean<70&&Math.abs(r.newMean-r.oldMean)<55,'canonical asphalt is not luminous');
 return r;
}
for(const [device,w,h,touch] of devices){
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
 try{
  let baseline=null;
  for(const on of [false,true]){
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
   const p=await ctx.newPage(),errors=[],posts=[];
   try{
    await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(req.method()!=='GET'){posts.push([req.method(),u.origin,u.pathname]);return r.abort();}if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',ws=>ws.close());
    await ctx.addInitScript(()=>{let s=93451;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};});
    p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text()))errors.push(m.text());});
    const flags=new URLSearchParams({q:touch?'low':'medium',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',notrack:'1',weather:'clear',tod:'.85'});
    if(!on)flags.set('airportaccesssurface','0');
    await p.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:120000});
    await wait(p,()=>window.__ready&&window.__airport?.ready&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,180000);
    const sig=await p.evaluate(()=>{
      const c=__city,A=__airport.api,g=A.grp,access=g.getObjectByName('airport-straight-access-road'),mat=access.material;
      const hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
      const meshes=g.children.filter(o=>o.geometry).map(o=>[o.name,hash(o.geometry.attributes.position.array),o!==access&&o.geometry.attributes.uv?hash(o.geometry.attributes.uv.array):null,o.geometry.attributes.color?hash(o.geometry.attributes.color.array):null,o.renderOrder,o.geometry.index?.count??null]);
      const coordinates=Array.from(access.geometry.attributes.uv.array);
      return {shader:!!mat.isShaderMaterial,uv:coordinates,material:[mat.transparent,mat.depthWrite,mat.side,mat.polygonOffset],shares:mat.isShaderMaterial&&['t','day','wet','storm','flash','sunD'].every(k=>mat.uniforms[k]===c.streetMaterial.uniforms[k]),
       same:{meshes,gates:A.GATES,RW:A.RW,TW:A.TW,APRON:A.APRON,streets:c.streets.map(o=>[o.type,o.tag??null,o.c?.toArray()??null,o.r??null,o.a?.toArray()??null,o.b?.toArray()??null]),colliders:c.colliders.filter(o=>o.z<-300&&o.z>-820).map(o=>[o.x,o.z,o.r,o.h,!!o.nc]),samples:[[0,-335],[3,-360],[-3,-380],[0,-510],[-52,-531],[0,-531]].map(([x,z])=>[x,z,c.groundAt(x,z,0),c.isCitySurfaceWet(x,z),__apDeck(x,z)])}};
    });
    assert.equal(sig.shader,on);assert.deepEqual(sig.material,[true,false,0,false]);
    if(on){assert.ok(sig.shares);assert.deepEqual(sig.uv,[-6,180,6,180,-6,0,6,0]);}else assert.deepEqual(sig.uv,[0,22.5,1,22.5,0,0,1,0]);
    if(!on)baseline=sig.same;else assert.deepEqual(sig.same,baseline,'all airport position/index/color geometry, adjacent paint, gate, road graph, collider and deck signatures unchanged');
    writeFileSync(out+'/'+device+'-'+(on?'candidate':'rollback')+'-signature.json',JSON.stringify(sig,null,2));
    // Only fixture-position to the route's start; movement itself is genuine
    // keyboard/thumbstick physics, never a position injection.
    assert.ok(await p.evaluate(()=>__walkTo(3,-368,{x:3,z:-380})));await wait(p,()=>__city.P.onGround&&__burnMode()==='explore');
    const origin=await p.evaluate(()=>__city.P.pos.toArray());
    const target=()=>__city.P.pos.z<=-379.4&&Math.abs(__city.P.pos.x-3)<.55&&__city.P.onGround;
    const final=await walk(p,ctx,touch,'w',target);
    assert.ok(origin[2]-final.p[2]>11.3&&Math.abs(final.p[1]-origin[1])<.15&&final.ground&&!final.wet&&final.mode==='explore');
    await shot(p,device+'-'+(on?'candidate':'rollback')+'-genuine-walk');
    console.log(device,on?'candidate':'rollback','genuine walk',JSON.stringify({origin,final}));
    if(on){
      // Set a fixed normal gameplay camera pose after the independent real walk;
      // not an orbit shot or synthetic mesh. Observe the adjacent unchanged curbs and straight airport access road.
      assert.ok(await p.evaluate(()=>{const ok=__walkTo(3,-380,{x:3,z:-400});__city.input.yp.pitch=-.30;return ok;}));
      await wait(p,()=>{const c=__city,p=c.P.pos,a=c.input.yp.yaw,t=c.input.yp.pitch;return c.P.onGround&&Math.abs(p.x-3)<1e-5&&Math.abs(p.z+380)<1e-5&&Math.abs(p.y-.24)<1e-5&&Math.abs(a)<1e-5&&Math.abs(t+.30)<1e-5&&Math.hypot(c.C.position.x-(p.x+Math.sin(a)*Math.cos(t)*6.5),c.C.position.y-Math.max(p.y+2.3-Math.sin(t)*6.5,p.y+.6,.6),c.C.position.z-(p.z+Math.cos(a)*Math.cos(t)*6.5))<.025;});
      const day=async d=>{await p.evaluate(d=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(d);e.dispatchEvent(new Event('input',{bubbles:true}));},d);await wait(p,d=>Math.abs(__city.U.day.value-d)<.001,d);};
      await day(.85);await compare(p,device,'day');
      await day(.04);await compare(p,device,'night');
      await day(.85);
      await p.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});await wait(p,()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85);
      await compare(p,device,'rain');
    }
    assert.deepEqual(errors,[]);
    assert.ok(posts.every(([method,origin,path])=>method==='POST'&&origin!==base&&path==='/'),'only isolated external read attempts blocked');
    console.log('PASS',device,on?'candidate':'rollback',JSON.stringify({errors,blockedPosts:posts.length}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
}

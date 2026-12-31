// Actual XRPL airport, native input and renderer; no mock world or live accounts.
import assert from 'node:assert/strict';
import {assertTowerSpatialScope,assertTowerRepeats} from './airport-tower-isolation.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8576').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.ATC_SHOTS||'';if(out)mkdirSync(out,{recursive:true});
const mobile=process.env.ATC_VIEW==='mobile',name=mobile?'mobile':'desktop',viewport=mobile?{width:390,height:844}:{width:1100,height:720};
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
const cases=[];
const only=process.env.ATC_CASE;
if(only==='candidate'){
 const old=JSON.parse(readFileSync(process.env.ATC_BASELINE,'utf8'));
 assert.equal(old.on,false);assert.equal(old.sig.tier,'low');assert.equal(old.sig.batches.reduce((a,b)=>a+b.tower,0),360);
 cases.push(old);
}
async function inspect(p){
 return p.evaluate(()=>{
  const c=window.__city,A=window.__airport,grp=A.api.grp;
  const batches=[];
  const hash=(h,v)=>{const f=new Float32Array([v]),u=new Uint32Array(f.buffer)[0];return Math.imul(h^u,16777619)>>>0;};
  // Work on the actual merged world triangles, not a reconstructed model.
  // The only excluded vertices are inside the existing tower envelope.
  for(const m of grp.children){
   if(!m.isMesh||m.geometry.index||!m.geometry.attributes.color||!m.geometry.attributes.normal)continue;
   const attrs=m.geometry.attributes,P=attrs.position;
   let tower=0,rest=0,h=2166136261,ht=2166136261,maskOn=0,maskOff=0,maskMismatch=0,bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
   for(let i=0;i<P.count;i+=3){
    const on=[i,i+1,i+2].every(j=>Math.hypot(P.getX(j)-140,P.getZ(j)+600)<=7.201&&P.getY(j)>=-1e-5&&P.getY(j)<=55.5001);
    if(on)tower++;else rest++;
    if(attrs.bcAtcGrade)for(let j=i;j<i+3;j++){const v=attrs.bcAtcGrade.getX(j);if(v===1)maskOn++;else if(v===0)maskOff++;if(v!==Number(on))maskMismatch++;}
    for(let j=i;j<i+3;j++)for(const k of ['position','normal','color'])for(let n=0;n<3;n++){
     const v=attrs[k].array[j*3+n];if(on)ht=hash(ht,v);else h=hash(h,v);
    }
    if(on)for(let j=i;j<i+3;j++){const x=P.getX(j),y=P.getY(j),z=P.getZ(j);bounds=[Math.min(bounds[0],x),Math.min(bounds[1],y),Math.min(bounds[2],z),Math.max(bounds[3],x),Math.max(bounds[4],y),Math.max(bounds[5],z)];}
   }
   if(tower)batches.push({transparent:m.material.transparent,tower,rest,h,ht,bounds,mask:attrs.bcAtcGrade?{on:maskOn,off:maskOff,mismatch:maskMismatch}:null,material:{type:m.material.type,roughness:m.material.roughness,metalness:m.material.metalness,opacity:m.material.opacity}});
  }
  batches.sort((a,b)=>a.transparent-b.transparent);
  const colliders=c.colliders.filter(x=>x.z<-480&&x.z>-810).map(o=>[o.x,o.z,o.r,o.h,!!o.nc]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
  const rig=grp.children.find(o=>o.isMesh&&o.position.x===140&&o.position.y===56&&o.position.z===-600);
  const samples=[[140,-540],[140,-585],[140,-595],[149,-600],[149,-609],[0,-531],[-42,-531],[42,-531],[0,-720],[205,-622]].map(([x,z])=>[x,z,window.__apDeck(x,z),c.groundAt(x,z,0),c.isCitySurfaceWet(x,z)]);
  return {batches,colliders,tower:colliders.filter(x=>x[0]===140&&x[1]===-600),gates:A.api.GATES,gateCount:A.gates,RW:A.api.RW,TW:A.api.TW,APRON:A.api.APRON,samples,beacon:rig&&{p:rig.position.toArray(),size:rig.geometry.parameters,material:rig.material.type},tier:c.TIER,mode:c.getMode()};
 });
}
const pose=p=>p.evaluate(()=>{const c=window.__city;return {p:c.P.pos.toArray(),c:c.C.position.toArray(),yaw:c.input.yp.yaw,pitch:c.input.yp.pitch,day:c.U.day.value,ground:c.P.onGround,mode:c.getMode(),near:c.P.near?.label||null};});
const snap=async(p,label)=>{if(out)await p.screenshot({path:out+'/'+name+'-'+label+'.png'});};
async function settled(p,pitch,day=.88){
 // Real Phoenix day/night normally overwrites #tod every minute. Use the
 // ordinary slider input path as well as the explicit ?tod test URL, so
 // slow native weather settling cannot silently switch to another phase.
 await p.evaluate(({pitch,day})=>{window.__city.input.yp.pitch=pitch;document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(day);e.dispatchEvent(new Event('input',{bubbles:true}));}, {pitch,day});
 await p.waitForFunction(d=>Math.abs(window.__city.U.day.value-d)<.001,day);
 // Actual third-person interpolation uses capped dt. A fixed wall-clock
 // sleep is insufficient on a slow software renderer. Require the precise
 // ordinary camera target before comparing two screenshots.
 await p.waitForFunction(()=>{
  const c=window.__city,p=c.P.pos,a=c.input.yp.yaw,t=c.input.yp.pitch;
  const x=p.x+Math.sin(a)*Math.cos(t)*6.5,z=p.z+Math.cos(a)*Math.cos(t)*6.5;
  const y=Math.max(p.y+2.3-Math.sin(t)*6.5,p.y+.6,.6);
  return Math.hypot(c.C.position.x-x,c.C.position.y-y,c.C.position.z-z)<.025&&c.P.onGround;
 },null,{timeout:60000});
 const state=await pose(p);assert.ok(Math.abs(state.day-day)<.001,'actual settled camera still in requested daylight phase');return state;
}
// Compare one frozen actual candidate scene using the same geometry,
// renderer and current uniforms. Temporarily zero the exact tower-only
// vertex mask in the existing two geometry buffers; immediately restore.
// This keeps material identity, render sorting and all other state exact.
async function isolatedGrade(p){
 return p.evaluate(async()=>{
  const THREE=await import('three'),{airportTowerDaylightMix}=await import('/js/airport-tower-art.mjs'),c=window.__city,meshes=window.__airport.api.grp.children.filter(m=>m.isMesh&&m.geometry.attributes.bcAtcGrade);
  if(meshes.length!==2)throw Error('missing actual tower grade batches');
  const gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,xys=[];
  c.C.updateMatrixWorld(true);
  for(const m of meshes){m.updateWorldMatrix(true,false);const p=m.geometry.attributes.position,k=m.geometry.attributes.bcAtcGrade;
   for(let i=0;i<p.count;i++)if(k.getX(i)===1){
    const v=new THREE.Vector3(p.getX(i),p.getY(i),p.getZ(i)).applyMatrix4(m.matrixWorld).project(c.C);xys.push([(v.x+1)*w/2,(v.y+1)*h/2]);
   }
  }
  const rect={x0:Math.max(0,Math.floor(Math.min(...xys.map(v=>v[0])))-16),x1:Math.min(w,Math.ceil(Math.max(...xys.map(v=>v[0])))+16),y0:Math.max(0,Math.floor(Math.min(...xys.map(v=>v[1])))-16),y1:Math.min(h,Math.ceil(Math.max(...xys.map(v=>v[1])))+16)};
  const attrs=meshes.map(m=>m.geometry.attributes.bcAtcGrade),saved=attrs.map(a=>a.array.slice());
  function mask(on){for(let i=0;i<attrs.length;i++){if(on)attrs[i].array.set(saved[i]);else attrs[i].array.fill(0);attrs[i].needsUpdate=true;}}
  function render(){const pixels=new Uint8Array(w*h*4);gl.finish();c.R.info.reset();c.comp.render();gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();
   const stats={draws:c.R.info.render.calls,triangles:c.R.info.render.triangles};return {pixels,stats};}
  function compare(a,b){
   let totalChanged=0,insideChanged=0,outsideChanged=0,outsideMax=0,outsideGt1=0,outsideGt2=0,outsideRect=[Infinity,Infinity,-Infinity,-Infinity];
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4,d=Math.max(Math.abs(a[k]-b[k]),Math.abs(a[k+1]-b[k+1]),Math.abs(a[k+2]-b[k+2]));
    if(d){totalChanged++;if(x>=rect.x0&&x<rect.x1&&y>=rect.y0&&y<rect.y1)insideChanged++;else {outsideChanged++;outsideMax=Math.max(outsideMax,d);if(d>1)outsideGt1++;if(d>2)outsideGt2++;outsideRect=[Math.min(outsideRect[0],x),Math.min(outsideRect[1],y),Math.max(outsideRect[2],x),Math.max(outsideRect[3],y)];}}
   }
   return {totalChanged,insideChanged,outsideChanged,outsideMax,outsideGt1,outsideGt2,outsideRect:outsideChanged?outsideRect:null};
  }
  let rawTarget=null;
  const previous=c.R.getRenderTarget();
  try{
   const graded=render();mask(false);const ungraded=render();mask(true);const again=render();mask(false);const ungradedAgain=render();mask(true);
   const repeats={compositeGraded:graded.pixels.every((v,i)=>v===again.pixels[i]),
     compositeUngraded:ungraded.pixels.every((v,i)=>v===ungradedAgain.pixels[i])};
   // Independent direct render with identical real scene/camera and no
   // post-composition. This isolates actual material from any screen-space
   // bloom/fog passes. Same production shaders, no replacement geometry.
   rawTarget=new THREE.WebGLRenderTarget(w,h,{format:THREE.RGBAFormat,type:THREE.UnsignedByteType,depthBuffer:true});
   function raw(){const pixels=new Uint8Array(w*h*4);c.R.setRenderTarget(rawTarget);c.R.render(c.S,c.C);c.R.readRenderTargetPixels(rawTarget,0,0,w,h,pixels);c.R.setRenderTarget(previous);return pixels;}
   const rawOn=raw();mask(false);const rawOff=raw();mask(true);const rawAgain=raw();mask(false);const rawOffAgain=raw();mask(true);
   repeats.rawGraded=rawOn.every((v,i)=>v===rawAgain[i]);
   repeats.rawUngraded=rawOff.every((v,i)=>v===rawOffAgain[i]);
   const day=c.U.day.value,storm=c.U.storm.value,wet=c.U.wet.value;
   return {width:w,height:h,rect,repeats,...compare(graded.pixels,ungraded.pixels),raw:compare(rawOn,rawOff),graded:graded.stats,ungraded:ungraded.stats,day,storm,wet,gain:airportTowerDaylightMix(day,storm)};
  }finally{mask(true);c.R.setRenderTarget(previous);rawTarget?.dispose();c.comp.render();}
 });
}
async function hold(p,ctx,dir,check,holdAfter=0){
 if(mobile){
  const b=await p.locator('#joy').boundingBox();assert.ok(b&&b.width>60&&b.height>60);
  const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(p),d={w:[0,-34],s:[0,34],a:[-34,0],d:[34,0]}[dir];
  assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  try{
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+d[0],y:y+d[1],id:1}]});
   await p.waitForFunction(check,null,{timeout:120000});if(holdAfter)await p.waitForTimeout(holdAfter);
  }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 }else{await p.keyboard.down(dir);try{await p.waitForFunction(check,null,{timeout:120000});if(holdAfter)await p.waitForTimeout(holdAfter);}finally{await p.keyboard.up(dir);}}
 await p.waitForTimeout(250);return pose(p);
}
try{
 for(const on of only==='candidate'?[true]:[false,true]){
  const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  const errors=[],bad=[],external=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base){external.push(u.origin);return r.abort();}return r.continue();});
  await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&/\/js\/airport(?:-tower-art)?\.(?:js|mjs)/.test(r.url()))bad.push([r.status(),r.url()]);});
  const q=new URLSearchParams({q:'low',mode:'explore',pos:'140,-540,0',noguide:'1',noenv:'1',noaegis:'1',synccompile:'1',live:'0',jetway:'0',citysrv:base,weather:'clear',tod:'.88'});
  if(!on)q.set('atctower','0');
  await p.goto(base+'/?'+q,{waitUntil:'domcontentloaded',timeout:120000});
  await p.waitForFunction(()=>window.__ready&&window.__airport?.ready&&window.__city.P.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
  const sig=await inspect(p);assert.equal(sig.tier,'low');assert.equal(sig.mode,'explore');assert.equal(sig.gateCount,6);assert.deepEqual(sig.tower,[[140,-600,4.4,51,false]]);assert.equal(sig.batches.length,2);
  assert.ok(sig.beacon);assert.deepEqual(sig.beacon.p,[140,56,-600]);assert.deepEqual(sig.beacon.size.width,1.4);
  const n=sig.batches.reduce((a,b)=>a+b.tower,0);assert.equal(n,on?1748:360);
  for(const batch of sig.batches){if(on)assert.deepEqual(batch.mask,{on:batch.tower*3,off:batch.rest*3,mismatch:0});else assert.equal(batch.mask,null);}
  const first=await settled(p,.43);assert.ok(Math.hypot(first.p[0]-140,first.p[2]+540)<.5&&first.ground);await snap(p,(on?'new':'old')+'-wide');
  const frames=await p.evaluate(()=>new Promise(resolve=>{
   const times=[];let last=performance.now();
   const f=()=>{const now=performance.now();times.push(now-last);last=now;if(times.length===9){const c=window.__city;resolve({ms:times.slice(2),render:{calls:c.R.info.render.calls,triangles:c.R.info.render.triangles,geometries:c.R.info.memory.geometries,textures:c.R.info.memory.textures}})}else requestAnimationFrame(f)};requestAnimationFrame(f);
  }));
  let daylight=null,night=null,rain=null;
  if(on){
   daylight=await isolatedGrade(p);console.log(name,'daylight actual frozen comparison',JSON.stringify(daylight));if(out)writeFileSync(out+'/'+name+'-daylight-isolation.json',JSON.stringify(daylight,null,2));assert.equal(daylight.day,.88);assert.equal(daylight.raw.outsideChanged,0);assert.ok(daylight.raw.insideChanged>100);assert.ok(daylight.insideChanged>100,'actual tower daylight changes visible pixels');
   assert.equal(daylight.totalChanged,daylight.insideChanged+daylight.outsideChanged);
   // Strict raw material isolation and both exact same-mask RGBA repeats;
   // compositor-only one-LSB rounding is bounded by magnitude, not a
   // machine/viewport-dependent arbitrary number of affected pixels.
   assertTowerRepeats(daylight);assertTowerSpatialScope(daylight);
   assert.equal(daylight.graded.draws,daylight.ungraded.draws);assert.equal(daylight.graded.triangles,daylight.ungraded.triangles);
   if(!mobile){
    await settled(p,.43,.04);await snap(p,'new-night');night=await isolatedGrade(p);console.log(name,'night actual frozen comparison',JSON.stringify(night));if(out)writeFileSync(out+'/'+name+'-night-isolation.json',JSON.stringify(night,null,2));assert.equal(night.day,.04);assert.equal(night.raw.totalChanged,0);
    assertTowerRepeats(night);assert.equal(night.totalChanged,0,'same actual nighttime frame with and without tower daylight shader');
    await settled(p,.43,.88);
    await p.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});
    await p.waitForFunction(()=>window.__city.U.storm.value>=.30&&window.__city.U.wet.value>=.85&&Math.abs(window.__city.U.day.value-.88)<.001,null,{timeout:120000});
    await snap(p,'new-rain');rain=await isolatedGrade(p);console.log(name,'rain actual frozen comparison',JSON.stringify(rain));if(out)writeFileSync(out+'/'+name+'-rain-isolation.json',JSON.stringify(rain,null,2));assert.equal(rain.day,.88);assert.equal(rain.raw.outsideChanged,0);assert.ok(rain.raw.insideChanged>100);assert.ok(rain.storm>=.30&&rain.wet>=.85&&rain.gain<daylight.gain&&rain.gain>0);
    assertTowerRepeats(rain);assertTowerSpatialScope(rain);
    await p.evaluate(()=>{const e=document.getElementById('weather');e.value='clear';e.dispatchEvent(new Event('change'));});
    await p.waitForFunction(()=>window.__city.U.storm.value<.025&&window.__city.U.wet.value<.08,null,{timeout:120000});
    await settled(p,.43,.88);
   }
  }
  // Same genuine ground approach in both rollback and default modes.
  const approach=await hold(p,ctx,'w',()=>window.__city.P.pos.z<=-580);
  assert.ok(Math.abs(approach.p[0]-140)<.7&&approach.p[2]<-579&&approach.ground);
  const close=await settled(p,.10);await snap(p,(on?'new':'old')+'-close');
  const blocked=await hold(p,ctx,'w',()=>Math.hypot(window.__city.P.pos.x-140,window.__city.P.pos.z+600)<5.20,1200);
  const r=Math.hypot(blocked.p[0]-140,blocked.p[2]+600);assert.ok(Math.abs(r-4.78)<.05&&blocked.p[2]>-600&&blocked.ground,'native mast collision stays solid');
  await snap(p,(on?'new':'old')+'-mast-collider');
  // Walk around, not through, the existing footprint. No new obstacle or
  // fake boarding: actual apron and terminal-side path remain accessible.
  const side=await hold(p,ctx,'d',()=>window.__city.P.pos.x>=149);
  assert.ok(side.p[0]>=148.7&&side.ground);
  const rear=await hold(p,ctx,'w',()=>window.__city.P.pos.z<=-609);
  assert.ok(rear.p[2]<-608.6&&rear.p[0]>=148.7&&rear.ground);
  const back=await hold(p,ctx,'s',()=>window.__city.P.pos.z>=-580);
  assert.ok(back.p[2]>-580.5&&back.ground);
  await snap(p,(on?'new':'old')+'-open-apron');
  assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
  cases.push({on,sig,first,approach,close,blocked,side,rear,back,frames,daylight,night,rain,errors,bad,external:[...new Set(external)]});
  if(out)writeFileSync(out+'/'+name+'-'+(on?'new':'old')+'.json',JSON.stringify(cases.at(-1),null,2));
  await ctx.close();console.log(name,on?'candidate':'rollback','actual native approach/collision/side/return',JSON.stringify({n,first,blocked,side,rear,back,frames}));
 }
 const [a,b]=cases;
 assert.deepEqual(a.sig.colliders,b.sig.colliders);assert.deepEqual(a.sig.gates,b.sig.gates);assert.deepEqual(a.sig.samples,b.sig.samples);assert.deepEqual(a.sig.beacon,b.sig.beacon);
 for(const key of ['RW','TW','APRON','gateCount','tower','tier','mode'])assert.deepEqual(a.sig[key],b.sig[key]);
 const invariant=x=>x.batches.map(({transparent,rest,h,material})=>({transparent,rest,h,material}));
 assert.deepEqual(invariant(a.sig),invariant(b.sig));
 assert.ok(Math.hypot(...a.first.p.map((x,i)=>x-b.first.p[i]))<.05);
 assert.ok(Math.hypot(...a.first.c.map((x,i)=>x-b.first.c[i]))<.06&&a.first.day===b.first.day&&a.first.pitch===b.first.pitch);
 if(out)writeFileSync(out+'/'+name+'.json',JSON.stringify(cases,null,2));
 console.log('PASS actual',name,'ATC paired exterior, strict merged non-tower geometry, world collision and real apron navigation');
}finally{await browser.close();}

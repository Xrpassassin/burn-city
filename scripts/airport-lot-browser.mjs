// Native frozen A/B of the existing car park. No live requests or writes.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {airportLotPaint} from '../client/js/airport-forecourt.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8608').origin;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.AIRPORT_LOT_SHOTS||'lot-output';mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const n=airportLotPaint().quads.length*6;
// Exact V1 palette reconstructed from the sealed paint-only geometry, and
// applied to the same actual renderer suffix. Never alter original runway
// paint, scene lighting, exposure, shader, bloom, camera or material.
async function paletteAtGround(p,device,weather){
 const r=await p.evaluate(async()=>{
  const T=await import('three'),c=__city,m=__airport.api.grp.getObjectByName('airport-pavement-markings'),g=m.geometry,start=m.userData.lotPaintStart,full=g.attributes.position.count,col=g.attributes.color,original=col.array.slice(),old=original.slice(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const lookup=[[[.29,.29,.27],[.65,.66,.62]],[[.31,.22,.06],[.68,.52,.17]],[[.34,.34,.30],[.73,.73,.69]]];
  for(let i=start*3;i<old.length;i+=3){const item=lookup.find(([v])=>v.every((x,j)=>Math.abs(x-original[i+j])<1e-6));if(!item)throw Error('unexpected lot color');old.set(item[1],i);}
  if(!old.subarray(0,start*3).every((v,i)=>v===original[i]))throw Error('runway prefix changed');
  const select=mode=>{g.setDrawRange(0,mode==='blank'?start:full);col.array.set(mode==='v1'?old:original);col.needsUpdate=true;};
  const hash=b=>{let h=2166136261;for(const x of b)h=Math.imul(h^x,16777619);return h>>>0;};
  const prev=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(w,h,{depthBuffer:true});
  const raw=mode=>{select(mode);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const b=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,b);c.R.setRenderTarget(prev);return b;};
  const render=(mode,save)=>{select(mode);gl.finish();c.R.info.reset();c.comp.render();gl.finish();const b=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,b);return {pixels:b,hash:hash(b),png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures};};
  const pose=()=>JSON.stringify([c.P.pos.toArray(),c.C.position.toArray(),c.C.quaternion.toArray(),c.input.yp.yaw,c.input.yp.pitch,g.attributes.position.count,m.material.uuid,c.U.day.value,c.U.storm.value,c.U.wet.value]);
  const originalPose=pose();
  try{
   // Warm both exact versions; no frame advances within evaluate.
   render('blank',false);render('v1',false);render('v2',false);
   const blank=render('blank',true),v1=render('v1',true),v2=render('v2',true),v1Again=render('v1',false),v2Again=render('v2',false);
   const rawBlank=raw('blank'),raw1=raw('v1'),raw2=raw('v2'),raw1Again=raw('v1'),raw2Again=raw('v2');
   let core=0,core1=0,core2=0,halo1=0,halo2=0,haloPixels1=0,haloPixels2=0,rawOutside=0;
   const diff=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
   for(let i=0;i<rawBlank.length;i+=4){
    const d1=diff(rawBlank,raw1,i),d2=diff(rawBlank,raw2,i),a=diff(blank.pixels,v1.pixels,i),b=diff(blank.pixels,v2.pixels,i);
    if(d1||d2){core++;core1+=a;core2+=b;if(!d1&&d2)rawOutside++;}
    else {if(a>2){halo1+=a-2;haloPixels1++;}if(b>2){halo2+=b-2;haloPixels2++;}}
   }
   for(const f of [blank,v1,v2])delete f.pixels;
   if(pose()!==originalPose)throw Error('ground pose or state changed in frozen pair');
   return {blank,v1,v2,v1Again:v1Again.hash,v2Again:v2Again.hash,rawStable:hash(raw1)===hash(raw1Again)&&hash(raw2)===hash(raw2Again),rawOutside,core,coreMean1:core1/core,coreMean2:core2/core,halo1,halo2,haloPixels1,haloPixels2,w,h,day:c.U.day.value,storm:c.U.storm.value,wet:c.U.wet.value};
  }finally{select('v2');c.R.setRenderTarget(prev);rt.dispose();c.comp.render();}
 });
 for(const k of ['blank','v1','v2']){writeFileSync(out+'/'+device+'-ground-'+weather+'-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 writeFileSync(out+'/'+device+'-ground-'+weather+'.json',JSON.stringify(r,null,2));console.log(device,weather,'frozen actual palette at normal ground camera',JSON.stringify(r));
 assert.equal(r.v1.hash,r.v1Again);assert.equal(r.v2.hash,r.v2Again);assert.notEqual(r.v1.hash,r.v2.hash);
 assert.ok(r.rawStable&&r.core>100);assert.equal(r.rawOutside,0);
 for(const k of ['draws','tris','geo','tex'])assert.equal(r.v1[k],r.v2[k],k);
 assert.ok(r.coreMean2>=8,'weathered marks visibly contrast with actual asphalt');
 assert.ok(r.coreMean2<r.coreMean1,'V2 tones down V1');
 assert.ok(r.halo2<=Math.max(100,r.halo1*.3),'paint-derived halo strongly reduced (or already absent)');
 return r;
}
for(const [device,w,h,touch] of [['desktop',1024,680,false],['phone',390,844,true]].filter(v=>!process.env.AIRPORT_LOT_DEVICE||v[0]===process.env.AIRPORT_LOT_DEVICE)){
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
 try{
 let prior=process.env.AIRPORT_LOT_CANDIDATE?JSON.parse(readFileSync(out+'/'+device+'-old-signature.json')):null;
 for(const on of process.env.AIRPORT_LOT_CANDIDATE?[true]:[false,true]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],writes=[];
 try{
 await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push([req.method(),u.pathname]);return r.abort();}if(snaps.has(u.pathname))return r.fulfill({contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let s=93451;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};});
 p.on('pageerror',e=>errors.push(e.message));
 const flags=new URLSearchParams({q:'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',weather:'clear',tod:'.85'});if(!on)flags.set('airportlot','0');
 await p.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:120000});
 const wait=(f,arg=null,t=120000)=>p.waitForFunction(f,arg,{timeout:t,polling:100});
 await wait(()=>window.__ready&&window.__airport?.ready&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,180000);
 const signature=await p.evaluate(()=>{
 const c=__city,A=__airport.api,g=A.grp,m=g.getObjectByName('airport-pavement-markings'),lot=g.getObjectByName('airport-car-park'),hash=a=>{let h=2166136261;for(const v of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^v,16777619);return h>>>0;};
 const start=m.userData.lotPaintStart,geo=m.geometry;
 const signature={colliders:c.colliders.filter(o=>o.z<-430&&o.z>-820).map(o=>[o.x,o.z,o.r,o.h,!!o.nc]),gates:A.GATES,RW:A.RW,TW:A.TW,APRON:A.APRON,lot:hash(lot.geometry.attributes.position.array),prefix:Object.fromEntries(Object.entries(geo.attributes).map(([k,a])=>[k,hash(a.array.subarray(0,start*3))])),neighbors:g.children.filter(o=>o!==m&&o.geometry).map(o=>[o.name,o.geometry.attributes.position?.count,hash(o.geometry.attributes.position.array)]),samples:[[-205,-498],[-193,-498],[-170,-480],[-110,-480],[140,-540],[0,-531]].map(([x,z])=>[x,z,c.groundAt(x,z,0),c.isCitySurfaceWet(x,z),__apDeck(x,z)])};
 return {signature,start,count:geo.attributes.position.count};
 });
 assert.equal(signature.count-signature.start,on?n:0);
 if(!on)prior=signature;else assert.deepEqual(signature.signature,prior.signature);
 writeFileSync(out+'/'+device+'-'+(on?'new':'old')+'-signature.json',JSON.stringify(signature));
 const day=async d=>{await p.evaluate(d=>{document.getElementById('todCycle').checked=false;const e=document.getElementById('tod');e.value=String(d);e.dispatchEvent(new Event('input',{bubbles:true}));},d);await wait(d=>Math.abs(__city.U.day.value-d)<.001,d);};
 const camera=touch?[-170,172,-385]:[-170,105,-410];
 await p.evaluate(camera=>{const c=__city;c.orbit.maxDistance=500;c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.set(-170,0,-480);c.C.position.fromArray(camera);c.orbit.update();c.C.updateMatrixWorld(true);},camera);
 if(on)for(const weather of ['day','night','rain']){
 await day(weather==='night'?.04:.85);
 if(weather==='rain'){await p.evaluate(()=>{const e=document.getElementById('weather');e.value='rain';e.dispatchEvent(new Event('change'));});await wait(()=>__city.U.storm.value>=.30&&__city.U.wet.value>=.85);}
 const r=await p.evaluate(async()=>{
 const T=await import('three'),c=__city,m=__airport.api.grp.getObjectByName('airport-pavement-markings'),g=m.geometry,start=m.userData.lotPaintStart,full=g.attributes.position.count,gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
 m.updateWorldMatrix(true,false);c.C.updateMatrixWorld(true);const pts=[];
 for(const x of [-230,-110])for(const z of [-510,-450]){const v=new T.Vector3(x,.02,z).applyMatrix4(m.matrixWorld).project(c.C);pts.push([(v.x+1)*w/2,(v.y+1)*h/2]);}
 const roi={x0:Math.max(0,Math.floor(Math.min(...pts.map(p=>p[0])))-4),x1:Math.min(w,Math.ceil(Math.max(...pts.map(p=>p[0])))+4),y0:Math.max(0,Math.floor(Math.min(...pts.map(p=>p[1])))-4),y1:Math.min(h,Math.ceil(Math.max(...pts.map(p=>p[1])))+4)};
 const select=on=>g.setDrawRange(0,on?full:start),hash=b=>{let h=2166136261;for(const x of b)h=Math.imul(h^x,16777619);return h>>>0;};
 const prev=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(w,h,{depthBuffer:true});
 const cmp=(a,b)=>{let changed=0,outside=0,outsideMax=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));if(d){changed++;if(x<roi.x0||x>=roi.x1||y<roi.y0||y>=roi.y1){outside++;outsideMax=Math.max(outsideMax,d);}}}return{changed,outside,outsideMax};};
 function render(on,save=false){select(on);gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return{hash:hash(pixels),ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};}
 function raw(on){select(on);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const b=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,b);c.R.setRenderTarget(prev);return b;}
 try{render(false);render(true);const before=render(false,true),after=render(true,true),oldAgain=render(false),newAgain=render(true),final=cmp(before.pixels,after.pixels),perf=[];delete before.pixels;delete after.pixels;for(const on of [false,true,true,false,false,true])perf.push({on,...render(on)});const a=raw(false),b=raw(true),again=raw(false);return{raw:cmp(a,b),rawRepeat:hash(a)===hash(again),before,after,oldAgain,newAgain,final,perf,roi,w,h,day:c.U.day.value,storm:c.U.storm.value,wet:c.U.wet.value};}finally{select(true);c.R.setRenderTarget(prev);rt.dispose();c.comp.render();}
 });
 for(const k of ['before','after']){writeFileSync(out+'/'+device+'-'+weather+'-'+k+'.png',Buffer.from(r[k].png,'base64'));delete r[k].png;}
 writeFileSync(out+'/'+device+'-'+weather+'.json',JSON.stringify(r,null,2));console.log(device,weather,'frozen',JSON.stringify(r));
 assert.ok(r.rawRepeat&&r.raw.changed>100);assert.equal(r.raw.outside,0);assert.ok(r.final.outsideMax<=1);
 assert.equal(r.before.hash,r.oldAgain.hash);assert.equal(r.after.hash,r.newAgain.hash);assert.notEqual(r.before.hash,r.after.hash);
 for(const k of ['draws','geo','tex'])assert.equal(r.before[k],r.after[k],k);
 assert.equal(r.after.tris-r.before.tris,2*n/3);assert.ok((r.roi.x1-r.roi.x0)*(r.roi.y1-r.roi.y0)<r.w*r.h*.95);
 const med=a=>a.sort((a,b)=>a-b)[1];assert.ok(med(r.perf.filter(p=>p.on).map(p=>p.ms))<=1.25*med(r.perf.filter(p=>!p.on).map(p=>p.ms))+20);
 }
 assert.ok(await p.evaluate(()=>__walkTo(-205,-498,{x:-193,z:-498})));await wait(()=>__city.P.onGround&&__burnMode()==='explore');
 const origin=await p.evaluate(()=>__city.P.pos.toArray());
 const reached=()=>__city.P.pos.x>=-193.6&&Math.abs(__city.P.pos.z+498)<.5&&__city.P.onGround;
 if(touch){const b=await p.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(p);assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});await wait(reached);}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await wait(reached);}finally{await p.keyboard.up('KeyW');}}
 const final=await p.evaluate(()=>__city.P.pos.toArray());assert.ok(Math.abs(final[1]-origin[1])<.15);
 if(on){
  await p.screenshot({path:out+'/'+device+'-actual-walk-end.png'});
  // The genuine keyboard/touch crossing above remains independently
  // verified. Frame-capped movement can end at slightly different x
  // coordinates, and the prior east-facing aisle camera puts thin bay
  // markings at the extreme edges of a wet, downscaled portrait viewport.
  // Use one exact surveyed normal-ground observation point just at the
  // route's arrival, facing across the adjacent row rather than along it.
  // This uses the existing normal third-person camera, not an orbit camera
  // or a fake render. A modest downward look keeps the real painted bay
  // surface inside the viewport even when rain lowers render resolution.
  assert.ok(await p.evaluate(()=>{const ok=__walkTo(-193.5,-498,{x:-193.5,z:-504});__city.input.yp.pitch=-.30;return ok;}));
  await wait(()=>{const c=__city,p=c.P.pos,a=c.input.yp.yaw,t=c.input.yp.pitch;return Math.abs(p.x+193.5)<1e-5&&Math.abs(p.z+498)<1e-5&&Math.abs(p.y-.21)<1e-5&&Math.abs(a)<1e-5&&Math.abs(t+.30)<1e-5&&Math.hypot(c.C.position.x-(p.x+Math.sin(a)*Math.cos(t)*6.5),c.C.position.y-Math.max(p.y+2.3-Math.sin(t)*6.5,p.y+.6,.6),c.C.position.z-(p.z+Math.cos(a)*Math.cos(t)*6.5))<.025&&c.P.onGround;},null,120000);
  const groundObservation=await p.evaluate(()=>({player:__city.P.pos.toArray(),camera:__city.C.position.toArray(),yaw:__city.input.yp.yaw,pitch:__city.input.yp.pitch,mode:__burnMode()}));
  assert.deepEqual(groundObservation.player,[-193.5,.21,-498]);assert.equal(groundObservation.yaw,0);assert.equal(groundObservation.pitch,-.30);assert.equal(groundObservation.mode,'explore');
  writeFileSync(out+'/'+device+'-ground-observation.json',JSON.stringify(groundObservation,null,2));
  await paletteAtGround(p,device,'rain');
  await p.evaluate(()=>{const e=document.getElementById('weather');e.value='clear';e.dispatchEvent(new Event('change'));});
  await wait(()=>__city.U.storm.value<.025&&__city.U.wet.value<.08);
  await day(.04);await paletteAtGround(p,device,'night');
  await day(.85);await paletteAtGround(p,device,'day');
 }

 await p.screenshot({path:out+'/'+device+'-'+(on?'new':'old')+'-walk.png'});assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log('PASS',device,on?'candidate':'rollback',JSON.stringify({origin,final,errors,writes}));
 }finally{await ctx.close();}
 }
 }finally{await browser.close();}
}

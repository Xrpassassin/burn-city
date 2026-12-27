// Real desktop/phone scene matched baseline and preview; no wallet or network
// actions. Parking and access geometry, continuous native route, draw parity.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin,shots=process.env.BEACH_ASPHALT_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({...(process.env.BEACH_CHROMIUM?{executablePath:process.env.BEACH_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']].filter(v=>!process.env.BEACH_ASPHALT_DEVICE||process.env.BEACH_ASPHALT_DEVICE===v[0]);
async function move(page,ctx,mobile,forward,test,arg){
 if(!mobile){const key=forward?'KeyW':'KeyS';await page.keyboard.down(key);try{await page.waitForFunction(test,arg,{timeout:90000});}finally{await page.keyboard.up(key);}return;}
 const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);
 assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
 try{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(forward?-34:34),id:1}]});await page.waitForFunction(test,arg,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
}
async function visual(page,mobile,day,enabled,save){
 await page.evaluate(d=>document.getElementById('tod').value=d,day);
 await page.waitForFunction(d=>window.__city.U.day.value===d,day,{timeout:30000});
 return page.evaluate(({mobile,enabled,save})=>{
  const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),lot=park.getObjectByName('beach-parking-asphalt'),access=c.S.getObjectByName('beach-access-asphalt'),gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,images=[];
  const focus=park.localToWorld(c.P.pos.clone().set(5,.1,5));
  const eye=park.localToWorld(c.P.pos.clone().set(8,mobile?5.5:4.8,-.8));
  c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
  const xy=(x,z)=>{const v=park.localToWorld(c.P.pos.clone().set(x,.145,z)).project(c.C);return [(v.x*.5+.5)*W,(v.y*.5+.5)*H];};
  // Sample an unpainted strip of the actual lot (not sidewalk or parking stall).
  const corners=[xy(4,2.7),xy(7,2.7),xy(4,3.8),xy(7,3.8)];
  const low=[Math.max(0,Math.floor(Math.min(...corners.map(v=>v[0])))),Math.max(0,Math.floor(Math.min(...corners.map(v=>v[1]))))];
  const high=[Math.min(W-1,Math.ceil(Math.max(...corners.map(v=>v[0])))),Math.min(H-1,Math.ceil(Math.max(...corners.map(v=>v[1]))))];
  const read=label=>{gl.finish();c.R.info.reset();c.comp.render();const pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();if(save)images.push([label,c.R.domElement.toDataURL('image/png').split(',')[1]]);return {pixels,draws:c.R.info.render.calls,tris:c.R.info.render.triangles};};
  const stats=(a,b)=>{let n=0,sum=0,changed=0;const tones=new Set();for(let y=low[1];y<=high[1];y++)for(let x=low[0];x<=high[0];x++){const i=(y*W+x)*4;tones.add(a[i]);if(b){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);sum+=d/3;changed+=d>3;}n++;}return {n,tones:tones.size,mean:sum/n,fraction:changed/n};};
  const now=read('visible'),camera=c.C.position.toArray(),target=c.orbit.target.toArray();
  if(!enabled)return {camera,target,now:{draws:now.draws,tris:now.tris,roi:stats(now.pixels)},images};
  const map=lot.material.map,amap=access.material.map;
  try{lot.material.map=null;access.material.map=null;lot.material.needsUpdate=access.material.needsUpdate=true;
   const old=read('legacy-same-frame');return {camera,target,now:{draws:now.draws,tris:now.tris,roi:stats(now.pixels,old.pixels)},old:{draws:old.draws,tris:old.tris,roi:stats(old.pixels)},images};
  }finally{lot.material.map=map;access.material.map=amap;lot.material.needsUpdate=access.material.needsUpdate=true;c.comp.render();}
 },{mobile,enabled,save});
}
async function state(page){
 return page.evaluate(async()=>{
  const c=window.__city,e=window.__estate,park=c.S.getObjectByName('city-beach-parking'),lot=park.getObjectByName('beach-parking-asphalt'),access=c.S.getObjectByName('beach-access-asphalt'),map=lot.material.map;
  const geo=m=>[m.name,m.geometry.index?.count,m.geometry.attributes.position.count,[...m.geometry.attributes.position.array],[...m.geometry.index?.array||[]]];
  const sig={park:park.position.toArray(),yaw:park.rotation.y,route:e.beach.route.map(p=>[p.x,p.z]),junction:e.beach.junction,walkEnd:e.beach.walkEnd,meshes:park.children.filter(m=>m.isMesh).map(geo),access:geo(access),colliders:c.colliders.filter(o=>o.r>0&&e.beach.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r,o.h]),dry:[]};
  for(const x of [-2,-1,0,1,2])for(let z=2;z<=e.beach.walkEnd;z+=.5){const p=park.localToWorld(c.P.pos.clone().set(x,0,z));sig.dry.push(!e.inLake(p.x,p.z)&&!e.inCityIsland(p.x,p.z)&&e.beach.contains(p.x,p.z));}
  let uvError=0;
  if(map)for(const m of [lot,access]){const p=m.geometry.attributes.position,uv=m.geometry.attributes.uv;for(let i=0;i<p.count;i++){const a=c.P.pos.clone().set(p.getX(i),p.getY(i),p.getZ(i));if(m===access)park.worldToLocal(a);uvError=Math.max(uvError,Math.abs(a.x/3.2-uv.getX(i)),Math.abs(a.z/3.2-uv.getY(i)));}}
  return {sig,map:map?{name:map.name,w:map.image.width,h:map.image.height,mips:map.generateMipmaps,aniso:map.anisotropy,shared:map===access.material.map,uvError}:null};
 });
}
try{for(const [name,w,h,mobile,q] of devices){
 let prior;const views=new Map();
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   let requests=0;
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.endsWith('/assets/traffic/street-fleet.bin'))requests++;if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.72&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet=1&emberparking=1&emberpavers=1&emberwayfinding=1&emberasphalt='+(enabled?1:0),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(enabled=>{const c=window.__city,park=c?.S.getObjectByName('city-beach-parking');return window.__ready&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityScene==='xrpl'&&window.__traffic?.ready&&c.S.getObjectByName('street-fleet-0')&&!!park?.getObjectByName('beach-fleet-preview')&&window.__estate.beach.parkingPreview&&Boolean(park.getObjectByName('beach-parking-asphalt')?.material.map)===enabled&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden';},enabled,{timeout:180000});
   const s=await state(page);assert.equal(requests,1);assert.ok(s.sig.dry.every(Boolean));assert.equal(s.sig.colliders.length,0);
   if(enabled){assert.deepEqual(s.sig,prior.sig,'exact parking/access triangles, fleet, route and native dry footprint unchanged');assert.equal(s.map.name,'beach-asphalt-aggregate-128');assert.equal(s.map.w,128);assert.equal(s.map.h,128);assert.ok(s.map.mips&&s.map.shared&&s.map.uvError<1e-4&&s.map.aniso===1);}else{assert.equal(s.map,null);prior=s;}
   console.log(name,enabled,'map and parity',JSON.stringify({map:s.map,walkEnd:s.sig.walkEnd,route:s.sig.route.length,meshes:s.sig.meshes.map(m=>m.slice(0,3)),dry:s.sig.dry.length}));
   for(const day of [.72,0]){
    const proof=await visual(page,mobile,day,enabled,!!shots);
    for(const [label,data] of proof.images)writeFileSync(shots+'/'+name+'-'+day+'-'+(enabled?'after':'before')+'-'+label+'.png',Buffer.from(data,'base64'));
    delete proof.images;console.log(name,enabled,day,'real asphalt visual',JSON.stringify(proof));
    if(enabled){const old=views.get(day);assert.deepEqual(proof.camera,old.camera);assert.deepEqual(proof.target,old.target);assert.equal(proof.now.draws,proof.old.draws);assert.equal(proof.now.tris,proof.old.tris);assert.ok(proof.now.roi.n>200&&proof.now.roi.mean>.25&&proof.now.roi.fraction>.1,'actual surface visibly textured');if(day>.5)assert.ok(proof.now.roi.tones>proof.old.roi.tones,'asphalt grain is visible at walking height');}else views.set(day,proof);
   }
   await page.evaluate(()=>document.getElementById('tod').value=.72);await page.waitForFunction(()=>window.__city.U.day.value===.72);
   await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.localToWorld(c.P.pos.clone().set(0,0,2)),face=park.localToWorld(c.P.pos.clone().set(0,0,18));if(!window.__walkTo(p.x,p.z,face))throw Error('native park entry');});
   await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
   const reach=z=>{const c=window.__city,p=c.S.getObjectByName('city-beach-parking').worldToLocal(c.P.pos.clone());return p.z>=Math.min(z,window.__estate.beach.walkEnd-1)&&Math.abs(p.x)<1&&c.P.onGround};
   await move(page,ctx,mobile,true,reach,30);
   if(shots)await page.screenshot({path:shots+'/'+name+'-'+(enabled?'after':'before')+'-native-waterfront.png'});
   const returned=()=>{const c=window.__city,p=c.S.getObjectByName('city-beach-parking').worldToLocal(c.P.pos.clone());return p.z<4&&Math.abs(p.x)<1&&c.P.onGround;};
   await move(page,ctx,mobile,false,returned,null);
   if(shots)await page.screenshot({path:shots+'/'+name+'-'+(enabled?'after':'before')+'-native-return.png'});
   console.log(name,enabled,'native parking to waterfront and return passed');assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}}finally{await browser.close();}

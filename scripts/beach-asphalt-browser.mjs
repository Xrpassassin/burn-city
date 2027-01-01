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
// Observe actual physics frames without changing the simulation, position or input.
// One continuous native hold still covers the complete route; the checkpoints
// distinguish a slow renderer (dt is capped at .05) from a physically stuck player.
async function move(page,ctx,mobile,forward,checkpoints){
 const start=await page.evaluate(({forward,checkpoints})=>{
  const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
  const read=()=>{const p=park.worldToLocal(c.P.pos.clone()),input=c.input;
   const expected=park.localToWorld(c.P.pos.clone().set(0,0,18)).sub(park.position).normalize();
   const heading=expected.x*-Math.sin(input.yp.yaw)+expected.z*-Math.cos(input.yp.yaw);
   return {x:p.x,z:p.z,ground:c.P.onGround,heading,mode:c.getMode(),locked:!!window.__exploreLock?.(),
    wet:c.isCitySurfaceWet(c.P.pos.x,c.P.pos.z),key:!!input.keys[forward?'KeyW':'KeyS'],joy:input.joy.y,
    focus:document.activeElement?.id||document.activeElement?.tagName,draws:c.R.info.render.calls,
    nearby:c.colliders.filter(o=>o.r>0&&Math.hypot(o.x-c.P.pos.x,o.z-c.P.pos.z)<o.r+1).length};};
  const origin=read(),stats={origin,last:origin,frames:0,simSeconds:0,firstAt:null,lastAt:null,maxX:0,progress:0,stalled:0,maxStalled:0,lost:0,bad:0};
  const hooks=window.__preRender||(window.__preRender=[]);
  const reached={};
  const sample=dt=>{if(reached[checkpoints.at(-1)])return;const now=read(),held=now.key||(forward?now.joy<-.1:now.joy>.1);stats.last=now;
   if(!held){if(stats.frames)stats.lost++;return;}
   const time=performance.now();stats.firstAt??=time;stats.lastAt=time;stats.frames++;stats.simSeconds+=dt;stats.maxX=Math.max(stats.maxX,Math.abs(now.x));
   if(!now.ground||now.wet||now.locked||now.mode!=='explore'||now.heading<.999||Math.abs(now.x)>=1)stats.bad++;
   const advance=(now.z-origin.z)*(forward?1:-1);
   if(advance>stats.progress+.01){stats.progress=advance;stats.stalled=0;}else stats.stalled+=dt;
   stats.maxStalled=Math.max(stats.maxStalled,stats.stalled);
   for(const z of checkpoints)if(!reached[z]&&(forward?now.z>=Math.min(z,window.__estate.beach.walkEnd-1):now.z<z)&&Math.abs(now.x)<1&&now.ground)reached[z]=JSON.parse(JSON.stringify(stats));
  };
  hooks.push(sample);window.__beachWalkProof={stats,reached,remove:()=>hooks.splice(hooks.indexOf(sample),1)};return origin;
 },{forward,checkpoints});
 assert.ok(start.ground&&start.mode==='explore'&&!start.locked&&!start.wet&&!start.key&&Math.abs(start.joy)<.1&&start.focus!=='chatIn'&&start.heading>.999&&Math.abs(start.x)<1,'native route precondition '+JSON.stringify(start));
 let release=async()=>{},cdp;
 try{
  if(!mobile){const key=forward?'KeyW':'KeyS';release=()=>page.keyboard.up(key);await page.keyboard.down(key);}
  else{const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;cdp=await ctx.newCDPSession(page);
   assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
   release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(forward?-34:34),id:1}]});
  }
  for(const z of checkpoints){
   const result=await page.waitForFunction(z=>{const {stats,reached}=window.__beachWalkProof;
     if(reached[z])return {ok:!reached[z].bad&&!reached[z].lost&&reached[z].maxStalled<=.8,stats:reached[z]};
     if(stats.bad||stats.lost||stats.stalled>.8)return {ok:false,stats};
   },z,{timeout:90000});
   const proof=await result.jsonValue();console.log('native continuous checkpoint',forward?'out':'back',z,JSON.stringify(proof.stats));assert.ok(proof.ok,'actual native walk invalid or blocked');
  }
 }catch(error){console.error('native route diagnosis',JSON.stringify(await page.evaluate(()=>window.__beachWalkProof?.stats).catch(()=>null)));throw error;}
 finally{await release();if(cdp)await cdp.detach();await page.evaluate(()=>{window.__beachWalkProof?.remove();delete window.__beachWalkProof;});}
}
async function weather(page,day,rain){
 await page.evaluate(({day,rain})=>{document.getElementById('todCycle').checked=false;const t=document.getElementById('tod');t.value=day;t.dispatchEvent(new Event('input',{bubbles:true}));const w=document.getElementById('weather');w.value=rain?'rain':'clear';w.dispatchEvent(new Event('change'));},{day,rain});
 await page.waitForFunction(({day,rain})=>Math.abs(__city.U.day.value-day)<.001&&(!rain||(__city.U.storm.value>=.3&&__city.U.wet.value>=.85)),{day,rain},{timeout:90000});
}
async function visual(page,mobile,save,join=false){
 return page.evaluate(async({mobile,save,join})=>{
  const T=await import('three'),c=__city,park=c.S.getObjectByName('city-beach-parking'),lot=park.getObjectByName('beach-parking-asphalt'),access=c.S.getObjectByName('beach-access-asphalt'),mark=c.S.getObjectByName('beach-access-markings'),preview=__estate.beach.parkingPreview;
  const gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,images=[];
  const r=__estate.beach.route,focus=join?new T.Vector3(r[4].x,.12,r[4].z):park.localToWorld(c.P.pos.clone().set(0,.12,-1)),eye=join?new T.Vector3(r[0].x-6,mobile?10:8,r[0].z-9):park.localToWorld(c.P.pos.clone().set(12,mobile?14:12,-14));
  c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
  const paint=park.children.filter(m=>m.material?.customProgramCacheKey?.()==='bc-beach-paint-v2');
  const mats=[lot,access,mark,...paint].map(m=>{
   const live=m.material,road=m===lot||m===access,opts={polygonOffset:live.polygonOffset,polygonOffsetFactor:live.polygonOffsetFactor,polygonOffsetUnits:live.polygonOffsetUnits,side:live.side};
   const color=road?(preview?0x383d41:0x36383a):m===mark?(preview?0x949187:0xd9d4bd):preview?(live.color.g<.25?0x918365:live.color.r>.32?0x858781:0xa9aaa3):0xd9d4bd;
   const old=new (road&&!preview?T.MeshLambertMaterial:T.MeshBasicMaterial)({...opts,color});
   const coverage=new T.MeshBasicMaterial({...opts,color:0xff00ff});
   return {m,live,old,coverage};
  });
  const savedTarget=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(W,H,{depthBuffer:true});
  const select=k=>{for(const x of mats){x.m.visible=k!=='blank';x.m.material=k==='old'?x.old:k==='coverage'?x.coverage:x.live;}};
  const read=(k,label)=>{select(k);gl.finish();c.R.info.reset();c.comp.render();const pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();if(save&&label)images.push([label,c.R.domElement.toDataURL('image/png').split(',')[1]]);return {pixels,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geometries:c.R.info.memory.geometries,textures:c.R.info.memory.textures};};
  const raw=k=>{select(k);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const b=new Uint8Array(W*H*4);c.R.readRenderTargetPixels(rt,0,0,W,H,b);c.R.setRenderTarget(savedTarget);return b;};
  const d=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
  try{
   read('old');read('new');const old=read('old','before'),now=read('new','after');
   const blank=raw('blank'),coverage=raw('coverage'),a=raw('old'),b=raw('new'),repeat=raw('new');
   let inside=0,changed=0,outside=0,repeatDelta=0,compositeOutside=0,compositeInside=0,oldMean=0,newMean=0;
   for(let i=0;i<a.length;i+=4){const hit=d(blank,coverage,i)>1,delta=d(a,b,i);if(hit){inside++;changed+=delta>0;oldMean+=a[i];newMean+=b[i];compositeInside+=d(old.pixels,now.pixels,i)>1;}else{outside+=delta>0;compositeOutside+=d(old.pixels,now.pixels,i)>2;}repeatDelta+=d(b,repeat,i)>0;}
   delete old.pixels;delete now.pixels;
   return {old,now,inside,changed,outside,repeatDelta,compositeInside,compositeOutside,oldMean:oldMean/inside,newMean:newMean/inside,day:c.U.day.value,wet:c.U.wet.value,storm:c.U.storm.value,camera:c.C.position.toArray(),images};
  }finally{select('new');for(const x of mats){x.old.dispose();x.coverage.dispose();}c.R.setRenderTarget(savedTarget);rt.dispose();c.comp.render();}
 },{mobile,save,join});
}
async function approach(page,ctx,mobile){
 const route=await page.evaluate(()=>__estate.beach.route.map(p=>({x:p.x,z:p.z})));
 assert.equal(route.length,37);
 assert.ok(await page.evaluate(({a,b})=>__walkTo(a.x,a.z,b),{a:route[0],b:route[5]}));
 await page.waitForFunction(()=>__city.P.onGround&&!window.__exploreLock?.());
 const evidence=[];
 for(const k of [8,15,22,29,36]){
  const target=route[k];
  const origin=await page.evaluate(t=>{const c=__city,p=c.P.pos;c.input.yp.yaw=Math.atan2(p.x-t.x,p.z-t.z);return p.toArray();},target);
  let cdp,release;
  try{
   if(!mobile){release=()=>page.keyboard.up('KeyW');await page.keyboard.down('KeyW');}
   else{const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;cdp=await ctx.newCDPSession(page);release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34,id:1}]});}
   const result=await page.waitForFunction(t=>{const c=__city,p=c.P.pos;if(Math.hypot(p.x-t.x,p.z-t.z)<.65)return {p:p.toArray(),ground:c.P.onGround,dry:!c.isCitySurfaceWet(p.x,p.z),inside:__estate.beach.contains(p.x,p.z)};},target,{timeout:90000});
   const r=await result.jsonValue();assert.ok(r.ground&&r.dry&&r.inside);evidence.push({k,origin,...r});
  }finally{await release?.();if(cdp)await cdp.detach();}
 }
 console.log('actual native IMG ring to parking route',JSON.stringify(evidence));return evidence;
}
async function state(page){
 return page.evaluate(async()=>{
  const c=window.__city,e=window.__estate,park=c.S.getObjectByName('city-beach-parking'),lot=park.getObjectByName('beach-parking-asphalt'),access=c.S.getObjectByName('beach-access-asphalt'),map=lot.material.map;
  const geo=m=>[m.name,m.geometry.index?.count,m.geometry.attributes.position.count,[...m.geometry.attributes.position.array],[...m.geometry.index?.array||[]]];
  const sig={park:park.position.toArray(),yaw:park.rotation.y,route:e.beach.route.map(p=>[p.x,p.z]),junction:e.beach.junction,walkEnd:e.beach.walkEnd,meshes:park.children.filter(m=>m.isMesh).map(geo),access:geo(access),markings:geo(c.S.getObjectByName('beach-access-markings')),colliders:c.colliders.filter(o=>o.r>0&&e.beach.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r,o.h]),dry:[]};
  for(const x of [-2,-1,0,1,2])for(let z=2;z<=e.beach.walkEnd;z+=.5){const p=park.localToWorld(c.P.pos.clone().set(x,0,z));sig.dry.push(!e.inLake(p.x,p.z)&&!e.inCityIsland(p.x,p.z)&&e.beach.contains(p.x,p.z));}
  let uvError=0;
  if(map)for(const m of [lot,access]){const p=m.geometry.attributes.position,uv=m.geometry.attributes.uv;for(let i=0;i<p.count;i++){const a=c.P.pos.clone().set(p.getX(i),p.getY(i),p.getZ(i));if(m===access)park.worldToLocal(a);uvError=Math.max(uvError,Math.abs(a.x/4-uv.getX(i)),Math.abs(a.z/4-uv.getY(i)));}}
  return {sig,map:map?{name:map.name,w:map.image.width,h:map.image.height,mips:map.generateMipmaps,aniso:map.anisotropy,shared:map===access.material.map,uvError}:null};
 });
}
try{for(const preview of [false,true].filter(v=>!process.env.BEACH_ASPHALT_MODE||process.env.BEACH_ASPHALT_MODE===(v?'preview':'default')))for(const [device,w,h,mobile,q] of devices){
 const name=device+'-'+(preview?'preview':'default');
 let prior;const views=new Map();
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   let requests=0;
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base||r.request().method()!=='GET')return r.abort();if(u.pathname.endsWith('/assets/traffic/street-fleet.bin'))requests++;if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&notrack=1&weather=clear&tod=.72'+(preview?'&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet=1&emberparking=1&emberpavers=1&emberwayfinding=1':'')+(enabled?'':'&emberasphalt=0'),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(({enabled,preview})=>{const c=window.__city,park=c?.S.getObjectByName('city-beach-parking');return window.__ready&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityScene==='xrpl'&&window.__traffic?.ready&&c.S.getObjectByName('street-fleet-0')&&window.__estate.beach.parkingPreview===preview&&Boolean(park.getObjectByName('beach-parking-asphalt')?.material.map)===enabled&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden';},{enabled,preview},{timeout:180000});
   const s=await state(page);if(preview)assert.equal(requests,1);assert.ok(s.sig.dry.every(Boolean));assert.equal(s.sig.colliders.length,0);
   if(enabled){assert.deepEqual(s.sig,prior.sig,'exact parking/access triangles, fleet, route and native dry footprint unchanged');assert.equal(s.map.name,'beach-asphalt-aggregate-128');assert.equal(s.map.w,128);assert.equal(s.map.h,128);assert.ok(s.map.mips&&s.map.shared&&s.map.uvError<1e-4&&s.map.aniso===1);}else{assert.equal(s.map,null);prior=s;}
   console.log(name,enabled,'map and parity',JSON.stringify({map:s.map,walkEnd:s.sig.walkEnd,route:s.sig.route.length,meshes:s.sig.meshes.map(m=>m.slice(0,3)),dry:s.sig.dry.length}));
   if(enabled)await approach(page,ctx,mobile);
   await page.evaluate(()=>document.getElementById('tod').value=.72);await page.waitForFunction(()=>window.__city.U.day.value===.72);
   await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.localToWorld(c.P.pos.clone().set(0,0,2)),face=park.localToWorld(c.P.pos.clone().set(0,0,18));if(!window.__walkTo(p.x,p.z,face))throw Error('native park entry');});
   const ready=await page.waitForFunction(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone()),dir=park.localToWorld(c.P.pos.clone().set(0,0,18)).sub(park.position).normalize(),heading=dir.x*-Math.sin(c.input.yp.yaw)+dir.z*-Math.cos(c.input.yp.yaw);
    const look=c.C.getWorldDirection(c.P.pos.clone()).setY(0).normalize(),cameraDot=look.dot(dir);
    if(c.P.onGround&&c.getMode()==='explore'&&!window.__exploreLock?.()&&Math.abs(p.x)<.05&&Math.abs(p.z-2)<.05&&heading>.999&&cameraDot>.99)return {x:p.x,z:p.z,heading,cameraDot,focus:document.activeElement?.id||document.activeElement?.tagName};
   },null,{timeout:30000});
   console.log(name,enabled,'native route origin and settled heading',JSON.stringify(await ready.jsonValue()));
   await move(page,ctx,mobile,true,[15,preview?30:24]);
   if(shots)await page.screenshot({path:shots+'/'+name+'-'+(enabled?'after':'before')+'-native-waterfront.png'});
   await move(page,ctx,mobile,false,[18,4]);
   if(shots)await page.screenshot({path:shots+'/'+name+'-'+(enabled?'after':'before')+'-native-return.png'});
   if(enabled){
    for(const [day,rain,label] of [[.85,false,'day'],[.85,false,'ring-join'],[.04,false,'night'],[.85,true,'rain']]){
     await weather(page,day,rain);const proof=await visual(page,mobile,!!shots,label==='ring-join');
     for(const [which,data] of proof.images)writeFileSync(shots+'/'+name+'-'+label+'-'+which+'.png',Buffer.from(data,'base64'));
     delete proof.images;console.log(name,label,'real asphalt visual',JSON.stringify(proof));
     assert.ok(proof.inside>500&&proof.changed>300&&proof.compositeInside>30);assert.equal(proof.outside,0);assert.equal(proof.repeatDelta,0);
     for(const key of ['draws','tris','geometries','textures'])assert.equal(proof.now[key],proof.old[key],key);
    }
   }
   console.log(name,enabled,'native parking to waterfront and return passed');assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}}finally{await browser.close();}

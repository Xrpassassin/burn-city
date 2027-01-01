import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]).origin,shots=process.env.ESTATES_ROAD_SHOTS;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
if(shots)mkdirSync(shots,{recursive:true});
const devices=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']].filter(x=>!process.env.ESTATES_ROAD_DEVICE||x[0]===process.env.ESTATES_ROAD_DEVICE);
const timingMode=process.env.ESTATES_ROAD_BATCH_TIMING||'natural';
assert.ok(['natural','merged'].includes(timingMode),'explicit boot timing mode');
const controlledMerged=timingMode==='merged';
assert.ok(devices.length&&(!controlledMerged||(devices.length===1&&devices[0][0]==='phone')),'controlled timing is the separately proven phone case');
const browser=await chromium.launch({...(process.env.ESTATES_CHROMIUM?{executablePath:process.env.ESTATES_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
async function weather(page,day,rain){
 await page.evaluate(({day,rain})=>{document.getElementById('todCycle').checked=false;const t=document.getElementById('tod');t.value=day;t.dispatchEvent(new Event('input',{bubbles:true}));const w=document.getElementById('weather');w.value=rain?'rain':'clear';w.dispatchEvent(new Event('change'));},{day,rain});
 await page.waitForFunction(({day,rain})=>Math.abs(__city.U.day.value-day)<.001&&(rain?(__city.U.storm.value>=.3&&__city.U.wet.value>=.85):__city.U.wet.value<.04),{day,rain},{timeout:90000});
}
async function visual(page,where,mobile){
 return page.evaluate(async({where,mobile})=>{
  const T=await import('three'),c=__city,scene=c.S,root=scene.getObjectByName('burn-city-estates-island'),gate=scene.getObjectByName('estates-city-entry-sign')?.parent,proxy=gate?.children.find(m=>m.userData.batched===3&&m.material?.color?.getHex()===0x38434b);
  const colors=new Set([0x292b2b,0x77766e,0x343b42]);const objects=where==='proxy'?[proxy]:root.children.filter(m=>m.isMesh&&colors.has(m.material?.color?.getHex()));if(!objects.length||objects.some(o=>!o))throw Error('actual road material groups missing');
  const focus=where==='proxy'?proxy.localToWorld(new T.Vector3(0,.8,0)):new T.Vector3(650,0,where==='junction'?8:161);
  let eye;
  if(where==='proxy'){ eye=proxy.localToWorld(new T.Vector3(10,mobile?14:11,-13));}
  else eye=focus.clone().add(new T.Vector3(mobile?8:13,mobile?15:12,mobile?17:21));
  const oldCamera={pos:c.C.position.clone(),q:c.C.quaternion.clone(),target:c.orbit.target.clone()};c.C.position.copy(eye);c.C.lookAt(focus);c.C.updateMatrixWorld(true);scene.updateMatrixWorld(true);
  const mats=objects.map(m=>{
   let old=m.material.clone();old.onBeforeCompile=T.Material.prototype.onBeforeCompile;old.customProgramCacheKey=T.Material.prototype.customProgramCacheKey;
   // Independent cap-only coverage mask: original geometric top heights and
   // bounds, not the production shader branch. Exclude posts, signs and sides
   // from target coverage so their pixels are counted as non-target.
   const coverage=new T.MeshBasicMaterial({color:0xff00ff,side:m.material.side});
   const color=m.material.color.getHex(),gate=where==='proxy';
   const cap=gate?'abs(cp.y-.8)<.01':color===0x292b2b?'(abs(wp.y-.16)<.008||abs(wp.y-.18)<.008)':color===0x77766e?'abs(wp.y-.8)<.008&&abs(wp.x-650.)<6.01&&abs(wp.z-159.)<26.01':'(abs(wp.y-.29)<.008&&wp.x>439.99&&wp.x<650.01&&abs(wp.z-188.)<5.01)||(abs(wp.y-.33)<.008&&abs(wp.x-650.)<5.01&&abs(wp.z-173.5)<14.51)';
   coverage.customProgramCacheKey=()=>`estates-cap-coverage-${gate?'gate':color}`;
   coverage.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n varying vec3 cp,wp; varying float up;').replace('#include <begin_vertex>','#include <begin_vertex>\n cp=position;wp=(modelMatrix*vec4(position,1.)).xyz;up=normal.y;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n varying vec3 cp,wp;varying float up;').replace('#include <opaque_fragment>',`if(up<.99||!(${cap}))outgoingLight=vec3(0.);\n#include <opaque_fragment>`);
   };
   return {m,live:m.material,old,coverage};
  });
  // Causal A/B on the SAME material ID: artificial cloned rollback
  // replacement can reorder coplanar opaque geometry. Toggle only the exact
  // road-art multiply in the live shader, keep a clone baseline for diagnosis.
  // The application shader and all runtime source remain untouched.
  const causalId=window.__estatesNativeProofId=(window.__estatesNativeProofId||0)+1;const toggle={value:1},wrappers=[...new Set(mats.map(x=>x.live))].map(m=>{
   const compile=m.onBeforeCompile,key=m.customProgramCacheKey;
   m.onBeforeCompile=s=>{compile(s);if(!s.fragmentShader.includes('step(.99,bcEstTop)*deckMask'))throw Error('exact live road mask absent');s.uniforms.bcNativeArtToggle=toggle;s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n uniform float bcNativeArtToggle;').replace('step(.99,bcEstTop)*deckMask','step(.99,bcEstTop)*deckMask*bcNativeArtToggle');};
   m.customProgramCacheKey=()=>key()+'-same-id-native-causal-'+causalId;m.needsUpdate=true;return {m,compile,key};
  });
  const saved=c.R.getRenderTarget(),gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,rt=new T.WebGLRenderTarget(W,H,{depthBuffer:true}),images=[];
  const select=k=>{toggle.value=k==='off'?0:1;for(const a of mats){a.m.visible=k!=='blank';a.m.material=k==='old'?a.old:k==='coverage'?a.coverage:a.live;}};
  const raw=k=>{select(k);c.R.setRenderTarget(rt);c.R.render(scene,c.C);const b=new Uint8Array(W*H*4);c.R.readRenderTargetPixels(rt,0,0,W,H,b);c.R.setRenderTarget(saved);return b;};
  const read=(k)=>{select(k);gl.finish();c.R.info.reset();c.comp.render();const stats={draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geometries:c.R.info.memory.geometries,textures:c.R.info.memory.textures};images.push([k==='off'?'old':k,c.R.domElement.toDataURL('image/png').split(',')[1]]);return stats};
  const d=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
  try{
   raw('old');raw('off');raw('live');let old=read('off'),now=read('live');
   // Keep non-cap depth occluders opaque and identical in both markers.
   // Two different cap colors remove any dependence on background color and
   // detect precisely the visible target pixels. Never relax the zero gate.
   for(const x of mats)x.coverage.color.setHex(0x000000);const cov0=raw('coverage');
   for(const x of mats)x.coverage.color.setHex(0xffffff);const cov1=raw('coverage');
   const rollbackClone=raw('old'),a=raw('off'),b=raw('live'),repeat=raw('live');
   let inside=0,changed=0,outside=0,repeatDelta=0,cloneOutside=0,cloneInside=0;const outsideExamples=[],cloneOutsideExamples=[];
   for(let i=0;i<a.length;i+=4){const hit=d(cov0,cov1,i)>0,delta=d(a,b,i);if(hit){inside++;changed+=delta>0;}else if(delta>0){outside++;if(outsideExamples.length<20)outsideExamples.push({x:(i/4)%W,y:Math.floor(i/4/W),delta,old:Array.from(a.slice(i,i+3)),now:Array.from(b.slice(i,i+3)),mask0:Array.from(cov0.slice(i,i+3)),mask1:Array.from(cov1.slice(i,i+3))});}repeatDelta+=d(b,repeat,i)>0;if(d(a,rollbackClone,i)>0){if(hit)cloneInside++;else{cloneOutside++;if(cloneOutsideExamples.length<20)cloneOutsideExamples.push({x:(i/4)%W,y:Math.floor(i/4/W),oldClone:Array.from(rollbackClone.slice(i,i+3)),sameIdOff:Array.from(a.slice(i,i+3)),sameIdOn:Array.from(b.slice(i,i+3))});}}}
   return {old,now,inside,changed,outside,repeatDelta,outsideExamples,cloneOutside,cloneInside,cloneOutsideExamples,day:c.U.day.value,wet:c.U.wet.value,images,signatures:objects.map(m=>[m.name,m.geometry.attributes.position.count,m.geometry.index?.count??0,m.position.toArray()])};
  }finally{select('live');for(const {m,compile,key} of wrappers){m.onBeforeCompile=compile;m.customProgramCacheKey=key;m.needsUpdate=true;}for(const m of mats){m.old.dispose();m.coverage.dispose();}c.R.setRenderTarget(saved);rt.dispose();c.C.position.copy(oldCamera.pos);c.C.quaternion.copy(oldCamera.q);c.orbit.target.copy(oldCamera.target);c.C.updateMatrixWorld(true);}
 },{where,mobile});
}
async function walk(page,ctx,mobile,yaw,axis,target,ascending){
 await page.evaluate(y=>{__city.input.yp.yaw=y;},yaw);
 const initial=await page.evaluate(()=>__city.P.pos.toArray());
 let cdp,release;
 if(mobile){cdp=await ctx.newCDPSession(page);let b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34,id:1}]});release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else{await page.keyboard.down('KeyW');release=()=>page.keyboard.up('KeyW');}
 try{
  const stats=await page.evaluate(({axis,target,ascending})=>new Promise((resolve,reject)=>{
   const c=__city;let frames=0,bad=0,last=c.P.pos.toArray(),start=last.slice(),stalled=0;
   const f=()=>{const p=c.P.pos.toArray();frames++;if(!p.every(Number.isFinite)||!c.P.onGround)bad++;stalled=Math.abs(p[axis]-last[axis])<.0001?stalled+1:0;last=p;if((ascending?p[axis]>=target:p[axis]<=target)){resolve({start,end:p,frames,bad});return;}if(stalled>150||frames>2500){reject(Error('native crossing blocked: '+JSON.stringify({p,start,target,frames,bad,stalled})));return;}requestAnimationFrame(f);};requestAnimationFrame(f);
  }),{axis,target,ascending});
  assert.equal(stats.bad,0);assert.ok(stats.frames>1);console.log('native movement',JSON.stringify({initial,...stats}));return stats;
 }finally{await release();if(cdp)await cdp.detach();}
}
try{for(const [label,w,h,mobile,q] of devices){
 let candidateSignature;
 for(const enabled of [true,false].filter(x=>!process.env.ESTATES_ROAD_MODE||(process.env.ESTATES_ROAD_MODE==='candidate')===x)){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const errors=[],writes=[];await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);if(!/^\/api\/estates\/instance\/(enter|heartbeat|leave)$/.test(u.pathname))return r.abort();}return r.continue();});await ctx.routeWebSocket(u=>u.origin!==base.replace('http:','ws:'),ws=>ws.close());
  // Controlled boot scheduling only: reproduce the naturally observed phone
  // condition (real async Estates install finishes before existing static
  // batch). No mocked fetch/geometry, no change to app.js or runtime source.
  if(controlledMerged)await ctx.addInitScript(()=>{
   const raf=window.requestAnimationFrame.bind(window);let used=false;
   window.requestAnimationFrame=function(cb){
    if(!used&&!window.__ready&&document.getElementById('ltxt')?.textContent==='Optimizing draw calls'){
     used=true;window.requestAnimationFrame=raf;const t0=performance.now();
     const poll=()=>{if(window.__estatesIslandLive||performance.now()-t0>6000){window.__estateBatchTimingProof={installedBefore:!!window.__estatesIslandLive,waitedMs:performance.now()-t0};return raf(cb);}setTimeout(poll,25);};
     return raf(poll);
    }
    return raf(cb);
   };
  });
  const page=await ctx.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message);});page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text())){errors.push(m.text());console.error('SHADER ERROR',m.text());}});page.setDefaultTimeout(180000);
  try{
   await page.goto(base+'/?q='+q+'&synccompile=1&noenv=1&planetary=1&city=xrpl&traffic=1&citysrv='+encodeURIComponent(base)+'&mode=explore&view=street&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&notrack=1&weather=clear&tod=.72'+(enabled?'':'&estateroadart=0'),{waitUntil:'commit'});console.log('navigation committed',label,enabled);
   try{await page.waitForFunction(()=>window.__ready&&window.__estatesIslandLive&&__city.S.getObjectByName('estates-city-entry-sign')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden');}catch(e){console.error('BOOT',await Promise.race([page.evaluate(()=>({ready:window.__ready,island:!!window.__estatesIslandLive,gate:!!window.__city?.S?.getObjectByName('estates-city-entry-sign'),loader:document.querySelector('#loader')?.innerText,vis:getComputedStyle(document.querySelector('#loader')).visibility})),new Promise(r=>setTimeout(()=>r('main thread did not answer'),5000))]),errors);throw e;}
   const sig=await page.evaluate(async()=>{const T=await import('three'),e=__estate,root=__city.S.getObjectByName('burn-city-estates-island'),gate=__city.S.getObjectByName('estates-city-entry-sign')?.parent,p=gate?.children.find(m=>m.userData.batched===3&&m.material?.color?.getHex()===0x38434b);if(!p)throw Error('actual proxy batch absent');
    const colors=[0x292b2b,0x77766e,0x343b42],groups=Object.fromEntries(colors.map(c=>[c,root.children.filter(m=>m.isMesh&&m.material?.color?.getHex()===c)]));if(Object.values(groups).some(g=>!g.length))throw Error('actual road group absent');
    root.updateMatrixWorld(true);const tmp=new T.Vector3();
    // Normalized original world triangle vertices survive either static
    // batched or unbatched timing, without assuming source names survive.
    const geometry=Object.fromEntries(colors.map(c=>[c,groups[c].flatMap(m=>{const a=m.geometry.attributes.position,idx=m.geometry.index,pts=[];for(let i=0;i<(idx?.count??a.count);i++){tmp.fromBufferAttribute(a,idx?idx.getX(i):i).applyMatrix4(m.matrixWorld);pts.push(tmp.toArray().map(x=>Math.round(x*1000)).join(','));}return pts;}).sort()]));
    return {city:__cityScene,bridge:[e.bridgeStart.toArray(),e.islandEntrance.toArray(),e.bridgeLength],proxy:[p.userData.batched,p.geometry.attributes.position.count,p.geometry.index?.count??0],enabled:p.material.customProgramCacheKey().startsWith('bc-estates-road-v1-'),manifest:JSON.stringify(__estatesIslandLive.manifest),geometry,meshes:Object.entries(groups).flatMap(([color,g])=>g.map(m=>[color,m.name,m.userData.batched??0,m.geometry.attributes.position.count,m.geometry.index?.count??0,m.material.customProgramCacheKey().startsWith('bc-estates-road-v1-')]))};});
   if(controlledMerged){
    const timing=await page.evaluate(()=>window.__estateBatchTimingProof);
    assert.ok(timing?.installedBefore,'real async install did not beat existing batch');
    assert.ok(sig.meshes.some(m=>m[2]===4&&Number(m[0])===0x292b2b&&m[3]===144&&m[4]===0)&&sig.meshes.some(m=>m[2]===3&&Number(m[0])===0x343b42&&m[3]===108&&m[4]===0),'actual merged 4-road and 3-stone geometry required');
    console.log('controlled boot timing',timing);
   }
   assert.equal(sig.enabled,enabled);assert.ok(sig.meshes.every(m=>m[5]===enabled));const shape={manifest:sig.manifest,bridge:sig.bridge,proxy:sig.proxy,geometry:sig.geometry};if(enabled)candidateSignature=shape;else if(candidateSignature)assert.deepEqual(shape,candidateSignature,'all existing lots and normalized bridge/road geometry unchanged');console.log(label,enabled,'actual geometry',JSON.stringify({...sig,manifest:undefined,geometry:undefined}));
   if(!enabled&&process.env.ESTATES_ROAD_ROLLBACK_QUICK==='1'){assert.ok(candidateSignature,'quick rollback requires same-device candidate in this run');assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log(label,'actual independent URL rollback geometry/material parity PASS (no additional movement)');continue;}
   if(enabled)for(const [day,rain,kind] of [[.85,false,'day'],[.04,false,'night']]){
    await weather(page,day,rain);const p=await visual(page,'proxy',mobile);for(const [k,s] of p.images)if(shots)writeFileSync(shots+'/'+label+'-proxy-'+kind+'-'+k+'.png',Buffer.from(s,'base64'));delete p.images;console.log('proxy',kind,JSON.stringify(p));assert.ok(p.inside>300&&p.changed>200);assert.equal(p.outside,0);assert.equal(p.repeatDelta,0);assert.deepEqual(p.old,p.now);
   }
   // Natural mode traverses the actual bridge and full island route. The
   // additional controlled timing case starts near that same gate and checks
   // the real connector; it supplements, not substitutes for, the full paths.
   await weather(page,.85,false);
   await page.evaluate(merged=>{const e=__estate,a=merged?e.islandEntrance.clone().addScaledVector(e.dir,-3):e.bridgeStart.clone().addScaledVector(e.dir,1);if(!__walkTo(a.x,a.z,e.islandEntrance))throw Error('bridge fixture start');},controlledMerged);
   await page.waitForFunction(()=>__city.P.onGround&&!window.__exploreLock?.());
   const initial=await page.evaluate(()=>{const e=__estate,p=__city.P.pos;return {p:p.toArray(),d:Math.hypot(p.x-e.islandEntrance.x,p.z-e.islandEntrance.z),yaw:__city.input.yp.yaw}});
   // City bridge walk follows its existing deck to the admission prompt.
   if(initial.d>7){
    await page.evaluate(()=>{const c=__city,e=__estate;c.input.yp.yaw=Math.atan2(-e.dir.x,-e.dir.z);});
    let cdp,release;if(mobile){cdp=await ctx.newCDPSession(page);const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34,id:1}]});release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}else{await page.keyboard.down('KeyW');release=()=>page.keyboard.up('KeyW');}
    try{await page.waitForFunction(()=>{const p=__city.P.pos,e=__estate;return __city.P.onGround&&Math.hypot(p.x-e.islandEntrance.x,p.z-e.islandEntrance.z)<7;},null,{timeout:120000});}finally{await release();if(cdp)await cdp.detach();}
   }
   console.log('city gate approach',initial,await page.evaluate(()=>__city.P.pos.toArray()));
   const enter=page.getByRole('button',{name:'Enter Estates Island',exact:true});await enter.waitFor();await (mobile?enter.tap():enter.click());
   await page.waitForFunction(()=>__estatesIslandLive.active&&__city.P.onGround);
   assert.ok(Math.abs((await page.evaluate(()=>__city.P.pos.x))-640)<.1);
   await walk(page,ctx,mobile,-Math.PI/2,0,649.5,true);
   await walk(page,ctx,mobile,0,2,controlledMerged?184:129,false);
   if(shots)await page.screenshot({path:shots+'/'+label+'-'+enabled+'-actual-arrival.png'});
   if(enabled)for(const [day,rain,kind] of [[.85,false,'day'],[.04,false,'night'],[.85,true,'rain']]){
    await weather(page,day,rain);for(const where of ['bridge','junction']){
     const p=await visual(page,where,mobile);for(const [k,s] of p.images)if(shots)writeFileSync(shots+'/'+label+'-'+where+'-'+kind+'-'+k+'.png',Buffer.from(s,'base64'));delete p.images;console.log(where,kind,JSON.stringify(p));assert.ok(p.inside>300&&p.changed>200);assert.equal(p.outside,0);assert.equal(p.repeatDelta,0);assert.deepEqual(p.old,p.now);
    }
   }
   await (mobile?page.locator('#bcEstatesExit').tap():page.locator('#bcEstatesExit').click());await page.waitForFunction(()=>!__estatesIslandLive.active);
   // Capture proxy rain after actual return, reusing the existing rain
   // state from the island. This avoids waiting through a second transition.
   if(enabled){await weather(page,.85,true);const p=await visual(page,'proxy',mobile);for(const [k,s] of p.images)if(shots)writeFileSync(shots+'/'+label+'-proxy-rain-'+k+'.png',Buffer.from(s,'base64'));delete p.images;console.log('proxy','rain',JSON.stringify(p));assert.ok(p.inside>300&&p.changed>200);assert.equal(p.outside,0);assert.equal(p.repeatDelta,0);assert.deepEqual(p.old,p.now);}
   assert.deepEqual(errors,[]);assert.ok(writes.every(x=>/^\/api\/estates\/instance\/(enter|heartbeat|leave)$/.test(x)));console.log(label,enabled,'PASS',writes);
  }finally{await ctx.close();}
 }
}}finally{await browser.close();}

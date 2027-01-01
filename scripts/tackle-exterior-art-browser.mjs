// Existing public Tackle & Bait: actual local city and real native doorway/
// counter/exit, no shop action or purchases. Frozen same-scene wall+roof
// material-only A/B with direct raw scope proof and native portrait.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8696').origin;
const out=process.env.TACKLE_EXTERIOR_SHOTS||'tackle-exterior-output';mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   const writes=[],blockedAnalytics=[],errors=[];
   await ctx.route('**/*',r=>{const q=r.request(),u=new URL(q.url());if(q.method()!=='GET'&&q.method()!=='HEAD'){if(q.method()==='POST'&&u.pathname==='/api/stats/visit'){blockedAnalytics.push(u.pathname);return r.abort();}writes.push(q.method()+' '+u.pathname);return r.abort();}if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let s=0x73e5a1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296}});
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&shot=1&debug=1&weather=clear&tod=.85&tacklefinish=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__fishWorld?.shop?.group.getObjectByName('shop-walls')?.material.userData.tackleFinish?.value===1&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   await page.evaluate(()=>{const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>Math.abs(__city.U.day.value-.85)<.001,null,{timeout:45000});
   await page.evaluate(async()=>{const c=__city,{layout}=__fishWorld.shop,h=await import('/js/walk-in-shop-core.mjs'),p=h.worldShopPoint(layout,0,0,10.4);window.__shopLocal=()=>h.localShopPoint(layout,c.P.pos);if(!__walkTo(p.x,p.z,{x:layout.x,z:layout.z}))throw Error('shop stage failed');c.input.yp.yaw=Math.atan2(layout.s,layout.c);c.input.yp.pitch=0;});
   await page.waitForFunction(()=>__shopLocal().z>10&&__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const paired=await page.evaluate(async touch=>{
    const T=await import('three'),c=__city,b=__fishWorld.shop,root=b.group;
    const walls=root.getObjectByName('shop-walls'),roof=root.getObjectByName('shop-roof'),targets=[walls,roof];
    if(!targets.every(m=>m.material.userData.tackleFinish?.value===1))throw Error('actual finish missing');
    if(root.children.some(m=>m!==walls&&m!==roof&&m.material?.userData.tackleFinish))throw Error('finish leaks outside wall/roof');
    root.updateWorldMatrix(true,true);
    const loc=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(root.matrixWorld);
    const focus=loc(0,2.3,2.3),eye=loc(touch?2.1:5.2,touch?6.15:6.6,touch?12.0:13.7);
    c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
    const hash=a=>{let h=2166136261;for(const v of a)h=Math.imul(h^v,16777619);return h>>>0;};
    const hashArray=a=>hash(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    const meshSig=m=>({name:m.name,id:m.geometry.id,attrs:Object.entries(m.geometry.attributes).map(([k,a])=>[k,a.count,hashArray(a.array)]),index:m.geometry.index?hashArray(m.geometry.index.array):null,material:m.material.id,map:m.material.map?.id??null,position:m.position.toArray(),rotation:m.rotation.toArray().slice(0,3),scale:m.scale.toArray(),kind:m.userData.kind??null});
    const sig=()=>JSON.stringify({group:root.position.toArray(),yaw:root.rotation.y,layout:b.layout,meshes:root.children.filter(m=>m.isMesh).map(meshSig),pick:root.children.filter(m=>c.pick.includes(m)).map(m=>m.userData.kind),lake:__estate.lakeC.toArray(),dock:{base:__fishWorld.dock.base.toArray(),tip:__fishWorld.dock.tip.toArray()},colliders:c.colliders.filter(o=>Math.hypot(o.x-root.position.x,o.z-root.position.z)<20).map(o=>[o.x,o.z,o.r,o.h]),camera:c.C.position.toArray(),target:c.orbit.target.toArray(),samples:Array.from({length:11},(_,i)=>{const p=loc(0,0,5-i*.5);return [p.x,p.z,c.groundAt(p.x,p.z,3),c.isCitySurfaceWet(p.x,p.z)];})});
    const original=sig(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const corners=[];
    for(const mesh of targets){mesh.geometry.computeBoundingBox();const {min,max}=mesh.geometry.boundingBox;for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){const p=new T.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld).project(c.C);corners.push([(p.x+1)*w/2,(p.y+1)*h/2]);}}
    const roi={x0:Math.max(0,Math.floor(Math.min(...corners.map(p=>p[0])))-4),x1:Math.min(w,Math.ceil(Math.max(...corners.map(p=>p[0])))+4),y0:Math.max(0,Math.floor(Math.min(...corners.map(p=>p[1])))-4),y1:Math.min(h,Math.ceil(Math.max(...corners.map(p=>p[1])))+4)};
    const select=on=>{for(const mesh of targets)mesh.material.userData.tackleFinish.value=on?1:0;};
    const draw=(on,save=false)=>{select(on);gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return {hash:hash(pixels),draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,programs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
    const compare=(a,b)=>{let changed=0,max=0,outside=0,outsideMax=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,d=Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-b[i+k])));if(d){changed++;max=Math.max(max,d);if(x<roi.x0||x>=roi.x1||y<roi.y0||y>=roi.y1){outside++;outsideMax=Math.max(outsideMax,d);}}}return{changed,max,outside,outsideMax};};
    draw(false);draw(true);const before=draw(false,true),after=draw(true,true),againBefore=draw(false),againAfter=draw(true),composite=compare(before.pixels,after.pixels);
    const previous=c.R.getRenderTarget(),rt=new T.WebGLRenderTarget(w,h,{format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true});
    const raw=on=>{select(on);c.R.setRenderTarget(rt);c.R.render(c.S,c.C);const pixels=new Uint8Array(w*h*4);c.R.readRenderTargetPixels(rt,0,0,w,h,pixels);c.R.setRenderTarget(previous);return pixels;};
    let rawDiff;
    try{rawDiff=compare(raw(false),raw(true));}finally{select(true);c.R.setRenderTarget(previous);rt.dispose();}
    if(sig()!==original)throw Error('actual shop geometry, materials, collision, layout, dock or ground changed');
    const {pixels:bp,png:beforePng,...bStats}=before,{pixels:ap,png:afterPng,...aStats}=after;
    return {before:bStats,after:aStats,repeat:[againBefore.hash,againAfter.hash],composite,rawDiff,roi,beforePng,afterPng,draws:root.children.filter(m=>m.isMesh&&m.material.visible!==false).length,triangles:root.children.filter(m=>m.isMesh&&m.material.visible!==false).reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0),signature:JSON.parse(original)};
   },touch);
   const {beforePng,afterPng,...report}=paired;
   for(const [n,png] of [['before',beforePng],['after',afterPng]])writeFileSync(out+'/'+label+'-'+n+'.png',Buffer.from(png,'base64'));
   writeFileSync(out+'/'+label+'-pair.json',JSON.stringify(report,null,2));
   assert.notEqual(paired.before.hash,paired.after.hash);assert.deepEqual(paired.repeat,[paired.before.hash,paired.after.hash]);
   for(const field of ['draws','tris','geo','tex','programs'])assert.equal(paired.before[field],paired.after[field],field);
   assert.ok(paired.composite.changed>1000);assert.equal(paired.rawDiff.outside,0,'raw render unchanged outside actual shop bounds');
   // Original actual counter approach/exit, no panel opening or purchase.
   const local=await page.evaluate(async()=>{const c=__city,h=await import('/js/walk-in-shop-core.mjs'),{layout}=__fishWorld.shop,p=h.worldShopPoint(layout,0,0,5.35);if(!__walkTo(p.x,p.z,{x:layout.x,z:layout.z}))throw Error('shop restage failed');c.input.yp.yaw=Math.atan2(layout.s,layout.c);c.input.yp.pitch=0;return __shopLocal();});
   await page.waitForFunction(()=>__shopLocal().z>5&&__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const labelShown=()=>getComputedStyle(document.getElementById('labels')).display!=='none';
   assert.ok(await page.evaluate(labelShown));assert.equal(await page.locator('#fPanel').isVisible(),false);
   async function walk(sign,target){
    const reached=({sign,target})=>__city.P.onGround&&sign*__shopLocal().z>sign*target;
    if(touch){const b=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+sign*34}]});await page.waitForFunction(reached,{sign,target},{timeout:65000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
    else{const k=sign<0?'w':'s';await page.keyboard.down(k);try{await page.waitForFunction(reached,{sign,target},{timeout:65000});}finally{await page.keyboard.up(k);}}
   }
   await walk(-1,.15);await page.getByRole('button',{name:'🛒 Tackle & Bait'}).waitFor({state:'visible',timeout:45000});
   await page.waitForFunction(()=>getComputedStyle(document.getElementById('labels')).display==='none',null,{timeout:45000});
   const indoor=await page.evaluate(()=>({local:__shopLocal(),ground:__city.P.onGround,near:__city.P.near?.label??null}));
   await walk(1,3.9);await page.waitForFunction(labelShown,null,{timeout:45000});
   const final=await page.evaluate(()=>({local:__shopLocal(),ground:__city.P.onGround}));
   assert.equal(await page.locator('#fPanel').isVisible(),false);assert.ok(indoor.ground&&final.ground);assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log(JSON.stringify({label,draws:paired.draws,triangles:paired.triangles,composite:paired.composite,raw:paired.rawDiff,rendererDraws:paired.before.draws,rendererTris:paired.before.tris,repeat:paired.repeat,local,indoor,final,errors,writes,blockedAnalytics}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

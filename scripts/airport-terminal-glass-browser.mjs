// Actual XRPL terminal: one frozen compositor A/B on the existing glazing
// batch, toggling only the exact two terminal masks. Native grounded walk to
// existing terminal collider. No live traffic provider/transaction or travel.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8684').origin;
const out=process.env.TERMINAL_GLASS_SHOTS||'terminal-glass-output';mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   const writes=[],blockedAnalytics=[],errors=[];
   await ctx.route('**/*',r=>{const q=r.request(),u=new URL(q.url());if(q.method()!=='GET'&&q.method()!=='HEAD'){if(q.method()==='POST'&&u.pathname==='/api/stats/visit'){blockedAnalytics.push(u.pathname);return r.abort();}writes.push(q.method()+' '+u.pathname);return r.abort();}if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let s=0x936a77b1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296}});
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&shot=1&debug=1&weather=clear&tod=.85&terminalglass=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__airport?.ready&&window.__airport.api.grp.getObjectByName('airport-merged-glazing')&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   await page.evaluate(()=>{const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>Math.abs(__city.U.day.value-.85)<.001,null,{timeout:45000});
   const stage=await page.evaluate(()=>{const c=__city,x=-48,z=-531.5,center={x,z:-560};if(c.isCitySurfaceWet(x,z)||c.colliders.some(o=>o.r>0&&Math.hypot(x-o.x,z-o.z)<o.r+.65))throw Error('unsafe actual terminal approach stage');if(!__walkTo(x,z,center))throw Error('walk staging failed');c.input.yp.yaw=Math.atan2(x-center.x,z-center.z);return{start:[x,z],center:[center.x,center.z]};});
   await page.waitForFunction(()=>__airport.api.grp.visible&&__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const paired=await page.evaluate(async touch=>{
    const T=await import('three'),c=__city,grp=__airport.api.grp,glass=grp.getObjectByName('airport-merged-glazing'),attrs=glass.geometry.attributes,mask=attrs.bcTerminalGlass,towerMask=attrs.bcAtcGrade;
    if(!mask||!towerMask||!glass.material.customProgramCacheKey().includes('bc-airport-tower-daylight-v1'))throw Error('terminal mask or existing tower grade unavailable');
    const saved=mask.array.slice(),marked=saved.filter(v=>v===1).length;
    if(marked!==72||saved.slice(0,72).some(v=>v!==1)||saved.slice(72).some(v=>v!==0)||towerMask.array.slice(0,72).some(v=>v!==0))throw Error('terminal mask leaks');
    const y=grp.position.y,focus=new T.Vector3(-39,6.9+y,-539.5),eye=new T.Vector3(touch?-34:-28,touch?5.2:7.5,touch?-511:-500);
    c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
    const hash=a=>{let n=2166136261;for(const v of a)n=Math.imul(n^v,16777619);return n>>>0;};
    const hashArray=a=>hash(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    const meshSig=m=>({id:m.geometry.id,attrs:Object.entries(m.geometry.attributes).map(([k,a])=>[k,a.count,hashArray(a.array)]),index:m.geometry.index?hashArray(m.geometry.index.array):null,material:m.material.id,position:m.position.toArray(),rotation:m.rotation.toArray().slice(0,3),matrix:m.instanceMatrix?hashArray(m.instanceMatrix.array):null});
    const staticSigs=()=>grp.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&m.geometry?.attributes?.position).map(meshSig);
    const sig=()=>JSON.stringify({group:grp.position.toArray(),glass:meshSig(glass),meshes:staticSigs(),gates:__airport.api.GATES,RW:__airport.api.RW,TW:__airport.api.TW,APRON:__airport.api.APRON,camera:c.C.position.toArray(),target:c.orbit.target.toArray(),colliders:c.colliders.filter(o=>o.z<-480&&o.z>-810).map(o=>[o.x,o.z,o.r,o.h,!!o.nc]),samples:Array.from({length:11},(_,i)=>[-48,-530-i,__apDeck(-48,-530-i),c.groundAt(-48,-530-i,3),c.isCitySurfaceWet(-48,-530-i)])});
    const original=sig(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const paneGrade=glass.material.userData.bcTerminalPaneGrade;if(!paneGrade)throw Error('pane daylight uniform unavailable');
    const select=(on,grade=1)=>{if(on)mask.array.set(saved);else mask.array.fill(0);mask.needsUpdate=true;paneGrade.value=grade;};
    const draw=(on,save=false,grade=1)=>{select(on,grade);gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return {hash:hash(pixels),draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,programs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
    draw(false);draw(true);const before=draw(false,true),gridOnly=draw(true,true,0),after=draw(true,true),againBefore=draw(false),againGrid=draw(true,false,0),againAfter=draw(true);
    let changed=0,max=0;for(let i=0;i<before.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(before.pixels[i+k]-after.pixels[i+k])));if(d){changed++;max=Math.max(max,d);}}
    if(sig()!==original)throw Error('airport geometry/gates/colliders/ground signature changed');
    const {pixels:bp,png:beforePng,...bStats}=before,{pixels:gp,png:gridPng,...gStats}=gridOnly,{pixels:ap,png:afterPng,...aStats}=after;
    const material={id:glass.material.id,transparent:glass.material.transparent,opacity:glass.material.opacity,roughness:glass.material.roughness,metalness:glass.material.metalness};
    return {marked,total:saved.length,towerMarked:towerMask.array.filter(v=>v===1).length,glassTriangles:attrs.position.count/3,material,before:bStats,grid:gStats,after:aStats,repeat:[againBefore.hash,againGrid.hash,againAfter.hash],changed,max,beforePng,gridPng,afterPng,signature:JSON.parse(original)};
   },touch);
   const {beforePng,gridPng,afterPng,...report}=paired;
   for(const [n,png] of [['before',beforePng],['grid-only',gridPng],['after',afterPng]])writeFileSync(out+'/'+label+'-'+n+'.png',Buffer.from(png,'base64'));
   writeFileSync(out+'/'+label+'-pair.json',JSON.stringify(report,null,2));
   assert.equal(paired.marked,72);assert.ok(paired.towerMarked>0);assert.equal(paired.material.transparent,true);assert.equal(paired.material.opacity,.62);
   assert.notEqual(paired.before.hash,paired.grid.hash);assert.notEqual(paired.grid.hash,paired.after.hash);assert.deepEqual(paired.repeat,[paired.before.hash,paired.grid.hash,paired.after.hash]);
   for(const field of ['draws','tris','geo','tex','programs']){assert.equal(paired.before[field],paired.grid[field],field);assert.equal(paired.before[field],paired.after[field],field);}
   assert.ok(paired.changed>500,'visible curtain-wall difference');
   // Actual player starts on original sidewalk then walks toward existing
   // terminal wall at x=-48 (radius=20, avatar collider offset=.38m).
   const setup=await page.evaluate(s=>{const c=__city;if(!__walkTo(s.start[0],s.start[1],{x:s.center[0],z:s.center[1]}))throw Error('walk staging failed');c.input.yp.yaw=0;return c.P.pos.toArray();},stage);
   await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const reached=s=>{const p=__city.P.pos;return __city.P.onGround&&Math.hypot(p.x-s.start[0],p.z-s.start[1])>5&&Math.hypot(p.x-s.center[0],p.z-s.center[1])<=20.45;};
   if(touch){const b=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-25}]});await page.waitForFunction(reached,stage,{timeout:65000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
   else{await page.keyboard.down('w');try{await page.waitForFunction(reached,stage,{timeout:65000});}finally{await page.keyboard.up('w');}}
   const final=await page.evaluate(s=>{const p=__city.P.pos;return {pos:p.toArray(),ground:__city.P.onGround,distance:Math.hypot(p.x-s.center[0],p.z-s.center[1]),deck:__apDeck(p.x,p.z)};},stage);
   assert.ok(final.ground);assert.ok(Math.abs(final.distance-20.38)<.08,'original terminal wall contact');
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log(JSON.stringify({label,changed:paired.changed,max:paired.max,marked:paired.marked,total:paired.total,towerMarked:paired.towerMarked,triangles:paired.glassTriangles,material:paired.material,draws:paired.before.draws,tris:paired.before.tris,repeat:paired.repeat,stage,setup,final,errors,writes,blockedAnalytics}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

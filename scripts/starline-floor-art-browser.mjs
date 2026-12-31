// Native in-city renderer: exact old shared metal vs new station-only material.
// Canonical local checked-in market snapshots; two permitted destinations are
// an offline route availability fixture only, no travel or external calls.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8682').origin;
const out=process.env.STARLINE_FLOOR_SHOTS||'starline-floor-output';mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   const writes=[],blockedAnalytics=[],errors=[];
   await ctx.route('**/*',r=>{const q=r.request(),u=new URL(q.url());if(q.method()!=='GET'&&q.method()!=='HEAD'){if(q.method()==='POST'&&u.pathname==='/api/stats/visit'){blockedAnalytics.push(u.pathname);return r.abort();}writes.push(q.method()+' '+u.pathname);return r.abort();}if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['solana','sui']}});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let s=0x936a77b1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296}});
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&shot=1&debug=1&weather=clear&tod=.85&hubtest=1&starlinefloor=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__universeRailActive&&__city.S.getObjectByName('starline-structure')&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   await page.evaluate(()=>{const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>Math.abs(__city.U.day.value-.85)<.001,null,{timeout:45000});
   await page.evaluate(()=>{const b=__city.S.getObjectByName('starline-concourse');if(!__walkTo(b.position.x,b.position.z+17.3,{x:b.position.x,z:b.position.z}))throw Error('station staging failed');});
   await page.waitForFunction(()=>__city.S.getObjectByName('universe-starline').visible&&__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const paired=await page.evaluate(async touch=>{
    const T=await import('three'),c=__city,group=c.S.getObjectByName('universe-starline'),root=group.getObjectByName('starline-concourse'),structure=root.getObjectByName('starline-structure');
    const pods=group.children.find(m=>m.isInstancedMesh),old=pods.material,candidate=structure.material;
    if(old===candidate||candidate.customProgramCacheKey()!=='bc-starline-floor-granite-v1')throw Error('old pod metal shared with candidate');
    const mask=structure.geometry.attributes.bcStationFloor.array;
    if(mask.length!==structure.geometry.attributes.position.count||mask.slice(0,24).some(v=>v!==1)||mask.slice(24).some(v=>v!==0))throw Error('floor mask leaked to other structure parts');
    root.updateWorldMatrix(true,true);
    const loc=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(root.matrixWorld);
    const focus=loc(0,1.15,2.8),eye=loc(touch?2.3:6.3,touch?5.8:6.4,touch?13.5:15.4);
    c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
    const hash=a=>{let n=2166136261;for(const v of a)n=Math.imul(n^v,16777619);return n>>>0;};
    const hashArray=a=>hash(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    const meshSig=m=>({id:m.geometry.id,attrs:Object.entries(m.geometry.attributes).map(([k,a])=>[k,a.count,hashArray(a.array)]),index:m.geometry.index?hashArray(m.geometry.index.array):null,material:m.material.id,position:m.position.toArray(),rotation:m.rotation.toArray().slice(0,3),matrix:m.instanceMatrix?hashArray(m.instanceMatrix.array):null});
    const sig=()=>JSON.stringify({root:root.position.toArray(),structure:meshSig(structure),others:root.children.filter(m=>m!==structure).map(meshSig),pods:group.children.filter(m=>m.isMesh).map(meshSig),camera:c.C.position.toArray(),target:c.orbit.target.toArray(),colliders:c.colliders.filter(o=>Math.hypot(o.x-root.position.x,o.z-root.position.z)<30).map(o=>[o.x,o.z,o.r,o.h]),samples:Array.from({length:11},(_,i)=>{const p=loc(0,0,5+i);return [p.x,p.z,c.groundAt(p.x,p.z,3),c.isCitySurfaceWet(p.x,p.z)];})});
    const original=sig(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const draw=(on,save=false)=>{structure.material=on?candidate:old;gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return {hash:hash(pixels),draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,programs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
    draw(false);draw(true);const before=draw(false,true),after=draw(true,true),againBefore=draw(false),againAfter=draw(true);
    let changed=0,max=0;for(let i=0;i<before.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(before.pixels[i+k]-after.pixels[i+k])));if(d){changed++;max=Math.max(max,d);}}
    if(sig()!==original)throw Error('station geometry, pod material, boarding position, colliders or ground changed');
    const {pixels:bp,png:beforePng,...bStats}=before,{pixels:ap,png:afterPng,...aStats}=after;
    return {visible:group.visible,mode:__burnMode(),rootMeshes:root.children.length,structureTriangles:structure.geometry.index.count/3,markedVertices:mask.filter(v=>v===1).length,totalVertices:mask.length,podMaterial:old.id,newMaterial:candidate.id,before:bStats,after:aStats,repeat:[againBefore.hash,againAfter.hash],changed,max,beforePng,afterPng,signature:JSON.parse(original)};
   },touch);
   const {beforePng,afterPng,...report}=paired;
   for(const [n,png] of [['before',beforePng],['after',afterPng]])writeFileSync(out+'/'+label+'-'+n+'.png',Buffer.from(png,'base64'));
   writeFileSync(out+'/'+label+'-pair.json',JSON.stringify(report,null,2));
   assert.equal(paired.rootMeshes,4);assert.equal(paired.markedVertices,24);assert.notEqual(paired.podMaterial,paired.newMaterial);
   assert.notEqual(paired.before.hash,paired.after.hash);assert.deepEqual(paired.repeat,[paired.before.hash,paired.after.hash]);
   for(const field of ['draws','tris','geo','tex','programs'])assert.equal(paired.before[field],paired.after[field],field);
   assert.ok(paired.changed>1000,'visible granite floor difference');
   // Stage outside actual 14m boarding radius, then move using native inputs
   // until the ordinary boarding button unlocks. Open/cancel only; no travel.
   const stage=await page.evaluate(()=>{const c=__city,b=c.S.getObjectByName('starline-concourse'),x=b.position.x,z=b.position.z;const p={x,z:z+17.3};if(c.isCitySurfaceWet(p.x,p.z)||c.colliders.some(o=>o.r>0&&Math.hypot(p.x-o.x,p.z-o.z)<o.r+.65))throw Error('unsafe actual station approach stage');if(!__walkTo(p.x,p.z,{x,z}))throw Error('walk staging failed');c.input.yp.yaw=Math.atan2(p.x-x,p.z-z);return{start:[p.x,p.z],station:[x,z]};});
   await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   assert.equal(await page.locator('#universe-train').isVisible(),false);
   const reached=s=>{const p=__city.P.pos,el=document.getElementById('universe-train');return __city.P.onGround&&Math.hypot(p.x-s.start[0],p.z-s.start[1])>2.5&&!el.hidden&&getComputedStyle(el).display!=='none';};
   if(touch){const b=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-25}]});await page.waitForFunction(reached,stage,{timeout:65000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
   else{await page.keyboard.down('w');try{await page.waitForFunction(reached,stage,{timeout:65000});}finally{await page.keyboard.up('w');}}
   const final=await page.evaluate(()=>({pos:__city.P.pos.toArray(),ground:__city.P.onGround}));
   await page.getByRole('button',{name:'Board the Starline',exact:true}).click();
   const dial=page.getByRole('dialog',{name:'Starline destinations'});await dial.waitFor();
   const destinations=await dial.getByRole('button').allTextContents();
   assert.ok(destinations.includes('Sol City')&&destinations.includes('Sui City')&&destinations.includes('Cancel'));
   await dial.getByRole('button',{name:'Cancel',exact:true}).click();await dial.waitFor({state:'hidden'});
   assert.ok(final.ground);assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log(JSON.stringify({label,changed:paired.changed,max:paired.max,rootMeshes:paired.rootMeshes,triangles:paired.structureTriangles,marked:paired.markedVertices,total:paired.totalVertices,draws:paired.before.draws,tris:paired.before.tris,repeat:paired.repeat,stage,final,destinations,errors,writes,blockedAnalytics}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

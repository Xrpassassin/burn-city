// Actual city-renderer frozen-frame A/B using the existing single texture.
// No network writes, no entry/purchase/music actions, no mocked building.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8680').origin;
const out=process.env.EMBER_STONE_SHOTS||'ember-stone-output';mkdirSync(out,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   const writes=[],blockedAnalytics=[],errors=[];
   await ctx.route('**/*',r=>{const q=r.request(),u=new URL(q.url());if(q.method()!=='GET'&&q.method()!=='HEAD'){if(q.method()==='POST'&&u.pathname==='/api/stats/visit'){blockedAnalytics.push(u.pathname);return r.abort();}writes.push(q.method()+' '+u.pathname);return r.abort();}if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let s=0x936a77b1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296}});
   const page=await ctx.newPage();
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.85&emberstone=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__emberBarBuilding?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   await page.evaluate(()=>{const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>Math.abs(__city.U.day.value-.85)<.001,null,{timeout:45000});
   const paired=await page.evaluate(async touch=>{
    const T=await import('three'),{paintEmberStoneLegacy,emberStoneBytes}=await import('/js/ember-stone-art.mjs');
    const c=__city,b=__emberBarBuilding,root=b.group,stone=root.children.find(m=>m.material?.map?.name==='ember-bar-masonry');
    if(!stone)throw Error('real Ember Bar stone mesh missing');
    const map=stone.material.map,g=map.image.getContext('2d'),candidate=g.getImageData(0,0,256,256);
    const bytes=emberStoneBytes();if(!candidate.data.every((v,i)=>v===bytes[i]))throw Error('real material is not candidate bytes');
    const oldCanvas=document.createElement('canvas');oldCanvas.width=oldCanvas.height=256;
    let s=1717;const rnd=()=> (s=(s*16807)%2147483647)/2147483647;
    for(let i=0;i<2000;i++)rnd(); // exact plank and shingle sequence
    paintEmberStoneLegacy(oldCanvas.getContext('2d'),256,256,rnd);
    const old=oldCanvas.getContext('2d').getImageData(0,0,256,256);
    const loc=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(root.matrixWorld);
    const focus=loc(0,1.1,5.55),eye=loc(touch?1.9:3.8,2.45,touch?12.7:13.9);
    c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
    const hash=a=>{let n=2166136261;for(const v of a)n=Math.imul(n^v,16777619);return n>>>0;};
    const hashArray=a=>hash(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    const sig=()=>JSON.stringify({lot:b.lot,door:b.door.toArray(),spot:b.spot(),stats:b.stats(),camera:c.C.position.toArray(),target:c.orbit.target.toArray(),colliders:c.colliders.filter(o=>Math.hypot(o.x-b.lot.x,o.z-b.lot.z)<20).map(o=>[o.x,o.z,o.r,o.h]),geo:root.children.filter(m=>m.isMesh).map(m=>({id:m.geometry.id,attrs:Object.entries(m.geometry.attributes).map(([k,a])=>[k,a.count,hashArray(a.array)]),index:m.geometry.index?hashArray(m.geometry.index.array):null,material:m.material.id,map:m.material.map?.id??null})),samples:Array.from({length:9},(_,i)=>{const p=loc(0,0,5+i*.5);return [p.x,p.z,c.groundAt(p.x,p.z,3),c.isCitySurfaceWet(p.x,p.z)];})});
    const original=sig(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const grade=stone.material.userData.emberStoneGrade;if(!grade)throw Error('local daylight correction missing');
    const select=on=>{g.putImageData(on?candidate:old,0,0);map.needsUpdate=true;grade.value=on?1:0;};
    const draw=(on,save=false)=>{select(on);gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return {hash:hash(pixels),draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,programs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
    draw(false);draw(true);const before=draw(false,true),after=draw(true,true),againBefore=draw(false),againAfter=draw(true);
    let changed=0,max=0;for(let i=0;i<before.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(before.pixels[i+k]-after.pixels[i+k])));if(d){changed++;max=Math.max(max,d);}}
    if(sig()!==original)throw Error('building geometry/lot/colliders/entry/ground changed');
    const {pixels:bp,png:beforePng,...bStats}=before,{pixels:ap,png:afterPng,...aStats}=after;
    return {stats:b.stats(),camera:c.C.position.toArray(),target:c.orbit.target.toArray(),map:{width:map.image.width,height:map.image.height,id:map.id,material:stone.material.id},oldHash:hash(old.data),newHash:hash(candidate.data),before:bStats,after:aStats,repeat:[againBefore.hash,againAfter.hash],changed,max,beforePng,afterPng,signature:JSON.parse(original)};
   },touch);
   assert.notEqual(paired.oldHash,paired.newHash);assert.notEqual(paired.before.hash,paired.after.hash);
   assert.deepEqual(paired.repeat,[paired.before.hash,paired.after.hash],'frozen real frames repeat exactly');
   for(const field of ['draws','tris','geo','tex','programs'])assert.equal(paired.before[field],paired.after[field],field);
   assert.ok(paired.changed>100,'visible masonry difference');
   assert.equal(paired.map.width,256);assert.equal(paired.map.height,256);
   const {beforePng,afterPng,...report}=paired;
   for(const [n,png] of [['before',beforePng],['after',afterPng]])writeFileSync(out+'/'+label+'-'+n+'.png',Buffer.from(png,'base64'));
   writeFileSync(out+'/'+label+'-pair.json',JSON.stringify(report,null,2));
   // Native walk along the original safe centerline to the existing door prompt.
   const stage=await page.evaluate(async()=>{const T=await import('three'),b=__emberBarBuilding,c=__city;const p=new T.Vector3(0,0,b.lot.d/2+7).applyMatrix4(b.group.matrixWorld),d=b.door;const clear=!c.colliders.some(o=>o.r>0&&Math.hypot(o.x-p.x,o.z-p.z)<o.r+.65);if(!clear||c.isCitySurfaceWet(p.x,p.z))throw Error('door approach start unavailable');if(!__walkTo(p.x,p.z,{x:d.x,z:d.z}))throw Error('walk staging unavailable');c.input.yp.yaw=Math.atan2(p.x-d.x,p.z-d.z);return {start:[p.x,p.z],door:[d.x,d.z]};});
   await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const reached=stage=>{const p=__city.P.pos;return __city.P.onGround&&Math.hypot(p.x-stage.start[0],p.z-stage.start[1])>1.8&&document.querySelector('#prompt')?.textContent.includes('Enter THE EMBER BAR');};
   if(touch){
    const b=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-25}]});await page.waitForFunction(reached,stage,{timeout:65000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   }else{await page.keyboard.down('w');try{await page.waitForFunction(reached,stage,{timeout:65000});}finally{await page.keyboard.up('w');}}
   const final=await page.evaluate(()=>({position:__city.P.pos.toArray(),ground:__city.P.onGround,prompt:document.querySelector('#prompt')?.textContent}));
   assert.ok(final.ground);assert.match(final.prompt,/Enter THE EMBER BAR/);
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log(JSON.stringify({label,changed:paired.changed,max:paired.max,stats:paired.stats,draws:paired.before.draws,tris:paired.before.tris,map:paired.map,hashes:paired.repeat,stage,final,errors,writes,blockedAnalytics}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

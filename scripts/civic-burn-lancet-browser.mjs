// Actual XRPL BURN Pyretheum. Freeze one city scene and toggle only its
// upper-lancet shader uniform, then prove ordinary grounded entry approach.
// Local checked-in market data, no provider calls, no purchase/entry actions.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8688').origin;
const out=process.env.BURN_LANCET_SHOTS||'burn-lancet-output';mkdirSync(out,{recursive:true});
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
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&shot=1&debug=1&weather=clear&tod=.85&burnlancets=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&__city.N.BURN.mausoleumMat?.uniforms.upperLancets?.value===1&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   await page.evaluate(()=>{const e=document.getElementById('tod');document.getElementById('todCycle').checked=false;e.value='.85';e.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.waitForFunction(()=>Math.abs(__city.U.day.value-.85)<.001,null,{timeout:45000});
   const start=await page.evaluate(()=>{const c=__city,n=c.N.BURN,a=Math.PI*3/8,dx=Math.cos(a),dz=Math.sin(a),r=n.w*1.85,x=n.pos.x+dx*r,z=n.pos.z+dz*r;const ok=Array.from({length:8},(_,i)=>({x:x-dx*i*.5,z:z-dz*i*.5})).every(p=>!c.isCitySurfaceWet(p.x,p.z)&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.8));if(!ok||!__walkTo(x,z,n.pos))throw Error('actual BURN approach stage unavailable');return c.P.pos.toArray();});
   await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const paired=await page.evaluate(async touch=>{
    const c=__city,n=c.N.BURN,m=n.mausoleumMat,root=n.group;
    if(m.uniforms.upperLancets.value!==1||m.uniforms.entryDetail.value!==1)throw Error('active BURN material missing');
    const T=await import('three'),[fx,fz]=m.uniforms.entranceDir.value.toArray(),sy=m.uniforms.artScale.value.y,sxz=m.uniforms.artScale.value.x,baseH=m.uniforms.baseH.value;
    if(!Number.isFinite(baseH)||!(sy>0)||!(sxz>0))throw Error('invalid actual tower scale');
    const focusY=n.pos.y+(baseH+Math.min(11,n.h*.15))*sy;
    c.orbit.minDistance=1;c.orbit.autoRotate=false;c.orbit.target.set(n.pos.x+fx*n.w*.55*sxz,focusY,n.pos.z+fz*n.w*.55*sxz);
    const r=n.w*(touch?2.35:2.55)*sxz;
    c.C.position.set(n.pos.x+fx*r,focusY+1.2,n.pos.z+fz*r);c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
    const hash=a=>{let h=2166136261;for(const v of a)h=Math.imul(h^v,16777619);return h>>>0;};
    const hashArray=a=>hash(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    const meshSig=o=>({name:o.name,id:o.geometry.id,attrs:Object.entries(o.geometry.attributes).map(([k,a])=>[k,a.count,hashArray(a.array)]),index:o.geometry.index?hashArray(o.geometry.index.array):null,material:o.material.id,position:o.position.toArray(),rotation:o.rotation.toArray().slice(0,3),scale:o.scale.toArray()});
    const sig=()=>JSON.stringify({token:{name:n.name,key:n.key,pos:n.pos.toArray(),w:n.w,h:n.h,tvl:n.tvl,volume:n.vol24h,lockedShare:n.lockedShare,price:n.price_xrp},nodeKeys:c.E.nodes.map(o=>[o.key,o.name,o.pos.toArray(),o.w,o.h]),amm:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.lockedShare]),root:root.position.toArray(),scale:root.scale.toArray(),seg0:n.seg0,body:root.children.filter(o=>o.isMesh).map(meshSig),colliders:c.colliders.filter(o=>Math.hypot(o.x-n.pos.x,o.z-n.pos.z)<n.w*3).map(o=>[o.x,o.z,o.r,o.h]),camera:c.C.position.toArray(),target:c.orbit.target.toArray(),p:m.uniforms.entryDetail.value,ashlar:Object.keys(m.defines),maps:[m.uniforms.whiteStone.value.id,m.uniforms.darkStone.value.id,m.uniforms.plaque.value.id,m.uniforms.entryRelief.value.id],samples:Array.from({length:9},(_,i)=>{const a=Math.PI*3/8,r=n.w*1.85-i*.4,x=n.pos.x+Math.cos(a)*r,z=n.pos.z+Math.sin(a)*r;return [x,z,c.groundAt(x,z,3),c.isCitySurfaceWet(x,z)]})});
    const original=sig(),gl=c.R.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const draw=(on,save=false)=>{m.uniforms.upperLancets.value=on?1:0;gl.finish();c.R.info.reset();c.comp.render();gl.finish();const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();return {hash:hash(pixels),draws:c.R.info.render.calls,tris:c.R.info.render.triangles,geo:c.R.info.memory.geometries,tex:c.R.info.memory.textures,programs:c.R.info.programs.length,pixels:save?pixels:null,png:save?c.R.domElement.toDataURL('image/png').split(',')[1]:null};};
    draw(false);draw(true);const before=draw(false,true),after=draw(true,true),againBefore=draw(false),againAfter=draw(true);
    let changed=0,max=0;for(let i=0;i<before.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(before.pixels[i+k]-after.pixels[i+k])));if(d){changed++;max=Math.max(max,d);}}
    if(sig()!==original)throw Error('actual BURN geometry/placement/token/AMM/collider signature changed');
    const {pixels:bp,png:beforePng,...bStats}=before,{pixels:ap,png:afterPng,...aStats}=after;
    // Negative scope: existing ground-level door/cornice/plaque framing.
    // Same actual scene, camera framed at entrance; no upper geometry visible.
    c.orbit.target.set(n.pos.x,7.6,n.pos.z);c.C.position.set(n.pos.x+fx*n.w*(touch?3.1:2.55),3.55,n.pos.z+fz*n.w*(touch?3.1:2.55));c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
    const entryBefore=draw(false,true),entryAfter=draw(true,true);
    let entryChanged=0,entryMax=0;for(let i=0;i<entryBefore.pixels.length;i+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(entryBefore.pixels[i+k]-entryAfter.pixels[i+k])));if(d){entryChanged++;entryMax=Math.max(entryMax,d);}}
    return {dimensions:{w:n.w,h:n.h,baseH,sy,sxz},bodyMeshes:root.children.filter(o=>o.material===m).length,before:bStats,after:aStats,repeat:[againBefore.hash,againAfter.hash],changed,max,beforePng,afterPng,entryBeforePng:entryBefore.png,entryAfterPng:entryAfter.png,entryChanged,entryMax,signature:JSON.parse(original)};
   },touch);
   const {beforePng,afterPng,entryBeforePng,entryAfterPng,...report}=paired;
   for(const [n,png] of [['before',beforePng],['after',afterPng],['entry-before',entryBeforePng],['entry-after',entryAfterPng]])writeFileSync(out+'/'+label+'-'+n+'.png',Buffer.from(png,'base64'));
   writeFileSync(out+'/'+label+'-pair.json',JSON.stringify(report,null,2));
   assert.ok(paired.bodyMeshes>=2);assert.notEqual(paired.before.hash,paired.after.hash);assert.deepEqual(paired.repeat,[paired.before.hash,paired.after.hash]);
   for(const field of ['draws','tris','geo','tex','programs'])assert.equal(paired.before[field],paired.after[field],field);
   assert.ok(paired.changed>500,'upper lancet visible');
   // Re-stage player and use actual W/touch to reach original entrance prompt.
   await page.evaluate(s=>{const c=__city,n=c.N.BURN;if(!__walkTo(s[0],s[2],n.pos))throw Error('restage failed');c.input.yp.yaw=Math.atan2(s[0]-n.pos.x,s[2]-n.pos.z);},start);
   await page.waitForFunction(()=>__city.P.onGround&&__burnMode()==='explore'&&!__exploreLock?.(),null,{timeout:45000});
   const reached=s=>{const c=__city,n=c.N.BURN,p=c.P.pos;return c.P.onGround&&Math.hypot(p.x-s[0],p.z-s[2])>2.2&&Math.hypot(p.x-n.pos.x,p.z-n.pos.z)>n.coll.r+.3&&c.P.near?.label==='Enter PYRETHEUM';};
   if(touch){const b=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reached,start,{timeout:65000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
   else{await page.keyboard.down('w');try{await page.waitForFunction(reached,start,{timeout:65000});}finally{await page.keyboard.up('w');}}
   const final=await page.evaluate(()=>({pos:__city.P.pos.toArray(),ground:__city.P.onGround,prompt:__city.P.near?.label}));
   assert.ok(final.ground);assert.equal(final.prompt,'Enter PYRETHEUM');assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   console.log(JSON.stringify({label,dimensions:paired.dimensions,bodyMeshes:paired.bodyMeshes,changed:paired.changed,max:paired.max,entryChanged:paired.entryChanged,entryMax:paired.entryMax,draws:paired.before.draws,tris:paired.before.tris,repeat:paired.repeat,start,final,errors,writes,blockedAnalytics}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

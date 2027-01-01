// Actual unflagged FUSE Copper Crucible and KYC3 Aviary Court, paired rollback.
// Cold contexts use same actual archived public 70-node production snapshot/camera/time.
// No mocked gameplay or deposited assets. One active WebGL context at a time;
// same-frame visible/hidden hero ABBA readbacks per cold context, software only.
// BURN, IMM, XRPyro and IMG retain their adopted ordinary defaults in both cases.
// Both new districts actually exist in the archived public fixture and are minor; their old shapes remain intact.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.ECOSYSTEM_PAIR_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('./fixtures/ecosystem-memorials-live-2026-12-31'+p,import.meta.url))]));
const sourceHashes={'/data.js':'e5a27a1a749a5f9eb80d619c679ba0e59cb1840b5cfaa671ff40699e7637e17a','/launchpad.js':'c5b12d0f79f4a763d39152a2f6e68d1fb6ac6435d39c83c8ee1bd1da28d0b331','/burned.js':'3358bd472667f3c62d357f0e4f8a71f5a8a7e4c67fb0f2027065e83776997bc1'};
for(const [name,data] of snapshots)assert.equal(createHash('sha256').update(data).digest('hex'),sourceHashes[name],'Exact captured public source bytes');
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium',false],['phone',390,844,true,'low',true]];
const configs=devices.filter(v=>!process.env.ECOSYSTEM_PAIR_DEVICE||process.env.ECOSYSTEM_PAIR_DEVICE.split(',').includes(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base||!['GET','HEAD','OPTIONS'].includes(r.request().method()))return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[],assetRequests=[];p.on('request',r=>{if(r.url().includes('/assets/mausoleum/'))assetRequests.push(new URL(r.url()).pathname)});p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',notrack:'1',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
 const url=base+'/?'+params;
 const ready=()=>p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 await p.goto(url,{waitUntil:'domcontentloaded',timeout:180000});await ready();
 return {p,ctx,faults,ready,url,assetRequests};
}
async function dayAt(p,d,expected){
 await p.evaluate(d=>document.getElementById('tod').value=d,d);
 await p.waitForFunction(({d,expected})=>{const c=window.__city,b=c.bloom;return c.U.day.value===d&&Math.abs(b.threshold-expected)<1e-7&&Math.abs(b.highPassUniforms.luminosityThreshold.value-expected)<1e-7&&c.U.storm.value===0},{d,expected},{timeout:30000});
}

function worldSig(){const c=window.__city,point=p=>p.toArray();const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};const geo=o=>o?.geometry?[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,o.geometry.index?.count??o.geometry.attributes.position.count]:null;const n=c.N.BURN;
 const nodes=c.E.nodes.map(o=>[o.name,o.key,o.w,o.h,o.top,o.tier,o.grade,o.pencil,o.lockedShare,o.price_xrp,o.mc,o.tvl,o.vol24h,o.col.getHex(),point(o.pos),o.seg0,geo(o.hit),point(o.hit.position),c.pick.includes(o.hit)&&o.hit.userData.node===o]);const otherHero=c.E.nodes.filter(o=>!['FUSE','KYC3'].includes(o.name)).map(o=>[o.name,o.group?.children.filter(m=>m.userData.hero&&m.geometry).map(m=>[m.type,geo(m),m.material?.type,m.material?.color?.getHex(),m.material?.uniforms?.c?.value?.getHex(),point(m.position),point(m.scale)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);const bridges=c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,b.act,b.actCol.getHex(),geo(b.solid),geo(b.core),b.solid.material.color.getHex(),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]);const masks=[];for(const t of [c.N.BURN,c.N.IMM,c.N.XRPyro,c.N.IMG,c.N.RACC,c.N.FUSE,c.N.KYC3])for(let i=0;i<16;i++)for(const r of [t.w*.8,t.w*1.1,t.w*1.85,t.distR]){const x=t.pos.x+Math.cos(i*Math.PI/8)*r,z=t.pos.z+Math.sin(i*Math.PI/8)*r;masks.push([c.groundAt(x,z,0),window.__onRoad(x,z),c.isCitySurfaceWet(x,z)]);}const gold=c.S.getObjectByName('AMM verified permanent LP gold core'),goldCore=gold?Object.fromEntries(Object.entries(gold.geometry.attributes).map(([k,a])=>[k,hash(a.array)])):null,goldShares=gold?[...new Set(gold.geometry.attributes.gShare.array)]:[];
 const fire=c.E.nodes.filter(o=>o.th.fire).map(o=>{const get=name=>o.group.getObjectByName('District fire '+name),plume=get('plume'),embers=get('embers'),light=get('light'),shell=get('sheath');const particle=m=>[m.geometry.attributes.position.count,point(m.position),m.material.size,m.material.color.getHex(),m.material.blending,m.material.opacity];return [o.name,o.th.fire,particle(plume),particle(embers),[point(light.position),light.color.getHex(),light.distance,light.decay],shell?[geo(shell),point(shell.position),shell.material.uniforms.fireOpacity.value]:null];});return {nodes,otherHero,bridges,goldCore,goldShares,fire,masks,colliders:c.colliders.map(q=>[q.x,q.z,q.r,q.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]),passes:c.comp.passes.map(p=>p.constructor.name),tier:c.TIER,precision:c.RT_BYTE,bloom:[c.bloom.enabled,c.bloom.radius,c.bloom.strength,c.bloom.threshold],ground:c.S.children.filter(o=>o.material?.uniforms?.zones).map(geo)};}
async function artState(p,token){return p.evaluate(token=>{
 const c=window.__city,n=c.N[token],m=n.mausoleumMat,burn=c.N.BURN.mausoleumMat;
 const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
 const hero=n.group.children.filter(o=>o.userData.hero&&o.geometry);
 const signatureRing=hero.filter(o=>o.geometry.type==='RingGeometry'||o.material?.color?.getHex()===0xdde8ff).map(o=>({p:o.position.toArray(),s:o.scale.toArray(),v:hash(o.geometry.attributes.position.array),index:o.geometry.index?hash(o.geometry.index.array):null,color:o.material.color.getHex(),emissive:o.material.emissive?.getHex()}));
 const trim=m?hero.filter(o=>o.material?.map===m.uniforms.whiteStone.value||o.material?.map===m.uniforms.darkStone.value).map(o=>({type:o.material.type,batch:o.userData.batched||0,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3,color:o.material.color.getHex()})):[];
 const body=m?hero.filter(o=>o.material===m):[];
 const maps=m?[m.uniforms.whiteStone.value,m.uniforms.darkStone.value,m.uniforms.plaque.value].map(t=>[t.image.width,t.image.height]):null;
 const sameMaps=!!m&&m.uniforms.whiteStone.value===burn.uniforms.whiteStone.value&&m.uniforms.darkStone.value===burn.uniforms.darkStone.value&&m.uniforms.plaque.value!==burn.uniforms.plaque.value;
 const beforeAllOther=c.E.nodes.filter(o=>!['FUSE','KYC3'].includes(o.name)&&o.mausoleumMat).map(o=>({name:o.name,defines:o.mausoleumMat.defines,accent:o.mausoleumMat.uniforms.accent.value.getHex()}));
 return {key:n.key,grade:n.grade,pencil:n.pencil,minor:!!n.minor,body:body.length,enabled:!!m,style:m?.defines,accent:m?.uniforms.accent.value.getHex(),shared:sameMaps,textures:maps,trim,signatureRing,bodyBounds:[n.w,n.h,n.top,n.coll.r,n.coll.h],heroTriangles:hero.reduce((v,x)=>v+(x.geometry.index?.count??x.geometry.attributes.position.count)/(x.isLineSegments?2:3),0),otherProfiles:beforeAllOther};
},token);}
async function view(p,{token,name,day,save=false,perf=0,phaseCheck=false}){await p.bringToFront();await dayAt(p,day,cityBloomThreshold(day));return p.evaluate(({token,name,save,perf,phaseCheck})=>{const c=window.__city,n=c.N[token],oldRatio=c.R.getPixelRatio(),oldComposerRatio=c.comp._pixelRatio,gl=c.R.getContext(),oldBuffer=[gl.drawingBufferWidth,gl.drawingBufferHeight],match=name==='facade'||name==='far',fixedRatio=1,changeMatched=match&&(oldRatio!==fixedRatio||oldComposerRatio!==fixedRatio);
 // In the genuine cold city contexts the emergency low-FPS fallback may
 // independently reduce render resolution. The facade comparison is a
 // same-camera, same-size optical readback, not a test of adaptive quality.
 // Pin only its synchronous draws to the requested 1× device buffer and
 // restore the live renderer/composer ratio before movement/perf testing.
 if(changeMatched){c.R.setPixelRatio(fixedRatio);c.comp.setPixelRatio(fixedRatio);}
 try{
 const g=c.R.getContext(),canvas=c.R.domElement,w=g.drawingBufferWidth,h=g.drawingBufferHeight;const step=Math.PI*2/n.seg0.sides,offset=n.seg0.sides===4?Math.PI/4:0,bearing=Math.atan2(-n.pos.x,-n.pos.z),faceIndex=Math.round((bearing-offset)/step-.5),face=(faceIndex+.5)*step+offset,dx=Math.sin(face),dz=Math.cos(face);let cam,tgt;if(name==='near'){cam=[n.pos.x+dx*n.w*2.08,3.3,n.pos.z+dz*n.w*2.08];tgt=[n.pos.x,4.9,n.pos.z];}else if(name==='facade'){const range=n.w*(h>w?3.4:2.8);cam=[n.pos.x+dx*range,3.4,n.pos.z+dz*range];tgt=[n.pos.x,Math.min(9,n.seg0.sh*.57),n.pos.z];}else if(name==='mid'){cam=[n.pos.x+dx*n.w*5.9,n.h*.27,n.pos.z+dz*n.w*5.9];tgt=[n.pos.x,n.h*.30,n.pos.z];}else{cam=[n.pos.x+dx*n.w*15,n.h*.78,n.pos.z+dz*n.w*15];tgt=[n.pos.x,n.top*.52,n.pos.z];}c.orbit.target.set(...tgt);c.C.position.set(...cam);c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);const stats=[],hiddenStats=[];function read(full){g.finish();c.R.info.reset();const t=performance.now();c.comp.render();const pixels=new Uint8Array(full?w*h*4:4);g.readPixels(0,0,full?w:1,full?h:1,g.RGBA,g.UNSIGNED_BYTE,pixels);g.finish();return {ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,pixels};}const a=read(true),image=save?canvas.toDataURL('image/jpeg',.87).split(',')[1]:null;const hero=n.group.children.filter(o=>o.userData.hero),oldVisible=hero.map(o=>o.visible);let hidden;try{hero.forEach(o=>o.visible=false);hidden=read(false);}finally{hero.forEach((o,i)=>o.visible=oldVisible[i]);}let hash=2166136261;for(const x of a.pixels)hash=Math.imul(hash^x,16777619);let sum=0,sq=0,k=0;for(let y=Math.floor(h*.16);y<h*.87;y+=2)for(let x=Math.floor(w*.20);x<w*.80;x+=2){const i=4*(y*w+x),v=.213*a.pixels[i]+.715*a.pixels[i+1]+.072*a.pixels[i+2];sum+=v;sq+=v*v;k++;}const faceCorners=[];for(const u of [-n.w*.27,n.w*.27])for(const y of [.9,Math.min(9.0,n.seg0.sh*.70)]){const radius=(n.seg0.cw+(n.seg0.top-n.seg0.cw)*y/n.seg0.sh)*Math.cos(Math.PI/n.seg0.sides)+.01;const q=n.group.localToWorld(n.pos.clone().set(u*dz+dx*radius,y,-u*dx+dz*radius)).project(c.C);faceCorners.push([(q.x*.5+.5)*w,(q.y*.5+.5)*h]);}
 const box=[Math.max(0,Math.floor(Math.min(...faceCorners.map(p=>p[0])))),Math.max(0,Math.floor(Math.min(...faceCorners.map(p=>p[1])))),Math.min(w-1,Math.ceil(Math.max(...faceCorners.map(p=>p[0])))),Math.min(h-1,Math.ceil(Math.max(...faceCorners.map(p=>p[1]))))];let rn=0,rsum=0,rhash=2166136261;
 for(let y=box[1];y<=box[3];y+=2)for(let x=box[0];x<=box[2];x+=2){const i=4*(y*w+x);for(let j=0;j<3;j++)rhash=Math.imul(rhash^a.pixels[i+j],16777619);rsum+=.213*a.pixels[i]+.715*a.pixels[i+1]+.072*a.pixels[i+2];rn++;}
 const facade={box,n:rn,mean:rsum/Math.max(1,rn),hash:rhash>>>0};
 // Keep the native live read above. At the matched low-quality night view,
 // sample the same framebuffer across deliberately different fire phases,
 // with no changes to geometry, weather or camera. Restore the live clock.
 const phaseLuminance=[];
 if(phaseCheck){const oldT=c.U.t.value;try{
  for(const t of [0,.22,.28,.34,3,4]){
   c.U.t.value=t;const r=read(true);let sum=0,sq=0,n=0;
   for(let y=box[1];y<=box[3];y+=2)for(let x=box[0];x<=box[2];x+=2){const i=4*(y*w+x);const v=.213*r.pixels[i]+.715*r.pixels[i+1]+.072*r.pixels[i+2];sum+=v;sq+=v*v;n++;}
   phaseLuminance.push({t,mean:sum/n,contrast:Math.sqrt(Math.max(0,sq/n-(sum/n)**2)),draws:r.draws,tris:r.tris});
  }
 }finally{c.U.t.value=oldT;}}
 if(perf){try{for(const visible of [true,false,false,true,false,true,true,false]){hero.forEach((o,i)=>o.visible=visible&&oldVisible[i]);read(false);for(let i=0;i<2;i++){const r=read(false);delete r.pixels;(visible?stats:hiddenStats).push(r);}}}finally{hero.forEach((o,i)=>o.visible=oldVisible[i]);}}return {hash:hash>>>0,mean:sum/k,contrast:Math.sqrt(Math.max(0,sq/k-(sum/k)**2)),draws:a.draws,tris:a.tris,heroDraws:a.draws-hidden.draws,heroTris:a.tris-hidden.tris,withoutHero:[hidden.draws,hidden.tris],camera:c.C.position.toArray(),target:c.orbit.target.toArray(),day:c.U.day.value,threshold:c.bloom.threshold,precision:c.RT_BYTE,framebuffer:[w,h],priorFramebuffer:oldBuffer,priorRatio:oldRatio,measurementRatio:c.R.getPixelRatio(),facade,phaseLuminance,stats,hiddenStats,image};}finally{if(changeMatched){c.R.setPixelRatio(oldRatio);c.comp.setPixelRatio(oldComposerRatio);}if(c.R.getPixelRatio()!==oldRatio||c.comp._pixelRatio!==oldComposerRatio||gl.drawingBufferWidth!==oldBuffer[0]||gl.drawingBufferHeight!==oldBuffer[1])throw Error("native render ratio/buffer was not restored");}},{token,name,save,perf,phaseCheck});}
async function inspect(p,ctx,mobile,w,h,token,shot=null){await p.bringToFront();const start=await p.evaluate(token=>{const c=window.__city,n=c.N[token],step=Math.PI*2/n.seg0.sides,offset=n.seg0.sides===4?Math.PI/4:0,bearing=Math.atan2(-n.pos.x,-n.pos.z),faceIndex=Math.round((bearing-offset)/step-.5),face=(faceIndex+.5)*step+offset,dx=Math.sin(face),dz=Math.cos(face),r=n.w*2.15;let arrival=null;for(const d of [0,.35,-.35,.70,-.70,Math.PI/2,-Math.PI/2,Math.PI]){const dx=Math.sin(face+d),dz=Math.cos(face+d),x=n.pos.x+dx*r,z=n.pos.z+dz*r;const ok=Array.from({length:7},(_,i)=>({x:x-dx*i*.42,z:z-dz*i*.42})).every(p=>!c.isCitySurfaceWet(p.x,p.z)&&Math.abs(c.groundAt(p.x,p.z,0))<.12&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.8));if(ok){arrival={x,z};break;}}if(!arrival||!window.__walkTo(arrival.x,arrival.z,n.pos))throw Error('native ecosystem dry approach not clear');return c.P.pos.toArray();},token);await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const near=({a,t})=>{const c=window.__city,n=c.N[t],p=c.P.pos;return Math.hypot(p.x-a[0],p.z-a[2])>1.8&&Math.hypot(p.x-n.pos.x,p.z-n.pos.z)>n.coll.r+.3&&c.P.near?.label==='Inspect '+t+' tower';};if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.x+joy.width<=w&&joy.y>=0&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(near,{a:start,t:token},{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(near,{a:start,t:token},{timeout:30000});}finally{await p.keyboard.up('KeyW');}}await p.waitForFunction(t=>window.__city.P.near?.label==='Inspect '+t+' tower',token);const pos=await p.evaluate(()=>window.__city.P.pos.toArray());if(shot)await p.screenshot({path:shot+'-approach.png'});if(mobile){assert.ok(await p.locator('#tUse').isVisible());await p.locator('#tUse').tap();}else await p.keyboard.press('KeyE');await p.waitForFunction(t=>{const e=document.getElementById('info');return getComputedStyle(e).display==='block'&&e.innerText.includes(t)&&/TVL/i.test(e.innerText)&&!window.__burnTowerOpen;},token,{timeout:30000});const label=await p.locator('#info').innerText();assert.ok(label.includes(token));if(shot)await p.screenshot({path:shot+'-inspect.png'});await p.locator('#info .x').click();await p.waitForFunction(()=>getComputedStyle(document.getElementById('info')).display==='none');const exit=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(exit[0]-pos[0],exit[2]-pos[2])<.6,'existing inspector returns to same exterior');return {start,pos,exit};}



const marbleAssets=['/assets/mausoleum/marble003-color.webp','/assets/mausoleum/marble006-color.webp'];
const tokens=[['FUSE','rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt-4655534500000000000000000000000000000000','FUSE_CRUCIBLE',0xf39a55],['KYC3','rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000','KYC3_AVIARY',0xdcb66d]];
try {
 for(const config of configs){
  const [name,w,h,mobile]=config,views=new Map();
  let original=null;
  for(const enabled of [false,true]){
   const mode=enabled?'default':'rollback',{p,ctx,faults,assetRequests}=await boot(config,enabled?{}:{fusemausoleum:'0',kyc3mausoleum:'0'});
   try{
    const state=await p.evaluate(worldSig),arts=new Map();
    const admission=await p.evaluate(()=>__city.E.nodes.filter(n=>n.mausoleumMat).map(n=>n.name).sort());
    assert.deepEqual(admission,enabled?['BURN','FUSE','IMG','IMM','KYC3','RACC','XRPyro']:['BURN','IMG','IMM','RACC','XRPyro']);
    assert.deepEqual([...assetRequests].sort(),marbleAssets);
    if(enabled)assert.deepEqual(state,original.state,'Every non-target rendering, all exact ledger data, collision, roads, ground, AMMs, fire, lock and original pick identities remain unchanged');
    for(const [token,key,define,accent] of tokens){
     const a=await artState(p,token);arts.set(token,a);
     assert.equal(a.key,key);assert.equal(a.enabled,enabled);assert.ok(a.minor,'actual existing minor district, no fake core plot');
     assert.ok(a.signatureRing.length>=1,'original pad/antenna retained');
     if(enabled){
      const old=original.arts.get(token);
      assert.deepEqual(a.otherProfiles,old.otherProfiles);assert.deepEqual(a.signatureRing,old.signatureRing);assert.deepEqual(a.bodyBounds,old.bodyBounds);assert.equal(a.grade,old.grade);
      assert.equal(a.body,2);assert.equal(a.accent,accent);assert.deepEqual(a.style,{[define]:''});
      assert.ok(a.shared);assert.deepEqual(a.textures,[[512,512],[512,512],[512,128]]);
      assert.equal(a.trim.length,2,'minor grade retains existing cornice/plinth only; no large new geometry');
      assert.ok(a.trim.every(t=>t.type===(mobile?'MeshLambertMaterial':'MeshStandardMaterial')));
      assert.ok(a.heroTriangles-old.heroTriangles<1600,'minor grade retained envelope and triangle budget');
     }
     console.log('native ecosystem art',name,mode,token,JSON.stringify(a));
     for(const [day,v] of [[1,'facade'],[0,'facade'],[1,'far']]){
      const r=await view(p,{token,name:v,day,save:!!shots});assert.deepEqual(r.framebuffer,[w,h]);const id=token+':'+day+':'+v;
      if(enabled){
       const old=views.get(id);for(const k of ['camera','target','precision','threshold','framebuffer'])assert.deepEqual(old[k],r[k]);
       assert.notEqual(old.hash,r.hash);assert.ok(r.heroDraws<=old.heroDraws+3&&r.heroTris<=old.heroTris+1600,'bounded minor monument');
       if(v==='facade')assert.ok(r.facade.mean>20&&r.facade.n>200&&r.contrast>10,'actual architectural masonry visible in day and night');
      }else views.set(id,r);
      if(r.image&&shots)writeFileSync(shots+'/'+name+'-'+token+'-'+mode+'-'+day+'-'+v+'.jpg',Buffer.from(r.image,'base64'));delete r.image;
      console.log('native ecosystem view',name,mode,token,day,v,JSON.stringify(r));
     }
     if(enabled)console.log('actual native inspect/return',name,token,JSON.stringify(await inspect(p,ctx,mobile,w,h,token,shots?shots+'/'+name+'-'+token:null)));
    }
    if(!enabled)original={state,arts};
    assert.deepEqual(faults,[]);
    console.log('native ecosystem PASS',name,mode);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}

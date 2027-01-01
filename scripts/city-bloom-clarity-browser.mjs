// Public XRPL entry, real composer and real scene, pinned offline snapshot.
// Cold original rollback and normal default; same-context comparisons isolate
// bloom from traffic/weather/tower animation. Verified lock fixture separate.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.CLARITY_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
// Auto chooses the device's real reported capabilities at boot. Hosted CI's
// phone emulator can report four CPU cores, legitimately selecting low. Pin
// only the test navigator hardware profile on both cold auto comparisons;
// leave the production auto selector and actual SwiftShader renderer running.
const autoMedium=Object.freeze({cores:8,memory:8,tier:'medium'});
const autoLow=Object.freeze({cores:4,memory:2,tier:'low'});
const devices=[['desktop-auto',960,640,false,'',false,autoMedium],['phone-low-byte',390,844,true,'low',true],['desktop-high',960,640,false,'high',false],['phone-auto-byte',390,844,true,'',true,autoMedium],['phone-high-byte',390,844,true,'high',true]];
const lowAutoDevice=['phone-auto-low-byte',390,844,true,'',true,autoLow];
const selected=name=>!process.env.CLARITY_DEVICE||process.env.CLARITY_DEVICE.split(',').includes(name);
const configs=devices.filter(v=>selected(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte,hardware]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(hardware=>{
  let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};
  if(hardware){
   Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>hardware.cores});
   Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>hardware.memory});
  }
 },hardware||null);
 const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
 const url=base+'/?'+params;
 const ready=()=>p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 await p.goto(url,{waitUntil:'domcontentloaded'});await ready();
 return {p,ctx,faults,ready,url};
}
async function assertQuality(p,config){
 const [name,,,mobile,q,byte,hardware]=config;
 const receipt=await p.evaluate(()=>{
  const c=window.__city,g=c.R.getContext(),ext=g.getExtension('WEBGL_debug_renderer_info');
  return {query:new URL(location.href).searchParams.get('q'),preference:document.getElementById('quality').value,info:document.getElementById('qInfo').textContent,tier:c.TIER,mobile:c.MOBILE,byte:c.RT_BYTE,cores:navigator.hardwareConcurrency,memory:navigator.deviceMemory,renderer:String(g.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:g.RENDERER))};
 });
 assert.equal(receipt.mobile,mobile);assert.equal(receipt.byte,byte);
 assert.equal(receipt.query,q||null);assert.equal(receipt.preference,q||'auto');
 assert.equal(receipt.tier,q||hardware.tier);
 if(hardware){
  assert.equal(receipt.cores,hardware.cores);assert.equal(receipt.memory,hardware.memory);
  assert.equal(receipt.info,'auto → '+hardware.tier);
  if(!mobile)assert.match(receipt.renderer,/swiftshader|llvmpipe|softpipe|software|basic render/i,'desktop actual software renderer selects auto medium');
 }
 console.log('actual quality',name,JSON.stringify(receipt));
 return receipt.tier;
}
async function dayAt(p,d,expected){
 await p.evaluate(d=>document.getElementById('tod').value=d,d);
 await p.waitForFunction(({d,expected})=>{const c=window.__city,b=c.bloom;return c.U.day.value===d&&Math.abs(b.threshold-expected)<1e-7&&Math.abs(b.highPassUniforms.luminosityThreshold.value-expected)<1e-7&&c.U.storm.value===0},{d,expected},{timeout:30000});
}
function worldSig(){const c=window.__city,point=p=>p.toArray().map(x=>+x.toFixed(7));
 const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
 const geo=o=>o?.geometry?[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,(o.geometry.index?.count??o.geometry.attributes.position.count)/3]:null;
 const gold=c.S.getObjectByName('AMM verified permanent LP gold core');
 return {tier:c.TIER,byte:c.RT_BYTE,exposure:c.R.toneMappingExposure,fog:c.S.fog.density,fogColor:point(c.S.fog.color),bloom:{enabled:c.bloom.enabled,radius:c.bloom.radius,strength:c.bloom.strength,bright:[c.bloom.renderTargetBright.width,c.bloom.renderTargetBright.height],comp:[c.comp.readBuffer.width,c.comp.readBuffer.height]},passes:c.comp.passes.map(p=>p.constructor.name),lights:c.S.children.filter(o=>o.isLight).map(o=>[o.type,o.color?.getHex(),o.intensity,point(o.position)]).filter(o=>o[0]!=='PointLight'),nodes:c.E.nodes.map(n=>[n.name,n.h,n.w,n.tier,n.grade,n.price_xrp,n.mc,n.tvl,n.pro24h,n.vol24h,n.holders,n.active,n.lockedShare,n.col.getHex(),point(n.pos),geo(n.hit),point(n.hit.position),c.pick.includes(n.hit)&&n.hit.userData.node===n]),colliders:c.colliders.map(o=>[o.x,o.z,o.r,o.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]),pools:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,b.act,b.actCol.getHex(),geo(b.solid),geo(b.core),b.solid.material.color.getHex(),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]),gold:{geometry:geo(gold),shares:hash(gold.geometry.attributes.gShare.array),verified:[...new Set(gold.geometry.attributes.gShare.array)],shader:gold.material.fragmentShader}};
}
async function capture(p,{view,mobile,day,save,pair=false,perf=false}){
 return p.evaluate(({view,mobile,day,save,pair,perf})=>{
  const c=window.__city,b=c.bloom,g=c.R.getContext(),canvas=c.R.domElement;
  if(view==='street'){const j=window.__roadJ.filter(j=>j.ring.r===62&&j.ring.c===c.N.XRP.pos).sort((a,b)=>a.x-b.x||a.z-b.z)[0];c.orbit.target.set(j.x+j.dx*4,1,j.z+j.dz*4);c.C.position.set(j.x+j.dx*(mobile?18:12)-j.dz*(mobile?3:4),mobile?4.6:4.2,j.z+j.dz*(mobile?18:12)+j.dx*(mobile?3:4));}
  else{c.orbit.target.set(0,43,-175);c.C.position.set(-112,69,-85);}
  c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);
  const settings={threshold:b.threshold,actual:b.highPassUniforms.luminosityThreshold.value,radius:b.radius,strength:b.strength,enabled:b.enabled,exposure:c.R.toneMappingExposure,fog:c.S.fog.density,fogColor:c.S.fog.color.toArray(),day:c.U.day.value,storm:c.U.storm.value,cam:c.C.position.toArray(),target:c.orbit.target.toArray(),pr:c.R.getPixelRatio()};
  const images=[],records=[],w=g.drawingBufferWidth,h=g.drawingBufferHeight,pixels=new Uint8Array(w*h*4);
  function read(label,threshold,image=true){
   b.threshold=threshold;g.finish();c.R.info.reset();const t=window.performance.now();c.comp.render();g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,pixels);g.finish();const ms=window.performance.now()-t;
   let hash=2166136261;for(const x of pixels)hash=Math.imul(hash^x,16777619);
   function metric(roi){const values=[],N={brightNeutral:0,bright:0,dark:0,colored:0};let total=0,sat=0;
    for(let y=Math.floor(h*roi[1]);y<Math.floor(h*roi[3]);y+=2)for(let x=Math.floor(w*roi[0]);x<Math.floor(w*roi[2]);x+=2){const k=4*(y*w+x),r=pixels[k],gg=pixels[k+1],bb=pixels[k+2],l=.2126*r+.7152*gg+.0722*bb,hi=Math.max(r,gg,bb),lo=Math.min(r,gg,bb);values.push(l);total+=l;sat+=hi-lo;N.brightNeutral+=l>175&&hi-lo<32;N.bright+=l>205;N.dark+=l<50;N.colored+=hi-lo>45&&l>35;}
    values.sort((a,b)=>a-b);const n=values.length,p=q=>values[Math.floor((n-1)*q)];return {mean:total/n,median:p(.5),contrast:p(.9)-p(.1),brightNeutral:N.brightNeutral/n,bright:N.bright/n,dark:N.dark/n,sat:sat/n,colored:N.colored/n};
   }
   const rec={label,threshold,actual:b.highPassUniforms.luminosityThreshold.value,hash:hash>>>0,roi:metric([.1,.04,.9,.78]),whole:metric([0,0,1,1]),ms,draws:c.R.info.render.calls,tris:c.R.info.render.triangles};
   if(save&&image)images.push([label,canvas.toDataURL('image/jpeg',.88).split(',')[1]]);
   return rec;
  }
  try{
   records.push(read('current',settings.threshold));
   if(pair){records.push(read('rollback',.5));records.push(read('restore',settings.threshold,false));}
   const performance=[];
   if(perf){const pixel=new Uint8Array(4);function frame(threshold){b.threshold=threshold;g.finish();c.R.info.reset();const t=window.performance.now();c.comp.render();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);g.finish();return {ms:window.performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles};}
    for(const label of ['A','B','B','A','B','A','A','B']){const th=label==='A'?.5:settings.threshold;frame(th);performance.push({label,samples:Array.from({length:2},()=>frame(th))});}
   }
   return {settings,records,images,performance};
  }finally{b.threshold=settings.threshold;c.comp.render();}
 },{view,mobile,day,save,pair,perf});
}
async function walk(p,ctx,mobile,w,h){
 const start=await p.evaluate(()=>{const c=window.__city,j=window.__roadJ.filter(j=>j.ring.r===62&&j.ring.c===c.N.XRP.pos).sort((a,b)=>a.x-b.x||a.z-b.z)[0];for(const s of [-1,1]){const x=j.x+j.dx*10-j.dz*3.6*s,z=j.z+j.dz*10+j.dx*3.6*s;const ok=Array.from({length:8},(_,i)=>({x:x+j.dx*i*.65,z:z+j.dz*i*.65})).every(p=>window.__onRoad(p.x,p.z)&&!c.isCitySurfaceWet(p.x,p.z)&&!c.colliders.some(q=>q.r>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.9));if(ok&&window.__walkTo(x,z,{x:x+j.dx*10,z:z+j.dz*10}))return c.P.pos.toArray();}throw Error('no dry sidewalk');});
 await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());
 const predicate=a=>Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>3&&window.__onRoad(window.__city.P.pos.x,window.__city.P.pos.z)&&!window.__city.isCitySurfaceWet(window.__city.P.pos.x,window.__city.P.pos.z);
 if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=w&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(predicate,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}
 else{await p.keyboard.down('KeyW');try{await p.waitForFunction(predicate,start,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}
 return {start,end:await p.evaluate(()=>window.__city.P.pos.toArray())};
}
try{
 for(const config of configs){
  const [name,w,h,mobile,q,byte]=config;let prior=null,views=new Map();
  for(const enabled of [false,true]){
   const {p,ctx,faults,ready}=await boot(config,enabled?{}:{cityclarity:'0'});
   try{
    assert.equal(await p.evaluate(()=>new URL(location.href).searchParams.get('cityclarity')),enabled?null:'0');
    await dayAt(p,1,enabled?.60:.5);
    const expectedTier=await assertQuality(p,config);
    const state=await p.evaluate(worldSig);assert.equal(state.byte,byte);assert.equal(state.tier,expectedTier);
    assert.deepEqual(state.gold.verified,[0],'offline ordinary city cannot invent verified LP gold');
    // Moving cloud and fire timing can vary on cold reload; comparison of
    // geometry, palette and actual data is exact. Fog/exposure sampled in
    // matched actual camera below; source geometry remains fixed.
    const {fog,fogColor,lights,bloom,...world}=state;
    if(prior){assert.deepEqual(world,prior.world);assert.deepEqual(bloom,prior.bloom);}prior={world,bloom};
    console.log('world',name,enabled,JSON.stringify({tier:state.tier,byte:state.byte,poolCount:state.pools.length,nodes:state.nodes.length,passCount:state.passes.length,bright:state.bloom.bright}));
    if(name==='phone-low-byte'){await p.reload({waitUntil:'domcontentloaded'});await ready();await dayAt(p,1,enabled?.60:.5);console.log('cold reload',name,enabled);}
    for(const day of [1,.32,.08]){
     await dayAt(p,day,enabled?cityBloomThreshold(day):.5);
     for(const view of ['street','overview'].filter(v=>v==='street'||day===1)){
      const save=!!shots&&['desktop-auto','phone-low-byte','phone-auto-byte'].includes(name)&&day!==.08&&view==='street'&&enabled;
      const pair=enabled,perf=enabled&&day===1&&view==='street'&&['desktop-auto','phone-low-byte'].includes(name);
      const res=await capture(p,{view,mobile,day,save,pair,perf});
      const key=day+view,signature={...res.settings};delete signature.threshold;delete signature.actual;
      if(enabled){assert.deepEqual(signature,views.get(key),'same cold camera/exposure/fog/radius/strength/precision');const [a,old,restored]=res.records;near(a.actual,cityBloomThreshold(day));near(old.actual,.5);assert.equal(a.draws,old.draws);assert.equal(a.tris,old.tris);assert.equal(restored.hash,a.hash,'restoring threshold restores exact same frozen-render pixels');
       if(day===.08){assert.equal(a.hash,old.hash,'night is identical in the actual frozen city render');}
       else{assert.ok(a.roi.mean<old.roi.mean-3,'less actual white veil');assert.ok(a.roi.contrast>=old.roi.contrast-3,'near/overview contrast preserved');assert.ok(a.roi.sat>=old.roi.sat-1,'no broad desaturation');assert.ok(a.roi.brightNeutral<=old.roi.brightNeutral+.005,'white clipping not increased');}
       if(res.performance.length){const ss=k=>res.performance.filter(x=>x.label===k).flatMap(x=>x.samples),a=ss('A'),b=ss('B');assert.deepEqual(new Set(a.map(s=>s.draws+'/'+s.tris)),new Set(b.map(s=>s.draws+'/'+s.tris)));console.log('controlled',name,JSON.stringify({base:med(a.map(s=>s.ms)),candidate:med(b.map(s=>s.ms)),samples:res.performance}));}
      }else views.set(key,signature);
      for(const [label,data] of res.images)writeFileSync(shots+'/'+name+'-'+day+'-'+view+'-'+label+'.jpg',Buffer.from(data,'base64'));delete res.images;
      console.log('clarity',name,day,view,enabled,JSON.stringify(res));
     }
    }
    if(enabled&&['desktop-auto','phone-low-byte'].includes(name)){
     await dayAt(p,1,.60);console.log('walk',name,JSON.stringify(await walk(p,ctx,mobile,w,h)));
     // Existing public-city renderer lease, test-only scene, no gameplay state
     // or geometry added to city itself. Private renderer must use old cutoff.
     await p.evaluate(async()=>{const THREE=await import('three'),c=window.__city,s=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.3,4000);const release=c.privateLayer.mount({scene:s,camera,frame:()=>{}});if(!release)throw Error('private scene test lease');window.__clarityRelease=release;});
     await p.waitForFunction(()=>window.__city.privateLayer.active&&window.__city.bloom.threshold===.5);
     await p.evaluate(()=>window.__clarityRelease());await dayAt(p,1,.60);
     console.log('private renderer original cutoff and restoration',name);
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  }
 }
 // Distinct low-capability phone exercises actual Auto -> low (no explicit
 // q override), independent of the original explicit-low matched renders.
 if(selected(lowAutoDevice[0])){
  const {p,ctx,faults}=await boot(lowAutoDevice);
  try{
   await assertQuality(p,lowAutoDevice);
   await dayAt(p,1,.60);await dayAt(p,.08,.5);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 }
 // Existing explicit lab profiles are independent of the public default.
 if(configs.some(c=>c[0]==='phone-low-byte')){
  const {p,ctx,faults}=await boot(devices[1],{graphicslab:'1'});
  try{await dayAt(p,1,.5);for(const [name,expected] of [['crisp',.62],['ember',.38],['balanced',.5]]){assert.equal(await p.evaluate(n=>window.__graphicsTest.setBloomPreset(n).ok,name),true);await p.waitForFunction(v=>window.__city.bloom.threshold===v&&window.__city.bloom.highPassUniforms.luminosityThreshold.value===v,expected);console.log('explicit lab actual threshold',name,expected);}assert.equal(await p.evaluate(()=>window.__graphicsTest.setBloomPreset('bogus').ok),false);assert.deepEqual(faults,[]);}finally{await ctx.close();}
 }
}finally{await browser.close();}

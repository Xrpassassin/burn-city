// Existing BURN bronze door, actual game entry and ordinary camera.
// Cold rollback, exact geometry/data invariants, frozen framebuffer A/B.
// Desktop and simulated low-tier touch, not physical-device FPS.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.BURN_DOOR_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'high',false],['phone',390,844,true,'low',true]];
const configs=devices.filter(v=>!process.env.BURN_DOOR_DEVICE||process.env.BURN_DOOR_DEVICE.split(',').includes(v[0]));
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,`${x} != ${y}`);
async function boot(config,flags={}){
 const [name,w,h,mobile,q,byte]=config,ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname==='/api/universe/routes')return r.fulfill({status:200,json:{landingCities:['xrpl','solana','sui']}});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[],assetRequests=[];p.on('request',r=>{if(r.url().includes('/assets/mausoleum/'))assetRequests.push(new URL(r.url()).pathname)});p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',imgmausoleum:'0',raccmausoleum:'0',fusemausoleum:'0',kyc3mausoleum:'0',immmausoleum:'0',pyromausoleum:'0',...flags});if(q)params.set('q',q);if(byte)params.set('rt','byte');
 const url=base+'/?'+params;
 const ready=()=>p.waitForFunction(scene=>window.__ready&&window.__cityScene===scene&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',flags.city||'xrpl',{timeout:180000});
 await p.goto(url,{waitUntil:'domcontentloaded',timeout:180000});
 if(flags.city)await p.waitForFunction(scene=>window.__ready&&window.__cityScene===scene&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',flags.city,{timeout:180000});else await ready();
 return {p,ctx,faults,ready,url,assetRequests};
}
async function dayAt(p,d,expected){
 await p.evaluate(d=>document.getElementById('tod').value=d,d);
 await p.waitForFunction(({d,expected})=>{const c=window.__city,b=c.bloom;return c.U.day.value===d&&Math.abs(b.threshold-expected)<1e-7&&Math.abs(b.highPassUniforms.luminosityThreshold.value-expected)<1e-7&&c.U.storm.value===0},{d,expected},{timeout:30000});
}

function worldSig(){const c=window.__city,point=p=>p.toArray();const hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};const geo=o=>o?.geometry?[hash(o.geometry.attributes.position.array),o.geometry.index?hash(o.geometry.index.array):null,o.geometry.index?.count??o.geometry.attributes.position.count]:null;const n=c.N.BURN;
 const nodes=c.E.nodes.map(o=>[o.name,o.key,o.w,o.h,o.top,o.tier,o.grade,o.pencil,o.lockedShare,o.price_xrp,o.mc,o.tvl,o.vol24h,o.col.getHex(),point(o.pos),o.seg0,geo(o.hit),point(o.hit.position),c.pick.includes(o.hit)&&o.hit.userData.node===o]);const otherHero=c.E.nodes.map(o=>[o.name,o.group?.children.filter(m=>m.userData.hero&&m.geometry).map(m=>[m.type,geo(m),m.material?.type,m.material?.color?.getHex(),m.material?.uniforms?.c?.value?.getHex(),point(m.position),point(m.scale)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);const bridges=c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,b.act,b.actCol.getHex(),geo(b.solid),geo(b.core),b.solid.material.color.getHex(),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p]);const masks=[];for(let i=0;i<16;i++)for(const r of [n.w*.8,n.w*1.1,n.w*1.85,n.distR]){const x=n.pos.x+Math.cos(i*Math.PI/8)*r,z=n.pos.z+Math.sin(i*Math.PI/8)*r;masks.push([c.groundAt(x,z,0),window.__onRoad(x,z),c.isCitySurfaceWet(x,z)]);}return {nodes,otherHero,bridges,masks,colliders:c.colliders.map(q=>[q.x,q.z,q.r,q.h]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),streets:c.streets.map(s=>[s.type,s.tag||null,s.c?point(s.c):point(s.a),s.c?s.r:point(s.b)]),passes:c.comp.passes.map(p=>p.constructor.name),tier:c.TIER,precision:c.RT_BYTE,bloom:[c.bloom.enabled,c.bloom.radius,c.bloom.strength,c.bloom.threshold],ground:c.S.children.filter(o=>o.material?.uniforms?.zones).map(geo)};}
async function enter(p,ctx,mobile,w,h,shot){await p.bringToFront();const start=await p.evaluate(()=>{const c=window.__city,n=c.N.BURN,a=Math.PI*3/8,dx=Math.cos(a),dz=Math.sin(a),r=n.w*1.85,x=n.pos.x+dx*r,z=n.pos.z+dz*r;const ok=Array.from({length:8},(_,i)=>({x:x-dx*i*.5,z:z-dz*i*.5})).every(p=>!c.isCitySurfaceWet(p.x,p.z)&&!c.colliders.some(q=>q.h>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.8));if(!ok||!window.__walkTo(x,z,n.pos))throw Error('native BURN approach not clear');return c.P.pos.toArray();});await p.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.P.onGround&&!window.__exploreLock?.());const near=a=>{const c=window.__city,n=c.N.BURN,p=c.P.pos;return Math.hypot(p.x-a[0],p.z-a[2])>2.2&&Math.hypot(p.x-n.pos.x,p.z-n.pos.z)>n.coll.r+.3&&c.P.near?.label==='Enter PYRETHEUM';};if(mobile){const joy=await p.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.x+joy.width<=w&&joy.y>=0&&joy.y+joy.height<=h);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;const cdp=await ctx.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await p.waitForFunction(near,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}}else{await p.keyboard.down('KeyW');try{await p.waitForFunction(near,start,{timeout:30000});}finally{await p.keyboard.up('KeyW');}}await p.waitForFunction(()=>window.__city.P.near?.label==='Enter PYRETHEUM');const entry=await p.evaluate(()=>window.__city.P.pos.toArray());if(shot)await p.screenshot({path:shot});if(mobile){assert.ok(await p.locator('#tUse').isVisible());await p.locator('#tUse').tap();}else await p.keyboard.press('KeyE');await p.waitForFunction(()=>window.__burnTowerOpen&&window.__interiorVenue==='tower'&&window.__city.comp.passes[0].scene!==window.__city.S,null,{timeout:120000});assert.ok(await p.locator('#burnTowerInterior').getByText('BURN TOWER · PYRETHEUM',{exact:true}).isVisible());await p.locator('#burnTowerInterior').getByRole('button',{name:'← EXIT TO CITY'}).click();await p.waitForFunction(()=>!window.__burnTowerOpen&&window.__city.comp.passes[0].scene===window.__city.S,null,{timeout:30000});const exit=await p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(exit[0]-entry[0],exit[2]-entry[2])<.6,'existing entry returns to same exterior');return {start,entry,exit};}

async function doorView(p,mobile,day,save){
 await p.bringToFront();await dayAt(p,day,cityBloomThreshold(day));
 return p.evaluate(async ({mobile,day,save})=>{
  const THREE=await import('/vendor/three/build/three.module.min.js');
  const c=window.__city,n=c.N.BURN,m=n.mausoleumMat,gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;
  const flag=m.uniforms.entryDetail;
  if(flag.value!==1)throw Error('ordinary BURN entry material not enabled');
  const [fx,fz]=m.uniforms.entranceDir.value.toArray(),range=n.w*(mobile?2.45:2.25),r=n.w*.225;
  c.orbit.autoRotate=false;c.orbit.target.set(n.pos.x,2.6,n.pos.z);
  c.C.position.set(n.pos.x+fx*range,1.75,n.pos.z+fz*range);c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);
  const seg=n.seg0,project=(u,y)=>{
   const rad=(seg.cw+(seg.top-seg.cw)*y/seg.sh)*Math.cos(Math.PI/seg.sides)+.005;
   const v=n.group.localToWorld(new THREE.Vector3(u*fz+fx*rad,y,-u*fx+fz*rad)).project(c.C);
   return [(v.x*.5+.5)*W,(v.y*.5+.5)*H];
  };
  const box=(u0,u1,y0,y1)=>{
   const points=[project(u0,y0),project(u0,y1),project(u1,y0),project(u1,y1)];
   return [Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))),Math.max(0,Math.floor(Math.min(...points.map(p=>p[1])))),Math.min(W-1,Math.ceil(Math.max(...points.map(p=>p[0])))),Math.min(H-1,Math.ceil(Math.max(...points.map(p=>p[1]))))];
  };
  const bounds=box(-r*.82,r*.82,r*.48,r*2.04),wall=box(r*1.45,r*1.75,r*.55,r*2.04),images=[];
  const draw=(full,label)=>{
   gl.finish();c.R.info.reset();const t=performance.now();c.comp.render();
   const pixels=new Uint8Array(full?W*H*4:4);gl.readPixels(0,0,full?W:1,full?H:1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();
   const result={ms:performance.now()-t,draws:c.R.info.render.calls,tris:c.R.info.render.triangles,pixels};
   if(save&&label)images.push([label,c.R.domElement.toDataURL('image/png').split(',')[1]]);
   return result;
  };
  const metric=(a,b,[x0,y0,x1,y1])=>{
   let n=0,changed=0,sum=0,lumaA=0,lumaB=0;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const i=4*(y*W+x),d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);sum+=d/3;changed+=d>6;
    lumaA+=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];lumaB+=.2126*b[i]+.7152*b[i+1]+.0722*b[i+2];n++;
   }return {n,mean:sum/Math.max(1,n),fraction:changed/Math.max(1,n),lumaA:lumaA/Math.max(1,n),lumaB:lumaB/Math.max(1,n)};
  };
  try{
   draw(false);const after=draw(true,'after');flag.value=0;draw(false);const before=draw(true,'before');
   flag.value=1;draw(false);const restored=draw(true);
   const stats={detail:[],original:[]};if(day===1)for(const on of [1,0,0,1,0,1,1,0,1,0,0,1,0,1,1,0]){
    flag.value=on;draw(false);const t=draw(false);delete t.pixels;stats[on?'detail':'original'].push(t);
   }
   const diff=metric(after.pixels,before.pixels,bounds),other=metric(after.pixels,before.pixels,wall),rollback=metric(after.pixels,restored.pixels,bounds);
   for(const a of [after,before,restored])delete a.pixels;
   return {camera:c.C.position.toArray(),target:c.orbit.target.toArray(),day:c.U.day.value,precision:c.RT_BYTE,bounds,wall,after,before,restored,diff,other,rollback,stats,images};
  }finally{flag.value=1;c.comp.render();}
 },{mobile,day,save});
}
const performanceFailures=[];
try{
 for(const config of configs){
  const [name,w,h,mobile]=config;let baseline;
  for(const enabled of [false,true]){
   const {p,ctx,faults,assetRequests}=await boot(config,enabled?{}:{burndoor:'0'});
   try{
    const state=await p.evaluate(worldSig),material=await p.evaluate(()=>{const n=window.__city.N.BURN,m=n.mausoleumMat;const tex=m.uniforms.entryRelief.value;return {entry:m.uniforms.entryDetail.value,texture:[tex.image.width,tex.image.height,tex.image.data.byteLength,tex.generateMipmaps],defines:m.defines,body:n.group.children.filter(o=>o.material===m).length,other:window.__city.E.nodes.filter(o=>o!==n&&o.mausoleumMat).length};});
    assert.deepEqual(material,{entry:enabled?1:0,texture:[128,256,131072,true],defines:{BURN_ASHLAR:''},body:4,other:0});
    assert.deepEqual([...assetRequests].sort(),['/assets/mausoleum/marble003-color.webp','/assets/mausoleum/marble006-color.webp']);
    if(!enabled){baseline=state;}else{
     const q=new URL(p.url()).searchParams;assert.ok(['mausoleum','burnashlar','burnpediment','burndoor'].every(x=>!q.has(x)));
     assert.deepEqual(state,baseline,'actual cold token values, all geometry, rails, roads, ground masks, collider and render pass parity');
     let daylight;
     for(const d of [1,0]){
      const a=await doorView(p,mobile,d,!!shots);
      for(const [label,bytes] of a.images)writeFileSync(shots+'/'+name+'-'+d+'-'+label+'.png',Buffer.from(bytes,'base64'));
      delete a.images;console.log('actual bronze entry',name,JSON.stringify(a));
      assert.equal(a.after.draws,a.before.draws,'same draws');assert.equal(a.after.tris,a.before.tris,'same triangles');
      assert.equal(a.after.draws,a.restored.draws);assert.equal(a.after.tris,a.restored.tris);
      assert.ok(a.diff.n>150&&a.diff.mean>(d?1:.3)&&a.diff.fraction>(d?.10:.03),'visibly dressed bronze panels in projected door');
      assert.ok(a.other.n>30&&a.other.mean<.4,'adjacent masonry unchanged');
      assert.ok(a.rollback.mean<.3&&a.rollback.fraction<.01,'rollback restores precise frame');
      if(d){daylight=a;const old=med(a.stats.original.map(x=>x.ms)),now=med(a.stats.detail.map(x=>x.ms));assert.ok(Number.isFinite(old)&&old>0&&Number.isFinite(now)&&now>0);const paired=a.stats.detail.map((v,i)=>v.ms/a.stats.original[i].ms),pairedMedian=med(paired);console.log('software frame median',name,JSON.stringify({old,now,ratio:now/old,paired,pairedMedian}));if(now>old*1.12||pairedMedian>1.12)performanceFailures.push({name,old,now,ratio:now/old,pairedMedian});}
      else assert.ok(a.diff.lumaA<daylight.diff.lumaA*.95,'bronze responds naturally to night');
     }
     await dayAt(p,1,cityBloomThreshold(1));console.log('native BURN entry and exact return',name,JSON.stringify(await enter(p,ctx,mobile,w,h,shots?shots+'/'+name+'-native-entrance.png':null)));
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  }
 }
 for(const city of ['solana','sui']){
  const {p,ctx,faults,assetRequests}=await boot(devices[1],{city,burndoor:'1'});
  try{
   const state=await p.evaluate(()=>({scene:window.__cityScene,materials:window.__city.E.nodes.filter(n=>n.mausoleumMat).map(n=>n.name)}));
   assert.deepEqual(state,{scene:city,materials:[]});assert.deepEqual(assetRequests,[]);assert.deepEqual(faults,[]);
   console.log('native isolated non-XRPL city',city,JSON.stringify(state));
  }finally{await ctx.close();}
 }
 assert.deepEqual(performanceFailures,[],'bounded measured software frame cost on every device');
}finally{await browser.close();}

// Actual native direct-control rock excavation on both exact visual paths.
// No time, terrain, player or ore mutations; city entry is an optional
// physical walk-up against an isolated local city server, never live.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {MINE_TRIP} from '../client/mine/city-return.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8768').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const shots=process.env.MINE_STRATA_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const cityEntry=process.env.MINE_STRATA_CITY_ENTRY==='1';
const reliefAB=process.env.MINE_RELIEF_AB==='1';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const structure=s=>Object.fromEntries(['pos','world','eye','target','faces','triangles','meshChunks','loadedChunks','draws','renderTriangles','renderTextures','renderGeometries','clear','hub','edits','bag','credits','tier','controls'].map(k=>[k,s[k]]));
async function compare(page,a,b,label){
 const out=await page.evaluate(async({a,b})=>{
  async function rgba(s){const im=new Image();im.src='data:image/png;base64,'+s;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return {d:x.getImageData(0,0,c.width,c.height).data,w:c.width,h:c.height};}
  const A=await rgba(a),B=await rgba(b);if(A.w!==B.w||A.h!==B.h)throw Error('matched canvas size');
  // Center/left rock region, avoid held pickaxe at right and all HUD edges.
  let changed=0,n=0,sumA=0,sumB=0,sqA=0,sqB=0,delta=0;
  for(let y=Math.floor(A.h*.27);y<Math.floor(A.h*.64);y++)for(let x=Math.floor(A.w*.25);x<Math.floor(A.w*.57);x++){
   const i=(y*A.w+x)*4,la=A.d[i]*.2126+A.d[i+1]*.7152+A.d[i+2]*.0722,lb=B.d[i]*.2126+B.d[i+1]*.7152+B.d[i+2]*.0722;
   sumA+=la;sumB+=lb;sqA+=la*la;sqB+=lb*lb;delta+=Math.abs(la-lb);n++;
   if(Math.abs(A.d[i]-B.d[i])+Math.abs(A.d[i+1]-B.d[i+1])+Math.abs(A.d[i+2]-B.d[i+2])>8)changed++;
  }
  return {changed,n,meanA:sumA/n,meanB:sumB/n,sdA:Math.sqrt(sqA/n-(sumA/n)**2),sdB:Math.sqrt(sqB/n-(sumB/n)**2),delta:delta/n};
 },{a:a.toString('base64'),b:b.toString('base64')});
 assert.ok(out.changed>out.n*.30&&out.delta>2&&out.meanB>12,'real visible readable rock change '+JSON.stringify(out));
 console.log(label,'matched actual pixels',JSON.stringify(out));
}
try{
 for(const [name,width,height,touch] of [['desktop',960,640,false],['portrait',390,844,true],...(reliefAB?[['landscape',568,320,true]]:[])].filter(d=>!process.env.MINE_STRATA_DEVICE||d[0]===process.env.MINE_STRATA_DEVICE)){
  let prior=null;
  for(const detail of [false,true]){
   const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
   const page=await ctx.newPage(),cdp=touch?await ctx.newCDPSession(page):null,errors=[],mineWrites=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
   page.on('request',r=>{if(new URL(r.url()).origin===base&&page.url().includes('/mine/')&&!['GET','HEAD'].includes(r.method()))mineWrites.push(r.method()+r.url());});
   const state=()=>page.evaluate(()=>window.__mineDebug.snapshot()),wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:30000,polling:50});
   const tap=id=>touch?page.locator('#'+id).tap():page.locator('#'+id).click();
   const rect=id=>page.locator('#'+id).boundingBox();
   const point=async(id,ox=0,oy=0)=>{const b=await rect(id);assert.ok(b);return{x:b.x+b.width/2+ox,y:b.y+b.height/2+oy};};
   const touchEvent=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const capture=async label=>{const start=(await state()).frames;await wait(n=>window.__mineDebug.snapshot().frames>=n+4,start);const s=await state();if(reliefAB&&(label==='hub'||label==='matched-tunnel')){const timing=await page.evaluate(()=>new Promise(resolve=>{const f=window.__mineDebug.snapshot().frames,t=performance.now();function sample(){const count=window.__mineDebug.snapshot().frames-f;if(count>=12)resolve({frames:count,msPerFrame:(performance.now()-t)/count});else requestAnimationFrame(sample);}requestAnimationFrame(sample);}));assert.ok(timing.frames>=12&&Number.isFinite(timing.msPerFrame)&&timing.msPerFrame>0);console.log(name,detail,label,'actual frame timing (software renderer)',JSON.stringify(timing));}const bytes=await page.locator('#world').screenshot();if(shots){writeFileSync(shots+'/'+name+'-'+(detail?(reliefAB?'relief':'detail'):(reliefAB?'prior-strata':'legacy'))+'-'+label+'-canvas.png',bytes);await page.screenshot({path:shots+'/'+name+'-'+(detail?(reliefAB?'relief':'detail'):(reliefAB?'prior-strata':'legacy'))+'-'+label+'.png'});}return {s:structure(s),bytes};};
   async function move(forward,target){
    if(touch){const q={...await point('stick',0,forward?-28:28),id:1};await touchEvent('touchStart',[q]);}else await page.keyboard.down(forward?'KeyW':'KeyS');
    try{await wait(({forward,target})=>forward?window.__mineDebug.snapshot().world.z>=target:window.__mineDebug.snapshot().world.z<=target,{forward,target});}
    finally{if(touch)await touchEvent('touchEnd',[]);else await page.keyboard.up(forward?'KeyW':'KeyS');}
    const s=await state();assert.equal(s.eye[0],s.world.x);assert.equal(s.eye[2],s.world.z);return s;
   }
   async function aim(pitch){
    const a=await state();if(touch){const v=await rect('world'),dy=(pitch-a.pitch)/-.006,q={x:v.x+v.width*.7,y:v.y+v.height*.42-dy/2,id:2};await touchEvent('touchStart',[q]);await touchEvent('touchMove',[{...q,y:q.y+dy}]);await touchEvent('touchEnd',[]);}
    else{const n=Math.round((pitch-a.pitch)/(Math.PI/12));for(let i=0;i<Math.abs(n);i++)await page.keyboard.press(n<0?'ArrowDown':'ArrowUp');}
    const s=await state();assert.ok(Math.abs(s.pitch-pitch)<.15);return s;
   }
   async function dig(expected){
    const b=await state();assert.equal(b.target.material,'iron');
    if(touch)await touchEvent('touchStart',[{...await point('dig'),id:3}]);else await page.keyboard.down('Space');
    try{await wait(n=>window.__mineDebug.snapshot().edits===n,b.edits+1);const hit=await state();assert.equal(hit.bag,expected);assert.ok(hit.impactPoint?.every(Number.isFinite));}
    finally{if(touch)await touchEvent('touchEnd',[]);else await page.keyboard.up('Space');}
    const after=await state();assert.equal(after.edits,b.edits+1);return after;
   }
   try{
    let returnPose=null;
    if(detail&&cityEntry&&!reliefAB){
     const query='q=low&noguide=1&citysrv='+encodeURIComponent(base)+'&debug=1&mode=explore&pos=104,5,.4&tod=0.65';
     await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
     await page.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityWanted.canLeaveForPractice&&window.__mineEntranceSite,null,{timeout:120000});
     await page.evaluate(()=>{const s=window.__mineEntranceSite;if(!window.__walkTo(s.walkStart.x,s.walkStart.z,s.approach))throw Error('street starting fixture');});
     await wait(()=>window.__city.P.onGround&&!window.__exploreLock?.());
     const near=()=>window.__city.P.near?.label==='Enter Ember Mine · free practice';
     assert.equal(await page.evaluate(near),false);
     if(touch){const p=await point('joy');await touchEvent('touchStart',[p]);await touchEvent('touchMove',[{x:p.x,y:p.y-34}]);}else await page.keyboard.down('KeyW');
     try{await page.waitForFunction(near,null,{timeout:90000});}finally{if(touch)await touchEvent('touchEnd',[]);else await page.keyboard.up('KeyW');}
     await wait(near);
     assert.equal(new URL(page.url()).pathname,'/');
     const before=await page.evaluate(()=>window.__city.P.pos.toArray());
     if(shots)await page.screenshot({path:shots+'/'+name+'-physical-mine-entry.png'});
     await Promise.all([page.waitForURL(u=>u.pathname==='/mine/'&&u.searchParams.has('trip'),{timeout:30000}),touch?page.locator('#tUse').tap():page.keyboard.press('e')]);
     returnPose=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)).pose,MINE_TRIP);
     assert.ok(Math.hypot(...before.map((v,i)=>v-returnPose.pos[i]))<.15);
     console.log(name,'actual city walk-up and mine portal',JSON.stringify(returnPose));
    }else await page.goto(base+'/mine/?debug=1'+(detail?'':reliefAB?'&rockrelief=0':'&rockdetail=0'),{waitUntil:'domcontentloaded'});
    await wait(()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>3);
    let s=await state();assert.equal(s.rockDetail,detail||reliefAB);assert.equal(s.rockRelief,detail);assert.equal(s.rockTextureSize,detail?512:256);assert.equal(s.controls,'direct');assert.ok(s.hub&&s.clear&&s.target.material==='iron');
    const hub=await capture('hub');
    s=await move(true,2.15);assert.ok(s.world.z>2.1&&s.world.z<3.5);s=await dig(3);
    s=await move(true,3.30);assert.ok(s.world.z<=3.51+1e-8&&s.pos.z===2&&s.hub);s=await move(false,2.15);
    s=await aim(Math.atan2(-.9,3.75-s.world.z));assert.deepEqual([s.target.x,s.target.d,s.target.z],[0,2,3]);s=await dig(6);
    await aim(0);s=await move(true,4.1);assert.ok(!s.hub&&s.clear&&s.world.z>3.75);
    const directTunnel=await capture('direct-tunnel');
    console.log(name,detail,'actual direct tunnel',JSON.stringify(directTunnel.s));
    // Exact matching native pose for screenshot comparison, without forcing
    // a camera or injecting coordinates: surface, ordinary button movement
    // down the already-dug passage, switch back to direct.
    await tap('surface');await tap('control-mode');for(let i=0;i<3;i++)await tap('forward');await tap('control-mode');
    s=await state();assert.equal(s.world.z,4.5);assert.equal(s.pos.z,3);assert.equal(s.pitch,0);assert.ok(!s.hub&&s.clear&&s.bag===6);
    const tunnel=await capture('matched-tunnel');
    await tap('surface');await tap('sell');await tap('upgrade');s=await state();assert.equal(s.tier,1);assert.equal(s.credits,0);assert.equal(s.bag,0);
    const upgraded=await capture('upgraded');
    if(prior){
     for(const [label,value] of [['hub',hub],['tunnel',tunnel],['upgraded',upgraded]]){
      assert.deepEqual(value.s,prior[label].s,name+' exact A/B structure '+label);
      await compare(page,prior[label].bytes,value.bytes,name+' '+label);
     }
    }else prior={hub,tunnel,upgraded};
    assert.deepEqual(mineWrites,[]);
    if(returnPose){
     await Promise.all([page.waitForURL(u=>u.pathname==='/',{timeout:30000}),tap('city-return')]);
     await page.waitForFunction(()=>window.__ready&&window.__city?.P?.onGround&&!window.__exploreLock?.(),null,{timeout:120000});
     const after=await page.evaluate(()=>({pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch,trip:sessionStorage.getItem('bc_mine_trip_v1')}));
     assert.ok(Math.hypot(...after.pos.map((v,i)=>v-returnPose.pos[i]))<.12);
     assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
     console.log(name,'actual city return after sell and upgrade',JSON.stringify(after));
     if(shots)await page.screenshot({path:shots+'/'+name+'-physical-mine-return.png'});
    }
    assert.deepEqual(errors,[]);console.log(name,detail,'PASS',JSON.stringify({hub:hub.s,tunnel:tunnel.s,upgraded:upgraded.s}));
   }catch(e){console.error(name,detail,'diagnosis',JSON.stringify(await state().catch(()=>null)),errors);throw e;}finally{if(cdp)await cdp.detach().catch(()=>{});await ctx.close();}
  }
 }
}finally{await browser.close();}

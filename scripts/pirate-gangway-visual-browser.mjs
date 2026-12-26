import assert from 'node:assert/strict';
import { mkdirSync,readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8462').origin;
const shots=process.env.GANGWAY_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const snapshotPaths=['/data.js','/launchpad.js','/burned.js'];
const snaps=new Map(snapshotPaths.map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
try{
for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
 let prior;
 for(const enabled of [false,true]){
 const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 try {
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
  await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.32&embervista=1&emberharbor=1&embergangway='+(enabled?1:0),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.partyBarge?.root?.getObjectByName('Blacktide galleon')?.children.length>2&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
  const state=await page.evaluate(touch=>{
   const c=window.__city,b=window.__cityProps.partyBarge,pier=c.S.getObjectByName('Blacktide gangway');
   const target=pier.localToWorld(c.P.pos.clone().set(0,b.berth.pierHeight(8)+1,8));
   const eye=pier.localToWorld(c.P.pos.clone().set(touch?3.5:5.2,b.berth.pierHeight(0)+3.7,-2));
   c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
   const meshes=pier.children.filter(m=>m.isMesh&&m.material?.isMeshStandardMaterial).map(m=>{
     const g=m.geometry;g.computeBoundingBox();
     return {indices:g.index.count,bounds:[...g.boundingBox.min.toArray(),...g.boundingBox.max.toArray()],
       color:m.material.color.getHex(),vertexColors:m.material.vertexColors,colorBytes:g.attributes.color?.array.byteLength||0,
       colorCount:g.attributes.color?new Set(g.attributes.color.array).size:0};
   });
   const round=n=>+n.toFixed(5);
   const envelope=[...Array.from({length:3},(_,i)=>round(Math.min(...meshes.map(m=>m.bounds[i])))),
     ...Array.from({length:3},(_,i)=>round(Math.max(...meshes.map(m=>m.bounds[i+3]))))];
   const [ramp]=b.berth.decks;
   const samples=[];
   for(let v=ramp.v0-1;v<ramp.v1+2;v+=.5)for(const across of [-3.6,-1.75,0,1.75,3.6]){
     const x=ramp.base.x+ramp.dir.x*v+ramp.side.x*across,z=ramp.base.z+ramp.dir.z*v+ramp.side.z*across;
     samples.push([window.__deckAt(x,z,99)??null,b.blocksBoat(x,z)]);
   }
   const point=p=>[p.x,p.y??0,p.z].map(v=>+v.toFixed(6));
   const sig={camera:point(c.C.position),target:point(c.orbit.target),shore:point(b.berth.shore),origin:point(b.berth.origin),end:b.berth.pierEnd,scale:b.berth.scale,decks:b.berth.decks.map(d=>({base:point(d.base),v0:d.v0,v1:d.v1,hw:d.hw}))};
   return {sig,meshes,envelope,samples};
  },touch);
  assert.equal(state.meshes.length,4,'no added material batches');
  assert.equal(state.meshes.filter(m=>m.vertexColors).length,enabled?1:0);
  if(enabled)assert.ok(state.meshes.some(m=>m.vertexColors&&m.colorCount>15&&m.colorBytes<100000));
  const total=state.meshes.reduce((sum,m)=>sum+m.indices/3,0);
  if(prior){
    assert.deepEqual({sig:state.sig,envelope:state.envelope,samples:state.samples},
      {sig:prior.sig,envelope:prior.envelope,samples:prior.samples},'same berth, camera, envelope, deck and boat blocking');
    assert.ok(total-prior.total<3000,'bounded geometry addition');
  }
  prior={...state,total};
  const stats=shots?await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===10){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(3),render:{...window.__info},memory:{...window.__city.R.info.memory}})}};hook.push(sample)})) : null;
  if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'after':'before')+'.png'});
  console.log(JSON.stringify({label,enabled,sig:state.sig,triangles:state.meshes.map(m=>m.indices/3),colors:state.meshes.map(m=>m.color),deckSamples:state.samples.length,envelope:state.envelope,frameMedianMs:stats?median(stats.ms):null,render:stats?.render,memory:stats?.memory,errors}));
  if(enabled){
    await page.evaluate(()=>{
      const b=window.__cityProps.partyBarge,{base,dir,v1}=b.berth.decks[0],v=v1-4;
      const x=base.x+dir.x*v,z=base.z+dir.z*v;
      if(!window.__walkTo(x,z,{x:x+dir.x*8,z:z+dir.z*8}))throw Error('gangway start failed');
      window.__city.input.yp.yaw=Math.atan2(-dir.x,-dir.z);
    });
    await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
    const seam=()=>{const b=window.__cityProps.partyBarge,p=window.__city.P.pos,{base,dir,v1}=b.berth.decks[0];
      return (p.x-base.x)*dir.x+(p.z-base.z)*dir.z>v1+1.5&&Math.abs(p.y-b.berth.deckY)<.12};
    if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=width&&joy.y+joy.height<=height);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(seam,null,{timeout:65000})}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
    }else{
      await page.keyboard.down('w');try{await page.waitForFunction(seam,null,{timeout:65000})}finally{await page.keyboard.up('w')}
    }
    assert.ok(await page.evaluate(()=>window.__city.P.onGround),'native seam crossing remains grounded');
    await page.evaluate(()=>{const {x,z,face}=window.__cityProps.partyBarge.roostArrival;
      if(!window.__walkTo(x,z,face))throw Error('Roost positioning failed')});
    await page.waitForFunction(()=>document.querySelector('#prompt')?.textContent.includes('The Roost')&&window.__city.P.onGround);
    if(touch)await page.locator('#prompt').tap();else await page.keyboard.press('e');
    await page.locator('.chicken-arena-card[open]').waitFor({state:'visible'});
    console.log(label,'native gangway seam crossing, grounded deck and real free Roost prompt passed');
  }
  assert.deepEqual(errors,[]);
 }finally{await ctx.close()}
 }
}
}finally{await browser.close()}

import assert from 'node:assert/strict';
import { mkdirSync,readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8462').origin;
const shots=process.env.LANTERN_SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const snapshotPaths=['/data.js','/launchpad.js','/burned.js'];
const snaps=new Map(snapshotPaths.map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
try{
for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
 let prior;
 for(const enabled of [true]){
 const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 try {
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
  await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.32&embervista=1&emberharbor=1&embergangway=1&emberdeckbar=1&piratelantern='+(enabled?1:0),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.partyBarge?.root?.getObjectByName('Blacktide galleon')?.children.length>2&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
  const state=await page.evaluate(touch=>{
   const c=window.__city,b=window.__cityProps.partyBarge,root=b.root;
   const y=b.berth.deckY,z=b.berth.scale*-.9+9;
   const sign=Math.sign(root.localToWorld(c.P.pos.clone().set(1,0,0)).sub(root.position).dot(c.P.pos.clone().set(b.berth.decks[0].dir.x,0,b.berth.decks[0].dir.z)));
   const x=sign*(1.85*b.berth.scale-2);
   const focus=root.localToWorld(c.P.pos.clone().set(x,y+1.9,z));
   const eye=root.localToWorld(c.P.pos.clone().set(x+sign*(touch?5.8:6.8),y+2.6,z-1.2));
   c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
   const meshes=root.children.filter(m=>m.isMesh&&m.material?.isMeshStandardMaterial&&!m.isInstancedMesh).map(m=>{
     const g=m.geometry;g.computeBoundingBox();
     return {indices:g.index.count,bounds:[...g.boundingBox.min.toArray(),...g.boundingBox.max.toArray()],color:m.material.color.getHex()};
   });
   const point=p=>[p.x,p.y??0,p.z].map(v=>+v.toFixed(6));
   const [ramp,deck]=b.berth.decks;
   const deckSamples=[];
   for(let f=-4;f<=5;f+=.5)for(const u of [-1.5,-1,0,1,1.5]){
     const p=root.localToWorld(c.P.pos.clone().set(u*b.berth.scale,b.berth.deckY,f*b.berth.scale));
     deckSamples.push([window.__deckAt(p.x,p.z,99)??null,b.blocksBoat(p.x,p.z)]);
   }
   const colliders=c.colliders.filter(o=>o.nc&&Math.hypot(o.x-b.berth.origin.x,o.z-b.berth.origin.z)<b.berth.scale*10)
    .map(o=>[o.x,o.z,o.r,o.h].map(v=>+v.toFixed(6))).sort();
   const sig={camera:point(c.C.position),target:point(c.orbit.target),origin:point(b.berth.origin),end:b.berth.pierEnd,scale:b.berth.scale,decks:b.berth.decks.map(d=>({base:point(d.base),v0:d.v0,v1:d.v1,hw:d.hw})),colliders};
   return {sig,meshes,deckSamples};
  },touch);
  assert.equal(state.meshes.length,6,'existing deck material batches retained');
  const chosen=state.meshes.filter(m=>[0x211a22,0xffb75c].includes(m.color));
  assert.equal(chosen.length,2,'two original lantern batches retained');
  const total=state.meshes.reduce((sum,m)=>sum+m.indices/3,0);
  if(prior){
    assert.deepEqual({sig:state.sig,deckSamples:state.deckSamples},{sig:prior.sig,deckSamples:prior.deckSamples},'same exact camera, berth, colliders, deck and boat blocking');
    assert.ok(total-prior.total<=800,'bounded geometry addition');
    assert.deepEqual(state.meshes.filter(m=>![0x211a22,0xffb75c].includes(m.color)),prior.meshes.filter(m=>![0x211a22,0xffb75c].includes(m.color)),'all other deck batches unchanged');
  }
  prior={...state,total};
  // Same real scene and camera; only temporarily swap the two existing
  // lantern geometry batches to exact rollback boxes, then restore them.
  const paired=await page.evaluate(async()=>{
    const THREE=await import('three');
    const {mergeGeometries}=await import('three/addons/utils/BufferGeometryUtils.js');
    const c=window.__city,b=window.__cityProps.partyBarge,root=b.root;
    const Y=b.berth.deckY,S=b.berth.scale,rail=1.85*S,z0=-.9*S;
    const mats=[0x211a22,0xffb75c];
    const rows=mats.map((color,i)=>{
      const mesh=root.children.find(m=>m.isMesh&&m.material?.color?.getHex()===color);
      const parts=[];
      for(const z of [z0-12,z0+9])for(const x of [-rail+2,rail-2]){
        const [w,h,d,dy]=i?[.7,.8,.7,3.4]:[.25,3.2,.25,1.6];
        parts.push(new THREE.BoxGeometry(w,h,d).translate(x,Y+dy,z));
      }
      const old=mergeGeometries(parts); for(const g of parts)g.dispose();
      return {mesh,old,next:mesh.geometry};
    });
    window.__lanternRows=rows;
    const counts=rows.map(r=>[r.old.index.count/3,r.next.index.count/3]);
    for(const r of rows)r.mesh.geometry=r.old;
    return counts;
  });
  assert.equal(paired[0][0],48);assert.equal(paired[1][0],48);
  assert.ok(paired.flat().every(Number.isFinite));
  assert.ok(paired.reduce((n,[a,b])=>n+b-a,0)<=800);
  async function frame(name){
    const stats=await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===4){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(1),render:{...window.__info},memory:{...window.__city.R.info.memory},camera:window.__city.C.position.toArray(),target:window.__city.orbit.target.toArray()})}};hook.push(sample)}));
    if(shots)await page.screenshot({path:shots+'/'+label+'-'+name+'.png'});
    return stats;
  }
  const before=await frame('before');
  await page.evaluate(()=>{for(const r of window.__lanternRows)r.mesh.geometry=r.next;});
  const after=await frame('after');
  assert.deepEqual(after.camera,before.camera);assert.deepEqual(after.target,before.target);
  console.log(JSON.stringify({label,paired,total,colors:state.meshes.map(m=>m.color),colliders:state.sig.colliders.length,deckSamples:state.deckSamples.length,before,after,errors}));
  await page.evaluate(()=>{for(const r of window.__lanternRows)r.old.dispose();delete window.__lanternRows;});
  if(enabled){
    await page.evaluate(()=>{
      const b=window.__cityProps.partyBarge,c=window.__city;
      const {base,dir,v1}=b.berth.decks[0],v=v1-4;
      if(!window.__walkTo(base.x+dir.x*v,base.z+dir.z*v))throw Error('walk spawn failed');
      c.input.yp.yaw=Math.atan2(-dir.x,-dir.z);
    });
    const board=()=>{
      const b=window.__cityProps.partyBarge,p=window.__city.P.pos;
      const {base,dir,v1}=b.berth.decks[0];
      return (p.x-base.x)*dir.x+(p.z-base.z)*dir.z>v1+1.5&&Math.abs(p.y-b.berth.deckY)<.12;
    };
    if(touch){
      const joy=await page.locator('#joy').boundingBox(),cdp=await ctx.newCDPSession(page);
      const x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-25}]});await page.waitForFunction(board,null,{timeout:65000})}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
    }else{
      await page.keyboard.down('w');try{await page.waitForFunction(board,null,{timeout:65000})}finally{await page.keyboard.up('w')}
    }
    assert.ok(await page.evaluate(()=>window.__city.P.onGround));
    console.log(label,'native gangway seam to grounded deck passed');
    await page.evaluate(()=>{
      const c=window.__city,b=window.__cityProps.partyBarge,root=b.root,dir=b.berth.decks[0].dir;
      const sign=Math.sign(root.localToWorld(c.P.pos.clone().set(1,0,0)).sub(root.position).dot(c.P.pos.clone().set(dir.x,0,dir.z)));
      const x=sign*(1.85*b.berth.scale-5),z=b.berth.scale*-.9-2;
      const p=root.localToWorld(c.P.pos.clone().set(x-sign*6,b.berth.deckY,z));
      const target=root.localToWorld(c.P.pos.clone().set(x-sign*2.8,b.berth.deckY,z));
      if(!window.__walkTo(p.x,p.z,target))throw Error('bar approach setup failed');
      c.input.yp.yaw=Math.atan2(p.x-target.x,p.z-target.z);
      window.__testBarStart=[p.x,p.z];
    });
    await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
    const reach=()=>document.querySelector('#prompt')?.textContent.includes('Toast with the bartender')&&Math.hypot(__city.P.pos.x-__testBarStart[0],__city.P.pos.z-__testBarStart[1])>1.5;
    if(touch){
      const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=width&&joy.y+joy.height<=height);
      const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-25}]});await page.waitForFunction(reach,null,{timeout:65000})}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
    }else{
      await page.keyboard.down('w');try{await page.waitForFunction(reach,null,{timeout:65000})}finally{await page.keyboard.up('w')}
    }
    assert.ok(await page.evaluate(()=>window.__city.P.onGround&&Math.abs(window.__city.P.pos.y-window.__cityProps.partyBarge.berth.deckY)<.12),'native approach stays grounded');
    console.log(label,'native bar approach stayed on real deck and original prompt visible');
  }
  assert.deepEqual(errors,[]);
 }finally{await ctx.close()}
 }
}
}finally{await browser.close()}

// Real city render and input regression for the opt-in art preview. Static, offline snapshot: no live sockets/API.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin;
const shots=process.env.EMBER_VISTA_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const closeOnly=process.env.EMBER_VISTA_VIEW==='close';
const architecture=process.env.EMBER_ARCHITECTURE_COMPARE==='1';
const snapshotOnly=process.env.EMBER_VISTA_SNAPSHOT==='1';
const priorArt=architecture||process.env.EMBER_RAIL_COMPARE==='1';
const views=closeOnly?[['close',{width:900,height:650},false,'-48,15,-133,0,32,-175']]:[
 ['desktop',{width:1024,height:680},false,'-112,69,-85,20,46,-145'],
 ['phone',{width:390,height:844},true,'-112,69,-85,0,43,-175']];
function worldSignature(){
 const c=window.__city;
 const points=v=>v.toArray().map(x=>+x.toFixed(6));
 return {towers:window.__towerShapes(),tokens:c.E.nodes.map(n=>[n.name,n.tvl,n.mc,n.price_xrp,n.pro24h,n.vol24h,n.holders,n.active,n.lockedShare,n.h,n.w,n.tier,points(n.pos)]),
   streets:c.streets.map(s=>[s.type,s.tag||null,s.c?points(s.c):points(s.a),s.c?s.r:points(s.b)]),
   pools:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,points(b.curve.getPoint(0)),points(b.curve.getPoint(.5)),points(b.curve.getPoint(1))]),
   weather:document.getElementById('weather').value,day:c.U.day.value};
}
function frameStats(){return new Promise(resolve=>{
 const city=window.__city,hook=window.__preRender||(window.__preRender=[]),d=[];let prev=performance.now();
 const sample=()=>{const now=performance.now();d.push(now-prev);prev=now;if(d.length===25){hook.splice(hook.indexOf(sample),1);resolve({d:d.slice(7),render:{...window.__info},memory:{...city.R.info.memory},programs:city.R.info.programs.length});}};hook.push(sample);
});}
try {for(const [label,viewport,mobile,cam] of views){
 let previous;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try {
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};});
   const page=await ctx.newPage(),faults=[];
   page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
   const q=new URLSearchParams({q:closeOnly?'medium':'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',shadercheck:'1',debug:'1',locktest:'1',weather:'clear',tod:'.32',cam});
   if(snapshotOnly)q.delete('locktest');if(enabled||priorArt)q.set('embervista','1');if(!enabled&&priorArt)q.set(architecture?'emberarchitecture':'emberrails','0');await page.goto(base+'/?'+q,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__cityLife?.ready&&window.__info?.calls>0&&window.__city.U.day.value===.32,null,{timeout:120000});
   await page.waitForFunction(()=>document.getElementById('loader')?.classList.contains('done'),null,{timeout:90000});
   await page.waitForFunction(()=>getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:12000});
   const art=await page.evaluate(()=>{
    const c=window.__city,cores=[],variants=new Set(),architectureVariants=new Set();
    for(const n of c.E.nodes){const materials=[];n.group?.traverse(o=>{const m=o.material;if(m?.uniforms?.uEmberCore){materials.push(m);variants.add(Object.hasOwn(m.defines,'EMBER_VISTA'));architectureVariants.add(Object.hasOwn(m.defines,'EMBER_ARCHITECTURE'));}});if(materials.some(m=>m.uniforms.uEmberCore.value===1))cores.push(n.name);}
    const hash=a=>{let h=2166136261;const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);for(const x of bytes)h=Math.imul(h^x,16777619);return h>>>0;};
    const rail=c.bridges.map(b=>({amm:b.p.amm,kind:b.solid.material.type,blend:b.solid.material.blending,colour:b.solid.material.color.getHexString(),act:b.actCol.getHexString(),op:b.solid.material.opacity,uniformOp:b.solid.material.uniforms?.op?.value,coords:b.solid.geometry.attributes.position.count,indices:b.solid.geometry.index.count,positionHash:hash(b.solid.geometry.attributes.position.array),indexHash:hash(b.solid.geometry.index.array),coreHash:hash(b.core.geometry.attributes.position.array),coreCoords:b.core.geometry.attributes.position.count,picked:c.pick.includes(b.solid)&&b.solid.userData.pool===b.p}));
    const gold=c.S.getObjectByName('AMM verified permanent LP gold core'),swirls=c.S.getObjectByName('AMM swirls');
    const landmarks=c.E.nodes.filter(n=>n.name==='BURN'||n.name==='XRPyro').map(n=>({name:n.name,top:n.top,roofY:n.roofY,pick:c.pick.includes(n.hit)&&n.hit.userData.node===n,hitPositions:hash(n.hit.geometry.attributes.position.array),hitIndices:hash(n.hit.geometry.index.array),hitPosition:n.hit.position.toArray(),coll:{x:n.coll.x,z:n.coll.z,h:n.coll.h,r:n.coll.r}}));
    return {landmarks,architectureVariants:[...architectureVariants],rail,gold:{coords:gold.geometry.attributes.position.count,shares:[...new Set(gold.geometry.attributes.gShare.array)],type:gold.material.type,order:gold.renderOrder,positionHash:hash(gold.geometry.attributes.position.array),fadeHash:hash(gold.geometry.attributes.gFade.array),shareHash:hash(gold.geometry.attributes.gShare.array),vertex:gold.material.vertexShader,shader:gold.material.fragmentShader},swirlCoords:swirls.geometry.attributes.position.count,strength:c.U.emberVista.value,cores:cores.sort(),variants:[...variants],camera:c.C.position.toArray(),target:c.orbit.target.toArray(),fog:c.S.fog.density,passCount:c.comp.passes.length,lights:c.S.children.filter(x=>x.isLight).length};
   });
   assert.equal(art.strength,enabled||priorArt?1:0);assert.ok(art.variants.length>0,'tower shader not found');assert.deepEqual(art.variants,[enabled||priorArt]);assert.deepEqual(art.architectureVariants,[enabled||priorArt&&!architecture]);assert.ok(art.landmarks.every(n=>n.pick));
   assert.deepEqual(art.cores,enabled||priorArt?['BURN','XRPyro']:[]);
   if(snapshotOnly)assert.deepEqual(art.gold.shares,[0],'offline snapshot must not invent any verified lock share');
   else assert.ok(art.gold.shares.some(x=>x>.8)&&art.gold.shares.includes(0),'existing synthetic verified/unverified LP cases must both remain');
   assert.ok(art.rail.every(r=>r.picked&&r.colour===r.act&&r.kind===(enabled||architecture?'ShaderMaterial':'MeshBasicMaterial')&&r.blend===(enabled||architecture?1:2)&&(!(enabled||architecture)||r.uniformOp===r.op)),'rail geometry remains pickable, exact activity hue and opacity data retained');
   const signature=await page.evaluate(worldSignature);
   let settled=true;
   try{await page.waitForFunction(()=>[window.__buildings2,window.__cityProps,window.__cityCitizens].every(x=>x?.ready||x?.error),null,{timeout:60000});}
   catch{settled=false;} // art correctness still runs even if an unrelated lazy asset is slow
   const metrics=await page.evaluate(frameStats);
   if(previous){assert.deepEqual(signature,previous.signature,'art pass may not alter token metrics, district placement, AMM or road geometry');
    assert.deepEqual(art.rail.map(({kind,blend,uniformOp,...r})=>r),previous.art.rail.map(({kind,blend,uniformOp,...r})=>r),'rail data, opacity activity, hit geometry and counts must remain exact');
    assert.deepEqual(art.gold,previous.art.gold,'verified LP core must not change');assert.deepEqual(art.landmarks,previous.art.landmarks,'landmark metric height, collider and native picker unchanged');
    assert.equal(art.swirlCoords,previous.art.swirlCoords);
    for(const k of ['camera','target','fog','passCount','lights'])assert.deepEqual(art[k],previous.art[k],k+' changed');
   }else previous={signature,art};
   console.log(JSON.stringify({label,enabled,priorArt,architecture,art:{...art,rail:art.rail.length},settled,frameMedianMs:median(metrics.d),frameMs:metrics.d,draw:metrics.render,objects:metrics.memory,programs:metrics.programs}));
   if(shots)await page.screenshot({path:`${shots}/${label}-${enabled?'after':'before'}.png`});
   if(enabled){
    // Focus the existing visible major rail halfway between towers, then use
    // real native mouse/touch input rather than calling showInfo directly.
    const pick=await page.evaluate(()=>{
     const c=window.__city;const b=c.bridges.filter(b=>!b.minor&&b.group.visible).sort((a,b)=>b.r-a.r)[0];
     const p=b.curve.getPoint(.5),dir=b.curve.getTangent(.5),side=dir.clone().set(-dir.z,0,dir.x).normalize();
     c.orbit.autoRotate=false;c.orbit.target.copy(p);c.C.position.copy(p).addScaledVector(side,Math.max(8,b.r*7));c.C.position.y+=Math.max(3,b.r*3);c.orbit.update();
     return {amm:b.p.amm,x:innerWidth/2,y:innerHeight/2};
    });
    await page.waitForFunction(()=>document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='CANVAS',null,{timeout:15000});
    if(mobile)await page.touchscreen.tap(pick.x,pick.y);else await page.mouse.click(pick.x,pick.y);
    await page.waitForFunction(amm=>window.__infoU?.pool?.amm===amm&&getComputedStyle(document.getElementById('info')).display!=='none',pick.amm,{timeout:15000});
    console.log('native pool inspection',label,pick.amm);
    await page.locator('#info .x').click();
    // Native tower picking, not merely identity in the world registry. Use a
    // known unobstructed vantage at the existing landmark's lower shaft.
    if(architecture&&snapshotOnly){
     const aimed=await page.evaluate(async()=>{const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,n=c.E.nodes.find(n=>n.name==='BURN'),ray=new THREE.Raycaster();c.orbit.autoRotate=false;
      for(const fraction of [.24,.32,.40,.52])for(let a=0;a<Math.PI*2;a+=Math.PI/4){const p=n.pos.clone();p.y=n.h*fraction;c.orbit.target.copy(p);c.C.position.copy(p).add(new THREE.Vector3(Math.cos(a)*n.w*4,2,Math.sin(a)*n.w*4));c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2(0,0),c.C);const first=ray.intersectObjects(c.pick.filter(o=>o.parent.visible!==false),false)[0];if(first?.object===n.hit)return {fraction,a};}return null;});assert.ok(aimed,'no unobstructed landmark ray at existing geometry');
     await page.waitForFunction(()=>document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='CANVAS');
     if(mobile)await page.touchscreen.tap(viewport.width/2,viewport.height/2);else await page.mouse.click(viewport.width/2,viewport.height/2);
     await page.waitForFunction(()=>window.__infoU?.node?.name==='BURN'&&getComputedStyle(document.getElementById('info')).display!=='none',null,{timeout:15000});
     console.log('native tower inspection',label,'BURN');await page.locator('#info .x').click();
    }
    // The existing time slider must take the preview in and out of twilight, never force time/weather.
    await page.evaluate(()=>{document.getElementById('tod').value='1'});
    await page.waitForFunction(()=>window.__city.U.day.value===1&&window.__city.U.emberVista.value===0);
    await page.evaluate(()=>{document.getElementById('tod').value='.32';window.__setBurnMode('explore');});
    await page.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.U.emberVista.value===1&&!window.__exploreLock?.());
    const start=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(mobile){
     const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=viewport.width&&joy.y+joy.height<=viewport.height,'mobile joystick offscreen');
     const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id=== 'joy',{x:joy.x+joy.width/2,y:joy.y+joy.height/2});assert.ok(hit,'mobile joystick covered');
     const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}
     finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
     await page.waitForFunction(()=>window.__city.input.joy.x===0&&window.__city.input.joy.y===0);
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
    const end=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(end[0]-start[0],end[2]-start[2])>1.25);
    console.log('native walk', label, start,end);
   }
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 }
}}finally{await browser.close()}

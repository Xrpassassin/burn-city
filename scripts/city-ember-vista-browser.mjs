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
const fireCompare=process.env.EMBER_FIRE_COMPARE==='1';
const waterCompare=process.env.EMBER_WATER_COMPARE==='1';
const blackHoleCompare=process.env.EMBER_BLACK_HOLE_COMPARE==='1';
const hubCompare=process.env.EMBER_HUB_COMPARE==='1';
const streetCompare=process.env.EMBER_STREET_COMPARE==='1';
const landscapeCompare=process.env.EMBER_LANDSCAPE_COMPARE==='1';
const snapshotOnly=process.env.EMBER_VISTA_SNAPSHOT==='1';
// Isolate the legacy Ember body shader comparison from the adopted BURN
// marble landmark. A separate native compatibility mode exercises the actual
// no-flag default with the same inputs, invariants and controls.
const adoptedBurn=process.env.EMBER_BURN_MARBLE_DEFAULT==='1';
const priorArt=hubCompare||architecture||fireCompare||waterCompare||blackHoleCompare||streetCompare||landscapeCompare||process.env.EMBER_RAIL_COMPARE==='1';
const views=closeOnly?[['close',{width:900,height:650},false,'-48,15,-133,0,32,-175']]:[
 ['desktop',{width:1024,height:680},false,'-112,69,-85,20,46,-145'],
 ['phone',{width:390,height:844},true,'-112,69,-85,0,43,-175']];
function worldSignature(){
 const c=window.__city;
 const points=v=>v.toArray().map(x=>+x.toFixed(6));
 return {satellites:window.__sats.map(s=>[s.x,s.z,s.w,s.h,s.rot]),colliders:c.colliders.map(p=>[p.x,p.z,p.r,p.h].map(x=>x===undefined?x:+x.toFixed(6))).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]),towers:window.__towerShapes(),tokens:c.E.nodes.map(n=>[n.name,n.tvl,n.mc,n.price_xrp,n.pro24h,n.vol24h,n.holders,n.active,n.lockedShare,n.h,n.w,n.tier,points(n.pos)]),
   streets:c.streets.map(s=>[s.type,s.tag||null,s.c?points(s.c):points(s.a),s.c?s.r:points(s.b)]),
   pools:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,points(b.curve.getPoint(0)),points(b.curve.getPoint(.5)),points(b.curve.getPoint(1))]),
   burnMarks:{summary:{...window.__marks},districts:c.E.nodes.map(n=>[n.name,n.scar_txs,n.burn_txs,n.burn_vol,n.marks,n.markInt,n.markIdx])},
   weather:document.getElementById('weather').value,day:c.U.day.value};
}
function frameStats(){return new Promise(resolve=>{
 const city=window.__city,hook=window.__preRender||(window.__preRender=[]),d=[];let prev=performance.now();
 const sample=()=>{const now=performance.now();d.push(now-prev);prev=now;if(d.length===25){hook.splice(hook.indexOf(sample),1);resolve({d:d.slice(7),render:{...window.__info},memory:{...city.R.info.memory},programs:city.R.info.programs.length});}};hook.push(sample);
});}
try {for(const [label,viewport,mobile,cam] of views.filter(v=>!process.env.EMBER_VISTA_ONLY||v[0]===process.env.EMBER_VISTA_ONLY)){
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
   q.set('immmausoleum','0');q.set('pyromausoleum','0');q.set('imgmausoleum','0');q.set('raccmausoleum','0');q.set('fusemausoleum','0');q.set('kyc3mausoleum','0'); // isolate the original Ember facade/core comparison
   if(!adoptedBurn)q.set('mausoleum','0');
   if(snapshotOnly)q.delete('locktest');if(enabled||priorArt)q.set('embervista','1');if(!enabled&&priorArt)q.set(hubCompare?'emberhub':streetCompare?'emberstreet':landscapeCompare?'emberlandscape':blackHoleCompare?'emberblackhole':waterCompare?'emberwater':fireCompare?'emberfire':architecture?'emberarchitecture':'emberrails','0');await page.goto(base+'/?'+q,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__cityLife?.ready&&window.__info?.calls>0&&window.__city.U.day.value===.32,null,{timeout:120000});
   await page.waitForFunction(()=>document.getElementById('loader')?.classList.contains('done'),null,{timeout:90000});
   await page.waitForFunction(()=>getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:12000});
   // Shoreline collision sampling includes the dock/deck exclusions. Their
   // builders are lazy; compare only after real fishing and boat docks exist.
   await page.waitForFunction(()=>window.__fishWorld&&window.__boatWorld&&typeof window.__deckAt==='function'&&window.__cityProps?.ready,null,{timeout:120000});
   // The cityProps ready flag precedes its deferred lake builder. Wait for
   // the mounted party barge as well, whose furniture/masts add 13 colliders
   // to the same whole-world signature compared below.
   await page.waitForFunction(()=>window.__cityProps?.partyBarge?.root?.parent&&
     window.__cityProps.partyBarge.berth&&window.__cityProps.partyBarge.root.parent.parent,
     null,{timeout:120000});
   // Imported city buildings replace placeholder collider heights when ready.
   // Snapshot the completed layout, not a timing-dependent mix of placeholder and final heights.
   await page.waitForFunction(()=>window.__buildings2?.ready===true,null,{timeout:120000});
   let settled=true;
   try{await page.waitForFunction(()=>[window.__cityProps,window.__cityCitizens].every(x=>x?.ready||x?.error),null,{timeout:60000});}
   catch{settled=false;} // unrelated citizen assets do not participate in collider authority
   if(waterCompare){await page.evaluate(close=>{
    // Position both comparisons at the same city-side lake frame. Look
    // toward the skyline from across the water (high/low graphics separate).
    const c=window.__city,e=window.__estate,camera=e.lakeC.clone();
    camera.addScaledVector(e.dir,e.D*(close?1.05:.86)).addScaledVector(e.side,e.Wd*(close?.63:.54));camera.y=close?8:62;
    const target=e.lakeC.clone().addScaledVector(e.dir,-e.D*.99).addScaledVector(e.side,e.Wd*(close?.12:.05));target.y=close?7:18;
    c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(camera);c.orbit.update();c.C.updateMatrixWorld(true);
   },closeOnly);
    // Fog density is recomputed from camera distance every rendered frame.
    // Compare after the relocated camera has actually rendered.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   }
   if(hubCompare){
    // Same near-ground perspective of the XRP central landmark. Existing
    // imported assets affect collider heights; wait before comparing signatures.
    await page.waitForFunction(()=>window.__buildings2?.ready||window.__buildings2?.error,null,{timeout:120000});
    await page.evaluate(mobile=>{
      const c=window.__city; c.orbit.autoRotate=false;
      c.orbit.target.set(0,22,0);c.C.position.set(mobile?26:22,6,mobile?32:22);
      c.orbit.update();c.C.updateMatrixWorld(true);
    },mobile);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   }
   if(streetCompare){
    // The optional imported facade kits intentionally update collider heights.
    // Capture both sides only after those kits finish or report an error.
    await page.waitForFunction(()=>window.__buildings2?.ready||window.__buildings2?.error,null,{timeout:120000});
    await page.evaluate(()=>{
      const c=window.__city;
      // Infill blocks near a road without the imported model replacement.
      const candidates=window.__sats.filter(s=>s.infill&&s.h>=6&&s.w>=2.5&&!(s._hidden||s.hidden)).sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));
      const lot=candidates.find(s=>[[-1,0],[1,0],[0,-1],[0,1]].some(([x,z])=>window.__onRoad(s.x+x*7,s.z+z*7)))||candidates[0];
      if(!lot)throw new Error('no ground-level infill lot');
      const side=[[-1,0],[1,0],[0,-1],[0,1]].find(([x,z])=>window.__onRoad(lot.x+x*7,lot.z+z*7))||[1,0];
      const target=c.orbit.target.set(lot.x,2.0,lot.z);
      c.C.position.copy(target);c.C.position.x+=side[0]*9;c.C.position.z+=side[1]*9;c.C.position.y=3.4;
      c.orbit.autoRotate=false;c.orbit.update();c.C.updateMatrixWorld(true);
    });
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   }
   if(landscapeCompare){
    await page.evaluate(mobile=>{
     const c=window.__city,e=window.__estate,tr=c.S.getObjectByName('shore-park-trunks');
     const a=tr.instanceMatrix.array, candidates=Array.from({length:tr.count},(_,i)=>({x:a[16*i+12],z:a[16*i+14]}));
     const shore=candidates.filter(p=>Math.hypot(p.x,p.z)>90).sort((p,q)=>Math.hypot(p.x-e.lakeC.x,p.z-e.lakeC.z)-Math.hypot(q.x-e.lakeC.x,q.z-e.lakeC.z))[0]||candidates[0];
     const target=c.orbit.target.set(shore.x,2.3,shore.z),camera=target.clone().addScaledVector(e.dir,mobile?20:17).addScaledVector(e.side,mobile?8:13);camera.y=mobile?7:6;
     c.orbit.autoRotate=false;c.C.position.copy(camera);c.orbit.update();c.C.updateMatrixWorld(true);
    },mobile);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   }
   if(blackHoleCompare){
    await page.waitForFunction(()=>window.__ammLock?.holes().length>0,null,{timeout:120000});
    await page.evaluate(mobile=>{
     const c=window.__city,holes=window.__ammLock.holes(),h=holes.find(h=>h.token==='BURN')||holes.reduce((a,b)=>b.R>a.R?b:a);
     const target=c.orbit.target.set(h.x,h.y-h.R*.93,h.z),d=h.R*(mobile?8.8:5.5);
     c.orbit.autoRotate=false;c.C.position.copy(target);c.C.position.x-=d*.8;c.C.position.z+=d*.6;c.C.position.y-=h.R*.62;
     c.orbit.update();c.C.updateMatrixWorld(true);
    },mobile);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   }
   const art=await page.evaluate(()=>{
    const c=window.__city,cores=[],variants=new Set(),architectureVariants=new Set(),streetVariants=new Set();
    for(const n of c.E.nodes){const materials=[];n.group?.traverse(o=>{const m=o.material;if(m?.uniforms?.uEmberCore){materials.push(m);variants.add(Object.hasOwn(m.defines,'EMBER_VISTA'));architectureVariants.add(Object.hasOwn(m.defines,'EMBER_ARCHITECTURE'));streetVariants.add(Object.hasOwn(m.defines,'EMBER_STREET'));}});if(materials.some(m=>m.uniforms.uEmberCore.value===1))cores.push(n.name);}
    const hash=a=>{let h=2166136261;const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);for(const x of bytes)h=Math.imul(h^x,16777619);return h>>>0;};
    const rail=c.bridges.map(b=>({amm:b.p.amm,kind:b.solid.material.type,blend:b.solid.material.blending,colour:b.solid.material.color.getHexString(),act:b.actCol.getHexString(),op:b.solid.material.opacity,uniformOp:b.solid.material.uniforms?.op?.value,coords:b.solid.geometry.attributes.position.count,indices:b.solid.geometry.index.count,positionHash:hash(b.solid.geometry.attributes.position.array),indexHash:hash(b.solid.geometry.index.array),coreHash:hash(b.core.geometry.attributes.position.array),coreCoords:b.core.geometry.attributes.position.count,picked:c.pick.includes(b.solid)&&b.solid.userData.pool===b.p}));
    const gold=c.S.getObjectByName('AMM verified permanent LP gold core'),swirls=c.S.getObjectByName('AMM swirls');
    const landmarks=c.E.nodes.filter(n=>n.name==='BURN'||n.name==='XRPyro').map(n=>({name:n.name,top:n.top,roofY:n.roofY,pick:c.pick.includes(n.hit)&&n.hit.userData.node===n,hitPositions:hash(n.hit.geometry.attributes.position.array),hitIndices:hash(n.hit.geometry.index.array),hitPosition:n.hit.position.toArray(),coll:{x:n.coll.x,z:n.coll.z,h:n.coll.h,r:n.coll.r}}));
    const fire=c.E.nodes.filter(n=>n.th.fire).map(n=>{
     const get=name=>n.group.getObjectByName('District fire '+name);
     const plume=get('plume'),embers=get('embers'),light=get('light'),shell=get('sheath');
     const points=o=>({count:o.geometry.attributes.position.count,size:o.material.size,colour:o.material.color.getHexString(),blend:o.material.blending});
     return {name:n.name,level:n.th.fire,geometry:{plume:points(plume),embers:points(embers),light:{colour:light.color.getHexString(),distance:light.distance,decay:light.decay,pos:light.position.toArray()},shell:shell?{vertices:hash(shell.geometry.attributes.position.array),indices:hash(shell.geometry.index.array),pos:shell.position.toArray(),blend:shell.material.blending}:null},plume:plume.material.opacity,embers:embers.material.opacity,light:light.intensity,sheath:shell?.material.uniforms.fireOpacity.value??null};
    });
    const e=window.__estate,w=window.__water;
    const lake={meshes:['estates-city-lake-water','estates-city-lake-sand','estates-city-island-bank'].map(name=>{
     const o=c.S.getObjectByName(name);return {name,pos:o.position.toArray(),order:o.renderOrder,vertices:hash(o.geometry.attributes.position.array),index:o.geometry.index?hash(o.geometry.index.array):null};
    }),frame:{lake:e.lakeC.toArray(),entry:e.islandEntrance.toArray(),bridge:e.bridgeStart.toArray(),bridgeLength:e.bridgeLength},
    // Check the authoritative shoreline/land and deck exclusion classification
    // on a coarse grid, independent of the rendered palette.
    samples:Array.from({length:13},(_,i)=>Array.from({length:13},(_,j)=>{
     const p=e.lakeC.clone().addScaledVector(e.side,e.Wd*(i-6)/5).addScaledVector(e.dir,e.D*(j-6)/5);
     return [e.inLake(p.x,p.z),e.inCityIsland(p.x,p.z),c.isCitySurfaceWet(p.x,p.z)];
    })),uniforms:{NT:w.defines.NT,NR:w.defines.NR,NF:w.defines.NF,gradeLinked:w.uniforms.emberGrade===c.U.emberVista,sunLinked:w.uniforms.sunD===c.U.sunD}};
    const lock=window.__ammLock,holes={draws:lock.draws(),particles:lock.particles,view:lock.view(),holes:lock.holes(),
      objects:lock.objs.map(o=>({count:o.count,transforms:hash(o.instanceMatrix.array),geometry:hash(o.geometry.attributes.position.array),indices:hash(o.geometry.index.array),colours:o.geometry.attributes.bp?hash(o.geometry.attributes.bp.array):null})),
      pickers:c.pick.filter(o=>o.userData.kind==='ammlock').map(o=>[o.userData.token,o.position.toArray(),o.scale.toArray(),hash(o.geometry.attributes.position.array)])};
    const landscape=['district-park-trunks','district-park-canopies','shore-park-grass','shore-park-trunks','shore-park-canopies'].map(name=>{
     const o=c.S.getObjectByName(name),a=o.instanceMatrix.array;
     const spots=Array.from({length:o.count},(_,i)=>{const x=a[16*i+12],z=a[16*i+14];return {x,z,road:window.__onRoad(x,z),wet:c.isCitySurfaceWet(x,z),colliders:c.colliders.filter(p=>Math.abs(p.x-x)<1e-3&&Math.abs(p.z-z)<1e-3).map(p=>[p.x,p.z,p.r,p.h])}});
     return {name,count:o.count,transforms:hash(a),spots,kind:o.material.type,transparent:o.material.transparent,colours:o.instanceColor?hash(o.instanceColor.array):null,geometry:hash(o.geometry.attributes.position.array),triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3};
    });
    const holeGrade=lock.objs.map(o=>Object.hasOwn(o.material.defines,'EMBER_BLACK_HOLE'));
    const hub=c.E.nodes.find(n=>n.name==='XRP');
    const hubPiers=hub.group.children.filter(o=>o.isMesh&&o.material?.color?.getHex()===0x10182c).map(o=>({batched:o.userData.batched||0,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3}));
    const burn=c.N.BURN,marble=burn.mausoleumMat;
    const burnMarble={active:!!marble,ashlar:!!marble&&Object.hasOwn(marble.defines,'BURN_ASHLAR'),
      accent:marble?.uniforms.accent.value.getHexString()??null,
      warmStone:!!marble&&burn.group.children.some(o=>o.material?.emissiveMap===marble.uniforms.whiteStone.value&&o.material.emissiveIntensity>0&&o.material.emissive.r>o.material.emissive.b)};
    return {burnMarble,hubPiers,landscape,holes,holeGrade,lake,waterGrade:Object.hasOwn(w.defines,'EMBER_WATER'),fire,landmarks,streetVariants:[...streetVariants],architectureVariants:[...architectureVariants],rail,gold:{coords:gold.geometry.attributes.position.count,shares:[...new Set(gold.geometry.attributes.gShare.array)],type:gold.material.type,order:gold.renderOrder,positionHash:hash(gold.geometry.attributes.position.array),fadeHash:hash(gold.geometry.attributes.gFade.array),shareHash:hash(gold.geometry.attributes.gShare.array),vertex:gold.material.vertexShader,shader:gold.material.fragmentShader},swirlCoords:swirls.geometry.attributes.position.count,strength:c.U.emberVista.value,cores:cores.sort(),variants:[...variants],camera:c.C.position.toArray(),target:c.orbit.target.toArray(),fog:c.S.fog.density,passCount:c.comp.passes.length,lights:c.S.children.filter(x=>x.isLight).length};
   });
   assert.equal(art.strength,enabled||priorArt?1:0);assert.ok(art.variants.length>0,'tower shader not found');assert.deepEqual(art.variants,[enabled||priorArt]);assert.deepEqual(art.architectureVariants,[enabled||priorArt&&!architecture]);assert.ok(art.landmarks.every(n=>n.pick));
   assert.equal(new URL(page.url()).searchParams.get('mausoleum'),adoptedBurn?null:'0');
   assert.deepEqual(art.burnMarble,adoptedBurn?{active:true,ashlar:true,accent:'ff8a35',warmStone:true}:{active:false,ashlar:false,accent:null,warmStone:false},'actual default warm BURN marble or explicit original-shader rollback');
   assert.deepEqual(art.cores,enabled||priorArt?(adoptedBurn?['XRPyro']:['BURN','XRPyro']):[]);
   assert.deepEqual(art.holeGrade,[blackHoleCompare?enabled:enabled||priorArt,blackHoleCompare?enabled:enabled||priorArt]);
   assert.equal(art.holes.draws,2);assert.equal(art.holes.particles,0);
   assert.equal(art.waterGrade,waterCompare?enabled:enabled||priorArt);
   assert.ok(art.lake.uniforms.gradeLinked&&art.lake.uniforms.sunLinked,'water uses the existing twilight and sunlight uniforms');
   assert.ok(art.fire.some(n=>n.name==='BURN')&&art.fire.some(n=>n.name==='XRPyro'),'both landmarks retain a fire effect');
   for(const f of art.fire){
    const soft=(fireCompare?enabled:enabled||priorArt)&&['BURN','XRPyro'].includes(f.name);
    assert.equal(f.plume,soft?.60:1);assert.equal(f.embers,soft?.52:1);
    if(f.sheath!==null)assert.equal(f.sheath,soft?.36:1);
    const baseIntensity=(f.level===2?1100:450)*(soft?.68:1);
    assert.ok(f.light>=baseIntensity*.7-1e-8&&f.light<=baseIntensity*1.2+1e-8,'point light retains grade-scaled flicker');
   }
   const hub=hubCompare?enabled:enabled||priorArt;
   assert.ok(art.hubPiers.some(o=>hub?o.batched===13:o.batched===0),'existing helipad shares a batch with twelve engineered ribs only in preview');
   assert.deepEqual(art.streetVariants,[streetCompare?enabled:enabled||priorArt]);
   const green=landscapeCompare?enabled:enabled||priorArt;
   assert.equal(art.landscape[1].kind,green?'MeshLambertMaterial':'MeshBasicMaterial');
   assert.equal(art.landscape[1].transparent,!green);
   assert.equal(art.landscape[4].triangles,green?80:18);
   assert.ok(art.landscape.every(x=>x.count>0));
   if(snapshotOnly)assert.deepEqual(art.gold.shares,[0],'offline snapshot must not invent any verified lock share');
   else assert.ok(art.gold.shares.some(x=>x>.8)&&art.gold.shares.includes(0),'existing synthetic verified/unverified LP cases must both remain');
   assert.ok(art.rail.every(r=>r.picked&&r.colour===r.act&&(r.kind==='ShaderMaterial'&&r.blend===1&&r.uniformOp===r.op||!(enabled||priorArt)&&r.kind==='MeshBasicMaterial'&&r.blend===2)),'rail geometry remains pickable, exact activity hue and opacity data retained (default rails may be the pneumatic glass ShaderMaterial)');
   const signature=await page.evaluate(worldSignature);
   const metrics=await page.evaluate(frameStats);
   if(previous){assert.deepEqual(signature,previous.signature,'art pass may not alter token metrics, district placement, AMM or road geometry');
    assert.deepEqual(art.rail.map(({kind,blend,uniformOp,...r})=>r),previous.art.rail.map(({kind,blend,uniformOp,...r})=>r),'rail data, opacity activity, hit geometry and counts must remain exact');
    assert.deepEqual(art.holes,previous.art.holes,'black-hole actual data, radius, altitude, orientation, geometry, tint and native picker unchanged');
    assert.deepEqual(art.gold,previous.art.gold,'verified LP core must not change');assert.deepEqual(art.fire.map(({plume,embers,light,sheath,...n})=>n),previous.art.fire.map(({plume,embers,light,sheath,...n})=>n),'all fire grade, count, position envelope, color and size geometry preserved');assert.deepEqual(art.landmarks,previous.art.landmarks,'landmark metric height, collider and native picker unchanged');
    assert.deepEqual(art.landscape.map(({name,count,transforms,spots})=>({name,count,transforms,spots})),previous.art.landscape.map(({name,count,transforms,spots})=>({name,count,transforms,spots})),'existing tree/grass transforms, occupancy, wet/road classification and colliders unchanged');
    assert.deepEqual(art.lake,previous.art.lake,'water/shore/bank geometry, authoritative wet boundaries, bridge and ripple budgets remain exact');
    assert.equal(art.swirlCoords,previous.art.swirlCoords);
    for(const k of ['camera','target','fog','passCount','lights'])assert.deepEqual(art[k],previous.art[k],k+' changed');
   }else previous={signature,art};
   console.log(JSON.stringify({label,enabled,priorArt,architecture,waterCompare,art:{...art,landscape:art.landscape.map(({spots,...x})=>x),rail:art.rail.length,lake:{...art.lake,samples:art.lake.samples.flat().length}},settled,frameMedianMs:median(metrics.d),frameMs:metrics.d,draw:metrics.render,objects:metrics.memory,programs:metrics.programs}));
   if(shots)await page.screenshot({path:`${shots}/${label}-${enabled?'after':'before'}.png`});
   if(enabled){
    if(blackHoleCompare){
     const aimed=await page.evaluate(async()=>{
      const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,holes=window.__ammLock.holes(),h=holes.find(h=>h.token==='BURN')||holes.reduce((a,b)=>b.R>a.R?b:a);
      const ray=new THREE.Raycaster(),p=new THREE.Vector3(h.x,h.y,h.z);
      const obj=c.pick.find(o=>o.userData.kind==='ammlock'&&o.userData.token===h.token);
      for(let a=0;a<Math.PI*2;a+=Math.PI/4){c.orbit.target.copy(p);c.C.position.copy(p).add(new THREE.Vector3(Math.cos(a)*h.R*3.5,-h.R*.5,Math.sin(a)*h.R*3.5));c.orbit.update();c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2(0,0),c.C);const first=ray.intersectObjects(c.pick.filter(o=>o.parent.visible!==false),false)[0];if(first?.object===obj)return h.token;}return null;
     });assert.ok(aimed,'native singularity picker should remain accessible');
     await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
     await page.waitForFunction(()=>document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='CANVAS',null,{timeout:15000});
     if(mobile)await page.touchscreen.tap(viewport.width/2,viewport.height/2);else await page.mouse.click(viewport.width/2,viewport.height/2);
     await page.waitForFunction(token=>document.querySelector('#info h2')?.textContent===token+' · black hole'&&getComputedStyle(document.getElementById('info')).display!=='none',aimed,{timeout:15000});
     if(snapshotOnly&&aimed==='BURN')assert.match(await page.locator('#info').innerText(),/historical visual estimate/i);
     console.log('native singularity inspection',label,aimed);await page.locator('#info .x').click();
    }
    // Focus the existing visible major rail halfway between towers, then use
    // real native mouse/touch input rather than calling showInfo directly.
    const pick=await page.evaluate(async()=>{
     const THREE=await import('/vendor/three/build/three.module.min.js'),c=window.__city,ray=new THREE.Raycaster();
     c.orbit.autoRotate=false;
     const ordered=c.bridges.filter(b=>!b.minor&&b.group.visible).sort((a,b)=>b.r-a.r);
     for(const b of ordered)for(const fraction of [.5,.4,.6])for(const sign of [1,-1]){
      const p=b.curve.getPoint(fraction),dir=b.curve.getTangent(fraction),side=dir.clone().set(-dir.z,0,dir.x).normalize();
      c.orbit.target.copy(p);c.C.position.copy(p).addScaledVector(side,sign*Math.max(8,b.r*7));c.C.position.y+=Math.max(3,b.r*3);c.orbit.update();
      c.C.updateMatrixWorld(true);c.S.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2(0,0),c.C);
      const first=ray.intersectObjects(c.pick.filter(o=>o.parent.visible!==false),false)[0];
      if(first?.object===b.solid)return {amm:b.p.amm,x:innerWidth/2,y:innerHeight/2,fraction,sign};
     }return null;
    });assert.ok(pick,'no unobstructed native pool ray from current camera');
    // Wait for an actual frame at the new view. A camera moved from the far
    // shore may otherwise still display its old scene on a slow renderer.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await page.waitForFunction(()=>document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='CANVAS',null,{timeout:15000});
    if(mobile)await page.touchscreen.tap(pick.x,pick.y);else await page.mouse.click(pick.x,pick.y);
    await page.waitForFunction(amm=>window.__infoU?.pool?.amm===amm&&getComputedStyle(document.getElementById('info')).display!=='none',pick.amm,{timeout:15000});
    console.log('native pool inspection',label,pick.amm);
    await page.locator('#info .x').click();
    // Native tower picking, not merely identity in the world registry. Use a
    // known unobstructed vantage at the existing landmark's lower shaft.
    if((architecture||(fireCompare||waterCompare)&&closeOnly)&&snapshotOnly){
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

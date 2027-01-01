// Native scene regression of continuous shoreline colour and unchanged geometry/navigation.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_SHORE_SHOTS;if(out)mkdirSync(out,{recursive:true});
const snaps=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({...(process.env.BEACH_CHROMIUM?{executablePath:process.env.BEACH_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const med=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const shoreReady=enabled=>{
 const c=window.__city,park=c?.S.getObjectByName('city-beach-parking');
 return window.__ready&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityScene==='xrpl'&&
   window.__traffic?.ready&&c.S.getObjectByName('street-fleet-0')&&!!park?.getObjectByName('beach-fleet-preview')&&window.__estate.beach.parkingPreview&&[0,4,11,20].every((k,i)=>{const band=c.S.getObjectByName('estates-city-shore-band-'+k+'-'+[4,11,20,25][i]);return band&&band.material.vertexColors===enabled})&&
   document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden';
};
// The decorative asset loader and motorboat dock finish independently of
// the fishing dock and loading veil. Compare fully registered *real* decks,
// not whichever asynchronous waterfront owners happened to finish first.
const waterfrontReady=()=>{
 const p=window.__cityProps,barge=p?.partyBarge,roost=p?.chickenWaterfront,decks=window.__decks||[];
 const e=window.__estate,fish=window.__fishWorld,boat=window.__boatWorld;
 return !!(e&&fish?.dock&&boat?.base&&typeof window.__deckAt==='function'&&p?.ready&&
   decks.some(d=>d.base===e.bridgeStart)&&decks.some(d=>d.base===fish.dock.base)&&decks.some(d=>d.base===boat.base)&&
   barge?.berth?.decks?.length===2&&barge.berth.decks.every(d=>decks.includes(d))&&roost?.place&&roost.root&&decks.length>=7);
};
const propAsset='/assets/props/fisher-boat.gltf';
try{
for(const [name,w,h,mobile,q] of [['desktop',960,640,false,'medium'],['phone',390,844,true,'low']]){
 let original;
 for(const enabled of [false,true]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 let releaseProps=()=>{};
 try{
 let requests=0;
 // Reproduce the actual mobile CI race with a pending genuine GLTF response.
 // No mocked deck, geometry, or world state: release the original request
 // once the old shoreline gate is true, then await its real registrations.
 const delayProps=mobile&&enabled;
 let propHeld=false,notifyHeld=()=>{};
 const propHoldReached=delayProps?new Promise(resolve=>{notifyHeld=resolve}):null;
 const pendingProps=delayProps?new Promise(resolve=>{releaseProps=resolve}):null;
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.endsWith('/assets/traffic/street-fleet.bin'))requests++;if(delayProps&&u.pathname===propAsset){propHeld=true;notifyHeld();await pendingProps;}if(snaps.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snaps.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 const propRequest=delayProps?page.waitForRequest(r=>new URL(r.url()).origin===base&&new URL(r.url()).pathname===propAsset,{timeout:180000}):null;
 await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.72&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet=1&emberparking=1&embershore='+(enabled?1:0),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(shoreReady,enabled,{timeout:180000});
 if(delayProps){
   await propRequest;await propHoldReached;
   assert.ok(propHeld,'genuine decorative prop asset is still pending');
   assert.equal(await page.evaluate(waterfrontReady),false,'old shoreline-ready gate cannot yet compare real wet/deck state');
   console.log(name,'original readiness reached while a real props asset was held; awaiting actual lake deck registrations');
   releaseProps();
 }
 await page.waitForFunction(waterfrontReady,null,{timeout:180000});
 const state=await page.evaluate(async mobile=>{
   const c=window.__city,e=window.__estate,park=c.S.getObjectByName('city-beach-parking');
   const p3=p=>p.toArray().map(v=>+v.toFixed(6));
   const dry=[],route=[];
   for(const x of [-2,-1,0,1,2])for(let z=2;z<=e.beach.walkEnd;z+=.5){
     const p=park.localToWorld(c.P.pos.clone().set(x,0,z));dry.push(!e.inLake(p.x,p.z)&&!e.inCityIsland(p.x,p.z)&&e.beach.contains(p.x,p.z));
   }
   const obstacles=c.colliders.filter(o=>o.r>0&&e.beach.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r]);
   for(const p of e.beach.route)route.push([+p.x.toFixed(6),+p.z.toFixed(6),!e.inLake(p.x,p.z)]);
   const junction=park.worldToLocal(c.P.pos.clone().set(e.beach.junction.x,0,e.beach.junction.z)).toArray();
   const roadO=park.worldToLocal(c.P.pos.clone().set(e.roadO.x,0,e.roadO.z)).toArray();
   const r0=e.beach.route[0];
   const routeStart=park.worldToLocal(c.P.pos.clone().set(r0.x,0,r0.z)).toArray();
   const {beachParkingPlan,beachApproachClearance}=await import('/js/beach-parking-plan.mjs');
   const meshLocal=p=>{const v=park.worldToLocal(c.P.pos.clone().set(p.x,0,p.z));return {x:v.x,z:v.z};};
   const clearance=beachApproachClearance(e.beach.route.map(meshLocal),beachParkingPlan(junction[0],e.beach.walkEnd));
   const fleet=park.getObjectByName('beach-fleet-preview');
   const a=fleet.geometry.attributes.position;const bounds=[];
   for(let j=0;j<a.count;j++)bounds.push([a.getX(j),a.getY(j),a.getZ(j)]);
   const meshes=park.children.filter(x=>x.isMesh).map(m=>[m.name,m.geometry.index.count/3]);
   const water=c.S.getObjectByName('estates-city-lake-water'),sand=c.S.getObjectByName('estates-city-lake-sand'),bank=c.S.getObjectByName('estates-city-island-bank');
   const bandNames=[0,4,11,20].map((k,i)=>'estates-city-shore-band-'+k+'-'+[4,11,20,25][i]);
   const bandMeshes=bandNames.map(n=>c.S.getObjectByName(n));
   const shoreline=[water,sand,bank,...bandMeshes].map(o=>({name:o.name,pos:o.position.toArray(),coords:Array.from(o.geometry.attributes.position.array),indices:Array.from(o.geometry.index.array),order:o.renderOrder,materials:(Array.isArray(o.material)?o.material:[o.material]).map(m=>({kind:m.type,transparent:m.transparent,depthWrite:m.depthWrite,side:m.side,fog:m.fog}))}));
   const bandRender=bandMeshes.map(m=>({colors:m.geometry.attributes.color?.count||0,vertices:m.geometry.attributes.position.count,triangles:m.geometry.index.count/3,vertexColors:m.material.vertexColors}));
   const seams=new Map();let matches=0;
   for(const m of bandMeshes){
     const p=m.geometry.attributes.position,colors=m.geometry.attributes.color;
     if(!colors)continue;
     for(let i=0;i<p.count;i++){
       const key=p.getX(i)+','+p.getZ(i),rgb=[colors.getX(i),colors.getY(i),colors.getZ(i)];
       if(seams.has(key)){const old=seams.get(key);if(old.every((v,j)=>v===rgb[j]))matches++;else throw Error('visible seam colour mismatch');}
       else seams.set(key,rgb);
     }
   }
   const {lakeDeckHeightAt}=await import('/js/lake-deck-support.mjs');
   const {STANDS,DECK_WORLD_Y,approachLength}=await import('/js/chicken-run-oval-layout.mjs');
   const {SHIP_MODEL,PIER_START}=await import('/js/pirate-party-barge-layout.mjs');
   const decks=window.__decks,fish=window.__fishWorld.dock,boat=window.__boatWorld,barge=window.__cityProps.partyBarge.berth,roost=window.__cityProps.chickenWaterfront.place;
   const same=(a,b)=>Math.abs(a-b)<1e-6;
   const sameXZ=(a,b)=>same(a.x,b.x)&&same(a.z,b.z);
   const expected=[
     ['gateway',e.bridgeStart,e.dir,e.side,-2,e.bridgeLength/2+5,3.8,.8],
     ['fishing',fish.base,fish.dir,fish.side,-3,21.6,2.1,1.2],
     ['motorboat',boat.base,fish.dir,fish.side,-3,15.6,1.8,1.2],
     ['Blacktide gangway',barge.shore,e.dir,e.side,PIER_START,barge.pierEnd,1.78,null],
     ['Blacktide ship',barge.origin,barge.fwd,e.dir,-5.42*barge.scale,6.23*barge.scale,SHIP_MODEL.deckHalf*barge.scale,null],
     ['Chicken Run approach',roost.toWorld(-roost.offset-6,0),roost.cross,roost.axis,0,approachLength(roost.offset),2.07,null],
     ['Chicken Run stands',roost.toWorld(STANDS.x,0),roost.axis,roost.cross,-STANDS.halfZ,STANDS.halfZ,STANDS.halfX,DECK_WORLD_Y],
   ];
   // Validate each existing owner and exact support bounds, not just a
   // count. Record actual height evidence at the center of every deck.
   const deckBounds=expected.map(([name,base,dir,side,v0,v1,hw,h])=>{
     const d=decks.find(d=>sameXZ(d.base,base)&&sameXZ(d.dir,dir)&&sameXZ(d.side,side)&&same(d.v0,v0)&&same(d.v1,v1)&&same(d.hw,hw));
     if(!d||(h===null?typeof d.heightAt!=='function':!same(d.h,h)))throw Error('missing or changed lake deck '+name);
     const mid=(d.v0+d.v1)/2,x=d.base.x+d.dir.x*mid,z=d.base.z+d.dir.z*mid;
     const support=lakeDeckHeightAt([d],x,z),live=window.__deckAt(x,z);
     if(!Number.isFinite(support)||!Number.isFinite(live)||live+1e-6<support||c.isCitySurfaceWet(x,z))throw Error('invalid native dry deck support '+name);
     return [name,d.base.x,d.base.z,d.dir.x,d.dir.z,d.side.x,d.side.z,d.v0,d.v1,d.hw,d.h??null,support,live];
   });
   const sampleDeckHeights=[];
   const samples=Array.from({length:64},(_,i)=>{
     const a=i/64*Math.PI*2,r=e.rho(a);
     const pt=f=>e.lakeC.clone().addScaledVector(e.dir,e.D*Math.sin(a)*r*f).addScaledVector(e.side,e.Wd*Math.cos(a)*r*f);
     return [.97,1.02,1.13].map(f=>{const p=pt(f);const h=lakeDeckHeightAt(decks,p.x,p.z),live=window.__deckAt(p.x,p.z),wet=c.isCitySurfaceWet(p.x,p.z);if(h!==live)throw Error('inconsistent native shoreline deck query '+i+'/'+f);sampleDeckHeights.push(h);return [e.inLake(p.x,p.z),e.inCityIsland(p.x,p.z),wet]});
   });
   return {shoreline,bandRender,matches,samples,deckBounds,sampleDeckHeights,deckCount:decks.length,sig:{park:p3(park.position),yaw:park.rotation.y,route,junction,roadO,routeStart,roadLen:e.roadLen,fleet:bounds},dry,obstacles,clearance,walkEnd:e.beach.walkEnd,meshes,q:c.TIER};
 },mobile);
 assert.equal(requests,1,'single shared licensed asset request');
 assert.equal(state.obstacles.length,0,'no solid props introduced on path');
 assert.ok(state.dry.every(Boolean),'entire crossing and full-width walkway stays dry and within beach footprint');
 assert.ok(state.sig.route.every(p=>p[2]));
 assert.ok(Math.abs(state.sig.routeStart[0]-state.sig.roadO[0])<.001&&state.sig.routeStart[2]>=state.sig.roadO[2]-.001&&state.sig.routeStart[2]<=state.sig.roadO[2]+state.sig.roadLen+.001,'access starts on actual existing highway');
 assert.equal(state.q,q);
 assert.ok(state.walkEnd>=26&&state.walkEnd<=34);
 assert.ok(state.clearance>=3.7,'existing road sweep stays clear of sidewalk and curb');
 assert.equal(state.deckBounds.length,7,'all seven real shoreline deck owners have validated bounds');
 assert.ok(state.deckCount>=state.deckBounds.length);
 assert.equal(state.sampleDeckHeights.length,192);
 // A real wet shoreline sample covered by any supported deck is dry for
 // walkers. Keep all uncovered water samples wet and outside samples dry.
 for(const [i,flags] of state.samples.flat().entries()){
   const [lake,island,wet]=flags,deck=state.sampleDeckHeights[i];
   assert.equal(wet,island||(lake&&deck==null),'live wet classification at all 192 exact sample positions');
 }
 assert.ok(state.samples.flat().some(([lake,island,wet],i)=>lake&&!island&&!wet&&state.sampleDeckHeights[i]!=null),'native sampled lake has supported dry deck');
 if(enabled){assert.deepEqual(state.sig,original.sig,'exact parking coordinates, route/junction, road start and fleet unchanged');assert.deepEqual(state.dry,original.dry);assert.deepEqual(state.samples,original.samples);assert.deepEqual(state.deckBounds,original.deckBounds,'all seven real deck bounds and heights unchanged');assert.deepEqual(state.sampleDeckHeights,original.sampleDeckHeights,'all 192 actual support samples unchanged');assert.equal(state.deckCount,original.deckCount);assert.deepEqual(state.shoreline,original.shoreline,'all shore/water/island vertices, indices, order and material depth behavior unchanged');assert.deepEqual(state.meshes,original.meshes);assert.equal(state.matches,3*(mobile?64:120));assert.ok(state.bandRender.every(m=>m.vertexColors&&m.colors===m.vertices));}
 else {assert.ok(state.bandRender.every(m=>!m.vertexColors&&!m.colors));original=state;}
 for(const view of ['near','wide']){
  const points=await page.evaluate(({mobile,view})=>{
   const c=window.__city,e=window.__estate,b=e.beach,park=c.S.getObjectByName('city-beach-parking');
   const walk=park.localToWorld(c.P.pos.clone().set(0,0,b.walkEnd)),delta=walk.clone().sub(e.lakeC);
   const n=mobile?64:120,a=Math.round((Math.atan2(delta.dot(e.dir)/e.D,delta.dot(e.side)/e.Wd)+.10)/2/Math.PI*n)/n*2*Math.PI;
   const p=k=>e.lakeC.clone().addScaledVector(e.side,Math.cos(a)*e.Wd*e.rho(a)+Math.sign(Math.cos(a))*k).addScaledVector(e.dir,Math.sin(a)*e.D*e.rho(a)+Math.sign(Math.sin(a))*k);
   const edge=p(0),out=p(1).sub(edge).normalize(),tangent=out.clone().set(out.z,0,-out.x);
   const focus=p(view==='near'?12:8);focus.y=0;
   const eye=edge.clone().addScaledVector(out,view==='near'?43:105).addScaledVector(tangent,view==='near'?8:80);eye.y=view==='near'?18:68;
   c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);
   return [2,3.5,4.5,8,10.5,11.5,15,19.5,20.5,23].map(k=>{const v=p(k);v.y=.19;v.project(c.C);return [k,v.x,v.y];});
  },{mobile,view});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const png=await page.screenshot(out?{path:out+'/'+name+'-'+view+'-'+(enabled?'after':'before')+'.png'}:{});
  if(view==='near'){
   const colors=await page.evaluate(async({data,points})=>{
    const bmp=await createImageBitmap(await (await fetch(data)).blob()),canvas=document.createElement('canvas');canvas.width=bmp.width;canvas.height=bmp.height;
    const g=canvas.getContext('2d');g.drawImage(bmp,0,0);
    return points.map(([k,u,v])=>{
      const x=Math.round((u*.5+.5)*canvas.width),y=Math.round((.5-v*.5)*canvas.height);
      if(x<2||y<2||x>=canvas.width-2||y>=canvas.height-2)return {k,screen:[x,y],rgb:null};
      const a=g.getImageData(x-1,y-1,3,3).data;
      const rgb=[0,1,2].map(j=>Array.from({length:9},(_,i)=>a[i*4+j]).sort((a,b)=>a-b)[4]);
      return {k,screen:[x,y],rgb};
    });
   },{data:'data:image/png;base64,'+png.toString('base64'),points});
   console.log(name,enabled,'near projected shore samples',JSON.stringify(colors));
   if(enabled){
    const changes=colors.filter((p,i)=>p.rgb&&original.colors[i].rgb&&p.rgb.reduce((n,v,j)=>n+Math.abs(v-original.colors[i].rgb[j]),0)>10);
    assert.ok(changes.length>=4,'visible native shoreline material changes at projected lake band samples');
   }else original.colors=colors;
  }
 }
 const stat=out?await page.evaluate(()=>new Promise(resolve=>{const hooks=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===10){hooks.splice(hooks.indexOf(sample),1);resolve({ms:ms.slice(3),render:{...window.__info}})}};hooks.push(sample);})):null;

 console.log(name,enabled,JSON.stringify({requests,walkEnd:state.walkEnd,clearance:state.clearance,drySamples:state.dry.length,meshes:state.meshes,bandRender:state.bandRender,sharedSeams:state.matches,obstacles:state.obstacles.length,routeLength:state.sig.route.length,junction:state.sig.junction,roadO:state.sig.roadO,routeStart:state.sig.routeStart,deckCount:state.deckCount,supportedShoreSamples:state.sampleDeckHeights.filter(h=>h!=null).length,frameMedianMs:stat?med(stat.ms):null,render:stat?.render}));
 if(enabled){
   await page.evaluate(()=>{
     const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
     const p=park.localToWorld(c.P.pos.clone().set(0,0,2)),face=park.localToWorld(c.P.pos.clone().set(0,0,18));
     if(!window.__walkTo(p.x,p.z,face))throw Error('native park entry');
     c.input.yp.yaw=Math.atan2(p.x-face.x,p.z-face.z);
   });
   await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
   const reach=threshold=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z>Math.min(threshold,window.__estate.beach.walkEnd-1)&&Math.abs(p.x)<1&&c.P.onGround};
   if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reach,15,{timeout:90000});await page.waitForFunction(reach,30,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   }else{await page.keyboard.down('w');try{await page.waitForFunction(reach,15,{timeout:90000});await page.waitForFunction(reach,30,{timeout:90000})}finally{await page.keyboard.up('w')}}
   console.log(name,"actual native parking-to-path walk passed");
   // Actual adjacent waterfront gameplay remains reachable; no commerce triggered.
   await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock tip spawn failed')});
   const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});
   if(mobile)await fish.tap();else{await fish.focus();await page.keyboard.press('Enter');}
   const aim=page.locator('#fGo');await aim.waitFor({state:'visible',timeout:12000});
   if(mobile)await aim.tap();else{assert.equal(await page.evaluate(()=>document.activeElement.id),'fGo');await page.keyboard.press('Enter');}
   // The existing aim phase intentionally has no Stop fishing button. Cast
   // into the water, then use the actual pre-hook Reel in action to cancel.
   const cancel=page.locator('#fStop');await cancel.waitFor({state:'visible',timeout:12000});
   if(mobile)await cancel.tap();else{await cancel.focus();await page.keyboard.press('Enter');}
   await page.locator('#fUI').waitFor({state:'hidden',timeout:12000});
   console.log(name,'native parking-to-path walk and real fishing cast/cancel passed');
 }
 assert.deepEqual(errors,[]);
 }finally{releaseProps();await ctx.close();}
 }
}
}finally{await browser.close();}

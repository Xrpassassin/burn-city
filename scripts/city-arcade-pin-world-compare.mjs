import A from 'node:assert/strict';import {chromium} from 'playwright';import {writeFileSync} from 'node:fs';import {ARCADE_PIN} from '../client/js/city-arcade-pin-core.mjs';
const base=new URL(process.argv[2]).origin,out=process.argv[3];A.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const snapshots=[];
try{for(const pin of [false,true]){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:.6,isMobile:true,hasTouch:true,serviceWorkers:'block'});await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const a=ARCADE_PIN.canonical,c=Math.cos(a.yaw),s=Math.sin(a.yaw),x=a.x+2.6*c-.8*s,z=a.z-2.6*s-.8*c;
 const q={mode:'explore',pos:[x,z,a.yaw+Math.PI].join(','),q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear',traffictest:''};if(!pin)q.arcadepin='0';await p.goto(base+'/?'+new URLSearchParams(q),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__props?.items&&window.__streetProps&&window.__cityProps?.ready&&window.__traffic?.ready&&window.__traffic?.pedSignals&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 // The CC BY district models asynchronously replace some procedural collider
 // heights when their genuine GLTF assets finish loading. Compare both worlds
 // only after the same real replacement geometry is mounted, never normalize
 // height, disable the models, or compare an early procedural snapshot.
 await p.waitForFunction(()=>{const b=window.__buildings2,c=window.__city;return b?.ready===true&&!b.error&&b.failed.length===0&&Array.isArray(b.lots)&&b.lots.length>0&&b.lots.every(l=>{const q=c.colliders.find(q=>Math.abs(q.x-l.x)<1e-6&&Math.abs(q.z-l.z)<1e-6);return q&&Number.isFinite(l.colH)&&q.h===l.h;});},null,{timeout:150000});
 const data=await p.evaluate(async()=>{const c=window.__city,L=window.__cityLife,T=window.__traffic,P=window.__cityProps,SP=window.__streetProps,pr=window.__props,{layoutShops,shopPropFootprints}=await import('/js/cityprops-core.mjs');
 const shop=L.shops.find(s=>s.id==='arcade'),vending=shopPropFootprints(layoutShops([shop])),claim={x:shop.x+Math.sin(shop.yaw)*4.5,z:shop.z+Math.cos(shop.yaw)*4.5,r:6.4};
 const tuple=o=>[o.x,o.z,o.r,o.h].map(v=>Number.isFinite(v)?Math.round(v*1e7)/1e7:null),same=(a,b)=>tuple(a).every((v,i)=>v===tuple(b)[i]),sort=a=>a.map(tuple).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const others=L.shops.filter(s=>s.id!=='arcade').map(s=>({id:s.id,x:s.x,z:s.z,yaw:s.yaw,door:s.door,solid:s.layout.solids.slice(0,10),street:c.streets.indexOf(s.s),m:s.m,len:s.len,side:s.side}));
 const graph=T.sim().G,lanes=graph.lanes.map(l=>({id:l.id,xs:Array.from(l.xs),zs:Array.from(l.zs),L:l.L,outs:l.outs.map(o=>o.id??o.to?.id??o.lane?.id??null)}));
 const signalPosts=window.__traffic.pedSignals?.placements||null;
 const b=window.__buildings2,buildings2={ready:b.ready,failed:b.failed.slice(),lots:b.lots.map(l=>({name:l.name,model:l.model,x:l.x,z:l.z,yaw:l.yaw,k:l.k,sy:l.sy,h:l.h,r:l.r,colH:l.colH,collider:tuple(c.colliders.find(o=>Math.abs(o.x-l.x)<1e-6&&Math.abs(o.z-l.z)<1e-6))}))};
 return {tier:c.TIER,scene:window.__cityScene,renderBudget:{cityLifeDraws:L.counts.drawCalls,streetDraws:SP.drawCalls,treeTris:SP.treeTris,arcadeCount:P.stats.arcade},buildings2,arcade:{id:shop.id,x:shop.x,z:shop.z,yaw:shop.yaw,door:shop.door,solids:shop.layout.solids},others,claim:tuple(claim),cabinets:vending.map(tuple),arcadeClaimCount:L.taken.filter(o=>same(o,claim)).length,arcadeCabinetCount:c.colliders.filter(o=>vending.some(v=>same(o,v))).length,cityTaken:sort(L.taken.filter(o=>!same(o,claim))),colliders:sort(c.colliders.filter(o=>!vending.some(v=>same(o,v)))),streetProps:SP.taken,streetCounts:SP.counts,baseProps:pr.items,lights:pr.lights,citySignals:L.signals.map(i=>({x:i.x,z:i.z,lamps:i.lamps.map(l=>({x:l.x,z:l.z}))})),lanes,trafficCap:T.stats().cap,pedSignalCount:window.__traffic.pedSignals?.count??null,signalPosts,otherDoors:P.doors.filter(d=>d.shop!=='arcade').map(d=>({shop:d.shop,x:d.x,z:d.z,yaw:d.yaw})),mart:L.aionMartLocation(),locker:L.aionFieldLockerLocation(),station:[L.police,L.fire,L.ems].map(v=>v&&({x:v.x,z:v.z,yaw:v.yaw,bays:v.bays})),power:L.power,wind:L.wind};});
 A.deepEqual(errors,[]);A.equal(data.scene,'xrpl');A.equal(data.tier,'low');A.equal(data.arcadeClaimCount,1);A.equal(data.arcadeCabinetCount,3);const expected=pin?ARCADE_PIN.canonical:ARCADE_PIN.legacy;A.ok(Math.hypot(data.arcade.x-expected.x,data.arcade.z-expected.z)<1e-6,'actual expected arcade anchor');snapshots.push(data);writeFileSync(out,JSON.stringify(snapshots));console.log('actual mounted low world',JSON.stringify({pin,arcade:data.arcade,colliders:data.colliders.length,taken:data.cityTaken.length,streetProps:data.streetProps.length,lanes:data.lanes.length,locker:!!data.locker,buildingModels:data.buildings2.lots.length,failedModels:data.buildings2.failed}));await ctx.close();
}
 const [a,b]=snapshots;
 // The only non-arcade change is a single actual sidewalk planter at the new
 // west cabinet: the native allocator cannot fit the old trunk and cabinet
 // bodies together. Reject any different deletion/addition or other drift.
 const planter={x:-29.219386265484612,z:95.24531048332064,r:1.3};
 const trunk=[-29.2193863,95.2453105,.2,3];
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 A.ok(Math.hypot(planter.x-ARCADE_PIN.cabinet.x,planter.z-ARCADE_PIN.cabinet.z)<.2+.5,'old planter trunk overlaps the physical cabinet');
 A.equal(a.colliders.filter(o=>equal(o,trunk)).length,1);
 A.equal(a.streetProps.filter(o=>equal(o,planter)).length,1);
 A.deepEqual(b.colliders,a.colliders.filter(o=>!equal(o,trunk)));
 A.deepEqual(b.streetProps,a.streetProps.filter(o=>!equal(o,planter)));
 A.deepEqual(b.streetCounts,{...a.streetCounts,planter:a.streetCounts.planter-1});
 for(const key of Object.keys(a).filter(x=>!['arcade','claim','cabinets','colliders','streetProps','streetCounts','renderBudget'].includes(x))){
  try{A.deepEqual(b[key],a[key]);}catch(e){console.log('unexpected non-arcade drift',key);throw e;}
 }
 A.equal(b.renderBudget.cityLifeDraws,a.renderBudget.cityLifeDraws);A.equal(b.renderBudget.streetDraws,a.renderBudget.streetDraws);A.equal(b.renderBudget.arcadeCount,3);A.equal(a.renderBudget.arcadeCount,3);A.deepEqual(b.renderBudget.treeTris,a.renderBudget.treeTris);
 A.notDeepEqual(b.claim,a.claim);A.ok(!b.cityTaken.some(o=>equal(o,a.claim)),'old arcade claim removed');
 A.ok(!a.cityTaken.some(o=>equal(o,b.claim)),'new arcade claim unique');
 A.ok(a.cabinets.every(o=>!b.colliders.some(v=>equal(v,o)))&&b.cabinets.every(o=>!a.colliders.some(v=>equal(v,o))),'no stale arcade collision footprint');
 console.log('native budgets',JSON.stringify([a.renderBudget,b.renderBudget]));
 console.log('exact world equality except arcade claim/three cabinets and the single physically overlapping planter; all roads, lanes, buildings, signals and other props unchanged');
}finally{await browser.close();}

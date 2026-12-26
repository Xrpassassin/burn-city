// Native actual default city comparison against independent server-published
// invariant reconstruction. Instrumentation only reads real construction inputs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {publishedBeachInvariants}=require('../server/beach-city-invariants');
const Eco=require('../server/eco'),Launchpad=require('../server/launchpad');
const expected=publishedBeachInvariants('xrpl');assert.ok(expected);assert.equal(expected.authority,false);assert.ok(expected.preEstatePlacement,'published fixture static placement must certify');assert.ok(expected.displayVehicles.parkedClear&&expected.displayVehicles.arrivalClear);assert.ok(expected.missing.includes('post-estate-colliders'));assert.ok(expected.missing.includes('current-server-vehicle-occupancy'));
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_INVARIANT_OUTPUT;if(out)mkdirSync(out,{recursive:true});
// Use exactly the independently read current server-published snapshots, not
// client-supplied candidate data. Other asset requests use the real scene server.
const files=new Map([['/data.js','window.ECO='+JSON.stringify(Eco.publishedLayoutSnapshot())+';'],['/launchpad.js','window.LAUNCHPAD='+JSON.stringify(Launchpad.publishedLayoutSnapshot())+';'],['/burned.js',readFileSync(new URL('../client/burned.js',import.meta.url))]]);
const app=readFileSync(new URL('../client/js/app.js',import.meta.url),'utf8'),estate=readFileSync(new URL('../client/js/estate.js',import.meta.url),'utf8');
const fixedMark='const mineEntranceReservations=reserveMineSite(mineEntranceSite,colliders);',knownMark='poolSegs=poolSegsAll;E.nodes.filter(n=>n.promoted).forEach(satsFor);',lakeMark='const geometry=buildBeachLayout({nodes,avoid,colliders,lakePref:window.__lakePref});';
const parkStartMark='const parks=districtParkCenters(CORE,c=>N[c],RING).map(p=>new THREE.Vector3(p.x,p.y,p.z));';
const parkEndMark="trunk.name='district-park-trunks';";
const railStartMark='const loop=new THREE.CatmullRomCurve3(pts,true);',railEndMark='const train=new THREE.InstancedMesh(new THREE.CapsuleGeometry(.9,3.6,4,10).rotateZ(Math.PI/2),bMat(0x7ee0ff,3),6);';
assert.ok([fixedMark,knownMark,parkStartMark,parkEndMark,railStartMark,railEndMark].every(mark=>app.includes(mark))&&estate.includes(lakeMark));
const appRead=app.replace(fixedMark,fixedMark+`
{const coord=p=>({x:p.x,z:p.z}),circle=c=>({x:c.x,z:c.z,r:c.r,h:c.h});window.__invariantProof={nodes:E.nodes.map(n=>({name:n.name,pos:coord(n.pos),w:n.w,h:n.h,distR:n.distR,minor:!!n.minor,promoted:!!n.promoted})),roads:streets.map(s=>s.type==='ring'?{type:'ring',c:coord(s.c),r:s.r}:{type:'line',a:coord(s.a),b:coord(s.b),...(s.ave?{ave:s.ave}:{})}),park:{...PARKA},launchpadCenter:coord(LPD.c),lotCount:LPD.lots.length,mine:mineEntranceSite,fixed:colliders.map(circle),mineReservations:mineEntranceReservations.map(circle)};}
`).replace(knownMark,knownMark+`\nwindow.__invariantProof.known=colliders.map(c=>({x:c.x,z:c.z,r:c.r,h:c.h}));\n`)
.replace(parkStartMark,parkStartMark+`
{const old=[];CORE.filter(c=>N[c]).forEach((c,i,arr)=>{const a=N[c].ang+Math.PI/arr.length;old.push({x:Math.cos(a)*RING,y:0,z:Math.sin(a)*RING})});for(let i=0;i<6;i++){const a=i/6*6.283+.3;old.push({x:Math.cos(a)*103,y:0,z:Math.sin(a)*103})}window.__invariantProof.parkStart=colliders.length;window.__invariantProof.parkCenters=parks.map(({x,y,z})=>({x,y,z}));window.__invariantProof.oldParkCenters=old;}
`).replace(parkEndMark,`window.__invariantProof.parkEnd=colliders.length;\n`+parkEndMark)
.replace(railStartMark,railStartMark+`
{const old=[];for(let i=0;i<64;i++){const a=i/64*6.283;old.push({x:Math.cos(a)*96,y:26+Math.sin(a*3)*3,z:Math.sin(a)*96})}window.__invariantProof.railStart=colliders.length;window.__invariantProof.railPoints=pts.map(({x,y,z})=>({x,y,z}));window.__invariantProof.oldRailPoints=old;}
`).replace(railEndMark,`window.__invariantProof.railEnd=colliders.length;\n`+railEndMark);
const fallbackMark='let arrivingCar=null;';assert.ok(estate.includes(fallbackMark));
const estateRead=estate.replace(fallbackMark,`
if(window.__invariantProof){const buckets=Array.from({length:6},()=>0);for(const mesh of parkedBlocks){const a=mesh.geometry.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getZ(i),slot=Math.round(x/6.2+2.5);if(slot<0||slot>5||slot===2||Math.abs(x-(slot-2.5)*6.2)>1.25+1e-5||z<-6.2-1e-5||z>-1.8+1e-5)throw Error('actual fallback chassis outside shared footprint');buckets[slot]++;}}window.__invariantProof.parkedFallbackVertices=buckets;}
`+fallbackMark).replace(lakeMark,lakeMark+`
if(window.__invariantProof){const {best,cityEdge,lakeC,k0,D,Wd,dir,side,roadO,hwOff,hwJoin,junction,origin,controlPoints,route,hub}=geometry;window.__invariantProof.lake={best,cityEdge,lakeC,k0,D,Wd};window.__invariantProof.rhoExact=Array.from({length:512},(_,i)=>i*Math.PI/256).every(a=>geometry.rho(a)===1+.12*Math.sin(3*a+1.3)+.07*Math.sin(5*a+.4)+.035*Math.sin(9*a+2.1));window.__invariantProof.preEstateGeometry={best,cityEdge,lakeC,k0,dir,side,roadO,hwOff,hwJoin,junction,origin,controlPoints,route};window.__invariantProof.hub={pos:{x:hub.pos.x,z:hub.pos.z},distR:hub.distR};window.__invariantProof.atBeach=colliders.map(c=>({x:c.x,z:c.z,r:c.r,h:c.h}));}
`);
const browser=await chromium.launch({...(process.env.BEACH_CHROMIUM?{executablePath:process.env.BEACH_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [tier,w,h,mobile] of [['low',390,844,true],['medium',960,640,false],['high',960,640,false],['highMobile',390,844,true]]){
 if(process.env.BEACH_INVARIANT_ONLY&&process.env.BEACH_INVARIANT_ONLY!==tier)continue;
 const q=tier==='highMobile'?'high':tier,ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(files.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:files.get(u.pathname)});if(u.pathname==='/js/app.js')return r.fulfill({status:200,contentType:'application/javascript',body:appRead});if(u.pathname==='/js/estate.js')return r.fulfill({status:200,contentType:'application/javascript',body:estateRead});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.72',{waitUntil:'domcontentloaded'});
 try{await page.waitForFunction(()=>window.__ready&&window.__invariantProof?.atBeach&&window.__estate?.beach?.placementFound&&window.__fishWorld&&window.__cityCitizens?.ready&&window.__estate.beach.visitorWorld?.clock()>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});}catch(e){console.log(tier,'boot failure',errors);throw e;}
 const actual=await page.evaluate(async()=>{const c=window.__city,b=window.__estate.beach,e=window.__estate,W=b.visitorWorld;const p=(x,z)=>({x:b.origin.x+e.side.x*x+e.dir.x*z,z:b.origin.z+e.side.z*x+e.dir.z*z});const lanes=[-1.15,0,1.15].map(x=>b.visitorWorld.segment(p(x,2.8),p(x,24)));
 const {followBeachRoute}=await import('/js/beach-traffic-route.mjs'),{beachVisitState}=await import('/js/beach-visit-cycle.mjs'),{certifyBeachDisplayClearance}=await import('/js/beach-vehicle-clearance.mjs');
 const oldVehicleClearance=certifyBeachDisplayClearance({origin:b.origin,dir:e.dir,side:e.side,route:b.route},{halfWidth:1.78});
 const car=c.S.getObjectByName('beach-arrival-car'),clock=W.clock(),state=beachVisitState(clock),target=followBeachRoute(b.route,state.progress);
 const arrival=car?{x:car.position.x,z:car.position.z,yaw:car.rotation.y,expectedX:target.x,expectedZ:target.z,expectedYaw:target.yaw+(state.stage==='depart'?Math.PI:0),meshes:car.children.map(o=>{o.geometry.computeBoundingBox();const a=o.geometry.boundingBox;return{x0:a.min.x+o.position.x,x1:a.max.x+o.position.x,z0:a.min.z+o.position.z,z1:a.max.z+o.position.z};})}:null;
 const edge=[-1,1].map(s=>({inner:W.safe(W.point(s*1.57,3)),outer:W.safe(W.point(s*1.77,3)),step:W.segment(W.point(s*1.15,3),W.point(s*1.77,3))}));
 return {...window.__invariantProof,tier:c.TIER,placement:b.placementFound,displayClearance:b.displayClearance,oldVehicleClearance,arrival,edge,beachOrigin:{x:b.origin.x,z:b.origin.z},route:b.route,lanes,postEstateCount:c.colliders.length,postEstateDelta:(()=>{const key=o=>JSON.stringify([o.x,o.z,o.r,o.h]),left=new Map();for(const o of window.__invariantProof.atBeach){const k=key(o);left.set(k,(left.get(k)||0)+1);}let added=0;for(const o of c.colliders){const k=key(o),n=left.get(k)||0;if(n)left.set(k,n-1);else added++;}return{added,removed:[...left.values()].reduce((a,b)=>a+b,0)};})(),actualObstacles:c.colliders.filter(o=>o.r>0&&b.contains(o.x,o.z,o.r+.5)).map(o=>({x:o.x,z:o.z,r:o.r}))};});
 const t=expected.tierKnown[tier];
 // The first differing coordinate and count are printed before failure, without
 // weakening exact comparison or moving the real scene to fit the audit.
 let maxDelta=0;
 function compare(label,a,b){
   function walk(x,y,at,key){
     if(typeof x==='number'&&typeof y==='number'){
       assert.ok(Number.isFinite(x)&&Number.isFinite(y),at+' finite');
       const d=Math.abs(x-y);maxDelta=Math.max(maxDelta,d);
       if(['roadIndex','radius','gap','k0','D','Wd','ave'].includes(key))assert.equal(x,y,at+' discrete');
       else assert.ok(d<=1e-9,`${at}: ${x} != ${y}, delta ${d}`);
       return;
     }
     if(Array.isArray(x)||Array.isArray(y)){assert.ok(Array.isArray(x)&&Array.isArray(y),at+' array');assert.equal(x.length,y.length,at+' exact count');for(let i=0;i<x.length;i++)walk(x[i],y[i],at+'['+i+']',key);return;}
     if(x&&y&&typeof x==='object'&&typeof y==='object'){assert.deepEqual(Object.keys(x).sort(),Object.keys(y).sort(),at+' schema');for(const k of Object.keys(x))walk(x[k],y[k],at+'.'+k,k);return;}
     assert.equal(x,y,at+' exact');
   }
   try{walk(a,b,tier+' '+label,'');}catch(e){console.log('MISMATCH',tier,label,e.message);throw e;}
 }
 assert.equal(actual.tier,q);compare('nodes',actual.nodes,expected.nodes);compare('roads',actual.roads,expected.roads);compare('park',actual.park,expected.park);compare('launchpad',actual.launchpadCenter,expected.launchpadCenter);compare('mine',actual.mine,expected.mine);compare('mine reservations',actual.mineReservations,t.mineReservations);compare('fixed',actual.fixed,t.fixed);compare('known before late scenery',actual.known,t.known);compare('lake frame',actual.lake,expected.lake);assert.ok(actual.rhoExact,'authored lake shore function unchanged exactly');assert.equal(actual.lotCount,t.lotCount);
 compare('known prefix at beach',actual.atBeach.slice(0,t.known.length),t.known);
 // The NEW proof closes the earlier pre-Estate decoration gap: exact actual
 // stages exhaust the tail and each physical collider is inside its source-
 // derived envelope, including the highway's conditional clearance.
 assert.deepEqual(actual.parkCenters,actual.oldParkCenters,'legacy park centers unchanged');assert.deepEqual(actual.railPoints,actual.oldRailPoints,'legacy monorail waypoints unchanged');
 assert.equal(actual.parkStart,t.known.length);assert.equal(actual.parkEnd,actual.railStart);assert.equal(actual.railEnd,actual.atBeach.length);
 assert.ok(actual.parkEnd>actual.parkStart&&actual.railEnd>actual.railStart);
 const groups=[['park',actual.atBeach.slice(actual.parkStart,actual.parkEnd)],['monorail',actual.atBeach.slice(actual.railStart,actual.railEnd)]];
 const near=c=>Math.hypot(c.x-actual.hub.pos.x,c.z-actual.hub.pos.z)<actual.hub.distR*2.2;
 let smallestEnvelopeSlack=Infinity,smallestHighwaySlack=Infinity;
 for(const [kind,rows] of groups)for(const c of rows){
  const candidates=expected.preEstateEnvelopes.filter(e=>e.kind===kind).map(e=>{const d=Math.hypot(c.x-e.x,c.z-e.z);return{physical:e.r-d-c.r,highway:e.searchR+(near(e)?22:8)-d-c.r-(near(c)?22:8)};}).filter(e=>e.physical>=0&&e.highway>=0);
  assert.ok(candidates.length,kind+' actual circle must fit conservative envelope '+JSON.stringify(c));
  smallestEnvelopeSlack=Math.min(smallestEnvelopeSlack,Math.max(...candidates.map(e=>e.physical)));smallestHighwaySlack=Math.min(smallestHighwaySlack,Math.max(...candidates.map(e=>e.highway)));
 }
 compare('certified actual pre-Estate placement',actual.preEstateGeometry,expected.preEstatePlacement.geometry);
 compare('actual decorative vehicle sweep',actual.displayClearance,expected.displayVehicles);
 assert.ok(actual.displayClearance.arrivalClear&&actual.displayClearance.parkedClear&&actual.oldVehicleClearance.arrivalClearance<0);
 assert.ok(actual.parkedFallbackVertices.every((v,i)=>i===2?v===0:v>0),'five actual fallback cars retain original slots');
 assert.ok(actual.edge.every(e=>e.inner&&!e.outer&&!e.step),'real visitor walk rejects old off-side body position');
 assert.equal(!!actual.arrival,tier!=='low','existing low-tier no-arrival and all other actual arrival meshes preserved');
 if(actual.arrival){const a=actual.arrival;assert.ok(Math.abs(a.x-a.expectedX)<1e-6&&Math.abs(a.z-a.expectedZ)<1e-6&&Math.abs(a.yaw-a.expectedYaw)<1e-6,'actual car follows authored interpolated route');assert.ok(a.meshes.every(m=>m.x0>=-1.1-1e-6&&m.x1<=1.1+1e-6&&m.z0>=-2-1e-6&&m.z1<=2+1e-6));}

 assert.equal(actual.postEstateCount,actual.atBeach.length+actual.postEstateDelta.added-actual.postEstateDelta.removed,'measured later collision stream, not admitted');assert.ok(actual.lanes.every(Boolean));assert.equal(actual.actualObstacles.length,0);assert.equal(expected.authority,false);assert.deepEqual(errors,[]);
 const summary={tier,maxDelta,nodes:actual.nodes.length,roads:actual.roads.length,fixed:t.fixed.length,known:t.known.length,actualAtBeach:actual.atBeach.length,lateEnvelopeCovered:actual.atBeach.length-t.known.length,parkTrees:actual.parkEnd-actual.parkStart,railPylons:actual.railEnd-actual.railStart,smallestEnvelopeSlack,smallestHighwaySlack,postEstateCount:actual.postEstateCount,postEstateDelta:actual.postEstateDelta,remainingMissing:expected.missing,preEstatePlacement:expected.preEstatePlacement.geometry,continuousClearance:expected.preEstatePlacement.lanes,displayVehicles:actual.displayClearance,oldArrivalClearance:actual.oldVehicleClearance.arrivalClearance,actualArrival:actual.arrival,edge:actual.edge,parkedFallbackVertices:actual.parkedFallbackVertices,mine:actual.mine.center,lake:actual.lake,beachOrigin:actual.beachOrigin,lanes:actual.lanes,invariantDigest:expected.invariantDigest,knownDigest:createHash('sha256').update(JSON.stringify(t.known)).digest('hex'),authority:false};
 console.log('ACTUAL INVARIANT PARITY',JSON.stringify(summary));if(out)writeFileSync(`${out}/${tier}.json`,JSON.stringify(summary,null,2));
 // Keep the user entry point playable after the fixed coordinate refactor.
 if(tier==='low'||tier==='medium'){
 // Real local named actors (not an authority claim) use the tighter boundary.
 await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),focus=park.localToWorld(c.P.pos.clone().set(0,1,20)),eye=park.localToWorld(c.P.pos.clone().set(5,4.5,9));c.orbit.autoRotate=false;c.orbit.target.copy(focus);c.C.position.copy(eye);c.orbit.update();c.C.updateMatrixWorld(true);});
 await page.waitForFunction(()=>{const a=window.__cityCitizens.agents.filter(a=>a.beach);return a.length===3&&a.every(v=>!v.hidden)&&a.some(v=>v.slot?.root.visible);},null,{timeout:160000});
 const movers=await page.evaluate(()=>new Promise(resolve=>{const samples=[],W=window.__estate.beach.visitorWorld;let n=0;function frame(){samples.push(window.__cityCitizens.agents.filter(a=>a.beach&&!a.hidden).map(a=>({id:a.beach.id,local:W.local(a),safe:W.safe(a),wet:window.__estate.inLake(a.x,a.z)})));if(++n<12)requestAnimationFrame(frame);else resolve(samples)}requestAnimationFrame(frame)}));
 assert.ok(movers.every(s=>s.every(a=>a.safe&&!a.wet&&Math.abs(a.local.x)<=1.58+1e-9)));assert.ok(movers[0].length===3&&new Set(movers[0].map(a=>a.id)).size===3);
 if(out){writeFileSync(`${out}/${tier}-visitors.json`,JSON.stringify(movers,null,2));await page.screenshot({path:`${out}/${tier}-walkway.png`});}

 await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.localToWorld(c.P.pos.clone().set(0,0,6)),f=park.localToWorld(c.P.pos.clone().set(0,0,18));if(!window.__walkTo(p.x,p.z,f))throw Error('native walk entry');c.input.yp.yaw=Math.atan2(p.x-f.x,p.z-f.z);});
 const reach=()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z>14&&Math.abs(p.x)<1&&c.P.onGround;};
 if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reach,null,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
 else{await page.keyboard.down('w');try{await page.waitForFunction(reach,null,{timeout:90000});}finally{await page.keyboard.up('w');}}
 await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock entry');});
 const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});if(mobile)await fish.tap();else await fish.press('Enter');
 const aim=page.locator('#fGo');await aim.waitFor({state:'visible',timeout:12000});if(mobile)await aim.tap();else await aim.press('Enter');
 const cancel=page.locator('#fStop');await cancel.waitFor({state:'visible',timeout:12000});if(mobile)await cancel.tap();else await cancel.press('Enter');
 await page.locator('#fUI').waitFor({state:'hidden',timeout:12000});assert.deepEqual(errors,[]);console.log(tier,'native walkway and fishing passed');
 }
 }finally{await ctx.close();}
}}finally{await browser.close();}

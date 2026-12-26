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
const expected=publishedBeachInvariants('xrpl');assert.ok(expected);assert.equal(expected.authority,false);
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_INVARIANT_OUTPUT;if(out)mkdirSync(out,{recursive:true});
// Use exactly the independently read current server-published snapshots, not
// client-supplied candidate data. Other asset requests use the real scene server.
const files=new Map([['/data.js','window.ECO='+JSON.stringify(Eco.publishedLayoutSnapshot())+';'],['/launchpad.js','window.LAUNCHPAD='+JSON.stringify(Launchpad.publishedLayoutSnapshot())+';'],['/burned.js',readFileSync(new URL('../client/burned.js',import.meta.url))]]);
const app=readFileSync(new URL('../client/js/app.js',import.meta.url),'utf8'),estate=readFileSync(new URL('../client/js/estate.js',import.meta.url),'utf8');
const fixedMark='const mineEntranceReservations=reserveMineSite(mineEntranceSite,colliders);',knownMark='poolSegs=poolSegsAll;E.nodes.filter(n=>n.promoted).forEach(satsFor);',lakeMark='const geometry=buildBeachLayout({nodes,avoid,colliders,lakePref:window.__lakePref});';
assert.ok(app.includes(fixedMark)&&app.includes(knownMark)&&estate.includes(lakeMark));
const appRead=app.replace(fixedMark,fixedMark+`
{const coord=p=>({x:p.x,z:p.z}),circle=c=>({x:c.x,z:c.z,r:c.r,h:c.h});window.__invariantProof={nodes:E.nodes.map(n=>({name:n.name,pos:coord(n.pos),w:n.w,h:n.h,distR:n.distR,minor:!!n.minor,promoted:!!n.promoted})),roads:streets.map(s=>s.type==='ring'?{type:'ring',c:coord(s.c),r:s.r}:{type:'line',a:coord(s.a),b:coord(s.b),...(s.ave?{ave:s.ave}:{})}),park:{...PARKA},launchpadCenter:coord(LPD.c),lotCount:LPD.lots.length,mine:mineEntranceSite,fixed:colliders.map(circle),mineReservations:mineEntranceReservations.map(circle)};}
`).replace(knownMark,knownMark+`\nwindow.__invariantProof.known=colliders.map(c=>({x:c.x,z:c.z,r:c.r,h:c.h}));\n`);
const estateRead=estate.replace(lakeMark,lakeMark+`
if(window.__invariantProof){const {best,cityEdge,lakeC,k0,D,Wd}=geometry;window.__invariantProof.lake={best,cityEdge,lakeC,k0,D,Wd};window.__invariantProof.atBeach=colliders.map(c=>({x:c.x,z:c.z,r:c.r,h:c.h}));}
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
 try{await page.waitForFunction(()=>window.__ready&&window.__invariantProof?.atBeach&&window.__estate?.beach?.placementFound&&window.__fishWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});}catch(e){console.log(tier,'boot failure',errors);throw e;}
 const actual=await page.evaluate(()=>{const c=window.__city,b=window.__estate.beach,e=window.__estate;const p=(x,z)=>({x:b.origin.x+e.side.x*x+e.dir.x*z,z:b.origin.z+e.side.z*x+e.dir.z*z});const lanes=[-1.15,0,1.15].map(x=>b.visitorWorld.segment(p(x,2.8),p(x,24)));return {...window.__invariantProof,tier:c.TIER,placement:b.placementFound,beachOrigin:{x:b.origin.x,z:b.origin.z},route:b.route,lanes,actualObstacles:c.colliders.filter(o=>o.r>0&&b.contains(o.x,o.z,o.r+.5)).map(o=>({x:o.x,z:o.z,r:o.r}))};});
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
 assert.equal(actual.tier,q);compare('nodes',actual.nodes,expected.nodes);compare('roads',actual.roads,expected.roads);compare('park',actual.park,expected.park);compare('launchpad',actual.launchpadCenter,expected.launchpadCenter);compare('mine',actual.mine,expected.mine);compare('mine reservations',actual.mineReservations,t.mineReservations);compare('fixed',actual.fixed,t.fixed);compare('known before late scenery',actual.known,t.known);compare('lake frame',actual.lake,expected.lake);assert.equal(actual.lotCount,t.lotCount);
 compare('known prefix at beach',actual.atBeach.slice(0,t.known.length),t.known);assert.ok(actual.atBeach.length>t.known.length,'real late collision stream remains independently unverified by server');assert.ok(actual.lanes.every(Boolean));assert.equal(actual.actualObstacles.length,0);assert.equal(expected.authority,false);assert.deepEqual(errors,[]);
 const summary={tier,maxDelta,nodes:actual.nodes.length,roads:actual.roads.length,fixed:t.fixed.length,known:t.known.length,actualAtBeach:actual.atBeach.length,lateUnknown:actual.atBeach.length-t.known.length,mine:actual.mine.center,lake:actual.lake,beachOrigin:actual.beachOrigin,lanes:actual.lanes,invariantDigest:expected.invariantDigest,knownDigest:createHash('sha256').update(JSON.stringify(t.known)).digest('hex'),authority:false};
 console.log('ACTUAL INVARIANT PARITY',JSON.stringify(summary));if(out)writeFileSync(`${out}/${tier}.json`,JSON.stringify(summary,null,2));
 // Keep the user entry point playable after the fixed coordinate refactor.
 if(tier==='low'||tier==='medium'){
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

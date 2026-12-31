// Actual browser scene and frozen legacy THREE placement on identical real inputs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MOTION } from '../client/js/player-motion.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const out=process.env.BEACH_LAYOUT_OUTPUT;if(out)mkdirSync(out,{recursive:true});
const files=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const fixture=readFileSync(new URL('./fixtures/beach-layout-legacy.mjs',import.meta.url),'utf8');
const source=readFileSync(new URL('../client/js/estate.js',import.meta.url),'utf8');
const marker='const geometry=buildBeachLayout({nodes,avoid,colliders,lakePref:window.__lakePref});';assert.ok(source.includes(marker));
const instrumented=`import {legacyBeachLayout} from '/__legacy-beach-layout.mjs';\nimport {beachLayoutIdentity,clearBeachPedestrianSegment} from './beach-layout-core.mjs';\n`+source.replace(marker,marker+`
  const inputs={nodes,avoid,colliders,lakePref:window.__lakePref};
  const reference=legacyBeachLayout(inputs),keys=['best','maxR','dir','side','yaw','cityEdge','D','Wd','k0','lakeC','nearV','farV','lotC','roadO','hwJoin','hwOff','junction','origin','placementFound','controlPoints','route'];
  const shape=g=>Object.fromEntries(keys.map(k=>[k,g[k]?.isVector3?{x:g[k].x,y:g[k].y,z:g[k].z}:g[k]]));
  window.__beachProof={old:shape(reference),next:shape(geometry),identity:beachLayoutIdentity(inputs),colliders:colliders.filter(c=>c.r>0).map(c=>({x:c.x,z:c.z,r:c.r})),wetParity:Array.from({length:64},(_,i)=>{const a=i*Math.PI/32;return [0,.8,1,1.2].every(k=>{const x=geometry.lakeC.x+geometry.side.x*Math.cos(a)*geometry.Wd*k+geometry.dir.x*Math.sin(a)*geometry.D*k,z=geometry.lakeC.z+geometry.side.z*Math.cos(a)*geometry.Wd*k+geometry.dir.z*Math.sin(a)*geometry.D*k;return reference.isDry(x,z)===geometry.isDry(x,z);})}).every(Boolean)};
  window.__beachProof.check=(a,b,occupied)=>clearBeachPedestrianSegment(geometry,colliders,occupied,a,b);
`);
const browser=await chromium.launch({...(process.env.BEACH_CHROMIUM?{executablePath:process.env.BEACH_CHROMIUM}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [q,w,h,mobile,rollback=false] of [['low',390,844,true],['medium',960,640,false],['high',960,640,false],['medium',960,640,false,true]]){
 const name=rollback?'rollback':q;if(process.env.BEACH_LAYOUT_ONLY&&process.env.BEACH_LAYOUT_ONLY!==name)continue;
 const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(files.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:files.get(u.pathname)});if(u.pathname==='/js/estate.js')return r.fulfill({status:200,contentType:'application/javascript',body:instrumented});if(u.pathname==='/__legacy-beach-layout.mjs')return r.fulfill({status:200,contentType:'application/javascript',body:fixture});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 await page.goto(base+'/?q='+q+'&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.72'+(rollback?'&embervista=0&emberharbor=0&emberbeachfleet=0&emberparking=0':'&embervista=1&emberharbor=1&emberpierrails=1&emberbeachfleet=1&emberparking=1'),{waitUntil:'domcontentloaded'});
 try{await page.waitForFunction(()=>window.__ready&&window.__beachProof&&window.__estate?.beach?.placementFound&&window.__fishWorld&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});}catch(err){console.log(q,'boot failed',errors);throw err;}
 const state=await page.evaluate(()=>{
  const c=window.__city,e=window.__estate,b=e.beach,proof=window.__beachProof,park=c.S.getObjectByName('city-beach-parking');
  const p=(x,z)=>({x:b.origin.x+e.side.x*x+e.dir.x*z,z:b.origin.z+e.side.z*x+e.dir.z*z});
  const dry=[];for(const x of [-2,-1,0,1,2])for(let z=2;z<=b.walkEnd;z+=.5){const q=p(x,z);dry.push(!e.inLake(q.x,q.z)&&!e.inCityIsland(q.x,q.z)&&b.contains(q.x,q.z));}
  const segments=[-1.15,0,1.15].map(x=>proof.check(p(x,2.8),p(x,24),[]));
  const occupied=p(0,12);const rejected={unknown:!proof.check(p(0,2.8),p(0,24)),vehicle:!proof.check(p(0,2.8),p(0,24),[{...occupied,r:3}]),water:!proof.check(p(0,2.8),{x:e.lakeC.x,z:e.lakeC.z},[]),road:!proof.check(p(0,2.8),{x:b.route[0].x,z:b.route[0].z},[])};
  const obstacles=c.colliders.filter(o=>o.r>0&&b.contains(o.x,o.z,o.r+.5)).map(o=>[o.x,o.z,o.r]);
  return {q:c.TIER,parkingPreview:b.parkingPreview,old:proof.old,next:proof.next,identity:proof.identity,colliderCount:proof.colliders.length,wetParity:proof.wetParity,rendered:{origin:{x:park.position.x,y:park.position.y,z:park.position.z},yaw:park.rotation.y,route:b.route},dry:dry.every(Boolean),drySamples:dry.length,segments,rejected,obstacles};
 });
 assert.equal(state.q,q);assert.equal(state.parkingPreview,!rollback);assert.deepEqual(state.next,state.old,'all old THREE placement coordinates and Catmull samples equal exactly');assert.ok(state.wetParity);assert.deepEqual(state.rendered.origin,state.next.origin);assert.equal(state.rendered.yaw,state.next.yaw);assert.deepEqual(state.rendered.route,state.next.route);assert.ok(state.dry&&state.segments.every(Boolean));assert.ok(Object.values(state.rejected).every(Boolean));assert.equal(state.obstacles.length,0);
 const digest=createHash('sha256').update(state.identity).digest('hex');const summary={q,rollback,origin:state.next.origin,junction:state.next.junction,roadO:state.next.roadO,hwJoin:state.next.hwJoin,k0:state.next.k0,routePoints:state.next.route.length,drySamples:state.drySamples,colliderCount:state.colliderCount,inputDigest:digest,segments:state.segments,rejected:state.rejected};
 console.log('ACTUAL EXACT PARITY',JSON.stringify(summary));if(out)writeFileSync(`${out}/${name}-geometry.json`,JSON.stringify({summary,geometry:state.next},null,2));
 // Genuine native input along the existing parking path, not a simulated NPC.
 await page.evaluate(()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.localToWorld(c.P.pos.clone().set(0,0,6)),f=park.localToWorld(c.P.pos.clone().set(0,0,18));if(!window.__walkTo(p.x,p.z,f))throw Error('native walk entry');c.input.yp.yaw=Math.atan2(p.x-f.x,p.z-f.z);});
 const reach=()=>{const c=window.__city,park=c.S.getObjectByName('city-beach-parking'),p=park.worldToLocal(c.P.pos.clone());return p.z>14&&Math.abs(p.x)<1&&c.P.onGround;};
 if(mobile){const b=await page.locator('#joy').boundingBox();assert.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2,cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(reach,null,{timeout:90000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
 else if(q==='high'){
  // Physics clamps dt to .05 each real rendered frame. SwiftShader high
  // measured 33 genuine frames / 1.65 simulated seconds / 82.9 wall seconds
  // on this same scene, with no collision or missed input. A wall-only 90s
  // deadline is a renderer-speed test, not a walk test. Retain the exact
  // endpoint and input, enforce a tight simulated-time and path-progress
  // budget, and use a separate finite wall watchdog for a dead renderer.
  await page.evaluate(({speed,budget})=>{
   const c=window.__city,park=c.S.getObjectByName('city-beach-parking');
   const read=()=>park.worldToLocal(c.P.pos.clone());
   const start=read(),s=window.__beachWalkProbe={trusted:false,frames:0,sim:0,lost:0,bad:null,done:false,start:start.toArray(),last:start.toArray(),wall0:performance.now(),wall:0,maxFrameMs:0,shaftFrames:0};
   const down=e=>{if(e.code==='KeyW'&&e.isTrusted)s.trusted=true;};
   addEventListener('keydown',down,true);
   let lastWall=s.wall0;
   const hook=(dt)=>{
    if(!s.trusted||s.done||s.bad||s.sim>=budget)return;
    const now=performance.now();s.wall=now-s.wall0;s.maxFrameMs=Math.max(s.maxFrameMs,now-lastWall);lastWall=now;
    if(!c.input.keys.KeyW){if(++s.lost>4)s.bad='trusted walk key not held';return;}
    const p=read(),delta=p.z-s.last[2];s.frames++;s.sim+=dt;
    if(window.__streetFx?.shafts?.pass?.enabled)s.shaftFrames++;
    if(Math.abs(p.x)>=1||!c.P.onGround||window.__burnMode()!=='explore'||Math.abs(delta-speed*dt)>.035)
     s.bad={reason:'native walk drift or blocked movement',p:p.toArray(),delta,expected:speed*dt,ground:c.P.onGround,mode:window.__burnMode()};
    s.last=p.toArray();s.done=p.z>14&&Math.abs(p.x)<1&&c.P.onGround;
   };
   const hooks=window.__preRender||(window.__preRender=[]);hooks.push(hook);
   s.cleanup=()=>{removeEventListener('keydown',down,true);const i=hooks.indexOf(hook);if(i>=0)hooks.splice(i,1);};
  },{speed:MOTION.walk,budget:8/MOTION.walk+1});
  await page.keyboard.down('w');
  let evidence;
  try{
   await page.waitForFunction(budget=>{const s=window.__beachWalkProbe;return s.done||s.bad||s.sim>=budget},8/MOTION.walk+1,{timeout:240000,polling:100});
   evidence=await page.evaluate(()=>{const {cleanup,...s}=window.__beachWalkProbe;return s;});
   console.log(q,'actual native walk timing',JSON.stringify(evidence));
   assert.ok(evidence.trusted&&evidence.frames>0&&evidence.done&&!evidence.bad&&evidence.sim<=8/MOTION.walk+1,'same centered grounded native path within simulated walking budget');
   assert.ok(await page.evaluate(reach),'original native path endpoint remains required');
  }finally{await page.keyboard.up('w');await page.evaluate(()=>window.__beachWalkProbe.cleanup());}
 }else{await page.keyboard.down('w');try{await page.waitForFunction(reach,null,{timeout:90000});}finally{await page.keyboard.up('w');}}
 await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock entry');});
 const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});if(mobile)await fish.tap();else await fish.press('Enter');
 const aim=page.locator('#fGo');await aim.waitFor({state:'visible',timeout:12000});if(mobile)await aim.tap();else await aim.press('Enter');
 const cancel=page.locator('#fStop');await cancel.waitFor({state:'visible',timeout:12000});if(mobile)await cancel.tap();else await cancel.press('Enter');
 await page.locator('#fUI').waitFor({state:'hidden',timeout:12000});assert.deepEqual(errors,[]);console.log(name,'native walkway and fishing passed');
 }finally{await ctx.close();}
}}finally{await browser.close();}

import A from 'node:assert/strict';import {chromium} from 'playwright';import {mkdirSync} from 'node:fs';
import {COFFEE_PIN} from '../client/js/city-coffee-pin-core.mjs';
import {makeWalkInShop,worldShopPoint,MAIN_STREET_WALLS,MAIN_STREET_FIXTURES} from '../client/js/walk-in-shop-core.mjs';
const anchor=COFFEE_PIN.canonical,shell=makeWalkInShop({...anchor,y:0},anchor.yaw,{walls:MAIN_STREET_WALLS,furniture:MAIN_STREET_FIXTURES.coffee});
const expected={anchor,approach:worldShopPoint(shell,2.6,0,-.8)};
const base=new URL(process.argv[2]).origin,shots=process.argv[3];A.equal(new URL(base).hostname,'127.0.0.1');A.ok(shots);mkdirSync(shots,{recursive:true});
// Read the actual capped simulation dt at the existing pre-render hook, then
// observe only a completed real renderer frame. No simulation/input mutation.
// The signed input also covers the existing backwards approach/return.
async function mountWalkTrace(page,poseKey,traceKey){
 await page.evaluate(({poseKey,traceKey})=>{
  const c=window.__city,co=c.comp,render=co.render;let dt=0,serial=0,last=0;
  window[traceKey]=[];(window.__preRender||=[]).push(d=>{dt=d;serial++;});
  co.render=function(...args){
   const out=render.apply(this,args);if(serial===last)return out;last=serial;
   const q=window[poseKey](),i=c.input;
   const sample={...q,at:performance.now(),serial,dt,forward:(i.keys.KeyW||i.keys.ArrowUp?1:0)-(i.keys.KeyS||i.keys.ArrowDown?1:0)-i.joy.y,day:+document.querySelector('#tod').value,world:c.P.pos.toArray(),ground:c.P.onGround,wet:c.isCitySurfaceWet(c.P.pos.x,c.P.pos.z),mode:c.getMode(),locked:!!window.__exploreLock?.()};
   if(window[traceKey].length<4096)window[traceKey].push(sample);
   window.__coffeeWalkProof?.sample(sample);return out;
  };
 },{poseKey,traceKey});
}
function installWalkProof({poseKey,sign,target,strict,axisTol}){
 const c=window.__city,origin=window[poseKey](),i=c.input,initial={...origin,ground:c.P.onGround,wet:c.isCitySurfaceWet(c.P.pos.x,c.P.pos.z),mode:c.getMode(),locked:!!window.__exploreLock?.(),forward:(i.keys.KeyW||i.keys.ArrowUp?1:0)-(i.keys.KeyS||i.keys.ArrowDown?1:0)-i.joy.y};
 // Roughly 1.4m actual intermediate distances, with a meaningful final leg.
 // Keep the exact original endpoint; no input release between checkpoints.
 const checkpoints=[];for(let d=1.4;d<sign*(target-origin.z)-.45;d+=1.4)checkpoints.push(origin.z+sign*d);checkpoints.push(target);
 const stats={origin,sign,target,frames:0,simSeconds:0,progress:0,stalled:0,maxStalled:0,firstAt:null,lastAt:null,maxStep:0,failed:null,last:initial},reached=[];
 const fail=(reason,f)=>{stats.failed={reason,frame:f};};
 const sample=f=>{
  if(stats.failed||reached.length===checkpoints.length)return;
  if(sign*f.forward<.4){if(stats.frames)fail('lost actual input',f);return;}
  if(![f.x,f.y,f.z,f.at,f.dt,f.forward].every(Number.isFinite)||f.dt<0||f.dt>.0500001||Math.abs(f.x-2.6)>=axisTol||Math.abs(f.y)>=.1||!f.ground||f.wet||f.locked||f.mode!=='explore')return fail('invalid real route/ground/frame',f);
  const step=Math.hypot(f.x-stats.last.x,f.z-stats.last.z);if(step>5*f.dt+.025)return fail('non-walking displacement',f);
  const progress=sign*(f.z-origin.z);if(progress<stats.progress-.05)return fail('reversed while native input held',f);
  stats.frames++;stats.firstAt??=f.at;stats.lastAt=f.at;stats.simSeconds+=f.dt;stats.maxStep=Math.max(stats.maxStep,step);stats.last=f;
  if(progress>stats.progress+.01){stats.progress=progress;stats.stalled=0;}else stats.stalled+=f.dt;
  stats.maxStalled=Math.max(stats.maxStalled,stats.stalled);if(stats.stalled>.8)return fail('actual simulation stalled >.8s',f);
  while(reached.length<checkpoints.length){const z=checkpoints[reached.length],last=reached.length===checkpoints.length-1;
   if(last&&strict?sign*f.z<=sign*z:sign*f.z<sign*z)break;
   reached.push({z,frame:f,frames:stats.frames,simSeconds:stats.simSeconds,maxStalled:stats.maxStalled,maxStep:stats.maxStep,firstAt:stats.firstAt,lastAt:stats.lastAt});
  }
 };
 window.__coffeeWalkProof={stats,reached,sample};return {initial,checkpoints};
}
async function walkContinuously(page,ctx,touch,sign,target,{poseKey='__coffeePose',traceKey='__coffeeTrace',axisTol=.28,strict=false,tier}={}){
 const {initial:start,checkpoints}=await page.evaluate(installWalkProof,{poseKey,sign,target,strict,axisTol});
 A.ok(start.ground&&!start.wet&&!start.locked&&start.mode==='explore'&&Math.abs(start.forward)<.1&&Math.abs(start.x-2.6)<axisTol&&Math.abs(start.y)<.1,'native walk precondition '+JSON.stringify(start));
 let release=async()=>{},cdp;
 try{
  if(touch){const b=await page.locator('#joy').boundingBox();A.ok(b&&b.width>0);const x=b.x+b.width/2,y=b.y+b.height/2;cdp=await ctx.newCDPSession(page);
   A.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
   release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-sign*30}]});
  }else{const key=sign>0?'w':'s';release=()=>page.keyboard.up(key);await page.keyboard.down(key);}
  let lastFrame=0,lastTime=-1;
  for(const [j,z] of checkpoints.entries()){
   const h=await page.waitForFunction(j=>{const p=window.__coffeeWalkProof;if(!p)return false;if(p.stats.failed)return {ok:false,stats:p.stats};const at=p.reached[j];return at?{ok:true,at}:false;},j,{timeout:65000,polling:60});
   const proof=await h.jsonValue();A.ok(proof?.ok&&proof.at?.frame,'actual walk checkpoint failed '+JSON.stringify(proof));const at=proof.at;
   A.ok(at.z===z&&at.frames>lastFrame&&at.lastAt>lastTime&&at.maxStalled<=.8&&sign*at.frame.forward>=.4&&at.frame.ground&&!at.frame.wet,'actual advancing completed frame '+JSON.stringify(at));
   lastFrame=at.frames;lastTime=at.lastAt;console.log('native continuous coffee checkpoint',JSON.stringify({tier,touch,sign,...at}));
  }
 }catch(e){console.log('actual walk failure',JSON.stringify({tier,start,now:await page.evaluate(poseKey=>window[poseKey](),poseKey),trace:await page.evaluate(traceKey=>window[traceKey].slice(-20),traceKey),stats:await page.evaluate(()=>window.__coffeeWalkProof?.stats)}));throw e;}
 finally{await release();if(cdp)await cdp.detach();await page.evaluate(()=>{delete window.__coffeeWalkProof;});}
 const end=await page.evaluate(poseKey=>window[poseKey](),poseKey);A.ok(Math.abs(end.x-2.6)<axisTol&&Math.abs(end.y)<.1&&(strict?sign*end.z>sign*target:sign*end.z>=sign*target));console.log('actual walking input',JSON.stringify({tier,touch,sign,start,end}));return end;
}

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
try{for(const [tier,touch] of [['low',true],['medium',false],['high',false]]){
 const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:800,height:560},deviceScaleFactor:touch?.7:.6,isMobile:touch,hasTouch:touch,serviceWorkers:'block'}),p=await ctx.newPage(),faults=[];
 p.on('pageerror',e=>faults.push(e.message));await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const a=expected.approach,yaw=expected.anchor.yaw+Math.PI;
 const param={mode:'explore',pos:[a.x,a.z,yaw].join(','),q:tier,noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear'};
 await p.goto(base+'/?'+new URLSearchParams(param),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__props?.items&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 const actual=await p.evaluate(async()=>{
   const {localShopPoint,MAIN_STREET_WALLS,MAIN_STREET_FIXTURES,shopOccludes}=await import('/js/walk-in-shop-core.mjs'),{distToStreet}=await import('/js/traffic-core.mjs');
   const c=window.__city,L=window.__cityLife,props=window.__props,shop=L.shops.find(s=>s.id==='coffee');
   const base=[...MAIN_STREET_WALLS,...MAIN_STREET_FIXTURES.coffee],chair=[-3.43,-3.56].map((x,i)=>[.3652173988760533,.84,.3652173988760533,x,.442,i?6.1:4]),equal=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-6);
   const extras=shop.layout.solids.slice(base.length).map(b=>chair.findIndex(a=>equal(a,b)));
   const shellOk=base.every((a,i)=>equal(a,shop.layout.solids[i]))&&extras.every(i=>i>=0)&&new Set(extras).size===extras.length;
   const own={x:shop.x+Math.sin(shop.yaw)*4.5,z:shop.z+Math.cos(shop.yaw)*4.5,r:6.4};
   const circles=[...c.colliders,...L.taken.filter(q=>Math.hypot(q.x-own.x,q.z-own.z)>1e-6||q.r!==own.r),...props.items.map(([x,z,r])=>({x,z,r})),...props.lights.map(([x,z])=>({x,z,r:.4}))];
   const union=L.shops.map(s=>s===shop?{...s,layout:{...s.layout,solids:[...base,...chair]}}:s);
   let clear=true;for(let z=-.8;z<=6.201;z+=.1){const p={x:shop.x+2.6*Math.cos(shop.yaw)+z*Math.sin(shop.yaw),z:shop.z-2.6*Math.sin(shop.yaw)+z*Math.cos(shop.yaw),y:0};const y=c.groundAt(p.x,p.z,3);if(!Number.isFinite(y)||Math.abs(y)>.1||c.isCitySurfaceWet(p.x,p.z)||c.streets.some(s=>distToStreet(s,p.x,p.z)<2.85)||circles.some(q=>q.r>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.42)||union.some(s=>[.25,1,1.65].some(y=>[-.39,0,.39].some(dx=>[-.39,0,.39].some(dz=>{const at={x:p.x+dx,y,z:p.z+dz};return shopOccludes(s.layout,at,at);}))))){clear=false;break;}}
   window.__coffeePose=()=>localShopPoint(shop.layout,c.P.pos);
   return {shellOk,clear,actual:{x:shop.x,z:shop.z,yaw:shop.yaw,door:shop.door,solids:shop.layout.solids},scene:window.__cityScene,tier:c.TIER,start:window.__coffeePose(),colliders:c.colliders.length,shops:L.shops.map(s=>({id:s.id,x:s.x,z:s.z}))};
 });
 console.log('actual mounted coffee counter preflight',JSON.stringify({tier,touch,actual}));A.equal(actual.scene,'xrpl');A.equal(actual.tier,tier);A.ok(actual.shellOk&&actual.clear);A.ok(Math.hypot(actual.actual.x-anchor.x,actual.actual.z-anchor.z)<1e-6);A.ok(Math.abs(actual.actual.yaw-anchor.yaw)<1e-6);A.ok(Math.abs(actual.start.x-2.6)<.1&&actual.start.z<-.6&&actual.start.z>-.95);
 await mountWalkTrace(p,'__coffeePose','__coffeeTrace');
 const cdp=touch?await ctx.newCDPSession(p):null;
 async function setDay(v){await p.evaluate(v=>{document.querySelector('#todCycle').checked=false;const el=document.querySelector('#tod');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},v);await p.waitForFunction(v=>Math.abs(+document.querySelector('#tod').value-v)<.01,v);}
 const walk=(sign,target)=>walkContinuously(p,ctx,touch,sign,target,{tier});
 await setDay(.95);const day=await walk(1,6.12);A.ok(day.z>6.0&&day.z<6.65);await p.screenshot({path:shots+'/'+tier+'-day-counter.png'});
 await setDay(.05);await walk(-1,-.65);const night=await walk(1,6.12);A.ok(night.z>6&&night.z<6.65);await p.screenshot({path:shots+'/'+tier+'-night-counter.png'});
 // Continue pushing naturally against real counter fixture, never cross it.
 const holdStart=await p.evaluate(()=>window.__coffeeTrace.length);let held,proof;if(touch){const b=await p.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-30}]});}else await p.keyboard.down('w');
 try{
   // Real face front 6.975 minus body radius .39 = 6.585. Existing walk
   // collision rejects an entire <=.2m local step, so a legitimate blocked
   // terminal point lies in [6.385,6.585]. Require repeated actual drawn
   // stopped frames while real forward input remains asserted.
   proof=await p.waitForFunction(start=>{const q=window.__coffeeTrace.slice(start).slice(-5);if(q.length!==5||q.some(f=>f.forward<.4||f.z<6.385-1e-6||f.z>6.585+1e-6)||q.at(-1).at-q[0].at<350)return false;const zs=q.map(f=>f.z);return Math.max(...zs)-Math.min(...zs)<.01?q:false;},holdStart,{timeout:30000}).then(h=>h.jsonValue());held=await p.evaluate(()=>window.__coffeePose());
 }catch(e){console.log('actual counter hold diagnostic',JSON.stringify({tier,pose:await p.evaluate(()=>window.__coffeePose()),frames:await p.evaluate(()=>window.__coffeeTrace.slice(-15))}));throw e;}
 finally{if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.keyboard.up('w');}
 A.ok(held.z>=6.385-1e-6&&held.z<=6.585+1e-6&&proof.every(f=>f.forward>=.4),'actual counter collision '+JSON.stringify({held,proof}));
 const trace=await p.evaluate(()=>window.__coffeeTrace);A.ok(trace.length>25);for(const q of trace){A.ok(Math.abs(q.x-2.6)<.28&&Math.abs(q.y)<.1,'ordinary aisle body');A.ok(q.z<6.66,'no physical counter penetration');}A.ok(trace.some(q=>q.z>.1&&q.z<3&&q.day>.9)&&trace.some(q=>q.z>.1&&q.z<3&&q.day<.1));
 A.deepEqual(faults,[]);console.log('genuine local coffee counter day/night and actual blocked service counter',JSON.stringify({tier,touch,day,night,held,holdProof:proof,frames:trace.length,sharedAuthority:false}));await ctx.close();
 }
 // Default low: the former east store must not retain an invisible wall.
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:.6,isMobile:true,hasTouch:true,serviceWorkers:'block'}),p=await ctx.newPage();await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const old=COFFEE_PIN.legacy,oldShell=makeWalkInShop({...old,y:0},old.yaw,{walls:MAIN_STREET_WALLS,furniture:MAIN_STREET_FIXTURES.coffee}),start=worldShopPoint(oldShell,2.6,0,-.8);
 await p.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:[start.x,start.z,old.yaw+Math.PI].join(','),q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,weather:'clear'}),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__props?.items&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
 const oldState=await p.evaluate(async shell=>{const {localShopPoint}=await import('/js/walk-in-shop-core.mjs');window.__oldCoffeePose=()=>localShopPoint(shell,window.__city.P.pos);const c=window.__cityLife.shops.find(s=>s.id==='coffee');return {coffee:{x:c.x,z:c.z},start:window.__oldCoffeePose()};},oldShell);
 A.ok(Math.hypot(oldState.coffee.x-anchor.x,oldState.coffee.z-anchor.z)<1e-6);A.ok(Math.abs(oldState.start.x-2.6)<.1&&oldState.start.z<-.6);
 await mountWalkTrace(p,'__oldCoffeePose','__oldCoffeeTrace');
 const end=await walkContinuously(p,ctx,true,1,8.95,{poseKey:'__oldCoffeePose',traceKey:'__oldCoffeeTrace',axisTol:.3,strict:true,tier:'low-old'});A.ok(Math.abs(end.x-2.6)<.3&&Math.abs(end.y)<.1&&end.z>8.95);console.log('actual old east site ordinary phone joystick traversed former door, counter and back wall, no hidden collision',JSON.stringify({oldState,end}));await p.screenshot({path:shots+'/low-old-site-clear.png'});await ctx.close();
}finally{await browser.close();}

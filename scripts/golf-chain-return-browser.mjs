// Actual city-template Destinations entry from enabled Solara/Suiren, same
// free practice build and browser PB, one-use return to the actual street.
// Market and routes are deterministic local fixtures; rendering, controls,
// physics, navigation and city ground restoration are real.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {ROUND_PLAN,ROUND_TOTAL} from './golf-round-test-plan.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.addInitScript(()=>{try{localStorage.setItem('bc_guide','1')}catch{}});
 let enabled=['solana','sui'];
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base)return r.abort();
  if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:enabled,railCities:['xrpl',...enabled],fullCityPreview:enabled}});
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city'),sym=chain==='sui'?'SUI':'SOL';
   const native={id:chain,name:sym,symbol:sym,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12};
   const projects=Array.from({length:8},(_,i)=>({id:chain+'-token'+i,name:sym+' project '+(i+1),symbol:sym+(i+1),marketCapUsd:5e8-i*1e6,liquidityUsd:57000,priceUsd:1}));
   const pools=projects.map((x,i)=>({id:chain+'-pool'+i,a:chain,b:x.id,liquidityUsd:500000,volume24hUsd:3000+i}));
   return r.fulfill({json:{chain,native,projects,pools,rankBasis:'catalog',asOf:Date.now()}});
  }
  return r.continue();
 });
 await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
 const page=await ctx.newPage(),errors=[],navigations=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
 page.on('framenavigated',f=>{if(f===page.mainFrame())navigations.push(f.url())});
 const snap=()=>page.evaluate(()=>({p:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch,mode:window.__city.getMode(),city:window.__cityScene,native:window.__city.N.XRP.symbol,epoch:performance.timeOrigin,duplicateScenes:window.__S.children.filter(o=>o.name.startsWith('universe:')).length}));
 const golf=()=>page.evaluate(()=>window.__golfDebug());
 const photo=async name=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png'})};
 async function cityReady(id,walk=true){
  await page.waitForFunction(({id,walk})=>window.__ready&&window.__cityScene===id&&(!walk||window.__city?.P?.onGround&&window.__city.getMode()==='explore')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',{id,walk},{timeout:130000});
  return snap();
 }
 async function teeReady(hole=1){
  await page.waitForFunction(h=>{
   const s=window.__golfDebug?.(),r=document.querySelector('#field').getBoundingClientRect();
   return s?.course?.hole===h&&s.state.phase==='ready'&&s.rig==='ready'&&s.golferVisible&&s.renderCount>5&&s.calls>7&&s.cameraError<.12&&
    s.renderedViewport?.width===Math.max(1,Math.floor(r.width))&&s.renderedViewport?.height===Math.max(1,Math.floor(r.height))&&
    [s.ball,s.head,...s.feet].every(p=>p&&p.z>-1&&p.z<1&&document.elementFromPoint(p.x,p.y)?.id==='course');
  },hole,{timeout:60000});
  const s=await golf();assert.ok(s.grip.left<.05&&s.grip.right<.05&&s.triangles<220000);
  assert.equal(await page.evaluate(()=>window.__city===undefined),true,'standalone game is a fresh document, not a retained city scene');
  return s;
 }
 async function openCity(id){
  const query=new URLSearchParams({city:id,golf:'1',round:'1',debug:'1',q:'low',noguide:'1',live:'0',citysrv:base});
  await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
  const loaded=await cityReady(id);assert.equal(loaded.native,id==='solana'?'SOL':'SUI');assert.equal(loaded.duplicateScenes,0);
  // Actual, non-default street position, not a debug teleport or forged ticket.
  await page.keyboard.down('d');
  try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>2,pCopy(loaded.p),{timeout:30000})}
  finally{await page.keyboard.up('d')}
  await page.waitForFunction(()=>window.__city.P.onGround&&window.__city.P.vel.lengthSq()<.01,null,{timeout:10000});
  const origin=await snap();assert.ok(Math.hypot(origin.p[0]-loaded.p[0],origin.p[2]-loaded.p[2])>1.8);
  return origin;
 }
 function pCopy(p){return p.slice()}
 async function launch(origin){
  assert.equal(await page.evaluate(()=>window.__burnExperienceRegistry.get('golf-practice')?.available),true);
  await page.locator('#bcMoveGamesOpen').tap();
  const entry=page.locator('[data-game=golf-practice]');await entry.waitFor({state:'visible'});await entry.scrollIntoViewIfNeeded();
  assert.match(await entry.innerText(),/three-hole round/);await photo(origin.city+'-destinations');
  await entry.tap();
  await page.waitForURL(u=>u.pathname.endsWith('/golf/')&&u.searchParams.get('round')==='1',{timeout:60000});
  const ticket=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1')));
  assert.equal(ticket.city,origin.city);assert.equal(new URL(ticket.href).searchParams.get('city'),origin.city);
  assert.match(ticket.trip,/^[0-9a-f-]{36}$/i);assert.equal(new URL(page.url()).searchParams.get('golfTrip'),ticket.trip);
  assert.ok(Math.hypot(...ticket.pose.p.map((x,i)=>x-origin.p[i]))<.05);assert.ok(Math.abs(ticket.pose.yaw-origin.yaw)<.01);assert.ok(Math.abs(ticket.pose.pitch-origin.pitch)<.01);assert.ok(ticket.pose.zoom>=2.5&&ticket.pose.zoom<=14);
  const s=await teeReady();assert.equal(s.round.index,0);assert.equal(s.round.total,0);assert.equal(s.course.id,'ember-links');
  assert.notEqual(await page.evaluate(()=>performance.timeOrigin),origin.epoch);
  const layout=await page.evaluate(()=>({h:document.querySelector('#field').getBoundingClientRect().height,scroll:document.documentElement.scrollHeight,view:innerHeight}));
  assert.ok(layout.h>=layout.view*.45&&layout.scroll<=layout.view+1);await photo(origin.city+'-tee');
  return ticket;
 }
 async function shot([id,aim,power,spin],number,final){
  await page.locator('#club').selectOption(id);if(id!=='putter')await page.locator('#spinMode').selectOption(spin);
  await page.locator('#fineAim').fill(String(aim));await page.locator('#fineAim').press('Tab');
  await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
  await page.locator('#swing').tap();
  await page.waitForFunction(({number,final})=>{const s=window.__golfDebug();return s.state.contactCount===number&&s.state.strokes===number&&s.state.phase===(final?'holed':'ready')},{number,final},{timeout:90000});
  const s=await golf();assert.equal(s.state.penalties,0);assert.equal(s.state.shot.id,id);assert.equal(s.state.shot.power,power);assert.equal(s.state.shot.spin,spin);return s;
 }
 async function exactReturn(origin){
  const golfEpoch=await page.evaluate(()=>performance.timeOrigin);
  await page.locator('#return').tap();
  await page.waitForURL(u=>u.pathname==='/'&&u.searchParams.get('city')===origin.city,{timeout:120000});
  const ret=await cityReady(origin.city);
  assert.equal(ret.mode,'explore');assert.equal(ret.native,origin.native);assert.equal(ret.duplicateScenes,0);
  assert.notEqual(ret.epoch,golfEpoch);
  assert.ok(Math.hypot(...ret.p.map((x,i)=>x-origin.p[i]))<.05,'exact originating street '+JSON.stringify({origin,ret}));
  assert.ok(Math.abs(ret.yaw-origin.yaw)<.01&&Math.abs(ret.pitch-origin.pitch)<.01,'exact originating view');
  assert.equal(await page.evaluate(()=>window.__golfDebug===undefined&&sessionStorage.getItem('bc_golf_return_v1')===null&&sessionStorage.getItem('bc_golf_city_return_v2')===null&&!history.state?.bcGolfOriginV2),true);
  assert.equal(new URL(page.url()).searchParams.has('golfReturn'),false);assert.equal(new URL(page.url()).searchParams.get('round'),'1');
  await photo(origin.city+'-return');console.log('exact '+origin.city+' return',JSON.stringify({origin,ret}));return ret;
 }
 async function exactBackReturn(origin){
  const golfEpoch=await page.evaluate(()=>performance.timeOrigin);
  // Native browser history, not a second explicit City button or a scripted
  // URL. Fresh Back and BFCache's guarded fresh handoff both have to return
  // to the marked original entry with no ticket left.
  await page.goBack({waitUntil:'commit',timeout:120000}).catch(error=>{
   if(!/ERR_ABORTED|interrupted by another navigation/.test(error.message))throw error;
  });
  await page.waitForURL(u=>u.pathname==='/'&&u.searchParams.get('city')===origin.city,{timeout:120000});
  await page.waitForFunction(({city,epoch})=>window.__ready&&window.__cityScene===city&&performance.timeOrigin!==epoch&&
   getComputedStyle(document.querySelector('#loader')).visibility==='hidden'&&
   sessionStorage.getItem('bc_golf_return_v1')===null&&sessionStorage.getItem('bc_golf_city_return_v2')===null&&
   !history.state?.bcGolfOriginV2&&!new URL(location.href).searchParams.has('golfReturn'),{city:origin.city,epoch:origin.epoch},{timeout:130000});
  const ret=await cityReady(origin.city);
  assert.notEqual(ret.epoch,golfEpoch);assert.equal(ret.mode,'explore');assert.equal(ret.native,origin.native);assert.equal(ret.duplicateScenes,0);
  assert.ok(Math.hypot(...ret.p.map((x,i)=>x-origin.p[i]))<.05,'exact originating street on browser Back '+JSON.stringify({origin,ret}));
  assert.ok(Math.abs(ret.yaw-origin.yaw)<.01&&Math.abs(ret.pitch-origin.pitch)<.01);
  await photo(origin.city+'-browser-back');console.log('exact '+origin.city+' browser Back',JSON.stringify({origin,ret}));return ret;
 }
 // Sol completes the actual three-hole round, providing a real shared PB.
 const sol=await openCity('solana');await launch(sol);
 assert.equal(await page.locator('#best').textContent(),'—');await page.locator('#swingMode').tap();
 let finished;
 for(let i=0;i<3;i++){
  await teeReady(i+1);
  for(let j=0;j<ROUND_PLAN[i].length;j++)finished=await shot(ROUND_PLAN[i][j],j+1,j===ROUND_PLAN[i].length-1);
  if(i<2){assert.equal(finished.round.holes.length,i+1);await page.locator('#restart').tap()}
 }
 assert.equal(finished.round.complete,true);assert.equal(finished.round.total,ROUND_TOTAL);
 assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));await photo('solana-round-card');
 await exactReturn(sol);
 // Suiren is the same practice engine and same browser-local PB, with its
 // own real origin and fresh session rather than a cloned per-chain score.
 const sui=await openCity('sui');const suiTicket=await launch(sui);
 assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));
 await page.locator('#swingMode').tap();await shot(ROUND_PLAN[0][0],1,false);await photo('sui-approach');
 // A normal reload resets this unfinished local round, not its origin or
 // completed PB. The same legitimate golf URL can still exit.
 const beforeReload=page.url();await page.reload({waitUntil:'domcontentloaded'});const reloaded=await teeReady();
 assert.equal(page.url(),beforeReload);assert.equal(reloaded.round.total,0);assert.equal(reloaded.state.strokes,0);
 assert.equal(await page.locator('#best').textContent(),String(ROUND_TOTAL));
 assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1'))),suiTicket);
 // Independent tabs share completed local PBs, but not per-tab return
 // tickets. Even the copied golfing URL cannot borrow this tab's pose.
 const other=await ctx.newPage();
 try{
  await other.goto(beforeReload,{waitUntil:'domcontentloaded'});
  assert.equal(await other.evaluate(()=>sessionStorage.getItem('bc_golf_return_v1')),null);
  assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem('bc-golf-round-ember-v1'))),ROUND_TOTAL);
  await other.locator('#return').tap();await other.waitForURL(u=>u.pathname==='/'&&!u.searchParams.has('city'),{timeout:60000});
 }finally{await other.close()}
 assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1'))),suiTicket);
 const suiRet=await exactReturn(sui);
 // A fresh real launch from the returned street can use browser Back once,
 // not merely the standalone City button.
 await launch(suiRet);const back=await exactBackReturn(suiRet);
 // A planet that becomes disabled while a player is away cannot apply the
 // old foreign street pose to the fallback BURN City.
 await launch(back);enabled=['solana'];await page.locator('#return').tap();
 await page.waitForURL(u=>u.pathname==='/'&&u.searchParams.get('city')==='sui',{timeout:120000});
 const fallback=await cityReady('xrpl',false);
 assert.equal(await page.evaluate(()=>window.__planetCity===undefined&&window.__burnExperienceRegistry.get('golf-practice')===null),true);
 assert.ok(fallback.mode!=='explore'||Math.hypot(...fallback.p.map((x,i)=>x-back.p[i]))>1,'no cross-city pose leakage');
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('bc_golf_return_v1')===null&&sessionStorage.getItem('bc_golf_city_return_v2')===null),true);
 assert.equal(new URL(page.url()).searchParams.has('golfReturn'),false);
 await page.locator('#bcMoveGamesOpen').tap();assert.equal(await page.locator('[data-game=golf-practice]').isVisible(),false);
 await photo('disabled-origin-fallback');assert.deepEqual(errors,[]);
 console.log('same free round and PB across both actual city templates; disabled return safely discarded',JSON.stringify({fallback,navigations}));
 await ctx.close();
}finally{await browser.close()}

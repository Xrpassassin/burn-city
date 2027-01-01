// The existing city scene and native menu/patrol are real. Only external
// network destinations are blocked; the local city WebSocket remains real.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {MINE_TRIP} from '../client/mine/city-return.mjs';
import {mkdirSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.MINE_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const cityQuery='q=low&noguide=1&citysrv='+encodeURIComponent(base)+'&debug=1&mode=explore&pos=104,5,.4';
try{
 for(const [name,w,h,mobile] of [['desktop',960,700,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
  const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
  const press=loc=>mobile?loc.tap():loc.click(),card=page.locator('[data-game="ember-mine"]');
  const ready=()=>page.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__bcMenu&&document.body.classList.contains('bc-destinations-ready'),null,{timeout:120000});
  const open=async()=>{await press(page.getByRole('button',{name:'Settings',exact:true}));await press(page.getByRole('tab',{name:'Destinations',exact:true}));};
  if(!mobile){
   await page.goto(base+'/?'+cityQuery+'&mine=0',{waitUntil:'domcontentloaded'});await ready();await open();
   assert.equal(await card.count(),0,'explicit rollback actual settings directory');
  }
  const artQuery=mobile?'&stone=0&pickaxe=1&hubfit=0':'';
  const artFlags=mobile?{stone:'0',pickaxe:'1',hubfit:'0'}:{stone:null,pickaxe:null,hubfit:null};
  await page.goto(base+'/?'+cityQuery+'&golf=1'+artQuery,{waitUntil:'domcontentloaded'});await ready();
  await open();await card.scrollIntoViewIfNeeded();assert.match(await card.innerText(),/Free local practice.*No payments/s);
  if(shots)await page.screenshot({path:shots+'/'+name+'-city-launcher.png'});
  // Guard a real server-authorized pursuit; the native UI does not leave
  // city or clear wanted state when attempting to enter the mine.
  await press(page.locator('[data-city-action="infamous"]'));await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
  await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:12000});
  await open();await press(card);
  assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.evaluate(()=>window.__cityWanted.active),true);
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
  await press(page.getByRole('button',{name:'Stand down',exact:true}));
  await page.waitForFunction(()=>window.__cityWanted.canLeaveForPractice&&window.__city.P.onGround,null,{timeout:12000});
  const capture=()=>page.evaluate(()=>({pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch}));
  const before=await capture();
  await open();await Promise.all([page.waitForURL(u=>u.pathname==='/mine/'&&u.searchParams.has('trip'),{timeout:30000}),press(card)]);
  await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0,null,{timeout:20000});
  const artwork=await page.evaluate(()=>window.__mineDebug.snapshot());
  assert.deepEqual(artwork.visuals,mobile?{stone:false,pickaxe:true,hubfit:false}:{stone:true,pickaxe:true,hubfit:true});
  assert.equal(artwork.renderTextures,mobile?0:1);assert.equal(artwork.pickaxe?.tier,0);
  for(const [key,val] of Object.entries(artFlags))assert.equal(new URL(page.url()).searchParams.get(key),val);
  const saved=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),MINE_TRIP);
  assert.ok(Math.hypot(...before.pos.map((n,i)=>n-saved.pose.pos[i]))<.12,'actual captured local street position');
  // Real surface action does not change the city return checkpoint.
  await press(page.locator('#surface'));assert.equal(await page.locator('#location').innerText(),'SAFE HUB');
  if(shots)await page.screenshot({path:shots+'/'+name+'-mine-surface.png'});
  await Promise.all([page.waitForURL(u=>u.pathname==='/'&&!u.searchParams.has('mine'),{timeout:30000}),press(page.locator('#city-return'))]);
  await ready();
  for(const [key,val] of Object.entries(artFlags))assert.equal(new URL(page.url()).searchParams.get(key),val,'visual choice survives origin return');
  const after=await capture();
  assert.ok(Math.hypot(...saved.pose.pos.map((n,i)=>n-after.pos[i]))<.12,'exact returned grounded city position within simulation tolerance');
  assert.ok(Math.abs(Math.atan2(Math.sin(saved.pose.yaw-after.yaw),Math.cos(saved.pose.yaw-after.yaw)))<.01);
  assert.ok(Math.abs(saved.pose.pitch-after.pitch)<.01);assert.equal(await page.evaluate(()=>window.__burnMode()),'explore');
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);assert.equal(new URL(page.url()).searchParams.has('mineReturn'),false);
  assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
  assert.ok(await page.evaluate(()=>window.__burnExperienceRegistry.get('ember-mine')?.available&&window.__burnExperienceRegistry.get('golf-practice')?.available),'both local practice destinations retained on exact XRPL return');
  await open();assert.equal(await card.count(),1);assert.equal(await page.locator('[data-game="golf-practice"]').count(),1);
  if(shots)await page.screenshot({path:shots+'/'+name+'-city-return.png'});
  assert.deepEqual(faults,[]);console.log(name,'real settings card, active pursuit refusal and exact grounded return',JSON.stringify({before,saved:saved.pose,after,visuals:artwork.visuals}));await ctx.close();
 }
 // Actual non-XRPL city scenes; only their market/route discovery is fixture-backed.
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
  if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city'),sym=chain==='sui'?'SUI':'SOL';
   const native={id:chain,name:sym,symbol:sym,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12};
   const projects=Array.from({length:8},(_,i)=>({id:chain+'-token'+i,name:sym+' project '+(i+1),symbol:sym+(i+1),marketCapUsd:5e8-i*1e6,liquidityUsd:57000,priceUsd:1}));
   const pools=projects.map((x,i)=>({id:chain+'-pool'+i,a:chain,b:x.id,liquidityUsd:500000,volume24hUsd:3000+i}));
   return r.fulfill({json:{chain,native,projects,pools,rankBasis:'catalog',asOf:Date.now()}});
  }return r.continue();
 });
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));
 for(const id of ['solana','sui']){
  await page.goto(base+'/?'+cityQuery+'&city='+id+(id==='sui'?'&mine=1&mineportal=1':''),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(id=>window.__ready&&window.__cityScene===id&&document.querySelector('#loader.done')&&document.body.classList.contains('bc-destinations-ready'),id,{timeout:130000});
  assert.equal(await page.evaluate(()=>!!window.__burnExperienceRegistry.get('ember-mine')||!!window.__city.S.getObjectByName('ember-mine-entrance')||window.__city.colliders.some(c=>c.mineRock)),false,id+' has no mine registry, mesh or collider');
  assert.equal(await page.locator('[data-game="ember-mine"]').count(),0,id+' has no mine menu');
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
  console.log(id,'actual rendered city excludes mine even with old XRPL opt-in links');
 }
 assert.deepEqual(faults,[]);await ctx.close();
}finally{await browser.close();}

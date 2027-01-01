import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
// Universe moved off the main HUD into the Movement & games menu (BURN Universe entry).
async function openUniverseFromMenu(page){await page.locator('#bcMoveGamesOpen').evaluate(el=>el.click());if(!(await page.locator('#bcMgUniverse').isVisible()))await page.locator('#bcMgMovementTab').evaluate(el=>el.click()).catch(()=>{});await page.locator('#bcMgUniverse').click();}
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080';
// This smoke explicitly verifies paused legacy modes, independent of server deployment defaults.
const PAUSED_LEGACY=Object.freeze({homefront:false,blacktide:false,'eternal-grind':false});
const fixture=chain=>{
 const native={id:chain==='base'?'ethereum':chain,name:({sui:'Sui',solana:'Solana'})[chain]||'Ethereum',symbol:({sui:'SUI',solana:'SOL'})[chain]||'ETH',marketCapUsd:1e10,liquidityUsd:3e7};
 const projects=Array.from({length:50},(_,i)=>({id:'token-'+i,name:'Fixture '+(i+1),symbol:'T'+(i+1),marketCapUsd:2e9-i*1e7,liquidityUsd:2e7-i*1e5}));
 const pools=Array.from({length:100},(_,i)=>({id:'pool-'+i,a:i<50?native.id:'token-'+((i+1)%50),b:'token-'+(i%50),liquidityUsd:100000+i*10000,volume24hUsd:i*25000}));
 return {chain,native,projects,pools,stale:false,asOf:Date.now()};
};
const launch={args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']};
if(process.env.PW_EXEC)launch.executablePath=process.env.PW_EXEC;
const browser=await chromium.launch(launch);
try {
 for(const viewport of [{width:1000,height:680},{width:390,height:844}]){
  const mobile=viewport.width<600;
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname==='/api/experience-availability')return r.fulfill({status:200,json:PAUSED_LEGACY});
   if(u.pathname==='/api/universe/routes'){
    let city='';
    try{city=new URL(r.request().headers().referer||'').searchParams.get('city')||'';}catch{}
    const body={landingCities:['solana','sui']};
    if(city==='solana'||city==='sui')body.railCities=['xrpl','solana','sui','ethereum','base'];
    return r.fulfill({json:body});
   }
   if(u.pathname==='/api/universe/market')return r.fulfill({json:fixture(u.searchParams.get('city'))});
   return r.continue();
  });
  const page=await context.newPage();page.on('pageerror',err=>console.warn('page:',err.message));
  const common='/?q=low&noenv=1&synccompile=1&noaegis=1&noguide=1&hubtest=1&live=0';
  const query=common+'&universe=pilot&universeWave=2';
  const availability=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/experience-availability');
  const [pausedResponse]=await Promise.all([availability,page.goto(base+query,{waitUntil:'domcontentloaded'})]);
  assert.equal(pausedResponse.status(),200);
  assert.deepEqual(await pausedResponse.json(),PAUSED_LEGACY,'explicit paused legacy fixture');
  await page.waitForFunction(()=>window.__ready&&window.__universePreview&&document.querySelector('#loader.done'),{},{timeout:120000});
  const panel=page.locator('#universe-preview');
  await openUniverseFromMenu(page);
  const measure=()=>page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const g=window.__R.info.memory;
   return {gpuGeo:g.geometries,gpuTex:g.textures,jsMiB:performance.memory?+(performance.memory.usedJSHeapSize/1048576).toFixed(1):null,cityGroups:window.__S.children.filter(c=>c.name.startsWith('universe:')).length,
    ownColliders:window.__city.colliders.filter(c=>Math.hypot(c.x+610,c.z-525)<190).length};});
  const before=await measure();
  const click=label=>panel.getByRole('button',{name:label,exact:true}).click();
  await click('Ethereum City');await page.waitForFunction(()=>window.__universePreview.state?.id==='ethereum');
  assert.deepEqual(await page.evaluate(()=>window.__universePreview.state),{id:'ethereum',projects:50,rails:100,geometries:3});
  await panel.getByRole('combobox').selectOption('token-0');
  assert.match(await panel.innerText(),/Burn and LP lock evidence: not available/);
  assert.match(await panel.innerText(),/Aether System/);
  const loaded=await measure();
  assert.equal(loaded.cityGroups,1);assert.equal(loaded.ownColliders-before.ownColliders,51);
  await click('Walk the district');assert.equal(await page.evaluate(()=>window.__burnMode()),'explore');
  if(!mobile){
   const initial=await page.evaluate(()=>window.__city.P.pos.z);
   await page.keyboard.down('w');
   try { await page.waitForFunction(z=>Math.abs(window.__city.P.pos.z-z)>.1,initial,{timeout:10000}); }
   catch (err) {
    const state=await page.evaluate(()=>({mode:window.__burnMode(),keys:window.__city.input.keys,player:window.__city.P.pos,lock:!!window.__exploreLock?.(),water:window.__estate?.inLake(-610,590),land:window.__estate?.inCityIsland(-610,590)}));
    throw Error('Walking during preview: '+JSON.stringify(state),{cause:err});
   } finally {await page.keyboard.up('w');}
  }
  const bounds=await panel.boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width&&bounds.y>=0&&bounds.y+bounds.height<=viewport.height);
  for(const [id,label] of [['base','Base City'],...(mobile?[]:[['ethereum','Ethereum City'],['base','Base City']])]){
   await click(label);
   await page.waitForFunction(id=>window.__universePreview.state?.id===id,id);
   assert.equal(await page.evaluate(()=>window.__S.children.filter(c=>c.name.startsWith('universe:')).length),1);
   assert.equal(await page.evaluate(()=>window.__city.colliders.filter(c=>Math.hypot(c.x+610,c.z-525)<190).length),loaded.ownColliders);
  }
  await click('Hide');
  await page.locator('#bcMoveGamesOpen').evaluate(el=>el.click());
  assert.ok(await page.locator('#bcMoveGamesPanel [data-game="vael-ithren"]').isVisible());
  assert.ok(await page.locator('#bcMoveGamesPanel [data-game="chicken-run"]').isVisible());
  assert.equal(await page.locator('#bcMoveGamesPanel [data-game="blacktide"],#bcMoveGamesPanel [data-game="homefront"],#bcMoveGamesPanel [data-game="eternal-grind"]').count(),0);
  await page.locator("#gmClose").click();
  await page.evaluate(()=>window.__universePreview.land('xrpl'));
  const after=await measure();
  assert.equal(after.cityGroups,0);
  assert.equal(after.ownColliders,before.ownColliders);
  // BURN's independent asset LOD may load/unload while the camera moves.
  // The exact pilot-owned group/collider lease is checked above; GPU baseline
  // is reported for regression inspection, not misreported as a byte measure.
  console.log(JSON.stringify({viewport,before,loaded,after}));
  if(!mobile){
   await page.goto(base+common+'&spacetest=1&spacegame=0&gof=0&spacemmo=0&skybox=0',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready,{},{timeout:120000});
   assert.ok(await page.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})));
   await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),{},{timeout:40000});
   await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',{},{timeout:40000});
   for (const [id, name] of [['solana','Solara'],['sui','Suiren']]){
    assert.ok(await page.evaluate(id=>window.__citySpace.roam.tp('civilization:'+id),id));
    const landing=page.getByRole('button',{name:new RegExp('Land on '+name)});
    await landing.click({timeout:15000});
    await page.waitForFunction(id=>window.__ready&&window.__planetCity===id&&window.__cityRoom===id&&window.__citySpace?.ready&&window.__S.children.filter(o=>String(o.name||'').startsWith('universe:')).length===0,id,{timeout:130000});
    await openUniverseFromMenu(page);
    await panel.getByRole('button',{name:'Launch to orbit',exact:true}).click();
    await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),{},{timeout:40000});
    await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',{},{timeout:40000});
    assert.equal(await page.evaluate(()=>window.__universePreview.state),null);
    const p=await page.evaluate(()=>window.__citySpace.roam.state().local);
    assert.ok(id==='solana'?p.x < -4000:p.x>4000);
   }
   console.log('Solara and Suiren: landed, walked, departed into the matching orbit; one city scene.');
  }
  if(mobile){
   const ready=(id)=>page.waitForFunction(id=>window.__ready&&(id==='solana'?window.__planetCity==='solana'&&window.__cityRoom==='solana':window.__universePreview?.state?.id===id)&&document.querySelector('#loader.done'),id,{timeout:120000});
   await page.goto(base+common+'&city=solana',{waitUntil:'domcontentloaded'});
   await ready('solana');
   assert.equal(await page.evaluate(()=>localStorage.getItem('bc_universe_home_v1')),null);
   await openUniverseFromMenu(page);
   await click('Copy city link');
   await panel.getByRole('textbox',{name:'City link'}).waitFor();
   assert.equal(await panel.getByRole('textbox',{name:'City link'}).inputValue(),base+'/?city=solana');
   await click('Set as home');
   assert.equal(await page.evaluate(()=>localStorage.getItem('bc_universe_home_v1')),'solana');
   await page.goto(base+common+'&city=base',{waitUntil:'domcontentloaded'});
   await ready('base');
   assert.equal(await page.evaluate(()=>localStorage.getItem('bc_universe_home_v1')),'solana');
   await page.goto(base+common,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__planetCity==='solana',{},{timeout:120000});
   await openUniverseFromMenu(page);await click('Reset home');
   assert.equal(await page.evaluate(()=>localStorage.getItem('bc_universe_home_v1')),null);
  }
  await context.close();
 }
} finally {await browser.close();}

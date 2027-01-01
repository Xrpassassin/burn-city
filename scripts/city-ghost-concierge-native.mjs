import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=new URL(process.argv[2]).origin,shots=process.env.GHOST_SHOTS;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ESTATES_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [label,width,height,touch,q] of [['desktop',960,640,false,'medium'],['phone',390,844,true,'low'],['landscape',568,320,true,'low']]){
 if(process.env.GHOST_DEVICE&&process.env.GHOST_DEVICE!==label)continue;
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 let fixtureFlock=false;
 const errors=[],writes=[],gets=[];await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort();}gets.push(u.pathname);if(fixtureFlock&&u.pathname==='/api/roost-flock')return r.fulfill({json:{enabled:true,account:'fixture-owner',birds:[{id:'RC000000000000000000000001',owner:'fixture-owner',name:'Fixture chicken',sku:'starter',finish:'natural',face:'none',neck:'none',skillXp:{speed:0,swimming:0,flying:0,climbing:0},wardrobe_revision:0}],skills:{enabled:true,price:100}}});return r.continue();});await ctx.routeWebSocket('**/*',ws=>ws.close());
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 const click=async s=>{const el=page.locator(s);await el.scrollIntoViewIfNeeded();if(touch)await el.tap({timeout:8000});else await el.click({timeout:8000});};
 const pose=()=>page.evaluate(()=>__city.P.pos.toArray());
 const ask=async q=>{if(!await page.evaluate(()=>__cityGhost.getState().open))await click('#ghostBtn');await page.locator('#ghAskInput').fill(q);await click('#ghAskForm button');};
 const result={label,errors,writes};
 try{
  const flags=new URLSearchParams({q,synccompile:'1',noenv:'1',planetary:'1',city:'xrpl',traffic:'1',citysrv:base,mode:'explore',view:'street',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',notrack:'1',weather:'clear',tod:'.85'});
  await page.goto(base+'/?'+flags,{waitUntil:'commit'});
  await page.waitForFunction(()=>window.__ready&&window.__cityGhost&&window.__fishWorld&&window.__cityProps?.partyBarge?.roostArrival&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
  await page.waitForTimeout(600);
  await ask('What does it cost to buy a chicken?');assert.equal(await page.locator('#ghConfirm').isVisible(),false);assert.match(await page.locator('#ghLine').innerText(),/Roost/);assert.equal(await page.evaluate(()=>__cityGhost.getState().waypoint),null);
  await ask('Buy a chicken');assert.ok(await page.locator('#ghConfirm').isVisible());
  await click('#ghClose');await click('#ghostBtn');assert.equal(await page.locator('#ghConfirm').isVisible(),false);
  await ask('Take me to the fishing dock');result.before=await pose();assert.ok(await page.locator('#ghConfirm').isVisible());assert.equal(await page.locator('#ghConfirm').innerText(),'Travel to fishing dock');
  const target=await page.evaluate(()=>{const f=__fishWorld.dock;return [f.base.x+f.dir.x*16,f.base.z+f.dir.z*16];});
  assert.ok(Math.hypot(result.before[0]-target[0],result.before[2]-target[1])>5);
  await page.screenshot({path:shots+'/'+label+'-destination.png'});
  await click('#ghConfirm');await page.waitForFunction(t=>Math.hypot(__city.P.pos.x-t[0],__city.P.pos.z-t[1])<2,target,{timeout:10000});
  result.fishing=await pose();assert.equal(await page.evaluate(()=>__city.getMode()),'explore');
  await ask('Buy a chicken');await click('#ghConfirm');
  await page.waitForFunction(()=>document.querySelector('dialog.chicken-arena-card[open] [data-roost-flock][open] [data-buy-panel]:not([hidden])'),null,{timeout:15000});
  result.buy=await page.evaluate(()=>({arrival:__city.P.pos.toArray(),roost:__cityProps.partyBarge.roostArrival,tab:document.querySelector('[data-roost-loadouts] [aria-selected=true]')?.dataset.kind,enabled:!document.querySelector('[data-flock-buy]').hidden,preview:document.querySelector('[data-buy-panel]').innerText}));
  assert.equal(result.buy.tab,'buy');assert.equal(result.buy.enabled,false);assert.ok(Math.hypot(result.buy.arrival[0]-result.buy.roost.x,result.buy.arrival[2]-result.buy.roost.z)<2.9);assert.ok(result.buy.preview.includes('1 BLACK'));
  await page.screenshot({path:shots+'/'+label+'-chicken-shop.png'});
  await click('dialog.chicken-arena-card[open] [aria-label="Close arena"]');await page.waitForTimeout(300);
  fixtureFlock=true; // local read-only fictional owned-bird UI, NOT wallet auth/payment.
  await ask('Upgrade my chicken');await click('#ghConfirm');
  await page.waitForFunction(()=>document.querySelector('dialog.chicken-arena-card[open] [data-roost-flock][open] [data-skill-upgrade]:not([hidden])'),null,{timeout:15000});
  result.upgrade=await page.evaluate(()=>({tab:document.querySelector('[data-roost-loadouts] [aria-selected=true]')?.dataset.kind,words:document.querySelector('[data-flock-note]').textContent,skillHidden:document.querySelector('[data-skill-upgrade]').hidden}));
  assert.equal(result.upgrade.skillHidden,false);assert.equal(result.upgrade.tab,'owned');
  assert.equal(await page.locator('[data-skill-buy]').isDisabled(),true);
  await click('[data-skill-max]');
  result.upgrade.total=await page.locator('[data-skill-total]').innerText();
  assert.match(result.upgrade.total,/1,200 KYC3/);
  assert.equal(await page.locator('[data-skill-buy]').isDisabled(),false);
  await page.screenshot({path:shots+'/'+label+'-upgrade-fixture.png'});
  await click('dialog.chicken-arena-card[open] [aria-label="Close arena"]');await page.waitForTimeout(300);
  await ask('Take me to the airport');await click('#ghConfirm');
  await page.waitForFunction(()=>Math.hypot(__city.P.pos.x-__airport.citizenPosts.west.x,__city.P.pos.z-__airport.citizenPosts.west.z)<2,null,{timeout:10000});
  result.airport=await pose();
  await ask('Take me to Estates Island');await click('#ghConfirm');
  await page.waitForFunction(()=>Math.hypot(__city.P.pos.x-__estate.bridgeStart.x,__city.P.pos.z-__estate.bridgeStart.z)<2,null,{timeout:10000});
  result.estatesBridge=await pose();
  assert.equal(await page.evaluate(()=>__estatesIslandLive.active),false);
  await ask('Buy an estate');assert.equal(await page.locator('#ghConfirm').innerText(),'Browse Estates');
  // Navigation is separately verified; a full renderer shutdown can delay
  // Playwright's internal click navigation wait despite the actual click.
  const estateConfirm=page.locator('#ghConfirm');
  await estateConfirm.scrollIntoViewIfNeeded();
  if(touch)await estateConfirm.tap({noWaitAfter:true,timeout:15000});else await estateConfirm.click({noWaitAfter:true,timeout:15000});
  await page.waitForURL('**/estate-properties.html',{waitUntil:'domcontentloaded',timeout:45000});
  result.estate=page.url();assert.ok(gets.includes('/estate-properties.html'));
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log(label,JSON.stringify(result));
 }catch(e){result.error=String(e);console.log('FAIL',label,JSON.stringify(result));throw e;}
 finally{fs.writeFileSync(shots+'/'+label+'.json',JSON.stringify(result,null,2));await ctx.close();}
}}finally{await browser.close();}

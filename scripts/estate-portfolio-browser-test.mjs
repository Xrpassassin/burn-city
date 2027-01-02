import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
import {giftDemoRows} from '../client/js/estate-gift-holders.mjs';
const root=path.resolve('client'),catalog=JSON.parse(fs.readFileSync(path.join(root,'data/estate-catalog.json'))),tiers=new Map(catalog.tiers.map(t=>[t.id,t]));
const calls=[];let paused=false,unavailable=false,unverified=false;
const live=()=>({capitalAllocationPolicy:{version:3,imgRlusdBps:9900,operatingReserveBps:100},monthlyPlan:{enabled:true,policyV4:{enabled:true,startedMs:1794801218121,splitBps:{imgPlx:9000,imgXrp:500,imgRlusd:500},polluxPayoutsEnabled:true,polluxXrp:{payoutAsset:'img',noTrustlineXrp:true}}},imgRlusdFundingEnabled:false,imgRlusdStatus:'awaiting_pool_activation',liquidityPositions:[],salesEnabled:!paused,salesStatus:paused?'treasury_paused':'open',distributionsEnabled:!paused,imgXrpProfitDistributionsEnabled:!paused});
function portfolio(wallet){const id=wallet==='wallet-b'?'apartment-01':'trailer-01',property=catalog.properties.find(p=>p.id===id),tier=tiers.get(property.tier),share=tier.shareUnits;
 const project=wallet==='wallet-a'?{connected:true,propertyId:id,name:'Cedar Sample',asset:'SAMPLE'}:{connected:true,propertyId:'trailer-01',name:'Cedar Sample',asset:'SAMPLE'};
 return {...live(),rewardPreferencePreview:{project},owned:[{propertyId:id,property,tier,shareUnits:share}],capitalAllocations:[{property_id:id,fundingState:'pending',pool:'IMG/PLX',fundingLegs:[{pair:'IMG/PLX',drops:'2970000'}]}],payoutPreference:{currency:'IMG'},xrpProfitCreditDrops:'0',
 portfolio:{properties:[{propertyId:id,imgAllocated24hUnits:'864000000',imgAverageHourlyUnits:'36000000',xrpAllocated24hDrops:'2400000',xrpAverageHourlyDrops:'100000'}],portfolioShareUnits:share,totalShareUnits:6,imgHistoryAvailable:true,xrpHistoryAvailable:true,dataThroughMs:Date.now()-1000,scannerCurrent:true,walletReceived:{complete:!unverified,imgUnits:'1234567',imgAmount:'2.234567',xrpDrops:'51200',rlusdAmount:'0.0123'},monthlyPayments:[{period:'2026-11-15',currency:'RLUSD',amount:'0.0123',state:'paid',hash:'D'.repeat(64)}]},
 polluxRewards:{imgCreditUnits:'20000',imgPayments:[{epoch_start_ms:Date.now(),amount_units:'2000000',state:'paid',tx_hash:'B'.repeat(64)}],
 xrp:{pendingDrops:'45',minPayoutDrops:'1000',payments:[{created_ms:Date.now(),amount_drops:988,state:'paid',tx_hash:'C'.repeat(64)}]}},
 payouts:[{epoch_start_ms:Date.now()-3600000,state:'confirmed',delivered:JSON.stringify('12345'),tx_hash:'A'.repeat(64)}],xrpProfitPayouts:[{available_after_ms:Date.now(),amount_drops:'2500000',payout_policy:2,state:'queued'}]};}
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/estates')){
  const wallet=(req.headers.authorization||'').replace('Bearer ','');calls.push({path:u.pathname,wallet,method:req.method});res.setHeader('content-type','application/json');
  if(u.pathname.endsWith('/status')){res.writeHead(unavailable?503:200);res.end(JSON.stringify(unavailable?{error:'unavailable'}:live()));return;}
  if(u.pathname.endsWith('/ownership')){res.end(JSON.stringify({properties:[{propertyId:'trailer-01',owner:'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb'}]}));return;}
  if(!['wallet-a','wallet-b'].includes(wallet)){res.writeHead(401);res.end(JSON.stringify({error:'sign_in_with_xaman'}));return;}
  if(u.pathname==='/api/estates'){res.end(JSON.stringify(live()));return;}
  if(u.pathname.endsWith('/purchase/quote')){res.end(JSON.stringify({ok:true,priceDrops:'3000000',salesEnabled:true,purchaseTerms:{version:'1',url:'https://example.com/terms',digest:'a'.repeat(64)}}));return;}
  if(u.pathname.endsWith('/portfolio')){res.end(JSON.stringify(portfolio(wallet)));return;}
  if(u.pathname.endsWith('/payout-preference')){res.end(JSON.stringify({currency:'XRP'}));return;}
  res.end('{}');return;
 }
 const file=path.resolve(root,'.'+(u.pathname==='/'?'/estate-properties.html':u.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 res.setHeader('content-type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.json')?'application/json':'text/plain');res.end(fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.ESTATE_TEST_CHROMIUM});

try{
 for(const viewport of [{width:390,height:844},{width:667,height:375}]){
  calls.length=0;
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
  const [sender,recipient,pool,exchange,unknown]=giftDemoRows;
  await page.addInitScript(acct=>{localStorage.setItem('bcToken','wallet-a');localStorage.setItem('bcAcct',acct);},sender.address);
  await page.goto(url+'/estate-properties.html?estateGiftPreview=1&estateRewardPreferencesPreview=1',{waitUntil:'domcontentloaded'});
  await page.getByRole('tab',{name:'My properties',exact:true}).click();
  const preview=page.locator('#estate-reward-preference-preview');
  await preview.getByText('Payout preferences · preview',{exact:true}).tap();
  const base=preview.getByLabel('Combined pools');
  const project=preview.getByLabel('Connected project');
  await base.waitFor();
  assert.deepEqual(await base.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','IMG','XRP']);
  assert.deepEqual(await project.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','SAMPLE','XRP']);
  assert.equal(await preview.locator('select').count(),2);
  assert.equal(await page.locator('#payout-currency').isVisible(),false,'legacy controls are not part of the preview');
  assert.equal(await page.locator('#payout-currency').inputValue(),'IMG','original wallet preference remains loaded');
  await base.selectOption('XRP');await project.selectOption('SAMPLE');
  await base.selectOption('IMG');assert.equal(await project.inputValue(),'SAMPLE','base choice cannot change project choice');
  await preview.getByText('IMG/RLUSD, IMG/XRP, and IMG/PLX',{exact:false}).waitFor();
  assert.equal(calls.some(c=>c.method==='POST'),false,'interaction with both preview choices must never write');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'reward preview fits the phone');
  await page.evaluate(()=>{localStorage.setItem('bcToken','wallet-b');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
  await page.locator('[data-owned-property="apartment-01"]').waitFor();
  assert.equal(await project.count(),0,'project choice stays hidden when the wallet does not own a connected lot');
  assert.equal(await preview.locator('select').count(),1);
  await page.evaluate(()=>{localStorage.setItem('bcToken','wallet-a');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
  await page.locator('[data-owned-property="trailer-01"]').waitFor();
  assert.equal(await project.inputValue(),'','sample preference was not saved');
  await page.getByText('Send Estate · preview',{exact:true}).tap();
  await page.getByText('Pick a token holder · sample data',{exact:true}).tap();
  await page.getByRole('button',{name:'Show sample holders'}).tap();
  for(const row of [sender,pool,exchange,unknown])
   assert.equal(await page.getByRole('button',{name:new RegExp(row.address)}).count(),0);
  await page.getByRole('button',{name:new RegExp(recipient.address)}).tap();
  await page.getByRole('button',{name:'Review gift'}).tap();
  await page.getByText('To: '+recipient.address,{exact:true}).waitFor();
  await page.getByText('Review one Estate',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Finish rehearsal'}).tap();
  await page.getByText('Rehearsal complete.',{exact:false}).waitFor();
  assert.equal(calls.some(c=>c.method==='POST'),false,'gift rehearsal must never write');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'gift preview fits the phone');
  await page.close();
 }
 console.log('Gift rehearse: portrait and landscape select, review, and finish without writes or payments');
 if(process.env.ESTATE_GIFT_ONLY!=='1')for(const viewport of [{width:1280,height:800},{width:390,height:844},{width:667,height:375}]){
 calls.length=0;paused=false;unavailable=false;unverified=false;
 const page=await browser.newPage({viewport,isMobile:viewport.width<700,hasTouch:viewport.width<700}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('bcToken','wallet-a'));
 let releaseStatus;
 const statusGate=new Promise(r=>releaseStatus=r);
 await page.route('**/api/estates/status',async route=>{await statusGate;await route.continue();},{times:1});
 await page.goto(url+'/estate-properties.html');
 await page.locator('[data-property-status="sales-checking"]').first().waitFor({state:'attached'});
 assert.equal(await page.locator('[data-property-status="sales-paused"]').count(),0,'loading must not report a treasury pause');
 releaseStatus();
 await page.waitForFunction(()=>window.__estatePortfolio);await page.evaluate(()=>window.__estatePortfolio.ready);
 await page.getByText('Property sales are open.',{exact:true}).waitFor();
 await page.getByText('90% IMG/PLX, 5% IMG/XRP, and 5% IMG/RLUSD',{exact:false}).waitFor();
 await page.getByLabel('Live Estates status').getByText('normally converted to IMG',{exact:false}).waitFor();
 assert.equal(await page.getByText('99% allocated to IMG/RLUSD',{exact:false}).count(),0);
 await page.locator('[data-property-status="available"]').first().getByRole('button',{name:'Check availability / buy'}).click();
 await page.locator('[data-estate-funding-route]').filter({hasText:'90% IMG/PLX'}).waitFor();
 // Portfolio cards live behind the marketplace's My properties tab.
 await page.getByRole('tab',{name:'My properties',exact:true}).click();
 await page.locator('[data-owned-property="trailer-01"]').waitFor();
 await page.locator('#wallet-received').filter({hasText:'2.234567 IMG · 0.051200 XRP · 0.0123 RLUSD'}).waitFor();
 await page.locator('[data-owned-property="trailer-01"]').getByText('Funding route: 2.970000 XRP set aside for IMG/PLX',{exact:true}).waitFor();
 assert.equal(await page.locator('#estate-reward-preference-preview').count(),0,'normal portfolio has no proposed preference');
 await page.locator('#wallet-history').getByText('0.0123 RLUSD · Payment confirmed',{exact:false}).waitFor();
 assert.equal(await page.locator('#wallet-history').getByText('2.500000 XRP equivalent allocated',{exact:false}).count(),0);
 await page.getByText('Not received yet',{exact:true}).click();
 await page.locator('#wallet-pending').getByText('2.500000 XRP equivalent allocated',{exact:false}).waitFor();
 assert.equal(await page.locator('#owned-properties').textContent().then(s=>s.includes('36.000000 IMG/h')),true);
 assert.equal(await page.locator('#wallet-history').textContent().then(s=>s.includes('0.012345 XRP')),true,'show actual converted wallet delivery');
 assert.equal(await page.locator('#calculator,[id^="scenario-"],a[href="#calculator"]').count(),0,'no public calculator or dead shortcut');
 await page.getByText('Rewards are variable and not guaranteed.',{exact:false}).waitFor();
 await page.locator('#wallet-controls').getByRole('button',{name:'Set up IMG trustline in Xaman'}).waitFor();
 await page.getByText('IMG carried forward: 0.020000 IMG',{exact:true}).waitFor();
 await page.getByText('XRP awaiting payment: 0.000045 XRP',{exact:true}).waitFor();
 await page.getByText('0.000988 XRP · Payment confirmed',{exact:false}).waitFor();
 await page.getByText('2.000000 IMG · Payment confirmed',{exact:false}).waitFor();
 await page.getByText('Other reward preferences',{exact:true}).click();
 await page.locator('#payout-currency').selectOption('XRP');
 assert.equal(await page.locator('#wallet-controls [data-img-trustline]').isVisible(),true,'IMG setup is available with either legacy preference');
 await page.locator('#payout-currency').selectOption('IMG');assert.equal(await page.locator('#wallet-controls [data-img-trustline]').isVisible(),true);
 assert.equal(calls.some(c=>c.method==='POST'),false,'loading and reporting never initiate payments');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page fits viewport');
 // Simulate an old wallet request completing after a wallet switch.
 let released;const gate=new Promise(r=>released=r);let intercept=true;
 await page.route('**/api/estates/portfolio',async route=>{if(intercept&&route.request().headers().authorization==='Bearer wallet-a'){intercept=false;await gate;}await route.continue();});
 const pending=page.waitForRequest(r=>r.url().endsWith('/portfolio')&&r.headers().authorization==='Bearer wallet-a');
 await page.getByRole('button',{name:'Refresh wallet portfolio'}).click();await pending;
 await page.evaluate(()=>{localStorage.setItem('bcToken','wallet-b');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
 await page.locator('[data-owned-property="apartment-01"]').waitFor();released();
 await page.waitForResponse(r=>r.url().endsWith('/portfolio')&&r.request().headers().authorization==='Bearer wallet-a');
 assert.equal(await page.locator('[data-owned-property="trailer-01"]').count(),0,'stale wallet response cannot restore private cards');
 await page.locator('#payout-currency').selectOption('XRP');await page.getByRole('button',{name:'Save wallet payout preference'}).click();
 await page.getByText('Wallet payout preference saved.',{exact:false}).waitFor();assert.equal(calls.filter(c=>c.method==='POST').length,1);
 assert.equal(calls.find(c=>c.method==='POST').path,'/api/estates/payout-preference');
 paused=true;await page.getByRole('button',{name:'Refresh wallet portfolio'}).click();await page.getByText('Property purchases are temporarily paused.',{exact:true}).waitFor();
 await page.waitForFunction(()=>!!document.querySelector('[data-property-status="sales-paused"]'));
 // An old/incompatible portfolio must not overwrite the fresh public sale status.
 paused=false;
 await page.route('**/api/estates/portfolio',async route=>{
  const stale={...portfolio('wallet-b'),salesEnabled:false,salesStatus:'treasury_paused'};
  await route.fulfill({json:stale});
 },{times:1});
 await page.getByRole('button',{name:'Refresh wallet portfolio'}).click();
 await page.getByText('Property sales are open.',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-property-status="sales-paused"]').count(),0);
 await page.evaluate(()=>{localStorage.removeItem('bcToken');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
 await page.waitForFunction(()=>!document.querySelector('[data-owned-property]'));
 assert.equal(await page.locator('#wallet-received').textContent(),'');assert.equal(await page.locator('#wallet-history').textContent(),'');assert.equal(await page.locator('#pollux-credits').textContent(),'');
 unavailable=true;await page.getByRole('button',{name:'Refresh wallet portfolio'}).click();await page.getByText('Live sales status unavailable. Please refresh.',{exact:true}).waitFor();
 await page.waitForFunction(()=>!!document.querySelector('[data-property-status="sales-unknown"]'));
 assert.equal(await page.locator('[data-property-status="sales-paused"]').count(),0,'network failure is unknown, not a pause');
 assert.equal(await page.getByRole('textbox',{name:'Xaman bearer token'}).count(),0,'players never paste credentials');
 // Owner inspection shows private wallet deliveries only to the owning session.
 unavailable=false;paused=false;unverified=true;
 await page.evaluate(()=>{localStorage.setItem('bcToken','wallet-b');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
 await page.locator('#wallet-received').filter({hasText:'Confirmed wallet totals are unavailable.'}).waitFor();
 unverified=false;
 await page.evaluate(async()=>{
  localStorage.setItem('bcToken','wallet-a');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));
  const {mountEstateOwnership}=await import('/js/estate-ownership-ui.mjs');window.mountOwnership=mountEstateOwnership;
  const host=document.createElement('div');host.id='ownership-fixture';document.body.append(host);window.ownerView=mountEstateOwnership(host,'trailer-01',{api:location.origin});await ownerView.ready;
 });
 await page.getByText('You own this property.',{exact:true}).waitFor();
 await page.getByText('Your wallet rewards received · all properties: 2.234567 IMG · 0.051200 XRP · 0.0123 RLUSD',{exact:true}).waitFor();
 await page.evaluate(()=>{localStorage.setItem('bcToken','wallet-b');dispatchEvent(new StorageEvent('storage',{key:'bcToken'}));});
 assert.equal(await page.locator('#ownership-fixture').textContent().then(t=>t.includes('0.051200')),false,'switching wallets clears private inspection totals');
 await page.evaluate(async()=>{ownerView.dispose();document.querySelector('#ownership-fixture').replaceChildren();ownerView=mountOwnership(document.querySelector('#ownership-fixture'),'trailer-01',{api:location.origin});await ownerView.ready;});
 assert.equal(await page.locator('#ownership-fixture').textContent().then(t=>t.includes('You own')),false);
 assert.equal(await page.locator('#ownership-fixture').textContent().then(t=>t.includes('wallet rewards received')),false,'visitors cannot see owner earnings');
 assert.equal(await page.locator('#ownership-fixture').textContent().then(t=>t.includes('rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb')),true,'public verified owner remains visible');
 assert.equal(calls.filter(c=>c.method==='POST').length,1,'inspection does not submit payments');
 await page.evaluate(()=>ownerView.dispose());
 assert.deepEqual(errors,[]);await page.close();console.log('Owned properties, recorded rates, no scenario calculator, wallet isolation and live status passed',viewport);
}}finally{await browser.close();server.close();}

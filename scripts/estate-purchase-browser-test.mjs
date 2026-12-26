import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium} from 'playwright';
const modules=new Map([
 ['/js/estate-purchase-ui.mjs','estate-purchase-ui.mjs'],
 ['/js/estate-funding-route.mjs','estate-funding-route.mjs']
].map(([path,file])=>[path,fs.readFileSync(new URL('../client/js/'+file,import.meta.url))]));
const server=http.createServer((req,res)=>{
 if(modules.has(req.url)){res.setHeader('content-type','text/javascript');res.end(modules.get(req.url));return;}
 if(req.url!=='/'){res.writeHead(404);res.end();return;}
 res.setHeader('content-type','text/html');
 res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#17100d;color:#ffe0b1;font:14px system-ui;margin:16px"><main></main>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(10000);
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  const {mountEstatePurchase}=await import('/js/estate-purchase-ui.mjs');
  localStorage.clear();localStorage.setItem('bcToken',btoa(JSON.stringify({acct:'test-wallet'}))+'.test');
  window.calls=[];let confirmed=0;
  window.mount=(enabled=true)=>mountEstatePurchase(document.querySelector('main'),'trailer-01',{fetcher:async(url,options)=>{
   const path=new URL(url).pathname.replace('/api/estates','');window.calls.push({path,body:options.body?JSON.parse(options.body):null});
   let data={};
   if(path==='')data={owned:[]};
   if(path==='/status')data={capitalAllocationPolicy:{version:3,imgRlusdBps:9900,operatingReserveBps:100},monthlyPlan:{policyV4:{enabled:true,startedMs:1794801218121,splitBps:{imgPlx:9000,imgXrp:500,imgRlusd:500}}}};
   if(path==='/purchase/quote')data={ok:true,priceDrops:3000000,shareUnits:1,salesEnabled:enabled,purchaseTerms:{version:'v1.0',digest:'A'.repeat(64),url:'https://example.com/estate-terms'}};
   if(path==='/purchase/reserve')data={ok:true,reservationId:'test-reservation'};
   if(path==='/purchase/payment/start')data={ok:true,deeplink:'https://example.com/sign'};
   if(path==='/purchase/payment/confirm')data=++confirmed===1?{ok:false,pending:true}:{ok:true,txHash:'A'.repeat(64)};
   if(path==='/payouts')data=window.payoutState||{distributionsEnabled:true,imgXrpProfitDistributionsEnabled:true,xrpProfitPayouts:[{amount_drops:'12345',state:'confirmed'}],payouts:[{epoch_start_ms:1700000000000,state:'confirmed'}]};
   if(path==='/img-trustline/start')data={ready:false,deeplink:'https://xaman.app/sign/trustline'};
   if(path==='/img-trustline')data={ready:true};
   if(path==='/payout-preference')data={currency:options.body?JSON.parse(options.body).currency:null};
   return {ok:true,status:200,json:async()=>data};
  }});
  window.mount(false);
 });
 await page.getByText('rewards are never guaranteed.',{exact:false}).waitFor();
 await page.getByText('Virtual property is for gameplay access only; there is no financial claim',{exact:false}).waitFor();
 await page.getByText('Purchases are currently disabled; no Xaman payment request can be created.',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button').count(),0);
 await page.evaluate(()=>{document.querySelector('main').replaceChildren();window.mount(true);});
 await page.getByText(/Funding route:.*90% IMG\/PLX, 5% IMG\/XRP, and 5% IMG\/RLUSD/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Reserve and review in Xaman'}).isDisabled(),true);
 assert.equal(await page.getByRole('link',{name:'virtual property purchase terms (v1.0)'}).getAttribute('href'),'https://example.com/estate-terms');
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Reserve and review in Xaman'}).click();
 assert.equal(await page.getByRole('link',{name:'Open Xaman to review payment'}).getAttribute('href'),'https://example.com/sign');
 // No button press: the page auto-polls confirm after signing (pending, then settled).
 assert.equal(await page.getByRole('button',{name:'Check signed payment'}).isVisible(),true);
 await page.getByText('Payment is awaiting ledger validation.',{exact:false}).waitFor({timeout:15000});
 await page.getByText('Your XRP payment was verified on the ledger',{exact:false}).waitFor({timeout:20000});
 assert.equal((await page.evaluate(()=>window.calls)).filter(c=>c.path==='/purchase/payment/confirm').length,2);
 await page.getByLabel('IMG/RLUSD profit payout preference').selectOption('XRP');
 await page.getByRole('button',{name:'Save payout preference'}).click();
 await page.getByText('Payout preference saved.',{exact:false}).waitFor();
 await page.getByLabel('IMG/RLUSD profit payout preference').selectOption('IMG');
 await page.getByRole('button',{name:'Set up IMG trustline in Xaman'}).click();
 assert.equal(await page.getByRole('link',{name:'Open Xaman to enable IMG'}).getAttribute('href'),'https://xaman.app/sign/trustline');
 await page.getByText('Your wallet pays its network fee',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Check IMG trustline',exact:true}).click();
 await page.getByText('IMG trustline verified on the ledger.',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Set up IMG trustline in Xaman'}).isVisible(),false);
 await page.getByLabel('IMG/RLUSD profit payout preference').selectOption('XRP');
 assert.equal(await page.getByRole('button',{name:'Check IMG trustline',exact:true}).isVisible(),false);
 await page.getByRole('button',{name:'Refresh hourly payouts'}).click();
 await page.getByText('Payment confirmed',{exact:false}).first().waitFor();
 await page.getByText('Legacy XRP pool profit · 0.012345 XRP equivalent allocated · Payment confirmed',{exact:true}).waitFor();
 await page.getByText('Virtual property is for gameplay access only; there is no financial claim',{exact:false}).waitFor();
 await page.getByText('Separate bonus processing is active, but no reward amount or timing is guaranteed.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls.find(c=>c.path==='/purchase/reserve').body,{propertyId:'trailer-01',acceptedTerms:true,termsVersion:'v1.0',termsDigest:'A'.repeat(64)});
 assert.deepEqual(calls.filter(c=>c.path==='/payout-preference'&&c.body).at(-1).body,{currency:'XRP'});
 fs.mkdirSync('estate-purchase-preview',{recursive:true});await page.screenshot({path:'estate-purchase-preview/mobile-settled.png',fullPage:true});
 await page.setViewportSize({width:1280,height:800});await page.screenshot({path:'estate-purchase-preview/desktop-settled.png',fullPage:true});
 // Credits must remain visible even before the first payout row exists.
 for(const [field,label] of [['rewardXrpCreditDrops','XRP credit'],['rewardImgCreditUnits','IMG credit'],['xrpProfitCreditDrops','Unpaid XRP reward credit']]){
  await page.evaluate(field=>{window.payoutState={[field]:'12345',payouts:[],xrpProfitPayouts:[]};},field);
  await page.getByRole('button',{name:'Refresh hourly payouts'}).click();
  await page.getByText(label+': 0.012345',{exact:false}).waitFor();
  assert.equal(await page.getByText('No hourly payouts recorded yet.',{exact:true}).count(),0);
  assert.equal(await page.locator('[data-payout-history] p').count(),1,'refresh replaces earlier credit rows');
 }
 await page.evaluate(()=>{window.payoutState={rewardXrpCreditDrops:'0',rewardImgCreditUnits:'0',xrpProfitCreditDrops:'0',payouts:[],xrpProfitPayouts:[]};});
 await page.getByRole('button',{name:'Refresh hourly payouts'}).click();
 await page.getByText('No hourly payouts recorded yet.',{exact:true}).waitFor();
 const before=await page.evaluate(()=>window.calls.length);await page.evaluate(()=>localStorage.setItem('bcToken','changed-wallet'));
 await page.getByRole('button',{name:'Save payout preference'}).click();await page.getByText('Your wallet changed.',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>window.calls.length),before);
 console.log('Mobile/desktop purchase component: paused, reserve, signing, pending, confirmed and preference passed');
}finally{await browser.close();server.close();}

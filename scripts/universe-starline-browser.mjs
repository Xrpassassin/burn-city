import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080';
const launch={args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']};
if(process.env.PW_EXEC)launch.executablePath=process.env.PW_EXEC;
const browser=await chromium.launch(launch);
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let outage=false, railOn=true, landOn=true;
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/universe/routes'){ console.log('routes',railOn); return r.fulfill({json:{landingCities:landOn?['solana','sui']:[],railCities:railOn?['xrpl','solana','sui']:[]}}); }
  if(u.pathname==='/api/market-hologram'){
   const city=u.searchParams.get('city'),name={xrpl:'XRP',solana:'SOL',sui:'SUI'}[city];
   if(!name)return r.fulfill({status:404,json:{}});
   const at=Date.now();
   return r.fulfill({json:{city,name,quote:'USD',fetched_at:at,latest_bucket:at,last_close:7}});
  }
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city');
   if(outage&&chain==='sui')return r.fulfill({status:503,json:{error:'unavailable'}});
   return r.fulfill({json:{chain,native:{id:chain,name:chain,symbol:chain,marketCapUsd:1e8},projects:[],pools:[],asOf:Date.now()}});
  }
  return r.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',e=>console.warn('page',e.message));
 page.on('console',m=>{if(/starline|universe/i.test(m.text()))console.log(m.text());});
 const url=base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&hubtest=1';
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__universeRailActive&&document.querySelector('#loader.done'),{},{timeout:75000}).catch(async e=>{console.log(await page.evaluate(()=>({ready:window.__ready,rail:!!window.__universeRailActive,surface:!!window.__universePreview,loader:document.getElementById('loader')?.className,station:!!document.getElementById('universe-train')})));throw e;});
 const byName=name=>page.getByRole('button',{name,exact:true});
 await byName('Universe').click();await byName('Walk to Starline').click();
 const ride=async (label,id)=>{
  await byName('Board the Starline').click();
  const picker=page.getByRole('dialog',{name:'Starline destinations'});
  await picker.waitFor();
  assert.equal(await picker.getByRole('button',{name:/Ethereum City|Base City/}).count(),0);
  await picker.getByRole('button',{name:label,exact:true}).click();
  if(id==='xrpl'){
   await page.waitForURL(u=>!new URL(u).searchParams.get('city'),{timeout:30000});
   await page.waitForFunction(()=>window.__ready&&!window.__planetCity&&window.__cityScene==='xrpl',{},{timeout:130000});
   return;
  }
  await page.waitForURL(u=>new URL(u).searchParams.get('city')===id,{timeout:30000});
  await page.waitForFunction(id=>window.__ready&&window.__planetCity===id&&window.__cityRoom===id&&window.__S.children.filter(o=>String(o.name||'').startsWith('universe:')).length===0,id,{timeout:130000});
 };
 const chart=async(symbol)=>{
  await page.waitForSelector('#marketHologramBtn',{state:'attached'});
  await page.evaluate(()=>document.getElementById('marketHologramBtn').click());
  const panel=page.getByRole('dialog',{name:'Market Hologram'});
  await panel.getByText(symbol+' / USD · Last indexed close 7',{exact:false}).waitFor();
  await panel.getByRole('link',{name:'Data by Coinbase Exchange'}).waitFor();
  await panel.getByRole('button',{name:'Close',exact:true}).click();
 };
 await ride('Sol City','solana');await chart('SOL');
 outage=true;await ride('Sui City','sui');outage=false;await chart('SUI');
 await ride('BURN City','xrpl');await chart('XRP');
 railOn=false;await page.goto(url+'&city=solana');
 await page.waitForFunction(()=>window.__ready&&window.__planetCity==='solana'&&window.__cityRoom==='solana',{},{timeout:120000});
 assert.equal(await page.locator('#universe-train').count(),0);
 landOn=false;await page.goto(url+'&city=solana');
 await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityRoom==='xrpl',null,{timeout:120000});
 console.log('Starline phone: boarding, two destinations, return, outage recovery, disabled route isolation');
}finally{await browser.close();}

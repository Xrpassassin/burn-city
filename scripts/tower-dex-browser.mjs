import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8080';
const bonk='DezXAZ8z7PnrnRJjz3wXBoRgixCa6vG9Z6whR8QFR8';
const sui='0xabc::cetus::CETUS';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/api/universe/routes')return route.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui']}});
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city'),sol=chain==='solana';
   return route.fulfill({json:{chain,asOf:Date.now(),native:{id:chain,name:chain,symbol:sol?'SOL':'SUI'},
    projects:[{id:'test-asset',name:sol?'Bonk':'Cetus',symbol:sol?'BONK':'CETUS',marketAddress:sol?bonk:sui,marketCapUsd:500}],
    pools:[]}});
  }
  return route.continue();
 });
 const page=await context.newPage();
 const common='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&hubtest=1&spacegame=0&spacemmo=0';
 const open=async (city,node)=>{
  await page.goto(base+common+(city?'&city='+city:''),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__city?.N&&document.querySelector('#loader.done'),null,{timeout:120000});
  await page.evaluate(n=>window.__city.showInfo({node:window.__city.N[n]}),node);
  return page.locator('#info a.trade');
 };
 for(const [city,slot,token,path,issuer] of [
  ['','RACC','RACC','RACC-XRP','ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu'],
  ['solana','BURN','BONK','BONK-SOL',bonk],
  ['sui','BURN','CETUS','CETUS-SUI',sui],
 ]){
  const link=await open(city,slot);
  assert.match(await link.innerText(),new RegExp('Trade '+token+' on BURN DEX'));
  const u=new URL(await link.getAttribute('href'));
  assert.equal(u.origin,'https://xrpburn.com');
  assert.equal(u.pathname,'/dex/trade/'+path);
  assert.equal(u.searchParams.get('issuer'),issuer);
  if(city)assert.equal(u.searchParams.get('chain'),city);
  assert.equal(await link.getAttribute('target'),'_blank');
  await page.locator('#info .x').tap();
 }
 console.log('XRPL, Solana, and Sui tower trade links passed in mobile Chromium');
} finally { await browser.close(); }

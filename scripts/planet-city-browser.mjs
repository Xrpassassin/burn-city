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
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city'),sym=chain==='sui'?'SUI':'SOL';
   const native={id:chain,name:sym,symbol:sym,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12};
   const projects=Array.from({length:12},(_,i)=>({id:'token'+i,name:sym+' project '+(i+1),symbol:sym+(i+1),marketCapUsd:5e8-i*1e6,liquidityUsd:57000,priceUsd:1}));
   const pools=projects.map((x,i)=>({id:'pool'+i,a:chain,b:x.id,liquidityUsd:500000,volume24hUsd:3000+i}));
   return r.fulfill({json:{chain,native,projects,pools,asOf:Date.now()}});
  }
  return r.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',e=>console.warn('page:',e.message));
 const common='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&hubtest=1&planetary=1&spacetest=1&skybox=0&spacegame=0&gof=0&spacemmo=0';
 await page.goto(base+common+'&city=solana',{waitUntil:'domcontentloaded'});
 const ready=id=>page.waitForFunction(id=>window.__ready&&window.__planetCity===id&&document.querySelector('#loader.done')&&window.__universeRailActive,id,{timeout:130000});
 await ready('solana');
 const verify=async symbol=>{
  const w=await page.evaluate(()=>({
   native:window.__city.N.XRP.symbol,
   streets:window.__city.streets.length,
   rails:window.__city.bridges.length,
   previewModels:window.__S.children.filter(o=>o.name.startsWith('universe:')).length
  }));
  assert.equal(w.native,symbol);assert.ok(w.streets>14);assert.equal(w.rails,12);assert.equal(w.previewModels,0);
  await page.evaluate(()=>window.__city.showInfo({node:window.__city.N.XRP}));
  assert.match(await page.locator('#info').innerText(),new RegExp(symbol));
  assert.match(await page.locator('#info').innerText(),/USD/);
  assert.equal(await page.locator('#info a').count(),0);
  await page.locator('#info .x').click();
  console.log(w);
 };
 await verify('SOL');
 await page.getByRole('button',{name:'Universe',exact:true}).click();
 await page.getByRole('button',{name:'Walk to Starline',exact:true}).click();
 await page.getByRole('button',{name:'Board the Starline',exact:true}).click();
 await page.getByRole('dialog',{name:'Starline destinations'}).getByRole('button',{name:'Sui City',exact:true}).click();
 await page.waitForURL(/city=sui.*arrival=starline/,{timeout:30000});
 await ready('sui');await verify('SUI');
 await page.getByRole('button',{name:'Universe',exact:true}).click();
 await page.getByRole('button',{name:'Launch to orbit',exact:true}).click();
 await page.waitForFunction(()=>window.__citySpace?.roam?.toSpace(),{},{timeout:45000});
 await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',{},{timeout:45000});
 assert.ok((await page.evaluate(()=>window.__citySpace.roam.state().local.x))>4000);
 assert.ok(await page.evaluate(()=>window.__citySpace.roam.tp('civilization:solana')));
 await page.getByRole('button',{name:/Land on Solara/}).click();
 await page.waitForURL(/city=solana.*arrival=orbit/,{timeout:45000});
 await ready('solana');await verify('SOL');
 console.log('Planetary cities and full-scene Starline handoff passed');
}finally{await browser.close();}

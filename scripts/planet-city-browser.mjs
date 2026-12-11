import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080';
const launch={args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']};
if(process.env.PW_EXEC)launch.executablePath=process.env.PW_EXEC;
const ranked=process.env.PLANET_LOAD!=='12';
const count=ranked?50:12;
const browser=await chromium.launch(launch);
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui','ethereum','base'],railCities:['xrpl','solana','sui','ethereum','base'],fullCityPreview:[]}});
  if(u.pathname==='/api/universe/market'){
   const chain=u.searchParams.get('city'),sym=({sui:'SUI',solana:'SOL',ethereum:'ETH',base:'ETH'})[chain];
   const native={id:chain,name:sym,symbol:sym,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12};
   const projects=Array.from({length:count},(_,i)=>({id:'token'+i,name:sym+' project '+(i+1),symbol:sym+(i+1),marketCapUsd:5e8-i*1e6,liquidityUsd:57000,priceUsd:1}));
   const pools=projects.map((x,i)=>({id:'pool'+i,a:chain,b:x.id,liquidityUsd:500000,volume24hUsd:3000+i}));
   return r.fulfill({json:{chain,native,projects,pools,rankBasis:ranked?'catalog':'pool-sample',asOf:Date.now()}});
  }
  return r.continue();
 });
 const page=await context.newPage(),cdp=await context.newCDPSession(page);
 page.on('pageerror',e=>console.warn('page:',e.message));
 const common='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&hubtest=1&planetary=1&spacetest=1&skybox=0&spacegame=0&gof=0&spacemmo=0';
 await page.goto(base+common+'&city=solana',{waitUntil:'domcontentloaded'});
 const ready=id=>page.waitForFunction(id=>window.__ready&&window.__planetCity===id&&document.querySelector('#loader.done')&&window.__universeRailActive,id,{timeout:130000});
 await ready('solana');
 const verify=async symbol=>{
  const w=await page.evaluate(()=>({
   native:window.__city.N.XRP.symbol,
   projects:Object.values(window.__city.N).filter(n=>n.assetId&&n.name!=='XRP'&&n.group).length,
   streets:window.__city.streets.length,
   rails:window.__city.bridges.length,
   previewModels:window.__S.children.filter(o=>o.name.startsWith('universe:')).length
  }));
  assert.equal(w.native,symbol);assert.ok(w.streets>14);assert.equal(w.projects,count);assert.equal(w.rails,count);assert.equal(w.previewModels,0);
  await page.evaluate(()=>window.__city.showInfo({node:window.__city.N.XRP}));
  assert.match(await page.locator('#info').innerText(),new RegExp(symbol));
  assert.match(await page.locator('#info').innerText(),/USD/);
  assert.equal(await page.locator('#info a').count(),0);
  await page.locator('#info .x').click();
  console.log(w);
 };
 const starline=async(label,id)=>{
  const previous=await page.evaluate(()=>performance.timeOrigin);
  await page.getByRole('button',{name:'Universe',exact:true}).click();
  await page.getByRole('button',{name:'Walk to Starline',exact:true}).click();
  await page.getByRole('button',{name:'Board the Starline',exact:true}).click();
  await page.getByRole('dialog',{name:'Starline destinations'}).getByRole('button',{name:label,exact:true}).click();
  if(id==='xrpl'){
   await page.waitForURL(u=>u.searchParams.get('arrival')==='starline'&&!u.searchParams.get('city'),{timeout:60000});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&document.querySelector('#loader.done')&&window.__universeRailActive,null,{timeout:130000});
  }else{
   await page.waitForURL(u=>u.searchParams.get('city')===id&&u.searchParams.get('arrival')==='starline',{timeout:60000});
   await ready(id);
  }
  assert.notEqual(await page.evaluate(()=>performance.timeOrigin),previous,'travel must replace the document');
 };
 const snapshot=async()=>{
  await cdp.send('HeapProfiler.collectGarbage');
  const heap=await cdp.send('Runtime.getHeapUsage');
  const dom=await cdp.send('Memory.getDOMCounters');
  // Each travel is a fresh document that keeps streaming props/hulls in for a while after __ready, so compare
  // settled scenes: wait until the renderer's geometry/texture counts hold still for 3 s (max 25 s).
  const render=await page.evaluate(async()=>{
   const m=window.__city.R.info.memory,read=()=>({geometries:m.geometries,textures:m.textures});
   let last=read(),since=performance.now();const t0=since;
   while(performance.now()-since<3000&&performance.now()-t0<25000){await new Promise(r=>setTimeout(r,250));const now=read();if(now.geometries!==last.geometries||now.textures!==last.textures){last=now;since=performance.now();}}
   return last;
  });
  // texture census of what the scene draws (key = name or image src/size), so a failure says which textures grew
  const census=await page.evaluate(()=>{
   const out={},seen=new Set(),geo=new Set();
   window.__S.traverse(o=>{if(o.geometry)geo.add(o.geometry);for(const mat of [].concat(o.material||[]))for(const v of Object.values(mat)){if(!v||!v.isTexture||seen.has(v))continue;seen.add(v);
    const im=v.image,src=im&&(im.currentSrc||im.src);const k=(v.name||(src?String(src).replace(/^.*\//,'').slice(0,40):(im?.constructor?.name||'none')+':'+(im?.width||0)+'x'+(im?.height||0)));out[k]=(out[k]||0)+1;}});
   return {tex:out,sceneGeo:geo.size,ls:Object.keys(localStorage).length};
  });
  return {heap:heap.usedSize,documents:dom.documents,nodes:dom.nodes,...render,...census};
 };
 await verify('SOL');
 await starline('Base City','base');await verify('ETH');
 await starline('Ethereum City','ethereum');await verify('ETH');
 await page.getByRole('button',{name:'Universe',exact:true}).click();
 await page.getByRole('button',{name:'Launch to orbit',exact:true}).click();
 await page.waitForFunction(()=>window.__citySpace?.roam?.toSpace(),{},{timeout:45000});
 await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',{},{timeout:45000});
 assert.ok((await page.evaluate(()=>window.__citySpace.roam.state().local.x)) < -6200,'launched from Argent');
 assert.ok(await page.evaluate(()=>window.__citySpace.roam.tp('civilization:base')));
 await page.getByRole('button',{name:/Land on Bluehaven/}).click();
 await page.waitForURL(/city=base.*arrival=orbit/,{timeout:45000});
 await ready('base');await verify('ETH');
 await starline('Sui City','sui');await verify('SUI');
 await page.getByRole('button',{name:'Universe',exact:true}).click();
 await page.getByRole('button',{name:'Launch to orbit',exact:true}).click();
 await page.waitForFunction(()=>window.__citySpace?.roam?.toSpace(),{},{timeout:45000});
 await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',{},{timeout:45000});
 assert.ok((await page.evaluate(()=>window.__citySpace.roam.state().local.x))>4000);
 assert.ok(await page.evaluate(()=>window.__citySpace.roam.tp('civilization:solana')));
 await page.getByRole('button',{name:/Land on Solara/}).click();
 await page.waitForURL(/city=solana.*arrival=orbit/,{timeout:45000});
 await ready('solana');await verify('SOL');
 const circuit=async()=>{
  await starline('Ethereum City','ethereum');
  await starline('Base City','base');
  await starline('BURN City','xrpl');
  await starline('Sol City','solana');
  // Sample both times from the same arrival pad and allow streamed props to settle.
  await page.waitForTimeout(1500);
 };
 await circuit();
 const before=await snapshot();
 await circuit();await circuit();
 const after=await snapshot();
 assert.ok(after.heap-before.heap<32*1024*1024,'renderer heap after repeated city travel');
 assert.ok(after.documents<=before.documents+2,'old documents retained after travel');
 // before/after are two fresh documents (each trip replaces the page). R.info.memory.textures counts GPU uploads, which
 // depend on what has been drawn yet: on main the same scene (identical 154-texture census) read 120 vs 108. So textures are
 // checked on the scene census (unique textures/geometries the scene references), with the original +12/+24 tolerances; R.info is reported.
 const sum=t=>Object.values(t).reduce((a,n)=>a+n,0);
 assert.ok(after.sceneGeo<=before.sceneGeo+24&&sum(after.tex)<=sum(before.tex)+12,'renderer assets accumulated '+JSON.stringify({before:{...before,tex:sum(before.tex)},after:{...after,tex:sum(after.tex)},grew:Object.fromEntries(Object.entries(after.tex).filter(([k,n])=>n>(before.tex[k]||0)).map(([k,n])=>[k,n-(before.tex[k]||0)]))}));
 console.log('Round-trip Chromium memory (same Sol scene)',JSON.stringify({before,after}));
 console.log('Planetary cities and full-scene Starline handoff passed');
}finally{await browser.close();}

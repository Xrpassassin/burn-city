import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const require=createRequire(import.meta.url),server=require('../server/city-blockers');
const spec=server.aionMartLocation('xrpl');assert.ok(spec);assert.equal(server.layout().shops.length,0);
const base=new URL(process.argv[2]||'http://127.0.0.1:8394').origin,shots=process.env.MART_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const query='mode=explore&pos=-3,59,0&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&skybox=0&space=0&spacegame=0&gof=0&spacemmo=0&citysrv='+encodeURIComponent(base);
async function context(w,h,mob){
 const c=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:.6,isMobile:mob,hasTouch:mob,serviceWorkers:'block'});
 await c.route('**/*',r=>{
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
 await c.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 return c;
}
try{
 for(const [tier,w,h,mob] of [['low',390,844,true],['medium',960,640,false],['high',960,640,false]]){
  const c=await context(w,h,mob),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
  await p.goto(base+'/?'+query+'&q='+tier,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__city?.avatar&&window.__cityLife.shops.length>=5&&window.__props?.items&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden'&&window.__city.R.info.render.calls>0,null,{timeout:150000});
  const result=await p.evaluate(async()=>{
   const c=window.__city,L=window.__cityLife,baseMart=L.shops.find(s=>s.id==='mart'),{layoutVersion}=await import('/js/city-layout-core.mjs');
   const bound=L.aionMartLocation?.();
   return {tier:c.TIER,scene:window.__cityScene,layoutV:layoutVersion(c.E.nodes,c.E.pools),bound,
    realDoor:baseMart.door,otherStores:L.shops.filter(s=>s.id!=='mart').map(s=>[s.id,s.x,s.z,s.yaw]),
    draws:c.R.info.render.calls,triangles:c.R.info.render.triangles,position:c.P.pos.toArray(),count:L.counts};
  });
  console.log(tier,'actual canonical mart',JSON.stringify(result));
  assert.deepEqual(result.bound,spec,'actual mounted native geometry equals server-only canonical location');
  assert.equal(result.tier,tier);assert.equal(result.scene,'xrpl');assert.ok(result.draws>0&&result.triangles>0);assert.deepEqual(result.realDoor,{x:spec.door.x,z:spec.door.z});
  assert.equal(result.otherStores.length,4);assert.deepEqual(errors,[]);
  assert.equal(await p.evaluate(()=>{const m=window.__cityLife.shops.find(s=>s.id==='mart');m.door.x+=1;try{return window.__cityLife.aionMartLocation();}finally{m.door.x-=1;}}),null,'actual wrong rendered door fails closed');
  assert.deepEqual(await p.evaluate(()=>window.__cityLife.aionMartLocation()),spec);
  if(shots)await p.screenshot({path:shots+'/'+tier+'-city.png'});
  await c.close();
 }
 const c=await context(390,844,true),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 for(const id of ['solana','sui']){
  await p.goto(base+'/?'+query+'&q=low&city='+id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(id=>window.__ready&&window.__cityScene===id&&window.__city?.R?.info?.render?.calls>0,id,{timeout:150000});
  const r=await p.evaluate(()=>({scene:window.__cityScene,location:window.__cityLife?.aionMartLocation?.()??null,draws:window.__city.R.info.render.calls}));assert.equal(r.scene,id);assert.equal(r.location,null);assert.ok(r.draws>0);console.log(id,'no canonical XRPL mart binding',r);
 }
 assert.deepEqual(errors,[]);await c.close();
}finally{await b.close();}

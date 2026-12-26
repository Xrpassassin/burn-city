import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8096';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const city=process.env.AIRPORT_CITY||'xrpl';
try {
 const mobile=city!=='xrpl';
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());
  if (u.origin!==new URL(base).origin) return r.abort();
  if (u.pathname==='/api/universe/routes') return r.fulfill({json:{landingCities:['solana','sui']}});
  if (u.pathname==='/api/universe/market') {
   const ch=u.searchParams.get('city');
   return r.fulfill({json:{chain:ch,native:{id:ch,name:ch,symbol:ch==='sui'?'SUI':'SOL',marketCapUsd:1e10,liquidityUsd:3e7},projects:[],pools:[],stale:false,asOf:Date.now()}});
  }
  if (u.pathname.startsWith('/api/')) return r.fulfill({status:404,json:{}});
  return r.continue();
 });
 const p=await context.newPage();
 const query='/?q=low&noguide=1&noenv=1&noaegis=1&synccompile=1&live=0'+(city==='xrpl'?'':'&city='+city);
 await p.goto(base+query,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(city=>window.__ready&&window.__airport?.ready&&(window.__planetCity||'xrpl')===city,city,{timeout:120000});
 const info=await p.evaluate(()=>{
  const group=window.__airport.api.grp;
  const {x0,x1,z}=window.__airport.api.RW;
  const posts=window.__city.colliders.filter(c=>c.z===-531&&c.r===.28&&c.nc);
  return {x0,x1,z,posts:posts.length, aisle:posts.every(c=>[0,-42,42].every(x=>Math.abs(c.x-x)>4)),
   crossings:!!group.getObjectByName('airport-forecourt-crossings')?.visible,
   road:window.__apDeck(3,-350), airport:window.__airport.gates};
 });
 assert.deepEqual(info,{x0:-550,x1:550,z:-720,posts:12,aisle:true,crossings:true,road:.24,airport:6});
 console.log(city+': city route loads the shared airport, six gates, bollards, open crossing aisles and unchanged runway.');
} finally {await browser.close();}

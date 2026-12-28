// Native service-worker upgrade and offline cache fallback. Only an isolated
// loopback fixture; no actual game API or external assets are contacted.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

(async()=>{
 const client=path.resolve(__dirname,'../../client');
 const realSW=fs.readFileSync(path.join(client,'sw.js'),'utf8');
 const version=realSW.match(/const VERSION = '([^']+)';/)?.[1];
 assert.match(version??'',/^bc-v[0-9]+/);
 const modulePath='js/city-arcade-pin-core.mjs',oldVersion='bc-v000-arcade-predecessor';
 assert.equal(realSW.split("'"+modulePath+"'").length,2);
 const oldSW=realSW.replace("const VERSION = '"+version+"';","const VERSION = '"+oldVersion+"';").replace("'"+modulePath+"', ",'');
 assert.ok(!oldSW.includes("'"+modulePath+"'"));
 const existingShell='js/street-tree-geometry.mjs';
 const selected=[existingShell,'js/city-ped-signals-plan.mjs','js/city-ped-signals-render.mjs','js/citylife.js','js/cityprops-core.mjs','js/city-coffee-pin-core.mjs',modulePath];
 const source=new Map(selected.map(f=>['/'+f,fs.readFileSync(path.join(client,f))]));
 let upgraded=false,unavailable=false;
 const requests={old:[],new:[]};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  requests[upgraded?'new':'old'].push(u.pathname);
  if(unavailable){req.socket.destroy();return;}
  res.setHeader('Cache-Control','no-store');
  if(u.pathname==='/sw.js'){
   res.writeHead(200,{'Content-Type':'application/javascript'});
   return res.end(upgraded?realSW:oldSW);
  }
  if(u.pathname==='/'||u.pathname==='/index.html'){
   res.writeHead(200,{'Content-Type':'text/html'});
   return res.end('<!doctype html><title>Arcade SW lifecycle fixture</title>');
  }
  if(u.pathname==='/api/private'){
   res.writeHead(200,{'Content-Type':'application/json'});
   return res.end('{"synthetic":true}');
  }
  if(source.has(u.pathname)){
   res.writeHead(200,{'Content-Type':'application/javascript'});
   return res.end(source.get(u.pathname));
  }
  // A complete synthetic shell avoids exercising unrelated asset failures in
  // this focused lifecycle fixture. Exact selected assets above are real bytes.
  res.writeHead(200,{'Content-Type':'application/octet-stream'});res.end('fixture shell resource');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const base='http://127.0.0.1:'+server.address().port;console.log('SW fixture bound',base);
 let browser;
 try{
  browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--disable-gpu']});
  const context=await browser.newContext({serviceWorkers:'allow'}),page=await context.newPage();
  await page.goto(base,{timeout:20000});console.log('SW fixture page loaded');
  // Explicitly await asynchronous cache state on each poll. A Promise-valued
  // waitForFunction predicate can appear truthy before cache keys settle.
  async function until(name,fn,arg,timeout=120000){
   const end=Date.now()+timeout;
   while(Date.now()<end){
    if(await page.evaluate(fn,arg))return;
    await new Promise(r=>setTimeout(r,100));
   }
   throw Error(name+' did not reach its required actual cache/controller state');
  }
  const registered=await page.evaluate(async()=>{
   window.__controlChanges=0;
   navigator.serviceWorker.addEventListener('controllerchange',()=>window.__controlChanges++);
   const reg=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
   return {installing:reg.installing?.state,waiting:reg.waiting?.state,active:reg.active?.state};
  });
  console.log('predecessor registered',registered);
  try{await until('predecessor',async v=>navigator.serviceWorker.controller?.state==='activated'&&(await caches.keys()).includes(v+'-shell'),oldVersion);}
  catch(e){console.error('predecessor state',await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration(); return {installing:r?.installing?.state,waiting:r?.waiting?.state,active:r?.active?.state,controller:navigator.serviceWorker.controller?.state,keys:await caches.keys()}}),requests.old.length);throw e;}
  console.log('predecessor activated',requests.old.length);
  const before=await page.evaluate(async({oldVersion,modulePath,existingShell})=>{
   await caches.open(oldVersion+'-runtime');
   const c=await caches.open(oldVersion+'-shell');
   return {existing:!!await c.match('/'+existingShell),newModule:!!await c.match('/'+modulePath),controlChanges:window.__controlChanges,keys:(await c.keys()).map(r=>r.url)};
  },{oldVersion,modulePath,existingShell});
  console.log('predecessor cache sample',{existing:before.existing,newModule:before.newModule,controlChanges:before.controlChanges,keys:before.keys.length});
  assert.equal(before.existing,true);assert.equal(before.newModule,false);
  upgraded=true;
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update()});console.log('candidate update issued');
  await until('candidate',async({version,oldVersion,before})=>{
   const keys=await caches.keys();
   return window.__controlChanges>before&&navigator.serviceWorker.controller?.state==='activated'&&keys.includes(version+'-shell')&&!keys.some(k=>k.startsWith(oldVersion));
  },{version,oldVersion,before:before.controlChanges});
  const installed=await page.evaluate(async({version,selected})=>{
   const c=await caches.open(version+'-shell');
   return {keys:await caches.keys(),cachedCount:(await c.keys()).length,entries:await Promise.all(selected.map(async f=>[f,!!await c.match('/'+f)])),api:await (await fetch('/api/private')).json()};
  },{version,selected});
  assert.ok(installed.entries.every(([,cached])=>cached),JSON.stringify(installed));
  assert.ok(installed.keys.every(k=>k.startsWith(version+'-')));
  assert.deepEqual(installed.api,{synthetic:true});
  assert.ok(requests.new.includes('/'+modulePath),'real SW install fetched new module');
  // Disable actual fixture transport rather than relying on a page-level
  // offline emulator that may not reach a Chromium service-worker process.
  unavailable=true;
  const offline=await page.evaluate(async({modulePath,existingShell})=>{
   const arc=await (await fetch('/'+modulePath+'?offline=1')).text();
   const existing=await (await fetch('/'+existingShell+'?offline=1')).text();
   let apiFailed=false;try{await fetch('/api/private')}catch{apiFailed=true}
   return {arc,existing,apiFailed,apiCached:!!await caches.match('/api/private')};
  },{modulePath,existingShell});
  assert.equal(offline.arc,source.get('/'+modulePath).toString());
  assert.equal(offline.existing,source.get('/'+existingShell).toString());
  assert.equal(offline.apiFailed,true);assert.equal(offline.apiCached,false);
  console.log(JSON.stringify({version,upgrade:true,predecessorCacheRemoved:true,installed,offlineExactBytes:Buffer.byteLength(offline.arc),existingOfflineExact:true,apiNeverCached:true}));
  await context.close();
 }finally{
  if(browser)await browser.close();
  await new Promise(r=>server.close(r));
 }
})().catch(error=>{console.error(error);process.exitCode=1});

import A from 'node:assert/strict';import {chromium} from 'playwright';
const base=new URL(process.argv[2]).origin;A.equal(new URL(base).hostname,'127.0.0.1');
const fixtureTimestamp=Date.now();
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const chain of ['solana','sui']){
 const snapshots=[];
 for(const rollback of [false,true]){
 const ctx=await browser.newContext({viewport:{width:680,height:460},deviceScaleFactor:.6,serviceWorkers:'block'});await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 // Existing walk-in-shop browser fixture supplies only deterministic market
 // data for non-XRPL cities; actual renderer, city builder and geometry run.
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});if(u.pathname==='/api/universe/market'){const c=u.searchParams.get('city'),symbol=c==='sui'?'SUI':'SOL';return r.fulfill({json:{chain:c,native:{id:c,name:symbol,symbol,marketCapUsd:5e9,liquidityUsd:400000,priceUsd:12},projects:[],pools:[],asOf:fixtureTimestamp}});}if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));const q={q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:chain};if(rollback)q.coffeepin='0';
 await p.goto(base+'/?'+new URLSearchParams(q),{waitUntil:'commit',timeout:120000});await p.waitForFunction(chain=>window.__ready&&window.__cityLife?.ready&&window.__cityScene===chain,chain,{timeout:150000});
 const result=await p.evaluate(()=>({scene:window.__cityScene,tier:window.__city.TIER,shops:window.__cityLife.shops.map(s=>({id:s.id,x:s.x,z:s.z,yaw:s.yaw,door:s.door})),taken:window.__cityLife.taken.map(s=>({x:s.x,z:s.z,r:s.r})),mart:window.__cityLife.aionMartLocation?.()??null,locker:window.__cityLife.aionFieldLockerLocation?.()??null}));
 A.equal(result.scene,chain);A.equal(result.tier,'low');A.ok(result.shops.length>0&&result.taken.length>0,'actual mounted chain city shops and static geometry');A.equal(result.mart,null);A.equal(result.locker,null);A.deepEqual(errors,[]);snapshots.push(result);await ctx.close();
 }
 A.deepEqual(snapshots[0],snapshots[1]);console.log('actual chain renderer default and rollback exact local city geometry with deterministic market fixture',JSON.stringify({chain,shops:snapshots[0].shops,taken:snapshots[0].taken.length}));
}}finally{await browser.close();}

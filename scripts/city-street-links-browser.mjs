import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = new URL(process.argv[2] || 'http://127.0.0.1:8383').origin;
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 const context=await browser.newContext({viewport:{width:1000,height:720},serviceWorkers:'block'});
 await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base)return r.abort();
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   return r.continue();
 });
 const page=await context.newPage(), errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 const start='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&mode=explore';
 async function ready(flag) {
   await page.goto(base+start+flag,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__traffic?.ready,null,{timeout:100000});
 }
 await ready('');
 assert.equal(await page.evaluate(()=>window.__city.streets.filter(s=>s.tag==='plaza-access').length),0);
 await ready('&street-links=1');
 const state=await page.evaluate(async()=>{
   const {distToStreet}=await import('/js/traffic-core.mjs');
   const c=window.__city, hub=c.N.XRP.pos, links=c.streets.filter(s=>s.tag==='plaza-access');
   const mouths=window.__roadJ.filter(j=>links.includes(j.line)).length;
   const signals=window.__cityLife.signals.filter(j=>j.s.some(s=>links.includes(s))).length;
   const airportGap=Math.min(...c.streets.map(s=>distToStreet(s,0,-335)));
   if(!links[0])return {links:0};
   const {a,b}=links[0],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
   window.__setBurnMode('explore');
   c.P.pos.set(a.x+dx/len*3,0,a.z+dz/len*3);
   c.P.vel.set(0,0,0);c.P.spawned=1;
   c.input.yp.yaw=Math.atan2(-dx,-dz);c.input.yp.pitch=-.18;
   // Traffic/road geometry, two genuine rendered junction mouths on each link.
   return {links:links.length,mouths,signals,airportGap,hub:{x:hub.x,z:hub.z},ends:links.map(l=>[l.a.toArray(),l.b.toArray()])};
 });
 assert.equal(state.links,2, JSON.stringify(state));
 assert.equal(state.mouths,4);
 assert.equal(state.signals,4);
 console.log('connected geometry',JSON.stringify(state));
 if(process.env.STREET_LINKS_SCREENSHOT)await page.screenshot({path:process.env.STREET_LINKS_SCREENSHOT});
 await page.keyboard.down('Shift');
 await page.keyboard.down('w');
 try {
   await page.waitForFunction(hub=>Math.hypot(window.__city.P.pos.x-hub.x,window.__city.P.pos.z-hub.z)>59,state.hub,{timeout:55000});
 } catch(e) { console.error(await page.evaluate(()=>({pos:window.__city.P.pos.toArray(),mode:window.__burnMode(),paused:window.__cityPaused,locks:window.__exploreLock?.(),keys:window.__city.input.keys}))); throw e; }
 finally { await page.keyboard.up('w'); await page.keyboard.up('Shift'); }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify(state));
} finally { await browser.close(); }

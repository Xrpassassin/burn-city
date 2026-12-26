import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await context.addInitScript(()=>{
  const k='burn-city.orbital-frontier.v1';
  if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({market:{ship:'prospector',inventory:{cb1:1,talon:1,prospector:1},cargo:{},credits:220},lastFlownShip:'talon'}));
 });
 const page=await context.newPage();let downloads=0;
 page.on('request',r=>{if(/\/ships(?:-lo)?\.glb$/.test(r.url()))downloads++;});
 const boot=async()=>{
  await page.goto(base+'/?q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&fleettest=1&roam=0&spacegame=0&spacemmo=0&gof=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.fleet?.api()&&document.querySelector('#loader.done'),null,{timeout:120000});
 };
 const move=async near=>page.evaluate(near=>{
  const p=window.__citySpace.pad;
  window.__walkTo(near?p.x:p.x-410,near?p.z+8:p.z+410,{x:0,z:0});
 },near);
 const awaitHull=()=>page.waitForFunction(()=>{
  const s=window.__citySpace.fleet.stats();return s.stage==='parked'&&s.hull==='talon'&&s.hullShown&&s.parkedHullNear;
 },null,{timeout:35000});
 await boot();await move(false);
 await page.waitForFunction(()=>!window.__citySpace.fleet.stats().parkedHullNear&&window.__citySpace.fleet.stats().shown===0);
 assert.equal(downloads,0,'don’t load the custom hull pack at city boot');
 await move(true);await awaitHull();assert.equal(downloads,1);
 await move(false);
 await page.waitForFunction(()=>window.__citySpace.fleet.ship().getObjectByName('last_hull')==null);
 assert.equal(downloads,1,'walking away must not load new ships');
 await boot();await move(true);await awaitHull();
 assert.ok(await page.evaluate(()=>{
  const s=window.__citySpace,p=s.pad;
  const hit=window.__interactors.map(f=>f({x:p.x,y:p.y,z:p.z})).find(a=>a?.label==='Board Talon · free flight');
  return !!hit&&hit.act();
 }));
 await page.waitForFunction(()=>{const f=window.__citySpace.fleet;return f.stats().stage==='pilot'&&f.stats().hullShown&&f.field()?.[6]===1;},null,{timeout:35000});
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('burn-city.orbital-frontier.v1')).lastFlownShip),'talon');
 console.log('Phone: no downtown hull fetch, Talon rendered near airport, detached when distant, persisted after reload, and launched as Talon.');
} finally {await browser.close();}

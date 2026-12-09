import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8099';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const context=await browser.newContext({viewport:{width:390,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await context.newPage();
 await page.addInitScript(()=>{localStorage.setItem('burn-city.orbital-frontier.v1',JSON.stringify({market:{ship:'talon',inventory:{cb1:1,talon:1,raptor:1}}}));});
 await page.goto(base+'/?q=low&live=0&noguide=1&noenv=1&synccompile=1&spacetest=1&stationtest=1&gof=0&skybox=0&spacemmo=0',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready,null,{timeout:120000});
 assert.ok(await page.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})));
 await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),null,{timeout:60000});
 await page.waitForFunction(()=>window.__citySpace.roam.state().stage==='space',null,{timeout:60000});
 await page.waitForFunction(()=>{const r=window.__citySpace.roam;r.tp('burn-station',200);if(r.prompt()?.action!=='dock-station')return false;r.act();return true;},null,{timeout:60000});
 await page.waitForFunction(()=>window.__citySpace.station.state().stage==='bst-docked',null,{timeout:60000});
 await page.evaluate(()=>window.__citySpace.station.enter());
 await page.waitForFunction(()=>window.__citySpace.station.state().inside?.shipHull==='talon',null,{timeout:90000});
 const rendered=await page.evaluate(()=>{
  const i=window.__citySpace.station.state().inside;return {ship:i.shipHull,active:i.active,node:window.__city.S.getObjectByName('bst_ship')?.userData.hull};
 });
 assert.deepEqual(rendered,{ship:'talon',active:true,node:'talon'});
 await page.evaluate(()=>window.__citySpace.station.leave());
 assert.equal(await page.evaluate(()=>!!window.__city.S.getObjectByName('bst_ship')),false);
 console.log('Actual mobile Burn Station landing: Talon rendered at the private berth and detached on exit.');
}finally{await browser.close();}

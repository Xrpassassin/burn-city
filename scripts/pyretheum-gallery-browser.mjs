import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8096').origin;
const mobile=process.env.PYRE_VIEW==='mobile';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1060,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 const requested=[];
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
  if(u.pathname.includes('/assets/pyretheum-gallery/')) requested.push(u.pathname.split('/').at(-1));
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
  return r.continue();
 });
 const page=await ctx.newPage();
 const press=locator=>mobile?locator.tap():locator.click();
 await page.goto(base+'/?towertest=1&q=low&noenv=1&live=0&noguide=1&noaegis=1&synccompile=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__openBurnTowerInterior&&document.querySelector('#loader.done'),null,{timeout:130000});
 await page.evaluate(()=>{window.__setBurnMode('explore');void window.__openBurnTowerInterior();});
 const galleries=page.getByRole('button',{name:'GALLERIES',exact:true});
 await galleries.waitFor({state:'visible',timeout:90000});
 assert.equal(requested.length,0,'entering the tower does not download any gallery artwork');
 for(const [id,title,side,level] of [['protocol','589 Protocol Gallery',-1,0],['firekeepers','Hall of Firekeepers',1,0],['racc','RACC Gallery',1,7]]){
  await press(galleries);
  await press(page.getByRole('button',{name:'VISIT: '+title,exact:true}));
  await page.waitForFunction(id=>{const s=window.__towerTest.gallery();return s.room===id&&s.textures===4;},id,{timeout:20000});
  const ground=await page.evaluate(([side,y])=>{
   const t=window.__towerTest;
   return {y:t.P.pos.y,x:t.P.pos.x,through:[17.6,17.9,18,18.2,19,22,26].every(x=>!t.blocked(x*side,4,y)),
    closedPrivate:t.blocked(28*side,4,y)};
  },[side,level]);
  assert.equal(ground.y,level);
  assert.ok(ground.x*side>18&&ground.through&&ground.closedPrivate,JSON.stringify(ground));
  await page.evaluate(([side,y])=>{window.__towerTest.P.pos.set(side*20.7,y,1.72);},[side,level]);
  const prompt=page.locator('#prompt');
  const first={protocol:'BURN-589 #00110',firekeepers:'Drop King, Sovereign of Supply',racc:'RACC GUY2158'}[id];
  await page.waitForFunction(name=>{const p=document.querySelector('#prompt');return p?.style.display!=='none' && window.__towerTest.near?.label==='Inspect '+name && p?.textContent.includes(name);},first);
  if(mobile)await press(prompt);else await page.keyboard.press('e');
  const art=page.locator('.burn-tower-panel img');
  await art.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('.burn-tower-panel img');return img?.complete&&img.naturalWidth===448;},null,{timeout:15000});
  await page.getByRole('button',{name:'VIEW ON XRP.CAFE'}).waitFor();
  await press(page.getByRole('button',{name:'CLOSE',exact:true}));
 }
 assert.equal(new Set(requested).size,12);
 await press(page.getByRole('button',{name:'← EXIT TO CITY',exact:true}));
 await page.waitForFunction(()=>!window.__burnTowerOpen && window.__towerTest.gallery().textures===0);
 console.log((mobile?'Phone':'Desktop')+': three public walkable wings, real art previews, one room loaded at a time, no wallet needed.');
}finally{await browser.close();}

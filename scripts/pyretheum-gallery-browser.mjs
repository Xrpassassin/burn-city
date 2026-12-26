import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {EXHIBIT} from '../client/js/pyretheum-gallery-catalog.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8096').origin;
const mobile=process.env.PYRE_VIEW==='mobile';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1060,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 const requested=[];
 const owned=EXHIBIT.racc[11], ownerFixture='rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV';
 let inventoryReads=0, inventoryError=false;
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin==='https://xrp.cafe' && /^\/nft\/[0-9A-F]{64}$/.test(u.pathname)) return r.fulfill({contentType:'text/html',body:'NFT destination'});
  if(u.origin!==base)return r.abort();
  if(u.pathname.includes('/assets/pyretheum-gallery/')) requested.push(u.pathname.split('/').at(-1));
  if(u.pathname.startsWith('/api/tower/gallery-owners/')){
   assert.equal(r.request().headers().authorization,undefined);
   const key=u.pathname.split('/').at(-1);
   return r.fulfill({json:{ledger:123456,owners:Object.fromEntries(EXHIBIT[key].map(row=>[row.id,{state:'owned',wallet:ownerFixture}]))}});
  }
  if(u.pathname==='/api/nft/mine'){
   inventoryReads++;
   assert.equal(r.request().headers().authorization,'Bearer player-test');
   return r.fulfill({status:inventoryError?503:200,json:{nfts:[{id:owned.id,key:'racc',name:owned.name},{id:'bad',key:'racc'},{id:owned.id,key:'unrelated'}]}});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
  return r.continue();
 });
 const page=await ctx.newPage();
 const press=locator=>mobile?locator.tap():locator.click();
 await page.goto(base+'/?towertest=1&q=low&noenv=1&live=0&noguide=1&noaegis=1&synccompile=1&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__openBurnTowerInterior&&document.querySelector('#loader.done'),null,{timeout:130000});
 await page.evaluate(()=>{window.__setBurnMode('explore');void window.__openBurnTowerInterior();});
 const galleries=page.getByRole('button',{name:'GALLERIES',exact:true});
 await galleries.waitFor({state:'visible',timeout:90000});
 assert.equal(requested.length,0,'entering the tower does not download any gallery artwork');
 assert.equal(await page.evaluate(()=>window.__towerTest.atmosphere().resources),0);
 await press(galleries);
 await press(page.getByRole('button',{name:'MY NFTS',exact:true}));
 await page.getByRole('status').getByText(/Sign in with Xaman/).waitFor();
 assert.equal(inventoryReads,0);
 await press(page.getByRole('button',{name:'CLOSE',exact:true}));
 await page.evaluate(()=>{localStorage.bcToken='player-test';});
 await press(galleries);
 await press(page.getByRole('button',{name:'MY NFTS',exact:true}));
 const sell=page.getByRole('link',{name:'List '+owned.name+' on XRP.cafe',exact:true});
 assert.equal(await sell.getAttribute('href'),'https://xrp.cafe/nft/'+owned.id);
 assert.equal(await page.locator('.burn-tower-shelf a').count(),1);
 const [saleTab]=await Promise.all([ctx.waitForEvent('page'),press(sell)]);
 await saleTab.waitForURL('https://xrp.cafe/nft/'+owned.id);
 await saleTab.close();
 await page.evaluate(()=>dispatchEvent(new Event('bc:wallet-changed')));
 assert.equal(await page.locator('.burn-tower-shelf').count(),0);
 inventoryError=true;
 await press(galleries);
 await press(page.getByRole('button',{name:'MY NFTS',exact:true}));
 await page.getByRole('status').getByText(/inventory is unavailable/).waitFor();
 assert.equal(await page.locator('.burn-tower-shelf a').count(),0);
 await page.evaluate(()=>localStorage.removeItem('bcToken'));
 await press(page.getByRole('button',{name:'CLOSE',exact:true}));
 for(const [id,title,side,level] of [['protocol','589 Protocol Gallery',-1,0],['firekeepers','Hall of Firekeepers',1,0],['racc','RACC Gallery',1,7]]){
  await press(galleries);
  await press(page.getByRole('button',{name:'VISIT: '+title,exact:true}));
  await page.waitForFunction(id=>{const s=window.__towerTest.gallery();return s.room===id&&s.textures===12&&window.__towerTest.atmosphere().room===id&&window.__towerTest.atmosphere().resources>0&&window.__towerTest.atmosphere().ownerLedger===123456;},id,{timeout:20000});
  assert.deepEqual(await page.evaluate(()=>window.__towerTest.scene.children.filter(m=>m.name.startsWith('gallery-atmosphere-')).map(m=>m.name)),['gallery-atmosphere-'+id]);
  const ground=await page.evaluate(([side,y])=>{
   const t=window.__towerTest;
   return {y:t.P.pos.y,x:t.P.pos.x,through:[17.6,17.9,18,18.2,19,22,26].every(x=>!t.blocked(x*side,4,y)),
    closedPrivate:t.blocked(28*side,4,y)};
  },[side,level]);
  assert.equal(ground.y,level);
  assert.ok(ground.x*side>18&&ground.through&&ground.closedPrivate,JSON.stringify(ground));
  const featured=await page.evaluate(()=>window.__towerTest.atmosphere().featured);
  assert.ok(EXHIBIT[id].some(row=>row.id===featured));
  const expected=EXHIBIT[id].find(row=>row.id===featured);
  await page.evaluate(([s,y])=>window.__towerTest.P.pos.set(s*19.20,y,3.01),[side,level]);
  await page.waitForFunction(()=>window.__towerTest.near?.label==='View featured artwork');
  if(mobile)await press(page.locator('#prompt'));else await page.keyboard.press('e');
  await page.getByRole('dialog').getByRole('heading',{name:expected.name,exact:true}).waitFor();
  await press(page.getByRole('button',{name:'CLOSE',exact:true}));
  for (const index of [0,11]) {
   const row=EXHIBIT[id][index], url='https://xrp.cafe/nft/'+row.id;
   await page.evaluate(([x,y,z])=>{window.__towerTest.P.pos.set(x,y,z);},[side*(19.25+index%6*1.45),level,index<6?1.72:6.28]);
   const prompt=page.locator('#prompt');
   await page.waitForFunction(name=>{const p=document.querySelector('#prompt');return p?.style.display!=='none' && window.__towerTest.near?.label==='Inspect '+name && p?.textContent.includes(name);},row.name);
   if(mobile)await press(prompt);else await page.keyboard.press('e');
   await page.getByText('Owner · '+ownerFixture+' · XRPL ledger 123456',{exact:true}).waitFor();
   const art=page.locator('.burn-tower-panel img');
   await art.waitFor();
   await page.waitForFunction(()=>{const img=document.querySelector('.burn-tower-panel img');return img?.complete&&img.naturalWidth>0;},null,{timeout:15000});
   const link=page.getByRole('link',{name:'VIEW ON XRP.CAFE',exact:true});
   assert.equal(await link.getAttribute('href'),url);
   assert.match(await link.getAttribute('rel'),/noopener/);
   if(index===11){
    const [popup]=await Promise.all([ctx.waitForEvent('page'),press(link)]);
    await popup.waitForURL(url);
    await popup.close();
   }
   await press(page.getByRole('button',{name:'CLOSE',exact:true}));
   if(index===11){
    await page.evaluate(()=>window.__towerTest.look(Math.PI,0));
    await page.waitForFunction(()=>Math.abs(window.__towerTest.camera.rotation.y-Math.PI)<.001);
    const {width,height}=page.viewportSize();
    if(mobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('heading',{name:row.name,exact:true}).waitFor();
    const fitted=await dialog.locator('img').evaluate(async img=>{
     await img.decode();
     const picture=img.getBoundingClientRect(),stage=img.parentElement.getBoundingClientRect();
     return picture.height<=stage.height&&picture.width<=stage.width&&getComputedStyle(img).objectFit==='contain';
    });
    assert.equal(fitted,true,'display the whole artwork, never crop it');
    const bounds=await dialog.boundingBox();
    assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=height);
    if(process.env.PYRE_CAPTURE && id==='protocol')await page.screenshot({path:process.env.PYRE_CAPTURE});
    assert.equal(ctx.pages().length,1,'tapping art does not leave the gallery');
    const first=EXHIBIT[id][0];
    if(mobile){
     const cdp=await ctx.newCDPSession(page);
     const box=await dialog.locator('img').boundingBox(), y=box.y+box.height/2;
     for (const [type,touchPoints] of [
      ['touchStart',[{x:box.x+box.width*.76,y}]], ['touchMove',[{x:box.x+box.width*.30,y}]], ['touchEnd',[]]
     ]) await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
     await cdp.detach();
    } else await page.keyboard.press('ArrowRight');
    await dialog.getByRole('heading',{name:first.name,exact:true}).waitFor();
    assert.equal(await link.getAttribute('href'),'https://xrp.cafe/nft/'+first.id);
    await press(dialog.getByRole('button',{name:'Previous artwork'}));
    await dialog.getByRole('heading',{name:row.name,exact:true}).waitFor();
    if(mobile)await press(dialog.getByRole('button',{name:'CLOSE',exact:true}));else await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__burnTowerOpen),true);
   }
  }
 }
 assert.equal(new Set(requested).size,36);
 await press(page.getByRole('button',{name:'← EXIT TO CITY',exact:true}));
 await page.waitForFunction(()=>!window.__burnTowerOpen && window.__towerTest.gallery().textures===0 && window.__towerTest.atmosphere().resources===0);
 console.log((mobile?'Phone':'Desktop')+': three public walkable wings, real art previews, one room loaded at a time, no wallet needed.');
}finally{await browser.close();}

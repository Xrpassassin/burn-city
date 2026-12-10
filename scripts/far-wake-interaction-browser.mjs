import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8094/').origin;
const mobile = process.env.FAR_INTERACT_VIEW === 'mobile';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const ctx = await browser.newContext({viewport: mobile ? {width:390,height:844} : {width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
  });
  const page=await ctx.newPage(), press=sel=>mobile?page.locator(sel).tap():page.locator(sel).click();
  await page.goto(origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacemmo=0&spacegame=0&gof=0&fleet=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:130000});
  await page.evaluate(() => {
    const caption = document.querySelector('#bcSpRadio');
    window.__observedFlightRadio = [];
    new MutationObserver(() => {
      if (!caption.dataset.cue) return;
      const rect = caption.getBoundingClientRect();
      window.__observedFlightRadio.push({ id:caption.dataset.cue,
        stage:window.__citySpace.state().stage, fits:rect.left >= 0 && rect.right <= innerWidth && rect.top > 0 && rect.bottom < innerHeight });
    }).observe(caption, { attributes:true, attributeFilter:['data-cue'] });
  });
  await press('#bcMoveGamesOpen'); await press('#bcMgGamesTab'); await press('[data-game=space-rpg]');
  const arrival = page.locator('#bcSpFade .fwArrival');
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const card = document.querySelector('#bcSpFade.on[data-scene=arrival] .fwArrival');
      if (!card) return;
      const r = card.getBoundingClientRect();
      window.__farWakeArrivalObserved = {text:card.textContent, fits:r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth};
      observer.disconnect();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  });
  await page.waitForFunction(()=>window.__citySpace.roam?.toSpace(),null,{timeout:60000});
  await page.waitForFunction(()=>window.__citySpace.state().stage==='space',null,{timeout:60000});
  await arrival.waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>window.__farWakeArrivalObserved), {text:'The Far WakeEntering orbit', fits:true});
  assert(await page.evaluate(()=>window.__citySpace.roam.tp('burn-station')));
  await page.locator('#bcSpPrompt[data-action=dock-station]').waitFor({state:'visible'});
  assert.deepEqual(await page.evaluate(()=>window.__observedFlightRadio), [{id:'liftoff',stage:'pilot-lift',fits:true}]);
  if(mobile)await press('#bcSpPrompt');else await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__citySpace.state().stage==='bst-docked',null,{timeout:70000});
  await page.waitForFunction(()=>window.__observedFlightRadio.length===2);
  assert.deepEqual(await page.evaluate(()=>window.__observedFlightRadio.at(-1)), {id:'docked',stage:'bst-docked',fits:true});
  await page.locator('#bcSpPrompt[data-action=choose]').waitFor({state:'visible'});
  if(mobile)await press('#bcSpPrompt');else await page.keyboard.press('e');
  const chooser=page.getByRole('group',{name:'Nearby flight actions'});
  await chooser.waitFor({state:'visible'});
  assert.deepEqual(await chooser.getByRole('button').allTextContents(),['Enter Burn Station','Undock · fly free']);
  assert.equal(await page.evaluate(()=>window.__citySpace.state().stage),'bst-docked');
  if(mobile) await chooser.getByRole('button',{name:'Enter Burn Station'}).tap();
  else {
    await page.keyboard.press('ArrowDown');
    assert.equal(await chooser.getByRole('button',{name:'Undock · fly free'}).getAttribute('aria-current'),'true');
    await page.keyboard.press('Escape');
    await chooser.waitFor({state:'hidden'});
    await page.keyboard.press('e');await page.keyboard.press('ArrowDown');await page.keyboard.press('e');
  }
  await page.waitForFunction(stage=>window.__citySpace.state().stage===stage,mobile?'bst-inside':'space',{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__observedFlightRadio.length),2);
  console.log(mobile?'Mobile touch: docked, then tapped Enter Burn Station.':'Desktop E: docked, cycled choices, canceled, then confirmed Undock.');
} finally { await browser.close(); }

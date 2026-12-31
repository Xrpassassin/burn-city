// Regression: actual skate controls -> Far Wake -> return; actual boat controls.
// Uses an isolated loopback static server only, mocks route metadata and blocks external network.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8396').origin;
assert.match(origin,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const timeout=120000;
const query='/?mode=explore&pos=205,-614,0&q=low&noenv=1&noguide=1&live=0&noaegis=1&synccompile=1&spacetest=1&spacegame=0&gof=0&spacemmo=0';
try{
 for(const mobile of [false,true]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1000,height:680},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui']}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   return r.continue();
  });
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  const page=await ctx.newPage(), label=mobile?'phone':'desktop';
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const press=async loc=>{await loc.waitFor({state:'visible',timeout});if(mobile)await loc.tap({timeout});else await loc.click({timeout});};
  const skate=async()=>{if(mobile){if(!await page.locator('#gbSkate').isVisible())await press(page.locator('#gbTravelOpen'));await press(page.locator('#gbSkate'));}else await page.keyboard.press('b');};
  const verifySkate=async active=>{
   await page.waitForFunction(active=>{
    const visible=id=>{const n=document.getElementById(id);return !!(n&&n.getClientRects().length&&getComputedStyle(n).display!=='none')};
    return window.__skate.active===active&&window.__skate.board?.visible===active&&visible('skHud')===active&&visible('skGearBtn')===active&&(!active?!visible('skBtns'):true)&&!document.querySelector('#skTut');
   },active,{timeout});
   if(active&&mobile)assert.equal(await page.locator('#skBtns').isVisible(),true);
   assert.equal(await page.locator('#skTut').count(),0);
  };
  try{
   await page.goto(origin+query,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done')&&window.__city.P.onGround,null,{timeout});
   console.log(label,'city ready');
   await skate();await verifySkate(true);console.log(label,'skate ready');
   await press(page.locator('#bcMoveGamesOpen'));console.log(label,'destinations open');
   const farWake=page.locator('[data-game="space-rpg"]');await farWake.scrollIntoViewIfNeeded({timeout});await press(farWake);console.log(label,'Far Wake clicked');
   await page.waitForFunction(()=>window.__citySpace.state().stage==='pilot',null,{timeout});
   await verifySkate(false);console.log(label,'flight verified');
   if(mobile){assert.equal(await page.locator('#gbSkate').isVisible(),false);}else{await page.keyboard.press('b');await verifySkate(false);}
   await press(page.locator('#bcSpRet'));console.log(label,'abort clicked');
   await page.waitForFunction(()=>window.__citySpace.state().stage==='parked'&&window.__burnMode()==='explore'&&window.__city.P.onGround,null,{timeout});
   const pos=await page.evaluate(()=>window.__city.P.pos.toArray());
   await skate();await verifySkate(true);
   const skPos=await page.evaluate(()=>window.__skate.test.state.pos.toArray());
   assert.ok(Math.hypot(skPos[0]-pos[0],skPos[2]-pos[2])<1,JSON.stringify({pos,skPos}));
   await skate();await verifySkate(false);
   console.log(label,'native skating, Far Wake launch, in-flight skate unavailable, return and re-skate passed');
   // The harbor fixture positions the player at a real existing dock access point;
   // boarding/exit themselves remain actual UI actions and do not mutate state directly.
   await page.waitForFunction(()=>window.__boatWorld?.privateDock&&window.__boat?.boats?.length,null,{timeout});
   await page.evaluate(()=>{const {base,dir}=window.__boatWorld.privateDock,p=base.clone().addScaledVector(dir,6.5);if(!window.__walkTo(p.x,p.z,{x:p.x+dir.x*10,z:p.z+dir.z*10}))throw Error('boat access failed')});
   await page.waitForFunction(()=>window.__city.P.onGround,null,{timeout});
   const board=page.getByRole('button',{name:/Board boat/});await board.waitFor({state:'visible',timeout});
   await skate();await verifySkate(true);
   await press(board);
   await page.waitForFunction(()=>window.__boat.active===true,null,{timeout});await verifySkate(false);
   if(mobile)await page.waitForFunction(()=>!document.getElementById('gbSkate')?.getClientRects().length,null,{timeout});
   else{await page.keyboard.press('b');await verifySkate(false);}
   await press(page.getByRole('button',{name:/Exit boat/}));
   await page.waitForFunction(()=>!window.__boat.active&&window.__city.P.onGround,null,{timeout});
   await skate();await verifySkate(true);await skate();await verifySkate(false);
   console.log(label,'native boat board and exit while skating passed');
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

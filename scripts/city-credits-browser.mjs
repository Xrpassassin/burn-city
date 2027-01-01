import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base=process.argv[2]||'http://127.0.0.1:8054';
const common='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&npcchattest=1';
const br=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [city,mobile] of [['xrpl',true],['solana',false],['sui',false]]){
  const ctx=await br.newContext({viewport:mobile?{width:320,height:568}:{width:960,height:640},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  try{
   const writes=[],errors=[];
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(r.request().method()!=='GET')writes.push(u.pathname);
    if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui'],fullCityPreview:['solana','sui']}});
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   const act=async target=>mobile?target.tap({timeout:12000}):target.click({timeout:12000});
   const open=async (flag,destination=city)=>{
    await p.goto(base+common+(destination==='xrpl'?'':'&city='+destination)+(flag?'&city-credits=preview':''),{waitUntil:'domcontentloaded'});
    await p.waitForFunction(id=>window.__ready&&window.__cityScene===id&&window.__npcChat?.candidates().some(n=>n.id==='nia'),destination,{timeout:100000});
    // Start a step from the real Nia model; open the real interaction using the touch prompt/E below.
    await p.evaluate(()=>{
     const n=window.__npcChat.candidates().find(q=>q.id==='nia'),c=window.__city;
     c.P.pos.set(n.x+.35,n.y,n.z+.3);c.P.vel.set(0,0,0);c.P.onGround=true;c.P.spawned=1;
    });
    await p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Talk to Nia'),null,{timeout:15000});
    if(mobile)await act(p.locator('#prompt'));else await p.keyboard.press('e');
    const dialog=p.getByRole('dialog',{name:'Chat with a citizen'});
    await dialog.waitFor({state:'visible',timeout:7000});
    assert.equal(await dialog.locator('b').first().textContent(),'Nia Moss');
    return dialog;
   };
   if(city==='xrpl'){const normal=await open(false);assert.equal(await normal.locator('.npcc-credits').count(),0);}
   const dialog=await open(true),panel=dialog.locator('.npcc-credits');
   await act(panel.getByText('City Credits · Salvage rehearsal'));
   assert.match(await panel.locator('[data-credits-balance]').textContent(),/^0 City Credits/);
   assert.equal(await panel.getByRole('button',{name:'Collect dropped credits'}).isEnabled(),false);
   const accent=await panel.evaluate(e=>getComputedStyle(e.querySelector('summary')).color);
   if(city==='solana')assert.equal(accent,'rgb(54, 250, 187)');
   if(city==='sui')assert.equal(accent,'rgb(224, 247, 255)');
   const run=async()=>{
    await act(panel.getByRole('button',{name:'Start: Scrap runner drone'}));
    const hit=panel.getByRole('button',{name:'Strike with training baton'});
    await act(hit);assert.match(await panel.getByText('Drone integrity:',{exact:false}).textContent(),/integrity: 9/);
    await act(hit);const loot=panel.getByRole('button',{name:/^Collect [4-8] City Credits$/});
    const amount=Number((await loot.textContent()).match(/[4-8]/)[0]);
    await act(loot);assert.equal(await panel.getByRole('button',{name:'Collect dropped credits'}).isEnabled(),false);
    return amount;
   };
   let budget=await run();
   assert.match(await panel.locator('[data-credits-balance]').textContent(),new RegExp('^'+budget+' City Credits'));
   if(city==='xrpl'){
    while(budget<19)budget+=await run();
    await act(panel.getByText('Outfitter & vehicle market'));
    const categories=panel.locator('strong');assert.deepEqual(await categories.allTextContents(),['Weapons','Ammo','Energy shields','Vehicle showroom']);
    await act(panel.getByRole('button',{name:'Pulse sidearm · 14 credits'}));
    await act(panel.getByRole('button',{name:'Energy cells × 12 · 5 credits'}));
    assert.equal(await panel.getByRole('button',{name:'Pulse sidearm · Purchased'}).isEnabled(),false);
    assert.match(await panel.locator('[data-credits-balance]').textContent(),/12 cells/);
    await act(panel.getByRole('button',{name:'Start: Armored salvage drone'}));
    await act(panel.getByRole('button',{name:'Fire pulse sidearm'}));
    await act(panel.getByRole('button',{name:'Fire pulse sidearm'}));
    await act(panel.getByRole('button',{name:/^Collect 1[1-8] City Credits$/}));
    assert.match(await panel.locator('[data-credits-balance]').textContent(),/10 cells/);
    const previous=await panel.locator('[data-credits-balance]').textContent();
    const reopened=(await open(true)).locator('.npcc-credits');
    await act(reopened.getByText('City Credits · Salvage rehearsal'));
    assert.equal(await reopened.locator('[data-credits-balance]').textContent(),previous);
    await act(reopened.getByText('Outfitter & vehicle market'));
    assert.equal(await reopened.getByRole('button',{name:'Pulse sidearm · Purchased'}).isEnabled(),false);
    const traveled=(await open(true,'solana')).locator('.npcc-credits');
    await act(traveled.getByText('City Credits · Salvage rehearsal'));
    assert.equal(await traveled.locator('[data-credits-balance]').textContent(),previous);
   }
   assert.deepEqual(writes,[]);
   assert.deepEqual(errors,[]);
   console.log(city+': player opens Nia, defeats salvage drone and collects one reward · no requests to credit or market endpoints');
  }finally{await ctx.close();}
 }
}finally{await br.close();}

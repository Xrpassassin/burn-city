// Native City → Far Wake flight → Datapad → canonical main story route.
// Isolated GoF server fixture uses actual handler + story state, never public APIs.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createSpaceGof} from '../server/space-gof.mjs';
import {defaultState,SYSTEMS,STATIONS} from '../client/space/gof-core.mjs';
import {newSaga} from '../client/space/saga-core.mjs';

const origin=new URL(process.argv[2]||'http://127.0.0.1:8608').origin;
const mobile=process.env.STORY_VIEW==='phone';
const rollback=process.env.STORY_ROLLBACK==='1';
const shots=process.env.STORY_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const guest='storyGuideNativePilot';
const dir=mkdtempSync(join(tmpdir(),'far-wake-story-')),file=join(dir,'pilot.json');
let clock=Date.UTC(2026,11,8,16);
const key=createSpaceGof({now:()=>clock}).playerKey({guest});
// This fixture begins after the prior station conversation. All progression below
// uses the real existing server handler (no fake network receipts or UI injection).
writeFileSync(file,JSON.stringify({players:{[key]:{s:{...defaultState(),credits:1200,saga:{...newSaga(),obj:'m2'}},at:clock}}}));
const gof=createSpaceGof({file,now:()=>clock});
const ops=[],errors=[],results=[];
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.addInitScript(g=>{localStorage.setItem('bc_npc_guest',g);localStorage.setItem('bc_sound','0');},guest);
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/api/space/gof'){
      const method=req.method(),body=method==='POST'?req.postDataJSON():undefined;
      if(body){clock+=15000;ops.push(body);}
      let result;
      await gof.handle({method,headers:{'x-bc-guest':guest}},{},url,{body:async()=>body,who:()=>null,ip:'test',json:(_r,status,json)=>{result={status,json};}});
      if(body)results.push({op:body.op,status:result.status,ok:result.json.ok,obj:result.json.view?.saga?.obj,system:result.json.view?.system,cargo:result.json.view?.cargo,ore:result.json.ore,used:result.json.view?.used,capacity:result.json.view?.stats?.cargo});
      return route.fulfill(result);
    }
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,json:{}});
    return route.continue();
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  const press=sel=>mobile?page.locator(sel).tap():page.locator(sel).click();
  const view=()=>page.evaluate(()=>window.__citySpace.gof.stats().view);
  async function waitView(obj,system,cargo){
    await page.waitForFunction(({obj,system,cargo})=>{
      const v=window.__citySpace?.gof?.stats().view;
      return v?.saga?.obj===obj&&v.system===system&&(cargo==null||(v.cargo.ore||0)===cargo);
    },{obj,system,cargo},{timeout:60000});
  }
  await page.goto(origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacegame=0&ships=0&races=0&war=0&spacemmo=0&fleet=0&storyroute='+(rollback?'0':'1'),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:130000});
  await page.evaluate(()=>window.__citySpace.roam.load());
  await page.waitForFunction(()=>window.__citySpace.gof?.stats().view?.saga?.obj==='m2',null,{timeout:60000});
  await press('#bcMoveGamesOpen');await press('[data-game=space-rpg]');
  await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),null,{timeout:60000});
  await page.waitForFunction(()=>window.__citySpace.state().stage==='space',null,{timeout:60000});
  async function openQuest(){
    await page.locator('#bcPadBtn').waitFor({state:'visible',timeout:60000});
    if(mobile)await press('#bcPadBtn');else await page.keyboard.press('m');
    await page.locator('#bcPad:not([hidden])').waitFor();
    const quests=page.locator('#bcPad [data-tab=quests]');
    if(await quests.getAttribute('aria-selected')!=='true'){
      // Hold through a live Map refresh. A replacement tab can lose the native click.
      const el=await quests.elementHandle(),box=await el.boundingBox();
      const x=box.x+box.width/2,y=box.y+box.height/2;
      const cdp=mobile?await ctx.newCDPSession(page):null;
      if(cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      else {await page.mouse.move(x,y);await page.mouse.down();}
      await page.evaluate(async()=>{for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);});
      if(cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
      else await page.mouse.up();
      assert.ok(await el.evaluate(b=>b.isConnected),'original Quests tab survives refresh');
      await page.locator('#bcPad [data-tab=quests][aria-selected=true]').waitFor({timeout:5000});
    }
    await page.locator('#bcPad .q').first().waitFor();
  }
  async function verifyPlot(label,id){
    await openQuest();
    const btn=page.locator('#bcPad .story-leg');
    assert.equal(await btn.count(),1);assert.match(await btn.textContent(),new RegExp(label,'i'));
    const bounds=await btn.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{w:r.width,h:r.height,fit:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:el===hit||el.contains(hit)}});
    assert.ok(bounds.w>=44&&bounds.h>=44&&bounds.fit&&bounds.hit,JSON.stringify(bounds));
    const pre=await view(), seq=ops.length;
    // Keep a native pointer down across enough real context refresh opportunities
    // that the old recreation-every-ten-frames behavior loses the button.
    const handle=await btn.elementHandle();
    await page.evaluate(el=>{window.__storyHold={down:null,click:null};for(const type of ['pointerdown','click'])el.addEventListener(type,e=>{window.__storyHold[type==='pointerdown'?'down':'click']={trusted:e.isTrusted,pointer:e.pointerType||null};},{once:true});},handle);
    const box=await btn.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    if(mobile){
      const cdp=await ctx.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      await page.waitForTimeout(1800);
      assert.equal(await handle.evaluate(el=>el.isConnected),true,'story action survives context refresh during native touch');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
    }else{
      await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(1800);
      assert.equal(await handle.evaluate(el=>el.isConnected),true,'story action survives context refresh during native mouse hold');
      await page.mouse.up();
    }
    await page.locator('#bcPad').waitFor({state:'hidden',timeout:15000});
    assert.equal(await page.locator('#bcSpWaypoint').inputValue(),id);
    const post=await view();assert.deepEqual({s:post.system,o:post.saga.obj,c:post.cargo,cr:post.credits},{s:pre.system,o:pre.saga.obj,c:pre.cargo,cr:pre.credits});
    assert.equal(ops.length,seq,'plot alone is read-only');
    const input=await page.evaluate(()=>window.__storyHold);
    assert.equal(input.down?.trusted,true);assert.equal(input.click?.trusted,true);
    const cueProof=await page.waitForFunction(id=>{
      const g=window.__citySpace, pose=g.roam.state().local, target=g.gof.navPoint(id);
      if(!pose||!target)return false;
      const expected=Math.hypot(pose.x-target.x,pose.y-target.y,pose.z-target.z);
      const cue=document.querySelector('#bcSpCue').textContent;
      const m=cue.match(/([\d.]+)\s*(km|m)$/);
      if(!m)return false;
      const displayed=Number(m[1])*(m[2]==='km'?1000:1);
      // Flight samples are rounded to metres; HUD range is rounded to
      // 10m/100m/1000m by range band. Permit a single render-frame drift.
      const tolerance=expected<1000?25:expected<10000?85:550;
      return Math.abs(displayed-expected)<=tolerance?{cue,expected,displayed,tolerance}:false;
    },id,{timeout:20000});
    const cue=await cueProof.jsonValue();
    console.log('Native plot',JSON.stringify({label,id,bounds,input,cue,objective:post.saga.obj,system:post.system,cargo:post.cargo}));
    if(shots)await page.screenshot({path:join(shots,(`${post.system}-${post.saga.obj}-${post.cargo.ore||0}-plotted.png`))});
  }
  await openQuest();
  const initial=await view();
  if(shots)await page.screenshot({path:join(shots,rollback?'rollback-quest.png':'story-quest.png')});
  if(rollback){
    assert.equal(await page.locator('#bcPad .story-leg').count(),0);
    assert.match(await page.locator('#bcPad .q').first().textContent(),/Ashfall/);
    await press('#bcPad .x');
    assert.equal(await page.locator('#bcPad').isVisible(),false);
    assert.equal(ops.length,0);assert.equal(initial.saga.obj,'m2');
    console.log('ROLLBACK: existing story text, no plot button, no game operation');
  }else{
    await press('#bcPad .x');
    await verifyPlot('Ashfall Belt gate','gof:gate:ashfall');
    async function approach(p,action,to){
      // Position at an OUTSIDE-range checkpoint; actual game flight advances the
      // remaining distance and the player activates a real nearby action.
      const prior=await page.evaluate(p=>{
        if(!window.__citySpace.roam.at(p.x,p.y,p.z+680,0,0,0))throw Error('orbit checkpoint');
        return window.__citySpace.roam.state();
      },p);
      assert.notEqual(prior.prompt?.action,action);
      const prompt=page.locator('#bcSpPrompt[data-action='+action+']');
      await prompt.waitFor({state:'visible',timeout:90000});
      const after=await page.evaluate(()=>window.__citySpace.roam.state());
      assert.ok(after.local.z<prior.local.z-100,JSON.stringify({prior,after}));
      if(to)assert.match(await prompt.textContent(),to);
      console.log('Native final flight leg',action,JSON.stringify({from:prior.local,to:after.local,prompt:after.prompt}));
      if(shots)await page.screenshot({path:join(shots,action+'-'+ops.length+'.png')});
      await press('#bcSpPrompt');
    }
    await approach(SYSTEMS.burn.gates.ashfall,'gof-jump',/Ashfall/);
    await waitView('m2','ashfall');
    await verifyPlot('Ashfall Rig','gof:st:ashfall-rig');
    await approach(STATIONS['ashfall-rig'].pos,'gof-dock',/Dock at Ashfall Rig/);
    await page.locator('#bcSaga .who').waitFor();
    assert.match(await page.locator('#bcSaga .who').textContent(),/Vey Sallow/);
    await press('#bcSaga [data-i="1"]'); // no payment: help the miners
    await waitView('m2_ore','ashfall',0);
    await page.locator('#bcGofTerm').waitFor();
    await press('#bcGofTerm .x');
    await page.waitForFunction(()=>!window.__citySpace.gof.docked&&!window.__citySpace.gof.stats().view.docked);
    await verifyPlot('Ashfall ore field','gof:field');
    // Observe the actual notice while preserving the existing notification bus.
    await page.evaluate(()=>{
      window.__storyMineNotices=[];
      window.__bcNotify=new Proxy(window.__bcNotify,{apply(target,self,args){
        if(args[0]?.key==='gof-mine')window.__storyMineNotices.push(args[0].text);
        return Reflect.apply(target,self,args);
      }});
    });
    for(let ore=2;ore<=6;ore+=2){
      assert(await page.evaluate(()=>window.__citySpace.gof.tp('field')));
      await page.locator('#bcSpPrompt[data-action=gof-mine]').waitFor({state:'visible',timeout:60000});
      await press('#bcSpPrompt');
      await waitView('m2_ore','ashfall',ore);
      const receipt=results.filter(x=>x.op==='mine').at(-1);
      assert.equal(receipt.ore,2);assert.equal(receipt.cargo.ore,ore);
      const notices=await page.waitForFunction(n=>window.__storyMineNotices.length>=n?window.__storyMineNotices:false,ore/2,{timeout:10000});
      const texts=await notices.jsonValue();
      assert.equal(texts.length,ore/2);
      assert.equal(texts.at(-1),`+${receipt.ore} ore · hold ${receipt.used}/${receipt.capacity}`);
      console.log('Actual mining receipt and HUD feedback',JSON.stringify({receipt,notice:texts.at(-1)}));
    }
    await verifyPlot('Ashfall Rig','gof:st:ashfall-rig');
    await approach(STATIONS['ashfall-rig'].pos,'gof-dock',/Dock at Ashfall Rig/);
    await page.locator('#bcSaga .say').waitFor();
    assert.match(await page.locator('#bcSaga .say').textContent(),/Six loads/);
    await press('#bcSaga [data-i="0"]'); // Go on
    await page.waitForFunction(()=>document.querySelector('#bcSaga .say')?.textContent.includes('Crimson Veil'));
    await press('#bcSaga [data-i="0"]'); // Thanks, Vey
    await waitView('m3','ashfall',0);
    await page.locator('#bcGofTerm').waitFor();
    await press('#bcGofTerm .x');
    await page.waitForFunction(()=>!window.__citySpace.gof.docked&&!window.__citySpace.gof.stats().view.docked);
    await verifyPlot('Crimson Veil gate','gof:gate:crimson');
    // Do not enter combat; prove the next gate and actual accepted quest progress.
    const final=await view();assert.equal(final.credits,initial.credits);assert.equal(final.saga.obj,'m3');assert.equal(final.cargo.ore||0,0);
    assert.deepEqual(ops.map(x=>x.op),['jump','dock','choose','undock','mine','mine','mine','dock','choose','choose','undock']);
    assert.ok(results.every(x=>x.ok&&x.status===200),JSON.stringify(results));
  }
  await press('#bcSpRet');
  await page.waitForFunction(()=>window.__citySpace.gof.stats().resident===null&&window.__citySpace.state().stage==='parked',null,{timeout:120000});
  assert.equal(await page.locator('#bcSpaceHud').isVisible(),false);
  assert.equal(await page.locator('#bcPad').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS native story flight, objective route and cleanup',JSON.stringify({mobile,rollback,ops:results,errors}));
}finally{await browser.close();gof.flush();rmSync(dir,{recursive:true,force:true});}

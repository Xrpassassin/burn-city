// Native City → Far Wake companion quest route after completed Ember Ledger.
// Isolated GoF server fixture uses actual handler + story state, never public APIs.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createSpaceGof} from '../server/space-gof.mjs';
import {defaultState,SYSTEMS,STATIONS} from '../client/space/gof-core.mjs';
import {newSaga,HOLLOW} from '../client/space/saga-core.mjs';

const origin=new URL(process.argv[2]||'http://127.0.0.1:8608').origin;
const mobile=process.env.STORY_VIEW==='phone';
const rollback=process.env.STORY_ROLLBACK==='1';
const side=process.env.LOYALTY_CASE==='offer'?'l_offer':'l_go';
const shots=process.env.STORY_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const guest='storyGuideNativePilot';
const dir=mkdtempSync(join(tmpdir(),'far-wake-story-')),file=join(dir,'pilot.json');
let clock=Date.UTC(2026,11,8,16);
const key=createSpaceGof({now:()=>clock}).playerKey({guest});
// This fixture begins after the prior station conversation. All progression below
// uses the real existing server handler (no fake network receipts or UI injection).
writeFileSync(file,JSON.stringify({players:{[key]:{s:{...defaultState(),credits:1200,saga:{...newSaga(),obj:'done',side,comp:{...newSaga().comp,recruited:true,approval:25,left:false},flags:{rescued:true},align:36}},at:clock}}}));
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
      if(body)results.push({op:body.op,status:result.status,ok:result.json.ok,obj:result.json.view?.saga?.obj,system:result.json.view?.system,cargo:result.json.view?.cargo});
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
  await page.waitForFunction(()=>window.__citySpace.gof?.stats().view?.saga?.obj==='done',null,{timeout:60000});
  await press('#bcMoveGamesOpen');await press('[data-game=space-rpg]');
  await page.waitForFunction(()=>window.__citySpace.roam.toSpace(),null,{timeout:60000});
  await page.waitForFunction(()=>window.__citySpace.state().stage==='space',null,{timeout:60000});
  async function openQuest(){
    await page.locator('#bcPadBtn').waitFor({state:'visible',timeout:60000});
    if(mobile)await press('#bcPadBtn');else await page.keyboard.press('m');
    await page.locator('#bcPad:not([hidden])').waitFor();
    if((await page.locator('[data-tab=quests]').getAttribute('aria-selected'))!=='true')await press('#bcPad [data-tab=quests]');
    await page.locator('#bcPad .q').first().waitFor();
  }
  async function verifyPlot(label,id){
    await openQuest();
    const btn=page.locator('#bcPad .story-leg');
    assert.equal(await btn.count(),1);assert.match(await btn.textContent(),new RegExp(label,'i'));
    assert.match(await btn.locator('..').textContent(), /Companion · Dax/);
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
    const post=await view();assert.deepEqual({s:post.system,o:post.saga.obj,side:post.saga.side,c:post.cargo,cr:post.credits},{s:pre.system,o:pre.saga.obj,side:pre.saga.side,c:pre.cargo,cr:pre.credits});
    assert.equal(ops.length,seq,'plot alone is read-only');
    const input=await page.evaluate(()=>window.__storyHold);
    assert.equal(input.down?.trusted,true);assert.equal(input.click?.trusted,true);
    if(id==='burn-station'){ console.log('Native plot to existing station', JSON.stringify({label,id,bounds,input,side:post.saga.side})); return; }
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
  const initial=await view(); assert.equal(initial.saga.obj,'done');assert.equal(initial.saga.side,side);
  assert.ok(initial.saga.comp.recruited);
  assert.match(await page.locator('#bcPad .q').allTextContents().then(xs=>xs.join(' ')),/Companion · Dax/);
  if(shots)await page.screenshot({path:join(shots,'loyalty-quest.png')});
  if(rollback){
    assert.equal(await page.locator('#bcPad .story-leg').count(),0);
    await press('#bcPad .x'); assert.equal(ops.length,0);
  }else{
    await press('#bcPad .x');
    if(side==='l_offer'){
      await verifyPlot('Burn Station','burn-station');assert.equal(ops.length,0);
    }else{
      await verifyPlot('Crimson Veil gate','gof:gate:crimson');
      const p=SYSTEMS.burn.gates.crimson;
      const prior=await page.evaluate(p=>{
        if(!window.__citySpace.roam.at(p.x,p.y,p.z+680,0,0,0))throw Error('orbit checkpoint');
        return window.__citySpace.roam.state();
      },p);
      assert.notEqual(prior.prompt?.action,'gof-jump');
      const prompt=page.locator('#bcSpPrompt[data-action=gof-jump]');
      await prompt.waitFor({state:'visible',timeout:90000});
      const after=await page.evaluate(()=>window.__citySpace.roam.state());
      assert.ok(after.local.z<prior.local.z-100);
      assert.match(await prompt.textContent(),/Crimson/);
      await press('#bcSpPrompt'); await waitView('done','crimson');
      await verifyPlot("Lio's recorder",'gof:saga');
      const point=await page.evaluate(()=>window.__citySpace.gof.navPoint('gof:saga'));
      assert.deepEqual(point,HOLLOW);assert.deepEqual(ops.map(x=>x.op),['jump']);
      assert.ok(results.every(x=>x.ok&&x.status===200));
    }
    const final=await view();assert.equal(final.saga.obj,'done');assert.equal(final.saga.side,side);assert.equal(final.credits,initial.credits);
  }
  await press('#bcSpRet');
  await page.waitForFunction(()=>window.__citySpace.gof.stats().resident===null&&window.__citySpace.state().stage==='parked',null,{timeout:120000});
  assert.equal(await page.locator('#bcSpaceHud').isVisible(),false);
  assert.equal(await page.locator('#bcPad').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS native companion route and cleanup',JSON.stringify({mobile,rollback,ops:results,errors}));
}finally{await browser.close();gof.flush();rmSync(dir,{recursive:true,force:true});}

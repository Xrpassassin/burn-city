import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Real wanted events and native player controls; no injected receipts or modified combat rules.
const base=process.argv[2]||'http://127.0.0.1:8677';
const baseline=process.env.ENDCARD_BASELINE==='1';
const profile=process.env.ENDCARD_VIEW;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true]].filter(([w,h])=>!profile||profile===w+'x'+h)){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:.65,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
  const page=await ctx.newPage(),events=[],errors=[];let self=null, cityWS=null;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',ws=>{
    if(!ws.url().includes('mode=city'))return;
    cityWS=ws;
    ws.on('framereceived',({payload})=>{
     try{const m=JSON.parse(payload);if(m.t==='w')self=m.id;
       if(m.t==='wanted'&&m.id===self)events.push({...m,seenAt:Date.now()});}catch{}
    });
  });
  const press=loc=>touch?loc.tap():loc.click();
  try{
   await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'3,56,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
   assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
   await press(page.getByRole('button',{name:'Speak to Marshal Vale'}));
   await press(page.getByRole('button',{name:'Defy the marshal · opt into PvP'}));
   await page.waitForFunction(()=>window.__cityWanted.active);
   console.log(width+'x'+height+' active, awaiting genuine server caught event');
   const card=page.locator('.bc-if-end');
   await card.waitFor({state:'visible',timeout:160000});
   assert.ok(events.some(m=>m.why==='caught'&&m.active===false&&m.down==='busted'),'real patrol caught the player: '+JSON.stringify(events.slice(-3)));
   assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
   assert.equal(await card.locator('h2').textContent(),'Busted');
   assert.ok(await card.getByRole('button',{name:/Go again/}).isDisabled());
   assert.ok(await card.getByRole('button',{name:'Stay passive'}).isEnabled());
   // Use existing ordinary city interaction rather than the endcard's own rejoin.
   const trigger=page.getByRole('button',{name:'Speak to Marshal Vale'});
   await press(trigger);
   const defy=page.getByRole('button',{name:'Defy the marshal · opt into PvP'});
   // Capture the actual native confirmation before its click handler can hide the old card.
   await page.evaluate(()=>{window.__endcardReentryBefore=null;document.addEventListener('click',e=>{
     const button=e.target?.closest('button');
     if(button?.textContent.includes('Defy the marshal')){
       const card=document.querySelector('.bc-if-end');
       window.__endcardReentryBefore={trusted:e.isTrusted,visible:!card.hidden&&card.getBoundingClientRect().width>0,active:window.__cityWanted.active};
     }
   },{capture:true});});
   await card.getByRole('button',{name:'Go again',exact:true}).waitFor({timeout:8000});
   await press(defy);
   await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:4000});
   const caught=events.find(m=>m.why==='caught'&&!m.active),accepted=events.filter(m=>m.active&&m.why==='challenge').at(-1);
   assert.ok(events.filter(m=>m.active&&m.why==='challenge').length>=2,'two genuine marshal starts');
   const before=await page.evaluate(()=>window.__endcardReentryBefore);
   console.log('accepted reentry timing',JSON.stringify({before,elapsedMs:accepted.seenAt-caught.seenAt}));
   assert.deepEqual(before,{trusted:true,visible:true,active:false});
   assert.ok(accepted.seenAt-caught.seenAt<9000,'actual accepted reentry before existing card timeout');
   const state=await page.evaluate(()=>({open:window.__cityWanted.hudFx.open,active:window.__cityWanted.active,visible:!document.querySelector('.bc-if-end').hidden,draws:window.__city.R.info.render.calls}));
   assert.ok(state.active&&state.draws>0);
   assert.equal(state.open,baseline,'only outdated UI keeps end card open while actually wanted');
   assert.equal(state.visible,baseline);
   if(!baseline){
    await press(page.getByRole('button',{name:'Stand down',exact:true}));
    await page.waitForFunction(()=>!window.__cityWanted.active);
    assert.ok(await card.isHidden(),'normal stand-down never displays a caught card');
    assert.ok(events.some(m=>m.why==='leave'&&!m.active),'actual server stand-down receipt');
   }
   assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+(baseline?'REPRODUCED stale card':'PASS accepted rejoin hides stale card; stand-down remains passive')+' '+JSON.stringify({state,lastEvents:events.slice(-4)}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}

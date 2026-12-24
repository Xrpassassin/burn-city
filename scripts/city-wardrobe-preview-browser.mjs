// Actual city Settings → Wardrobe path. Purchases are never performed.
// Guest cases exercise persisted free selection; the signed-in case uses a
// local mocked wardrobe receipt for already owned cosmetics only.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const origin=process.argv[2]||'http://127.0.0.1:8382', shots=process.env.WARDROBE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const views=process.env.WARDROBE_VIEW?[JSON.parse(process.env.WARDROBE_VIEW)]:[[960,640,false],[390,844,true],[568,320,true]];
try{
 for(const [width,height,touch] of views){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
  const writes=[],errors=[];let accountFixture=null;
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname.startsWith('/api/wardrobe')){
    const method=r.request().method();
    if(method!=='GET')writes.push({path:u.pathname,body:r.request().postDataJSON()});
    if(accountFixture){
     if(u.pathname.endsWith('/equip')&&method==='POST'){
      assert.ok(accountFixture.owned.includes(r.request().postDataJSON().model),'fixture only equips owned cosmetics');
      accountFixture.selected=r.request().postDataJSON().model;
     }else assert.equal(method,'GET','no checkout or unrelated account write');
     return r.fulfill({json:accountFixture});
    }
    assert.equal(method,'GET','guest preview must never use wallet');
   }
   return r.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-7.5,55.2,0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__city?.avatar?.userData?.defaultAvatar?.ready&&window.__bcMenu&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
  const press=l=>touch?l.tap():l.click(), dialog=page.getByRole('dialog',{name:'Wardrobe'});
  const open=async()=>{
   await press(page.getByRole('button',{name:'Settings',exact:true}));
   await press(page.getByRole('tab',{name:'Account',exact:true}));
   await press(page.getByRole('button',{name:'Wardrobe',exact:true}));
   await dialog.waitFor();
  };
  const model=()=>page.evaluate(()=>window.__city.avatar.userData.avatarSkin.model);
  const pos=()=>page.evaluate(()=>window.__city.P.pos.toArray());
  const preview=async id=>{
   const c=dialog.locator('canvas');
   await page.waitForFunction(id=>document.querySelector('#bcWardrobe canvas')?.dataset.previewModel===id&&!document.querySelector('#bcWardrobe canvas').hidden,id,{timeout:40000});
   return c.evaluate(c=>{
    const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let hash=2166136261,colors=new Set(),opaque=0;
    for(let i=0;i<pixels.length;i+=4){hash=Math.imul(hash^pixels[i],16777619);hash=Math.imul(hash^pixels[i+1],16777619);hash=Math.imul(hash^pixels[i+2],16777619);if(pixels[i+3]>0)opaque++;if(i%24===0)colors.add(pixels[i]+','+pixels[i+1]+','+pixels[i+2]);}
    return {hash,colors:colors.size,opaque,w:c.width,h:c.height,angle:c.dataset.angle,view:c.dataset.view};
   }).then(r=>{assert.ok(r.colors>40&&r.opaque>r.w*r.h*.95,'real rendered character and background');assert.ok(Math.max(r.w,r.h)<=385,'bounded shared-renderer snapshot');return r;});
  };
  const close=async()=>{await press(dialog.getByRole('button',{name:'Close',exact:true}));await dialog.waitFor({state:'hidden'});await page.waitForFunction(()=>!document.getElementById('bcWardrobe'));};
  const layout=async()=>dialog.evaluate(d=>{
   const boxes=Object.fromEntries(['header','.wardrobe-stage','.wardrobe-turn','.wardrobe-controls'].map(sel=>{const r=d.querySelector(sel).getBoundingClientRect();return [sel,[r.left,r.top,r.right,r.bottom]]}));
   return {boxes,overflow:d.scrollWidth>d.clientWidth+1,stageVisible:d.querySelector('canvas').getBoundingClientRect().height>55,controlsWidth:d.querySelector('.wardrobe-controls').clientWidth};
  });
  const before=await pos();assert.equal(await model(),'human');
  await open();const a=await preview('human');
  const initial=await layout();assert.equal(initial.overflow,false);assert.equal(initial.stageVisible,true);assert.ok(initial.controlsWidth>100);
  const [l1,t1,r1,b1]=initial.boxes['.wardrobe-stage'],[l2,t2,r2,b2]=initial.boxes['.wardrobe-controls'];
  assert.ok(r1<=l2+1||r2<=l1+1||b1<=t2+1||b2<=t1+1,'stage and controls do not overlap');
  assert.ok(l1>=0&&t1>=0&&r1<=width+1&&b1<=height+1);
  if(shots)await page.screenshot({path:shots+'/wardrobe-'+width+'-basic.png'});
  await dialog.getByLabel('Skin tone').selectOption('2');const deep=await preview('human-m-2');
  assert.notEqual(deep.hash,a.hash,'skin selection changes rendered pixels');
  await dialog.getByLabel('Body style').selectOption('f');const female=await preview('human-f-2');
  assert.notEqual(female.hash,deep.hash,'body selection changes rendered pixels');
  assert.equal(await model(),'human','preview never equips');assert.equal(await page.evaluate(()=>localStorage.getItem('bc-guest-human-look')),null);
  await press(dialog.getByRole('button',{name:'Face view',exact:true}));
  await page.waitForFunction(()=>document.querySelector('#bcWardrobe canvas').dataset.view==='face');
  const face=await preview('human-f-2');assert.notEqual(face.hash,female.hash,'actual face framing renders without changing the player');
  if(shots)await page.screenshot({path:shots+'/wardrobe-'+width+'-face.png'});
  await press(dialog.getByRole('button',{name:'Rotate character right'}));
  await page.waitForFunction(()=>Number(document.querySelector('#bcWardrobe canvas').dataset.angle)>.4);
  const faceTurned=await preview('human-f-2');assert.notEqual(faceTurned.hash,face.hash,'face rotation re-renders actual model');
  await press(dialog.getByRole('button',{name:'Full body',exact:true}));
  await page.waitForFunction(()=>document.querySelector('#bcWardrobe canvas').dataset.view==='full');
  const turned=await preview('human-f-2');assert.notEqual(turned.hash,female.hash,'rotation preserved when returning to full body');
  assert.notEqual(turned.hash,faceTurned.hash,'full-body framing restored');
  if(shots)await page.screenshot({path:shots+'/wardrobe-'+width+'-female.png'});
  await press(dialog.getByRole('button',{name:'Preview Ashenborn'}));
  const premium=await preview('ashenborn');assert.notEqual(premium.hash,turned.hash,'premium model is different');
  assert.equal(await dialog.getByRole('button',{name:'Unlock · 2 XRP Ashenborn'}).isDisabled(),true,'guest cannot unlock');
  assert.equal(await dialog.getByRole('button',{name:'Preview Hover Mage'}).count(),0,'owner-only look not exposed');
  assert.equal(await model(),'human','premium preview never equips');
  if(shots)await page.screenshot({path:shots+'/wardrobe-'+width+'-premium.png'});
  await close();assert.equal(await model(),'human','closing discards preview');
  assert.ok(Math.hypot((await pos())[0]-before[0],(await pos())[2]-before[2])<.3,'wardrobe does not relocate player');
  await open();await preview('human');
  await dialog.getByLabel('Body style').selectOption('f');
  await dialog.getByLabel('Skin tone').selectOption('1');
  await preview('human-f-1');
  await press(dialog.getByRole('button',{name:'Equip free look'}));
  await page.waitForFunction(()=>window.__city.avatar.userData.avatarSkin.model==='human-f-1'&&window.__city.avatar.userData.defaultAvatar.ready,null,{timeout:40000});
  assert.equal(await page.evaluate(()=>localStorage.getItem('bc-guest-human-look')),'human-f-1');
  assert.equal(await dialog.getByRole('button',{name:'Equipped',exact:true}).isDisabled(),true);
  await close();
  // Native movement after closing is not consumed by the modal.
  const p=await pos();
  const moved=()=>page.waitForFunction(p=>Math.hypot(__city.P.pos.x-p[0],__city.P.pos.z-p[2])>.55,p,{timeout:30000});
  if(touch){const j=await page.locator('#joy').boundingBox();const x=j.x+j.width/2,y=j.y+j.height/2,c=await ctx.newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-36,y}]});await moved();}finally{await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach();}}
  else{await page.keyboard.down('KeyA');try{await moved();}finally{await page.keyboard.up('KeyA');}}
  assert.deepEqual(writes,[],'guest selection consumed no paid or wallet calls');
  if(!touch){
   // Account simulation: same real city page, only wardrobe endpoint mocked.
   accountFixture={signedIn:true,owned:['human','ashenborn','ironhide'],selected:'human',payments:false,emotes:[]};
   await page.evaluate(()=>{localStorage.setItem('bcToken','fixture-no-real-token');localStorage.setItem('bcAcct','fixture-account');});
   await open();await preview('human');
   await press(dialog.getByRole('button',{name:'Preview Ironhide'}));await preview('ironhide');
   assert.equal(accountFixture.selected,'human');assert.deepEqual(writes,[]);
   await press(dialog.getByRole('button',{name:'Equip Ironhide'}));await page.waitForFunction(()=>__city.avatar.userData.avatarSkin.model==='ironhide'&&__city.avatar.userData.defaultAvatar.ready,null,{timeout:40000});
   assert.deepEqual(writes,[{path:'/api/wardrobe/equip',body:{model:'ironhide'}}]);
   await close();assert.equal(await model(),'ironhide');
   await page.evaluate(()=>{localStorage.removeItem('bcToken');localStorage.removeItem('bcAcct');localStorage.removeItem('bc-equipped-character');});
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({viewport:[width,height],initial:a,deep,female,face,faceTurned,turned,premium,layout:initial,guestEquipped:'human-f-1',writes,moved:true}));
  await ctx.close();
 }
}finally{await browser.close();}

import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const HARNESS=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/style.css">
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
const x=Number(new URLSearchParams(location.search).get('x'));
const C=new THREE.PerspectiveCamera(48,1,.1,1000);
C.position.set(4,9,84); C.lookAt(4,9,54); C.updateMatrixWorld();
window.__city={S:new THREE.Scene(),C,P:{pos:new THREE.Vector3(x,0,54)},getMode:()=> 'explore',isTour:()=>false,TIER:'low',MOBILE:matchMedia('(pointer:coarse)').matches};
window.__ready=true;
await import('/js/city.js');
window.__streetHarnessKeys=new Set();
addEventListener('keydown',e=>window.__streetHarnessKeys.add(e.code));
addEventListener('keyup',e=>window.__streetHarnessKeys.delete(e.code));
function drive(){requestAnimationFrame(drive); const K=window.__streetHarnessKeys;window.__cityWanted.drive(1/60,(K.has('KeyD')?1:0)-(K.has('KeyA')?1:0),(K.has('KeyS')?1:0)-(K.has('KeyW')?1:0));}
drive();
</script>`;
const FULL=mobile=>process.env.WANTED_FULL_CITY===(mobile?'phone':'desktop')||process.env.WANTED_FULL_CITY==='1';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function session(mobile,x) {
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:mobile?{width:390,height:660}:{width:820,height:490},isMobile:mobile,hasTouch:mobile});
  await ctx.routeWebSocket(url => url.origin !== origin.replace(/^http/, 'ws'), socket => socket.close());
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/__wanted-test.html')return r.fulfill({contentType:'text/html',body:HARNESS});
    return r.continue();
  });
  const page=await ctx.newPage();
  page.setDefaultTimeout(18000);
  const received=[];
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try {const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='w')received.push(m);}catch{}}));
  page.on('pageerror',e=>console.warn('Page warning:',e.message));
  const q=new URLSearchParams({citysrv:origin,mode:'explore',pos:x+',54,0',x:String(x),q:'low',noguide:'1'});
  await page.goto(origin+(FULL(mobile)?'/?':'/__wanted-test.html?')+q,{waitUntil:'domcontentloaded'});
  return {ctx,page,received};
}
async function lateJoin(activeId,level) {
  const s=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
  try {
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Late spectator did not receive shared Wanted roster')),7000);
      s.on('error',e=>{clearTimeout(timeout);reject(e);});
      s.on('message',b=>{
        const m=JSON.parse(b);
        if(m.t==='w') {
          assert.equal(m.room,'xrpl');
          s.send(JSON.stringify({t:'p',x:6,y:0,z:54,r:0,md:'w'}));
          s.send(JSON.stringify({t:'wanted',op:'strike',target:activeId}));
          s.send(JSON.stringify({t:'wanted',op:'fire',target:activeId}));
        }
        if(m.t==='s'&&m.wanted?.some(row=>row[0]===activeId&&row[4]===level)){clearTimeout(timeout);resolve();}
      });
    });
  }finally{s.close();}
}
async function challenge({page,mobile}) {
  const act=async (name)=> {
    const b=page.getByRole('button',{name,exact:true});
    await b.waitFor({state:'visible',timeout:50000});
    if(mobile)await b.tap();else await b.click();
  };
  await act('Speak to Marshal Vale');
  await act('Defy the marshal · opt into PvP');
  await page.getByRole('progressbar',{name:'Shield'}).waitFor({state:'visible'});
}
try {
  const a=await session(true,4); a.mobile=true;
  await a.page.getByRole('button',{name:'Speak to Marshal Vale'}).waitFor({timeout:90000});
  console.log('Phone entered checkpoint');
  const b=await session(false,5);
  await b.page.getByRole('button',{name:'Speak to Marshal Vale'}).waitFor({timeout:90000});
  assert.ok(a.received.find(m=>m.t==='w')?.wantedPreview);
  if(FULL(true)||FULL(false)){
    const full=FULL(true)?a.page:b.page;
    const integrity=await full.evaluate(async()=>{
      const {COURT,inContestStreet}=await import('/js/city-wanted-rules.mjs');
      const w=window.__city, defects=[];
      for(let x=COURT.x-COURT.hx;x<COURT.x+COURT.hx;x+=.5){
        for(let z=COURT.z-COURT.hz;z<COURT.z+COURT.hz;z+=.5){
          if(!inContestStreet({x,y:COURT.y,z}))continue;
          if(w.groundAt(x,z,2)!==COURT.y||w.colliders.some(q=>q.h>0&&Math.hypot(q.x-x,q.z-z)<q.r+.36))defects.push([x,z]);
        }
      }
      return defects;
    });
    assert.deepEqual(integrity,[],'the verified footprint does not overlap the city terrain/solid buildings');
  }
  console.log('Desktop entered same checkpoint');
  await challenge(a);
  const verifyPhoneDock=async(width,height,maxWidth)=>{
    await a.page.setViewportSize({width,height});
    const hud=a.page.locator('.bc-wanted-panel');
    const bounds=await hud.boundingBox();
    assert.ok(bounds.width<=maxWidth && bounds.height<=108,JSON.stringify(bounds));
    assert.ok(bounds.y+bounds.height<height/2,'HUD stays out of the central view');
    const attack=await a.page.getByRole('button',{name:'Attack',exact:true}).boundingBox();
    assert.ok(attack.x>width/2&&attack.y>height/2&&attack.x+attack.width<=width&&attack.y+attack.height<=height,'Attack sits in thumb reach');
    for(const name of ['Gear','Attack','Stand down']){
      const hit=await a.page.getByRole('button',{name,exact:true}).boundingBox();
      assert.ok(hit&&hit.width>=44&&hit.height>=44,name+' remains finger-sized');
    }
  };
  await verifyPhoneDock(320,568,216);
  await verifyPhoneDock(568,320,216);
  await a.page.setViewportSize({width:390,height:660});
  console.log('Phone challenged the marshal; compact HUD clears center in portrait and landscape');
  const activeId=a.received.find(m=>m.t==='w').id;
  await lateJoin(activeId,1);
  await a.page.locator('.bc-wanted-heat[data-heat="1"]').waitFor();
  await a.page.waitForFunction(()=>window.__cityWanted.active&&window.__city.P.pos.x===4&&window.__city.P.pos.z===54&&window.__city.P.pos.y===0);
  await b.page.waitForFunction(()=>!window.__city.S.getObjectByName('infamous-contest-deck')&&window.__city.P.pos.y===0);
  assert.equal(await a.page.locator('.bc-infamous-lit').count(),3);
  assert.equal(a.received.some(m=>m.t==='wanted'&&m.why==='strike'),false);
  await b.page.waitForFunction(()=>[...window.__peers.values()].some(p=>p.tag.querySelector('.bc-wanted-badge')));
  assert.equal(await b.page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  assert.equal(await a.page.locator('.bc-wanted-strike').getAttribute('data-ready'),'false');
  await b.page.waitForFunction(()=>window.__city.S.getObjectByName('wanted-patrol-drones')?.count>0);
  assert.equal(await b.page.getByRole('button',{name:'Gear',exact:true}).isVisible(),false);
  console.log('Passive desktop sees patrol and cannot be challenged');
  await challenge(b);
  console.log('Desktop challenged the marshal');
  const touchGear=a.page.getByRole('button',{name:'Gear',exact:true});
  const dialog=a.page.getByRole('dialog',{name:'Wanted gear'});
  const touch=await a.page.context().newCDPSession(a.page);
  const start=async()=>{
    const box=await touchGear.boundingBox();
    const pt={x:box.x+box.width/2,y:box.y+box.height/2,id:7};
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
    await dialog.waitFor({state:'visible'});
    return pt;
  };
  const slide=(pt,dy)=>touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y+dy}]});
  const release=()=>touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touchGear.tap();
  await dialog.getByRole('button',{name:'Empty hands'}).tap();
  const nearby=a.page.getByRole('button',{name:'Attack'});
  const waitStrike=disabled=>a.page.waitForFunction(d=>[...document.querySelectorAll('.bc-wanted-panel button')].find(b=>b.textContent==='Attack')?.dataset.ready===(d?'false':'true'),disabled);
  await waitStrike(true);
  let pt=await start();
  await slide(pt,-56);
  await dialog.locator('button[data-drag-target]').filter({hasText:'Practice baton'}).waitFor({state:'visible'});
  await slide(pt,0);
  await release();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await a.page.locator('.bc-wanted-strike').getAttribute('data-ready'),'false','return to center cancels');
  pt=await start();
  await slide(pt,-56);
  await dialog.locator('button[data-drag-target]').filter({hasText:'Practice baton'}).waitFor({state:'visible'});
  await release();
  await dialog.waitFor({state:'hidden'});
  await waitStrike(false);
  assert.equal(await nearby.getAttribute('data-ready'),'true','drag up selects baton');
  pt=await start();
  await slide(pt,56);
  await dialog.locator('button[data-drag-target]').filter({hasText:'Empty hands'}).waitFor({state:'visible'});
  await release();
  await dialog.waitFor({state:'hidden'});
  await waitStrike(true);
  assert.equal(await nearby.getAttribute('data-ready'),'false','drag down selects empty hands');
  await touchGear.tap();
  await dialog.getByRole('button',{name:'Practice baton'}).tap();
  console.log('Native touch drag selects by direction; center cancels; tap fallback works');
  await b.page.keyboard.down('g');
  await b.page.getByRole('dialog',{name:'Wanted gear'}).waitFor({state:'visible'});
  await b.page.keyboard.up('g');
  await b.page.keyboard.press('Escape');
  const rival=a.page.getByRole('button',{name:'Attack'});
  await rival.waitFor({state:'visible'});
  await a.page.waitForFunction(()=>[...document.querySelectorAll('.bc-wanted-panel button')].find(b=>b.textContent==='Attack')?.dataset.ready==='true');
  await a.page.waitForTimeout(1500);
  await rival.tap();
  await b.page.waitForFunction(()=>document.querySelector('.bc-wanted-status').textContent==='A rival hit you');
  await a.page.locator('.bc-wanted-heat[data-heat="2"]').waitFor();
  assert.equal(await a.page.locator('.bc-wanted-heat .bc-flame-lit').count(),2);
  assert.equal(await a.page.locator('.bc-infamous-lit').count(),5);
  await b.page.locator('.bc-wanted-badge[data-heat="2"]').waitFor();
  assert.equal(await b.page.locator('.bc-wanted-badge .bc-flame-lit').count(),2);
  await lateJoin(activeId,2);
  const old=await b.page.evaluate(()=>[window.__city.P.pos.x,window.__city.P.pos.z]);
  await b.page.keyboard.down('w');
  await a.page.waitForFunction(({old,id})=>{const peer=window.__peers.get(id);return peer&&Math.hypot(peer.tx-old[0],peer.tz-old[1])>1.6;},{old,id:b.received.find(m=>m.t==='w').id});
  await b.page.keyboard.up('w');
  await b.page.getByRole('button',{name:'Stand down'}).click();
  await b.page.waitForFunction(({old})=>!window.__cityWanted.active&&window.__city.P.pos.y===0&&Math.hypot(window.__city.P.pos.x-old[0],window.__city.P.pos.z-old[1])>1,{old});
  await a.page.waitForFunction(()=>document.querySelector('.bc-wanted-strike')?.dataset.ready==='false');
  assert.ok(b.received.some(m=>m.t==='wanted'&&m.id===b.received.find(v=>v.t==='w').id&&m.why==='leave'), 'server acknowledged Stand down');
  await b.page.getByRole("progressbar",{name:"Shield"}).waitFor({state:"hidden"});
  assert.equal(await b.page.getByRole('button',{name:'Gear',exact:true}).isVisible(),false);
  if(FULL(true)){
    assert.equal(await a.page.locator('#tUse').isVisible(),false,'Attack replaces USE only during the contest');
    assert.equal(await a.page.getByRole('button',{name:'Attack',exact:true}).isVisible(),true);
    const old=await a.page.evaluate(()=>[window.__city.P.pos.x,window.__city.P.pos.z]);
    const joy=await a.page.locator('#joy').boundingBox();
    const point={x:Math.round(joy.x+joy.width/2),y:Math.round(joy.y+joy.height/2),id:17};
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    try {
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,y:point.y-35}]});
      await b.page.waitForFunction(({old,id})=>{const peer=window.__peers.get(id);return peer&&Math.hypot(peer.tx-old[0],peer.tz-old[1])>1.2;},{old,id:activeId});
    } finally {await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    await a.page.getByRole('button',{name:'Stand down'}).tap();
    await a.page.waitForFunction(()=>window.__city.P.pos.y<4&&!window.__cityWanted.active);
    assert.equal(await a.page.getByRole('button',{name:'Attack',exact:true}).isVisible(),false);
    assert.equal(await a.page.locator('#tUse').isVisible(),true,'ordinary USE returns on stand down');
    console.log('Full-render phone joystick moves a server-owned contender visible to the desktop spectator; touch stand down keeps the street position.');
  }
  console.log('Phone tap joins the same live city room; desktop sees Wanted badge/patrol while passive; both opt in before damage; stand down restores immunity.');
}finally{await browser.close();}

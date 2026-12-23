import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin=process.argv[2]||'http://127.0.0.1:8382';
const markup=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="preload" href="/fonts/barlow/Barlow-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/burn-ui-tokens.css">
<style>body{font:600 14px Barlow,system-ui,sans-serif}</style>
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<button id="talk">Talk to Maya</button>
<script type="module">
import * as THREE from 'three';
import '/js/traffic.mjs';
import { openNpcChat, startNpcChat } from '/js/npc-chat.mjs';
const C=new THREE.PerspectiveCamera();
C.position.set(11,4,60);
window.__city={S:new THREE.Scene(),C,P:{pos:new THREE.Vector3(11,0,58.2)},getMode:()=> 'explore',isTour:()=>false,TIER:'low'};
window.__ready=true;
await import('/js/city.js');
startNpcChat();
document.querySelector('#talk').onclick=()=>openNpcChat({id:'maya',name:'Maya',agent:{x:11,y:0,z:58.2}});
function drive(){requestAnimationFrame(drive);window.__cityWanted.drive(1/60,0,0);}
drive();
</script>`;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:390,height:660},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  await page.routeWebSocket(url => url.origin !== origin.replace(/^http/, 'ws'), socket => socket.close());
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/__trigger-test.html')return r.fulfill({contentType:'text/html',body:markup});
    if(u.pathname==='/api/npcs/chat')return r.fulfill({json:{reply:'That was rude.',tone:'hostile'}});
    return r.continue();
  });
  const messages=[];
  page.on("pageerror",e=>console.warn("Page error:",e.message));
  page.on("console",m=>{if(m.type()==="error")console.warn(m.text())});
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try{messages.push(JSON.parse(payload));}catch{}}));
  await page.goto(origin+'/__trigger-test.html?citysrv='+encodeURIComponent(origin));
  await page.getByRole('button',{name:'Check the parked sedan'}).tap();
  assert.equal(await page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  await page.getByRole('button',{name:'Take the sedan · opt into PvP'}).tap();
  await page.getByRole('progressbar',{name:'Shield'}).waitFor({state:'visible'});
  assert.deepEqual(messages.find(m=>m.t==='wanted'&&m.why==='theft'&&m.active)?.pos,{x:11,y:0,z:58.2});
  await page.getByRole('button',{name:'Stand down'}).tap();
  await page.waitForFunction(()=>window.__city.P.pos.y===0&&!window.__cityWanted.active);
  await page.getByRole('button',{name:'Talk to Maya'}).tap();
  await page.getByRole('textbox',{name:'Message'}).fill('Normal text never changes my PvP state.');
  await page.getByRole('button',{name:'Send',exact:true}).tap();
  await page.getByText('That was rude.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  const sheet=page.getByRole('dialog',{name:'Chat with a citizen'});
  const hint=sheet.getByText('Chat stays passive. Only confirming INFAMOUS opts into PvP.',{exact:true});
  const glyphs=async locator=>{
    await locator.waitFor({state:'visible'});
    await page.evaluate(()=>document.fonts.ready);
    const g=await locator.evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return [b.width,b.height]});
    assert.ok(g[0]>4&&g[1]>4,'actual text glyphs must render: '+JSON.stringify(g));
  };
  await glyphs(hint);
  await glyphs(sheet.locator('.npcc-who b'));
  await page.getByRole('button',{name:'Provoke this citizen'}).tap();
  const warning=sheet.getByText('Maya: “Back off, or I’m calling the patrol.”',{exact:true});
  await glyphs(warning);
  assert.equal(await page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  const backoff=sheet.getByRole('button',{name:'Back off · stay passive',exact:true});
  const decision=sheet.getByRole('button',{name:'Push your luck · opt into PvP',exact:true});
  await glyphs(backoff);await glyphs(decision);
  for(const action of [backoff,decision]){
    const box=await action.boundingBox();assert.ok(box.width>=44&&box.height>=44&&box.x>=0&&box.y>=0&&box.x+box.width<=390&&box.y+box.height<=660);
    assert.ok(await action.evaluate(e=>{const b=e.getBoundingClientRect();return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}));
  }
  await backoff.tap();await sheet.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  await page.getByRole('button',{name:'Talk to Maya'}).tap();
  assert.equal(await decision.isVisible(),false);
  await page.waitForTimeout(550); // existing per-player request cooldown
  await page.getByRole('button',{name:'Provoke this citizen'}).tap();
  await warning.waitFor();
  await page.getByRole('button',{name:'Close chat'}).tap();
  await page.getByRole('button',{name:'Talk to Maya'}).tap();
  assert.equal(await page.getByRole('button',{name:'Push your luck · opt into PvP'}).isVisible(),false);
  await page.waitForTimeout(550); // existing per-player request cooldown
  await page.getByRole('button',{name:'Provoke this citizen'}).tap();
  await page.getByRole('button',{name:'Push your luck · opt into PvP'}).waitFor();
  await page.getByRole('button',{name:'Push your luck · opt into PvP'}).tap();
  await page.getByRole('progressbar',{name:'Shield'}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('dialog',{name:'Chat with a citizen'}).isVisible(),false);
  assert.deepEqual(messages.find(m=>m.t==='wanted'&&m.why==='provocation'&&m.active)?.pos,{x:11,y:0,z:58.2});
  await page.getByRole('button',{name:'Stand down'}).tap();
  await page.waitForFunction(()=>window.__city.P.pos.y===0&&!window.__cityWanted.active);
  console.log('Phone: parked sedan confirmation, NPC chat stays passive, warned player can back off or enter and stand down.');
}finally{await browser.close();}

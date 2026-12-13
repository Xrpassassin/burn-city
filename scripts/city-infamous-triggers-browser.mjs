import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin=process.argv[2]||'http://127.0.0.1:8382';
const markup=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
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
  await page.getByRole('button',{name:'Provoke this citizen'}).tap();
  await page.getByText('Maya: “Back off, or I’m calling the patrol.”',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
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

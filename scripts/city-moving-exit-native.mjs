import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import WebSocket from 'ws';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {CITY_CURB_FLEET,nearCityVehicle} from '../client/js/city-curb-fleet.mjs';
const base=process.argv[2],view=process.argv[3],experiment=process.argv[4],out=process.env.EXIT_PROOF_DIR;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);assert.ok(['desktop','landscape'].includes(view));assert.ok(['baseline','candidate'].includes(experiment));
const touch=view==='landscape',viewport=touch?{width:568,height:320}:{width:960,height:640},id=touch?'curb-27':'curb-21',bay=CITY_CURB_FLEET.find(b=>b.id===id);
const report={view,experiment,viewport,id,wire:[],errors:[]};await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
const observer=new WebSocket(base.replace('http:','ws:')+'/?mode=city');let snapshot,observerId;
observer.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='s')snapshot=m;if(m.t==='w')observerId=m.id;});
async function soon(f,desc,ms=30000){const until=Date.now()+ms;while(Date.now()<until){if(f())return;await new Promise(r=>setTimeout(r,100));}assert.fail(desc);}
const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
await context.routeWebSocket(u=>u.origin!==base.replace('http:','ws:'),s=>s.close());
await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
const p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));
p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;for(const [dir,event] of [['out','framesent'],['in','framereceived']])ws.on(event,({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cv'||m.t==='wanted')report.wire.push({dir,...m});}catch{}});});
const sample=()=>p.evaluate(()=>{const c=window.__city,L=window.__traffic.loaners,car=L.activeCar,prompt=document.querySelector('#prompt'),hud=document.querySelector('#city-loaner-status');const r=prompt.getBoundingClientRect(),range=new Range();range.selectNodeContents(prompt);const text=[...range.getClientRects()].filter(b=>b.width>0);const textFits=text.every(b=>b.left>=r.left-.5&&b.right<=r.right+.5&&b.top>=r.top-.5&&b.bottom<=r.bottom+.5)&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;const overlaps=[...document.querySelectorAll('#joy,#tUse,#tJump,#city-loaner-status')].filter(el=>{const b=el.getBoundingClientRect(),cs=getComputedStyle(el);return !el.hidden&&b.width>0&&b.height>0&&cs.display!=='none'&&cs.visibility==='visible'&&r.left<b.right-.5&&r.right>b.left+.5&&r.top<b.bottom-.5&&r.bottom>b.top+.5;}).map(el=>el.id);return {textFits,overlaps,promptRect:[r.x,r.y,r.width,r.height],active:L.active,car:car?.publicId,speed:car?.speed??null,position:c.P.pos.toArray(),label:L.label,prompt:prompt.textContent,visible:getComputedStyle(prompt).display!=='none'&&getComputedStyle(prompt).visibility==='visible',hud:hud.textContent,wanted:window.__cityWanted.active,body:car?.body??null};});
const shot=name=>p.screenshot({path:join(out,name+'.png'),timeout:90000});
const use=async()=>{if(!touch){await p.keyboard.press('KeyE');return;}const r=await p.locator('#tUse').boundingBox();assert.ok(r&&r.width>=44&&r.height>=44);const x=r.x+r.width/2,y=r.y+r.height/2;assert.ok(await p.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#tUse'),{x,y}));await p.touchscreen.tap(x,y);};
let cdp;
try{
 await soon(()=>observerId,'real observer admission');
 const q=new URLSearchParams({q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:'xrpl',traffic:'1',traffictest:'1',citysrv:base});
 await p.goto(base+'/?'+q,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__ready&&window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
 const actor=await p.evaluate(()=>window.__cityCurbCars.self);report.actor=actor;report.observer=observerId;
 // Existing passive curb browser fixture approach to the actual authored bay;
 // no change to cars, speed, road, admission or authority state.
 await p.evaluate(id=>{const c=window.__city,q=window.__traffic.loaners.cars.find(c=>c.publicId===id);c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;},id);
 await p.waitForFunction(()=>window.__city.P.near?.label?.startsWith('Take ')&&document.querySelector('#prompt').textContent.endsWith(window.__city.P.near.label),null,{timeout:90000});
 await soon(()=>snapshot?.p?.some(r=>r[0]===actor&&r[9]==='w'&&nearCityVehicle({x:r[3],y:r[4],z:r[5]},bay)),'observer sees exact walking approach');
 await use();await p.waitForFunction(()=>window.__city.P.near?.label==='Confirm take · enters INFAMOUS'&&document.querySelector('#prompt').textContent.includes('Confirm take'),null,{timeout:30000});
 assert.equal(await p.evaluate(()=>window.__cityWanted.active),false);assert.equal(report.wire.filter(m=>m.dir==='out'&&m.t==='cv').length,0);
 await use();await p.waitForFunction(id=>window.__cityWanted.active&&window.__traffic.loaners.activeCar?.publicId===id&&document.querySelector('#prompt').textContent.includes('Exit '),id,{timeout:30000});
 await soon(()=>snapshot?.cv?.some(r=>r[0]===id&&r[1]===actor),'actual shared lease');report.seated=await sample();assert.equal(report.seated.speed,0);assert.ok(!snapshot.wanted.some(r=>r[0]===observerId));
 await p.evaluate(touch=>{window.__exitInputs=[];addEventListener(touch?'touchstart':'keydown',e=>{if(touch?!e.target.closest?.('#tUse'):e.code!=='KeyE')return;const L=window.__traffic.loaners;window.__exitInputs.push({trusted:e.isTrusted,speed:L.activeCar?.speed,label:L.label,prompt:document.querySelector('#prompt').textContent,active:L.active});},{capture:true});},touch);
 // Actual native driving until the existing exit speed gate is crossed. Keep
 // throttle held while the normal second keyboard/action touch arrives.
 if(touch){cdp=await context.newCDPSession(p);const r=await p.locator('#joy').boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;report.joy={x,y};await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-33,id:1}]});}
 else await p.keyboard.down('KeyW');
 await p.waitForFunction(()=>Math.abs(window.__traffic.loaners.activeCar?.speed??0)>1.65&&document.querySelector('#prompt').textContent.endsWith(window.__traffic.loaners.label),null,{timeout:30000});
 report.moving=await sample();assert.ok(report.moving.speed>1&&report.moving.visible);assert.ok(report.moving.textFits,'actual moving exit text must fit '+JSON.stringify(report.moving));assert.deepEqual(report.moving.overlaps,[],'moving prompt does not cover adjacent controls');const expected=experiment==='baseline'?'Exit ':'Brake to exit ';assert.ok(report.moving.label.startsWith(expected),JSON.stringify(report.moving));
 if(touch){const r=await p.locator('#tUse').boundingBox();const x=r.x+r.width/2,y=r.y+r.height/2;assert.ok(await p.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#tUse'),{x,y}));await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:report.joy.x,y:report.joy.y-33,id:1},{x,y,id:2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else {await p.keyboard.press('KeyE');await p.keyboard.up('KeyW');}
 await p.waitForFunction(()=>window.__exitInputs.length===1&&window.__traffic.loaners.active&&document.querySelector('#city-loaner-status').textContent.includes('Brake before exiting'),null,{timeout:15000});
 report.movingInput=await p.evaluate(()=>window.__exitInputs[0]);assert.ok(report.movingInput.trusted&&Math.abs(report.movingInput.speed)>1);assert.ok(report.movingInput.label.startsWith(expected));report.blocked=await sample();assert.ok(report.blocked.active&&report.blocked.wanted);assert.equal(report.wire.filter(m=>m.dir==='out'&&m.t==='cv'&&m.op==='release').length,0);await shot('moving-rejection');
 await p.waitForFunction(()=>Math.abs(window.__traffic.loaners.activeCar?.speed??99)<=1&&document.querySelector('#prompt').textContent.includes('Exit '),null,{timeout:30000});report.stopped=await sample();assert.ok(report.stopped.label.startsWith('Exit '));assert.ok(report.stopped.textFits,'stopped exit fits viewport');assert.deepEqual(report.stopped.overlaps,[],'stopped prompt does not cover adjacent controls');if(experiment==='candidate')assert.ok(!report.stopped.hud.includes('Brake before exiting'),'obsolete brake refusal cleared when the gate opens');await shot('stopped-exit');
 await use();await p.waitForFunction(()=>!window.__traffic.loaners.active&&window.__cityWanted.active,null,{timeout:30000});
 await soon(()=>snapshot?.cv?.some(r=>r[0]===id&&r[1]===0),'observer sees same release');report.exited=await sample();report.inputs=await p.evaluate(()=>window.__exitInputs);assert.ok(report.inputs.length===2&&report.inputs[1].trusted&&Math.abs(report.inputs[1].speed)<=1);assert.deepEqual(report.wire.filter(m=>m.dir==='out'&&m.t==='cv').map(m=>m.op),['claim','release']);assert.ok(!snapshot.wanted.some(r=>r[0]===observerId));assert.deepEqual(report.errors,[]);
 console.log(JSON.stringify(report));
}catch(e){report.error=e.stack;console.error(e);try{report.failure=await sample();await shot('failure');}catch{}}
finally{try{if(touch&&cdp)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.keyboard.up('KeyW');}catch{};if(cdp)await cdp.detach().catch(()=>{});await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));observer.close();await browser.close();}if(report.error)process.exitCode=1;

// The existing city scene and native menu/patrol are real. Only external
// network destinations are blocked; the local city WebSocket remains real.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {MINE_TRIP} from '../client/mine/city-return.mjs';
import {mkdirSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.MINE_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const cityQuery='q=low&noguide=1&citysrv='+encodeURIComponent(base)+'&debug=1&mode=explore&pos=104,5,.4';
try{
 for(const [name,w,h,mobile] of [['desktop',960,700,false],['phone',390,844,true]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
  const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
  const press=loc=>mobile?loc.tap():loc.click(),card=page.locator('[data-game="ember-mine"]');
  const ready=()=>page.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__bcMenu&&document.body.classList.contains('bc-destinations-ready'),null,{timeout:120000});
  const open=async()=>{await press(page.getByRole('button',{name:'Settings',exact:true}));await press(page.getByRole('tab',{name:'Destinations',exact:true}));};
  if(!mobile){
   await page.goto(base+'/?'+cityQuery,{waitUntil:'domcontentloaded'});await ready();await open();
   assert.equal(await card.count(),0,'default-off actual settings directory');
  }
  await page.goto(base+'/?'+cityQuery+'&mine=1&golf=1',{waitUntil:'domcontentloaded'});await ready();
  await open();await card.scrollIntoViewIfNeeded();assert.match(await card.innerText(),/Free local practice.*No payments/s);
  if(shots)await page.screenshot({path:shots+'/'+name+'-city-launcher.png'});
  // Guard a real server-authorized pursuit; the native UI does not leave
  // city or clear wanted state when attempting to enter the mine.
  await press(page.locator('[data-city-action="infamous"]'));await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
  await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:12000});
  await open();await press(card);
  assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.evaluate(()=>window.__cityWanted.active),true);
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
  await press(page.getByRole('button',{name:'Stand down',exact:true}));
  await page.waitForFunction(()=>window.__cityWanted.canLeaveForPractice&&window.__city.P.onGround,null,{timeout:12000});
  const capture=()=>page.evaluate(()=>({pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch}));
  const before=await capture();
  await open();await Promise.all([page.waitForURL(u=>u.pathname==='/mine/'&&u.searchParams.has('trip'),{timeout:30000}),press(card)]);
  await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0,null,{timeout:20000});
  const saved=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),MINE_TRIP);
  assert.ok(Math.hypot(...before.pos.map((n,i)=>n-saved.pose.pos[i]))<.12,'actual captured local street position');
  // Real surface action does not change the city return checkpoint.
  await press(page.locator('#surface'));assert.equal(await page.locator('#location').innerText(),'SAFE HUB');
  if(shots)await page.screenshot({path:shots+'/'+name+'-mine-surface.png'});
  await Promise.all([page.waitForURL(u=>u.pathname==='/'&&u.searchParams.get('mine')==='1',{timeout:30000}),press(page.locator('#city-return'))]);
  await ready();
  const after=await capture();
  assert.ok(Math.hypot(...saved.pose.pos.map((n,i)=>n-after.pos[i]))<.12,'exact returned grounded city position within simulation tolerance');
  assert.ok(Math.abs(Math.atan2(Math.sin(saved.pose.yaw-after.yaw),Math.cos(saved.pose.yaw-after.yaw)))<.01);
  assert.ok(Math.abs(saved.pose.pitch-after.pitch)<.01);assert.equal(await page.evaluate(()=>window.__burnMode()),'explore');
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);assert.equal(new URL(page.url()).searchParams.has('mineReturn'),false);
  assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
  assert.ok(await page.evaluate(()=>window.__burnExperienceRegistry.get('ember-mine')?.available&&window.__burnExperienceRegistry.get('golf-practice')?.available),'both local practice destinations retained on exact XRPL return');
  await open();assert.equal(await card.count(),1);assert.equal(await page.locator('[data-game="golf-practice"]').count(),1);
  if(shots)await page.screenshot({path:shots+'/'+name+'-city-return.png'});
  assert.deepEqual(faults,[]);console.log(name,'real settings card, active pursuit refusal and exact grounded return',JSON.stringify({before,saved:saved.pose,after}));await ctx.close();
 }
}finally{await browser.close();}

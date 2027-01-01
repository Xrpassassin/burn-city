import {fixture} from './golf-vip-local.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {CLUBS} from '../client/golf/physics.mjs';
import {ROUND6_PLAN} from './golf-round-test-plan.mjs';
import {ROUND7_PLAN,ROUND7_TOTAL} from './golf-slatewater-plan.mjs';
const nineSelector=process.env.GOLF_BLACKALDER_SELECTOR==='1',selectorOnly=nineSelector||process.env.GOLF_SALTWIND_SELECTOR==='1',selectorFormat=nineSelector?'9':'8';
const seven=process.env.GOLF_ROUND_SIZE==='7',plan=seven?ROUND7_PLAN:ROUND6_PLAN,format=seven?'7':'6',expected=seven?ROUND7_TOTAL:15;
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,auth=await fixture();
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
// Chromium 141 can block a cross-port continue() before the GET reaches
// the fixture. Relay the original request and the handler's unmodified reply.
async function forwardAccess(route){
 assert.equal(route.request().url(),base+'/api/tower/penthouse');
 assert.equal(route.request().method(),'GET');
 const response=await route.fetch({url:auth.url,maxRedirects:0});
 try{await route.fulfill({response})}finally{await response.dispose()}
}
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const [width,height,rollback=false] of [[960,640],[390,844],[568,320],[960,640,true]]){
 if(process.env.WIDTH&&width!==+process.env.WIDTH)continue;
 const touch=width!==960,ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
 const p=await ctx.newPage();
 const errors=[],shot=n=>p.screenshot({path:process.env.GOLF_SHOTS+'/'+width+(rollback?'-off-':'-')+n+'.png'});
 p.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message)});
 p.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource'))console.log(m.text().slice(0,110))});
 await p.route('**/*',r=>{
  const url=r.request().url();
  if(url===base+'/api/tower/penthouse')return forwardAccess(r);
  return url.startsWith(base+'/')?r.continue():r.abort();
 });
 await p.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const click=s=>touch?p.tap(s):p.click(s),use=()=>touch?p.tap('#tUse'):p.keyboard.press('e');
 const btn=label=>{const b=p.getByRole('button',{name:label});return touch?b.tap():b.click()}; 
 // The tower's nearestInteract score is distance minus its prompt radius.
 // Inside that radius, a roaming citizen's nonnegative distance cannot win.
 // Physically approach the door rather than stopping at the first far prompt.
 const towerReady=()=>{const {N,P}=__city,n=N.BURN;return !window.__burnTowerOpen&&!window.__npcChatOpen&&__city.getMode()==='explore'&&P.near?.tower==='burn'&&Math.hypot(P.pos.x-n.pos.x,P.pos.z-n.pos.z)-n.w*1.2<-.05};
 const towerEntry=async()=>{
  await p.waitForFunction(towerReady,null,{timeout:20000});
  const pr=p.locator('#prompt').filter({hasText:'Enter PYRETHEUM'});
  await pr.waitFor({state:'visible'});
  console.log('entry geometry',await p.evaluate(()=>({p:__city.P.pos.toArray(),bd:Math.hypot(__city.P.pos.x-__city.N.BURN.pos.x,__city.P.pos.z-__city.N.BURN.pos.z)-__city.N.BURN.w*1.2,near:__city.P.near.label,focus:document.activeElement?.id})));
  if(touch)await pr.tap();else await use();
  await p.locator('#burnTowerInterior').waitFor({state:'attached',timeout:15000});
  assert.equal(await p.evaluate(()=>!!window.__npcChatOpen),false);
  await p.waitForFunction(()=>window.__burnTowerOpen,null,{timeout:300000});
  assert.equal(await p.locator('#burnTowerInterior').count(),1);
 };
 async function walk(key,condition){
  const wait=()=>p.waitForFunction(condition,null,{timeout:300000});
  if(!touch){await p.keyboard.down(key);try{await wait()}finally{await p.keyboard.up(key)}return}
  const b=await p.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  const c=await p.context().newCDPSession(p);
  try{
   await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   // The tower wall leaves only ~0.53 m past x=4 for the strict entry check.
   // Strafe slowly so frames between observing x>4 and touchEnd fit that margin.
   await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:key==='a'?x-24:key==='d'?x+12:x,y:key==='w'?y-44:y}]});
   await wait();
  }finally{await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach()}
 }
 try{
 await p.goto(base+'/?mode=explore&'+(rollback?'loungegolf=0&':'')+(seven||selectorOnly?'pos=4,-164,0&':'')+'towertest=1&penthousetest=1&q=low&noenv=1&noguide=1&live=0&noaegis=1&synccompile=1&citysrv='+base,{waitUntil:'commit'});
 await p.waitForFunction(()=>window.__ready&&window.__towerTest&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:240000});
 console.log('spawn',await p.evaluate(()=>[__city.N.BURN.w,__city.N.BURN.pos.toArray(),__city.P.pos.toArray(),__city.P.near?.label]));
 // Keep the existing six-hole full walk from ordinary spawn; the new
 // seven-hole-specific proof starts at a supported near-tower test pose,
 // then physically walks the final approach through the real entry prompt.
 if(!seven&&!selectorOnly){await walk('w',()=>__city.P.pos.z<-139);await walk('d',()=>__city.P.pos.x>4)}
 else assert.ok(await p.evaluate(()=>Math.hypot(__city.P.pos.x-4,__city.P.pos.z+164)<.1));
 await walk('w',towerReady);
 await shot('entrance');await towerEntry();
 console.log('entered tower');await shot('tower');
 const lift=async()=>{await btn(/^GALLERIES$/);await btn(/OPEN LIFT CONTROLS/);await btn(/PENTHOUSE · VIP LOUNGE/)};
 const login=role=>p.evaluate(({acct,token})=>{localStorage.bcToken=token;localStorage.bcAcct=acct},auth.identity(role));
 if(!touch&&!rollback)for(const role of ['signin','not_holder']){
  if(role==='not_holder')await login('guest');
  await lift();await p.waitForSelector('.ph-panel');
  const denied=await p.evaluate(()=>[__penthouse.state.lastAccess.reason,__penthouse.state.inside,__towerTest.stations.find(s=>s.id==='vip-golf').available(),!!document.getElementById('towerGolf')]);
  console.log('negative',denied);assert.deepEqual(denied,[role,false,false,false]);await shot(role);
  await p.locator('.ph-panel button').filter({hasText:'CLOSE'}).click();
 }
 await login('holder');
 if(!touch&&!rollback){
  // Hold a real request across visits. No synthetic permission response.
  let seen,release;
  const requested=new Promise(r=>seen=r),held=new Promise(r=>release=r);
  await p.route('**/api/tower/penthouse',async r=>{seen();await held;await forwardAccess(r)},{times:1});
  await lift();await requested;
  await btn(/EXIT TO CITY/);await p.waitForFunction(()=>!window.__burnTowerOpen);
  await towerEntry();
  const pending=p.waitForResponse(r=>r.url().includes('/api/tower/penthouse'));release();
  assert.equal((await (await pending).json()).allowed,true);
  await p.waitForTimeout(1000);
  const stale=await p.evaluate(()=>[__towerTest.P.pos.toArray(),__penthouse.state.lastAccess?.allowed,__towerTest.stations.find(s=>s.id==='vip-golf').available()]);
  assert.deepEqual(stale,[[0,0,21.5],false,false]);console.log('old approval ignored',stale);
 }
 await lift();
 await p.waitForFunction(()=>__penthouse.state.inside,null,{timeout:25000});
 console.log('room',await p.evaluate(()=>[__towerTest.P.pos.toArray(),__penthouse.crew().filter(c=>c.visible).length]));
 await shot('room');
 await walk('w',()=>__towerTest.P.pos.x>=37.4);
 await walk('a',()=>__towerTest.P.pos.z<=-2.15);
 if(rollback){
  assert.ok(await p.evaluate(()=>__penthouse.state.inside&&__penthouse.state.lastAccess.allowed&&
   !__towerTest.stations.some(s=>s.id==='vip-golf')&&!document.querySelector('#towerGolf')));
  await shot('mat');assert.deepEqual(errors,[]);console.log('rollback: authorized room without simulator');
  await ctx.close();continue;
 }
 await p.waitForFunction(()=>__towerTest.near?.id==='vip-golf');
 // Turn toward the projection screen using the normal look gesture.
 if(touch){
  const c=await p.context().newCDPSession(p);
  for(let i=0;i<2;i++){
   for(const [type,dx,dy] of [['touchStart',0,0],['touchMove',-157,21],['touchEnd',0,0]])
    await c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:width*.74+dx,y:height*.52+dy}]});
  }
  await c.detach();
 }else{
  await p.mouse.move(780,280);await p.mouse.down();await p.mouse.move(219,355);await p.mouse.up();
 }
 await p.waitForTimeout(450);
 const pose=()=>p.evaluate(()=>({xyz:__towerTest.P.pos.toArray(),yaw:__city.input.yp.yaw,pitch:__city.input.yp.pitch,inside:__penthouse.state.inside,crew:__penthouse.crew().filter(c=>c.visible).length}));
 const before=await pose(),url=p.url();
 assert.ok(before.inside&&before.crew>0);
 const el=s=>p.locator('#towerGolf '+s),count=plan.length;
 const returned=async()=>{
  await p.waitForSelector('#towerGolf',{state:'detached'});
  await p.waitForFunction(()=>__towerTest.near?.id==='vip-golf');
  assert.equal(p.url(),url);assert.deepEqual(await pose(),before);
  assert.ok(await p.evaluate(()=>{const {keys,joy,tb}=__city.input;return !Object.values(keys).some(Boolean)&&!Object.values(tb).some(Boolean)&&joy.id===null&&!joy.x&&!joy.y}));
 };
 await shot('mat');
 if(!touch){
  let seen,release;
  const held=new Promise(r=>release=r),requested=new Promise(r=>seen=r);
  await p.route('**/golf/golf.css',async r=>{seen();await held;await r.continue().catch(()=>{})},{times:1});
  await use();await p.waitForSelector('#towerGolf');await requested;
  await p.keyboard.press('Escape');await returned();release();
  await p.waitForTimeout(600);await returned();console.log('late stylesheet exit OK');
 }
 await use();await p.waitForSelector('#towerGolf #trackball');
 const context=await el('#course').evaluateHandle(c=>c.getContext('webgl2'));
 const canvas=await el('#course').elementHandle();
 assert.deepEqual(await el('#roundFormat option').allTextContents(),['1 hole','3 holes','4 holes','5 holes','6 holes','7 holes','8 holes','9 holes']);
 if(selectorOnly){
  // Real protected room, same in-place canvas and first shot in new format.
  await el('#roundFormat').selectOption(selectorFormat);
  await p.waitForFunction(f=>document.querySelector('#towerGolf div').shadowRoot.querySelector('header h1 span').textContent.includes('Hole 1/'+f),selectorFormat);
  assert.equal(await canvas.evaluate(e=>e.isConnected),true);assert.equal(await el('#best').innerText(),'—');
  await click('#towerGolf #swingMode');
  if(await el('#holeMap').getAttribute('aria-expanded')==='false')await click('#towerGolf #holeMap');
  const [club,angle,power,spin]=ROUND7_PLAN[0][0];
  await el('#club').selectOption(club);await el('#spinMode').selectOption(spin);
  for(const [id,n] of [['#fineAim',angle],['#finePower',power]]){await el(id).fill(String(n));await el(id).press('Tab');}
  const guide=[' '+power+'% power.','Club: '+CLUBS.find(c=>c.id===club).label+'.','Lie: tee.','Aim: '+angle+'°.','Spin: '+spin+'.'];
  await p.waitForFunction(e=>{const m=document.querySelector('#towerGolf div').shadowRoot.querySelector('#holeMap');return m.getAttribute('aria-busy')==='false'&&e.every(x=>m.getAttribute('aria-label').includes(x))},guide);
  await shot('eight-tee');await click('#towerGolf #swing');await el('#holeMap').waitFor({state:'hidden'});
  assert.equal(await el('#roundFormat').isDisabled(),true);
  await p.waitForFunction(()=>{const r=document.querySelector('#towerGolf div').shadowRoot;return !r.querySelector('#swing').disabled&&r.querySelector('#strokes').textContent==='1'},null,{timeout:100000});
  assert.match(await el('header h1 span').innerText(),new RegExp('Hole 1/'+selectorFormat+'.*Total 1$'));assert.notEqual(await el('#lie').innerText(),'Tee');
  assert.equal(await p.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v6-eight')),null);
  assert.equal(await p.evaluate(()=>localStorage.getItem('bc-golf-round-ember-v7-nine')),null);
  await shot('eight-actual-shot');await click('#towerGolf #return');await returned();await p.waitForFunction(gl=>gl.isContextLost(),context);await shot('eight-returned');
  assert.deepEqual(errors,[]);console.log(width,'actual protected Lounge '+selectorFormat+' selector, real shot, exact pose/context return PASS',before);
  await ctx.close();continue;
 }

 for(const c of ['9','8','4','1','5','0','6',...(seven?['7']:[])]){
  await p.selectOption('#towerGolf #roundFormat',c);
  assert.equal(await el('#roundFormat').inputValue(),c);assert.equal(await canvas.evaluate(e=>e.isConnected),true);
 }
 await click('#towerGolf #swingMode');
 if(await el('#holeMap').getAttribute('aria-expanded')==='false')await click('#towerGolf #holeMap');
 let total=0;
 for(let i=0;i<count;i++){
  const h=i+1;
  for(const [club,angle,power,spin] of plan[i]){
   await p.selectOption('#towerGolf #club',club);if(club!=='putter')await p.selectOption('#towerGolf #spinMode',spin);
   for(const [id,n] of [['#fineAim',angle],['#finePower',power]]){
    await el(id).fill(String(n));await el(id).press('Tab');
   }
   const lie=(await el('#lie').innerText()).toLowerCase(),name=CLUBS.find(c=>c.id===club).label;
   const expectedGuide=[' '+power+'% power.','Club: '+name+'.','Lie: '+lie+'.','Aim: '+angle+'°.','Spin: '+(club==='putter'?'neutral':spin)+'.'];
   await p.waitForFunction(({expectedGuide,putter})=>{
    const map=document.querySelector('#towerGolf div').shadowRoot.querySelector('#holeMap'),label=map.getAttribute('aria-label')||'';
    return map.getAttribute('aria-busy')==='false'&&expectedGuide.every(x=>label.includes(x))&&label.includes('Roll only')===putter;
   },{expectedGuide,putter:club==='putter'},{timeout:5000});
   const guide=await el('#holeMap').getAttribute('aria-label');
   assert.ok(guide.includes(power+'% power'),guide);
   assert.equal(await el('#holeMap').isVisible(),true);
   if(club==='putter')assert.match(guide,/Roll only/);
   if(await el('#strokes').innerText()==='0')await shot('tee'+h);
   console.log(width,h,club,guide.split('Minimize map.')[1]);
   await click('#towerGolf #swing');await el('#holeMap').waitFor({state:'hidden'});
   assert.equal(await el('#roundFormat').isDisabled(),true);
   if(!total)await shot('flight');
   total++;
   await p.waitForFunction(()=>{const root=document.querySelector('#towerGolf div').shadowRoot;return !root.querySelector('#swing').disabled||!root.querySelector('#result').hidden},null,{timeout:100000});
   assert.match(await el('header h1 span').innerText(),new RegExp('Total '+total+'$'));
  }
  await el('#result').waitFor();await shot('score'+h);
  assert.equal(await el('.round-scorecard span').count(),count);
  console.log(width,'score',await el('#result').innerText());
  if(h<count){await click('#towerGolf #restart');await el('#result').waitFor({state:'hidden'})}
 }
 assert.match(await el('#result').innerText(),new RegExp('Round complete.*'+total+' strokes'));
 assert.equal(await el('#best').innerText(),String(total));
 await p.selectOption('#towerGolf #roundFormat','0');assert.equal(await el('#strokes').innerText(),'0');

 assert.equal(total,expected);
 await click('#towerGolf #return');await returned();await shot('returned');
 await p.waitForFunction(gl=>gl.isContextLost(),context);
 await use();await p.waitForSelector('#towerGolf #trackball');await el('#roundFormat').selectOption(format);
 assert.equal(await el('#best').innerText(),String(expected));
 await p.keyboard.press('Escape');await returned();assert.deepEqual(errors,[]);
 if(!touch){
  // A genuine cross-tab storage event while a stroke is in progress.
  const peer=await p.context().newPage();
  await peer.goto(base+'/golf/golf.css');await p.bringToFront();
  await use();await p.waitForSelector('#towerGolf #trackball');
  const gl=await el('#course').evaluateHandle(c=>c.getContext('webgl2'));
  await click('#towerGolf #swingMode');await click('#towerGolf #swing');
  await el('#holeMap').waitFor({state:'hidden'});
  await peer.evaluate(()=>localStorage.removeItem('bcToken'));
  await p.waitForSelector('#towerGolf',{state:'detached'});
  await p.waitForFunction(g=>g.isContextLost(),gl);await peer.close();
  assert.deepEqual(await pose(),before);
  assert.equal(await p.evaluate(()=>__towerTest.stations.find(s=>s.id==='vip-golf').available()),false);
  await shot('access-lost');console.log('cross-tab sign-out closes practice and disables bay');
  assert.deepEqual(errors,[]);
 }
 console.log(width,expected+' strokes, lost golf context, repeat, best and return OK',before);
 }catch(e){console.log('failed',await p.evaluate(()=>[__city.P.pos.toArray(),__towerTest?.P?.pos.toArray(),__city.P.near?.label,__towerTest?.near?.id,__penthouse.state.lastAccess,document.querySelector('#towerGolf')?.innerText]));await shot('failure');throw e}
 await ctx.close();
}
}finally{await browser.close();auth.close()}

// Native real-city regression: third-person zoom changes the actual camera,
// not the player; input through browser events, never set camera distance.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8397').origin;
const shots=process.env.EXPLORE_ZOOM_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const viewportConfig=[['desktop',960,640,false],['phone',390,844,true]];
function snapshot(){
 const {P,C,avatar,input}=window.__city;
 return {pos:P.pos.toArray(),distance:Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z),cam:C.position.toArray(),visible:avatar.visible,fp:!!P.fp,mode:window.__burnMode(),yaw:input.yp.yaw,pitch:input.yp.pitch,joy:{x:input.joy.x,y:input.joy.y,id:input.joy.id},taps:window.__zoomTapCount||0,info:document.getElementById('info').style.display,help:document.getElementById('help').textContent};
}
const horizontal=(a,b)=>Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2]);
try{
 for(const [name,width,height,mobile] of viewportConfig.filter(v=>!process.env.EXPLORE_ZOOM_ONLY||v[0]===process.env.EXPLORE_ZOOM_ONLY)){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==base?r.abort():u.pathname.startsWith('/api/')?r.fulfill({status:404,json:{}}):r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'0,52,0',q:'low',synccompile:'1',live:'0',noguide:'1',skybox:'0',noaegis:'1'}),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready&&window.__burnMode()==='explore'&&window.__city?.avatar?.userData?.defaultAvatar?.ready&&window.__buildings2?.ready&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:150000});
 await page.waitForFunction(()=>{const {P,C}=window.__city;return P.onGround&&Math.abs(Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z)-6.5)<.25},null,{timeout:60000});
 await page.evaluate(()=>{window.__zoomTapCount=0;(window.__tapHooks||=[]).unshift(()=>{window.__zoomTapCount++;return false});});
 const get=()=>page.evaluate(snapshot);
 const initial=await get();console.log(name,'initial',initial);
 if(!process.env.EXPLORE_ZOOM_BASELINE)assert.match(initial.help,mobile?/pinch camera zoom/:/scroll zoom/);
 const canvas=page.locator('canvas').first();assert(await canvas.isVisible());
 const pt=await page.evaluate(()=>{const c=window.__city.R.domElement;const y=innerHeight*.44;return [Math.round(innerWidth*.5),Math.round(y),document.elementFromPoint(innerWidth*.5,y)===c]});
 assert(pt[2],'center gesture must hit actual canvas: '+JSON.stringify(pt));
 const settle=async (min,max)=>{await page.waitForFunction(({min,max})=>{const {P,C}=window.__city;const d=Math.hypot(C.position.x-P.pos.x,C.position.z-P.pos.z);return d>min&&d<max;},{min,max},{timeout:45000});return get()};
 const shot=async tag=>{if(shots)await page.screenshot({path:shots+'/'+name+'-'+tag+'.png'})};
 await shot('start');
 if(!mobile){
   await page.mouse.move(pt[0],pt[1]);
   for(let i=0;i<6;i++)await page.mouse.wheel(0,-180);
   const close=await settle(2.25,2.8);assert(horizontal(initial,close)<.15);console.log(name,'close',close.distance);
   await shot('near');
   for(let i=0;i<14;i++)await page.mouse.wheel(0,180);
   const wide=await settle(13.3,14.15);assert(horizontal(initial,wide)<.15);console.log(name,'wide',wide.distance);
   await shot('far');
   await page.keyboard.press('KeyV');
   const fp=await settle(-.01,.55);assert(fp.fp&&!fp.visible);
   await page.mouse.wheel(0,-180);await page.mouse.wheel(0,-180);
   await page.keyboard.press('KeyV');
   const restored=await settle(13.3,14.15);assert(!restored.fp&&restored.visible);
   assert(horizontal(initial,restored)<.15);
   const preLook=restored.yaw;
   await page.mouse.move(pt[0],pt[1]);await page.mouse.down({button:'right'});await page.mouse.move(pt[0]+40,pt[1],{steps:6});await page.mouse.up({button:'right'});
   await page.waitForFunction(y=>Math.abs(window.__city.input.yp.yaw-y)>.025,preLook,{timeout:10000});
   console.log(name,'zoom', {initial:initial.distance,near:close.distance,far:wide.distance,fp:fp.distance,restored:restored.distance,position:restored.pos,yaw:(await get()).yaw});
 }else{
   const cdp=await ctx.newCDPSession(page);
   const e=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const y=pt[1],a={x:90,y,id:1},b={x:300,y,id:2};
   for(const p of [a,b,{x:30,y},{x:360,y}])assert(await page.evaluate(p=>document.elementFromPoint(p.x,p.y)===window.__city.R.domElement,p),'gesture target '+JSON.stringify(p));
   // pinch out, one finger stationary; intentionally hold the last finger in place to expose accidental pick after a pinch.
   await e('touchStart',[{x:155,y,id:1}]);await e('touchStart',[{x:155,y,id:1},{x:195,y,id:2}]);
   await e('touchMove',[{x:40,y,id:1},{x:355,y,id:2}]);await e('touchEnd',[]);
   const close=await settle(2.25,2.8);assert(horizontal(initial,close)<.15);console.log(name,'close',close.distance);await shot('near');
   // repeated pinch in to reach upper clamp
   for(let i=0;i<3;i++){await e('touchStart',[{x:40,y,id:1}]);await e('touchStart',[{x:40,y,id:1},{x:355,y,id:2}]);await e('touchMove',[{x:178,y,id:1},{x:214,y,id:2}]);await e('touchEnd',[])}
   const wide=await settle(13.3,14.15);assert(horizontal(initial,wide)<.15);console.log(name,'wide',wide.distance);await shot('far');
   const beforeTap=await get();
   await e('touchStart',[a]);await e('touchStart',[a,b]);await e('touchMove',[{x:35,y,id:1},b]);await e('touchEnd',[]);
   await page.waitForTimeout(300);
   const afterTap=await get();
   console.log(name,'pinch tap delta',beforeTap.taps,afterTap.taps);
   // Native joystick contact remains independent of two canvas contacts.
   const j=await page.locator('#joy').boundingBox(),x=j.x+j.width/2,jy=j.y+j.height/2;
   // CDP can acknowledge a touchMove before the page has dispatched it. Observe
   // the trusted gesture's actual contact IDs and post-handler state while the
   // fingers are still held, rather than sampling immediately after transport ack.
   await page.evaluate(()=>{
     const trace=window.__zoomSteerTrace=[];
     const pack=t=>[t.identifier,t.clientX,t.clientY,t.target.id||t.target.tagName];
     for(const capture of [true,false])window.addEventListener('touchmove',event=>{
       trace.push({capture,trusted:event.isTrusted,target:event.target.id||event.target.tagName,
         changed:[...event.changedTouches].map(pack),all:[...event.touches].map(pack),
         joy:{...window.__city.input.joy},at:performance.now()});
       if(trace.length>24)trace.shift();
     },{capture,passive:true});
   });
   await e('touchStart',[{x,y:jy,id:3}]);
   await e('touchMove',[{x:x+20,y:jy,id:3}]);
   await page.waitForFunction(()=>window.__city.input.joy.id===3&&window.__city.input.joy.x>.2,null,{timeout:10000});
   const drive=await get();assert(drive.joy.x>.2);
   await e('touchStart',[{x:x+20,y:jy,id:3},a]);
   await e('touchStart',[{x:x+20,y:jy,id:3},a,b]);
   await e('touchMove',[{x:x-25,y:jy,id:3},{x:50,y,id:1},{x:335,y,id:2}]);
   try{
     await page.waitForFunction(({x,y})=>{
       const joy=window.__city.input.joy;
       return joy.id===3&&joy.x<-.2&&window.__zoomSteerTrace.some(t=>
         !t.capture&&t.trusted&&t.all.map(p=>p[0]).sort().join(',')==='1,2,3'&&
         t.changed.some(p=>p[0]===3&&Math.abs(p[1]-(x-25))<2&&Math.abs(p[2]-y)<2)&&
         t.joy.id===3&&t.joy.x<-.2);
     },{x,y:jy},{timeout:10000});
   }catch(error){
     console.error('trusted three-contact steering reversal did not arrive while held',
       JSON.stringify(await page.evaluate(()=>({joy:{...window.__city.input.joy},trace:window.__zoomSteerTrace}))));
     throw error;
   }
   const turn=await get();
   await e('touchEnd',[]);
   await page.waitForFunction(()=>window.__city.input.joy.id===null&&window.__city.input.joy.x===0&&window.__city.input.joy.y===0,null,{timeout:10000});
   console.log(name,'joystick during pinch',drive.joy,turn.joy);
   const lookStart=await get();await e('touchStart',[{x:160,y,id:1}]);await e('touchMove',[{x:200,y,id:1}]);await e('touchEnd',[]);
   await page.waitForFunction(y=>Math.abs(window.__city.input.yp.yaw-y)>.025,lookStart.yaw,{timeout:10000});
   console.log(name,'zoom',{initial:initial.distance,near:close.distance,far:wide.distance,position:wide.pos,taps:afterTap.taps-beforeTap.taps,joystickBefore:drive.joy.x,joystickDuring:turn.joy.x});
   if(!process.env.EXPLORE_ZOOM_BASELINE){
     assert.equal(afterTap.taps-beforeTap.taps,0,'pinch must not dispatch a pick');assert(turn.joy.x<-.2,'joystick should change direction while pinching');
     // Cancel a pinch, then a fresh isolated touch must still be recognized as a tap.
     await e('touchStart',[a]);await e('touchStart',[a,b]);await e('touchCancel',[]);
     const taps=await get();
     await e('touchStart',[{x:195,y,id:1}]);await e('touchEnd',[]);
     await page.waitForFunction(n=>window.__zoomTapCount===n+1,taps.taps,{timeout:10000});
   }
 }
 if(!process.env.EXPLORE_ZOOM_BASELINE){
   const gear=page.locator('#bcMenuGear');
   await (mobile?gear.tap():gear.click());
   const dest=page.getByRole('tab',{name:'Destinations',exact:true});
   await (mobile?dest.tap():dest.click());
   const entry=page.locator('#bcMoveGamesPanel [data-move="explore"]');
   await entry.scrollIntoViewIfNeeded();
   assert.match(await entry.innerText(),/scroll or pinch to zoom/);
   assert(await entry.isVisible(),'visible zoom instruction in existing movement menu');
   await shot('menu');
   const close=page.getByRole('button',{name:'Close settings'});
   await (mobile?close.tap():close.click());
   await page.waitForFunction(()=>window.__burnMode()==='explore');
 }
 assert.deepEqual(errors,[]);
 }finally{await ctx.close()}
 }
}finally{await browser.close()}

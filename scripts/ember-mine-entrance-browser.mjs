import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {MINE_TRIP} from '../client/mine/city-return.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.MINE_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const query='q=low&noguide=1&citysrv='+encodeURIComponent(base)+'&debug=1&mode=explore&pos=104,5,.4&mine=1';
let canonicalSite=null;
try{for(const [name,w,h,mobile] of [['desktop',960,700,false],['phone',390,844,true]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 await ctx.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const page=await ctx.newPage(),faults=[];
 page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
 const ready=()=>page.waitForFunction(()=>window.__ready&&window.__cityWanted?.citywide&&window.__city?.P?.onGround&&window.__cityWanted.canLeaveForPractice,null,{timeout:120000});
 if(!mobile){await page.goto(base+'/?'+query.replace('q=low',mobile?'q=low':'q=medium'),{waitUntil:'domcontentloaded'});await ready();assert.equal(await page.evaluate(()=>!!window.__city.S.getObjectByName('ember-mine-entrance')),false,'opt-in only');}
 await page.goto(base+'/?'+query.replace('q=low',mobile?'q=low':'q=medium')+'&mineportal=1',{waitUntil:'domcontentloaded'});await ready();
 const site=await page.evaluate(()=>window.__mineEntranceSite);assert.ok(site,'actual connected dry site found');
 assert.equal(await page.evaluate(()=>window.__city.TIER),mobile?'low':'medium');
 if(canonicalSite)assert.deepEqual(site,canonicalSite,'same site on desktop medium and touch low');else canonicalSite=site;
 const state=await page.evaluate(()=>{const s=window.__mineEntranceSite,c=window.__city,root=c.S.getObjectByName('ember-mine-entrance');
 return {visible:root?.visible,children:root?.children.length,road:window.__onRoad(s.road.x,s.road.z),collisions:c.colliders.filter(o=>o.x===s.center.x&&o.z===s.center.z&&o.h>0).map(o=>({r:o.r,h:o.h})),
 roadClear:!window.__onRoad(s.center.x,s.center.z,s.radius),pathClear:s.path.every(p=>!window.__onRoad(p.x,p.z,p.r))};});
 assert.ok(state.visible&&state.children>=7&&state.road&&state.roadClear&&state.pathClear);
 assert.equal(state.collisions.length,3);
 // Native walking starts on the connected street edge, never at the entrance.
 await page.evaluate(()=>{const s=window.__mineEntranceSite;if(!window.__walkTo(s.walkStart.x,s.walkStart.z,s.approach))throw Error('street starting fixture');});
 await page.waitForFunction(()=>window.__city.P.onGround&&!window.__exploreLock?.());
 const near=()=>window.__city.P.near?.label==='Enter Ember Mine · free practice';
 assert.equal(await page.evaluate(near),false);
 let cdp,touch;
 const down=async(reverse=false)=>{if(!mobile)return page.keyboard.down(reverse?'s':'w');const b=await page.locator('#joy').boundingBox();assert.ok(b);touch={x:b.x+b.width/2,y:b.y+b.height/2};cdp=await ctx.newCDPSession(page);
 assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,touch),'joy');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.x,y:touch.y+(reverse?34:-34)}]});};
 const up=async(reverse=false)=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):page.keyboard.up(reverse?'s':'w');
 await down();try{await page.waitForFunction(near,null,{timeout:90000});}finally{await up();}
 await page.waitForFunction(near);
 assert.equal(new URL(page.url()).pathname,'/','walking did not enter');
 assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
 // Real collision: walk into the rock boundary, then back away to use the portal.
 const radial=()=>{const s=window.__mineEntranceSite,p=window.__city.P.pos;return Math.hypot(p.x-s.center.x,p.z-s.center.z);};
 await down();try{await page.waitForFunction(()=>{const s=window.__mineEntranceSite,p=window.__city.P.pos;return Math.hypot(p.x-s.center.x,p.z-s.center.z)<=s.radius+.57&&Math.abs(p.y)<.1;},null,{timeout:90000});}finally{await up();}
 assert.ok(await page.evaluate(radial)>=site.radius+.37,'real movement stopped outside rock collider');
 assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);
 await down(true);try{await page.waitForFunction(near,null,{timeout:90000});}finally{await up(true);}
 await page.waitForFunction(near);
 const capture=()=>page.evaluate(()=>({pos:window.__city.P.pos.toArray(),yaw:window.__city.input.yp.yaw,pitch:window.__city.input.yp.pitch}));
 const before=await capture();assert.ok(Math.hypot(before.pos[0]-site.walkStart.x,before.pos[2]-site.walkStart.z)>2);
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-walk-up.png'});
 if(mobile){const box=await page.locator('#tUse').boundingBox();assert.ok(box);assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#tUse')?.id,{x:box.x+box.width/2,y:box.y+box.height/2}),'tUse');}
 await Promise.all([page.waitForURL(u=>u.pathname==='/mine/'&&u.searchParams.has('trip'),{timeout:30000}),mobile?page.locator('#tUse').tap():page.keyboard.press('e')]);
 await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0,null,{timeout:30000});
 const saved=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),MINE_TRIP);
 assert.ok(Math.hypot(...before.pos.map((n,i)=>n-saved.pose.pos[i]))<.15,'captured actual walking pose');
 const mine=await page.evaluate(()=>window.__mineDebug.snapshot());assert.equal(mine.bag,0);assert.equal(mine.credits,0);assert.equal(mine.tier,0);
 await Promise.all([page.waitForURL(u=>u.pathname==='/'&&u.searchParams.get('mineportal')==='1',{timeout:30000}),mobile?page.locator('#city-return').tap():page.locator('#city-return').click()]);
 await ready();const after=await capture();assert.ok(Math.hypot(...saved.pose.pos.map((n,i)=>n-after.pos[i]))<.12);assert.ok(Math.abs(Math.atan2(Math.sin(saved.pose.yaw-after.yaw),Math.cos(saved.pose.yaw-after.yaw)))<.01);
 assert.ok(Math.abs(saved.pose.pitch-after.pitch)<.01);assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),MINE_TRIP),null);assert.equal(new URL(page.url()).searchParams.has('mineReturn'),false);
 assert.deepEqual(await page.evaluate(()=>window.__mineEntranceSite),site,'same deterministic location after return');
 if(shots)await page.screenshot({path:shots+'/'+name+'-mine-walk-return.png'});
 assert.deepEqual(faults,[]);console.log(name,'native sidewalk walk, explicit USE, no progress on entry, grounded exact one-use return',JSON.stringify({site,state,before,after}));await ctx.close();
}}finally{await browser.close();}

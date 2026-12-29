const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
 assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
 const out=process.env.GOLF_SHOTS||'/tmp/golf-flight-trace';
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const layouts=[{name:'desktop',width:960,height:640},{name:'portrait',width:390,height:844,mobile:true},{name:'landscape',width:568,height:320,mobile:true}];
 try{
 for(const l of layouts.filter(x=>!process.env.LAYOUT||process.env.LAYOUT===x.name)){
 const context=await browser.newContext({viewport:{width:l.width,height:l.height},isMobile:!!l.mobile,hasTouch:!!l.mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 const page=await context.newPage(),errors=[],bad=[];
 await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))bad.push([r.status(),new URL(r.url()).pathname]);});
 const wait=fn=>page.waitForFunction(fn,null,{timeout:120000,polling:'raf'}),get=()=>page.evaluate(()=>window.__golfDebug());
 const action=async id=>l.mobile?page.locator(id).tap():page.locator(id).click();
 const snap=name=>page.screenshot({path:path.join(out,l.name+'-'+name+'.png')});
 await page.goto(base+'/golf/?round=7&debug=1',{waitUntil:'domcontentloaded'});
 await wait(()=>window.__golfDebug?.().rig==='ready'&&__golfDebug().renderCount>4);
 await action('#swingMode');
 await page.locator('#club').selectOption('5i');
 await page.locator('#fineAim').fill('0');await page.locator('#fineAim').press('Tab');
 await page.locator('#finePower').fill('95');await page.locator('#finePower').press('Tab');
 const ready=await get();
 assert.deepEqual([ready.flightTrace.visible,ready.flightTrace.points,ready.flightTrace.vertices],[false,0,0]);
 await snap('ready');
 if(l.mobile)await action('#swing');else await page.locator('#swing').press('Enter');
 await wait(()=>{const s=__golfDebug().state;return s.phase==='moving'&&!s.grounded&&s.shotElapsed>=1.12&&s.shotElapsed<2.25});
 const flight=await get();await snap('flight');
 assert.ok(flight.flightTrace.visible&&flight.flightTrace.points>=2&&flight.flightTrace.points<=14);
 assert.ok(flight.flightTrace.capacity===15&&flight.flightTrace.vertices<=84);
 assert.deepEqual(flight.flightTrace.last,[flight.state.ball.x,flight.state.ball.y+.015,flight.state.ball.z]);
 assert.ok(Math.hypot(...flight.flightTrace.first.map((x,i)=>x-flight.flightTrace.last[i]))<=9.000001);
 await wait(()=>{const s=__golfDebug().state;return s.phase==='ready'||s.phase==='holed'});
 const land=await get();await snap('landed');
 assert.deepEqual([land.flightTrace.visible,land.flightTrace.points,land.flightTrace.vertices],[false,0,0]);
 console.log(JSON.stringify({layout:l.name,ready:{calls:ready.calls,trace:ready.flightTrace,ball:ready.ball,viewport:ready.renderedViewport},flight:{calls:flight.calls,trace:flight.flightTrace,ball:flight.ball,state:flight.state,viewport:flight.renderedViewport},land:{calls:land.calls,trace:land.flightTrace,state:land.state},errors,bad}));
 assert.equal(land.state.strokes,1);assert.equal(land.state.contactCount,1);
 assert.equal(land.state.ball.x,6.096432481980574);assert.equal(land.state.ball.z,125.53682972728383);
 assert.equal(land.state.shot.firstLanding.x,4.746439487035681);assert.equal(land.state.shot.firstLanding.z,97.6675036699777);
 // Rolling putts remain unadorned and retain normal stroke physics.
 await page.locator('#club').selectOption('putter');
 await page.locator('#fineAim').fill('0');await page.locator('#fineAim').press('Tab');
 await page.locator('#finePower').fill('50');await page.locator('#finePower').press('Tab');
 if(l.mobile)await action('#swing');else await page.locator('#swing').press('Enter');
 await wait(()=>__golfDebug().state.phase==='moving');
 const rolling=await get();assert.equal(rolling.state.shot.id,'putter');
 assert.deepEqual([rolling.flightTrace.visible,rolling.flightTrace.points,rolling.flightTrace.vertices],[false,0,0]);
 await snap('rolling');
 await wait(()=>['ready','holed'].includes(__golfDebug().state.phase));
 const putt=await get();assert.equal(putt.state.strokes,2);assert.equal(putt.state.contactCount,2);
 await action('#restart');await wait(()=>__golfDebug().state.phase==='ready'&&__golfDebug().state.strokes===0);
 const reset=await get();assert.deepEqual([reset.flightTrace.visible,reset.flightTrace.points,reset.flightTrace.vertices],[false,0,0]);
 console.log(JSON.stringify({layout:l.name,rolling:rolling.flightTrace,putt:putt.state,reset:reset.flightTrace}));
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 await context.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

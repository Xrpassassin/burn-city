const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const {ROUND9_PLAN,ALDER_SAFE,ALDER_DIRECT,ALDER_WATER}=await import('./golf-blackalder-plan.mjs');
 const {BLACK_ALDER_REACH:h,bearing,distance,modelFor}=await import('../client/golf/course.mjs');
 const {predict}=await import('../client/golf/hole-map.mjs');
 const {createPractice,CLUBS,WINDS}=await import('../client/golf/physics.mjs');
 const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,out=process.env.GOLF_SHOTS||path.join(process.cwd(),'golf-blackalder-output');
 assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);fs.mkdirSync(out,{recursive:true});
 const layouts=[{name:'desktop',width:960,height:640},{name:'portrait',width:390,height:844,mobile:true},{name:'landscape',width:568,height:320,mobile:true}];
 let browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const report=[];
 const mm=modelFor(h);
 function simulate(state,shot){
  const [id,a,p,spin]=shot,q=createPractice({course:h,wind:WINDS[2]});
  Object.assign(q.state.ball,state.ball);
  if(!q.start(id,bearing(q.state.ball,h.pin)+a,p,{spin}))throw Error('Invalid QA shot');
  for(let i=0;i<160&&['swing','moving'].includes(q.state.phase);i++)q.advance(.25);
  return q.state;
 }
 function choose(state){
  const to=distance(state.ball,h.pin),lie=mm.surfaceAt(state.ball.x,state.ball.z);
  if(lie==='green'&&to<10){
   for(let p=10;p<=100;p++)for(let a=-18;a<=18;a+=.25){
    const shot=['putter',a,p,'neutral'];if(simulate(state,shot).phase==='holed')return shot;
   }
  }
  const clubs=to>155?['driver','3w','5w']:CLUBS.filter(c=>c.id!=='putter'&&c.carry>to*.45&&c.carry<to*4+20).map(c=>c.id);
  let best=null;
  const score=s=>{
   if(s.penalties||s.shot.outOfBounds)return Infinity;
   const d=distance(s.ball,h.pin),l=mm.surfaceAt(s.ball.x,s.ball.z);
   return d+(l==='sand'?25:l==='rough'?8:0)+(d>10&&d<20?8:0);
  };
  function tryShot(s){const st=simulate(state,s),value=score(st);if(value<(best?.value??Infinity))best={shot:s,value};}
  for(const id of clubs)for(let p=15;p<=100;p+=5)for(let a=-16;a<=16;a+=2)for(const spin of ['neutral','backspin'])tryShot([id,a,p,spin]);
  assert.ok(best,'actual native gesture must leave a playable route');
  const [id,a,p,spin]=best.shot;
  for(let pp=Math.max(1,p-5);pp<=Math.min(100,p+5);pp++)for(let aa=a-2;aa<=a+2;aa+=.25)tryShot([id,aa,pp,spin]);
  return best.shot;
 }
 try{
  for(const cfg of layouts.filter(l=>!process.env.LAYOUT||process.env.LAYOUT===l.name)){
   const context=await browser.newContext({viewport:{width:cfg.width,height:cfg.height},isMobile:!!cfg.mobile,hasTouch:!!cfg.mobile,deviceScaleFactor:1,serviceWorkers:'block'});
   const page=await context.newPage(),cdp=cfg.mobile?await context.newCDPSession(page):null;
   const errors=[],bad=[],external=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))bad.push([r.status(),new URL(r.url()).pathname]);});
   await page.route('**/*',r=>{if(new URL(r.request().url()).origin!==base){if(page.url().includes('/golf/'))external.push(r.request().url());return r.abort()}return r.continue()});
   await page.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
   await page.addInitScript(()=>{
    localStorage.setItem('bc-golf-practice-v1','{"ember-links":2}');
    for(const [k,v] of [['bc-golf-round-ember-v1','7'],['bc-golf-round-ember-v2-four','10'],['bc-golf-round-ember-v3-five','12'],['bc-golf-round-ember-v4-six','15'],['bc-golf-round-ember-v5-seven','19'],['bc-golf-round-ember-v6-eight','22']])localStorage.setItem(k,v);
   });
   const url=base+'/golf/?round=9&debug=1';
   const wait=(fn,arg=null,timeout=150000)=>page.waitForFunction(fn,arg,{timeout,polling:'raf'});
   const get=()=>page.evaluate(()=>__golfDebug()),tap=async id=>cfg.mobile?await page.locator(id).tap():await page.locator(id).click();
   const snap=async name=>page.screenshot({path:path.join(out,cfg.name+'-'+name+'.png')});
   const cityPose=()=>page.evaluate(()=>({p:__city.P.pos.toArray(),yaw:__city.input.yp.yaw,pitch:__city.input.yp.pitch,mode:__city.getMode()}));
   let start=null;
   if(cfg.name==='portrait'){
    await page.goto(base+'/?'+new URLSearchParams({golf:'1',round:'9',debug:'1',mode:'explore',pos:'104,5,.7',q:'low',noguide:'1',noenv:'1',live:'0',noaegis:'1',synccompile:'1',citysrv:base}),{waitUntil:'domcontentloaded',timeout:120000});
    await wait(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden');
    start=await cityPose();assert.equal(start.mode,'explore');
    await tap('#bcMoveGamesOpen');await page.locator('[data-game="golf-practice"]').scrollIntoViewIfNeeded();
    assert.match(await page.locator('[data-game="golf-practice"]').innerText(),/9-hole round/);await tap('[data-game="golf-practice"]');
    await page.waitForURL(u=>u.pathname.endsWith('/golf/')&&u.searchParams.get('round')==='9',{timeout:120000});
    const ticket=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bc_golf_return_v1')));assert.equal(ticket.city,'xrpl');assert.equal(new URL(ticket.href).searchParams.get('round'),'9');assert.equal(new URL(page.url()).searchParams.get('golfTrip'),ticket.trip);
    assert.ok(Math.hypot(...ticket.pose.p.map((x,i)=>x-start.p[i]))<.05);
   }else if(cfg.name==='desktop'){
    await page.goto(base+'/golf/?debug=1',{waitUntil:'domcontentloaded',timeout:120000});await wait(()=>window.__golfDebug?.().rig==='ready'&&__golfDebug().round===null);
    await page.locator('#roundFormat').selectOption('9');await page.waitForURL(u=>u.searchParams.get('round')==='9');
   }else await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000});
   bad.length=0; // City preview deliberately denies optional unrelated RPCs.
   await wait(()=>window.__golfDebug?.().rig==='ready'&&__golfDebug().renderCount>4);
   assert.equal((await get()).round.par,34);assert.equal(await page.locator('#roundFormat').inputValue(),'9');
   await tap('#swingMode');
   const holes=[];let gesture=null,waterCheck=null,layoutsNinth=[],gpu=[];
   async function shotUI(p,penalty=false){
    const [id,a,power,spin]=p,before=await get();
    await page.locator('#club').selectOption(id);
    if(id!=='putter')await page.locator('#spinMode').selectOption(spin);
    await page.locator('#fineAim').fill(String(a));await page.locator('#fineAim').press('Tab');
    await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
    const expected=before.state.strokes+(penalty?2:1);
    if(cfg.mobile)await tap('#swing');else await page.locator('#swing').press('Enter');
    await wait(n=>{const s=__golfDebug().state;return s.strokes>=n&&['ready','holed'].includes(s.phase)},expected);
    const d=await get();assert.equal(d.state.strokes,expected);assert.equal(d.state.contactCount,before.state.contactCount+1);
    assert.equal(d.state.shot.id,id);assert.equal(d.state.shot.power,power);assert.equal(d.state.shot.spin,spin);
    assert.ok(Math.abs(d.state.shot.angle-(bearing(before.state.ball,before.course.pin)+a))<.011);
    assert.equal(d.state.penalties,before.state.penalties+(penalty?1:0));
    return d;
   }
   async function boxes(){
    return page.evaluate(()=>{
     const r=id=>document.querySelector(id).getBoundingClientRect(), map=r('#holeMap'),field=r('#field'),control=r('#controls'),head=r('header'),ret=r('#return'),res=r('#result');
     const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
     const box=a=>({x:a.x,y:a.y,w:a.width,h:a.height});
     return {map:box(map),field:box(field),control:box(control),header:box(head),return:box(ret),result:box(res),mapControls:overlap(map,control),mapHeader:overlap(map,head),resultControls:overlap(res,control),viewport:[innerWidth,innerHeight],documentSize:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],resultOutside:res.width>0&&(res.x<-.1||res.right>innerWidth+.1||res.bottom>field.bottom+.1),scroll:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight};
    });
   }

   async function settledOffTeeMap(){
    const before=await get();assert.equal(before.course.hole,9);assert.equal(before.state.phase,'ready');assert.ok(before.state.strokes>=1);
    const shot=await page.evaluate(()=>({club:document.querySelector('#club').value,aim:Number(document.querySelector('#aim').value),power:Number(document.querySelector('#power').value),spin:document.querySelector('#spinMode').value}));
    const pred=predict(h,before.state,shot),metres=p=>Number(distance(before.state.ball,p).toFixed(1))+' m';
    const carry=shot.club==='putter'?'Roll only':pred.bounce?'Carry '+metres(pred.bounce):'Carry off map';
    const total=pred.water?'Water hazard':pred.out?'Out of bounds':'Total '+metres(pred.end);
    const expected=[carry,total,' '+shot.power+'% power.','Club: '+CLUBS.find(c=>c.id===shot.club).label+'.','Lie: '+mm.surfaceAt(before.state.ball.x,before.state.ball.z)+'.','Aim: '+shot.aim+'°.','Spin: '+shot.spin+'.'];
    const label=await page.locator('#holeMap').getAttribute('aria-label');
    await wait(e=>{const map=document.querySelector('#holeMap'),text=map.getAttribute('aria-label')||'';return map.getAttribute('aria-busy')==='false'&&e.every(x=>text.includes(x))},expected,20000);
    const settled=await page.locator('#holeMap').getAttribute('aria-label');
    assert.ok(!settled.includes('Lie: tee.'),'off-tee forecast must not use previous tee lie');
    const now=await get();assert.deepEqual(now.state.ball,before.state.ball);assert.equal(now.state.strokes,before.state.strokes);
    console.log(cfg.name,'settled actual off-tee map',JSON.stringify({ball:before.state.ball,shot,expected,settled,previous:label}));
    await snap('09-settled-off-tee-map');
   }
   for(let i=0;i<9;i++){
    await wait(n=>__golfDebug().course.hole===n&&__golfDebug().state.strokes===0,i+1);
    const tee=await get();let softwareFPS=null;
    if(i>=5){const t0=performance.now(),frames=tee.renderCount;await page.waitForTimeout(2200);softwareFPS=((await get()).renderCount-frames)/((performance.now()-t0)/1000);}
    gpu.push({hole:i+1,geometry:tee.gpuMemory,draws:tee.calls,triangles:tee.triangles,softwareFPS,art:tee.courseArt});
    let plan=ROUND9_PLAN[i],records=[];
    if(i===8){
     assert.equal(tee.course.id,h.id);assert.equal(tee.round.holes.length,8);
     // The ninth scene must stay within the actual
     // seven-hole resource scale; the existing world disposal must remain bounded.
     assert.ok(tee.triangles<gpu[6].triangles+2000);
     assert.ok(tee.calls<=gpu[6].draws+3);
     assert.ok(tee.gpuMemory.geometries<=gpu[6].geometry.geometries+3);
     assert.equal(tee.courseArt.textureBytes,524288);
     if(await page.locator('#holeMap').getAttribute('aria-expanded')!=='true')await tap('#holeMap');
     const entry=await boxes();layoutsNinth.push(entry);assert.equal(entry.mapControls,0);assert.equal(entry.mapHeader,0);assert.equal(entry.scroll,false,JSON.stringify(entry));
     async function forecast(p){
      const [id,a,power,spin]=p;
      await page.locator('#club').selectOption(id);await page.locator('#spinMode').selectOption(spin);
      await page.locator('#fineAim').fill(String(a));await page.locator('#fineAim').press('Tab');
      await page.locator('#finePower').fill(String(power));await page.locator('#finePower').press('Tab');
      const state=(await get()).state,preview=predict(h,state,{club:id,aim:a,power,spin}),meters=p=>Number(distance(state.ball,p).toFixed(1))+' m';
      const expected=['Carry '+meters(preview.bounce),preview.water?'Water hazard':'Total '+meters(preview.end),' '+power+'% power.','Aim: '+a+'°.','Spin: '+spin+'.'];
      await wait(e=>{const map=document.querySelector('#holeMap'),text=map.getAttribute('aria-label')||'';return map.getAttribute('aria-busy')==='false'&&e.every(x=>text.includes(x))},expected);
      return page.locator('#holeMap').getAttribute('aria-label');
     }
     const safe=await forecast(ALDER_SAFE[0]);assert.match(safe,/Finish on fairway/);await snap('09-tee-safe');
     const direct=await forecast(ALDER_DIRECT[0]);assert.match(direct,/Finish on fairway/);await snap('09-tee-direct');
     const hazard=await forecast(ALDER_WATER);assert.match(hazard,/Water hazard/);await snap('09-tee-trapped');
     console.log(cfg.name,'map',JSON.stringify({safe,direct,hazard,layout:entry}));
     if(cfg.name==='portrait'){
      // Real native finger trackball shot, never mutating the live game.
      // A read-only physics prediction chooses subsequent legal inputs.
      await forecast(ALDER_SAFE[0]);await tap('#swingMode');
      const r=await page.locator('#trackball').boundingBox();assert(r&&r.width>=74&&Math.abs(r.width-r.height)<1.5);
      const pts=[[.5,.35],[.5,.85],[.5,.59],[.5,.32],[.5,.10]];
      for(let j=0;j<pts.length;j++){
       await cdp.send('Input.dispatchTouchEvent',{type:j===0?'touchStart':'touchMove',touchPoints:[{x:r.x+pts[j][0]*r.width,y:r.y+pts[j][1]*r.height,id:1}]});
       if(j<pts.length-1)await page.waitForTimeout(j===0?60:26);
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(()=>__golfDebug().state.contactCount===1&&['ready','holed'].includes(__golfDebug().state.phase));
      const g=await get();gesture={shot:g.state.shot,state:g.state,round:g.round};assert.equal(g.state.shot.id,'driver');assert.ok(g.state.shot.power>1&&g.state.shot.power<=100);
      assert.equal(g.state.penalties,0);assert.ok(distance(g.state.ball,g.course.tee)>40);
      console.log(cfg.name,'genuine trackball drive',JSON.stringify(g.state.shot),JSON.stringify(g.state.ball));await snap('09-trackball');await settledOffTeeMap();
      records.push(g.state);await tap('#swingMode');plan=[];
      for(let n=0;n<7&&(await get()).state.phase!=='holed';n++){const p=choose((await get()).state);const d=await shotUI(p);records.push(d.state);console.log(cfg.name,'ninth native followup',p,d.state.phase,d.state.strokes);}
     }else if(cfg.name==='desktop')plan=ALDER_DIRECT;
     else {
      const before=await get(),d=await shotUI(ALDER_WATER,true);
      assert.deepEqual(d.state.ball,before.state.ball);assert.ok(d.state.shot.waterHazard);
      records.push(d.state);waterCheck=d.state;await snap('09-water-hazard');
     }
    }
    for(const p of plan){const d=await shotUI(p);records.push(d.state);if(i===8&&records.length===(cfg.name==='landscape'?2:1)){await snap('09-real-first-shot');await settledOffTeeMap();}}
    const d=await get();assert.equal(d.state.phase,'holed');assert.deepEqual([d.state.ball.x,d.state.ball.z],[d.course.pin.x,d.course.pin.z]);
    assert.equal(d.round.holes.length,i+1);assert.equal(d.round.holes[i].strokes,d.state.strokes);
    if(i<8)assert.equal(d.state.strokes,ROUND9_PLAN[i].length);
    holes.push({course:d.course,records,score:d.round});
    console.log(cfg.name,'hole',i+1,'strokes',d.state.strokes,'total',d.round.total,'render',d.calls,d.triangles,'gpu',JSON.stringify(d.gpuMemory));
    if(i<8){await tap('#restart');await wait(n=>__golfDebug().course.hole===n,i+2);await page.waitForTimeout(550);}
    else {
     assert.equal(d.round.complete,true);assert.equal(d.round.total,d.round.holes.reduce((n,r)=>n+r.strokes,0));
     if(cfg.name==='desktop')assert.equal(d.round.total,24);
     if(cfg.name==='landscape')assert.equal(d.round.total,27);
     assert.equal(await page.locator('#result .round-scorecard span').count(),9);const layout=await boxes();layoutsNinth.push(layout);assert.equal(layout.resultControls,0);assert.equal(layout.resultOutside,false);assert.equal(layout.scroll,false);
     assert.match(await page.locator('#result').innerText(),new RegExp('Round complete · '+d.round.total+' strokes'));await snap('09-round-complete');
     const storage=await page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(x=>x.startsWith('bc-golf-')).map(k=>[k,localStorage.getItem(k)])));
     assert.equal(storage['bc-golf-round-ember-v7-nine'],String(d.round.total));
     for(const [k,v] of [['bc-golf-round-ember-v1','7'],['bc-golf-round-ember-v2-four','10'],['bc-golf-round-ember-v3-five','12'],['bc-golf-round-ember-v4-six','15'],['bc-golf-round-ember-v5-seven','19'],['bc-golf-round-ember-v6-eight','22']])assert.equal(storage[k],v);
     assert.equal(JSON.parse(storage['bc-golf-practice-v1'])['ember-links'],2);
     assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);assert.deepEqual(external,[]);
     report.push({cfg,holes,gesture,waterCheck,gpu,layout:layoutsNinth,storage,errors,bad,external});
     fs.writeFileSync(path.join(out,cfg.name+'.json'),JSON.stringify(report.at(-1),null,2));
    }
   }
   if(start){
    await tap('#return');await page.waitForURL(u=>u.pathname==='/'&&(u.searchParams.get('round')==='9'||u.searchParams.has('golfReturn')),{timeout:120000});
    await wait(()=>window.__ready&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden');
    const ret=await cityPose();assert.equal(ret.mode,'explore');assert.ok(Math.hypot(...ret.p.map((v,i)=>v-start.p[i]))<.05);assert.ok(Math.abs(ret.yaw-start.yaw)<.01&&Math.abs(ret.pitch-start.pitch)<.01);
    assert.ok(await page.evaluate(()=>!sessionStorage.getItem('bc_golf_return_v1')&&!sessionStorage.getItem('bc_golf_city_return_v2')&&!new URL(location.href).searchParams.has('golfReturn')));assert.deepEqual(errors,[]);
    console.log('native exact City return',JSON.stringify({start,ret}));
   }
   await context.close();
  }
 }finally{await browser.close();}
 console.log('PASS native nine-hole rounds',report.map(x=>[x.cfg.name,x.holes.at(-1).score.total]));
})().catch(e=>{console.error(e);process.exitCode=1});

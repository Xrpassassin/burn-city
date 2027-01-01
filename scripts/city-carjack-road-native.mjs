// The actual local-city road prompt regression, not a mocked server response.
// Use a bounded initial passive approach beside a real naturally simulated car
// on a client-only avenue; its original rounded braking point is outside the
// matching room's canonical street footprint, so no Jack request should be possible.
// Run: node scripts/city-carjack-road-native.mjs http://127.0.0.1:8382 landscape
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin,view=process.argv[3]||'landscape';
assert.equal(new URL(origin).hostname,'127.0.0.1','isolated local server only');
assert.ok(['desktop','portrait','landscape'].includes(view),'known test viewport');
const mobile=view!=='desktop',viewport=mobile?(view==='portrait'?{width:390,height:844}:{width:568,height:320}):{width:960,height:640};
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser=await chromium.launch({...(executablePath?{executablePath}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const dir=process.env.CARJACK_ROAD_PROOF_DIR?join(process.env.CARJACK_ROAD_PROOF_DIR,view):await mkdtemp(join(tmpdir(),'carjack-road-native-'));
await mkdir(dir,{recursive:true});
const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const p=await ctx.newPage(),ev=[],err=[],report={view,viewport,ev,err};
p.on('pageerror',e=>err.push(e.message));
p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
  ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cj'||m.t==='wanted')ev.push(['recv',m]);}catch{}});
  ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cj')ev.push(['send',m]);}catch{}});
});
try{
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-157.53,44.44,-1.96',q:'low',noguide:'1',traffictest:'1',carjacktest:'1',traffichour:'17.5',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__carjack?.state()?.enabled&&window.__traffic.stats().streetFleet==='ready'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000,polling:100});
  report.layout=await p.evaluate(async mobile=>{
    const K=await import('/js/carjack-core.mjs'),T=await import('/js/traffic-core.mjs'),L=await import('/js/city-layout-core.mjs');
    const f=L.buildFightLayout(window.ECO),S=window.__traffic.sim();
    const distance=(x,z)=>Math.min(...f.streets.map(s=>T.distToStreet(s,x,z)));
    const eligible=a=>a.lane?.kind==='road'&&!a.commit&&!a.lc;
    // This regression tests the unsupported-only approach. Prove the fixture
    // has no supported alternative independently of the product selection;
    // a closer rejected car must not obscure another valid door.
    const supportedAt=pos=>S.cars.find(a=>{
      if(!eligible(a)||!K.jackable(a,pos))return false;
      const plan=S.holdPlan(a);
      return !!plan&&distance(+plan.x.toFixed(2),+plan.z.toFixed(2))<6;
    })?.i??null;
    window.__roadNativeProbe=()=>{
      const car=K.nearestJackable(S.cars,window.__city.P.pos,c=>c.lane?.kind==='road'&&!c.commit&&!c.lc),plan=car&&S.holdPlan(car);
      if(!plan)return null;
      const x=+plan.x.toFixed(2),z=+plan.z.toFixed(2);
      return {id:car.i,v:car.v,x,z,distance:distance(x,z),alternative:supportedAt(window.__city.P.pos),near:window.__carjack.nearest(),shown:window.__carjack.buttonShown,active:window.__cityWanted.active,held:!!car.jackHeld};
    };
    // Fixed scenery coordinates do not guarantee live vehicle traffic. Choose an
    // existing actual qualifying ambient car; do not hold, spawn, freeze, move,
    // retime or otherwise change traffic. Only the initial passive walker is
    // placed once at a legal existing road-side position, as the supported test.
    window.__roadNativePlace=()=>{
      const c=window.__city;
      if(window.__cityWanted.active||window.__traffic.loaners.active||window.__carjack.state().pending)throw Error('passive fixture only');
      const natural=window.__roadNativeProbe();
      if(natural?.distance>6.25&&natural.v<=6&&!natural.held&&natural.alternative===null)return {id:natural.id,kind:'already nearby',distance:natural.distance};
      const choices=S.cars.filter(a=>a.on&&a.lane?.kind==='road'&&!a.commit&&!a.lc&&!a.jackHeld&&a.v<=7).map(a=>{
        const plan=S.holdPlan(a);if(!plan)return null;
        const x=+plan.x.toFixed(2),z=+plan.z.toFixed(2),d=distance(x,z),door=K.doorPoint(a);
        if(d<=7||c.groundAt(door.x,door.z,.45)>=.3||Math.hypot(door.x,door.z)>=300||c.colliders.some(o=>o.h>.05&&Math.hypot(door.x-o.x,door.z-o.z)<o.r+.45))return null;
        const lead=Math.min(1.2,a.v*.18),place={x:door.x+Math.sin(door.yaw)*lead,z:door.z+Math.cos(door.yaw)*lead};
        if(supportedAt(place)!==null||K.nearestJackable(S.cars,place,eligible)!==a)return null;
        return {a,door,d,x,z,place};
      }).filter(Boolean).sort((a,b)=>a.a.v-b.a.v||b.d-a.d);
      if(!choices.length)return null;
      const {a,door,d,x,z,place}=choices[0],pos=c.P.pos;
      pos.set(place.x,0,place.z);c.P.vel.set(0,0,0);c.avatar.position.copy(pos);
      c.input.yp.yaw=Math.atan2(door.x-a.x,door.z-a.z);c.input.yp.pitch=.05;c.C.position.set(door.x,3,door.z);
      return {id:a.i,kind:'actual passive approach',distance:d,pose:pos.toArray(),car:{x:a.x,z:a.z,v:a.v},stop:[x,z]};
    };
    window.__roadNativeInput=[];
    addEventListener(mobile?'pointerdown':'keydown',e=>{
      if(mobile?e.pointerType!=='touch':e.code!=='KeyJ')return;
      window.__roadNativeInput.push({trusted:e.isTrusted,kind:mobile?e.pointerType:e.code,probe:window.__roadNativeProbe()});
    },{capture:true});
    return {version:f.v,room:window.__cityWanted.layoutV,scene:window.__cityScene,position:window.__city.P.pos.toArray()};
  },mobile);
  assert.equal(report.layout.scene,'xrpl','matching XRPL room');
  assert.equal(report.layout.version,report.layout.room,'actual current client and room layout version match');
  // At most three passive approach selections before ANY genuine input.
  // Once the actual unsupported raw target is live, never retry the input.
  report.fixtures=[];
  const deadline=Date.now()+90000;
  for(let i=0;i<3&&Date.now()<deadline;i++){
    const h=await p.waitForFunction(()=>window.__roadNativePlace(),null,{timeout:Math.max(1000,deadline-Date.now()),polling:150});
    const fixture=await h.jsonValue();await h.dispose();report.fixtures.push(fixture);
    try{
      await p.waitForFunction(id=>{const s=window.__roadNativeProbe();return s&&s.id===id&&s.distance>6.25&&s.v<=7&&!s.held&&s.alternative===null;},fixture.id,{timeout:6000,polling:50});
      report.approach=await p.evaluate(()=>window.__roadNativeProbe());break;
    }catch(e){if(i===2||Date.now()>=deadline)throw e;}
  }
  assert.ok(report.approach,'actual unsupported target remained nearby before input');
  assert.ok(report.approach.distance>6.25&&!report.approach.active,'a real unsupported ambient braking point while passive');
  assert.equal(report.approach.alternative,null,'no reachable supported door at the unsupported-only approach');
  assert.equal(report.approach.near,null,'ordinary contextual lookup excludes the known unsupported stop');
  assert.equal(report.approach.shown,false,'no misleading visible Jack prompt');
  // These are the previous genuine phone prompt centers from the independently
  // recorded before comparison. After suppression there is no button box.
  if(mobile){const old=view==='landscape'?[369,187]:[265,631];await p.touchscreen.tap(...old);}
  else await p.keyboard.press('KeyJ');
  await p.waitForTimeout(1200);
  report.input=await p.evaluate(()=>window.__roadNativeInput[0]);
  assert.ok(report.input?.trusted&&report.input.kind===(mobile?'touch':'KeyJ'),'ordinary real input');
  assert.ok(report.input.probe?.distance>6&&!report.input.probe.held,'an unsupported natural approach remains at actual input');
  assert.equal(report.input.probe.id,report.approach.id,'actual native input sees the same real traffic car');
  assert.equal(report.input.probe.alternative,null,'no supported alternative at the actual native action');
  assert.equal(report.input.probe.near,null);assert.equal(report.input.probe.shown,false);
  report.final=await p.evaluate(()=>({state:window.__carjack.state(),wanted:window.__cityWanted.active,position:window.__city.P.pos.toArray()}));
  assert.equal(report.final.state.stats.requests,0,'no Jack request sent');
  assert.equal(report.final.state.stats.granted,0);assert.equal(report.final.state.stats.denied,0);
  assert.ok(!report.final.wanted&&!report.final.state.pending,'player remains safely passive');
  assert.deepEqual(ev.filter(([_,m])=>m.t==='cj'),[],'no carjack wire messages');
  assert.deepEqual(err,[]);
  await p.screenshot({path:join(dir,'unsupported-road.png')});
  console.log('PASS actual unsupported-road approach and trusted no-request action',JSON.stringify(report));
}catch(e){report.error=e.stack;console.error(e);try{await p.screenshot({path:join(dir,'failure.png')});}catch{}}
finally{await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));await browser.close();}
if(report.error)process.exitCode=1;

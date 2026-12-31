// Actual live client/room code, ordinary native Jack, actual owner socket
// loss during an occupied vehicle's normal initial entry, independent real
// browser peer receives the room's authoritative parked car. No forced mode,
// freeze, fake receipt, altered authority or car/actor state.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8687').origin,baseline=process.env.INITIAL_JACK_BASELINE==='1',view=process.env.INITIAL_JACK_VIEW;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function poll(fn,what,timeout=20000){const until=Date.now()+timeout;while(Date.now()<until){const value=fn();if(value)return value;await pause(50);}assert.fail(what);}
async function createClient(width,height,touch){
 const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:.65,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await ctx.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 const page=await ctx.newPage(),wire=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
 page.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{
  try{const m=JSON.parse(payload);if(['w','s','cj'].includes(m.t))wire.push(m);if(wire.length>1500)wire.shift();}catch{}
 });});
 return {ctx,page,wire,errors};
}
const ready=page=>page.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__carjack?.state()?.enabled&&window.__traffic.stats().streetFleet==='ready'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000,polling:100});
const jump=page=>page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'0,42,0',q:'low',noguide:'1',traffictest:'1',carjacktest:'1',traffichour:'17.5',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true]].filter(([w,h])=>!view||view===w+'x'+h)){
  const observer=await createClient(640,420,false),owner=await createClient(width,height,touch),p=owner.page;
  try{
   await jump(observer.page);await ready(observer.page);await jump(p);await ready(p);
   const peerId=await observer.page.evaluate(()=>window.__cityCurbCars.self),oldId=await p.evaluate(()=>window.__cityCurbCars.self);
   assert.notEqual(peerId,oldId);
   // Use a real natural eligible ambient car, matching canonical street
   // geometry. Place only the initial passive player at its existing safe
   // walk-up through the normal City destination helper, not the vehicle.
   await p.waitForFunction(async()=>{
    const K=await import('/js/carjack-core.mjs'),T=await import('/js/traffic-core.mjs'),L=await import('/js/city-layout-core.mjs'),S=window.__traffic.sim(),c=window.__city;
    if(!S||window.__cityWanted.active||window.__traffic.loaners.active||window.__carjack.state().pending)return false;
    const f=L.buildFightLayout(window.ECO);if(f.v!==window.__cityWanted.layoutV)return false;
    const eligible=a=>a.on&&a.v<=5.5&&a.lane?.kind==='road'&&!a.commit&&!a.lc&&!a.jackHeld;
    const options=S.cars.filter(eligible).map(a=>{const plan=S.holdPlan(a),d=K.doorPoint(a);if(!plan||c.groundAt(d.x,d.z,.45)>=.3||Math.hypot(d.x,d.z)>=300||c.colliders.some(o=>o.h>.05&&Math.hypot(d.x-o.x,d.z-o.z)<o.r+.5))return null;
     const road=Math.min(...f.streets.map(s=>T.distToStreet(s,+plan.x.toFixed(2),+plan.z.toFixed(2))));if(road>=5.5)return null;
     const lead=Math.min(1.1,a.v*.2);return {a,d,road,x:d.x+Math.sin(d.yaw)*lead,z:d.z+Math.cos(d.yaw)*lead};}).filter(Boolean).sort((a,b)=>a.a.v-b.a.v);
    if(!options.length)return false;
    const {a,d,road,x,z}=options[0];
    if(!window.__walkTo(x,z,{x:a.x,z:a.z}))return false;
    window.__initialJackApproach={id:a.i,v:a.v,road,car:[a.x,a.z],door:d,pose:c.P.pos.toArray()};return true;
   },null,{timeout:90000,polling:200});
   const approach=await p.evaluate(()=>window.__initialJackApproach);
   assert.ok(approach.road<5.5);
   await p.waitForFunction(()=>window.__carjack.nearest()?.kind==='traffic'&&window.__carjack.buttonShown&&window.__city.P.onGround&&!window.__cityWanted.active,null,{timeout:8000,polling:50});
   console.log(width+'x'+height+' real passive approach',JSON.stringify(approach));
   // Watch the actual completed City frame. Close the real transport while
   // the first occupied jack scene still owns an unfinished visual entry.
   await p.evaluate(()=>{
    const c=window.__city,ws=window.__cityNet.ws;window.__initialCancel={};
    const capture=()=>({pos:c.P.pos.toArray(),vel:c.P.vel.toArray(),avatar:c.avatar.visible,active:window.__traffic.loaners.active,wanted:window.__cityWanted.active,state:window.__carjack.state(),self:window.__cityCurbCars?.self??null,draws:c.R.info.render.calls});
    const proof=window.__initialCancel;
    const onInput=e=>{if(e.isTrusted&&(e.code==='KeyJ'||e.target?.closest('#carjackBtn')&&e.type==='pointerdown'))proof.input={pos:c.P.pos.toArray(),type:e.type,trusted:true};};
    addEventListener('keydown',onInput,true);addEventListener('pointerdown',onInput,true);
    window.__preRender.push(()=>{if(proof.before)return;const s=window.__carjack.state().scenes.find(s=>s.mine&&s.mode!=='empty'&&!s.done);
     if(!s||s.t<.08)return;
     proof.before=capture();proof.scene=s;ws.addEventListener('close',()=>proof.after=capture(),{once:true});ws.close(1000,'local native occupied-entry interruption');});
   });
   if(touch){const b=await p.locator('#carjackBtn').boundingBox();assert.ok(b&&b.width>=44&&b.height>=44);const pt={x:b.x+b.width/2,y:b.y+b.height/2};assert.ok(await p.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#carjackBtn'),pt));await p.touchscreen.tap(pt.x,pt.y);}
   else await p.keyboard.press('KeyJ');
   await p.waitForFunction(()=>window.__initialCancel.after,null,{timeout:20000,polling:25});
   const proof=await p.evaluate(()=>window.__initialCancel);
   assert.ok(proof.input.trusted&&proof.before.state.enabled&&proof.before.wanted&&!proof.before.active&&proof.after.draws>0);
   assert.ok(proof.scene.mode!=='empty'&&!proof.scene.done&&proof.scene.t>=.08);
   assert.equal(proof.before.state.cars.find(r=>r.id===proof.scene.id).driver,oldId);
   const grant=await poll(()=>observer.wire.find(m=>m.t==='cj'&&m.op==='jack'&&m.id===proof.scene.id&&m.by===oldId),'separate actual browser received real occupied theft');
   assert.equal(grant.mode,proof.scene.mode);
   const released=await poll(()=>observer.wire.flatMap(m=>m.t==='s'?m.cj??[]:[]).find(row=>row[0]===grant.id&&row[1]===0&&row[7]===1),'room authoritatively parks car after actual disconnect');
   assert.equal(proof.after.state.enabled,false);assert.equal(proof.after.active,false);assert.equal(proof.after.state.cars.length,0);assert.equal(proof.after.wanted,false);
   const oldScene=proof.after.state.scenes.find(s=>s.id===grant.id);
   if(baseline){assert.ok(oldScene&&!oldScene.done,'reproduce stale unfinished occupied entry after actual connection close');}
   else{
    assert.ok(oldScene?.done&&!oldScene.actor,'cancel and release old occupied presentation on authoritative loss');
    assert.ok(Math.hypot(proof.after.pos[0]-proof.input.pos[0],proof.after.pos[2]-proof.input.pos[2])<.2,'restore actual original walk-up, not old car seat');
    assert.ok(proof.after.avatar&&proof.after.vel.every(v=>Math.abs(v)<1e-6));
   }
   // Actual separate browser sees the authoritative parked row in its own
   // current car map, not just a fabricated observer socket or server receipt.
   await observer.page.waitForFunction(id=>window.__carjack.state().cars.some(r=>r.id===id&&r.driver===0&&r.parked),grant.id,{timeout:20000,polling:100});
   const peer=await observer.page.evaluate(id=>({car:window.__carjack.state().cars.find(r=>r.id===id),draws:window.__city.R.info.render.calls,self:window.__cityCurbCars.self,active:window.__cityWanted.active}),grant.id);
   assert.equal(peer.self,peerId);assert.ok(peer.draws>0&&!peer.active);
   if(!baseline){
    // Fresh actual welcome; old scene never gets to finishSeat or blocks
    // the next ordinary parked-car interaction.
    await p.waitForFunction(id=>window.__cityNet.ws?.readyState===1&&window.__cityCurbCars?.self!==id&&window.__cityCarjack?.enabled,oldId,{timeout:45000,polling:100});
    await p.waitForFunction(id=>window.__carjack.state().cars.some(r=>r.id===id&&r.driver===0&&r.parked)&&!window.__carjack.state().scenes.some(s=>s.id===id&&!s.done),grant.id,{timeout:20000,polling:100});
    const rejoin=await p.evaluate(()=>({pos:window.__city.P.pos.toArray(),near:window.__carjack.nearest(),active:window.__traffic.loaners.active,wanted:window.__cityWanted.active,avatar:window.__city.avatar.visible,state:window.__carjack.state()}));
    assert.ok(!rejoin.active&&!rejoin.wanted&&rejoin.avatar&&rejoin.state.rigs?.busy===0);
    assert.ok(Math.hypot(rejoin.pos[0]-proof.input.pos[0],rejoin.pos[2]-proof.input.pos[2])<.2);
    console.log(width+'x'+height+' fresh browser city rejoined',JSON.stringify({pos:rejoin.pos,near:rejoin.near,active:rejoin.active,wanted:rejoin.wanted,old:rejoin.state.scenes.filter(s=>s.id===grant.id)}));
   }
   assert.deepEqual(owner.errors,[]);assert.deepEqual(observer.errors,[]);
   console.log(width+'x'+height+' '+(baseline?'REPRODUCED stale occupied carjack scene':'PASS occupied cancellation and room parked recovery')+' '+JSON.stringify({input:proof.input,before:proof.before,scene:proof.scene,after:proof.after,grant,released,peer}));
  }catch(e){console.log(width+'x'+height+' diagnosis',JSON.stringify(await p.evaluate(()=>({proof:window.__initialCancel,state:window.__carjack?.state(),pos:window.__city?.P?.pos.toArray(),near:window.__carjack?.nearest?.()})).catch(()=>null)),JSON.stringify(owner.wire.filter(m=>m.t==='cj')),JSON.stringify(observer.wire.filter(m=>m.t==='cj')));throw e;}
  finally{await owner.ctx.close();await observer.ctx.close();}
 }
}finally{await browser.close();}

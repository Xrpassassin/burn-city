import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
const at = Date.UTC(2026,11,11,21);
const id = 'burn-drift:' + at;
try {
  for (const [width,height,touch] of [[1000,720,false],[390,844,true]]) {
    const ctx = await browser.newContext({ viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block',reducedMotion:touch?'reduce':'no-preference' });
    let polls=0,post=0, orbitFixture=false;const faults=[];
    await ctx.route('**/*', r => {
      const url = new URL(r.request().url());
      if (url.origin !== base) return r.abort();
      if (url.pathname === '/api/space/gof/cinder') {
        polls++;
        if (r.request().method() !== 'GET') post++;
        return r.fulfill({ json:{ ok:true,serverTime:at+(orbitFixture?0:1700),scene:{ id,at,until:at+46000,lanes:[{name:"BURN",rate:966364,ledger:108923136},{name:"IMM",rate:1000000,ledger:108923136}] } } });
      }
      if (url.pathname.startsWith('/api/')) return r.fulfill({ status:404,json:{} });
      return r.continue();
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => faults.push(e.message));
    p.on('console', e => { if (/Shader Error|VALIDATE_STATUS/.test(e.text())) faults.push(e.text()); });
    const url=base+'/?mode=explore&pos=225,-590,0&q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0';
    const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:65000});
    try {
      if (!touch) {
        await p.goto(url, { waitUntil:'domcontentloaded' });
        await wait(()=>window.__ready&&window.__citySpace?.ready);
        await wait(()=>window.__citySpace.cinder?.()?.model && window.__citySpace.cinder().landmark);
        assert.equal(await p.evaluate(()=>window.__city.S.getObjectsByProperty('name','Cinder Battery · Airport').length),1);
        assert.equal(polls,0,'ordinary airport does not poll before the pilot is enabled');
        assert.equal(await p.evaluate(()=>window.__citySpace.cinder().allocated),false,'ordinary airport does not allocate a sky effect pool');
      }
      await p.goto(url+'&cinder=1', { waitUntil:'domcontentloaded' });
      const street = await (await wait(() => {
        const a=window.__citySpace?.cinder?.();
        return a?.last?.view==='street' && a.last.index===0 && a.visible && a.last;
      })).jsonValue();
      assert.equal(street.id,id);
      assert.equal(await p.locator('#bcCinderAssist').count(),0,'no street interaction');
      assert.equal(await p.locator('#bcCinderChallenge').count(),0,'no city provocation on foot');
      await wait(()=>window.__citySpace?.ready && window.__citySpace.cinder().model);
      assert.equal(await p.evaluate(()=>window.__city.S.getObjectsByProperty('name','Cinder Batteries').length),1,'one effect pool');
      if (!touch) {
        const sink = await p.evaluate(async ({at,id}) => {
          const { createCinderBatteries } = await import('/js/cinder-batteries.mjs');
          const THREE = await import('three');
          const parent = new THREE.Group(), n=window.__city.N.IMM;
          let t = 0;
          const render=createCinderBatteries({THREE, parent, orbitalLayer:1, ground:{x:0,y:0,z:0}, orbit:{x:0,y:0,z:0},
            districtPos:() => ({x:n.pos.x,y:110,z:n.pos.z}), clock:() => t,
            fetchCue:async () => ({ok:true,json:async()=>({serverTime:at+4200,scene:{id,at,until:at+46000,lanes:[
              {name:'BURN',rate:966364},{name:'IMM',rate:1000000}]}})})});
          render.frame('street');
          // Flush the two async fixture operations before advancing the authored beat.
          await Promise.resolve();
          await Promise.resolve();
          t=1500; render.frame('street');
          const fx=parent.getObjectByName('Cinder Batteries');
          const station=parent.getObjectByName('Cinder Battery · Airport');
          return { station: [station.position.x,station.position.y,station.position.z],x:fx.position.x,z:fx.position.z,
            tx:n.pos.x,tz:n.pos.z,glow:fx.children[0].visible };
        },{at,id});
        assert.deepEqual([sink.x,sink.z],[sink.tx,sink.tz],'sink is over its own tower');
        assert.deepEqual(sink.station,[0,0,0],'airport stays in place during an absorption wave');
        assert.equal(sink.glow,true,'confirmed clearing shows an absorption glow');
      }
      // Two actual renderers: pilot submits on touch/desktop; street viewer receives only the shared cue.
      const shared = await p.evaluate(async ({at,id,touch}) => {
        const { createCinderBatteries } = await import('/js/cinder-batteries.mjs');
        const THREE = await import('three');
        let time=0, beat=null, sends=0;
        const warnings=[];
        const cue=()=>({id,at,until:at+46000,sharedAssist:true,assistRound:0,assistBeat:beat,
          lanes:[{name:'BURN',rate:0,ledger:108923136}]});
        const fetchCue=async()=>({ok:true,json:async()=>({serverTime:at+time,scene:cue()})});
        const flush=async()=>{for(let i=0;i<8;i++) await Promise.resolve();};
        const origin={x:0,y:0,z:0};
        const create=extra=>createCinderBatteries({THREE,parent:new THREE.Group(),orbitalLayer:1,ground:origin,
          orbit:origin,clock:()=>time,fetchCue,...extra});
        const pilot=create({sendAssist:async body=>{if(body.id!==id||body.round!==0)throw Error('bad wave');
          sends++; beat=2; return {ok:true,scene:cue()};}});
        const street=create({notify:t=>warnings.push(t)});
        pilot.frame('orbit',true); street.frame('street'); await flush();
        pilot.frame('orbit',true);
        const button=document.querySelector('#bcCinderAssist');
        if (!button || button.hidden) throw Error('shared pilot button not visible');
        button.click(); await flush();
        time=1020; street.frame('street'); await flush(); street.frame('street');
        time=8150; // countdown crossed; both use same snapshot before the next poll
        street.frame('street'); pilot.frame('orbit',true);
        const result={sends,warning:warnings.some(w=>w.includes('termination imminent')),street:street.stats().last,pilot:pilot.stats().last};
        await flush();
        button.remove(); // Do not affect the route's original preview controls.
        return result;
      },{at,id,touch});
      assert.equal(shared.sends,1);
      assert.ok(shared.warning);
      assert.equal(shared.street.guided,true); assert.equal(shared.pilot.guided,true);
      assert.equal(shared.street.index,shared.pilot.index);
      if (touch) {
        assert.ok(await p.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})));
        await wait(()=>window.__citySpace.roam.toSpace());
        await wait(()=>window.__citySpace.roam.state().stage==='space');
        await p.keyboard.down('x');
        assert.ok(await p.evaluate(()=>window.__citySpace.roam.at(-125,-1040,310,0,-.3)));
        await wait(()=>window.__citySpace.roam.state().local?.speed < 5);
        assert.ok(await p.evaluate(()=>Math.abs(window.__citySpace.roam.state().local.z - 310) < 300),'holding position near BURN City');
        orbitFixture=true;
        const terminate = p.getByRole('button',{name:'Terminate orbital debris'});
        try { await terminate.waitFor({state:'visible',timeout:34000}); } catch (e) {
          console.error(await p.evaluate(()=>({ship:window.__citySpace.roam.state(),cue:window.__citySpace.cinder()})));
          throw e;
        }
        const box=await terminate.boundingBox();
        assert.ok(box.height>=44 && box.x>=0 && box.x+box.width<=width,'touch target fits');
        const before=polls;
        await p.touchscreen.tap(box.x + box.width/2, box.y + box.height/2);
        await terminate.waitFor({state:'hidden',timeout:3000});
        assert.equal(polls,before,'interaction did not request new sky data');
        const orbital = await (await wait(() => {
          const a=window.__citySpace.cinder();
          return a?.last?.view==='orbit' && a.last.guided && a.visible && a.last;
        })).jsonValue();
        await p.keyboard.up('x');
        assert.equal(orbital.id,street.id);
        assert.equal(orbital.kind,'debris');
        if (orbital.index===0) for (const key of ['district','rate','cleared']) assert.equal(orbital[key],street[key],key);
        assert.equal(await p.evaluate(()=>window.__city.S.getObjectsByProperty('name','Cinder Batteries').length),1,'reuse same pool in orbit');
        assert.equal(await p.evaluate(()=>window.__citySpace.cinder().landmark),false,'street landmark is hidden in orbit');
      }
      if (!touch) {
        assert.ok(await p.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})));
        await wait(()=>window.__citySpace.roam.toSpace());
        await wait(()=>window.__citySpace.roam.state().stage==='space');
      }
      await p.keyboard.down('x');
      const dc=touch ? await ctx.newCDPSession(p) : null;
      const pose=(toward=true)=>p.evaluate(aim=>window.__citySpace.roam.at(0,-1040,310,aim?0:Math.PI,aim?Math.atan2(-230,310):0),toward);
      const phase=(expected)=>wait(x=>window.__citySpace.cinder().challenge===x,expected);
      const start=async ()=>{
        if (!touch) return p.keyboard.down('f');
        const fire=p.locator('#bcSw .wpn .fire');
        await fire.waitFor({state:'visible',timeout:8000});
        const {x,y,width,height}=await fire.boundingBox();
        await dc.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
      };
      const stop=()=>touch?dc.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):p.keyboard.up('f');
      const onHUD=p.locator('#bcCinderChallenge');
      const fireOne=async()=>{
        const n=await p.evaluate(()=>window.__citySpace.war.stats().shots);
        await start();
        await wait(shots=>window.__citySpace.war.stats().shots>shots,n);
        await stop();
      };
      try {
        await pose(false);
        await wait(()=>window.__citySpace.war?.stats().flying);
        assert.equal(await onHUD.count(),0,'ordinary orbit has no provocation control');
        await fireOne();
        await p.waitForTimeout(850); // game clock: let the ordinary bolt travel well past the beacon distance
        assert.equal(await p.evaluate(()=>window.__citySpace.cinder().challenge),'idle','fire away does not engage tower');
        await pose();
        await fireOne();
        await phase('warning');
        assert.match(await onHUD.textContent(), /TOWER CONTROL: Cease fire and break off/);
        await p.evaluate(()=>window.__citySpace.roam.at(0,300,4400,0,0));
        await onHUD.waitFor({state:'hidden',timeout:4000});
        await phase('idle');

        await pose();
        const pilotBefore=await p.evaluate(()=>window.__citySpace.war.stats());
        await start();
        try {
          await phase('warning');
          await wait(()=>window.__citySpace.roam.state().local.y>0 && window.__citySpace.roam.state().local.z<0);
        } finally { await stop(); }
        const pilotAfter=await p.evaluate(()=>window.__citySpace.war.stats());
        for(const key of ['player','credits','kills','xp','ship']) assert.deepEqual(pilotAfter[key],pilotBefore[key],key);
      } finally { await p.keyboard.up('x'); }
      assert.ok(polls>=1 && polls<=5,'bounded reads');
      assert.equal(post,0);
      assert.deepEqual(faults,[]);
      console.log(width+'×'+height+': loaded CC0 emitter, canonical beat'+(touch?', actual city-to-orbit transition matched street outcome':', district-specific absorption over the IMM tower')+', idle without opt-in');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

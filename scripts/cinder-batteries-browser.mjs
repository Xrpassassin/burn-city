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
    const url=base+'/?q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0';
    const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:65000});
    try {
      if (!touch) {
        await p.goto(url, { waitUntil:'domcontentloaded' });
        await wait(()=>window.__ready&&window.__citySpace?.ready);
        assert.equal(polls,0,'standard city does not poll before the pilot is enabled');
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
          return { emitter:fx.children[0].visible,x:fx.position.x,z:fx.position.z,
            tx:n.pos.x,tz:n.pos.z,glow:fx.children[1].visible };
        },{at,id});
        assert.deepEqual([sink.x,sink.z],[sink.tx,sink.tz],'sink is over its own tower');
        assert.equal(sink.emitter,false,'absorption is not the airport effect');
        assert.equal(sink.glow,true,'confirmed clearing shows an absorption glow');
      }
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
        const dare=p.getByRole('button',{name:'Provoke city defenses'});
        const st=p.locator('#bcCinderChallenge [role=status]');
        await dare.tap({timeout:6000});
        assert.match(await st.textContent(), /CITY DEFENSE/);
        const release=p.getByRole('button',{name:'Break off'});
        const widthCheck=await release.boundingBox();
        assert.ok(widthCheck.height>=44);
        await release.tap({timeout:3000});
        await dare.waitFor({timeout:3000});
        await dare.tap({timeout:6000});
        await wait(()=>window.__citySpace.cinder().challenge==='repelled');
        assert.match(await st.textContent(), /boost recovering/);
        await dare.waitFor({timeout:9000});
        assert.equal(await p.evaluate(()=>window.__citySpace.cinder().challenge),'idle');
        await dare.tap({timeout:5000});
        await p.evaluate(()=>window.__citySpace.roam.at(-125,-1040,4400,0,-.3));
        await p.locator('#bcCinderChallenge').waitFor({state:'hidden',timeout:4000});
        assert.equal(await p.evaluate(()=>window.__citySpace.cinder().challenge),'idle');
        await p.keyboard.up('x');
        assert.equal(orbital.id,street.id);
        assert.equal(orbital.kind,'debris');
        if (orbital.index===0) for (const key of ['district','rate','cleared']) assert.equal(orbital[key],street[key],key);
        assert.equal(await p.evaluate(()=>window.__city.S.getObjectsByProperty('name','Cinder Batteries').length),1,'reuse same pool in orbit');
      }
      assert.ok(polls>=1 && polls<=4,'bounded reads');
      assert.equal(post,0);
      assert.deepEqual(faults,[]);
      console.log(width+'×'+height+': loaded CC0 emitter, canonical beat'+(touch?', actual city-to-orbit transition matched street outcome':', district-specific absorption over the IMM tower')+', idle without opt-in');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

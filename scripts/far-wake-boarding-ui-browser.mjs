import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  for (const mobile of [false,true]) {
    const ctx = await browser.newContext({ viewport:mobile?{width:390,height:844}:{width:1280,height:800}, hasTouch:mobile,isMobile:mobile });
    try {
      const page=await ctx.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/boarding-test.html*',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}canvas{display:block}body.bc-cap-in #bcSpaceHud{display:none}</style>
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script>
<div id="bcSpaceHud"><div id="bcSpPilot"><div id="bcSpStick"></div><input id="bcSpThrottle" type="range" value="55"><select id="bcSpWaypoint"></select><button id="bcSpDock"></button><span id="bcSpCue"></span><div class="pilot-power"><div></div></div></div></div>
<script type="module">
import * as T from 'three';
import {createCapitalBattle} from '/space/capital-battle.mjs';
import {capitalPose} from '/space/capital-core.mjs';
import {installPilot} from '/js/city-space-pilot.mjs';
const R=new T.WebGLRenderer(), S=new T.Scene(), C=new T.PerspectiveCamera(72,innerWidth/innerHeight,.1,10000), parent=new T.Group();
R.setSize(innerWidth,innerHeight);document.body.append(R.domElement);S.add(parent);C.layers.set(5);window.pilot=installPilot(document.querySelector('#bcSpaceHud'));
S.add(new T.HemisphereLight(0xffffff,0xaabbee,3));S.children.at(-1).layers.enable(5);
let f={...capitalPose('burn-drift'),speed:0,yaw:0,pitch:0}, t=performance.now();
const battle=createCapitalBattle({city:{R,S,C,MOBILE:${mobile},TIER:'low'},war:{ev:{despawn(){}}},layer:5,parent,roam:{root:parent},system:()=> 'burn',say(){},op:async()=>({}),setFlight:x=>{f=x},getFlight:()=>f,fwar:()=>null,gofView:()=>({faction:'corsairs'})});
battle.jump('board',{sector:'burn-drift'});
window.battle=battle;window.cam=C; window.fixture=true;
const frame=n=>{requestAnimationFrame(frame);const dt=Math.min(.05,(n-t)/1000);t=n;battle.frame(dt,f);
  for (const fn of window.__preRender||[]) fn(dt,n/1000);
  R.render(S,C);
};
requestAnimationFrame(frame);
</script>`}));
      await page.goto(origin+'/boarding-test.html?capshiptest=1&cutscenes=0');
      await page.waitForFunction(()=>window.battle?.ship('burn-drift'),null,{timeout:35000});
      await page.evaluate(()=>window.battle.tp('burn-drift','hangar'));
      await page.waitForFunction(()=>window.battle.prompts().some(x=>x.action==='gof-cap-board'),null,{timeout:35000});
      // Call the same action dispatcher as the orbit prompt with the available prompt.
      await page.evaluate(()=>window.battle.act(window.battle.prompts().find(x=>x.action==='gof-cap-board')));
      await page.waitForFunction(()=>window.__capInterior?.stats().active,null,{timeout:35000});
      const after = () => page.evaluate(()=>({ ...window.__capInterior.stats(), fov:window.cam.fov, optic:document.querySelector('#bcFps .scope').dataset.optic||'', t:window.__capInterior.world().t }));
      await page.waitForFunction(()=>window.__capInterior.weaponPose().visible && window.__capInterior.weaponPose().raise < .01);
      // Verify a real control triggers the visual recharge, rather than deriving its amount in the test.
      await page.evaluate(()=>window.__capInterior.world().player.aim.ammo--);
      if (mobile) await page.locator('#bcCapIn button.reload').tap(); else await page.keyboard.press('r');
      await page.waitForFunction(()=>window.__capInterior.weaponPose().load>.6);
      await page.waitForFunction(()=>window.__capInterior.weaponPose().load<.01 && !window.__capInterior.world().player.aim.reload);
      await page.evaluate(()=>{
        const w=window.__capInterior.world();
        // Put a pickup inside interaction range. The regular E/use dispatch performs the swap.
        w.drops.push({id:999, x:w.player.x, z:w.player.z, weapon:'pistol', t:w.t});
      });
      await page.locator('#bcCapIn button.use').waitFor();
      if (mobile) await page.locator('#bcCapIn button.use').tap(); else await page.keyboard.press('e');
      await page.waitForFunction(()=>{const p=window.__capInterior.weaponPose(); return p.model==='plasma-pistol' && p.raise>0;});
      await page.waitForFunction(()=>window.__capInterior.weaponPose().raise===0);
      await page.evaluate(async()=>{const A=await import('/space/boarding-gunplay.mjs');window.__capInterior.world().player.aim=A.newAim('rifle');});
      const initial=await after();
      if (mobile) {
        const stick=page.locator('#bcCapIn .stick');
        const b=await stick.boundingBox(); assert.ok(b,'visible thumb stick');
        const cdp=await ctx.newCDPSession(page), x=Math.round(b.x+b.width*.5), y=Math.round(b.y+b.height*.5);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-62,id:1}]});
        await page.waitForFunction(z=>window.__capInterior?.stats().z<z-1,initial.z);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        await page.keyboard.down('w');
        await page.waitForFunction(z=>window.__capInterior?.stats().z<z-1,initial.z);
        assert.equal(await page.evaluate(()=>window.pilot.read().y),0,'flight steering does not receive onboard movement');
        await page.keyboard.up('w');
      }
      const released=await after();
      await page.waitForFunction(t=>window.__capInterior.world().t>t+.25,released.t);
      assert.ok(Math.abs((await after()).z-released.z)<=.5,'movement stops after release');
      // An exterior status refresh can go missing after the ship is boarded.
      // Deck simulation and controls must still tick while that view is absent.
      await page.evaluate(()=>window.battle.jump(null));
      await page.waitForFunction(t=>window.__capInterior.world().t>t+.5,released.t);
      const toggle = () => mobile ? page.locator('#bcCapIn button.ads').tap() : page.keyboard.press('q');
      await toggle();
      const checkOptic = (optic,fov) => page.waitForFunction(({optic,fov})=>window.cam.fov<=fov&&document.querySelector('#bcFps .scope').dataset.optic===optic,{optic,fov});
      await checkOptic('dot',50.1);
      assert.equal(await page.locator('#bcCapIn button.ads').getAttribute('aria-pressed'),'true');
      // The same aim input displays appropriate optics rather than reusing the starter reticle.
      await page.evaluate(async()=>{const A=await import('/space/boarding-gunplay.mjs');window.__capInterior.world().player.aim=A.newAim('carbine');});
      await checkOptic('acog',18.1);
      await page.evaluate(async()=>{const A=await import('/space/boarding-gunplay.mjs');window.__capInterior.world().player.aim=A.newAim('marksman');});
      await checkOptic('scope',8.1);
      await toggle();
      await page.waitForFunction(()=>window.cam.fov>=71.9&&!document.querySelector('#bcFps .scope').dataset.optic);
      assert.deepEqual(errors,[]);
      console.log((mobile?'390×844 touch':'1280×800 keyboard')+': boarding recharge, pickup raise, movement, release, lost exterior view, red dot, 4×, 8× and zoom reset');
    } finally { await ctx.close(); }
  }
}finally{await browser.close();}

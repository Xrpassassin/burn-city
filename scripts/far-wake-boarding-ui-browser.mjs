import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  for (const mode of ['warm','cold','landscape','slow']) {
    const mobile=mode!=='warm';
    const landscape=mode==='landscape';
    const viewport=landscape?{width:568,height:320}:mobile?{width:390,height:844}:{width:1280,height:800};
    const ctx = await browser.newContext({ viewport, hasTouch:mobile,isMobile:mobile, reducedMotion:landscape?'reduce':'no-preference' });
    try {
      const page=await ctx.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      if (mode==='slow') await page.route('**/patrol-officer.far.bin',async route=>{
        await new Promise(resolve=>setTimeout(resolve,6000));
        await route.continue().catch(()=>{}); // the test may already have closed this tab
      });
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
if (!${mobile}) {
  const {loadConquestInfantry}=await import('/conquest/infantry-model.mjs');
  window.__cityCitizens={far:{'patrol-officer':await loadConquestInfantry(15,'patrol-officer')}};
}
window.crewImageDifference=()=>{
  const crew=S.getObjectByName('boarding_crew'), gl=R.getContext();
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const on=new Uint8Array(w*h*4),off=new Uint8Array(on.length);
  R.render(S,C);
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,on);
  crew.visible=false;
  try { R.render(S,C); gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,off); }
  finally { crew.visible=true; }
  let pixels=0,low=h,high=0, maxDifference=0;
  for(let i=0;i<on.length;i+=4){
    const d=Math.max(Math.abs(on[i]-off[i]),Math.abs(on[i+1]-off[i+1]),Math.abs(on[i+2]-off[i+2]));
    if(d>12){const y=Math.floor(i/(4*w));pixels++;low=Math.min(low,y);high=Math.max(high,y);maxDifference=Math.max(maxDifference,d);}
  }
  return {pixels, height:pixels?high-low+1:0, maxDifference};
};
// An instance count alone does not guarantee the teleported camera and the
// replacement idle character have both been committed to the visible frame.
window.crewPoseReady=(viewerZ,bodyZ)=>{
  const crew=S.getObjectByName('boarding_crew');
  if(!crew||crew.count!==1||Math.abs(C.position.x)>.025||Math.abs(C.position.z-viewerZ)>.025)return false;
  const m=new T.Matrix4();crew.getMatrixAt(0,m);
  return Math.abs(m.elements[12])<.025&&Math.abs(m.elements[13])<.025&&Math.abs(m.elements[14]-bodyZ)<.025;
};
window.crewMounted=()=>!!S.getObjectByName('boarding_crew');
R.setSize(innerWidth,innerHeight);document.body.append(R.domElement);S.add(parent);C.layers.set(5);window.pilot=installPilot(document.querySelector('#bcSpaceHud'));
S.add(new T.HemisphereLight(0xffffff,0xaabbee,3));S.children.at(-1).layers.enable(5);
let f={...capitalPose('burn-drift'),speed:0,yaw:0,pitch:0}, t=performance.now();
const battle=createCapitalBattle({city:{R,S,C,MOBILE:${mobile},TIER:'low'},war:{ev:{despawn(){}}},layer:5,parent,roam:{root:parent},system:()=> 'burn',say(){},op:async()=>({}),setFlight:x=>{f=x},getFlight:()=>f,fwar:()=>null,gofView:()=>({faction:'corsairs'})});
// Observe the lifetime of the boarding keyboard listener without replacing it.
const originalListen=window.addEventListener;
window.boardingInputSignals=[];
window.addEventListener=function(type,listener,options){
  if(type==='keydown'&&options?.signal) window.boardingInputSignals.push(options.signal);
  return originalListen.call(this,type,listener,options);
};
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
      const brief = await page.evaluate(()=>{
        const b=document.querySelector('#bcFps .brief').getBoundingClientRect();
        const x=Math.floor(innerWidth*.5), y=Math.floor(b.top+b.height*.5);
        const vit=document.querySelector('#bcFps .vit').getBoundingClientRect();
        return {x,y, tops:b.top>=vit.bottom, centered:b.left>0&&b.right<innerWidth,
          clear:b.bottom<innerHeight*.5-20,
          surface:document.elementFromPoint(x,y)?.closest('#bcCapIn')?.id,
          title:document.querySelector('#bcFps .arrival').textContent,
          active:!document.querySelector('#bcFps .arrival').hidden,
          objective:document.querySelector('#bcFps .obj').textContent};
      });
      assert.match(brief.title,/^Aboard the .+/);
      assert.ok(brief.active&&brief.tops&&brief.centered&&brief.clear,'arrival brief is visible and stays clear of vitals and reticle');
      assert.equal(brief.objective,'Destroy the shield generator emitters');
      assert.equal(brief.surface,'bcCapIn','arrival brief does not intercept the boarding surface');
      if (mode==='cold'||landscape) {
        const cdp=await ctx.newCDPSession(page);
        const yaw=await page.evaluate(()=>window.__capInterior.world().player.yaw);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:brief.x,y:brief.y,id:3}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:brief.x+40,y:brief.y,id:3}]});
        await page.waitForFunction(y=>Math.abs(window.__capInterior.world().player.yaw-y)>.05,yaw);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await cdp.detach();
      }
      if (mode==='warm'||landscape) {
        const original=await page.evaluate(()=>{
          const w=window.__capInterior.world(), p=w.player;
          const original={shield:p.shield,lastHit:p.lastHit};
          p.shield=0; p.lastHit=w.t;
          return original;
        });
        await page.waitForFunction(()=>document.querySelector('#bcFps .vit').classList.contains('low'));
        const hudMotion=()=>page.evaluate(()=>{
          const warning=document.querySelector('#bcFps .vit.low .s');
          const css=getComputedStyle(warning);
          return {animation:css.animationName,border:css.borderTopColor,visible:warning.getBoundingClientRect().height>0&&css.visibility==='visible',
            fades:['#bcCapIn .fade','#bcFps .hm','#bcFps .dmg','#bcFps .cap'].map(s=>getComputedStyle(document.querySelector(s)).transitionDuration)};
        });
        const low=await hudMotion();
        assert.equal(low.visible,true,'low shield warning stays visible');
        if (landscape) {
          assert.equal(low.animation,'none');
          assert.equal(low.border,'rgb(255, 90, 74)','steady low shield border remains orange');
          assert.deepEqual(low.fades,['0s','0s','0s','0s']);
          const t=await page.evaluate(()=>window.__capInterior.world().t);
          await page.waitForFunction(t=>window.__capInterior.world().t>t+1.05,t);
          assert.deepEqual(await hudMotion(),low,'warning stays steady through a former pulse cycle');
          assert.equal(await page.locator('#bcFps .arrival').isVisible(),true,'reduced motion preserves the arrival cue');
          assert.equal(await page.locator('#bcFps .obj').textContent(),'Destroy the shield generator emitters');
        } else {
          assert.equal(low.animation,'bcFpsBlink');
          assert.deepEqual(low.fades,['0.45s','0.18s','0.5s','0.4s']);
        }
        await page.evaluate(original=>Object.assign(window.__capInterior.world().player,original),original);
      }
      if (mode==='slow') {
        assert.equal(await page.evaluate(()=>window.__capInterior.crewVisual().textured),false,'slow asset must not block entry');
        assert.deepEqual(errors,[]);
        console.log('390×844 touch: stalled crew asset falls back and boarding opens');
        continue;
      }
      const after = () => page.evaluate(()=>({ ...window.__capInterior.stats(), fov:window.cam.fov, optic:document.querySelector('#bcFps .scope').dataset.optic||'', t:window.__capInterior.world().t }));
      await page.waitForFunction(()=>window.__capInterior.weaponPose().visible && window.__capInterior.weaponPose().raise < .01);
      // Verify a real control triggers the visual recharge, rather than deriving its amount in the test.
      await page.evaluate(()=>window.__capInterior.world().player.aim.ammo--);
      if (mobile) await page.locator('#bcCapIn button.reload').tap(); else await page.keyboard.press('r');
      await page.waitForFunction(()=>window.__capInterior.weaponPose().load>.6);
      await page.waitForFunction(()=>window.__capInterior.weaponPose().load<.01 && !window.__capInterior.world().player.aim.reload);
      if (landscape) {
        await page.evaluate(async()=>{
          const {SHIP_AT}=await import('/space/capital-interior-core.mjs');
          window.__capInterior.tp(SHIP_AT.x,SHIP_AT.z,0);
        });
      }
      await page.evaluate(()=>{
        const w=window.__capInterior.world();
        // Put a pickup inside interaction range; keyboard Space and touch use the same action.
        w.drops.push({id:999, x:w.player.x, z:w.player.z, weapon:'pistol', t:w.t});
      });
      await page.locator('#bcCapIn button.use').waitFor();
      if (landscape) {
        const leave=page.locator('#bcCapIn button.leave');
        await leave.waitFor();
        const checks=await page.evaluate(()=>{
          const rect=s=>document.querySelector('#bcCapIn '+s).getBoundingClientRect();
          const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
          const hit=(b)=>document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          return ['.use','.leave','.nade','.melee','.fire','.reload','.ads'].map(s=>{
            const b=rect(s);
            return {button:s,reachable:hit(b)?.closest('button')?.matches(s)===true,
              inBounds:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,
              clear:b.top>innerHeight*.5+14||b.left>innerWidth*.5+14||b.right<innerWidth*.5-14,
              overlapsStick:overlaps(b,rect('.stick')),overlapsHint:overlaps(b,rect('.hint'))};
          });
        });
        for (const c of checks) assert.ok(c.reachable&&c.inBounds&&c.clear&&!c.overlapsStick&&!c.overlapsHint,JSON.stringify(c));
      }
      const swapButton=page.locator('#bcCapIn button.use');
      if (mobile) await swapButton.tap();
      else {
        await swapButton.focus();
        assert.equal(await swapButton.evaluate(btn=>btn.matches(':focus-visible')&&getComputedStyle(btn).outlineWidth==='2px'),true,'keyboard focus remains obvious on Swap');
        await page.keyboard.press('Space');
      }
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
      if (!mobile) {
        await page.evaluate(async()=>{
          const b=window.__capInterior;
          const {newAim}=await import('/space/boarding-gunplay.mjs');
          b.world().player.aim=newAim('rifle');
          b.tp(0,6,0);
          b.god(true);
        });
        const aimButton=page.locator('#bcCapIn button.ads');
        await page.mouse.move(520,310);
        await page.mouse.down({button:'right'});
        await page.waitForFunction(()=>document.pointerLockElement?.id==='bcCapIn');
        await checkOptic('dot',50.1);
        const startYaw=await page.evaluate(()=>window.__capInterior.world().player.yaw);
        // CDP mouse moves are absolute; furnish a relative delta while pointer
        // lock is active. The held/released buttons below are actual Chromium input.
        await page.evaluate(()=>document.pointerLockElement.dispatchEvent(new PointerEvent('pointermove',{
          pointerType:'mouse',movementX:90,movementY:0,buttons:2,bubbles:true
        })));
        await page.waitForFunction(yaw=>Math.abs(window.__capInterior.world().player.yaw-yaw)>.015,startYaw);
        const first=await after();
        await page.mouse.down({button:'left'});
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,first.ammo,{timeout:5000});
        assert.equal(await aimButton.getAttribute('aria-pressed'),'true','left down does not release aim');
        await page.mouse.up({button:'left'});
        const lReleased=await after();
        await page.waitForFunction(t=>window.__capInterior.world().t>t+.45,lReleased.t);
        assert.equal((await after()).ammo,lReleased.ammo,'left up stops firing while aim remains held');
        assert.equal(await aimButton.getAttribute('aria-pressed'),'true');
        await page.mouse.down({button:'left'});
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,lReleased.ammo);
        const rReleased=await after();
        await page.mouse.up({button:'right'});
        await page.waitForFunction(()=>document.querySelector('#bcCapIn button.ads').getAttribute('aria-pressed')==='false');
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,rReleased.ammo);
        // Invert press order: aim can be engaged while already firing, too.
        await page.mouse.down({button:'right'});
        await checkOptic('dot',50.1);
        await page.mouse.up({button:'left'});
        await page.mouse.up({button:'right'});
        const allReleased=await after();
        await page.waitForFunction(t=>window.__capInterior.world().t>t+.45,allReleased.t);
        assert.equal((await after()).ammo,allReleased.ammo,'all released does not leave firing stuck');
        await page.evaluate(()=>document.exitPointerLock?.());
        await page.waitForFunction(()=>!document.pointerLockElement&&window.cam.fov>=71.9);
        console.log('1280×800 mouse: RMB aim/look + LMB fire, both release orders, both press orders');
      } else {
        await page.evaluate(async()=>{
          const b=window.__capInterior;
          const {newAim}=await import('/space/boarding-gunplay.mjs');
          b.world().player.aim=newAim('rifle');
          b.god(true);
        });
        const fire=await page.locator('#bcCapIn button.fire').boundingBox();
        assert.ok(fire,'touch fire button');
        const cdp=await ctx.newCDPSession(page), x=Math.round(fire.x+fire.width/2), y=Math.round(fire.y+fire.height/2);
        const beforeFire=(await after()).ammo;
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:2}]});
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,beforeFire);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        const releasedFire=await after();
        await page.waitForFunction(t=>window.__capInterior.world().t>t+.45,releasedFire.t);
        assert.equal((await after()).ammo,releasedFire.ammo,'mobile fire release remains independent and responsive');
        const fireButton=page.locator('#bcCapIn button.fire');
        await fireButton.evaluate(btn=>{
          btn.addEventListener('pointerdown',e=>{btn.dataset.fixturePointer=e.pointerId;},{once:true});
          btn.addEventListener('gotpointercapture',e=>{if(e.isTrusted)btn.dataset.fixtureGot=e.pointerId;},{once:true});
          btn.addEventListener('lostpointercapture',e=>{if(e.isTrusted)btn.dataset.fixtureLost=e.pointerId;},{once:true});
        });
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:4}]});
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,releasedFire.ammo);
        // Implicit capture is only pending after pointerdown. Deliver a real move
        // without leaving Fire, and require gotpointercapture before releasing it.
        const inside=await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#bcCapIn button.fire'),{x:x+24,y});
        assert.equal(inside,true,'touch remains over Fire after moving beyond touch slop');
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+24,y,id:4}]});
        await page.waitForFunction(()=>{
          const btn=document.querySelector('#bcCapIn button.fire');
          return btn.dataset.fixtureGot&&btn.dataset.fixtureGot===btn.dataset.fixturePointer;
        },null,{timeout:5000});
        await fireButton.evaluate(btn=>{
          const pointer=Number(btn.dataset.fixturePointer);
          if (!btn.hasPointerCapture(pointer)||!btn.classList.contains('on')) throw Error('expected active capture and Fire hold');
          btn.releasePointerCapture(pointer);
        });
        // A second real move processes the pending release before lifting.
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y,id:4}]});
        await page.waitForFunction(()=>{
          const btn=document.querySelector('#bcCapIn button.fire');
          return btn.dataset.fixtureLost&&btn.dataset.fixtureLost===btn.dataset.fixturePointer&&!btn.classList.contains('on');
        },null,{timeout:5000});
        const interrupted=await after();
        await page.waitForFunction(t=>window.__capInterior.world().t>t+.45,interrupted.t);
        assert.equal((await after()).ammo,interrupted.ammo,'lost capture stops firing before the finger lifts');
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:5}]});
        await page.waitForFunction(ammo=>window.__capInterior.stats().ammo<ammo,interrupted.ammo);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await cdp.detach();
        assert.equal(await page.evaluate(()=>document.pointerLockElement),null,'touch never requests mouse lock');
        console.log(`${viewport.width}×${viewport.height} touch: fire hold, release, lost capture, and fresh press`);
      }
      if (landscape) {
        await page.waitForFunction(()=>document.querySelector('#bcFps .arrival').hidden);
        assert.equal(await page.locator('#bcFps .obj').textContent(),'Destroy the shield generator emitters');
        await page.evaluate(async()=>{
          const {SHIP_AT}=await import('/space/capital-interior-core.mjs');
          window.__capInterior.tp(SHIP_AT.x,SHIP_AT.z,0);
        });
        await page.locator('#bcCapIn button.leave').tap();
        await page.locator('#bcFps').waitFor({state:'detached'});
        assert.equal(await page.locator('#bcCapIn').count(),0,'landscape controls are removed on take-off');
        assert.equal(await page.evaluate(()=>window.crewMounted()),false,'take-off removes boarded crew');
        assert.deepEqual(errors,[]);
        console.log('568×320 touch: contextual controls clear reticle and stick, drag-to-look, reload, swap, movement, optics, fire, and take off');
        continue;
      }
      // Check the actual WebGL pixels of a full distant body and hull occlusion, not
      // just whether instances made it into the scene. Pin the foe in an idle pose.
      await page.evaluate(()=>{
        const b=window.__capInterior, w=b.world();
        const sample=w.foes.find(f=>!f.leader);
        for (const id of ['hangar','corA','gen','bridge','reactor']) w.squads[id]={};
        w.foes.splice(0,w.foes.length,{...sample,id:700,state:'idle',x:0,z:-78,yaw:0,ph:0,moving:false,cool:9,react:99,hp:80,lastHit:-99,alert:false,moveTo:null,squad:'hangar'});
        b.god(true);
        b.tp(0,-35,0);
      });
      await page.waitForFunction(()=>window.__capInterior.crewVisual()?.count===1);
      assert.deepEqual(await page.evaluate(()=>window.__capInterior.crewVisual()),{textured:true,map:true,depthTest:true,triangles:1483,count:1,capacity:15,layer:true,fog:false});
      await page.waitForFunction(()=>document.querySelector('#bcFps .arrival').hidden);
      assert.equal(await page.locator('#bcFps .obj').textContent(),'Destroy the shield generator emitters','objective outlives arrival');
      await page.waitForFunction(()=>window.crewPoseReady(-35,-78));
      const exposed=await page.evaluate(()=>window.crewImageDifference());
      assert.ok(exposed.pixels>=15&&exposed.height>=12&&exposed.maxDifference>=20,'43m full-body contrast '+JSON.stringify(exposed));
      await page.evaluate(()=>{const b=window.__capInterior; b.world().foes[0].z=-130;b.tp(0,-110,0);});
      await page.waitForFunction(()=>window.crewPoseReady(-110,-130));
      assert.equal((await page.evaluate(()=>window.crewImageDifference())).pixels,0,'blast door hides crew completely');
      await toggle();
      await page.waitForFunction(()=>document.querySelector('#bcCapIn button.ads').getAttribute('aria-pressed')==='true');
      const retired=await page.evaluateHandle(()=>document.querySelector('#bcCapIn'));
      const firstSignal=await page.evaluateHandle(()=>window.boardingInputSignals.at(-1));
      assert.equal(await firstSignal.evaluate(s=>s.aborted),false,'input listener is active while boarded');
      await page.evaluate(async()=>{
        const {SHIP_AT}=await import('/space/capital-interior-core.mjs');
        window.__capInterior.tp(SHIP_AT.x,SHIP_AT.z,0);
      });
      await page.locator('#bcCapIn button.leave').waitFor();
      if (mobile) await page.locator('#bcCapIn button.leave').tap();
      else await page.keyboard.press('e');
      await page.waitForFunction(()=>window.__capInterior===null);
      assert.equal(await retired.evaluate(el=>el.isConnected),false,'controls are removed on take-off');
      assert.equal(await firstSignal.evaluate(s=>s.aborted),true,'global input listener lifetime ends on take-off');
      assert.equal(await page.locator('#bcFps').count(),0,'boarding HUD is removed on take-off');
      assert.equal(await page.evaluate(()=>window.crewMounted()),false,'crew batch leaves the scene on exit');

      // Re-board using the same flight prompt dispatch, without reloading the page.
      await page.evaluate(()=>{
        window.battle.jump('board',{sector:'burn-drift'});
        window.battle.tp('burn-drift','hangar');
      });
      await page.waitForFunction(()=>window.battle.prompts().some(x=>x.action==='gof-cap-board'),null,{timeout:35000});
      await page.evaluate(()=>window.battle.act(window.battle.prompts().find(x=>x.action==='gof-cap-board')));
      await page.waitForFunction(()=>window.__capInterior?.stats().active,null,{timeout:35000});
      assert.equal(await page.locator('#bcCapIn').count(),1,'only the new controls are present');
      assert.equal(await page.locator('#bcFps').count(),1,'only the new HUD is present');
      assert.equal(await page.evaluate(first=>{
        const current=window.boardingInputSignals.at(-1);
        return current!==first&&!current.aborted;
      },firstSignal),true,'re-boarding starts a fresh input lifetime');
      assert.match(await page.locator('#bcFps .arrival').textContent(),/^Aboard the .+/);
      assert.equal(await page.locator('#bcFps .arrival').isVisible(),true,'fresh arrival cue');
      assert.equal(await page.locator('#bcCapIn button.ads').getAttribute('aria-pressed'),'false','aim is not carried over');
      await toggle();
      await checkOptic('dot',50.1);
      if (mobile) await page.evaluate(()=>window.__capInterior.exit('ship'));
      else {
        // Both context actions are visible. The E shortcut prefers the pickup,
        // but keyboard focus must still let players choose Take off.
        await page.evaluate(async()=>{
          const {SHIP_AT}=await import('/space/capital-interior-core.mjs');
          const b=window.__capInterior;
          b.tp(SHIP_AT.x,SHIP_AT.z,0);
          const w=b.world();
          w.drops.push({id:1000,x:w.player.x,z:w.player.z,weapon:'pistol',t:w.t});
        });
        await page.locator('#bcCapIn button.use').waitFor();
        const takeOff=page.locator('#bcCapIn button.leave');
        await takeOff.waitFor();
        await takeOff.focus();
        assert.equal(await takeOff.evaluate(btn=>btn.matches(':focus-visible')),true,'Take off receives keyboard focus');
        await page.keyboard.press('Enter');
        await page.waitForFunction(()=>window.__capInterior===null);
      }
      assert.equal(await page.locator('#bcCapIn,#bcFps').count(),0,'second exit does not leak controls');
      assert.equal(await page.evaluate(()=>window.boardingInputSignals.at(-1).aborted),true,'second exit ends input lifetime');
      await retired.dispose();
      await firstSignal.dispose();
      assert.deepEqual(errors,[]);
      console.log((mobile?'390×844 touch':'1280×800 keyboard')+': boarding recharge, pickup raise, movement, release, lost exterior view, red dot, 4×, 8× and zoom reset; 43m textured crew visible ('+JSON.stringify(exposed)+'), hull occlusion and mounted cleanup');
    } finally { await ctx.close(); }
  }
}finally{await browser.close();}

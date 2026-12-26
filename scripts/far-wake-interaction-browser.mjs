import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8094/').origin;
const landscape = process.env.FAR_INTERACT_VIEW === 'landscape';
const mobile = landscape || process.env.FAR_INTERACT_VIEW === 'mobile';
const muted = process.env.FAR_INTERACT_AUDIO === 'muted';
const blocked = process.env.FAR_INTERACT_AUDIO === 'blocked';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const ctx = await browser.newContext({viewport: landscape ? {width:568,height:320} : mobile ? {width:390,height:844} : {width:1100,height:720},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
  });
  await ctx.addInitScript(({muted,blocked})=>{
    localStorage.setItem('bc_sound',muted?'0':'1');
    window.__flightSignals=[];
    // Observe only the distinctive radio pair, not any continuously running
    // city or cockpit sound. Let native WebAudio scheduling execute normally.
    const API=window.AudioContext||window.webkitAudioContext;
    const create=API.prototype.createOscillator;
    API.prototype.createOscillator=function(){
      const node=create.call(this);
      const start=node.start.bind(node), stop=node.stop.bind(node);
      const set=node.frequency.setValueAtTime.bind(node.frequency);
      const notes=[];
      node.frequency.setValueAtTime=(hz,t)=>{notes.push(hz);return set(hz,t);};
      let signal;
      node.start=(t)=>{
        if(node.type==='sine' && [740,530].includes(notes[0]) && [880,660].includes(notes[1])) {
          signal={notes:[...notes],cue:document.querySelector('#bcSpRadio').dataset.cue,start:t,state:this.state,stops:[],blocked};
          window.__flightSignals.push(signal);
          if(blocked)throw new Error('radio playback rejected');
        }
        return start(t);
      };
      node.stop=(t)=>{if(signal)signal.stops.push(t);return stop(t);};
      return node;
    };
  },{muted,blocked});
  const page=await ctx.newPage(), press=sel=>mobile?page.locator(sel).tap():page.locator(sel).click();
  const pageErrors=[];page.on('pageerror',error=>pageErrors.push(String(error)));
  await page.goto(origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&spacetest=1&spacemmo=0&spacegame=0&gof=0&fleet=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:130000});
  console.log('City ready');
  await page.evaluate(() => {
    const caption = document.querySelector('#bcSpRadio');
    window.__observedFlightRadio = [];
    new MutationObserver(() => {
      if (!caption.dataset.cue) return;
      const rect = caption.getBoundingClientRect();
      window.__observedFlightRadio.push({ id:caption.dataset.cue,
        stage:window.__citySpace.state().stage, fits:rect.left >= 0 && rect.right <= innerWidth && rect.top > 0 && rect.bottom < innerHeight });
    }).observe(caption, { attributes:true, attributeFilter:['data-cue'] });
  });
  await press('#bcMoveGamesOpen'); await press('[data-game=space-rpg]');
  const arrival = page.locator('#bcSpFade .fwArrival');
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const card = document.querySelector('#bcSpFade.on[data-scene=arrival] .fwArrival');
      if (!card) return;
      const r = card.getBoundingClientRect();
      window.__farWakeArrivalObserved = {text:card.textContent, fits:r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth};
      observer.disconnect();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  });
  await page.waitForFunction(()=>window.__citySpace.roam?.toSpace(),null,{timeout:60000});
  await page.waitForFunction(()=>window.__citySpace.state().stage==='space',null,{timeout:60000});
  await arrival.waitFor({state:'hidden'});
  console.log('Orbit reached');
  assert.deepEqual(await page.evaluate(()=>window.__farWakeArrivalObserved), {text:'The Far WakeEntering orbit', fits:true});
  // Seed an outward checkpoint rather than teleport directly inside dock range.
  // The actual flight loop and native controls must cross the remaining range.
  const initial=await page.evaluate(()=>{
    window.__citySpace.roam.tp('burn-station',850);
    return window.__citySpace.roam.state();
  });
  assert.notEqual(initial.prompt?.action,'dock-station');
  if(mobile) await press('#bcSpThrottle');
  else { await page.keyboard.down('c'); await page.waitForTimeout(450); await page.keyboard.up('c'); }
  await page.locator('#bcSpPrompt[data-action=dock-station]').waitFor({state:'visible',timeout:60000});
  const approached=await page.evaluate(()=>window.__citySpace.roam.state());
  assert.equal(approached.prompt.action,'dock-station');
  assert(approached.prompt.distance<=480);
  console.log('Pilot approach',initial.local,'to',approached.local,'distance',approached.prompt.distance);
  assert.deepEqual(await page.evaluate(()=>window.__observedFlightRadio), [{id:'liftoff',stage:'pilot-lift',fits:true}]);
  // Nearby-action cue and caption are independent; a radio signal never gates
  // the visible dock action or its native keyboard/touch hit target.
  assert.equal(await page.locator('#bcSpPrompt').evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#bcSpPrompt')===el;}),true);
  if(mobile)await press('#bcSpPrompt');else await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__citySpace.state().stage==='bst-docked',null,{timeout:70000});
  await page.waitForFunction(()=>window.__observedFlightRadio.length===2);
  console.log('Dock reached');
  if(process.env.FAR_INTERACT_DOCK_SCREENSHOT) await page.screenshot({path:process.env.FAR_INTERACT_DOCK_SCREENSHOT});
  assert.deepEqual(await page.evaluate(()=>window.__observedFlightRadio.at(-1)), {id:'docked',stage:'bst-docked',fits:true});
  await page.locator('#bcSpPrompt[data-action=choose]').waitFor({state:'visible'});
  const layout=await page.evaluate(()=>{
    const caption=document.querySelector('#bcSpRadio').getBoundingClientRect();
    const controls=[...document.querySelectorAll('#bcSpPrompt, #bcSpRet, #bcMenuGear, #bcSpPilot button, #bcSpThrottle, #bcSpStick')];
    const overlap=controls.filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.left<caption.right&&r.right>caption.left&&r.top<caption.bottom&&r.bottom>caption.top;
    }).map(el=>el.id||el.textContent);
    return {caption:caption.toJSON(),overlap};
  });
  assert.deepEqual(layout.overlap,[]);
  assert(layout.caption.width>0&&layout.caption.height>0);
  console.log('Dock caption layout',JSON.stringify(layout));
  if(mobile)await press('#bcSpPrompt');else await page.keyboard.press('e');
  const chooser=page.getByRole('group',{name:'Nearby flight actions'});
  await chooser.waitFor({state:'visible'});
  assert.deepEqual(await chooser.getByRole('button').allTextContents(),['Enter Burn Station','Undock · fly free']);
  assert.equal(await page.evaluate(()=>window.__citySpace.state().stage),'bst-docked');
  if(mobile) await chooser.getByRole('button',{name:'Enter Burn Station'}).tap();
  else {
    await page.keyboard.press('ArrowDown');
    assert.equal(await chooser.getByRole('button',{name:'Undock · fly free'}).getAttribute('aria-current'),'true');
    await page.keyboard.press('Escape');
    await chooser.waitFor({state:'hidden'});
    await page.keyboard.press('e');await page.keyboard.press('ArrowDown');await page.keyboard.press('e');
  }
  await page.waitForFunction(stage=>window.__citySpace.state().stage===stage,mobile?'bst-inside':'space',{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__observedFlightRadio.length),2);
  assert.deepEqual(pageErrors,[]);
  const signals=await page.evaluate(()=>window.__flightSignals);
  if(muted) assert.deepEqual(signals,[]);
  else {
    assert.deepEqual(signals.map(s=>[s.cue,s.notes,s.state]),[
      ['liftoff',[740,880],'running'],['docked',[530,660],'running']
    ]);
    if(!blocked) for(const signal of signals) assert(Math.abs(signal.stops[0]-signal.start-.27)<.001);
  }
  // An optional local endurance pass visits the same station again after the
  // user disables Sound through the real settings UI. Both visits must work;
  // the second displays its caption but adds no new signal.
  if(!mobile && process.env.FAR_INTERACT_REPEAT==='1' && !muted && !blocked) {
    await press('#bcMenuGear'); await press('#gmTab-audio');
    await page.locator('#gm_audio').uncheck();
    await page.waitForFunction(()=>window.__city.audio().on===false);
    await press('#gmClose');
    assert(await page.evaluate(()=>window.__citySpace.roam.tp('burn-station',850)));
    // Test checkpoints can reposition the ship before the next rendered
    // prompt updates. Wait for the live, authoritative in-range action, too.
    await page.waitForFunction(()=>window.__citySpace.roam.state().prompt?.action==='dock-station',null,{timeout:60000});
    await page.locator('#bcSpPrompt[data-action=dock-station]').waitFor({state:'visible',timeout:60000});
    console.log('Repeat approach distance',await page.evaluate(()=>window.__citySpace.roam.state().prompt.distance));
    await page.keyboard.press('e');
    try { await page.waitForFunction(()=>window.__citySpace.state().stage==='bst-docked',null,{timeout:70000}); }
    catch(error){ console.log('Repeat failure',await page.evaluate(()=>({state:window.__citySpace.roam.state(),active:document.activeElement?.id})));throw error; }
    await page.waitForFunction(()=>window.__observedFlightRadio.length===3);
    assert.equal(await page.evaluate(()=>document.querySelector('#bcSpRadio').dataset.cue),'docked');
    assert.equal(await page.evaluate(()=>window.__flightSignals.length),2);
    assert.deepEqual(pageErrors,[]);
    console.log('Repeat arrival after native settings mute: new caption, no new signal');
  }
  if(process.env.FAR_INTERACT_SCREENSHOT) await page.screenshot({path:process.env.FAR_INTERACT_SCREENSHOT});
  console.log('Radio signals',JSON.stringify(signals),'viewport',landscape?'short landscape':mobile?'phone':'desktop');
  console.log(mobile?'Mobile touch: docked, then tapped Enter Burn Station.':'Desktop E: docked, cycled choices, canceled, then confirmed Undock.');
} finally { await browser.close(); }

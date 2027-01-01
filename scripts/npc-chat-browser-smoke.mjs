// node scripts/npc-chat-browser-smoke.mjs [outDir]
// Browser check for client/js/npc-chat.mjs: tapping/clicking an NPC opens the chat sheet, a message round-trips
// through a mocked /api/npcs/chat (typing indicator, reply), keys don't leak to the game, Esc/✕ close, a drag
// doesn't open it. Runs the real module against a real three.js camera; files are served from disk via page.route.
import { chromium, devices } from 'playwright';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const ROOT = process.env.BC_CLIENT || join(dirname(fileURLToPath(import.meta.url)), '..', 'client');
const OUT = process.argv[2] || '/tmp/npc-chat-smoke'; mkdirSync(OUT, { recursive: true });
const ORIGIN = 'http://bc.test';
const TYPES = { '.woff2':'font/woff2', '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
const HARNESS = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="preload" href="/fonts/barlow/Barlow-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/burn-ui-tokens.css">
<style>body{font:600 14px Barlow,system-ui,sans-serif}</style>
<script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js"}}</script>
<style>html,body{margin:0;height:100%;background:#111;overflow:hidden}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style></head><body>
<canvas id="c"></canvas>
<script type="module">
import * as THREE from 'three';
const cv = document.getElementById('c');
const C = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 1000); C.position.set(0, 1.7, 7); C.lookAt(0, 1, 0); C.updateMatrixWorld(); C.updateProjectionMatrix();
const bub = document.createElement('div'); bub.className = 'czBub on'; bub.textContent = 'Morning from the street.'; document.body.append(bub);
const params = new URLSearchParams(location.search), market = params.has('cinder-market'), shared = params.has('shared-chat');
window.__cityScene = 'xrpl';
window.__city = { C, R: { domElement: cv } };
window.__cityCitizens = { agents: [
  { x: 0, y: 0, z: 0, hidden: false, mind: { profile: { id: shared ? 'calloway' : market ? 'nia' : 'maya', name: shared ? 'Mr. Calloway' : market ? 'Nia Moss' : 'Maya Brooks', role: market ? 'gang' : 'resident' } }, lifeTarget: { activity: 'Getting breakfast' }, bub },
  { x: 30, y: 0, z: -5, hidden: true, mind: { profile: { id: 'dex', name: 'Dex', role: 'resident' } } } ] };
window.__gameKeys = 0; addEventListener('keydown', () => window.__gameKeys++);
let down = null; cv.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
// Same guard order as app.js: drag threshold first, then the NPC pick, then the rest of the city's picking.
cv.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; if (window.__npcChatPick && window.__npcChatPick(e)) return; window.__missed = (window.__missed || 0) + 1; });
const m = await import('./js/npc-chat.mjs'); m.startNpcChat({ server: '' });
if(shared){
  const actor=window.__cityCitizens.agents[0];actor.authorityBound=true;actor.sharedResidentState='normal';
  window.__citySharedResidentEnabled=true;let revision=0;
  // Deterministic local mock, not a live room. Reproduce the tiny packet/UI
  // race before the actual citizen animation frame invokes the sync hook.
  window.__mockResidentRow=(state,sync=true)=>{
    const row=state?['calloway',0,0,0,0,0,++revision,state]:null;
    window.__citySharedResidents=row?[row]:null;
    if(sync){actor.hidden=!row;actor.authorityBound=!!row;actor.sharedResidentState=state;actor.sharedResidentRevision=row?.[6];actor.sharedLifeActivity=state==='normal'?'Taking a moment':state==='startled'?'Startled':'';m.syncSharedNpcChat(actor,row);}
  };
  window.__mockResidentRow('normal');
}
window.__npcAt = () => { const v = new THREE.Vector3(0, .95, 0).project(C); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
window.__ready = true;
</script></body></html>`;
const VIEWS = [
  { name: 'iphone13', ctx: { ...devices['iPhone 13'] } },          // 390x664
  { name: 'iphone-se', ctx: { ...devices['iPhone SE'] } },          // 320x568
  { name: 'desktop', ctx: { viewport: { width: 1280, height: 800 } } },
  { name: 'phone-landscape', ctx: {viewport:{width:568,height:320},hasTouch:true,isMobile:true,deviceScaleFactor:1} },
];
const browser = await chromium.launch();
let failures = 0;
try {
  for (const v of VIEWS) {
    const ctx = await browser.newContext({ ...v.ctx, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    const sent = [];
    const LATE_QUERY = 'One more question before I go?', LATE_REPLY = 'See you around the city!';
    let releaseLate; const lateGate = new Promise(resolve => { releaseLate = resolve; });
    await ctx.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin !== ORIGIN) return route.abort();
      if (u.pathname === '/api/npcs/chat') {
        const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
        if (b.text === LATE_QUERY) await lateGate; // deterministic response after the real Close action
        else await new Promise(ok => setTimeout(ok, 500));   // long enough to see the typing indicator
        const reply = b.text === LATE_QUERY ? LATE_REPLY : 'Morning! Hot Beans has the best coffee on the block.';
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, npc: { id: b.npcId, name: 'Maya Brooks', role: 'resident' }, reply, ai: false, reason: 'no_key' }) });
      }
      if (u.pathname === '/__npcchat.html') return route.fulfill({ status: 200, contentType: 'text/html', body: HARNESS });
      const f = join(ROOT, decodeURIComponent(u.pathname));
      if (!f.startsWith(ROOT) || !existsSync(f)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
    });
    try {
      await page.goto(ORIGIN + '/__npcchat.html'); await page.waitForFunction(() => window.__ready, null, { timeout: 15000 });
      const touch = !!v.ctx.hasTouch, [x, y] = await page.evaluate(() => window.__npcAt());
      // Real production proximity hook: deterministic player/actor poses
      // exercise an exact cached USE callback without a game-frame race.
      const walkup=await page.evaluate(()=>{
        const city=window.__city,agents=window.__cityCitizens.agents,actor=agents[0];
        city.P={pos:{x:0,y:0,z:1},onGround:true};
        const hook=()=>window.__nearHooks.map(f=>f(city.P.pos,10)).find(Boolean);
        const first=hook();
        if(!first)return {missingGround:true};
        const result={ground:first.label};
        city.P.pos.y=3;
        result.otherFloor=!hook();result.staleOtherFloor=first.act()===false&&!window.__npcChatOpen;
        city.P.pos.y=0;city.P.onGround=false;
        result.airborne=!hook();result.staleAirborne=first.act()===false&&!window.__npcChatOpen;
        city.P.onGround=true;city.P.pos.z=5;
        result.staleDistance=first.act()===false&&!window.__npcChatOpen;
        city.P.pos.z=1;actor.hidden=true;
        result.staleHidden=first.act()===false&&!window.__npcChatOpen;
        actor.hidden=false;agents[0]={...actor};
        result.staleReplacement=first.act()===false&&!window.__npcChatOpen;
        agents[0]=actor;
        result.restored=hook()?.label;
        return result;
      });
      assert.deepEqual(walkup,{ground:'Talk to Maya Brooks',otherFloor:true,staleOtherFloor:true,
        airborne:true,staleAirborne:true,staleDistance:true,staleHidden:true,staleReplacement:true,
        restored:'Talk to Maya Brooks'});
      // empty space: nothing opens
      if (touch) await page.touchscreen.tap(8, 8); else await page.mouse.click(8, 8);
      assert.equal(await page.locator('#npcChat').isVisible(), false, 'tap on empty ground opens nothing');
      // a drag that ends on the NPC (camera/joystick drag) must not open the chat
      await page.mouse.move(x - 80, y); await page.mouse.down(); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.up();
      assert.equal(await page.locator('#npcChat').isVisible(), false, 'drag does not open chat');
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.locator('#npcChat').waitFor({ state: 'visible', timeout: 3000 });
      assert.equal(await page.locator('#npcChat .npcc-who b').textContent(), 'Maya Brooks');
      assert.match(await page.locator('#npcChat .npcc-who small').textContent(), /Resident · Getting breakfast/);
      const box = await page.locator('#npcChat').boundingBox(), vp = page.viewportSize();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + .5 && box.y + box.height <= vp.height + .5, 'sheet fits the viewport ' + JSON.stringify(box));
      assert.ok(v.name==='phone-landscape'?box.height<=vp.height*.7+2.5:box.height<=vp.height*.6,'sheet stays compact');
      const fs = await page.locator('#npcChat input').evaluate(e => parseFloat(getComputedStyle(e).fontSize)); assert.ok(fs >= 16, 'input >=16px (no iOS zoom)');
      await page.evaluate(()=>document.fonts.ready);
      for(const selector of ['.npcc-who b','.npcc-who small','.npcc-log .npcc-m','button[type=submit]']){
        const g=await page.locator('#npcChat '+selector).first().evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return [b.width,b.height]});
        assert.ok(g[0]>4&&g[1]>4,'chat text must render: '+selector);
      }
      const starters=page.getByRole('group',{name:'Conversation starters'});
      assert.equal(await starters.getByRole('button').count(),2,'two concise context drafts only');
      const visibleStarters=await starters.getByRole('button').evaluateAll(list=>list.map(e=>{
        const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {w:r.width,h:r.height,hit:e.contains(hit)};
      }));
      assert.ok(visibleStarters.every(e=>e.w>=44&&e.h>=44&&e.hit),JSON.stringify(visibleStarters));
      const greeting=starters.getByRole('button',{name:'Say good morning'});
      if(touch)await greeting.tap();else await greeting.click();
      assert.equal(await page.locator('#npcChat input').inputValue(),'How is your morning going?');
      assert.equal(sent.length,0,'native starter only prepares editable text, never sends');
      await page.screenshot({path:join(OUT,v.name+'-starter.png')});
      // Repeat a native pick on Maya's exposed upper body while composing.
      const y2 = Math.round(y - vp.height * .08);
      const exposed = await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id==='c',[x,y2]);
      console.log(v.name, 'upper body', x,y2, 'sheet top',box.y, 'exposed',exposed);
      if (v.name!=='phone-landscape') assert(exposed,'Maya must be tappable above the sheet');
      if (exposed) {
        const misses = await page.evaluate(()=>window.__missed||0);
        if (touch) await page.touchscreen.tap(x,y2); else await page.mouse.click(x,y2);
        await page.screenshot({path:join(OUT,v.name+'-repick.png')});
        assert.equal(await page.evaluate(()=>window.__missed||0),misses,'repeat pick handled');
        assert.equal(await page.locator('#npcChat input').inputValue(),'How is your morning going?','repeat pick preserves draft');
        assert.equal(sent.length,0);
      }
      assert.equal(await starters.getByRole('button',{name:'Ask about the city'}).isDisabled(),true,'native starter cannot overwrite a draft');
      await page.locator('#npcChat input').fill('');
      assert.equal(await greeting.isEnabled(),true,'empty draft restores choice');
      await page.locator('#npcChat input').click();
      const before = await page.evaluate(() => window.__gameKeys);
      await page.keyboard.type('Where can I get coffee? wasd');
      assert.equal(await page.evaluate(() => window.__gameKeys), before, 'typing never reaches the game keys');
      await page.keyboard.press('Enter');
      await page.locator('#npcChat .npcc-typing').waitFor({ state: 'visible', timeout: 2000 });
      await page.locator('#npcChat .npcc-m.npc', { hasText: 'Hot Beans' }).waitFor({ timeout: 5000 });
      assert.equal(await page.locator('#npcChat .npcc-typing').count(), 0, 'typing indicator removed');
      assert.equal(sent.length, 1); assert.equal(sent[0].npcId, 'maya'); assert.equal(sent[0].text, 'Where can I get coffee? wasd'); assert.ok(Array.isArray(sent[0].history));
      assert.equal(await starters.count(),0,'first actual message removes the invitation');
      const delivered = page.locator('#npcChat .npcc-m.npc', { hasText: 'Hot Beans' });
      assert.equal(await delivered.count(), 1, 'the delivered reply appears exactly once in the open chat log');
      assert.equal(await delivered.isVisible(), true, 'the single chat reply is visibly rendered');
      assert.equal(await page.locator('.czBub.on').count(), 0, 'active conversation clears the previous ambient speech bubble');
      assert.doesNotMatch(await page.locator('.czBub').textContent(), /Hot Beans/, 'active chat reply is never copied into an ambient bubble');
      await page.screenshot({ path: join(OUT, v.name + '-open.png') });
      // second message carries the first exchange as history
      await page.locator('#npcChat input').fill('Thanks!'); await page.locator('#npcChat button[type=submit]').click();
      await page.waitForFunction(() => document.querySelectorAll('#npcChat .npcc-m.npc').length >= 2, null, { timeout: 5000 });
      assert.deepEqual(sent[1].history.map(h => h.role), ['user', 'npc']);
      if (touch) await page.locator('#npcChat .npcc-x').tap(); else await page.keyboard.press('Escape');
      assert.equal(await page.locator('#npcChat').isVisible(), false, (touch ? '✕' : 'Esc') + ' closes');
      assert.equal(await page.locator('.czBub.on').count(), 0, 'closing a completed conversation does not re-light a stale ambient recap');
      assert.doesNotMatch(await page.locator('.czBub').textContent(), /Hot Beans/, 'no old duplicate reply after close');
      // reopening keeps the conversation
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.locator('#npcChat').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#npcChat .npcc-m.me').count(), 2, 'history kept per NPC');
      assert.equal(await page.locator('.npcc-cinder').count(), 0, 'ordinary city chat has no catalog');
      // A pointer close can focus the button itself. Real movement keys must
      // return to the game immediately, not disappear into the hidden sheet.
      const close = page.getByRole('button', {name: 'Close chat'});
      const prior = await page.evaluate(() => window.__gameKeys);
      if (touch) await close.tap(); else await close.click();
      await page.keyboard.press('KeyA');
      assert.equal(await page.evaluate(() => window.__gameKeys), prior + 1, 'immediate movement key reaches game after close');
      assert.equal(await page.evaluate(() => document.querySelector('#npcChat').contains(document.activeElement)), false, 'closed sheet releases focus');
      // A genuine late response still has an ambient destination when the
      // player leaves before it arrives. The mock is explicitly held until
      // after Close so no renderer or response-timing race can satisfy this.
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.locator('#npcChat').waitFor({ state: 'visible' });
      await page.locator('#npcChat input').fill(LATE_QUERY);
      if (touch) await page.locator('#npcChat button[type=submit]').tap(); else await page.locator('#npcChat button[type=submit]').click();
      await page.locator('#npcChat .npcc-typing').waitFor({ state: 'visible', timeout: 2000 });
      if (touch) await close.tap(); else await close.click();
      assert.equal(await page.locator('#npcChat').isVisible(), false, 'late response conversation is closed before delivery');
      assert.equal(await page.locator('.czBub.on').count(), 0, 'no ambient line is shown before the held reply arrives');
      releaseLate();
      const late = page.locator('.czBub.on', { hasText: LATE_REPLY });
      await late.waitFor({ timeout: 5000 });
      assert.equal(await late.count(), 1, 'one late reply uses the existing ambient bubble');
      assert.equal(await late.textContent(), LATE_REPLY, 'the late ambient reply preserves the actual returned text');
      assert.equal(await page.locator('#npcChat').isVisible(), false, 'late reply does not reopen chat');
      assert.deepEqual(sent[2].history.map(h => h.role), ['user','npc','user','npc'], 'late reply request keeps prior conversation');
      await page.goto(ORIGIN + '/__npcchat.html?cinder-market=1');
      await page.waitForFunction(() => window.__ready);
      const [nx, ny] = await page.evaluate(() => window.__npcAt());
      if (touch) await page.touchscreen.tap(nx, ny); else await page.mouse.click(nx, ny);
      await page.locator('#npcChat').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#npcChat .npcc-who b').textContent(), 'Nia Moss');
      const browse = page.getByText('Browse the Cinder Outfitter');
      assert.ok((await browse.boundingBox()).height >= 44);
      if (touch) await browse.tap(); else await browse.click();
      assert.equal(await page.locator('.npcc-cinder li').count(), 8);
      assert.equal(await page.locator('.npcc-cinder li:visible').count(), 8);
      const shelf = await page.locator('.npcc-cinder').boundingBox();
      assert.ok(shelf.width <= vp.width && shelf.x >= 0);
      assert.equal(sent.length, 3, 'opening the catalog makes no API call');
      // An authoritative packet can arrive while an already-open chat UI is
      // still enabled. Native submit must fail closed before the render hook.
      await page.goto(ORIGIN+'/__npcchat.html?shared-chat=1');
      await page.waitForFunction(()=>window.__ready);
      const [rx,ry]=await page.evaluate(()=>window.__npcAt());
      if(touch)await page.touchscreen.tap(rx,ry);else await page.mouse.click(rx,ry);
      const sharedSheet=page.getByRole('dialog',{name:'Chat with a citizen'});
      await sharedSheet.waitFor();
      const input=sharedSheet.getByRole('textbox',{name:'Message'}),send=sharedSheet.getByRole('button',{name:'Send',exact:true});
      const draft='Are you all right?';
      const sharedBio=sharedSheet.locator('.npcc-who small');
      assert.match(await sharedBio.textContent(),/Taking a moment/,'shared accepted activity is displayed');
      assert.doesNotMatch(await sharedBio.textContent(),/Getting breakfast/,'stale local schedule is not presented as shared activity');
      const sharedStarter=sharedSheet.getByRole('button',{name:'Say hello'});
      assert.equal(await sharedStarter.isEnabled(),true);
      await page.evaluate(()=>window.__mockResidentRow('startled',false));
      if(touch)await sharedStarter.tap();else await sharedStarter.click();
      await sharedSheet.locator('.npcc-shared-pause').waitFor();
      assert.equal(await input.inputValue(),'','stale unaccepted shared starter cannot prepare a draft');
      assert.equal(await sharedSheet.getByRole('group',{name:'Conversation starters'}).isVisible(),false);
      assert.equal(sent.length,3,'stale starter makes no request');
      await page.evaluate(()=>window.__mockResidentRow('normal'));
      assert.equal(await sharedStarter.isEnabled(),true,'normal shared row restores starter');
      await input.fill(draft);
      await page.evaluate(()=>window.__mockResidentRow('startled',false));
      assert.equal(await send.isEnabled(),true,'new packet preceded animation-frame pause');
      if(touch)await send.tap();else await send.click();
      await sharedSheet.locator('.npcc-shared-pause').waitFor();
      assert.equal(await input.isDisabled(),true);assert.equal(await send.isDisabled(),true);
      assert.equal(await input.inputValue(),draft);assert.equal(sent.length,3,'native stale submit generated no request');
      await page.evaluate(()=>window.__mockResidentRow('normal'));
      assert.equal(await input.isEnabled(),true);assert.equal(await send.isEnabled(),true);assert.equal(await input.inputValue(),draft);
      if(touch)await send.tap();else await send.click();
      await sharedSheet.locator('.npcc-m.npc',{hasText:'Hot Beans'}).waitFor();
      assert.equal(sent.length,4,'only resumed explicit submit sends');
      assert.equal(sent[3].npcId,'calloway');assert.equal(sent[3].text,draft);
      // Missing authority closes the sheet, but a fresh normal row can
      // reopen it with the unsent text still intact.
      await input.fill('A second unsent draft');
      await page.evaluate(()=>window.__mockResidentRow(null));
      await sharedSheet.waitFor({state:'hidden'});
      if(touch)await page.touchscreen.tap(rx,ry);else await page.mouse.click(rx,ry);
      assert.equal(await sharedSheet.isVisible(),false,'missing shared actor remains unavailable');
      await page.evaluate(()=>window.__mockResidentRow('normal'));
      if(touch)await page.touchscreen.tap(rx,ry);else await page.mouse.click(rx,ry);
      await sharedSheet.waitFor();
      assert.equal(await input.inputValue(),'A second unsent draft');
      assert.equal(sent.length,4,'reconnect draft is not automatically sent');
      // Rollback removes just the editable invitation from intact chat.
      await page.goto(ORIGIN+'/__npcchat.html?npcstarters=0');
      await page.waitForFunction(()=>window.__ready);
      const [ox,oy]=await page.evaluate(()=>window.__npcAt());
      if(touch)await page.touchscreen.tap(ox,oy);else await page.mouse.click(ox,oy);
      await page.locator('#npcChat').waitFor({state:'visible'});
      assert.equal(await page.getByRole('group',{name:'Conversation starters'}).count(),0);
      assert.equal(await page.locator('#npcChat input').isEnabled(),true);
      assert.equal(sent.length,4,'rollback starts no extra request');
      // With starters enabled again, native Send submits precisely the
      // manually chosen text, once; no backend path or privilege is added.
      await page.goto(ORIGIN+'/__npcchat.html');
      await page.waitForFunction(()=>window.__ready);
      const [sx,sy]=await page.evaluate(()=>window.__npcAt());
      if(touch)await page.touchscreen.tap(sx,sy);else await page.mouse.click(sx,sy);
      await page.locator('#npcChat').waitFor({state:'visible'});
      const cityStarter=page.getByRole('button',{name:'Ask about the city'});
      if(touch)await cityStarter.tap();else await cityStarter.click();
      assert.equal(await page.locator('#npcChat input').inputValue(),'What is happening around the city today?');
      assert.equal(sent.length,4);
      if(touch)await page.locator('#npcChat button[type=submit]').tap();else await page.locator('#npcChat button[type=submit]').click();
      await page.locator('#npcChat .npcc-m.npc',{hasText:'Hot Beans'}).waitFor();
      assert.equal(sent.length,5);
      assert.equal(sent[4].npcId,'maya');assert.equal(sent[4].text,'What is happening around the city today?');
      assert.equal(await page.getByRole('group',{name:'Conversation starters'}).count(),0);
      assert.deepEqual(errors, []);
      console.log('ok', v.name, JSON.stringify({ sheet: { w: Math.round(box.width), h: Math.round(box.height), y: Math.round(box.y) } }));
    } catch (e) { failures++; console.error('FAIL', v.name, e.message); await page.screenshot({ path: join(OUT, v.name + '-fail.png') }).catch(() => {}); }
    releaseLate(); await ctx.close();
  }
} finally { await browser.close(); }
if (failures) { console.error(failures + ' view(s) failed'); process.exit(1); }
console.log('npc-chat browser smoke: tap/click opens the sheet, mocked chat round-trips, keys isolated, Esc/✕ close, drag ignored (iPhone 13, iPhone SE, desktop, short landscape)');

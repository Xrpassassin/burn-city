import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:8184').origin;
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const key = 'far-wake.last-crate.v1';
const runner = process.env.SHIPMENT_RUNNER === '1';
const desktop = process.env.SHIPMENT_DESKTOP === '1';
const receipt = runner ? /Cold cargo received/ : /Intake is open/;
try {
  const ctx = await browser.newContext({viewport:desktop?{width:1280,height:800}:{width:390,height:844},isMobile:!desktop,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== origin) return r.abort();
    if (u.pathname.startsWith('/api/')) return r.fulfill({status:404,json:{}});
    return r.continue();
  });
  await ctx.addInitScript(({key}) => {
    const old = Storage.prototype.setItem;
    window.__crateWrites = 0;
    Storage.prototype.setItem = function(k,v) {
      if (k === key) window.__crateWrites++;
      return old.call(this,k,v);
    };
  }, {key});
  const page = await ctx.newPage();
  const tap = s => page.locator(s).tap();
  const open = () => tap('#fwCrateOpen');
  const close = () => page.locator('#fwCrate').getByRole('button',{name:'Close',exact:true}).tap();
  const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const nearChief = async () => {
    assert(await page.evaluate(() => window.__citySpace.station.tp(0,-22.2,-8.6)));
    await page.waitForFunction(() => window.__citySpace.station.state()?.inside?.prompt?.crew === 'bst-dock-chief');
  };
  const followup = () => page.getByRole('button',{name:'Shipment follow-up',exact:true});
  const stage = name => page.waitForFunction(n => window.__citySpace?.state?.().stage === n,name,{timeout:70000});
  const step = name => page.locator('#fwCrateOpen[data-checkpoint='+name+']').waitFor();
  const objective = async text => {
    await page.locator('#fwCrateOpen strong').filter({hasText:text}).waitFor();
    const rect = await page.locator('#fwCrateOpen').boundingBox();
    const {width,height} = page.viewportSize();
    assert(rect.x>=0 && rect.y>=0 && rect.x+rect.width<=width && rect.y+rect.height<=height);
    assert(rect.height>=44, 'tracker remains tappable');
    for (const sel of ['#bcSpPrompt', '#bcBstLeave', '#bcBstStick']) {
      const control = page.locator(sel);
      if (!(await control.isVisible())) continue;
      const b = await control.boundingBox();
      if (!b) continue;
      assert(rect.x+rect.width<=b.x || b.x+b.width<=rect.x ||
        rect.y+rect.height<=b.y || b.y+b.height<=rect.y, 'tracker leaves '+sel+' clear');
    }
  };
  const ready = () => page.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&document.querySelector('#loader.done'),null,{timeout:130000});
  const base = origin+'/?noguide=1&noenv=1&skybox=0&q=low&live=0&noaegis=1&synccompile=1&stationtest=1&spacetest=1&spacemmo=0&spacegame=0&gof=0&fleet=0';
  await page.goto(base+'&finalshipment=1',{waitUntil:'domcontentloaded'});
  await ready();
  await open();
  await page.locator('#fwCrate [name=callsign]').fill('Rook');
  await page.locator('#fwCrate [name=background]').selectOption('clinic');
  await page.getByRole('button',{name:'Accept the courier job'}).tap();
  await step('port');
  assert.equal((await state()).callsign,'Rook');
  assert(await page.locator('#fwCrate').evaluate(el => {
    const r=el.getBoundingClientRect(); return r.right<=innerWidth && r.bottom<=innerHeight && r.left>=0 && r.top>=0;
  }));
  await close();
  await objective('Reach orbit');
  await tap('#bcMoveGamesOpen');await tap('#bcMgGamesTab');await tap('[data-game=space-rpg]');
  // Skip only the climb and approach distance; use the actual flight entry,
  // public touch docking, station interior and mission UI for the rest.
  await page.waitForFunction(()=>window.__citySpace.roam?.toSpace(),null,{timeout:60000});
  await stage('space');
  await step('orbit');
  await objective('Hail Burn Station');
  await open();
  await page.getByRole('button',{name:'Hail on the clinic channel'}).tap();
  await step('cleared');
  await close();
  await objective('Dock at Burn Station');
  assert(await page.evaluate(()=>window.__citySpace.roam.tp('burn-station')));
  await tap('#bcSpPrompt[data-action=dock-station]');
  await stage('bst-docked');
  await tap('#bcSpPrompt[data-action=choose]');
  await page.getByRole('group',{name:'Nearby flight actions'}).getByRole('button',{name:'Enter Burn Station',exact:true}).tap();
  await stage('bst-inside');
  await step('pad');
  await objective('Choose a recipient');
  await page.waitForFunction(() => window.__citySpace.station.shipment()?.delivered === false);
  await open();
  const before = await page.evaluate(()=>window.__crateWrites);
  await page.getByRole('radio',{name: runner ? /Hand it to the shuttle runner/ : /Hand it to the outpost medic/}).check();
  const confirm = page.getByRole('button',{name:'Confirm handoff'});
  if (runner) await confirm.tap(); else await confirm.press('Enter');
  await step('complete');
  await objective('Delivery logged');
  assert.equal(await page.evaluate(()=>window.__crateWrites),before+1);
  await page.waitForFunction(() => window.__citySpace.station.shipment()?.delivered);
  assert.deepEqual(await page.evaluate(() => window.__citySpace.station.shipment()), {clinicOpen:!runner,shuttleOpen:runner,delivered:true});
  await open();
  assert.match(await page.locator('#fwCrate').innerText(), /Delivery logged/);
  const finish = await state();
  assert.deepEqual([finish.callsign,finish.background,finish.step,finish.recipient],['Rook','clinic','complete', runner ? 'runner' : 'medic']);
  // A completed save must remain intact when the city is reopened without the opt-in.
  await close();
  await nearChief();
  assert.equal(await followup().count(),0,'no retrospective line on the delivery visit');
  await page.getByRole('button',{name:/Leave/}).filter({visible:true}).first().tap();
  await stage('bst-docked');
  await page.waitForFunction(() => window.__citySpace.station.shipment() === null);
  await tap('#bcSpPrompt[data-action=choose]');
  await page.getByRole('group',{name:'Nearby flight actions'}).getByRole('button',{name:'Enter Burn Station',exact:true}).tap();
  await stage('bst-inside');
  await nearChief();
  await followup().waitFor();
  const chief = page.locator('#bcBst .shipment-reply');
  if (runner) await followup().tap(); else await page.keyboard.press('e');
  assert.match(await chief.innerText(), runner ? /Cold shuttle made all three relays/ : /Three patients went home/);
  await followup().tap();
  assert.equal(await chief.locator('strong').count(),1,'repeated interaction cannot stack a caption');
  assert.equal(await page.evaluate(()=>window.__crateWrites),before+1,'the follow-up must not write');
  await tap('#bcBstLeave');
  await stage('bst-docked');
  assert.equal(await chief.textContent(),'');

  await page.goto(base,{waitUntil:'domcontentloaded'});
  await ready();
  assert.equal(await page.locator('#fwCrateOpen').count(),0);
  assert.equal(await page.evaluate(()=>window.__crateWrites),0);
  assert.deepEqual(await state(),finish);
  await page.goto(base+'&finalshipment=1',{waitUntil:'domcontentloaded'});
  await ready();
  await open();
  assert.match(await page.locator('#fwCrate').innerText(), receipt);
  assert.equal(await page.locator('#fwCrate').getByRole('radio',{name:/Hand it to/}).count(),0);
  assert.deepEqual(await state(),finish);
  console.log('Far Wake '+(desktop?'desktop':'mobile')+': real orbit and docking, chosen hatch opens and clears on exit, one write, private dock-chief follow-up on return, saved recap, normal route unchanged.');
} finally { await browser.close(); }

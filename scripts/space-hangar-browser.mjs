import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import * as G from '../client/space/gof-core.mjs';

const base=process.argv[2]||'http://127.0.0.1:8098';
let s={...G.defaultState(),dockAt:1,docked:'burn-station',credits:6000};
s=G.upgrade(G.upgrade(s,'cargo').state,'weapon').state;
const browser=await chromium.launch();
try {
 const ctx=await browser.newContext({viewport:{width:390,height:760},isMobile:true,hasTouch:true});
 await ctx.route('**/api/space/gof',r=>{
  const b=r.request().method()==='POST'?r.request().postDataJSON():null;let result={ok:true};
  if(b?.op==='ship')result=G.buyShip(s,b.ship,b);
  if(b?.op==='upgrade')result=G.upgrade(s,b.slot,b.ship,b.level);
  if(b?.op==='fit-weapon')result=G.fitWeapon(s,b.ship,b.bank,b.level,b.activate);
  if(result.state)s=result.state;
  return r.fulfill({json:{...result,view:G.view(s,Date.UTC(2026,11,9))}});
 });
 const page=await ctx.newPage();
 await page.goto(base+'/city-credits.html');
 await page.evaluate(async()=>{
  const net=await import('/space/gof-net.mjs'), ui=await import('/space/gof-ui.mjs');await net.refresh();
  ui.openTerminal('burn-station',{tab:'ship'});
 });
 const pick=page.getByRole('combobox',{name:'Ship to upgrade'});
 await pick.waitFor();assert.equal(await pick.inputValue(),'cb1');
 await page.locator('[data-ship=talon]').getByRole('button',{name:'Review purchase'}).tap();
 const quote=page.getByRole('group',{name:'Buy Talon Fighter · 1200 cr'});
 // Tap the row's label (as a thumb does): on the emulated phone the dialog is a little wider than the viewport, so
// Playwright's click point for the 22 px box lands on its own <label> and check() retries until timeout.
const cargoMove=quote.getByRole('checkbox',{name:'Cargo bay Mk II'});
await quote.locator('label',{hasText:'Cargo bay Mk II'}).tap();
assert.equal(await cargoMove.isChecked(),true,'tapping the Cargo bay row selects it');
 await quote.getByRole('button',{name:'Buy and fly'}).tap();
 await page.getByText('Bought the Talon Fighter for 1200 cr').waitFor();
 assert.equal(await pick.inputValue(),'talon');
 assert.equal(s.eq.cargo,2);assert.equal(s.eq.weapon,1);assert.equal(s.eqByShip.cb1.weapon,2);assert.equal(s.eqByShip.cb1.cargo,1);
 await page.getByRole('combobox',{name:'Weapon hardpoint 2'}).waitFor();
 await pick.selectOption('cb1');
 await page.locator('[data-slot=shield]').getByRole('button',{name:'Upgrade'}).tap();
 await page.getByText('CB1 Explorer: Shield Mk II').waitFor();
 assert.equal(s.ship,'talon');assert.equal(s.eq.shield,1);assert.equal(s.eqByShip.cb1.shield,2);
 await pick.selectOption('talon');
 await page.locator('[data-slot=weapon]').getByRole('button',{name:'Upgrade'}).tap();
 await page.getByText('Talon Fighter: Weapon Mk II').waitFor();
 await page.getByRole('combobox',{name:'Weapon hardpoint 2'}).selectOption('1');
 await page.getByText('Weapon fit updated').waitFor();
 await page.getByRole('button',{name:'Use',exact:true}).tap();
 await page.getByText('Active weapon updated').waitFor();
 assert.equal(G.activeWeaponLevel(s),1);
 console.log('Mobile shipyard: active hull default, docked-hull upgrade, selective purchase transfer, and weapon bank selection passed.');
}finally{await browser.close();}

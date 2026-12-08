// Optional real Chromium smoke: PLAYWRIGHT_DIR=/path/to/dir node scripts/space-settings-smoke.mjs http://localhost:8080
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=(process.argv[2]||'http://127.0.0.1:8080').replace(/\/$/,'');
const url=base+'/?q=low&noguide=1&spacetest=1&debug=1&weather=clear&spacemmo=0&gof=0&shipmodels=0&station=0';
const browser=await chromium.launch({...(process.env.PLAYWRIGHT_EXECUTABLE&&{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}),
 args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
async function poll(page,fn,timeout=120000){
  await page.waitForFunction(fn,null,{timeout,polling:300});
}
async function openMenu(page){
  const gear=page.getByRole('button',{name:'Settings',exact:true});
  if(await gear.isVisible())await gear.click({force:true});
  else await page.evaluate(()=>window.__bcMenu.open());
  await page.getByRole('dialog',{name:'Settings',exact:true}).waitFor({state:'visible'});
}
async function init(page){
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  await poll(page,()=>window.__ready&&window.__citySpace?.ready&&!!window.__bcMenu);
}
try{
 const page=await browser.newPage({viewport:{width:780,height:500},serviceWorkers:'block'});
 await init(page);await openMenu(page);await page.getByRole('tab',{name:'Space',exact:true}).click();
 assert.equal(await page.getByRole('slider',{name:'Space steering sensitivity'}).getAttribute('aria-valuetext'),'100%');
 assert.equal(await page.getByRole('checkbox',{name:'Steering aim assist'}).isChecked(),true);
 await page.getByRole('button',{name:'Change Fire (F / Space)',exact:true}).click();await page.keyboard.press('w');
 await page.getByRole('status').filter({hasText:'already used by Pitch up'}).waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>window.__bcMenu.isOpen()),true);
 await page.getByRole('button',{name:'Change Fire (F / Space)',exact:true}).click();await page.keyboard.press('k');
 await page.getByRole('button',{name:'Change Fire (K)',exact:true}).waitFor();
 await page.getByRole('checkbox',{name:'Invert pitch'}).check();
 await page.getByRole('checkbox',{name:'Steering aim assist'}).uncheck();
 await page.getByRole('slider',{name:'Space steering sensitivity'}).evaluate(el=>{el.value='135';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.reload({waitUntil:'domcontentloaded'});await poll(page,()=>window.__ready&&window.__citySpace?.ready&&!!window.__bcMenu);
 await openMenu(page);await page.getByRole('tab',{name:'Space',exact:true}).click();
 await page.getByRole('button',{name:'Change Fire (K)',exact:true}).waitFor();
 assert.equal(await page.getByRole('checkbox',{name:'Invert pitch'}).isChecked(),true);
 assert.equal(await page.getByRole('slider',{name:'Space steering sensitivity'}).getAttribute('aria-valuetext'),'135%');
 await page.getByRole('button',{name:'Close settings',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})),true);
 await poll(page,()=>window.__citySpace.roam.state().ready&&window.__citySpace.roam.state().stage==='pilot',180000);
 assert.equal(await page.evaluate(()=>window.__citySpace.roam.toSpace()),true);
 await poll(page,()=>window.__citySpace.roam.state().stage==='space'&&window.__citySpace.war?.stats().flying,180000);
 const shots=()=>page.evaluate(()=>window.__citySpace.war.stats().shots);
 const before=await shots();
 await page.keyboard.down('f');await page.waitForTimeout(550);await page.keyboard.up('f');assert.equal(await shots(),before);
 await page.keyboard.down('k');await poll(page,()=>window.__citySpace.war.stats().shots>0,12000);await page.keyboard.up('k');
 await openMenu(page);assert.equal(await page.evaluate(()=>window.__bcMenu.tab()),'space');
 await page.getByRole('button',{name:'Reset this tab to defaults'}).click();await page.getByRole('button',{name:'Reset this tab to defaults'}).click();
 await page.getByRole('button',{name:'Change Fire (F / Space)',exact:true}).waitFor();
 assert.equal(await page.getByRole('checkbox',{name:'Invert pitch'}).isChecked(),false);
 await page.close();
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await init(phone);await openMenu(phone);await phone.getByRole('tab',{name:'Space',exact:true}).tap();
 for(const control of [phone.getByRole('slider',{name:'Space steering sensitivity'}),phone.getByRole('checkbox',{name:'Invert pitch'})]){
  const b=await control.boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=390);
 }
 console.log('Space settings: actual City menu, conflict/cancel, saved settings, CB1 flight remap and 390px mobile tab verified');
}finally{await browser.close();}

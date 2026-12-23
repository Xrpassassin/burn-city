// Phone check for the draft DEV bulk checkout preview, portrait and landscape.
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(process.env.PLAYWRIGHT_FROM||import.meta.url);
const {chromium}=require('playwright');
const port=8098,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['scripts/estates-bulk-checkout-preview-server.cjs'],{env:{...process.env,PORT:String(port)},stdio:'ignore'});
const out=process.env.SHOT_DIR||'/workspace/verify';
try{
 for(let i=0;i<50;i++){try{await fetch(base+'/preview-api/state');break;}catch{await new Promise(r=>setTimeout(r,100));}}
 const browser=await chromium.launch();
 for(const [name,viewport] of [['portrait',{width:390,height:844}],['landscape',{width:844,height:390}]]){
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/estates-bulk-checkout-preview.html?preview=1');
  await page.selectOption('#bulk-mode','top');
  await page.fill('#bulk-quantity','25');
  await page.tap('#bulk-review');
  await page.waitForSelector('#bulk-settle');
  assert.equal(await page.locator('#bulk-result tbody tr').count(),25,name+' review lists 25 lots');
  assert.equal(await page.locator('#bulk-result h2').innerText(),'2 · Review');
  await page.tap('#bulk-settle');
  await page.waitForSelector('#bulk-settled');
  const text=await page.locator('#bulk-settled').innerText();
  assert.match(text,/25 permanent titles issued/);
  assert.match(text,/duplicate rejected/);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert.ok(overflow<=1,name+' horizontal overflow '+overflow);
  for(const sel of ['#bulk-review','#bulk-quantity','#bulk-mode']){
   const box=await page.locator(sel).boundingBox();
   assert.ok(box&&box.height>=44&&box.x>=0&&box.x+box.width<=viewport.width+1,name+' '+sel+' fits and is tappable');
  }
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:out+'/estates-bulk-'+name+'.png',fullPage:true});
  console.log(JSON.stringify({name,viewport,settled:text,overflow}));
  await page.close();
 }
 // Unqualified buyer is refused distribution.
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 await page.goto(base+'/estates-bulk-checkout-preview.html?preview=1');
 await page.selectOption('#bulk-dev','new');await page.selectOption('#bulk-mode','top');await page.tap('#bulk-review');
 await page.waitForFunction(()=>document.getElementById('bulk-status').classList.contains('bulk-error'));
 assert.match(await page.locator('#bulk-status').innerText(),/75 XRP/);
 console.log('unqualified buyer refused distribution: ok');
 await browser.close();
}finally{server.kill();}

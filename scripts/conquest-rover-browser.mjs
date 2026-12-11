import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const touch of [true,false]) {
    const context = await browser.newContext({viewport:touch?{width:320,height:568}:{width:1024,height:768},hasTouch:touch,isMobile:touch});
    try {
      const page = await context.newPage(), faults=[], calls=[];
      page.on('pageerror', e=>faults.push(e.message));
      await context.route('**/api/**',r=>{calls.push(r.request().method()+' '+r.request().url());return r.fulfill({status:404,json:{}})});
      const q='?conquesttest=1&tier=low&coop=0&practice=0&sector=ash-field&vehicle=rover&cutscenes=0';
      await page.goto(base+'/conquest/'+q);
      await page.locator('#cqDeploy').click();
      const action=page.getByRole('button',{name:'Enter rover'});
      await action.waitFor();
      assert.ok((await action.boundingBox()).height >=44);
      if(touch) await action.tap(); else await page.keyboard.press('e');
      await page.getByRole('button',{name:'Exit rover'}).waitFor();
      const before=await page.evaluate(()=>window.__stonefireRoverTest());
      if(touch){
        const cdp=await context.newCDPSession(page);
        const {x,y,width,height}=await page.locator('#cqStick').boundingBox();
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width*.70,y:y+height*.12,id:1}]});
        await page.waitForFunction(({x,z,yaw})=>{const p=window.__stonefireRoverTest();return Math.hypot(p.x-x,p.z-z)>1 && Math.abs(p.yaw-yaw)>.1},before);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await page.getByRole('button',{name:'Exit rover'}).tap();
      } else {
        await page.keyboard.down('ArrowUp');await page.keyboard.down('ArrowRight');
        await page.waitForFunction(({x,z,yaw})=>{const p=window.__stonefireRoverTest();return Math.hypot(p.x-x,p.z-z)>1 && Math.abs(p.yaw-yaw)>.1},before);
        await page.keyboard.up('ArrowUp');await page.keyboard.up('ArrowRight');await page.keyboard.press('e');
      }
      await action.waitFor();
      assert.equal(await page.evaluate(()=>window.__stonefireRoverTest().mounted),false);
      assert.deepEqual(calls,[],'the driving range never reads or writes gameplay APIs');
      assert.deepEqual(faults,[]);
      await page.goto(base+'/conquest/'+q.replace('practice=0','practice=1'));
      await page.locator('#cqDeploy').waitFor();
      assert.equal(await page.locator('#cqRover').count(),0,'recorded practice never loads a vehicle');
      console.log(touch?'320px touch stick enters, drives, turns, exits':'Desktop E / arrow keys enter, drive, turn, exit');
    } finally {await context.close();}
  }
} finally {await browser.close();}

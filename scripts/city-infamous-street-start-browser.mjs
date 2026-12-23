import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  for(const [width,height,touch,pos] of [[960,700,false,'104,5,0'],[390,844,true,'-104,-5,0']]){
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height},hasTouch:touch,isMobile:touch});
    await ctx.routeWebSocket(url => url.origin !== base.replace(/^http/, 'ws'), socket => socket.close());
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const page=await ctx.newPage();
    const query=new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',citysrv:base});
    await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround,null,{timeout:90000});
    const actor=()=>page.evaluate(()=>window.__city.P.pos.toArray());
    const press=locator=>touch?locator.tap():locator.click();
    const open=async ()=>{
      const settings=page.getByRole('button',{name:'Settings',exact:true});
      if(await settings.isVisible()){
        await press(settings);
        await press(page.getByRole('tab',{name:'Destinations',exact:true}));
      }else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
      await press(page.locator('[data-city-action="infamous"]'));
      await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
    };
    const start=await actor();
    assert.ok(Math.abs(start[0])>80,'well outside the Plaza');
    await open();
    await press(page.getByRole('button',{name:'Cancel',exact:true}));
    assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
    await open();
    await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
    await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:12000});
    const entered=await actor();
    assert.ok(Math.hypot(entered[0]-start[0],entered[2]-start[2])<.25,'same street position');
    await press(page.getByRole('button',{name:'Stand down',exact:true}));
    await page.waitForFunction(()=>!window.__cityWanted.active);
    const stood=await actor();
    assert.ok(Math.hypot(stood[0]-start[0],stood[2]-start[2])<.25,'stand down in place');
    console.log(`${width}×${height}: cancel stays passive, opted in and stood down in distant district without teleport`);
    await ctx.close();
  }
}finally{await browser.close();}

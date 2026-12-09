import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url=(process.argv[2] || 'http://127.0.0.1:8080')+'/conquest/?conquesttest=1&coop=0&practice=0&tier=low';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const [width,height,touch,degraded] of [[390,844,true,false],[1024,720,false,false],[568,320,true,true]]) {
    const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch});
    try {
      if (degraded) await ctx.route('**/kenney-satelliteDish.glb',r=>r.abort());
      await ctx.route('**/api/**',r=>r.fulfill({status:404,json:{}}));
      const page=await ctx.newPage(), faults=[];
      page.on('pageerror',e=>faults.push(e.message));
      await page.goto(url);
      await page.getByRole('button',{name:'Deploy as Trooper'}).click();
      await page.waitForFunction(()=>document.getElementById('cqView').dataset.conquestLandmarks);
      const stats=await page.evaluate(async()=>{
        const t=window.__conquest, {makeMap}=await import('/conquest/conquest-core.mjs');
        return { ...JSON.parse(document.getElementById('cqView').dataset.conquestLandmarks), same:JSON.stringify(t.st.map)===JSON.stringify(makeMap(t.st.map.sector)), alive:t.alive };
      });
      assert.deepEqual(stats.markings,['A','B','C']);
      assert.deepEqual(stats.props,degraded?['A','C']:['A','B','C']);
      assert.ok(stats.same && stats.alive && stats.vertices>0 && stats.vertices<1000);
      assert.deepEqual(faults,[]);
      console.log(width+'x'+height,JSON.stringify(stats));
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

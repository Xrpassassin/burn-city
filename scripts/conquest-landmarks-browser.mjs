import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url=(process.argv[2] || 'http://127.0.0.1:8080')+'/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&tier=low';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const [width,height,touch,degraded,sector,name,style,post] of [[390,844,true,false,'ash-field','Stonefire Refinery','refinery','Intake Pipes'],[1024,720,false,false,'cri-shoals','Veil Shoals Array','glass','Border Arch'],[568,320,true,true,'burn-drift','Iron Drift Relay','relay','Cargo Pad']]) {
    const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch});
    try {
      if (degraded) await ctx.route('**/kenney-satelliteDish.glb',r=>r.abort());
      await ctx.route('**/api/**',r=>r.fulfill({status:404,json:{}}));
      const page=await ctx.newPage(), faults=[];
      page.on('console',msg=>{ if(/THREE.WebGLProgram: Shader Error/.test(msg.text()))faults.push(msg.text()); });
      page.on('pageerror',e=>faults.push(e.message));
      await page.goto(url+'&cutscenes=0&guns=0&neartroops=0&sector='+sector);
      assert.equal(await page.locator('#cqTitle').textContent(),name);
      assert.match(await page.locator('#cqBrief').textContent(),/^Ground practice · /);
      assert.equal(await page.locator('#cqSpawns [data-post=A]').textContent(),'A · '+post);
      await page.getByRole('button',{name:'Deploy as Trooper'}).click();
      await page.waitForFunction(()=>document.getElementById('cqView').dataset.conquestLandmarks);
      const stats=await page.evaluate(async()=>{
        const t=window.__conquest, {makeMap}=await import('/conquest/conquest-core.mjs');
        return { ...JSON.parse(document.getElementById('cqView').dataset.conquestLandmarks), surface:document.getElementById('cqView').dataset.conquestSurface, same:JSON.stringify(t.st.map)===JSON.stringify(makeMap(t.st.map.sector)), alive:t.alive };
      });
      assert.equal(stats.style,style);
      assert.equal(stats.surface,style);
      assert.equal(stats.refineryGantry,sector==='ash-field');
      assert.deepEqual(stats.markings,['A','B','C']);
      assert.deepEqual(stats.props,degraded?['A','C']:['A','B','C']);
      assert.ok(stats.same && stats.alive && stats.vertices>0 && stats.vertices<1000);
      assert.deepEqual(faults,[]);
      console.log(width+'x'+height,JSON.stringify(stats));
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

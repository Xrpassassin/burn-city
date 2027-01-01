import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
try {
  for (const still of [false, true]) {
    const ctx = await browser.newContext({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true });
    try {
      const page = await ctx.newPage();
      const faults = [];
      page.on('pageerror', err => faults.push(err.message));
      page.on('console', msg => { if (/THREE.WebGLProgram: Shader Error/.test(msg.text())) faults.push(msg.text()); });
      await ctx.route('**/api/**', r => r.fulfill({ status:404, json:{} }));
      await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&commander=0&tier=low&cutscenes=0&stilltroops=' + (still ? 1 : 0));
      await page.locator('#cqDeploy').click();
      await page.waitForFunction(() => {
        const t = window.__conquest;
        return t?.alive && t.crowdDetail().length === 1 && Object.keys(t.modelSockets()).length === 8;
      }, {}, {timeout:45000});
      const count = await page.evaluate(() => {
        const t = window.__conquest;
        t.st.map.rocks.length = 0;
        t.tp(0,100); t.aim(0,0);
        t.P.hp=1e6;
        let n = 0;
        for (const u of t.st.units) if (u !== t.P) {
          Object.assign(u, { x:(n++%5-2)*4, z:-30, hp:1e6, cd:1000 });
        }
        return n;
      });
      await page.waitForFunction(({count,still}) => {
        const t = window.__conquest, [entry] = t.crowdDetail(), near = t.near();
        return entry.still === still && entry.count === count && near?.shown === 0;
      }, {count,still}, {timeout:20000});
      const m = await page.evaluate(() => ({ ...window.__conquest.models(), sockets: window.__conquest.modelSockets() }));
      assert.equal(m.fallback,0,'all distant AI use textured body geometry, even without VAT');
      assert.ok(m.sockets['plasma-pistol'][2] > m.sockets.marksman[2], 'compact and long models use different muzzle positions');
      assert.deepEqual(faults,[]);
      console.log('130m: '+ count + ' full '+(still?'still':'animated')+' silhouettes and '+Object.keys(m.sockets).length+' measured weapon sockets');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

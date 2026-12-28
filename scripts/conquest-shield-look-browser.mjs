import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const base = process.argv[2] || 'http://127.0.0.1:8080';
try {
  for (const reduced of ['no-preference', 'reduce']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: reduced });
    try {
      const faults = []; page.on('pageerror', e => faults.push(e.message));
      page.on('console', e => { if (/Shader Error|VALIDATE_STATUS/.test(e.text())) faults.push(e.text()); });
      await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
      await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&tier=low&commander=0&cutscenes=0');
      await page.locator('#cqDeploy').click();
      await page.waitForFunction(() => window.__conquest?.alive && window.__conquest.models().playerVisible && window.__conquest.near());
      await page.evaluate(() => {
        const t = window.__conquest;
        t.tp(0, 0); t.aim(0, -.08); t.P.hp = 10000;
        for (const u of t.st.units) if (u.ai) { u.alive = false; u.respawn = 1e9; u.bench = true; }
      });
      await page.waitForFunction(() => window.__conquestShieldSkin().observed[window.__conquest.P.id] === window.__conquest.P.sh && window.__conquest.P.sh >= 12);
      const baseline = await page.evaluate(() => window.__conquestShieldSkin());
      assert.equal(baseline.painted,0);
      assert.equal(baseline.reducedMotion, reduced === 'reduce');
      const hit = ai => page.evaluate(async bot => {
        const t = window.__conquest, K = await import('/conquest/conquest-core.mjs');
        const u = bot ? t.st.units.find(u => u.ai && u.alive) : t.P;
        const before = window.__conquestShieldSkin().renderedByActor[u.id] || 0, shield = u.sh;
        K.hurt(t.st, u, bot ? 14 : 12);
        return { id:u.id, before, damage:shield - u.sh };
      }, ai);
      const drawn = ({id,before}) => page.waitForFunction(({id,before}) =>
        (window.__conquestShieldSkin().renderedByActor[id] || 0) > before, {id,before});
      const player = await hit(false);
      assert.equal(player.damage,12);
      await drawn(player);
      assert.equal(await page.locator('#cqHit.sh').count(),0);
      await page.waitForFunction(() => window.__conquestShieldSkin().painted === 0 && window.__conquestShieldSkin().active === 0);
      // Put one shield-equipped AI in the existing nearest-troop pool.
      await page.evaluate(() => {
        const t = window.__conquest, npc = t.st.units.find(u => u.ai && u.side === 'e');
        Object.assign(npc, { alive: true, hp: 100, x: 1.8, z: -7, sh: 50, shMax: 50, shT: t.st.t,
          target: null, goal: { x: 1.8, z: -7 }, heard: null, lead: true, moving: false, post: null,
          seekT: 1e6, goalT: 1e6, abT: 1e6, cd: 1e6 });
      });
      await page.waitForFunction(() => {
        const t = window.__conquest, npc = t.st.units.find(u => u.ai && u.alive);
        return t.near().shown === 1 && window.__conquestShieldSkin().observed[npc?.id] === 50;
      });
      const npc = await hit(true);
      assert.notEqual(npc.id,player.id);
      assert.equal(npc.damage,14);
      await drawn(npc);
      await page.waitForFunction(() => window.__conquestShieldSkin().painted === 0 && window.__conquestShieldSkin().active === 0);
      assert.deepEqual(faults, []);
      console.log(reduced + ': rendered and faded skin-following shield on player and nearby AI; no global flash');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }

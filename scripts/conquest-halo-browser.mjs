// node scripts/conquest-halo-browser.mjs http://127.0.0.1:8080 — Halo-style combat on the real page (iPhone SE portrait +
// desktop): shield bar + recharge, automatic melee and desktop F, grenade throw (flies, blasts, splashes), weapon pickup prompt + take
// + run dry back to your own gun, aim marking, and ?halo=0 turning all of it off. Writes screenshots when SHOTS=dir.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8080', shots = process.env.SHOTS;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const until = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms });
try {
  for (const [width, height, touch] of [[320, 568, true], [1024, 720, false]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    try {
      const faults = []; page.on('pageerror', e => faults.push(e.message));
      await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
      await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&tier=low&commander=0', { waitUntil: 'domcontentloaded' });
      await page.locator('#cqDeploy').waitFor({ timeout: 60000 });
      await page.evaluate(() => { const b = document.getElementById('cqAutoFire'); b.checked = false; b.dispatchEvent(new Event('change')); });
      if (!touch) await page.evaluate(() => { const b = document.getElementById('cqAutoMelee'); b.checked = false; b.dispatchEvent(new Event('change')); });
      await page.locator('#cqDeploy').click({ timeout: 60000 });
      await until(page, () => window.__conquest?.alive && window.__conquest.halo());
      // a quiet field: every AI benched far away, rocks gone, one foe placed by each check
      await page.evaluate(() => { const t = window.__conquest; t.st.map.rocks.length = 0; for (const u of t.st.units) if (u.ai) { u.alive = false; u.respawn = 1e9; u.bench = true; } t.tp(0, 0); t.aim(0, -.1); t.P.hp = 1e4; });
      const s0 = await page.evaluate(() => window.__conquest.halo());
      assert.ok(s0.shMax > 0 && s0.sh === s0.shMax && s0.nades === 2, 'spawn with full shield and two grenades');
      // shield: a hit takes shield first, the bar shows it, it recharges after the delay
      await page.evaluate(() => { const { st, P } = window.__conquest; P.sh = P.shMax * .3; P.shT = st.t; });
      await until(page, () => { const w = parseFloat(document.getElementById('cqSh').style.width); return w > 20 && w < 40; });
      if (shots) await page.screenshot({ path: `${shots}/halo-shield-${width}.png` });
      await until(page, () => { const { P } = window.__conquest; return P.sh >= P.shMax - .01; }, null, 30000);
      // Melee: automatic when close and facing a foe on touch; desktop fallback using F.
      const place = (cls, x, z) => page.evaluate(([cls, x, z]) => { const { st } = window.__conquest; const v = st.units.find(u => u.ai && u.side === 'e' && !u.alive); Object.assign(v, { cls, alive: true, bench: true, x, z, hp: 100, sh: 0, shMax: 0, yaw: 0, ai: true, nades: 0 }); return v.id; }, [cls, x, z]);
      // keep the placed foe still: the core only moves AI in step(); pin it each frame
      await page.evaluate(() => { const { st } = window.__conquest; const pin = () => { for (const u of st.units) if (u.pin) { u.x = u.pin[0]; u.z = u.pin[1]; } requestAnimationFrame(pin); }; pin(); });
      const id = await place('trooper', 0, -1.4); await page.evaluate(id => { const v = window.__conquest.st.units.find(u => u.id === id); v.pin = [0, -1.4]; }, id);
      await page.evaluate(() => window.__conquest.aim(0, -.1));
      assert.equal(await page.locator('#cqMelee').isVisible(), false, 'no dedicated melee button in default touch setup');
      if (!touch) await page.keyboard.press('f');
      await until(page, id => { const v = window.__conquest.st.units.find(u => u.id === id); return !v.alive || v.hp < 100; }, id, 8000);
      await page.evaluate(id => { const v = window.__conquest.st.units.find(u => u.id === id); v.alive = false; v.pin = null; }, id);
      // pickup: kill a heavy next to you -> its gun drops -> prompt -> take -> heavy weapon in hand
      const hid = await place('heavy', 1.2, 0);
      await page.evaluate(async hid => { const { st, P } = window.__conquest, K = await import('/conquest/conquest-core.mjs'); st.drops = []; const v = st.units.find(u => u.id === hid); v.pin = [1.2, 0]; K.hurt(st, v, 500, P); }, hid);
      await until(page, () => !document.getElementById('cqPick').hidden);
      assert.match(await page.locator('#cqPick').textContent(), /take .*Heavy/i);
      if (shots) await page.screenshot({ path: `${shots}/halo-pick-${width}.png` });
      { const pb = await page.locator('#cqPick').boundingBox(), hit = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
        assert.ok(pb.width > 120 && pb.height >= 40, `prompt is a real tap target ${JSON.stringify(pb)}`);
        for (const sel of ['#cqVit', '#cqMelee', '#cqNade', '#cqFire', '#cqZoom', '#cqAb', '#cqReload', '#cqCross', '#cqStick']) { const b = await page.locator(sel).boundingBox(); if (b) assert.ok(!hit(pb, b), `prompt overlaps ${sel}`); } }
      if (touch) await page.locator('#cqPick').tap(); else await page.keyboard.press('e');
      await until(page, () => window.__conquest.P.pick?.cls === 'heavy');
      assert.match(await page.locator('#cqCls').textContent(), /Heavy · 2 mags/);
      // run the picked gun dry: 3 magazines, then back to your own
      await page.evaluate(() => { const { P } = window.__conquest; P.pick.mags = 0; P.mag = 1; P.cd = 0; P.reload = 0; window.__conquest.fire(true); });
      await until(page, () => !window.__conquest.P.pick);
      await page.evaluate(() => window.__conquest.fire(false));
      // grenade: throw at a foe ~12 m out, it flies, blasts, hurts
      const gid = await place('trooper', 0, -12); await page.evaluate(gid => { const v = window.__conquest.st.units.find(u => u.id === gid); v.pin = [0, -12]; }, gid);
      await page.evaluate(() => window.__conquest.aim(0, -.08));
      if (touch) await page.locator('#cqNade').tap(); else await page.keyboard.press('g');
      await until(page, () => window.__conquest.halo().nades === 1, null, 15000);
      if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/halo-nade-${width}.png` }); }
      await until(page, () => window.__conquest.st.booms?.some(b => b.nade && b.side === 'p'), null, 60000);
      if (shots) await page.screenshot({ path: `${shots}/halo-blast-${width}.png` });
      const blast = await page.evaluate(gid => { const { st } = window.__conquest, b = st.booms.filter(b => b.nade && b.side === 'p').at(-1), v = st.units.find(u => u.id === gid), P = window.__conquest.P; return { x: b.x - P.x, z: b.z - P.z, hp: v.hp, alive: v.alive }; }, gid);
      assert.ok(Math.abs(blast.x) < 2.5 && blast.z < -6 && blast.z > -30, `grenade flew straight ahead along the aim (${JSON.stringify(blast)})`);
      // aim marking: the foe under the crosshair is st.aimedAt
      await page.evaluate(gid => { const v = window.__conquest.st.units.find(u => u.id === gid); v.alive = false; v.pin = null; }, gid);
      const aid = await place('trooper', 0, -14); await page.evaluate(aid => { const v = window.__conquest.st.units.find(u => u.id === aid); v.pin = [0, -14]; v.sh = 50; v.shMax = 50; }, aid);
      let marked = null;
      for (const p of [-.1, -.07, -.04, -.01, .02]) { for (const y of [0, -.03, .03, -.06, .06]) { await page.evaluate(([y, p]) => window.__conquest.aim(y, p), [y, p]); await page.waitForTimeout(700); marked = await page.evaluate(() => window.__conquest.st.aimedAt); if (marked === aid) break; } if (marked === aid) break; }
      assert.equal(marked, aid, 'the foe under the crosshair is marked for the AI');
      // HUD: new buttons are usable touch targets inside the viewport and clear of each other
      if (touch) for (const sel of ['#cqNade']) { const b = await page.locator(sel).boundingBox(); assert.ok(b && b.width >= 44 && b.height >= 44 && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, sel); }
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ width, touch, s0, blast, marked }));
    } finally { await page.close(); }
  }
  // kill switch: ?halo=0 = no shield bar, no buttons, no shields in the core
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
  await page.goto(base + '/conquest/?incursion=0&conquesttest=1&coop=0&practice=0&tier=low&halo=0', { waitUntil: 'domcontentloaded' });
  await page.locator('#cqDeploy').click({ timeout: 60000 });
  await until(page, () => window.__conquest?.alive);
  const off = await page.evaluate(() => ({ halo: window.__conquest.halo(), melee: !!document.getElementById('cqMelee'), sh: window.__conquest.P.shMax || 0, st: window.__conquest.st.halo }));
  assert.deepEqual(off, { halo: null, melee: false, sh: 0, st: false });
  await page.close();
  console.log('conquest halo browser checks passed');
} finally { await browser.close(); }

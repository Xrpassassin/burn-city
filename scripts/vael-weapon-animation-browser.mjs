// From the repository root: install Playwright locally, then run this script.
// File-backed by default. For a local BURN City server, set VAEL_URL.
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.VAEL_URL || 'http://vael-motion.local';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 960, height: 640 },
      hasTouch: touch, isMobile: touch, deviceScaleFactor: 1,
    });
    if (!process.env.VAEL_URL) {
      const root = resolve('client');
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        const pathname = decodeURIComponent(url.pathname);
        const path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
        const file = path.startsWith(root + sep) && (await stat(path).catch(() => null))?.isFile();
        if (file) await route.fulfill({ path, ...(pathname.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) });
        else await route.fulfill({ status: 404 });
      });
      await page.routeWebSocket('**/*', socket => socket.close());
    }
    const failures = [];
    page.on('pageerror', e => failures.push(String(e)));
    await page.route(base + '/motion-qa.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Vael QA</title>' }));
    await page.goto(base + '/motion-qa.html');
    const kits = ['rusty_blade', 'steel_claymore', 'ember_dagger', 'ash_spear', 'oak_staff', 'hunting_bow', 'light_crossbow', 'throwing_knives'];
    await page.evaluate(async ids => {
      const R = await import('/undercroft/rpg-core.mjs'), save = R.emptySave();
      const H = save.hero = R.newHero({ name: 'Motion QA', race: 'human', cls: 'sentinel' });
      for (const id of ids) if (!H.inv.some(i => i.id === id)) R.addItem(H, id);
      for (const id of ['arrows', 'bolts', 'knives']) R.addItem(H, id, 20);
      H.eq.alt = H.inv.find(i => i.id === 'steel_claymore').u; save.tutorial.skipped = true;
      R.store(localStorage, save);
    }, kits);
    await page.goto(base + '/undercroft/?ugtest&tier=low&sync=0');
    const wait = (code, arg) => page.waitForFunction(code, arg, { timeout: 35000 });
    await wait(() => window.__ruinG?.mode === 'play');
    const ctl = touch && await page.context().newCDPSession(page);
    async function press(id, down, touchOffset = 0) {
      if (!touch) {
        if (id === 'joy') return page.keyboard[down ? 'down' : 'up']('w');
        if (id === 'bSwap' || id === 'bSpell') return page.keyboard[down ? 'down' : 'up'](id === 'bSwap' ? 'x' : 'q');
        return page.mouse[down ? 'down' : 'up']({ button: 'left' });
      }
      const box = await page.locator('#' + id).boundingBox();
      assert.ok(box, id + ' is visible');
      return ctl.send('Input.dispatchTouchEvent', {
        type: down ? 'touchStart' : 'touchEnd',
        touchPoints: down ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + touchOffset }] : [],
      });
    }
    await press('joy', true, -25);
    await wait(() => /Running|Walking/.test(__ruinG.player.actor.curName));
    await press('joy', false);
    const recovered = () => window.__ruinG.player.state === 'move' && window.__ruinG.player.actor.poseBlend.active.size === 1 && window.__ruinG.player.actor.cur?.getEffectiveWeight() === 1;
    await wait(recovered);
    const alias = await page.evaluate(() => {
      const a = window.heldActor = __ruinG.player.actor;
      a.play('1H_Melee_Attack_Slice_Diagonal', { once: true });
      const first = a.cur;
      a.play('1H_Melee_Attack_Stab', { once: true });
      return [first !== a.cur, a.cur.getEffectiveWeight()];
    });
    assert.deepEqual(alias, [true, 0]);
    await wait(recovered);
    await press('bSwap', true); await press('bSwap', false);
    await wait(() => __ruinG.player.actor.rig.kindId !== 'one');
    assert.ok(await page.evaluate(() => window.heldActor === __ruinG.player.actor));
    if (!touch) await page.mouse.move(480, 305);
    for (const id of kits) {
      const info = await page.evaluate(id => {
        const g = __ruinG, H = g.save.hero;
        g.equip(H.inv.find(i => i.id === id).u);
        const a = g.player.actor, k = a.rig.kindId;
        return { k, sameActor: a === window.heldActor, hasModel: !!a.rig.w?.parent };
      }, id);
      assert.ok(info.sameActor && info.hasModel, id);
      await wait(recovered);
      const ranged = info.k === 'bow' || info.k === 'crossbow';
      const ammoId = { bow: 'arrows', crossbow: 'bolts', thrown: 'knives' }[info.k];
      const ammoBefore = ammoId && await page.evaluate(id => __ruinG.R.countItem(__ruinG.save.hero, id), ammoId);
      await press('bAtk', true);
      if (ranged) await wait(k => __ruinG.player.actor.rig.pose.aim > .8 && (k !== 'bow' || __ruinG.player.aim.draw > .37), info.k);
      await press('bAtk', false);
      await wait(ranged => ranged ? __ruinG.player.state !== 'aim' : __ruinG.player.state === 'attack', ranged);
      if (ammoId) await wait(({ id, n }) => __ruinG.R.countItem(__ruinG.save.hero, id) === n - 1, { id: ammoId, n: ammoBefore });
      if (info.k === 'crossbow') await wait(() => __ruinG.player.state === 'reload' && !__ruinG.player.actor.rig.ammo.visible);
      await wait(recovered);
      if (info.k === 'staff') {
        await press('bSpell', true); await press('bSpell', false);
        await wait(() => __ruinG.player.state === 'cast' && __ruinG.player.actor.rig.support < .9);
        await wait(recovered);
      }
      console.log((touch ? '390px touch' : '960px keyboard/mouse') + ': ' + id + ' recovered');
    }
    assert.deepEqual(failures, []);
    await page.close();
  }
} finally { await browser.close(); }

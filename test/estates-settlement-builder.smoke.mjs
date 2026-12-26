// Live in-world Fallout-style Estates settlement builder browser smoke test (yard + interior, real-time WebSocket sync).
// Starts the REAL game server (server/server.js) on a throwaway DATA_DIR, seeds estate_property_ownership, signs a
// real wallet session token, and drives the live Burn City page (?estateProperty=...) in headless Chromium on
// desktop (1280x720) and mobile (390x844). No mouse scanning: placements use the Place button at the default aim.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-settlement-builder.smoke.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import net from 'node:net';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || '/workspace/verify/pw3/node_modules/playwright-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SETTLEMENT_SHOTS_DIR || '/workspace/estates-settlement-notes';
const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const LOT = 'starter-04';
const SECRET = 'settlement-smoke-' + Math.random().toString(36).slice(2);
const results = [];
const check = (cond, label) => { results.push({ ok: !!cond, label }); console.log((cond ? '  ok   ' : '  FAIL ') + label); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function startGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settlement-smoke-'));
  const net = await import('node:net');
  const port = await new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  let log = '';
  const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir, PORT: String(port), TOKEN_SECRET: SECRET, DRY_RUN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await sleep(500); }
  const db = new DatabaseSync(path.join(dir, 'shop.db'));
  db.exec('CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL)');
  db.prepare('INSERT OR REPLACE INTO estate_property_ownership VALUES (?,?,?,?,?,?)').run(LOT, OWNER, 'SMOKE1', 75000000, 25, Date.now());
  db.close();
  const tok = execFileSync(process.execPath, ['-e', `const Pay=require(${JSON.stringify(path.join(ROOT, 'server/payments'))}),auth=require(${JSON.stringify(path.join(ROOT, 'server/auth-sessions'))});const {sid,exp}=auth.create(${JSON.stringify(OWNER)},{trusted:true});process.stdout.write(Pay.sign({acct:${JSON.stringify(OWNER)},sid,exp,tr:1}));`], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir, TOKEN_SECRET: SECRET } }).toString().trim();
  return { base, dir, child, tok, log: () => log };
}

function startFront(gameBase) {
  const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = {}; for (const h of ['content-type', 'authorization']) if (req.headers[h]) headers[h] = req.headers[h];
      try {
        const r = await fetch(gameBase + url.pathname + url.search, { method: req.method, headers, body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : Buffer.concat(chunks) });
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
        return res.end(Buffer.from(await r.arrayBuffer()));
      } catch { res.writeHead(502); return res.end(); }
    }
    const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, '');
    let f = path.join(ROOT, 'client', rel);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(path.join(ROOT, 'client')) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(f).pipe(res);
  });
  const gp = Number(new URL(gameBase).port);
  server.on('upgrade', (req, socket, head) => {
    const up = net.connect(gp, '127.0.0.1', () => {
      let h = req.method + ' ' + req.url + ' HTTP/1.1\r\n';
      for (let i = 0; i < req.rawHeaders.length; i += 2) h += req.rawHeaders[i] + ': ' + req.rawHeaders[i + 1] + '\r\n';
      up.write(h + '\r\n'); if (head && head.length) up.write(head);
      socket.pipe(up); up.pipe(socket);
    });
    const kill = () => { socket.destroy(); up.destroy(); };
    up.on('error', kill); socket.on('error', kill); up.on('close', () => socket.destroy()); socket.on('close', () => up.destroy());
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, base: 'http://127.0.0.1:' + server.address().port })));
}

async function launch() {
  const opts = { headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  try { return await chromium.launch(opts); }
  catch (e) { for (const c of ['/usr/bin/google-chrome', '/usr/bin/chromium']) if (fs.existsSync(c)) return chromium.launch({ ...opts, executablePath: c }); throw e; }
}

// Live read-only listener on the Estates settlement WebSocket (?mode=estates-settlement): records every
// estate_settlement_update broadcast so each owner mutation can be checked for instant real-time sync.
async function openLiveListener(base) {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/?mode=estates-settlement');
  const L = { ws, msgs: [], hello: false };
  ws.addEventListener('message', e => { let m; try { m = JSON.parse(String(e.data)); } catch { return; } if (m.type === 'estate_settlement_hello') L.hello = true; if (m.type === 'estate_settlement_update') L.msgs.push({ ...m, at: Date.now() }); });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  L.mark = () => L.msgs.length;
  L.waitFor = async (from, zone, pred, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const hit = L.msgs.slice(from).find(m => m.propertyId === LOT && m.zone === zone && Array.isArray(m.items) && pred(m.items)); if (hit) return hit; await sleep(50); } return null; };
  return L;
}

async function apiGet(base, q) { const r = await fetch(base + '/api/estates/settlement?' + q); return r.json(); }

async function newPage(browser, vp, tok, base) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.mobile, isMobile: vp.mobile, deviceScaleFactor: 1 });
  // Keep the run local: external price/ledger feeds are unrelated and would add network noise.
  await context.route('**/*', route => { const u = new URL(route.request().url()); if (u.hostname !== '127.0.0.1') return route.abort(); return route.continue(); });
  if (tok) await context.addInitScript(t => { localStorage.setItem('bcToken', t); }, tok);
  const page = await context.newPage();
  const errors = [];
  page.on('response', r => { if (r.status() === 429) console.log('  429', r.url().replace(base, '')); });
  page.on('crash', () => console.log('  PAGE CRASH'));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  return { context, page, errors };
}

async function enterIsland(page, base) {
  base = page.__frontBase || base;
  for (let a = 0; a < 5; a++) {
    if (page.isClosed()) return false;
    await page.goto(base + '/?noguide=1&synccompile=1&trustask=0&live=0&q=low&view=street&estateProperty=' + LOT, { waitUntil: 'domcontentloaded' });
    const ok = await page.waitForFunction(() => window.__estatesIslandLive?.active, null, { timeout: 60000 }).then(() => true, () => false);
    if (ok) { const m = await page.evaluate(() => { window.__smokeMarker = 'same-document'; return true; }).catch(() => false); if (m) return true; }
  }
  return false;
}

const st = page => page.evaluate(() => window.__estateSettlement || null);
const status = page => page.evaluate(() => document.querySelector('[data-esb=status]')?.textContent || '');
const sceneCount = (page, zone) => page.evaluate(([lot, z]) => {
  let n = -1; const names = ['estate-settlement:' + lot + ':' + z];
  window.__city?.S?.traverse(o => { if (names.includes(o.name)) n = o.children.length; });
  if (n < 0 && z === 'interior') { // interior groups live under the secret interior root
    window.__city?.S?.traverse(o => { if (o.name && o.name.startsWith('estate-settlement:' + lot + ':interior')) n = o.children.length; });
  }
  return n < 0 ? 0 : n;
}, [LOT, zone]);
async function waitCount(page, zone, n, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await sceneCount(page, zone).catch(() => -1)) === n) return true; await sleep(250); }
  return false;
}
const tap = async (page, vp, sel) => { if (vp.mobile) await page.locator(sel).tap({ timeout: 15000 }); else await page.locator(sel).click({ timeout: 15000 }); };
// The whole game polls shared per-IP API limits (300 requests/min); with two live clients a write can be told
// slow_down. A player would simply tap again, so retry the action while the status says slow_down / Could not do that.
async function act(page, vp, sel, tries = 12) {
  for (let i = 0; i < tries; i++) {
    // A rate-limited earlier action can leave Undo/Redo disabled; wait for the shared per-IP budget to recover.
    const ready = await page.locator(sel).isEnabled({ timeout: 5000 }).catch(() => false);
    if (!ready) { console.log('  (waiting for ' + sel + ' to become enabled)'); await sleep(15000); if (!(await page.locator(sel).isEnabled().catch(() => false))) continue; }
    await tap(page, vp, sel);
    await sleep(1300);
    if (!/slow_down|Could not do that/.test(await status(page))) return;
    console.log('  (rate limited, retrying ' + sel + ')');
    await sleep(12000);
  }
}
const apiGetRaw = apiGet;
async function apiGet2(base, q) { for (let i = 0; i < 6; i++) { const j = await apiGetRaw(base, q); if (j && Array.isArray(j.items)) return j; await sleep(12000); } return { items: [], count: -1 }; }

async function layoutCheck(page) {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const small = [];
    for (const n of document.querySelectorAll('.esb-panel button, .esb-toggle')) {
      if (n.closest('[hidden]') || !n.offsetParent) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) small.push((n.dataset.esb || n.id || n.textContent) + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    const panel = document.querySelector('.esb-panel');
    const pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
    return { iw, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth, small, panelRight: pr ? pr.right : 0, panelLeft: pr ? pr.left : 0 };
  });
}

async function runViewport(browser, vp, game) {
  const tag = '[' + vp.name + '] ';
  console.log('\n== ' + vp.name + ' ' + vp.width + 'x' + vp.height);
  const live = await openLiveListener(game.base);
  check(live.ws.readyState === WebSocket.OPEN, tag + 'live WebSocket listener connected to the Estates settlement socket');
  const owner = await newPage(browser, vp, game.tok, game.base); owner.page.__frontBase = game.front;
  const page = owner.page;
  check(await enterIsland(page, game.base), tag + 'owner entered the live Estates island at ' + LOT);
  await page.waitForFunction(() => window.__estateSettlement?.toggleVisible, null, { timeout: 30000 }).catch(() => {});
  check((await st(page))?.toggleVisible === true, tag + 'Build Mode toggle appears on the owned lot inside the live world');
  const urlBefore = page.url();

  await tap(page, vp, '#bcEstateSettlementToggle');
  await page.waitForFunction(() => window.__estateSettlement?.buildMode, null, { timeout: 10000 }).catch(() => {});
  let s = await st(page);
  check(s?.buildMode === true && s.ctx?.zone === 'yard', tag + 'Build Mode ON in place (yard)');
  await page.waitForTimeout(800);
  check((await st(page))?.buildMode === true, tag + 'Build Mode stays on across ticks');
  check(page.url() === urlBefore && (await page.evaluate(() => window.__smokeMarker)) === 'same-document', tag + 'no page reload / no separate instance when entering Build Mode');
  check(await page.locator('#bcEstateSettlementPanel').isVisible(), tag + 'build panel visible');

  // Interior zone FIRST, while the owner still stands at the front door (spawn) where the Enter prompt is shown.
  // (Walking away earlier left the lot and lost the door prompt.)
  await tap(page, vp, '[data-esb=done]');
  await page.waitForTimeout(500);
  check((await st(page))?.buildMode === false, tag + 'Done exits Build Mode');
  const enterBtn = page.getByRole('button', { name: 'Enter' }).first();
  await (vp.mobile ? enterBtn.tap({ timeout: 10000 }) : enterBtn.click({ timeout: 10000 })).catch(e => console.log('  enter click:', e.message.slice(0, 80)));
  const inside = await page.waitForFunction(() => window.__estatesIslandLive?.interiorActive, null, { timeout: 25000 }).then(() => true, () => false);
  check(inside, tag + 'owner walked into the estate home interior');
  if (inside) {
    await page.waitForFunction(() => window.__estateSettlement?.toggleVisible && window.__estateSettlement?.here?.zone === 'interior', null, { timeout: 20000 }).catch(() => {});
    check((await st(page))?.toggleVisible === true, tag + 'Build Mode toggle available inside the owned interior');
    await tap(page, vp, '#bcEstateSettlementToggle');
    await page.waitForFunction(() => window.__estateSettlement?.buildMode, null, { timeout: 10000 }).catch(() => {});
    s = await st(page);
    check(s?.buildMode === true && s.ctx?.zone === 'interior', tag + 'Interior Build Mode ON in place');
    check((await page.evaluate(() => window.__smokeMarker)) === 'same-document', tag + 'interior Build Mode: same document (no reload)');
    await tap(page, vp, '[data-esb=cat-interior]');
    await tap(page, vp, '[data-esb-piece=interior_lounge_sofa]').catch(() => {});
    await act(page, vp, '[data-esb=place]'); await page.waitForTimeout(1200);
    let interior = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=interior');
    check(interior.count === 1, tag + 'placed an interior piece (' + (await status(page)) + ')');
    check(!!(await live.waitFor(0, 'interior', it => it.length === 1)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the interior placement');
    check(await waitCount(page, 'interior', 1), tag + 'interior piece rendered in the interior scene');
    await tap(page, vp, '[data-esb=cat-prefabs]');
    await tap(page, vp, '[data-esb-prefab="prefab_lounge_corner"]').catch(() => {});
    await act(page, vp, '[data-esb=undo]'); await page.waitForTimeout(800);
    interior = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=interior');
    check(interior.count === 0, tag + 'interior Undo works');
    await act(page, vp, '[data-esb=redo]'); await page.waitForTimeout(800);
    interior = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=interior');
    check(interior.count === 1, tag + 'interior Redo works');
  }

  // Back out to the yard, turn Build Mode on, and screenshot the lot with the placed pieces from the side yard.
  if (inside) {
    const exitBtn = page.getByRole('button', { name: 'Exit', exact: true }).first();
    await (vp.mobile ? exitBtn.tap({ timeout: 8000 }) : exitBtn.click({ timeout: 8000 })).catch(e => console.log('  exit click:', e.message.slice(0, 80)));
    await page.waitForFunction(() => !window.__estatesIslandLive?.interiorActive, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  if (!(await st(page))?.buildMode) { await tap(page, vp, '#bcEstateSettlementToggle').catch(() => {}); await page.waitForFunction(() => window.__estateSettlement?.buildMode, null, { timeout: 10000 }).catch(() => {}); }
  check((await st(page))?.buildMode === true && (await st(page))?.ctx?.zone === 'yard', tag + 'yard Build Mode ON again after leaving the interior');


  // Place corrugated wall + neon billboard via the Place button at the default (valid) aim.
  await act(page, vp, '[data-esb=place]');
  check(await waitCount(page, 'yard', 1), tag + 'placed Corrugated Metal Wall (scene)');
  await tap(page, vp, '[data-esb=cat-billboards]');
  await tap(page, vp, '[data-esb-piece=neon_billboard_frame]');
  if (vp.mobile) await tap(page, vp, '[data-esb=rotate]'); else await page.keyboard.press('r');
  await act(page, vp, '[data-esb=place]');
  check(await waitCount(page, 'yard', 2), tag + 'placed Neon Billboard Frame rotated (' + (vp.mobile ? 'Rotate button' : 'R key') + ')');
  let yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.items?.some(i => i.pieceId === 'neon_billboard_frame' && i.ry === 45) && yard.items?.some(i => i.pieceId === 'corrugated_metal_wall'), tag + 'server saved wall + billboard (billboard ry=45)');
  check(!!(await live.waitFor(0, 'yard', it => it.length === 1)) && !!(await live.waitFor(0, 'yard', it => it.length === 2 && it.some(i => i.pieceId === 'neon_billboard_frame' && i.ry === 45))), tag + 'REAL-TIME WS: estate_settlement_update broadcast for both placements');

  // Owner stamps a multi-piece starter prefab.
  await tap(page, vp, '[data-esb=cat-prefabs]');
  const prefabSel = '[data-esb-prefab="prefab_lounge_corner"]';
  await tap(page, vp, prefabSel);
  await act(page, vp, '[data-esb=place]');
  await page.waitForTimeout(1500);
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  const afterPrefab = yard.count;
  check(afterPrefab > 2, tag + 'stamped starter prefab (' + afterPrefab + ' pieces total): ' + (await status(page)));
  let m0 = live.mark();
  check(!!(await live.waitFor(0, 'yard', it => it.length === afterPrefab)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the stamped prefab (' + afterPrefab + ' pieces)');

  // Undo / Redo
  m0 = live.mark();
  await act(page, vp, '[data-esb=undo]'); await page.waitForTimeout(1000);
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.count === 2, tag + 'Undo removes the prefab (' + yard.count + ')');
  check(!!(await live.waitFor(m0, 'yard', it => it.length === 2)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the undo');
  m0 = live.mark();
  await act(page, vp, '[data-esb=redo]'); await page.waitForTimeout(1000);
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.count === afterPrefab, tag + 'Redo restores the prefab (' + yard.count + ')');
  check(!!(await live.waitFor(m0, 'yard', it => it.length === afterPrefab)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the redo');

  // 2-step Clear + Undo
  await tap(page, vp, '[data-esb=clear]'); await page.waitForTimeout(300);
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.count === afterPrefab && /again/i.test(await page.locator('[data-esb=clear]').textContent()), tag + 'first Clear tap only arms (nothing removed)');
  m0 = live.mark();
  await act(page, vp, '[data-esb=clear]');
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.count === 0, tag + 'second Clear tap clears the yard');
  check(!!(await live.waitFor(m0, 'yard', it => it.length === 0)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the clear');
  m0 = live.mark();
  await act(page, vp, '[data-esb=undo]'); await page.waitForTimeout(1000);
  yard = await apiGet2(game.base, 'propertyId=' + LOT + '&zone=yard');
  check(yard.count === afterPrefab, tag + 'Undo after Clear restores everything (' + yard.count + ')');
  check(!!(await live.waitFor(m0, 'yard', it => it.length === afterPrefab)), tag + 'REAL-TIME WS: estate_settlement_update broadcast the restore after Clear');

  if (!(await st(page))?.buildMode) { await tap(page, vp, '#bcEstateSettlementToggle').catch(() => {}); await page.waitForTimeout(800); }
  const pp = () => page.evaluate(() => { const p = window.__city?.P?.pos; return p ? [Math.round((p.x - 650) * 10) / 10, Math.round(p.z * 10) / 10] : null; });
  console.log('  pos before side step', await pp(), 'interior', await page.evaluate(() => window.__estatesIslandLive?.interiorActive));
  // Screenshot from where the owner stands on the lot (no walking: side steps left the Estates island).
  check((await st(page))?.buildMode === true, tag + 'Build Mode on for the yard screenshot');
  await tap(page, vp, '[data-esb=cat-walls]').catch(() => {});
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, vp.mobile ? 'settlement-mobile.png' : 'settlement-desktop.png') });

  if (vp.mobile) {
    const lay = await layoutCheck(page);
    check(lay.sw <= lay.iw && lay.bsw <= lay.iw, tag + 'no horizontal overflow (' + lay.sw + '/' + lay.iw + ')');
    check(lay.panelLeft >= 0 && lay.panelRight <= lay.iw + 0.5, tag + 'build panel fits the 390px width');
    check(lay.small.length === 0, tag + 'all build controls >= 44px tap targets' + (lay.small.length ? ' -> ' + lay.small.join(', ') : ''));
  }
  check(owner.errors.length === 0, tag + 'owner: zero page/console errors' + (owner.errors.length ? ' -> ' + owner.errors.join(' | ') : ''));
  await owner.context.close();   // stop the owner's polling before loading the visitor, keeping the per-IP budget low

  // Signed-out visitor in a second browser context sees every placed yard piece and gets no Build Mode toggle.
  const visitor = await newPage(browser, { ...vp, mobile: false, width: vp.mobile ? 390 : 1280, height: vp.mobile ? 844 : 720 }, null, game.base); visitor.page.__frontBase = game.front;
  check(await enterIsland(visitor.page, game.base), tag + 'signed-out visitor entered the live Estates island');
  check(await waitCount(visitor.page, 'yard', afterPrefab), tag + 'visitor sees all ' + afterPrefab + ' placed yard pieces (' + (await sceneCount(visitor.page, 'yard')) + ')');
  await visitor.page.waitForTimeout(1500);
  check((await st(visitor.page))?.toggleVisible !== true, tag + 'visitor does not get the Build Mode toggle');
  check(visitor.errors.length === 0, tag + 'visitor: zero page/console errors' + (visitor.errors.length ? ' -> ' + visitor.errors.join(' | ') : ''));
  await visitor.context.close();
  try { live.ws.close(); } catch {}
  // reset server state for the next viewport
  await fetch(game.base + '/api/estates/settlement/clear', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + game.tok }, body: JSON.stringify({ propertyId: LOT, zone: 'yard' }) });
  await fetch(game.base + '/api/estates/settlement/clear', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + game.tok }, body: JSON.stringify({ propertyId: LOT, zone: 'interior' }) });
}

const browser = await launch();
try {
  for (const vp of [{ name: 'desktop', width: 1280, height: 720, mobile: false }, { name: 'mobile', width: 390, height: 844, mobile: true }]) {
    // Fresh game server (fresh port + temp DATA_DIR) per viewport so each run starts with a full per-IP request budget.
    const game = await startGame();
    const front = await startFront(game.base); game.front = front.base;
    try { await runViewport(browser, vp, game); }
    catch (e) { console.error(e); results.push({ ok: false, label: vp.name + ' exception' }); }
    finally { game.child.kill('SIGTERM'); front.server.close(); await sleep(800); try { fs.rmSync(game.dir, { recursive: true, force: true }); } catch {} }
  }
} finally {
  await browser.close();
}
const failed = results.filter(r => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed' + (failed.length ? ', ' + failed.length + ' FAILED' : ''));
process.exit(failed.length ? 1 : 0);

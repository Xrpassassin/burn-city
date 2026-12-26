// Live in-world Fallout-style Estates settlement builder browser smoke test (yard + interior, real-time WebSocket sync).
// Starts the REAL game server (server/server.js) on a throwaway DATA_DIR, seeds estate_property_ownership, signs a
// real wallet session token, and drives the live Burn City page (?estateProperty=...) in headless Chromium on
// desktop (1280x720) and mobile (390x844). No mouse scanning: placements use the Place button at the default aim.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-settlement-builder.smoke.mjs

import fs from 'node:fs';
// Custom graphics on Estates settlement billboards: browser smoke (desktop 1280x800 + mobile 390x844).
// Real game server on a throwaway DATA_DIR, owner signed in, live Estates island, second viewer for live WebSocket sync.
// Run: PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-settlement-billboard-graphics.smoke.mjs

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
const SHOTS = process.env.BILLBOARD_SHOTS_DIR || '/workspace/estates-billboard-notes/shots';
const ADMIN = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const ADMIN_TOKEN = 'billboard-smoke-admin-token';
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
  const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir, PORT: String(port), TOKEN_SECRET: SECRET, DRY_RUN: '1', ADMIN_TOKEN, ESTATE_REVIEW_ADMIN_ACCOUNTS: ADMIN }, stdio: ['ignore', 'pipe', 'pipe'] });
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

const frontCache = new Map();
function startFront(gameBase) {
  const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      const chunks = []; for await (const c of req) chunks.push(c);
      // Keep unrelated background polling away from the real server's shared 30 req/min per-IP limiter.
      // Settlement, yard-media and WebSocket traffic is always forwarded live.
      const bg = ['/api/memes-circle', '/api/estates/free-styles', '/api/estates/instance/heartbeat', '/api/estates/tycoon/world', '/api/estates/expansion', '/api/estates/appearance', '/api/estates/yards'];
      const isBg = bg.some(b => url.pathname === b || url.pathname.startsWith(b + '/'));
      const isOwnership = url.pathname === '/api/estates/ownership' && req.method === 'GET';
      if (isBg || isOwnership) {
        const key = req.method + ' ' + url.pathname + url.search + ' ' + (req.headers.authorization || '');
        const hit = frontCache.get(key);
        const ttl = isOwnership ? 5000 : 10 * 60e3;
        if (hit && Date.now() - hit.at < ttl) { res.writeHead(hit.status, { 'content-type': hit.ct }); return res.end(hit.body); }
        try {
          const r = await fetch(gameBase + url.pathname + url.search, { method: req.method, headers: Object.fromEntries(['content-type', 'authorization'].filter(h => req.headers[h]).map(h => [h, req.headers[h]])), body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : Buffer.concat(chunks) });
          const body = Buffer.from(await r.arrayBuffer());
          const ct = r.headers.get('content-type') || 'application/json';
          if (r.ok) frontCache.set(key, { at: Date.now(), status: r.status, ct, body });
          else if (hit) { res.writeHead(hit.status, { 'content-type': hit.ct }); return res.end(hit.body); }
          res.writeHead(r.status, { 'content-type': ct });
          return res.end(body);
        } catch { res.writeHead(502); return res.end(); }
      }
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
  page.on('response', r => { if (r.status() === 429) { page.__last429 = Date.now(); } });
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
    for (const n of document.querySelectorAll('.esb-panel button, .esb-panel label.esb-upload, .esb-toggle')) {
      if (n.closest('[hidden]') || !n.offsetParent) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) small.push((n.dataset.esb || n.id || n.textContent) + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    const panel = document.querySelector('.esb-panel');
    const pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
    return { iw, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth, small, panelRight: pr ? pr.right : 0, panelLeft: pr ? pr.left : 0 };
  });
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAcElEQVR4nO3QQQEAIAgEMEIQwv4pCGEXjHEP91iB1Z7ZrI4qAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAg4IeAO5vVUQIECBAgQIAAAQIECBAgQIAAAQIECBAgQIAAAQIECBAgQMAHAQ/q0+KzQAnZagAAAABJRU5ErkJggg==', 'base64');

async function apiPost(base, p, body, tok, extra = {}) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...extra }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status !== 429) return { status: r.status, body: j };
    await sleep(12000);
  }
  return { status: 429, body: {} };
}
async function yardItems(base) { return yardItemsRetry(base); }

async function screenOfItem(page, itemId) {
  return page.evaluate((id) => {
    const C = window.__city?.C; if (!C) return null;
    let target = null;
    window.__city.S.traverse(o => { if (!target && o.userData?.itemId === id) target = o; });
    if (!target) return null;
    target.updateWorldMatrix(true, true);
    let surf = null; target.traverse(o => { if (!surf && o.name === 'settlement-billboard-graphic') surf = o; });
    const obj = surf || target;
    const v = obj.getWorldPosition(C.position.clone());
    if (!surf) v.y += 2.6;
    v.project(C);
    const canvas = document.querySelector('canvas');
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z, found: !!surf };
  }, itemId);
}
async function tapWorld(page, vp, pt) {
  if (vp.mobile) await page.touchscreen.tap(pt.x, pt.y);
  else { await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.up(); }
}
const gfx = (page, itemId) => page.evaluate((id) => (window.__estateSettlement?.graphics || []).find(g => g.itemId === id) || null, itemId);
async function waitGfx(page, itemId, pred, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const g = await gfx(page, itemId).catch(() => null); if (pred(g)) return g; await sleep(300); }
  return gfx(page, itemId).catch(() => null);
}
async function selectBillboard(page, vp, itemId) {
  for (let i = 0; i < 4; i++) {
    const pt = await screenOfItem(page, itemId);
    if (pt && pt.z < 1) {
      await tapWorld(page, vp, pt);
      await sleep(700);
      if ((await st(page))?.graphicItemId === itemId) return true;
    }
    await sleep(800);
  }
  return false;
}

async function mobileHudCheck(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('.esb-panel');
    const pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
    const hits = [];
    const sels = ['#joy', '.joy', '#joystick', '[data-hud="joystick"]', '.bc-joystick', '#mobileControls', '.mobile-controls', '#touchControls', '.touch-controls', '#btnJump', '.jump-btn', '#movePad', '.move-pad'];
    for (const s of sels) for (const n of document.querySelectorAll(s)) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !pr) continue;
      const overlap = !(r.right <= pr.left || r.left >= pr.right || r.bottom <= pr.top || r.top >= pr.bottom);
      hits.push({ sel: s, overlap, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] });
    }
    return { panel: pr ? { top: Math.round(pr.top), bottom: Math.round(pr.bottom) } : null, hits, overlaps: hits.filter(h => h.overlap).length };
  });
}

// The real server applies a shared per-IP API limiter (30 requests/minute) and two live clients poll it.
// Wait until no 429 has been seen for a while (window rolled over) before user actions that must succeed.
async function coolDown(pages, quietMs = 4000, maxMs = 75000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const last = Math.max(...pages.map(p => p.__last429 || 0));
    if (Date.now() - last > quietMs && Date.now() - start > 1500) return;
    if (!last && Date.now() - start > 1500) return;
    await sleep(1500);
  }
}
async function yardItemsRetry(base) {
  for (let i = 0; i < 8; i++) { const j = await apiGetRaw(base, 'propertyId=' + LOT + '&zone=yard'); if (j && Array.isArray(j.items)) return j.items; await sleep(10000); }
  return [];
}

async function runViewport(browser, vp, game) {
  const tag = '[' + vp.name + '] ';
  console.log('\n== ' + vp.name + ' ' + vp.width + 'x' + vp.height);
  const live = await openLiveListener(game.base);
  const owner = await newPage(browser, vp, game.tok, game.base); owner.page.__frontBase = game.front;
  const page = owner.page;
  check(await enterIsland(page, game.base), tag + 'owner entered the live Estates island at ' + LOT);
  await page.waitForFunction(() => window.__estateSettlement?.toggleVisible, null, { timeout: 30000 }).catch(() => {});
  check((await st(page))?.toggleVisible === true, tag + 'Build Mode toggle appears on the owned lot');
  await tap(page, vp, '#bcEstateSettlementToggle');
  await page.waitForFunction(() => window.__estateSettlement?.buildMode, null, { timeout: 10000 }).catch(() => {});
  check((await st(page))?.buildMode === true, tag + 'Build Mode ON');

  await tap(page, vp, '[data-esb=cat-billboards]');
  await tap(page, vp, '[data-esb-piece=neon_billboard_frame]');
  await act(page, vp, '[data-esb=place]');
  await page.waitForTimeout(1000);
  let items = await yardItems(game.base);
  const neon = items.find(i => i.pieceId === 'neon_billboard_frame');
  check(!!neon, tag + 'placed Neon Billboard Frame (' + (await status(page)) + ')');
  const sign = await apiPost(game.base, '/api/estates/settlement/place', { propertyId: LOT, zone: 'yard', pieceId: 'roadside_sign_frame', x: 5.5, z: -12.5 }, game.tok);
  const signId = sign.body?.placed?.[0]?.id;
  check(sign.status === 200 && !!signId, tag + 'placed Roadside Sign Frame (' + sign.status + ')');
  await waitCount(page, 'yard', 2);

  const viewer = await newPage(browser, vp, null, game.base); viewer.page.__frontBase = game.front;
  check(await enterIsland(viewer.page, game.base), tag + 'second viewer entered the live island');
  await waitCount(viewer.page, 'yard', 2);

  await tap(page, vp, '[data-esb=tool-graphic]');
  await page.waitForTimeout(1500);
  check(await page.locator('[data-esb=graphic-row]').isVisible(), tag + 'Graphic tool shows the billboard graphic controls');
  const selOk = neon ? await selectBillboard(page, vp, neon.id) : false;
  check(selOk, tag + 'owner selected the placed neon billboard by tapping it (' + JSON.stringify(await screenOfItem(page, neon?.id)) + ')');

  let m0 = live.mark();
  let g = null;
  for (let t = 0; t < 4 && !(g && g.state === 'image'); t++) {
    await coolDown([page, viewer.page]);
    await selectBillboard(page, vp, neon.id);
    await page.locator('[data-esb=graphic-file]').setInputFiles({ name: 'art.png', mimeType: 'image/png', buffer: PNG });
    g = await waitGfx(page, neon?.id, x => x && x.state === 'image', 12000);
    if (!(g && g.state === 'image')) console.log('  upload attempt', t + 1, '->', await status(page));
  }
  items = await yardItems(game.base);
  const up1 = items.find(i => i.id === neon?.id)?.mediaId;
  check(!!up1 && /^yu_[a-f0-9]{20}$/.test(up1), tag + 'uploaded PNG attached to the billboard (mediaId ' + up1 + ') status: ' + (await status(page)));
  check(g?.state === 'image', tag + 'owner scene renders the uploaded graphic on the billboard (' + JSON.stringify(g) + ')');
  const lv = await live.waitFor(m0, 'yard', it => it.some(i => i.id === neon?.id && i.mediaId === up1));
  check(!!lv, tag + 'REAL-TIME WS: estate_settlement_update broadcast the uploaded graphic');
  const vg = await waitGfx(viewer.page, neon?.id, x => x && x.state === 'image', 20000);
  check(vg?.state === 'image', tag + 'LIVE SYNC: second viewer sees the new billboard graphic without refreshing (' + JSON.stringify(vg) + ')');
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, 'billboard-' + vp.name + '-uploaded.png') });

  let up2 = null;
  for (let t = 0; t < 6 && !up2; t++) {
    await coolDown([page, viewer.page]);
    const upRes = await fetch(game.base + '/api/estates/yard-media/upload?propertyId=' + LOT, { method: 'POST', headers: { 'content-type': 'application/octet-stream', authorization: 'Bearer ' + game.tok }, body: PNG });
    up2 = (await upRes.json().catch(() => ({}))).uploadId || null;
    if (!up2) await sleep(10000);
  }
  check(!!up2, tag + 'second lot graphic uploaded through YardMedia');
  await tap(page, vp, '[data-esb=tool-build]'); await page.waitForTimeout(400);
  await tap(page, vp, '[data-esb=tool-graphic]'); await page.waitForTimeout(1500);
  await selectBillboard(page, vp, neon.id);
  const pickSel = '[data-esb-graphic="' + up2 + '"]';
  await page.locator(pickSel).waitFor({ timeout: 15000 }).catch(() => {});
  check(await page.locator('[data-esb-graphic]').count() >= 2, tag + 'lot graphics picker lists the uploaded graphics (' + await page.locator('[data-esb-graphic]').count() + ')');
  m0 = live.mark();
  await tap(page, vp, pickSel).catch(e => console.log('  pick:', e.message.slice(0, 100)));
  await sleep(1500);
  items = await yardItems(game.base);
  check(!!up2 && items.find(i => i.id === neon.id)?.mediaId === up2, tag + 'picked an existing lot graphic for the billboard (' + (await status(page)) + ')');
  check(!!(await live.waitFor(m0, 'yard', it => it.some(i => i.id === neon.id && i.mediaId === up2))), tag + 'REAL-TIME WS: estate_settlement_update broadcast the picked graphic');
  check((await waitGfx(viewer.page, neon.id, x => x && x.state === 'image' && x.url?.includes(up2), 15000))?.url?.includes(up2), tag + 'LIVE SYNC: second viewer switched to the picked graphic');

  {
    const lay = await layoutCheck(page);
    check(lay.small.length === 0, tag + 'all build/graphic controls >= 44px tap targets' + (lay.small.length ? ' -> ' + lay.small.join(', ') : ''));
    if (vp.mobile) {
      check(lay.sw <= lay.iw && lay.bsw <= lay.iw, tag + 'no horizontal overflow');
      const hud = await mobileHudCheck(page);
      console.log('  mobile HUD', JSON.stringify(hud));
      check(hud.overlaps === 0, tag + 'build panel does not overlap mobile movement HUD controls (' + hud.hits.length + ' controls found)');
      await page.screenshot({ path: path.join(SHOTS, 'billboard-mobile-hud.png') });
    }
  }

  m0 = live.mark();
  for (let t = 0; t < 4; t++) {
    await coolDown([page, viewer.page]);
    await selectBillboard(page, vp, neon.id);
    if (!(await page.locator('[data-esb=graphic-clear]').isEnabled().catch(() => false))) { await sleep(3000); continue; }
    await tap(page, vp, '[data-esb=graphic-clear]'); await sleep(1500);
    if (!(await yardItems(game.base)).find(i => i.id === neon.id)?.mediaId) break;
  }
  await sleep(1500);
  items = await yardItems(game.base);
  check(!items.find(i => i.id === neon.id)?.mediaId, tag + 'Clear graphic removes the billboard graphic (' + (await status(page)) + ')');
  check(!!(await live.waitFor(m0, 'yard', it => it.some(i => i.id === neon.id && !i.mediaId))), tag + 'REAL-TIME WS: estate_settlement_update broadcast the cleared graphic');
  check((await waitGfx(viewer.page, neon.id, x => !x, 15000)) == null, tag + 'LIVE SYNC: second viewer falls back to the blank frame after clear');

  await apiPost(game.base, '/api/estates/settlement/graphic', { propertyId: LOT, zone: 'yard', id: neon.id, mediaId: up2 }, game.tok);
  check((await waitGfx(viewer.page, neon.id, x => x && x.state === 'image', 15000))?.state === 'image', tag + 'graphic re-attached and visible to the viewer');
  m0 = live.mark();
  const mod = await apiPost(game.base, '/api/estates/settlement/moderate-upload', { mediaId: up2, action: 'hide' }, game.adminTok, { 'x-admin-token': ADMIN_TOKEN });
  check(mod.status === 200, tag + 'admin moderation hid the upload (' + mod.status + ' ' + JSON.stringify(mod.body) + ')');
  items = await yardItems(game.base);
  const mi = items.find(i => i.id === neon.id);
  check(mi?.mediaHidden === true && mi?.mediaUrl === null, tag + 'public settlement read falls back (mediaHidden, no mediaUrl)');
  check(!!(await live.waitFor(m0, 'yard', it => it.some(i => i.id === neon.id && i.mediaHidden === true))), tag + 'REAL-TIME WS: moderation broadcast');
  const og = await waitGfx(page, neon.id, x => x && x.state === 'moderated', 15000);
  const vgm = await waitGfx(viewer.page, neon.id, x => x && x.state === 'moderated', 15000);
  check(og?.state === 'moderated' && vgm?.state === 'moderated', tag + 'MODERATION: owner + viewer show the moderated/blank frame live (' + JSON.stringify([og?.state, vgm?.state]) + ')');
  await page.screenshot({ path: path.join(SHOTS, 'billboard-' + vp.name + '-moderated.png') });
  await apiPost(game.base, '/api/estates/settlement/moderate-upload', { mediaId: up2, action: 'unhide' }, game.adminTok, { 'x-admin-token': ADMIN_TOKEN });
  check((await waitGfx(viewer.page, neon.id, x => x && x.state === 'image', 15000))?.state === 'image', tag + 'unhide restores the graphic live for the viewer');

  check(owner.errors.length === 0, tag + 'owner: zero page/console errors' + (owner.errors.length ? ' -> ' + owner.errors.join(' | ') : ''));
  check(viewer.errors.length === 0, tag + 'viewer: zero page/console errors' + (viewer.errors.length ? ' -> ' + viewer.errors.join(' | ') : ''));
  await owner.context.close(); await viewer.context.close();
  try { live.ws.close(); } catch {}
}

const browser = await launch();
try {
  for (const vp of [{ name: 'desktop', width: 1280, height: 800, mobile: false }, { name: 'mobile', width: 390, height: 844, mobile: true }]) {
    const game = await startGame();
    const b = Buffer.from(JSON.stringify({ acct: ADMIN, exp: Date.now() + 3600e3 })).toString('base64url');
    const crypto = await import('node:crypto');
    game.adminTok = b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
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

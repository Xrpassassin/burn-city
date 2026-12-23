// Phase 3B browser smoke test: Estates yard media (art canvases, TV-like displays, 6-face textured cubes).
// Starts the REAL game server (server/server.js) against a throwaway DATA_DIR with a test TOKEN_SECRET, seeds
// estate_property_ownership, mints wallet session tokens with the same HMAC scheme as server/payments.js, and drives
// client/js/estates-yard-media.mjs (panel + Three.js mesh builder with the vendored Three.js) on desktop (1280x800)
// and mobile (390x844) with Playwright.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-yard-media.smoke.mjs

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const VISITOR = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const ADMIN = 'rJ1adrpGSLk6nAVbLdZfBLnExszHRjB4aA';
const LOT = 'starter-04';
const SECRET = crypto.randomBytes(24).toString('hex');
const ADMIN_TOKEN = crypto.randomBytes(16).toString('hex');
const IMG = 'https://cdn.example.com/art/';

function token(acct) {
  const b = Buffer.from(JSON.stringify({ acct, exp: Date.now() + 3600e3 })).toString('base64url');
  return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
}

const results = [];
function check(cond, label) { results.push({ ok: !!cond, label }); console.log((cond ? '  ok   ' : '  FAIL ') + label); }

function freePort() {
  return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}

const PAGE = [
'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
'<title>Yard media smoke</title>',
'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js"}}</script>',
'<style>html,body{margin:0;background:#111}main{padding:8px;max-width:900px;margin:0 auto}</style></head>',
'<body><main><div id="panel"></div></main>',
'<script type="module">',
"import * as THREE from 'three';",
"import { mountYardMediaEditor, createYardMediaRenderer, buildYardMediaMesh } from '/js/estates-yard-media.mjs';",
'const q = new URLSearchParams(location.search);',
"window.__panel = mountYardMediaEditor({ container: document.getElementById('panel'), propertyId: q.get('propertyId'), isOwner: q.get('owner') === '1', token: q.get('token') || null });",
'window.__meshCheck = async (items) => {',
'  const scene = new THREE.Scene();',
'  const r = createYardMediaRenderer({ THREE, scene });',
'  const count = r.setItems(items);',
'  const info = {};',
'  for (const [id, g] of r.meshes) {',
'    const names = []; let cubeMats = null;',
'    g.traverse(o => { if (o.isMesh) { names.push(o.name); if (Array.isArray(o.material)) cubeMats = o.material.map(m => m.name); } });',
'    info[id] = { kind: g.userData.yardMedia.kind, names, cubeMats, fallbacks: [...g.userData.yardMedia.fallbacks] };',
'  }',
"  const mod = buildYardMediaMesh(THREE, { id: 'ym_mod', kind: 'canvas', moderated: true, imageUrl: null, faces: {} });",
"  let modPlaceholder = false; mod.traverse(o => { if (o.name === 'yard-media-canvas-art') modPlaceholder = !!(o.material.map && o.material.map.isCanvasTexture); });",
"  const bad = buildYardMediaMesh(THREE, { id: 'ym_bad', kind: 'tv_display', imageUrl: 'javascript:alert(1)//.png' });",
"  let badFallback = false; bad.traverse(o => { if (o.name === 'yard-media-tv-screen') badFallback = !!(o.material.map && o.material.map.isCanvasTexture); });",
"  const failing = buildYardMediaMesh(THREE, { id: 'ym_fail', kind: 'canvas', imageUrl: location.origin + '/missing-image.png' });",
'  await new Promise(r => setTimeout(r, 1000));',
"  const failFallback = failing.userData.yardMedia.fallbacks.has('art');",
'  let disposedCount = 0;',
"  for (const m of r.meshes.values()) m.traverse(o => { if (o.geometry) o.geometry.addEventListener('dispose', () => disposedCount++); });",
'  r.setItems([]);',
'  const after = r.meshes.size;',
'  r.dispose();',
'  return { count, info, modPlaceholder, badFallback, failFallback, disposedCount, after, inScene: scene.children.length };',
'};',
'</script></body></html>'].join('\n');

async function startGameServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yard-media-smoke-'));
  const port = await freePort();
  const env = { ...process.env, DATA_DIR: dir, PORT: String(port), TOKEN_SECRET: SECRET, ADMIN_TOKEN, ESTATE_REVIEW_ADMIN_ACCOUNTS: ADMIN, DRY_RUN: '1' };
  for (const k of ['ESTATES_BULK_CHECKOUT', 'ESTATE_RESALE_ENABLED']) delete env[k];
  const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(base + '/health'); if (r.ok) break; } catch {}
    if (child.exitCode != null) throw new Error('server exited: ' + log.slice(-2000));
    await new Promise(r => setTimeout(r, 500));
  }
  const db = new DatabaseSync(path.join(dir, 'shop.db'));
  db.exec('CREATE TABLE IF NOT EXISTS estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE, purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL)');
  db.prepare('INSERT OR REPLACE INTO estate_property_ownership VALUES (?,?,?,?,?,?)').run(LOT, OWNER, 'SMOKE-' + Date.now(), 75000000, 25, Date.now());
  db.close();
  return { base, child, dir, log: () => log };
}

function startFront(gameBase) {
  const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8' };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = {}; for (const h of ['content-type', 'authorization', 'x-admin-token']) if (req.headers[h]) headers[h] = req.headers[h];
      const r = await fetch(gameBase + url.pathname + url.search, { method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined });
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (url.pathname === '/smoke') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(PAGE); }
    const f = path.join(ROOT, 'client', path.normalize(url.pathname).replace(/^\/+/, ''));
    if (!f.startsWith(path.join(ROOT, 'client')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, base: 'http://127.0.0.1:' + server.address().port })));
}

async function launch() {
  const opts = { headless: true };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) opts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  try { return await chromium.launch(opts); }
  catch (e) {
    if (opts.executablePath) throw e;
    for (const c of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(c)) return chromium.launch({ headless: true, executablePath: c });
    throw e;
  }
}

async function api(gameBase, method, p, { body, tok, admin } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (tok) headers.authorization = 'Bearer ' + tok;
  if (admin) headers['x-admin-token'] = admin;
  const r = await fetch(gameBase + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}

async function layout(page) {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth, bsw = document.body.scrollWidth;
    const small = [];
    for (const n of document.querySelectorAll('.eym button, .eym input, .eym select')) {
      const r = n.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.height < 44 || r.width < 44) small.push((n.getAttribute('data-action') || n.getAttribute('data-field') || n.getAttribute('data-face') || n.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      if (r.right > iw + 1) small.push('overflow-right:' + (n.getAttribute('data-action') || n.tagName));
    }
    return { iw, sw, bsw, small };
  });
}

async function runViewport(browser, vp, game, front) {
  const tag = '[' + vp.name + '] ';
  await api(game.base, 'POST', '/api/estates/yard-media/clear', { tok: token(OWNER), body: { propertyId: LOT } });
  const errors = [];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile });
  const track = page => {
    page.on('console', m => { if (m.type() === 'error' && !/missing-image|Failed to load resource|cdn\.example\.com/.test(m.text())) errors.push('console: ' + m.text()); });
  };
  const tap = async (page, sel) => { vp.mobile ? await page.tap(sel) : await page.click(sel); };

  const visitor = await context.newPage(); track(visitor);
  await visitor.goto(front.base + '/smoke?propertyId=' + LOT);
  await visitor.waitForSelector('.eym[data-eym-mode="visitor"]');
  check(await visitor.$('[data-empty]'), tag + 'visitor: empty lot shows read-only empty state');

  const owner = await context.newPage(); track(owner);
  await owner.goto(front.base + '/smoke?propertyId=' + LOT + '&owner=1&token=' + encodeURIComponent(token(OWNER)));
  await owner.waitForSelector('.eym[data-eym-mode="owner"]');

  await tap(owner, '[data-action="add"]');
  await owner.selectOption('[data-eym-form="new"] [data-field="kind"]', 'canvas');
  await owner.fill('[data-eym-form="new"] [data-field="title"]', 'Sunset <b>');
  await owner.fill('[data-eym-form="new"] [data-field="imageUrl"]', IMG + 'sunset.png');
  await owner.fill('[data-eym-form="new"] [data-field="x"]', '2');
  await tap(owner, '[data-action="save"]');
  await owner.waitForTimeout(1500);
  await owner.waitForFunction(() => document.querySelector('.eym-status').textContent.includes('Could not save'));
  check(true, tag + 'owner: XSS title rejected by server and surfaced');
  await owner.fill('[data-eym-form="new"] [data-field="title"]', 'Sunset');
  await owner.fill('[data-eym-form="new"] [data-field="imageUrl"]', 'javascript:alert(1)//.png');
  await tap(owner, '[data-action="save"]');
  await owner.waitForFunction(() => document.querySelector('.eym-status').textContent.includes('safe https'));
  check(true, tag + 'owner: javascript: image URL blocked client-side');
  await owner.fill('[data-eym-form="new"] [data-field="imageUrl"]', IMG + 'sunset.png');
  await owner.selectOption('[data-eym-form="new"] [data-field="frameStyle"]', 'wood');
  await tap(owner, '[data-action="save"]');
  await owner.waitForSelector('li[data-kind="canvas"]');
  check((await owner.$$('li[data-kind="canvas"]')).length === 1, tag + 'owner: added art canvas');

  await tap(owner, '[data-action="add"]');
  await owner.selectOption('[data-eym-form="new"] [data-field="kind"]', 'tv_display');
  await owner.fill('[data-eym-form="new"] [data-field="title"]', 'Yard TV');
  await owner.fill('[data-eym-form="new"] [data-field="imageUrl"]', IMG + 'screen.webp');
  await owner.fill('[data-eym-form="new"] [data-field="z"]', '3');
  await tap(owner, '[data-action="save"]');
  await owner.waitForSelector('li[data-kind="tv_display"]');
  check(true, tag + 'owner: added TV display');

  await tap(owner, '[data-action="add"]');
  await owner.selectOption('[data-eym-form="new"] [data-field="kind"]', 'textured_cube');
  await owner.fill('[data-eym-form="new"] [data-field="title"]', 'Memory cube');
  for (const f of ['front', 'back', 'left', 'right', 'top', 'bottom']) await owner.fill('[data-face="' + f + '"]', IMG + f + '.jpg');
  const cubeForm = await layout(owner);
  check(!cubeForm.small.length, tag + 'owner: cube form controls >= 44px and inside viewport' + (cubeForm.small.length ? ' ' + JSON.stringify(cubeForm.small) : ''));
  await tap(owner, '[data-action="save"]');
  await owner.waitForSelector('li[data-kind="textured_cube"]');
  const cubeText = await owner.textContent('li[data-kind="textured_cube"] .eym-detail');
  check(cubeText.includes('6 faces'), tag + 'owner: added 6-face textured cube (' + cubeText.trim() + ')');

  const canvasId = await owner.$eval('li[data-kind="canvas"]', li => li.dataset.itemId);
  await tap(owner, 'li[data-kind="canvas"] [data-action="edit"]');
  await owner.waitForSelector('[data-eym-form="' + canvasId + '"]');
  await owner.fill('[data-eym-form="' + canvasId + '"] [data-field="x"]', '5');
  await owner.fill('[data-eym-form="' + canvasId + '"] [data-field="rotY"]', '1.57');
  await owner.fill('[data-eym-form="' + canvasId + '"] [data-field="scale"]', '1.5');
  await owner.fill('[data-eym-form="' + canvasId + '"] [data-field="title"]', 'Sunset edited');
  await tap(owner, '[data-eym-form="' + canvasId + '"] [data-action="save"]');
  await owner.waitForFunction(id => { const li = document.querySelector('li[data-item-id="' + id + '"]'); return li && li.textContent.includes('Sunset edited') && li.querySelector('.eym-detail').textContent.includes('rotY 1.57'); }, canvasId);
  const edited = await owner.textContent('li[data-item-id="' + canvasId + '"] .eym-detail');
  check(edited.includes('x 5') && edited.includes('scale 1.5'), tag + 'owner: moved/rotated/scaled/renamed canvas (' + edited.trim() + ')');

  await tap(owner, 'li[data-kind="canvas"] [data-action="edit"]');
  await owner.fill('[data-eym-form="' + canvasId + '"] [data-field="x"]', '40');
  await tap(owner, '[data-eym-form="' + canvasId + '"] [data-action="save"]');
  await owner.waitForFunction(() => /out_of_bounds/.test(document.querySelector('.eym-status').textContent), null, { timeout: 10000 });
  const oobStatus = await owner.textContent('.eym-status');
  const oobX = (await api(game.base, 'GET', '/api/estates/yard-media?propertyId=' + LOT)).body.items.find(i => i.id === canvasId).x;
  check(oobStatus.includes('x_out_of_bounds') && oobX === 5, tag + 'owner: out-of-bounds placement rejected by server with visible error ("' + oobStatus.trim() + '"), x stays ' + oobX);
  await tap(owner, '[data-eym-form="' + canvasId + '"] button[type="button"]');

  let lot = await api(game.base, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
  check(lot.status === 200 && lot.body.items.length === 3, tag + 'server: public GET (no wallet) returns 3 items');

  await tap(owner, '[data-action="clear"]');
  await tap(owner, '[data-action="clear"]');
  await owner.waitForSelector('[data-empty]');
  check(true, tag + 'owner: clear all (two-tap confirm) empties the lot');
  check(!(await owner.$eval('[data-action="undo"]', b => b.disabled)), tag + 'owner: Undo enabled after clear');
  await tap(owner, '[data-action="undo"]');
  await owner.waitForFunction(() => document.querySelectorAll('li[data-item-id]').length === 3);
  check(true, tag + 'owner: Undo restores all 3 items');

  const ol = await layout(owner);
  check(ol.sw <= ol.iw && ol.bsw <= ol.iw, tag + 'owner: no horizontal overflow (scrollWidth ' + ol.sw + ' / innerWidth ' + ol.iw + ')');
  check(ol.small.length === 0, tag + 'owner: tap targets >= 44px' + (ol.small.length ? ' -> ' + ol.small.join(', ') : ''));

  const nonOwner = await api(game.base, 'POST', '/api/estates/yard-media/clear', { tok: token(VISITOR), body: { propertyId: LOT } });
  check(nonOwner.status === 403, tag + 'server: non-owner clear -> 403');
  const anon = await api(game.base, 'POST', '/api/estates/yard-media/clear', { body: { propertyId: LOT } });
  check(anon.status === 401, tag + 'server: unauthenticated clear -> 401');

  await visitor.reload();
  await visitor.waitForSelector('li[data-item-id]');
  check((await visitor.$$('li[data-item-id]')).length === 3, tag + 'visitor: sees 3 items without wallet');
  check(!(await visitor.$('[data-action="add"]')) && !(await visitor.$('[data-action="delete"]')) && !(await visitor.$('[data-action="undo"]')), tag + 'visitor: no owner controls');
  await tap(visitor, 'li[data-item-id="' + canvasId + '"] [data-action="report"]');
  await visitor.selectOption('[data-report-reason="' + canvasId + '"]', 'spam');
  await tap(visitor, '[data-report-send="' + canvasId + '"]');
  await visitor.waitForFunction(id => document.querySelector('[data-report-for="' + id + '"]').textContent.includes('Report sent'), canvasId);
  check(true, tag + 'visitor: report sent without wallet');
  await visitor.reload();
  await visitor.waitForSelector('li[data-item-id="' + canvasId + '"]');
  await tap(visitor, 'li[data-item-id="' + canvasId + '"] [data-action="report"]');
  await tap(visitor, '[data-report-send="' + canvasId + '"]');
  await visitor.waitForFunction(id => document.querySelector('[data-report-for="' + id + '"]').textContent.includes('already reported'), canvasId);
  check(true, tag + 'visitor: duplicate report deduplicated');
  const vl = await layout(visitor);
  check(vl.sw <= vl.iw && vl.bsw <= vl.iw, tag + 'visitor: no horizontal overflow (scrollWidth ' + vl.sw + ' / innerWidth ' + vl.iw + ')');
  check(vl.small.length === 0, tag + 'visitor: tap targets >= 44px' + (vl.small.length ? ' -> ' + vl.small.join(', ') : ''));

  const q = await api(game.base, 'GET', '/api/estates/yard-media/moderation', { tok: token(ADMIN), admin: ADMIN_TOKEN });
  check(q.status === 200 && q.body.items.some(i => i.id === canvasId), tag + 'admin: moderation queue lists reported item');
  const noTok = await api(game.base, 'POST', '/api/estates/yard-media/moderate', { tok: token(ADMIN), body: { itemId: canvasId, action: 'hide' } });
  check(noTok.status === 403, tag + 'admin: missing admin token -> 403');
  const hide = await api(game.base, 'POST', '/api/estates/yard-media/moderate', { tok: token(ADMIN), admin: ADMIN_TOKEN, body: { itemId: canvasId, action: 'hide', reason: 'smoke' } });
  check(hide.status === 200, tag + 'admin: hide -> 200');
  await visitor.reload();
  await visitor.waitForSelector('li[data-item-id="' + canvasId + '"]');
  check((await visitor.textContent('li[data-item-id="' + canvasId + '"]')).includes('Hidden by moderation'), tag + 'visitor: hidden item shows moderated placeholder');

  lot = await api(game.base, 'GET', '/api/estates/yard-media?propertyId=' + LOT);
  const mesh = await visitor.evaluate(items => window.__meshCheck(items), lot.body.items);
  const ci = mesh.info[canvasId];
  check(mesh.count === 3, tag + 'three: renderer built ' + mesh.count + ' meshes');
  check(ci && ci.names.includes('yard-media-canvas-frame') && ci.names.includes('yard-media-canvas-art') && ci.fallbacks.includes('moderated'), tag + 'three: canvas frame + art plane; moderated item uses placeholder texture');
  const tv = Object.values(mesh.info).find(i => i.kind === 'tv_display');
  check(tv && ['yard-media-tv-bezel', 'yard-media-tv-screen', 'yard-media-tv-stand', 'yard-media-tv-base'].every(n => tv.names.includes(n)), tag + 'three: TV bezel + screen + stand + base');
  const cube = Object.values(mesh.info).find(i => i.kind === 'textured_cube');
  check(cube && cube.names.includes('yard-media-cube') && cube.cubeMats && cube.cubeMats.length === 6 && ['front', 'back', 'left', 'right', 'top', 'bottom'].every(f => cube.cubeMats.includes('yard-media-face-' + f)), tag + 'three: textured cube has 6 face materials');
  check(mesh.modPlaceholder && mesh.badFallback && mesh.failFallback, tag + 'three: moderated / invalid-URL / failed-load fallback placeholders (' + [mesh.modPlaceholder, mesh.badFallback, mesh.failFallback].join(',') + ')');
  check(mesh.disposedCount > 0 && mesh.after === 0 && mesh.inScene === 0, tag + 'three: dispose cleanup on update/removal (' + mesh.disposedCount + ' geometries disposed)');

  const unhide = await api(game.base, 'POST', '/api/estates/yard-media/moderate', { tok: token(ADMIN), admin: ADMIN_TOKEN, body: { itemId: canvasId, action: 'unhide' } });
  check(unhide.status === 200, tag + 'admin: unhide -> 200');

  check(errors.length === 0, tag + 'zero page/console errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));
  await context.close();
}

(async () => {
  const browser = await launch();
  // Fresh game server per viewport: server.js applies a shared 30 requests/min per-IP API limit.
  for (const vp of [{ name: 'desktop', width: 1280, height: 800, mobile: false }, { name: 'mobile', width: 390, height: 844, mobile: true }]) {
    const game = await startGameServer();
    const front = await startFront(game.base);
    try {
      await runViewport(browser, vp, game, front);
    } catch (e) {
      console.error(e); console.error(game.log().slice(-3000)); results.push({ ok: false, label: vp.name + ' exception' });
    } finally {
      front.server.close(); game.child.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 800));
      try { fs.rmSync(game.dir, { recursive: true, force: true }); } catch {}
    }
  }
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed' + (failed.length ? ', ' + failed.length + ' FAILED' : ''));
  process.exit(failed.length ? 1 : 0);
})();

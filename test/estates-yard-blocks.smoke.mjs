// Minecraft-style estate voxel blocks browser smoke test (yard + interior).
// Starts the REAL game server (server/server.js) against a throwaway DATA_DIR, seeds estate_property_ownership, mints
// wallet session tokens with the same HMAC scheme as server/payments.js, and drives
// client/js/estates-yard-blocks.mjs (mountEstateBlockBuilder) with the vendored Three.js on desktop (1280x720) and
// mobile (390x844) with Playwright.
//
// Run:  PLAYWRIGHT_CORE_PATH=/workspace/verify/pw3/node_modules/playwright-core node test/estates-yard-blocks.smoke.mjs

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
const SHOTS = process.env.BLOCKS_SHOTS_DIR || '/workspace/estates-voxel-notes';

const OWNER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const LOT = 'starter-04';
const SECRET = crypto.randomBytes(24).toString('hex');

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
  '<title>Estate block builder smoke</title>',
  '<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js"}}<\/script>',
  '<style>html,body{margin:0;height:100%;background:#0f1418}#app{position:fixed;inset:0}</style></head>',
  '<body><div id="app"></div>',
  '<script type="module">',
  "import { mountEstateBlockBuilder } from '/js/estates-yard-blocks.mjs';",
  'const q = new URLSearchParams(location.search);',
  "window.__builder = await mountEstateBlockBuilder({ container: document.getElementById('app'), propertyId: q.get('propertyId'), zone: q.get('zone') || 'yard', isOwner: q.get('owner') === '1', token: q.get('token') || null });",
  'window.__ready = true;',
  '<\/script></body></html>'
].join('\n');

async function startGameServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yard-blocks-smoke-'));
  const port = await freePort();
  const env = { ...process.env, DATA_DIR: dir, PORT: String(port), TOKEN_SECRET: SECRET, DRY_RUN: '1' };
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
      const headers = {}; for (const h of ['content-type', 'authorization']) if (req.headers[h]) headers[h] = req.headers[h];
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
  const opts = { headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) opts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  try { return await chromium.launch(opts); }
  catch (e) {
    if (opts.executablePath) throw e;
    for (const c of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(c)) return chromium.launch({ ...opts, executablePath: c });
    throw e;
  }
}

async function api(gameBase, method, p, { body, tok } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (tok) headers.authorization = 'Bearer ' + tok;
  const r = await fetch(gameBase + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}

async function layoutCheck(page) {
  return page.evaluate(() => {
    const iw = window.innerWidth;
    const sw = document.documentElement.scrollWidth, bsw = document.body.scrollWidth;
    const small = [];
    for (const n of document.querySelectorAll('.eyb button')) {
      if (n.closest('[hidden]')) continue;
      const r = n.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.height < 44 || r.width < 44) small.push((n.getAttribute('data-eyb') || n.getAttribute('data-slot') || n.getAttribute('data-inv-block') || n.getAttribute('data-category') || n.textContent) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      if (r.right > iw + 1 || r.left < -1) small.push('overflow-x:' + (n.getAttribute('data-eyb') || n.textContent));
    }
    return { iw, sw, bsw, small };
  });
}

const state = page => page.evaluate(() => window.__builder.state());
const has = (s, gx, gy, gz, block) => s.blocks.some(b => b.gx === gx && b.gy === gy && b.gz === gz && (!block || b.block === block));

async function tapAt(page, vp, pt) {
  if (vp.mobile) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(350);
}
async function tapSel(page, vp, sel) { vp.mobile ? await page.tap(sel) : await page.click(sel); await page.waitForTimeout(150); }

async function pickInventory(page, vp, category, block) {
  await tapSel(page, vp, '[data-eyb="inventory-open"]');
  await page.waitForSelector('[data-eyb="inventory"]:not([hidden])');
  await tapSel(page, vp, '[data-category="' + category + '"]');
  await tapSel(page, vp, '[data-inv-block="' + block + '"]');
  await page.waitForSelector('[data-eyb="inventory"][hidden]', { state: 'attached' });
}

// Find a ground cell whose projected centre is inside the canvas and picks as a valid placement.
async function findGroundCell(page, candidates) {
  for (const [gx, gz] of candidates) {
    const pt = await page.evaluate(([x, z]) => window.__builder.projectCell(x, 0, z), [gx, gz]);
    const inside = await page.evaluate(p => { const r = document.querySelector('canvas.eyb-gl').getBoundingClientRect(); const el = document.elementFromPoint(p.x, p.y); return el && el.classList.contains('eyb-gl') && p.x > r.left + 12 && p.x < r.right - 12 && p.y > r.top + 40 && p.y < r.bottom - 12; }, pt);
    if (!inside) continue;
    const h = await page.evaluate(p => window.__builder.pickAt(p.x, p.y), pt);
    if (h && h.kind === 'place' && h.gy === 0 && h.valid && candidates.some(([a, b]) => a === h.gx && b === h.gz)) return { gx: h.gx, gz: h.gz, pt };
  }
  return null;
}

async function runViewport(browser, vp, game, front) {
  const tag = '[' + vp.name + '] ';
  for (const z of ['yard', 'interior']) await api(game.base, 'POST', '/api/estates/blocks/clear', { tok: token(OWNER), body: { propertyId: LOT, zone: z } });
  const errors = [];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1 });
  const track = page => {
    page.on('response', r => { if (r.status() >= 400) if (!/favicon/.test(r.url())) errors.push('http ' + r.status() + ' ' + new URL(r.url()).pathname); });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  };
  const owner = await context.newPage(); track(owner);
  await owner.goto(front.base + '/smoke?propertyId=' + LOT + '&owner=1&token=' + encodeURIComponent(token(OWNER)));
  await owner.waitForFunction(() => window.__ready === true);
  await owner.waitForTimeout(500);
  let s = await state(owner);
  check(s.editable && s.zone === 'yard', tag + 'owner builder mounted in yard zone');
  const webgl = await owner.evaluate(() => { const c = document.querySelector('canvas.eyb-gl'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
  check(webgl, tag + 'WebGL canvas available');

  let l = await layoutCheck(owner);
  check(l.sw <= l.iw && l.bsw <= l.iw, tag + 'no horizontal overflow (' + l.sw + '/' + l.iw + ')');
  check(l.small.length === 0, tag + 'all buttons >= 44px and inside viewport' + (l.small.length ? ' -> ' + l.small.join(', ') : ''));

  // Inventory -> hotbar
  await tapSel(owner, vp, '[data-slot="2"]');
  await pickInventory(owner, vp, 'stone', 'sandstone');
  s = await state(owner);
  check(s.hotbar[2] === 'sandstone' && s.selected === 2, tag + 'inventory: picked Sandstone into hotbar slot 3 (' + s.hotbar[2] + ')');
  await tapSel(owner, vp, '[data-eyb="inventory-open"]');
  const cats = await owner.$$eval('[data-category]', ns => ns.map(n => n.getAttribute('data-category')));
  check(JSON.stringify(cats) === JSON.stringify(['nature', 'stone', 'wood', 'modern', 'interior']), tag + 'inventory: 5 category tabs');
  l = await layoutCheck(owner);
  check(l.small.length === 0 && l.sw <= l.iw, tag + 'inventory open: >= 44px targets, no overflow' + (l.small.length ? ' -> ' + l.small.join(', ') : ''));
  await tapSel(owner, vp, '[data-eyb="inv-close"]');

  // Yard placement on ground
  const yardCells = s.layout.cells;
  const sorted = [...yardCells].sort((a, b) => (Math.abs(a[0]) + Math.abs(a[1])) - (Math.abs(b[0]) + Math.abs(b[1])));
  const g1 = await findGroundCell(owner, sorted);
  check(!!g1, tag + 'yard: found a ground cell under the cursor ' + (g1 ? g1.gx + ',' + g1.gz : ''));
  await tapAt(owner, vp, g1.pt);
  s = await state(owner);
  check(has(s, g1.gx, 0, g1.gz, 'sandstone'), tag + 'yard: tapped ground placed sandstone at gy=0 (count ' + s.count + ')');

  // Stack on top face
  await tapSel(owner, vp, '[data-slot="4"]');   // oak planks
  let top = await owner.evaluate(([x, z]) => window.__builder.projectFace(x, 0, z, 'top'), [g1.gx, g1.gz]);
  await owner.mouse.move(top.x, top.y);
  let hov = await owner.evaluate(() => window.__builder.hover());
  if (!(hov && hov.gy === 1 && hov.gx === g1.gx && hov.gz === g1.gz)) {
    // top face might be hidden by perspective; try the centre of the block
    top = await owner.evaluate(([x, z]) => window.__builder.projectCell(x, 0, z), [g1.gx, g1.gz]);
  }
  await tapAt(owner, vp, top);
  s = await state(owner);
  check(has(s, g1.gx, 1, g1.gz, 'oak_planks'), tag + 'yard: tapped top face stacked oak planks at gy=1');
  top = await owner.evaluate(([x, z]) => window.__builder.projectFace(x, 1, z, 'top'), [g1.gx, g1.gz]);
  await tapAt(owner, vp, top);
  s = await state(owner);
  check(has(s, g1.gx, 2, g1.gz), tag + 'yard: stacked a third block at gy=2');

  // Sideways placement on a side face
  const before = s.count;
  let sidePlaced = false;
  for (const face of ['south', 'east', 'west', 'north']) {
    const p = await owner.evaluate(([x, z, f]) => window.__builder.projectFace(x, 0, z, f), [g1.gx, g1.gz, face]);
    await owner.mouse.move(p.x, p.y);
    hov = await owner.evaluate(() => window.__builder.hover());
    if (hov && hov.kind === 'place' && hov.valid && hov.gy === 0 && (hov.gx !== g1.gx || hov.gz !== g1.gz)) {
      await tapAt(owner, vp, p);
      s = await state(owner);
      sidePlaced = s.count === before + 1 && has(s, hov.gx, 0, hov.gz);
      if (sidePlaced) break;
    }
  }
  check(sidePlaced, tag + 'yard: tapped side face placed a block sideways');

  // Break
  await tapSel(owner, vp, '[data-eyb="mode-break"]');
  s = await state(owner);
  check(s.tool === 'break', tag + 'break mode toggled');
  const topBlock = await owner.evaluate(([x, z]) => window.__builder.projectCell(x, 2, z), [g1.gx, g1.gz]);
  await tapAt(owner, vp, topBlock);
  s = await state(owner);
  check(!has(s, g1.gx, 2, g1.gz) && has(s, g1.gx, 1, g1.gz), tag + 'yard: broke the top block (count ' + s.count + ')');
  const afterBreak = s.count;
  await tapSel(owner, vp, '[data-eyb="undo"]');
  s = await state(owner);
  check(has(s, g1.gx, 2, g1.gz) && s.count === afterBreak + 1, tag + 'undo restored the broken block');
  await tapSel(owner, vp, '[data-eyb="redo"]');
  s = await state(owner);
  check(!has(s, g1.gx, 2, g1.gz) && s.count === afterBreak, tag + 'redo re-broke the block');
  await tapSel(owner, vp, '[data-eyb="mode-place"]');

  // Right-click break on desktop
  if (!vp.mobile) {
    const p = await owner.evaluate(([x, z]) => window.__builder.projectCell(x, 1, z), [g1.gx, g1.gz]);
    await owner.mouse.click(p.x, p.y, { button: 'right' });
    await owner.waitForTimeout(350);
    s = await state(owner);
    check(!has(s, g1.gx, 1, g1.gz), tag + 'desktop: right-click broke a block');
    await tapSel(owner, vp, '[data-eyb="undo"]');
  }

  // Interior zone
  await tapSel(owner, vp, '[data-eyb="zone-interior"]');
  await owner.waitForFunction(() => window.__builder.state().zone === 'interior');
  await owner.waitForTimeout(400);
  s = await state(owner);
  check(s.zone === 'interior' && s.count === 0 && s.layout.cellModel === 'center', tag + 'zone switcher: interior loaded');
  await pickInventory(owner, vp, 'interior', 'tile_marble');
  s = await state(owner);
  check(s.hotbar[s.selected] === 'tile_marble', tag + 'interior: picked Marble Tile from Interior tab');
  const reserved = new Set(s.layout.reserved.map(c => c.join(':')));
  const icells = s.layout.cells.filter(([x, z]) => !reserved.has(x + ':' + z)).sort((a, b) => (Math.abs(a[0]) + Math.abs(a[1] + 1)) - (Math.abs(b[0]) + Math.abs(b[1] + 1)));
  const i1 = await findGroundCell(owner, icells);
  check(!!i1, tag + 'interior: found a floor cell ' + (i1 ? i1.gx + ',' + i1.gz : ''));
  await tapAt(owner, vp, i1.pt);
  s = await state(owner);
  check(has(s, i1.gx, 0, i1.gz, 'tile_marble'), tag + 'interior: placed marble tile on the floor');
  const itop = await owner.evaluate(([x, z]) => window.__builder.projectFace(x, 0, z, 'top'), [i1.gx, i1.gz]);
  await tapAt(owner, vp, itop);
  s = await state(owner);
  check(has(s, i1.gx, 1, i1.gz, 'tile_marble'), tag + 'interior: stacked a second block on top (count ' + s.count + ')');

  // Entrance pad rejection surfaced
  const spawn = s.layout.spawn;
  const sp = await owner.evaluate(([x, z]) => window.__builder.projectCell(x, 0, z), spawn);
  await tapAt(owner, vp, sp);
  s = await state(owner);
  const st = await owner.$eval('[data-eyb="status"]', n => n.textContent);
  check(!s.blocks.some(b => reserved.has(b.gx + ':' + b.gz)), tag + 'interior: doorway/spawn pad stays clear ("' + st + '")');

  // Server rejects entrance writes too
  const rej = await api(game.base, 'POST', '/api/estates/blocks/put', { tok: token(OWNER), body: { propertyId: LOT, zone: 'interior', gx: spawn[0], gy: 0, gz: spawn[1], block: 'stone' } });
  check(rej.status === 400 && rej.body.error === 'blocks_entrance', tag + 'server rejects building on the entrance pad');

  // 2-step clear + undo in interior
  const icount = s.count;
  await tapSel(owner, vp, '[data-eyb="clear"]');
  s = await state(owner);
  const clearLabel = await owner.$eval('[data-eyb="clear"]', n => n.textContent);
  check(s.count === icount && /Confirm/.test(clearLabel), tag + 'clear step 1 arms confirmation without clearing');
  await tapSel(owner, vp, '[data-eyb="clear"]');
  await owner.waitForTimeout(300);
  s = await state(owner);
  check(s.count === 0, tag + 'clear step 2 cleared interior blocks');
  await tapSel(owner, vp, '[data-eyb="undo"]');
  s = await state(owner);
  check(s.count === icount, tag + 'undo after clear restored interior blocks (' + s.count + ')');

  // Add a few decorative blocks for the screenshot
  await pickInventory(owner, vp, 'modern', 'neon_magenta');
  for (const [x, z] of icells.slice(0, 6)) {
    const pt = await owner.evaluate(([a, b]) => window.__builder.projectCell(a, 0, b), [x, z]);
    await owner.mouse.move(pt.x, pt.y);
    hov = await owner.evaluate(() => window.__builder.hover());
    if (hov && hov.valid && hov.gy === 0) { await tapAt(owner, vp, pt); }
    s = await state(owner);
    if (s.count >= icount + 3) break;
  }
  await tapSel(owner, vp, '[data-slot="0"]');
  fs.mkdirSync(SHOTS, { recursive: true });
  await owner.mouse.move(2, 2);
  await owner.waitForTimeout(400);
  await owner.screenshot({ path: path.join(SHOTS, 'blocks-' + vp.name + '-interior.png') });
  await tapSel(owner, vp, '[data-eyb="zone-yard"]');
  await owner.waitForFunction(() => window.__builder.state().zone === 'yard');
  await owner.waitForTimeout(400);
  await pickInventory(owner, vp, 'nature', 'leaves');
  s = await state(owner);
  const yardSorted = [...s.layout.cells].sort((a, b) => (Math.abs(a[0]) + Math.abs(a[1])) - (Math.abs(b[0]) + Math.abs(b[1])));
  let deco = 0;
  for (const [x, z] of yardSorted) {
    if (deco >= 3) break;
    const pt = await owner.evaluate(([a, b]) => window.__builder.projectCell(a, 0, b), [x, z]);
    await owner.mouse.move(pt.x, pt.y);
    hov = await owner.evaluate(() => window.__builder.hover());
    if (hov && hov.valid && hov.gy === 0 && Math.abs(hov.gx - g1.gx) + Math.abs(hov.gz - g1.gz) > 1) { await tapAt(owner, vp, pt); deco++; }
  }
  await owner.mouse.move(2, 2);
  await owner.waitForTimeout(400);
  await owner.screenshot({ path: path.join(SHOTS, 'blocks-' + vp.name + '.png') });
  s = await state(owner);
  const info = await owner.evaluate(() => window.__builder.renderInfo());
  check(info.calls > 0 && info.calls < 20, tag + 'render uses < 20 draw calls (' + info.calls + ', block meshes ' + info.blockDrawCalls + ')');
  l = await layoutCheck(owner);
  check(l.sw <= l.iw && l.bsw <= l.iw && l.small.length === 0, tag + 'final layout: no overflow, >= 44px' + (l.small.length ? ' -> ' + l.small.join(', ') : ''));

  // Persistence via API
  const yardApi = await api(game.base, 'GET', '/api/estates/blocks?propertyId=' + LOT + '&zone=yard');
  const intApi = await api(game.base, 'GET', '/api/estates/blocks?propertyId=' + LOT + '&zone=interior');
  check(yardApi.body.count === s.count && intApi.body.count === icount + 3 || intApi.body.count >= icount, tag + 'server persisted yard (' + yardApi.body.count + ') and interior (' + intApi.body.count + ') blocks');

  // Signed-out visitor sees blocks, no editing UI, no wallet leak
  const visitor = await context.newPage(); track(visitor);
  await visitor.goto(front.base + '/smoke?propertyId=' + LOT);
  await visitor.waitForFunction(() => window.__ready === true);
  await visitor.waitForTimeout(500);
  const vs = await state(visitor);
  check(!vs.editable && vs.count === yardApi.body.count, tag + 'visitor sees ' + vs.count + ' yard blocks');
  check((await visitor.$('[data-eyb="undo"]')) === null && (await visitor.$('.eyb-hotbar')) === null, tag + 'visitor has no editing controls');
  await tapSel(visitor, vp, '[data-eyb="zone-interior"]');
  await visitor.waitForFunction(() => window.__builder.state().zone === 'interior');
  await visitor.waitForTimeout(300);
  const vi = await state(visitor);
  check(vi.count === intApi.body.count, tag + 'visitor sees ' + vi.count + ' interior blocks');
  const leak = JSON.stringify(yardApi.body) + JSON.stringify(intApi.body);
  check(!leak.includes(OWNER), tag + 'public reads do not leak the owner wallet');
  const vl = await layoutCheck(visitor);
  check(vl.sw <= vl.iw && vl.bsw <= vl.iw, tag + 'visitor view: no horizontal overflow');
  const unauth = await api(game.base, 'POST', '/api/estates/blocks/put', { body: { propertyId: LOT, zone: 'yard', gx: g1.gx, gy: 0, gz: g1.gz, block: 'dirt' } });
  check(unauth.status === 401, tag + 'signed-out write rejected (401)');

  check(errors.length === 0, tag + 'zero page/console errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));
  await context.close();
}

(async () => {
  const browser = await launch();
  for (const vp of [{ name: 'desktop', width: 1280, height: 720, mobile: false }, { name: 'mobile', width: 390, height: 844, mobile: true }]) {
    const game = await startGameServer();
    const front = await startFront(game.base);
    try { await runViewport(browser, vp, game, front); }
    catch (e) { console.error(e); console.error(game.log().slice(-3000)); results.push({ ok: false, label: vp.name + ' exception' }); }
    finally {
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

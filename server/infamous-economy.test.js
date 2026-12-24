'use strict';
// Gate 2: gameplay-only INFAMOUS stores, inventory and free jobs with simulated receipts (server side + isolation checks).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process'), http = require('node:http');
const E = require('./infamous-economy');

const S1 = 'a'.repeat(32), S2 = 'b'.repeat(32);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ie-gate2-'));

test('flag: off unless INFAMOUS_ECONOMY=1', () => {
  assert.equal(E.enabled({}), false); assert.equal(E.enabled({ INFAMOUS_ECONOMY: '0' }), false); assert.equal(E.enabled({ INFAMOUS_ECONOMY: 'true' }), false);
  assert.equal(E.enabled({ INFAMOUS_ECONOMY: '1' }), true);
});

test('catalog: seven stores, server XRP-equivalent targets, synthetic inverse token amounts', () => {
  const g = E.createGame({});
  const o = g.overview(S1);
  assert.deepEqual(o.stores.map(s => s.id), ['weapon', 'ammo', 'shield', 'armor', 'grenade', 'vehicle', 'special']);
  assert.equal(o.simulated, true); assert.equal(o.realPayments, false); assert.equal(o.realRewards, false);
  const by = Object.fromEntries(o.catalog.map(c => [c.id, c]));
  assert.equal(by.cells.xrpEquivalent, '0.02'); assert.equal(by.forge.xrpEquivalent, '5.00');
  assert.equal(by.sidearm.simulatedTokens.BURN, '0.3'); assert.equal(by.sidearm.simulatedTokens.FUSE, '0.6');
  assert.equal(o.starterGear[0].id, 'baton');
  assert.equal(o.rewards.available, false); assert.equal(o.rewards.status, 'paused_unfunded');
  for (const s of o.stores) assert.ok(o.catalog.some(c => c.store === s.id), s.id + ' has stock');
});

test('simulated quote -> receipt grants gameplay inventory once; decline and expiry grant nothing', () => {
  let t = 1_000_000; const g = E.createGame({ now: () => t });
  assert.equal(g.quote({ session: 'nope', sku: 'sidearm', currency: 'BURN' })[0], 400);
  assert.equal(g.quote({ session: S1, sku: 'sidearm', currency: 'XRP' })[1].error, 'unsupported_currency');
  const [c, q] = g.quote({ session: S1, sku: 'sidearm', currency: 'BURN' });
  assert.equal(c, 200); assert.equal(q.quote.simulated, true); assert.equal(q.quote.amountTokens, '0.3');
  assert.equal(g.quote({ session: S1, sku: 'sidearm', currency: 'FUSE' })[1].error, 'already_owned_or_reserved', 'currency switch cannot reserve twice');
  const [sc, s] = g.simulate({ session: S1, quote: q.quote.id });
  assert.equal(sc, 200); assert.equal(s.receipt.simulated, true); assert.equal(s.receipt.allocationPreview.executed, false);
  assert.equal(s.receipt.allocationPreview.issuerReturn90, '0.27'); assert.equal(s.receipt.allocationPreview.sameTokenAmm10, '0.03');
  const again = g.simulate({ session: S1, quote: q.quote.id });
  assert.equal(again[1].repeated, true); assert.equal(again[1].receipt.id, s.receipt.id);
  assert.equal(g.state(S1).inventory.sidearm, 1);
  assert.equal(g.quote({ session: S1, sku: 'sidearm', currency: 'BURN' })[1].error, 'already_owned_or_reserved');
  assert.equal(g.simulate({ session: S2, quote: q.quote.id })[0], 404, 'another session cannot use the quote');
  const d = g.quote({ session: S1, sku: 'carbine', currency: 'FUSE' })[1].quote;
  assert.equal(g.simulate({ session: S1, quote: d.id, outcome: 'decline' })[1].declined, true);
  assert.equal(g.simulate({ session: S1, quote: d.id })[1].error, 'quote_declined');
  const x = g.quote({ session: S1, sku: 'carbine', currency: 'FUSE' })[1].quote;
  t += E.QUOTE_TTL_MS + 1;
  assert.equal(g.simulate({ session: S1, quote: x.id })[1].error, 'quote_expired');
  assert.equal(g.state(S1).inventory.carbine, undefined);
  // consumable capacity
  for (let k = 0; k < 20; k++) { const cq = g.quote({ session: S2, sku: 'cells', currency: 'BURN' })[1].quote; assert.equal(g.simulate({ session: S2, quote: cq.id })[0], 200); }
  assert.equal(g.state(S2).inventory.cells, 240);
  assert.equal(g.quote({ session: S2, sku: 'cells', currency: 'BURN' })[1].error, 'capacity_reached');
});

test('free jobs: server-timed completion, one receipt per run, survives restart', () => {
  let t = 5_000_000; const file = path.join(tmp(), 'infamous-economy.db');
  let g = E.createGame({ file, now: () => t });
  assert.equal(g.jobStart({ session: S1, job: 'rob_players' })[1].error, 'unknown_job');
  const run = g.jobStart({ session: S1, job: 'delivery' })[1].run;
  assert.equal(g.jobStart({ session: S1, job: 'delivery' })[1].run, run, 'restart of an active run resumes it');
  const early = g.jobComplete({ session: S1, run });
  assert.equal(early[0], 409); assert.equal(early[1].error, 'job_not_finished');
  assert.equal(g.jobComplete({ session: S2, run })[0], 404);
  g.close();
  t += 20_000;
  g = E.createGame({ file, now: () => t });
  const done = g.jobComplete({ session: S1, run });
  assert.equal(done[0], 200); assert.equal(done[1].receipt.rewardPaid, false); assert.equal(done[1].receipt.rewardStatus, 'reserve_paused_unfunded');
  assert.equal(g.jobComplete({ session: S1, run })[1].repeated, true);
  assert.equal(g.state(S1).receipts.filter(r => r.kind === 'job').length, 1);
  assert.equal(g.state(S1).jobsToday.delivery, 1);
  g.close();
});

test('isolation: own SQLite file, no shop.db, no Estates, no wallet/XRPL code', () => {
  const code = ['server/infamous-economy.js', 'server/infamous-economy-model.js', 'client/js/infamous-economy.mjs']
    .map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n')).join('\n');   // ignore comments
  for (const bad of [/shop\.db/, /estate/i, /require\(['"]xrpl/, /xumm/i, /Wallet/, /\.submit\(/, /autofill/, /localStorage\.getItem\(CREDITS/, /city-credits/]) assert.doesNotMatch(code, bad, String(bad));
  const opened = [...code.matchAll(/infamous-economy\.db/g)]; assert.ok(opened.length >= 1);
  const dir = tmp(); const before = fs.existsSync(path.join(__dirname, '..', 'data', 'shop.db')) ? fs.statSync(path.join(__dirname, '..', 'data', 'shop.db')).mtimeMs : null;
  process.env.INFAMOUS_ECONOMY_DIR = dir;
  const file = path.join(dir, 'infamous-economy.db'); const g = E.createGame({ file }); g.quote({ session: S1, sku: 'shield', currency: 'BURN' }); g.close();
  assert.ok(fs.existsSync(file));
  const after = fs.existsSync(path.join(__dirname, '..', 'data', 'shop.db')) ? fs.statSync(path.join(__dirname, '..', 'data', 'shop.db')).mtimeMs : null;
  assert.equal(after, before);
  const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.match(server, /\/api\/infamous-economy.*require\('\.\/infamous-economy'\)/);
});

function get(port, p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {} }, res => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = {}; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, body: j }); });
    });
    req.on('error', reject); if (body) req.write(JSON.stringify(body)); req.end();
  });
}
async function withServer(env, fn) {
  const port = 18000 + Math.floor(Math.random() * 2000), dir = tmp();
  const child = cp.spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), DATA_DIR: dir, INFAMOUS_ECONOMY_DIR: dir, ...env }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { try { if ((await get(port, '/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
    await fn(port, dir);
  } finally { child.kill('SIGKILL'); }
}

test('HTTP: disabled by default (404); enabled serves simulated flow only', async () => {
  await withServer({ INFAMOUS_ECONOMY: '0' }, async port => {
    assert.equal((await get(port, '/api/infamous-economy')).status, 404);
    assert.equal((await get(port, '/api/infamous-economy/quote', { session: S1, sku: 'sidearm', currency: 'BURN' })).status, 404);
  });
  await withServer({ INFAMOUS_ECONOMY: '1' }, async (port, dir) => {
    const o = await get(port, '/api/infamous-economy?session=' + S1);
    assert.equal(o.status, 200); assert.equal(o.body.simulated, true); assert.equal(o.body.catalog.length, 17);
    const q = await get(port, '/api/infamous-economy/quote', { session: S1, sku: 'comet', currency: 'FUSE' });
    assert.equal(q.status, 200); assert.equal(q.body.quote.amountTokens, '6');
    const s = await get(port, '/api/infamous-economy/simulate', { session: S1, quote: q.body.quote.id });
    assert.equal(s.status, 200); assert.equal(s.body.state.inventory.comet, 1);
    assert.ok(fs.existsSync(path.join(dir, 'infamous-economy.db')), 'writes only its own file');
  });
});

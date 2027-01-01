// eco.js warm-up gate: right after a deploy/restart /data.js must serve the last VALIDATED values (kept on /data), never the
// committed client/data.js base (OURO 45 XRP, BITx 30K) and never a partial recompute, until every pool's reserves were read once
// and the first market pass finished. No network: ledger RPC and XRPLMeta are stubbed.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ecowarm-')); process.env.DATA_DIR = tmp; process.env.ECO_NO_WS = '1'; process.env.MEMES_PROMOTE = '0';
const Eco = require('./eco'), XM = require('./xrplmeta');

const body = () => { let b = ''; const res = { writeHead() {}, end(x) { b = x || ''; } }; Eco.serve({ headers: {}, method: 'GET' }, res); return b; };
const liveData = () => { let b = ''; const res = { writeHead() {}, end(x) { b = x || ''; } }; Eco.serveLive({ headers: {}, method: 'GET' }, res); return JSON.parse(b); };
const ecoOf = b => JSON.parse(b.slice(b.indexOf('{'), b.lastIndexOf('}') + 1));
const node = (b, name) => ecoOf(b).nodes.find(n => n.name === name);

(async () => {
  // 1) no snapshot yet: the base is served as-is (first boot ever), flagged as warming / not live
  Eco._boot();
  let b = body(), base = ecoOf(b);
  const ouro0 = base.nodes.find(n => n.name === 'OURO'), bitx0 = base.nodes.find(n => n.name === 'BITx');
  assert(ouro0 && bitx0, 'fixture tokens present in client/data.js');
  assert.strictEqual(base.warming, true); assert.strictEqual(base.live, false);
  assert.strictEqual(liveData().warming,true);assert.strictEqual(liveData().live,false);
  assert(Object.values(liveData().pools).every(p=>p.tvl_verified_at===null),'unread boot snapshot has no current reserve timestamp');
  assert.strictEqual(Eco.status().warm.validated, false);

  // 2) a last-good snapshot on /data wins over the stale base at boot
  const snap = { ts: '2026-11-28T23:00:00Z', ledger: 99, nodes: {
    [ouro0.key]: { mcap_xrp: 1152416609, mcap: 1152416609, mcap_src: 'market', price_xrp: 1.15e-6, tvl: 172 },
    [bitx0.key]: { mcap_xrp: 146684894, mcap: 146684894, mcap_src: 'market', tvl: 1340 } }, pools: {} };
  fs.writeFileSync(Eco._goodFile(), JSON.stringify(snap));
  Eco._boot(); b = body();
  assert.strictEqual(node(b, 'OURO').mcap, 1152416609, 'OURO served from the snapshot, not 45 XRP');
  assert.strictEqual(node(b, 'BITx').mcap, 146684894, 'BITx served from the snapshot, not 30K');
  assert.strictEqual(ecoOf(b).ts, snap.ts, 'the snapshot time is shown, not "now"');
  assert.deepStrictEqual(Eco.status().warm.snapshot && Eco.status().warm.snapshot.ts, snap.ts);
  const etag0 = b;

  // 3) warm-up with half the pools failing: XRPLMeta pass completes, but nothing is published (no partial values)
  let failing = true; const e = Eco.data(), byKey = Object.fromEntries(e.nodes.filter(n => n.key).map(n => [n.key, n])), byName = Object.fromEntries(e.nodes.map(n => [n.name, n]));
  const sideOf = (name, v) => name === 'XRP' ? String(Math.round(v * 1e6)) : { currency: byName[name].key.split('-')[1], issuer: byName[name].key.split('-')[0], value: String(v) };
  const pools = e.pools.filter(p => p.amm), fail = new Set(pools.filter((_, i) => i % 2).map(p => p.amm));
  const realFetch = global.fetch;
  global.fetch = async (u, o) => { const q = JSON.parse(o.body), p0 = q.params[0];
    if (q.method === 'amm_info') { if (failing && fail.has(p0.amm_account)) throw new Error('timeout');
      const p = pools.find(x => x.amm === p0.amm_account); if (!p || !byName[p.a] || !byName[p.b] || (p.a !== 'XRP' && !byName[p.a].key) || (p.b !== 'XRP' && !byName[p.b].key)) return { json: async () => ({ result: { error: 'actNotFound', status: 'error' } }) };
      return { json: async () => ({ result: { amm: { amount: sideOf(p.a, 50), amount2: sideOf(p.b, 1e6), lp_token: { currency: 'LP', value: '1' }, trading_fee: 300 }, ledger_index: 100 } }) }; }
    if (q.method === 'account_lines') return { json: async () => ({ result: { lines: [] } }) };
    return { json: async () => ({ result: {} }) }; };
  XM._setFetch(async (u) => { const m = /token\/([^:]+):([^?]+)/.exec(u), key = decodeURIComponent(m[2]) + '-' + decodeURIComponent(m[1]);
    const mc = key === ouro0.key ? 1.2e9 : key === bitx0.key ? 1.5e8 : 5e5;
    return { ok: true, status: 200, json: async () => ({ metrics: { price: 1e-3, marketcap: mc, holders: 10 } }) }; });
  process.env.XRPLMETA_GAP_MS = '0';
  await Eco._warmUp();
  let w = Eco.status().warm;
  assert.strictEqual(w.validated, false, 'half the pools unread: not validated'); assert(/^reserves /.test(w.why), w.why);
  assert(w.heldPublishes > 0, 'recomputes during warm-up were held');
  b = body(); assert.ok(b === etag0, 'still serving the boot snapshot byte for byte');
  assert(!fs.readFileSync(Eco._goodFile(), 'utf8').includes('1200000000'), 'nothing unvalidated was saved over the snapshot');

  // 4) pools readable again -> validates, publishes fresh values, saves them as the new last good
  failing = false; await Eco._warmUp();
  w = Eco.status().warm; assert.strictEqual(w.validated, true, 'validated once every pool was read: ' + w.why);
  b = body(); const v = ecoOf(b);
  assert.strictEqual(v.live, true); assert.strictEqual(v.warming, undefined);
  assert.strictEqual(liveData().warming,false);assert.strictEqual(liveData().live,true);
  assert(Object.values(liveData().pools).some(p=>Number.isFinite(p.tvl_verified_at)),'real-priced reserve reads create timestamp');
  assert.deepStrictEqual(Object.fromEntries(v.pools.map(p=>[p.amm,p.tvl_verified_at])),Object.fromEntries(Object.entries(liveData().pools).map(([id,p])=>[id,p.tvl_verified_at])));
  assert.strictEqual(node(b, 'OURO').mcap, 1.2e9, 'fresh market cap after validation (thin AMM -> market data)');
  const saved = JSON.parse(fs.readFileSync(Eco._goodFile(), 'utf8'));
  assert.strictEqual(saved.nodes[ouro0.key].mcap, 1.2e9, 'validated values saved as the new last good');
  // after validation, normal publishes go straight out
  const liveV = () => { let h = {}; Eco.serveLive({ headers: {}, method: 'GET' }, { writeHead(c, x) { h = x; }, end() {} }); return h.etag; };
  const l0 = liveV(); Eco._publish(); assert.ok(liveV() !== l0, 'live publishes after validation');

  // 5) a corrupt snapshot is ignored (base served, never a crash)
  fs.writeFileSync(Eco._goodFile(), '{"nodes": 5'); Eco._boot();
  assert.strictEqual(Eco.status().warm.snapshot, null); assert.strictEqual(node(body(), 'OURO').mcap_xrp, ouro0.mcap_xrp);
  assert(Object.values(liveData().pools).every(p=>p.tvl_verified_at===null),'cached process reserve cannot certify a new warm cycle');

  // wiring: start() goes through boot() + warmUp(); market runs before the slow account_tx replay
  const src = fs.readFileSync(path.join(__dirname, 'eco.js'), 'utf8');
  assert(/try \{ boot\(\); \}/.test(src) && /await warmUp\(\);/.test(src), 'start uses the warm-up gate');
  assert(/if \(!warm\.validated && !force\) \{ warm\.held\+\+; return; \}/.test(src), 'publish is gated');
  global.fetch = realFetch;
  console.log('eco warm-up ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

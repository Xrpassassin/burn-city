// server/launchpad.js: live Launchpad lots from xrpl.fun's crucible list. Graduation handling (a lot that bonds leaves the lots, joins
// graduated and is stamped once in `bonded`), last-good fallback (fetch failure / restart), the committed snapshot before any live read,
// the LAUNCHPAD_LIVE=0 kill switch, and ECO discovery scanning a graduated token's own pools (KYC3's XRP pool, Nov 29, 2026).
// No network: xrpl.fun and the ledger RPC are stubbed.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'launchpad-')); process.env.DATA_DIR = tmp; process.env.ECO_NO_WS = '1'; process.env.MEMES_PROMOTE = '0';
const LP = require('./launchpad');

const KYC3 = { ticker: 'KYC3', name: 'KYC3', issuer: 'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn', launchId: 'launch_e7a0d1297768', basePair: 'BURN', marketCap: '7446.2', liquidity: '1412.1', photoUrl: 'https://xrpburn.com/uploads/crucible/launch_e7a0d1297768/logo.webp' };
const IMG = { ticker: 'IMG', issuer: 'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd', launchId: 'launch_e5d28b96dc54', status: 'GRADUATED' };
const DRGN = { ticker: 'DRGN', issuer: 'rCV6yeR2BUc5V29GNPbB5NDwh82UEczgD', launchId: 'drgn_genesis', status: 'LAUNCHED' };
const KEY = 'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000';
let tokens = [], fail = false, calls = 0;
LP._setFetch(async url => { calls++; if (fail) throw new Error('down');
  if (url.endsWith('/tokens')) return { ok: true, json: async () => ({ tokens }) };
  if (url.includes('/curve/launch_e7a0d1297768')) return { ok: true, json: async () => ({ progressPct: 46.24 }) };
  return { ok: false, status: 404, json: async () => ({}) }; });
const res = () => { const r = { code: 0, h: {}, body: '' }; r.writeHead = (c, h) => { r.code = c; r.h = h || {}; }; r.end = b => { r.body = b || ''; }; return r; };
const script = () => { const r = res(); assert(LP.serve({ headers: {}, method: 'GET' }, r), 'served'); return JSON.parse(r.body.slice(r.body.indexOf('{'), r.body.lastIndexOf('}') + 1)); };

(async () => {
  // 0) currency codes
  assert.strictEqual(LP._curHex('KYC3'), '4B59433300000000000000000000000000000000'); assert.strictEqual(LP._curHex('IMG'), 'IMG');

  // 1) before any live read: the committed snapshot (KYC3 already graduated there), no lots
  LP._boot(); let d = script();
  assert.deepStrictEqual(d.lots, []); assert(d.graduated.includes('KYC3'), 'committed fallback lists KYC3 graduated'); assert.strictEqual(d.live, false);

  // 2) pure build: KYC3 on its curve -> one lot with progress; then GRADUATED -> leaves the lots, joins graduated, stamped bonded once
  const t0 = Date.parse('2026-11-28T12:00:00Z');
  const a = LP._build([{ ...KYC3, status: 'CURVE' }, IMG, DRGN, { ticker: '<x>', issuer: 'bad' }], { lots: [], graduated: ['CLUB', 'ARSON', 'IMG'] }, { curves: { launch_e7a0d1297768: { progressPct: 46.24 } }, now: t0 });
  assert.strictEqual(a.lots.length, 1); assert.strictEqual(a.lots[0].ticker, 'KYC3'); assert.strictEqual(a.lots[0].bond_pct, 46.24); assert.strictEqual(a.lots[0].key, KEY);
  assert.deepStrictEqual(a.graduated, ['IMG'], 'CLUB/ARSON gone from the live list are dropped, IMG kept; LAUNCHED (DRGN) is never a lot nor graduated');
  assert.deepStrictEqual(a.bonded, {});
  const b = LP._build([{ ...KYC3, status: 'GRADUATED' }, IMG], a, { now: t0 + 600e3 });
  assert.deepStrictEqual(b.lots, []); assert.deepStrictEqual(b.graduated, ['IMG', 'KYC3']);
  assert.strictEqual(b.bonded.KYC3, new Date(t0 + 600e3).toISOString(), 'graduation stamped when first seen');
  assert.strictEqual(b.keys.KYC3, KEY); assert(b.photos[KEY].startsWith('https://xrpburn.com/'));
  const c = LP._build([{ ...KYC3, status: 'GRADUATED' }, IMG], b, { now: t0 + 7200e3 });
  assert.strictEqual(c.bonded.KYC3, b.bonded.KYC3, 'stamp kept, not re-fired');
  assert.deepStrictEqual(LP._build([IMG], { lots: [], graduated: [] }, { now: t0 }).bonded, {}, 'a token never seen as a lot is not "just bonded"');
  assert.deepStrictEqual(LP._build({ tokens: [] }, null).lots, [], 'empty launchpad');
  assert.strictEqual(LP._build([{ ...KYC3, status: 'CURVE', photoUrl: 'http://x/y.png' }], null).photos[KEY], undefined, 'https images only');

  // 3) live refresh: the committed snapshot had no open lot, so first the open lot, then its graduation
  tokens = [{ ...KYC3, status: 'CURVE' }, IMG];
  fs.rmSync(LP._good(), { force: true }); LP._boot();
  assert.strictEqual(await LP.refresh(), true); d = script();
  assert.deepStrictEqual(d.lots.map(l => l.ticker), ['KYC3']); assert.strictEqual(d.live, true); assert(!('photos' in d), 'photos stay server-side');
  tokens = [{ ...KYC3, status: 'GRADUATED' }, IMG];
  assert.strictEqual(await LP.refresh(), true); d = script();
  assert.deepStrictEqual(d.lots, []); assert(d.graduated.includes('KYC3')); assert(d.bonded.KYC3, 'bonded stamped'); assert.deepStrictEqual(LP.recentBonds(), ['KYC3']);
  assert.deepStrictEqual(LP.graduatedKeys().sort(), [KEY, 'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd-IMG'].sort()); assert(LP.photoFor(KEY));

  // 4) upstream down: the last good list stays served; a restart serves it from disk (flagged not live) before any fetch
  fail = true; assert.strictEqual(await LP.refresh(), false);
  d = script(); assert(d.graduated.includes('KYC3') && d.lots.length === 0, 'last good kept after a failed fetch');
  assert(LP.status().err && LP.status().fails === 1);
  LP._boot(); d = script(); assert.strictEqual(d.live, false); assert(d.graduated.includes('KYC3') && d.bonded.KYC3, 'last-good file served at boot');
  assert.strictEqual(LP.status().from, 'last-good');
  fs.writeFileSync(LP._good(), '{corrupt'); LP._boot(); d = script(); assert(Array.isArray(d.lots), 'corrupt last-good falls back to the committed snapshot');
  fail = false;

  // 5) /api/launchpad JSON + status
  { const r = res(); assert(LP.handle({ headers: {}, method: 'GET' }, r, new URL('http://x/api/launchpad'), { json() {} })); assert.strictEqual(r.code, 200); assert(Array.isArray(JSON.parse(r.body).lots)); }
  { let got = null; LP.handle({}, res(), new URL('http://x/api/launchpad?status=1'), { json: (_r, code, j) => { got = j; } }); assert(got && got.enabled === true); }

  // 6) kill switch: no fetch, /launchpad.js falls through to the static file
  process.env.LAUNCHPAD_LIVE = '0'; const before = calls;
  assert.strictEqual(await LP.refresh(), false); assert.strictEqual(calls, before, 'no upstream call');
  assert.strictEqual(LP.serve({ headers: {}, method: 'GET' }, res()), false, 'static handler serves client/launchpad.js');
  delete process.env.LAUNCHPAD_LIVE;

  // 7) ECO discovery: a discovered token that graduated has its own pools scanned at the normal floor (KYC3/XRP, ~586 XRP TVL < the
  //    2,500 XRP new-token floor); without the graduation the same pool is not picked up
  tokens = [{ ...KYC3, status: 'GRADUATED' }]; LP._boot(); await LP.refresh();
  const Eco = require('./eco'); Eco._boot();
  const POOL = 'r3as6cu2QfBXty9rrmKn1RatujYt6DMohq', CUR = '4B59433300000000000000000000000000000000', ISS = KYC3.issuer;
  const eco = Eco.data(); if (!eco.nodes.some(n => n.key === KEY)) eco.nodes.push({ name: 'KYC3', key: KEY, tvl: 2964, pools: 1, top: [], scars: [], burn_txs: 0, discovered: '2026-11-29', price_amm: 2.81e-5, price_xrp: 2.815e-5, circ: 587812258 });
  const realFetch = global.fetch;
  global.fetch = async (u, o) => { const q = JSON.parse((o && o.body) || '{}'), m = q.method, p = (q.params || [])[0] || {}; let r = {};
    if (m === 'account_lines') r = p.account === ISS ? { lines: [{ account: POOL, currency: CUR, balance: '-10377809.7' }] } : { lines: [] };
    else if (m === 'account_info') r = p.account === POOL ? { account_data: { Account: POOL, AMMID: 'D3099E' } } : { account_data: { Account: p.account } };
    else if (m === 'amm_info') r = { amm: { account: POOL, amount: '293154363', amount2: { currency: CUR, issuer: ISS, value: '10377809.71524802' }, trading_fee: 516, lp_token: { currency: '03AB', issuer: POOL, value: '54163657' } } };
    else if (m === 'gateway_balances') r = { obligations: {} };
    return { ok: true, json: async () => ({ result: r }) }; };
  try {

    await Eco._discover();
    const p = Eco.data().pools.find(x => x.amm === POOL);
    assert(p, 'KYC3/XRP pool discovered for the graduated token'); assert.deepStrictEqual([p.a, p.b].sort(), ['KYC3', 'XRP']);
    assert(p.tvl_xrp > 500 && p.tvl_xrp < 700, 'TVL from the reserves: ' + p.tvl_xrp);
    // control: same ledger, KYC3 not graduated -> its pools are not scanned (a fresh discovered token stays held to the new-token rules)
    Eco.data().pools = Eco.data().pools.filter(x => x.amm !== POOL);
    tokens = []; fs.rmSync(LP._good(), { force: true }); LP._boot(); await LP.refresh(); assert.deepStrictEqual(LP.graduatedKeys(), []);
    await Eco._discover();
    assert(!Eco.data().pools.some(x => x.amm === POOL), 'not scanned without the graduation');

  } finally { global.fetch = realFetch; }

  // 8) logo: a graduated launchpad token with no toml logo takes its xrpl.fun launch image (before XRPLMeta / Bithomp)
  tokens = [{ ...KYC3, status: 'GRADUATED' }]; LP._boot(); await LP.refresh();
  { const sharp = require('sharp'), TL = require('./token-logos'), XM = require('./xrplmeta'); process.env.LOGOS_GAP_MS = '0';
    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 200, g: 30, b: 90, alpha: 1 } } }).png().toBuffer();
    const hits = []; TL._setTokens(() => [{ key: KEY, name: 'KYC3' }]); TL._setRpc(async () => ({ account_data: {} }));
    TL._setGet(async u => { hits.push(u); if (u === KYC3.photoUrl) return { buf: png, type: 'image/png' }; throw new Error('http 404'); });
    XM._setFetch(async () => ({ ok: true, status: 200, json: async () => ({ metrics: {}, meta: { token: {}, issuer: {} } }) }));
    assert.strictEqual(await TL.refresh(null, null, { force: true }), true);
    assert.strictEqual(TL._index().src[KEY], 'xrplfun', 'KYC3 logo from its xrpl.fun launch image'); assert(!hits.some(u => /bithomp/.test(u)), 'no later source needed');
    assert(TL.CREDITS.some(c => /xrpl\.fun/.test(c))); TL._reset(); }

  LP._stop(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log('launchpad.test: ok (graduation, bonded once, last-good fallback, static before live, kill switch, graduated-token pool discovery)');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

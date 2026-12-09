'use strict';
// Cross-chain estates (Sol City and Sui City islands). OFF by default.
//  CROSSCHAIN_ESTATES=1         public quote/confirm routes (keep OFF until launch)
//  CROSSCHAIN_ESTATES_ENGINE=1  background conversions, payouts and reconciliation
//  CROSSCHAIN_ESTATES_KILL=1    hard stop for every outflow and new quote (also: treasury pause, auto-kill on reconcile)
// Flow: buyer pays SOL/SUI to that chain's hot wallet -> credited only after finality -> the XRPL treasury
// front-funds the principal (bounded by an XRP float) into the existing policy v4 pipeline (90% IMG/PLX,
// 5% IMG/XRP, 5% IMG/RLUSD) -> batched native->XRP conversions refill the float. Pollux income on the
// cross-chain share of IMG/PLX LP is carved out after the same 3.22% IMG burn, accrued hourly per owner and
// paid in the owner's native token from a native payout float once above a threshold.
// Existing XRPL estate ownership, liabilities and payouts are not read or written here.
const crypto = require('crypto');
const N = require('bignumber.js');
const CATALOG = require('../client/data/estate-catalog.json');
const ISLANDS = require('../client/data/xc-estate-islands.json');
const TICKER = { solana: 'sol', sui: 'sui' };
const ASSET = { solana: 'SOL', sui: 'SUI' };
const HOUR = 3600000, DAY = 24 * HOUR;
const int = (v, d, min, max) => { if (v === undefined || v === '') return d; const n = Number(v); if (!Number.isSafeInteger(n) || n < min || n > max) throw Error('invalid_crosschain_setting'); return n; };
const big = (v, d) => { if (v === undefined || v === '') return BigInt(d); if (!/^\d{1,20}$/.test(String(v))) throw Error('invalid_crosschain_setting'); return BigInt(v); };

function xcConfig(env = process.env) {
  return Object.freeze({
    publicOn: env.CROSSCHAIN_ESTATES === '1',
    engineOn: env.CROSSCHAIN_ESTATES_ENGINE === '1',
    envKill: env.CROSSCHAIN_ESTATES_KILL === '1',
    addresses: { solana: env.SOL_HOT_ADDRESS || '', sui: env.SUI_HOT_ADDRESS || '' },
    secretEnv: { solana: 'SOL_HOT_SECRET', sui: 'SUI_HOT_SECRET' },
    quoteTtlMs: int(env.CROSSCHAIN_QUOTE_TTL_MS, 10 * 60000, 60000, 3600000),
    priceBufferBps: int(env.CROSSCHAIN_PRICE_BUFFER_BPS, 150, 0, 1000),   // added to the buyer's quote
    slippageBps: int(env.CROSSCHAIN_SLIPPAGE_BPS, 100, 10, 500),         // provider slippage tolerance
    maxSwapCostBps: int(env.CROSSCHAIN_MAX_SWAP_COST_BPS, 300, 50, 2000), // refuse worse quotes vs reference price
    reserveBps: int(env.CROSSCHAIN_XRP_RESERVE_BPS, 100, 0, 2000),        // same 1% operating reserve as XRPL sales
    payoutFloatBps: int(env.CROSSCHAIN_PAYOUT_FLOAT_BPS, 1000, 0, 5000),  // share of each purchase kept native for payouts
    xrpFloatDrops: big(env.CROSSCHAIN_XRP_FLOAT_DROPS, 50000000),         // max XRP fronted but not yet refilled
    caps: {
      SOL: { hour: big(env.CROSSCHAIN_CAP_SOL_HOUR, 250000000), day: big(env.CROSSCHAIN_CAP_SOL_DAY, 1000000000) },
      SUI: { hour: big(env.CROSSCHAIN_CAP_SUI_HOUR, 25000000000), day: big(env.CROSSCHAIN_CAP_SUI_DAY, 100000000000) },
      XRP: { hour: big(env.CROSSCHAIN_CAP_XRP_HOUR, 25000000), day: big(env.CROSSCHAIN_CAP_XRP_DAY, 100000000) },
    },
    minPayout: { solana: big(env.CROSSCHAIN_MIN_PAYOUT_SOL, 1000000), sui: big(env.CROSSCHAIN_MIN_PAYOUT_SUI, 20000000) },
    minConvert: { solana: big(env.CROSSCHAIN_MIN_CONVERT_SOL, 50000000), sui: big(env.CROSSCHAIN_MIN_CONVERT_SUI, 5000000000) },
    keepNative: { solana: big(env.CROSSCHAIN_KEEP_SOL, 2000000), sui: big(env.CROSSCHAIN_KEEP_SUI, 50000000) }, // rent / gas
    feeCap: { solana: 10000n, sui: 5000000n },                            // per outgoing tx, for reconciliation tolerance
    minReverseDrops: big(env.CROSSCHAIN_MIN_REVERSE_DROPS, 2500000),     // provider minimum is 2 XRP
    minBurnDrops: big(env.CROSSCHAIN_MIN_BURN_DROPS, 1000000),           // batch burns of at least 1 XRP
    // Paid skill games (entry in SOL/SUI, prizes in the same token). Buy-ins are XRP-denominated like XRPL ranked.
    games: String(env.CROSSCHAIN_GAMES || 'zombie,tron,chicken-run,chicken-fight').split(',').map(s => s.trim()).filter(Boolean),
    minBuyinDrops: big(env.CROSSCHAIN_MIN_BUYIN_DROPS, 200000), maxBuyinDrops: big(env.CROSSCHAIN_MAX_BUYIN_DROPS, 5000000),
    entryBurnBps: big(env.CROSSCHAIN_ENTRY_BURN_BPS, 322),                // same 3.22% as XRPL ranked, burned as BURN
    ticketTtlMs: Number(env.CROSSCHAIN_TICKET_HOURS || 24) * 3600000,
  });
}

function schema(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS xc_quotes(id TEXT PRIMARY KEY, chain TEXT NOT NULL, property_id TEXT NOT NULL, tier TEXT NOT NULL,
    price_drops TEXT NOT NULL, amount TEXT NOT NULL, rate_json TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('open','paid','expired')), payment_txid TEXT, kind TEXT NOT NULL DEFAULT 'estate', pay_to TEXT);
  CREATE UNIQUE INDEX IF NOT EXISTS xc_quotes_open_property ON xc_quotes(chain,property_id) WHERE state='open' AND kind='estate';
  CREATE TABLE IF NOT EXISTS xc_sales(chain TEXT NOT NULL, txid TEXT NOT NULL, product_id TEXT NOT NULL, owner TEXT NOT NULL, price_drops TEXT NOT NULL,
    burn_asset TEXT, burn_drops TEXT NOT NULL, native_amount TEXT NOT NULL, float_native TEXT NOT NULL, convert_native TEXT NOT NULL,
    created INTEGER NOT NULL, burn_state TEXT NOT NULL CHECK(burn_state IN ('none','pending','released')), PRIMARY KEY(chain,txid));
  CREATE TABLE IF NOT EXISTS xc_entries(id TEXT PRIMARY KEY, chain TEXT NOT NULL, game TEXT NOT NULL, owner TEXT NOT NULL, buyin_drops TEXT NOT NULL,
    amount TEXT NOT NULL, burn_native TEXT NOT NULL, created INTEGER NOT NULL, match_id TEXT, used_at INTEGER,
    state TEXT NOT NULL CHECK(state IN ('ticket','used','settled','refund_due')));
  CREATE TABLE IF NOT EXISTS xc_matches(id TEXT PRIMARY KEY, chain TEXT NOT NULL, game TEXT NOT NULL, buyin_drops TEXT NOT NULL, pot TEXT NOT NULL,
    fee_reserve TEXT NOT NULL, standings TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('held_for_review','approved')), created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS xc_prizes(id TEXT PRIMARY KEY, match_id TEXT NOT NULL, chain TEXT NOT NULL, owner TEXT NOT NULL, rank INTEGER NOT NULL, amount TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('held','approved','paying','paid')), attempts INTEGER NOT NULL DEFAULT 0, payout_id TEXT, updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS xc_burns(id TEXT PRIMARY KEY, asset TEXT NOT NULL CHECK(asset IN ('BURN','IMG')), drops TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','sent','done','failed')), tx_hash TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS xc_quotes_open_amount ON xc_quotes(chain,amount) WHERE state='open';
  CREATE TABLE IF NOT EXISTS xc_payments(chain TEXT NOT NULL, txid TEXT NOT NULL, quote_id TEXT NOT NULL UNIQUE, payer TEXT NOT NULL,
    amount TEXT NOT NULL, block_ms INTEGER NOT NULL, verified_ms INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('credited','refund_due','refunded')), reason TEXT, PRIMARY KEY(chain,txid));
  CREATE TABLE IF NOT EXISTS xc_ownership(chain TEXT NOT NULL, property_id TEXT NOT NULL, owner TEXT NOT NULL, units INTEGER NOT NULL,
    price_drops TEXT NOT NULL, payment_txid TEXT NOT NULL UNIQUE, purchased_ms INTEGER NOT NULL, PRIMARY KEY(chain,property_id));
  CREATE TABLE IF NOT EXISTS xc_capital(id TEXT PRIMARY KEY, chain TEXT NOT NULL, payment_txid TEXT NOT NULL UNIQUE, native_amount TEXT NOT NULL,
    xrp_drops TEXT NOT NULL, float_native TEXT NOT NULL, convert_native TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','fronted')), created INTEGER NOT NULL, fronted_ms INTEGER);
  CREATE TABLE IF NOT EXISTS xc_conversions(id TEXT PRIMARY KEY, direction TEXT NOT NULL CHECK(direction IN ('to_xrp','from_xrp')), chain TEXT NOT NULL,
    provider TEXT NOT NULL, amount_in TEXT NOT NULL, deposit_address TEXT NOT NULL, deposit_memo TEXT, min_out TEXT NOT NULL, deadline_ms INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('quoted','sent','success','refunded','failed','expired')), send_txid TEXT, send_raw TEXT, send_sig TEXT, last_valid INTEGER,
    dest_txids TEXT, out_amount TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS xc_conversions_active ON xc_conversions(chain,direction) WHERE state IN ('quoted','sent');
  CREATE TABLE IF NOT EXISTS xc_outflows(id TEXT PRIMARY KEY, asset TEXT NOT NULL, amount TEXT NOT NULL, at_ms INTEGER NOT NULL, kind TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS xc_carves(receipt_hash TEXT PRIMARY KEY, drops INTEGER NOT NULL, xc_lp TEXT NOT NULL, total_lp TEXT NOT NULL, at_ms INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS xc_accruals(receipt_hash TEXT NOT NULL, chain TEXT NOT NULL, owner TEXT NOT NULL, drops INTEGER NOT NULL, at_ms INTEGER NOT NULL,
    PRIMARY KEY(receipt_hash,chain,owner));
  CREATE TABLE IF NOT EXISTS xc_payouts(id TEXT PRIMARY KEY, chain TEXT NOT NULL, owner TEXT NOT NULL, drops INTEGER NOT NULL, amount TEXT NOT NULL,
    rate TEXT NOT NULL, txid TEXT, raw TEXT, sig TEXT, last_valid INTEGER,
    state TEXT NOT NULL CHECK(state IN ('reserved','submitted','paid','failed','expired')), created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS xc_payouts_active ON xc_payouts(chain,owner) WHERE state IN ('reserved','submitted');
  CREATE TABLE IF NOT EXISTS xc_control(id INTEGER PRIMARY KEY CHECK(id=1), killed INTEGER NOT NULL, reason TEXT, at_ms INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS xc_events(id INTEGER PRIMARY KEY, at_ms INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT);`);
  // Legacy quotes were never bound to a destination. Do not backfill them
  // from the current address: an old deposit may have been sent elsewhere.
  if (!db.prepare('PRAGMA table_info(xc_quotes)').all().some(c => c.name === 'pay_to')) {
    db.exec('ALTER TABLE xc_quotes ADD COLUMN pay_to TEXT');
  }
}

// Every non-estate thing a Sol/Sui player can buy, priced from the item's existing XRP price at quote time.
// Burn rules mirror the XRPL flows: shop cosmetics 32.2% as BURN (C.BURN_SHARE), wardrobe characters/emotes none,
// jetpack 3.22% as IMG (JETPACK_IMG_BURN_BPS), Ember Bar and Roost feed none. Ranked/arena entries and estate
// upgrades are not offered cross-chain yet (they settle prizes/payouts to XRPL accounts).
function products(env = process.env) {
  const out = [];
  try {
    const C = require('./config'), { items } = require('./shop');
    for (const [id, it] of Object.entries(items)) {
      const burn = ['character', 'emote'].includes(it.kind) ? null : { asset: 'BURN', bps: Math.round(Number(C.BURN_SHARE) * 10000) };
      out.push({ id: 'shop:' + id, group: it.kind, name: it.name || id, drops: String(it.drops), burn });
    }
  } catch {}
  try {
    const J = require('./jetpack'), cfg = J.config(env), bps = Math.min(Number(env.JETPACK_IMG_BURN_BPS || 322), 10000);
    for (const [k, d] of Object.entries(cfg.prices || {})) out.push({ id: 'jetpack:' + k, group: 'jetpack', name: 'Jetpack (' + k + ')', drops: String(d), burn: { asset: 'IMG', bps } });
  } catch {}
  try { const E = require('./ember-bar'); for (const [k, d] of Object.entries(E.DRINKS)) out.push({ id: 'ember:' + k, group: 'ember-bar', name: d.name || k, drops: String(E.PRICE_DROPS), burn: null }); } catch {}
  try { const R = require('./roost-feed'); for (const [k, d] of Object.entries(R.PENS)) out.push({ id: 'roost:' + k, group: 'roost-feed', name: d.name || k, drops: String(R.PRICE_DROPS), burn: null }); } catch {}
  return out.filter(p => /^[1-9]\d*$/.test(p.drops));
}
const TIERS = Object.fromEntries(CATALOG.tiers.map(t => [t.id, t]));
function island(chain) { return ISLANDS.islands[chain] || null; }
function propertyOf(chain, id) { const p = island(chain)?.properties.find(x => x.id === id); return p ? { ...p, units: TIERS[p.tier].shareUnits, priceDrops: String(BigInt(Math.round(TIERS[p.tier].price * 1e6))) } : null; }
const syntheticId = (chain, txid) => crypto.createHash('sha256').update('xc:' + chain + ':' + txid).digest('hex').toUpperCase();
// Largest remainder over integer weights; sum of the result always equals amount.
function allocate(amount, rows) {
  const total = rows.reduce((s, r) => s + BigInt(r.units), 0n); if (!total || amount <= 0) return [];
  const a = BigInt(amount); let used = 0n;
  const out = rows.map(r => { const n = a * BigInt(r.units); used += n / total; return { ...r, drops: n / total, rem: n % total }; });
  out.sort((x, y) => (y.rem > x.rem ? 1 : y.rem < x.rem ? -1 : x.key.localeCompare(y.key)));
  for (let i = 0; used < a; i++, used++) out[i % out.length].drops += 1n;
  return out.map(r => ({ key: r.key, chain: r.chain, owner: r.owner, drops: Number(r.drops) })).filter(r => r.drops > 0);
}

function createXcEstates({ db, env = process.env, chains = {}, swap = null, xrpl = null, paused = () => false, now = () => Date.now(), log = () => {}, trackedImgPlxLp = null } = {}) {
  const cfg = xcConfig(env);
  schema(db);
  const run = (sql, ...a) => db.prepare(sql).run(...a), get = (sql, ...a) => db.prepare(sql).get(...a), all = (sql, ...a) => db.prepare(sql).all(...a);
  const event = (kind, data) => { run('INSERT INTO xc_events(at_ms,kind,data) VALUES(?,?,?)', now(), kind, JSON.stringify(data || {})); log(kind, data); };
  function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  const killed = () => cfg.envKill || !!get('SELECT killed FROM xc_control WHERE id=1')?.killed;
  function kill(reason) { run('INSERT INTO xc_control VALUES(1,1,?,?) ON CONFLICT(id) DO UPDATE SET killed=1,reason=excluded.reason,at_ms=excluded.at_ms', reason, now()); event('kill', { reason }); }
  function unkill() { run('INSERT INTO xc_control VALUES(1,0,NULL,?) ON CONFLICT(id) DO UPDATE SET killed=0,reason=NULL,at_ms=excluded.at_ms', now()); event('unkill', {}); }
  const blocked = () => killed() || paused();
  const secret = chain => env[cfg.secretEnv[chain]] || '';
  function chainReady(chain) {
    const c = chains[chain], a = cfg.addresses[chain];
    if (!c || !island(chain) || !c.isAddress(a)) return false;
    try { return !!secret(chain) && c.keyAddress(secret(chain)) === a; } catch { return false; }
  }

  // ---- caps (reserved before any send; counted even if the send later fails) ----
  function capRoom(asset) {
    const t = now(), c = cfg.caps[asset];
    const sum = since => all('SELECT amount FROM xc_outflows WHERE asset=? AND at_ms>?', asset, since).reduce((s, r) => s + BigInt(r.amount), 0n);
    const h = c.hour - sum(t - HOUR), d = c.day - sum(t - DAY);
    return h < d ? (h > 0n ? h : 0n) : (d > 0n ? d : 0n);
  }
  function reserveOutflow(id, asset, amount, kind) {
    if (BigInt(amount) > capRoom(asset)) return false;
    run('INSERT INTO xc_outflows VALUES(?,?,?,?,?)', id, asset, String(amount), now(), kind); return true;
  }

  // ---- purchases ----
  function expireQuotes() { run("UPDATE xc_quotes SET state='expired' WHERE state='open' AND expires<=?", now()); }
  async function quote({ chain, propertyId }) {
    if (!cfg.publicOn) return { ok: false, error: 'crosschain_estates_off' };
    if (blocked()) return { ok: false, error: 'crosschain_estates_paused' };
    if (!TICKER[chain] || !chainReady(chain)) return { ok: false, error: 'chain_unavailable' };
    const p = propertyOf(chain, String(propertyId || '')); if (!p) return { ok: false, error: 'unknown_property' };
    expireQuotes();
    if (get('SELECT 1 FROM xc_ownership WHERE chain=? AND property_id=?', chain, p.id)) return { ok: false, error: 'already_owned' };
    if (get("SELECT 1 FROM xc_quotes WHERE chain=? AND property_id=? AND state='open'", chain, p.id)) return { ok: false, error: 'quote_pending' };
    return insertQuote(chain, 'estate', p.id, p.tier, p.priceDrops, { propertyId: p.id, units: p.units, estimate: estimateHourly(p.priceDrops) });
  }
  // Native amount for an XRP price at the live reference rate, plus the buffer, rounded up to 1e-5.
  function nativeFor(chain, drops, px, buffer = true) {
    const native = new N(drops).div(1e6).times(px.xrp).div(px[TICKER[chain]]).times(1e9).times(10000 + (buffer ? cfg.priceBufferBps : 0)).div(10000);
    return BigInt(native.div(1e4).integerValue(N.ROUND_CEIL).times(1e4).toFixed(0));
  }
  async function insertQuote(chain, kind, refId, tier, priceDrops, extra) {
    const px = await swap.prices(); if (!px?.xrp || !px[TICKER[chain]]) return { ok: false, error: 'no_price' };
    if (blocked()) return { ok: false, error: 'crosschain_estates_paused' };
    expireQuotes();
    const base = nativeFor(chain, priceDrops, px), payTo = cfg.addresses[chain];
    for (let i = 0; i < 20; i++) {
      const amount = (base + BigInt(1 + crypto.randomInt(9999))).toString(), id = 'XQ' + crypto.randomBytes(12).toString('hex');
      try {
        const created = now(), expiresAt = created + cfg.quoteTtlMs;
        run(`INSERT INTO xc_quotes(id,chain,property_id,tier,price_drops,amount,rate_json,created,expires,state,kind,pay_to)
          VALUES(?,?,?,?,?,?,?,?,?,'open',?,?)`, id, chain, refId, tier, priceDrops, amount,
          JSON.stringify({ xrpUsd: px.xrp, nativeUsd: px[TICKER[chain]], bufferBps: cfg.priceBufferBps }), created, expiresAt, kind, payTo);
        return { ok: true, quoteId: id, chain, kind, payTo, amount, asset: ASSET[chain], decimals: 9, priceXrp: Number(priceDrops) / 1e6,
          expiresAt, memo: id, ...extra };
      } catch (e) { if (!/UNIQUE/.test(e.message)) throw e; }
    }
    return { ok: false, error: 'quote_busy' };
  }
  async function quoteProduct({ chain, productId }) {
    if (!cfg.publicOn) return { ok: false, error: 'crosschain_estates_off' };
    if (blocked()) return { ok: false, error: 'crosschain_estates_paused' };
    if (!TICKER[chain] || !chainReady(chain)) return { ok: false, error: 'chain_unavailable' };
    const p = products(env).find(x => x.id === String(productId || '')); if (!p) return { ok: false, error: 'unknown_product' };
    expireQuotes();
    return insertQuote(chain, 'product', p.id, p.group, p.drops, { productId: p.id, name: p.name });
  }
  // Paid skill game entry: XRP buy-in, quoted live in SOL/SUI. Pots stay per chain, game and buy-in so prizes are
  // paid from entries collected in the same token (the project never pays out more than it took in).
  async function quoteEntry({ chain, game, buyinXrp }) {
    if (!cfg.publicOn) return { ok: false, error: 'crosschain_estates_off' };
    if (blocked()) return { ok: false, error: 'crosschain_estates_paused' };
    if (!TICKER[chain] || !chainReady(chain)) return { ok: false, error: 'chain_unavailable' };
    if (!cfg.games.includes(String(game))) return { ok: false, error: 'unknown_game' };
    const drops = BigInt(Math.round(Number(buyinXrp) * 1e6) || 0);
    if (drops < cfg.minBuyinDrops || drops > cfg.maxBuyinDrops) return { ok: false, error: 'buyin_out_of_range' };
    expireQuotes();
    return insertQuote(chain, 'entry', String(game), 'entry', drops.toString(), { game: String(game), skillBased: true });
  }
  // Estimated income for a purchase of priceDrops, from the last 7 days of Pollux receipts per XRP of v4
  // principal, after the 3.22% burn. An estimate shown to buyers, never a promise.
  function estimateHourly(priceDrops) {
    try {
      if (!get("SELECT 1 FROM sqlite_master WHERE name='estate_pollux_xrp_receipts'") || !get("SELECT 1 FROM sqlite_master WHERE name='estate_v4_splits'")) return null;
      const rec = get('SELECT COALESCE(SUM(drops),0) d FROM estate_pollux_xrp_receipts WHERE received_at_ms>?', now() - 7 * DAY).d;
      const principal = all('SELECT * FROM estate_v4_splits').reduce((s, r) => s + Number(Object.values(r)[1] || 0), 0);
      if (!(rec > 0) || !(principal > 0)) return null;
      const perHour = rec / 168 * (1 - 0.0322) * (Number(priceDrops) * (1 - cfg.reserveBps / 10000)) / principal;
      return { hourlyDrops: Math.floor(perHour), basis: 'last 7 days of Pollux receipts per XRP of v4 principal, after the 3.22% burn' };
    } catch { return null; }
  }
  async function priceList(chain) {
    if (!TICKER[chain] || !island(chain)) return { ok: false, error: 'unknown_chain' };
    const px = await swap.prices(); if (!px?.xrp || !px[TICKER[chain]]) return { ok: false, error: 'no_price' };
    const isl = islands(chain), conv = d => ({ amount: nativeFor(chain, d, px).toString(), xrp: Number(d) / 1e6 });
    return { ok: true, chain, asset: ASSET[chain], decimals: 9, indicativeUntil: now() + 60000, quoteTtlMs: cfg.quoteTtlMs, bufferBps: cfg.priceBufferBps,
      estates: isl.properties.map(p => { const pd = propertyOf(chain, p.id).priceDrops, e = estimateHourly(pd);
        const h = e && e.hourlyDrops > 0 ? nativeFor(chain, e.hourlyDrops, px, false) : null;
        return { ...p, price: conv(pd), estimate: h ? { hourly: h.toString(), daily: (h * 24n).toString(), basis: e.basis } : null }; }),
      products: products(env).map(p => ({ id: p.id, group: p.group, name: p.name, price: conv(p.drops), burn: p.burn })),
      games: cfg.games.map(g => ({ id: g, burn: { asset: 'BURN', bps: Number(cfg.entryBurnBps) },
        buyins: [200000n, 1000000n, 5000000n].filter(d => d >= cfg.minBuyinDrops && d <= cfg.maxBuyinDrops).map(d => conv(d)) })) };
  }
  // Credit only after the source chain finalized the payment. Idempotent per (chain, txid) and per quote.
  async function confirm({ quoteId, txid }) {
    if (!cfg.publicOn) return { ok: false, error: 'crosschain_estates_off' };
    const quoteKey = String(quoteId || ''), paymentKey = typeof txid === 'string' ? txid : '';
    const q = get('SELECT * FROM xc_quotes WHERE id=?', quoteKey); if (!q) return { ok: false, error: 'unknown_quote' };
    if (!paymentKey) return { ok: false, error: 'invalid_payment' };
    const priorPayment = () => get('SELECT * FROM xc_payments WHERE chain=? AND txid=?', q.chain, paymentKey);
    const replayResult = prior => prior.quote_id === q.id
      ? { ok: prior.state === 'credited', state: prior.state, reason: prior.reason, replay: true }
      : { ok: false, error: 'replay' };
    const prior = priorPayment(); if (prior) return replayResult(prior);
    if (q.state === 'paid') return { ok: false, error: 'quote_already_paid' };
    const c = chains[q.chain], treasury = q.pay_to;
    if (!c || !['solana', 'sui'].includes(q.chain)) return { ok: false, error: 'chain_unavailable' };
    if (!treasury || !c.isAddress(treasury)) return { ok: false, error: 'quote_recipient_unavailable' };
    const v = q.chain === 'solana' ? await c.verifyPayment({ signature: paymentKey, treasury, lamports: q.amount }) : await c.verifyPayment({ digest: paymentKey, treasury, mist: q.amount });
    if (!v.ok) return { ok: false, error: v.reason };
    if (v.txid !== paymentKey || v.recipient !== treasury || v.amount !== q.amount ||
        !c.isAddress(v.payer) || v.payer === treasury || !Number.isSafeInteger(v.blockTimeMs) || v.blockTimeMs <= 0)
      return { ok: false, error: 'invalid_payment_proof' };
    // Solana block times are only reported to the second. Accept that quote's
    // issuance second; Sui checkpoints carry the full millisecond timestamp.
    const created = q.chain === 'solana' ? Math.floor(q.created / 1000) * 1000 : q.created;
    if (v.blockTimeMs < created) return { ok: false, error: 'payment_before_quote' };
    // A rotated destination needs manual reconciliation against that wallet,
    // not a credit/refund record in the current receiving wallet's ledger.
    if (treasury !== cfg.addresses[q.chain]) return { ok: false, error: 'quote_recipient_changed' };
    return tx(() => {
      const seen = priorPayment(); if (seen) return replayResult(seen);
      const fresh = get('SELECT state FROM xc_quotes WHERE id=?', quoteKey);
      if (!fresh || fresh.state === 'paid' || get('SELECT 1 FROM xc_payments WHERE quote_id=?', q.id)) return { ok: false, error: 'quote_already_paid' };
      let state = 'credited', reason = null;
      if (v.blockTimeMs >= q.expires) { state = 'refund_due'; reason = 'paid_after_expiry'; }
      else if (fresh.state !== 'open' || now() >= q.expires) { state = 'refund_due'; reason = 'quote_expired'; }
      else if (q.kind === 'estate' && get('SELECT 1 FROM xc_ownership WHERE chain=? AND property_id=?', q.chain, q.property_id)) { state = 'refund_due'; reason = 'already_owned'; }
      if (q.kind === 'entry') {
        run('INSERT INTO xc_payments VALUES(?,?,?,?,?,?,?,?,?)', q.chain, v.txid, q.id, v.payer, v.amount, v.blockTimeMs, now(), state, reason);
        run("UPDATE xc_quotes SET state='paid',payment_txid=? WHERE id=?", v.txid, q.id);
        if (state !== 'credited') return { ok: false, state, reason };
        const amt = BigInt(v.amount), burnNative = amt * cfg.entryBurnBps / 10000n;
        const burnDrops = BigInt(q.price_drops) * cfg.entryBurnBps / 10000n;
        // entry burn share converts to XRP and is burned as BURN; the rest stays native as this match's pot
        run('INSERT INTO xc_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', q.chain, v.txid, 'entry:' + q.property_id, v.payer, q.price_drops, burnDrops > 0n ? 'BURN' : null, burnDrops.toString(),
          v.amount, (amt - burnNative).toString(), burnNative.toString(), now(), burnDrops > 0n ? 'pending' : 'none');
        const ticket = 'XT' + crypto.createHash('sha256').update(q.chain + ':' + v.txid).digest('hex').slice(0, 24);
        run("INSERT INTO xc_entries VALUES(?,?,?,?,?,?,?,?,NULL,NULL,'ticket')", ticket, q.chain, q.property_id, v.payer, q.price_drops, v.amount, burnNative.toString(), now());
        event('entry_payment', { chain: q.chain, txid: v.txid, game: q.property_id, ticket });
        return { ok: true, state, ticket, game: q.property_id, owner: v.payer };
      }
      if (q.kind === 'product') {
        run('INSERT INTO xc_payments VALUES(?,?,?,?,?,?,?,?,?)', q.chain, v.txid, q.id, v.payer, v.amount, v.blockTimeMs, now(), state, reason);
        run("UPDATE xc_quotes SET state='paid',payment_txid=? WHERE id=?", v.txid, q.id);
        if (state === 'credited') {
          const p = products(env).find(x => x.id === q.property_id), amt = BigInt(v.amount), keep = amt * BigInt(cfg.payoutFloatBps) / 10000n;
          const burn = p?.burn ? (BigInt(q.price_drops) * BigInt(p.burn.bps) / 10000n) : 0n;
          run('INSERT INTO xc_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', q.chain, v.txid, q.property_id, v.payer, q.price_drops, p?.burn?.asset || null, burn.toString(),
            v.amount, keep.toString(), (amt - keep).toString(), now(), burn > 0n ? 'pending' : 'none');
        }
        event('product_payment', { chain: q.chain, txid: v.txid, productId: q.property_id, state, reason });
        return { ok: state === 'credited', state, reason, productId: q.property_id, owner: v.payer };
      }
      run('INSERT INTO xc_payments VALUES(?,?,?,?,?,?,?,?,?)', q.chain, v.txid, q.id, v.payer, v.amount, v.blockTimeMs, now(), state, reason);
      run("UPDATE xc_quotes SET state='paid',payment_txid=? WHERE id=?", v.txid, q.id);
      if (state === 'credited') {
        const p = propertyOf(q.chain, q.property_id), amt = BigInt(v.amount);
        const principal = BigInt(q.price_drops) - (BigInt(q.price_drops) * BigInt(cfg.reserveBps) + 9999n) / 10000n;
        const keep = amt * BigInt(cfg.payoutFloatBps) / 10000n;
        run('INSERT INTO xc_ownership VALUES(?,?,?,?,?,?,?)', q.chain, q.property_id, v.payer, p.units, q.price_drops, v.txid, v.blockTimeMs);
        run("INSERT INTO xc_capital VALUES(?,?,?,?,?,?,?,'queued',?,NULL)", syntheticId(q.chain, v.txid), q.chain, v.txid, v.amount, principal.toString(), keep.toString(), (amt - keep).toString(), now());
      }
      event('payment', { chain: q.chain, txid: v.txid, quoteId: q.id, state, reason });
      return { ok: state === 'credited', state, reason, propertyId: q.property_id, owner: v.payer };
    });
  }

  // ---- XRPL leg: front-funding into the v4 pipeline ----
  const sumBig = rows => rows.reduce((s, r) => s + BigInt(r.v || '0'), 0n);
  function floatOutstanding() {
    const fronted = sumBig(all("SELECT xrp_drops v FROM xc_capital WHERE state='fronted'"));
    const refilled = sumBig(all("SELECT out_amount v FROM xc_conversions WHERE direction='to_xrp' AND state='success'"));
    return fronted > refilled ? fronted - refilled : 0n;
  }
  function frontFund() {
    let n = 0;
    for (const r of all("SELECT * FROM xc_capital WHERE state='queued' ORDER BY created")) {
      if (floatOutstanding() + BigInt(r.xrp_drops) > cfg.xrpFloatDrops) break;
      if (!reserveOutflow('front:' + r.id, 'XRP', r.xrp_drops, 'front')) break;
      run("UPDATE xc_capital SET state='fronted',fronted_ms=? WHERE id=? AND state='queued'", now(), r.id); n++;
      event('front', { id: r.id, drops: r.xrp_drops });
    }
    return n;
  }
  // Read by estate-monthly-executor.syncPurchases: fronted capital becomes a v4 split keyed by a synthetic id.
  const v4Capital = () => all("SELECT id AS purchase_tx, xrp_drops AS img_rlusd_drops FROM xc_capital WHERE state='fronted' ORDER BY fronted_ms");

  // ---- income: carve the cross-chain share of each Pollux receipt (after the burn) ----
  function lpShare() {
    const ids = all('SELECT id FROM xc_capital').map(r => r.id); if (!ids.length) return null;
    const has = get("SELECT 1 FROM sqlite_master WHERE name='estate_v4_deposits'"); if (!has) return null;
    let xc = new N(0); for (const r of all(`SELECT lp_out FROM estate_v4_deposits WHERE pair='img-plx' AND purchase_tx IN (${ids.map(() => '?').join(',')})`, ...ids)) xc = xc.plus(r.lp_out || '0');
    const total = trackedImgPlxLp ? new N(trackedImgPlxLp(db)) : null;
    if (!xc.gt(0) || !total || !total.gt(0) || xc.gt(total)) return null;
    return { xc, total };
  }
  // Called inside the Pollux scan transaction with the post-burn net drops. Returns drops carved (0..net).
  function carve(hash, receivedMs, netDrops) {
    if (!Number.isSafeInteger(netDrops) || netDrops <= 0) return 0;
    const done = get('SELECT drops FROM xc_carves WHERE receipt_hash=?', hash); if (done) return done.drops;
    const s = lpShare(); if (!s) return 0;
    const holders = all('SELECT chain,owner,SUM(units) units FROM xc_ownership WHERE purchased_ms<=? GROUP BY chain,owner', receivedMs).map(r => ({ ...r, key: r.chain + ':' + r.owner }));
    if (!holders.length) return 0;
    const drops = Number(new N(netDrops).times(s.xc).div(s.total).integerValue(N.ROUND_FLOOR).toFixed(0));
    if (!(drops > 0) || drops > netDrops) return 0;
    run('INSERT INTO xc_carves VALUES(?,?,?,?,?)', hash, drops, s.xc.toFixed(), s.total.toFixed(), now());
    for (const a of allocate(drops, holders)) run('INSERT INTO xc_accruals VALUES(?,?,?,?,?)', hash, a.chain, a.owner, a.drops, receivedMs);
    return drops;
  }

  // ---- payouts: hourly accrual, native token, threshold + batch, idempotent ----
  function owed(chain, owner) {
    const a = get('SELECT COALESCE(SUM(drops),0) d FROM xc_accruals WHERE chain=? AND owner=?', chain, owner).d;
    const p = get("SELECT COALESCE(SUM(drops),0) d FROM xc_payouts WHERE chain=? AND owner=? AND state IN ('reserved','submitted','paid')", chain, owner).d;
    return a - p;
  }
  async function settleSend(table, row, c) {
    const o = await c.outcome({ txid: row.txid ?? row.send_txid, lastValid: row.last_valid });
    if (o === 'pending') { try { await c.submit(row.raw ?? row.send_raw, row.sig ?? row.send_sig); } catch {} }
    return o;
  }
  async function runPayouts(px) {
    const results = [];
    for (const chain of Object.keys(TICKER)) {
      const c = chains[chain]; if (!c || !chainReady(chain)) continue;
      // finish in-flight first (never build a second payout while one is open)
      for (const r of all("SELECT * FROM xc_payouts WHERE chain=? AND state IN ('reserved','submitted')", chain)) {
        if (r.state === 'reserved') { run("UPDATE xc_payouts SET state='failed',updated=? WHERE id=?", now(), r.id); continue; } // never signed
        const o = await settleSend('payouts', r, c);
        if (o === 'finalized') run("UPDATE xc_payouts SET state='paid',updated=? WHERE id=?", now(), r.id);
        else if (o === 'failed' || o === 'expired') run('UPDATE xc_payouts SET state=?,updated=? WHERE id=?', o, now(), r.id);
        results.push({ id: r.id, outcome: o });
      }
      if (!px?.xrp || !px[TICKER[chain]]) continue;
      let bal = await c.balance(cfg.addresses[chain]);
      const owners = all('SELECT DISTINCT owner FROM xc_accruals WHERE chain=? ORDER BY owner', chain);
      const bucket = Math.floor(now() / HOUR) * HOUR;
      for (const { owner } of owners) {
        if (blocked()) break;
        const d = owed(chain, owner); if (d <= 0) continue;
        const amount = BigInt(new N(d).div(1e6).times(px.xrp).div(px[TICKER[chain]]).times(1e9).integerValue(N.ROUND_FLOOR).toFixed(0));
        if (amount < cfg.minPayout[chain]) continue;                      // below threshold: keep accruing
        if (bal - cfg.keepNative[chain] - cfg.feeCap[chain] < amount) { results.push({ owner, skipped: 'native_float_low' }); continue; }
        const id = `payout:${chain}:${owner}:${bucket}`;
        if (get('SELECT 1 FROM xc_payouts WHERE id=?', id)) continue;   // idempotency: one payout per owner per hour bucket
        if (!reserveOutflow(id, ASSET[chain], amount, 'payout')) { results.push({ owner, skipped: 'cap' }); continue; }
        run("INSERT INTO xc_payouts(id,chain,owner,drops,amount,rate,state,created,updated) VALUES(?,?,?,?,?,?,'reserved',?,?)", id, chain, owner, d, amount.toString(), JSON.stringify({ xrp: px.xrp, native: px[TICKER[chain]] }), now(), now());
        let t;
        try { t = chain === 'solana' ? await c.buildTransfer({ secret: secret(chain), to: owner, lamports: amount }) : await c.buildTransfer({ secret: secret(chain), to: owner, mist: amount }); }
        catch (e) { run("UPDATE xc_payouts SET state='failed',updated=? WHERE id=?", now(), id); event('payout_build_failed', { id, error: e.message }); continue; }
        if (blocked()) { run("UPDATE xc_payouts SET state='failed',updated=? WHERE id=?", now(), id); break; }
        run("UPDATE xc_payouts SET state='submitted',txid=?,raw=?,sig=?,last_valid=?,updated=? WHERE id=? AND state='reserved'", t.txid, t.raw, t.sig || null, t.lastValid || null, now(), id);
        try { await c.submit(t.raw, t.sig); } catch (e) { event('payout_submit_retry', { id, error: e.message }); }
        bal -= amount + cfg.feeCap[chain];
        event('payout', { id, txid: t.txid, amount: amount.toString(), drops: d });
        results.push({ id, txid: t.txid });
      }
      // prizes: native token, same caps + idempotency; a definitively failed send is retried under a new attempt id
      for (const pz of all("SELECT * FROM xc_prizes WHERE chain=? AND state IN ('approved','paying') ORDER BY updated", chain)) {
        if (blocked()) break;
        if (pz.state === 'paying') {
          const po = get('SELECT state FROM xc_payouts WHERE id=?', pz.payout_id)?.state;
          if (po === 'paid') { run("UPDATE xc_prizes SET state='paid',updated=? WHERE id=?", now(), pz.id); continue; }
          if (!['failed', 'expired'].includes(po)) continue;                // still in flight
          run("UPDATE xc_prizes SET state='approved',payout_id=NULL,updated=? WHERE id=?", now(), pz.id);
          if (pz.attempts >= 3) { event('prize_needs_review', { id: pz.id }); continue; }
        }
        const amount = BigInt(pz.amount);
        if (amount <= 0n) { run("UPDATE xc_prizes SET state='paid',updated=? WHERE id=?", now(), pz.id); continue; }
        if (bal - cfg.keepNative[chain] - cfg.feeCap[chain] < amount) { results.push({ prize: pz.id, skipped: 'native_float_low' }); continue; }
        if (get("SELECT 1 FROM xc_payouts WHERE chain=? AND owner=? AND state IN ('reserved','submitted')", chain, pz.owner)) continue;
        const id = `prize:${pz.id}:${pz.attempts + 1}`;
        if (get('SELECT 1 FROM xc_payouts WHERE id=?', id)) continue;
        if (!reserveOutflow(id, ASSET[chain], amount, 'prize')) { results.push({ prize: pz.id, skipped: 'cap' }); continue; }
        run("INSERT INTO xc_payouts(id,chain,owner,drops,amount,rate,state,created,updated) VALUES(?,?,?,0,?,'{}','reserved',?,?)", id, chain, pz.owner, amount.toString(), now(), now());
        run("UPDATE xc_prizes SET state='paying',payout_id=?,attempts=attempts+1,updated=? WHERE id=?", id, now(), pz.id);
        let t;
        try { t = chain === 'solana' ? await c.buildTransfer({ secret: secret(chain), to: pz.owner, lamports: amount }) : await c.buildTransfer({ secret: secret(chain), to: pz.owner, mist: amount }); }
        catch (e) { run("UPDATE xc_payouts SET state='failed',updated=? WHERE id=?", now(), id); event('prize_build_failed', { id, error: e.message }); continue; }
        run("UPDATE xc_payouts SET state='submitted',txid=?,raw=?,sig=?,last_valid=?,updated=? WHERE id=? AND state='reserved'", t.txid, t.raw, t.sig || null, t.lastValid || null, now(), id);
        try { await c.submit(t.raw, t.sig); } catch (e) { event('payout_submit_retry', { id, error: e.message }); }
        bal -= amount + cfg.feeCap[chain];
        event('prize', { id, txid: t.txid, amount: amount.toString() }); results.push({ prize: pz.id, txid: t.txid });
      }
    }
    return results;
  }

  // ---- paid skill games: the game server consumes tickets and reports standings; we pay the pot in the entry token ----
  function ticketOk(ticket, owner) {
    const e = get('SELECT * FROM xc_entries WHERE id=?', String(ticket || ''));
    return !!e && e.owner === owner && e.state === 'ticket' && now() - e.created < cfg.ticketTtlMs ? e : null;
  }
  function useEntry(ticket, owner, matchId) {               // consumed only when the match actually starts
    const e = ticketOk(ticket, owner); if (!e || !matchId) return false;
    return run("UPDATE xc_entries SET state='used',match_id=?,used_at=? WHERE id=? AND state='ticket'", String(matchId), now(), e.id).changes === 1;
  }
  // standings: [{ticket, flags:[]}] best first (ties already broken by the game). split defaults to XRPL ranked's 50/30/20;
  // pass split:'equal' with the winners only for team wins. Flagged matches wait for admin approval, like XRPL ranked.
  function settleMatch({ matchId, standings, split = [0.5, 0.3, 0.2] }) {
    matchId = String(matchId || ''); if (!matchId || !Array.isArray(standings) || !standings.length) return { ok: false, error: 'bad_match' };
    return tx(() => {
      if (get('SELECT 1 FROM xc_matches WHERE id=?', matchId)) return { ok: false, error: 'already_settled' };
      const entries = all("SELECT * FROM xc_entries WHERE match_id=? AND state='used' ORDER BY id", matchId);
      if (!entries.length) return { ok: false, error: 'no_entries' };
      const byTicket = new Map(entries.map(e => [e.id, e]));
      if (standings.length > entries.length || standings.some(s => !byTicket.has(s.ticket)) || new Set(standings.map(s => s.ticket)).size !== standings.length) return { ok: false, error: 'standings_mismatch' };
      const e0 = entries[0]; if (entries.some(e => e.chain !== e0.chain || e.game !== e0.game || e.buyin_drops !== e0.buyin_drops)) return { ok: false, error: 'mixed_pot' };
      const pot = entries.reduce((s, e) => s + BigInt(e.amount) - BigInt(e.burn_native), 0n);
      const shares = split === 'equal' ? standings.map(() => 1) : split.slice(0, standings.length);
      const payN = shares.length, fees = cfg.feeCap[e0.chain] * BigInt(payN), prize = pot > fees ? pot - fees : 0n;
      const norm = shares.reduce((a, b) => a + b, 0) || 1;
      const amounts = shares.map(x => prize * BigInt(Math.round(x * 1e6)) / BigInt(Math.round(norm * 1e6)));
      const reserve = pot - amounts.reduce((a, b) => a + b, 0n);
      const held = standings.some(s => (s.flags || []).length);
      run('INSERT INTO xc_matches VALUES(?,?,?,?,?,?,?,?,?)', matchId, e0.chain, e0.game, e0.buyin_drops, pot.toString(), reserve.toString(),
        JSON.stringify(standings.map((s, i) => ({ rank: i + 1, owner: byTicket.get(s.ticket).owner, flags: s.flags || [], prize: (amounts[i] || 0n).toString() }))), held ? 'held_for_review' : 'approved', now());
      standings.forEach((s, i) => { if (i < payN && amounts[i] > 0n) run('INSERT INTO xc_prizes(id,match_id,chain,owner,rank,amount,state,updated) VALUES(?,?,?,?,?,?,?,?)',
        matchId + ':' + (i + 1), matchId, e0.chain, byTicket.get(s.ticket).owner, i + 1, amounts[i].toString(), held ? 'held' : 'approved', now()); });
      run("UPDATE xc_entries SET state='settled' WHERE match_id=?", matchId);
      event('match_settled', { matchId, chain: e0.chain, pot: pot.toString(), held });
      return { ok: true, chain: e0.chain, pot: pot.toString(), prizes: amounts.map(String), feeReserve: reserve.toString(), status: held ? 'held_for_review' : 'approved' };
    });
  }
  function approveMatch(matchId) {
    const m = get('SELECT * FROM xc_matches WHERE id=?', String(matchId || '')); if (!m) return { ok: false, error: 'unknown_match' };
    tx(() => { run("UPDATE xc_matches SET state='approved' WHERE id=?", m.id); run("UPDATE xc_prizes SET state='approved',updated=? WHERE match_id=? AND state='held'", now(), m.id); });
    event('match_approved', { matchId: m.id }); return { ok: true };
  }
  // tickets never used within the TTL are queued for a manual refund review (same as XRPL ranked refunds)
  function expireTickets() { run("UPDATE xc_entries SET state='refund_due' WHERE state='ticket' AND created<?", now() - cfg.ticketTtlMs); }

  // ---- conversions (native -> XRP refills the float; XRP -> native refills the payout float) ----
  function pendingNative(chain) {
    const want = sumBig(all('SELECT convert_native v FROM xc_capital WHERE chain=?', chain)) + sumBig(all('SELECT convert_native v FROM xc_sales WHERE chain=?', chain));
    const sent = sumBig(all("SELECT amount_in v FROM xc_conversions WHERE chain=? AND direction='to_xrp' AND state IN ('quoted','sent','success')", chain));
    return want > sent ? want - sent : 0n;
  }
  function carvedXrpAvailable() {
    const carved = BigInt(get('SELECT COALESCE(SUM(drops),0) d FROM xc_carves').d);
    const used = sumBig(all("SELECT amount_in v FROM xc_conversions WHERE direction='from_xrp' AND state IN ('quoted','sent','success')"));
    return carved > used ? carved - used : 0n;
  }
  async function pollConversions(sendXrpl) {
    for (const r of all("SELECT * FROM xc_conversions WHERE state IN ('quoted','sent')")) {
      const c = chains[r.chain];
      if (r.state === 'quoted') { // never signed: safe to drop and re-quote
        run("UPDATE xc_conversions SET state='expired',updated=? WHERE id=?", now(), r.id); continue;
      }
      if (r.direction === 'from_xrp' && !r.send_txid) { // XRPL leg is journaled by the monthly executor under step xc:<id>
        const j = get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='estate_mp_txs'") ? get('SELECT hash,state FROM estate_mp_txs WHERE step=?', 'xc:' + r.id) : null;
        if (j?.state === 'validated') run('UPDATE xc_conversions SET send_txid=?,updated=? WHERE id=?', j.hash, now(), r.id);
        else if (j?.state === 'failed' || (!j && now() > r.deadline_ms)) { run("UPDATE xc_conversions SET state=?,updated=? WHERE id=?", j ? 'failed' : 'expired', now(), r.id); continue; }
        else continue;
      }
      if (r.direction === 'to_xrp') {
        const o = await settleSend('conversions', r, c);
        if (o === 'failed' || o === 'expired') { run('UPDATE xc_conversions SET state=?,updated=? WHERE id=?', o, now(), r.id); continue; }
        if (o !== 'finalized') continue;
      }
      const st = await swap.status(r);
      if (st.state === 'pending') continue;
      if (st.state !== 'success') { run('UPDATE xc_conversions SET state=?,dest_txids=?,updated=? WHERE id=?', st.state, JSON.stringify(st.destTxHashes), now(), r.id); event('conversion_' + st.state, { id: r.id }); continue; }
      let delivered = null;
      if (r.direction === 'to_xrp') { // prove the XRP landed in the treasury before counting it
        for (const h of st.destTxHashes) {
          const t = await xrpl.tx(h).catch(() => null);
          const tj = t?.tx_json || t;
          if (t?.validated && t.meta?.TransactionResult === 'tesSUCCESS' && tj?.Destination === xrpl.treasury && typeof t.meta.delivered_amount === 'string') delivered = BigInt(t.meta.delivered_amount);
        }
        if (delivered === null) continue;
        if (delivered < BigInt(r.min_out)) event('conversion_short', { id: r.id, delivered: delivered.toString(), minOut: r.min_out });
      } else delivered = BigInt(st.amountOut || r.min_out);
      tx(() => {
        run("UPDATE xc_conversions SET state='success',out_amount=?,dest_txids=?,updated=? WHERE id=?", delivered.toString(), JSON.stringify(st.destTxHashes), now(), r.id);
        if (r.direction === 'to_xrp') releaseBurns(r);
      });
      event('conversion_success', { id: r.id, out: delivered.toString() });
    }
  }
  // Sales whose proceeds this conversion covered (created before it) release their burn share to the burn queue.
  function releaseBurns(conv) {
    for (const asset of ['BURN', 'IMG']) {
      const rows = all("SELECT txid,burn_drops FROM xc_sales WHERE chain=? AND burn_state='pending' AND burn_asset=? AND created<=?", conv.chain, asset, conv.created);
      if (!rows.length) continue;
      const total = rows.reduce((s, r) => s + BigInt(r.burn_drops), 0n);
      for (const r of rows) run("UPDATE xc_sales SET burn_state='released' WHERE chain=? AND txid=?", conv.chain, r.txid);
      if (total > 0n) run("INSERT INTO xc_burns VALUES(?,?,?,'queued',NULL,?,?)", 'burn:' + asset + ':' + conv.id, asset, total.toString(), now(), now());
    }
  }
  // Batched buy-and-burn from the treasury (same tx shape as server/burn.js): XRP -> BURN or IMG delivered to the issuer.
  async function runBurns(sendXrpl) {
    if (!sendXrpl || !xrpl?.quoteToken || !xrpl?.tokens) return [];
    const res = [];
    for (const asset of ['BURN', 'IMG']) {
      const rows = all("SELECT * FROM xc_burns WHERE asset=? AND state='queued' ORDER BY created", asset);
      const drops = rows.reduce((s, r) => s + BigInt(r.drops), 0n);
      if (!rows.length || drops < cfg.minBurnDrops || blocked()) continue;
      const id = 'burnrun:' + asset + ':' + rows[0].id;
      if (!reserveOutflow(id, 'XRP', drops, 'burn')) continue;
      const token = xrpl.tokens[asset], q = await xrpl.quoteToken(Number(drops), token);
      if (!(q?.out > 0)) continue;
      const fmt = v => (+v.toPrecision(15)).toString();
      const txj = { TransactionType: 'Payment', Destination: token.issuer, Amount: { ...token, value: fmt(q.out * 1.05) }, DeliverMin: { ...token, value: fmt(q.out * (1 - cfg.slippageBps / 10000)) },
        SendMax: drops.toString(), Flags: 0x00020000, Memos: [{ Memo: { MemoType: Buffer.from('burncity/xc-burn').toString('hex').toUpperCase(), MemoData: Buffer.from(asset + ' ' + drops + ' drops').toString('hex').toUpperCase() } }] };
      for (const r of rows) run("UPDATE xc_burns SET state='sent',updated=? WHERE id=?", now(), r.id);
      try {
        const out = await sendXrpl('xc:' + id, txj, { burn: { asset, drops: drops.toString(), token } });
        const h = out?.hash || out?.result?.hash || null;
        for (const r of rows) run("UPDATE xc_burns SET state='done',tx_hash=?,updated=? WHERE id=?", h, now(), r.id);
        event('burn', { asset, drops: drops.toString(), hash: h }); res.push({ asset, hash: h });
      } catch (e) {
        const final = /step_(failed|rejected|expired)/.test(e.message);
        for (const r of rows) run('UPDATE xc_burns SET state=?,updated=? WHERE id=?', final ? 'failed' : 'sent', now(), r.id);
        event('burn_error', { asset, error: e.message });
      }
    }
    return res;
  }
  async function startConversions(sendXrpl) {
    for (const chain of Object.keys(TICKER)) {
      const c = chains[chain]; if (!c || !chainReady(chain) || blocked()) continue;
      if (get("SELECT 1 FROM xc_conversions WHERE chain=? AND direction='to_xrp' AND state IN ('quoted','sent')", chain)) continue;
      const amt = pendingNative(chain); if (amt < cfg.minConvert[chain]) continue;
      const bal = await c.balance(cfg.addresses[chain]); if (bal - cfg.keepNative[chain] - cfg.feeCap[chain] < amt) continue;
      const q = await swap.quote({ from: TICKER[chain], to: 'xrp', amountIn: amt.toString(), recipient: xrpl.treasury, refundTo: cfg.addresses[chain], slippageBps: cfg.slippageBps, ttlMs: 30 * 60000 });
      if (q.error) { event('conversion_quote_refused', { chain, error: q.error }); continue; }
      const id = 'conv:to_xrp:' + chain + ':' + crypto.randomBytes(8).toString('hex');
      if (!reserveOutflow(id, ASSET[chain], amt, 'convert')) continue;
      run("INSERT INTO xc_conversions(id,direction,chain,provider,amount_in,deposit_address,deposit_memo,min_out,deadline_ms,state,created,updated) VALUES(?,'to_xrp',?,?,?,?,?,?,?,'quoted',?,?)",
        id, chain, q.provider, amt.toString(), q.depositAddress, q.depositMemo, q.minAmountOut, q.deadlineMs, now(), now());
      const t = chain === 'solana' ? await c.buildTransfer({ secret: secret(chain), to: q.depositAddress, lamports: amt, memo: q.depositMemo || undefined })
        : (q.depositMemo ? null : await c.buildTransfer({ secret: secret(chain), to: q.depositAddress, mist: amt }));
      if (!t || blocked()) { run("UPDATE xc_conversions SET state='expired',updated=? WHERE id=?", now(), id); continue; }
      run("UPDATE xc_conversions SET state='sent',send_txid=?,send_raw=?,send_sig=?,last_valid=?,updated=? WHERE id=?", t.txid, t.raw, t.sig || null, t.lastValid || null, now(), id);
      try { await c.submit(t.raw, t.sig); } catch (e) { event('conversion_submit_retry', { id, error: e.message }); }
      await swap.notifyDeposit({ provider: q.provider, deposit_address: q.depositAddress }, t.txid);
      event('conversion_sent', { id, txid: t.txid, amount: amt.toString(), provider: q.provider, costBps: q.costBps });
    }
    // Reverse: carved XRP refills a chain's payout float when owed payouts exceed it.
    for (const chain of Object.keys(TICKER)) {
      const c = chains[chain]; if (!c || !chainReady(chain) || blocked() || !sendXrpl) continue;
      if (get("SELECT 1 FROM xc_conversions WHERE chain=? AND direction='from_xrp' AND state IN ('quoted','sent')", chain)) continue;
      const owedTotal = all('SELECT DISTINCT owner FROM xc_accruals WHERE chain=?', chain).reduce((s, r) => s + Math.max(0, owed(chain, r.owner)), 0);
      if (!owedTotal) continue;
      const px = await swap.prices(); if (!px) continue;
      const needNative = BigInt(new N(owedTotal).div(1e6).times(px.xrp).div(px[TICKER[chain]]).times(1e9).integerValue(N.ROUND_CEIL).toFixed(0));
      const bal = await c.balance(cfg.addresses[chain]);
      if (bal - cfg.keepNative[chain] >= needNative) continue;
      const drops = carvedXrpAvailable() < BigInt(owedTotal) ? carvedXrpAvailable() : BigInt(owedTotal);
      if (drops < cfg.minReverseDrops) continue;
      const q = await swap.quote({ from: 'xrp', to: TICKER[chain], amountIn: drops.toString(), recipient: cfg.addresses[chain], refundTo: xrpl.treasury, slippageBps: cfg.slippageBps, ttlMs: 30 * 60000 });
      if (q.error) { event('conversion_quote_refused', { chain, direction: 'from_xrp', error: q.error }); continue; }
      const id = 'conv:from_xrp:' + chain + ':' + crypto.randomBytes(8).toString('hex');
      if (!reserveOutflow(id, 'XRP', drops, 'reverse')) continue;
      run("INSERT INTO xc_conversions(id,direction,chain,provider,amount_in,deposit_address,deposit_memo,min_out,deadline_ms,state,created,updated) VALUES(?,'from_xrp',?,?,?,?,?,?,?,'quoted',?,?)",
        id, chain, q.provider, drops.toString(), q.depositAddress, q.depositMemo, q.minAmountOut, q.deadlineMs, now(), now());
      const conv = get('SELECT * FROM xc_conversions WHERE id=?', id);
      const txj = { TransactionType: 'Payment', Destination: q.depositAddress, Amount: drops.toString(),
        ...(q.depositMemo ? { Memos: [{ Memo: { MemoData: Buffer.from(q.depositMemo, 'utf8').toString('hex').toUpperCase() } }] } : {}) };
      run("UPDATE xc_conversions SET state='sent',updated=? WHERE id=?", now(), id);
      try { const r = await sendXrpl('xc:' + id, txj, { conversion: conv }); const h = r?.result?.hash || r?.hash || null; if (h) run('UPDATE xc_conversions SET send_txid=? WHERE id=?', h, id); await swap.notifyDeposit(conv, h); }
      catch (e) { if (/step_(failed|rejected|expired)/.test(e.message)) run("UPDATE xc_conversions SET state='failed',updated=? WHERE id=?", now(), id); event('reverse_send_error', { id, error: e.message }); }
    }
  }

  // ---- reconciliation: actual hot-wallet balance must never be below what the ledger says it holds ----
  async function reconcile() {
    const issues = [];
    for (const r of all("SELECT p.chain,p.txid FROM xc_payments p LEFT JOIN xc_ownership o ON o.payment_txid=p.txid LEFT JOIN xc_sales s ON s.chain=p.chain AND s.txid=p.txid WHERE p.state='credited' AND o.payment_txid IS NULL AND s.txid IS NULL")) issues.push('credited_without_owner:' + r.txid);
    for (const r of all("SELECT o.payment_txid FROM xc_ownership o LEFT JOIN xc_capital c ON c.payment_txid=o.payment_txid WHERE c.id IS NULL")) issues.push('owner_without_capital:' + r.payment_txid);
    for (const chain of Object.keys(TICKER)) {
      const c = chains[chain]; if (!c || !c.isAddress(cfg.addresses[chain])) continue;
      const inSum = sumBig(all("SELECT amount v FROM xc_payments WHERE chain=? AND state IN ('credited','refund_due')", chain))
        + sumBig(all("SELECT out_amount v FROM xc_conversions WHERE chain=? AND direction='from_xrp' AND state='success'", chain));
      const outRows = [...all("SELECT amount_in v FROM xc_conversions WHERE chain=? AND direction='to_xrp' AND state IN ('sent','success')", chain),
        ...all("SELECT amount v FROM xc_payouts WHERE chain=? AND state IN ('submitted','paid')", chain)];
      const out = sumBig(outRows) + BigInt(outRows.length) * cfg.feeCap[chain];
      const expectMin = inSum - out;
      if (expectMin <= 0n) continue;
      const bal = await c.balance(cfg.addresses[chain]);
      if (bal < expectMin) issues.push(`${chain}_balance_short:${bal}<${expectMin}`);
    }
    if (issues.length) { if (!killed()) kill('reconcile:' + issues[0]); event('reconcile_issues', { issues }); }
    return { ok: !issues.length, issues };
  }

  let busy = false, last = null;
  async function tick({ sendXrpl } = {}) {
    if (!cfg.engineOn || busy) return { ok: false, error: cfg.engineOn ? 'busy' : 'engine_off' };
    busy = true;
    try {
      const rec = await reconcile();
      const out = { reconcile: rec };
      if (!blocked()) {
        expireQuotes(); expireTickets();
        out.fronted = frontFund();
        await pollConversions(sendXrpl);
        await startConversions(sendXrpl);
        out.burns = await runBurns(sendXrpl);
        const px = await swap.prices();
        out.payouts = await runPayouts(px);
      } else out.blocked = killed() ? 'killed' : 'treasury_paused';
      last = { ...out, at: now() }; return last;
    } catch (e) { last = { error: e.message, at: now() }; event('tick_error', { error: e.message }); return last; }
    finally { busy = false; }
  }

  function islands(chain) {
    const isl = island(chain); if (!isl) return null;
    const owned = new Map(all('SELECT property_id,owner FROM xc_ownership WHERE chain=?', chain).map(r => [r.property_id, r.owner]));
    return { chain, name: isl.name, city: isl.city, properties: isl.properties.map(p => { const q = propertyOf(chain, p.id); return { id: p.id, tier: p.tier, units: q.units, priceXrp: Number(q.priceDrops) / 1e6, owner: owned.get(p.id) || null }; }) };
  }
  function ownerView(chain, owner) {
    return { chain, owner, properties: all('SELECT property_id propertyId,units,purchased_ms purchasedMs FROM xc_ownership WHERE chain=? AND owner=?', chain, owner),
      purchases: all('SELECT product_id productId,price_drops priceDrops,txid,created FROM xc_sales WHERE chain=? AND owner=? ORDER BY created DESC LIMIT 100', chain, owner),
      tickets: all("SELECT id,game,buyin_drops buyinDrops,state,match_id matchId FROM xc_entries WHERE chain=? AND owner=? ORDER BY created DESC LIMIT 50", chain, owner),
      prizes: all('SELECT match_id matchId,rank,amount,state FROM xc_prizes WHERE chain=? AND owner=? ORDER BY updated DESC LIMIT 50', chain, owner),
      owedDrops: Math.max(0, owed(chain, owner)), payouts: all("SELECT amount,txid,state,created FROM xc_payouts WHERE chain=? AND owner=? ORDER BY created DESC LIMIT 50", chain, owner) };
  }
  function status() {
    return { publicOn: cfg.publicOn, engineOn: cfg.engineOn, killed: killed(), killReason: get('SELECT reason FROM xc_control WHERE id=1')?.reason || null,
      chains: Object.fromEntries(Object.keys(TICKER).map(ch => [ch, { address: cfg.addresses[ch] || null, ready: chainReady(ch) }])),
      caps: Object.fromEntries(Object.entries(cfg.caps).map(([a, c]) => [a, { hour: c.hour.toString(), day: c.day.toString(), room: capRoom(a).toString() }])),
      xrpFloat: { capDrops: cfg.xrpFloatDrops.toString(), outstandingDrops: floatOutstanding().toString() },
      totals: { payments: get('SELECT COUNT(*) n FROM xc_payments').n, owners: get('SELECT COUNT(*) n FROM xc_ownership').n,
        carvedDrops: get('SELECT COALESCE(SUM(drops),0) d FROM xc_carves').d, payoutsPaid: get("SELECT COUNT(*) n FROM xc_payouts WHERE state='paid'").n },
      last };
  }
  const _setSwapForTest = (s, x) => { swap = s; if (x) xrpl = x; };
  return { _setSwapForTest, cfg, quote, quoteProduct, quoteEntry, ticketOk, useEntry, settleMatch, approveMatch, priceList, products: () => products(env), runBurns, confirm, carve, v4Capital, frontFund, runPayouts, reconcile, tick, kill, unkill, killed, islands, ownerView, status, owed, capRoom, chainReady, _allocate: allocate };
}

// XRPL guard for the only treasury transaction this module may ask the monthly executor to sign:
// an exact XRP payment to the deposit address of a recorded reverse conversion.
function assertSafeXcXrplTx(tx, { treasury, conversion, burn, forbidden = [] }) {
  if (burn) {
    const t = burn.token, A = tx?.Amount, D = tx?.DeliverMin;
    const ok = tx && t && /^[1-9]\d*$/.test(burn.drops) && tx.TransactionType === 'Payment' && tx.Account === treasury && tx.Destination === t.issuer &&
      A?.currency === t.currency && A?.issuer === t.issuer && D?.currency === t.currency && D?.issuer === t.issuer && Number(D.value) > 0 &&
      tx.SendMax === burn.drops && Number(tx.Flags) === 0x00020000 && tx.Paths === undefined && tx.DestinationTag === undefined && BigInt(tx.Fee || '0') <= 1000n;
    if (!ok) throw Error('unsafe_xc_xrpl_tx');
    return true;
  }
  const c = conversion;
  const ok = tx && c && c.direction === 'from_xrp' && tx.TransactionType === 'Payment' && tx.Account === treasury &&
    tx.Destination === c.deposit_address && tx.Amount === String(c.amount_in) && /^[1-9]\d*$/.test(tx.Amount) &&
    tx.SendMax === undefined && tx.Paths === undefined && tx.DeliverMin === undefined && tx.DestinationTag === undefined &&
    Number(tx.Flags || 0) === 0 && !forbidden.includes(tx.Destination) && tx.Destination !== treasury &&
    BigInt(tx.Fee || '0') <= 1000n &&
    (c.deposit_memo ? JSON.stringify(tx.Memos) === JSON.stringify([{ Memo: { MemoData: Buffer.from(c.deposit_memo, 'utf8').toString('hex').toUpperCase() } }]) : tx.Memos === undefined);
  if (!ok) throw Error('unsafe_xc_xrpl_tx');
  return true;
}

// Treasury XRP that belongs to cross-chain estates: fronted principal (netted by v4SpentXrpDrops once deposited,
// the same way routed upgrade principal is) plus carved Pollux income not yet sent out as a reverse conversion.
function xrpCashReserve(db) {
  const has = t => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  if (!has('xc_capital')) return 0n;
  const s = (sql) => db.prepare(sql).all().reduce((a, r) => a + BigInt(r.v || '0'), 0n);
  const fronted = s("SELECT xrp_drops v FROM xc_capital WHERE state='fronted'");
  const carved = has('xc_carves') ? s('SELECT drops v FROM xc_carves') : 0n;
  const used = has('xc_conversions') ? s("SELECT amount_in v FROM xc_conversions WHERE direction='from_xrp' AND state IN ('quoted','sent','success')") : 0n;
  return fronted + (carved > used ? carved - used : 0n);
}
let shared = null;
module.exports = { products, createXcEstates, xcConfig, assertSafeXcXrplTx, xrpCashReserve, allocate, syntheticId, register: x => { shared = x; }, registered: () => shared };

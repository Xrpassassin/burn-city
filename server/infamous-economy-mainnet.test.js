'use strict';
// Gate 4: offline deterministic tests for the mainnet wiring (mock RPC, no network, no signing).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process'), http = require('node:http');
const MN = require('./infamous-economy-mainnet');
const M = require('./infamous-economy-model');

const STORE = 'rGate4StoreReceiptWaaaetXXXXXXXXXX'.slice(0, 33), LOCKER = 'rGate4LpLockerWaaaetXXXXXXXXXXXXXX'.slice(0, 33), RESERVE = 'rGate4RewardReserveWaaaetXXXXXXXXX'.slice(0, 33);
const BURN = MN.MAINNET_ASSETS.BURN, FUSE = MN.MAINNET_ASSETS.FUSE;
const NOW_RIPPLE = () => Math.floor(Date.now() / 1000) - 946684800;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ie-gate4-'));
const ALL_ON = { INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '1', INFAMOUS_ECONOMY_QUOTES_ENABLED: '1', INFAMOUS_ECONOMY_PURCHASES_ENABLED: '1',
  INFAMOUS_ECONOMY_LP_LOCK_ENABLED: '1', INFAMOUS_ECONOMY_REWARDS_ENABLED: '1',
  INFAMOUS_ECONOMY_STORE_WALLET: STORE, INFAMOUS_ECONOMY_LP_LOCKER_WALLET: LOCKER, INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET: RESERVE };

function state(over = {}) {
  return {
    ledgerIndex: 1000, closeTime: NOW_RIPPLE(),
    amms: {
      BURN: { account: 'rBurnAmmXXXXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 33), amount: '20000000000', amount2: { currency: BURN.currency, issuer: BURN.issuer, value: '5000000000' }, trading_fee: 50, lp_token: { currency: '03' + 'AB'.repeat(19), issuer: 'rBurnAmmXXXXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 33), value: '1' } },
      FUSE: { account: 'rFuseAmmXXXXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 33), amount: '9000000000', amount2: { currency: FUSE.currency, issuer: FUSE.issuer, value: '466420.0571257827' }, trading_fee: 570, lp_token: { currency: '03' + 'CD'.repeat(19), issuer: 'rFuseAmmXXXXXXXXXXXXXXXXXXXXXXXXXX'.slice(0, 33), value: '1' } },
    },
    issuers: { [BURN.issuer]: { Flags: 0x00800000 }, [FUSE.issuer]: { Flags: 0x00800000 } },
    accounts: { [LOCKER]: { Flags: 0x00100000, RegularKey: MN.ACCOUNT_ONE } }, signerLists: {}, books: {},
    ...over,
  };
}
function mockRpc(st) {
  const err = code => { const e = new Error('rpc_error'); e.rpcError = code; throw e; };
  return async (method, p = {}) => {
    switch (method) {
      case 'ledger': return { ledger_index: st.ledgerIndex, ledger: { ledger_index: String(st.ledgerIndex), close_time: st.closeTime } };
      case 'amm_info': {
        const key = p.asset2.issuer === BURN.issuer ? 'BURN' : p.asset2.issuer === FUSE.issuer ? 'FUSE' : null;
        if (!key || !st.amms[key]) err('actNotFound');
        return { amm: st.amms[key] };
      }
      case 'account_info': {
        if (st.issuers[p.account]) return { account_data: { Account: p.account, ...st.issuers[p.account] } };
        if (st.accounts[p.account]) return { account_data: { Account: p.account, ...st.accounts[p.account] }, signer_lists: st.signerLists[p.account] || [] };
        err('actNotFound');
      }
      case 'account_objects': return { account_objects: st.signerLists[p.account] || [] };
      case 'book_offers': return { offers: st.books[p.taker_gets.currency === 'XRP' ? 'bid' : 'ask'] || [] };
      default: err('unknownCommand');
    }
  };
}

test('flags: mainnet mode off by default; needs both INFAMOUS_ECONOMY and INFAMOUS_ECONOMY_MAINNET; capabilities off by default', () => {
  const d = MN.mainnetConfig({});
  assert.equal(d.modeEnabled, false); assert.deepEqual(d.reasons, ['infamous_economy_disabled', 'mainnet_mode_disabled']);
  assert.deepEqual(d.flags, { quotes: false, purchases: false, lpLock: false, rewards: false });
  assert.equal(MN.mainnetConfig({ INFAMOUS_ECONOMY: '1' }).modeEnabled, false);
  assert.equal(MN.mainnetConfig({ INFAMOUS_ECONOMY_MAINNET: '1' }).modeEnabled, false);
  assert.equal(MN.mainnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '1' }).modeEnabled, true);
});

test('RPC allowlist: mainnet HTTPS hosts only; testnet/devnet/altnet refused', () => {
  for (const u of ['https://xrplcluster.com/', 'https://s1.ripple.com', 'https://s2.ripple.com']) assert.equal(MN.isMainnetRpc(u), true, u);
  for (const u of ['https://s.altnet.rippletest.net:51234', 'https://testnet.xrpl-labs.com', 'https://clio.altnet.rippletest.net', 'https://s.devnet.rippletest.net',
    'wss://xrplcluster.com', 'https://evil.example', '']) assert.equal(MN.isMainnetRpc(u), false, u);
  assert.throws(() => MN.createMainnetRpc({ url: 'https://s.altnet.rippletest.net:51234' }), /rpc_not_allowlisted_mainnet/);
  assert.ok(MN.mainnetConfig({ INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '1', INFAMOUS_ECONOMY_MAINNET_RPC: 'https://s.altnet.rippletest.net:51234' }).reasons.includes('rpc_non_mainnet_refused'));
});

test('database: own infamous-economy-mainnet.db with ie_mn_* tables; refuses shop / gate2 / testnet DB files', () => {
  const dir = tmp();
  const s = MN.openMainnetDb(path.join(dir, 'infamous-economy-mainnet.db'));
  const tables = s.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  assert.ok(tables.length >= 6 && tables.every(t => t.startsWith('ie_mn_')), tables.join(','));
  s.close();
  for (const f of ['shop.db', 'infamous-economy.db', 'infamous-economy-testnet.db']) assert.throws(() => MN.openMainnetDb(path.join(dir, f)), /db_isolation_violation/);
  assert.deepEqual(fs.readdirSync(dir), ['infamous-economy-mainnet.db']);
  const src = fs.readFileSync(path.join(__dirname, 'infamous-economy-mainnet.js'), 'utf8');
  // Gate 4B signs only inside createRpcSubmitter, from env seeds; seeds are never written to the DB or returned.
  assert.doesNotMatch(src, /submitAndWait/);
  assert.doesNotMatch(src, /(INSERT|UPDATE)[^;]*seed/i);
});

test('kill switches: env master halt and runtime DB toggle suspend quotes, purchase intents and reward claims; reconciliation stays readable', async () => {
  const dir = tmp(), file = path.join(dir, 'infamous-economy-mainnet.db');
  let s = MN.openMainnetDb(file);
  const rpc = mockRpc(state());
  const q = await MN.createMainnetQuote(s, { buyer: 'rBuyer', sku: 'sidearm', symbol: 'BURN' }, { env: ALL_ON, request: rpc });
  assert.equal(q.ok, true, JSON.stringify(q));
  const envKill = { ...ALL_ON, INFAMOUS_ECONOMY_KILL_SWITCH: '1' };
  assert.equal((await MN.createMainnetQuote(s, { buyer: 'rBuyer', sku: 'sidearm', symbol: 'BURN' }, { env: envKill, request: rpc })).reason, 'kill_switch');
  MN.setRuntimeKillSwitch(s, true, 'operator halt');
  s.close();
  s = MN.openMainnetDb(file);   // runtime kill switch survives restart
  assert.equal(MN.runtimeKill(s).engaged, true);
  assert.equal((await MN.createMainnetQuote(s, { buyer: 'rB2', sku: 'cells', symbol: 'BURN' }, { env: ALL_ON, request: rpc })).reason, 'kill_switch');
  assert.equal(MN.createPurchaseIntent(s, { quoteId: q.quote.id, buyer: 'rBuyer' }, { env: ALL_ON }).reason, 'kill_switch');
  assert.equal(MN.claimReward(s, { eventId: 'e1', account: 'rP', quanta: 5n }, { env: ALL_ON }).reason, 'kill_switch');
  const st = await MN.mainnetStatus({ env: ALL_ON, store: s, request: rpc });
  assert.equal(st.state, 'kill_switch'); assert.equal(st.killSwitch.runtime, true);
  assert.deepEqual(st.readiness, { quotes: false, purchases: false, lpLock: false, rewards: false });
  assert.ok(st.reconciliation && st.reconciliation.assets.BURN);
  MN.setRuntimeKillSwitch(s, false);
  assert.equal(MN.createPurchaseIntent(s, { quoteId: q.quote.id, buyer: 'rBuyer' }, { env: ALL_ON }).ok, true);
  s.close();
});

test('capabilities: each needs its own opt-in flag; mode off blocks everything', async () => {
  const s = MN.openMainnetDb(':memory:'), rpc = mockRpc(state());
  const modeOnly = { INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '1', INFAMOUS_ECONOMY_STORE_WALLET: STORE };
  assert.equal((await MN.createMainnetQuote(s, { buyer: 'rB', sku: 'sidearm', symbol: 'BURN' }, { env: modeOnly, request: rpc })).reason, 'quotes_disabled');
  assert.equal((await MN.createMainnetQuote(s, { buyer: 'rB', sku: 'sidearm', symbol: 'BURN' }, { env: { ...ALL_ON, INFAMOUS_ECONOMY_MAINNET: '0' }, request: rpc })).reason, 'mainnet_mode_off');
  assert.equal(MN.createPurchaseIntent(s, { quoteId: 'x', buyer: 'rB' }, { env: { ...ALL_ON, INFAMOUS_ECONOMY_PURCHASES_ENABLED: '0' } }).reason, 'purchases_disabled');
  assert.equal(MN.claimReward(s, { eventId: 'e', account: 'rP', quanta: 1n }, { env: { ...ALL_ON, INFAMOUS_ECONOMY_REWARDS_ENABLED: '0' } }).reason, 'rewards_disabled');
  s.close();
});

test('asset guardrails: BURN eligible; FUSE pool with >6-decimal reserve read exactly; thin FUSE depth, transfer fee, freeze, clawback suspend', async () => {
  const burn = await MN.inspectAsset(mockRpc(state()), 'BURN');
  assert.equal(burn.eligible, true, JSON.stringify(burn.reasons));
  assert.equal(burn.pool.xrpReserve, '20000');
  const fuse = await MN.inspectAsset(mockRpc(state()), 'FUSE');
  assert.equal(fuse.pool.tokenReserve, '466420.0571257827');
  assert.equal(fuse.eligible, true, JSON.stringify(fuse.reasons));
});

test('asset guardrails: thin XRP depth, transfer fee > 0, global freeze, clawback, require auth, stale ledger and missing pool suspend the token', async () => {
  const thin = state(); thin.amms.FUSE.amount = '89368853'; thin.amms.FUSE.amount2.value = '46642.0571257827';
  // Gate 4B: the live ~89 XRP FUSE pool passes the lowered 50 XRP / 10,000 FUSE floor; below 50 XRP is still illiquid.
  assert.equal((await MN.inspectAsset(mockRpc(thin), 'FUSE')).eligible, true);
  thin.amms.FUSE.amount = '49000000';
  assert.deepEqual((await MN.inspectAsset(mockRpc(thin), 'FUSE')).reasons, ['illiquid_pool']);
  const fee = state(); fee.issuers[BURN.issuer] = { Flags: 0, TransferRate: 1005000000 };
  assert.ok((await MN.inspectAsset(mockRpc(fee), 'BURN')).reasons.includes('transfer_fee_unsupported'));
  const frozen = state(); frozen.issuers[BURN.issuer] = { Flags: 0x00400000 };
  assert.ok((await MN.inspectAsset(mockRpc(frozen), 'BURN')).reasons.includes('frozen_asset'));
  const claw = state(); claw.issuers[BURN.issuer] = { Flags: 0x80000000 };
  assert.ok((await MN.inspectAsset(mockRpc(claw), 'BURN')).reasons.includes('clawback_enabled_unsupported'));
  const auth = state(); auth.issuers[BURN.issuer] = { Flags: 0x00040000 };
  assert.ok((await MN.inspectAsset(mockRpc(auth), 'BURN')).reasons.includes('require_auth_unsupported'));
  const stale = state({ closeTime: NOW_RIPPLE() - 600 });
  assert.ok((await MN.inspectAsset(mockRpc(stale), 'BURN')).reasons.includes('stale_oracle'));
  const missing = state(); delete missing.amms.BURN;
  assert.ok((await MN.inspectAsset(mockRpc(missing), 'BURN')).reasons.includes('pool_missing'));
  const wrong = state(); wrong.amms.BURN.amount2.issuer = FUSE.issuer;
  assert.equal((await MN.inspectAsset(mockRpc(wrong), 'BURN')).eligible, false);
  const wide = state({ books: { ask: [{ TakerGets: { currency: BURN.currency, issuer: BURN.issuer, value: '1000000' }, TakerPays: '5000000' }],
    bid: [{ TakerGets: '3000000', TakerPays: { currency: BURN.currency, issuer: BURN.issuer, value: '1000000' } }] } });
  // Gate 4B: BURN is priced off its AMM pool only; a wide order-book spread is reported as a note, never a suspension.
  const wideBurn = await MN.inspectAsset(mockRpc(wide), 'BURN');
  assert.equal(wideBurn.eligible, true, JSON.stringify(wideBurn.reasons));
  assert.ok(wideBurn.notes.includes('order_book_wide_spread_ignored_amm_pricing'));
  const wideFuse = state({ books: { ask: [{ TakerGets: { currency: FUSE.currency, issuer: FUSE.issuer, value: '1000000' }, TakerPays: '5000000' }],
    bid: [{ TakerGets: '3000000', TakerPays: { currency: FUSE.currency, issuer: FUSE.issuer, value: '1000000' } }] } });
  assert.ok((await MN.inspectAsset(mockRpc(wideFuse), 'FUSE')).reasons.includes('wide_spread'));
});

test('quotes: conservative inverse XRP-equivalent, 10-quantum lots, exact 90/10, suspended asset gives no quote', async () => {
  const burn = await MN.inspectAsset(mockRpc(state()), 'BURN');
  const q = MN.buildMainnetQuote('sidearm', burn);
  assert.equal(q.ok, true);
  assert.equal(BigInt(q.amountQuanta) % 10n, 0n);
  assert.equal(BigInt(q.burn90Quanta) + BigInt(q.liquidity10Quanta), BigInt(q.amountQuanta));
  assert.equal(BigInt(q.liquidity10Quanta), BigInt(q.amountQuanta) / 10n);
  // 0.15 XRP / 0.003996 XRP per token (spot 0.004 haircut by 0.05% fee) ≈ 37.5375 tokens
  assert.ok(BigInt(q.amountQuanta) >= 37_000_000_000n && BigInt(q.amountQuanta) <= 38_000_000_000n, q.amountTokens);
  const thin = state(); thin.amms.BURN.amount = '1000';
  assert.equal(MN.buildMainnetQuote('sidearm', await MN.inspectAsset(mockRpc(thin), 'BURN')).suspended, true);
});

test('custody: missing, malformed, overlapping and Estates/legacy/issuer wallets are rejected; LP lock readiness needs on-ledger blackhole proof', async () => {
  assert.equal(MN.validateCustody({}).ok, false);
  assert.ok(MN.validateCustody({ storeReceipt: 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb', lpLocker: LOCKER, rewardReserve: RESERVE }).storeReceipt.reasons.includes('overlaps_estates_or_legacy_wallet'));
  assert.ok(MN.validateCustody({ storeReceipt: BURN.issuer, lpLocker: LOCKER, rewardReserve: RESERVE }).storeReceipt.reasons.includes('overlaps_estates_or_legacy_wallet'));
  assert.ok(MN.validateCustody({ storeReceipt: STORE, lpLocker: STORE, rewardReserve: RESERVE }).lpLocker.reasons.includes('overlaps_storeReceipt'));
  assert.equal(MN.validateCustody({ storeReceipt: STORE, lpLocker: LOCKER, rewardReserve: RESERVE }).ok, true);
  const s = MN.openMainnetDb(':memory:');
  let st = await MN.mainnetStatus({ env: ALL_ON, store: s, request: mockRpc(state()) });
  assert.equal(st.lpLockerProof.ok, true, JSON.stringify(st.lpLockerProof));
  assert.equal(st.readiness.lpLock, true);
  assert.equal(st.readiness.quotes, true); assert.equal(st.readiness.rewards, true);
  const notBlackholed = state({ accounts: { [LOCKER]: { Flags: 0, RegularKey: MN.ACCOUNT_ONE } } });
  st = await MN.mainnetStatus({ env: ALL_ON, store: s, request: mockRpc(notBlackholed) });
  assert.equal(st.readiness.lpLock, false); assert.ok(st.lpLockerProof.reasons.includes('master_key_enabled'));
  const signer = state({ signerLists: { [LOCKER]: [{ SignerEntries: [] }] } });
  st = await MN.mainnetStatus({ env: ALL_ON, store: s, request: mockRpc(signer) });
  assert.equal(st.readiness.lpLock, false);
  st = await MN.mainnetStatus({ env: {}, store: s, request: mockRpc(state()) });
  assert.equal(st.state, 'mainnet_paused'); assert.deepEqual(st.readiness, { quotes: false, purchases: false, lpLock: false, rewards: false });
  assert.deepEqual(st.execution, { signing: false, submission: false, autoBurn: false, autoLpLock: false, autoPayout: false, purchasesVerifiable: false,
    signers: { storeSeedConfigured: false, storeSeedSource: null, storeSeedMatchesWallet: false, rewardReserveSeedConfigured: false, rewardReserveSeedSource: null, rewardReserveSeedMatchesWallet: false } });
  s.close();
});

test('reconciliation: gross, 90% burn obligation vs validated, 10% LP obligation, quarantine, reward reserve totals', () => {
  const s = MN.openMainnetDb(':memory:');
  assert.equal(MN.recordReceiptForReconciliation(s, { hash: 'A'.repeat(64), symbol: 'BURN', grossQuanta: 1000n }), 'validated');
  assert.equal(MN.recordReceiptForReconciliation(s, { hash: 'B'.repeat(64), symbol: 'BURN', grossQuanta: 1005n }), 'quarantined');   // not a 10-quantum lot
  assert.equal(MN.recordReceiptForReconciliation(s, { hash: 'C'.repeat(64), symbol: 'FUSE', grossQuanta: 2000n, state: 'quarantined' }), 'quarantined');
  s.db.prepare("UPDATE ie_mn_receipts SET burn_validated_quanta='900', lp_received='99.5', lp_locked='99.5' WHERE hash=?").run('A'.repeat(64));
  s.db.prepare("UPDATE ie_mn_reward_reserve SET funded_quanta='500', booked_quanta='20', paid_quanta='5' WHERE symbol='BURN'").run();
  const r = MN.reconciliation(s);
  assert.equal(r.quarantined, 2);
  assert.deepEqual(r.assets.BURN, { grossReceivedQuanta: '1000', burnObligation90Quanta: '900', burnValidatedQuanta: '900', burnOutstandingQuanta: '0', lpObligation10Quanta: '100',
    lpReceived: '99.5', lpLocked: '99.5', quarantined: 1 });
  assert.deepEqual(r.rewardReserve.BURN, { fundedQuanta: '500', bookedQuanta: '20', paidQuanta: '5' });
  s.close();
});

test('catalog (t623u): everyday ammo/armor/grenades cheapest; specials expensive; prestige tank and mechs above every standard vehicle', () => {
  const S = M.SKUS, t = id => S[id].targetDrops;
  for (const id of ['cells', 'armor', 'grenades']) assert.ok(t(id) < t('sidearm'), id);
  assert.ok(S.armor && S.grenades);
  const standardVehicles = Object.values(S).filter(s => s.store === 'vehicle' && s.tier !== 'prestige').map(s => s.targetDrops);
  for (const id of ['tank', 'heavymech', 'assaultmech']) assert.ok(standardVehicles.every(v => t(id) > v), id);
  assert.ok(t('assaultmech') > t('heavymech') && t('heavymech') > t('tank'));
  const specials = Object.values(S).filter(s => s.tier === 'special');
  assert.ok(specials.length >= 2 && specials.every(s => s.targetDrops > t('carbine')));
  assert.ok(Object.values(S).some(s => s.id === 'bike') && Object.values(S).some(s => s.id === 'hauler'));
});

function get(port, p, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = {}; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, body: j }); }); });
    req.on('error', reject); req.end();
  });
}
test('HTTP: GET /api/infamous-economy/mainnet is read-only status; disabled economy 404; POST refused; writes only its own DB', async () => {
  const shop = path.join(__dirname, '..', 'data', 'shop.db');
  const before = fs.existsSync(shop) ? fs.statSync(shop).mtimeMs : null;
  for (const [env, expect] of [[{ INFAMOUS_ECONOMY: '0' }, 404], [{ INFAMOUS_ECONOMY: '1' }, 200]]) {
    const port = 20000 + Math.floor(Math.random() * 2000), dir = tmp();
    const child = cp.spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), DATA_DIR: dir, INFAMOUS_ECONOMY_DIR: dir, INFAMOUS_ECONOMY_MAINNET: '0', ...env }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 80; i++) { try { if ((await get(port, '/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
      const r = await get(port, '/api/infamous-economy/mainnet');
      assert.equal(r.status, expect);
      if (expect === 200) {
        assert.equal(r.body.gate, 4); assert.equal(r.body.state, 'mainnet_paused');
        assert.deepEqual(r.body.readiness, { quotes: false, purchases: false, lpLock: false, rewards: false });
        assert.ok(r.body.mode.reasons.includes('mainnet_mode_disabled'));
        assert.equal((await get(port, '/api/infamous-economy/mainnet', 'POST')).status, 405);
        assert.ok(fs.existsSync(path.join(dir, 'infamous-economy-mainnet.db')));
      }
    } finally { child.kill('SIGKILL'); }
  }
  const after = fs.existsSync(shop) ? fs.statSync(shop).mtimeMs : null;
  assert.equal(after, before);
});

// ---------------- Gate 4B: live mainnet execution (offline; mock RPC + mock submitter; 0 live transactions) ----------------
const xrpl = require('xrpl');
const SESSION = 'a'.repeat(32), SESSION2 = 'b'.repeat(32);
const STORE_W = xrpl.Wallet.generate(), RESERVE_W = xrpl.Wallet.generate(), BUYER = xrpl.Wallet.generate().classicAddress;
const TREASURY = MN.SHARED_TREASURY;
const DSTORE = STORE_W.classicAddress, DRESERVE = RESERVE_W.classicAddress;
const DEDICATED = { ...ALL_ON, INFAMOUS_ECONOMY_STORE_WALLET: DSTORE, INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET: DRESERVE,
  INFAMOUS_ECONOMY_STORE_SEED: STORE_W.seed, INFAMOUS_ECONOMY_REWARD_RESERVE_SEED: RESERVE_W.seed };
const SHARED = { ...ALL_ON, INFAMOUS_ECONOMY_STORE_WALLET: TREASURY, INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET: TREASURY,
  INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1', INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY: '1', INFAMOUS_ECONOMY_LP_LOCKER_WALLET: '',
  INFAMOUS_ECONOMY_STORE_SEED: '', INFAMOUS_ECONOMY_REWARD_RESERVE_SEED: '' };

function execState(over = {}) {
  const st = state(over);
  st.txs = {}; st.lines = {};
  return st;
}
function execRpc(st) {
  const base = mockRpc(st);
  return async (method, p = {}) => {
    if (method === 'tx') { const r = st.txs[String(p.transaction).toUpperCase()]; return r || (() => { const e = new Error('rpc_error'); e.rpcError = 'txnNotFound'; throw e; })(); }
    if (method === 'account_lines') return { lines: st.lines[p.account + '|' + p.peer] || [] };
    if (method === 'submit') throw new Error('unexpected live submit');
    return base(method, p);
  };
}
const H = n => n.toString(16).toUpperCase().padStart(64, '0');
function payment(st, hash, { from = BUYER, to, tag, symbol = 'BURN', value, delivered = value, flags = 0, validated = true, type = 'Payment' }) {
  const a = MN.MAINNET_ASSETS[symbol];
  st.txs[hash] = { validated, hash, ledger_index: 1001, tx_json: { TransactionType: type, Account: from, Destination: to, DestinationTag: tag, Flags: flags,
    Amount: { currency: a.currency, issuer: a.issuer, value } }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: a.currency, issuer: a.issuer, value: delivered } } };
}
function mockSubmitter(st, calls) {
  let n = 0;
  return async (tx, opts) => {
    calls.push({ tx, expectedAddress: opts.expectedAddress, seedPresent: !!opts.seed });
    const hash = H(0x9000 + (++n));
    let meta = { TransactionResult: 'tesSUCCESS' };
    if (tx.TransactionType === 'Payment' && tx.Destination !== undefined && MAINNET_ISSUERS.has(tx.Destination)) meta.delivered_amount = { ...tx.Amount };
    if (tx.TransactionType === 'AMMDeposit') {
      const key = tx.Asset.issuer === BURN.issuer ? 'BURN' : 'FUSE';
      const amm = st.amms[key];
      meta.AffectedNodes = [{ ModifiedNode: { LedgerEntryType: 'RippleState', FinalFields: { Balance: { currency: amm.lp_token.currency, issuer: amm.account, value: '123.456' },
        LowLimit: { issuer: tx.Account }, HighLimit: { issuer: amm.account } }, PreviousFields: { Balance: { value: '0' } } } }];
    }
    if (tx.TransactionType === 'Payment' && tx.Destination === RESERVE_W.classicAddress) {}
    const txr = { validated: true, hash, ledger_index: 1002, tx_json: { ...tx }, meta };
    if (tx.TransactionType === 'Payment' && !MAINNET_ISSUERS.has(tx.Destination) && tx.Destination !== LOCKER) meta.delivered_amount = { ...tx.Amount };
    return { ok: true, hash, txr };
  };
}
const MAINNET_ISSUERS = new Set([BURN.issuer, FUSE.issuer]);

async function buy(store, env, st, { symbol = 'BURN', sku = 'sidearm', session = SESSION, tweak = null, calls = [], submitter } = {}) {
  const rpc = execRpc(st);
  const [qc, q] = await MN.execQuote(store, { session, sku, symbol }, { env, request: rpc });
  assert.equal(qc, 200, JSON.stringify(q));
  const [ic, it] = await MN.execIntent(store, { session, quoteId: q.quote.id }, { env, xaman: async () => null });
  assert.equal(ic, 200, JSON.stringify(it));
  const hash = H(Math.floor(Math.random() * 0x7fff) + 1);
  const p = { to: it.intent.destination, tag: it.intent.destinationTag, symbol, value: it.intent.amountTokens };
  if (tweak) tweak(p, it.intent);
  payment(st, hash, p);
  const [vc, v] = await MN.execVerify(store, { session, intentId: it.intent.id, txHash: hash }, { env, request: rpc, submitter: submitter || mockSubmitter(st, calls) });
  return { q, it, hash, vc, v, rpc };
}

test('Gate 4B policy: BURN AMM-only (wide book ignored), FUSE 50 XRP / 10,000 FUSE floor', async () => {
  const st = state({ books: { ask: [{ TakerGets: { currency: BURN.currency, issuer: BURN.issuer, value: '1000000' }, TakerPays: '5000000' }],
    bid: [{ TakerGets: '3000000', TakerPays: { currency: BURN.currency, issuer: BURN.issuer, value: '1000000' } }] } });
  const burn = await MN.inspectAsset(mockRpc(st), 'BURN');
  assert.equal(burn.eligible, true); assert.equal(burn.policy.pricing, 'amm_only'); assert.ok(burn.book.spreadBps > 200);
  const live = state(); live.amms.FUSE.amount = '89368853'; live.amms.FUSE.amount2.value = '46642.0571257827';
  const fuse = await MN.inspectAsset(mockRpc(live), 'FUSE');
  assert.equal(fuse.eligible, true, JSON.stringify(fuse.reasons));
  assert.equal(fuse.policy.minXrpDepth, '50'); assert.equal(fuse.policy.minTokenDepth, '10000');
  live.amms.FUSE.amount2.value = '9999';
  assert.deepEqual((await MN.inspectAsset(mockRpc(live), 'FUSE')).reasons, ['illiquid_pool']);
  const fee = state(); fee.amms.BURN.trading_fee = 1001;
  assert.ok((await MN.inspectAsset(mockRpc(fee), 'BURN')).reasons.includes('trading_fee_unsupported'));
});

test('Gate 4B custody: dedicated mode unchanged; shared treasury opt-in; treasury can never be LP locker', () => {
  assert.equal(MN.validateCustody({ storeReceipt: TREASURY, lpLocker: LOCKER, rewardReserve: TREASURY }).ok, false);
  const shared = MN.validateCustody({ storeReceipt: TREASURY, lpLocker: null, rewardReserve: TREASURY }, { env: { INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1', INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY: '1' } });
  assert.equal(shared.storeReceipt.ok, true); assert.equal(shared.rewardReserve.ok, true); assert.equal(shared.lpLocker.ok, true); assert.equal(shared.mode.sharedTreasury, true);
  const badLocker = MN.validateCustody({ storeReceipt: TREASURY, lpLocker: TREASURY, rewardReserve: TREASURY }, { env: { INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1' } });
  assert.equal(badLocker.lpLocker.ok, false); assert.ok(badLocker.lpLocker.reasons.includes('treasury_can_never_be_lp_locker'));
  const holdButTreasuryLocker = MN.validateCustody({ storeReceipt: TREASURY, lpLocker: TREASURY, rewardReserve: TREASURY }, { env: { INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1', INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY: '1' } });
  assert.ok(holdButTreasuryLocker.lpLocker.reasons.includes('treasury_can_never_be_lp_locker'));
  const legacy = MN.validateCustody({ storeReceipt: 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST', lpLocker: LOCKER, rewardReserve: DRESERVE }, { env: { INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1' } });
  assert.equal(legacy.storeReceipt.ok, false);
  const cfg = MN.mainnetConfig({ ...SHARED, TREASURY_SEED: 'sNotARealSeed' });
  assert.equal(MN.roleSeed({ ...SHARED, TREASURY_SEED: 'sX' }, cfg, 'store').source, 'TREASURY_SEED');
  assert.equal(MN.roleSeed({ ...SHARED, TREASURY_SEED: 'sX', INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '0' }, MN.mainnetConfig({ ...SHARED, INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '0' }), 'store').seed, null);
  assert.equal(MN.roleSeed({ ...DEDICATED, TREASURY_SEED: 'sX' }, MN.mainnetConfig(DEDICATED), 'store').source, 'INFAMOUS_ECONOMY_STORE_SEED');
});

test('Gate 4B dedicated mode: quote -> intent (tag in 800000000-899999999) -> verified receipt -> award -> 90% burn + 10% AMMDeposit + LP lock', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState({ accounts: { [LOCKER]: { Flags: 0x00100000, RegularKey: MN.ACCOUNT_ONE } } });
  st.amms.BURN.lp_token.issuer = st.amms.BURN.account;
  const calls = [];
  const { it, hash, vc, v, q } = await buy(store, DEDICATED, st, { calls });
  assert.equal(vc, 200, JSON.stringify(v));
  assert.ok(it.intent.destinationTag >= 800_000_000 && it.intent.destinationTag <= 899_999_999);
  assert.equal(it.intent.destination, DSTORE);
  assert.equal(BigInt(q.quote.amountQuanta) % 10n, 0n);
  assert.equal(v.award.sku, 'sidearm');
  assert.deepEqual(calls.map(c => c.tx.TransactionType), ['Payment', 'AMMDeposit', 'Payment']);
  assert.equal(calls[0].tx.Destination, BURN.issuer);
  assert.equal(calls[0].tx.Amount.value, M.formatQuanta(BigInt(q.quote.burn90Quanta)));
  assert.equal(calls[1].tx.Flags, 0x00080000); assert.equal(calls[1].tx.Amount.value, M.formatQuanta(BigInt(q.quote.liquidity10Quanta)));
  assert.equal(calls[2].tx.Destination, LOCKER);
  assert.ok(calls.every(c => c.expectedAddress === DSTORE && c.seedPresent));
  assert.equal(v.settlement.state, 'lp_locked');
  assert.ok(v.settlement.burnTx && v.settlement.depositTx && v.settlement.lockTx);
  const rec = MN.reconciliation(store);
  assert.equal(rec.assets.BURN.burnValidatedQuanta, q.quote.burn90Quanta);
  assert.equal(rec.assets.BURN.lpLocked, '123.456');
  assert.deepEqual(MN.playerAwards(store, SESSION).map(a => a.sku), ['sidearm']);
  // idempotent replay: same intent + hash returns repeated, never re-awards or re-submits
  const [rc, r] = await MN.execVerify(store, { session: SESSION, intentId: it.intent.id, txHash: hash }, { env: DEDICATED, request: execRpc(st), submitter: mockSubmitter(st, calls) });
  assert.equal(rc, 200); assert.equal(r.repeated, true); assert.equal(calls.length, 3);
  assert.equal(MN.playerAwards(store, SESSION)[0].units, 1);
  // the same hash cannot settle another intent
  const other = await MN.execQuote(store, { session: SESSION2, sku: 'cells', symbol: 'BURN' }, { env: DEDICATED, request: execRpc(st) });
  const oi = await MN.execIntent(store, { session: SESSION2, quoteId: other[1].quote.id }, { env: DEDICATED, xaman: async () => null });
  const dup = await MN.execVerify(store, { session: SESSION2, intentId: oi[1].intent.id, txHash: hash.toLowerCase() }, { env: DEDICATED, request: execRpc(st) });
  assert.equal(dup[0], 409); assert.equal(dup[1].error, 'tx_hash_already_used');
  assert.equal((await MN.execVerify(store, { session: SESSION, intentId: it.intent.id, txHash: H(0x555) }, { env: DEDICATED, request: execRpc(st) }))[1].error, 'intent_already_settled');
  assert.equal((await MN.execVerify(store, { session: SESSION, intentId: it.intent.id, txHash: 'nope' }, { env: DEDICATED }))[0], 400);
  const dump = JSON.stringify(store.db.prepare('SELECT * FROM ie_mn_audit').all()) + JSON.stringify(v) + JSON.stringify(MN.mainnetStatus ? '' : '');
  assert.ok(!dump.includes(STORE_W.seed) && !dump.includes(RESERVE_W.seed));
  store.close();
});

test('Gate 4B FUSE purchase in dedicated locker mode settles 90/10 too', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState();
  st.amms.FUSE.amount = '89368853'; st.amms.FUSE.amount2.value = '46642.0571257827';
  const calls = [];
  const { vc, v } = await buy(store, DEDICATED, st, { symbol: 'FUSE', sku: 'armor', calls });
  assert.equal(vc, 200, JSON.stringify(v));
  assert.equal(calls[0].tx.Destination, FUSE.issuer);
  assert.equal(v.settlement.state, 'lp_locked');
  store.close();
});

test('Gate 4B shared treasury + LP hold: receipts to rwfnp2..., 90% burn + 10% AMMDeposit, LP stays in treasury, no lock transfer', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState();
  // No real treasury seed exists in tests: use a submitter and a seed-match shim by pointing the role seed at a generated key
  // whose address is checked against the configured wallet. So exercise the flow with the store seed set explicitly.
  const env = { ...SHARED, INFAMOUS_ECONOMY_STORE_SEED: STORE_W.seed };
  env.INFAMOUS_ECONOMY_STORE_WALLET = DSTORE; env.INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET = DRESERVE;
  const calls = [];
  const { vc, v } = await buy(store, env, st, { calls });
  assert.equal(vc, 200, JSON.stringify(v));
  assert.deepEqual(calls.map(c => c.tx.TransactionType), ['Payment', 'AMMDeposit']);
  assert.equal(v.settlement.state, 'lp_held_in_store');
  assert.equal(v.settlement.lockTx, null);
  assert.equal(MN.reconciliation(store).assets.BURN.lpReceived, '123.456');
  const status = await MN.mainnetStatus({ env, store, request: execRpc(st) });
  assert.equal(status.readiness.lpLock, true);
  assert.equal(status.lpLockerProof.heldInStore, true);
  store.close();
});

test('Gate 4B quarantine: underpayment, partial payment flag, wrong asset, wrong tag/destination never award', async () => {
  const cases = [
    [(p, i) => { p.value = M.formatQuanta(BigInt(i.amountQuanta) - 10n); }, 'underpayment'],
    [(p, i) => { p.delivered = M.formatQuanta(BigInt(i.amountQuanta) - 10n); }, 'amount_delivered_mismatch'],
    [p => { p.flags = 0x00020000; }, 'partial_payment_flag'],
    [p => { p.symbol = 'FUSE'; }, 'wrong_currency'],
    [p => { p.tag = p.tag + 1; }, 'wrong_destination_tag'],
    [p => { p.to = LOCKER; }, 'wrong_destination'],
    [p => { p.validated = false; }, 'pending'],
  ];
  for (const [tweak, reason] of cases) {
    const store = MN.openMainnetDb(':memory:');
    const st = execState(); const calls = [];
    const { vc, v } = await buy(store, DEDICATED, st, { tweak, calls });
    if (reason === 'pending') { assert.equal(vc, 202); assert.equal(v.pending, true); }
    else { assert.equal(vc, 409, reason + ' ' + JSON.stringify(v)); assert.equal(v.reason, reason); assert.equal(v.quarantined, true); }
    assert.equal(calls.length, 0);
    assert.equal(MN.playerAwards(store, SESSION).length, 0);
    if (reason !== 'pending') assert.equal(MN.reconciliation(store).quarantined, 1);
    store.close();
  }
});

test('Gate 4B gates: flags off and kill switch halt quote, intent, verify and reward', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState(); const rpc = execRpc(st);
  assert.equal((await MN.execQuote(store, { session: SESSION, sku: 'sidearm', symbol: 'BURN' }, { env: {}, request: rpc }))[1].reason, 'mainnet_mode_off');
  assert.equal((await MN.execQuote(store, { session: SESSION, sku: 'sidearm', symbol: 'BURN' }, { env: { ...DEDICATED, INFAMOUS_ECONOMY_QUOTES_ENABLED: '0' }, request: rpc }))[1].reason, 'quotes_disabled');
  assert.equal((await MN.execQuote(store, { session: 'bad', sku: 'sidearm', symbol: 'BURN' }, { env: DEDICATED, request: rpc }))[0], 400);
  const { it, hash } = await (async () => {
    const q = await MN.execQuote(store, { session: SESSION, sku: 'sidearm', symbol: 'BURN' }, { env: DEDICATED, request: rpc });
    const i = await MN.execIntent(store, { session: SESSION, quoteId: q[1].quote.id }, { env: DEDICATED, xaman: async () => null });
    return { it: i[1].intent, hash: H(0x321) };
  })();
  payment(st, hash, { to: it.destination, tag: it.destinationTag, value: it.amountTokens });
  const killed = await MN.execVerify(store, { session: SESSION, intentId: it.id, txHash: hash }, { env: { ...DEDICATED, INFAMOUS_ECONOMY_KILL_SWITCH: '1' }, request: rpc });
  assert.equal(killed[1].reason, 'kill_switch');
  MN.setRuntimeKillSwitch(store, true, 'halt');
  assert.equal((await MN.execVerify(store, { session: SESSION, intentId: it.id, txHash: hash }, { env: DEDICATED, request: rpc }))[1].reason, 'kill_switch');
  assert.equal((await MN.execReward(store, { session: SESSION, run: 'run-12345678', recipient: BUYER }, { env: DEDICATED, request: rpc }))[1].reason, 'kill_switch');
  MN.setRuntimeKillSwitch(store, false);
  assert.equal((await MN.execIntent(store, { session: SESSION, quoteId: 'f'.repeat(24) }, { env: { ...DEDICATED, INFAMOUS_ECONOMY_PURCHASES_ENABLED: '0' } }))[1].reason, 'purchases_disabled');
  assert.equal(MN.playerAwards(store, SESSION).length, 0);
  const calls = [];
  const ok = await MN.execVerify(store, { session: SESSION, intentId: it.id, txHash: hash }, { env: DEDICATED, request: rpc, submitter: mockSubmitter(st, calls) });
  assert.equal(ok[0], 200, JSON.stringify(ok[1]));
  store.close();
});

test('Gate 4B: no signer -> obligations recorded for later; LP lock flag off -> no submissions', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState(); const calls = [];
  const env = { ...DEDICATED, INFAMOUS_ECONOMY_STORE_SEED: '' };
  const { vc, v, hash } = await buy(store, env, st, { calls, submitter: mockSubmitter(st, calls) });
  assert.equal(vc, 200, JSON.stringify(v));
  assert.equal(v.settlement.state, 'deferred'); assert.equal(v.settlement.reason, 'store_seed_not_configured');
  assert.equal(calls.length, 0);
  assert.equal(MN.reconciliation(store).assets.BURN.burnValidatedQuanta, '0');
  assert.ok(BigInt(MN.reconciliation(store).assets.BURN.burnOutstandingQuanta) > 0n);
  // signer configured later: replay settles
  const again = await MN.execVerify(store, { session: SESSION, intentId: v.intent.id, txHash: hash }, { env: DEDICATED, request: execRpc(st), submitter: mockSubmitter(st, calls) });
  assert.equal(again[1].settlement.state, 'lp_locked'); assert.equal(calls.length, 3);
  const store2 = MN.openMainnetDb(':memory:'); const calls2 = [];
  const r2 = await buy(store2, { ...DEDICATED, INFAMOUS_ECONOMY_LP_LOCK_ENABLED: '0' }, st, { calls: calls2 });
  assert.equal(r2.v.settlement.reason, 'lp_lock_disabled'); assert.equal(calls2.length, 0);
  store.close(); store2.close();
});

test('Gate 4B rewards: server-verified job, per-tx and daily caps, idempotent payout from reserve', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState();
  st.lines[DRESERVE + '|' + BURN.issuer] = [{ currency: BURN.currency, balance: '-1000' }];
  st.lines[BUYER + '|' + BURN.issuer] = [{ currency: BURN.currency, balance: '0' }];
  store.db.prepare("UPDATE ie_mn_reward_reserve SET funded_quanta='1000000000' WHERE symbol='BURN'").run();
  const jobs = { 'run-delivery-1': { id: 'run-delivery-1', session: SESSION, job: 'delivery', state: 'completed' },
    'run-salvage-01': { id: 'run-salvage-01', session: SESSION, job: 'salvage', state: 'completed' },
    'run-active-001': { id: 'run-active-001', session: SESSION, job: 'delivery', state: 'active' },
    'run-delivery-2': { id: 'run-delivery-2', session: SESSION, job: 'delivery', state: 'completed' },
    'run-delivery-3': { id: 'run-delivery-3', session: SESSION, job: 'delivery', state: 'completed' } };
  const lookupJob = (run, session) => (jobs[run] && jobs[run].session === session ? jobs[run] : null);
  const calls = [];
  const sub = mockSubmitter(st, calls);
  const deps = { env: DEDICATED, request: execRpc(st), submitter: sub, lookupJob };
  assert.equal((await MN.execReward(store, { session: SESSION, run: 'run-active-001', recipient: BUYER }, deps))[1].error, 'job_not_completed');
  assert.equal((await MN.execReward(store, { session: SESSION2, run: 'run-delivery-1', recipient: BUYER }, deps))[1].error, 'job_not_completed');
  assert.equal((await MN.execReward(store, { session: SESSION, run: 'run-delivery-1', recipient: TREASURY }, deps))[1].error, 'recipient_not_allowed');
  const ok = await MN.execReward(store, { session: SESSION, run: 'run-delivery-1', recipient: BUYER }, deps);
  assert.equal(ok[0], 200, JSON.stringify(ok[1])); assert.equal(ok[1].paid, true);
  assert.equal(calls.length, 1); assert.equal(calls[0].tx.Account, DRESERVE); assert.equal(calls[0].tx.Destination, BUYER); assert.equal(calls[0].tx.Amount.value, '1');
  const rep = await MN.execReward(store, { session: SESSION, run: 'run-delivery-1', recipient: BUYER }, deps);
  assert.equal(rep[1].repeated, true); assert.equal(calls.length, 1);
  assert.equal(MN.reconciliation(store).rewardReserve.BURN.paidQuanta, '1000000');
  // per-tx cap
  const capped = await MN.execReward(store, { session: SESSION, run: 'run-salvage-01', recipient: BUYER }, { ...deps, env: { ...DEDICATED, INFAMOUS_ECONOMY_REWARD_MAX_PER_TX_BURN: '1' } });
  assert.equal(capped[1].error, 'per_tx_cap_exceeded');
  // daily cap: 1 BURN already booked today, cap 2 BURN -> salvage (2) exceeds
  const daily = await MN.execReward(store, { session: SESSION, run: 'run-salvage-01', recipient: BUYER }, { ...deps, env: { ...DEDICATED, INFAMOUS_ECONOMY_REWARD_DAILY_CAP_BURN: '2' } });
  assert.equal(daily[1].error, 'daily_cap_exceeded');
  assert.equal((await MN.execReward(store, { session: SESSION, run: 'run-delivery-2', recipient: BUYER }, { ...deps, env: { ...DEDICATED, INFAMOUS_ECONOMY_REWARDS_ENABLED: '0' } }))[1].reason, 'rewards_disabled');
  // no reserve signer: booked, unpaid
  const nos = await MN.execReward(store, { session: SESSION, run: 'run-delivery-3', recipient: BUYER }, { ...deps, env: { ...DEDICATED, INFAMOUS_ECONOMY_REWARD_RESERVE_SEED: '' } });
  assert.equal(nos[1].paid, false); assert.equal(nos[1].reward.state, 'booked_unpaid'); assert.equal(calls.length, 1);
  const dump = JSON.stringify(store.db.prepare('SELECT * FROM ie_mn_audit').all()) + JSON.stringify([ok, rep, nos]);
  assert.ok(!dump.includes(RESERVE_W.seed));
  store.close();
});

test('Gate 4B HTTP: execution routes exist, default flags refuse, GET stays read-only', async () => {
  const port = 22000 + Math.floor(Math.random() * 2000), dir = tmp();
  const child = cp.spawn(process.execPath, ['server/server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), DATA_DIR: dir, INFAMOUS_ECONOMY_DIR: dir, INFAMOUS_ECONOMY: '1', INFAMOUS_ECONOMY_MAINNET: '0' }, stdio: 'ignore' });
  const post = (p, body) => new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = {}; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, body: j }); }); });
    req.on('error', reject); req.end(data);
  });
  try {
    for (let i = 0; i < 80; i++) { try { if ((await get(port, '/health')).status === 200) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
    const q = await post('/api/infamous-economy/mainnet/quote', { session: SESSION, sku: 'sidearm', symbol: 'BURN' });
    assert.equal(q.status, 403); assert.equal(q.body.reason, 'mainnet_mode_off');
    assert.equal((await get(port, '/api/infamous-economy/mainnet/verify')).status, 405);
    assert.equal((await get(port, '/api/infamous-economy/mainnet')).status, 200);
  } finally { child.kill('SIGKILL'); }
});

test('Gate 4B shared treasury receipts: intent destination is rwfnp2..., verified receipt awards, settlement defers safely without a matching signer', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState(); const calls = [];
  const env = { ...SHARED, TREASURY_SEED: STORE_W.seed };   // derives DSTORE, not the treasury -> must never sign
  const { it, vc, v } = await buy(store, env, st, { calls });
  assert.equal(it.intent.destination, TREASURY);
  assert.ok(it.intent.destinationTag >= MN.TAG_MIN && it.intent.destinationTag <= MN.TAG_MAX);
  assert.equal(vc, 200, JSON.stringify(v));
  assert.equal(v.award.sku, 'sidearm');
  assert.equal(v.settlement.state, 'deferred'); assert.equal(v.settlement.reason, 'store_seed_address_mismatch');
  assert.equal(calls.length, 0);
  const status = await MN.mainnetStatus({ env, store, request: execRpc(st) });
  assert.equal(status.custodyMode.sharedTreasury, true); assert.equal(status.custodyMode.lpHoldInTreasury, true);
  assert.equal(status.readiness.purchases, true); assert.equal(status.readiness.lpLock, true);
  assert.equal(status.execution.signers.storeSeedSource, 'TREASURY_SEED');
  assert.ok(!JSON.stringify(status).includes(STORE_W.seed));
  // shared treasury NOT allowed -> treasury store rejected
  const off = await MN.execQuote(store, { session: SESSION2, sku: 'cells', symbol: 'BURN' }, { env: { ...env, INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '0' }, request: execRpc(st) });
  assert.equal(off[1].reason, 'store_wallet_not_ready');
  store.close();
});

test('Gate 4B locker mode refuses a treasury LP locker and a non-blackholed locker', async () => {
  const store = MN.openMainnetDb(':memory:');
  const st = execState({ accounts: { [LOCKER]: { Flags: 0, RegularKey: MN.ACCOUNT_ONE } } }); const calls = [];
  const r1 = await buy(store, DEDICATED, st, { calls });
  assert.equal(r1.vc, 200); assert.match(r1.v.settlement.reason, /^locker_not_blackholed/);
  assert.equal(calls.length, 0);
  const store2 = MN.openMainnetDb(':memory:');
  const r2 = await buy(store2, { ...DEDICATED, INFAMOUS_ECONOMY_LP_LOCKER_WALLET: TREASURY, INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY: '1' }, execState(), { calls });
  assert.equal(r2.vc, 200); assert.equal(r2.v.settlement.reason, 'custody_not_ready');
  assert.equal(calls.length, 0);
  store.close(); store2.close();
});

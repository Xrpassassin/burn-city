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
  assert.doesNotMatch(src, /\.(sign|submit|autofill)\(|Wallet\.fromSeed|submitAndWait/);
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
  assert.ok((await MN.inspectAsset(mockRpc(wide), 'BURN')).reasons.includes('wide_spread'));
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
  assert.deepEqual(st.execution, { signing: false, submission: false, autoBurn: false, autoLpLock: false, autoPayout: false });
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

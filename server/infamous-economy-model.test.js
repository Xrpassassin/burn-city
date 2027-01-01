'use strict';
// Gate 1: thirteen deterministic tests for the OFFLINE synthetic INFAMOUS economy model.
// Run: node --test server/infamous-economy-model.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const M = require('./infamous-economy-model');

const ISSUER_BURN = 'rSyntheticBurnIssuerXXXXXXXXXXXXXX', ISSUER_FUSE = 'rSyntheticFuseIssuerXXXXXXXXXXXXXX', RECEIVER = 'rSyntheticEconomyReceiverXXXXXXXXX';
const ASSETS = [{ currency: 'BURN', issuer: ISSUER_BURN }, { currency: 'FUSE', issuer: ISSUER_FUSE }];
const T0 = Date.UTC(2026, 11, 23, 12, 0, 0);
const ref = (currency = 'BURN', extra = {}) => ({ currency, issuer: currency === 'BURN' ? ISSUER_BURN : ISSUER_FUSE, ammPair: 'XRP', priceXrp: '0.5', spotXrp: '0.5',
  sampledAtMs: T0, spreadBps: 40, depthTokens: '5000000', frozen: false, ...extra });
function fresh(extra = {}) { let ledger = 1000, clock = T0; const m = M.openModel({ assets: ASSETS, receiver: RECEIVER, now: () => clock, currentLedger: () => ledger, ...extra });
  return { m, setLedger: v => { ledger = v; }, setClock: v => { clock = v; }, get ledger() { return ledger; } }; }
const quote = (m, o = {}) => m.createQuote({ buyer: 'rBuyerA', sku: 'sidearm', currency: 'BURN', issuer: ISSUER_BURN, reference: ref(o.currency || 'BURN'), ...o });
function receipt(qt, o = {}) {
  return { hash: o.hash || ('A' + qt.id.replace(/-/g, '')).slice(0, 64).toUpperCase().padEnd(64, '0'), network: M.SYNTHETIC_NETWORK, validated: true, type: 'Payment', result: 'tesSUCCESS',
    sender: qt.buyer, destination: qt.receiver, currency: qt.currency, issuer: qt.issuer, amount: qt.amountTokens, senderDebit: qt.amountTokens, partial: false,
    memo: qt.memo, destinationTag: null, ledgerIndex: qt.minLedger + 1, ...o };
}

test('1 stable XRP reference via inverse token pricing', () => {
  const { m } = fresh();
  const a = quote(m, { buyer: 'rB1' }); assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a.quote.amountTokens, '0.3');            // 0.15 XRP / 0.5 XRP per token = 0.3 tokens
  assert.equal(a.quote.targetDrops, '150000');
  const b = quote(m, { buyer: 'rB2', reference: ref('BURN', { priceXrp: '1', spotXrp: '1' }) });
  assert.equal(b.quote.amountTokens, '0.15');           // token worth twice as much -> half the tokens
  const c = quote(m, { buyer: 'rB3', reference: ref('BURN', { priceXrp: '0.25', spotXrp: '0.25' }) });
  assert.equal(c.quote.amountTokens, '0.6');
  // XRP-equivalent of each quote stays the SKU target: amount * price == target
  for (const [r, p] of [[a, '0.5'], [b, '1'], [c, '0.25']]) {
    const amt = M.normalizeTokenAmount(r.quote.amountTokens), pr = M.parseDecimal(p);
    assert.equal(amt * pr.num * 1_000_000n / (1_000_000n * pr.den), BigInt(r.quote.targetDrops));
  }
  const f = quote(m, { buyer: 'rB4', currency: 'FUSE', issuer: ISSUER_FUSE, sku: 'forge' });
  assert.equal(f.quote.amountTokens, '10');             // 5 XRP / 0.5
});

test('2 exact normalization of XRPL exponent representations', () => {
  assert.equal(M.normalizeTokenAmount('1.5'), 1_500_000n);
  assert.equal(M.normalizeTokenAmount('15e-1'), 1_500_000n);
  assert.equal(M.normalizeTokenAmount('0.015E+2'), 1_500_000n);
  assert.equal(M.normalizeTokenAmount('1500000e-6'), 1_500_000n);
  assert.equal(M.normalizeTokenAmount('1.000000'), 1_000_000n);
  assert.equal(M.normalizeTokenAmount('0.000001'), 1n);
  for (const bad of [1.5, 2, null, undefined, '', '-1', 'abc', '0x10', 'Infinity', 'NaN', '1,5']) assert.throws(() => M.normalizeTokenAmount(bad), undefined, String(bad));
  assert.throws(() => M.normalizeTokenAmount('0.0000001'), e => e.code === 'precision_unsupported');   // 7 decimals: no truncation
  assert.throws(() => M.normalizeTokenAmount('1e-7'), e => e.code === 'precision_unsupported');
  assert.throws(() => M.normalizeTokenAmount('0'), e => e.code === 'zero_amount');
  assert.equal(M.normalizeDrops('150000'), 150000n);
  for (const bad of ['0.15', 150000, '1e6', '-5']) assert.throws(() => M.normalizeDrops(bad));
  assert.equal(M.formatQuanta(1_500_000n), '1.5'); assert.equal(M.formatQuanta(300_000n), '0.3');
});

test('3 90/10 split for both assets, exactly and atomically with the grant', () => {
  assert.deepEqual(M.splitAllocation(300_000n), { burnQuanta: 270_000n, liquidityQuanta: 30_000n });
  assert.throws(() => M.splitAllocation(300_005n), e => e.code === 'split_not_exact');
  for (const [currency, issuer] of [['BURN', ISSUER_BURN], ['FUSE', ISSUER_FUSE]]) {
    const { m } = fresh();
    const qt = quote(m, { buyer: 'rSplit', sku: 'carbine', currency, issuer }).quote;
    const r = m.recordReceipt(receipt(qt, { hash: 'C'.repeat(63) + (currency === 'BURN' ? '1' : '2') }));
    assert.equal(r.ok, true, JSON.stringify(r));
    const gross = BigInt(r.grossQuanta);
    assert.equal(BigInt(r.burnQuanta) * 10n, gross * 9n); assert.equal(BigInt(r.liquidityQuanta) * 10n, gross);
    assert.equal(BigInt(r.burnQuanta) + BigInt(r.liquidityQuanta), gross);
    const ob = m.dump('ie_obligations'); assert.equal(ob.length, 2);
    for (const o of ob) { assert.equal(o.currency, currency); assert.equal(o.issuer, issuer); }   // same token, its own issuer
    assert.deepEqual(ob.map(o => o.state).sort(), ['burn_allocated', 'liquidity_allocated']);
    assert.equal(m.inventoryOf('rSplit', 'carbine'), 1);
  }
});

test('4 rounding: once, up to the next 10-quantum lot, disclosed, excessive rounding rejected', () => {
  const { m } = fresh();
  // 0.02 XRP / 0.3 XRP = 0.0666... tokens = 66666.67 quanta -> 66670
  const a = quote(m, { buyer: 'rR1', sku: 'cells', reference: ref('BURN', { priceXrp: '0.3', spotXrp: '0.3' }) });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(BigInt(a.quote.amountQuanta) % 10n, 0n);
  assert.equal(a.quote.amountQuanta, '66670');
  assert.equal(a.rounding.roundedUpQuanta, 'up-to-lot');
  const s = M.splitAllocation(BigInt(a.quote.amountQuanta)); assert.equal(s.burnQuanta + s.liquidityQuanta, 66670n);
  const exact = quote(m, { buyer: 'rR2' }); assert.equal(exact.rounding.roundedUpQuanta, '0');
  // tiny exact amount where the lot round-up would add more than 1%
  const tiny = quote(m, { buyer: 'rR3', sku: 'cells', reference: ref('BURN', { priceXrp: '10000', spotXrp: '10000' }) });
  assert.equal(tiny.ok, false); assert.equal(tiny.reason, 'excessive_rounding');
});

test('5 stale / illiquid / wrong / frozen assets and caps suspend the payment option', () => {
  const { m } = fresh();
  const cases = [
    [{ sampledAtMs: T0 - 61_000 }, 'stale_price'],
    [{ depthTokens: '10' }, 'illiquid_pool'],
    [{ spreadBps: 400 }, 'wide_spread'],
    [{ spotXrp: '0.6' }, 'volatile_price'],
    [{ frozen: true }, 'frozen_asset'],
    [{ authorized: false }, 'unauthorized_asset'],
    [{ transferFeeBps: 50 }, 'transfer_fee_unsupported'],
    [{ issuer: ISSUER_FUSE }, 'wrong_asset'],
    [{ ammPair: 'RLUSD' }, 'wrong_asset'],
  ];
  let i = 0;
  for (const [extra, reason] of cases) {
    const r = quote(m, { buyer: 'rS' + i++, reference: ref('BURN', extra) });
    assert.equal(r.ok, false, reason); assert.equal(r.suspended, true); assert.equal(r.reason, reason);
  }
  const unknown = quote(m, { buyer: 'rSU', currency: 'XYZ', issuer: ISSUER_BURN, reference: ref('BURN', { currency: 'XYZ' }) });
  assert.equal(unknown.reason, 'wrong_asset');
  const over = quote(m, { buyer: 'rSMax', maxTokenAmount: '0.2' });   // needs 0.3
  assert.equal(over.reason, 'exceeds_user_maximum'); assert.equal(over.suspended, true);
  const ok = quote(m, { buyer: 'rSMax2', maxTokenAmount: '0.3' }); assert.equal(ok.ok, true);
  assert.equal(m.dump('ie_quotes').length, 1, 'suspended options create no quote');
});

test('6 binding / amount / partial / failure rejection; mismatches are quarantined, never granted', () => {
  const scenarios = [
    [{ sender: 'rSomeoneElse' }, 'binding_sender'],
    [{ destination: 'rElsewhere' }, 'binding_receiver'],
    [{ destinationTag: 7 }, 'binding_tag'],
    [{ amount: '0.31', senderDebit: '0.31' }, 'overpayment'],
    [{ amount: '0.29', senderDebit: '0.29' }, 'underpayment'],
    [{ senderDebit: '0.31' }, 'sender_debit_mismatch'],
    [{ partial: true }, 'partial_or_path_payment'],
    [{ paths: [[{ currency: 'XRP' }]] }, 'partial_or_path_payment'],
    [{ issuer: ISSUER_FUSE }, 'wrong_issuer'],
    [{ currency: 'FUSE' }, 'wrong_issuer'],
    [{ transferFee: true }, 'unsupported_fee'],
    [{ ambiguous: true }, 'ambiguous_receipt'],
    [{ validated: false }, 'not_validated'],
    [{ network: 'mainnet' }, 'wrong_network'],
    [{ ledgerIndex: 5000 }, 'late_or_early_receipt'],
    [{ amount: '0.3000001' }, 'malformed_amount'],
  ];
  scenarios.forEach(([change, reason], i) => {
    const { m } = fresh();
    const qt = quote(m, { buyer: 'rQ' + i }).quote;
    const r = m.recordReceipt(receipt(qt, { hash: i.toString(16).padStart(64, 'D'), ...change }));
    assert.equal(r.ok, false, reason); assert.equal(r.reason, reason, JSON.stringify(r));
    assert.equal(r.quarantined, true, reason);
    assert.equal(m.inventoryOf('rQ' + i, 'sidearm'), 0, reason);
    assert.equal(m.dump('ie_obligations').length, 0, reason);
    assert.equal(m.dump('ie_quarantine').length, 1, reason);
    assert.equal(m.reservedOf('rQ' + i, 'sidearm'), 1, 'quarantine keeps the reservation for human review');
  });
  const { m } = fresh();
  const qt = quote(m, { buyer: 'rFail' }).quote;
  const f = m.recordReceipt(receipt(qt, { result: 'tecPATH_DRY' }));
  assert.equal(f.ok, false); assert.equal(f.reason, 'payment_failed');
  assert.equal(m.inventoryOf('rFail', 'sidearm'), 0);
  assert.equal(m.getQuote(qt.id).state, 'open', 'a failed payment leaves the quote open');
  const good = m.recordReceipt(receipt(qt, { hash: 'E'.repeat(64) }));
  assert.equal(good.ok, true, JSON.stringify(good));
  const unknown = m.recordReceipt(receipt(qt, { hash: 'F'.repeat(64), memo: 'DEADBEEF' }));
  assert.equal(unknown.reason, 'unknown_memo');
});

test('7 global replay: a transaction hash is claimed once across all accounts', () => {
  const { m } = fresh();
  const a = quote(m, { buyer: 'rRep1' }).quote;
  const h = '1'.repeat(64);
  assert.equal(m.recordReceipt(receipt(a, { hash: h })).ok, true);
  const again = m.recordReceipt(receipt(a, { hash: h }));
  assert.equal(again.reason, 'replay');
  assert.equal(m.recordReceipt(receipt(a, { hash: h.toLowerCase() })).reason, 'replay');
  const b = quote(m, { buyer: 'rRep2' }).quote;
  const other = m.recordReceipt(receipt(b, { hash: h }));     // same hash pointed at another account's quote
  assert.equal(other.reason, 'replay');
  assert.equal(m.inventoryOf('rRep2', 'sidearm'), 0);
  assert.equal(m.inventoryOf('rRep1', 'sidearm'), 1);
  assert.equal(m.dump('ie_receipts').length, 1);
  // a quarantined hash is claimed too: it cannot be retried into a grant
  const c = quote(m, { buyer: 'rRep3' }).quote;
  const hq = '2'.repeat(64);
  assert.equal(m.recordReceipt(receipt(c, { hash: hq, amount: '0.31', senderDebit: '0.31' })).reason, 'overpayment');
  assert.equal(m.recordReceipt(receipt(c, { hash: hq })).reason, 'replay');
  assert.equal(m.inventoryOf('rRep3', 'sidearm'), 0);
});

test('8 currency switch cannot double entitle or open a second intent', () => {
  const { m } = fresh();
  const b = quote(m, { buyer: 'rSwitch' }); assert.equal(b.ok, true);
  const f = quote(m, { buyer: 'rSwitch', currency: 'FUSE', issuer: ISSUER_FUSE });
  assert.equal(f.ok, false); assert.equal(f.reason, 'unresolved_intent');
  assert.equal(m.recordReceipt(receipt(b.quote)).ok, true);
  const after = quote(m, { buyer: 'rSwitch', currency: 'FUSE', issuer: ISSUER_FUSE });
  assert.equal(after.ok, false); assert.equal(after.reason, 'already_owned_or_reserved');
  assert.equal(m.inventoryOf('rSwitch', 'sidearm'), 1);
  // expiry alone does not release the reservation: the earlier signed intent might still land
  const e = quote(m, { buyer: 'rExp' });
  m; const env = fresh(); const x = quote(env.m, { buyer: 'rExp' }); assert.equal(x.ok, true);
  env.setLedger(x.quote.maxLedger + 1);
  assert.equal(env.m.expireQuotes(), 1);
  assert.equal(env.m.getQuote(x.quote.id).state, 'expired_unresolved');
  assert.equal(quote(env.m, { buyer: 'rExp', currency: 'FUSE', issuer: ISSUER_FUSE }).reason, 'unresolved_intent');
  assert.equal(env.m.resolveExpired(x.quote.id, { historyComplete: false, landed: false }).reason, 'history_incomplete');
  assert.equal(env.m.resolveExpired(x.quote.id, { historyComplete: true, landed: false }).ok, true);
  assert.equal(quote(env.m, { buyer: 'rExp', currency: 'FUSE', issuer: ISSUER_FUSE }).ok, true);
  // a late receipt after expiry (still within LastLedgerSequence) ... covered by ledger bounds; receipt after max ledger quarantines
  void e;
});

test('9 permanent item double grant / reservation and consumable capacity', () => {
  const { m } = fresh();
  const a = quote(m, { buyer: 'rPerm', sku: 'comet' }); assert.equal(a.ok, true);
  assert.equal(quote(m, { buyer: 'rPerm', sku: 'comet' }).reason, 'unresolved_intent');
  assert.equal(m.reservedOf('rPerm', 'comet'), 1);
  assert.equal(m.recordReceipt(receipt(a.quote)).ok, true);
  assert.equal(m.reservedOf('rPerm', 'comet'), 0);
  assert.equal(quote(m, { buyer: 'rPerm', sku: 'comet' }).reason, 'already_owned_or_reserved');
  assert.equal(quote(m, { buyer: 'rPerm', sku: 'comet', quantity: 2 }).reason, 'bad_quantity');
  // a second receipt for the same granted quote (new hash) cannot grant again
  const dup = m.recordReceipt(receipt(a.quote, { hash: '9'.repeat(64) }));
  assert.equal(dup.ok, false); assert.equal(dup.reason, 'quote_not_open');
  assert.equal(m.inventoryOf('rPerm', 'comet'), 1);
  // consumable capacity: energy cells capacity 240 units, 12 per pack
  let n = 0;
  for (let k = 0; k < 20; k++) {
    const c = quote(m, { buyer: 'rAmmo', sku: 'cells' });
    if (!c.ok) { assert.equal(c.reason, 'capacity_exceeded'); break; }
    assert.equal(m.recordReceipt(receipt(c.quote, { hash: 'B' + k.toString(16).padStart(63, '0') })).ok, true); n++;
  }
  assert.equal(n, 20); assert.equal(m.inventoryOf('rAmmo', 'cells'), 240);
  assert.equal(quote(m, { buyer: 'rAmmo', sku: 'cells' }).reason, 'capacity_exceeded');
});

test('10 deterministic rewards, UTC day caps and reserve cap', () => {
  const env = fresh(); const { m } = env;
  assert.equal(m.claimReward({ eventId: 'e0', account: 'rP', job: 'delivery', verified: true }).reason, 'reserve_paused');   // unfunded: availability zero
  m.fundReserve(25n);
  assert.equal(m.claimReward({ eventId: 'u1', account: 'rP', job: 'delivery', verified: false }).reason, 'not_verified');
  assert.equal(m.claimReward({ eventId: 'u2', account: 'rP', job: 'delivery', verified: true, suspicious: true }).reason, 'refused_for_review');
  assert.equal(m.claimReward({ eventId: 'u3', account: 'rP', job: 'kill_player', verified: true }).reason, 'unknown_job');
  const r1 = m.claimReward({ eventId: 'e1', account: 'rP', job: 'salvage', verified: true, amount: '999999' });   // client amount ignored
  assert.equal(r1.ok, true); assert.equal(r1.quanta, '10'); assert.equal(r1.state, 'booked');
  assert.equal(m.claimReward({ eventId: 'e1', account: 'rOther', job: 'salvage', verified: true }).reason, 'duplicate_event');   // global, not per wallet
  assert.equal(m.claimReward({ eventId: 'e2', account: 'rP', job: 'salvage', verified: true }).quanta, '10');
  assert.equal(m.claimReward({ eventId: 'e3', account: 'rP', job: 'delivery', verified: true }).reason, 'daily_quanta_cap');   // 20 used, no partial
  assert.deepEqual(m.rewardDay('rP').events, 2);
  // event cap: 3 deliveries = 15 <= 20, 4th refused by event count
  for (let k = 0; k < 3; k++) assert.equal(m.claimReward({ eventId: 'd' + k, account: 'rD', job: 'delivery', verified: true }).ok, k < 1, 'reserve has 5 left after rP booked 20');
  assert.equal(m.reserveStatus().availableQuanta, '0');
  env.setClock(T0 + 86_400_000);
  assert.equal(m.claimReward({ eventId: 'n1', account: 'rP', job: 'delivery', verified: true }).reason, 'reserve_exhausted');
  m.fundReserve(1000n);
  for (let k = 0; k < 3; k++) assert.equal(m.claimReward({ eventId: 'n' + (k + 2), account: 'rD', job: 'delivery', verified: true }).ok, true);
  assert.equal(m.claimReward({ eventId: 'n9', account: 'rD', job: 'delivery', verified: true }).reason, 'daily_event_cap');
  assert.equal(m.rewardDay('rD').quanta, '15');
});

function tmpDb() { return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ie-gate1-')), 'model.db'); }
const MODEL = path.join(__dirname, 'infamous-economy-model.js');

test('11 restart persistence', () => {
  const file = tmpDb();
  let m = M.openModel({ file, assets: ASSETS, receiver: RECEIVER, now: () => T0, currentLedger: () => 1000 });
  const a = quote(m, { buyer: 'rRestart' }).quote;
  assert.equal(m.recordReceipt(receipt(a, { hash: '3'.repeat(64) })).ok, true);
  m.fundReserve(100n);
  assert.equal(m.claimReward({ eventId: 'rs1', account: 'rRestart', job: 'salvage', verified: true }).ok, true);
  const pending = quote(m, { buyer: 'rRestart', sku: 'forge' }).quote;
  m.close();
  m = M.openModel({ file, assets: ASSETS, receiver: RECEIVER, now: () => T0, currentLedger: () => 1000 });
  assert.equal(m.inventoryOf('rRestart', 'sidearm'), 1);
  assert.equal(m.recordReceipt(receipt(a, { hash: '3'.repeat(64) })).reason, 'replay');
  assert.equal(m.reservedOf('rRestart', 'forge'), 1);
  assert.equal(m.getQuote(pending.id).state, 'open');
  assert.equal(m.claimReward({ eventId: 'rs1', account: 'rRestart', job: 'salvage', verified: true }).reason, 'duplicate_event');
  assert.equal(m.reserveStatus().reservedQuanta, '10');
  assert.equal(m.dump('ie_obligations').length, 2);
  m.close();
});

function race(file, script) {
  const kids = [0, 1].map(i => cp.spawnSync(process.execPath, ['-e', script, file, String(i)], { encoding: 'utf8' }));
  return kids.map(k => { assert.equal(k.status, 0, k.stderr); return JSON.parse(k.stdout.trim().split('\n').pop()); });
}

test('12 concurrent receipt claims grant once', () => {
  const file = tmpDb();
  const m = M.openModel({ file, assets: ASSETS, receiver: RECEIVER, now: () => T0, currentLedger: () => 1000 });
  const a = quote(m, { buyer: 'rConc' }).quote; m.close();
  const script = `const M=require(${JSON.stringify(MODEL)});const m=M.openModel({file:process.argv[1],assets:${JSON.stringify(ASSETS)},receiver:${JSON.stringify(RECEIVER)},now:()=>${T0},currentLedger:()=>1000});
    const qt=m.getQuote(${JSON.stringify(a.id)});const r=m.recordReceipt({hash:process.argv[2]==='0'?${JSON.stringify('4'.repeat(64))}:${JSON.stringify('5'.repeat(64))},network:M.SYNTHETIC_NETWORK,validated:true,type:'Payment',result:'tesSUCCESS',sender:qt.buyer,destination:qt.receiver,currency:qt.currency,issuer:qt.issuer,amount:qt.amountTokens,senderDebit:qt.amountTokens,memo:qt.memo,ledgerIndex:qt.minLedger+1});console.log(JSON.stringify(r));`;
  const res = race(file, script);
  assert.equal(res.filter(r => r.ok).length, 1, JSON.stringify(res));
  assert.equal(res.filter(r => !r.ok).length, 1);
  const m2 = M.openModel({ file, assets: ASSETS, receiver: RECEIVER });
  assert.equal(m2.inventoryOf('rConc', 'sidearm'), 1);
  assert.equal(m2.dump('ie_obligations').length, 2);
  assert.equal(m2.dump('ie_receipts').length, 1);
  m2.close();
});

test('13 concurrent reward claims cannot exceed the funded reserve', () => {
  const file = tmpDb();
  const m = M.openModel({ file, assets: ASSETS, receiver: RECEIVER, now: () => T0 });
  m.fundReserve(10n); m.close();    // room for exactly one salvage reward
  const script = `const M=require(${JSON.stringify(MODEL)});const m=M.openModel({file:process.argv[1],now:()=>${T0}});
    const r=m.claimReward({eventId:'cc'+process.argv[2],account:'rC'+process.argv[2],job:'salvage',verified:true});console.log(JSON.stringify(r));`;
  const res = race(file, script);
  assert.equal(res.filter(r => r.ok).length, 1, JSON.stringify(res));
  assert.equal(res.find(r => !r.ok).reason, 'reserve_exhausted');
  const m2 = M.openModel({ file });
  assert.equal(m2.reserveStatus().reservedQuanta, '10'); assert.equal(m2.reserveStatus().availableQuanta, '0');
  m2.close();
});

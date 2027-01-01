'use strict';
// Deterministic Joey Wallet contract tests: mocked XRPL lookups, in-memory SQLite, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const xrpl = require('xrpl'), keypairs = require('ripple-keypairs');
const Joey = require('./joey-wallet');

const ORIGIN = 'https://burn-city-game.fly.dev';
const TREASURY = 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
const hex = s => Buffer.from(s, 'utf8').toString('hex').toUpperCase();
const H = n => n.toString(16).toUpperCase().padStart(64, '0');
const rippleDate = ms => Math.floor(ms / 1000) - 946684800;

function harness({ network = 'mainnet', env = {} } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE estate_sale_reservations(reservation_id TEXT PRIMARY KEY, property_id TEXT, buyer TEXT, price_drops INTEGER, status TEXT, created_at INTEGER, expires_at INTEGER, payment_tx TEXT)');
  db.exec('CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY, acct TEXT, purchase_tx TEXT)');
  const clock = { t: Date.now() };
  const ledger = new Map();
  const sessions = [];
  const settled = new Set();
  const lookupState = { error: null };
  const joey = Joey.createJoeyWallet({ db, now: () => clock.t, network, treasury: TREASURY, env, config: { NETWORK: network, DATA_DIR: '/nonexistent' },
    lookupTx: async h => { if (lookupState.error) throw lookupState.error; const tx = ledger.get(h); if (!tx) { const e = new Error('txnNotFound'); e.data = { error: 'txnNotFound' }; throw e; } return structuredClone(tx); },
    issueSession: (acct, ua) => { sessions.push({ acct, ua }); return { token: 'tok.' + acct }; },
    readReservation: id => db.prepare('SELECT * FROM estate_sale_reservations WHERE reservation_id=?').get(id) || null,
    settledElsewhere: h => settled.has(h) });
  return { db, clock, ledger, sessions, settled, lookupState, joey };
}
function caip122(wallet, ch, over = {}) {
  const f = { host: ch.domain, address: wallet.classicAddress, statement: ch.statement, uri: ch.origin, version: '1', chainId: ch.chainId, nonce: ch.nonce, issuedAt: new Date().toISOString(), ...over };
  let m = f.host + ' wants you to sign in with your XRPL account:\n' + f.address + '\n';
  if (f.statement != null) m += '\n' + f.statement + '\n';
  m += '\nURI: ' + f.uri + '\nVersion: ' + f.version + '\nChain ID: ' + f.chainId + '\nNonce: ' + f.nonce + '\nIssued At: ' + f.issuedAt;
  const signature = keypairs.sign(Buffer.from(m, 'utf8').toString('hex'), wallet.privateKey);
  return { mode: 'caip122', address: f.address, publicKey: wallet.publicKey, signature, message: m };
}
function challengeTx(wallet, nonce, over = {}) {
  const tx = { TransactionType: 'Payment', Account: wallet.classicAddress, Destination: wallet.classicAddress, Amount: '1', Fee: '10', Sequence: 0,
    Memos: [{ Memo: { MemoData: hex(JSON.stringify({ wallet: 'joey', challenge: nonce })) } }], ...over };
  const signed = wallet.sign(tx);
  return { mode: 'challenge-v1', address: wallet.classicAddress, signedTx: JSON.stringify(xrpl.decode(signed.tx_blob)), blob: signed.tx_blob };
}

test('config: WalletConnect gated when unconfigured, public project id when set, correct chain ids', () => {
  const off = harness().joey.config();
  assert.equal(off.walletConnect.configured, false); assert.equal(off.walletConnect.projectId, null);
  assert.equal(off.chainId, 'xrpl:0'); assert.equal(off.walletConnect.deeplinkPrefix, 'joey://settings/wc?uri=');
  assert.equal(off.paymentUriSupported, false); assert.equal(off.salesEnabled, false);
  const on = harness({ network: 'testnet', env: { WALLETCONNECT_PROJECT_ID: 'abc12345def' } }).joey.config();
  assert.equal(on.walletConnect.configured, true); assert.equal(on.walletConnect.projectId, 'abc12345def'); assert.equal(on.chainId, 'xrpl:1');
  assert.equal(Joey.walletConnectProjectId({ JOEY_WC_PROJECT_ID: 'bad id!' }), null);
});

test('sign-in: CAIP-122 happy path mints the same kind of session; challenge is single use (replay rejected)', () => {
  const h = harness(), w = xrpl.Wallet.generate();
  const ch = h.joey.startSignIn({ origin: ORIGIN });
  assert.equal(ch.ok, true); assert.match(ch.nonce, /^[0-9a-f]{32}$/); assert.equal(ch.domain, 'burn-city-game.fly.dev');
  const proof = caip122(w, ch, { issuedAt: new Date(h.clock.t).toISOString() });
  const r = h.joey.finishSignIn({ challengeId: ch.challengeId, proof, ua: 'test' });
  assert.equal(r.ok, true); assert.equal(r.account, w.classicAddress); assert.equal(r.token, 'tok.' + w.classicAddress);
  assert.deepEqual(h.sessions, [{ acct: w.classicAddress, ua: 'test' }]);
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof }).reason, 'challenge_used');
});

test('sign-in: secp256k1 keys and messages without a statement verify', () => {
  const h = harness(), w = xrpl.Wallet.generate('ecdsa-secp256k1');
  const ch = h.joey.startSignIn({ origin: 'http://localhost:8080' });
  const r = h.joey.finishSignIn({ challengeId: ch.challengeId, proof: caip122(w, ch, { statement: null, issuedAt: new Date(h.clock.t).toISOString() }) });
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('sign-in: challenge-v1 (Ledger / Joey mobile) verifies by signature; JSON and blob forms', () => {
  const h = harness(), w = xrpl.Wallet.generate();
  for (const form of ['json', 'blob']) {
    const ch = h.joey.startSignIn({ origin: ORIGIN });
    const p = challengeTx(w, ch.nonce);
    const r = h.joey.finishSignIn({ challengeId: ch.challengeId, proof: { mode: 'challenge-v1', address: p.address, signedTx: form === 'blob' ? p.blob : p.signedTx } });
    assert.equal(r.ok, true, form + ' ' + JSON.stringify(r)); assert.equal(r.mode, 'challenge-v1');
  }
});

test('sign-in: rejects wrong nonce, other site, wrong network, tampered signature, key/address mismatch', () => {
  const h = harness(), w = xrpl.Wallet.generate(), other = xrpl.Wallet.generate();
  const attempt = (over, mutate) => { const ch = h.joey.startSignIn({ origin: ORIGIN }); const p = caip122(w, ch, { issuedAt: new Date(h.clock.t).toISOString(), ...over }); mutate?.(p); return h.joey.finishSignIn({ challengeId: ch.challengeId, proof: p }).reason; };
  assert.equal(attempt({ nonce: 'f'.repeat(32) }), 'nonce_mismatch');
  assert.equal(attempt({ host: 'evil.example', uri: 'https://evil.example' }), 'domain_mismatch');
  assert.equal(attempt({ uri: 'https://evil.example' }), 'uri_mismatch');
  assert.equal(attempt({ chainId: 'xrpl:1' }), 'wrong_network');
  assert.equal(attempt({}, p => { p.signature = p.signature.slice(0, -2) + (p.signature.endsWith('00') ? '01' : '00'); }), 'invalid_signature');
  assert.equal(attempt({}, p => { p.message = p.message.replace('Sign in to BURN City', 'Sign in to Other City'); }), 'invalid_signature');
  assert.equal(attempt({}, p => { p.publicKey = other.publicKey; }), 'public_key_mismatch');
  assert.equal(attempt({}, p => { p.address = other.classicAddress; }), 'address_mismatch');
  assert.equal(attempt({ issuedAt: new Date(h.clock.t - 3600e3).toISOString() }), 'issued_at_out_of_range');
  assert.equal(h.sessions.length, 0);
});

test('sign-in: challenge-v1 rejects wrong challenge memo, submittable sequence, and foreign signer', () => {
  const h = harness(), w = xrpl.Wallet.generate(), other = xrpl.Wallet.generate();
  let ch = h.joey.startSignIn({ origin: ORIGIN });
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: challengeTx(w, 'deadbeef') }).reason, 'challenge_memo_mismatch');
  ch = h.joey.startSignIn({ origin: ORIGIN });
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: challengeTx(w, ch.nonce, { Sequence: 5 }) }).reason, 'not_a_challenge_transaction');
  ch = h.joey.startSignIn({ origin: ORIGIN });
  const p = challengeTx(w, ch.nonce);
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: { ...p, address: other.classicAddress } }).reason, 'address_mismatch');
  const tampered = JSON.parse(p.signedTx); tampered.TxnSignature = tampered.TxnSignature.slice(0, -2) + (tampered.TxnSignature.endsWith('00') ? '01' : '00');
  ch = h.joey.startSignIn({ origin: ORIGIN });
  const p2 = challengeTx(w, ch.nonce); const t2 = JSON.parse(p2.signedTx); t2.TxnSignature = t2.TxnSignature.slice(0, -2) + (t2.TxnSignature.endsWith('00') ? '01' : '00');
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: { mode: 'challenge-v1', signedTx: JSON.stringify(t2) } }).reason, 'invalid_signature');
});

test('sign-in: expiry, unknown challenge, disallowed origin, and wallet binding', () => {
  const h = harness(), w = xrpl.Wallet.generate(), other = xrpl.Wallet.generate();
  assert.equal(h.joey.startSignIn({ origin: 'https://evil.example' }).error, 'origin_not_allowed');
  assert.equal(h.joey.startSignIn({}).error, 'origin_not_allowed');
  assert.equal(h.joey.finishSignIn({ challengeId: 'JS' + 'a'.repeat(24), proof: {} }).reason, 'unknown_challenge');
  let ch = h.joey.startSignIn({ origin: ORIGIN });
  const proof = caip122(w, ch, { issuedAt: new Date(h.clock.t).toISOString() });
  h.clock.t += 5 * 60e3 + 1;
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof }).reason, 'challenge_expired');
  ch = h.joey.startSignIn({ origin: ORIGIN, expectedAccount: other.classicAddress });
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: caip122(w, ch, { issuedAt: new Date(h.clock.t).toISOString() }) }).reason, 'wallet_binding_mismatch');
  ch = h.joey.startSignIn({ origin: ORIGIN, expectedAccount: w.classicAddress });
  assert.equal(h.joey.finishSignIn({ challengeId: ch.challengeId, proof: caip122(w, ch, { issuedAt: new Date(h.clock.t).toISOString() }) }).ok, true);
});

// ---- payments ----
const RID = 'reservation_joey_0001';
function reserve(h, buyer, over = {}) {
  const t = h.clock.t;
  h.db.prepare('INSERT OR REPLACE INTO estate_sale_reservations VALUES(?,?,?,?,?,?,?,?)').run(RID, 'starter-01', buyer, 75_000_000, 'reserved', t, t + 600e3, null);
  for (const [k, v] of Object.entries(over)) h.db.prepare('UPDATE estate_sale_reservations SET ' + k + '=? WHERE reservation_id=?').run(v, RID);
}
function payment(h, buyer, hash, over = {}, metaOver = {}) {
  const tx = { hash, TransactionType: 'Payment', Account: buyer, Destination: TREASURY, Amount: '75000000', date: rippleDate(h.clock.t), ledger_index: 100,
    Memos: [{ Memo: { MemoType: hex('burncity/estates'), MemoData: hex(RID) } }], validated: true,
    meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '75000000', ...metaOver }, ...over };
  h.ledger.set(hash, tx);
  return tx;
}
function intentFor(h, buyer) { reserve(h, buyer); const i = h.joey.createPaymentIntent({ reservationId: RID, buyer }); assert.equal(i.ok, true, JSON.stringify(i)); return i; }

test('payment intent: bound to the buyer reservation, server price/treasury/memo, reused while pending', () => {
  const h = harness(), w = xrpl.Wallet.generate(), other = xrpl.Wallet.generate();
  const i = intentFor(h, w.classicAddress);
  assert.equal(i.payment.destination, TREASURY); assert.equal(i.payment.amountDrops, '75000000'); assert.equal(i.payment.amountXrp, '75');
  assert.equal(i.payment.memoType, 'burncity/estates'); assert.equal(i.payment.memoData, RID); assert.equal(i.payment.txjson.Account, w.classicAddress);
  assert.equal(i.assignsOwnership, false);
  assert.equal(h.joey.createPaymentIntent({ reservationId: RID, buyer: w.classicAddress }).reused, true);
  assert.equal(h.joey.createPaymentIntent({ reservationId: RID, buyer: other.classicAddress }).error, 'reservation_not_found');
  reserve(h, w.classicAddress, { status: 'expired' });
  assert.equal(h.joey.createPaymentIntent({ reservationId: RID, buyer: w.classicAddress }).error, 'reservation_not_active');
});

test('payment verify: happy path XRP, records single use, never assigns ownership; same hash resubmitted = replay', async () => {
  const h = harness(), w = xrpl.Wallet.generate();
  const i = intentFor(h, w.classicAddress);
  payment(h, w.classicAddress, H(1));
  const r = await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(1).toLowerCase() });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.ownershipAssigned, false); assert.equal(r.txHash, H(1));
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(1) })).reason, 'replay');
  assert.equal(h.joey.intentStatus({ intentId: i.intentId, buyer: w.classicAddress }).status, 'verified');
  // same hash across intents
  h.db.prepare("UPDATE joey_payment_intents SET status='pending' WHERE id=?").run(i.intentId);
  const j = h.joey.createPaymentIntent({ reservationId: RID, buyer: w.classicAddress });
  h.db.prepare("UPDATE joey_payment_intents SET status='verified' WHERE id=?").run(i.intentId);
  assert.equal((await h.joey.verifyPayment({ intentId: j.intentId === i.intentId ? i.intentId : j.intentId, buyer: w.classicAddress, txHash: H(1) })).reason, 'replay');
});

test('payment verify: rejects unvalidated, failed, wrong destination, tag, memo, amount, delivered, partial, currency, sender', async () => {
  const cases = [
    ['not_validated_yet', { validated: false }],
    ['payment_not_validated_success', {}, { TransactionResult: 'tecPATH_PARTIAL' }],
    ['payment_not_validated_success', { TransactionType: 'OfferCreate' }],
    ['wrong_destination', { Destination: 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe' }],
    ['unexpected_payment_routing', { DestinationTag: 7 }],
    ['memo_mismatch', { Memos: [{ Memo: { MemoType: hex('burncity/estates'), MemoData: hex('other_reservation_000') } }] }],
    ['memo_mismatch', { Memos: [{ Memo: { MemoType: hex('burncity/shop'), MemoData: hex(RID) } }] }],
    ['memo_mismatch', { Memos: [] }],
    ['payment_amount_mismatch', { Amount: '74000000' }],
    ['payment_amount_mismatch', { Amount: { currency: 'USD', issuer: 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', value: '75' } }],
    ['payment_delivered_amount_mismatch', {}, { delivered_amount: '1000' }],
    ['payment_delivered_amount_mismatch', {}, { delivered_amount: { currency: 'USD', issuer: TREASURY, value: '75' } }],
    ['partial_payment_not_allowed', { Flags: 0x00020000 }],
    ['payment_hash_mismatch', { hash: H(99) }],
  ];
  let n = 10;
  for (const [reason, over, metaOver] of cases) {
    const h = harness(), w = xrpl.Wallet.generate();
    const i = intentFor(h, w.classicAddress);
    const hash = H(n++);
    payment(h, w.classicAddress, hash, over, metaOver);
    const r = await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: hash });
    assert.equal(r.reason, reason, JSON.stringify({ reason, over, metaOver, r }));
    assert.equal(h.db.prepare('SELECT COUNT(*) AS n FROM joey_used_tx').get().n, 0);
  }
  const h = harness(), w = xrpl.Wallet.generate(), other = xrpl.Wallet.generate();
  const i = intentFor(h, w.classicAddress);
  payment(h, other.classicAddress, H(50));
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(50) })).reason, 'wrong_sender');
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: other.classicAddress, txHash: H(50) })).reason, 'intent_not_found');
});

test('payment verify: payment outside reservation window, expiry, settled elsewhere, RPC failure fails closed', async () => {
  let h = harness(), w = xrpl.Wallet.generate();
  let i = intentFor(h, w.classicAddress);
  payment(h, w.classicAddress, H(60), { date: rippleDate(h.clock.t - 3600e3) });
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(60) })).reason, 'payment_outside_reservation_window');

  h = harness(); w = xrpl.Wallet.generate(); i = intentFor(h, w.classicAddress);
  payment(h, w.classicAddress, H(61));
  h.settled.add(H(61));
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(61) })).reason, 'replay');

  h = harness(); w = xrpl.Wallet.generate(); i = intentFor(h, w.classicAddress);
  payment(h, w.classicAddress, H(62));
  h.lookupState.error = new Error('connection lost');
  const down = await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(62) });
  assert.equal(down.ok, false); assert.equal(down.reason, 'verification_unavailable');
  h.lookupState.error = null;
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(63) })).reason, 'tx_not_found');
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: 'nope' })).reason, 'invalid_transaction_hash');

  h.clock.t = i.expiresAt + 1;
  assert.equal((await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: H(62) })).reason, 'intent_expired');
});

test('Joey checks agree with the Xaman Estate verifier on the same ledger responses', async () => {
  const { verifyEstateSalePayment } = require('./estate-sale-payment-verifier');
  const variants = [{}, { validated: false }, { Destination: 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe' }, { DestinationTag: 3 }, { Amount: '1' }, { Flags: 0x20000 },
    { Memos: [] }, { Account: 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe' }];
  let n = 70;
  for (const over of variants) {
    const h = harness(), w = xrpl.Wallet.generate();
    const i = intentFor(h, w.classicAddress);
    const hash = H(n++);
    const tx = payment(h, w.classicAddress, hash, over);
    const reservation = h.db.prepare('SELECT * FROM estate_sale_reservations WHERE reservation_id=?').get(RID);
    let xamanOk = true;
    try { await verifyEstateSalePayment({ request: async () => ({ result: structuredClone(tx) }) }, reservation, { txHash: hash, treasury: TREASURY, now: h.clock.t }); } catch { xamanOk = false; }
    const j = await h.joey.verifyPayment({ intentId: i.intentId, buyer: w.classicAddress, txHash: hash });
    assert.equal(j.ok === true, xamanOk, JSON.stringify({ over, j }));
  }
});

test('Xaman flows remain untouched: Xaman routes and verifier sources are unchanged by Joey wiring', () => {
  const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.ok(server.includes("if (url.pathname === '/api/signin' && req.method === 'POST') { if (!C.XUMM_KEY) return json(res, 200, { xaman: null, error: 'signin_coming_soon' }); return json(res, 200, await Pay.startSignIn()); }"));
  assert.ok(server.includes("if (url.pathname === '/api/signin/finish' && req.method === 'POST') return json(res, 200, await Pay.finishSignIn((await body()).sid, { session: true, ua: req.headers['user-agent'] }));"));
  assert.ok(server.includes("const result = await estateSales.start({ reservationId: String(b?.reservationId || ''), buyer: u.acct });"));
  assert.ok(!/bulk/i.test(fs.readFileSync(path.join(__dirname, 'joey-wallet.js'), 'utf8')));
  const client = fs.readFileSync(path.join(__dirname, '..', 'client', 'js', 'estate-purchase-ui.mjs'), 'utf8');
  assert.ok(client.includes("button('Reserve and review in Xaman'"));
});

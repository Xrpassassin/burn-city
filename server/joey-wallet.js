'use strict';
// Joey Wallet support alongside Xaman for BURN City Estates (additive; Xaman routes are untouched).
//
// Identity: Joey is a second way to control the SAME XRPL account, never a second profile. A Joey
// sign-in proves control of an address with a server-issued, short-lived, single-use challenge and
// then mints exactly the same device session + bearer token Xaman sign-in mints (auth-sessions.js,
// payments.sign). A connected public address alone never signs in.
//   - Software accounts (Joey extension CAIP-122 sign-in): signature over the CAIP-122 message bytes,
//     bound to this site's host/origin, the XRPL chain id and the challenge nonce.
//   - Ledger / Joey mobile challenge-v1: a signed, never-submittable 1-drop self Payment
//     (Sequence 0, Fee 10) whose memo is {"wallet":"joey","challenge":"<nonce>"}.
// Payments: server-issued intents for an existing Estate sale reservation of the signed-in buyer.
// The buyer pays from Joey (extension, WalletConnect v2 xrpl_signTransaction, or a manual Joey
// payment quoting the memo) and submits the tx hash. Verification applies the SAME strict checks as
// the Xaman Estate verifier (estate-sale-payment-verifier.js): validated === true, tesSUCCESS,
// exact hash, exact buyer, exact treasury, exact drops and delivered_amount, exactly one
// burncity/estates memo with the reservation id, no partial payment, no DestinationTag/InvoiceID,
// ledger close time inside the reservation window. Plus expiry, single use and replay protection.
// Verification is read-only evidence: it never assigns ownership, settles, pays out or enables sales.
//
// Joey protocol facts used here (Joey docs, Dec 2026):
//   - Mobile pairs over WalletConnect v2 (QR of the wc: URI, or joey://settings/wc?uri=<encoded wc URI>).
//   - Chains: xrpl:0 mainnet, xrpl:1 testnet, xrpl:2 devnet. Payment method: xrpl_signTransaction.
//   - Joey does NOT support XLS-32d xrpl: payment URIs or https universal links, so there is no
//     Joey payment deep link; the fallback is manual entry of the intent's payment details + tx hash.
const crypto = require('crypto'), path = require('path');

const ADDRESS_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const HASH_RE = /^[0-9A-Fa-f]{64}$/;
const ID_RE = /^J[ISC][0-9a-f]{24}$/;
const RESERVATION_RE = /^[a-zA-Z0-9_-]{16,100}$/;
const CHAIN_IDS = Object.freeze({ mainnet: 'xrpl:0', testnet: 'xrpl:1', devnet: 'xrpl:2' });
const JOEY_WC_DEEPLINK = 'joey://settings/wc?uri=';
const ESTATE_MEMO_TYPE = 'burncity/estates';
const SIGNIN_STATEMENT = 'Sign in to BURN City Estates. This does not authorize a payment.';
const SIGNIN_TTL_MS = 5 * 60e3;
const INTENT_TTL_MS = 10 * 60e3;
const ISSUED_AT_SKEW_MS = 2 * 60e3;
const hex = s => Buffer.from(String(s), 'utf8').toString('hex').toUpperCase();

const DEFAULT_ORIGINS = Object.freeze(['https://burn-city-game.fly.dev', 'https://xrpassassin.github.io']);
function allowedOrigins(env = process.env) {
  const extra = String(env.JOEY_ALLOWED_ORIGINS || '').split(/[\s,]+/).filter(Boolean);
  return [...DEFAULT_ORIGINS, ...extra].map(o => { try { return new URL(o).origin; } catch { return null; } }).filter(Boolean);
}
function isAllowedOrigin(origin, env = process.env) {
  let u; try { u = new URL(String(origin || '')); } catch { return false; }
  if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return true;
  return u.protocol === 'https:' && allowedOrigins(env).includes(u.origin);
}
function walletConnectProjectId(env = process.env) {
  const id = String(env.JOEY_WC_PROJECT_ID || env.WALLETCONNECT_PROJECT_ID || '').trim();
  return /^[A-Za-z0-9_-]{8,128}$/.test(id) ? id : null;   // public client identifier, not a secret
}

// ---- CAIP-122 message parsing (Joey builds the message; we only verify it) ----
function parseCaip122(message) {
  if (typeof message !== 'string' || message.length > 4096) return null;
  const lines = message.split('\n');
  const head = /^(\S+) wants you to sign in with your XRPL account:$/.exec(lines[0] || '');
  if (!head || !ADDRESS_RE.test(lines[1] || '')) return null;
  const out = { host: head[1], address: lines[1], statement: null, resources: [] };
  let i = 2;
  if (lines[i] !== '') return null;
  i++;
  if (!/^URI: /.test(lines[i] || '')) {
    // optional statement block, ended by a blank line
    const statement = [];
    while (i < lines.length && lines[i] !== '') statement.push(lines[i++]);
    if (!statement.length || lines[i] !== '') return null;
    out.statement = statement.join('\n');
    i++;
  }
  const fields = {};
  const order = ['URI', 'Version', 'Chain ID', 'Nonce', 'Issued At'];
  for (const key of order) {
    const line = lines[i++] || '';
    if (!line.startsWith(key + ': ')) return null;
    fields[key] = line.slice(key.length + 2);
  }
  const optional = ['Expiration Time', 'Not Before', 'Request ID'];
  for (const key of optional) if ((lines[i] || '').startsWith(key + ': ')) fields[key] = lines[i++].slice(key.length + 2);
  if (i < lines.length) {
    if (lines[i++] !== 'Resources:') return null;
    while (i < lines.length) { const l = lines[i++]; if (!l.startsWith('- ')) return null; out.resources.push(l.slice(2)); }
  }
  return { ...out, uri: fields.URI, version: fields.Version, chainId: fields['Chain ID'], nonce: fields.Nonce,
    issuedAt: fields['Issued At'], expirationTime: fields['Expiration Time'] ?? null, notBefore: fields['Not Before'] ?? null };
}

function createJoeyWallet(options = {}) {
  const env = options.env || process.env;
  const C = options.config || require('./config');
  const now = options.now || Date.now;
  const xrpl = options.xrpl || require('xrpl');
  const keypairs = options.keypairs || require('ripple-keypairs');
  const codec = options.codec || require('ripple-binary-codec');
  const network = options.network || C.NETWORK || 'mainnet';
  const chainId = CHAIN_IDS[network] || null;
  const treasury = String(options.treasury ?? C.ESTATE_TREASURY ?? '').trim();

  // Storage: separate SQLite file (never shop.db). Tests pass ':memory:'.
  let db = options.db || null;
  function DB() {
    if (db) return db;
    const { DatabaseSync } = require('node:sqlite');
    const dir = C.DATA_DIR; try { require('fs').mkdirSync(dir, { recursive: true }); } catch {}
    db = new DatabaseSync(path.join(dir, 'joey-wallet.db'));
    return db;
  }
  let ready = false;
  function db_() {
    const d = DB();
    if (!ready) {
      d.exec('PRAGMA busy_timeout=3000;');
      d.exec('CREATE TABLE IF NOT EXISTS joey_signin_challenges(id TEXT PRIMARY KEY, nonce TEXT NOT NULL UNIQUE, origin TEXT NOT NULL, host TEXT NOT NULL, chain_id TEXT NOT NULL, expected_account TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, account TEXT)');
      d.exec('CREATE TABLE IF NOT EXISTS joey_payment_intents(id TEXT PRIMARY KEY, reservation_id TEXT NOT NULL, buyer TEXT NOT NULL, property_id TEXT, price_drops INTEGER NOT NULL, destination TEXT NOT NULL, memo_type TEXT NOT NULL, memo_data TEXT NOT NULL, reservation_created_at INTEGER NOT NULL, reservation_expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', tx_hash TEXT, verified_at INTEGER)');
      d.exec('CREATE TABLE IF NOT EXISTS joey_used_tx(hash TEXT PRIMARY KEY, intent_id TEXT NOT NULL, t INTEGER NOT NULL)');
      ready = true;
    }
    return d;
  }

  const lookup = options.lookupTx || (async hash => {
    const XC = require('./xrpl-client'), Pay = require('./payments');
    return XC.lookupTx(() => Pay.ledger(), hash, { retries: 0 });
  });
  const issueSession = options.issueSession || ((acct, ua) => {
    const Pay = require('./payments');
    try { require('./estate-access').markRegistered(acct); } catch { return null; }
    const ses = require('./auth-sessions').create(acct, { ua });
    return { token: Pay.sign({ acct, exp: ses.exp, sid: ses.sid, tr: 0 }), trusted: false, askTrust: true };
  });
  const readReservation = options.readReservation || (reservationId => {
    const d = require('./payments').sdb;
    if (!d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='estate_sale_reservations'").get()) return null;
    return d.prepare('SELECT * FROM estate_sale_reservations WHERE reservation_id=?').get(reservationId) || null;
  });
  // A tx that already settled ANY product can never be reused as Joey evidence (read-only checks).
  const settledElsewhere = options.settledElsewhere || (hash => {
    const h = hash.toUpperCase();
    try { if (require('./treasury-tx-claims').owner(h)) return true; } catch { return true; }   // fail closed
    let d; try { d = require('./payments').sdb; } catch { return true; }
    const has = t => !!d.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
    try {
      if (has('used_tx') && d.prepare('SELECT 1 FROM used_tx WHERE upper(hash)=?').get(h)) return true;
      if (has('estate_property_ownership') && d.prepare('SELECT 1 FROM estate_property_ownership WHERE upper(purchase_tx)=?').get(h)) return true;
      if (has('estate_sale_reservations') && d.prepare('SELECT 1 FROM estate_sale_reservations WHERE upper(payment_tx)=?').get(h)) return true;
    } catch { return true; }
    return false;
  });

  function config() {
    const projectId = walletConnectProjectId(env);
    return { provider: 'joey', network, chainId, walletConnect: { configured: !!projectId, projectId, namespace: 'xrpl',
      methods: ['xrpl_signTransaction'], deeplinkPrefix: JOEY_WC_DEEPLINK }, extension: { provider: 'window.xrpl.joey' },
      paymentDeepLink: null, paymentUriSupported: false, salesEnabled: false, assignsOwnership: false };
  }

  // ---- sign-in ----
  function startSignIn({ origin, expectedAccount = null } = {}) {
    if (!chainId) return { ok: false, error: 'unsupported_network' };
    if (!isAllowedOrigin(origin, env)) return { ok: false, error: 'origin_not_allowed' };
    if (expectedAccount != null && !ADDRESS_RE.test(String(expectedAccount))) return { ok: false, error: 'invalid_expected_account' };
    const d = db_(), t = now();
    d.prepare('DELETE FROM joey_signin_challenges WHERE expires_at < ?').run(t - 86400e3);
    const id = 'JS' + crypto.randomBytes(12).toString('hex'), nonce = crypto.randomBytes(16).toString('hex');
    const o = new URL(origin).origin;
    d.prepare('INSERT INTO joey_signin_challenges(id,nonce,origin,host,chain_id,expected_account,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, nonce, o, new URL(o).host, chainId, expectedAccount, t, t + SIGNIN_TTL_MS);
    return { ok: true, challengeId: id, nonce, origin: o, domain: new URL(o).host, chainId, statement: SIGNIN_STATEMENT,
      expiresAt: t + SIGNIN_TTL_MS, expiresInSeconds: SIGNIN_TTL_MS / 1000 };
  }

  function verifyCaip122(proof, ch, t) {
    const m = parseCaip122(proof.message);
    if (!m) return { ok: false, reason: 'malformed_message' };
    if (typeof proof.address !== 'string' || proof.address !== m.address) return { ok: false, reason: 'address_mismatch' };
    if (m.host !== ch.host) return { ok: false, reason: 'domain_mismatch' };
    let uriOrigin = null; try { uriOrigin = new URL(m.uri).origin; } catch {}
    if (uriOrigin !== ch.origin) return { ok: false, reason: 'uri_mismatch' };
    if (m.version !== '1') return { ok: false, reason: 'unsupported_version' };
    if (m.chainId !== ch.chain_id) return { ok: false, reason: 'wrong_network' };
    if (m.nonce !== ch.nonce) return { ok: false, reason: 'nonce_mismatch' };
    const issued = Date.parse(m.issuedAt);
    if (!Number.isFinite(issued) || issued < ch.created_at - ISSUED_AT_SKEW_MS || issued > t + ISSUED_AT_SKEW_MS) return { ok: false, reason: 'issued_at_out_of_range' };
    if (m.expirationTime != null) { const exp = Date.parse(m.expirationTime); if (!Number.isFinite(exp) || exp <= t) return { ok: false, reason: 'message_expired' }; }
    if (m.notBefore != null) { const nb = Date.parse(m.notBefore); if (!Number.isFinite(nb) || nb > t + ISSUED_AT_SKEW_MS) return { ok: false, reason: 'message_not_yet_valid' }; }
    const pub = typeof proof.publicKey === 'string' ? proof.publicKey.toUpperCase() : '';
    if (!/^(ED[0-9A-F]{64}|0[23][0-9A-F]{64})$/.test(pub)) return { ok: false, reason: 'invalid_public_key' };
    let derived = null; try { derived = keypairs.deriveAddress(pub); } catch {}
    if (derived !== m.address) return { ok: false, reason: 'public_key_mismatch' };
    const sig = typeof proof.signature === 'string' ? proof.signature.toUpperCase() : '';
    if (!/^[0-9A-F]{64,144}$/.test(sig)) return { ok: false, reason: 'invalid_signature' };
    let valid = false; try { valid = keypairs.verify(Buffer.from(proof.message, 'utf8').toString('hex'), sig, pub) === true; } catch {}
    if (!valid) return { ok: false, reason: 'invalid_signature' };
    return { ok: true, account: m.address, mode: 'caip122' };
  }

  function verifyChallengeTx(proof, ch) {
    let tx = proof.signedTx, blob = null;
    if (typeof tx === 'string') {
      const s = tx.trim();
      if (/^[0-9A-Fa-f]+$/.test(s) && s.length % 2 === 0) { blob = s.toUpperCase(); try { tx = codec.decode(blob); } catch { return { ok: false, reason: 'malformed_signed_tx' }; } }
      else { try { tx = JSON.parse(s); } catch { return { ok: false, reason: 'malformed_signed_tx' }; } }
    }
    if (!tx || typeof tx !== 'object' || Array.isArray(tx)) return { ok: false, reason: 'malformed_signed_tx' };
    try { blob = codec.encode(tx); } catch { return { ok: false, reason: 'malformed_signed_tx' }; }
    if (tx.TransactionType !== 'Payment' || tx.Sequence !== 0 || String(tx.Fee) !== '10' || tx.Amount !== '1' ||
        typeof tx.Account !== 'string' || tx.Destination !== tx.Account) return { ok: false, reason: 'not_a_challenge_transaction' };
    if (tx.Signers !== undefined || typeof tx.TxnSignature !== 'string') return { ok: false, reason: 'unsupported_signature' };
    const memos = Array.isArray(tx.Memos) ? tx.Memos : [];
    if (memos.length !== 1 || typeof memos[0]?.Memo?.MemoData !== 'string') return { ok: false, reason: 'challenge_memo_mismatch' };
    let memo = null; try { memo = JSON.parse(Buffer.from(memos[0].Memo.MemoData, 'hex').toString('utf8')); } catch {}
    if (!memo || memo.wallet !== 'joey' || memo.challenge !== ch.nonce) return { ok: false, reason: 'challenge_memo_mismatch' };
    let valid = false; try { valid = xrpl.verifySignature(blob) === true; } catch {}
    if (!valid) return { ok: false, reason: 'invalid_signature' };
    let signer = null; try { signer = keypairs.deriveAddress(String(tx.SigningPubKey || '').toUpperCase()); } catch {}
    if (!signer || signer !== tx.Account) return { ok: false, reason: 'signer_mismatch' };
    if (typeof proof.address === 'string' && proof.address !== signer) return { ok: false, reason: 'address_mismatch' };
    return { ok: true, account: signer, mode: 'challenge-v1' };
  }

  function finishSignIn({ challengeId, proof, ua = '' } = {}) {
    if (typeof challengeId !== 'string' || !ID_RE.test(challengeId)) return { ok: false, reason: 'unknown_challenge' };
    const d = db_(), t = now();
    const ch = d.prepare('SELECT * FROM joey_signin_challenges WHERE id=?').get(challengeId);
    if (!ch) return { ok: false, reason: 'unknown_challenge' };
    if (ch.used_at != null) return { ok: false, reason: 'challenge_used' };
    if (t > ch.expires_at) return { ok: false, reason: 'challenge_expired' };
    if (!proof || typeof proof !== 'object') return { ok: false, reason: 'missing_proof' };
    const v = proof.mode === 'challenge-v1' || (proof.signedTx !== undefined && proof.signature === undefined)
      ? verifyChallengeTx(proof, ch) : verifyCaip122(proof, ch, t);
    if (!v.ok) return v;
    if (ch.expected_account && ch.expected_account !== v.account) return { ok: false, reason: 'wallet_binding_mismatch', expectedAccount: ch.expected_account };
    // Single use: consume atomically, so two concurrent finishes cannot both mint a session.
    if (d.prepare('UPDATE joey_signin_challenges SET used_at=?, account=? WHERE id=? AND used_at IS NULL').run(t, v.account, challengeId).changes !== 1)
      return { ok: false, reason: 'challenge_used' };
    const ses = issueSession(v.account, ua);
    if (!ses?.token) return { ok: false, reason: 'session_unavailable' };
    return { ok: true, account: v.account, token: ses.token, trusted: false, askTrust: true, provider: 'joey', mode: v.mode };
  }

  // ---- payment intents ----
  function paymentDetails(row) {
    const xrp = (row.price_drops / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    return { transactionType: 'Payment', destination: row.destination, amountDrops: String(row.price_drops), amountXrp: xrp,
      memoType: row.memo_type, memoData: row.memo_data, from: row.buyer,
      txjson: { TransactionType: 'Payment', Account: row.buyer, Destination: row.destination, Amount: String(row.price_drops),
        Memos: [{ Memo: { MemoType: hex(row.memo_type), MemoData: hex(row.memo_data) } }] },
      manualInstructions: 'In Joey, send exactly ' + xrp + ' XRP to ' + row.destination + ' from ' + row.buyer +
        ' with one memo: type "' + row.memo_type + '", data "' + row.memo_data + '". Then paste the transaction hash here.' };
  }
  const intentView = row => ({ ok: true, intentId: row.id, reservationId: row.reservation_id, status: row.status, expiresAt: row.expires_at,
    payment: paymentDetails(row), chainId, walletConnect: config().walletConnect, txHash: row.tx_hash || null, assignsOwnership: false });

  function createPaymentIntent({ reservationId, buyer } = {}) {
    if (!ADDRESS_RE.test(treasury)) return { ok: false, error: 'estate_treasury_not_configured' };
    if (typeof buyer !== 'string' || !ADDRESS_RE.test(buyer)) return { ok: false, error: 'sign_in_required' };
    if (typeof reservationId !== 'string' || !RESERVATION_RE.test(reservationId)) return { ok: false, error: 'invalid_reservation_id' };
    const r = readReservation(reservationId), t = now();
    if (!r || r.buyer !== buyer) return { ok: false, error: 'reservation_not_found' };
    if (r.status !== 'reserved' || t >= r.expires_at) return { ok: false, error: 'reservation_not_active' };
    if (!Number.isSafeInteger(r.price_drops) || r.price_drops < 1) return { ok: false, error: 'invalid_reservation' };
    const d = db_();
    const prior = d.prepare("SELECT * FROM joey_payment_intents WHERE reservation_id=? AND buyer=? AND status='pending' AND expires_at>? ORDER BY created_at DESC LIMIT 1").get(reservationId, buyer, t);
    if (prior) return { ...intentView(prior), reused: true };
    const id = 'JI' + crypto.randomBytes(12).toString('hex');
    const expires = Math.min(t + INTENT_TTL_MS, r.expires_at);
    d.prepare('INSERT INTO joey_payment_intents(id,reservation_id,buyer,property_id,price_drops,destination,memo_type,memo_data,reservation_created_at,reservation_expires_at,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, reservationId, buyer, r.property_id ?? null, r.price_drops, treasury, ESTATE_MEMO_TYPE, reservationId, r.created_at, r.expires_at, t, expires);
    return { ...intentView(d.prepare('SELECT * FROM joey_payment_intents WHERE id=?').get(id)), reused: false };
  }

  function intentStatus({ intentId, buyer } = {}) {
    if (typeof intentId !== 'string' || !ID_RE.test(intentId)) return { ok: false, error: 'intent_not_found' };
    const row = db_().prepare('SELECT * FROM joey_payment_intents WHERE id=?').get(intentId);
    if (!row || row.buyer !== buyer) return { ok: false, error: 'intent_not_found' };
    const status = row.status === 'pending' && now() > row.expires_at ? 'expired' : row.status;
    return { ...intentView(row), status };
  }

  // Same strict checks as estate-sale-payment-verifier.js, expressed as reasons instead of throws.
  function checkEstatePayment(tx, row) {
    const body = tx?.tx_json || tx?.transaction || tx;
    const meta = tx?.meta || tx?.metaData;
    if (tx?.validated !== true) return 'not_validated_yet';
    if (body?.TransactionType !== 'Payment' || meta?.TransactionResult !== 'tesSUCCESS') return 'payment_not_validated_success';
    const returnedHash = body?.hash ?? tx?.hash;
    if (typeof body?.hash === 'string' && typeof tx?.hash === 'string' && body.hash.toUpperCase() !== tx.hash.toUpperCase()) return 'payment_hash_mismatch';
    if (typeof returnedHash !== 'string' || !HASH_RE.test(returnedHash) || returnedHash.toUpperCase() !== row.expected_hash) return 'payment_hash_mismatch';
    if (body.Account !== row.buyer) return 'wrong_sender';
    if (body.Destination !== row.destination) return 'wrong_destination';
    const amount = body.Amount ?? body.DeliverMax;
    if (body.Amount !== undefined && body.DeliverMax !== undefined && body.Amount !== body.DeliverMax) return 'payment_amount_mismatch';
    if (typeof amount !== 'string' || !/^[0-9]+$/.test(amount) || BigInt(amount) !== BigInt(row.price_drops)) return 'payment_amount_mismatch';
    const delivered = meta?.delivered_amount;
    if (typeof delivered !== 'string' || !/^[0-9]+$/.test(delivered) || BigInt(delivered) !== BigInt(row.price_drops)) return 'payment_delivered_amount_mismatch';
    const memos = body.Memos;
    if (!Array.isArray(memos) || memos.length !== 1 || typeof memos[0]?.Memo?.MemoType !== 'string' || typeof memos[0]?.Memo?.MemoData !== 'string' ||
        memos[0].Memo.MemoType.toUpperCase() !== hex(row.memo_type) || memos[0].Memo.MemoData.toUpperCase() !== hex(row.memo_data)) return 'memo_mismatch';
    if (body.Flags !== undefined && (!Number.isSafeInteger(body.Flags) || body.Flags < 0 || (body.Flags & 0x00020000) !== 0)) return 'partial_payment_not_allowed';
    if (body.DestinationTag !== undefined || body.InvoiceID !== undefined) return 'unexpected_payment_routing';
    let closeDate = body.date ?? tx.date;
    if (typeof tx.close_time_iso === 'string') {
      const ms = Date.parse(tx.close_time_iso);
      if (!Number.isSafeInteger(ms) || ms % 1000 !== 0) return 'payment_timestamp_unavailable';
      const isoDate = ms / 1000 - 946684800;
      if (closeDate !== undefined && closeDate !== isoDate) return 'payment_timestamp_conflict';
      closeDate = isoDate;
    }
    if (typeof closeDate !== 'number' || !Number.isSafeInteger(closeDate)) return 'payment_timestamp_unavailable';
    if (body.date !== undefined && tx.date !== undefined && body.date !== tx.date) return 'payment_timestamp_conflict';
    const paymentAt = (closeDate + 946684800) * 1000;
    if (paymentAt < row.reservation_created_at - 1000 || paymentAt > row.reservation_expires_at + 1000) return 'payment_outside_reservation_window';
    if (!Number.isSafeInteger(tx.ledger_index) || tx.ledger_index < 1) return 'payment_ledger_unavailable';
    return null;
  }

  async function verifyPayment({ intentId, buyer, txHash } = {}) {
    if (typeof intentId !== 'string' || !ID_RE.test(intentId)) return { ok: false, reason: 'intent_not_found' };
    const d = db_(), t = now();
    const row = d.prepare('SELECT * FROM joey_payment_intents WHERE id=?').get(intentId);
    if (!row || row.buyer !== buyer) return { ok: false, reason: 'intent_not_found' };
    if (typeof txHash !== 'string' || !HASH_RE.test(txHash)) return { ok: false, reason: 'invalid_transaction_hash' };
    const h = txHash.toUpperCase();
    if (row.status === 'verified') return row.tx_hash === h ? { ok: false, reason: 'replay', alreadyVerified: true } : { ok: false, reason: 'intent_used' };
    if (t > row.expires_at) return { ok: false, reason: 'intent_expired' };
    if (d.prepare('SELECT 1 FROM joey_used_tx WHERE hash=?').get(h) || settledElsewhere(h)) return { ok: false, reason: 'replay' };
    const r = readReservation(row.reservation_id);
    if (!r || r.buyer !== row.buyer) return { ok: false, reason: 'reservation_not_found' };
    if (r.status === 'settled' || r.payment_tx) return { ok: false, reason: 'reservation_already_settled' };
    if (!['reserved', 'expired'].includes(r.status)) return { ok: false, reason: 'reservation_not_active' };
    let tx;
    try { tx = await lookup(h); } catch (e) {
      const nf = e && (e.data?.error === 'txnNotFound' || /txnNotFound/i.test(String(e.message || '')));
      return { ok: false, reason: nf ? 'tx_not_found' : 'verification_unavailable', pending: true };   // fail closed
    }
    if (!tx || typeof tx !== 'object') return { ok: false, reason: 'verification_unavailable', pending: true };
    const bad = checkEstatePayment(tx, { ...row, expected_hash: h });
    if (bad) return { ok: false, reason: bad, pending: bad === 'not_validated_yet' };
    // Re-check time after the RPC round trip, then record single use atomically.
    if (now() > row.expires_at) return { ok: false, reason: 'intent_expired' };
    d.exec('BEGIN IMMEDIATE');
    try {
      if (d.prepare('SELECT 1 FROM joey_used_tx WHERE hash=?').get(h) || settledElsewhere(h)) { d.exec('ROLLBACK'); return { ok: false, reason: 'replay' }; }
      if (d.prepare("UPDATE joey_payment_intents SET status='verified', tx_hash=?, verified_at=? WHERE id=? AND status='pending'").run(h, now(), intentId).changes !== 1) { d.exec('ROLLBACK'); return { ok: false, reason: 'intent_used' }; }
      d.prepare('INSERT INTO joey_used_tx(hash,intent_id,t) VALUES(?,?,?)').run(h, intentId, now());
      d.exec('COMMIT');
    } catch (e) { try { d.exec('ROLLBACK'); } catch {} return { ok: false, reason: 'verification_unavailable', pending: true }; }
    return { ok: true, verified: true, intentId, reservationId: row.reservation_id, propertyId: row.property_id, buyer: row.buyer, txHash: h,
      amountDrops: row.price_drops, ledgerIndex: tx.ledger_index, provider: 'joey', settlementVerified: true, ownershipAssigned: false, assignsOwnership: false };
  }

  return { config, startSignIn, finishSignIn, createPaymentIntent, intentStatus, verifyPayment };
}

let singleton = null;
const get = () => singleton || (singleton = createJoeyWallet());
module.exports = { createJoeyWallet, parseCaip122, isAllowedOrigin, walletConnectProjectId, CHAIN_IDS, JOEY_WC_DEEPLINK,
  config: (...a) => get().config(...a), startSignIn: (...a) => get().startSignIn(...a), finishSignIn: (...a) => get().finishSignIn(...a),
  createPaymentIntent: (...a) => get().createPaymentIntent(...a), intentStatus: (...a) => get().intentStatus(...a), verifyPayment: (...a) => get().verifyPayment(...a) };

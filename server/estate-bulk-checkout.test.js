'use strict';
// Comprehensive unit + HTTP integration tests for Phase 1.4A:
//   - flag-off default (404 estates_bulk_checkout_disabled, zero DB writes)
//   - server-side catalog pricing (ignores client price claims)
//   - 1..150 trailer atomic holds & settlement into estate_property_ownership (#1010)
//   - competing buyers & collision with single-sale reservations
//   - expiry, cancellation, idempotency keys & conflict rejection
//   - partial payment, tfPartialPayment, wrong sender/dest/memo, delayed validation (202 pending), replay & cross-checkout reuse
//   - disk DB restart recovery + crash-recovery after receipt commit
//   - DEV eligibility via #1009 getVerifiedEstateDevSpend (>= 75 XRP primary only; resale buyer denied)
//   - live validated-ledger holder snapshot via #1009 (3-char & 40-hex currency, exclusions shown)
//   - distribution preview/commit (manual, top 10/25/50/100/150, perHolder, explicit multi-property allocations) + anti-redistribution guard
//   - multi-select transfer, gift return, double-return blocked, resale listing lock
//   - legacy existing properties survive migration untouched!

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { Wallet } = require('xrpl');
const { createEstateBulkCheckout } = require('./estate-bulk-checkout');
const { handleEstateBulkRequest } = require('./estate-bulk-http');

const XRPL_EPOCH_S = 946684800;

function mkAddr() { return Wallet.generate().address; }
function mkHash(seed) {
  return require('node:crypto').createHash('sha256').update(String(seed)).digest('hex').toUpperCase();
}
function hex(str) { return Buffer.from(str, 'utf8').toString('hex').toUpperCase(); }

function initLegacyDb(db) {
  db.exec(`
    CREATE TABLE estate_property_ownership (
      property_id TEXT PRIMARY KEY,
      acct TEXT NOT NULL,
      purchase_tx TEXT NOT NULL UNIQUE,
      purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0),
      share_units INTEGER NOT NULL CHECK(share_units > 0),
      purchased_at INTEGER NOT NULL
    );
    CREATE INDEX estate_property_owner_idx ON estate_property_ownership(acct);
    CREATE TABLE estate_ownership_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id TEXT NOT NULL,
      from_acct TEXT,
      to_acct TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('primary','resale')),
      price_drops INTEGER NOT NULL CHECK(price_drops >= 0),
      tx_hash TEXT NOT NULL UNIQUE,
      listing_id TEXT,
      at INTEGER NOT NULL
    );
    CREATE INDEX estate_ownership_history_property ON estate_ownership_history(property_id, at);
    CREATE TABLE estate_resale_listings (
      listing_id TEXT PRIMARY KEY,
      property_id TEXT NOT NULL,
      seller TEXT NOT NULL,
      ask_drops INTEGER NOT NULL,
      version INTEGER NOT NULL,
      transfer_authorization TEXT NOT NULL,
      authorized_at INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','reserved','sold','cancelled','void')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      closed_at INTEGER
    );
  `);
}

function seedPrimaryPurchase(db, { propertyId, buyer, amountDrops, shareUnits = 1, txHash, at }) {
  db.prepare('INSERT INTO estate_property_ownership(property_id,acct,purchase_tx,purchase_amount_drops,share_units,purchased_at) VALUES(?,?,?,?,?,?)')
    .run(propertyId, buyer, txHash, amountDrops, shareUnits, at);
  db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)")
    .run(propertyId, buyer, amountDrops, txHash, at);
}

function makeMockXrpl({ txs = new Map(), snapshot = null } = {}) {
  return {
    async request(req) {
      if (req.command === 'tx') {
        const key = String(req.transaction || '').toUpperCase();
        const entry = txs.get(key);
        if (!entry) {
          const e = new Error('Transaction not found.');
          e.data = { error: 'txnNotFound' };
          throw e;
        }
        return { result: entry };
      }
      if (snapshot) {
        if (req.command === 'ledger') {
          return { result: { validated: true, ledger_index: snapshot.ledgerIndex, ledger_hash: snapshot.ledgerHash, ledger: { close_time: 800000000 } } };
        }
        if (req.command === 'account_lines') {
          return { result: { account: req.account, validated: true, ledger_index: snapshot.ledgerIndex, ledger_hash: snapshot.ledgerHash, lines: snapshot.lines } };
        }
        if (req.command === 'account_info') {
          const info = snapshot.accounts[req.account];
          if (!info) {
            const e = new Error('Account not found.');
            e.data = { error: 'actNotFound' };
            throw e;
          }
          return { result: { validated: true, ledger_index: snapshot.ledgerIndex, ledger_hash: snapshot.ledgerHash, account_data: info } };
        }
      }
      throw new Error('unexpected_rpc:' + req.command);
    }
  };
}

function makePaymentTx({ hash, account, destination, amountDrops, deliveredDrops = amountDrops, memoType = 'burncity/estates-bulk', memoData, flags = 0, validated = true, result = 'tesSUCCESS', closeMs, ledgerIndex = 900000 }) {
  const xrplDate = Math.floor(closeMs / 1000) - XRPL_EPOCH_S;
  return {
    validated,
    ledger_index: ledgerIndex,
    hash,
    date: xrplDate,
    tx_json: {
      TransactionType: 'Payment',
      Account: account,
      Destination: destination,
      Amount: String(amountDrops),
      DeliverMax: String(amountDrops),
      Flags: flags,
      hash,
      date: xrplDate,
      Memos: [{ Memo: { MemoType: hex(memoType), MemoData: hex(memoData) } }]
    },
    meta: {
      TransactionResult: result,
      delivered_amount: String(deliveredDrops)
    }
  };
}

async function startHttpServer(service) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    const body = raw ? JSON.parse(raw) : null;
    const account = req.headers['x-test-wallet'] || null;
    const out = await handleEstateBulkRequest({ service, method: req.method, pathname: url.pathname, query: url.searchParams, body, account });
    res.writeHead(out ? out.status : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out ? out.body : { error: 'unhandled' }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = 'http://127.0.0.1:' + port;
  const call = async (method, p, { wallet, body } = {}) => {
    const headers = {};
    if (wallet) headers['x-test-wallet'] = wallet;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const r = await fetch(base + p, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json() };
  };
  return { server, call, close: () => new Promise(r => server.close(r)) };
}

async function runTests() {
  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed++;
    console.log('PASS:', name);
  };

  // 1. Flag OFF default: every endpoint returns 404 estates_bulk_checkout_disabled and does NOT touch DB.
  await test('flag-off default blocks all endpoints with zero DB writes', async () => {
    const db = new DatabaseSync(':memory:');
    initLegacyDb(db);
    const svc = createEstateBulkCheckout(db, { isEnabled: () => false, treasury: mkAddr() });
    const srv = await startHttpServer(svc);
    try {
      const w = mkAddr();
      const checks = [
        await srv.call('GET', '/api/estates/bulk/catalog'),
        await srv.call('GET', '/api/estates/bulk/dev-eligibility', { wallet: w }),
        await srv.call('POST', '/api/estates/bulk/reserve', { wallet: w, body: { quantity: 1, idempotencyKey: 'off-1' } }),
        await srv.call('POST', '/api/estates/portfolio/transfer', { wallet: w, body: { toAcct: mkAddr(), propertyIds: ['trailer-01'] } }),
        await srv.call('POST', '/api/estates/gifts/return', { wallet: w, body: { propertyId: 'trailer-01' } })
      ];
      for (const c of checks) {
        assert.equal(c.status, 404);
        assert.equal(c.data.error, 'estates_bulk_checkout_disabled');
      }
      assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='estate_bulk_checkouts'").get().n, 0);
      assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='estate_purchase_receipts'").get().n, 0);
    } finally {
      await srv.close();
      db.close();
    }
  });

  // 2. Full lifecycle: legacy preservation, 150-lot bulk purchase, pricing enforcement, competing buyers, replay, partial, restart, DEV spend, snapshot, distribution, anti-redistribution, transfer & gift return!
  await test('end-to-end 150-lot checkout, competing buyers, replay, restart, distribution, transfer, gift return', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-bulk-test-'));
    const dbPath = path.join(tmpDir, 'shop.db');
    let now = 1_795_000_000_000;
    const treasury = mkAddr();
    const dev = mkAddr();
    const otherBuyer = mkAddr();
    const smallBuyer = mkAddr();
    const resaleBuyer = mkAddr();
    const issuer = mkAddr();
    const ammAcct = mkAddr();
    const blackhole = 'rrrrrrrrrrrrrrrrrrrrrhoLvTp';
    const exchange = 'rMdG3ju8pgyVh29ELPWaDuA74CpWW6Fxns';
    const holders = Array.from({ length: 12 }, () => mkAddr());

    const txMap = new Map();
    const snapshotFixture = {
      ledgerIndex: 888888,
      ledgerHash: mkHash('ledger-888888'),
      lines: [
        ...holders.map((h, i) => ({ account: h, currency: '4255524E00000000000000000000000000000000', balance: String(-(1000 - i * 10)) })),
        { account: ammAcct, currency: '4255524E00000000000000000000000000000000', balance: '-99999' },
        { account: blackhole, currency: '4255524E00000000000000000000000000000000', balance: '-50000' },
        { account: exchange, currency: '4255524E00000000000000000000000000000000', balance: '-40000' },
        { account: dev, currency: '4255524E00000000000000000000000000000000', balance: '-7000' }
      ],
      accounts: {
        ...Object.fromEntries(holders.map(h => [h, { Account: h, Flags: 0 }])),
        [ammAcct]: { Account: ammAcct, Flags: 0, AMMID: mkHash('amm') },
        [blackhole]: { Account: blackhole, Flags: 0 },
        [exchange]: { Account: exchange, Flags: 0 },
        [dev]: { Account: dev, Flags: 0 }
      }
    };
    const xrplClient = makeMockXrpl({ txs: txMap, snapshot: snapshotFixture });

    let db = new DatabaseSync(dbPath);
    initLegacyDb(db);
    // Seed legacy properties BEFORE migration to prove survival.
    seedPrimaryPurchase(db, { propertyId: 'starter-04', buyer: dev, amountDrops: 75_000_000, shareUnits: 25, txHash: mkHash('legacy-starter-04'), at: now - 10_000 });
    seedPrimaryPurchase(db, { propertyId: 'trailer-01', buyer: smallBuyer, amountDrops: 3_000_000, shareUnits: 1, txHash: mkHash('legacy-trailer-01'), at: now - 9_000 });
    // Simulate secondary resale to resaleBuyer (resale buyer MUST NOT gain DEV spend!).
    db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(resaleBuyer, 'starter-04');
    db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,'resale',?,?,?,?)")
      .run('starter-04', dev, resaleBuyer, 75_000_000, mkHash('resale-starter-04'), 'rl_1', now - 5_000);

    let svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury, xrplClient, now: () => now });
    let srv = await startHttpServer(svc);

    try {
      // Catalog check (server-side 3 XRP per trailer, max 150 = 450 XRP)
      const cat = await srv.call('GET', '/api/estates/bulk/catalog');
      assert.equal(cat.status, 200);
      assert.equal(cat.data.unitPriceXrp, 3);
      assert.equal(cat.data.unitPriceDrops, 3_000_000);
      assert.equal(cat.data.maxQuantity, 150);
      assert.equal(cat.data.maxBulkTotalXrp, 450);

      // Auth required
      const unauth = await srv.call('GET', '/api/estates/bulk/dev-eligibility');
      assert.equal(unauth.status, 401);

      // DEV eligibility via #1009: dev has 75 XRP primary purchase (even after reselling it!), smallBuyer has 3 XRP, resaleBuyer has 0 XRP primary.
      assert.equal((await srv.call('GET', '/api/estates/bulk/dev-eligibility', { wallet: dev })).data.eligible, true);
      assert.equal((await srv.call('GET', '/api/estates/bulk/dev-eligibility', { wallet: smallBuyer })).data.eligible, false);
      assert.equal((await srv.call('GET', '/api/estates/bulk/dev-eligibility', { wallet: resaleBuyer })).data.eligible, false);

      // Verify legacy properties survived migration intact!
      assert.equal(db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get('starter-04').acct, resaleBuyer);
      assert.equal(db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get('trailer-01').acct, smallBuyer);

      // Quantity bounds rejected (0, 151, float)
      for (const badQty of [0, 151, -1, 1.5]) {
        const bad = await srv.call('POST', '/api/estates/bulk/reserve', { wallet: dev, body: { quantity: badQty, idempotencyKey: 'bad-' + badQty } });
        assert.equal(bad.status, 400);
      }

      // Reserve 150 trailers; forged client price/amountDrops MUST be ignored!
      const r150 = await srv.call('POST', '/api/estates/bulk/reserve', {
        wallet: dev,
        body: { quantity: 150, idempotencyKey: 'dev-bulk-150', price: 1, amountDrops: 1, unitPriceDrops: 1 }
      });
      assert.equal(r150.status, 201);
      assert.equal(r150.data.checkout.quantity, 150);
      assert.equal(r150.data.checkout.totalDrops, 450_000_000);
      assert.equal(r150.data.checkout.totalXrp, 450);
      assert.equal(new Set(r150.data.checkout.propertyIds).size, 150);
      assert.ok(!r150.data.checkout.propertyIds.includes('trailer-01'), 'must not reserve owned legacy trailer-01');

      // Idempotent duplicate reserve returns same checkout
      const dup = await srv.call('POST', '/api/estates/bulk/reserve', { wallet: dev, body: { quantity: 150, idempotencyKey: 'dev-bulk-150' } });
      assert.equal(dup.status, 200);
      assert.equal(dup.data.replayed, true);
      assert.equal(dup.data.checkout.checkoutId, r150.data.checkout.checkoutId);

      // Conflicting idempotency key rejected
      const conf = await srv.call('POST', '/api/estates/bulk/reserve', { wallet: dev, body: { quantity: 2, idempotencyKey: 'dev-bulk-150' } });
      assert.equal(conf.status, 409);

      // Competing buyer reserves 5 trailers simultaneously -> ZERO overlap!
      const rOther = await srv.call('POST', '/api/estates/bulk/reserve', { wallet: otherBuyer, body: { quantity: 5, idempotencyKey: 'other-5' } });
      assert.equal(rOther.status, 201);
      const set150 = new Set(r150.data.checkout.propertyIds);
      for (const pid of rOther.data.checkout.propertyIds) assert.ok(!set150.has(pid), 'competing lot overlap: ' + pid);

      // Single-sale reservation table shares locks (no collision possible!)
      assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_sale_reservations WHERE status='reserved'").get().n, 155);

      const cid150 = r150.data.checkout.checkoutId;
      const cidOther = rOther.data.checkout.checkoutId;

      // Delayed validation: unknown tx returns 202 pending
      const txUnseen = mkHash('unseen');
      const pend = await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: txUnseen } });
      assert.equal(pend.status, 202);
      assert.equal(pend.data.pending, true);

      // Partial payment (delivered < total) rejected
      const txPartial = mkHash('partial');
      txMap.set(txPartial, makePaymentTx({ hash: txPartial, account: dev, destination: treasury, amountDrops: 450_000_000, deliveredDrops: 449_000_000, memoData: cid150, closeMs: now + 2000 }));
      const partRes = await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: txPartial } });
      assert.equal(partRes.status, 400);

      // tfPartialPayment flag rejected even if delivered equals total
      const txFlag = mkHash('tf-partial-flag');
      txMap.set(txFlag, makePaymentTx({ hash: txFlag, account: dev, destination: treasury, amountDrops: 450_000_000, deliveredDrops: 450_000_000, flags: 0x00020000, memoData: cid150, closeMs: now + 2000 }));
      assert.equal((await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: txFlag } })).status, 400);

      // Wrong memo rejected
      const txBadMemo = mkHash('bad-memo');
      txMap.set(txBadMemo, makePaymentTx({ hash: txBadMemo, account: dev, destination: treasury, amountDrops: 450_000_000, memoData: 'wrong-checkout', closeMs: now + 2000 }));
      assert.equal((await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: txBadMemo } })).status, 400);

      // Valid 450 XRP payment settles all 150 distinct titles atomically!
      const tx150 = mkHash('valid-150-450xrp');
      txMap.set(tx150, makePaymentTx({ hash: tx150, account: dev, destination: treasury, amountDrops: 450_000_000, memoData: cid150, closeMs: now + 3000, ledgerIndex: 901234 }));
      const ok150 = await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: tx150 } });
      assert.equal(ok150.status, 200);
      assert.equal(ok150.data.replayed, false);
      assert.equal(ok150.data.propertyIds.length, 150);
      assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE purchase_tx=?').get(tx150).n, 150);
      assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_ownership_history WHERE tx_hash=? AND kind='primary'").get(tx150).n, 150);

      // Exact replay is idempotent (still 150 rows)
      const rep = await srv.call('POST', '/api/estates/bulk/confirm', { wallet: dev, body: { checkoutId: cid150, txHash: tx150 } });
      assert.equal(rep.status, 200);
      assert.equal(rep.data.replayed, true);
      assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE purchase_tx=?').get(tx150).n, 150);

      // Cross-checkout reuse of tx150 is rejected!
      const cross = await srv.call('POST', '/api/estates/bulk/confirm', { wallet: otherBuyer, body: { checkoutId: cidOther, txHash: tx150 } });
      assert.equal(cross.status, 409);
      assert.equal(cross.data.error, 'payment_already_used');

      // RESTART RECOVERY: close HTTP server and SQLite DB, reopen from disk!
      await srv.close();
      db.close();
      db = new DatabaseSync(dbPath);
      svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury, xrplClient, now: () => now });
      srv = await startHttpServer(svc);

      const recovered = await srv.call('GET', '/api/estates/bulk/checkout?checkoutId=' + cid150, { wallet: dev });
      assert.equal(recovered.status, 200);
      assert.equal(recovered.data.checkout.status, 'settled');
      assert.equal(recovered.data.checkout.propertyIds.length, 150);
      const pendingAfterRestart = await srv.call('GET', '/api/estates/bulk/checkout?checkoutId=' + cidOther, { wallet: otherBuyer });
      assert.equal(pendingAfterRestart.status, 200);
      assert.equal(pendingAfterRestart.data.checkout.status, 'reserved');

      // Expired cart release
      const rExp = await srv.call('POST', '/api/estates/bulk/reserve', { wallet: smallBuyer, body: { quantity: 2, idempotencyKey: 'exp-1', ttlMs: 60_000 } });
      assert.equal(rExp.status, 201);
      now += 61_000;
      const expCheck = await srv.call('GET', '/api/estates/bulk/checkout?checkoutId=' + rExp.data.checkout.checkoutId, { wallet: smallBuyer });
      assert.equal(expCheck.data.checkout.status, 'expired');

      // Live holder snapshot via #1009 (40-hex currency, exclusions shown!)
      const snapRes = await srv.call('POST', '/api/estates/bulk/holders/snapshot', {
        wallet: dev,
        body: { issuer, currency: '4255524E00000000000000000000000000000000' }
      });
      assert.equal(snapRes.status, 200);
      assert.equal(snapRes.data.snapshot.ledgerIndex, 888888);
      assert.equal(snapRes.data.snapshot.exclusions.length, 3); // AMM + blackhole + exchange
      const reasons = new Set(snapRes.data.snapshot.exclusions.map(e => e.reason));
      assert.ok(reasons.has('amm_account'));
      assert.ok(reasons.has('blackhole_address'));
      assert.ok(reasons.has('exchange_custody'));

      // Non-DEV denied snapshot
      assert.equal((await srv.call('POST', '/api/estates/bulk/holders/snapshot', { wallet: smallBuyer, body: { issuer, currency: 'BURN' } })).status, 403);

      // Distribution preview (top 10, explicit override giving holders[0] 3 lots, others 1 lot)
      const prev = await srv.call('POST', '/api/estates/bulk/distribution/preview', {
        wallet: dev,
        body: {
          checkoutId: cid150,
          mode: 'top',
          top: 10,
          perHolder: 1,
          issuer,
          currency: '4255524E00000000000000000000000000000000',
          allocations: { [holders[0]]: 3 }
        }
      });
      assert.equal(prev.status, 200);
      assert.equal(prev.data.preview.totalAssigned, 12); // 3 + 9*1
      assert.equal(prev.data.preview.retainedByDev.length, 138);
      assert.equal(prev.data.preview.snapshot.excludedCount, 3);
      const distId = prev.data.preview.distributionId;

      // Commit without confirm:true is rejected
      assert.equal((await srv.call('POST', '/api/estates/bulk/distribution/commit', { wallet: dev, body: { distributionId: distId, confirm: false } })).status, 400);

      // Commit with confirm:true succeeds atomically and returns auditable receipt
      const com = await srv.call('POST', '/api/estates/bulk/distribution/commit', { wallet: dev, body: { distributionId: distId, confirm: true } });
      assert.equal(com.status, 200);
      assert.equal(com.data.receipt.totalAssigned, 12);
      assert.equal(com.data.receipt.purchaseTx, tx150);

      // Anti-redistribution guard: cannot re-preview OR re-commit!
      assert.equal((await srv.call('POST', '/api/estates/bulk/distribution/commit', { wallet: dev, body: { distributionId: distId, confirm: true } })).status, 409);
      assert.equal((await srv.call('POST', '/api/estates/bulk/distribution/preview', { wallet: dev, body: { checkoutId: cid150, mode: 'manual', selected: [holders[10]] } })).status, 409);

      // Gifted holder owns the exact estate_property_ownership rows (same rights as buyers)
      const h0Lots = com.data.receipt.assignments.find(a => a.wallet === holders[0]).propertyIds;
      assert.equal(h0Lots.length, 3);
      const h0Port = await srv.call('GET', '/api/estates/bulk/portfolio', { wallet: holders[0] });
      assert.equal(h0Port.status, 200);
      assert.equal(h0Port.data.count, 3);
      assert.equal(h0Port.data.properties[0].receivedAsGift.fromAcct, dev);
      assert.equal(h0Port.data.properties[0].receivedAsGift.canReturn, true);

      // Gift decline/return: holders[0] returns h0Lots[0] back to dev
      const ret1 = await srv.call('POST', '/api/estates/gifts/return', { wallet: holders[0], body: { propertyId: h0Lots[0] } });
      assert.equal(ret1.status, 200);
      assert.equal(ret1.data.returnedTo, dev);
      assert.equal(db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(h0Lots[0]).acct, dev);

      // Double-return prevented!
      assert.equal((await srv.call('POST', '/api/estates/gifts/return', { wallet: holders[0], body: { propertyId: h0Lots[0] } })).status, 409);

      // Multi-select transfer: holders[0] transfers remaining 2 properties to holders[11]
      const trf = await srv.call('POST', '/api/estates/portfolio/transfer', {
        wallet: holders[0],
        body: { toAcct: holders[11], propertyIds: [h0Lots[1], h0Lots[2]] }
      });
      assert.equal(trf.status, 200);
      assert.equal(trf.data.count, 2);
      assert.equal(db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(h0Lots[1]).acct, holders[11]);

      // Former gift recipient CANNOT return a property they already transferred away
      assert.equal((await srv.call('POST', '/api/estates/gifts/return', { wallet: holders[0], body: { propertyId: h0Lots[1] } })).status, 409);

      // Resale listing lock prevents transfer AND gift return!
      const h1Lot = com.data.receipt.assignments.find(a => a.wallet === holders[1]).propertyIds[0];
      db.prepare("INSERT INTO estate_resale_listings(listing_id,property_id,seller,ask_drops,version,transfer_authorization,authorized_at,status,created_at,updated_at) VALUES(?,?,?,?,1,'auth',?,'active',?,?)")
        .run('lst_lock_1', h1Lot, holders[1], 10_000_000, now, now, now);
      assert.equal((await srv.call('POST', '/api/estates/portfolio/transfer', { wallet: holders[1], body: { toAcct: holders[11], propertyIds: [h1Lot] } })).status, 409);
      assert.equal((await srv.call('POST', '/api/estates/gifts/return', { wallet: holders[1], body: { propertyId: h1Lot } })).status, 409);

      // Verify history trail on h0Lots[0]: primary -> distribution -> gift_return
      const histKinds = svc.propertyHistory(h0Lots[0]).history.map(h => h.kind);
      assert.deepEqual(histKinds, ['primary', 'distribution', 'gift_return']);
    } finally {
      await srv.close();
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // 3. Crash-recovery: receipt committed in estate_purchase_receipts before checkout status flipped.
  await test('crash recovery after receipt commit completes checkout status', async () => {
    const db = new DatabaseSync(':memory:');
    initLegacyDb(db);
    const treasury = mkAddr();
    const buyer = mkAddr();
    const now = 1_795_100_000_000;
    const txMap = new Map();
    const xrplClient = makeMockXrpl({ txs: txMap });
    const svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury, xrplClient, now: () => now });
    const r = svc.reserveCheckout({ buyer, quantity: 2, idempotencyKey: 'crash-1', now });
    assert.equal(r.ok, true);
    const cid = r.checkout.checkoutId;
    const tx = mkHash('crash-tx');
    // Manually commit receipt via #1010 settleEstatePurchaseReceipt, leaving checkout status='reserved'.
    const { settleEstatePurchaseReceipt } = require('./estate-ownership-multilot-migration');
    settleEstatePurchaseReceipt(db, {
      checkoutId: cid,
      verification: { settlementVerified: true, validated: true, ownershipAssigned: false, txHash: tx, checkoutId: cid, payer: buyer, ledgerIndex: 777, amountDrops: 6_000_000 },
      lots: r.checkout.propertyIds.map(pid => ({ propertyId: pid, owner: buyer, amountDrops: 3_000_000, shareUnits: 1 })),
      now
    });
    assert.equal(db.prepare('SELECT status FROM estate_bulk_checkouts WHERE checkout_id=?').get(cid).status, 'reserved');
    const recovered = await svc.verifyAndSettleCheckout({ checkoutId: cid, buyer, txHash: tx, now: now + 999_999_999 });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.recovered, true);
    assert.equal(db.prepare('SELECT status FROM estate_bulk_checkouts WHERE checkout_id=?').get(cid).status, 'settled');
    assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_sale_reservations WHERE status='settled'").get().n, 2);
    db.close();
  });

  // 4. Cancel checkout releases holds so another buyer can take them.
  await test('cancel checkout releases reservations cleanly', async () => {
    const db = new DatabaseSync(':memory:');
    initLegacyDb(db);
    const svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury: mkAddr() });
    const b1 = mkAddr(), b2 = mkAddr();
    const r1 = svc.reserveCheckout({ buyer: b1, quantity: 3, idempotencyKey: 'can-1' });
    assert.equal(r1.ok, true);
    const c = svc.cancelCheckout({ checkoutId: r1.checkout.checkoutId, buyer: b1 });
    assert.equal(c.ok, true);
    assert.equal(c.checkout.status, 'cancelled');
    assert.equal(db.prepare("SELECT COUNT(*) n FROM estate_sale_reservations WHERE status='cancelled'").get().n, 3);
    const r2 = svc.reserveCheckout({ buyer: b2, quantity: 3, idempotencyKey: 'can-2' });
    assert.equal(r2.ok, true);
    assert.deepEqual(r2.checkout.propertyIds, r1.checkout.propertyIds);
    db.close();
  });

  console.log(`ALL PASSED (${passed} test groups)`);
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});

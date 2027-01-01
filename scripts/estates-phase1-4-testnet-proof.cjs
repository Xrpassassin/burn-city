'use strict';
// Explicit real signed XRPL Testnet proof for Phase 1.4A bulk checkout + gifting pipeline.
// Uses FRESH faucet-funded Testnet wallets only. Never touches mainnet, real treasury, or secrets.
// Usage: node scripts/estates-phase1-4-testnet-proof.cjs --send-testnet

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { Client, Wallet, xrpToDrops } = require('xrpl');
const { createEstateBulkCheckout } = require('../server/estate-bulk-checkout');
const { handleEstateBulkRequest } = require('../server/estate-bulk-http');

const ENDPOINT = process.argv.includes('--use-honeycluster')
  ? 'wss://testnet.honeycluster.io/'
  : 'wss://s.altnet.rippletest.net:51233/';

const hex = s => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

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
  `);
}

async function startHttp(service) {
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
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (method, p, { wallet, body } = {}) => {
    const headers = {};
    if (wallet) headers['x-test-wallet'] = wallet;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const r = await fetch(base + p, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json() };
  };
  return { server, call, close: () => new Promise(r => server.close(r)) };
}

async function sendSignedPayment(client, wallet, { destination, drops, memoType, memoData }) {
  const tx = {
    TransactionType: 'Payment',
    Account: wallet.address,
    Destination: destination,
    Amount: String(drops),
    Memos: [{ Memo: { MemoType: hex(memoType), MemoData: hex(memoData) } }]
  };
  const prepared = await client.autofill(tx);
  const signed = wallet.sign(prepared);
  const result = await client.submitAndWait(signed.tx_blob);
  assert.equal(result.result.validated, true, 'payment must be validated');
  assert.equal(result.result.meta.TransactionResult, 'tesSUCCESS', 'payment must succeed');
  return {
    txHash: result.result.hash.toUpperCase(),
    ledgerIndex: result.result.ledger_index
  };
}

async function fundFresh(client, amountXrp) {
  const w = Wallet.generate();
  await client.fundWallet(w, { amount: String(amountXrp), faucetHost: 'faucet.altnet.rippletest.net', faucetPath: '/accounts' });
  return w;
}

async function run() {
  if (!process.argv.includes('--send-testnet')) {
    throw new Error('requires --send-testnet (fresh faucet-funded XRPL Testnet wallets only)');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-testnet-proof-'));
  const dbPath = path.join(tmpDir, 'testnet-proof.db');
  const client = new Client(ENDPOINT, { connectionTimeout: 15000, timeout: 25000 });
  let db = null;
  let srv = null;

  try {
    await client.connect();
    const info = (await client.request({ command: 'server_info' })).result.info;
    assert.equal(info.network_id, 1, 'Abort: not XRPL Testnet (network_id !== 1)');
    const startLedger = info.validated_ledger?.seq;
    assert.ok(Number.isSafeInteger(startLedger), 'Missing validated Testnet ledger');

    // Fund fresh wallets in parallel (dev needs 75 XRP + 450 XRP + fees => 600 XRP).
    const [treasury, dev, competingDev, h1, h2] = await Promise.all([
      fundFresh(client, 20),
      fundFresh(client, 600),
      fundFresh(client, 50),
      fundFresh(client, 15),
      fundFresh(client, 15)
    ]);

    db = new DatabaseSync(dbPath);
    initLegacyDb(db);
    let svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury: treasury.address, xrplClient: client });
    srv = await startHttp(svc);
    svc.ensureSchema();

    // 1. Real signed 75 XRP primary purchase to qualify dev (>= 75 XRP verified historical spend).
    const devSeedPay = await sendSignedPayment(client, dev, {
      destination: treasury.address,
      drops: xrpToDrops(75),
      memoType: 'burncity/estates',
      memoData: 'starter-04-proof'
    });
    db.prepare('INSERT INTO estate_property_ownership(property_id,acct,purchase_tx,purchase_amount_drops,share_units,purchased_at) VALUES(?,?,?,?,?,?)')
      .run('starter-04', dev.address, devSeedPay.txHash, 75_000_000, 25, Date.now());
    db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)")
      .run('starter-04', dev.address, 75_000_000, devSeedPay.txHash, Date.now());

    const elig = await srv.call('GET', '/api/estates/bulk/dev-eligibility', { wallet: dev.address });
    assert.equal(elig.status, 200);
    assert.equal(elig.data.eligible, true);
    assert.equal(elig.data.totalXrp, 75);

    // 2. Simultaneous competing reservations: 150 trailers (dev) + 3 trailers (competingDev).
    const [r150, rComp] = await Promise.all([
      srv.call('POST', '/api/estates/bulk/reserve', { wallet: dev.address, body: { quantity: 150, idempotencyKey: 'tn-150' } }),
      srv.call('POST', '/api/estates/bulk/reserve', { wallet: competingDev.address, body: { quantity: 3, idempotencyKey: 'tn-comp-3' } })
    ]);
    assert.equal(r150.status, 201);
    assert.equal(rComp.status, 201);
    assert.equal(r150.data.checkout.totalDrops, 450_000_000);
    assert.equal(rComp.data.checkout.totalDrops, 9_000_000);
    const devIds = new Set(r150.data.checkout.propertyIds);
    assert.equal(devIds.size, 150);
    for (const pid of rComp.data.checkout.propertyIds) {
      assert.ok(!devIds.has(pid), 'Simultaneous reservation overlap detected: ' + pid);
    }

    // 3. Real signed 450 XRP payment (dev) & 9 XRP payment (competingDev) in parallel!
    const [pay150, payComp] = await Promise.all([
      sendSignedPayment(client, dev, {
        destination: treasury.address,
        drops: r150.data.checkout.totalDrops,
        memoType: r150.data.checkout.memoType,
        memoData: r150.data.checkout.memoData
      }),
      sendSignedPayment(client, competingDev, {
        destination: treasury.address,
        drops: rComp.data.checkout.totalDrops,
        memoType: rComp.data.checkout.memoType,
        memoData: rComp.data.checkout.memoData
      })
    ]);

    // 4. Settle 150 distinct titles via real HTTP /api/estates/bulk/confirm!
    const set150 = await srv.call('POST', '/api/estates/bulk/confirm', {
      wallet: dev.address,
      body: { checkoutId: r150.data.checkout.checkoutId, txHash: pay150.txHash }
    });
    assert.equal(set150.status, 200);
    assert.equal(set150.data.replayed, false);
    assert.equal(set150.data.propertyIds.length, 150);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE purchase_tx=?').get(pay150.txHash).n, 150);

    // 5. Duplicate/replay rejection: exact replay (idempotent) + cross-checkout reuse (409 payment_already_used)!
    const replay150 = await srv.call('POST', '/api/estates/bulk/confirm', {
      wallet: dev.address,
      body: { checkoutId: r150.data.checkout.checkoutId, txHash: pay150.txHash }
    });
    assert.equal(replay150.status, 200);
    assert.equal(replay150.data.replayed, true);

    const crossReuse = await srv.call('POST', '/api/estates/bulk/confirm', {
      wallet: competingDev.address,
      body: { checkoutId: rComp.data.checkout.checkoutId, txHash: pay150.txHash }
    });
    assert.equal(crossReuse.status, 409);
    assert.equal(crossReuse.data.error, 'payment_already_used');

    // 6. Settle competingDev checkout with its own 9 XRP payment (distinct titles).
    const setComp = await srv.call('POST', '/api/estates/bulk/confirm', {
      wallet: competingDev.address,
      body: { checkoutId: rComp.data.checkout.checkoutId, txHash: payComp.txHash }
    });
    assert.equal(setComp.status, 200);
    assert.equal(setComp.data.propertyIds.length, 3);

    // 7. Create a still-pending checkout, RESTART server + reopen DB from disk, verify everything survives!
    const pendBefore = await srv.call('POST', '/api/estates/bulk/reserve', {
      wallet: dev.address,
      body: { quantity: 1, idempotencyKey: 'tn-restart-pend' }
    });
    assert.equal(pendBefore.status, 201);

    await srv.close();
    db.close();
    db = new DatabaseSync(dbPath);
    svc = createEstateBulkCheckout(db, { isEnabled: () => true, treasury: treasury.address, xrplClient: client });
    srv = await startHttp(svc);

    const after150 = await srv.call('GET', '/api/estates/bulk/checkout?checkoutId=' + r150.data.checkout.checkoutId, { wallet: dev.address });
    assert.equal(after150.status, 200);
    assert.equal(after150.data.checkout.status, 'settled');
    assert.equal(after150.data.checkout.propertyIds.length, 150);

    const afterPend = await srv.call('GET', '/api/estates/bulk/checkout?checkoutId=' + pendBefore.data.checkout.checkoutId, { wallet: dev.address });
    assert.equal(afterPend.status, 200);
    assert.equal(afterPend.data.checkout.status, 'reserved');

    // 8. Automatic distribution preview + commit + anti-redistribution guard + gift return + transfer!
    const prev = await srv.call('POST', '/api/estates/bulk/distribution/preview', {
      wallet: dev.address,
      body: {
        checkoutId: r150.data.checkout.checkoutId,
        mode: 'manual',
        allocations: [
          { wallet: h1.address, quantity: 2 },
          { wallet: h2.address, quantity: 1 }
        ]
      }
    });
    assert.equal(prev.status, 200);
    assert.equal(prev.data.preview.totalAssigned, 3);
    assert.equal(prev.data.preview.retainedByDev.length, 147);

    const com = await srv.call('POST', '/api/estates/bulk/distribution/commit', {
      wallet: dev.address,
      body: { distributionId: prev.data.preview.distributionId, confirm: true }
    });
    assert.equal(com.status, 200);
    assert.equal(com.data.receipt.totalAssigned, 3);

    // Anti-redistribution guard
    const redist = await srv.call('POST', '/api/estates/bulk/distribution/commit', {
      wallet: dev.address,
      body: { distributionId: prev.data.preview.distributionId, confirm: true }
    });
    assert.equal(redist.status, 409);
    assert.equal(redist.data.error, 'already_distributed');

    const h1Lots = com.data.receipt.assignments.find(a => a.wallet === h1.address).propertyIds;
    const h2Lot = com.data.receipt.assignments.find(a => a.wallet === h2.address).propertyIds[0];

    // Gift return by h2 -> returns to dev
    const ret = await srv.call('POST', '/api/estates/gifts/return', { wallet: h2.address, body: { propertyId: h2Lot } });
    assert.equal(ret.status, 200);
    assert.equal(ret.data.returnedTo, dev.address);

    // Multi-select transfer by h1 -> transfers 2 lots to h2
    const trf = await srv.call('POST', '/api/estates/portfolio/transfer', {
      wallet: h1.address,
      body: { toAcct: h2.address, propertyIds: h1Lots }
    });
    assert.equal(trf.status, 200);
    assert.equal(trf.data.count, 2);

    const totalOwnedRows = db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n;
    assert.equal(totalOwnedRows, 154); // 1 starter + 150 dev bulk + 3 competing bulk

    const summary = {
      ok: true,
      network: 'xrpl-testnet',
      endpoint: ENDPOINT,
      startLedger,
      wallets: {
        treasury: treasury.address,
        dev: dev.address,
        competingDev: competingDev.address,
        holder1: h1.address,
        holder2: h2.address
      },
      transactions: {
        devQualifying75Xrp: devSeedPay,
        bulk150Lots450Xrp: pay150,
        competing3Lots9Xrp: payComp
      },
      checks: {
        distinctBulkTitlesSettled: 150,
        totalOwnedRowsAfterAll: totalOwnedRows,
        simultaneousOverlap: 0,
        replayIdempotent: true,
        crossCheckoutReuseRejected: '409 payment_already_used',
        restartRecoveredSettledAndPending: true,
        distributionAssigned: 3,
        distributionRetainedByDev: 147,
        antiRedistributionRejected: '409 already_distributed',
        giftReturned: h2Lot,
        multiSelectTransferred: h1Lots
      }
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (srv) await srv.close().catch(() => {});
    if (db) db.close();
    await client.disconnect().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});

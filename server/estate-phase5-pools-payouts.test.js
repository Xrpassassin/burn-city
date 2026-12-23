'use strict';
// Estates Phase 5A: staged 3-pool funding config, DEV PLX/project-token 50/50 pool proposals,
// 2-slot payout preferences and multi-lot contribution share accounting. All financial paths OFF.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Wallet } = require('xrpl');

const PF = require('./estate-pool-funding');
const PP = require('./estate-payout-preferences');
const { contributionSnapshot, previewFutureProfitDistribution } = require('./estate-rlusd-contribution-shares');
const { createEstateCapitalAllocation } = require('./estate-capital-allocation');
const { migrateEstateOwnershipReceipts, settleEstatePurchaseReceipt } = require('./estate-ownership-multilot-migration');

const W = () => Wallet.generate().address;
const DEV = W(), SMALL = W(), ADMIN = W(), OTHER = W(), HOLDER = W();
const TOKEN_ISSUER = W(), TOKEN_ISSUER2 = W(), TOKEN_ISSUER3 = W();
const ADMIN_TOKEN = 'phase5-test-admin-token';
const H = n => require('node:crypto').createHash('sha256').update('p5a:' + n).digest('hex').toUpperCase();
const T0 = 1_790_000_000_000;

function legacySchema(db) {
  db.exec(`CREATE TABLE estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE,
   purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL);
  CREATE TABLE estate_ownership_history (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL,
   kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops >= 0), tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL);`);
}
function primary(db, pid, acct, seed, drops, weight, when = T0, policy = 3) {
  const tx = H(seed);
  db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run(pid, acct, tx, drops, weight, when);
  db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)").run(pid, acct, drops, tx, when);
  createEstateCapitalAllocation(db, { policyVersion: policy }).record({ property_id: pid, acct, purchase_tx: tx, purchase_amount_drops: drops });
  return tx;
}

const pools = new Map();
const verifyPool = async ({ issuer, currency }) => pools.get(issuer + ':' + currency) || { poolExists: false, error: 'amm_not_found', source: 'injected' };
const goodPool = { poolExists: true, frozen: false, unauthorized: false, plxAmount: 50000, tokenAmount: 1000000, tradingFee: 500, ledgerIndex: 100, source: 'injected' };

function setup({ file = ':memory:', adminToken = ADMIN_TOKEN, adminAccounts = new Set([ADMIN]), env = {} } = {}) {
  const db = new DatabaseSync(file);
  legacySchema(db);
  primary(db, 'starter-01', DEV, 'dev-starter', 75000000, 25);
  primary(db, 'trailer-01', SMALL, 'small-trailer', 3000000, 1);
  const funding = PF.createEstatePoolFunding({ db, env, verifyPool, adminAccounts, adminTokenConfigured: () => !!adminToken, treasury: 'rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb' });
  const prefs = PP.createEstatePayoutPreferences({ db, env, approvedDevTokens: () => funding.approvedDevTokens() });
  return { db, funding, prefs, adminToken };
}

function startServer(s) {
  const known = [DEV, SMALL, ADMIN, OTHER, HOLDER];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ip = req.socket.remoteAddress;
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const account = known.includes(tok) ? tok : null;
    const supplied = Buffer.from(String(req.headers['x-admin-token'] || ''));
    const expected = Buffer.from(s.adminToken || '');
    if (PF.isPoolFundingRoute(url.pathname)) {
      const adminTokenValid = !!s.adminToken && supplied.length === expected.length && supplied.equals(expected);
      const out = await PF.handlePoolFundingRequest({ service: s.funding, req, url, ip, account, adminTokenValid });
      return json(out.status, out.body);
    }
    if (PP.isPayoutPreferencesRoute(url.pathname)) {
      const out = await PP.handlePayoutPreferencesRequest({ service: s.prefs, req, url, account });
      return json(out.status, out.body);
    }
    if (url.pathname.startsWith('/api/estates/')) return json(account ? 404 : 401, { error: account ? 'not_found' : 'sign_in_with_xaman' });
    return json(404, {});
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}
async function call(port, method, p, { body, token, adminToken } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  if (adminToken) headers['x-admin-token'] = adminToken;
  const r = await fetch('http://127.0.0.1:' + port + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}

test('3-pool staged base config + read-only policy v3 comparison; payouts disabled by default', async () => {
  const s = setup();
  const { server, port } = await startServer(s);
  try {
    assert.deepEqual([...PF.BASE_POOLS], ['IMG/RLUSD', 'IMG/XRP', 'IMG/PLX']);
    assert.equal(PF.STAGED_BASE_POOL_CONFIG.active, false);
    const r = await call(port, 'GET', '/api/estates/pool-funding');
    assert.equal(r.status, 200);
    assert.equal(r.body.payoutsEnabled, false);
    assert.equal(r.body.liveAllocationChanged, false);
    assert.equal(r.body.livePolicySummary.recordedPolicyVersion, 3);
    assert.equal(r.body.livePolicySummary.imgRlusdBps, 9900);
    assert.equal(r.body.livePolicySummary.imgXrpBps, 0);
    assert.equal(r.body.livePolicySummary.imgPlxBps, 0);
    assert.equal(r.body.livePolicySummary.readOnly, true);
    assert.deepEqual(r.body.comparison.map(c => [c.pool, c.livePolicyV3Bps]), [['IMG/RLUSD', 9900], ['IMG/XRP', 0], ['IMG/PLX', 0]]);
    const d = await call(port, 'GET', '/api/estates/dev-pools');
    assert.equal(d.status, 200);
    assert.equal(d.body.payoutsEnabled, false);
    assert.deepEqual(d.body.basePools, ['IMG/RLUSD', 'IMG/XRP', 'IMG/PLX']);
    assert.ok(d.body.livePolicySummary);
    assert.deepEqual(d.body.approvedDevPools, []);
    assert.deepEqual(d.body.proposals, []);
    assert.equal(s.db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_dev_pool_proposals'").get(), undefined, 'reads never create tables');
    assert.equal((await call(port, 'POST', '/api/estates/dev-pools')).status, 405);
  } finally { server.close(); }
});

test('DEV proposal: < 75 XRP rejected 403; unauthenticated 401; invalid tokens 400', async () => {
  const s = setup();
  const { server, port } = await startServer(s);
  try {
    pools.set(TOKEN_ISSUER + ':COO', goodPool);
    let r = await call(port, 'POST', '/api/estates/dev-pools/propose', { body: { issuer: TOKEN_ISSUER, currency: 'COO' } });
    assert.equal(r.status, 401);
    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: SMALL, body: { issuer: TOKEN_ISSUER, currency: 'COO' } });
    assert.equal(r.status, 403);
    assert.equal(r.body.error, 'dev_eligibility_required');
    assert.equal(r.body.verifiedPrimarySpendXrp, 3);
    for (const [body, err] of [
      [{ issuer: TOKEN_ISSUER, currency: 'XRP' }, 'xrp_not_allowed'],
      [{ issuer: TOKEN_ISSUER, currency: '0000000000000000000000005852500000000000' }, 'xrp_not_allowed'],
      [{ issuer: 'not-an-address', currency: 'COO' }, 'invalid_issuer'],
      [{ issuer: 'rrrrrrrrrrrrrrrrrrrrBZbvji', currency: 'COO' }, 'blackhole_issuer'],
      [{ issuer: PF.PLX_ISSUER, currency: 'PLX' }, 'self_issuer_plx'],
      [{ issuer: TOKEN_ISSUER, currency: 'TOOLONG' }, 'invalid_currency'],
      [{ issuer: TOKEN_ISSUER, currency: 'COO', note: '<script>' }, 'invalid_note']
    ]) {
      r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.body.error, err);
    }
    assert.equal(s.db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_dev_pool_proposals'").get(), undefined, 'nothing recorded for rejected requests');
  } finally { server.close(); }
});

test('DEV proposal >= 75 XRP: passing checks -> pending_admin_review; failures recorded cleanly; public list redacts', async () => {
  const s = setup();
  const { server, port } = await startServer(s);
  try {
    pools.set(TOKEN_ISSUER + ':COO', goodPool);
    pools.set(TOKEN_ISSUER2 + ':THN', { ...goodPool, plxAmount: 5 });
    pools.set(TOKEN_ISSUER3 + ':FRZ', { ...goodPool, frozen: true });
    let r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER, currency: 'COO', note: 'My project token' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.proposal.status, 'pending_admin_review');
    for (const k of ['eligibility', 'poolExists', 'liquidity', 'reserve', 'treasury']) assert.equal(r.body.proposal.checks[k].ok, true, k);
    assert.equal(r.body.payoutsEnabled, false);

    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER2, currency: 'THN' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, false);
    assert.equal(r.body.proposal.status, 'checks_failed');
    assert.equal(r.body.proposal.checks.poolExists.ok, true);
    assert.equal(r.body.proposal.checks.liquidity.ok, false);
    assert.equal(r.body.proposal.checks.liquidity.reason, 'thin_liquidity');

    const MISSING = W();
    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: MISSING, currency: 'NON' } });
    assert.equal(r.body.proposal.status, 'checks_failed');
    assert.equal(r.body.proposal.checks.poolExists.ok, false);
    assert.equal(r.body.proposal.checks.poolExists.reason, 'amm_not_found');

    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER3, currency: 'FRZ' } });
    assert.equal(r.body.proposal.checks.poolExists.ok, false);
    assert.equal(r.body.proposal.checks.poolExists.reason, 'pool_or_issuer_frozen');

    const s2 = setup();
    const f2 = PF.createEstatePoolFunding({ db: s2.db, verifyPool, treasuryCheck: async () => ({ ok: false, reason: 'treasury_exposure' }) });
    const t2 = await f2.propose(DEV, { issuer: TOKEN_ISSUER, currency: 'COO' });
    assert.equal(t2.proposal.status, 'checks_failed');
    assert.equal(t2.proposal.checks.treasury.reason, 'treasury_exposure');
    const f3 = PF.createEstatePoolFunding({ db: s2.db, verifyPool, reserveCheck: async () => ({ ok: false, reason: 'reserve_low' }) });
    const t3 = await f3.propose(DEV, { issuer: TOKEN_ISSUER, currency: 'COO' });
    assert.equal(t3.proposal.checks.reserve.reason, 'reserve_low');
    const treas = PF.createEstatePoolFunding({ db: s2.db, verifyPool, treasury: TOKEN_ISSUER });
    assert.equal((await treas.propose(DEV, { issuer: TOKEN_ISSUER, currency: 'COO' })).proposal.checks.treasury.reason, 'issuer_is_treasury');

    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER, currency: 'COO' } });
    assert.equal(r.status, 409, 'duplicate open proposal rejected');

    const d = await call(port, 'GET', '/api/estates/dev-pools');
    assert.equal(d.body.proposals.length, 4);
    for (const p of d.body.proposals) { assert.equal('proposer' in p, false); assert.equal('note' in p, false); assert.equal('reviewedBy' in p, false); }
  } finally { server.close(); }
});

test('admin review fails closed without admin token/allowlist; approve/reject never move funds', async () => {
  const s = setup();
  const { server, port } = await startServer(s);
  try {
    pools.set(TOKEN_ISSUER + ':COO', goodPool);
    pools.set(TOKEN_ISSUER2 + ':THN', { ...goodPool, plxAmount: 5 });
    const ok = (await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER, currency: 'COO' } })).body.proposal.proposalId;
    const bad = (await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER2, currency: 'THN' } })).body.proposal.proposalId;
    let r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, body: { proposalId: ok, decision: 'approve' } });
    assert.equal(r.status, 403, 'no admin token');
    r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, adminToken: 'wrong', body: { proposalId: ok, decision: 'approve' } });
    assert.equal(r.status, 403, 'wrong admin token');
    r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: DEV, adminToken: ADMIN_TOKEN, body: { proposalId: ok, decision: 'approve' } });
    assert.equal(r.status, 403, 'non-admin account');
    r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { proposalId: ok, decision: 'approve' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.proposal.status, 'approved');
    assert.equal(r.body.fundsMoved, false);
    assert.equal(r.body.activated, false);
    assert.equal(r.body.payoutsEnabled, false);
    r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { proposalId: bad, decision: 'reject' } });
    assert.equal(r.body.proposal.status, 'rejected');
    r = await call(port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, adminToken: ADMIN_TOKEN, body: { proposalId: bad, decision: 'approve' } });
    assert.equal(r.status, 409);
    const d = await call(port, 'GET', '/api/estates/dev-pools');
    assert.equal(d.body.approvedDevPools.length, 1);
    assert.equal(d.body.approvedDevPools[0].issuer, TOKEN_ISSUER);
  } finally { server.close(); }
  const s3 = setup({ adminToken: '' });
  const h3 = await startServer(s3);
  try {
    const r = await call(h3.port, 'POST', '/api/estates/dev-pools/review', { token: ADMIN, adminToken: 'anything', body: { proposalId: 'dvp_' + 'a'.repeat(20), decision: 'approve' } });
    assert.equal(r.status, 403, 'unconfigured admin token fails closed');
  } finally { h3.server.close(); }
});

test('2-slot payout preferences: defaults, validation, approved DEV token, persistence, 401', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p5a-'));
  const file = path.join(dir, 'prefs.db');
  let s = setup({ file });
  pools.set(TOKEN_ISSUER + ':COO', goodPool);
  pools.set(TOKEN_ISSUER2 + ':PEN', goodPool);
  const approvedId = (await s.funding.propose(DEV, { issuer: TOKEN_ISSUER, currency: 'COO' })).proposal.proposalId;
  const pendingId = (await s.funding.propose(DEV, { issuer: TOKEN_ISSUER2, currency: 'PEN' })).proposal.proposalId;
  s.funding.review({ account: ADMIN, adminTokenValid: true }, { proposalId: approvedId, decision: 'approve' });
  const h = await startServer(s);
  try {
    let r = await call(h.port, 'GET', '/api/estates/payout-preferences');
    assert.equal(r.status, 401);
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { body: { slot1: 'XRP' } });
    assert.equal(r.status, 401);
    r = await call(h.port, 'GET', '/api/estates/payout-preferences', { token: HOLDER });
    assert.equal(r.status, 200);
    assert.equal(r.body.slot1, 'IMG');
    assert.equal(r.body.slot2, 'XRP');
    assert.equal(r.body.payoutsEnabled, false);
    assert.equal(r.body.approvedDevTokens.length, 1);
    assert.equal(s.db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_payout_preferences'").get(), undefined, 'GET does not create table');

    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'PLX' } });
    assert.equal(r.status, 400); assert.equal(r.body.error, 'invalid_slot1');
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot2: 'IMG' } });
    assert.equal(r.status, 400); assert.equal(r.body.error, 'invalid_slot2');
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot2: { issuer: TOKEN_ISSUER2, currency: 'PEN' } } });
    assert.equal(r.status, 400); assert.equal(r.body.error, 'dev_token_not_approved', 'pending token rejected');
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot2: { issuer: W(), currency: 'NOP' } } });
    assert.equal(r.status, 400); assert.equal(r.body.error, 'dev_token_not_approved');
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'XRP', slot2: { issuer: W(), currency: 'NOP' } } });
    assert.equal(r.status, 400);
    assert.equal((await call(h.port, 'GET', '/api/estates/payout-preferences', { token: HOLDER })).body.slot1, 'IMG', 'failed save is atomic');

    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'XRP', slot2: { issuer: TOKEN_ISSUER, currency: 'COO' } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.slot1, 'XRP');
    assert.equal(r.body.slot2.issuer, TOKEN_ISSUER);
    assert.equal(r.body.slot2.currency, 'COO');
    assert.ok(r.body.updatedAt);
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: OTHER, body: { slot1: 'IMG', slot2: 'XRP' } });
    assert.equal(r.status, 200);
  } finally { h.server.close(); }
  s.db.close();
  const db2 = new DatabaseSync(file);
  const funding2 = PF.createEstatePoolFunding({ db: db2, verifyPool, adminAccounts: new Set([ADMIN]), adminTokenConfigured: () => true });
  const prefs2 = PP.createEstatePayoutPreferences({ db: db2, approvedDevTokens: () => funding2.approvedDevTokens() });
  const again = prefs2.get(HOLDER);
  assert.equal(again.slot1, 'XRP');
  assert.equal(again.slot2.currency, 'COO');
  assert.equal(prefs2.get(OTHER).slot2, 'XRP');
  const upd = prefs2.save(HOLDER, { slot1: 'IMG' });
  assert.equal(upd.slot1, 'IMG');
  assert.equal(upd.slot2.currency, 'COO', 'slots are independent');
  assert.equal(prefs2.save(HOLDER, { slot2: 'XRP' }).slot1, 'IMG');
  assert.ok(pendingId);
  db2.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('multi-lot share accounting: original + bulk trailers + DEV-gifted lots, zero double counting', () => {
  const db = new DatabaseSync(':memory:');
  legacySchema(db);
  primary(db, 'trailer-01', DEV, 'o1', 3000000, 1, T0, 2);
  primary(db, 'starter-04', OTHER, 'o2', 75000000, 25, T0, 3);
  migrateEstateOwnershipReceipts(db, { now: T0 });
  const bulkTx = H('bulk');
  const lots = ['trailer-0011', 'trailer-0012', 'trailer-0013'].map(propertyId => ({ propertyId, owner: DEV, amountDrops: 3000000, shareUnits: 1 }));
  const settled = settleEstatePurchaseReceipt(db, { checkoutId: 'bulk_checkout_0001',
    verification: { settlementVerified: true, validated: true, ownershipAssigned: false, txHash: bulkTx, checkoutId: 'bulk_checkout_0001', payer: DEV, ledgerIndex: 5, amountDrops: 9000000 },
    lots, now: T0 + 10 });
  assert.equal(settled.replayed, false);
  db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER, 'trailer-0012');
  db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER, 'trailer-0013');

  const snap = contributionSnapshot(db, T0 + 100);
  assert.equal(snap.length, 3, 'one contribution per verified purchase tx');
  const bulk = snap.find(c => c.purchaseTx === bulkTx);
  assert.equal(bulk.contributionDrops, '9000000', 'bulk payment counted once, sum of lot amounts');
  assert.equal(bulk.owner, DEV, 'bulk contribution stays with original DEV buyer after gifts');
  assert.equal(bulk.lotCount, 3);
  assert.deepEqual([...bulk.propertyIds], ['trailer-0011', 'trailer-0012', 'trailer-0013']);
  const total = snap.reduce((a, c) => a + BigInt(c.contributionDrops), 0n);
  assert.equal(total, 87000000n);
  const preview = previewFutureProfitDistribution(db, { realizedAtMs: T0 + 100, realizedProfitUnits: '8700' });
  assert.equal(preview.owners.find(o => o.owner === DEV).contributionDrops, '12000000');
  assert.equal(preview.owners.find(o => o.owner === OTHER).contributionDrops, '75000000');
  assert.equal(preview.owners.find(o => o.owner === HOLDER), undefined, 'gift recipient inherits no purchase contribution');
  assert.equal(preview.distributionsAuthorized, false);
  assert.equal(contributionSnapshot(db, T0 + 5).length, 2, 'temporal cutoff excludes later bulk purchase');

  db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER, 'trailer-01');
  const after = contributionSnapshot(db, T0 + 100);
  assert.equal(after.find(c => c.propertyId === 'trailer-01').owner, DEV);
  assert.equal(after.length, 3);

  db.prepare("UPDATE estate_property_ownership SET purchase_amount_drops=4000000 WHERE property_id='trailer-0011'").run();
  assert.throws(() => contributionSnapshot(db, T0 + 100), /settled_purchase_amount_conflict/);
  db.close();
});


test('Phase 5C: Phase 5B UI slot2 shape { slot2: "DEV", slot2Issuer, slot2Currency } accepted only for approved DEV tokens', async () => {
  const s = setup();
  pools.set(TOKEN_ISSUER + ':COO', goodPool);
  pools.set(TOKEN_ISSUER2 + ':PEN', goodPool);
  const approvedId = (await s.funding.propose(DEV, { issuer: TOKEN_ISSUER, currency: 'COO' })).proposal.proposalId;
  await s.funding.propose(DEV, { issuer: TOKEN_ISSUER2, currency: 'PEN' }); // stays pending
  s.funding.review({ account: ADMIN, adminTokenValid: true }, { proposalId: approvedId, decision: 'approve' });
  const h = await startServer(s);
  try {
    let r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'XRP', slot2: 'DEV', slot2TokenId: TOKEN_ISSUER + ':COO', slot2Issuer: TOKEN_ISSUER, slot2Currency: 'COO' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.slot1, 'XRP');
    assert.equal(r.body.slot2.issuer, TOKEN_ISSUER);
    assert.equal(r.body.slot2.currency, 'COO');
    assert.equal(r.body.payoutExecutionEnabled, false);
    r = await call(h.port, 'GET', '/api/estates/payout-preferences', { token: HOLDER });
    assert.equal(r.body.slot2.currency, 'COO', 'UI shape persists');

    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'IMG', slot2: 'dev', slot2Issuer: TOKEN_ISSUER, slot2Currency: 'COO' } });
    assert.equal(r.status, 200, 'lowercase dev accepted');
    assert.equal(r.body.slot2.currency, 'COO');

    for (const [body, err] of [
      [{ slot2: 'DEV', slot2Issuer: TOKEN_ISSUER2, slot2Currency: 'PEN' }, 'dev_token_not_approved'],
      [{ slot2: 'DEV', slot2Issuer: W(), slot2Currency: 'NOP' }, 'dev_token_not_approved'],
      [{ slot2: 'DEV' }, 'invalid_slot2_token'],
      [{ slot2: 'DEV', slot2Issuer: TOKEN_ISSUER }, 'invalid_slot2_token'],
      [{ slot2: 'DEV', slot2Issuer: 'not-an-address', slot2Currency: 'COO' }, 'invalid_slot2_token'],
      [{ slot2: 'DEV', slot2Issuer: TOKEN_ISSUER, slot2Currency: 'XRP' }, 'invalid_slot2_token']
    ]) {
      r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot1: 'XRP', ...body } });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.body.error, err, JSON.stringify(body));
    }
    r = await call(h.port, 'GET', '/api/estates/payout-preferences', { token: HOLDER });
    assert.equal(r.body.slot1, 'IMG'); assert.equal(r.body.slot2.currency, 'COO', 'rejected UI-shape saves are atomic');

    // Original object shape still works alongside the UI shape.
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot2: { issuer: TOKEN_ISSUER, currency: 'COO' } } });
    assert.equal(r.status, 200);
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { token: HOLDER, body: { slot2: 'XRP' } });
    assert.equal(r.status, 200); assert.equal(r.body.slot2, 'XRP');
    r = await call(h.port, 'POST', '/api/estates/payout-preferences', { body: { slot2: 'DEV', slot2Issuer: TOKEN_ISSUER, slot2Currency: 'COO' } });
    assert.equal(r.status, 401);
  } finally { h.server.close(); s.db.close(); }
});

test('Phase 5C: staged 45/45/10 DEV purchase split + 0.2 XRP PLX engine LP seed exposed read-only', async () => {
  const s = setup();
  const { server, port } = await startServer(s);
  const checkSplit = (a, where) => {
    assert.ok(a, where + ' devPurchaseAllocation');
    assert.equal(a.imgPlxBps, 4500, where);
    assert.equal(a.devTokenPlxBps, 4500, where);
    assert.equal(a.baseRemainderBps, 1000, where);
    assert.deepEqual(a.baseRemainderSplitBps, { imgXrpBps: 500, imgRlusdBps: 500 }, where);
    assert.equal(a.imgPlxBps + a.devTokenPlxBps + a.baseRemainderBps, 10000, where);
    assert.equal(a.baseRemainderSplitBps.imgXrpBps + a.baseRemainderSplitBps.imgRlusdBps, a.baseRemainderBps, where);
    assert.equal(a.legs.reduce((n, l) => n + l.bps, 0), 10000, where);
    assert.equal(a.active, false, where);
    assert.equal(a.fundsMoved, false, where);
  };
  const checkSeed = (x, where) => {
    assert.ok(x, where + ' firstPoolCreationLpSeed');
    assert.equal(x.targetXrpEquivalent, 0.2, where);
    assert.equal(x.destination, 'r9DW7jqMXqa32TaTujSxdxcpwnPgJayG8V', where);
    assert.equal(x.label, 'PLX engine', where);
    assert.equal(x.condition, 'when_first_to_create_token_plx_pool', where);
    assert.equal(x.requiresExplicitConfirmation, true, where);
    assert.equal(x.fundsMoved, false, where);
  };
  try {
    for (const p of ['/api/estates/pool-funding', '/api/estates/dev-pools']) {
      const r = await call(port, 'GET', p);
      assert.equal(r.status, 200);
      checkSplit(r.body.devPurchaseAllocation, p);
      checkSeed(r.body.firstPoolCreationLpSeed, p);
      assert.equal(r.body.liveAllocationChanged, false);
      assert.equal(r.body.payoutsEnabled, false);
    }
    assert.equal(PF.STAGED_BASE_POOL_CONFIG.active, false);
    assert.equal(s.db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_dev_pool_proposals'").get(), undefined, 'reads never create tables');

    pools.set(TOKEN_ISSUER + ':COO', goodPool);
    const MISSING = W();
    let r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: TOKEN_ISSUER, currency: 'COO' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    checkSplit(r.body.devPurchaseAllocation, 'propose');
    checkSeed(r.body.firstPoolCreationLpSeed, 'propose');
    assert.equal(r.body.fundsMoved, false);
    r = await call(port, 'POST', '/api/estates/dev-pools/propose', { token: DEV, body: { issuer: MISSING, currency: 'NON' } });
    assert.equal(r.body.proposal.status, 'checks_failed', 'pool not yet created (first-creator case)');
    checkSeed(r.body.firstPoolCreationLpSeed, 'propose checks_failed');
    assert.equal(r.body.fundsMoved, false);
  } finally { server.close(); s.db.close(); }
});

test('server.js wires Phase 5A routes ahead of the auth-gated estates block', () => {
  const src = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const wire = src.indexOf('PoolFunding.isPoolFundingRoute(url.pathname)');
  const prefs = src.indexOf('PayoutPrefs.isPayoutPreferencesRoute(url.pathname)');
  const gate = src.indexOf("if (url.pathname === '/api/estates' || url.pathname.startsWith('/api/estates/'))");
  assert.ok(wire > 0 && prefs > 0 && wire < gate && prefs < gate);
  assert.notEqual(process.env.ESTATES_PAYOUTS_ENABLED, '1');
});

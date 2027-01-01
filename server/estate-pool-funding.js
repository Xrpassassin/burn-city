'use strict';
// Estates Phase 5A: versioned STAGED 3-pool funding configuration (IMG/RLUSD, IMG/XRP, IMG/PLX),
// a read-only comparison against the live allocation policy, and optional DEV-proposed
// PLX/project-token 50/50 pool proposals with admin review.
//
// SAFETY: configuration + review records only. Nothing in this module signs, submits, swaps,
// deposits, withdraws, sweeps or pays anything, and nothing here changes the live allocation
// policy (v3 / v4). Real payout paths stay OFF: payoutsEnabled is false unless
// ESTATES_PAYOUTS_ENABLED=1, and even then this module never executes a payout.
// Approving a DEV pool proposal only records the admin decision; it never activates funding.

const crypto = require('node:crypto');
const { isValidClassicAddress } = require('xrpl');
const { POLICY } = require('./estate-capital-allocation');
const { getVerifiedEstateDevSpend, DEV_THRESHOLD_DROPS } = require('./estate-dev-spend');

const PLX_ISSUER = 'rGLEgQdktoN4Be5thhk6seg1HifGPBxY5Q';
const PLX_CURRENCY = 'PLX';
const BLACKHOLE_ADDRESSES = new Set([
  'rrrrrrrrrrrrrrrrrrrrrhoLvTp',
  'rrrrrrrrrrrrrrrrrrrrBZbvji',
  'rrrrrrrrrrrrrrrrrrrn5RM1rHd'
]);
const LSF_GLOBAL_FREEZE = 0x00400000;
const LSF_REQUIRE_AUTH = 0x00040000;
const LSF_AMM_FROZEN = 0x02000000;
const PROPOSALS = 'estate_dev_pool_proposals';
const STATUSES = Object.freeze(['pending_admin_review', 'checks_failed', 'approved', 'rejected']);
const HASH = /^[A-F0-9]{64}$/;

class PoolFundingError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
const fail = (status, code, extra) => { throw new PoolFundingError(status, code, extra); };

const intEnv = (v, d, min, max) => {
  if (v === undefined || v === '') return d;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : d;
};

function payoutsEnabled(env = process.env) { return env.ESTATES_PAYOUTS_ENABLED === '1'; }

// Versioned staged base configuration. Informational only: it is never written into
// estate_capital_allocations and never read by any deposit / payout executor.
const STAGED_BASE_POOL_CONFIG = Object.freeze({
  version: 1,
  stage: 'staged_phase5_proposal',
  active: false,
  pools: Object.freeze([
    Object.freeze({ id: 'IMG/RLUSD', base: 'IMG', quote: 'RLUSD' }),
    Object.freeze({ id: 'IMG/XRP', base: 'IMG', quote: 'XRP' }),
    Object.freeze({ id: 'IMG/PLX', base: 'IMG', quote: 'PLX' })
  ]),
  optionalDevPool: Object.freeze({ id: 'PLX/project-token', base: 'PLX', ratio: '50/50', requiresDevEligibilityXrp: 75, requiresAdminApproval: true, active: false }),
  note: 'Staged Phase 5 configuration only. Does not change the live allocation policy or enable any payout, swap or treasury move.'
});
const BASE_POOLS = Object.freeze(STAGED_BASE_POOL_CONFIG.pools.map(p => p.id));

// Phase 5C: owner's staged DEV purchase allocation (t604u). Informational metadata only:
// never written into estate_capital_allocations and never executed by any deposit / payout path.
const DEV_PURCHASE_ALLOCATION = Object.freeze({
  version: 1,
  stage: 'staged_phase5_dev_purchase_split',
  active: false,
  appliesTo: 'dev_estate_purchases_with_approved_token_plx_pool',
  imgPlxBps: 4500,
  devTokenPlxBps: 4500,
  baseRemainderBps: 1000,
  baseRemainderSplitBps: Object.freeze({ imgXrpBps: 500, imgRlusdBps: 500 }),
  legs: Object.freeze([
    Object.freeze({ pool: 'IMG/PLX', bps: 4500 }),
    Object.freeze({ pool: '<token>/PLX', bps: 4500 }),
    Object.freeze({ pool: 'IMG/XRP', bps: 500 }),
    Object.freeze({ pool: 'IMG/RLUSD', bps: 500 })
  ]),
  totalBps: 10000,
  requiresExplicitConfirmation: true,
  fundsMoved: false,
  note: 'Staged: ~45% IMG/PLX, ~45% <token>/PLX, ~10% remainder split evenly between IMG/XRP and IMG/RLUSD. Does not change the live allocation policy or move any funds.'
});

// If Burn City is the first to create the <token>/PLX pool, ~0.2 XRP worth of LP tokens goes to the PLX engine.
// Recorded as a pending requirement only; any send needs separate explicit confirmation.
const FIRST_POOL_CREATION_LP_SEED = Object.freeze({
  targetXrpEquivalent: 0.2,
  destination: 'r9DW7jqMXqa32TaTujSxdxcpwnPgJayG8V',
  label: 'PLX engine',
  condition: 'when_first_to_create_token_plx_pool',
  requiresExplicitConfirmation: true,
  executed: false,
  fundsMoved: false
});

// Read-only view of the live allocation policy (never mutated).
function livePolicySummary(env = process.env) {
  const v4Enabled = env.ESTATE_POLICY_V4_ENABLED === '1';
  return Object.freeze({
    recordedPolicyVersion: POLICY.version,
    pair: POLICY.pair,
    imgRlusdBps: POLICY.imgRlusdBps,
    imgXrpBps: POLICY.imgXrpBps,
    imgPlxBps: POLICY.imgPlxBps,
    operatingReserveBps: POLICY.operatingReserveBps,
    policyV4Enabled: v4Enabled,
    policyV4SplitBps: v4Enabled ? Object.freeze({ imgPlx: intEnv(env.ESTATE_V4_PLX_BPS, 9000, 0, 10000), imgXrp: intEnv(env.ESTATE_V4_XRP_BPS, 500, 0, 10000), imgRlusd: intEnv(env.ESTATE_V4_RLUSD_BPS, 500, 0, 10000) }) : null,
    readOnly: true
  });
}

function poolFundingComparison(env = process.env) {
  const live = livePolicySummary(env);
  return Object.freeze({
    staged: STAGED_BASE_POOL_CONFIG,
    livePolicySummary: live,
    comparison: Object.freeze(BASE_POOLS.map(id => {
      const key = { 'IMG/RLUSD': 'imgRlusdBps', 'IMG/XRP': 'imgXrpBps', 'IMG/PLX': 'imgPlxBps' }[id];
      return Object.freeze({ pool: id, livePolicyV3Bps: live[key], stagedInPhase5: true });
    })),
    devPurchaseAllocation: DEV_PURCHASE_ALLOCATION,
    firstPoolCreationLpSeed: FIRST_POOL_CREATION_LP_SEED,
    liveAllocationChanged: false,
    payoutsEnabled: payoutsEnabled(env),
    fundsMoved: false
  });
}

// ---- token identity validation ----
function normalizeCurrency(currency) {
  if (typeof currency !== 'string') return null;
  const c = currency.trim();
  if (/^[A-Za-z0-9?!@#$%^&*<>(){}[\]|]{3}$/.test(c)) return c.toUpperCase() === 'XRP' ? 'XRP' : c;
  if (/^[A-Fa-f0-9]{40}$/.test(c)) {
    const hex = c.toUpperCase();
    if (/^0{40}$/.test(hex) || hex === '0000000000000000000000005852500000000000') return 'XRP';
    return hex;
  }
  return null;
}
function currencyLabel(currency) {
  if (/^[A-F0-9]{40}$/.test(currency)) {
    const txt = Buffer.from(currency, 'hex').toString('ascii').replace(/\0+$/, '');
    if (/^[\x21-\x7e]{1,20}$/.test(txt)) return txt;
  }
  return currency;
}
function validateProjectToken({ issuer, currency } = {}) {
  if (typeof issuer !== 'string' || !isValidClassicAddress(issuer)) return { ok: false, error: 'invalid_issuer' };
  if (BLACKHOLE_ADDRESSES.has(issuer)) return { ok: false, error: 'blackhole_issuer' };
  const cur = normalizeCurrency(currency);
  if (!cur) return { ok: false, error: 'invalid_currency' };
  if (cur === 'XRP') return { ok: false, error: 'xrp_not_allowed' };
  if (issuer === PLX_ISSUER && cur === PLX_CURRENCY) return { ok: false, error: 'self_issuer_plx' };
  return { ok: true, issuer, currency: cur };
}

// ---- live validated-ledger PLX/project-token AMM verifier ----
function tokenAmount(v) {
  if (v && typeof v === 'object' && typeof v.value === 'string') return { currency: normalizeCurrency(v.currency) || v.currency, issuer: v.issuer, value: Number(v.value) };
  return null;
}
function createLivePlxPoolVerifier({ getClient, plxIssuer = PLX_ISSUER, minPoolPlx = 1, minPoolToken = 0, maxTradingFee = 1000 } = {}) {
  return async function verifyPlxProjectPool({ issuer, currency }) {
    const out = { source: 'validated_ledger', poolExists: false, frozen: false, unauthorized: false, plxAmount: null, tokenAmount: null, tradingFee: null, ammAccount: null, ledgerIndex: null, error: null };
    let client;
    try { client = await getClient(); } catch { out.error = 'ledger_unavailable'; return out; }
    if (!client || typeof client.request !== 'function') { out.error = 'ledger_unavailable'; return out; }
    const req = async q => (await client.request(q)).result;
    try {
      const led = await req({ command: 'ledger', ledger_index: 'validated' });
      const idx = Number(led.ledger_index ?? led.ledger?.ledger_index);
      const hash = String(led.ledger_hash ?? led.ledger?.ledger_hash ?? '').toUpperCase();
      if (led.validated !== true || !Number.isSafeInteger(idx) || !HASH.test(hash)) { out.error = 'ledger_not_validated'; return out; }
      out.ledgerIndex = idx;
      const pin = { ledger_hash: hash };
      const pinned = r => r && r.validated === true && Number(r.ledger_index) === idx && (r.ledger_hash === undefined || String(r.ledger_hash).toUpperCase() === hash);
      let amm;
      try {
        amm = await req({ command: 'amm_info', asset: { currency: PLX_CURRENCY, issuer: plxIssuer }, asset2: { currency, issuer }, ...pin });
      } catch (e) {
        const code = e?.data?.error || e?.message || '';
        if (/actNotFound|entryNotFound|not.?found/i.test(String(code))) { out.error = 'amm_not_found'; return out; }
        out.error = 'amm_lookup_failed'; return out;
      }
      if (!amm || amm.error) { out.error = amm?.error === 'actNotFound' ? 'amm_not_found' : 'amm_lookup_failed'; return out; }
      if (!pinned(amm)) { out.error = 'ledger_mismatch'; return out; }
      const a = amm.amm;
      if (!a) { out.error = 'amm_not_found'; return out; }
      const s1 = tokenAmount(a.amount), s2 = tokenAmount(a.amount2);
      if (!s1 || !s2) { out.error = 'amm_pair_mismatch'; return out; }
      const plx = [s1, s2].find(s => s.currency === PLX_CURRENCY && s.issuer === plxIssuer);
      const tok = [s1, s2].find(s => s.currency === currency && s.issuer === issuer);
      if (!plx || !tok || plx === tok) { out.error = 'amm_pair_mismatch'; return out; }
      out.poolExists = true;
      out.ammAccount = typeof a.account === 'string' ? a.account : null;
      out.plxAmount = plx.value; out.tokenAmount = tok.value;
      out.tradingFee = Number.isFinite(Number(a.trading_fee)) ? Number(a.trading_fee) : null;
      out.frozen = Array.isArray(a.vote_slots) && false;
      const iss = await req({ command: 'account_info', account: issuer, ...pin });
      if (!pinned(iss)) { out.error = 'ledger_mismatch'; return out; }
      const flags = Number(iss.account_data?.Flags || 0);
      if (flags & LSF_GLOBAL_FREEZE) out.frozen = true;
      if (flags & LSF_REQUIRE_AUTH) {
        // RequireAuth issuer: the AMM must hold an authorized trust line, otherwise it is unusable.
        out.unauthorized = true;
        if (out.ammAccount) {
          const lines = await req({ command: 'account_lines', account: out.ammAccount, peer: issuer, ...pin });
          if (!pinned(lines)) { out.error = 'ledger_mismatch'; return out; }
          const line = (lines.lines || []).find(l => (normalizeCurrency(l.currency) || l.currency) === currency);
          if (line && line.authorized === true && line.freeze !== true && line.freeze_peer !== true) out.unauthorized = false;
          if (line && (line.freeze === true || line.freeze_peer === true)) out.frozen = true;
        }
      }
      if (out.ammAccount) {
        const ammInfo = await req({ command: 'account_info', account: out.ammAccount, ...pin });
        if (!pinned(ammInfo)) { out.error = 'ledger_mismatch'; return out; }
        if (Number(ammInfo.account_data?.Flags || 0) & LSF_AMM_FROZEN) out.frozen = true;
        const lines = await req({ command: 'account_lines', account: out.ammAccount, peer: issuer, ...pin });
        if (pinned(lines)) for (const l of lines.lines || []) if (l.freeze === true || l.freeze_peer === true) out.frozen = true;
      }
      out.minPoolPlx = minPoolPlx; out.minPoolToken = minPoolToken; out.maxTradingFee = maxTradingFee;
      return out;
    } catch (e) {
      out.error = out.error || 'ledger_unavailable';
      return out;
    }
  };
}

const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);

function createEstatePoolFunding({
  db, now = () => Date.now(), env = process.env, verifyPool = null,
  adminAccounts = new Set(), adminTokenConfigured = () => false,
  treasury = null, reserveCheck = null, treasuryCheck = null,
  minPoolPlx = null, minPoolToken = null, maxProposalsPerDev = 10
} = {}) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('sqlite_db_required');
  let ready = false;
  function ensureSchema() {
    if (ready) return;
    db.exec(`CREATE TABLE IF NOT EXISTS ${PROPOSALS}(
      proposal_id TEXT PRIMARY KEY,
      proposer TEXT NOT NULL,
      issuer TEXT NOT NULL,
      currency TEXT NOT NULL,
      note TEXT,
      status TEXT NOT NULL CHECK(status IN ('pending_admin_review','checks_failed','approved','rejected')),
      checks_json TEXT NOT NULL,
      dev_spend_drops INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      reviewed_by TEXT,
      reviewed_at INTEGER,
      review_note TEXT
    );
    CREATE INDEX IF NOT EXISTS estate_dev_pool_proposals_pair ON ${PROPOSALS}(issuer, currency);
    CREATE INDEX IF NOT EXISTS estate_dev_pool_proposals_proposer ON ${PROPOSALS}(proposer);`);
    ready = true;
  }

  const minPlx = minPoolPlx ?? intEnv(env.ESTATE_DEV_POOL_MIN_PLX, 1000, 0, 1e15);
  const minTok = minPoolToken ?? intEnv(env.ESTATE_DEV_POOL_MIN_TOKEN, 0, 0, 1e15);

  async function runChecks(account, token) {
    const checks = {};
    // 1. eligibility
    let spend;
    try { spend = getVerifiedEstateDevSpend(db, account); } catch { spend = { eligible: false, totalDrops: 0, totalXrp: 0 }; }
    checks.eligibility = { ok: !!spend.eligible, verifiedPrimarySpendXrp: spend.totalXrp || 0, thresholdXrp: DEV_THRESHOLD_DROPS / 1e6, verifiedPrimarySpendDrops: spend.totalDrops || 0 };
    // 2/3. validated-ledger pool existence + liquidity
    let v = null;
    if (typeof verifyPool === 'function') {
      try { v = await verifyPool({ issuer: token.issuer, currency: token.currency, plxIssuer: PLX_ISSUER }); }
      catch { v = { error: 'verifier_error' }; }
    } else v = { error: 'ledger_unavailable' };
    v = v && typeof v === 'object' ? v : { error: 'invalid_verifier_response' };
    const exists = v.poolExists === true && !v.error;
    checks.poolExists = { ok: exists && v.frozen !== true && v.unauthorized !== true, exists, frozen: v.frozen === true, unauthorized: v.unauthorized === true, source: v.source || 'injected', ledgerIndex: Number.isSafeInteger(v.ledgerIndex) ? v.ledgerIndex : null, ...(v.error ? { reason: String(v.error).slice(0, 60) } : {}), ...(!exists && !v.error ? { reason: 'amm_not_found' } : exists && v.frozen === true ? { reason: 'pool_or_issuer_frozen' } : exists && v.unauthorized === true ? { reason: 'amm_not_authorized' } : {}) };
    const plxAmt = Number(v.plxAmount), tokAmt = Number(v.tokenAmount);
    const depthOk = exists && Number.isFinite(plxAmt) && plxAmt >= minPlx && Number.isFinite(tokAmt) && tokAmt > 0 && tokAmt >= minTok;
    checks.liquidity = { ok: depthOk, plxAmount: Number.isFinite(plxAmt) ? plxAmt : null, tokenAmount: Number.isFinite(tokAmt) ? tokAmt : null, minPlx, minToken: minTok, ...(!depthOk ? { reason: exists ? 'thin_liquidity' : 'pool_unavailable' } : {}) };
    // 4. reserve safety: PLX side must be deep enough that a 50/50 leg cannot be drained trivially; fee sane
    const fee = Number(v.tradingFee);
    const reserveOk = depthOk && plxAmt >= minPlx * 1 && (!Number.isFinite(fee) || (fee >= 0 && fee <= 1000)) && v.reserveOk !== false;
    checks.reserve = { ok: reserveOk, tradingFee: Number.isFinite(fee) ? fee : null, ...(v.reserveOk === false ? { reason: String(v.reserveReason || 'reserve_check_failed').slice(0, 60) } : !reserveOk ? { reason: 'reserve_depth_insufficient' } : {}) };
    if (typeof reserveCheck === 'function') {
      try { const r = await reserveCheck({ token, pool: v }); if (r && r.ok === false) { checks.reserve.ok = false; checks.reserve.reason = String(r.reason || 'reserve_check_failed').slice(0, 60); } }
      catch { checks.reserve.ok = false; checks.reserve.reason = 'reserve_check_error'; }
    }
    // 5. treasury safety: never propose the treasury / PLX issuer / a blackhole as the project issuer
    let treasuryOk = true, treasuryReason = null;
    if (treasury && token.issuer === treasury) { treasuryOk = false; treasuryReason = 'issuer_is_treasury'; }
    if (token.issuer === account) { treasuryOk = false; treasuryReason = treasuryReason || 'issuer_is_proposer'; }
    if (v.ammAccount && treasury && v.ammAccount === treasury) { treasuryOk = false; treasuryReason = 'amm_account_is_treasury'; }
    if (typeof treasuryCheck === 'function') {
      try { const r = await treasuryCheck({ token, pool: v, treasury }); if (r && r.ok === false) { treasuryOk = false; treasuryReason = String(r.reason || 'treasury_check_failed').slice(0, 60); } }
      catch { treasuryOk = false; treasuryReason = 'treasury_check_error'; }
    }
    checks.treasury = { ok: treasuryOk, ...(treasuryReason ? { reason: treasuryReason } : {}) };
    return checks;
  }
  const allOk = checks => ['eligibility', 'poolExists', 'liquidity', 'reserve', 'treasury'].every(k => checks[k]?.ok === true);

  function rowOut(r, { publicView = false } = {}) {
    const o = {
      proposalId: r.proposal_id,
      issuer: r.issuer,
      currency: r.currency,
      currencyLabel: currencyLabel(r.currency),
      pair: 'PLX/' + currencyLabel(r.currency),
      ratio: '50/50',
      status: r.status,
      checks: JSON.parse(r.checks_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      reviewedAt: r.reviewed_at ?? null,
      active: false,
      fundsMoved: false
    };
    if (!publicView) { o.proposer = r.proposer; o.note = r.note ?? null; o.reviewedBy = r.reviewed_by ?? null; o.reviewNote = r.review_note ?? null; }
    return o;
  }

  async function propose(account, body = {}) {
    if (!account || !isValidClassicAddress(account)) fail(401, 'sign_in_required');
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_json');
    const token = validateProjectToken(body);
    if (!token.ok) fail(400, token.error);
    let note = null;
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string' || body.note.length > 280 || /[<>\u0000-\u001f]/.test(body.note)) fail(400, 'invalid_note');
      note = body.note.trim();
    }
    // Eligibility is checked BEFORE any ledger lookup and before recording anything.
    let spend;
    try { spend = getVerifiedEstateDevSpend(db, account); } catch { spend = { eligible: false, totalXrp: 0 }; }
    if (!spend.eligible) fail(403, 'dev_eligibility_required', { verifiedPrimarySpendXrp: spend.totalXrp || 0, thresholdXrp: DEV_THRESHOLD_DROPS / 1e6 });
    ensureSchema();
    const dup = db.prepare(`SELECT * FROM ${PROPOSALS} WHERE issuer=? AND currency=? AND status IN ('pending_admin_review','approved')`).get(token.issuer, token.currency);
    if (dup) fail(409, 'proposal_already_exists', { proposalId: dup.proposal_id, status: dup.status });
    const mine = db.prepare(`SELECT COUNT(*) n FROM ${PROPOSALS} WHERE proposer=? AND status IN ('pending_admin_review','checks_failed')`).get(account).n;
    if (mine >= maxProposalsPerDev) fail(429, 'too_many_open_proposals');
    const checks = await runChecks(account, token);
    const status = allOk(checks) ? 'pending_admin_review' : 'checks_failed';
    const t = now();
    const id = 'dvp_' + crypto.randomBytes(10).toString('hex');
    db.prepare(`INSERT INTO ${PROPOSALS}(proposal_id,proposer,issuer,currency,note,status,checks_json,dev_spend_drops,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run(id, account, token.issuer, token.currency, note, status, JSON.stringify(checks), spend.totalDrops || 0, t, t);
    const row = db.prepare(`SELECT * FROM ${PROPOSALS} WHERE proposal_id=?`).get(id);
    return { ok: status === 'pending_admin_review', payoutsEnabled: payoutsEnabled(env), proposal: rowOut(row), devPurchaseAllocation: DEV_PURCHASE_ALLOCATION, firstPoolCreationLpSeed: FIRST_POOL_CREATION_LP_SEED, fundsMoved: false };
  }

  function listPublic() {
    const rows = hasTable(db, PROPOSALS) ? db.prepare(`SELECT * FROM ${PROPOSALS} ORDER BY created_at, proposal_id`).all() : [];
    return {
      ok: true,
      payoutsEnabled: payoutsEnabled(env),
      basePools: [...BASE_POOLS],
      stagedBasePoolConfig: STAGED_BASE_POOL_CONFIG,
      livePolicySummary: livePolicySummary(env),
      comparison: poolFundingComparison(env).comparison,
      optionalDevPool: STAGED_BASE_POOL_CONFIG.optionalDevPool,
      devPurchaseAllocation: DEV_PURCHASE_ALLOCATION,
      firstPoolCreationLpSeed: FIRST_POOL_CREATION_LP_SEED,
      approvedDevPools: rows.filter(r => r.status === 'approved').map(r => rowOut(r, { publicView: true })),
      proposals: rows.map(r => rowOut(r, { publicView: true })),
      liveAllocationChanged: false,
      fundsMoved: false
    };
  }

  function approvedDevTokens() {
    if (!hasTable(db, PROPOSALS)) return [];
    return db.prepare(`SELECT issuer, currency, proposal_id, reviewed_at FROM ${PROPOSALS} WHERE status='approved' ORDER BY reviewed_at, proposal_id`).all()
      .map(r => ({ issuer: r.issuer, currency: r.currency, currencyLabel: currencyLabel(r.currency), proposalId: r.proposal_id }));
  }

  function requireAdmin({ account, adminTokenValid } = {}) {
    const configured = adminTokenConfigured() && adminAccounts instanceof Set && adminAccounts.size > 0;
    if (!configured || !adminTokenValid || !account || !adminAccounts.has(account)) fail(403, 'forbidden');
  }

  function review(auth, body = {}) {
    requireAdmin(auth);
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_json');
    const id = typeof body.proposalId === 'string' ? body.proposalId : '';
    const decision = body.decision;
    if (!/^dvp_[a-f0-9]{20}$/.test(id)) fail(400, 'invalid_proposal_id');
    if (decision !== 'approve' && decision !== 'reject') fail(400, 'invalid_decision');
    let reviewNote = null;
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string' || body.note.length > 280 || /[<>\u0000-\u001f]/.test(body.note)) fail(400, 'invalid_note');
      reviewNote = body.note.trim();
    }
    ensureSchema();
    const row = db.prepare(`SELECT * FROM ${PROPOSALS} WHERE proposal_id=?`).get(id);
    if (!row) fail(404, 'proposal_not_found');
    if (decision === 'approve') {
      if (row.status !== 'pending_admin_review') fail(409, 'proposal_not_pending_review', { status: row.status });
      if (!allOk(JSON.parse(row.checks_json))) fail(409, 'proposal_checks_failed');
    } else if (!['pending_admin_review', 'checks_failed'].includes(row.status)) {
      fail(409, 'proposal_already_reviewed', { status: row.status });
    }
    const t = now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const res = db.prepare(`UPDATE ${PROPOSALS} SET status=?, reviewed_by=?, reviewed_at=?, review_note=?, updated_at=? WHERE proposal_id=? AND status=?`)
        .run(decision === 'approve' ? 'approved' : 'rejected', auth.account, t, reviewNote, t, id, row.status);
      if (res.changes !== 1) throw new PoolFundingError(409, 'proposal_review_conflict');
      db.exec('COMMIT');
    } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
    const saved = db.prepare(`SELECT * FROM ${PROPOSALS} WHERE proposal_id=?`).get(id);
    return { ok: true, payoutsEnabled: payoutsEnabled(env), proposal: rowOut(saved), activated: false, fundsMoved: false };
  }

  function adminQueue(auth) {
    requireAdmin(auth);
    const rows = hasTable(db, PROPOSALS) ? db.prepare(`SELECT * FROM ${PROPOSALS} ORDER BY created_at, proposal_id`).all() : [];
    return { ok: true, payoutsEnabled: payoutsEnabled(env), proposals: rows.map(r => rowOut(r)) };
  }

  return { ensureSchema, propose, listPublic, approvedDevTokens, review, adminQueue, comparison: () => poolFundingComparison(env) };
}

function isPoolFundingRoute(pathname) {
  return pathname === '/api/estates/pool-funding' || pathname === '/api/estates/dev-pools' || (typeof pathname === 'string' && pathname.startsWith('/api/estates/dev-pools/'));
}

async function readJson(req) {
  let b = '';
  for await (const c of req) { b += c; if (b.length > 8000) fail(413, 'body_too_large'); }
  try { const o = JSON.parse(b || '{}'); if (!o || typeof o !== 'object' || Array.isArray(o)) fail(400, 'invalid_json'); return o; }
  catch (e) { if (e instanceof PoolFundingError) throw e; fail(400, 'invalid_json'); }
}

async function handlePoolFundingRequest({ service, req, url, ip, account, adminTokenValid, gate }) {
  const p = url.pathname, m = req.method;
  try {
    if (p === '/api/estates/pool-funding' || p === '/api/estates/dev-pools') {
      if (m !== 'GET') fail(405, 'method_not_allowed');
      if (gate && gate('dev-pools-read:' + ip, 60, 60e3)) fail(429, 'slow_down');
      return { status: 200, body: p === '/api/estates/dev-pools' ? service.listPublic() : { ok: true, ...service.comparison() } };
    }
    if (p === '/api/estates/dev-pools/propose') {
      if (m !== 'POST') fail(405, 'method_not_allowed');
      if (!account) fail(401, 'sign_in_required');
      if (gate && gate('dev-pools-propose:' + account, 10, 60e3)) fail(429, 'slow_down');
      const out = await service.propose(account, await readJson(req));
      return { status: 200, body: out };
    }
    if (p === '/api/estates/dev-pools/review') {
      if (m === 'GET') return { status: 200, body: service.adminQueue({ account, adminTokenValid: !!adminTokenValid }) };
      if (m !== 'POST') fail(405, 'method_not_allowed');
      return { status: 200, body: service.review({ account, adminTokenValid: !!adminTokenValid }, await readJson(req)) };
    }
    fail(404, 'not_found');
  } catch (e) {
    if (e instanceof PoolFundingError) return { status: e.status, body: { ok: false, error: e.code, payoutsEnabled: false, ...(e.extra || {}) } };
    console.error('[pool-funding]', e && e.message);
    return { status: 500, body: { ok: false, error: 'pool_funding_unavailable', payoutsEnabled: false } };
  }
}

module.exports = {
  STAGED_BASE_POOL_CONFIG, BASE_POOLS, PLX_ISSUER, PLX_CURRENCY, STATUSES, PoolFundingError,
  DEV_PURCHASE_ALLOCATION, FIRST_POOL_CREATION_LP_SEED, payoutsEnabled, livePolicySummary, poolFundingComparison, normalizeCurrency, currencyLabel, validateProjectToken,
  createLivePlxPoolVerifier, createEstatePoolFunding, isPoolFundingRoute, handlePoolFundingRequest
};

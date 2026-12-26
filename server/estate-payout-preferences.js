'use strict';
// Estates Phase 5A: two independent payout-preference slots per owner account.
//   slot1: 'IMG' | 'XRP'                                   (default 'IMG')
//   slot2: 'XRP' | approved DEV project token {issuer,currency} (default 'XRP')
// Phase 5C: slot2 also accepts the Phase 5B UI shape { slot2: 'DEV', slot2Issuer, slot2Currency }.
// A DEV project token is selectable only when its PLX/project-token pool proposal
// (server/estate-pool-funding.js, estate_dev_pool_proposals) has status 'approved'.
//
// SAFETY: preference storage only. Nothing here pays, signs, swaps or moves funds.
// payoutsEnabled is false unless ESTATES_PAYOUTS_ENABLED=1, and even then no payout runs from here.

const { isValidClassicAddress } = require('xrpl');
const { payoutsEnabled, normalizeCurrency, currencyLabel } = require('./estate-pool-funding');

const TABLE = 'estate_payout_preferences';
const SLOT1 = Object.freeze(['IMG', 'XRP']);

class PayoutPreferenceError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
const fail = (status, code, extra) => { throw new PayoutPreferenceError(status, code, extra); };
const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);

function createEstatePayoutPreferences({ db, now = () => Date.now(), env = process.env, approvedDevTokens = null } = {}) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('sqlite_db_required');
  let ready = false;
  function ensureSchema() {
    if (ready) return;
    db.exec(`CREATE TABLE IF NOT EXISTS ${TABLE}(
      acct TEXT PRIMARY KEY,
      slot1 TEXT NOT NULL CHECK(slot1 IN ('IMG','XRP')),
      slot2_kind TEXT NOT NULL CHECK(slot2_kind IN ('XRP','DEV_TOKEN')),
      slot2_issuer TEXT,
      slot2_currency TEXT,
      updated_at INTEGER NOT NULL,
      CHECK((slot2_kind='XRP' AND slot2_issuer IS NULL AND slot2_currency IS NULL) OR (slot2_kind='DEV_TOKEN' AND slot2_issuer IS NOT NULL AND slot2_currency IS NOT NULL))
    );`);
    ready = true;
  }

  function approved() {
    let list = [];
    if (typeof approvedDevTokens === 'function') list = approvedDevTokens() || [];
    else if (hasTable(db, 'estate_dev_pool_proposals'))
      list = db.prepare("SELECT issuer, currency, proposal_id FROM estate_dev_pool_proposals WHERE status='approved' ORDER BY reviewed_at, proposal_id").all()
        .map(r => ({ issuer: r.issuer, currency: r.currency, currencyLabel: currencyLabel(r.currency), proposalId: r.proposal_id }));
    return list;
  }
  const tokenOut = t => ({ issuer: t.issuer, currency: t.currency, currencyLabel: t.currencyLabel || currencyLabel(t.currency) });

  function read(account) {
    const row = hasTable(db, TABLE) ? db.prepare(`SELECT * FROM ${TABLE} WHERE acct=?`).get(account) : null;
    const slot1 = row ? row.slot1 : 'IMG';
    let slot2 = 'XRP', slot2Status = 'default';
    if (row) {
      slot2Status = 'saved';
      if (row.slot2_kind === 'DEV_TOKEN') {
        const still = approved().some(t => t.issuer === row.slot2_issuer && t.currency === row.slot2_currency);
        if (still) slot2 = { issuer: row.slot2_issuer, currency: row.slot2_currency, currencyLabel: currencyLabel(row.slot2_currency) };
        else { slot2 = 'XRP'; slot2Status = 'approved_token_unavailable_fallback_xrp'; }
      }
    }
    return {
      ok: true,
      payoutsEnabled: payoutsEnabled(env),
      slot1, slot2,
      slot2Status: row ? slot2Status : 'default',
      defaults: { slot1: 'IMG', slot2: 'XRP' },
      options: { slot1: [...SLOT1], slot2: ['XRP', 'approved_dev_token'] },
      approvedDevTokens: approved().map(tokenOut),
      updatedAt: row ? row.updated_at : null,
      payoutExecutionEnabled: false
    };
  }

  function parseDevToken(issuer, currency) {
    if (typeof issuer !== 'string' || !isValidClassicAddress(issuer)) fail(400, 'invalid_slot2_token');
    const cur = normalizeCurrency(currency);
    if (!cur || cur === 'XRP') fail(400, 'invalid_slot2_token');
    const match = approved().find(t => t.issuer === issuer && t.currency === cur);
    if (!match) fail(400, 'dev_token_not_approved', { issuer, currency: cur });
    return { kind: 'DEV_TOKEN', issuer, currency: cur };
  }

  // Phase 5C: also accepts the Phase 5B UI shape { slot2: 'DEV', slot2Issuer, slot2Currency }.
  function parseSlot2(v, body = {}) {
    if (v === undefined || v === null) return null; // keep existing
    if (typeof v === 'string') {
      if (v.toUpperCase() === 'XRP') return { kind: 'XRP' };
      if (v.toUpperCase() === 'DEV') {
        const issuer = body.slot2Issuer ?? body.slot2_issuer;
        const currency = body.slot2Currency ?? body.slot2_currency;
        if (issuer === undefined || currency === undefined) fail(400, 'invalid_slot2_token');
        return parseDevToken(issuer, currency);
      }
      fail(400, 'invalid_slot2');
    }
    if (typeof v === 'object' && !Array.isArray(v)) return parseDevToken(v.issuer, v.currency);
    fail(400, 'invalid_slot2');
  }

  function get(account) {
    if (!account || !isValidClassicAddress(account)) fail(401, 'sign_in_required');
    return read(account);
  }

  function save(account, body = {}) {
    if (!account || !isValidClassicAddress(account)) fail(401, 'sign_in_required');
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_json');
    let slot1;
    if (body.slot1 !== undefined) {
      if (typeof body.slot1 !== 'string' || !SLOT1.includes(body.slot1.toUpperCase())) fail(400, 'invalid_slot1');
      slot1 = body.slot1.toUpperCase();
    }
    const slot2 = parseSlot2(body.slot2, body);
    if (slot1 === undefined && slot2 === null) fail(400, 'nothing_to_update');
    ensureSchema();
    const t = now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const cur = db.prepare(`SELECT * FROM ${TABLE} WHERE acct=?`).get(account);
      const next1 = slot1 ?? (cur ? cur.slot1 : 'IMG');
      let kind, issuer = null, currency = null;
      if (slot2) { kind = slot2.kind; issuer = slot2.issuer ?? null; currency = slot2.currency ?? null; }
      else if (cur) { kind = cur.slot2_kind; issuer = cur.slot2_issuer; currency = cur.slot2_currency; }
      else kind = 'XRP';
      db.prepare(`INSERT INTO ${TABLE}(acct,slot1,slot2_kind,slot2_issuer,slot2_currency,updated_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(acct) DO UPDATE SET slot1=excluded.slot1, slot2_kind=excluded.slot2_kind, slot2_issuer=excluded.slot2_issuer, slot2_currency=excluded.slot2_currency, updated_at=excluded.updated_at`)
        .run(account, next1, kind, issuer, currency, t);
      db.exec('COMMIT');
    } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
    return read(account);
  }

  return { ensureSchema, get, save, approvedDevTokens: approved };
}

const ROUTE = '/api/estates/payout-preferences';
const isPayoutPreferencesRoute = pathname => pathname === ROUTE;

async function readJson(req) {
  let b = '';
  for await (const c of req) { b += c; if (b.length > 8000) fail(413, 'body_too_large'); }
  try { const o = JSON.parse(b || '{}'); if (!o || typeof o !== 'object' || Array.isArray(o)) fail(400, 'invalid_json'); return o; }
  catch (e) { if (e instanceof PayoutPreferenceError) throw e; fail(400, 'invalid_json'); }
}

// GET and POST both require the signed-in owner (Bearer auth resolved by server.js).
async function handlePayoutPreferencesRequest({ service, req, url, account, gate }) {
  try {
    if (!account) fail(401, 'sign_in_required');
    if (req.method === 'GET') return { status: 200, body: service.get(account) };
    if (req.method !== 'POST') fail(405, 'method_not_allowed');
    if (gate && gate('payout-prefs:' + account, 30, 60e3)) fail(429, 'slow_down');
    return { status: 200, body: service.save(account, await readJson(req)) };
  } catch (e) {
    if (e instanceof PayoutPreferenceError) return { status: e.status, body: { ok: false, error: e.code, payoutsEnabled: false, ...(e.extra || {}) } };
    console.error('[payout-preferences]', e && e.message);
    return { status: 500, body: { ok: false, error: 'payout_preferences_unavailable', payoutsEnabled: false } };
  }
}

module.exports = { createEstatePayoutPreferences, handlePayoutPreferencesRequest, isPayoutPreferencesRoute, PayoutPreferenceError, SLOT1 };

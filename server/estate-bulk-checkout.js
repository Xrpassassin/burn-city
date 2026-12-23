'use strict';
// Phase 1.4A — BURN City Estates Bulk Checkout, DEV Holder Distribution, Multi-Select Transfer & Gift Return.
// Strictly OFF by default (caller gates via isEnabled: () => process.env.ESTATES_BULK_CHECKOUT === '1').
//
// Reuses:
//   - server/estate-economy.js                      (server-side catalog pricing only; never trusts client price)
//   - server/estate-sale-reservations.js            (shared atomic reservation table with single-lot sales)
//   - server/estate-sale-payment-verifier.js        (validated XRPL Payment verification, exact delivered drops, memo check)
//   - server/estate-ownership-multilot-migration.js (#1010: atomic 1..150 receipts into estate_property_ownership)
//   - server/estate-holder-snapshot.js              (#1009: single validated-ledger holder snapshot + exclusions)
//   - server/estate-dev-spend.js                    (#1009: >= 75 XRP verified primary purchase DEV eligibility)

const crypto = require('node:crypto');
const { isValidClassicAddress } = require('xrpl');
const { PROPERTY_BY_ID, TIER_BY_ID } = require('./estate-economy');
const { createEstateSaleReservations } = require('./estate-sale-reservations');
const { verifyEstateSalePayment } = require('./estate-sale-payment-verifier');
const {
  migrationState,
  migrateEstateOwnershipReceipts,
  settleEstatePurchaseReceipt,
  readEstatePurchaseReceipts
} = require('./estate-ownership-multilot-migration');
const {
  getEstateHolderSnapshot,
  normalizeCurrency,
  HolderSnapshotError
} = require('./estate-holder-snapshot');
const { getVerifiedEstateDevSpend, DEV_THRESHOLD_DROPS } = require('./estate-dev-spend');

const MAX_BULK_QUANTITY = 150;
const MIN_BULK_QUANTITY = 1;
const MAX_TRAILER_STOCK = 1000;
const DEFAULT_RESERVATION_TTL_MS = 15 * 60 * 1000;
const MIN_RESERVATION_TTL_MS = 60 * 1000;
const MAX_RESERVATION_TTL_MS = 15 * 60 * 1000;
const BULK_MEMO_TYPE = 'burncity/estates-bulk';
const TOP_HOLDER_COUNTS = Object.freeze([10, 25, 50, 100, 150]);
const HISTORY_KINDS_EXTENDED = Object.freeze(['primary', 'resale', 'distribution', 'transfer', 'gift_return']);
const HASH_RE = /^[A-Fa-f0-9]{64}$/;
const IDEM_RE = /^[A-Za-z0-9:._-]{4,120}$/;

const LEGACY_COUNT = Object.freeze(
  Object.fromEntries([...TIER_BY_ID.keys()].map(t => [t, [...PROPERTY_BY_ID.values()].filter(p => p.tier === t).length]))
);

const DISTRICT_META = Object.freeze({
  trailer: ['cedar-trailer-parks', 'Cedar Trailer Parks'],
  apartment: ['crosswind-commons', 'Crosswind Apartments'],
  starter: ['maple-home-district', 'Maple Starter Homes'],
  family: ['willow-home-district', 'Willow Family Homes'],
  mansion: ['crescent-mansion-district', 'Crescent Mansion District']
});

function qIdent(name) {
  return '"' + String(name).replaceAll('"', '""') + '"';
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function tableSql(db, name) {
  return db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(name)?.sql || null;
}

function eventHash(tag, ...parts) {
  return crypto.createHash('sha256').update([tag, ...parts].join('|')).digest('hex').toUpperCase();
}

function generatedPropertyId(tier, ordinal) {
  return tier + '-' + String(ordinal).padStart(4, '0');
}

function propertyMeta(propertyId) {
  const legacy = PROPERTY_BY_ID.get(propertyId);
  if (legacy) return legacy;
  const m = /^(trailer|apartment|starter|family|mansion)-(\d{4})$/.exec(String(propertyId));
  if (!m) return null;
  const [, tier, raw] = m;
  const [district, label] = DISTRICT_META[tier];
  return { id: propertyId, tier, address: label + ' ' + raw, district, generated: true, ordinal: Number(raw) };
}

function fail(error, extra = {}) {
  return { ok: false, error, ...extra };
}

function runInTxn(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

// Widen estate_ownership_history CHECK(kind IN ('primary','resale')) to include
// 'distribution', 'transfer', and 'gift_return' while preserving all rows, indexes, and triggers.
function ensureHistoryKindsExtended(db) {
  const sql = tableSql(db, 'estate_ownership_history');
  if (!sql) return false;
  if (sql.includes("'gift_return'") && sql.includes("'transfer'") && sql.includes("'distribution'")) return false;
  const re = /CHECK\s*\(\s*kind\s+IN\s*\([^)]+\)\s*\)/i;
  if (!re.test(sql)) return false;
  const newSql = sql.replace(re, "CHECK(kind IN ('primary','resale','distribution','transfer','gift_return'))");
  const objects = db.prepare("SELECT type,name,sql FROM sqlite_master WHERE tbl_name='estate_ownership_history' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
  const cols = db.prepare('PRAGMA table_info(estate_ownership_history)').all().map(c => qIdent(c.name)).join(',');
  const seq = db.prepare("SELECT seq FROM sqlite_sequence WHERE name='estate_ownership_history'").get();
  const tmp = 'estate_ownership_history__bulk_tmp';
  const tmpSql = newSql.replace(/^(\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?)("estate_ownership_history"|estate_ownership_history\b)/i, '$1' + qIdent(tmp));
  const fk = db.prepare('PRAGMA foreign_keys').get().foreign_keys;
  const legacy = db.prepare('PRAGMA legacy_alter_table').get().legacy_alter_table;
  db.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN IMMEDIATE');
  try {
    db.exec(tmpSql);
    db.exec(`INSERT INTO ${qIdent(tmp)}(${cols}) SELECT ${cols} FROM estate_ownership_history`);
    const before = db.prepare('SELECT COUNT(*) n FROM estate_ownership_history').get().n;
    db.exec('DROP TABLE estate_ownership_history');
    db.exec(`ALTER TABLE ${qIdent(tmp)} RENAME TO estate_ownership_history`);
    for (const o of objects) db.exec(o.sql);
    if (seq && db.prepare("SELECT 1 FROM sqlite_sequence WHERE name='estate_ownership_history'").get()) {
      db.prepare("UPDATE sqlite_sequence SET seq=MAX(seq,?) WHERE name='estate_ownership_history'").run(seq.seq);
    }
    const after = db.prepare('SELECT COUNT(*) n FROM estate_ownership_history').get().n;
    if (before !== after) throw new Error('history_migration_row_count_mismatch');
    db.exec('COMMIT');
    return true;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  } finally {
    db.exec(`PRAGMA legacy_alter_table=${legacy ? 'ON' : 'OFF'}; PRAGMA foreign_keys=${fk ? 'ON' : 'OFF'}`);
  }
}

function ensureBulkSchema(db, { now = Date.now() } = {}) {
  if (!tableExists(db, 'estate_property_ownership')) {
    throw new Error('ownership_table_required');
  }
  createEstateSaleReservations(db);
  const state = migrationState(db);
  if (state === 'legacy') {
    migrateEstateOwnershipReceipts(db, { now });
  } else if (state !== 'migrated') {
    throw new Error('ownership_schema_' + state);
  }
  ensureHistoryKindsExtended(db);

  db.exec(`
    CREATE TABLE IF NOT EXISTS estate_bulk_stock (
      tier TEXT PRIMARY KEY,
      released_total INTEGER NOT NULL CHECK(released_total BETWEEN 0 AND ${MAX_TRAILER_STOCK})
    );
    CREATE TABLE IF NOT EXISTS estate_bulk_checkouts (
      checkout_id TEXT PRIMARY KEY,
      buyer TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      tier TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN ${MIN_BULK_QUANTITY} AND ${MAX_BULK_QUANTITY}),
      unit_price_drops INTEGER NOT NULL CHECK(unit_price_drops > 0),
      total_drops INTEGER NOT NULL CHECK(total_drops > 0),
      share_units_per_lot INTEGER NOT NULL CHECK(share_units_per_lot > 0),
      treasury TEXT NOT NULL,
      memo_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('reserved','settled','expired','cancelled')),
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL CHECK(expires_at > created_at),
      purchase_tx TEXT UNIQUE COLLATE NOCASE,
      ledger_index INTEGER,
      settled_at INTEGER,
      UNIQUE(buyer, idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS estate_bulk_checkout_lots (
      checkout_id TEXT NOT NULL REFERENCES estate_bulk_checkouts(checkout_id),
      property_id TEXT NOT NULL,
      reservation_id TEXT NOT NULL UNIQUE REFERENCES estate_sale_reservations(reservation_id),
      price_drops INTEGER NOT NULL CHECK(price_drops > 0),
      share_units INTEGER NOT NULL CHECK(share_units > 0),
      PRIMARY KEY(checkout_id, property_id)
    );
    CREATE TABLE IF NOT EXISTS estate_bulk_distributions (
      distribution_id TEXT PRIMARY KEY,
      checkout_id TEXT NOT NULL UNIQUE REFERENCES estate_bulk_checkouts(checkout_id),
      dev_wallet TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('manual','top')),
      issuer TEXT,
      currency TEXT,
      ledger_index INTEGER,
      ledger_hash TEXT,
      exclusions_json TEXT NOT NULL,
      plan_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('previewed','committed')),
      receipt_json TEXT,
      created_at INTEGER NOT NULL,
      committed_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS estate_property_gifts (
      gift_id TEXT PRIMARY KEY,
      property_id TEXT NOT NULL,
      from_acct TEXT NOT NULL,
      to_acct TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('distribution','transfer')),
      batch_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('active','returned','superseded')),
      created_at INTEGER NOT NULL,
      closed_at INTEGER,
      closed_ref TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS estate_one_active_gift
      ON estate_property_gifts(property_id) WHERE status='active';
    CREATE INDEX IF NOT EXISTS estate_property_gifts_recipient
      ON estate_property_gifts(to_acct, status);
    CREATE INDEX IF NOT EXISTS estate_bulk_checkouts_buyer
      ON estate_bulk_checkouts(buyer, created_at);
  `);
  return true;
}

function createEstateBulkCheckout(db, {
  isEnabled = () => false,
  treasury = '',
  xrplClient = null,
  getXrplClient = null,
  now: clock = Date.now,
  memoType = BULK_MEMO_TYPE,
  maxTrailerStock = MAX_TRAILER_STOCK,
  exchangeAddresses = null
} = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.exec !== 'function') {
    throw new TypeError('sqlite_db_required');
  }
  if (typeof isEnabled !== 'function') throw new TypeError('isEnabled_function_required');
  if (typeof clock !== 'function') throw new TypeError('clock_function_required');

  let initialized = false;
  function ensureInit(now = clock()) {
    if (!initialized) {
      ensureBulkSchema(db, { now });
      initialized = true;
    }
    return true;
  }

  function enabledGate() {
    if (!isEnabled()) return fail('estates_bulk_checkout_disabled');
    return null;
  }

  async function resolveClient() {
    if (typeof getXrplClient === 'function') return await getXrplClient();
    return xrplClient;
  }

  function activeResaleListing(propertyId) {
    if (!tableExists(db, 'estate_resale_listings')) return null;
    return db.prepare("SELECT listing_id, status FROM estate_resale_listings WHERE property_id=? AND status IN ('active','reserved')").get(propertyId) || null;
  }

  function blockedPropertySet(now) {
    const rows = db.prepare(`
      SELECT property_id FROM estate_property_ownership
      UNION
      SELECT r.property_id FROM estate_sale_reservations r
        LEFT JOIN estate_xaman_payment_payloads p ON p.reservation_id = r.reservation_id
        WHERE (r.status='reserved' AND r.expires_at > ?)
           OR (r.status IN ('reserved','expired') AND p.payload_uuid IS NOT NULL)
    `).all(now);
    return new Set(rows.map(r => r.property_id));
  }

  function currentReleasedTotal(tier) {
    const row = db.prepare('SELECT released_total FROM estate_bulk_stock WHERE tier=?').get(tier);
    return Math.max(LEGACY_COUNT[tier] || 0, row?.released_total || 0);
  }

  function expireStale(now) {
    db.prepare("UPDATE estate_sale_reservations SET status='expired' WHERE status='reserved' AND expires_at <= ?").run(now);
    // Mark bulk checkouts expired only when all of their still-reserved holds expired.
    db.prepare(`
      UPDATE estate_bulk_checkouts SET status='expired'
      WHERE status='reserved' AND expires_at <= ?
        AND NOT EXISTS (
          SELECT 1 FROM estate_bulk_checkout_lots l
          JOIN estate_sale_reservations r ON r.reservation_id = l.reservation_id
          WHERE l.checkout_id = estate_bulk_checkouts.checkout_id AND r.status='settled'
        )
    `).run(now);
  }

  function pickAvailableLots(tier, quantity, now) {
    const taken = blockedPropertySet(now);
    const legacyLots = [...PROPERTY_BY_ID.values()].filter(p => p.tier === tier).map(p => p.id);
    const out = [];
    for (const id of legacyLots) {
      if (!taken.has(id)) out.push(id);
      if (out.length === quantity) return out;
    }
    const released = currentReleasedTotal(tier);
    const legacyN = LEGACY_COUNT[tier] || 0;
    for (let n = legacyN + 1; n <= released; n++) {
      const id = generatedPropertyId(tier, n);
      if (!taken.has(id)) out.push(id);
      if (out.length === quantity) return out;
    }
    const needed = quantity - out.length;
    const nextMax = Math.min(maxTrailerStock, Math.max(released, legacyN) + needed);
    if (released + needed > maxTrailerStock) throw new Error('estate_district_capacity');
    let n = Math.max(released, legacyN) + 1;
    while (out.length < quantity && n <= maxTrailerStock) {
      const id = generatedPropertyId(tier, n);
      if (!taken.has(id)) out.push(id);
      n++;
    }
    const newReleased = n - 1;
    if (newReleased > released) {
      db.prepare(`
        INSERT INTO estate_bulk_stock(tier, released_total) VALUES(?, ?)
        ON CONFLICT(tier) DO UPDATE SET released_total = MAX(released_total, excluded.released_total)
      `).run(tier, Math.max(nextMax, newReleased));
    }
    if (out.length < quantity) throw new Error('estate_district_capacity');
    return out;
  }

  function formatCheckout(row) {
    if (!row) return null;
    const lots = db.prepare('SELECT property_id, reservation_id, price_drops, share_units FROM estate_bulk_checkout_lots WHERE checkout_id=? ORDER BY property_id').all(row.checkout_id);
    const dist = db.prepare('SELECT distribution_id, status, mode, ledger_index, committed_at FROM estate_bulk_distributions WHERE checkout_id=?').get(row.checkout_id) || null;
    return {
      checkoutId: row.checkout_id,
      buyer: row.buyer,
      idempotencyKey: row.idempotency_key,
      tier: row.tier,
      quantity: row.quantity,
      unitPriceDrops: row.unit_price_drops,
      unitPriceXrp: row.unit_price_drops / 1_000_000,
      totalDrops: row.total_drops,
      totalXrp: row.total_drops / 1_000_000,
      shareUnitsPerLot: row.share_units_per_lot,
      totalShareUnits: row.share_units_per_lot * row.quantity,
      treasury: row.treasury,
      memoType: row.memo_type,
      memoData: row.checkout_id,
      status: row.status,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      purchaseTx: row.purchase_tx || null,
      ledgerIndex: row.ledger_index || null,
      settledAt: row.settled_at || null,
      propertyIds: lots.map(l => l.property_id),
      distribution: dist ? {
        distributionId: dist.distribution_id,
        status: dist.status,
        mode: dist.mode,
        ledgerIndex: dist.ledger_index,
        committedAt: dist.committed_at
      } : null
    };
  }

  function catalog({ now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    ensureInit(now);
    const tier = TIER_BY_ID.get('trailer');
    if (!tier || !Number.isSafeInteger(tier.price) || tier.price <= 0) return fail('trailer_catalog_unavailable');
    const unitPriceDrops = tier.price * 1_000_000;
    const taken = blockedPropertySet(now);
    const legacyFree = [...PROPERTY_BY_ID.values()].filter(p => p.tier === 'trailer' && !taken.has(p.id)).length;
    const released = currentReleasedTotal('trailer');
    let generatedTaken = 0;
    for (const id of taken) {
      const m = /^trailer-(\d{4})$/.exec(id);
      if (m && Number(m[1]) > LEGACY_COUNT.trailer && Number(m[1]) <= maxTrailerStock) generatedTaken++;
    }
    const maxRemaining = legacyFree + Math.max(0, (maxTrailerStock - LEGACY_COUNT.trailer) - generatedTaken);
    return {
      ok: true,
      tier: 'trailer',
      label: tier.label,
      currency: 'XRP',
      unitPriceXrp: tier.price,
      unitPriceDrops,
      shareUnitsPerLot: tier.shareUnits,
      minQuantity: MIN_BULK_QUANTITY,
      maxQuantity: MAX_BULK_QUANTITY,
      maxBulkTotalXrp: tier.price * MAX_BULK_QUANTITY,
      maxBulkTotalDrops: unitPriceDrops * MAX_BULK_QUANTITY,
      releasedTotal: Math.max(LEGACY_COUNT.trailer, released),
      availableRemaining: maxRemaining,
      treasury,
      memoType
    };
  }

  function reserveCheckout({ buyer, tier = 'trailer', quantity = 1, idempotencyKey, ttlMs = DEFAULT_RESERVATION_TTL_MS, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(treasury || '')) return fail('treasury_not_configured');
    if (!isValidClassicAddress(buyer || '')) return fail('invalid_buyer');
    if (tier !== 'trailer') return fail('unsupported_bulk_tier');
    if (!Number.isSafeInteger(quantity) || quantity < MIN_BULK_QUANTITY || quantity > MAX_BULK_QUANTITY) {
      return fail('invalid_quantity');
    }
    if (!Number.isSafeInteger(ttlMs) || ttlMs < MIN_RESERVATION_TTL_MS || ttlMs > MAX_RESERVATION_TTL_MS) {
      return fail('invalid_reservation_window');
    }
    if (typeof idempotencyKey !== 'string' || !IDEM_RE.test(idempotencyKey)) {
      return fail('invalid_idempotency_key');
    }
    if (!Number.isSafeInteger(now) || now < 1) return fail('invalid_timestamp');

    const tierInfo = TIER_BY_ID.get(tier);
    if (!tierInfo || !Number.isSafeInteger(tierInfo.price) || tierInfo.price <= 0) return fail('catalog_tier_unavailable');
    const unitPriceDrops = tierInfo.price * 1_000_000;
    const totalDrops = unitPriceDrops * quantity;
    const shareUnitsPerLot = tierInfo.shareUnits;
    if (!Number.isSafeInteger(totalDrops) || !Number.isSafeInteger(shareUnitsPerLot) || shareUnitsPerLot < 1) {
      return fail('invalid_catalog_price');
    }

    ensureInit(now);

    try {
      const checkout = runInTxn(db, () => {
        expireStale(now);
        const existing = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE buyer=? AND idempotency_key=?').get(buyer, idempotencyKey);
        if (existing) {
          if (existing.tier !== tier || existing.quantity !== quantity || existing.total_drops !== totalDrops) {
            throw new Error('idempotency_conflict');
          }
          return { replayed: true, row: existing };
        }
        const propertyIds = pickAvailableLots(tier, quantity, now);
        const checkoutId = 'blk_' + crypto.randomBytes(12).toString('hex');
        const expiresAt = now + ttlMs;
        db.prepare(`
          INSERT INTO estate_bulk_checkouts(
            checkout_id, buyer, idempotency_key, tier, quantity, unit_price_drops, total_drops,
            share_units_per_lot, treasury, memo_type, status, created_at, expires_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,'reserved',?,?)
        `).run(checkoutId, buyer, idempotencyKey, tier, quantity, unitPriceDrops, totalDrops, shareUnitsPerLot, treasury, memoType, now, expiresAt);

        const insRes = db.prepare(`
          INSERT INTO estate_sale_reservations(reservation_id, property_id, buyer, price_drops, status, created_at, expires_at)
          VALUES(?,?,?,?,'reserved',?,?)
        `);
        const insLot = db.prepare(`
          INSERT INTO estate_bulk_checkout_lots(checkout_id, property_id, reservation_id, price_drops, share_units)
          VALUES(?,?,?,?,?)
        `);
        for (const propertyId of propertyIds) {
          const resId = 'br_' + crypto.randomBytes(12).toString('hex');
          insRes.run(resId, propertyId, buyer, unitPriceDrops, now, expiresAt);
          insLot.run(checkoutId, propertyId, resId, unitPriceDrops, shareUnitsPerLot);
        }
        return { replayed: false, row: db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(checkoutId) };
      });
      return { ok: true, replayed: checkout.replayed, checkout: formatCheckout(checkout.row) };
    } catch (err) {
      return fail(err?.message || 'reserve_failed');
    }
  }

  function getCheckout({ checkoutId, buyer, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (typeof checkoutId !== 'string' || !checkoutId) return fail('invalid_checkout_id');
    ensureInit(now);
    runInTxn(db, () => expireStale(now));
    const row = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(checkoutId);
    if (!row || (buyer && row.buyer !== buyer)) return fail('checkout_not_found');
    return { ok: true, checkout: formatCheckout(row) };
  }

  function cancelCheckout({ checkoutId, buyer, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (typeof checkoutId !== 'string' || !checkoutId) return fail('invalid_checkout_id');
    if (!isValidClassicAddress(buyer || '')) return fail('invalid_buyer');
    ensureInit(now);
    try {
      const row = runInTxn(db, () => {
        expireStale(now);
        const c = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=? AND buyer=?').get(checkoutId, buyer);
        if (!c) throw new Error('checkout_not_found');
        if (c.status === 'settled') throw new Error('checkout_already_settled');
        if (c.status === 'cancelled') return c;
        if (c.status !== 'reserved' && c.status !== 'expired') throw new Error('checkout_not_cancellable');
        const lots = db.prepare('SELECT reservation_id FROM estate_bulk_checkout_lots WHERE checkout_id=?').all(checkoutId);
        const cancelRes = db.prepare("UPDATE estate_sale_reservations SET status='cancelled' WHERE reservation_id=? AND status IN ('reserved','expired')");
        for (const l of lots) cancelRes.run(l.reservation_id);
        db.prepare("UPDATE estate_bulk_checkouts SET status='cancelled' WHERE checkout_id=? AND status IN ('reserved','expired')").run(checkoutId);
        return db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(checkoutId);
      });
      return { ok: true, checkout: formatCheckout(row) };
    } catch (err) {
      return fail(err?.message || 'cancel_failed');
    }
  }

  function markCheckoutAndReservationsSettled(checkoutId, txHash, ledgerIndex, settledAt) {
    runInTxn(db, () => {
      db.prepare(`
        UPDATE estate_bulk_checkouts
        SET status='settled', purchase_tx=?, ledger_index=?, settled_at=?
        WHERE checkout_id=? AND status IN ('reserved','expired')
      `).run(txHash, ledgerIndex, settledAt, checkoutId);
      db.prepare(`
        UPDATE estate_sale_reservations
        SET status='settled'
        WHERE reservation_id IN (SELECT reservation_id FROM estate_bulk_checkout_lots WHERE checkout_id=?)
          AND status IN ('reserved','expired')
      `).run(checkoutId);
    });
  }

  async function verifyAndSettleCheckout({ checkoutId, buyer, txHash, lateConfirm = false, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (typeof checkoutId !== 'string' || !checkoutId) return fail('invalid_checkout_id');
    if (typeof txHash !== 'string' || !HASH_RE.test(txHash)) return fail('invalid_transaction_hash');
    const normalizedTx = txHash.toUpperCase();
    ensureInit(now);

    runInTxn(db, () => expireStale(now));
    const row = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(checkoutId);
    if (!row || (buyer && row.buyer !== buyer)) return fail('checkout_not_found');

    // Fast path: already settled.
    if (row.status === 'settled') {
      if (row.purchase_tx && row.purchase_tx.toUpperCase() === normalizedTx) {
        return { ok: true, replayed: true, purchaseTx: row.purchase_tx.toUpperCase(), checkout: formatCheckout(row) };
      }
      return fail('checkout_already_settled');
    }
    if (row.status === 'cancelled') return fail('checkout_cancelled');

    // Reject if this tx hash was already consumed by any other receipt/checkout/ownership/resale/history row.
    const otherCheckout = db.prepare('SELECT checkout_id FROM estate_bulk_checkouts WHERE UPPER(purchase_tx)=?').get(normalizedTx);
    if (otherCheckout && otherCheckout.checkout_id !== checkoutId) return fail('payment_already_used');
    const otherReceipt = db.prepare('SELECT checkout_id FROM estate_purchase_receipts WHERE UPPER(purchase_tx)=?').get(normalizedTx);
    if (otherReceipt && otherReceipt.checkout_id !== checkoutId) return fail('payment_already_used');
    if (otherReceipt && otherReceipt.checkout_id === checkoutId) {
      // Crash-recovery: immutable receipt already committed for this checkout; finalize status rows.
      const rec = db.prepare('SELECT purchase_tx, state, settled_at FROM estate_purchase_receipts WHERE checkout_id=?').get(checkoutId);
      if (rec && rec.state === 'settled' && rec.purchase_tx.toUpperCase() === normalizedTx) {
        const lots = db.prepare('SELECT property_id FROM estate_bulk_checkout_lots WHERE checkout_id=? ORDER BY property_id').all(checkoutId);
        markCheckoutAndReservationsSettled(checkoutId, rec.purchase_tx.toUpperCase(), row.ledger_index || null, rec.settled_at);
        const recovered = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(checkoutId);
        return { ok: true, replayed: true, recovered: true, purchaseTx: rec.purchase_tx.toUpperCase(), propertyIds: lots.map(l => l.property_id), checkout: formatCheckout(recovered) };
      }
    }

    const client = await resolveClient();
    if (!client || typeof client.request !== 'function') return fail('xrpl_client_unavailable');

    const resShape = {
      reservation_id: row.checkout_id,
      property_id: row.tier,
      buyer: row.buyer,
      price_drops: row.total_drops,
      status: row.status,
      created_at: row.created_at,
      expires_at: row.expires_at
    };

    let verification;
    try {
      verification = await verifyEstateSalePayment(client, resShape, {
        txHash: normalizedTx,
        treasury: row.treasury,
        now,
        lateConfirm: lateConfirm === true,
        memoType: row.memo_type
      });
    } catch (err) {
      const rpcErr = err?.data?.error || err?.data?.result?.error || '';
      const msg = String(err?.message || '');
      if (rpcErr === 'txnNotFound' || /txnNotFound|Transaction not found/i.test(msg)) {
        return fail('payment_not_validated_yet', { pending: true });
      }
      // Unvalidated ledger response (still in flight) -> 202 pending.
      if (msg === 'payment_not_validated_success') {
        try {
          const probe = await client.request({ command: 'tx', transaction: normalizedTx, binary: false });
          if (probe?.result && probe.result.validated !== true) {
            return fail('payment_not_validated_yet', { pending: true });
          }
        } catch {}
      }
      return fail(msg || 'payment_verification_failed');
    }

    const lots = db.prepare('SELECT property_id, price_drops, share_units FROM estate_bulk_checkout_lots WHERE checkout_id=? ORDER BY property_id').all(checkoutId);
    if (lots.length !== row.quantity) return fail('checkout_lot_count_mismatch');

    const receiptLots = lots.map(l => ({
      propertyId: l.property_id,
      owner: row.buyer,
      amountDrops: l.price_drops,
      shareUnits: l.share_units
    }));

    let settled;
    try {
      settled = settleEstatePurchaseReceipt(db, {
        checkoutId: row.checkout_id,
        verification: {
          ...verification,
          checkoutId: row.checkout_id,
          payer: verification.buyer
        },
        lots: receiptLots,
        now
      });
    } catch (err) {
      return fail(err?.message || 'settlement_failed');
    }

    // Complete checkout & reservation status updates (idempotent if crash happened between receipt commit and here).
    markCheckoutAndReservationsSettled(row.checkout_id, settled.purchaseTx.toUpperCase(), verification.ledgerIndex, now);

    const updated = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(row.checkout_id);
    return {
      ok: true,
      replayed: settled.replayed,
      purchaseTx: settled.purchaseTx.toUpperCase(),
      ledgerIndex: verification.ledgerIndex,
      propertyIds: settled.propertyIds,
      checkout: formatCheckout(updated)
    };
  }

  function devEligibility(wallet, { now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(wallet || '')) return fail('invalid_wallet');
    ensureInit(now);
    const spend = getVerifiedEstateDevSpend(db, wallet);
    return { ok: true, ...spend, thresholdXrp: DEV_THRESHOLD_DROPS / 1_000_000 };
  }

  async function fetchHolderSnapshot({ issuer, currency, exchangeAddresses: extraExchanges, extraExclusions } = {}) {
    const g = enabledGate();
    if (g) return g;
    const client = await resolveClient();
    if (!client || typeof client.request !== 'function') return fail('xrpl_client_unavailable');
    try {
      const snap = await getEstateHolderSnapshot(client, {
        issuer,
        currency,
        exchangeAddresses: extraExchanges || exchangeAddresses || undefined,
        extraExclusions: extraExclusions || undefined
      });
      return { ok: true, snapshot: snap };
    } catch (err) {
      return fail(err instanceof HolderSnapshotError ? err.code : (err?.message || 'holder_snapshot_failed'), {
        detail: err?.message
      });
    }
  }

  function resolveAllocations({ devWallet, mode, top, selected, perHolder = 1, allocations, snapshot, availableLots }) {
    if (!Number.isSafeInteger(perHolder) || perHolder < 1 || perHolder > MAX_BULK_QUANTITY) {
      throw new Error('invalid_per_holder');
    }
    const allocMap = new Map();
    if (allocations !== undefined && allocations !== null) {
      if (Array.isArray(allocations)) {
        for (const entry of allocations) {
          if (!entry || !isValidClassicAddress(entry.wallet || '')) throw new Error('invalid_recipient_address');
          if (entry.wallet === devWallet) throw new Error('cannot_distribute_to_self');
          const qty = entry.quantity;
          if (!Number.isSafeInteger(qty) || qty < 1 || qty > MAX_BULK_QUANTITY) throw new Error('invalid_allocation_quantity');
          if (allocMap.has(entry.wallet)) throw new Error('duplicate_recipient');
          allocMap.set(entry.wallet, qty);
        }
      } else if (typeof allocations === 'object') {
        for (const [wallet, qty] of Object.entries(allocations)) {
          if (!isValidClassicAddress(wallet)) throw new Error('invalid_recipient_address');
          if (wallet === devWallet) throw new Error('cannot_distribute_to_self');
          if (!Number.isSafeInteger(qty) || qty < 1 || qty > MAX_BULK_QUANTITY) throw new Error('invalid_allocation_quantity');
          allocMap.set(wallet, qty);
        }
      } else {
        throw new Error('invalid_allocations');
      }
    }

    let targetWallets = [];
    if (mode === 'top') {
      if (!TOP_HOLDER_COUNTS.includes(top)) throw new Error('invalid_top_count');
      if (!snapshot || !Array.isArray(snapshot.holders)) throw new Error('holder_snapshot_required');
      const eligible = snapshot.holders.filter(h => isValidClassicAddress(h.account) && h.account !== devWallet);
      targetWallets = eligible.slice(0, top).map(h => h.account);
      if (!targetWallets.length) throw new Error('no_eligible_holders');
    } else if (mode === 'manual') {
      if (Array.isArray(selected) && selected.length) {
        const seen = new Set();
        for (const w of selected) {
          if (!isValidClassicAddress(w || '')) throw new Error('invalid_recipient_address');
          if (w === devWallet) throw new Error('cannot_distribute_to_self');
          if (seen.has(w)) throw new Error('duplicate_recipient');
          seen.add(w);
          targetWallets.push(w);
        }
      } else if (allocMap.size) {
        targetWallets = [...allocMap.keys()];
      } else {
        throw new Error('no_recipients_selected');
      }
    } else {
      throw new Error('invalid_distribution_mode');
    }

    const requests = targetWallets.map(w => ({ wallet: w, quantity: allocMap.has(w) ? allocMap.get(w) : perHolder }));
    // If explicit allocations contained any wallet not in top list, include them only in manual mode (reject in top mode).
    if (mode === 'top') {
      const targetSet = new Set(targetWallets);
      for (const w of allocMap.keys()) {
        if (!targetSet.has(w)) throw new Error('allocation_wallet_not_in_top_holders');
      }
    }
    const totalRequested = requests.reduce((s, r) => s + r.quantity, 0);
    if (totalRequested > availableLots.length) {
      throw new Error('insufficient_lots_for_distribution');
    }
    let cursor = 0;
    const assignments = requests.map(r => {
      const propertyIds = availableLots.slice(cursor, cursor + r.quantity);
      cursor += r.quantity;
      return { wallet: r.wallet, quantity: r.quantity, propertyIds };
    });
    const retainedByDev = availableLots.slice(cursor);
    return { assignments, retainedByDev, totalAssigned: cursor, totalAvailable: availableLots.length };
  }

  async function previewDistribution({
    devWallet,
    checkoutId,
    mode,
    top,
    selected,
    perHolder = 1,
    allocations,
    issuer,
    currency,
    exchangeAddresses: extraExchanges,
    extraExclusions,
    now = clock()
  } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(devWallet || '')) return fail('invalid_dev_wallet');
    if (typeof checkoutId !== 'string' || !checkoutId) return fail('invalid_checkout_id');
    ensureInit(now);

    const spend = getVerifiedEstateDevSpend(db, devWallet);
    if (!spend.eligible) {
      return fail('dev_eligibility_required', { totalXrp: spend.totalXrp, thresholdXrp: DEV_THRESHOLD_DROPS / 1_000_000 });
    }

    const checkout = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=? AND buyer=?').get(checkoutId, devWallet);
    if (!checkout) return fail('checkout_not_found');
    if (checkout.status !== 'settled') return fail('checkout_not_settled');

    const priorDist = db.prepare('SELECT * FROM estate_bulk_distributions WHERE checkout_id=?').get(checkoutId);
    if (priorDist && priorDist.status === 'committed') {
      return fail('already_distributed', { distributionId: priorDist.distribution_id, receipt: JSON.parse(priorDist.receipt_json) });
    }

    const lots = db.prepare('SELECT property_id FROM estate_bulk_checkout_lots WHERE checkout_id=? ORDER BY property_id').all(checkoutId).map(r => r.property_id);
    for (const pid of lots) {
      const own = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(pid);
      if (!own || own.acct !== devWallet) return fail('lot_no_longer_owned_by_dev', { propertyId: pid });
      if (activeResaleListing(pid)) return fail('lot_listed_for_resale', { propertyId: pid });
      const activeGift = db.prepare("SELECT gift_id FROM estate_property_gifts WHERE property_id=? AND status='active'").get(pid);
      if (activeGift) return fail('lot_already_distributed', { propertyId: pid });
    }

    let snapshot = null;
    if (mode === 'top' || (issuer && currency)) {
      const snapRes = await fetchHolderSnapshot({ issuer, currency, exchangeAddresses: extraExchanges, extraExclusions });
      if (!snapRes.ok) return snapRes;
      snapshot = snapRes.snapshot;
    }

    let plan;
    try {
      plan = resolveAllocations({ devWallet, mode, top, selected, perHolder, allocations, snapshot, availableLots: lots });
    } catch (err) {
      return fail(err?.message || 'invalid_distribution_plan');
    }

    const distributionId = 'dst_' + crypto.randomBytes(12).toString('hex');
    const exclusions = snapshot ? snapshot.exclusions : [];
    const planPayload = {
      assignments: plan.assignments,
      retainedByDev: plan.retainedByDev,
      totalAssigned: plan.totalAssigned,
      totalAvailable: plan.totalAvailable,
      top: mode === 'top' ? top : null,
      perHolder
    };

    try {
      runInTxn(db, () => {
        const check = db.prepare('SELECT status FROM estate_bulk_distributions WHERE checkout_id=?').get(checkoutId);
        if (check && check.status === 'committed') throw new Error('already_distributed');
        if (check) db.prepare("DELETE FROM estate_bulk_distributions WHERE checkout_id=? AND status='previewed'").run(checkoutId);
        db.prepare(`
          INSERT INTO estate_bulk_distributions(
            distribution_id, checkout_id, dev_wallet, mode, issuer, currency,
            ledger_index, ledger_hash, exclusions_json, plan_json, status, created_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,'previewed',?)
        `).run(
          distributionId, checkoutId, devWallet, mode,
          snapshot ? snapshot.issuer : null,
          snapshot ? snapshot.currency : null,
          snapshot ? snapshot.ledgerIndex : null,
          snapshot ? snapshot.ledgerHash : null,
          JSON.stringify(exclusions),
          JSON.stringify(planPayload),
          now
        );
      });
    } catch (err) {
      return fail(err?.message || 'preview_save_failed');
    }

    return {
      ok: true,
      preview: {
        distributionId,
        checkoutId,
        devWallet,
        mode,
        status: 'previewed',
        snapshot: snapshot ? {
          issuer: snapshot.issuer,
          currency: snapshot.currency,
          currencyHex: snapshot.currencyHex,
          ledgerIndex: snapshot.ledgerIndex,
          ledgerHash: snapshot.ledgerHash,
          holderCount: snapshot.holders.length,
          excludedCount: snapshot.exclusions.length,
          exclusions: snapshot.exclusions,
          stats: snapshot.stats
        } : null,
        assignments: plan.assignments,
        retainedByDev: plan.retainedByDev,
        totalAssigned: plan.totalAssigned,
        totalAvailable: plan.totalAvailable,
        createdAt: now
      }
    };
  }

  function commitDistribution({ devWallet, distributionId, confirm, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(devWallet || '')) return fail('invalid_dev_wallet');
    if (typeof distributionId !== 'string' || !distributionId) return fail('invalid_distribution_id');
    if (confirm !== true) return fail('confirmation_required');
    ensureInit(now);

    try {
      const receipt = runInTxn(db, () => {
        const dist = db.prepare('SELECT * FROM estate_bulk_distributions WHERE distribution_id=?').get(distributionId);
        if (!dist || dist.dev_wallet !== devWallet) throw new Error('distribution_not_found');
        if (dist.status === 'committed') {
          throw Object.assign(new Error('already_distributed'), { receipt: JSON.parse(dist.receipt_json) });
        }
        const spend = getVerifiedEstateDevSpend(db, devWallet);
        if (!spend.eligible) throw new Error('dev_eligibility_required');

        const checkout = db.prepare('SELECT * FROM estate_bulk_checkouts WHERE checkout_id=?').get(dist.checkout_id);
        if (!checkout || checkout.status !== 'settled') throw new Error('checkout_not_settled');

        const plan = JSON.parse(dist.plan_json);
        const exclusions = JSON.parse(dist.exclusions_json);

        // Re-verify every lot is still owned by devWallet, unlisted, and un-gifted.
        for (const a of plan.assignments) {
          for (const pid of a.propertyIds) {
            const own = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(pid);
            if (!own || own.acct !== devWallet) throw new Error('lot_no_longer_owned_by_dev');
            if (activeResaleListing(pid)) throw new Error('lot_listed_for_resale');
            if (db.prepare("SELECT 1 FROM estate_property_gifts WHERE property_id=? AND status='active'").get(pid)) {
              throw new Error('lot_already_distributed');
            }
          }
        }

        const updOwner = db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=? AND acct=?');
        const insHist = db.prepare(`
          INSERT INTO estate_ownership_history(property_id, from_acct, to_acct, kind, price_drops, tx_hash, listing_id, at)
          VALUES(?,?,?,'distribution',0,?,?,?)
        `);
        const insGift = db.prepare(`
          INSERT INTO estate_property_gifts(gift_id, property_id, from_acct, to_acct, source, batch_id, status, created_at)
          VALUES(?,?,?,?,'distribution',?,'active',?)
        `);

        const committedAssignments = [];
        for (const a of plan.assignments) {
          const giftIds = [];
          for (const pid of a.propertyIds) {
            if (updOwner.run(a.wallet, pid, devWallet).changes !== 1) throw new Error('ownership_conflict');
            const ref = eventHash('burncity-dist-v1', distributionId, pid, devWallet, a.wallet);
            insHist.run(pid, devWallet, a.wallet, ref, distributionId, now);
            const giftId = 'gft_' + crypto.randomBytes(10).toString('hex');
            insGift.run(giftId, pid, devWallet, a.wallet, dist.checkout_id, now);
            giftIds.push(giftId);
          }
          committedAssignments.push({ wallet: a.wallet, quantity: a.propertyIds.length, propertyIds: a.propertyIds, giftIds });
        }

        const receiptObj = {
          distributionId,
          checkoutId: dist.checkout_id,
          purchaseTx: checkout.purchase_tx,
          devWallet,
          mode: dist.mode,
          issuer: dist.issuer,
          currency: dist.currency,
          ledgerIndex: dist.ledger_index,
          ledgerHash: dist.ledger_hash,
          excludedCount: exclusions.length,
          exclusions,
          assignments: committedAssignments,
          retainedByDev: plan.retainedByDev,
          totalAssigned: plan.totalAssigned,
          totalAvailable: plan.totalAvailable,
          committedAt: now
        };

        const changed = db.prepare(`
          UPDATE estate_bulk_distributions
          SET status='committed', receipt_json=?, committed_at=?
          WHERE distribution_id=? AND status='previewed'
        `).run(JSON.stringify(receiptObj), now, distributionId);
        if (changed.changes !== 1) throw new Error('already_distributed');
        return receiptObj;
      });
      return { ok: true, receipt };
    } catch (err) {
      return fail(err?.message || 'distribution_commit_failed', err?.receipt ? { receipt: err.receipt } : {});
    }
  }

  function getDistributionReceipt({ checkoutId, distributionId, devWallet } = {}) {
    const g = enabledGate();
    if (g) return g;
    ensureInit();
    const row = distributionId
      ? db.prepare('SELECT * FROM estate_bulk_distributions WHERE distribution_id=?').get(distributionId)
      : db.prepare('SELECT * FROM estate_bulk_distributions WHERE checkout_id=?').get(checkoutId || '');
    if (!row || (devWallet && row.dev_wallet !== devWallet)) return fail('distribution_not_found');
    if (row.status !== 'committed') return fail('distribution_not_committed', { status: row.status, distributionId: row.distribution_id });
    return { ok: true, receipt: JSON.parse(row.receipt_json) };
  }

  function portfolio(wallet, { now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(wallet || '')) return fail('invalid_wallet');
    ensureInit(now);
    const hasResale = tableExists(db, 'estate_resale_listings');
    const rows = db.prepare('SELECT property_id, acct, purchase_tx, purchase_amount_drops, share_units, purchased_at FROM estate_property_ownership WHERE acct=? ORDER BY property_id').all(wallet);
    const giftStmt = db.prepare("SELECT gift_id, from_acct, source, batch_id, created_at FROM estate_property_gifts WHERE property_id=? AND to_acct=? AND status='active'");
    const listingStmt = hasResale
      ? db.prepare("SELECT listing_id, ask_drops, status FROM estate_resale_listings WHERE property_id=? AND status IN ('active','reserved')")
      : null;

    const properties = rows.map(r => {
      const meta = propertyMeta(r.property_id);
      const gift = giftStmt.get(r.property_id, wallet) || null;
      const listing = listingStmt ? (listingStmt.get(r.property_id) || null) : null;
      return {
        propertyId: r.property_id,
        tier: meta?.tier || null,
        address: meta?.address || r.property_id,
        district: meta?.district || null,
        purchaseTx: r.purchase_tx,
        purchaseAmountDrops: r.purchase_amount_drops,
        shareUnits: r.share_units,
        purchasedAt: r.purchased_at,
        listed: !!listing,
        listing: listing ? { listingId: listing.listing_id, askDrops: listing.ask_drops, status: listing.status } : null,
        receivedAsGift: gift ? {
          giftId: gift.gift_id,
          fromAcct: gift.from_acct,
          source: gift.source,
          batchId: gift.batch_id,
          receivedAt: gift.created_at,
          canReturn: !listing
        } : null,
        canTransfer: !listing
      };
    });

    const dev = getVerifiedEstateDevSpend(db, wallet);
    return {
      ok: true,
      wallet,
      count: properties.length,
      properties,
      devEligibility: {
        eligible: dev.eligible,
        totalXrp: dev.totalXrp,
        totalDrops: dev.totalDrops,
        thresholdXrp: DEV_THRESHOLD_DROPS / 1_000_000
      }
    };
  }

  function transferProperties({ fromAcct, toAcct, propertyIds, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(fromAcct || '')) return fail('invalid_sender');
    if (!isValidClassicAddress(toAcct || '')) return fail('invalid_recipient');
    if (fromAcct === toAcct) return fail('cannot_transfer_to_self');
    if (!Array.isArray(propertyIds) || propertyIds.length < 1 || propertyIds.length > MAX_BULK_QUANTITY) {
      return fail('invalid_property_ids');
    }
    const seen = new Set();
    const ids = [];
    for (const pid of propertyIds) {
      if (typeof pid !== 'string' || !pid || seen.has(pid)) return fail('duplicate_or_invalid_property_id');
      seen.add(pid);
      ids.push(pid);
    }
    ids.sort();
    ensureInit(now);

    try {
      const result = runInTxn(db, () => {
        const transferId = 'trf_' + crypto.randomBytes(12).toString('hex');
        const updOwner = db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=? AND acct=?');
        const supersedeGift = db.prepare("UPDATE estate_property_gifts SET status='superseded', closed_at=?, closed_ref=? WHERE property_id=? AND status='active'");
        const insGift = db.prepare(`
          INSERT INTO estate_property_gifts(gift_id, property_id, from_acct, to_acct, source, batch_id, status, created_at)
          VALUES(?,?,?,?,'transfer',?,'active',?)
        `);
        const insHist = db.prepare(`
          INSERT INTO estate_ownership_history(property_id, from_acct, to_acct, kind, price_drops, tx_hash, listing_id, at)
          VALUES(?,?,?,'transfer',0,?,?,?)
        `);

        for (const pid of ids) {
          const own = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(pid);
          if (!own) throw new Error('property_not_found');
          if (own.acct !== fromAcct) throw new Error('not_property_owner');
          if (activeResaleListing(pid)) throw new Error('property_listed_for_resale');
        }

        const giftIds = [];
        for (const pid of ids) {
          if (updOwner.run(toAcct, pid, fromAcct).changes !== 1) throw new Error('ownership_conflict');
          const ref = eventHash('burncity-transfer-v1', transferId, pid, fromAcct, toAcct);
          supersedeGift.run(now, ref, pid);
          const giftId = 'gft_' + crypto.randomBytes(10).toString('hex');
          insGift.run(giftId, pid, fromAcct, toAcct, transferId, now);
          insHist.run(pid, fromAcct, toAcct, ref, transferId, now);
          giftIds.push(giftId);
        }
        return { transferId, fromAcct, toAcct, propertyIds: ids, giftIds, count: ids.length, at: now };
      });
      return { ok: true, ...result };
    } catch (err) {
      return fail(err?.message || 'transfer_failed');
    }
  }

  function returnGift({ recipientAcct, propertyId, now = clock() } = {}) {
    const g = enabledGate();
    if (g) return g;
    if (!isValidClassicAddress(recipientAcct || '')) return fail('invalid_recipient');
    if (typeof propertyId !== 'string' || !propertyId) return fail('invalid_property_id');
    ensureInit(now);

    try {
      const result = runInTxn(db, () => {
        const gift = db.prepare("SELECT * FROM estate_property_gifts WHERE property_id=? AND status='active'").get(propertyId);
        if (!gift || gift.to_acct !== recipientAcct) throw new Error('gift_not_returnable');
        const own = db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(propertyId);
        if (!own || own.acct !== recipientAcct) throw new Error('gift_not_returnable');
        if (activeResaleListing(propertyId)) throw new Error('property_listed_for_resale');

        const returnId = 'ret_' + crypto.randomBytes(12).toString('hex');
        const ref = eventHash('burncity-gift-return-v1', returnId, propertyId, recipientAcct, gift.from_acct);
        const updOwn = db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=? AND acct=?').run(gift.from_acct, propertyId, recipientAcct);
        if (updOwn.changes !== 1) throw new Error('ownership_conflict');
        const updGift = db.prepare("UPDATE estate_property_gifts SET status='returned', closed_at=?, closed_ref=? WHERE gift_id=? AND status='active'").run(now, ref, gift.gift_id);
        if (updGift.changes !== 1) throw new Error('gift_already_returned');
        db.prepare(`
          INSERT INTO estate_ownership_history(property_id, from_acct, to_acct, kind, price_drops, tx_hash, listing_id, at)
          VALUES(?,?,?,'gift_return',0,?,?,?)
        `).run(propertyId, recipientAcct, gift.from_acct, ref, returnId, now);

        return {
          returnId,
          giftId: gift.gift_id,
          propertyId,
          returnedFrom: recipientAcct,
          returnedTo: gift.from_acct,
          at: now
        };
      });
      return { ok: true, ...result };
    } catch (err) {
      return fail(err?.message || 'gift_return_failed');
    }
  }

  function propertyHistory(propertyId) {
    const g = enabledGate();
    if (g) return g;
    ensureInit();
    const rows = db.prepare(`
      SELECT property_id AS propertyId, from_acct AS fromAcct, to_acct AS toAcct,
             kind, price_drops AS priceDrops, tx_hash AS txHash, listing_id AS listingId, at
      FROM estate_ownership_history WHERE property_id=? ORDER BY at, id
    `).all(String(propertyId || ''));
    return { ok: true, propertyId, history: rows };
  }

  return {
    isEnabled,
    ensureSchema: (now = clock()) => ensureInit(now),
    catalog,
    reserveCheckout,
    getCheckout,
    cancelCheckout,
    verifyAndSettleCheckout,
    devEligibility,
    fetchHolderSnapshot,
    previewDistribution,
    commitDistribution,
    getDistributionReceipt,
    portfolio,
    transferProperties,
    returnGift,
    propertyHistory,
    readReceipts: () => { ensureInit(); return readEstatePurchaseReceipts(db); }
  };
}

module.exports = {
  createEstateBulkCheckout,
  ensureBulkSchema,
  ensureHistoryKindsExtended,
  MAX_BULK_QUANTITY,
  MIN_BULK_QUANTITY,
  BULK_MEMO_TYPE,
  TOP_HOLDER_COUNTS,
  HISTORY_KINDS_EXTENDED
};

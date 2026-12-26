'use strict';

// Read-only live Estates dynamic expansion state service.
// Never mutates DB, never exposes wallets, payment hashes, drops, or private receipts.
const ESTATES_LAYOUT_VERSION = 1;
const LEGACY_COUNTS = Object.freeze({
  trailer: 10,
  apartment: 3,
  starter: 10,
  family: 6,
  mansion: 4,
});
const TIER_ORDER = Object.freeze(['trailer', 'apartment', 'starter', 'family', 'mansion']);
const TIER_LIMIT = 1000;
const LOTS_PER_BLOCK = 40;
const EXPANSION_ID_RE = /^(trailer|apartment|starter|family|mansion)-(\d{4})$/;
const LEGACY_ID_RE = /^(trailer|apartment|starter|family|mansion|cabin)-(\d{2})$/;

function tableExists(db, name) {
  const row = db
    .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=? LIMIT 1")
    .get(name);
  return Boolean(row && row.ok);
}

function parseTierOrdinal(propertyId) {
  if (typeof propertyId !== 'string') return null;
  const m = EXPANSION_ID_RE.exec(propertyId);
  if (!m) return null;
  const tier = m[1];
  const ordinal = Number(m[2]);
  if (!Number.isSafeInteger(ordinal) || ordinal <= LEGACY_COUNTS[tier] || ordinal > TIER_LIMIT) {
    return null;
  }
  return { tier, ordinal, propertyId };
}

function isKnownPublicPropertyId(propertyId) {
  return typeof propertyId === 'string' && (EXPANSION_ID_RE.test(propertyId) || LEGACY_ID_RE.test(propertyId));
}

function readExpansionState(db, { nowMs = Date.now() } = {}) {
  const released = { ...LEGACY_COUNTS };
  const settledSet = new Set();
  const expansionIds = [];
  const blockIndicesByTier = {
    trailer: new Set(),
    apartment: new Set(),
    starter: new Set(),
    family: new Set(),
    mansion: new Set(),
  };

  if (db && tableExists(db, 'estate_property_ownership')) {
    const rows = db
      .prepare('SELECT property_id FROM estate_property_ownership ORDER BY property_id')
      .all();
    for (const row of rows) {
      const pid = row && row.property_id;
      if (!isKnownPublicPropertyId(pid)) continue;
      settledSet.add(pid);
      const parsed = parseTierOrdinal(pid);
      if (parsed) {
        expansionIds.push(parsed.propertyId);
        if (parsed.ordinal > released[parsed.tier]) released[parsed.tier] = parsed.ordinal;
        const offset = parsed.ordinal - LEGACY_COUNTS[parsed.tier] - 1;
        blockIndicesByTier[parsed.tier].add(Math.floor(offset / LOTS_PER_BLOCK));
      }
    }
  }

  // Optional non-private bulk metadata (gracefully absent when bulk tables aren't initialized).
  const devBlocks = [];
  let reservedLotCount = 0;
  let reservedCheckoutCount = 0;
  if (db && tableExists(db, 'estate_bulk_stock')) {
    const stockRows = db.prepare('SELECT tier, released_total FROM estate_bulk_stock').all();
    for (const row of stockRows) {
      if (!Object.hasOwn(LEGACY_COUNTS, row.tier)) continue;
      const total = Number(row.released_total);
      if (Number.isSafeInteger(total) && total > released[row.tier] && total <= TIER_LIMIT) {
        released[row.tier] = total;
      }
    }
  }

  if (
    db &&
    tableExists(db, 'estate_bulk_checkouts') &&
    tableExists(db, 'estate_bulk_checkout_lots')
  ) {
    const settledLots = db
      .prepare(`
        SELECT c.checkout_id AS batch_id, c.tier AS tier, l.property_id AS property_id
        FROM estate_bulk_checkouts c
        JOIN estate_bulk_checkout_lots l ON l.checkout_id = c.checkout_id
        WHERE c.status = 'settled'
        ORDER BY c.settled_at ASC, c.checkout_id ASC, l.property_id ASC
      `)
      .all();
    const byBatch = new Map();
    for (const row of settledLots) {
      if (!settledSet.has(row.property_id)) continue;
      if (!Object.hasOwn(LEGACY_COUNTS, row.tier)) continue;
      let group = byBatch.get(row.batch_id);
      if (!group) {
        // Opaque public block ID — never exposes buyer wallet, checkout ID secrets, or tx hash.
        group = {
          blockNumber: byBatch.size + 1,
          tier: row.tier,
          propertyIds: [],
        };
        byBatch.set(row.batch_id, group);
      }
      group.propertyIds.push(row.property_id);
    }
    for (const group of byBatch.values()) {
      const ordinals = group.propertyIds
        .map(id => parseTierOrdinal(id)?.ordinal)
        .filter(n => Number.isSafeInteger(n));
      devBlocks.push({
        id: 'dev-block-' + group.tier + '-' + String(group.blockNumber).padStart(4, '0'),
        tier: group.tier,
        settledCount: group.propertyIds.length,
        minOrdinal: ordinals.length ? Math.min(...ordinals) : null,
        maxOrdinal: ordinals.length ? Math.max(...ordinals) : null,
        propertyIds: group.propertyIds,
      });
    }

    const reservedRow = db
      .prepare(`
        SELECT COUNT(DISTINCT c.checkout_id) AS checkouts, COALESCE(COUNT(l.property_id), 0) AS lots
        FROM estate_bulk_checkouts c
        LEFT JOIN estate_bulk_checkout_lots l ON l.checkout_id = c.checkout_id
        WHERE c.status = 'reserved' AND c.expires_at > ?
      `)
      .get(nowMs);
    if (reservedRow) {
      reservedCheckoutCount = Number(reservedRow.checkouts) || 0;
      reservedLotCount = Number(reservedRow.lots) || 0;
    }
  }

  let activeBlockCount = 0;
  for (const tier of TIER_ORDER) {
    activeBlockCount += blockIndicesByTier[tier].size;
  }

  const settledPropertyIds = [...settledSet].sort();
  return {
    asOfMs: nowMs,
    layoutVersion: ESTATES_LAYOUT_VERSION,
    revealMode: 'settled_only',
    legacyCounts: { ...LEGACY_COUNTS },
    legacyCount: 33,
    released,
    settledPropertyIds,
    expansionPropertyIds: expansionIds.sort(),
    settledCount: settledPropertyIds.length,
    expansionCount: expansionIds.length,
    activeBlockCount,
    devBlocks,
    reservedSummary: {
      activeCheckoutCount: reservedCheckoutCount,
      reservedLotCount,
    },
  };
}

module.exports = {
  ESTATES_LAYOUT_VERSION,
  LEGACY_COUNTS,
  TIER_LIMIT,
  LOTS_PER_BLOCK,
  readExpansionState,
};

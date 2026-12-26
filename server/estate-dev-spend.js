'use strict';
// Phase 1.3 (BURN City Estates roadmap): read-only lookup of a wallet's verified, settled PRIMARY Estate purchases,
// used for DEV eligibility (>= 75 XRP of primary Estate spend, so existing eligible owners qualify automatically).
//
// Where primary purchases live (data/shop.db, node:sqlite):
//   estate_property_ownership  one row per settled primary purchase: property_id, acct (CURRENT owner), purchase_tx,
//                              purchase_amount_drops, purchased_at. Only written by estate-sale-settlement after the
//                              trusted XRPL payment verifier accepted the payment, so every row is verified + settled.
//                              A resale later changes acct to the new owner but keeps the original purchase_tx/amount.
//   estate_ownership_history   kind 'primary' rows (to_acct = ORIGINAL primary buyer, tx_hash = purchase_tx) and
//                              kind 'resale' rows (secondary market; never counted).
//   estate_capital_allocations buyer = original primary buyer per purchase_tx (written at settlement).
//   estate_sale_reservations   reserved / expired / cancelled reservations are NOT purchases and are ignored.
// Attribution: a primary purchase is credited to its ORIGINAL buyer (history 'primary' to_acct, else capital
// allocation buyer, else ownership.acct), so a secondary buyer never inherits DEV spend and a seller keeps theirs.
// A purchase is counted only when its tx is verified: either the matching settled reservation carries that payment_tx,
// or (legacy rows without a reservation) the ownership row itself, which settlement only writes after verification.
// This module never creates, alters or writes any table.

const { isValidClassicAddress } = require('xrpl');

const DEV_THRESHOLD_DROPS = 75_000_000; // 75 XRP
const DROPS_PER_XRP = 1_000_000;

const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const dropsToXrp = drops => drops / DROPS_PER_XRP;

function getVerifiedEstateDevSpend(db, wallet) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('sqlite_db_required');
  if (typeof wallet !== 'string' || !isValidClassicAddress(wallet)) throw new TypeError('invalid_wallet');

  const base = { wallet, thresholdXrp: dropsToXrp(DEV_THRESHOLD_DROPS), thresholdDrops: DEV_THRESHOLD_DROPS };
  if (!hasTable(db, 'estate_property_ownership')) {
    return { ...base, totalDrops: 0, totalXrp: 0, purchaseCount: 0, purchases: [], eligible: false, note: 'estate_property_ownership_missing' };
  }
  const history = hasTable(db, 'estate_ownership_history');
  const capital = hasTable(db, 'estate_capital_allocations');
  const reservations = hasTable(db, 'estate_sale_reservations');

  const rows = db.prepare('SELECT property_id, acct, purchase_tx, purchase_amount_drops, purchased_at FROM estate_property_ownership ORDER BY purchased_at, property_id').all();
  const primaryHist = history ? db.prepare("SELECT to_acct FROM estate_ownership_history WHERE kind='primary' AND upper(tx_hash)=upper(?)") : null;
  const capitalBuyer = capital ? db.prepare('SELECT buyer FROM estate_capital_allocations WHERE upper(purchase_tx)=upper(?)') : null;
  const settledRes = reservations ? db.prepare('SELECT buyer, status, payment_tx FROM estate_sale_reservations WHERE upper(payment_tx)=upper(?)') : null;

  const purchases = [];
  let totalDrops = 0;
  for (const row of rows) {
    const tx = String(row.purchase_tx || '');
    if (!/^[A-Fa-f0-9]{64}$/.test(tx)) continue;                 // no verified payment reference
    const drops = Number(row.purchase_amount_drops);
    if (!Number.isSafeInteger(drops) || drops <= 0) continue;      // free / malformed rows are not spend

    let buyer = null, attributedBy = null;
    const h = primaryHist && primaryHist.get(tx);
    if (h && typeof h.to_acct === 'string') { buyer = h.to_acct; attributedBy = 'ownership_history_primary'; }
    if (!buyer && capitalBuyer) { const c = capitalBuyer.get(tx); if (c && typeof c.buyer === 'string') { buyer = c.buyer; attributedBy = 'capital_allocation'; } }
    if (!buyer) { buyer = row.acct; attributedBy = 'ownership_row'; }
    if (buyer !== wallet) continue;

    let verifiedBy = 'ownership_row_settlement';
    if (settledRes) {
      const r = settledRes.get(tx);
      if (r) {
        if (r.status !== 'settled') continue;                     // reservation exists but is not settled
        verifiedBy = 'settled_reservation';
      }
    }
    totalDrops += drops;
    purchases.push({
      propertyId: row.property_id, purchaseTx: tx.toUpperCase(), amountDrops: drops, amountXrp: dropsToXrp(drops),
      purchasedAt: row.purchased_at, attributedBy, verifiedBy, currentOwner: row.acct === wallet
    });
  }
  return {
    ...base,
    totalDrops, totalXrp: dropsToXrp(totalDrops),
    purchaseCount: purchases.length, purchases,
    eligible: totalDrops >= DEV_THRESHOLD_DROPS
  };
}

module.exports = { getVerifiedEstateDevSpend, DEV_THRESHOLD_DROPS };

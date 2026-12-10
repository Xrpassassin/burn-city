'use strict';

// Synthetic only. These records are not blockchain receipts or game entitlements.
const ITEMS = new Set(['roost-feed', 'cosmetic']);
const CITY_CHAIN = new Map([['solana','solana'], ['sui','sui']]);
const positiveUnits = value => typeof value === 'string' && /^[1-9][0-9]{0,29}$/.test(value);
const ref = value => typeof value === 'string' && value.length > 0 && value.length <= 180;

function rehearse(routes, record = memoryRecorder()) {
  function examine(quote, proof, now) {
    if (!quote || !proof) return 'invalid';
    const chain = CITY_CHAIN.get(quote.city);
    if (!chain) return 'city_not_in_pilot';
    if (!ITEMS.has(quote.item)) return 'item_not_in_pilot';
    const route = routes?.get(chain);
    if (!route || route.reviewed !== true || !ref(route.asset) || !ref(route.program)) return 'unconfigured';
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(quote.issuedAt) || !Number.isSafeInteger(quote.expiresAt)
       || quote.issuedAt > now || now >= quote.expiresAt) return 'outside_quote_window';
    if (!ref(quote.id) || !ref(quote.player) || !ref(quote.payer) || !positiveUnits(quote.units)
       || !ref(proof.tx) || !ref(proof.operation)) return 'invalid';
    if (quote.chain !== chain || quote.asset !== route.asset || proof.chain !== chain
       || proof.asset !== route.asset || proof.program !== route.program) return 'route_mismatch';
    if (proof.kind !== 'supply_reduction' || proof.finalized !== true || !Number.isSafeInteger(proof.finalizedAt)
       || proof.finalizedAt < quote.issuedAt || proof.finalizedAt >= quote.expiresAt || proof.finalizedAt > now) return 'unverified_burn';
    if (proof.units !== quote.units || proof.payer !== quote.payer || proof.quote !== quote.id) return 'quote_mismatch';
    return record({chain, tx:proof.tx, operation:proof.operation, quote:quote.id,
      player:quote.player, item:quote.item}) ? 'would_credit' : 'duplicate';
  }
  return {examine};
}

function memoryRecorder() {
  const used = new Set(), credited = new Set();
  return claim => {
    const operation = JSON.stringify([claim.chain,claim.tx,claim.operation]);
    if (used.has(operation) || credited.has(claim.quote)) return false;
    used.add(operation);
    credited.add(claim.quote);
    return true;
  };
}

module.exports = {rehearse};

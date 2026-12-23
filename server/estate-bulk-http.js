'use strict';
// HTTP adapter for Phase 1.4A Estates bulk checkout, distribution, multi-select transfer & gift return.
// ALL routes return 404 estates_bulk_checkout_disabled unless service.isEnabled() === true.

const PUBLIC_PATHS = new Set(['/api/estates/bulk/catalog']);
const HANDLED_PREFIX = '/api/estates/bulk/';
const ALIAS_PATHS = new Set(['/api/estates/portfolio/transfer', '/api/estates/gifts/return']);

function isBulkRoute(pathname) {
  return pathname.startsWith(HANDLED_PREFIX) || ALIAS_PATHS.has(pathname);
}

function statusForError(result) {
  if (result?.ok) return 200;
  if (result?.pending) return 202;
  const err = result?.error || '';
  if (err === 'estates_bulk_checkout_disabled') return 404;
  if (err === 'dev_eligibility_required' || err === 'forbidden') return 403;
  if (err.endsWith('_not_found')) return 404;
  if ([
    'payment_already_used', 'checkout_already_settled', 'checkout_cancelled',
    'already_distributed', 'idempotency_conflict', 'ownership_conflict',
    'lot_no_longer_owned_by_dev', 'lot_listed_for_resale', 'lot_already_distributed',
    'property_listed_for_resale', 'gift_not_returnable', 'gift_already_returned',
    'estate_district_capacity', 'checkout_not_settled', 'not_property_owner',
    'distribution_not_committed'
  ].includes(err)) return 409;
  if (err === 'xrpl_client_unavailable') return 503;
  return 400;
}

async function handleEstateBulkRequest({ service, method, pathname, query, body, account }) {
  if (!isBulkRoute(pathname)) return null;
  if (!service || !service.isEnabled()) {
    return { status: 404, body: { ok: false, error: 'estates_bulk_checkout_disabled' } };
  }

  // Public read-only catalog (server-side pricing only).
  if (pathname === '/api/estates/bulk/catalog' && method === 'GET') {
    const out = service.catalog();
    return { status: statusForError(out), body: out };
  }

  // Every other endpoint requires an authenticated XRPL wallet session.
  if (!account) {
    return { status: 401, body: { ok: false, error: 'sign_in_required' } };
  }

  const b = body || {};
  const q = query || new URLSearchParams();

  if (pathname === '/api/estates/bulk/dev-eligibility' && method === 'GET') {
    const out = service.devEligibility(account);
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/holders/snapshot' && method === 'POST') {
    const elig = service.devEligibility(account);
    if (!elig.ok || !elig.eligible) {
      return { status: 403, body: { ok: false, error: 'dev_eligibility_required', totalXrp: elig.totalXrp, thresholdXrp: elig.thresholdXrp } };
    }
    const out = await service.fetchHolderSnapshot({
      issuer: b.issuer,
      currency: b.currency,
      exchangeAddresses: b.exchangeAddresses,
      extraExclusions: b.extraExclusions
    });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/reserve' && method === 'POST') {
    // Strictly ignore any client-supplied price/amountDrops/shareUnits.
    const out = service.reserveCheckout({
      buyer: account,
      tier: b.tier === undefined ? 'trailer' : String(b.tier),
      quantity: b.quantity,
      idempotencyKey: b.idempotencyKey,
      ...(b.ttlMs !== undefined ? { ttlMs: b.ttlMs } : {})
    });
    return { status: out.ok ? (out.replayed ? 200 : 201) : statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/checkout' && method === 'GET') {
    const out = service.getCheckout({ checkoutId: String(q.get('checkoutId') || ''), buyer: account });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/confirm' && method === 'POST') {
    const out = await service.verifyAndSettleCheckout({
      checkoutId: String(b.checkoutId || ''),
      buyer: account,
      txHash: String(b.txHash || ''),
      lateConfirm: b.lateConfirm === true
    });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/cancel' && method === 'POST') {
    const out = service.cancelCheckout({ checkoutId: String(b.checkoutId || ''), buyer: account });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/distribution/preview' && method === 'POST') {
    const out = await service.previewDistribution({
      devWallet: account,
      checkoutId: String(b.checkoutId || ''),
      mode: b.mode,
      top: b.top,
      selected: b.selected,
      perHolder: b.perHolder === undefined ? 1 : b.perHolder,
      allocations: b.allocations,
      issuer: b.issuer,
      currency: b.currency,
      exchangeAddresses: b.exchangeAddresses,
      extraExclusions: b.extraExclusions
    });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/distribution/commit' && method === 'POST') {
    const out = service.commitDistribution({
      devWallet: account,
      distributionId: String(b.distributionId || ''),
      confirm: b.confirm === true
    });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/distribution/receipt' && method === 'GET') {
    const out = service.getDistributionReceipt({
      checkoutId: q.get('checkoutId') || undefined,
      distributionId: q.get('distributionId') || undefined,
      devWallet: account
    });
    return { status: statusForError(out), body: out };
  }

  if (pathname === '/api/estates/bulk/portfolio' && method === 'GET') {
    const out = service.portfolio(account);
    return { status: statusForError(out), body: out };
  }

  if ((pathname === '/api/estates/bulk/transfer' || pathname === '/api/estates/portfolio/transfer') && method === 'POST') {
    const out = service.transferProperties({
      fromAcct: account,
      toAcct: b.toAcct,
      propertyIds: b.propertyIds
    });
    return { status: statusForError(out), body: out };
  }

  if ((pathname === '/api/estates/bulk/gifts/return' || pathname === '/api/estates/gifts/return') && method === 'POST') {
    const out = service.returnGift({
      recipientAcct: account,
      propertyId: b.propertyId
    });
    return { status: statusForError(out), body: out };
  }

  return { status: 404, body: { ok: false, error: 'not_found' } };
}

module.exports = { handleEstateBulkRequest, isBulkRoute, PUBLIC_PATHS, statusForError };

'use strict';

// Synthetic treasury planning only. Never imports the game or a wallet/RPC client.
const ROUTES = new Map([['solara', ['solana','SOL']], ['suiren', ['sui','SUI']]]);
const SCALE = 10000n;
const bps = n => Number.isInteger(n) && n >= 0 && n <= 10000;
const amount = s => {
  if (typeof s !== 'string' || !/^(0|[1-9][0-9]{0,29})$/.test(s)) throw new Error('invalid base units');
  return BigInt(s);
};
function plan({city, receipts, policy, pool, inventoryUnits}) {
  const route = ROUTES.get(city);
  if (!route) return {status:'city_out_of_scope'};
  if (policy?.approved !== true || !bps(policy.liquidityBps) || !bps(policy.reserveBps)) return {status:'policy_unset'};
  const [chain,native] = route;
  if (pool?.chain !== chain || pool.native !== native || pool.approvedFixture !== true)
    return {status:'pool_mismatch'};
  const minNative = amount(pool.minNativeUnits);
  const nativeSide = amount(pool.nativeUnits), pairedSide = amount(pool.pairedUnits), inventory = amount(inventoryUnits);
  if (!minNative || !nativeSide || !pairedSide) return {status:'pool_unavailable'};

  const ids = new Set();
  let available = 0n, reserved = 0n, count = 0;
  for (const row of receipts) {
    if (row.finalized !== true) continue;
    if (row.city !== city || row.chain !== chain || row.native !== native) return {status:'receipt_route_mismatch'};
    if (typeof row.tx !== 'string' || !row.tx.trim() || ids.has(row.tx)) return {status:'duplicate_or_missing_receipt'};
    ids.add(row.tx);
    const gross = amount(row.gross), fees = amount(row.fees), refunds = amount(row.refunds);
    if (fees + refunds > gross) return {status:'unreconciled_receipt'};
    const net = gross - fees - refunds;
    // Round reserves up, and proposed allocations down, in smallest units.
    const reserve = (net * BigInt(policy.reserveBps) + SCALE - 1n) / SCALE;
    reserved += reserve;
    available += net - reserve;
    count++;
  }
  const setAside = available * BigInt(policy.liquidityBps) / SCALE;
  const summary = {chain, native, count, reservedUnits:String(reserved), budgetUnits:String(setAside)};
  if (setAside < minNative) return {...summary,status:'below_batch_minimum'};
  const pairedRequired = (setAside * pairedSide + nativeSide - 1n) / nativeSide;
  if (pairedRequired > inventory) return {...summary,status:'inventory_shortfall',pairedRequiredUnits:String(pairedRequired)};
  return {...summary,status:'review_only',pairedRequiredUnits:String(pairedRequired)};
}
module.exports = {plan};

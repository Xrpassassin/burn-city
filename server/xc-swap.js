'use strict';
// Cross-chain estates: no-account swap providers behind one adapter.
// Primary: NEAR Intents 1Click (SOL, SUI and XRP in both directions, native assets, no account).
// Fallback: THORChain (SOL<->XRP only; no SUI). SideShift was rejected: it needs a per-user secret and
// refuses shifts from US IPs (the Fly app runs in lax). Every quote is checked against a reference
// price before any funds move; a quote that costs more than maxCostBps is refused.
const { postJsonOrNull } = (() => {
  async function postJsonOrNull(url, init, fetchImpl, timeoutMs = 20000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try { const r = await fetchImpl(url, { ...init, signal: ctl.signal }); const j = await r.json().catch(() => null); return { status: r.status, body: j }; }
    finally { clearTimeout(t); }
  }
  return { postJsonOrNull };
})();
const DEC = { xrp: 6, sol: 9, sui: 9 };
const NEAR_ASSET = { xrp: 'nep141:xrp.omft.near', sol: 'nep141:sol.omft.near', sui: 'nep141:sui.omft.near' };
const THOR_ASSET = { xrp: 'XRP.XRP', sol: 'SOL.SOL' };
const scale = (v, from, to) => { v = BigInt(v); return to >= from ? v * 10n ** BigInt(to - from) : v / 10n ** BigInt(from - to); };

function nearIntents({ base = 'https://1click.chaindefuser.com', jwt = process.env.NEAR_INTENTS_JWT || '', fetchImpl = globalThis.fetch } = {}) {
  const headers = { 'content-type': 'application/json', ...(jwt ? { authorization: 'Bearer ' + jwt } : {}) };
  return {
    name: 'near-intents',
    supports: (from, to) => !!(NEAR_ASSET[from] && NEAR_ASSET[to] && from !== to),
    async prices() {
      const r = await postJsonOrNull(base + '/v0/tokens', { method: 'GET', headers }, fetchImpl);
      const out = {}; for (const t of Array.isArray(r.body) ? r.body : []) for (const [k, id] of Object.entries(NEAR_ASSET)) if (t.assetId === id && Number(t.price) > 0) out[k] = Number(t.price);
      return out;
    },
    async quote({ from, to, amountIn, recipient, refundTo, slippageBps, ttlMs }) {
      const body = { dry: false, swapType: 'EXACT_INPUT', slippageTolerance: slippageBps, originAsset: NEAR_ASSET[from], depositType: 'ORIGIN_CHAIN',
        destinationAsset: NEAR_ASSET[to], amount: String(amountIn), refundTo, refundType: 'ORIGIN_CHAIN', recipient, recipientType: 'DESTINATION_CHAIN',
        deadline: new Date(Date.now() + ttlMs).toISOString() };
      const r = await postJsonOrNull(base + '/v0/quote', { method: 'POST', headers, body: JSON.stringify(body) }, fetchImpl);
      const q = r.body?.quote;
      if (r.status !== 200 || !q?.depositAddress || !/^\d+$/.test(q.minAmountOut || '')) return { error: String(r.body?.message || 'quote_failed').slice(0, 120) };
      return { provider: 'near-intents', depositAddress: q.depositAddress, depositMemo: q.depositMemo || null, amountIn: String(amountIn),
        amountOut: q.amountOut, minAmountOut: q.minAmountOut, deadlineMs: Date.parse(q.deadline || body.deadline) };
    },
    async status(c) {
      const r = await postJsonOrNull(base + '/v0/status?depositAddress=' + encodeURIComponent(c.deposit_address), { method: 'GET', headers }, fetchImpl);
      const s = r.body?.status, d = r.body?.swapDetails || {};
      const state = s === 'SUCCESS' ? 'success' : s === 'REFUNDED' ? 'refunded' : s === 'FAILED' ? 'failed' : 'pending';
      return { state, destTxHashes: (d.destinationChainTxHashes || []).map(h => h.hash || h).filter(Boolean), amountOut: d.amountOut || null };
    },
    async notifyDeposit(c, txid) {
      await postJsonOrNull(base + '/v0/deposit/submit', { method: 'POST', headers, body: JSON.stringify({ txHash: txid, depositAddress: c.deposit_address }) }, fetchImpl).catch(() => null);
    },
  };
}

function thorchain({ base = process.env.THORNODE_URL || 'https://gateway.liquify.com/chain/thorchain_api/thorchain', fetchImpl = globalThis.fetch } = {}) {
  return {
    name: 'thorchain',
    supports: (from, to) => !!(THOR_ASSET[from] && THOR_ASSET[to] && from !== to),
    async prices() { return {}; },
    async quote({ from, to, amountIn, recipient, slippageBps }) {
      const amt = scale(amountIn, DEC[from], 8);
      const u = `${base}/quote/swap?from_asset=${THOR_ASSET[from]}&to_asset=${THOR_ASSET[to]}&amount=${amt}&destination=${encodeURIComponent(recipient)}&tolerance_bps=${slippageBps}`;
      const r = await postJsonOrNull(u, { method: 'GET' }, fetchImpl);
      const q = r.body;
      if (r.status !== 200 || !q?.inbound_address || !q?.memo || !/^\d+$/.test(String(q.expected_amount_out || ''))) return { error: String(q?.message || 'quote_failed').slice(0, 120) };
      const out = scale(q.expected_amount_out, 8, DEC[to]);
      const min = out * BigInt(10000 - slippageBps) / 10000n;
      return { provider: 'thorchain', depositAddress: q.inbound_address, depositMemo: q.memo, amountIn: String(amountIn), amountOut: out.toString(),
        minAmountOut: min.toString(), deadlineMs: Number(q.expiry) * 1000 };
    },
    async status(c) {
      if (!c.send_txid) return { state: 'pending', destTxHashes: [] };
      const r = await postJsonOrNull(`${base}/tx/status/${c.send_txid}`, { method: 'GET' }, fetchImpl);
      const b = r.body || {}; const out = (b.out_txs || [])[0];
      if (b.stages?.swap_status?.pending === false && out?.id) {
        const want = THOR_ASSET[c.direction === 'to_xrp' ? 'xrp' : (c.chain === 'solana' ? 'sol' : 'sui')];
        const refund = out.coins?.[0]?.asset !== want;
        return { state: refund ? 'refunded' : 'success', destTxHashes: [out.id], amountOut: null };
      }
      return { state: 'pending', destTxHashes: [] };
    },
    async notifyDeposit() {},
  };
}

// Adapter: primary first, fallback second; refuse any quote whose guaranteed output is worse than
// the reference price by more than maxCostBps.
function createSwapAdapter({ providers = [nearIntents(), thorchain()], maxCostBps = 300 } = {}) {
  async function prices() { for (const p of providers) { try { const x = await p.prices(); if (x.xrp && x.sol && x.sui) return x; } catch {} } return null; }
  function costBps({ from, to, amountIn, minAmountOut }, px) {
    const inUsd = Number(amountIn) / 10 ** DEC[from] * px[from], outUsd = Number(minAmountOut) / 10 ** DEC[to] * px[to];
    return inUsd > 0 ? Math.round((1 - outUsd / inUsd) * 10000) : 10000;
  }
  async function quote(req) {
    const px = await prices(); if (!px) return { error: 'no_reference_price' };
    const errors = [];
    for (const p of providers) {
      if (!p.supports(req.from, req.to)) continue;
      let q; try { q = await p.quote(req); } catch (e) { q = { error: e.message }; }
      if (q.error) { errors.push(p.name + ':' + q.error); continue; }
      const c = costBps({ ...req, minAmountOut: q.minAmountOut }, px);
      if (c > maxCostBps) { errors.push(p.name + ':cost_' + c + 'bps'); continue; }
      return { ...q, costBps: c };
    }
    return { error: errors.join(';') || 'no_provider' };
  }
  const byName = n => providers.find(p => p.name === n);
  return { prices, quote, status: c => byName(c.provider).status(c), notifyDeposit: (c, t) => byName(c.provider).notifyDeposit(c, t), costBps, providers };
}
module.exports = { createSwapAdapter, nearIntents, thorchain, NEAR_ASSET, DEC };

'use strict';

// Public service account, not a customer account or authorization setting.
const EXCHANGES = Object.freeze({ rMdG3ju8pgyVh29ELPWaDuA74CpWW6Fxns: 'Uphold' });
const MARKETS = Object.freeze(['BURN','IMM','FUSE','CHICKEN']);
const MAX_HOPS = 3;
const position = t => Number.isSafeInteger(t?.ledger) && t.ledger > 0 && Number.isSafeInteger(t.index) && t.index >= 0;
const order = (a,b) => a.ledger-b.ledger || a.index-b.index;
const receipt = t => /^[A-F0-9]{64}$/.test(t?.hash || '');
const absolute = s => typeof s === 'string' && /^\d+(?:\.\d+)?$/.test(s) && Number.isFinite(+s) && +s > 0;

// These are chronological public payment observations, not provenance of particular XRP.
// At every hop use only direct, validated payments already read by the Wallet City refresh.
// No address lookups, inferred owners, tag correlation, or movement inside a shared service.
function buildTrails({ markets, payments, first, last }) {
  const bySource = new Map(), seen = new Set();
  const pools = new Set(Object.values(markets).flatMap(m => [m?.pool,m?.swap_scope?.pool,m?.pair_scope?.pool]).filter(Boolean));
  for (const e of payments) {
    if (!position(e) || e.ledger < first || e.ledger > last || !receipt(e) || seen.has(e.hash) ||
        e.unit !== 'XRP' || !absolute(e.amount) || !['XRP transfer','Activation'].includes(e.kind) ||
        typeof e.from !== 'string' || typeof e.to !== 'string' || e.from === e.to || !Number.isFinite(Date.parse(e.at))) continue;
    seen.add(e.hash);
    if (!bySource.has(e.from)) bySource.set(e.from,[]);
    bySource.get(e.from).push(e);
  }
  for (const group of bySource.values()) group.sort((a,b)=>order(a,b)||a.hash.localeCompare(b.hash));
  const lists = MARKETS.map(market => {
    const m = markets[market], scope = m?.swap_scope;
    if (!scope?.pool || scope.first_ledger !== first || scope.last_ledger !== last) return [];
    return (m.major_swaps || []).filter(s=>s.side==='Sell' && position(s) && s.ledger>=first && s.ledger<=last &&
      receipt(s) && absolute(s.xrp) && Number.isFinite(Date.parse(s.at)) && s.wallet!==scope.pool &&
      !Object.hasOwn(EXCHANGES,s.wallet) && !pools.has(s.wallet)).slice(0,4).map(s => {
      const sale = { wallet:s.wallet, pool:scope.pool, amount:s.xrp, token:s.token, hash:s.hash, at:s.at, ledger:s.ledger, index:s.index };
      let prior = sale, from = sale.wallet, stop = 'sample';
      const visited = new Set([from]), hops = [];
      while (hops.length < MAX_HOPS) {
        const e = bySource.get(from)?.find(e=>order(e,prior)>0 && e.hash!==sale.hash);
        if (!e) break;
        const { from:source, to, amount, hash, at, ledger, index, kind } = e;
        hops.push({from:source,to,amount,hash,at,ledger,index,kind});
        if (Object.hasOwn(EXCHANGES,to)) {stop='exchange';break;}
        if (pools.has(to)) {stop='pool';break;}
        if (visited.has(to)) {stop='loop';break;}
        if (hops.length===MAX_HOPS) {stop='limit';break;}
        visited.add(to);from=to;prior=e;
      }
      return {market,sale,hops,stop};
    });
  });
  // Give each priority district a slot before using remaining space on other sales.
  return Array.from({length:4},(_,i)=>lists.flatMap(rows=>rows[i]?[rows[i]]:[])).flat();
}
module.exports = { EXCHANGES, buildTrails };

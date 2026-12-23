// Nearby AMM tube traffic: per-player interest sets of nearby pool (AMM) accounts, deduplicated/unioned across all
// online city players, and relay of validated XRPL swaps (already received by server/eco.js's pool subscriptions) to the
// players who watch those pools. No extra XRPL connections for pools the city already streams; pools that are not covered
// by the city's own subscriptions can be diff-subscribed on one small extra connection (injectable for tests).
'use strict';

const AMM_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

function createNearbyWatch(opts = {}) {
  const perClient = opts.perClient || 40;        // max AMM accounts one player may watch
  const globalCap = opts.globalCap || 240;       // max distinct watched accounts across all players
  const covered = opts.covered || (() => []);    // () => iterable of AMM accounts already streamed by the city
  const known = opts.known || (() => null);      // () => Set/iterable of valid city AMM accounts (null = accept any well-formed)
  const recent = opts.recent || (() => []);      // () => recent validated swaps [{hash, amm, ...}]
  const subscribeExtra = opts.subscribeExtra || null; // async (accounts[]) => void, diff-subscribe on XRPL
  const unsubscribeExtra = opts.unsubscribeExtra || null;
  const extraCap = opts.extraCap ?? 40;
  const interest = new Map();                    // client -> Set(amm)
  const counts = new Map();                      // amm -> watchers
  let extra = new Set();
  const stats = { updates: 0, rejected: 0, relayed: 0, dropped: 0, extraSyncs: 0 };

  const toSet = v => v instanceof Set ? v : v ? new Set(v) : null;

  function union() { return new Set(counts.keys()); }

  function recount(c, next) {
    const prev = interest.get(c) || new Set();
    for (const a of prev) if (!next.has(a)) { const n = (counts.get(a) || 1) - 1; if (n <= 0) counts.delete(a); else counts.set(a, n); }
    for (const a of next) if (!prev.has(a)) counts.set(a, (counts.get(a) || 0) + 1);
    if (next.size) interest.set(c, next); else interest.delete(c);
  }

  // Replace a client's interest set. Returns the accepted list.
  function setInterest(c, list) {
    stats.updates++;
    const k = toSet(known());
    const next = new Set(), prev = interest.get(c) || new Set();
    // distinct accounts watched by OTHER clients (this client's old set is replaced by this update)
    let others = 0; for (const [a, n] of counts) if (n - (prev.has(a) ? 1 : 0) > 0) others++;
    const distinctWith = () => { let d = others; for (const a of next) if (!(counts.get(a) - (prev.has(a) ? 1 : 0) > 0)) d++; return d; };
    if (Array.isArray(list)) for (const a of list) {
      if (next.size >= perClient) break;
      if (typeof a !== 'string' || !AMM_RE.test(a)) { stats.rejected++; continue; }
      if (k && !k.has(a)) { stats.rejected++; continue; }
      if (next.has(a)) continue;
      // global cap: refuse an account nobody else watches once the union would exceed the cap
      const heldByOthers = counts.get(a) - (prev.has(a) ? 1 : 0) > 0;
      if (!heldByOthers && distinctWith() >= globalCap) { stats.rejected++; continue; }
      next.add(a);
    }
    recount(c, next);
    syncExtra();
    return [...next];
  }

  function remove(c) { if (!interest.has(c)) return false; recount(c, new Set()); syncExtra(); return true; }

  // Accounts watched by someone but not already streamed by the city's own subscriptions.
  function wantedExtra() {
    const cov = toSet(covered()) || new Set();
    return [...counts.keys()].filter(a => !cov.has(a)).slice(0, extraCap);
  }
  let syncing = false, again = false;
  function syncExtra() {
    if (!subscribeExtra) return;
    if (syncing) { again = true; return; }
    const want = new Set(wantedExtra());
    const add = [...want].filter(a => !extra.has(a)), del = [...extra].filter(a => !want.has(a));
    if (!add.length && !del.length) return;
    extra = want; syncing = true; stats.extraSyncs++;
    Promise.resolve().then(() => add.length && subscribeExtra(add)).then(() => del.length && unsubscribeExtra && unsubscribeExtra(del))
      .catch(() => {}).finally(() => { syncing = false; if (again) { again = false; syncExtra(); } });
  }

  // Relay one validated swap record to every watcher of its pool. send(client, obj).
  function onTrade(rec, send) {
    if (!rec || !rec.amm || !counts.has(rec.amm)) return 0;
    let n = 0;
    for (const [c, set] of interest) if (set.has(rec.amm)) { try { send(c, { t: 'ammx', x: [rec] }); n++; } catch { stats.dropped++; } }
    stats.relayed += n;
    return n;
  }

  // Recent swaps for a client's watched pools (sent right after an interest update so nearby tubes show traffic at once).
  function recentFor(c, max = 12) {
    const set = interest.get(c); if (!set) return [];
    return (recent() || []).filter(r => r && set.has(r.amm)).slice(-max);
  }

  return {
    setInterest, remove, union, onTrade, recentFor, wantedExtra,
    watchers: a => counts.get(a) || 0,
    interestOf: c => [...(interest.get(c) || [])],
    extraSubscribed: () => [...extra],
    status: () => ({ clients: interest.size, accounts: counts.size, extra: extra.size, ...stats }),
  };
}

module.exports = { createNearbyWatch, AMM_RE };

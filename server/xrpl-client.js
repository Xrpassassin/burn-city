// Shared XRPL connection pool used by payments.js (Pay.ledger) and everything that borrows it (payq, ranked, estates).
//  - one live xrpl.Client at a time, with connectionTimeout so a dead node can't hang a request forever
//  - 'error' and 'disconnected' are handled: the dropped client is discarded and the NEXT call opens a fresh one,
//    starting from the next node in the list (round-robin), so one bad public node can't wedge payouts or purchases
//  - node list: XRPL_WSS_LIST (comma/space separated) or [XRPL_WSS, wss://xrplcluster.com, wss://s1.ripple.com]
//  - lookupTx(): retries txnNotFound for a few ledgers (a fresh payment may not be on this node yet) before giving up
// The returned object is the plain xrpl.Client, so callers (payq included) behave exactly as before.
// Only hostnames are ever logged: node URLs may carry an API token in their path or query (e.g. a QuickNode endpoint).
const DEFAULT_NODES = ['wss://xrplcluster.com', 'wss://s1.ripple.com'];
const WS = /^wss?:\/\/[^\s,]+$/i;
function nodeList(env = process.env, primary = env.XRPL_WSS) {
  const clean = l => { const seen = new Set(), out = []; for (const u of l) { if (!u || !WS.test(u)) continue; const k = u.replace(/\/+$/, ''); if (!seen.has(k)) { seen.add(k); out.push(k); } } return out; };
  const fromEnv = clean(String(env.XRPL_WSS_LIST || '').split(/[\s,]+/).filter(Boolean));
  return fromEnv.length ? fromEnv : clean([primary, ...DEFAULT_NODES]);
}
const hostOf = u => { try { return new URL(u).host; } catch { return 'node'; } };
// error text can embed the endpoint URL (path/query may carry a token): reduce every ws(s):// URL to its host
const scrub = e => String((e && e.message) || '').replace(/wss?:\/\/([^\/\s?#]+)[^\s]*/gi, '$1').slice(0, 120);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function createPool({ lib, nodes, connectionTimeout = 15000, log = (...a) => console.error('[xrpl]', ...a) } = {}) {
  lib = lib || require('xrpl'); nodes = (nodes && nodes.length ? nodes : nodeList()).slice();
  let current = null, connecting = null, idx = 0;
  const stats = { connects: 0, failures: 0, drops: 0 };
  function discard(c) { try { c.removeAllListeners(); c.on('error', () => {}); } catch {} try { Promise.resolve(c.disconnect()).catch(() => {}); } catch {} }
  async function open() {
    let lastErr;
    for (let i = 0; i < nodes.length; i++) {
      const url = nodes[(idx + i) % nodes.length], host = hostOf(url);
      let c;
      try {
        c = new lib.Client(url, { connectionTimeout });
        c.on('error', e => log('error on', host, scrub(e)));
        c.on('disconnected', code => { if (current === c) { current = null; stats.drops++; idx = (idx + 1) % nodes.length; log('disconnected from', host, 'code', code, '- will reconnect via', hostOf(nodes[idx])); discard(c); } });
        await c.connect();
        idx = (idx + i) % nodes.length; current = c; stats.connects++;
        if (i > 0) log('connected via fallback', host);
        return c;
      } catch (e) { stats.failures++; lastErr = e; log('connect failed', host, scrub(e)); if (c) discard(c); }
    }
    idx = (idx + 1) % nodes.length;
    throw lastErr || new Error('xrpl_unavailable');
  }
  async function get() {
    if (current && current.isConnected()) return current;
    if (current) { const old = current; current = null; discard(old); }
    if (!connecting) connecting = open().finally(() => { connecting = null; });
    return connecting;
  }
  return { get, status: () => ({ nodes: nodes.map(hostOf), active: current ? hostOf(nodes[idx]) : null, ...stats }), _nodes: nodes };
}

const isNotFound = e => e?.data?.error === 'txnNotFound' || /txnNotFound/.test(e?.message || '') || e?.data?.error_code === 29;
// getClient: async () => xrpl.Client. A txnNotFound is retried `retries` times, `delayMs` apart (about one ledger each),
// re-asking getClient() every time so a lagging node can be swapped out. Other errors are thrown straight away.
async function lookupTx(getClient, hash, { retries = +process.env.XRPL_TX_RETRIES || 3, delayMs = process.env.XRPL_TX_RETRY_MS !== undefined ? +process.env.XRPL_TX_RETRY_MS : 4000, wait = sleep } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try { return (await (await getClient()).request({ command: 'tx', transaction: hash })).result; }
    catch (e) { if (!isNotFound(e)) throw e; last = e; if (i < retries) await wait(delayMs); }
  }
  throw last;
}
let shared = null;
const pool = () => shared || (shared = createPool({ nodes: nodeList(process.env, require('./config').XRPL_WSS) }));
module.exports = { nodeList, createPool, lookupTx, isNotFound, pool, ledger: () => pool().get(), status: () => pool().status() };

// Launchpad (Derrik, Nov 29, 2026: "Can you fix KYC3? It's bonded."): the Launchpad district's lots used to come from a static
// client/launchpad.js snapshot taken once (Oct 13, 2026) and never rebuilt, so KYC3 stayed an unbonded construction lot after it
// graduated on xrpl.fun. Now the server reads xrpl.fun's public crucible list and serves the same `window.LAUNCHPAD=…` script live.
//
// Source: GET https://api.xrpl.fun/v1/crucible/tokens  ->  { tokens: [{ ticker, name, issuer, launchId, basePair, status, marketCap,
//   liquidity, price, photoUrl, … }] }. status: CURVE = still on its bonding curve (a Launchpad lot, the same filter xrpl.fun's own
//   "live launches" list uses), GRADUATED = bonded (its AMM pool is live; the token becomes a real city district through ECO discovery),
//   LAUNCHED = AMM-backed from day one (never a lot). Bond progress per open lot: GET /v1/crucible/curve/<launchId> -> progressPct.
// Cache: refreshed every LAUNCHPAD_EVERY_MS (default 10 min). The last good list is kept in <data>/launchpad-last-good.json (atomic
//   write) and served after a failed fetch or a restart; before any live read the committed client/launchpad.js is served (the
//   static file is also what GitHub Pages serves).
// Graduations: a ticker that was an open lot (in the previous list or the committed snapshot) and now shows GRADUATED gets
//   `bonded[ticker] = <first seen ISO time>`; the client fires its BONDED banner once per ticker (localStorage) within 48 h of that.
// Kill switch: LAUNCHPAD_LIVE=0 -> no fetches, the committed client/launchpad.js is served by the static handler as before.
//   GET /launchpad.js           -> window.LAUNCHPAD={ts,source,lots,graduated,bonded,live}
//   GET /api/launchpad          -> same object as JSON; ?status=1 -> fetch health
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const {isValidClassicAddress}=require('xrpl');

const API = 'https://api.xrpl.fun/v1/crucible';
const enabled = () => process.env.LAUNCHPAD_LIVE !== '0';
const EVERY = () => +process.env.LAUNCHPAD_EVERY_MS > 0 ? +process.env.LAUNCHPAD_EVERY_MS : 10 * 60e3;
const DATA = () => process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '..', 'data'));
const GOOD = () => path.join(DATA(), 'launchpad-last-good.json');
const STATIC = path.join(__dirname, '..', 'client', 'launchpad.js');
const BOND_WINDOW = 48 * 3600e3, MAX_LOTS = 24, MAX_GRAD = 64;
const ISSUER_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, TICKER_RE = /^[A-Za-z0-9$._-]{1,20}$/;

let fetchImpl = null, timer = null, cur = null, out = null;
const status = { enabled: enabled(), ok: false, live: false, ts: null, lastTry: null, lastOk: null, err: null, fails: 0, lots: 0, graduated: 0, from: 'none' };

const parseScript = s => { const t = String(s || ''); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); };
function loadStatic() { try { return parseScript(fs.readFileSync(STATIC, 'utf8')); } catch { return { lots: [], graduated: [] }; } }
function loadGood() { try { const j = JSON.parse(fs.readFileSync(GOOD(), 'utf8')); if (j && Array.isArray(j.lots) && Array.isArray(j.graduated)) return j; } catch {} return null; }
function saveGood(j) { try { fs.mkdirSync(DATA(), { recursive: true }); fs.writeFileSync(GOOD() + '.tmp', JSON.stringify(j)); fs.renameSync(GOOD() + '.tmp', GOOD()); } catch (e) { status.err = 'save ' + e.message; } }

// XRPL currency code as the ledger stores it: 3-char codes as-is, longer tickers as 40-hex (KYC3 -> 4B594333000…)
const curHex = t => t.length === 3 ? t : Buffer.from(t, 'ascii').toString('hex').toUpperCase().padEnd(40, '0');
const num = v => { const x = +v; return Number.isFinite(x) ? x : null; };
const safeUrl = u => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href.slice(0, 300) : null; } catch { return null; } };
const okTok = t => t && TICKER_RE.test(String(t.ticker || '')) && ISSUER_RE.test(String(t.issuer || ''));

// Pure: xrpl.fun token list (+ per-lot curve progress) + previous state -> the LAUNCHPAD object the client reads.
function build(tokens, prev, { curves = {}, now = Date.now() } = {}) {
  const list = (Array.isArray(tokens) ? tokens : (tokens && (tokens.tokens || tokens.launches)) || []).filter(okTok);
  const lots = list.filter(t => t.status === 'CURVE').slice(0, MAX_LOTS).map(t => {
    const c = curves[t.launchId] || {}, pct = num(c.progressPct);
    return { ticker: t.ticker, name: String(t.name || t.ticker).slice(0, 40), issuer: t.issuer, key: t.issuer + '-' + curHex(t.ticker), launch_id: t.launchId || null,
      base_pair: t.basePair || null, bond_pct: pct == null ? null : Math.max(0, Math.min(100, pct)), mcap: num(t.marketCap), liquidity: num(t.liquidity),
      url: 'https://xrpl.fun/t/' + encodeURIComponent(t.ticker) };
  });
  const gradToks = list.filter(t => t.status === 'GRADUATED');
  // keep the order of the previous list (CLUB, ARSON, IMG, …) and append new graduations
  const prevG = (prev && prev.graduated) || [], graduated = [...prevG.filter(x => gradToks.some(t => t.ticker === x)), ...gradToks.map(t => t.ticker).filter(x => !prevG.includes(x))].slice(0, MAX_GRAD);
  const wasLot = new Set(((prev && prev.lots) || []).map(l => l.ticker)), bonded = {};
  for (const [k, v] of Object.entries((prev && prev.bonded) || {})) if (graduated.includes(k) && now - Date.parse(v) < 30 * 86400e3) bonded[k] = v;
  for (const x of graduated) if (!bonded[x] && wasLot.has(x)) bonded[x] = new Date(now).toISOString();
  const keys = {}; for (const t of gradToks) keys[t.ticker] = t.issuer + '-' + curHex(t.ticker);
  const photos = {}; for (const t of list) { const u = safeUrl(t.photoUrl); if (u) photos[t.issuer + '-' + curHex(t.ticker)] = u; }
  // Independent of the small visual lot list: keep exact identities, not ticker keys.
  const launchAssets=[],seen=new Set();
  for(const t of list){
    if(launchAssets.length>=256)break;
    if(!['CURVE','GRADUATED','LAUNCHED'].includes(t.status)||!isValidClassicAddress(t.issuer))continue;
    const currency=curHex(t.ticker), id=t.issuer+'_'+currency;
    if(currency==='XRP'||seen.has(id))continue;
    seen.add(id);launchAssets.push({id,issuer:t.issuer,currency,ticker:t.ticker,status:t.status});
  }
  return { launchAssets, ts: new Date(now).toISOString(), source: 'api.xrpl.fun crucible (live)', live: true, lots, graduated, bonded, keys, photos };
}
// what the page gets (photos stay server-side: the logo pipeline uses them)
const publicView = j => ({ ts: j.ts, source: j.source, live: !!j.live, lots: j.lots || [], graduated: j.graduated || [], bonded: j.bonded || {}, keys: j.keys || {} });

function publish(j) {
  cur = j; const v = publicView(j), body = 'window.LAUNCHPAD=' + JSON.stringify(v) + ';\n';
  out = { body, json: JSON.stringify(v), etag: '"lp' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' };
  status.lots = v.lots.length; status.graduated = v.graduated.length; status.ts = v.ts;
}

async function getJson(url) {
  const f = fetchImpl || fetch;
  const r = await f(url, { headers: { accept: 'application/json', 'user-agent': 'burn-city-game (+https://burn-city-game.fly.dev)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
}
async function refresh() {
  if (!enabled()) return false; status.lastTry = new Date().toISOString();
  try {
    const tokens = await getJson(API + '/tokens'), arr = Array.isArray(tokens) ? tokens : tokens && tokens.tokens;
    if (!Array.isArray(arr)) throw new Error('no token list');
    const curves = {};
    for (const t of arr.filter(t => okTok(t) && t.status === 'CURVE' && /^[A-Za-z0-9_-]{1,64}$/.test(String(t.launchId || ''))).slice(0, MAX_LOTS)) {
      try { curves[t.launchId] = await getJson(API + '/curve/' + encodeURIComponent(t.launchId)); } catch {} }
    const j = build(arr, cur, { curves });
    publish(j); saveGood(j); Object.assign(status, { ok: true, live: true, lastOk: j.ts, err: null, fails: 0, from: 'live' }); return true;
  } catch (e) { status.fails++; status.err = String(e.message || e).slice(0, 200); status.live = false; return false; }
}

function boot() {
  status.enabled = enabled();
  const good = loadGood(), st = loadStatic();
  if (good) { publish({ ...good, live: false }); status.from = 'last-good'; status.ok = true; }
  // no saved list yet: start from the committed snapshot, so its open lots count as "was a lot" for the first live read
  else { publish({ ...st, bonded: st.bonded || {}, keys: st.keys || {}, live: false }); status.from = 'static'; }
}
function start() {
  boot(); if (!enabled()) return false;
  const loop = () => { refresh().finally(() => { timer = setTimeout(loop, EVERY()); if (timer.unref) timer.unref(); }); };
  timer = setTimeout(loop, +process.env.LAUNCHPAD_DELAY_MS >= 0 && process.env.LAUNCHPAD_DELAY_MS !== undefined ? +process.env.LAUNCHPAD_DELAY_MS : 5e3);
  if (timer.unref) timer.unref(); return true;
}

// graduated tokens' ledger keys (issuer-currencyHex): ECO discovery scans their own pools like a city token's
const graduatedKeys = () => cur ? Object.values(cur.keys || {}) : [];
// a launch's own image (xrpl.fun photoUrl), for the logo pipeline
const photoFor = key => (cur && cur.photos && cur.photos[key]) || null;
const recentBonds = (now = Date.now()) => Object.entries((cur && cur.bonded) || {}).filter(([, v]) => now - Date.parse(v) < BOND_WINDOW).map(([k]) => k);

function serve(req, res) {   // /launchpad.js (true when handled)
  if (!enabled() || !out) return false;
  if (req.headers['if-none-match'] === out.etag) { res.writeHead(304, { etag: out.etag, 'cache-control': 'no-cache' }); res.end(); return true; }
  res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache', etag: out.etag, 'x-content-type-options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : out.body); return true;
}
function handle(req, res, url, { json }) {   // /api/launchpad
  if (url.pathname !== '/api/launchpad') return false;
  if (url.searchParams.get('status') === '1') { json(res, 200, { ...status, enabled: enabled() }); return true; }
  if (!enabled() || !out) { json(res, 200, { ...publicView(loadStatic()), live: false, enabled: enabled() }); return true; }
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache', etag: out.etag, 'x-content-type-options': 'nosniff' }); res.end(out.json); return true;
}

const walletRankLaunches=()=>enabled()&&Array.isArray(cur?.launchAssets)?cur.launchAssets:[];

// Match /launchpad.js's live/static selection; unknown or malformed input is
// not silently converted into an empty footprint for geography.
function publishedLayoutSnapshot(){try{return parseScript(enabled()&&out?out.body:fs.readFileSync(STATIC,'utf8'));}catch{return null;}}
module.exports = { publishedLayoutSnapshot, walletRankLaunches, start, refresh, serve, handle, enabled, graduatedKeys, photoFor, recentBonds, status: () => ({ ...status, enabled: enabled() }),
  _build: build, _boot: boot, _curHex: curHex, _setFetch: f => { fetchImpl = f; }, _good: GOOD, _data: () => cur, _stop: () => { if (timer) clearTimeout(timer); timer = null; } };

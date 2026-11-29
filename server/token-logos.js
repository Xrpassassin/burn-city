// Token logos (Derrik, Nov 28, 2026): each token's own logo on its tower crown and its tower card, for the ECO districts, the
// promoted meme districts and the meme-quarter towers. Served from OUR origin (no third-party image host in the page, no CSP change).
//
// Source, per token (no xrpl.to calls):
//   1. the issuer's own xrp-ledger.toml: Domain field of the issuer account (ledger account_info, hex) -> https://<domain>/.well-known/
//      xrp-ledger.toml -> the [[CURRENCIES]] entry with this code + issuer (icon), else the [[ISSUERS]] entry for the issuer (icon).
//   1b. a launchpad token's own launch image on xrpl.fun (photoUrl from server/launchpad.js's crucible list; KYC3 since Nov 29, 2026).
//   2. fallback: XRPLMeta's icon for the token (meta.token.icon / meta.issuer.icon). Reuses the icon XRPLMeta already returned to eco /
//      memes-circle (XM.icon cache); a direct XRPLMeta call only for tokens it has not seen, through its shared queue.
//   3. last resort: Bithomp's token image CDN (cdn.bithomp.com/issued-token/<issuer>/<currency>), which serves FirstLedger tomls'
//      icons that we can't read (their toml host answers 502) and the project's X avatar; its generated hashicons are skipped.
//   Each source is tried in order until one yields a valid image (a toml icon that fails falls through to the next).
// Fetch on the server, once a day (persisted last run), validate (https only, public IPs only incl. every redirect hop, size caps,
// magic bytes, SVG without scripts/external refs), resize with sharp to 128 px WebP per token + two atlases (64 px and 32 px cells).
// Files live in <data>/logos/. Kill switch: LOGOS=0 (server) / ?logos=0 (client).
//   GET /api/logos                 -> { ok, enabled, ts, v, cell, cols, rows, atlas: { 64: url, 32: url }, keys: { key: index }, src, credits }
//   GET /api/logos/atlas-64.webp | atlas-32.webp
//   GET /api/logos/t/<issuer-currency>.webp   (128 px)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), https = require('https'), dns = require('dns'), net = require('net');
const XM = require('./xrplmeta');
const Launchpad = require('./launchpad');   // xrpl.fun launch images for launchpad tokens (KYC3 & co.)
let sharp = null; try { sharp = require('sharp'); sharp.cache(false); sharp.concurrency(1); } catch { }

const enabled = () => process.env.LOGOS !== '0';
const DIR = () => path.join(process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '..', 'data')), 'logos');
const DAY = 24 * 3600e3, CELLS = [64, 32], COLS = 16, MAX_LOGOS = 256, TOML_MAX = 256 * 1024, IMG_MAX = 2 * 1024 * 1024, TIMEOUT = 8000;
const KEY_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}-[0-9A-Za-z]{3,40}$/;
const CREDITS = ['Token issuers\u2019 own xrp-ledger.toml', 'xrpl.fun launch images (https://xrpl.fun)', 'XRPLMeta (https://xrplmeta.org)', 'Bithomp token images (https://bithomp.com)'];
// Bithomp's keyless token image service (issuer-signed logos, issuer tomls incl. FirstLedger-hosted ones, the project's X avatar).
// For a token/issuer with no image it answers with a generated hashicon (flat isometric cubes): a small square PNG (seen at 210 and
// 360 px, ~4-7 KB) with only a few dozen colours. That is not a logo, so it is skipped (no Bithomp hashicon header exists to test).
const bithompUrl = (iss, cur) => 'https://cdn.bithomp.com/issued-token/' + iss + '/' + cur;
async function bithompGenerated(buf) {
  if (sniff(buf) !== 'png' || !sharp || buf.length > 12000) return false;
  try { const m = await sharp(buf).metadata(); if (m.width !== m.height) return false;
    const { data } = await sharp(buf).removeAlpha().resize(64, 64, { kernel: 'nearest' }).raw().toBuffer({ resolveWithObject: true });
    const cols = new Set(); for (let i = 0; i < data.length; i += 3) cols.add(data[i] << 16 | data[i + 1] << 8 | data[i + 2]); return cols.size <= 120; }
  catch { return false; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gradTried = new Set();
let index = null, idxOut = null, running = false, timer = null, rpcImpl = null, tokensImpl = null, getImpl = null;
const fetchUrl = (u, max) => (getImpl || get)(u, max);
const status = { ok: false, ts: null, lastRun: null, running: false, tokens: 0, logos: 0, toml: 0, xrplfun: 0, xrplmeta: 0, bithomp: 0, failed: 0, err: null, xmCalls: 0, issuers: 0, domains: 0, tomlsRead: 0 };

// ---- network safety: public addresses only (checked at connect time through `lookup`, so DNS rebinding can't slip past) ----
function privateIp(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224; }
  if (net.isIPv6(ip)) { const s = ip.toLowerCase(); if (s === '::' || s === '::1') return true; const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s); if (m) return privateIp(m[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith('64:ff9b:') || s.startsWith('2001:db8'); }
  return true;
}
function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err); const ok = (addrs || []).filter(a => !privateIp(a.address));
    if (!ok.length || ok.length !== addrs.length) return cb(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }));
    if (opts && opts.all) return cb(null, ok); cb(null, ok[0].address, ok[0].family);
  });
}
const hostOk = h => typeof h === 'string' && h.length <= 253 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(h) && !net.isIP(h) && !/\.(local|internal|localhost|lan|home|corp)$/i.test(h);
// GET an https URL: public hosts only, <= 3 redirects (each re-checked), body capped at `max` bytes, `timeout` per hop.
function get(url, max, hops = 0) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(url); } catch { return reject(new Error('bad url')); }
    if (u.protocol !== 'https:' || !hostOk(u.hostname) || (u.port && u.port !== '443') || u.username || u.password) return reject(new Error('blocked url'));
    const req = https.get(u, { lookup: safeLookup, timeout: TIMEOUT, headers: { 'user-agent': 'burn-city-logos/1 (+https://burn-city-game.fly.dev)', accept: '*/*' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); if (hops >= 3) return reject(new Error('too many redirects'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return reject(new Error('bad redirect')); } return get(next, max, hops + 1).then(resolve, reject); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('http ' + res.statusCode)); }
      const len = +res.headers['content-length']; if (len > max) { res.destroy(); return reject(new Error('too large')); }
      const chunks = []; let n = 0;
      res.on('data', c => { n += c.length; if (n > max) { res.destroy(); reject(new Error('too large')); } else chunks.push(c); });
      res.on('end', () => resolve({ buf: Buffer.concat(chunks), type: String(res.headers['content-type'] || '') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject);
  });
}

// ---- xrp-ledger.toml: minimal reader for the tables we need ([[CURRENCIES]], [[ISSUERS]]: string / number / bool values) ----
function parseToml(text) {
  const out = {}; let cur = null;
  for (let line of String(text).split(/\r?\n/)) {
    line = line.trim(); if (!line || line[0] === '#') continue;
    let m = /^\[\[\s*([A-Za-z0-9_.-]+)\s*\]\]$/.exec(line); if (m) { const k = m[1].toUpperCase(); (out[k] = out[k] || []).push(cur = {}); continue; }
    m = /^\[\s*([A-Za-z0-9_.-]+)\s*\]$/.exec(line); if (m) { cur = out[m[1].toUpperCase()] = {}; continue; }
    m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line); if (!m || !cur || Array.isArray(cur)) continue;
    let v = m[2].trim(), s = /^"((?:[^"\\]|\\.)*)"/.exec(v) || /^'([^']*)'/.exec(v);
    if (s) v = s[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'); else if (/^(true|false)\b/.test(v)) v = v.startsWith('true'); else if (/^-?\d+(\.\d+)?\b/.test(v)) v = parseFloat(v); else continue;
    cur[m[1].toLowerCase()] = v;
  }
  return out;
}
const hexCur = c => /^[0-9A-F]{40}$/i.test(c) ? Buffer.from(c, 'hex').toString('latin1').replace(/\0/g, '').trim() : c;
// icon URL for currency `cur` (3-char or 40-hex) of `issuer` from a parsed toml, or null
function tomlIcon(t, issuer, cur) {
  if (!t) return null; const names = new Set([cur.toUpperCase(), hexCur(cur).toUpperCase()]);
  // [[CURRENCIES]] (code, issuer) from the original spec and [[TOKENS]] (currency, issuer) from XLS-26 (e.g. bitx.fyi)
  const C = [...(t.CURRENCIES || []), ...(t.TOKENS || []).map(x => x && ({ ...x, code: x.code != null ? x.code : x.currency }))].filter(c => c && typeof c.icon === 'string');
  const hit = C.find(c => c.issuer === issuer && names.has(String(c.code || '').toUpperCase())) || C.find(c => !c.issuer && names.has(String(c.code || '').toUpperCase()))
    || (C.filter(c => c.issuer === issuer).length === 1 ? C.find(c => c.issuer === issuer) : null);
  if (hit) return hit.icon;
  const I = (t.ISSUERS || []).find(i => i && i.address === issuer && typeof i.icon === 'string'); return I ? I.icon : null;
}
const domainOf = hex => { if (!hex || !/^[0-9A-F]+$/i.test(hex) || hex.length > 512) return null; let d = Buffer.from(hex, 'hex').toString('latin1').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').split(/[/?#\s]/)[0].replace(/:\d+$/, ''); return hostOk(d) ? d : null; };

// ---- image validation + encoding ----
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 2048)).replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}
// SVG: no scripts, no event handlers, no foreignObject, no references outside the file (only #fragment and data:image refs).
function svgSafe(buf) { const s = buf.toString('utf8');
  if (/<script|<foreignObject|\son[a-z]+\s*=|javascript:|<!ENTITY|@import/i.test(s)) return false;
  const refs = [...s.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)].map(m => m[1].trim()); if (refs.some(r => !(r.startsWith('#') || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(r)))) return false;
  if ([...s.matchAll(/url\(\s*['"]?([^'")\s]+)/gi)].some(m => !m[1].startsWith('#'))) return false;
  return true; }
async function encode(buf) {
  const kind = sniff(buf); if (!kind) throw new Error('not an image'); if (kind === 'svg' && !svgSafe(buf)) throw new Error('unsafe svg'); if (!sharp) throw new Error('no sharp');
  const img = sharp(buf, { animated: false, limitInputPixels: 25e6, ...(kind === 'svg' ? { density: 144 } : {}) });
  const meta = await img.metadata(); if (!meta.width || !meta.height || meta.width < 8 || meta.height < 8) throw new Error('tiny');
  return img.rotate().resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
}

// ---- token list: ECO districts (incl. promoted) + every meme-quarter token ----
function tokenList(Eco, Memes) {
  const seen = new Map();
  try { for (const n of (Eco && Eco.data() && Eco.data().nodes) || []) if (n.key && KEY_RE.test(n.key)) seen.set(n.key, { key: n.key, name: n.name }); } catch {}
  try { const d = Memes && Memes.data && Memes.data(); for (const t of (d && d.tokens) || []) { const k = t.issuer + '-' + t.currency; if (KEY_RE.test(k) && !seen.has(k)) seen.set(k, { key: k, name: t.name }); } } catch {}
  return [...seen.values()].slice(0, MAX_LOGOS);
}

const fileOf = (key, dir = DIR()) => path.join(dir, 't', key + '.webp');
function loadIndex() { try { const j = JSON.parse(fs.readFileSync(path.join(DIR(), 'index.json'), 'utf8')); if (j && j.keys && typeof j.keys === 'object') return j; } catch {} return null; }
function setIndex(j) { index = j; const body = JSON.stringify(j ? { ok: true, enabled: true, ...j } : { ok: false, enabled: enabled(), error: 'warming_up' });
  idxOut = { body, etag: '"g' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' }; status.ok = !!j; status.ts = j ? j.ts : null; status.logos = j ? Object.keys(j.keys).length : 0; }

// One pass over every token. Per-token result kept in <dir>/sources.json so a token whose logo did not change is not re-encoded.
async function refresh(Eco, Memes, { force = false } = {}) {
  if (!enabled() || running) return false; running = status.running = true; status.err = null;
  const dir = DIR(); fs.mkdirSync(path.join(dir, 't'), { recursive: true });
  let prevSrc = {}; try { prevSrc = JSON.parse(fs.readFileSync(path.join(dir, 'sources.json'), 'utf8')) || {}; } catch {}
  const list = (tokensImpl || tokenList)(Eco, Memes); status.tokens = list.length; Object.assign(status, { toml: 0, xrplfun: 0, xrplmeta: 0, bithomp: 0, failed: 0, issuers: 0, domains: 0, tomlsRead: 0 });
  const rpc = rpcImpl || ((m, p) => Eco.rpc(m, p)), domains = new Map(), tomls = new Map(), src = {};
  const domainFor = async iss => { if (domains.has(iss)) return domains.get(iss); let d = null;
    try { const r = await rpc('account_info', { account: iss, ledger_index: 'validated' }); d = domainOf(r && r.account_data && r.account_data.Domain); } catch {}
    domains.set(iss, d); status.issuers++; if (d) status.domains++; return d; };
  const tomlFor = async d => { if (!d) return null; if (tomls.has(d)) return tomls.get(d); let t = null;
    try { const r = await fetchUrl('https://' + d + '/.well-known/xrp-ledger.toml', TOML_MAX); t = parseToml(r.buf.toString('utf8')); status.tomlsRead++; } catch {}
    tomls.set(d, t); return t; };
  try {
    for (const tk of list) {
      const i = tk.key.indexOf('-'), iss = tk.key.slice(0, i), cur = tk.key.slice(i + 1);
      // sources in order, each looked up only when the one before gave no usable image (keeps XRPLMeta calls to tokens without a toml logo)
      const cands = [
        async () => { const d = await domainFor(iss); const ic = tomlIcon(await tomlFor(d), iss, cur); return ic ? { url: new URL(ic, 'https://' + d + '/').href, from: 'toml' } : null; },
        async () => { const u = Launchpad.photoFor(tk.key); return u ? { url: u, from: 'xrplfun' } : null; },   // the launch's own image on xrpl.fun
        async () => { let ic = XM.icon ? XM.icon(cur, iss) : null;
          if (ic === undefined && status.xmCalls < 300) { status.xmCalls++; const m = await XM.token(cur, iss); ic = m && m.icon; }
          return ic ? { url: ic, from: 'xrplmeta' } : null; },
        async () => ({ url: bithompUrl(iss, cur), from: 'bithomp' }) ];   // last resort; it also serves FirstLedger tomls' icons whose host 502s for us
      let done = false;
      for (const next of cands) {
        if (done) break; let c = null; try { c = await next(); } catch {} if (!c) continue; const { url, from } = c;
        try { const r = await fetchUrl(url, IMG_MAX); const h = crypto.createHash('sha1').update(r.buf).digest('hex');
          if (from === 'bithomp' && await bithompGenerated(r.buf)) continue;   // its auto hashicon is not a logo
          if (!force && prevSrc[tk.key] && prevSrc[tk.key].h === h && fs.existsSync(fileOf(tk.key, dir))) { src[tk.key] = prevSrc[tk.key]; status[from]++; done = true; break; }
          const out = await encode(r.buf); fs.writeFileSync(fileOf(tk.key, dir) + '.tmp', out); fs.renameSync(fileOf(tk.key, dir) + '.tmp', fileOf(tk.key, dir));
          src[tk.key] = { from, h, url: url.slice(0, 300), ts: new Date().toISOString() }; status[from]++; done = true;
        } catch { if (from !== 'bithomp') status.failed++; }
      }
      if (!done && prevSrc[tk.key] && fs.existsSync(fileOf(tk.key, dir))) src[tk.key] = prevSrc[tk.key];   // keep yesterday's logo if today's lookup failed
      await sleep(+process.env.LOGOS_GAP_MS >= 0 && process.env.LOGOS_GAP_MS !== undefined ? +process.env.LOGOS_GAP_MS : 150);
    }
    const j = await buildAtlas(dir, Object.keys(src).filter(k => fs.existsSync(fileOf(k, dir))), src);
    fs.writeFileSync(path.join(dir, 'sources.json'), JSON.stringify(src)); fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(j)); setIndex(j);
    status.lastRun = new Date().toISOString(); return true;
  } catch (e) { status.err = String(e.message || e).slice(0, 200); return false; }
  finally { running = status.running = false; }
}
async function buildAtlas(dir, keys, src) {
  keys.sort(); const n = keys.length, rows = Math.max(1, Math.ceil(n / COLS)), v = Date.now().toString(36), out = { ts: new Date().toISOString(), v, cols: COLS, rows, n, keys: {}, src: {}, atlas: {}, credits: CREDITS };
  keys.forEach((k, i) => { out.keys[k] = i; out.src[k] = src[k].from; });
  for (const cell of CELLS) {
    const W = COLS * cell, H = rows * cell; const comps = [];
    for (let i = 0; i < n; i++) comps.push({ input: await sharp(fileOf(keys[i], dir)).resize(cell, cell, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: (i % COLS) * cell, top: Math.floor(i / COLS) * cell });
    const buf = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
    fs.writeFileSync(path.join(dir, 'atlas-' + cell + '.webp'), buf); out.atlas[cell] = '/api/logos/atlas-' + cell + '.webp?v=' + v; out['w' + cell] = W; out['h' + cell] = H;
  }
  return out;
}

function sendFile(req, res, file, type, maxAge) {
  let st; try { st = fs.statSync(file); } catch { return false; }
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const hdr = { 'content-type': type, 'cache-control': 'public, max-age=' + maxAge, etag, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cross-origin-resource-policy': 'same-origin' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, hdr); res.end(); return true; }
  res.writeHead(200, hdr); if (req.method === 'HEAD') return res.end(), true; fs.createReadStream(file).pipe(res); return true;
}
// true when handled
function handle(req, res, url, { json }) {
  const p = url.pathname; if (p !== '/api/logos' && !p.startsWith('/api/logos/')) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { json(res, 405, { error: 'method' }); return true; }
  if (p === '/api/logos') {
    if (url.searchParams.get('status') === '1') { json(res, 200, { ...status, enabled: enabled() }); return true; }
    if (!enabled()) { json(res, 200, { ok: false, enabled: false }); return true; }
    if (!idxOut) setIndex(index);
    if (!index) { json(res, 503, { ok: false, enabled: true, error: 'warming_up' }); return true; }
    if (req.headers['if-none-match'] === idxOut.etag) { res.writeHead(304, { etag: idxOut.etag, 'cache-control': 'public, max-age=3600' }); res.end(); return true; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', etag: idxOut.etag, 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : idxOut.body); return true;
  }
  if (!enabled()) { json(res, 404, { error: 'disabled' }); return true; }
  let m = /^\/api\/logos\/atlas-(64|32)\.webp$/.exec(p);
  if (m && sendFile(req, res, path.join(DIR(), 'atlas-' + m[1] + '.webp'), 'image/webp', 86400)) return true;
  m = /^\/api\/logos\/t\/([^/]+)\.webp$/.exec(p);
  if (m && KEY_RE.test(m[1]) && index && Object.hasOwn(index.keys, m[1]) && sendFile(req, res, fileOf(m[1]), 'image/webp', 86400)) return true;
  json(res, 404, { error: 'not_found' }); return true;
}

// Boot: serve the saved index at once; refresh when the last run is a day old (first check 90 s after boot), checked hourly.
function start(Eco, Memes) {
  if (!enabled()) { setIndex(null); return false; }
  setIndex(loadIndex());
  // also refresh (at most hourly) when a token that just graduated on the launchpad is in the city without a logo yet, so a new district
  // gets its logo within the hour instead of at tomorrow's run; each such token triggers one extra run only
  const tick = async () => { const last = index ? Date.parse(index.ts) : 0, age = Date.now() - last;
    const fresh = Launchpad.graduatedKeys().filter(k => index && !Object.hasOwn(index.keys, k) && !gradTried.has(k) && (Eco && Eco.data && (Eco.data()?.nodes || []).some(n => n.key === k)));
    if (!index || age >= DAY || (fresh.length && age >= 3600e3)) { fresh.forEach(k => gradTried.add(k)); try { await refresh(Eco, Memes); } catch {} } };
  timer = setTimeout(function loop() { tick().finally(() => { timer = setTimeout(loop, 3600e3); if (timer.unref) timer.unref(); }); }, +process.env.LOGOS_DELAY_MS >= 0 && process.env.LOGOS_DELAY_MS !== undefined ? +process.env.LOGOS_DELAY_MS : 90e3);
  if (timer.unref) timer.unref(); return true;
}
module.exports = { start, refresh, handle, enabled, status: () => ({ ...status, enabled: enabled() }), CREDITS,
  _parseToml: parseToml, _tomlIcon: tomlIcon, _domainOf: domainOf, _privateIp: privateIp, _hostOk: hostOk, _sniff: sniff, _svgSafe: svgSafe, _encode: encode, _get: get,
  _bithompGenerated: bithompGenerated, _setRpc: f => { rpcImpl = f; }, _setGet: f => { getImpl = f; }, _setTokens: f => { tokensImpl = f; }, _index: () => index, _reset: () => { index = null; idxOut = null; if (timer) clearTimeout(timer); timer = null; } };

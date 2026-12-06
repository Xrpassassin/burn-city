// On-the-fly compression for static client files (Fly's proxy does not compress). Text (js/mjs/css/html/json/svg/txt)
// and GLB models shrink 40-75% (folk_m.glb 1.94 MB -> ~1.1 MB, three.module.min.js 670 KB -> ~150 KB), which is most of a
// phone's load time on 4G. Each file+etag+encoding is compressed ONCE (async, off the event loop) and kept on local disk
// (the Fly VM has ~210 MB RAM, so nothing big is held in memory); later requests stream the cached file.
// Brotli (quality 5: fast, still smaller than gzip -9) for clients that accept br, else gzip. Files that do not shrink
// by >= 8% are remembered as raw and served as before. Kill switch: STATIC_COMPRESS=0.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto');

const ENABLED = () => process.env.STATIC_COMPRESS !== '0';
const COMPRESSIBLE = /^\.(js|mjs|cjs|css|html?|json|svg|txt|glb|gltf|bin|webmanifest|xml|wasm|map)$/;
const MIN = 1024, MAX = 32 * 1024 * 1024;
const DIR = process.env.STATIC_COMPRESS_DIR || path.join(os.tmpdir(), 'bc-zcache');
const inflight = new Map(), raw = new Set();
let dirOk = null;

// 'br' | 'gzip' | null from an Accept-Encoding header (q=0 means "not acceptable")
function pickEncoding(ae) {
  if (!ae) return null; const acc = {};
  for (const part of String(ae).toLowerCase().split(',')) { const [name, ...ps] = part.trim().split(';'); if (!name) continue; let q = 1; for (const p of ps) { const m = /^\s*q=([\d.]+)/.exec(p); if (m) q = +m[1]; } acc[name.trim()] = q; }
  const ok = k => acc[k] != null ? acc[k] > 0 : acc['*'] != null && acc['*'] > 0;
  if (ok('br')) return 'br'; if (ok('gzip')) return 'gzip'; return null;
}
const compressible = (ext, size) => COMPRESSIBLE.test(ext) && size >= MIN && size <= MAX;
const keyOf = (f, etag, enc) => crypto.createHash('sha1').update(f + '\0' + etag).digest('hex').slice(0, 24) + '.' + enc;
function ensureDir() { if (dirOk !== null) return dirOk; try { fs.mkdirSync(DIR, { recursive: true }); dirOk = true; } catch (e) { dirOk = false; } return dirOk; }
function compressBuf(buf, enc) {
  return new Promise((res, rej) => {
    if (enc === 'br') zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }, (e, out) => e ? rej(e) : res(out));
    else zlib.gzip(buf, { level: 6 }, (e, out) => e ? rej(e) : res(out));
  });
}
// resolves to the cached compressed file path, or null (serve raw)
function prepare(f, etag, enc) {
  if (!ensureDir()) return Promise.resolve(null);
  const key = keyOf(f, etag, enc), out = path.join(DIR, key);
  if (raw.has(key)) return Promise.resolve(null);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (inflight.has(key)) return inflight.get(key);
  const p = fs.promises.readFile(f).then(buf => compressBuf(buf, enc).then(z => {
    if (z.length > buf.length * .92) { raw.add(key); return null; }
    const tmp = out + '.' + process.pid + '.' + Math.random().toString(36).slice(2) + '.tmp';
    return fs.promises.writeFile(tmp, z).then(() => fs.promises.rename(tmp, out)).then(() => out, () => null);
  })).catch(() => null).finally(() => inflight.delete(key));
  inflight.set(key, p); return p;
}
// Try to answer a 200 GET with a compressed body. Returns a promise of true when handled, false to serve raw.
// hdr: the response headers the caller built (content-type, cache-control, etag, security headers).
function serveCompressed(req, res, f, st, ext, hdr) {
  if (!ENABLED() || req.method !== 'GET' || !compressible(ext, st.size)) return Promise.resolve(false);
  const enc = pickEncoding(req.headers['accept-encoding']); if (!enc) return Promise.resolve(false);
  return prepare(f, hdr.etag, enc).then(zf => {
    if (!zf) return false;
    let zst; try { zst = fs.statSync(zf); } catch (e) { return false; }
    res.writeHead(200, { ...hdr, 'content-encoding': enc, 'content-length': zst.size });
    fs.createReadStream(zf).on('error', () => { try { res.destroy(); } catch (e) { } }).pipe(res);
    return true;
  }, () => false);
}
module.exports = { pickEncoding, compressible, prepare, serveCompressed, COMPRESSIBLE, DIR, ENABLED };

// static-compress: encoding negotiation, compressed bodies decode to the original bytes, cache reuse, raw fallback for
// incompressible files, kill switch, and that server.js wires it into serveStatic with Vary: Accept-Encoding.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), zlib = require('zlib');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zc-'));
process.env.STATIC_COMPRESS_DIR = path.join(tmp, 'cache');
const Z = require('./static-compress');

assert.strictEqual(Z.pickEncoding('gzip, deflate, br'), 'br');
assert.strictEqual(Z.pickEncoding('gzip, deflate'), 'gzip');
assert.strictEqual(Z.pickEncoding('br;q=0, gzip'), 'gzip');
assert.strictEqual(Z.pickEncoding('identity'), null);
assert.strictEqual(Z.pickEncoding(''), null);
assert.strictEqual(Z.pickEncoding('*'), 'br');
assert.ok(Z.compressible('.js', 5000) && Z.compressible('.glb', 2e6) && Z.compressible('.mjs', 2000));
assert.ok(!Z.compressible('.webp', 5e5) && !Z.compressible('.mp3', 3e6) && !Z.compressible('.js', 100));

const text = path.join(tmp, 'a.js'); fs.writeFileSync(text, 'export const x = ' + JSON.stringify(Array.from({ length: 4000 }, (_, i) => 'item' + (i % 50))) + ';\n');
const noise = path.join(tmp, 'n.glb'); fs.writeFileSync(noise, require('crypto').randomBytes(64 * 1024));
const srv = http.createServer((req, res) => {
  const f = req.url === '/n.glb' ? noise : text, st = fs.statSync(f), ext = path.extname(f), hdr = { 'content-type': 'text/javascript', etag: 'W/"' + st.size + '"', vary: 'Accept-Encoding' };
  Z.serveCompressed(req, res, f, st, ext, hdr).then(ok => { if (!ok) { res.writeHead(200, { ...hdr, 'content-length': st.size, 'x-raw': '1' }); fs.createReadStream(f).pipe(res); } });
});
const get = (p, ae) => new Promise((res, rej) => http.get({ port: srv.address().port, path: p, headers: ae ? { 'accept-encoding': ae } : {} }, r => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => res({ h: r.headers, b: Buffer.concat(c) })); }).on('error', rej));
srv.listen(0, async () => {
  try {
    const orig = fs.readFileSync(text);
    const br = await get('/a.js', 'gzip, br');
    assert.strictEqual(br.h['content-encoding'], 'br'); assert.ok(br.b.length < orig.length * .5, 'brotli shrinks text');
    assert.strictEqual(+br.h['content-length'], br.b.length); assert.strictEqual(br.h.vary, 'Accept-Encoding');
    assert.ok(zlib.brotliDecompressSync(br.b).equals(orig), 'brotli round-trips');
    const gz = await get('/a.js', 'gzip');
    assert.strictEqual(gz.h['content-encoding'], 'gzip'); assert.ok(zlib.gunzipSync(gz.b).equals(orig), 'gzip round-trips');
    const plain = await get('/a.js', '');
    assert.ok(!plain.h['content-encoding'] && plain.h['x-raw'] === '1' && plain.b.equals(orig), 'no Accept-Encoding = raw');
    const cached = fs.readdirSync(process.env.STATIC_COMPRESS_DIR); assert.strictEqual(cached.filter(f => /\.(br|gzip)$/.test(f)).length, 2, 'one cache file per encoding');
    const again = await get('/a.js', 'br'); assert.ok(again.b.equals(br.b), 'cache reused');
    const rnd = await get('/n.glb', 'br'); assert.ok(!rnd.h['content-encoding'] && rnd.h['x-raw'] === '1', 'incompressible file served raw');
    process.env.STATIC_COMPRESS = '0'; const off = await get('/a.js', 'br'); assert.ok(!off.h['content-encoding'], 'kill switch'); delete process.env.STATIC_COMPRESS;
    const head = await new Promise(r => { const q = http.request({ method: 'HEAD', port: srv.address().port, path: '/a.js', headers: { 'accept-encoding': 'br' } }, x => { x.resume(); x.on('end', () => r(x.headers)); }); q.end(); });
    assert.ok(!head['content-encoding'], 'HEAD stays raw');
    const S = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert.ok(/require\('\.\/static-compress'\)/.test(S) && /StaticZ\.serveCompressed\(/.test(S) && /hdr\.vary = 'Accept-Encoding'/.test(S), 'server.js wires static compression');
    console.log('static-compress ok');
  } catch (e) { console.error(e); process.exitCode = 1; }
  srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
});

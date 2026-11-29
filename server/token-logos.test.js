// server/token-logos.js: toml + XRPLMeta logo sources, SSRF guards, image validation, cache on <data>/logos, routes, kill switch.
// No network: ledger RPC, the https getter and XRPLMeta are stubbed.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logos-')); process.env.DATA_DIR = tmp; process.env.LOGOS_GAP_MS = '0'; process.env.XRPLMETA_GAP_MS = '0';
const TL = require('./token-logos'), XM = require('./xrplmeta'), sharp = require('sharp');

(async () => {
  // ---- toml reader + icon pick
  const toml = `# xrp-ledger.toml\n[METADATA]\nmodified = 2026-01-01\n\n[[ISSUERS]]\naddress = "rPssuerAAAAAAAAAAAAAAAAAAAAAAAAAA"\nname = "Alpha"\nicon = "https://alpha.example/issuer.png"\n\n[[CURRENCIES]]\ncode = "ALPHA"\nissuer = "rPssuerAAAAAAAAAAAAAAAAAAAAAAAAAA"\nicon = "https://alpha.example/alpha.png" # main\ndisplay_decimals = 6\n\n[[CURRENCIES]]\ncode = 'BETA'\nissuer = "rPssuerAAAAAAAAAAAAAAAAAAAAAAAAAA"\nicon = "/beta.png"\n`;
  const t = TL._parseToml(toml);
  assert.strictEqual(t.CURRENCIES.length, 2); assert.strictEqual(t.CURRENCIES[0].icon, 'https://alpha.example/alpha.png'); assert.strictEqual(t.CURRENCIES[0].display_decimals, 6);
  const A = 'rPssuerAAAAAAAAAAAAAAAAAAAAAAAAAA', hex = s => Buffer.from(s).toString('hex').toUpperCase().padEnd(40, '0');
  assert.strictEqual(TL._tomlIcon(t, A, 'ALPHA'), 'https://alpha.example/alpha.png');
  assert.strictEqual(TL._tomlIcon(t, A, hex('ALPHA')), 'https://alpha.example/alpha.png', '40-hex currency codes match their ticker');
  assert.strictEqual(TL._tomlIcon(t, A, 'BETA'), '/beta.png');
  assert.strictEqual(TL._tomlIcon(t, A, 'GAMMA'), 'https://alpha.example/issuer.png', 'falls back to the [[ISSUERS]] icon');
  assert.strictEqual(TL._tomlIcon(t, 'rSomeoneElseXXXXXXXXXXXXXXXXXXXXX', 'ALPHA'), null, 'another issuer\u2019s currency of the same code is never used... unless the entry has no issuer');
  assert.strictEqual(TL._tomlIcon(null, A, 'ALPHA'), null);
  const t2 = TL._parseToml('[[ISSUERS]]\naddress = "rBitcoiNXev8VoVxV7pwoQx1sSfonVP9i3"\n\n[[TOKENS]]\nissuer = "rBitcoiNXev8VoVxV7pwoQx1sSfonVP9i3"\ncurrency = "BITx"\nicon = "https://bitx.fyi/i.gif"\n\n[[TOKENS.WEBLINKS]]\nurl = "https://bitx.fyi"\n');
  assert.strictEqual(TL._tomlIcon(t2, 'rBitcoiNXev8VoVxV7pwoQx1sSfonVP9i3', hex('BITx')), 'https://bitx.fyi/i.gif', 'XLS-26 [[TOKENS]] (currency field) is read too');
  // ---- Domain field
  assert.strictEqual(TL._domainOf(Buffer.from('Alpha.Example').toString('hex')), 'alpha.example');
  assert.strictEqual(TL._domainOf(Buffer.from('https://alpha.example/path').toString('hex')), 'alpha.example');
  for (const bad of ['localhost', '127.0.0.1', '10.0.0.1', 'evil.local', 'a b.com', 'metadata.google.internal', '']) assert.strictEqual(TL._domainOf(Buffer.from(bad).toString('hex')), null, bad);
  assert.strictEqual(TL._domainOf('zz'), null);
  // ---- private addresses (checked at connect time by the lookup hook)
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) assert.strictEqual(TL._privateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700::1111']) assert.strictEqual(TL._privateIp(ip), false, ip);
  // ---- getter refuses non-https, IP literals, odd ports, credentials, without touching the network
  for (const u of ['http://alpha.example/a.png', 'https://127.0.0.1/a.png', 'https://[::1]/a.png', 'https://alpha.example:8443/a.png', 'https://u:p@alpha.example/a.png', 'file:///etc/passwd', 'https://localhost/a.png'])
    await assert.rejects(TL._get(u, 1000), /blocked url|bad url/, u);
  // ---- image sniffing + svg safety
  const png = await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 255, g: 60, b: 0, alpha: 1 } } }).png().toBuffer();
  const png2 = await sharp({ create: { width: 64, height: 32, channels: 4, background: { r: 0, g: 160, b: 255, alpha: 1 } } }).png().toBuffer();
  assert.strictEqual(TL._sniff(png), 'png'); assert.strictEqual(TL._sniff(Buffer.from('<html><body>hi</body></html>')), null);
  const svgOk = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#f80"/></svg>');
  const svgBad = [ '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="file:///etc/passwd"/></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://e.x/a)"/></svg>' ];
  assert.strictEqual(TL._sniff(svgOk), 'svg'); assert.strictEqual(TL._svgSafe(svgOk), true);
  for (const b of svgBad) assert.strictEqual(TL._svgSafe(Buffer.from(b)), false, b);
  const enc = await TL._encode(svgOk); const em = await sharp(enc).metadata(); assert.strictEqual(em.format, 'webp'); assert.strictEqual(em.width, 128); assert.strictEqual(em.height, 128);
  await assert.rejects(TL._encode(Buffer.from(svgBad[0])), /unsafe svg/); await assert.rejects(TL._encode(Buffer.from('GIF89a' + 'x'.repeat(20))), /./);

  // ---- a full pass with stubs: A = toml icon, B = no toml -> XRPLMeta icon, C = nothing, D = toml icon that is not an image,
  //      E = no toml, no XRPLMeta icon -> Bithomp, F = Bithomp's generated hashicon only (skipped), G = toml icon that 404s -> falls through to Bithomp
  const B = 'rPssuerBBBBBBBBBBBBBBBBBBBBBBBBBB', C = 'rPssuerCCCCCCCCCCCCCCCCCCCCCCCCCC', D = 'rPssuerDDDDDDDDDDDDDDDDDDDDDDDDDD';
  const E = 'rPssuerEEEEEEEEEEEEEEEEEEEEEEEEEE', F = 'rPssuerFFFFFFFFFFFFFFFFFFFFFFFFFF', G = 'rPssuerGGGGGGGGGGGGGGGGGGGGGGGGGG';
  const tokens = [{ key: A + '-ALPHA' }, { key: A + '-' + hex('BETA') }, { key: B + '-BRAVO' }, { key: C + '-CHAR' }, { key: D + '-DELTA' }, { key: E + '-ECHO' }, { key: F + '-FOX' }, { key: G + '-' + hex('GOLF') }];
  const bhLogo = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#2050c0' } }).webp().toBuffer();
  const bhHash = await sharp({ create: { width: 210, height: 210, channels: 4, background: '#7040c0' } }).composite([{ input: await sharp({ create: { width: 70, height: 70, channels: 4, background: '#40c0a0' } }).png().toBuffer(), left: 70, top: 70 }]).png().toBuffer();
  assert.strictEqual(await TL._bithompGenerated(bhHash), true); assert.strictEqual(await TL._bithompGenerated(bhLogo), false);
  TL._setTokens(() => tokens);
  TL._setRpc(async (m, p) => { assert.strictEqual(m, 'account_info'); const d = { [A]: 'alpha.example', [D]: 'delta.example', [G]: 'golf.toml.example' }[p.account]; return { account_data: d ? { Domain: Buffer.from(d).toString('hex').toUpperCase() } : {} }; });
  const hits = []; let alphaImg = png;
  TL._setGet(async (u) => { hits.push(u);
    if (u === 'https://alpha.example/.well-known/xrp-ledger.toml') return { buf: Buffer.from(toml), type: 'text/plain' };
    if (u === 'https://delta.example/.well-known/xrp-ledger.toml') return { buf: Buffer.from('[[CURRENCIES]]\ncode="DELTA"\nissuer="' + D + '"\nicon="https://delta.example/d.png"\n'), type: 'text/plain' };
    if (u === 'https://alpha.example/alpha.png') return { buf: alphaImg, type: 'image/png' };
    if (u === 'https://alpha.example/beta.png') return { buf: svgOk, type: 'image/svg+xml' };
    if (u === 'https://s1.xrplmeta.org/icon/BRAVO.png') return { buf: png2, type: 'image/png' };
    if (u === 'https://delta.example/d.png') return { buf: Buffer.from('<html>not an image</html>'), type: 'text/html' };
    if (u === 'https://golf.toml.example/.well-known/xrp-ledger.toml') return { buf: Buffer.from('[[TOKENS]]\ncurrency="' + hex('GOLF') + '"\nissuer="' + G + '"\nicon="https://cdn.golf.example/g.webp"\n'), type: 'text/plain' };
    if (u === 'https://cdn.bithomp.com/issued-token/' + E + '/ECHO' || u === 'https://cdn.bithomp.com/issued-token/' + G + '/' + hex('GOLF')) return { buf: bhLogo, type: 'image/webp' };
    if (u === 'https://cdn.bithomp.com/issued-token/' + F + '/FOX') return { buf: bhHash, type: 'image/png' };
    throw new Error('http 404'); });
  let xmCalls = 0; XM._setFetch(async (u) => { xmCalls++; const icon = u.includes(':' + B) ? 'https://s1.xrplmeta.org/icon/BRAVO.png' : null;
    return { ok: true, status: 200, json: async () => ({ metrics: { price: 1 }, meta: { token: icon ? { icon } : {}, issuer: {} } }) }; });
  assert.strictEqual(await TL.refresh(null, null), true);
  let idx = TL._index(); const st = TL.status();
  assert.deepStrictEqual(Object.keys(idx.keys).sort(), [A + '-' + hex('BETA'), A + '-ALPHA', B + '-BRAVO', E + '-ECHO', G + '-' + hex('GOLF')].sort(), 'logos for A (toml, both currencies), B (XRPLMeta), E + G (Bithomp); none for C, D or F');
  assert.strictEqual(idx.src[A + '-ALPHA'], 'toml'); assert.strictEqual(idx.src[B + '-BRAVO'], 'xrplmeta'); assert.strictEqual(idx.src[E + '-ECHO'], 'bithomp'); assert.strictEqual(idx.src[G + '-' + hex('GOLF')], 'bithomp', 'a toml icon that fails falls through');
  assert.strictEqual(st.toml, 2); assert.strictEqual(st.xrplmeta, 1); assert.strictEqual(st.bithomp, 2); assert.strictEqual(st.failed, 2, 'the non-image and the dead toml icon are counted');
  assert(hits.includes('https://cdn.bithomp.com/issued-token/' + F + '/FOX') && !Object.hasOwn(idx.keys, F + '-FOX'), 'Bithomp hashicon skipped');
  assert(!hits.includes('https://cdn.bithomp.com/issued-token/' + A + '/ALPHA'), 'Bithomp only when the earlier sources gave nothing');
  assert(hits.includes('https://alpha.example/beta.png'), 'relative toml icon resolved against the issuer domain');
  assert(xmCalls >= 1 && xmCalls <= 6, 'XRPLMeta asked only for tokens without a toml icon: ' + xmCalls);
  assert(!hits.some(u => /xrpl\.to/.test(u)), 'no xrpl.to');
  for (const c of [64, 32]) { const m = await sharp(path.join(tmp, 'logos', 'atlas-' + c + '.webp')).metadata(); assert.strictEqual(m.width, 16 * c); assert.strictEqual(m.height, c * idx.rows); }
  const one = await sharp(path.join(tmp, 'logos', 't', A + '-ALPHA.webp')).metadata(); assert.strictEqual(one.width, 128);

  // ---- routes
  const call = (p, hdr = {}) => new Promise(res => { const out = { code: 0, h: {}, body: '' }; const r = { writeHead(c, h) { out.code = c; out.h = h || {}; }, end(b) { if (b) out.body += b; res(out); }, write(b) { out.body += b; }, on() { return r; }, once() { return r; }, emit() {}, removeListener() {} };
    const json = (rr, c, o) => { rr.writeHead(c, { 'content-type': 'application/json' }); rr.end(JSON.stringify(o)); };
    const handled = TL.handle({ method: 'GET', headers: hdr }, r, new URL('http://x' + p), { json }); if (!handled) res({ code: -1 });
    if (handled && r._pipe) {} });
  // file responses stream: use a tiny writable to capture
  const { Writable } = require('stream');
  const getFile = p => new Promise(res => { const chunks = []; const w = new Writable({ write(c, e, cb) { chunks.push(c); cb(); } }); let code = 0, h = {};
    w.writeHead = (c, x) => { code = c; h = x || {}; }; const json = (rr, c, o) => { code = c; h = { 'content-type': 'application/json' }; res({ code, h, body: Buffer.from(JSON.stringify(o)) }); };
    w.on('finish', () => res({ code, h, body: Buffer.concat(chunks) })); const origEnd = w.end.bind(w); w.end = (b) => { if (b) chunks.push(Buffer.from(b)); if (code === 304) return res({ code, h, body: Buffer.alloc(0) }); origEnd(); };
    TL.handle({ method: 'GET', headers: {} }, w, new URL('http://x' + p), { json }); });
  let r = await call('/api/logos'); assert.strictEqual(r.code, 200); const j = JSON.parse(r.body); assert.strictEqual(j.ok, true); assert.strictEqual(j.atlas[64].startsWith('/api/logos/atlas-64.webp?v='), true);
  assert.deepStrictEqual(j.credits, TL.CREDITS); assert(j.credits.some(c => /XRPLMeta/.test(c)));
  const r304 = await call('/api/logos', { 'if-none-match': r.h.etag }); assert.strictEqual(r304.code, 304);
  let f = await getFile('/api/logos/t/' + A + '-ALPHA.webp'); assert.strictEqual(f.code, 200); assert.strictEqual(f.h['content-type'], 'image/webp'); assert.strictEqual(TL._sniff(f.body), 'webp');
  assert.strictEqual(f.h['x-content-type-options'], 'nosniff');
  f = await getFile('/api/logos/atlas-32.webp'); assert.strictEqual(f.code, 200);
  for (const bad of ['/api/logos/t/' + C + '-CHAR.webp', '/api/logos/t/..%2F..%2Fetc%2Fpasswd.webp', '/api/logos/t/../index.json', '/api/logos/atlas-128.webp', '/api/logos/sources.json']) { f = await getFile(bad); assert.strictEqual(f.code, 404, bad); }
  assert.strictEqual((await call('/api/other')).code, -1, 'other paths are not ours');
  r = await call('/api/logos?status=1'); assert.strictEqual(JSON.parse(r.body).logos, 5);

  // ---- second pass: same bytes -> no re-encode; a failed lookup keeps yesterday's logo; a changed logo is re-encoded
  const f0 = fs.statSync(path.join(tmp, 'logos', 't', A + '-ALPHA.webp')).mtimeMs; await new Promise(res => setTimeout(res, 20));
  XM._reset(); await TL.refresh(null, null); assert.strictEqual(fs.statSync(path.join(tmp, 'logos', 't', A + '-ALPHA.webp')).mtimeMs, f0, 'unchanged logo not re-encoded');
  TL._setRpc(async () => { throw new Error('ledger down'); }); XM._setFetch(async () => ({ ok: false, status: 404, json: async () => ({}) }));
  await TL.refresh(null, null); idx = TL._index(); assert(Object.hasOwn(idx.keys, A + '-ALPHA') && Object.hasOwn(idx.keys, B + '-BRAVO'), 'a failed day keeps the previous logos');
  // ---- persisted: a restart serves the saved index at once
  TL._reset(); process.env.LOGOS_DELAY_MS = '600000'; assert.strictEqual(TL.start(null, null), true); assert(TL._index() && Object.hasOwn(TL._index().keys, A + '-ALPHA'), 'index served from /data at boot'); TL._reset();
  // ---- kill switch
  process.env.LOGOS = '0'; assert.strictEqual(TL.enabled(), false); assert.strictEqual(TL.start(null, null), false);
  r = await call('/api/logos'); assert.deepStrictEqual(JSON.parse(r.body), { ok: false, enabled: false }); f = await getFile('/api/logos/atlas-64.webp'); assert.strictEqual(f.code, 404);
  assert.strictEqual(await TL.refresh(null, null), false); delete process.env.LOGOS;
  // ---- wiring: server routes before the per-IP limiter, started with eco + memes; client module + sw precache; no xrpl.to anywhere
  const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert(/TokenLogos\.handle\(req, res, url, \{ json \}\)/.test(srv) && srv.indexOf('TokenLogos.handle(') < srv.indexOf('if (limited(ip)) return json(res, 429, { error: \'slow_down\' });\n    if (MemesCircle.handle'), 'routes before the limiter');
  assert(/TokenLogos\.start\(Eco, MemesCircle\)/.test(srv));
  const src = fs.readFileSync(path.join(__dirname, 'token-logos.js'), 'utf8').replace(/\/\/.*$/gm, ''); assert(!/xrpl\.to/.test(src), 'no xrpl.to in the logos module');
  assert(/'js\/token-logos\.mjs'/.test(fs.readFileSync(path.join(__dirname, '..', 'client', 'sw.js'), 'utf8')), 'sw precaches the client module');
  console.log('token-logos ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

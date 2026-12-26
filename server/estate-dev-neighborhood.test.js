'use strict';
// Phase 2B unit + HTTP tests: DEV neighborhood customization (server/estate-dev-neighborhood.js).
//   - flag-off rejection on every route (404 estates_bulk_checkout_disabled, no table created)
//   - unauthenticated write rejection, ineligible (< 75 XRP) rejection, eligible (>= 75 XRP) create/update
//   - logo URL & link validation: javascript:/data:/http:/SVG/scriptable/private-host/credential rejection
//   - plain-text sanitization (markup rejected, length limits)
//   - public read-only visitor endpoints (list + by wallet + ?wallet=)
//   - area lot / expansion summary accuracy

const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { Wallet } = require('xrpl');
const {
  createEstateDevNeighborhoods,
  handleEstateDevNeighborhoodPublic,
  handleEstateDevNeighborhoodAuthed,
  isDevNeighborhoodRoute,
  validateLogoUrl
} = require('./estate-dev-neighborhood');
const { createEstateBulkCheckout } = require('./estate-bulk-checkout');

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (err) { console.error('not ok -', name); console.error(err); process.exitCode = 1; }
}

const mkAddr = () => Wallet.generate().address;
const mkHash = seed => require('node:crypto').createHash('sha256').update(String(seed)).digest('hex').toUpperCase();

function initLegacyDb(db) {
  db.exec(`
    CREATE TABLE estate_property_ownership (
      property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE,
      purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0),
      share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL
    );
    CREATE TABLE estate_ownership_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops >= 0),
      tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL
    );
    CREATE TABLE estate_resale_listings (
      listing_id TEXT PRIMARY KEY, property_id TEXT NOT NULL, seller TEXT NOT NULL, ask_drops INTEGER NOT NULL,
      version INTEGER NOT NULL, transfer_authorization TEXT NOT NULL, authorized_at INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','reserved','sold','cancelled','void')),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER
    );
  `);
}

function seedPrimary(db, { propertyId, buyer, amountDrops, at = 1_700_000_000_000 }) {
  const tx = mkHash(propertyId + buyer);
  db.prepare('INSERT INTO estate_property_ownership(property_id,acct,purchase_tx,purchase_amount_drops,share_units,purchased_at) VALUES(?,?,?,?,?,?)')
    .run(propertyId, buyer, tx, amountDrops, 1, at);
  db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)")
    .run(propertyId, buyer, amountDrops, tx, at);
}

function fixture({ enabled = true } = {}) {
  const db = new DatabaseSync(':memory:');
  initLegacyDb(db);
  const dev = mkAddr();        // 75 XRP starter primary -> eligible
  const small = mkAddr();      // 3 XRP trailer primary -> ineligible
  const trailerDev = mkAddr(); // 25 x 3 XRP trailers -> eligible
  const stranger = mkAddr();
  seedPrimary(db, { propertyId: 'starter-01', buyer: dev, amountDrops: 75_000_000 });
  seedPrimary(db, { propertyId: 'trailer-01', buyer: small, amountDrops: 3_000_000 });
  for (let i = 1; i <= 25; i++) seedPrimary(db, { propertyId: 'trailer-' + String(i + 1).padStart(2, '0'), buyer: trailerDev, amountDrops: 3_000_000 });
  // Bulk schema (creates estate_bulk_stock, estate_property_gifts, migrates ownership) as #1012 does on first use.
  createEstateBulkCheckout(db, { isEnabled: () => true }).ensureSchema();
  const flag = { on: enabled };
  let clock = 1_800_000_000_000;
  const service = createEstateDevNeighborhoods(db, { isEnabled: () => flag.on, now: () => clock });
  return { db, dev, small, trailerDev, stranger, flag, service, tick: () => { clock += 1000; } };
}

const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const goodBody = () => ({
  projectName: 'Cedar Hollow',
  description: 'A quiet trailer community by the pines.',
  logoUrl: 'https://cdn.example.com/logos/cedar.png',
  officialLinks: [{ label: 'Website', url: 'https://cedar.example.org/' }, { label: 'X', url: 'https://x.example.net/cedar' }],
  displayNote: 'Phase 1 lots'
});

const q = obj => new URLSearchParams(obj || {});

(async () => {
  await test('flag off: all routes 404 disabled and no table is created', async () => {
    const f = fixture({ enabled: false });
    const pub1 = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhoods', query: q() });
    const pub2 = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/' + f.dev, query: q() });
    const me = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/me', account: f.dev });
    const save = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhood', body: goodBody(), account: f.dev });
    for (const r of [pub1, pub2, me, save]) { assert.equal(r.status, 404); assert.equal(r.body.error, 'estates_bulk_checkout_disabled'); }
    assert.equal(f.service.save(f.dev, goodBody()).error, 'estates_bulk_checkout_disabled');
    assert.equal(hasTable(f.db, 'estate_dev_neighborhoods'), false);
  });

  await test('default isEnabled is off', () => {
    const db = new DatabaseSync(':memory:');
    const s = createEstateDevNeighborhoods(db);
    assert.equal(s.isEnabled(), false);
    assert.equal(s.listPublic().error, 'estates_bulk_checkout_disabled');
  });

  await test('unauthenticated write and /me are rejected with 401', async () => {
    const f = fixture();
    const save = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhood', body: goodBody(), account: null });
    const me = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/me', account: null });
    assert.equal(save.status, 401); assert.equal(save.body.error, 'sign_in_required');
    assert.equal(me.status, 401);
    assert.equal(f.service.save('', goodBody()).error, 'sign_in_required');
    assert.equal(hasTable(f.db, 'estate_dev_neighborhoods'), false);
  });

  await test('ineligible wallet (< 75 XRP verified primary) is rejected with 403', async () => {
    const f = fixture();
    const r = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhood', body: goodBody(), account: f.small });
    assert.equal(r.status, 403); assert.equal(r.body.error, 'dev_eligibility_required');
    assert.equal(r.body.totalXrp, 3); assert.equal(r.body.thresholdXrp, 75);
    const none = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhood', body: goodBody(), account: f.stranger });
    assert.equal(none.status, 403);
    const me = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/me', account: f.small });
    assert.equal(me.status, 200); assert.equal(me.body.eligibility.eligible, false);
    assert.equal(hasTable(f.db, 'estate_dev_neighborhoods'), false);
  });

  await test('resale buyer of a 75 XRP lot does not inherit DEV eligibility', async () => {
    const f = fixture();
    const buyer = mkAddr();
    f.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(buyer, 'starter-01');
    f.db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,'resale',?,?,NULL,?)")
      .run('starter-01', f.dev, buyer, 80_000_000, mkHash('resale'), 1_700_000_100_000);
    assert.equal(f.service.save(buyer, goodBody()).error, 'dev_eligibility_required');
    // original primary buyer keeps eligibility even after selling
    assert.equal(f.service.save(f.dev, goodBody()).ok, true);
  });

  await test('eligible DEV (>= 75 XRP) creates and updates; idempotent schema', async () => {
    const f = fixture();
    const r = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhood', body: goodBody(), account: f.dev });
    assert.equal(r.status, 200); assert.equal(r.body.ok, true);
    assert.equal(r.body.profile.projectName, 'Cedar Hollow');
    assert.equal(r.body.profile.logoUrl, 'https://cdn.example.com/logos/cedar.png');
    assert.deepEqual(r.body.profile.officialLinks.map(l => l.label), ['Website', 'X']);
    const created = r.body.profile.createdAt;
    f.tick();
    const upd = f.service.save(f.dev, { ...goodBody(), projectName: 'Cedar Hollow II', officialLinks: [] , logoUrl: '' });
    assert.equal(upd.ok, true);
    assert.equal(upd.profile.projectName, 'Cedar Hollow II');
    assert.equal(upd.profile.logoUrl, null);
    assert.deepEqual(upd.profile.officialLinks, []);
    assert.equal(upd.profile.createdAt, created);
    assert.ok(upd.profile.updatedAt > created);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_dev_neighborhoods').get().n, 1);
    const t = f.service.save(f.trailerDev, { projectName: 'Twenty Five Trailers' });
    assert.equal(t.ok, true, 'exactly 75 XRP via 25 trailers qualifies');
    const me = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/me', account: f.dev });
    assert.equal(me.body.profile.projectName, 'Cedar Hollow II');
    assert.equal(me.body.eligibility.eligible, true);
  });

  await test('plain-text sanitization: markup, scripts, control chars, lengths', () => {
    const f = fixture();
    for (const bad of ['<script>alert(1)</script>', 'Cedar <b>x</b>', 'a & b', 'x\u0000y'.replace('\\u0000', '\u0000'), 'a\u202Eb']) {
      assert.equal(f.service.save(f.dev, { ...goodBody(), projectName: bad }).error, 'project_name_unsafe_characters', bad);
    }
    assert.equal(f.service.save(f.dev, { ...goodBody(), description: '<img src=x onerror=alert(1)>' }).error, 'description_unsafe_characters');
    assert.equal(f.service.save(f.dev, { ...goodBody(), description: 'click javascript:alert(1)' }).error, 'description_unsafe_characters');
    assert.equal(f.service.save(f.dev, { ...goodBody(), projectName: '   ' }).error, 'project_name_required');
    assert.equal(f.service.save(f.dev, { ...goodBody(), projectName: 'x'.repeat(61) }).error, 'project_name_too_long');
    assert.equal(f.service.save(f.dev, { ...goodBody(), description: 'x'.repeat(401) }).error, 'description_too_long');
    assert.equal(f.service.save(f.dev, { ...goodBody(), projectName: 42 }).error, 'invalid_project_name');
    const ok = f.service.save(f.dev, { ...goodBody(), projectName: "  O'Neil's  \u{1F525} Park  ".replace('\\u{1F525}', '\u{1F525}') });
    assert.equal(ok.ok, true);
    assert.equal(ok.profile.projectName, "O'Neil's \u{1F525} Park".replace('\\u{1F525}', '\u{1F525}'));
  });

  await test('logo URL validation rejects unsafe schemes, SVG, non-images, private hosts', () => {
    const bad = {
      'javascript:alert(1)': 'logo_url_must_be_https',
      ' javascript:alert(1)//.png': 'logo_url_must_be_https',
      'data:image/png;base64,AAAA': 'logo_url_must_be_https',
      'data:image/svg+xml,<svg onload=alert(1)>': 'logo_url_unsafe_characters',
      'http://cdn.example.com/a.png': 'logo_url_must_be_https',
      'file:///etc/passwd': 'logo_url_must_be_https',
      'https://cdn.example.com/logo.svg': 'logo_url_svg_not_allowed',
      'https://cdn.example.com/logo.SVG?x=1': 'logo_url_svg_not_allowed',
      'https://cdn.example.com/logo.svgz': 'logo_url_svg_not_allowed',
      'https://cdn.example.com/%6Cogo.svg': 'logo_url_svg_not_allowed',
      'https://cdn.example.com/page.html': 'logo_url_not_an_image',
      'https://cdn.example.com/logo': 'logo_url_not_an_image',
      'https://localhost/a.png': 'logo_url_private_host',
      'https://127.0.0.1/a.png': 'logo_url_private_host',
      'https://10.0.0.5/a.png': 'logo_url_private_host',
      'https://192.168.1.1/a.png': 'logo_url_private_host',
      'https://169.254.169.254/a.png': 'logo_url_private_host',
      'https://[::1]/a.png': 'logo_url_private_host',
      'https://2130706433/a.png': 'logo_url_private_host',
      'https://intranet/a.png': 'logo_url_invalid_host',
      'https://foo.internal/a.png': 'logo_url_private_host',
      'https://user:pw@cdn.example.com/a.png': 'logo_url_credentials_not_allowed',
      'https://cdn.example.com:8443/a.png': 'logo_url_port_not_allowed',
      'https://cdn.example.com/a.png"onload="alert(1)': 'logo_url_unsafe_characters',
      'https://cdn.example.com/<script>.png': 'logo_url_unsafe_characters',
      ['https://cdn.example.com/' + 'a'.repeat(300) + '.png']: 'logo_url_too_long'
    };
    for (const [url, err] of Object.entries(bad)) assert.equal(validateLogoUrl(url).error, err, url);
    for (const url of ['https://cdn.example.com/a.png', 'https://cdn.example.com/a.JPG', 'https://img.example.org/x/y.webp?v=2', 'https://cdn.example.com/a.gif', 'https://cdn.example.com/a.avif']) {
      assert.equal(validateLogoUrl(url).ok, true, url);
    }
    const f = fixture();
    assert.equal(f.service.save(f.dev, { ...goodBody(), logoUrl: 'javascript:alert(1)' }).error, 'logo_url_must_be_https');
  });

  await test('official links validation: scheme, SVG, count, duplicates, labels', () => {
    const f = fixture();
    const save = links => f.service.save(f.dev, { ...goodBody(), officialLinks: links });
    assert.equal(save([{ label: 'x', url: 'javascript:alert(1)' }]).error, 'link_url_must_be_https');
    assert.equal(save([{ label: 'x', url: 'data:text/html,<script>alert(1)</script>' }]).error, 'link_url_unsafe_characters');
    assert.equal(save([{ label: 'x', url: 'data:text/plain,hi' }]).error, 'link_url_must_be_https');
    assert.equal(save([{ label: 'x', url: 'http://example.com' }]).error, 'link_url_must_be_https');
    assert.equal(save([{ label: 'x', url: 'https://example.com/logo.svg' }]).error, 'link_url_svg_not_allowed');
    assert.equal(save([{ label: 'x', url: 'https://127.0.0.1/' }]).error, 'link_url_private_host');
    assert.equal(save([{ label: '<b>x</b>', url: 'https://example.com/' }]).error, 'link_label_unsafe_characters');
    assert.equal(save([{ label: '', url: 'https://example.com/' }]).error, 'link_label_required');
    assert.equal(save([{ label: 'x'.repeat(41), url: 'https://example.com/' }]).error, 'link_label_too_long');
    assert.equal(save(Array.from({ length: 7 }, (_, i) => ({ label: 'l' + i, url: 'https://example.com/' + i }))).error, 'too_many_official_links');
    assert.equal(save([{ label: 'a', url: 'https://example.com/' }, { label: 'b', url: 'https://example.com/' }]).error, 'duplicate_official_link');
    assert.equal(save('https://example.com').error, 'invalid_official_links');
    assert.equal(save(['https://example.com']).error, 'invalid_official_link');
    assert.equal(save([{ label: 'Docs', url: 'https://docs.example.com/guide' }]).ok, true);
  });

  await test('public visitor endpoints: list, by wallet path, ?wallet=, sanitized, read-only', async () => {
    const f = fixture();
    const empty = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhoods', query: q() });
    assert.equal(empty.status, 200); assert.deepEqual(empty.body.neighborhoods, []);
    assert.equal(hasTable(f.db, 'estate_dev_neighborhoods'), false, 'public reads never create tables');
    f.service.save(f.dev, goodBody());
    f.tick();
    f.service.save(f.trailerDev, { projectName: 'Trailer Town' });
    const list = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhoods', query: q() });
    assert.equal(list.status, 200); assert.equal(list.body.count, 2);
    assert.deepEqual(list.body.neighborhoods.map(n => n.projectName), ['Trailer Town', 'Cedar Hollow']);
    const byPath = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/' + f.dev, query: q() });
    assert.equal(byPath.status, 200);
    const n = byPath.body.neighborhood;
    assert.equal(n.wallet, f.dev); assert.equal(n.projectName, 'Cedar Hollow');
    assert.equal(n.logoUrl, 'https://cdn.example.com/logos/cedar.png');
    assert.ok(n.areaSummary && typeof n.areaSummary.ownedLots === 'number');
    assert.equal('purchases' in n.areaSummary, false, 'no purchase/tx details in public summary');
    assert.equal(JSON.stringify(n).includes('purchaseTx'), false);
    const byQuery = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood', query: q({ wallet: f.dev }) });
    assert.equal(byQuery.body.neighborhood.projectName, 'Cedar Hollow');
    const missing = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/' + f.stranger, query: q() });
    assert.equal(missing.status, 404); assert.equal(missing.body.error, 'neighborhood_not_found');
    const bad = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'GET', pathname: '/api/estates/dev/neighborhood/not-a-wallet', query: q() });
    assert.equal(bad.status, 400);
    const post = await handleEstateDevNeighborhoodPublic({ service: f.service, method: 'POST', pathname: '/api/estates/dev/neighborhoods', query: q() });
    assert.equal(post.status, 405);
    assert.equal(isDevNeighborhoodRoute('/api/estates/bulk/catalog'), false);

    // Out-of-band tampering is neutralized on output.
    f.db.prepare('UPDATE estate_dev_neighborhoods SET logo_url=?, official_links_json=?, project_name=? WHERE wallet=?')
      .run('javascript:alert(1)', JSON.stringify([{ label: 'bad', url: 'javascript:alert(1)' }, { label: 'ok', url: 'https://ok.example.com/' }]), '<b>x</b>', f.dev);
    const tampered = f.service.getPublic(f.dev).neighborhood;
    assert.equal(tampered.logoUrl, null);
    assert.deepEqual(tampered.officialLinks, [{ label: 'ok', url: 'https://ok.example.com/' }]);
    assert.equal(tampered.projectName, '');
  });

  await test('area lot / expansion summary accuracy', () => {
    const f = fixture();
    let s = f.service.areaSummary(f.trailerDev);
    assert.equal(s.ownedLots, 25); assert.equal(s.ownedByTier.trailer, 25); assert.equal(s.verifiedPrimaryLots, 25);
    assert.equal(s.verifiedPrimarySpendXrp, 75); assert.equal(s.devEligible, true);
    assert.deepEqual(s.trailerExpansion, { district: 'cedar-trailer-parks', legacyLots: 10, releasedLots: 10, expandedLots: 0, maxLots: 1000 });
    s = f.service.areaSummary(f.dev);
    assert.equal(s.ownedLots, 1); assert.equal(s.ownedByTier.starter, 1); assert.equal(s.ownedTrailerLots, 0);

    // Expansion: bulk stock released beyond the 10 legacy trailer lots.
    f.db.prepare("INSERT INTO estate_bulk_stock(tier, released_total) VALUES('trailer', 40)").run();
    // Transfer two trailer lots from trailerDev to stranger (gift), stranger returns one.
    const now = 1_800_000_000_000;
    f.db.prepare("UPDATE estate_property_ownership SET acct=? WHERE property_id IN ('trailer-02','trailer-03')").run(f.stranger);
    const ins = f.db.prepare("INSERT INTO estate_property_gifts(gift_id,property_id,from_acct,to_acct,source,batch_id,status,created_at) VALUES(?,?,?,?,'transfer','trf_x',?,?)");
    ins.run('gft_1', 'trailer-02', f.trailerDev, f.stranger, 'active', now);
    ins.run('gft_2', 'trailer-03', f.trailerDev, f.stranger, 'returned', now);
    s = f.service.areaSummary(f.trailerDev);
    assert.equal(s.ownedLots, 23);
    assert.equal(s.verifiedPrimaryLots, 25, 'primary attribution survives transfers');
    assert.equal(s.giftsGivenActive, 1);
    assert.equal(s.trailerExpansion.releasedLots, 40); assert.equal(s.trailerExpansion.expandedLots, 30);
    s = f.service.areaSummary(f.stranger);
    assert.equal(s.ownedLots, 2); assert.equal(s.giftsReceivedActive, 1); assert.equal(s.devEligible, false);

    const saved = f.service.save(f.trailerDev, goodBody());
    assert.equal(saved.areaSummary.ownedLots, 23);
  });

  await test('HTTP: routes wired through a minimal server honour flag, auth, eligibility', async () => {
    const f = fixture({ enabled: false });
    const tokens = new Map([['tok-dev', f.dev], ['tok-small', f.small]]);
    const srv = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://x');
      const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.method === 'GET' && isDevNeighborhoodRoute(url.pathname) && url.pathname !== '/api/estates/dev/neighborhood/me') {
        const out = await handleEstateDevNeighborhoodPublic({ service: f.service, method: req.method, pathname: url.pathname, query: url.searchParams });
        return send(out.status, out.body);
      }
      const acct = tokens.get(String(req.headers.authorization || '').replace(/^Bearer /, '')) || null;
      if (!acct) return send(401, { error: 'sign_in_with_xaman' });
      let body = null;
      if (req.method === 'POST') { let b = ''; for await (const c of req) b += c; body = JSON.parse(b || '{}'); }
      const out = await handleEstateDevNeighborhoodAuthed({ service: f.service, method: req.method, pathname: url.pathname, body, account: acct });
      return send(out ? out.status : 404, out ? out.body : { error: 'not_found' });
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + srv.address().port;
    const callHttp = async (method, path, { token, body } = {}) => {
      const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: await r.json() };
    };
    try {
      assert.equal((await callHttp('GET', '/api/estates/dev/neighborhoods')).status, 404);
      f.flag.on = true;
      assert.equal((await callHttp('POST', '/api/estates/dev/neighborhood', { body: goodBody() })).status, 401);
      assert.equal((await callHttp('POST', '/api/estates/dev/neighborhood', { token: 'tok-small', body: goodBody() })).status, 403);
      assert.equal((await callHttp('POST', '/api/estates/dev/neighborhood', { token: 'tok-dev', body: goodBody() })).status, 200);
      const pub = await callHttp('GET', '/api/estates/dev/neighborhoods');
      assert.equal(pub.status, 200); assert.equal(pub.body.count, 1);
      assert.equal((await callHttp('GET', '/api/estates/dev/neighborhood/' + f.dev)).body.neighborhood.projectName, 'Cedar Hollow');
    } finally {
      srv.close();
    }
  });

  console.log('\n' + passed + ' passed' + (process.exitCode ? ', with failures' : ''));
})();

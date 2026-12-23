'use strict';
// Phase 2B — BURN City Estates: DEV neighborhood / community area customization.
//
// A verified DEV (>= 75 XRP of verified settled PRIMARY Estate purchases, via #1009 getVerifiedEstateDevSpend)
// can name and describe their community area: project name, short description, an https:// logo, official links,
// and an optional display note. Visitors can read the sanitized profiles publicly.
//
// Gating: EVERY route (reads included) is OFF unless isEnabled() === true, i.e. ESTATES_BULK_CHECKOUT === '1',
// matching #1012's convention (404 estates_bulk_checkout_disabled). Writes additionally require an authenticated
// wallet session AND verified DEV eligibility.
//
// Persistence: one lazily created table estate_dev_neighborhoods on the Estates DB (Pay.sdb). Created only on the
// first successful write, so reads never write. Area lot / expansion summaries are computed read-only.
// All stored text is plain text (markup, control and bidi characters rejected); all URLs are https:// only.

const { isValidClassicAddress } = require('xrpl');
const { getVerifiedEstateDevSpend, DEV_THRESHOLD_DROPS } = require('./estate-dev-spend');
const { PROPERTY_BY_ID } = require('./estate-economy');

const LIMITS = Object.freeze({
  projectName: 60,
  description: 400,
  displayNote: 160,
  logoUrl: 300,
  linkLabel: 40,
  linkUrl: 300,
  links: 6,
  listPage: 100
});
const TIERS = Object.freeze(['trailer', 'apartment', 'starter', 'family', 'mansion']);
const LEGACY_TRAILER_COUNT = [...PROPERTY_BY_ID.values()].filter(p => p.tier === 'trailer').length;
const MAX_TRAILER_STOCK = 1000;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i;
// Markup / script vectors, C0/C1 control chars, and bidi overrides.
const UNSAFE_TEXT = /[<>&`\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const PRIVATE_HOST_SUFFIX = /\.(localhost|local|internal|lan|home|corp|intranet)$/i;

function fail(error, extra = {}) {
  return { ok: false, error, ...extra };
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function ensureNeighborhoodSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS estate_dev_neighborhoods (
      wallet TEXT PRIMARY KEY,
      project_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      official_links_json TEXT NOT NULL DEFAULT '[]',
      display_note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

function tierOf(propertyId) {
  const legacy = PROPERTY_BY_ID.get(propertyId);
  if (legacy) return legacy.tier;
  const m = /^(trailer|apartment|starter|family|mansion)-(\d{2,4})$/.exec(String(propertyId));
  return m ? m[1] : null;
}

// ---- validation -------------------------------------------------------------------------------------------

function plainText(value, { field, max, required = false }) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') return fail('invalid_' + field);
  const text = value.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  if (required && !text) return fail(field + '_required');
  if ([...text].length > max) return fail(field + '_too_long', { max });
  if (UNSAFE_TEXT.test(text.replace(/\n/g, '')) || /javascript\s*:|data\s*:\s*text\/html/i.test(text)) {
    return fail(field + '_unsafe_characters');
  }
  return { ok: true, value: text };
}

function isPrivateIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

function httpsUrl(value, { field, max }) {
  if (typeof value !== 'string') return fail('invalid_' + field);
  const raw = value.trim();
  if (!raw) return fail(field + '_required');
  if (raw.length > max) return fail(field + '_too_long', { max });
  if (/[\s<>"'`\\{}|^\u0000-\u001f\u007f]/.test(raw)) return fail(field + '_unsafe_characters');
  if (!/^https:\/\//i.test(raw)) return fail(field + '_must_be_https');
  let u;
  try { u = new URL(raw); } catch { return fail('invalid_' + field); }
  if (u.protocol !== 'https:') return fail(field + '_must_be_https');
  if (u.username || u.password) return fail(field + '_credentials_not_allowed');
  const host = u.hostname.toLowerCase();
  if (!host || host === 'localhost' || PRIVATE_HOST_SUFFIX.test(host)) return fail(field + '_private_host');
  if (host.startsWith('[') || host.includes(':')) return fail(field + '_private_host'); // IPv6 literal
  if (/^\d+$/.test(host.replace(/\./g, '')) || /^0x/i.test(host)) return fail(field + '_private_host'); // numeric / hex IP forms
  if (isPrivateIpv4(host)) return fail(field + '_private_host');
  if (!host.includes('.') || !/^[a-z0-9.-]+$/.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return fail(field + '_invalid_host');
  if (u.port && u.port !== '443') return fail(field + '_port_not_allowed');
  return { ok: true, url: u };
}

function validateLogoUrl(value) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return { ok: true, value: null };
  const r = httpsUrl(value, { field: 'logo_url', max: LIMITS.logoUrl });
  if (!r.ok) return r;
  let path;
  try { path = decodeURIComponent(r.url.pathname); } catch { return fail('invalid_logo_url'); }
  if (/\.svgz?$/i.test(path) || /\.svgz?\//i.test(path)) return fail('logo_url_svg_not_allowed');
  if (/\.(html?|xhtml|xml|js|mjs|php|asp|aspx|jsp)$/i.test(path)) return fail('logo_url_not_an_image');
  if (!IMAGE_EXT.test(path)) return fail('logo_url_not_an_image', { allowedExtensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] });
  if (/[<>"'`]/.test(path)) return fail('logo_url_unsafe_characters');
  return { ok: true, value: r.url.href };
}

function validateLinkUrl(value) {
  const r = httpsUrl(value, { field: 'link_url', max: LIMITS.linkUrl });
  if (!r.ok) return r;
  let path;
  try { path = decodeURIComponent(r.url.pathname); } catch { return fail('invalid_link_url'); }
  if (/\.svgz?$/i.test(path)) return fail('link_url_svg_not_allowed');
  return { ok: true, value: r.url.href };
}

function validateLinks(value) {
  if (value === undefined || value === null) return { ok: true, value: [] };
  if (!Array.isArray(value)) return fail('invalid_official_links');
  if (value.length > LIMITS.links) return fail('too_many_official_links', { max: LIMITS.links });
  const out = [];
  const seen = new Set();
  for (let i = 0; i < value.length; i++) {
    const entry = value[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return fail('invalid_official_link', { index: i });
    const label = plainText(entry.label, { field: 'link_label', max: LIMITS.linkLabel, required: true });
    if (!label.ok) return { ...label, index: i };
    const url = validateLinkUrl(entry.url);
    if (!url.ok) return { ...url, index: i };
    if (seen.has(url.value)) return fail('duplicate_official_link', { index: i });
    seen.add(url.value);
    out.push({ label: label.value, url: url.value });
  }
  return { ok: true, value: out };
}

function validateProfileInput(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const name = plainText(b.projectName, { field: 'project_name', max: LIMITS.projectName, required: true });
  if (!name.ok) return name;
  const desc = plainText(b.description, { field: 'description', max: LIMITS.description });
  if (!desc.ok) return desc;
  const note = plainText(b.displayNote, { field: 'display_note', max: LIMITS.displayNote });
  if (!note.ok) return note;
  const logo = validateLogoUrl(b.logoUrl);
  if (!logo.ok) return logo;
  const links = validateLinks(b.officialLinks);
  if (!links.ok) return links;
  return { ok: true, value: { projectName: name.value, description: desc.value, displayNote: note.value, logoUrl: logo.value, officialLinks: links.value } };
}

// ---- service ----------------------------------------------------------------------------------------------

function createEstateDevNeighborhoods(db, { isEnabled = () => false, now: clock = Date.now } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.exec !== 'function') throw new TypeError('sqlite_db_required');
  if (typeof isEnabled !== 'function') throw new TypeError('isEnabled_function_required');

  const gate = () => (isEnabled() ? null : fail('estates_bulk_checkout_disabled'));

  function trailerExpansion() {
    let released = LEGACY_TRAILER_COUNT;
    if (tableExists(db, 'estate_bulk_stock')) {
      const row = db.prepare("SELECT released_total FROM estate_bulk_stock WHERE tier='trailer'").get();
      if (row && Number.isSafeInteger(row.released_total)) released = Math.max(released, row.released_total);
    }
    return {
      district: 'cedar-trailer-parks',
      legacyLots: LEGACY_TRAILER_COUNT,
      releasedLots: released,
      expandedLots: Math.max(0, released - LEGACY_TRAILER_COUNT),
      maxLots: MAX_TRAILER_STOCK
    };
  }

  // Read-only lot / expansion summary for one DEV wallet.
  function areaSummary(wallet) {
    const ownedByTier = Object.fromEntries(TIERS.map(t => [t, 0]));
    const ownedPropertyIds = [];
    if (tableExists(db, 'estate_property_ownership')) {
      for (const r of db.prepare('SELECT property_id FROM estate_property_ownership WHERE acct=? ORDER BY property_id').all(wallet)) {
        const tier = tierOf(r.property_id);
        if (tier) ownedByTier[tier]++;
        ownedPropertyIds.push(r.property_id);
      }
    }
    const spend = getVerifiedEstateDevSpend(db, wallet);
    const primaryIds = spend.purchases.map(p => p.propertyId);
    let received = 0, given = 0;
    const gifts = { receivedActive: 0, givenActive: 0 };
    if (tableExists(db, 'estate_property_gifts')) {
      gifts.receivedActive = db.prepare("SELECT COUNT(*) n FROM estate_property_gifts WHERE to_acct=? AND status='active'").get(wallet).n;
      gifts.givenActive = db.prepare("SELECT COUNT(*) n FROM estate_property_gifts WHERE from_acct=? AND status='active'").get(wallet).n;
    }
    received = gifts.receivedActive; given = gifts.givenActive;
    return {
      ownedLots: ownedPropertyIds.length,
      ownedByTier,
      ownedTrailerLots: ownedByTier.trailer,
      ownedPropertyIds: ownedPropertyIds.slice(0, 150),
      verifiedPrimaryLots: primaryIds.length,
      verifiedPrimarySpendXrp: spend.totalXrp,
      devEligible: spend.eligible,
      giftsReceivedActive: received,
      giftsGivenActive: given,
      trailerExpansion: trailerExpansion()
    };
  }

  function rowToProfile(row) {
    let links = [];
    try { const parsed = JSON.parse(row.official_links_json); if (Array.isArray(parsed)) links = parsed; } catch {}
    // Re-validate on output so only safe values ever leave the server, even if the row was edited out of band.
    const safeLinks = links.filter(l => l && typeof l === 'object' && validateLinkUrl(l.url).ok && plainText(l.label, { field: 'link_label', max: LIMITS.linkLabel, required: true }).ok)
      .slice(0, LIMITS.links).map(l => ({ label: String(l.label).trim(), url: validateLinkUrl(l.url).value }));
    const logo = row.logo_url ? validateLogoUrl(row.logo_url) : { ok: true, value: null };
    const safe = (v, max) => { const r = plainText(v, { field: 'x', max }); return r.ok ? r.value : ''; };
    return {
      wallet: row.wallet,
      projectName: safe(row.project_name, LIMITS.projectName),
      description: safe(row.description, LIMITS.description),
      logoUrl: logo.ok ? logo.value : null,
      officialLinks: safeLinks,
      displayNote: safe(row.display_note, LIMITS.displayNote),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function eligibility(wallet) {
    if (!isValidClassicAddress(wallet || '')) return fail('invalid_wallet');
    const spend = getVerifiedEstateDevSpend(db, wallet);
    return { ok: true, eligible: spend.eligible, totalXrp: spend.totalXrp, thresholdXrp: DEV_THRESHOLD_DROPS / 1_000_000 };
  }

  // Authenticated DEV: own profile (or null) + live area summary.
  function getMine(wallet) {
    const g = gate(); if (g) return g;
    if (!isValidClassicAddress(wallet || '')) return fail('invalid_wallet');
    const elig = eligibility(wallet);
    let profile = null;
    if (tableExists(db, 'estate_dev_neighborhoods')) {
      const row = db.prepare('SELECT * FROM estate_dev_neighborhoods WHERE wallet=?').get(wallet);
      if (row) profile = rowToProfile(row);
    }
    return { ok: true, wallet, eligibility: { eligible: elig.eligible, totalXrp: elig.totalXrp, thresholdXrp: elig.thresholdXrp }, profile, areaSummary: areaSummary(wallet) };
  }

  function save(wallet, body) {
    const g = gate(); if (g) return g;
    if (!wallet) return fail('sign_in_required');
    if (!isValidClassicAddress(wallet)) return fail('invalid_wallet');
    const elig = eligibility(wallet);
    if (!elig.eligible) return fail('dev_eligibility_required', { totalXrp: elig.totalXrp, thresholdXrp: elig.thresholdXrp });
    const v = validateProfileInput(body);
    if (!v.ok) return v;
    const now = clock();
    ensureNeighborhoodSchema(db);
    const p = v.value;
    db.prepare(`
      INSERT INTO estate_dev_neighborhoods(wallet, project_name, description, logo_url, official_links_json, display_note, created_at, updated_at)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(wallet) DO UPDATE SET project_name=excluded.project_name, description=excluded.description, logo_url=excluded.logo_url,
        official_links_json=excluded.official_links_json, display_note=excluded.display_note, updated_at=excluded.updated_at
    `).run(wallet, p.projectName, p.description, p.logoUrl, JSON.stringify(p.officialLinks), p.displayNote, now, now);
    const row = db.prepare('SELECT * FROM estate_dev_neighborhoods WHERE wallet=?').get(wallet);
    return { ok: true, profile: rowToProfile(row), areaSummary: areaSummary(wallet) };
  }

  // Public visitor reads.
  function listPublic({ limit = 50 } = {}) {
    const g = gate(); if (g) return g;
    const n = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, LIMITS.listPage) : 50;
    if (!tableExists(db, 'estate_dev_neighborhoods')) return { ok: true, count: 0, neighborhoods: [] };
    const rows = db.prepare('SELECT * FROM estate_dev_neighborhoods ORDER BY updated_at DESC, wallet LIMIT ?').all(n);
    const neighborhoods = rows.map(r => ({ ...rowToProfile(r), areaSummary: areaSummary(r.wallet) }));
    return { ok: true, count: neighborhoods.length, neighborhoods };
  }

  function getPublic(wallet) {
    const g = gate(); if (g) return g;
    if (!isValidClassicAddress(wallet || '')) return fail('invalid_wallet');
    if (!tableExists(db, 'estate_dev_neighborhoods')) return fail('neighborhood_not_found');
    const row = db.prepare('SELECT * FROM estate_dev_neighborhoods WHERE wallet=?').get(wallet);
    if (!row) return fail('neighborhood_not_found');
    return { ok: true, neighborhood: { ...rowToProfile(row), areaSummary: areaSummary(wallet) } };
  }

  return { isEnabled, getMine, save, listPublic, getPublic, areaSummary };
}

// ---- HTTP adapter -----------------------------------------------------------------------------------------

const PREFIX = '/api/estates/dev/neighborhood';

function isDevNeighborhoodRoute(pathname) {
  return pathname === PREFIX || pathname === PREFIX + 's' || pathname === PREFIX + '/me' || pathname.startsWith(PREFIX + '/');
}

function statusFor(result) {
  if (result?.ok) return 200;
  const e = result?.error || '';
  if (e === 'estates_bulk_checkout_disabled' || e === 'neighborhood_not_found') return 404;
  if (e === 'sign_in_required') return 401;
  if (e === 'dev_eligibility_required') return 403;
  return 400;
}

// Public (visitor) reads: GET .../neighborhoods and GET .../neighborhood/<wallet> or ?wallet=.
async function handleEstateDevNeighborhoodPublic({ service, method, pathname, query }) {
  if (!isDevNeighborhoodRoute(pathname) || pathname === PREFIX + '/me') return null;
  if (!service || !service.isEnabled()) return { status: 404, body: { ok: false, error: 'estates_bulk_checkout_disabled' } };
  if (method !== 'GET') return { status: 405, body: { ok: false, error: 'method_not_allowed' } };
  const q = query || new URLSearchParams();
  let out;
  if (pathname === PREFIX + 's') out = service.listPublic({ limit: Number(q.get('limit')) || 50 });
  else if (pathname === PREFIX) out = service.getPublic(String(q.get('wallet') || ''));
  else out = service.getPublic(decodeURIComponent(pathname.slice(PREFIX.length + 1)));
  return { status: statusFor(out), body: out };
}

// Authenticated: GET .../neighborhood/me and POST .../neighborhood (create/update own profile).
async function handleEstateDevNeighborhoodAuthed({ service, method, pathname, body, account }) {
  if (pathname !== PREFIX && pathname !== PREFIX + '/me') return null;
  if (!service || !service.isEnabled()) return { status: 404, body: { ok: false, error: 'estates_bulk_checkout_disabled' } };
  if (!account) return { status: 401, body: { ok: false, error: 'sign_in_required' } };
  if (pathname === PREFIX + '/me' && method === 'GET') {
    const out = service.getMine(account);
    return { status: statusFor(out), body: out };
  }
  if (pathname === PREFIX && method === 'POST') {
    const out = service.save(account, body);
    return { status: statusFor(out), body: out };
  }
  return { status: 405, body: { ok: false, error: 'method_not_allowed' } };
}

module.exports = {
  createEstateDevNeighborhoods,
  ensureNeighborhoodSchema,
  handleEstateDevNeighborhoodPublic,
  handleEstateDevNeighborhoodAuthed,
  isDevNeighborhoodRoute,
  validateProfileInput,
  validateLogoUrl,
  validateLinkUrl,
  LIMITS
};

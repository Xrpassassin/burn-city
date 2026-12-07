// PYRETHEUM Penthouse (holder-only VIP lounge) — server gate + perk limits.
//   GET  /api/tower/penthouse        Bearer bcToken -> { allowed, nft:{key,collection,name,count} } | { allowed:false, reason }
//   POST /api/tower/penthouse/perk   { perk:'toast' } -> { ok, flair, remaining } | 403 not_holder | 429 daily_limit
// Access = Xaman-signed token (Pay.checkToken) + on-ledger holdings of a Firekeepers / 589 Protocol NFT (server/nft.js holdings,
// 5-min cache). The client is never trusted. PENTHOUSE=0 closes it. Cosmetic only: no payments, no market logic.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { evaluateHoldings, perkCheck, PERKS } from '../client/js/penthouse-core.mjs';

const ACCT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export function createPenthouse({ holdings, ledger, charFor = () => null, file = null, clock = Date.now, env = process.env, log = console } = {}) {
  const enabled = () => env.PENTHOUSE !== '0';
  let store = { perks: {} };
  if (file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j.perks === 'object') store = j; } catch { /* first run */ } }
  const save = () => { if (!file) return; try { writeFileSync(file + '.tmp', JSON.stringify(store)); renameSync(file + '.tmp', file); } catch (e) { log.error?.('[penthouse] save failed', e.message); } };
  const key = acct => createHash('sha256').update('penthouse:' + acct).digest('hex').slice(0, 32);

  async function access(acct) {
    if (!enabled()) return { allowed: false, reason: 'closed' };
    if (typeof acct !== 'string' || !ACCT.test(acct)) return { allowed: false, reason: 'signin' };
    let list;
    try { list = await holdings(acct, ledger, false); } catch (e) { log.error?.('[penthouse] holdings', String(e?.message || e).slice(0, 80)); return { allowed: false, reason: 'ledger_unavailable' }; }
    let sel = null; try { sel = charFor(acct); } catch { sel = null; }
    return evaluateHoldings(list, sel);
  }
  async function perk(acct, name) {
    const a = await access(acct); if (!a.allowed) return { status: a.reason === 'ledger_unavailable' ? 503 : 403, body: { ok: false, error: a.reason } };
    const k = key(acct), now = clock(), chk = perkCheck(store.perks[k], name, now);
    if (!chk.ok) return { status: chk.error === 'daily_limit' ? 429 : 400, body: { ok: false, error: chk.error } };
    store.perks[k] = chk.next;
    // prune entries from earlier days so the file stays small
    for (const [kk, v] of Object.entries(store.perks)) if (v.day !== chk.day) delete store.perks[kk];
    save();
    return { status: 200, body: { ok: true, perk: name, label: PERKS[name].label, flair: chk.flair, remaining: chk.remaining, day: chk.day, nft: a.nft } };
  }
  async function handle(req, res, url, { json, body, who } = {}) {
    if (url.pathname !== '/api/tower/penthouse' && url.pathname !== '/api/tower/penthouse/perk') return false;
    if (!enabled()) { json(res, 503, { allowed: false, error: 'closed' }); return true; }
    const u = (() => { try { return who?.(); } catch { return null; } })();
    if (!u) { json(res, 401, { allowed: false, error: 'sign_in_with_xaman' }); return true; }
    if (url.pathname === '/api/tower/penthouse') {
      if (req.method !== 'GET') { json(res, 405, { error: 'get_only' }); return true; }
      const a = await access(u.acct); json(res, a.reason === 'ledger_unavailable' ? 503 : 200, a); return true;
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'post_only' }); return true; }
    let input; try { input = await body(); } catch { json(res, 413, { error: 'too_large' }); return true; }
    if (!input || Object.keys(input).some(k => k !== 'perk') || typeof input.perk !== 'string') { json(res, 400, { error: 'invalid_perk' }); return true; }
    const out = await perk(u.acct, input.perk); json(res, out.status, out.body); return true;
  }
  return { access, perk, handle, enabled };
}

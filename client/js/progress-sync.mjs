// Wallet cloud saves, browser side (Dec 7, 2026, hark/progress-sync; Derrik asked). Server: server/progress-sync.js.
// Each game keeps saving to localStorage exactly as before (offline / guest play unchanged). When a wallet is signed in:
//   page boot  → pull the wallet's cloud copy; newer one wins (see decide()); "Synced from your other device" toast
//   while open → every 4 s compare the game's keys; a change is pushed ~3 s later (debounced, ≤ 20 s), plus on pagehide
//                (sendBeacon, token in the body since a beacon can't send headers)
// Games: rpg (Undercroft RPG, pulled by client/undercroft/cloud-save.mjs before the RPG reads its save),
//        space + roost (City page: hud-zones.mjs installs installCity(); both mount lazily, long after the pull).
// Kill switch ?sync=0 (server: PROGRESS_SYNC=0). Test hook ?synctest=1 → window.__progressSync.
export const GAMES = Object.freeze({
  rpg: { label: 'RPG', keys: ['bcUndercroftRPG'], prefixes: [] },
  space: { label: 'Space', keys: ['burn-city.space-war.v1', 'burn-city.orbital-frontier.v1', 'bc.datapad.tour.v1', 'bc.gof.daxWing'], prefixes: ['burn-city.space-', 'burn-city.orbital-'] },
  roost: { label: 'Chicken Run', keys: ['bc.roost.preview.training.1', 'bc.roost.preview.name'], prefixes: ['bc.roost.preview.training.1:', 'bc.roost.owned.selected.'] },
});
const META = 'bcSync.meta', BACKUP = 'bcSyncBackup.';

export const syncEnabled = (search = globalThis.location?.search || '') => !/[?&]sync=0\b/.test(search);
const keyOf = (g, k) => GAMES[g].keys.includes(k) || GAMES[g].prefixes.some(p => k.startsWith(p));

// the game's localStorage keys → { key: string } (null when the game has nothing saved here)
export function collect(game, storage) {
  const out = {}; if (!storage) return null;
  try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && keyOf(game, k)) { const v = storage.getItem(k); if (typeof v === 'string') out[k] = v; } } } catch { return null; }
  return Object.keys(out).length ? out : null;
}
// write a cloud copy into localStorage (only the game's own keys; never deletes anything)
export function applyData(game, data, storage) {
  let n = 0; for (const [k, v] of Object.entries(data || {})) if (keyOf(game, k) && typeof v === 'string') { try { storage.setItem(k, v); n++; } catch {} }
  return n;
}
// FNV-1a over the sorted entries: cheap change detection
export function hashData(data) {
  if (!data) return '0';
  let h = 0x811c9dc5; const s = Object.keys(data).sort().map(k => k + '\u0000' + data[k]).join('\u0001');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + s.length;
}
const J = s => { try { return JSON.parse(s); } catch { return null; } };
// how much progress a copy holds (used only the first time a device with its own progress meets a cloud copy)
export function score(game, data) {
  if (!data) return 0;
  if (game === 'rpg') { const h = J(data.bcUndercroftRPG)?.hero; return h ? (h.lvl || 0) * 1e7 + (h.xp || 0) : 0; }
  if (game === 'space') { const w = J(data['burn-city.space-war.v1']), f = J(data['burn-city.orbital-frontier.v1']); return (w?.xp || 0) + (w?.kills || 0) * 10 + (f?.wing?.length || 0) * 100 + Object.keys(data).length; }
  let t = 0; for (const [k, v] of Object.entries(data)) if (k.startsWith('bc.roost.preview.training.1')) { const o = J(v) || {}; for (const n of Object.values(o)) t += Number.isInteger(n) ? n : 0; }
  return t;
}
// local = this browser's copy, meta = { v, h, lt } from the last sync on this browser for this wallet, cloud = { v, at, data }
// → 'none' | 'apply' (cloud → local) | 'push' (local → cloud) | 'same' (identical, just record the version)
export function decide({ local, meta, cloud, game }) {
  const cv = cloud?.v || 0;
  if (!cv || !cloud.data) return local ? 'push' : 'none';
  if (!local) return 'apply';
  if (hashData(local) === hashData(cloud.data)) return 'same';
  if (meta && Number.isInteger(meta.v)) {
    const localChanged = hashData(local) !== meta.h, cloudChanged = cv !== meta.v;
    if (!localChanged && cloudChanged) return 'apply';
    if (localChanged && !cloudChanged) return 'push';
    if (!localChanged && !cloudChanged) return 'none';
    return (meta.lt || 0) > (cloud.at || 0) ? 'push' : 'apply';   // both changed: the newer one wins
  }
  // first meeting on this browser: keep whichever holds more progress (ties → the cloud copy)
  return score(game, local) > score(game, cloud.data) ? 'push' : 'apply';
}

// ---------------------------------------------------------------- runtime
function ctx(win = globalThis) {
  let LS = null; try { LS = win.localStorage; } catch {}
  const token = () => { try { return LS?.getItem('bcToken') || ''; } catch { return ''; } };
  const acct = () => { const o = win.BCSession?.decode?.(token()); return o?.acct || (() => { try { return LS.getItem('bcAcct') || ''; } catch { return ''; } })(); };
  const base = () => (/\.github\.io$/.test(win.location?.hostname || '') ? 'https://burn-city-game.fly.dev' : win.location?.origin || '');
  const metaAll = () => J(LS?.getItem(META)) || {};
  const meta = g => metaAll()[acct()]?.[g] || null;
  const setMeta = (g, m) => { const all = metaAll(), a = acct(); if (!a) return; (all[a] ||= {})[g] = m; for (const k of Object.keys(all)) if (k !== a && Object.keys(all).length > 4) delete all[k]; try { LS.setItem(META, JSON.stringify(all)); } catch {} };
  return { win, LS, token, acct, base, meta, setMeta };
}
function toast(win, text) {
  if (typeof win.__bcToast === 'function') { try { win.__bcToast(text, '#7fe3a0', { key: 'progress-sync', ttl: 4200 }); return; } catch {} }
  const d = win.document; if (!d?.body) return;
  const n = d.createElement('div'); n.textContent = text; n.setAttribute('role', 'status');
  n.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);z-index:2147482000;background:#0f1a14ee;border:1px solid #3c8f5f;color:#c9f5da;border-radius:10px;padding:8px 14px;font:13px system-ui,sans-serif;pointer-events:none;max-width:86vw';
  d.body.appendChild(n); setTimeout(() => n.remove(), 4200);
}
const inflight = {};
const state = { pulls: 0, pushes: 0, applied: [], conflicts: 0, last: null, errors: 0, resolved: {} };   // resolved[acct:game]: the boot pull settled it, pushes may start

async function api(C, method, path, body) {
  const r = await C.win.fetch(C.base() + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + C.token() }, body: body ? JSON.stringify(body) : undefined, keepalive: !!body && JSON.stringify(body).length < 60000 });
  const d = await r.json().catch(() => ({})); return { status: r.status, d };
}
async function push(C, game, data, baseV, tries = 0) {
  inflight[game] = baseV + 1;   // a pagehide beacon sent while this is in flight builds on the version it will create
  let status, d; try { ({ status, d } = await api(C, 'POST', '/api/progress', { game, baseV, data })); } finally { delete inflight[game]; }
  state.pushes++; state.last = { game, status };
  if (status === 200) { C.setMeta(game, { v: d.v, h: hashData(data), lt: Date.now() }); return true; }
  if (status === 409 && tries < 1) { state.conflicts++; return push(C, game, data, d.v || 0, tries + 1); }   // mid-session: this device is the one being played
  state.errors++; return false;
}
// boot pull: returns the list of games whose cloud copy was written into localStorage
export async function pullAll(games, { win = globalThis, quiet = false } = {}) {
  const C = ctx(win); if (!C.LS || !C.token() || !syncEnabled(win.location?.search)) return [];
  let res; try { res = await api(C, 'GET', '/api/progress?games=' + games.join(',')); } catch { state.errors++; return []; }
  state.pulls++; if (res.status !== 200) { state.last = { pull: res.status }; return []; }
  const applied = [], who = C.acct();
  for (const g of games) {
    state.resolved[who + ':' + g] = true;
    const cloud = res.d.games?.[g] || { v: 0 }, local = collect(g, C.LS), meta = C.meta(g);
    const what = decide({ local, meta, cloud, game: g });
    if (what === 'apply') {
      if (local) try { C.LS.setItem(BACKUP + g, JSON.stringify({ at: Date.now(), data: local })); } catch {}   // one local backup of what was replaced
      applyData(g, cloud.data, C.LS); C.setMeta(g, { v: cloud.v, h: hashData(collect(g, C.LS)), lt: 0 }); applied.push(g);
    } else if (what === 'same') C.setMeta(g, { v: cloud.v, h: hashData(local), lt: meta?.lt || 0 });
    else if (what === 'push') { try { await push(C, g, local, cloud.v || 0); } catch { state.errors++; } }
  }
  state.applied.push(...applied);
  if (applied.length && !quiet) setTimeout(() => toast(win, 'Synced from your other device · ' + applied.map(g => GAMES[g].label).join(', ')), 900);
  return applied;
}
// watch the games' keys while the page is open; flush() lets a game write its in-memory save first (RPG persist)
export function attach(games, { win = globalThis, flush = null, every = 4000, debounce = 3000, maxWait = 20000 } = {}) {
  const C = ctx(win); if (!C.LS || !syncEnabled(win.location?.search)) return { stop() {} };
  const seen = {}, due = {}, first = {}; let retryAt = Date.now() + 15000;
  const scan = () => {
    if (!C.token()) return;
    const open = games.filter(g => !state.resolved[C.acct() + ':' + g]);   // boot pull failed or a later sign-in: retry it now and then
    if (open.length && Date.now() > retryAt) { retryAt = Date.now() + 60000; pullAll(open, { win }).catch(() => {}); }
    for (const g of games) {
      if (!state.resolved[C.acct() + ':' + g]) continue;   // never push before the boot pull decided which copy wins
      const local = collect(g, C.LS); if (!local) continue;
      const h = hashData(local), m = C.meta(g);
      if (m && h === m.h) { seen[g] = h; continue; }
      const t = Date.now();
      if (seen[g] !== h) { seen[g] = h; if (m) C.setMeta(g, { ...m, lt: t }); first[g] ||= t; due[g] = Math.min(t + debounce, first[g] + maxWait); }
      if (due[g] && t >= due[g]) { due[g] = 0; first[g] = 0; push(C, g, local, m?.v || 0).catch(() => state.errors++); }
    }
  };
  const iv = win.setInterval(scan, Math.min(every, debounce));
  const hide = () => {
    try { flush?.(); } catch {}
    const tok = C.token(); if (!tok) return;
    for (const g of games) {
      if (!state.resolved[C.acct() + ':' + g]) continue;
      const local = collect(g, C.LS), m = C.meta(g); if (!local || (m && hashData(local) === m.h)) continue;
      const body = JSON.stringify({ token: tok, game: g, baseV: inflight[g] ?? (m?.v || 0), data: local });
      try { if (body.length < 64000 && win.navigator?.sendBeacon?.(C.base() + '/api/progress', new Blob([body], { type: 'text/plain' }))) continue; } catch {}
      try { win.fetch(C.base() + '/api/progress', { method: 'POST', keepalive: body.length < 64000, headers: { 'content-type': 'text/plain' }, body }); } catch {}
    }
  };
  win.addEventListener('pagehide', hide);
  win.addEventListener('visibilitychange', () => { if (win.document?.visibilityState === 'hidden') scan(); });
  return { scan, hide, stop() { win.clearInterval(iv); win.removeEventListener('pagehide', hide); } };
}
// City page: Space + Chicken Run (Roost training). Pull once at boot and after each sign-in.
export function installCity(win = globalThis) {
  if (!syncEnabled(win.location?.search)) return null;
  const games = ['space', 'roost'];
  let lastAcct = '';
  const run = () => { const a = ctx(win).acct(); if (!ctx(win).token()) { lastAcct = ''; return; } if (a === lastAcct) return; lastAcct = a; pullAll(games, { win }).catch(() => {}); };
  run(); win.addEventListener('bc:wallet-changed', () => setTimeout(run, 300));
  const h = attach(games, { win });
  if (/[?&]synctest=1\b/.test(win.location?.search || '')) win.__progressSync = { state, games: GAMES, pull: g => pullAll(g || games, { win }), scan: h.scan, hide: h.hide, collect: g => collect(g, win.localStorage), meta: g => ctx(win).meta(g), decide };
  return h;
}
export const _state = state;

// Wallet sign-in sessions, browser side (Dec 7, 2026, hark/progress-sync; Derrik asked). Classic script + ES-importable
// (sets globalThis.BCSession; CommonJS export for node tests). Loaded by game-menu.mjs on every game page and by social/.
// - One-time mass sign-out: a bcToken without a session id (issued before sessions existed) is removed (bcToken + bcAcct
//   ONLY: saves, wardrobe, NFT look, purchases and Estates are keyed by wallet and untouched) and a one-time notice explains
//   "New secure sign-in: please sign in again".
// - After every fresh sign-in: "Trust this browser?" → trusted = long session (30-day idle / 90-day max, server-side);
//   not trusted = 12 h max (server) and it ends when the browser closes: a session cookie (no Expires, shared by every
//   tab of this browser) marks the live browser session; a restarted browser has no cookie → the token is dropped.
// - Expired tokens (exp passed) are dropped on sight.
(function (root) {
  'use strict';
  const COOKIE = 'bcSessLive', SEEN = 'bcSessSeen', NOTICE = 'bcSignin2Notice';
  const NOTICE_TEXT = 'New secure sign-in: please sign in again with Xaman. Your progress, purchases and Estates are safe.';

  function decode(token) {
    if (typeof token !== 'string' || token.indexOf('.') < 1) return null;
    try {
      const b = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      const txt = typeof atob === 'function' ? decodeURIComponent(escape(atob(b + '==='.slice((b.length + 3) % 4)))) : Buffer.from(token.split('.')[0], 'base64url').toString();
      const o = JSON.parse(txt); return o && typeof o === 'object' ? o : null;
    } catch (e) { return null; }
  }
  const tag = sid => String(sid || '').slice(0, 12);
  // pure decision for one look at storage → 'none' | 'foreign' | 'legacy' | 'expired' | 'closed' | 'new' | 'ok'
  function classify(token, { seen, cookie, now }) {
    if (!token) return 'none';
    const o = decode(token);
    if (!o || typeof o.acct !== 'string') return 'foreign';   // not one of our tokens (test fixtures etc.): leave it alone; the server decides
    if (!(o.exp > now)) return 'expired';
    if (!o.sid) return 'legacy';
    if (tag(o.sid) !== seen) return 'new';
    if (o.tr !== 1 && cookie !== tag(o.sid)) return 'closed';
    return 'ok';
  }
  function apiBase(loc) {
    loc = loc || root.location;
    return /\.github\.io$/.test(loc.hostname) ? 'https://burn-city-game.fly.dev' : loc.origin;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { decode, classify, apiBase, tag, NOTICE_TEXT };
  root.BCSession = root.BCSession || { decode, classify, apiBase, tag };
  if (typeof document === 'undefined' || root.__bcSessionStarted) return;
  root.__bcSessionStarted = true;

  let LS = null; try { LS = root.localStorage; } catch (e) { return; }
  if (!LS) return;
  const getCookie = () => { const m = document.cookie.match(/(?:^|;\s*)bcSessLive=([^;]*)/); return m ? decodeURIComponent(m[1]) : ''; };
  const setCookie = v => { document.cookie = COOKIE + '=' + encodeURIComponent(v) + '; path=/; SameSite=Strict' + (location.protocol === 'https:' ? '; Secure' : ''); };
  const changed = () => { try { root.dispatchEvent(new Event('bc:wallet-changed')); } catch (e) {} };
  function signOut() { try { LS.removeItem('bcToken'); LS.removeItem('bcAcct'); } catch (e) {} changed(); }

  // ---- small UI (own DOM; uses the City alert lane when it is there)
  function css() {
    if (document.getElementById('bcSessCss')) return;
    const s = document.createElement('style'); s.id = 'bcSessCss';
    s.textContent = `.bcs-bk{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(4,6,10,.62);font:15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#f4ece4;padding:16px}
.bcs-card{max-width:400px;width:100%;background:linear-gradient(180deg,#1b1512,#100c0a);border:1px solid rgba(255,140,60,.45);border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.6);padding:18px 18px 14px}
.bcs-card h3{margin:0 0 6px;font-size:18px;color:#ffb070}.bcs-card p{margin:6px 0;color:#d9cdc2;font-size:14px}.bcs-card .bcs-row{display:flex;flex-direction:column;gap:8px;margin-top:12px}
.bcs-card button{min-height:44px;border-radius:10px;border:1px solid rgba(255,140,60,.5);background:#2a1a10;color:#ffe2c8;font:600 15px system-ui,sans-serif;cursor:pointer;padding:8px 12px}
.bcs-card button.bcs-pri{background:linear-gradient(180deg,#ff7a2a,#d4501a);color:#1a0c04;border-color:#ff9a50}.bcs-card small{color:#a99a8e;display:block;margin-top:8px}
.bcs-note{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);transform:translateX(-50%);z-index:2147482000;max-width:min(92vw,460px);background:#1b1410f2;border:1px solid rgba(255,140,60,.5);color:#ffe6d0;border-radius:12px;padding:10px 40px 10px 14px;font:14px/1.35 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)}
.bcs-note button{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;background:none;color:#ffb070;font-size:18px;cursor:pointer}`;
    (document.head || document.documentElement).appendChild(s);
  }
  function note(text, ms) {
    if (typeof root.__bcToast === 'function') { try { root.__bcToast(text, '#ffb070', { key: 'bc-session', ttl: ms || 9000 }); return; } catch (e) {} }
    css(); const n = document.createElement('div'); n.className = 'bcs-note'; n.setAttribute('role', 'status'); n.textContent = text;
    const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '×'; x.onclick = () => n.remove(); n.appendChild(x);
    (document.body || document.documentElement).appendChild(n); setTimeout(() => n.remove(), ms || 12000);
  }
  function showNoticeOnce() {
    if (LS.getItem(NOTICE) !== '1') return;
    const go = () => { if (LS.getItem(NOTICE) !== '1') return; LS.setItem(NOTICE, 'shown'); note(NOTICE_TEXT, 12000); };
    if (document.readyState === 'complete') setTimeout(go, 2500); else root.addEventListener('load', () => setTimeout(go, 2500), { once: true });
  }
  let asking = null;
  function askTrust(token) {
    const o = decode(token); if (!o || !o.sid || asking === tag(o.sid)) return;
    if (/[?&]trustask=0\b/.test(location.search)) return;
    asking = tag(o.sid); css();
    const bk = document.createElement('div'); bk.className = 'bcs-bk'; bk.id = 'bcTrustAsk'; bk.setAttribute('role', 'dialog'); bk.setAttribute('aria-modal', 'true'); bk.setAttribute('aria-labelledby', 'bcTrustT');
    bk.innerHTML = '<div class="bcs-card"><h3 id="bcTrustT">Trust this browser?</h3><p>Trusted: stay signed in here for up to 90 days (signed out after 30 days without playing).</p><p>Not trusted: you are signed out after 12 hours or when you close the browser. Pick this on a shared or public computer.</p><div class="bcs-row"><button type="button" class="bcs-pri" data-t="1">Trust this browser</button><button type="button" data-t="0">Not now</button></div><small>You can see and sign out every device in Settings › Account › Signed-in devices.</small></div>';
    const done = () => { bk.remove(); asking = null; };
    bk.addEventListener('click', async e => {
      const b = e.target.closest('button[data-t]'); if (!b) return;
      if (b.dataset.t !== '1') { done(); return; }
      b.disabled = true; b.textContent = 'Saving…';
      const r = await setTrust(true); done();
      if (r && r.ok) note('This browser is trusted. You stay signed in here.', 5000);
      else note(r && r.error === 'sign_in_again_to_trust' ? 'Sign in again to trust this browser.' : 'Could not save that. This browser stays untrusted for now.', 6000);
    });
    (document.body || document.documentElement).appendChild(bk);
    setTimeout(() => bk.querySelector('.bcs-pri') && bk.querySelector('.bcs-pri').focus(), 30);
  }
  // POST /api/sessions/trust → swaps bcToken for the re-signed one
  async function setTrust(trusted) {
    const token = LS.getItem('bcToken'); if (!token) return { error: 'signed_out' };
    try {
      const r = await fetch(apiBase() + '/api/sessions/trust', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ trusted: !!trusted }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.token) { const o = decode(d.token); LS.setItem(SEEN, tag(o && o.sid)); LS.setItem('bcToken', d.token); if (d.trusted) setCookie(tag(o.sid)); changed(); }
      if (r.status === 401) signOut();
      return r.ok ? d : { error: d.error || 'failed' };
    } catch (e) { return { error: 'offline' }; }
  }
  function look() {
    let token = null; try { token = LS.getItem('bcToken'); } catch (e) { return; }
    const k = classify(token, { seen: LS.getItem(SEEN) || '', cookie: getCookie(), now: Date.now() });
    if (k === 'legacy') { signOut(); LS.setItem(NOTICE, LS.getItem(NOTICE) === 'shown' ? 'shown' : '1'); showNoticeOnce(); return; }
    if (k === 'expired') { signOut(); return; }
    if (k === 'closed') { signOut(); return; }
    if (k === 'new') { const o = decode(token); LS.setItem(SEEN, tag(o.sid)); setCookie(tag(o.sid)); if (o.tr !== 1) askTrust(token); return; }
  }
  root.BCSession.setTrust = setTrust;
  root.BCSession.signOut = signOut;
  root.BCSession.look = look;
  look();
  showNoticeOnce();
  root.addEventListener('storage', e => { if (!e.key || e.key === 'bcToken') look(); });
  root.addEventListener('bc:wallet-changed', () => setTimeout(look, 0));
  setInterval(look, 1500);
})(typeof globalThis !== 'undefined' ? globalThis : this);

// Settings › Account › Signed-in devices (Dec 7, 2026, hark/progress-sync; Derrik asked).
// Lists the wallet's live sign-in sessions (GET /api/sessions): device label, Trusted / Not trusted, last active, "This device".
// Actions: Sign out any device, Sign out all other devices, Sign out this device, Trust / Stop trusting this browser.
// Revocation is server-side (server/auth-sessions.js), so a copied browser token stops working at once.
// Hook: hud-zones.mjs installs it on the City; the #bcDevicesOpen button is adopted by game-menu.mjs (SPEC row).
const CSS = `#bcDevices{position:fixed;inset:0;z-index:2147482500;display:grid;place-items:center;background:rgba(4,6,10,.66);padding:14px;font:14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#f1e7de}
#bcDevices .bd-card{width:min(480px,100%);max-height:min(640px,calc(100vh - 28px));overflow:auto;background:linear-gradient(180deg,#1b1512,#0f0b09);border:1px solid rgba(255,140,60,.45);border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.6);padding:16px}
#bcDevices h3{margin:0 0 4px;color:#ffb070;font-size:18px}#bcDevices .bd-sub{color:#b9aa9d;font-size:13px;margin:0 0 10px}
#bcDevices ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
#bcDevices li{display:flex;align-items:center;gap:10px;border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:8px 10px;background:rgba(255,255,255,.03)}
#bcDevices li .bd-m{flex:1;min-width:0}#bcDevices li b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcDevices .bd-tag{display:inline-block;font-size:11px;border-radius:999px;padding:1px 8px;margin-right:6px;border:1px solid}
#bcDevices .bd-t{color:#8ff0b4;border-color:#3c8f5f}#bcDevices .bd-u{color:#ffd08a;border-color:#8f6a3c}#bcDevices .bd-c{color:#9fd8ff;border-color:#3c6f8f}
#bcDevices small{color:#a99a8e}
#bcDevices button{min-height:44px;min-width:44px;border-radius:10px;border:1px solid rgba(255,140,60,.5);background:#2a1a10;color:#ffe2c8;font:600 14px system-ui,sans-serif;cursor:pointer;padding:6px 12px}
#bcDevices button:disabled{opacity:.5;cursor:default}#bcDevices .bd-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
#bcDevices .bd-x{position:sticky;top:0;float:right;background:none;border:0;color:#ffb070;font-size:22px}
#bcDevices .bd-msg{min-height:1.2em;color:#ffcf9a;margin-top:8px;font-size:13px}`;

const ago = (t, now = Date.now()) => { const s = Math.max(0, (now - t) / 1e3); return s < 90 ? 'active now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };
export const describe = (s, now) => `${s.trusted ? 'Trusted' : 'Not trusted'} · ${ago(s.lastSeen, now)}`;

export function installAccountDevices(win = window) {
  const doc = win.document; if (!doc || doc.getElementById('bcDevicesOpen')) return null;
  const LS = (() => { try { return win.localStorage; } catch { return null; } })();
  const token = () => { try { return LS?.getItem('bcToken') || ''; } catch { return ''; } };
  const base = () => (/\.github\.io$/.test(win.location.hostname) ? 'https://burn-city-game.fly.dev' : win.location.origin);
  const call = async (method, path, body) => {
    const r = await win.fetch(base() + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token() }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, d: await r.json().catch(() => ({})) };
  };
  const btn = doc.createElement('button'); btn.type = 'button'; btn.id = 'bcDevicesOpen'; btn.textContent = 'Signed-in devices';
  (doc.getElementById('secSettings') || doc.body).appendChild(btn);
  if (!doc.getElementById('secSettings')) btn.hidden = true;
  let root = null;
  const close = () => { root?.remove(); root = null; };
  async function render(msg = '') {
    if (!doc.getElementById('bcDevicesCss')) { const st = doc.createElement('style'); st.id = 'bcDevicesCss'; st.textContent = CSS; doc.head.appendChild(st); }
    if (!root) { root = doc.createElement('div'); root.id = 'bcDevices'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'bcDevT'); doc.body.appendChild(root);
      root.addEventListener('click', e => { if (e.target === root) close(); });
      root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }); }
    const card = doc.createElement('div'); card.className = 'bd-card';
    const x = doc.createElement('button'); x.className = 'bd-x'; x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.textContent = '×'; x.onclick = close;
    const h = doc.createElement('h3'); h.id = 'bcDevT'; h.textContent = 'Signed-in devices';
    const sub = doc.createElement('p'); sub.className = 'bd-sub';
    const list = doc.createElement('ul'), row = doc.createElement('div'); row.className = 'bd-row';
    const note = doc.createElement('div'); note.className = 'bd-msg'; note.setAttribute('role', 'status'); note.textContent = msg;
    card.append(x, h, sub, list, row, note); root.replaceChildren(card);
    if (!token()) { sub.textContent = 'Connect your wallet with Xaman to see where it is signed in.'; return; }
    sub.textContent = 'Loading…';
    let res; try { res = await call('GET', '/api/sessions'); } catch { sub.textContent = 'Could not reach the server. Try again in a moment.'; return; }
    if (res.status === 401) { win.BCSession?.signOut?.(); sub.textContent = 'This device was signed out. Connect your wallet again to manage devices.'; return; }
    const ss = res.d.sessions || [], now = Date.now();
    sub.textContent = `Your wallet is signed in on ${ss.length} device${ss.length === 1 ? '' : 's'} (up to 5). Trusted: 30 days without playing or 90 days total. Not trusted: 12 hours or until the browser closes.`;
    for (const s of ss) {
      const li = doc.createElement('li'), m = doc.createElement('div'); m.className = 'bd-m';
      const b = doc.createElement('b'); b.textContent = s.label || 'Device';
      const tags = doc.createElement('div');
      const t1 = doc.createElement('span'); t1.className = 'bd-tag ' + (s.trusted ? 'bd-t' : 'bd-u'); t1.textContent = s.trusted ? 'Trusted' : 'Not trusted'; tags.append(t1);
      if (s.current) { const t2 = doc.createElement('span'); t2.className = 'bd-tag bd-c'; t2.textContent = 'This device'; tags.append(t2); }
      const sm = doc.createElement('small'); sm.textContent = ago(s.lastSeen, now) + ' · signed in ' + new Date(s.created).toLocaleDateString();
      m.append(b, tags, sm);
      const out = doc.createElement('button'); out.type = 'button'; out.textContent = 'Sign out'; out.dataset.sid = s.id; out.setAttribute('aria-label', 'Sign out ' + (s.label || 'device') + (s.current ? ' (this device)' : ''));
      out.onclick = async () => { out.disabled = true; const r = await call('POST', '/api/sessions/revoke', { id: s.current ? 'this' : s.id }).catch(() => null);
        if (s.current && r?.status === 200) { win.BCSession?.signOut?.(); return render('This device is signed out.'); }
        render(r?.status === 200 ? 'Signed out ' + (s.label || 'that device') + '.' : 'Could not sign that device out.'); };
      li.append(m, out); list.append(li);
    }
    const cur = ss.find(s => s.current);
    const others = doc.createElement('button'); others.type = 'button'; others.id = 'bcDevOthers'; others.textContent = 'Sign out all other devices'; others.disabled = ss.length < 2;
    others.onclick = async () => { others.disabled = true; const r = await call('POST', '/api/sessions/revoke', { others: true }).catch(() => null); render(r?.status === 200 ? `Signed out ${r.d.revoked} other device${r.d.revoked === 1 ? '' : 's'}.` : 'Could not sign the others out.'); };
    row.append(others);
    if (cur) {
      const tr = doc.createElement('button'); tr.type = 'button'; tr.id = 'bcDevTrust'; tr.textContent = cur.trusted ? 'Stop trusting this browser' : 'Trust this browser';
      tr.onclick = async () => { tr.disabled = true; const r = await win.BCSession?.setTrust?.(!cur.trusted); if (r?.error === 'session_gone') win.BCSession?.signOut?.(); render(r?.ok ? (r.trusted ? 'This browser is trusted.' : 'This browser is no longer trusted: it signs out when you close it.') : r?.error === 'sign_in_again_to_trust' ? 'To trust this browser, sign out and sign in again, then pick "Trust this browser".' : r?.error === 'session_gone' ? 'This session ended. Sign in again.' : 'Could not change that.'); };
      row.append(tr);
    }
    setTimeout(() => x.focus(), 20);
  }
  btn.addEventListener('click', () => setTimeout(() => render(), 40));
  const api = { open: () => render(), close, el: btn };
  if (/[?&](synctest|debug)=1\b/.test(win.location.search)) win.__bcDevices = api;
  return api;
}

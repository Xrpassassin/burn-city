// City "Connect wallet" chip (sw bc-v295-wallet-chip). Display + sign-in only: nothing gated trusts it.
//  - Logged out: "Connect wallet" opens the existing Xaman sign-in (estates-xaman-signin.mjs, /api/signin ->
//    /api/signin/finish, stores bcToken + bcAcct and fires `bc:wallet-changed`). No new auth or provider.
//  - Connected: first 4 + last 4 of the r-address ("rPyr…8Kq2"); tap opens a tiny menu: Copy address / Disconnect.
//    Disconnect clears only bcToken + bcAcct and fires `bc:wallet-changed` (wardrobe, wallet-city entry listen).
//  - Sits in the top-right column directly under the minimap (hud-zones vars), tagged data-hz-zone=top-right so the
//    notify lane avoids it and interiors that hide [data-hz-zone] hide it. It also follows the minimap: whenever the
//    minimap is hidden (tower, Undercroft, replay, ISS, space, HUD stats open), the chip hides too.
//  - Kill switch: ?walletchip=0. Debug hook: window.__bcWalletChip.
const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

// "rPyrXXXXXXXXXXXXXXXXXXXXX8Kq2" -> "rPyr…8Kq2". Anything that is not a classic r-address -> ''.
export function shortAddr(a) {
  a = String(a || '').trim();
  return ACCOUNT.test(a) ? a.slice(0, 4) + '…' + a.slice(-4) : '';
}

// Connected only with both a token and a well-formed account (same keys every other City module reads).
export function walletState(storage) {
  try {
    const token = storage?.getItem('bcToken') || '', account = storage?.getItem('bcAcct') || '';
    return token && ACCOUNT.test(account) ? { connected: true, account } : { connected: false, account: '' };
  } catch { return { connected: false, account: '' }; }
}

export function walletChipEnabled(search = '') {
  return new URLSearchParams(search).get('walletchip') !== '0';
}

const CSS = `
#bcWalletChip{position:fixed;z-index:var(--z-hud,40);top:calc(var(--hz-map-top,120px) + var(--hz-map,96px) + var(--hz-gap,8px));right:var(--right,12px);
  box-sizing:border-box;width:var(--hz-map,96px);height:32px;margin:0;padding:0 6px 0 9px;display:flex;align-items:center;justify-content:center;gap:5px;
  font:700 11.5px/1 var(--bc-font-display,var(--f-ui,system-ui));letter-spacing:.02em;white-space:nowrap;color:var(--bc-text,#fff);cursor:pointer;
  border:0;border-radius:6px 12px 6px 12px;background:linear-gradient(90deg,var(--bc-ember,#ff8b39) 0 3px,rgba(14,16,19,.9) 3px);
  box-shadow:0 0 0 var(--bc-outline-w,1px) var(--bc-outline,rgba(255,255,255,.14)),var(--bc-highlight,0 0 0 transparent);touch-action:manipulation}
#bcWalletChip>span{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}
#bcWalletChip i{flex:none;width:7px;height:7px;border-radius:50%;background:#6b7280}
#bcWalletChip.on i{background:#3ee07a;box-shadow:0 0 6px #3ee07a}
#bcWalletChip.on{font-variant-numeric:tabular-nums;letter-spacing:.04em}
#bcWalletChip:focus-visible{outline:2px solid var(--bc-ember,#ff8b39);outline-offset:2px}
#bcWalletChip[hidden],#bcWalletMenu[hidden]{display:none!important}
html.hz-pre #bcWalletChip{opacity:0}
#bcWalletMenu{position:fixed;z-index:calc(var(--z-hud,40) + 2);right:var(--right,12px);min-width:150px;padding:4px;display:grid;gap:2px;
  background:rgba(14,16,19,.96);border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 24px rgba(0,0,0,.5)}
#bcWalletMenu button{all:unset;box-sizing:border-box;min-height:40px;padding:0 12px;border-radius:6px;font:600 13px var(--bc-font-ui,var(--f-ui,system-ui));color:var(--bc-text,#fff);cursor:pointer}
#bcWalletMenu button:hover,#bcWalletMenu button:focus-visible{background:rgba(255,139,57,.18)}
#bcWalletMenu .wm-acct{padding:8px 12px 4px;font:600 10.5px var(--bc-font-ui,system-ui);color:var(--bc-text-muted,#9aa3ad);word-break:break-all;max-width:220px}
`;

export function installWalletChip(win = globalThis.window) {
  const doc = win?.document;
  if (!doc || win.__bcWalletChip || !walletChipEnabled(win.location?.search)) return win?.__bcWalletChip;
  const storage = (() => { try { return win.localStorage; } catch { return null; } })();
  const style = doc.createElement('style'); style.id = 'bcWalletChipCss'; style.textContent = CSS; doc.head.append(style);

  const chip = doc.createElement('button');
  chip.type = 'button'; chip.id = 'bcWalletChip'; chip.dataset.hzZone = 'top-right';
  chip.append(doc.createElement('i'), doc.createElement('span'));
  const menu = doc.createElement('div');
  menu.id = 'bcWalletMenu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
  const acctLine = doc.createElement('div'); acctLine.className = 'wm-acct';
  const copyBtn = doc.createElement('button'); copyBtn.type = 'button'; copyBtn.setAttribute('role', 'menuitem'); copyBtn.textContent = 'Copy address';
  const outBtn = doc.createElement('button'); outBtn.type = 'button'; outBtn.setAttribute('role', 'menuitem'); outBtn.textContent = 'Disconnect';
  menu.append(acctLine, copyBtn, outBtn);
  doc.body.append(chip, menu);

  const toast = t => { try { win.__bcToast?.(t, '#3cf3ff', { key: 'wallet-chip', kind: 'hint' }); } catch {} };
  let state = walletState(storage), signing = false;
  const render = () => {
    state = walletState(storage);
    chip.classList.toggle('on', state.connected);
    chip.lastChild.textContent = state.connected ? shortAddr(state.account) : (signing ? 'Connecting…' : 'Connect wallet');
    chip.title = state.connected ? state.account : 'Connect your XRPL wallet with Xaman';
    chip.setAttribute('aria-label', state.connected ? 'Wallet ' + state.account + ', open wallet menu' : 'Connect wallet');
    chip.setAttribute('aria-haspopup', state.connected ? 'menu' : 'dialog');
    acctLine.textContent = state.account;
    if (!state.connected) closeMenu();
  };
  const openMenu = () => {
    const r = chip.getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 6) + 'px';
    menu.hidden = false; chip.setAttribute('aria-expanded', 'true'); copyBtn.focus({ preventScroll: true });
  };
  function closeMenu() { if (menu.hidden) return; menu.hidden = true; chip.setAttribute('aria-expanded', 'false'); }

  chip.addEventListener('click', async e => {
    e.stopPropagation();
    if (state.connected) { menu.hidden ? openMenu() : closeMenu(); return; }
    if (signing) return;
    signing = true; render();
    try {
      const { openEstateXamanSignIn } = await import('./estates-xaman-signin.mjs');
      await openEstateXamanSignIn({ purpose: 'connect your wallet to BURN City', opener: chip });
    } catch (err) { if (err?.code !== 'sign_in_cancelled' && err?.message) toast(err.message); }
    finally { signing = false; render(); }
  });
  copyBtn.addEventListener('click', async e => {
    e.stopPropagation();
    const a = state.account; let ok = false;
    try { await win.navigator.clipboard.writeText(a); ok = true; } catch {
      try { const t = doc.createElement('textarea'); t.value = a; t.style.cssText = 'position:fixed;opacity:0'; doc.body.append(t); t.select(); ok = doc.execCommand('copy'); t.remove(); } catch {}
    }
    closeMenu(); toast(ok ? 'Wallet address copied' : a);
  });
  outBtn.addEventListener('click', e => {
    e.stopPropagation();
    // end this device's session on the server too, so a copy of this browser's token stops working (auth-sessions.js)
    try { const t = storage?.getItem('bcToken'); if (t) win.fetch?.('/api/sessions/revoke', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: '{"id":"this"}' }).catch(() => {}); } catch {}
    try { storage?.removeItem('bcToken'); storage?.removeItem('bcAcct'); } catch {}
    closeMenu(); render(); chip.focus({ preventScroll: true });
    win.dispatchEvent(new Event('bc:wallet-changed'));
    toast('Wallet disconnected');
  });
  doc.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== chip && !chip.contains(e.target)) closeMenu(); }, true);
  doc.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); chip.focus({ preventScroll: true }); } });
  win.addEventListener('bc:wallet-changed', render);
  win.addEventListener('storage', e => { if (e.key == null || e.key === 'bcToken' || e.key === 'bcAcct') render(); });

  // Follow the minimap: the chip lives under it and hides wherever it hides (interiors, replay, HUD stats open).
  const mapShown = () => {
    const m = doc.getElementById('minimap'); if (!m || !m.isConnected) return false;
    if (typeof m.checkVisibility === 'function' && !m.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const cs = win.getComputedStyle(m); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05) return false;
    const r = m.getBoundingClientRect(); return r.width > 2 && r.height > 2;
  };
  const root = doc.documentElement;
  const tick = () => {
    const hide = !mapShown();
    if (chip.hidden !== hide) { chip.hidden = hide; if (hide) closeMenu(); }
    // hud-zones pushes the Explore gear column / chat down by this much under the minimap
    const v = hide ? '0px' : Math.round(chip.getBoundingClientRect().height + 8) + 'px';
    if (root.style.getPropertyValue('--hz-wc') !== v) root.style.setProperty('--hz-wc', v);
    if (state.connected !== walletState(storage).connected || (state.connected && state.account !== walletState(storage).account)) render();
  };
  render(); tick(); win.setInterval(tick, 400); win.addEventListener('resize', tick);

  const api = { el: chip, menu, state: () => ({ ...walletState(storage), short: shortAddr(walletState(storage).account) }), render, openMenu, closeMenu };
  win.__bcWalletChip = api;
  return api;
}

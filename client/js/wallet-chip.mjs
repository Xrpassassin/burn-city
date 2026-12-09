// City "Connect wallet" chip (sw bc-v295-wallet-chip). Display + sign-in only: nothing gated trusts it.
//  - Logged out: "Connect wallet" opens the existing Xaman sign-in (estates-xaman-signin.mjs, /api/signin ->
//    /api/signin/finish, stores bcToken + bcAcct and fires `bc:wallet-changed`). No new auth or provider.
//  - Connected: first 4 + last 4 of the r-address ("rPyr…8Kq2"); tap opens a tiny menu: Copy address / Disconnect.
//    Disconnect clears only bcToken + bcAcct and fires `bc:wallet-changed` (wardrobe, wallet-city entry listen).
//  - Sits in the top-right column directly under the minimap (hud-zones vars), tagged data-hz-zone=top-right so the
//    notify lane avoids it and interiors that hide [data-hz-zone] hide it. It also follows the minimap: whenever the
//    minimap is hidden (tower, Undercroft, replay, ISS, space, HUD stats open), the chip hides too.
//  - Kill switch: ?walletchip=0. Debug hook: window.__bcWalletChip.
//  - Chain cities (sw bc-v321-chain-wallets): in Sol City the chip connects Phantom, in Sui City a Wallet Standard
//    Sui wallet (chain-wallets.mjs). Address display only, kept apart from the XRPL session (bcToken / bcAcct are
//    never touched there). BURN City stays Xaman only. ?phantom=0 / ?suiwallet=0 put that city back on Xaman.
import * as CW from './chain-wallets.mjs';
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
#bcWalletMenu{position:fixed;z-index:var(--z-pop,45);right:var(--right,12px);min-width:150px;padding:4px;display:grid;gap:2px;
  background:rgba(14,16,19,.96);border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 8px 24px rgba(0,0,0,.5)}
#bcWalletMenu button{all:unset;box-sizing:border-box;min-height:40px;padding:0 12px;border-radius:6px;font:600 13px var(--bc-font-ui,var(--f-ui,system-ui));color:var(--bc-text,#fff);cursor:pointer}
#bcWalletMenu button:hover,#bcWalletMenu button:focus-visible{background:rgba(255,139,57,.18)}
#bcWalletMenu a{box-sizing:border-box;display:flex;align-items:center;min-height:40px;padding:0 12px;border-radius:6px;font:600 13px var(--bc-font-ui,var(--f-ui,system-ui));color:var(--bc-text,#fff);text-decoration:none}
#bcWalletMenu a:hover,#bcWalletMenu a:focus-visible{background:rgba(255,139,57,.18)}
#bcWalletMenu .wm-hint{padding:4px 12px 8px;font:500 11px/1.35 var(--bc-font-ui,system-ui);color:var(--bc-text-muted,#9aa3ad);max-width:220px}
#bcWalletMenu .wm-pick,#bcWalletMenu .wm-on{display:grid;gap:2px}
#bcWalletMenu .wm-pick[hidden],#bcWalletMenu .wm-on[hidden]{display:none}
#bcWalletMenu .wm-net{display:block;color:var(--bc-ember,#ff8b39);letter-spacing:.06em;text-transform:uppercase;font-size:9.5px;margin-bottom:2px}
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
  const onBox = doc.createElement('div'); onBox.className = 'wm-on';
  onBox.append(acctLine, copyBtn, outBtn);
  const pick = doc.createElement('div'); pick.className = 'wm-pick'; pick.hidden = true;
  menu.append(onBox, pick);
  doc.body.append(chip, menu);
  // ?chainwallettest=1|mobile|none: mocked chain wallets for smokes (never loaded otherwise)
  const mockMode = new URLSearchParams(win.location?.search || '').get('chainwallettest');
  const mocked = mockMode ? import('./chain-wallet-mock.mjs').then(m => m.installChainWalletMock(win, mockMode)).catch(() => null) : null;
  // Chain mode: the loaded chain city's chain (app.js mountChainCity sets __chainCity), unless its kill switch is on.
  const chainMode = () => CW.chainWalletMode(win.__chainCity?.chain, win.location?.search);
  let mode = chainMode();
  if (mode === 'sui') CW.walletRegistry(win);

  const toast = t => { try { win.__bcToast?.(t, '#3cf3ff', { key: 'wallet-chip', kind: 'hint' }); } catch {} };
  let state = walletState(storage), signing = false;
  const chainState = () => {
    const rec = mode ? CW.readChainWallet(storage, mode) : null;
    return rec ? { connected: true, account: rec.address, wallet: rec.wallet, chain: mode } : { connected: false, account: '', wallet: '', chain: mode };
  };
  const render = () => {
    mode = chainMode();
    if (mode) return renderChain();
    chip.dataset.chain = 'xrpl';
    onBox.hidden = false; pick.hidden = true;
    state = walletState(storage);
    chip.classList.toggle('on', state.connected);
    chip.lastChild.textContent = state.connected ? shortAddr(state.account) : (signing ? 'Connecting…' : 'Connect wallet');
    chip.title = state.connected ? state.account : 'Connect your XRPL wallet with Xaman';
    chip.setAttribute('aria-label', state.connected ? 'Wallet ' + state.account + ', open wallet menu' : 'Connect wallet');
    chip.setAttribute('aria-haspopup', state.connected ? 'menu' : 'dialog');
    acctLine.textContent = state.account;
    if (!state.connected) closeMenu();
  };
  function renderChain() {
    const c = CW.CHAINS[mode];
    chip.dataset.chain = mode;
    state = chainState();
    chip.classList.toggle('on', state.connected);
    chip.lastChild.textContent = state.connected ? CW.shortChainAddr(mode, state.account) : (signing ? 'Connecting…' : c.label);
    // phones: the chip is only as wide as the minimap; fall back to the short label rather than "Connect Phant…"
    const sp = chip.lastChild;
    if (!state.connected && !signing && !chip.hidden && sp.scrollWidth > sp.clientWidth + 1) sp.textContent = c.short;
    chip.title = state.connected ? state.account : (mode === 'solana' ? 'Connect your Phantom wallet (address only)' : 'Connect your Sui wallet (address only)');
    chip.setAttribute('aria-label', state.connected ? c.net + ' wallet ' + state.account + ', open wallet menu' : c.label);
    chip.setAttribute('aria-haspopup', 'menu');
    acctLine.textContent = '';
    const net = doc.createElement('span'); net.className = 'wm-net'; net.textContent = (state.wallet || c.wallet) + ' · ' + c.net;
    acctLine.append(net, doc.createTextNode(state.account));
    if (state.connected) { onBox.hidden = false; pick.hidden = true; }
    else if (!menu.hidden && onBox.hidden === false) closeMenu();
  }
  // Connect options for the disconnected chain chip. Address only: nothing below asks for a signature or a payment.
  const optBtn = (text, fn) => { const b = doc.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = text; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
  const optLink = (text, href) => { const a = doc.createElement('a'); a.setAttribute('role', 'menuitem'); a.href = href; a.rel = 'noopener'; a.textContent = text; if (!/^https:\/\/phantom\.app\/ul\//.test(href)) a.target = '_blank'; return a; };
  const hint = t => { const d = doc.createElement('div'); d.className = 'wm-hint'; d.textContent = t; return d; };
  const buildPick = () => {
    pick.textContent = '';
    const mobile = CW.isMobile(win), here = win.location?.href || '';
    if (mode === 'solana') {
      const p = CW.phantomProvider(win);
      if (p) pick.append(optBtn('Connect Phantom', () => connectChain(() => CW.connectPhantom(p))), hint('Shows your Solana address in Sol City. No transactions or payments.'));
      else if (mobile) pick.append(optLink('Open in Phantom', CW.phantomBrowseLink(here)), hint('Opens Sol City in the Phantom app, then tap Connect Phantom there.'));
      else pick.append(optLink('Get Phantom', CW.PHANTOM_GET), hint('Install the Phantom extension, then reload Sol City.'));
    } else {
      const list = CW.suiWallets(win);
      for (const w of list) pick.append(optBtn('Connect ' + w.name, () => connectChain(() => CW.connectSui(w))));
      if (list.length) pick.append(hint('Shows your Sui address in Sui City. No transactions or payments.'));
      else if (mobile) pick.append(optLink('Open in Phantom', CW.phantomBrowseLink(here)), hint('Phantom supports Sui. Or open this page in the Slush or Suiet app browser.'));
      else pick.append(optLink('Get Slush', CW.SUI_GET), hint('Install Slush, Phantom or Suiet, then reload Sui City.'));
    }
  };
  let unwatch = null;
  const watch = () => {
    unwatch?.(); unwatch = null;
    const st = chainState(); if (!st.connected) return;
    const drop = () => { CW.clearChainWallet(storage, st.chain); fireChain(st.chain); };
    if (st.chain === 'solana') {
      const p = CW.phantomProvider(win); if (!p?.on) return;
      const onAcct = pk => { const a = pk ? (typeof pk.toBase58 === 'function' ? pk.toBase58() : String(pk)) : ''; if (!a) return drop(); if (CW.writeChainWallet(storage, 'solana', { address: a, wallet: 'Phantom' })) fireChain('solana'); };
      p.on('accountChanged', onAcct); p.on('disconnect', drop);
      unwatch = () => { try { p.off?.('accountChanged', onAcct); p.off?.('disconnect', drop); } catch {} };
    } else {
      const w = CW.suiWallets(win).find(x => x.name === st.wallet), ev = w?.features?.['standard:events'];
      if (!ev?.on) return;
      const off = ev.on('change', ({ accounts } = {}) => { if (!accounts) return; const a = CW.suiAccount(accounts); if (!a) return drop(); if (a !== chainState().account && CW.writeChainWallet(storage, 'sui', { address: a, wallet: w.name })) fireChain('sui'); });
      unwatch = typeof off === 'function' ? off : null;
    }
  };
  function fireChain(chain) { render(); win.dispatchEvent(new win.CustomEvent(CW.EVENT, { detail: { chain } })); }
  async function connectChain(fn) {
    if (signing) return;
    const chain = mode; signing = true; closeMenu(); render();
    try {
      const rec = await fn();
      if (CW.writeChainWallet(storage, chain, rec)) { toast(rec.wallet + ' connected'); fireChain(chain); watch(); }
    } catch (err) { if (err?.code !== 4001 && err?.message) toast(err.message); }
    finally { signing = false; render(); }
  }
  const openMenu = () => {
    if (mode && !state.connected) { onBox.hidden = true; pick.hidden = false; buildPick(); }
    else { onBox.hidden = false; pick.hidden = true; }
    const r = chip.getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 6) + 'px';
    menu.hidden = false; chip.setAttribute('aria-expanded', 'true'); (onBox.hidden ? pick.querySelector('button,a') : copyBtn)?.focus({ preventScroll: true });
  };
  function closeMenu() { if (menu.hidden) return; menu.hidden = true; chip.setAttribute('aria-expanded', 'false'); }

  chip.addEventListener('click', async e => {
    e.stopPropagation();
    if (state.connected) { menu.hidden ? openMenu() : closeMenu(); return; }
    if (signing) return;
    if (mode) { await mocked; menu.hidden ? openMenu() : closeMenu(); return; }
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
    if (mode) { // chain wallet: forget only this chain's address; the XRPL session stays as it is
      const chain = mode, w = state.wallet;
      unwatch?.(); unwatch = null;
      CW.clearChainWallet(storage, chain); CW.disconnectWallet(chain, win, w);
      closeMenu(); fireChain(chain); chip.focus({ preventScroll: true });
      toast(CW.CHAINS[chain].net + ' wallet disconnected');
      return;
    }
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
  win.addEventListener('storage', e => { if (e.key == null || e.key === 'bcToken' || e.key === 'bcAcct' || String(e.key).startsWith('bcChainWallet:')) render(); });
  win.addEventListener(CW.EVENT, () => render());

  // Follow the minimap: the chip lives under it and hides wherever it hides (interiors, replay, HUD stats open).
  const mapShown = () => {
    const m = doc.getElementById('minimap'); if (!m || !m.isConnected) return false;
    if (typeof m.checkVisibility === 'function' && !m.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const cs = win.getComputedStyle(m); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05) return false;
    const r = m.getBoundingClientRect(); return r.width > 2 && r.height > 2;
  };
  const root = doc.documentElement;
  let watchedMode = null;
  const tick = () => {
    const hide = !mapShown();
    if (chip.hidden !== hide) { chip.hidden = hide; if (hide) closeMenu(); else if (mode) render(); }
    // hud-zones pushes the Explore gear column / chat down by this much under the minimap
    const v = hide ? '0px' : Math.round(chip.getBoundingClientRect().height + 8) + 'px';
    if (root.style.getPropertyValue('--hz-wc') !== v) root.style.setProperty('--hz-wc', v);
    if (chainMode() !== watchedMode) { // the chain city mounted (or a kill switch changed): switch the chip over
      watchedMode = chainMode(); closeMenu(); render();
      if (mode) { if (mode === 'sui') CW.walletRegistry(win); (mocked || Promise.resolve()).then(watch); }
      return;
    }
    const now = mode ? chainState() : walletState(storage);
    if (state.connected !== now.connected || (state.connected && state.account !== now.account)) render();
  };
  render(); tick(); win.setInterval(tick, 400); win.addEventListener('resize', () => { tick(); if (mode) render(); });

  const api = { el: chip, menu, state: () => ({ ...walletState(storage), short: shortAddr(walletState(storage).account) }),
    chain: () => { const s = chainState(); return { mode, ...s, short: mode ? CW.shortChainAddr(mode, s.account) : '' }; }, render, openMenu, closeMenu };
  win.__bcWalletChip = api;
  return api;
}

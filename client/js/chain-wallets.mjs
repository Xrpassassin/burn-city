// Chain-city wallets for the City wallet chip (sw bc-v321-chain-wallets). DISPLAY / IDENTITY ONLY.
//  - Sol City (?city=solana): Phantom through its injected provider (window.phantom.solana / window.solana, isPhantom).
//    Phones with no injected provider get Phantom's universal link, which reopens this page in Phantom's browser.
//  - Sui City (?city=sui): any Wallet Standard wallet that lists a sui:* chain (Slush / Sui Wallet, Phantom's Sui, Suiet…).
//    The registry below is a small independent implementation of the Wallet Standard app protocol
//    (`wallet-standard:app-ready` / `wallet-standard:register-wallet`), the same handshake @wallet-standard/app's
//    getWallets() does, so no package is bundled.
//  - Nothing here signs, sends or pays. We only ask the wallet for its public address and keep it in
//    localStorage `bcChainWallet:<chain>` ({address, wallet}). It is never sent to the server and nothing trusts it.
//    The XRPL session keys are never read or written here.
//  - Kill switches: ?phantom=0 (Sol City chip goes back to Xaman), ?suiwallet=0 (same for Sui City).
export const CHAINS = Object.freeze({
  solana: Object.freeze({ chain: 'solana', flag: 'phantom', label: 'Connect Phantom', short: 'Phantom', wallet: 'Phantom', net: 'Solana' }),
  sui: Object.freeze({ chain: 'sui', flag: 'suiwallet', label: 'Connect Sui', short: 'Sui wallet', wallet: 'Sui wallet', net: 'Sui' }),
});
export const EVENT = 'bc:chain-wallet-changed';
export const PHANTOM_GET = 'https://phantom.com/download';
export const SUI_GET = 'https://slush.app/';

const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SUI = /^0x[0-9a-fA-F]{64}$/;
export const isSolAddr = a => SOL.test(String(a || ''));
export const isSuiAddr = a => SUI.test(String(a || ''));
export const validAddr = (chain, a) => chain === 'solana' ? isSolAddr(a) : chain === 'sui' ? isSuiAddr(a) : false;

// "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" -> "7xKX…gAsU"; "0x1a2b…(64 hex)…9f3e" -> "0x1a2b…9f3e". Bad -> ''.
export function shortChainAddr(chain, a) {
  a = String(a || '').trim();
  if (!validAddr(chain, a)) return '';
  return chain === 'sui' ? a.slice(0, 6) + '…' + a.slice(-4) : a.slice(0, 4) + '…' + a.slice(-4);
}

// Which chain wallet the chip should offer here: the loaded chain city's chain, unless its kill switch is set.
export function chainWalletMode(chain, search = '') {
  const c = CHAINS[chain];
  if (!c) return null;
  return new URLSearchParams(search).get(c.flag) === '0' ? null : chain;
}

export const storageKey = chain => 'bcChainWallet:' + chain;
export function readChainWallet(storage, chain) {
  try {
    const v = JSON.parse(storage?.getItem(storageKey(chain)) || 'null');
    return v && validAddr(chain, v.address) ? { address: v.address, wallet: String(v.wallet || CHAINS[chain]?.wallet || '').slice(0, 40) } : null;
  } catch { return null; }
}
export function writeChainWallet(storage, chain, rec) {
  if (!rec || !validAddr(chain, rec.address)) return false;
  try { storage?.setItem(storageKey(chain), JSON.stringify({ address: rec.address, wallet: String(rec.wallet || '').slice(0, 40) })); return true; } catch { return false; }
}
export function clearChainWallet(storage, chain) { try { storage?.removeItem(storageKey(chain)); } catch {} }

export function isMobile(win = globalThis.window) {
  if (win?.__bcChainWalletMobile != null) return !!win.__bcChainWalletMobile; // test hook only (chain-wallet-mock)
  const n = win?.navigator || {}, ua = String(n.userAgent || '');
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints || 0) > 1);
}

// ---- Phantom (Solana) ----
export function phantomProvider(win = globalThis.window) {
  const p = win?.phantom?.solana;
  if (p?.isPhantom) return p;
  return win?.solana?.isPhantom ? win.solana : null;
}
// Phantom universal link: opens `href` inside Phantom's in-app browser (where window.phantom.solana exists).
export function phantomBrowseLink(href) {
  const u = new URL(href);
  return 'https://phantom.app/ul/browse/' + encodeURIComponent(u.href) + '?ref=' + encodeURIComponent(u.origin);
}
const pkString = pk => { try { return typeof pk?.toBase58 === 'function' ? pk.toBase58() : String(pk ?? ''); } catch { return ''; } };
export async function connectPhantom(provider, opts) {
  if (!provider) throw new Error('Phantom not found');
  const r = await provider.connect(opts);
  const address = pkString(r?.publicKey || provider.publicKey);
  if (!isSolAddr(address)) throw new Error('Phantom returned no Solana address');
  return { address, wallet: 'Phantom' };
}

// ---- Wallet Standard (Sui) ----
export function walletRegistry(win = globalThis.window) {
  if (!win) return null;
  if (win.__bcWalletStandard) return win.__bcWalletStandard;
  const wallets = new Set(), listeners = new Set();
  const register = (...list) => {
    const added = list.filter(w => w && typeof w === 'object' && !wallets.has(w));
    for (const w of added) wallets.add(w);
    if (added.length) for (const f of listeners) { try { f(added); } catch {} }
    return () => { for (const w of added) wallets.delete(w); for (const f of listeners) { try { f([]); } catch {} } };
  };
  const api = Object.freeze({ register });
  // wallets that load after us announce themselves; wallets already loaded answer app-ready
  win.addEventListener('wallet-standard:register-wallet', e => { try { e.detail?.(api); } catch {} });
  try { win.dispatchEvent(new win.CustomEvent('wallet-standard:app-ready', { detail: api })); } catch {}
  const reg = { get: () => [...wallets], on: f => { listeners.add(f); return () => listeners.delete(f); }, register };
  win.__bcWalletStandard = reg;
  return reg;
}
export const isSuiWallet = w => !!(w && Array.isArray(w.chains) && w.chains.some(c => String(c).startsWith('sui:')) && w.features?.['standard:connect']);
export function suiWallets(win = globalThis.window) {
  const seen = new Set();
  return (walletRegistry(win)?.get() || []).filter(isSuiWallet).filter(w => !seen.has(w.name) && seen.add(w.name));
}
export function suiAccount(accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  const a = list.find(x => Array.isArray(x?.chains) && x.chains.some(c => String(c).startsWith('sui:'))) || list[0];
  return isSuiAddr(a?.address) ? a.address : '';
}
export async function connectSui(wallet, opts) {
  if (!isSuiWallet(wallet)) throw new Error('No Sui wallet');
  const r = await wallet.features['standard:connect'].connect(opts);
  const address = suiAccount(r?.accounts?.length ? r.accounts : wallet.accounts);
  if (!address) throw new Error(wallet.name + ' returned no Sui address');
  return { address, wallet: String(wallet.name || 'Sui wallet') };
}
export async function disconnectWallet(chain, win, walletName) {
  try {
    if (chain === 'solana') await phantomProvider(win)?.disconnect?.();
    else if (chain === 'sui') await suiWallets(win).find(w => w.name === walletName)?.features?.['standard:disconnect']?.disconnect?.();
  } catch {}
}

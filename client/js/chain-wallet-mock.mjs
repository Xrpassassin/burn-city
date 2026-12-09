// Test-only mocked wallets for the chain-city wallet chip. Loaded ONLY with ?chainwallettest=… (wallet-chip.mjs).
//   ?chainwallettest=1       mocked Phantom (window.phantom.solana) + two Wallet Standard Sui wallets
//   ?chainwallettest=mobile  no wallets, treated as a phone (Phantom universal-link path)
//   ?chainwallettest=none    no wallets, desktop (install hints)
// Every mocked transaction / transfer method throws and is logged in __chainWalletMock.calls, so smokes can prove
// the chip never asks for one.
export const MOCK_SOL = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
export const MOCK_SUI = '0x' + '1a2b3c4d5e6f'.repeat(5) + '9f3e';

export function installChainWalletMock(win, mode = '1') {
  const calls = [];
  const log = (k, ok = true) => { calls.push(k); if (!ok) throw new Error('mock: ' + k + ' is not allowed'); };
  win.__chainWalletMock = { calls, mode, MOCK_SOL, MOCK_SUI };
  if (mode === 'mobile') { win.__bcChainWalletMobile = true; return win.__chainWalletMock; }
  if (mode === 'none') { win.__bcChainWalletMobile = false; return win.__chainWalletMock; }
  win.__bcChainWalletMobile = false;

  const handlers = {};
  const pk = { toBase58: () => MOCK_SOL, toString: () => MOCK_SOL };
  const phantom = {
    isPhantom: true, publicKey: null, isConnected: false,
    async connect(o) { log(o?.onlyIfTrusted ? 'phantom.connect(trusted)' : 'phantom.connect'); this.publicKey = pk; this.isConnected = true; return { publicKey: pk }; },
    async disconnect() { log('phantom.disconnect'); this.publicKey = null; this.isConnected = false; (handlers.disconnect || []).forEach(f => f()); },
    on(ev, f) { (handlers[ev] ||= []).push(f); },
    off(ev, f) { handlers[ev] = (handlers[ev] || []).filter(x => x !== f); },
    signTransaction() { log('phantom.signTransaction', false); },
    signAllTransactions() { log('phantom.signAllTransactions', false); },
    signAndSendTransaction() { log('phantom.signAndSendTransaction', false); },
    signMessage() { log('phantom.signMessage', false); },
  };
  win.phantom = { solana: phantom };
  win.solana = phantom;

  const suiWallet = (name, extra = {}) => {
    const evs = new Set();
    const w = {
      version: '1.0.0', name, icon: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',
      chains: ['sui:mainnet', 'sui:testnet'], accounts: [],
      features: {
        'standard:connect': { version: '1.0.0', async connect() { log(name + '.connect'); w.accounts = [{ address: MOCK_SUI, publicKey: new Uint8Array(32), chains: ['sui:mainnet'], features: [] }]; evs.forEach(f => f({ accounts: w.accounts })); return { accounts: w.accounts }; } },
        'standard:disconnect': { version: '1.0.0', async disconnect() { log(name + '.disconnect'); w.accounts = []; evs.forEach(f => f({ accounts: [] })); } },
        'standard:events': { version: '1.0.0', on(ev, f) { if (ev === 'change') evs.add(f); return () => evs.delete(f); } },
        'sui:signAndExecuteTransaction': { version: '2.0.0', signAndExecuteTransaction() { log(name + '.signAndExecuteTransaction', false); } },
        'sui:signTransaction': { version: '2.0.0', signTransaction() { log(name + '.signTransaction', false); } },
        'sui:signPersonalMessage': { version: '1.0.0', signPersonalMessage() { log(name + '.signPersonalMessage', false); } },
      },
      ...extra,
    };
    return w;
  };
  // Register the way a real extension does: answer app-ready AND announce with register-wallet.
  const wallets = [suiWallet('Slush'), suiWallet('Suiet')];
  const cb = api => { try { api.register(...wallets); } catch {} };
  win.addEventListener('wallet-standard:app-ready', e => cb(e.detail));
  try { win.dispatchEvent(new win.CustomEvent('wallet-standard:register-wallet', { detail: cb })); } catch {}
  return win.__chainWalletMock;
}

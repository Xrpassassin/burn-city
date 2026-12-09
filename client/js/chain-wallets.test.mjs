// Chain-city wallets (Phantom in Sol City, Wallet Standard Sui wallets in Sui City): helpers, registry, mocks, wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const CW = await import('./chain-wallets.mjs');
const { installChainWalletMock, MOCK_SOL, MOCK_SUI } = await import('./chain-wallet-mock.mjs');

// addresses
assert.ok(CW.isSolAddr(MOCK_SOL)); assert.ok(CW.isSuiAddr(MOCK_SUI));
for (const bad of ['', null, '0OIl' + 'a'.repeat(40), 'rPyrLQMkLRiKxHQxpq2a1cPXYiAHU8Kq2x<', '<img src=x>']) assert.equal(CW.isSolAddr(bad), false, String(bad));
for (const bad of ['', '0x12', '0x' + 'g'.repeat(64), MOCK_SOL, '0x' + 'a'.repeat(65)]) assert.equal(CW.isSuiAddr(bad), false, String(bad));
assert.equal(CW.shortChainAddr('solana', MOCK_SOL), '7xKX…gAsU');
assert.equal(CW.shortChainAddr('sui', MOCK_SUI), '0x1a2b…9f3e');
assert.equal(CW.shortChainAddr('sui', MOCK_SOL), '', 'chain mismatch = nothing');
assert.equal(CW.shortChainAddr('xrpl', MOCK_SOL), '');

// mode + kill switches
assert.equal(CW.chainWalletMode('solana', ''), 'solana');
assert.equal(CW.chainWalletMode('sui', '?city=sui'), 'sui');
assert.equal(CW.chainWalletMode('solana', '?phantom=0'), null, '?phantom=0');
assert.equal(CW.chainWalletMode('sui', '?suiwallet=0'), null, '?suiwallet=0');
assert.equal(CW.chainWalletMode('sui', '?phantom=0'), 'sui', 'flags are per chain');
for (const c of [undefined, null, '', 'xrpl', 'ethereum', 'base']) assert.equal(CW.chainWalletMode(c, ''), null, 'BURN City and other chains stay Xaman: ' + c);

// storage: per chain, validated, never the XRPL keys
const store = () => { const o = {}; return { o, getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } }; };
const s = store(); s.setItem('bcToken', 'T'); s.setItem('bcAcct', 'rPyrLQMkLRiKxHQxpq2a1cPXYiAHU8Kq2');
assert.ok(CW.writeChainWallet(s, 'solana', { address: MOCK_SOL, wallet: 'Phantom' }));
assert.equal(CW.writeChainWallet(s, 'sui', { address: MOCK_SOL, wallet: 'x' }), false, 'wrong-chain address refused');
assert.deepEqual(CW.readChainWallet(s, 'solana'), { address: MOCK_SOL, wallet: 'Phantom' });
assert.equal(CW.readChainWallet(s, 'sui'), null);
s.setItem('bcChainWallet:sui', '{"address":"<script>"}'); assert.equal(CW.readChainWallet(s, 'sui'), null, 'junk ignored');
s.setItem('bcChainWallet:sui', 'not json'); assert.equal(CW.readChainWallet(s, 'sui'), null);
CW.clearChainWallet(s, 'solana');
assert.equal(CW.readChainWallet(s, 'solana'), null);
assert.equal(s.o.bcToken, 'T'); assert.equal(s.o.bcAcct, 'rPyrLQMkLRiKxHQxpq2a1cPXYiAHU8Kq2', 'XRPL session untouched');
assert.equal(CW.readChainWallet({ getItem() { throw new Error('blocked'); } }, 'solana'), null, 'storage errors are safe');

// Phantom universal link
assert.equal(CW.phantomBrowseLink('https://burn-city-game.fly.dev/?city=solana&from=starline'),
  'https://phantom.app/ul/browse/' + encodeURIComponent('https://burn-city-game.fly.dev/?city=solana&from=starline') + '?ref=' + encodeURIComponent('https://burn-city-game.fly.dev'));

// a fake window with real EventTarget/CustomEvent
const fakeWin = (ua = 'Mozilla/5.0 (X11; Linux x86_64)') => { const w = new EventTarget(); w.CustomEvent = CustomEvent; w.navigator = { userAgent: ua, maxTouchPoints: 0 }; return w; };
assert.equal(CW.isMobile(fakeWin()), false);
assert.equal(CW.isMobile(fakeWin('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')), true);
assert.equal(CW.phantomProvider(fakeWin()), null);
{ const w = fakeWin(); w.solana = { isPhantom: false }; assert.equal(CW.phantomProvider(w), null, 'non-Phantom window.solana ignored'); }

// Wallet Standard registry: wallets registered before (app-ready) and after (register-wallet) are both seen
{
  const w = fakeWin();
  const early = { name: 'Early', chains: ['sui:mainnet'], accounts: [], features: { 'standard:connect': { connect: async () => ({ accounts: [] }) } } };
  w.addEventListener('wallet-standard:app-ready', e => e.detail.register(early));
  const reg = CW.walletRegistry(w);
  assert.equal(CW.walletRegistry(w), reg, 'one registry per window');
  const late = { name: 'Late', chains: ['sui:testnet', 'solana:mainnet'], accounts: [], features: { 'standard:connect': {} } };
  const evm = { name: 'EvmOnly', chains: ['eip155:1'], accounts: [], features: { 'standard:connect': {} } };
  let heard = 0; reg.on(() => heard++);
  w.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: api => api.register(late, evm) }));
  assert.deepEqual(CW.suiWallets(w).map(x => x.name), ['Early', 'Late'], 'Sui wallets only');
  assert.equal(heard, 1);
}

// mocked wallets: connect returns the address and nothing ever signs
{
  const w = fakeWin();
  const mock = installChainWalletMock(w, '1');
  const p = CW.phantomProvider(w);
  assert.ok(p);
  assert.deepEqual(await CW.connectPhantom(p), { address: MOCK_SOL, wallet: 'Phantom' });
  const sui = CW.suiWallets(w);
  assert.deepEqual(sui.map(x => x.name), ['Slush', 'Suiet']);
  assert.deepEqual(await CW.connectSui(sui[0]), { address: MOCK_SUI, wallet: 'Slush' });
  await CW.disconnectWallet('solana', w); await CW.disconnectWallet('sui', w, 'Slush');
  assert.deepEqual(mock.calls, ['phantom.connect', 'Slush.connect', 'phantom.disconnect', 'Slush.disconnect']);
  assert.ok(!mock.calls.some(c => /sign/i.test(c)), 'no signing of any kind');
  await assert.rejects(CW.connectPhantom(null), /Phantom not found/);
  await assert.rejects(CW.connectPhantom({ connect: async () => ({ publicKey: 'nope' }) }), /no Solana address/);
  await assert.rejects(CW.connectSui({ name: 'X', chains: ['sui:mainnet'], features: { 'standard:connect': { connect: async () => ({ accounts: [{ address: 'bad' }] }) } } }), /no Sui address/);
  const m2 = installChainWalletMock(fakeWin(), 'mobile'); assert.equal(m2.mode, 'mobile');
}

// wiring + security greps
const src = fs.readFileSync(new URL('./chain-wallets.mjs', import.meta.url), 'utf8');
const chip = fs.readFileSync(new URL('./wallet-chip.mjs', import.meta.url), 'utf8');
for (const [name, text] of [['chain-wallets', src], ['wallet-chip', chip]]) {
  assert.ok(!/signTransaction|signAndSend|signAllTransactions|signAndExecute|signPersonalMessage|signMessage\s*\(|sendTransaction|transfer\s*\(/.test(text), name + ': no transaction or signing calls');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket\(/.test(text), name + ': no network calls (addresses never leave the device)');
  assert.ok(!/@mysten|@solana|tweetnacl|\beval\(|new Function/.test(text), name + ': no bundled wallet SDKs, no eval');
}
assert.ok(!/bcToken|bcAcct/.test(src), 'chain module never touches the XRPL session keys');
assert.ok(chip.includes("import * as CW from './chain-wallets.mjs'"));
assert.match(chip, /chainwallettest[\s\S]*import\('\.\/chain-wallet-mock\.mjs'\)/, 'mock loads only behind ?chainwallettest');
assert.match(chip, /win\.__chainCity\?\.chain/, 'mode comes from the loaded chain city');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
assert.ok(sw.includes("'js/chain-wallets.mjs'"), 'precached');
const smoke = fs.readFileSync(new URL('../../scripts/chain-wallet-smoke.mjs', import.meta.url), 'utf8');
assert.ok(smoke.includes('chainwallettest=1'), 'browser smoke exists');
console.log('chain wallets: addresses, kill switches, storage, universal link, wallet standard, mocks, no signing ok');

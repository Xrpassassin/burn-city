// Joey Wallet alongside Xaman for Estates. Xaman stays the default and is not changed here.
// Joey has no hosted sign-in payload like Xaman, so the server issues a challenge and verifies the
// Joey proof itself (server/joey-wallet.js). Paths:
//  - Joey browser extension (desktop): window.xrpl.joey / window.joey -> connect + signIn.
//  - Joey mobile over WalletConnect v2: only when a browser WC connector is supplied
//    (window.__bcJoeyWalletConnect) and the server has a Reown project id. The wc: URI is shown as a
//    QR and as Joey's deep link joey://settings/wc?uri=<encoded wc URI>.
//  - Payments: Joey extension signs and submits the server-built Payment; otherwise the intent's
//    payment details are shown (Joey has no xrpl: payment deep link) and the tx hash is pasted.
//    Either way the server verifies the hash on the validated ledger.
import qrcode from '../vendor/qrcode-generator/qrcode.mjs';

const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const HASH = /^[0-9a-fA-F]{64}$/;
const STYLE_ID = 'bcEstatesJoeyStyle';
const CSS = [
'#bcEstatesJoey{position:fixed;inset:0;z-index:1800;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(3,7,13,.88);box-sizing:border-box}',
'#bcEstatesJoey .bc-joey-card{box-sizing:border-box;width:min(420px,100%);max-height:100%;overflow-y:auto;padding:22px 24px;border-radius:20px;border:1px solid var(--bc-border-strong,rgba(255,173,108,.43));background:linear-gradient(145deg,#1b232c,#0c121a);box-shadow:0 24px 80px #000a;color:var(--bc-text,#f7f4f0);font:500 14px/1.5 var(--bc-font-ui,system-ui,sans-serif)}',
'#bcEstatesJoey .bc-joey-head{display:flex;align-items:center;justify-content:space-between;gap:12px}',
'#bcEstatesJoey h2{margin:0;font:800 21px/1.2 var(--bc-font-display,system-ui,sans-serif)}',
'#bcEstatesJoey p{margin:12px 0;color:var(--bc-text-muted,#c4cbd0)}',
'#bcEstatesJoey .bc-joey-status{color:#ffd4b6;font-weight:700;min-height:1.5em}',
'#bcEstatesJoey .bc-joey-qr{display:flex;justify-content:center;padding:10px 0}',
'#bcEstatesJoey .bc-joey-qr img{display:block;width:min(224px,100%);height:auto;border-radius:12px;background:#fff;padding:8px;box-sizing:border-box}',
'#bcEstatesJoey button,#bcEstatesJoey .bc-joey-open{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin-top:8px;padding:10px 14px;border-radius:12px;border:1px solid #ffb45b;background:#332014;color:#ffe0b1;font:700 15px system-ui;text-decoration:none;cursor:pointer}',
'#bcEstatesJoey button.primary{background:linear-gradient(135deg,#ff7b27,#ffc078);color:#241508}',
'#bcEstatesJoey .bc-joey-close{flex:0 0 44px;width:44px;min-height:44px;margin:0;background:#ffffff12;color:#fff;font-size:23px}',
'#bcEstatesJoey dl{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin:10px 0}',
'#bcEstatesJoey dt{color:#c4cbd0}#bcEstatesJoey dd{margin:0;overflow-wrap:anywhere;color:#ffe0b1}',
'#bcEstatesJoey input{width:100%;box-sizing:border-box;min-height:44px;padding:8px;border-radius:8px;border:1px solid #ffb45b66;background:#0c121a;color:#fff;font:500 14px monospace}',
'#bcEstatesJoey [hidden]{display:none!important}'].join('\n');

function element(doc, tag, cls, text) { const el = doc.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; }
function trustedApi(api, doc) {
  const host = new URL(api, doc.defaultView?.location?.href || location.href);
  const pageOrigin = doc.defaultView?.location?.origin || location.origin;
  if (![pageOrigin, 'https://burn-city-game.fly.dev'].includes(host.origin) ||
      (host.protocol !== 'https:' && !(host.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(host.hostname))))
    throw new Error('Trusted BURN City sign-in endpoint required.');
  return host.origin;
}
export function joeyExtension(win = globalThis.window) {
  return [win?.xrpl?.joey, win?.joey].find(c => c && (typeof c.signIn === 'function' || typeof c.request === 'function')) || null;
}
const call = (p, method, params) => typeof p[method] === 'function' ? p[method](params) : p.request({ method, params });

function dialog(doc, titleText, opener) {
  if (!doc.getElementById(STYLE_ID)) { const s = element(doc, 'style'); s.id = STYLE_ID; s.textContent = CSS; doc.head.append(s); }
  const root = element(doc, 'div'); root.id = 'bcEstatesJoey';
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'bcEstatesJoeyTitle');
  const card = element(doc, 'div', 'bc-joey-card'), head = element(doc, 'div', 'bc-joey-head');
  const title = element(doc, 'h2', null, titleText); title.id = 'bcEstatesJoeyTitle';
  const close = element(doc, 'button', 'bc-joey-close', '\u00d7'); close.type = 'button'; close.setAttribute('aria-label', 'Close Joey Wallet dialog');
  head.append(title, close); card.append(head); root.append(card);
  const status = element(doc, 'p', 'bc-joey-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  let closed = false; const onClose = [];
  const shut = () => { if (closed) return; closed = true; root.remove(); doc.removeEventListener('keydown', onKey, true); for (const f of onClose) try { f(); } catch {} if (opener?.isConnected) opener.focus?.({ preventScroll: true }); };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); } else e.stopImmediatePropagation(); };
  close.addEventListener('click', shut);
  root.addEventListener('pointerdown', e => { if (e.target === root) shut(); });
  doc.addEventListener('keydown', onKey, true);
  doc.body.append(root); close.focus({ preventScroll: true });
  const button = (label, fn, primary = false) => { const b = element(doc, 'button', primary ? 'primary' : null, label); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; try { await fn(); } catch (e) { if (!closed) status.textContent = e?.code === 4001 || e?.code === 5000 ? 'Request cancelled in Joey.' : (e?.message || 'Joey Wallet request failed.'); } finally { b.disabled = false; } }); card.append(b); return b; };
  return { root, card, status, shut, button, onClose, isClosed: () => closed };
}
function qrInto(doc, box, text, alt) {
  try { const code = qrcode(0, 'M'); code.addData(text); code.make(); const img = element(doc, 'img'); img.alt = alt; img.width = 224; img.height = 224; img.src = code.createDataURL(6); box.replaceChildren(img); return true; }
  catch { box.replaceChildren(); return false; }
}
async function post(fetcher, url, body, token) {
  const headers = { 'content-type': 'application/json' }; if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetcher(url, { method: 'POST', headers, credentials: 'omit', cache: 'no-store', body: JSON.stringify(body || {}) });
  let data = {}; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}

export function openEstateJoeySignIn({ api = location.origin, doc = document, fetcher = fetch, storage = localStorage, win = doc.defaultView || window,
  onAuthenticated = () => {}, expectedAccount = null, opener = doc.activeElement } = {}) {
  const origin = trustedApi(api, doc);
  const d = dialog(doc, 'Sign in with Joey Wallet', opener);
  d.card.append(element(doc, 'p', null, 'Sign in with your XRPL wallet in Joey. This proves which account you control and does not authorize a purchase or payment.'), d.status);
  return new Promise(resolve => {
    d.onClose.push(() => resolve(null));
    const done = async result => {
      if (!ACCOUNT.test(result?.account || '') || typeof result.token !== 'string' || !result.token || result.token.length > 4096) throw new Error('Invalid sign-in confirmation from the server.');
      storage.setItem('bcToken', result.token); storage.setItem('bcAcct', result.account);
      d.shut(); win.dispatchEvent(new Event('bc:wallet-changed'));
      try { await onAuthenticated({ account: result.account, token: result.token }); } catch (e) { console.warn('Estates post-sign-in refresh', e); }
      resolve({ account: result.account, token: result.token });
    };
    const finish = async (challengeId, proof) => {
      d.status.textContent = 'Verifying your Joey signature on the server\u2026';
      const { data } = await post(fetcher, origin + '/api/joey/signin/finish', { challengeId, proof });
      if (!data.ok) throw new Error('Joey sign-in was not verified (' + (data.reason || data.error || 'unknown') + '). Close and try again.');
      await done(data);
    };
    void (async () => {
      d.status.textContent = 'Preparing Joey Wallet sign-in\u2026';
      const started = await post(fetcher, origin + '/api/joey/signin/start', { origin: win.location.origin, expectedAccount });
      if (d.isClosed()) return;
      if (!started.data.ok) throw new Error('Joey sign-in is unavailable (' + (started.data.error || started.status) + ').');
      const ch = started.data;
      let cfg = {}; try { const r = await fetcher(origin + '/api/joey/config', { cache: 'no-store', credentials: 'omit' }); cfg = await r.json(); } catch {}
      if (d.isClosed()) return;
      const ext = joeyExtension(win);
      if (ext) {
        d.status.textContent = 'Approve the connection and sign-in in the Joey extension.';
        d.button('Continue with Joey extension', async () => {
          await call(ext, 'connect', { chain: ch.chainId, name: 'BURN City Estates' });
          const net = typeof ext.getNetwork === 'function' ? await ext.getNetwork() : null;
          if (net?.chain && net.chain !== ch.chainId) throw new Error('Switch Joey to ' + (ch.chainId === 'xrpl:1' ? 'XRPL Testnet' : 'XRPL Mainnet') + ' and try again.');
          const res = await ext.signIn({ statement: ch.statement, nonce: ch.nonce });
          const proof = res?.mode === 'challenge-v1' ? { mode: 'challenge-v1', address: res.address, signedTx: res.signedTx }
            : { mode: 'caip122', address: res?.address, publicKey: res?.publicKey, signature: res?.signature, message: res?.message };
          await finish(ch.challengeId, proof);
        }, true);
        return;
      }
      const wc = win.__bcJoeyWalletConnect;
      if (cfg.walletConnect?.configured && wc && typeof wc.pair === 'function') {
        d.status.textContent = 'Preparing WalletConnect pairing\u2026';
        const paired = await wc.pair({ projectId: cfg.walletConnect.projectId, chainId: ch.chainId, nonce: ch.nonce, statement: ch.statement });
        if (d.isClosed()) return;
        if (typeof paired?.uri === 'string' && paired.uri.startsWith('wc:')) {
          const box = element(doc, 'div', 'bc-joey-qr'); d.card.append(box);
          qrInto(doc, box, paired.uri, 'WalletConnect QR code for Joey Wallet');
          const a = element(doc, 'a', 'bc-joey-open', 'Open Joey Wallet'); a.href = (cfg.walletConnect.deeplinkPrefix || 'joey://settings/wc?uri=') + encodeURIComponent(paired.uri); d.card.append(a);
        }
        d.status.textContent = 'Scan the QR with Joey on your phone, or tap Open Joey Wallet. Approve the sign-in in Joey.';
        const proof = await paired.result;
        if (!d.isClosed()) await finish(ch.challengeId, proof);
        return;
      }
      d.status.textContent = 'Joey sign-in on this device needs the Joey browser extension (desktop Chrome). ' +
        (cfg.walletConnect?.configured ? 'Joey mobile pairing is not available in this build yet.' : 'Joey mobile (WalletConnect) is not configured on the server.') + ' You can still sign in with Xaman.';
    })().catch(e => { if (!d.isClosed()) d.status.textContent = e?.message || 'Joey Wallet sign-in failed.'; });
  });
}

export async function openEstateJoeyPayment({ api = location.origin, reservationId, doc = document, fetcher = fetch, storage = localStorage, win = doc.defaultView || window, opener = doc.activeElement } = {}) {
  const origin = trustedApi(api, doc);
  const d = dialog(doc, 'Pay with Joey Wallet', opener);
  d.card.append(d.status);
  const token = storage.getItem('bcToken');
  d.status.textContent = 'Preparing Joey payment details\u2026';
  if (!token) { d.status.textContent = 'Sign in first.'; return null; }
  const started = await post(fetcher, origin + '/api/estates/joey/payment/intent', { reservationId }, token);
  const intent = started.data;
  if (!intent.ok) { d.status.textContent = 'Joey payment is unavailable (' + (intent.error || started.status) + ').'; return null; }
  const p = intent.payment;
  const dl = element(doc, 'dl');
  for (const [k, v] of [['Send exactly', p.amountXrp + ' XRP'], ['To (treasury)', p.destination], ['From', p.from], ['Memo type', p.memoType], ['Memo data', p.memoData]]) dl.append(element(doc, 'dt', null, k), element(doc, 'dd', null, v));
  d.card.append(dl);
  const reasons = { not_validated_yet: 'Payment is awaiting ledger validation. Check again in a few seconds.', tx_not_found: 'Transaction not found on the ledger yet. Check the hash and try again shortly.',
    verification_unavailable: 'Ledger verification is temporarily unavailable. Try again shortly.', replay: 'This transaction was already used.', intent_expired: 'This Joey payment request expired. Close and start again.',
    wrong_sender: 'The payment came from a different wallet than the one signed in.', wrong_destination: 'The payment did not go to the Estates treasury.', memo_mismatch: 'The payment memo does not match this reservation.',
    payment_amount_mismatch: 'The payment amount does not match the reserved price.', payment_delivered_amount_mismatch: 'The delivered amount does not match the reserved price.' };
  const verify = async hash => {
    if (!HASH.test(hash || '')) throw new Error('Enter the 64-character transaction hash.');
    d.status.textContent = 'Checking the payment on the validated ledger\u2026';
    const { status, data } = await post(fetcher, origin + '/api/estates/joey/payment/verify', { intentId: intent.intentId, txHash: hash }, token);
    if (data.ok) { d.status.textContent = 'Payment verified on the validated ledger (' + data.txHash.slice(0, 12) + '\u2026). Ownership is assigned by the Estates settlement process, not by this check.'; return data; }
    d.status.textContent = reasons[data.reason] || 'Payment not verified (' + (data.reason || data.error || status) + ').';
    return data;
  };
  const ext = joeyExtension(win);
  if (ext && (typeof ext.signAndSubmitTransaction === 'function' || typeof ext.request === 'function')) {
    d.button('Review and pay in Joey extension', async () => {
      await call(ext, 'connect', { chain: intent.chainId, name: 'BURN City Estates' });
      const r = typeof ext.signAndSubmitTransaction === 'function' ? await ext.signAndSubmitTransaction({ tx_json: p.txjson, chain: intent.chainId }) : await ext.request({ method: 'xrpl_signTransaction', params: { tx_json: p.txjson, submit: true } });
      const hash = r?.hash || r?.tx_json?.hash;
      if (!HASH.test(hash || '')) throw new Error('Joey did not return a transaction hash. Paste it below after approving.');
      await verify(hash);
    }, true);
  } else {
    d.card.append(element(doc, 'p', null, 'In Joey on your phone, send the payment manually using the details above (Joey has no payment deep link), then paste the transaction hash below.'));
  }
  const label = element(doc, 'label', null, 'Transaction hash'); const input = element(doc, 'input'); input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 64; label.append(input); d.card.append(label);
  d.button('Verify payment', () => verify(input.value.trim()));
  d.status.textContent = 'Pay from the signed-in wallet, then verify. This check never assigns ownership by itself.';
  return d;
}

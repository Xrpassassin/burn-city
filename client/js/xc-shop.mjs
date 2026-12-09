// Sol City / Sui City checkout: estates on the chain's own island plus every cross-chain purchasable, priced and
// confirmed in SOL or SUI. Mounts only when the server reports CROSSCHAIN_ESTATES on and the chain ready; on BURN City
// (XRPL) it never mounts, so XRPL screens and XRP prices are unchanged. All text goes through textContent.
import { chooseUniverseEntry, readHome } from './universe-entry.mjs';
import { trustedServer } from './trusted-server.mjs';
import { chainForCity, SYMBOL, fmtNative, exactUnits, countdown, payLink, txidLooksValid, groupProducts, burnLabel } from './xc-shop-core.mjs';

const Q = new URLSearchParams(location.search);
const API = trustedServer(Q.get('citysrv'));
const get = p => fetch(API + p, { cache: 'no-store' }).then(r => r.json());
const post = (p, b) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
const el = (tag, cls, text, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };

const CSS = `
.xcs-btn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:60;border:0;border-radius:999px;padding:10px 16px;
 font:700 14px/1 Barlow,system-ui,sans-serif;color:#0b0d12;background:var(--xcs-accent,#36fabb);box-shadow:0 6px 20px #0006;cursor:pointer}
.xcs-sheet{position:fixed;inset:0;z-index:80;display:flex;align-items:flex-end;justify-content:center;background:#05060acc}
.xcs-card{width:100%;max-width:520px;max-height:min(88vh,760px);overflow:auto;-webkit-overflow-scrolling:touch;background:#11141c;color:#eef1f7;
 border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));font:500 14px/1.4 Barlow,system-ui,sans-serif;box-sizing:border-box}
@media (min-width:700px){.xcs-sheet{align-items:center}.xcs-card{border-radius:18px}}
.xcs-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}.xcs-head h2{flex:1;margin:0;font:800 18px/1.2 'Barlow Condensed',Barlow,sans-serif}
.xcs-x{background:none;border:0;color:#aab;font-size:22px;padding:4px 8px;cursor:pointer}
.xcs-tabs{display:flex;gap:6px;margin-bottom:10px}.xcs-tabs button{flex:1;padding:8px;border-radius:10px;border:1px solid #2a3040;background:#171b26;color:#dde;font-weight:700}
.xcs-tabs button[aria-selected=true]{background:var(--xcs-accent,#36fabb);color:#0b0d12;border-color:transparent}
.xcs-grp{margin:12px 0 4px;color:#8f98ad;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.xcs-row{display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;background:#171b26;margin:6px 0}
.xcs-row .n{flex:1;min-width:0}.xcs-row .n b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.xcs-sub{color:#8f98ad;font-size:12px}
.xcs-row .p{text-align:right;white-space:nowrap}.xcs-buy{padding:8px 12px;border-radius:10px;border:0;background:var(--xcs-accent,#36fabb);color:#0b0d12;font-weight:800;cursor:pointer}
.xcs-buy[disabled]{opacity:.45;cursor:default}
.xcs-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:10px 0}.xcs-kv span:nth-child(odd){color:#8f98ad}
.xcs-mono{font-family:ui-monospace,Menlo,monospace;word-break:break-all;font-size:12px}
.xcs-copy{display:flex;gap:6px;align-items:center}.xcs-copy button{flex:none;padding:4px 8px;border-radius:8px;border:1px solid #2a3040;background:#1d2230;color:#dde}
.xcs-in{width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #2a3040;background:#0b0d12;color:#eef1f7;font:12px ui-monospace,Menlo,monospace;margin:6px 0}
.xcs-note{color:#8f98ad;font-size:12px;margin:8px 0}.xcs-ok{color:#36fabb;font-weight:700}.xcs-err{color:#ff7a7a;font-weight:700}
.xcs-exp{font-weight:800;color:var(--xcs-accent,#36fabb)}`;

async function main() {
  const entry = chooseUniverseEntry(location.search, { home: readHome() });
  const chain = chainForCity(entry.city); if (!chain) return;
  let st; try { st = await get('/api/xc/status'); } catch { return; }
  if (!st?.publicOn || !st.chains?.[chain]?.ready) return;
  const sym = SYMBOL[chain];
  const style = el('style', null, CSS, document.head);
  document.documentElement.style.setProperty('--xcs-accent', chain === 'sui' ? '#4fb4ff' : '#36fabb');
  const btn = el('button', 'xcs-btn', 'Shop & Estates · ' + sym, document.body);
  btn.type = 'button';
  let sheet = null, timer = null;
  const close = () => { clearInterval(timer); timer = null; sheet?.remove(); sheet = null; };
  btn.onclick = () => open('estates');

  function shell(title) {
    close();
    sheet = el('div', 'xcs-sheet', null, document.body); sheet.onclick = e => { if (e.target === sheet) close(); };
    const card = el('div', 'xcs-card', null, sheet); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', title);
    const head = el('div', 'xcs-head', null, card); el('h2', null, title, head);
    const x = el('button', 'xcs-x', '×', head); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = close;
    return card;
  }

  async function open(tab) {
    const card = shell(entry.city === 'sui' ? 'Sui City · pay in SUI' : 'Sol City · pay in SOL');
    const tabs = el('div', 'xcs-tabs', null, card);
    for (const [k, label] of [['estates', 'Estates'], ['shop', 'Shop'], ['games', 'Games']]) { const b = el('button', null, label, tabs); b.type = 'button'; b.setAttribute('aria-selected', String(k === tab)); b.onclick = () => open(k); }
    const body = el('div', null, 'Loading live prices…', card);
    let pl; try { pl = await get('/api/xc/prices?chain=' + chain); } catch { pl = null; }
    if (!sheet || !card.isConnected) return;
    body.textContent = '';
    if (!pl?.ok) { el('p', 'xcs-err', 'Prices are unavailable right now. Try again in a minute.', body); return; }
    el('p', 'xcs-note', 'Live ' + sym + ' prices from each item’s XRP price (+' + (pl.bufferBps / 100) + '% buffer). Your exact amount is locked when you tap Buy and holds for ' + Math.round(pl.quoteTtlMs / 60000) + ' minutes.', body);
    if (tab === 'estates') {
      el('div', 'xcs-grp', (chain === 'sui' ? 'Suiren' : 'Solara') + ' Estates Isle · ownership shows on this island only', body);
      for (const p of pl.estates) {
        const r = el('div', 'xcs-row', null, body), n = el('div', 'n', null, r);
        el('b', null, p.id.replace(/^(sol|sui)-isle-/, '').replace(/-/g, ' '), n);
        el('div', 'xcs-sub', p.tier + ' · ' + p.units + ' share units' + (p.estimate ? ' · est. ' + fmtNative(p.estimate.daily, chain) + '/day' : ''), n);
        const pr = el('div', 'p', null, r); el('b', null, fmtNative(p.price.amount, chain), pr); el('div', 'xcs-sub', '≈ ' + p.price.xrp + ' XRP', pr);
        const b = el('button', 'xcs-buy', p.owner ? 'Owned' : 'Buy', r); b.type = 'button'; b.disabled = !!p.owner;
        if (!p.owner) b.onclick = () => buy({ kind: 'estate', id: p.id, name: 'Estate ' + p.id, estimate: p.estimate });
      }
    } else if (tab === 'games') {
      el('p', 'xcs-note', 'Skill-based matches: entries from ' + sym + ' players form a ' + sym + ' pot, top finishers are paid in ' + sym + '. Your ticket is used when the match starts.', body);
      const names = { zombie: 'Zombie Survival', tron: 'Light Cycles', 'chicken-run': 'Chicken Run', 'chicken-fight': 'Chicken Fights' };
      for (const g of pl.games || []) {
        el('div', 'xcs-grp', (names[g.id] || g.id) + ' · ' + burnLabel(g.burn), body);
        for (const b of g.buyins) {
          const r = el('div', 'xcs-row', null, body), n = el('div', 'n', null, r);
          el('b', null, 'Entry ticket', n); el('div', 'xcs-sub', '≈ ' + b.xrp + ' XRP buy-in', n);
          const pr = el('div', 'p', null, r); el('b', null, fmtNative(b.amount, chain), pr);
          const btn2 = el('button', 'xcs-buy', 'Enter', r); btn2.type = 'button'; btn2.onclick = () => buy({ kind: 'entry', id: g.id, buyinXrp: b.xrp, name: (names[g.id] || g.id) + ' entry', burn: g.burn });
        }
      }
    } else {
      for (const [g, list] of groupProducts(pl.products)) {
        el('div', 'xcs-grp', g.replace('-', ' '), body);
        for (const p of list) {
          const r = el('div', 'xcs-row', null, body), n = el('div', 'n', null, r);
          el('b', null, p.name, n); if (p.burn) el('div', 'xcs-sub', burnLabel(p.burn), n);
          const pr = el('div', 'p', null, r); el('b', null, fmtNative(p.price.amount, chain), pr); el('div', 'xcs-sub', '≈ ' + p.price.xrp + ' XRP', pr);
          const b = el('button', 'xcs-buy', 'Buy', r); b.type = 'button'; b.onclick = () => buy({ kind: 'product', id: p.id, name: p.name, burn: p.burn });
        }
      }
    }
  }

  async function buy(item) {
    const card = shell('Checkout · ' + sym);
    const body = el('div', null, 'Locking your ' + sym + ' price…', card);
    const q = await (item.kind === 'estate' ? post('/api/xc/quote', { chain, propertyId: item.id }) : item.kind === 'entry' ? post('/api/xc/quote-entry', { chain, game: item.id, buyinXrp: item.buyinXrp }) : post('/api/xc/quote-product', { chain, productId: item.id })).catch(() => null);
    if (!sheet || !card.isConnected) return;
    body.textContent = '';
    if (!q?.ok) { el('p', 'xcs-err', 'Could not lock a price (' + (q?.error || 'network') + ').', body); return; }
    el('b', null, item.name, body);
    const kv = el('div', 'xcs-kv', null, body);
    const row = (k, v, cls) => { el('span', null, k, kv); return el('span', cls || null, v, kv); };
    row('Total', fmtNative(q.amount, chain, 9) + '  (≈ ' + q.priceXrp + ' XRP)');
    if (item.kind === 'estate' && q.estimate?.hourlyDrops > 0) row('Est. payout', '≈ ' + (q.estimate.hourlyDrops / 1e6).toFixed(6) + ' XRP/h value, paid in ' + sym + ' (estimate, not a promise)');
    if (item.burn) row('Burn', burnLabel(item.burn));
    const exp = row('Price holds', countdown(q.expiresAt - Date.now()), 'xcs-exp');
    const copy = (label, value) => { el('div', 'xcs-grp', label, body); const c = el('div', 'xcs-copy', null, body); el('span', 'xcs-mono', value, c);
      const b = el('button', null, 'Copy', c); b.type = 'button'; b.onclick = () => navigator.clipboard?.writeText(value).then(() => { b.textContent = 'Copied'; }); };
    copy('Send exactly', exactUnits(q.amount) + ' ' + sym);
    copy('To', q.payTo);
    el('p', 'xcs-note', 'Send the exact amount in one transfer from your own wallet, then submit the transaction ID. The payment must be final and confirmed here before the timer ends for automatic credit. Do not send if there is not enough time.', body);
    const link = payLink(chain, q.payTo, q.amount, q.quoteId);
    if (link) { const a = el('a', 'xcs-buy', 'Open in wallet (Solana Pay)', body); a.href = link; a.style.display = 'inline-block'; a.style.textDecoration = 'none'; }
    el('div', 'xcs-grp', 'Then paste your transaction ' + (chain === 'sui' ? 'digest' : 'signature'), body);
    const inp = el('input', 'xcs-in', null, body); inp.placeholder = chain === 'sui' ? 'Sui transaction digest' : 'Solana transaction signature'; inp.autocomplete = 'off'; inp.spellcheck = false;
    const go = el('button', 'xcs-buy', 'Confirm payment', body); go.type = 'button';
    const out = el('p', 'xcs-note', null, body);
    timer = setInterval(() => { exp.textContent = countdown(q.expiresAt - Date.now()); }, 1000);
    go.onclick = async () => {
      const txid = inp.value.trim();
      if (!txidLooksValid(chain, txid)) { out.className = 'xcs-err'; out.textContent = 'That does not look like a ' + sym + ' transaction id.'; return; }
      go.disabled = true; out.className = 'xcs-note'; out.textContent = 'Waiting for ' + (chain === 'sui' ? 'checkpoint' : 'finalized') + ' confirmation…';
      for (let i = 0; i < 12; i++) {
        const r = await post('/api/xc/confirm', { quoteId: q.quoteId, txid }).catch(() => null);
        if (!sheet) return;
        if (r?.state === 'refund_due') { out.className = 'xcs-err'; out.textContent = 'Payment received but not credited (' + r.reason + '). It is queued for a refund review.'; return; }
        if (r?.ok && r.ticket) { out.className = 'xcs-ok'; out.textContent = 'Confirmed. Your ' + item.name + ' ticket is ready (' + r.ticket + '). Prizes are paid in ' + sym + '.'; return; }
        if (r?.ok) { out.className = 'xcs-ok'; out.textContent = item.kind === 'estate' ? 'Confirmed. ' + item.name + ' is yours on this island. Payouts arrive in ' + sym + ' once they pass the minimum.' : 'Confirmed. ' + item.name + ' is yours.'; return; }
        if (r?.error && !/not_finalized|pending/.test(r.error)) { out.className = 'xcs-err'; out.textContent = 'Not confirmed: ' + r.error; go.disabled = false; return; }
        await new Promise(res => setTimeout(res, 5000));
      }
      out.className = 'xcs-note'; out.textContent = 'Still waiting for finality. Tap Confirm again in a minute.'; go.disabled = false;
    };
  }
}
main().catch(() => {});

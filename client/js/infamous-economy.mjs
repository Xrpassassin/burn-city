// INFAMOUS economy - Gate 2 gameplay UI: weapon / ammo / shield / vehicle stores and free city jobs.
// Opt-in only: ?infamous-economy=1 and the server flag INFAMOUS_ECONOMY=1. Receipts are SIMULATED.
// No wallet, no signing, no real payment, no Estates. Browser-local City Credits are never read.
// The panel never covers the touch joystick (#joy) or action buttons (#tbtns) and never blocks movement keys.
const Q = new URLSearchParams(location.search);

const SESSION_KEY = 'burn.infamous-economy.session.v1';
function session() {
  try {
    let s = localStorage.getItem(SESSION_KEY);
    if (!/^[a-f0-9]{32}$/.test(s || '')) { s = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(SESSION_KEY, s); }
    return s;
  } catch { return [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); }
}
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' } : { cache: 'no-store' });
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, ...j };
}

async function init() {
  const sid = session();
  const first = await api('/api/infamous-economy?session=' + sid);
  if (!first.ok || !first.enabled) return;   // server flag off: nothing is added to the page

  const css = document.createElement('style');
  css.textContent = `
#ieOpen{position:fixed;top:calc(var(--sa-t, env(safe-area-inset-top, 0px)) + 8px);left:50%;transform:translateX(-50%);z-index:7;
  min-height:40px;padding:6px 12px;border-radius:999px;border:1px solid #ff8b3999;background:#140c08e6;color:#ffd9b8;font:600 13px/1.2 system-ui,sans-serif;cursor:pointer}
#iePanel{position:fixed;top:calc(var(--sa-t, env(safe-area-inset-top, 0px)) + 54px);left:50%;transform:translateX(-50%);z-index:7;
  width:min(440px, calc(100vw - 16px));max-height:calc(100dvh - 240px - var(--sa-b, 0px));overflow:auto;overscroll-behavior:contain;
  box-sizing:border-box;padding:10px 12px;border-radius:14px;border:1px solid #ff8b3966;background:#100b09f2;color:#f4e6da;
  font:13px/1.35 system-ui,sans-serif;box-shadow:0 8px 30px #000a}
#iePanel[hidden]{display:none}
#iePanel h2{margin:0;font-size:15px;letter-spacing:.04em}
#iePanel .ie-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
#iePanel .ie-note{margin:6px 0;color:#ffcf9f;font-size:12px}
#iePanel .ie-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
#iePanel button{min-height:40px;min-width:40px;padding:6px 10px;border-radius:10px;border:1px solid #ff8b3966;background:#241610;color:#ffe7d2;font:inherit;cursor:pointer;touch-action:manipulation}
#iePanel button[aria-selected=true]{background:#ff8b39;color:#1a0c04;border-color:#ff8b39}
#iePanel button:disabled{opacity:.5;cursor:default}
#iePanel .ie-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid #ffffff14}
#iePanel .ie-item small{display:block;color:#cdb9aa}
#iePanel .ie-close{min-width:44px}
#iePanel [role=status]{min-height:1.2em;color:#b9f5c8}
#iePanel .ie-state{margin:6px 0;padding:6px 8px;border-radius:8px;border:1px solid #ffffff22;overflow-wrap:anywhere}
#iePanel .ie-state[data-ie-state=pending]{color:#ffe39a;border-color:#ffe39a66}
#iePanel .ie-state[data-ie-state=expired]{color:#ffb3a0;border-color:#ffb3a066}
#iePanel .ie-state[data-ie-state=declined]{color:#d8d0ca;border-color:#d8d0ca66}
#iePanel .ie-state[data-ie-state=quarantined]{color:#ffb3a0;border-color:#ffb3a066}
#iePanel .ie-actions{display:flex;flex-wrap:wrap;gap:6px}
#iePanel ul{margin:4px 0;padding-left:18px}
@media (orientation:portrait) and (max-width:600px){
  /* below the top HUD band (status, streak chip, buttons) so the launcher is never covered */
  #ieOpen{top:calc(var(--sa-t, env(safe-area-inset-top, 0px)) + 112px)}
  #iePanel{top:calc(var(--sa-t, env(safe-area-inset-top, 0px)) + 158px);max-height:calc(100dvh - 344px - var(--sa-b, 0px))}
}
@media (orientation:landscape) and (max-height:520px){
  /* stays centered between the corner controls; bottom edge kept above the joystick and action buttons */
  #iePanel{width:min(400px, 46vw);max-height:calc(100dvh - 200px);top:calc(var(--sa-t, env(safe-area-inset-top, 0px)) + 52px)}
}`;
  document.head.append(css);

  const el = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const open = el('button', '🔥 INFAMOUS stores', { id: 'ieOpen', type: 'button', 'aria-controls': 'iePanel', 'aria-expanded': 'false' });
  const panel = el('section', null, { id: 'iePanel', role: 'dialog', 'aria-label': 'INFAMOUS stores and free city jobs', hidden: '' });
  document.body.append(open, panel);

  let mainnetLine = null;
  const loadMainnet = async () => {
    const m = await api('/api/infamous-economy/mainnet');
    if (!m.ok || m.gate !== 4) return;
    const suspended = Object.entries(m.assets || {}).filter(([, a]) => !a.eligible).map(([s, a]) => `${s} (${(a.reasons || []).join(', ') || 'suspended'})`);
    const head = m.killSwitch?.engaged ? 'Mainnet economy halted by kill switch.' : m.state === 'partially_enabled' ? 'Mainnet economy partially enabled.' : 'Mainnet economy paused: real BURN/FUSE purchases, burns, LP locks and rewards are off.';
    mainnetLine = { state: m.killSwitch?.engaged ? 'kill_switch' : m.state, text: head + (suspended.length ? ' Suspended: ' + suspended.join('; ') + '.' : '') };
  };
  let data = first, tab = 'weapon', currency = 'BURN', quote = first.session?.openQuote || null, msg = '';
  // Every state change bumps seq. A background refresh only applies if nothing newer happened meanwhile,
  // so a slow overview response can never wipe a quote or receipt that arrived after it was requested.
  let seq = 0, scrollToQuote = false;
  const applyState = st => { if (st) data = { ...data, session: st }; };
  const refresh = async () => {
    const mine = ++seq;
    const d = await api('/api/infamous-economy?session=' + sid);
    if (mine !== seq || !d.ok) return;
    data = d; quote = d.session?.openQuote || null; render();
  };
  // Render after the current event finishes so the clicked button is not detached mid-dispatch.
  const renderSoon = () => setTimeout(render, 0);
  // Countdown tick for jobs: updates state only and keeps seq unchanged.
  const jobsTick = async () => { const mine = seq; const d = await api('/api/infamous-economy?session=' + sid); if (mine !== seq || !d.ok) return; data = d; render(); };

  open.addEventListener('click', () => { const show = panel.hidden; panel.hidden = !show; open.setAttribute('aria-expanded', String(show)); if (show) { refresh(); loadMainnet().then(() => { if (!panel.hidden) render(); }).catch(() => {}); } });

  function button(label, fn, attrs = {}) { const b = el('button', label, { type: 'button', ...attrs }); b.addEventListener('click', fn); return b; }

  function render() {
    panel.textContent = '';
    const head = el('div', null, { class: 'ie-head' });
    head.append(el('h2', 'INFAMOUS · Stores & free jobs'), button('×', () => { panel.hidden = true; open.setAttribute('aria-expanded', 'false'); open.focus(); }, { class: 'ie-close', 'aria-label': 'Close INFAMOUS stores' }));
    panel.append(head, el('p', data.notice, { class: 'ie-note' }));
    // Gate 4: read-only mainnet status line (paused / kill switch / suspended assets). Adds nothing unless the status loaded.
    if (mainnetLine) panel.append(el('p', mainnetLine.text, { class: 'ie-note', 'data-ie-mainnet': mainnetLine.state, role: 'status' }));
    const tabs = el('div', null, { class: 'ie-tabs', role: 'tablist' });
    for (const s of [...data.stores, { id: 'jobs', label: 'Free city jobs', icon: '📦' }, { id: 'inventory', label: 'Inventory & receipts', icon: '🎒' }])
      tabs.append(button(`${s.icon} ${s.label}`, () => { tab = s.id; render(); }, { role: 'tab', 'aria-selected': String(tab === s.id) }));
    panel.append(tabs);
    const status = el('p', msg, { role: 'status' });
    const st = data.session || { inventory: {}, receipts: [], activeRuns: [], jobsToday: {} };

    if (data.stores.some(s => s.id === tab)) {
      const cur = el('div', null, { class: 'ie-tabs', 'aria-label': 'Simulated currency' });
      for (const c of data.currencies) cur.append(button('Simulated ' + c, () => { currency = c; render(); }, { 'aria-pressed': String(currency === c) }));
      panel.append(cur, el('p', 'Starter gear is free: ' + data.starterGear.map(g => g.label).join(', ') + '.', { class: 'ie-note' }));
      for (const item of data.catalog.filter(c => c.store === tab)) {
        const owned = st.inventory[item.id] || 0;
        const row = el('div', null, { class: 'ie-item' });
        const info = el('div', item.label);
        info.append(el('small', `≈ ${item.xrpEquivalent} XRP-equivalent · simulated ${item.simulatedTokens[currency]} ${currency}${item.kind === 'consumable' ? ` · owned ${owned}/${item.capacity}` : owned ? ' · owned' : ''}`));
        const full = item.kind === 'permanent' ? owned > 0 : owned + item.units > item.capacity;
        const b = button(full ? (item.kind === 'permanent' ? 'Owned' : 'Full') : 'Get simulated quote', async () => {
          const r = await api('/api/infamous-economy/quote', { session: sid, sku: item.id, currency });
          msg = r.ok ? '' : r.error === 'already_owned_or_reserved' ? 'Already owned or a quote is still open.' : r.error === 'capacity_reached' ? 'Capacity reached.' : 'Quote unavailable.';
          if (r.ok) quote = r.quote;
          seq++;
          if (r.ok && r.quote) { quote = r.quote; scrollToQuote = true; }   // render straight from the quote response
          renderSoon();
        });
        b.disabled = full;
        row.append(info, b); panel.append(row);
      }
      const STATE_TEXT = {
        pending: 'Pending: waiting for a validated ledger receipt. Nothing is granted while pending, and the item stays reserved.',
        expired: 'Expired: this quote timed out before a receipt arrived. Nothing was granted. You can request a new quote.',
        declined: 'Declined: you declined this quote. Nothing was granted.',
        quarantined: 'Held for review: the receipt did not match this quote. Nothing was granted and nothing is refunded automatically.',
      };
      const last = st.lastQuote;
      if ((!quote || quote.state !== 'pending') && last && STATE_TEXT[last.state] && last.state !== 'simulated_granted' && last.state !== 'testnet_granted')
        panel.append(el('p', `${STATE_TEXT[last.state]} (${last.label})`, { class: 'ie-state', 'data-ie-state': last.state, role: 'status' }));
      if (quote && quote.state === 'pending') {
        panel.append(el('p', `${STATE_TEXT.pending} (${quote.label})`, { class: 'ie-state', 'data-ie-state': 'pending', role: 'status' }));
        const chk = el('div', null, { class: 'ie-actions' });
        chk.append(button('Check simulated receipt', async () => {
          const r = await api('/api/infamous-economy/simulate', { session: sid, quote: quote.id, outcome: 'approve' });
          msg = r.ok && r.receipt ? `Simulated receipt ${r.receipt.id}: ${r.receipt.label} added to gameplay inventory. No tokens moved.` : 'Still ' + String(r.error || 'pending').replace('quote_', '') + '.';
          seq++; applyState(r.state); quote = r.state?.openQuote || null; renderSoon();
        }));
        panel.append(chk);
      }
      if (quote && quote.state === 'open') {
        const box = el('div', null, { class: 'ie-item', 'data-ie-quote': '' });
        const info = el('div', `Simulated quote: ${quote.label}`);
        info.append(el('small', `${quote.amountTokens} ${quote.currency} (synthetic issuer) ≈ ${quote.xrpEquivalent} XRP-equivalent · expires in ${quote.expiresInSeconds}s · network fee ${quote.networkFee}`));
        const acts = el('div', null, { class: 'ie-actions' });
        acts.append(button('Approve simulated receipt', async () => {
          const r = await api('/api/infamous-economy/simulate', { session: sid, quote: quote.id, outcome: 'approve' });
          msg = r.ok && r.receipt ? `Simulated receipt ${r.receipt.id}: ${r.receipt.label} added to gameplay inventory. No tokens moved.` : 'Quote ' + String(r.error || 'failed').replace('quote_', '') + '.';
          seq++; applyState(r.state);
          quote = r.state?.openQuote || null; renderSoon();
        }), button('Simulate pending receipt', async () => {
          const r = await api('/api/infamous-economy/simulate', { session: sid, quote: quote.id, outcome: 'pending' });
          msg = r.pending ? 'Submitted. Waiting for the simulated validated receipt.' : 'Quote ' + String(r.error || 'failed').replace('quote_', '') + '.';
          seq++; applyState(r.state); quote = r.state?.openQuote || null; renderSoon();
        }, { 'data-ie-pending': '' }), button('Decline', async () => { const r = await api('/api/infamous-economy/simulate', { session: sid, quote: quote.id, outcome: 'decline' }); seq++; msg = r.ok ? 'Simulated quote declined.' : 'Could not decline.'; applyState(r.state); quote = r.state?.openQuote || null; renderSoon(); }));
        box.append(info, acts); panel.append(box);
        if (scrollToQuote) { scrollToQuote = false; setTimeout(() => box.scrollIntoView({ block: 'nearest' }), 0); }
      }
    } else if (tab === 'jobs') {
      panel.append(el('p', 'Free jobs. No entry fee. Completing a job never needs purchased gear. ' + data.rewards.note, { class: 'ie-note' }));
      for (const j of data.jobs) {
        const row = el('div', null, { class: 'ie-item' });
        const info = el('div', j.label); info.append(el('small', `${j.detail} · at least ${j.minSeconds}s · done today ${st.jobsToday[j.id] || 0}`));
        const run = st.activeRuns.find(r => r.job === j.id);
        const acts = el('div');
        if (!run) acts.append(button('Start job', async () => { const r = await api('/api/infamous-economy/jobs/start', { session: sid, job: j.id }); seq++; msg = r.ok ? j.label + ' started.' : 'Could not start.'; applyState(r.state); renderSoon(); }));
        else {
          const c = button(run.readyInSeconds > 0 ? `In progress · ${run.readyInSeconds}s` : 'Complete job', async () => {
            const r = await api('/api/infamous-economy/jobs/complete', { session: sid, run: run.run });
            msg = r.ok ? `Simulated receipt ${r.receipt.id}: ${r.receipt.label} completed. Reward reserve paused (unfunded); nothing paid.` : r.error === 'job_not_finished' ? `Keep going · ${r.readyInSeconds}s left.` : 'Could not complete.';
            seq++; applyState(r.state); renderSoon();
          });
          c.disabled = run.readyInSeconds > 0; acts.append(c);
        }
        row.append(info, acts); panel.append(row);
      }
      panel.append(el('p', `Qualified jobs today: ${st.completedToday || 0} · token rewards available: 0 (reserve paused / unfunded) · paid history: none`));
      if (st.activeRuns.some(r => r.readyInSeconds > 0) && !panel.hidden) setTimeout(() => { if (!panel.hidden && tab === 'jobs') jobsTick(); }, 5000);
    } else {
      panel.append(el('p', 'Gameplay inventory (server-saved for this browser session; not ownership).'));
      const ul = el('ul');
      const entries = Object.entries(st.inventory);
      ul.append(el('li', 'Practice baton (free starter)'));
      for (const [sku, n] of entries) ul.append(el('li', `${data.catalog.find(c => c.id === sku)?.label || sku} × ${n}`));
      panel.append(ul, el('p', 'Simulated receipts'));
      const rl = el('ul');
      if (!st.receipts.length) rl.append(el('li', 'No simulated receipts yet.'));
      for (const r of st.receipts) rl.append(el('li', r.kind === 'purchase' ? `${r.id} · ${r.label} · simulated ${r.amountTokens} ${r.currency} · preview 90% ${r.allocationPreview.issuerReturn90} / 10% ${r.allocationPreview.sameTokenAmm10} (not executed)` : `${r.id} · ${r.label} · free job · reward not paid`));
      panel.append(rl, el('p', data.creditsNote, { class: 'ie-note' }));
    }
    panel.append(status);
    if (quote && ['open', 'pending'].includes(quote.state) && !panel.hidden) {
      const wait = Math.max(1000, (quote.expiresInSeconds + 1) * 1000);
      clearTimeout(expiryTimer); expiryTimer = setTimeout(() => { if (!panel.hidden) refresh(); }, Math.min(wait, 15000));
    }
  }
  let expiryTimer = 0;
  render();
}

// Started last: init() -> session() reads SESSION_KEY, which must already be initialized.
if (Q.get('infamous-economy') === '1') init().catch(() => {});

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
#iePanel .ie-lb{margin:6px 0;padding:8px;border-radius:10px;border:1px solid #ff8b3944;background:#1a100b}
#iePanel .ie-lb h3{margin:0 0 4px;font-size:13px}
#iePanel .ie-lb-badge{display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid #ffe39a88;color:#ffe39a;font-size:12px}
#iePanel .ie-lb ol{margin:4px 0;padding-left:20px}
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

  let mainnetLine = null, mainnetLive = false, mnCurrency = 'BURN', mnFlow = null, mnAwards = [];
  const MN_KEY = 'burn.infamous-economy.mainnet.intent.v1';
  try { mnFlow = JSON.parse(localStorage.getItem(MN_KEY) || 'null'); } catch { mnFlow = null; }
  const saveMn = () => { try { if (mnFlow) localStorage.setItem(MN_KEY, JSON.stringify(mnFlow)); else localStorage.removeItem(MN_KEY); } catch {} };
  const loadAwards = async () => { const a = await api('/api/infamous-economy/mainnet/awards', { session: sid }); mnAwards = a.ok && Array.isArray(a.awards) ? a.awards : []; };
  const loadMainnet = async () => {
    const m = await api('/api/infamous-economy/mainnet');
    if (!m.ok || m.gate !== 4) return;
    // Gate 4B: live mainnet purchases only change the panel when the server reports purchases ready.
    mainnetLive = !!(m.readiness && m.readiness.purchases && !m.killSwitch?.engaged);
    if (mainnetLive) await loadAwards().catch(() => {});
    if (mainnetLive) {
      const live = Object.entries(m.assets || {}).filter(([, a]) => a.eligible).map(([s]) => s);
      mainnetLine = { state: 'live', text: 'Mainnet store live: pay with real ' + live.join(' or ') + '. 90% of each purchase is burned and 10% goes to liquidity.' };
      return;
    }
    const suspended = Object.entries(m.assets || {}).filter(([, a]) => !a.eligible).map(([s, a]) => `${s} (${(a.reasons || []).join(', ') || 'suspended'})`);
    const head = m.killSwitch?.engaged ? 'Mainnet economy halted by kill switch.' : m.state === 'partially_enabled' ? 'Mainnet economy partially enabled.' : 'Mainnet economy paused: real BURN/FUSE purchases, burns, LP locks and rewards are off.';
    mainnetLine = { state: m.killSwitch?.engaged ? 'kill_switch' : m.state, text: head + (suspended.length ? ' Suspended: ' + suspended.join('; ') + '.' : '') };
  };
  // Hourly BURN skill leaderboard (read-only). Lives inside this panel, so it never covers touch movement controls.
  let lb = null, lbAt = 0, lbLinked = false;
  const lbToken = () => { try { return localStorage.getItem('bcToken') || ''; } catch { return ''; } };
  const loadLb = async () => {
    if (Date.now() - lbAt < 15000 && lb) return;
    lbAt = Date.now();
    const tok = lbToken();
    if (tok && !lbLinked) {
      try { const l = await fetch('/api/infamous-economy/mainnet/leaderboard/link', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ session: sid }) }); lbLinked = l.ok; } catch {}
    }
    const d = await api('/api/infamous-economy/mainnet/leaderboard');
    lb = d.ok ? d : null;
  };
  const fmtLeft = secs => { const m = Math.floor(secs / 60), s2 = secs % 60; return `${m}:${String(s2).padStart(2, '0')}`; };
  function renderLeaderboard() {
    const box = el('section', null, { class: 'ie-lb', 'data-ie-leaderboard': '', 'aria-label': 'Hourly BURN skill leaderboard' });
    box.append(el('h3', '🏆 Hourly BURN skill leaderboard'));
    if (!lb) { box.append(el('p', 'Leaderboard loading…', { class: 'ie-note' })); return box; }
    if (lb.rewards?.paused) box.append(el('span', lb.rewards.badge || 'Rewards paused until funded', { class: 'ie-lb-badge', 'data-ie-lb-paused': '' }));
    const left = Math.max(0, Math.round((Date.parse(lb.hour.endsUtc) - Date.now()) / 1000));
    box.append(el('p', `Hour ends in ${fmtLeft(left)} · Hot Zone: ${lb.hotZone ? lb.hotZone.id + ' (+' + lb.hotZone.bonusPct + '%)' : '—'} · Hourly pot: ${lb.hourlyPotBurn} BURN`, { 'data-ie-lb-status': '' }));
    const ol = el('ol', null, { 'data-ie-lb-top': '' });
    const top3 = (lb.top || []).slice(0, 3);
    if (!top3.length) ol.append(el('li', 'No scores yet this hour. Finish city jobs or survive the wanted heat to climb.'));
    top3.forEach((e, i) => ol.append(el('li', `${e.player} · ${e.points} pts${lb.projectedSharesBurn ? ' · ' + ['60%', '25%', '15%'][i] : ''}${e.underReview ? ' · under review' : ''}`)));
    box.append(ol);
    if (!lbLinked) box.append(el('p', 'Sign in with your XRPL wallet (with a BURN trustline) to qualify for podium places.', { class: 'ie-note' }));
    box.append(el('p', 'Skill-based: points from city jobs, wanted-heat survival, takedowns of unique opponents and the Hot Zone. Top 3 split 60/25/15; unclaimed slices stay in the reserve.', { class: 'ie-note' }));
    const hist = (lb.history || []).slice(0, 3);
    if (hist.length) {
      box.append(el('p', 'Recent hourly podiums'));
      const ul = el('ul', null, { 'data-ie-lb-history': '' });
      for (const h of hist) ul.append(el('li', `${h.hourStartUtc.slice(5, 13).replace('T', ' ')} UTC · ` + (h.podium.length ? h.podium.map(p => `${p.place}. ${p.player} (${p.shareBurn} BURN)`).join(', ') : 'no qualified players · pot stayed in reserve')));
      box.append(ul);
    }
    return box;
  }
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

  function renderMainnetStore() {
    const cur = el('div', null, { class: 'ie-tabs', 'aria-label': 'Payment token' });
    for (const c of ['BURN', 'FUSE']) cur.append(button('Pay with ' + c, () => { mnCurrency = c; render(); }, { 'aria-pressed': String(mnCurrency === c), 'data-ie-mn-currency': c }));
    panel.append(cur, el('p', 'Real ' + mnCurrency + ' payment on XRPL mainnet. Pay the exact amount with the Destination Tag shown; the item unlocks after the payment is validated.', { class: 'ie-note' }));
    const ownedOf = sku => mnAwards.find(a => a.sku === sku)?.units || 0;
    for (const item of data.catalog.filter(c => c.store === tab)) {
      const owned = ownedOf(item.id);
      const row = el('div', null, { class: 'ie-item' });
      const info = el('div', item.label);
      info.append(el('small', `≈ ${item.xrpEquivalent} XRP-equivalent${item.kind === 'consumable' ? ` · owned ${owned}/${item.capacity}` : owned ? ' · owned' : ''}`));
      const full = item.kind === 'permanent' ? owned > 0 : owned + item.units > item.capacity;
      const b = button(full ? (item.kind === 'permanent' ? 'Owned' : 'Full') : 'Get ' + mnCurrency + ' quote', async () => {
        b.disabled = true;
        const r = await api('/api/infamous-economy/mainnet/quote', { session: sid, sku: item.id, symbol: mnCurrency });
        if (!r.ok) { msg = 'Quote unavailable: ' + String(r.reason || r.error || 'error').replace(/_/g, ' ') + '.'; b.disabled = false; renderSoon(); return; }
        const it = await api('/api/infamous-economy/mainnet/intent', { session: sid, quoteId: r.quote.id });
        if (!it.ok) { msg = 'Payment request unavailable: ' + String(it.reason || it.error || 'error').replace(/_/g, ' ') + '.'; renderSoon(); return; }
        mnFlow = { intent: it.intent, xaman: it.xaman || null, instructions: it.instructions, result: null }; saveMn(); msg = ''; seq++; scrollToQuote = true; renderSoon();
      }, { 'data-ie-mn-quote': item.id });
      b.disabled = full;
      row.append(info, b); panel.append(row);
    }
    if (mnFlow && mnFlow.intent) {
      const i = mnFlow.intent;
      const box = el('div', null, { class: 'ie-state', 'data-ie-mn-intent': i.state, 'data-ie-quote': '' });
      if (mnFlow.result?.settled) {
        const a = mnFlow.result.award;
        box.append(el('p', `Payment verified: ${a?.label || i.label} unlocked${a?.units ? ' × ' + a.units : ''}.`));
        box.append(button('Done', () => { mnFlow = null; saveMn(); render(); }));
      } else {
        box.append(el('p', `Pay exactly ${i.amountTokens} ${i.symbol} for ${i.label}.`));
        const ul = el('ul');
        ul.append(el('li', 'Destination: ' + i.destination), el('li', 'Destination Tag: ' + i.destinationTag), el('li', `Amount: ${i.amountTokens} ${i.symbol}`),
          el('li', 'Issuer: ' + i.issuer), el('li', `Expires in about ${Math.max(0, Math.ceil(((i.expiresAt || 0) - Date.now()) / 60000))} min`));
        box.append(ul);
        if (mnFlow.xaman?.deeplink && /^https:\/\/([a-z0-9-]+\.)*xa(man|mm)\.app\//.test(mnFlow.xaman.deeplink)) {
          const link = el('a', 'Sign with Xaman', { href: mnFlow.xaman.deeplink, target: '_blank', rel: 'noopener noreferrer', 'data-ie-mn-xaman': '' });
          box.append(link);
        }
        const inp = el('input', null, { type: 'text', placeholder: 'Paste payment transaction hash', 'aria-label': 'Payment transaction hash', maxlength: '64', 'data-ie-mn-hash': '', autocomplete: 'off', spellcheck: 'false' });
        inp.style.cssText = 'width:100%;box-sizing:border-box;min-height:40px;margin:6px 0;border-radius:8px;border:1px solid #ff8b3966;background:#1a100c;color:#ffe7d2;padding:6px 8px;font:inherit';
        if (mnFlow.hash) inp.value = mnFlow.hash;
        const acts = el('div', null, { class: 'ie-actions' });
        acts.append(button('Verify payment & unlock', async () => {
          const h = inp.value.trim(); mnFlow.hash = h; saveMn();
          if (!/^[0-9A-Fa-f]{64}$/.test(h)) { msg = 'Enter the 64-character transaction hash.'; renderSoon(); return; }
          const v = await api('/api/infamous-economy/mainnet/verify', { session: sid, intentId: i.id, txHash: h });
          if (v.ok && v.settled) { mnFlow.result = v; msg = ''; await loadAwards().catch(() => {}); }
          else if (v.pending) msg = 'Payment not validated yet. Wait a few seconds and verify again.';
          else if (v.quarantined) msg = 'Payment held for review: ' + String(v.reason || 'mismatch').replace(/_/g, ' ') + '. Nothing was unlocked.';
          else msg = 'Could not verify: ' + String(v.error || v.reason || 'error').replace(/_/g, ' ') + '.';
          saveMn(); seq++; renderSoon();
        }, { 'data-ie-mn-verify': '' }), button('Cancel', () => { mnFlow = null; saveMn(); msg = ''; render(); }));
        box.append(inp, acts);
      }
      panel.append(box);
      if (scrollToQuote) { scrollToQuote = false; setTimeout(() => box.scrollIntoView({ block: 'nearest' }), 0); }
    }
  }

  function render() {
    panel.textContent = '';
    const head = el('div', null, { class: 'ie-head' });
    head.append(el('h2', 'INFAMOUS · Stores & free jobs'), button('×', () => { panel.hidden = true; open.setAttribute('aria-expanded', 'false'); open.focus(); }, { class: 'ie-close', 'aria-label': 'Close INFAMOUS stores' }));
    panel.append(head, el('p', data.notice, { class: 'ie-note' }));
    // Gate 4: read-only mainnet status line (paused / kill switch / suspended assets). Adds nothing unless the status loaded.
    if (mainnetLine) panel.append(el('p', mainnetLine.text, { class: 'ie-note', 'data-ie-mainnet': mainnetLine.state, role: 'status' }));
    const tabs = el('div', null, { class: 'ie-tabs', role: 'tablist' });
    for (const s of [...data.stores, { id: 'jobs', label: 'Free city jobs', icon: '📦' }, { id: 'inventory', label: 'Inventory & receipts', icon: '🎒' }, { id: 'leaderboard', label: 'Hourly leaderboard', icon: '🏆' }])
      tabs.append(button(`${s.icon} ${s.label}`, () => { tab = s.id; render(); if (s.id === 'leaderboard') loadLb().then(() => { if (!panel.hidden) render(); }).catch(() => {}); }, { role: 'tab', 'aria-selected': String(tab === s.id) }));
    panel.append(tabs);
    const status = el('p', msg, { role: 'status' });
    const st = data.session || { inventory: {}, receipts: [], activeRuns: [], jobsToday: {} };

    if (data.stores.some(s => s.id === tab) && mainnetLive) {
      renderMainnetStore(st);
    } else if (data.stores.some(s => s.id === tab)) {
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
    } else if (tab === 'leaderboard') {
      panel.append(renderLeaderboard());
      if (!panel.hidden) setTimeout(() => { if (!panel.hidden && tab === 'leaderboard') loadLb().then(() => { if (!panel.hidden && tab === 'leaderboard') render(); }).catch(() => {}); }, 30000);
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
      if (mainnetLive) {
        panel.append(el('p', 'Mainnet purchases (verified on XRPL)'));
        const ml = el('ul', null, { 'data-ie-mn-awards': '' });
        if (!mnAwards.length) ml.append(el('li', 'No verified mainnet purchases yet.'));
        for (const a of mnAwards) ml.append(el('li', `${a.label || a.sku} × ${a.units}`));
        panel.append(ml);
      }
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

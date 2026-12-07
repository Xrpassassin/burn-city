// Optional cosmetic feed checkout, independent of the exhibition.
const API = '/api/roost-feed';
const pens = ['port', 'starboard'];
const token = () => { try { return localStorage.getItem('bcToken') || ''; } catch { return ''; } };
async function api(session, path = '', body) {
  const response = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(session ? { authorization: 'Bearer ' + session } : {}), ...(body ? {'content-type':'application/json'} : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
  });
  return { status: response.status, data: await response.json() };
}
function safeLink(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && ['xaman.app', 'xumm.app'].includes(u.host) && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
export function mountRoostFeed({ dialog, host, onServed, canServe }) {
  const controls = document.createElement('div'), msg = document.createElement('p'), link = document.createElement('a');
  controls.className = 'actions'; msg.setAttribute('role','status');
  link.textContent = 'Open in Xaman'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.hidden = true;
  host.append(controls, link, msg);
  const buttons = pens.map((pen, i) => {
    const b = document.createElement('button'); b.type = 'button';
    b.textContent = `Tip 0.05 XRP · ${i === 0 ? 'Port' : 'Starboard'}`;
    b.hidden = true;
    b.addEventListener('click', () => { if (!busy) void start(pen); });
    controls.append(b); return b;
  });
  let run = 0, timer, session = '', state = {}, busy = false;
  function stop() {
    ++run; clearTimeout(timer); link.hidden = true; link.removeAttribute('href'); busy = false;
    buttons.forEach(b => { b.disabled = false; b.hidden = true; });
  }
  function alive(n) { return n === run && dialog.open && session === token(); }
  function setBusy(value) { busy = value; buttons.forEach(b => { b.disabled = value; }); }
  async function refresh() {
    stop(); const n = run;
    session = token(); msg.textContent = '';
    try {
      const r = await api(session);
      if (!alive(n) || r.status !== 200) return;
      state = r.data;
      buttons.forEach((b,i) => {
        const pen = pens[i];
        const ready = state.uncollected?.some(o => o.pen === pen), pending = state.pending?.some(o => o.pen === pen);
        b.hidden = !state.payments && !ready && !pending;
        b.textContent = ready ? `Serve paid grain · ${pen}` : pending ? `Resume feed · ${pen}` : `Tip 0.05 XRP · ${pen}`;
      });
    } catch {}
  }
  async function collect(n, order) {
    const r = await api(session, '/collect', { order: order.id });
    if (!alive(n)) return;
    if (r.status !== 200) throw new Error('collect pending');
    if (r.data.celebrate) {
      const index = pens.indexOf(r.data.order?.pen);
      if (index >= 0) onServed(index);
    }
    await refresh();
    if (dialog.open) msg.textContent = 'Payment verified. The grain was served; the fight is unchanged.';
  }
  async function claim(n, order, count = 0) {
    if (!alive(n)) return;
    try {
      const r = await api(session, '/claim', { order: order.id });
      if (!alive(n)) return;
      if (r.status === 200 && r.data.paid) return await collect(n, r.data.order);
      if ((r.status === 202 || r.status === 503) && count < 90) {
        timer = setTimeout(() => { void claim(n, order, count + 1); }, 5000); return;
      }
      if (r.status === 410) {
        await refresh(); if (dialog.open) msg.textContent = 'That request ended. No verified payment was received.';
      } else {
        setBusy(false); msg.textContent = 'Payment not verified yet. If you signed, reopen The Roost to resume. Do not pay again.';
      }
    } catch { if (alive(n)) { setBusy(false); msg.textContent = 'Can’t verify right now. Reopen The Roost to resume.'; } }
  }
  async function start(pen) {
    if (!canServe()) { msg.textContent = 'Wait for the chickens to load. Nothing has been charged.'; return; }
    if (token() !== session) { await refresh(); return; }
    if (!session) { msg.textContent = 'Sign in with Xaman from the city menu to tip. Free feeding still works.'; return; }
    const n = ++run; clearTimeout(timer); setBusy(true); link.hidden = true;
    const paid = state.uncollected?.find(o => o.pen === pen);
    let order = state.pending?.find(o => o.pen === pen);
    try {
      if (paid) return await collect(n, paid);
      if (!order) {
        msg.textContent = 'Preparing 0.05 XRP checkout…';
        const r = await api(session, '/order', { pen });
        if (!alive(n)) return;
        if (r.status !== 200 || !r.data.order) throw new Error('checkout unavailable');
        order = r.data.order;
        state.pending = [...(state.pending || []).filter(o => o.pen !== pen), order];
      }
      const href = safeLink(order.xaman?.deeplink);
      if (href) { link.href = href; link.hidden = false; }
      msg.textContent = '0.05 XRP to the BURN City treasury, plus the network fee shown in Xaman. Cosmetic only.';
      await claim(n, order);
    } catch { if (alive(n)) { setBusy(false); msg.textContent = 'Couldn’t open checkout. Reopen The Roost to retry.'; } }
  }
  dialog.addEventListener('close', stop);
  return { refresh };
}

import { MOONWALK } from './emote-core.mjs';
import { WARDROBE, OWNER_LOOK, wardrobeItem } from './wardrobe-catalog.mjs';
import { login, refreshWardrobe, rememberWardrobe, wardrobeRequest } from './wardrobe-state.mjs';
import { openEstateXamanSignIn } from './estates-xaman-signin.mjs';

function walletLink(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && /(^|\.)(xumm\.app|xaman\.app)$/i.test(url.hostname) ? url.href : '';
  } catch { return ''; }
}
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text || '' });
const button = (text, click) => {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', click);
  return node;
};

export async function openWardrobe() {
  if (document.getElementById('bcWardrobe')) return;
  const dialog = el('dialog');
  dialog.id = 'bcWardrobe';
  const header = el('header'), title = el('h2', 'Wardrobe'), status = el('p');
  title.id = 'wardrobeTitle';
  dialog.setAttribute('aria-labelledby', title.id);
  status.setAttribute('role', 'status');
  const list = el('div'), checkout = el('div');
  list.className = 'wardrobe-list';
  checkout.className = 'wardrobe-checkout';
  header.append(title, button('Close', () => dialog.close()));
  dialog.append(header, status, list, checkout);
  document.body.append(dialog);
  dialog.showModal();
  let state, busy = false, run = 0;
  const say = message => { status.textContent = message; };
  dialog.addEventListener('close', () => { ++run; dialog.remove(); });
  const valid = (job, auth) => dialog.open && job === run && auth.token === login().token;
  function render() {
    list.replaceChildren();
    if (!state.signedIn) {
      list.append(button('Sign in with Xaman', async () => {
        dialog.close();
        const signed = await openEstateXamanSignIn({ purpose: 'open your BURN City wardrobe' }).catch(() => null);
        if (signed) void openWardrobe();
      }));
    }
    for (const look of state.owned.includes(OWNER_LOOK.id) ? [...WARDROBE, OWNER_LOOK] : WARDROBE) {
      const row = el('div'), owned = state.owned.includes(look.id);
      const active = look.id === state.selected;
      const action = active ? 'Equipped' : owned ? 'Equip' : 'Unlock · 2 XRP';
      const pick = button(action, () => { void choose(look, owned); });
      pick.disabled = busy || active || !state.signedIn || (!owned && !state.payments);
      pick.setAttribute('aria-label', action + ' ' + look.label);
      row.append(el('span', look.label), pick);
      list.append(row);
    }
    const row = el('div'), owned = state.emotes?.includes(MOONWALK.id);
    const play = button(owned ? 'Play' : 'Unlock · 0.5 XRP', () => { void choose(MOONWALK, owned, true); });
    play.disabled = busy || !state.signedIn || (!owned && !state.payments);
    play.setAttribute('aria-label', (owned ? 'Play ' : 'Unlock ') + MOONWALK.label);
    row.append(el('span', 'Moonwalk emote'), play);
    list.append(row);
  }
  async function choose(look, owned, emote = false) {
    if (busy) return;
    const job = ++run, auth = login();
    busy = true;
    checkout.replaceChildren();
    render();
    try {
      if (!owned) {
        const price = emote ? '0.5' : '2';
        say('Preparing a ' + price + ' XRP checkout…');
        const quote = await wardrobeRequest('/buy', { item: emote ? look.item : wardrobeItem(look.id) }, auth);
        if (!valid(job, auth)) return;
        if (quote.error !== 'already_owned') {
          const href = walletLink(quote.xaman?.deeplink), qr = walletLink(quote.xaman?.qr);
          if (!quote.sid || !href) throw new Error('Xaman checkout is unavailable. Try again.');
          const link = el('a', 'Open Xaman');
          Object.assign(link, { href, target: '_blank', rel: 'noopener noreferrer' });
          checkout.append(link);
          if (qr) {
            const img = el('img');
            Object.assign(img, { src: qr, alt: 'Xaman checkout QR code', width: 180, height: 180 });
            checkout.append(img);
          }
          say('Approve the ' + price + ' XRP payment in Xaman to unlock ' + look.label + '.');
          let paid = false;
          for (let i = 0; i < 120 && valid(job, auth); i++) {
            await new Promise(resolve => setTimeout(resolve, 4500));
            if (!valid(job, auth)) return;
            const result = await wardrobeRequest('/verify', { sid: quote.sid }, auth)
              .catch(() => null);
            if (result?.ok) { paid = true; break; }
            if (result?.reason && !['no_tx', 'tx_not_found', 'not_validated_yet'].includes(result.reason))
              throw new Error('Payment could not be verified. Check Xaman before retrying.');
          }
          if (!paid) throw new Error('Still waiting for verification. Reopen the wardrobe to check again.');
        }
      }
      if (!valid(job, auth)) return;
      if (emote) {
        await wardrobeRequest('/emote', {}, auth);
        if (!valid(job, auth)) return;
        dialog.close();
        dispatchEvent(new Event('bc-moonwalk'));
        return;
      }
      state = await wardrobeRequest('/equip', { model: look.id }, auth);
      if (!valid(job, auth)) return;
      rememberWardrobe(state, auth);
      checkout.replaceChildren();
      say(look.label + ' equipped.');
    } catch (error) {
      if (valid(job, auth)) say(error.message || 'Wardrobe unavailable.');
    } finally {
      if (valid(job, auth)) { busy = false; render(); }
    }
  }
  say('Loading your wardrobe…');
  try {
    state = await refreshWardrobe();
    if (!dialog.open) return;
    say(state.exempt ? 'All skins unlocked through your free City jetpack.' : 'Character skins for BURN City.');
    render();
  } catch { if (dialog.open) say('Could not load the wardrobe. Close it and try again.'); }
}

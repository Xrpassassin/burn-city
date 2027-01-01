import { MOONWALK } from './emote-core.mjs';
import { WARDROBE, OWNER_LOOK, FREE_HUMAN_LOOKS, HUMAN_BODIES, HUMAN_SKIN_TONES, freeHumanLook, freeWolfLook, selectableLook, wardrobeItem } from './wardrobe-catalog.mjs';
import { equipGuestHuman, getWardrobeModel, login, refreshWardrobe, rememberWardrobe, wardrobeRequest } from './wardrobe-state.mjs';
import { openEstateXamanSignIn } from './estates-xaman-signin.mjs';
import { wardrobePreview } from './wardrobe-preview.mjs';
import { companionStatus, refreshCompanion, setCompanion } from './raccoon-companion.mjs';
import { chickenStatus, refreshChicken, setChicken } from './chicken-companion.mjs';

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
  const list = el('div'), checkout = el('div'), basics = el('fieldset');
  const layout=el('div'), previewPanel=el('section'), panel=el('div'), stage=el('div'), canvas=el('canvas'), previewStatus=el('p'), turnBar=el('div');
  layout.className='wardrobe-layout';previewPanel.className='wardrobe-preview';panel.className='wardrobe-controls';
  stage.className='wardrobe-stage';stage.setAttribute('aria-busy','true');
  canvas.hidden=true;canvas.setAttribute('role','img');stage.append(canvas);
  previewStatus.className='wardrobe-preview-name';previewStatus.setAttribute('role','status');previewStatus.textContent='Loading character…';
  const previewNote=el('p','Preview only until you choose Equip.');previewNote.className='wardrobe-preview-note';
  turnBar.className='wardrobe-turn';
  const left=button('↶',()=>preview.turn(-Math.PI/6)),right=button('↷',()=>preview.turn(Math.PI/6));
  let faceView=false;
  const zoom=button('Face view',()=>{faceView=!faceView;zoom.textContent=faceView?'Full body':'Face view';preview.zoom(faceView);});
  zoom.className='wardrobe-zoom';stage.title='Drag to rotate the model';
  left.setAttribute('aria-label','Rotate character left');right.setAttribute('aria-label','Rotate character right');left.disabled=right.disabled=zoom.disabled=true;
  turnBar.append(left,zoom,right);
  previewPanel.append(stage,previewStatus,turnBar,previewNote);
  const canInspect=()=>window.__canInspectBurnedKnight?.()===true;
  const inspectNft=button('Inspect selected Firekeeper',()=>{
    if(!canInspect()||!preview?.inspectFirekeeper())return;
    inspecting=true;previewEdited=true;previewLook=null;faceView=false;zoom.textContent='Face view';
    inspectNft.setAttribute('aria-pressed','true');
    previewNote.textContent='Selected NFT · inspection only';
    for(const b of list.querySelectorAll('[aria-pressed]'))if(b.getAttribute('aria-label')?.startsWith('Preview '))b.setAttribute('aria-pressed','false');
  });
  inspectNft.className='wardrobe-nft-inspect';inspectNft.hidden=true;inspectNft.setAttribute('aria-pressed','false');
  panel.append(inspectNft,basics,list,checkout);layout.append(previewPanel,panel);
  let preview, previewLook=null, previewEdited=false, inspecting=false;
  function refreshInspection(){
    const eligible=canInspect();inspectNft.hidden=!eligible;
    if(!eligible&&inspecting){preview.cancelInspection();showLook(selectableLook(getWardrobeModel())||chosenHuman(),true);}
  }
  function showLook(look, manual=false){
    if(!look)return;
    if(manual)previewEdited=true;
    inspecting=false;inspectNft.setAttribute('aria-pressed','false');previewLook=look;
    previewNote.textContent=look.id===getWardrobeModel()?'Currently equipped.':'Preview only until you choose Equip.';
    preview?.select(look);
  }
  let drag=null;
  stage.addEventListener('pointerdown',e=>{if(!canvas.hidden){drag={id:e.pointerId,x:e.clientX};stage.setPointerCapture(e.pointerId);e.preventDefault();}});
  stage.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){preview.turn((e.clientX-drag.x)*.012);drag.x=e.clientX;}});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,()=>{drag=null;});
  basics.className = 'wardrobe-basics';
  const select = (label, choices) => {
    const wrapper = el('label', label), input = el('select');
    for (const [value, text] of choices) {
      const option = el('option', text);
      option.value = value;
      input.append(option);
    }
    wrapper.append(input);
    basics.append(wrapper);
    return input;
  };
  basics.append(el('legend', 'Free human appearance'));
  const body = select('Body style', Object.entries(HUMAN_BODIES));
  const tone = select('Skin tone', HUMAN_SKIN_TONES.map((name, i) => [String(i), name]));
  let edited = false;
  const loadBasicSelection = () => {
    const look = freeHumanLook(getWardrobeModel());
    if (look) { body.value = look.sex; tone.value = String(look.skin); }
  };
  loadBasicSelection();
  const chosenHuman = () => FREE_HUMAN_LOOKS.find(look => look.sex === body.value && look.skin === Number(tone.value));
  const apply = button('Equip free look', () => {
    const look = chosenHuman();
    if (!look) return;
    if (state?.signedIn) void choose(look, true);
    else if (equipGuestHuman(look.id)) { say(look.label + ' equipped.'); showLook(look,true); render(); }
  });
  basics.append(apply);
  const changed = () => { edited = true; showLook(chosenHuman(),true); render(); };
  body.addEventListener('change', changed);
  tone.addEventListener('change', changed);
  list.className = 'wardrobe-list';
  checkout.className = 'wardrobe-checkout';
  header.append(title, button('Close', () => dialog.close()));
  dialog.append(header, status, layout);
  document.body.append(dialog);
  dialog.showModal();
  preview=wardrobePreview({renderer:window.__city?.R,canvas,stage,status:previewStatus,controls:[left,zoom,right],canInspectFirekeeper:canInspect});
  showLook(selectableLook(getWardrobeModel())||chosenHuman());
  refreshInspection();
  const inspectionTimer=setInterval(refreshInspection,250);
  addEventListener('bc-nft',refreshInspection);
  // The settings dialog closes before this native modal opens. Prevent
  // gameplay shortcuts/movement leaking through its appearance controls.
  const previousLock=window.__exploreLock, ownsLock=()=>dialog.open||!!previousLock?.();
  window.__exploreLock=ownsLock;
  for(const k of Object.keys(window.__city?.input?.keys||{}))window.__city.input.keys[k]=0;
  for(const type of ['keydown','keypress','keyup'])dialog.addEventListener(type,e=>e.stopPropagation());
  let state, busy = false, run = 0;
  const say = message => { status.textContent = message; };
  dialog.addEventListener('close', () => {
    ++run;clearInterval(inspectionTimer);removeEventListener('bc-nft',refreshInspection);preview?.dispose();
    if(window.__exploreLock===ownsLock)window.__exploreLock=previousLock;
    if(dialog.contains(document.activeElement))document.activeElement.blur();
    dialog.remove();
  });
  const valid = (job, auth) => dialog.open && job === run && auth.token === login().token;
  function renderBasics() {
    const auth = login();
    const active = chosenHuman()?.id === getWardrobeModel();
    apply.textContent = active ? 'Equipped' : 'Equip free look';
    apply.disabled = busy || active || Boolean(auth.token && auth.account && !state?.signedIn);
    body.disabled = tone.disabled = busy;
  }
  function render() {
    renderBasics();
    list.replaceChildren();
    if (!state) return;
    if (!state.signedIn) {
      list.append(button('Sign in with Xaman for premium items', async () => {
        dialog.close();
        const signed = await openEstateXamanSignIn({ purpose: 'open your BURN City wardrobe' }).catch(() => null);
        if (signed) void openWardrobe();
      }));
    }
    for (const look of state.owned.includes(OWNER_LOOK.id) ? [...WARDROBE, OWNER_LOOK] : WARDROBE) {
      if (freeHumanLook(look.id)) continue;
      const row = el('div'), freeWolf = Boolean(freeWolfLook(look.id)), owned = freeWolf || state.owned.includes(look.id);
      const active = look.id === getWardrobeModel();
      const action = active ? 'Equipped' : owned ? (freeWolf ? 'Equip · Free' : 'Equip') : 'Unlock · 2 XRP';
      const pick = button(action, () => { if (freeWolf && !state.signedIn) { if (equipGuestHuman(look.id)) { say(look.label + ' equipped.'); showLook(look); render(); } return; } void choose(look, owned); });
      pick.disabled = busy || active || (!state.signedIn && !freeWolf) || (!owned && !state.payments);
      pick.setAttribute('aria-label', action + ' ' + look.label);
      const actions=el('div'), inspect=button('Preview',()=>{showLook(look,true);for(const b of list.querySelectorAll('[aria-pressed]'))b.setAttribute('aria-pressed',String(b===inspect));});
      actions.className='wardrobe-actions';
      inspect.setAttribute('aria-label','Preview '+look.label);
      inspect.setAttribute('aria-pressed',String(previewLook?.id===look.id));
      inspect.disabled=busy;
      actions.append(inspect,pick);
      row.append(el('span', look.label), actions);
      list.append(row);
    }
    const row = el('div'), owned = state.emotes?.includes(MOONWALK.id);
    const play = button(owned ? 'Play' : 'Unlock · 0.5 XRP', () => { void choose(MOONWALK, owned, true); });
    play.disabled = busy || !state.signedIn || (!owned && !state.payments);
    play.setAttribute('aria-label', (owned ? 'Play ' : 'Unlock ') + MOONWALK.label);
    row.append(el('span', 'Moonwalk emote'), play);
    list.append(row);
    // Optional Raccoon Companion: free for verified RACC NFT holders, never a purchase.
    {
      const cs = companionStatus();
      const row = el('div'); row.className = 'wardrobe-companion'; row.dataset.raccCompanion = cs.holder ? (cs.on ? 'on' : 'off') : 'locked';
      const text = el('span', 'Raccoon Companion');
      const note = el('small', cs.holder ? 'Follows you around the city. Free for RACC NFT holders.' : cs.signedIn ? 'Hold a RACC NFT to unlock' : 'Sign in with a wallet that holds a RACC NFT to unlock');
      note.className = 'wardrobe-companion-note'; note.style.cssText = 'display:block;opacity:.75;font-size:12px';
      text.append(note);
      const label = !cs.holder ? '🔒 Locked' : cs.on ? 'On · turn off' : 'Off · turn on';
      const toggle = button(label, async () => {
        if (!companionStatus().holder) return;
        toggle.disabled = true;
        const next = !companionStatus().on;
        await setCompanion(next);
        if (!dialog.open) return;
        const after = companionStatus();
        say(after.on ? 'Raccoon Companion is following you.' : after.holder ? 'Raccoon Companion turned off.' : 'Hold a RACC NFT to unlock the Raccoon Companion.');
        render();
      });
      toggle.disabled = busy || !cs.holder;
      toggle.setAttribute('aria-pressed', String(cs.holder && cs.on));
      toggle.setAttribute('aria-label', cs.holder ? (cs.on ? 'Turn off Raccoon Companion' : 'Turn on Raccoon Companion') : 'Raccoon Companion locked. Hold a RACC NFT to unlock');
      row.append(text, toggle);
      list.append(row);
    }
    // Optional Chicken Companion: free for players who own a Chicken Run / Roost chicken, never a purchase.
    {
      const cs = chickenStatus();
      const row = el('div'); row.className = 'wardrobe-companion'; row.dataset.chickenCompanion = cs.owner ? (cs.on ? 'on' : 'off') : 'locked';
      const text = el('span', 'Chicken Companion');
      const flock = cs.count > 1 ? ` Your flock of ${cs.count} follows you.` : '';
      const note = el('small', cs.owner ? 'Follows you around the city. Free for Chicken Run chicken owners.' + flock : cs.signedIn ? 'Own a chicken from Chicken Run (The Roost) to unlock' : 'Sign in with a wallet that owns a Chicken Run chicken to unlock');
      note.className = 'wardrobe-companion-note'; note.style.cssText = 'display:block;opacity:.75;font-size:12px';
      text.append(note);
      const label = !cs.owner ? '🔒 Locked' : cs.on ? 'On · turn off' : 'Off · turn on';
      const toggle = button(label, async () => {
        if (!chickenStatus().owner) return;
        toggle.disabled = true;
        const next = !chickenStatus().on;
        await setChicken(next);
        if (!dialog.open) return;
        const after = chickenStatus();
        say(after.on ? (after.count > 1 ? 'Your Chicken Run flock is following you.' : 'Your Chicken Run chicken is following you.') : after.owner ? 'Chicken Companion turned off.' : 'Own a chicken from Chicken Run to unlock the Chicken Companion.');
        render();
      });
      toggle.disabled = busy || !cs.owner;
      toggle.setAttribute('aria-pressed', String(cs.owner && cs.on));
      toggle.setAttribute('aria-label', cs.owner ? (cs.on ? 'Turn off Chicken Companion' : 'Turn on Chicken Companion') : 'Chicken Companion locked. Own a chicken from Chicken Run to unlock');
      row.append(text, toggle);
      list.append(row);
    }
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
      showLook(look);
    } catch (error) {
      if (valid(job, auth)) say(error.message || 'Wardrobe unavailable.');
    } finally {
      if (valid(job, auth)) { busy = false; render(); }
    }
  }
  renderBasics();
  say('Loading premium items…');
  void refreshCompanion().then(() => { if (dialog.open) render(); });
  void refreshChicken().then(() => { if (dialog.open) render(); });
  try {
    state = await refreshWardrobe();
    if (!dialog.open) return;
    if (!edited) loadBasicSelection();
    if (!previewEdited) showLook(selectableLook(getWardrobeModel())||chosenHuman());
    say(state.exempt ? 'Premium skins unlocked through your free City jetpack.' : 'Basic looks are free. Premium skins and emotes are separate.');
    render();
  } catch { if (dialog.open) say('Could not load account items. Close and reopen to retry.'); }
}

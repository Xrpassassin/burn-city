import { mountShipment } from './last-crate-scene.mjs';
import { BACKGROUNDS, OUTCOMES, SAVE_KEY, commitCheckpoint, dockChiefLine, readCheckpoint } from './last-crate-core.mjs';

const INTRO = 'Burn Port has lost contact with a courier carrying emergency medicine. Follow the flight to Burn Station. Two people on the pad need that crate for different reasons.';
const PAD = 'Hangar deck · medicine transfer';
const isDocked = flight => flight.stage === 'bst-inside';
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};

export function installLastCrate({ getFlight, getStation }) {
  if (document.getElementById('fwCrateOpen')) return;
  let storage;
  try { storage = window.localStorage; } catch { storage = null; }
  const read = () => readCheckpoint(storage);
  const launchButton = el('button', 'The Final Shipment');
  launchButton.type = 'button';
  launchButton.id = 'fwCrateOpen';
  launchButton.setAttribute('aria-haspopup', 'dialog');
  launchButton.hidden = true;
  const hudLabel = el('span', 'The Final Shipment');
  hudLabel.className = 'fwCrateHudLabel';
  const hudObjective = el('strong');
  launchButton.replaceChildren(hudLabel, hudObjective);
  const hudAnnouncement = el('p');
  hudAnnouncement.id = 'fwCrateAnnouncement';
  hudAnnouncement.setAttribute('role', 'status');
  hudAnnouncement.setAttribute('aria-atomic', 'true');
  const dialog = el('dialog');
  dialog.id = 'fwCrate';
  dialog.setAttribute('aria-labelledby', 'fwCrateTitle');
  const header = el('header');
  const heading = el('h2', 'The Final Shipment');
  heading.id = 'fwCrateTitle';
  const label = el('p', 'THE FAR WAKE / COURIER LOG');
  label.className = 'fwCrateEyebrow';
  const close = el('button', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  header.append(heading, close);
  const meta = el('p');
  meta.className = 'fwCrateMeta';
  const notice = el('p');
  notice.setAttribute('role', 'status');
  const body = el('section');
  dialog.append(label, header, meta, notice, body);
  document.body.append(launchButton, hudAnnouncement, dialog);
  const style = el('link');
  style.rel = 'stylesheet';
  style.href = new URL('../last-crate.css', import.meta.url).href;
  document.head.append(style);
  let busy = false, blocked = false, signature = '', message = '';
  let scene = null, sceneKey = '', seen = getFlight(), armed = null;
  const deck = () => getStation()?.shipmentDeck();
  const canDeliver = () => isDocked(current()) && deck()?.near === true;
  function syncScene(state, animate = false) {
    const station = getStation(), placement = station?.shipmentDeck();
    const key = placement && ['pad', 'complete'].includes(state?.step) ? state.recipient || 'waiting' : '';
    if (key === sceneKey) return;
    scene?.(); scene = null; sceneKey = key;
    if (key) scene = mountShipment({ parent: station.root, layer: station.layer, floorY: placement.floorY,
      recipient: state.recipient, animate: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches });
  }
  const current = () => getFlight();
  const button = (label, onClick) => {
    const b = el('button', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  async function save(event, quiet = false) {
    if (busy) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    try {
      const guard = event.type === 'deliver' ? canDeliver : event.type === 'enter-outpost' ? () => isDocked(current()) : event.type === 'clear' || event.type === 'arrive-orbit' ? () => current().stage === 'space' : () => true;
      const ok = await commitCheckpoint(storage, navigator.locks, event, guard);
      if (ok && event.type === 'deliver') {
        if (dialog.open) dialog.close();
        syncScene(read().state, true);
      }
      message = ok || quiet ? '' : 'That step is no longer available here, or it was already saved.';
    } catch {
      blocked = true;
      message = 'The opening could not save in this browser. No choice was committed.';
    } finally {
      busy = false;
      dialog.removeAttribute('aria-busy');
      render(true);
    }
  }

  function render(force = false) {
    const { state: s, reason } = read();
    const next = current();
    const location = isDocked(next) ? 'pad' : next.stage === 'space' ? 'orbit' : next.stage === 'parked' ? 'city' : 'transition';
    const key = JSON.stringify([s, reason, message, location, canDeliver(), armed]);
    if (!force && key === signature) return;
    signature = key;
    meta.textContent = s ? [s.callsign, BACKGROUNDS[s.background].name, s.ship.toUpperCase()].join(' · ') : 'BURN CITY / DEPARTURE';
    notice.textContent = message || reason;
    launchButton.dataset.location = location;
    const objective = s?.step === 'complete' ? ''
      : location === 'transition' || !s ? ''
      : location === 'city' ? (s.step === 'port' ? 'Reach orbit' : 'Return to orbit')
      : location === 'orbit' ? (s.step === 'orbit' ? 'Hail Burn Station' : 'Dock at Burn Station')
      : s.step === 'orbit' ? 'Return to orbit to hail'
      : s.step === 'pad' ? (canDeliver() ? 'Choose a recipient' : 'Find the lit hatches') : '';
    const hudTitle = location === 'pad' || s?.step === 'complete' ? 'Courier log' : 'The Final Shipment';
    const hudText = s?.step === 'complete' ? 'Delivery logged' : objective;
    if (hudLabel.textContent !== hudTitle) hudLabel.textContent = hudTitle;
    if (hudObjective.textContent !== hudText) hudObjective.textContent = hudText;
    if (hudAnnouncement.textContent !== hudText) hudAnnouncement.textContent = hudText;
    launchButton.dataset.tracking = objective ? 'active' : 'idle';
    if (s?.step === 'complete') launchButton.dataset.tracking = 'complete';
    launchButton.dataset.checkpoint = s?.step ?? 'new';
    if (!dialog.open) return;
    const within = body.contains(document.activeElement);
    body.replaceChildren();
    if (!s) {
      body.append(el('p', INTRO));
      const form = el('form');
      const name = el('label', 'Callsign');
      const input = el('input');
      input.name = 'callsign';
      input.required = true;
      input.maxLength = 24;
      input.autocomplete = 'off';
      input.placeholder = 'e.g. Rook';
      name.append(input);
      const bg = el('label', 'Background');
      const select = el('select');
      select.name = 'background';
      for (const [key, value] of Object.entries(BACKGROUNDS)) {
        const option = el('option', value.name);
        option.value = key;
        select.append(option);
      }
      bg.append(select);
      const go = el('button', 'Accept the courier job');
      go.type = 'submit';
      form.addEventListener('submit', e => {
        e.preventDefault();
        save({ type: 'create', callsign: input.value, background: select.value, ship: current().ship });
      });
      form.append(name, bg, go);
      body.append(form);
    } else if (s.step === 'complete') {
      body.append(el('h3', 'Delivery logged'), el('p', OUTCOMES[s.recipient].reply));
    } else if (location === 'city' || location === 'transition' || s.step === 'port') {
      body.append(el('h3', s.step === 'port' ? 'Report to the flight line' : 'Return to Burn Station'));
      body.append(el('p', location === 'transition' ? 'Flight transition in progress. The log updates when you reach orbit.' : 'Board your ship from the airport, or open Games → The Far Wake. Fly into orbit to continue.'));
    } else if (s.step === 'orbit') {
      const role = BACKGROUNDS[s.background];
      body.append(el('h3', 'Emergency approach clearance'), el('p', role.line));
      if (location === 'orbit') body.append(button(role.action, () => {
        if (current().stage === 'space') save({ type: 'clear' });
      }));
      else body.append(el('p', 'Return to open space to request approach clearance.'));
    } else if (location !== 'pad' || s.step === 'cleared') {
      body.append(el('h3', 'Deliver the medicine'), el('p', 'Set Burn Station as your waypoint. Dock and choose Enter Burn Station.'), el('p', 'Look for the two lit hatches on the hangar deck.'));
    } else {
      body.append(el('h3', 'Who gets the shipment?'), el('p', PAD));
      if (!canDeliver()) {
        armed = null;
        body.append(el('p', 'Return to the marked hatches on the hangar deck to hand it over.'));
      } else {
        const group = el('fieldset');
        group.append(el('legend', 'Choose where the medicine goes'));
        for (const [recipient, outcome] of Object.entries(OUTCOMES)) {
          const row = el('label');
          row.className = 'fwCrateChoice';
          const input = el('input');
          input.type = 'radio'; input.name = 'shipment'; input.value = recipient;
          input.checked = armed === recipient;
          const copy = el('span');
          copy.append(el('strong', outcome.name), el('small', outcome.cost));
          row.append(input, copy); group.append(row);
          input.addEventListener('change', () => { armed = recipient; confirm.disabled = false; });
        }
        const confirm = button('Confirm handoff', () => {
          if (armed && canDeliver()) void save({ type: 'deliver', recipient: armed });
        });
        confirm.className = 'fwCratePrimary';
        confirm.disabled = !armed;
        body.append(group, el('p', 'You can only send the shipment once.'), confirm);
      }
    }
    if (within) (body.querySelector('input,button,select') || close).focus();
  }

  function observe() {
    if (!document.querySelector('#loader.done')) return;
    launchButton.hidden = false;
    const now = current();
    if (!busy && !blocked) {
      const { state } = read();
      if (state?.step === 'port' && now.stage === 'space') {
        void save({ type: 'arrive-orbit', ship: now.ship }, true);
      } else if (state?.step === 'cleared' && isDocked(now)) {
        void save({ type: 'enter-outpost' }, true);
      }
    }
    if (seen.stage !== now.stage && dialog.open) dialog.close();
    const { state } = read();
    syncScene(state);
    render();
    seen = now;
  }
  const show = () => { blocked = false; if (!dialog.open) dialog.showModal(); render(true); };
  launchButton.addEventListener('click', show);
  window.addEventListener('storage', e => { if (e.key === SAVE_KEY) render(); });
  // Panel owns its keys while open. Don't let a letter or Enter also steer
  // the ship. Escape is left to the native dialog's cancel behavior.
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => { armed = null; if (!dialog.open && !launchButton.hidden) launchButton.focus(); });
  let interval;
  function resume() { if (!interval) { interval = setInterval(observe, 450); observe(); } }
  window.addEventListener('pagehide', () => { clearInterval(interval); interval = null; scene?.(); scene = null; sceneKey = ''; });
  window.addEventListener('pageshow', resume);
  resume();
  return () => dockChiefLine(storage);
}

import { BACKGROUNDS, OUTCOMES, SAVE_KEY, commitCheckpoint, readCheckpoint } from './last-crate-core.mjs';

const INTRO = 'Burn Port has lost contact with a courier carrying emergency medicine. Follow the flight to Burn Station. Two people on the pad need that crate for different reasons.';
const STATION = 'Burn Station is the outpost stand-in for this pilot.';
const isDocked = flight => flight.stage === 'bst-inside';
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};

export function installLastCrate({ getFlight }) {
  if (document.getElementById('fwCrateOpen')) return;
  let storage;
  try { storage = window.localStorage; } catch { storage = null; }
  const read = () => readCheckpoint(storage);
  const launchButton = el('button', 'The Last Crate');
  launchButton.type = 'button';
  launchButton.id = 'fwCrateOpen';
  launchButton.setAttribute('aria-haspopup', 'dialog');
  launchButton.hidden = true;
  const dialog = el('dialog');
  dialog.id = 'fwCrate';
  dialog.setAttribute('aria-labelledby', 'fwCrateTitle');
  const header = el('header');
  const heading = el('h2', 'The Last Crate');
  heading.id = 'fwCrateTitle';
  const label = el('p', 'THE FAR WAKE / OPENING PILOT');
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
  document.body.append(launchButton, dialog);
  const style = el('link');
  style.rel = 'stylesheet';
  style.href = new URL('../last-crate.css', import.meta.url).href;
  document.head.append(style);
  let busy = false, blocked = false, signature = '', message = '';
  let seen = getFlight();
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
      const ok = await commitCheckpoint(storage, navigator.locks, event);
      message = ok || quiet ? '' : 'That step is already saved, or the callsign is not valid.';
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
    const key = JSON.stringify([s, reason, message, location]);
    if (!force && key === signature) return;
    signature = key;
    meta.textContent = s ? [s.callsign, BACKGROUNDS[s.background].name, s.ship.toUpperCase()].join(' · ') : 'BURN CITY / DEPARTURE';
    notice.textContent = message || reason;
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
      body.append(el('p', location === 'transition' ? 'Flight transition in progress. The log updates when you reach orbit.' : 'Board your ship from the airport, or open Games → Space RPG. Fly into orbit to continue.'));
    } else if (s.step === 'orbit') {
      const role = BACKGROUNDS[s.background];
      body.append(el('h3', 'Emergency approach clearance'), el('p', role.line));
      if (location === 'orbit') body.append(button(role.action, () => {
        if (current().stage === 'space') save({ type: 'clear' });
      }));
      else body.append(el('p', 'Return to open space to request approach clearance.'));
    } else if (location !== 'pad' || s.step === 'cleared') {
      body.append(el('h3', 'Deliver the medicine'), el('p', 'Set Burn Station as your waypoint. Dock and choose Enter Burn Station to meet both recipients.'), el('p', STATION));
    } else {
      body.append(el('h3', 'Who gets the crate first?'), el('p', STATION));
      for (const [recipient, outcome] of Object.entries(OUTCOMES)) {
        const row = el('div');
        row.className = 'fwCrateChoice';
        row.append(el('p', outcome.cost), button(outcome.name, () => {
          if (isDocked(current())) save({ type: 'deliver', recipient });
        }));
        body.append(row);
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
    if (seen.stage !== now.stage) render();
    seen = now;
  }
  const show = () => { blocked = false; if (!dialog.open) dialog.showModal(); render(true); };
  launchButton.addEventListener('click', show);
  window.addEventListener('storage', e => { if (e.key === SAVE_KEY) render(); });
  // Panel owns its keys while open. Don't let a letter or Enter also steer
  // the ship. Escape is left to the native dialog's cancel behavior.
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => launchButton.focus());
  let interval;
  function resume() { if (!interval) { interval = setInterval(observe, 450); observe(); } }
  window.addEventListener('pagehide', () => { clearInterval(interval); interval = null; });
  window.addEventListener('pageshow', resume);
  resume();
}

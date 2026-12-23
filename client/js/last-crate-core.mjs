// Local prototype only: this key is deliberately outside cloud progress sync.
export const SAVE_KEY = 'far-wake.last-crate.v1';
export const LOCK = SAVE_KEY + '.write';
export const BACKGROUNDS = Object.freeze({
  dockhand: { name: 'Dockhand', action: 'Call the freight dispatcher', line: 'I know who’s on the night shift. Put me through to freight.' },
  clinic: { name: 'Clinic Volunteer', action: 'Hail on the clinic channel', line: 'Clinic volunteer on approach. I’m requesting emergency clearance.' },
});
export const OUTCOMES = Object.freeze({
  medic: { name: 'Hand it to the outpost medic', cost: 'Treat the people waiting here. The shuttle leaves without this crate.', reply: '“Intake is open. Bring them in.” The clinic boards go green. The cold-route manifest stays empty.' },
  runner: { name: 'Hand it to the shuttle runner', cost: 'Supply several clinics on the cold route. The patients here will have to wait.', reply: '“Cold cargo received. Seal the lock.” The shuttle’s launch board goes green. At the clinic, the waiting list stays pinned up.' },
});
const CHIEF_LINES = Object.freeze({
  medic: 'Clinic opened before shift change. Three patients went home. Outer relay’s still waiting on its crate.',
  runner: 'Cold shuttle made all three relays. Our clinic had to turn people away until the next shipment.',
});

// Snapshot once at station entry. It’s a private story reaction, not a faction write.
export function dockChiefLine(storage) {
  const { state } = readCheckpoint(storage);
  return state?.step === 'complete' ? CHIEF_LINES[state.recipient] : null;
}

const stages = ['port', 'orbit', 'cleared', 'pad', 'complete'];
const callsignOf = value => typeof value === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u.test(value.trim()) ? value.trim() : null;
const hullOf = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,23}$/.test(value) ? value : null;
const own = (map, value) => typeof value === 'string' && Object.hasOwn(map, value);

export function readCheckpoint(storage) {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (raw === null) return { state: null, reason: '' };
    const s = JSON.parse(raw);
    const callsign = callsignOf(s?.callsign);
    if (s?.version !== 1 || !callsign || !own(BACKGROUNDS, s.background) || !stages.includes(s.step)
        || !hullOf(s.ship) || (s.step === 'complete' ? !own(OUTCOMES, s.recipient) : s.recipient !== null)) {
      return { state: null, reason: 'This opening save is incompatible. Starting again will replace it.' };
    }
    return { state: { version: 1, callsign, background: s.background, ship: s.ship, step: s.step, recipient: s.recipient }, reason: '' };
  } catch (error) {
    return { state: null, reason: error instanceof SyntaxError
      ? 'This opening save is damaged. Starting again will replace it.'
      : 'The browser couldn’t read this opening save.' };
  }
}

export function nextCheckpoint(s, event) {
  if (!s) {
    if (event.type !== 'create' || !own(BACKGROUNDS, event.background)) return null;
    const callsign = callsignOf(event.callsign), ship = hullOf(event.ship);
    return callsign && ship ? { version: 1, callsign, background: event.background, ship, step: 'port', recipient: null } : null;
  }
  if (s.step === 'port' && event.type === 'arrive-orbit') {
    const ship = hullOf(event.ship);
    if (ship) return { ...s, ship, step: 'orbit' };
  }
  if (s.step === 'orbit' && event.type === 'clear') return { ...s, step: 'cleared' };
  if (s.step === 'cleared' && event.type === 'enter-outpost') return { ...s, step: 'pad' };
  if (s.step === 'pad' && event.type === 'deliver' && own(OUTCOMES, event.recipient)) {
    // Choice and completion are committed in one write, never two.
    return { ...s, step: 'complete', recipient: event.recipient };
  }
  return null;
}

export async function commitCheckpoint(storage, locks, event, stillValid = () => true) {
  // Tabs on this origin must serialize the whole read/transition/write. If
  // the browser can't lock, fail closed instead of overwriting a decision.
  if (typeof locks?.request !== 'function') throw Error('This browser cannot safely save the opening.');
  return locks.request(LOCK, () => {
    if (!stillValid()) return false;
    const next = nextCheckpoint(readCheckpoint(storage).state, event);
    if (!next) return false;
    storage.setItem(SAVE_KEY, JSON.stringify(next));
    return true;
  });
}

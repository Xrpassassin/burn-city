// Local saves and settings for the standalone build. Everything stays on the device (localStorage of the app's own origin).
//   dv.slot.N   the RPG save for slot N (exactly the live game's save format; the game reads/writes it through slotStorage)
//   dv.meta.N   { name, lvl, race, cls, realm, region, played (s), created, last, ended, intro }
//   dv.settings the player's settings; dv.ach unlocked achievement ids
export const SLOTS = 3, SAVE_KEY = 'bcUndercroftRPG';
const LS = (() => { try { const s = window.localStorage; s.setItem('dv.t', '1'); s.removeItem('dv.t'); return s; } catch (e) { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; } })();
const j = (k, d) => { try { const v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const put = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

// a Storage the game can use: its one save key is redirected to this slot, anything else passes through
export function slotStorage(n) {
  const map = k => k === SAVE_KEY ? 'dv.slot.' + n : k;
  return { getItem: k => LS.getItem(map(k)), setItem: (k, v) => LS.setItem(map(k), v), removeItem: k => LS.removeItem(map(k)) };
}
export const hasSave = n => !!LS.getItem('dv.slot.' + n);
export const meta = n => j('dv.meta.' + n, null);
export const setMeta = (n, m) => put('dv.meta.' + n, m);
export function slots() { const out = []; for (let n = 1; n <= SLOTS; n++) out.push({ n, used: hasSave(n), meta: meta(n) }); return out; }
export function latest() { let best = null; for (const s of slots()) if (s.used && (!best || ((s.meta && s.meta.last) || 0) > ((best.meta && best.meta.last) || 0))) best = s; return best; }
export function wipe(n) { LS.removeItem('dv.slot.' + n); LS.removeItem('dv.meta.' + n); }

export const ACTIONS = [
  ['forward', 'Move forward', 'w'], ['back', 'Move back', 's'], ['left', 'Strafe left', 'a'], ['right', 'Strafe right', 'd'],
  ['sprint', 'Sprint', 'shift'], ['dodge', 'Dodge roll', ' '], ['use', 'Use / talk', 'e'], ['fire', 'Firebolt', '1'], ['heal', 'Heal', '2'],
  ['cleave', 'Cleave', '5'], ['rally', 'Second Wind', '6'], ['cast', 'Cast equipped spell', 'c'], ['pot', 'Healing draught', 'h'], ['potMp', 'Magicka draught', '4'], ['swap', 'Swap weapon', 'x'],
  ['menu', 'Character menu', 'tab'], ['inv', 'Inventory', 'i'], ['jrn', 'Journal', 'j'], ['map', 'Map', 'm'],
];
export const DEFAULTS = { quality: 'auto', scale: 1, fullscreen: false, win: '1600x900', fps: false, master: .9, music: .7, sfx: .9, sens: 1, padSens: 1, padInvertY: false, binds: {} };
export function settings() { const s = { ...DEFAULTS, ...j('dv.settings', {}) }; s.binds = { ...(s.binds || {}) }; return s; }
export const saveSettings = s => put('dv.settings', s);
export const unlocked = () => new Set(j('dv.ach', []));
export const unlock = set => put('dv.ach', [...set]);
export const keyName = k => ({ ' ': 'Space', shift: 'Shift', tab: 'Tab', control: 'Ctrl', alt: 'Alt', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', escape: 'Esc' }[k] || (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1)));

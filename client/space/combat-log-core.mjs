// Space combat log (Dec 27 2026, Derrik: an EverQuest-style combat log): pure formatting, con colours, hit merging and the
// ring buffer. The DOM panel lives in combat-log.mjs. No three.js, no DOM.
//
// Lines read like EQ ("You hit Corsair Skiff for 42.", "Your raccoon wingman Bandit hits Raider Dart for 12.",
// "Raider Dart has been destroyed! +40 cr"). Enemy names are con-coloured by level difference like EQ's /con:
// grey (trivial) · green · light blue · blue · white (even) · yellow · red.

export const CATS = Object.freeze(['you', 'pets', 'enemies', 'loot']);
export const CAT_LABEL = Object.freeze({ you: 'You', pets: 'Pets', enemies: 'Enemies', loot: 'Loot' });
export const CON = Object.freeze({
  grey: '#9aa0a6', green: '#6fe36f', lightblue: '#7fd7ff', blue: '#6f97ff', white: '#f1f1ec', yellow: '#ffd447', red: '#ff5d50',
});
export const MAX_LINES = 80, MERGE_S = 1.5;   // light guns land ~1 dmg 4×/s: merge 1.5 s so a line reads "for 6. ×5", not a wall of 1s

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Enemy level for the con colour, from its xp reward (Corsair Skiff 2, Raider Dart 3, Syndicate Lancer 5, Dreadnought 10).
export function foeLevel(spec, scale = 1) { return clamp(Math.round(((spec && spec.xp) || 6) * scale / 6), 1, 20); }
export function con(foeLv, playerLv) {
  const d = Math.round(foeLv) - Math.round(playerLv);
  if (d >= 3) return 'red';
  if (d >= 1) return 'yellow';
  if (d === 0) return 'white';
  if (d >= -2) return 'blue';
  if (d >= -4) return 'lightblue';
  if (d >= -6) return 'green';
  return 'grey';
}
export function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
const n0 = v => Math.max(0, Math.round(v));
const foe = (name, c) => ({ t: name || 'Pirate', c: 'con-' + (c || 'white') });

// One event → { cat, parts:[{ t, c? }] }. Plain text = parts joined (plainText).
// ev: { k:'hit', src:'you'|'pet'|'wing', who?, target, con, dmg, n? }
//     { k:'hurt', attacker, con, victim?:name (absent = you), dmg }
//     { k:'kill', target, con, credits?, mine? }   { k:'ambush', where, n, faction }   { k:'down', who, raccoon? }   { k:'dead' }
export function formatEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const times = ev.n > 1 ? [{ t: ` ×${ev.n}`, c: 'x' }] : [];
  switch (ev.k) {
    case 'hit': {
      const amt = { t: String(n0(ev.dmg)), c: 'num' };
      if (ev.src === 'you') return { cat: 'you', parts: [{ t: 'You', c: 'you' }, { t: ' hit ' }, foe(ev.target, ev.con), { t: ' for ' }, amt, { t: '.' }, ...times] };
      const lead = ev.src === 'pet' ? 'Your raccoon wingman ' : 'Your wingman ';
      return { cat: 'pets', parts: [{ t: lead }, { t: ev.who || 'Wingman', c: ev.src === 'pet' ? 'pet' : 'wing' }, { t: ' hits ' }, foe(ev.target, ev.con), { t: ' for ' }, amt, { t: '.' }, ...times] };
    }
    case 'hurt':
      return { cat: 'enemies', parts: [foe(ev.attacker, ev.con), { t: ' hits ' }, ev.victim ? { t: ev.victim, c: 'pet' } : { t: 'YOU', c: 'you' }, { t: ' for ' }, { t: String(n0(ev.dmg)), c: 'num hurt' }, { t: '.' }, ...times] };
    case 'kill': {
      const cr = ev.mine && ev.credits > 0 ? [{ t: ' ' }, { t: `+${n0(ev.credits)} cr`, c: 'cr' }] : [];
      return { cat: cr.length ? 'loot' : 'enemies', parts: [foe(ev.target, ev.con), { t: ' has been destroyed!' }, ...cr] };
    }
    case 'ambush':
      return { cat: 'enemies', parts: [{ t: 'Ambush', c: 'warn' }, { t: ` at ${ev.where || 'deep space'}! ` }, { t: String(n0(ev.n)), c: 'num' }, { t: ` ${ev.faction || 'pirate'} ship${ev.n === 1 ? '' : 's'} drop in.` }] };
    case 'down':
      return { cat: 'pets', parts: [{ t: ev.who || 'Wingman', c: ev.raccoon ? 'pet' : 'wing' }, { t: ' has been shot down and ejected.' }] };
    case 'dead':
      return { cat: 'you', parts: [{ t: 'Your ship has been destroyed.', c: 'warn' }] };
    default: return null;
  }
}
export const plainText = line => line ? line.parts.map(p => p.t).join('') : '';
export const lineHtml = line => line.parts.map(p => p.c ? `<span class="${p.c}">${escapeHtml(p.t)}</span>` : escapeHtml(p.t)).join('');

// Ring buffer + hit merging: repeated hits by the same source on the same target within MERGE_S become one line whose
// damage adds up (with ×N), so a beam ticking 20 times a second is one readable line instead of a wall.
export function createCombatLog({ max = MAX_LINES, merge = MERGE_S } = {}) {
  let lines = [], seq = 0, unread = 0;
  const open = new Map();   // merge key → { line, ev, until }
  function push(ev, t = 0) {
    if (!ev) return null;
    const key = (ev.k === 'hit' || ev.k === 'hurt') ? [ev.k, ev.src || '', ev.who || ev.attacker || '', ev.target || ev.victim || ''].join('|') : null;
    const o = key && open.get(key);
    if (o && t <= o.until) {
      o.ev.dmg += ev.dmg || 0; o.ev.n = (o.ev.n || 1) + (ev.n || 1); o.until = t + merge;
      Object.assign(o.line, formatEvent(o.ev), { t }); o.line.v = (o.line.v || 0) + 1;
      return o.line;
    }
    const f = formatEvent({ ...ev }); if (!f) return null;
    const line = { id: ++seq, t, ...f };
    lines.push(line); if (lines.length > max) lines.splice(0, lines.length - max);
    if (key) { open.set(key, { line, ev: { ...ev, n: ev.n || 1 }, until: t + merge }); if (open.size > 32) open.delete(open.keys().next().value); }
    unread++;
    return line;
  }
  return {
    push,
    lines: (filter = null) => lines.filter(l => !filter || filter.has(l.cat)),
    last: (n = 3, filter = null) => lines.filter(l => !filter || filter.has(l.cat)).slice(-n),
    clear() { lines = []; open.clear(); unread = 0; },
    read() { unread = 0; }, get unread() { return unread; }, get size() { return lines.length; },
  };
}

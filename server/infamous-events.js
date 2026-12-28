'use strict';
// INFAMOUS gameplay event bus (server-verified facts only, never money).
// The room emits these from server/city-wanted.js; the economy, missions or stats
// can subscribe without touching gameplay code:
//   require('./infamous-events').on('takedown', e => …)
// Types: wanted-start, crime, vehicle-taken, takedown, busted, wasted, evaded, stand-down, wanted-end.
// Every payload has { id (session), acct (XRPL account or null for guests), at (ms) } plus the
// type's own fields; see HANDOFF "INFAMOUS events". Listeners run synchronously on the room
// tick: keep them cheap, queue real work, and never throw (errors are swallowed and counted).
const listeners = new Map();
const counts = Object.create(null);
let errors = 0;
function on(type, fn) {
  if (typeof fn !== 'function') throw new TypeError('listener must be a function');
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type)?.delete(fn);
}
function emit(type, data) {
  counts[type] = (counts[type] || 0) + 1;
  for (const key of [type, '*']) for (const fn of listeners.get(key) || []) {
    try { fn(key === '*' ? { type, ...data } : data); } catch { errors++; }
  }
}
const stats = () => ({ counts: { ...counts }, errors, listeners: [...listeners].reduce((n, [, s]) => n + s.size, 0) });
module.exports = { on, emit, stats };

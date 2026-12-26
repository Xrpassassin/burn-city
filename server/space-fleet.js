'use strict';
// Space Fleet (Derrik, Dec 8 2026): several CB1-class ships at the airport, shared ship visibility on the City presence
// socket, and multi-ship docking ports at the ISS and Burn Station on the space presence socket. No timer, no tick:
// every check runs on an incoming frame; all state lives on the existing presence player/shard objects (tiny, bounded).
// Kill switch: SPACE_FLEET=0 (no ship field in City snapshots, docking requests answered with port 0 / no queue).
const PADS = 6;                 // airport pads 0..5 (client/js/city-space-core.mjs FLEET_PADS)
const MAX_SHIPS = 24;
const HULLS = 7;                // client/js/space-fleet-core.mjs FLEET_HULLS (cb1 + 6 Frontier/GoF hulls)           // at most this many City-presence players carry a ship field in snapshots
const PORTS = { iss: 4, bst: 6 };   // docking ports per station (client/js/space-fleet-core.mjs PORTS)
const STALE_MS = 20000;         // a port held by a pilot who stopped sending presence frees itself
const on = () => process.env.SPACE_FLEET !== '0';
const clampN = (v, lo, hi) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };

// City presence: validate {sh:[x,y,z,yaw,pitch,pad(,hull)]} from a client flying CB1 in City airspace. Returns the stored
// compact array or 0. Pads are unique: a pad already flown from by another pilot is swapped for the first free one.
function shipState(raw, c, clients) {
  if (!on() || !Array.isArray(raw) || (raw.length !== 6 && raw.length !== 7)) return 0;
  const x = clampN(raw[0], -2000, 2000), y = clampN(raw[1], -10, 1300), z = clampN(raw[2], -2000, 2000), yaw = clampN(raw[3], -7, 7), pitch = clampN(raw[4], -1.6, 1.6);
  if ([x, y, z, yaw, pitch].some(v => v === null)) return 0;
  let pad = clampN(raw[5], 0, PADS - 1); pad = pad === null ? 0 : pad | 0;
  let ships = 0; const taken = new Set();
  for (const o of clients.values()) if (o !== c && o.sh) { ships++; taken.add(o.sh[5]); }
  if (!c.sh && ships >= MAX_SHIPS) return 0;
  if (taken.has(pad)) { if (c.sh && c.sh[5] !== pad && !taken.has(c.sh[5])) pad = c.sh[5]; else { let f = -1; for (let i = 0; i < PADS; i++) if (!taken.has(i)) { f = i; break; } pad = f < 0 ? pad : f; } }
  const out = [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(z * 10) / 10, Math.round(yaw * 100) / 100, Math.round(pitch * 100) / 100, pad];
  const hull = raw.length === 7 ? clampN(raw[6], 0, HULLS - 1) : null; if (hull) out.push(hull | 0);   // flown hull index (client FLEET_HULLS), 0/CB1 omitted
  return out;
}

// Docking ports on the City presence socket (always open while the City page runs, in the City sky and in open space):
// {t:'dock',st:'iss'|'bst'} = request or keep-alive, {t:'undock'} = release. Reply {t:'dock',st,slot,queue}: slot ≥ 0 is
// your port; slot -1 = queued at position `queue` (the client flies a holding pattern and asks again every 3 s).
// One port per pilot; a closed socket or 20 s without frames frees the port. State: two small arrays + two queues.
const ports = { iss: new Array(PORTS.iss).fill(null), bst: new Array(PORTS.bst).fill(null) }, queue = { iss: [], bst: [] };
const stats = { granted: 0, queued: 0, released: 0 };
function sweep(clients, t) {
  const live = c => c && clients.get(c.id) === c && t - (c.dockAt || 0) < STALE_MS;
  for (const st of Object.keys(PORTS)) { for (let i = 0; i < ports[st].length; i++) if (ports[st][i] && !live(ports[st][i])) { ports[st][i] = null; stats.released++; } queue[st] = queue[st].filter(live).slice(0, 32); }
}
function release(c) { for (const st of Object.keys(PORTS)) { const i = ports[st].indexOf(c); if (i >= 0) { ports[st][i] = null; stats.released++; } queue[st] = queue[st].filter(x => x !== c); } }
function dock(c, m, clients, reply, t = Date.now()) {
  if (m.t === 'undock') { release(c); return 'undock'; }
  const st = m.st === 'iss' || m.st === 'bst' ? m.st : null; if (!st) return 'bad';
  if (!on()) { reply({ t: 'dock', st, slot: 0, queue: 0, off: 1 }); return 'off'; }
  c.dockAt = t; sweep(clients, t);
  for (const o of Object.keys(PORTS)) if (o !== st) { const i = ports[o].indexOf(c); if (i >= 0) ports[o][i] = null; queue[o] = queue[o].filter(x => x !== c); }
  let slot = ports[st].indexOf(c);
  if (slot < 0) { const q = queue[st], free = ports[st].indexOf(null); if (free >= 0 && (q.length === 0 || q[0] === c)) { ports[st][free] = c; slot = free; if (q[0] === c) q.shift(); stats.granted++; } }
  if (slot >= 0) { reply({ t: 'dock', st, slot, queue: 0 }); return 'slot'; }
  if (!queue[st].includes(c)) { queue[st].push(c); stats.queued++; }
  reply({ t: 'dock', st, slot: -1, queue: queue[st].indexOf(c) + 1 }); return 'queued';
}
const dockState = () => ({ iss: ports.iss.map(c => c ? c.id : null), bst: ports.bst.map(c => c ? c.id : null), queue: { iss: queue.iss.map(c => c.id), bst: queue.bst.map(c => c.id) }, ...stats });
function _reset() { for (const st of Object.keys(PORTS)) { ports[st].fill(null); queue[st] = []; } }
module.exports = { shipState, dock, release, dockState, _reset, PADS, PORTS, MAX_SHIPS, STALE_MS };

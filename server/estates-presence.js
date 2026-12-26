// Lease-authorized presence relay for the shared Estates Island.
// Clients send only bounded position/heading snapshots; the server assigns peer IDs and broadcasts within one instance.
'use strict';

const rooms = new Map();
const settlementListeners = new Set();   // read-only ?mode=estates-settlement sockets (estate interiors)
let nextPeerId = 1;
const MAX_POSITION = 240;
const MAX_Y = 185; // City jetpack ceiling is 180 m.
const MIN_Y = -2;
const MAX_HORIZONTAL_SPEED = 28; // Includes the existing jetpack boost speed.
const MAX_VERTICAL_STEP = 2.5;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const send = (ws, value) => {
  if (ws.readyState === 1 && ws.bufferedAmount < 32 * 1024) {
    try { ws.send(JSON.stringify(value)); } catch {}
  }
};
function isPlausibleStep(previous, next, elapsedMs) {
  if (!previous || !next || ![previous.x,previous.y,previous.z,next.x,next.y,next.z,elapsedMs].every(Number.isFinite)) return false;
  const dx = next.x-previous.x, dy = next.y-previous.y, dz = next.z-previous.z;
  const elapsed = Math.max(0, elapsedMs) / 1000;
  const horizontal = Math.hypot(dx, dz);
  const horizontalAllowance = Math.max(1.1, elapsed * MAX_HORIZONTAL_SPEED + .45);
  // Estates traversal is grounded: reject vertical position spoofing rather than relaying it.
  return horizontal <= horizontalAllowance && Math.abs(dy) <= Math.min(MAX_VERTICAL_STEP, Math.max(.35, elapsed * 11 + .15));
}
const cleanPosition = value => {
  if (!value || typeof value !== 'object') return null;
  // Reject strings, booleans and null instead of coercing them into coordinates.
  const nums = [value.x, value.y, value.z, value.r];
  if (!nums.every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  if (Math.abs(nums[0]) > MAX_POSITION || nums[1] < MIN_Y || nums[1] > MAX_Y || Math.abs(nums[2]) > MAX_POSITION) return null;
  return { x: nums[0], y: nums[1], z: nums[2], r: clamp(nums[3], -Math.PI, Math.PI) };
};

// opts.look: the joining player's public look (server/player-look.js publicLook: { pm?, nft? } or null for the
// reaper base). It rides on 'w' peers and 'j', and a live switch ({t:'lk', pm}) is re-checked through
// opts.relook(pm) and broadcast as {t:'k', id, lk}. Old clients ignore both; a missing lk = the default body.
function attach(ws, url, instanceManager, opts = {}) {
  const token = String(url.searchParams.get('lease') || '');
  const lease = instanceManager.inspectLease(token);
  if (!lease) { send(ws, { t: 'e', e: 'invalid_or_expired_lease' }); ws.close(1008, 'invalid_estates_lease'); return; }
  const instanceId = lease.instanceId;
  let room = rooms.get(instanceId);
  if (!room) { room = new Map(); rooms.set(instanceId, room); }
  for (const existing of room.values()) if (existing.leaseToken === token) { try { existing.ws.close(4001, 'presence_replaced'); } catch {} }
  if (room.size >= 40) { send(ws, { t: 'e', e: 'estates_instance_full' }); ws.close(1013, 'estates_instance_full'); return; }
  const peer = { id: nextPeerId++, ws, leaseToken: token, position: { x: 0, y: 0, z: 0, r: 0 }, updatedAt: Date.now(), lastUpdate: 0, hasPosition: false, look: opts.look || null, lookAt: 0 };
  const withLook = p => p.look ? { id: p.id, ...p.position, lk: p.look } : { id: p.id, ...p.position };
  room.set(peer.id, peer);
  send(ws, { t: 'w', id: peer.id, instanceId, peers: [...room.values()].filter(p => p !== peer && p.hasPosition).map(withLook) });
  // Announce a peer only after its first valid position; otherwise clients render a ghost at (0,0,0).

  ws.on('message', raw => {
    if (!instanceManager.inspectLease(token)) { try { ws.close(1008, 'invalid_estates_lease'); } catch {} return; }
    // Bound parsing work and apply the update throttle only to accepted snapshots.
    if (raw.length > 1024) return;
    const now = Date.now();
    // 'lk' (a rare look switch, its own 300 ms gate) is read before the 90 ms position throttle so it is never dropped.
    if (now - peer.lastUpdate < 90 && !String(raw).startsWith('{"t":"lk"')) return;
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (message && message.t === 'lk' && typeof opts.relook === 'function') {
      if (now - peer.lookAt < 300) return;   // Settings > Player switches are rare (the client debounces them); this only bounds spam
      peer.lookAt = now;
      const look = opts.relook(message.pm) || null;
      if (JSON.stringify(look) === JSON.stringify(peer.look)) return;
      peer.look = look;
      if (peer.hasPosition) for (const other of room.values()) if (other !== peer) send(other.ws, { t: 'k', id: peer.id, lk: look });
      return;
    }
    if (!message || message.t !== 'p' || now - peer.lastUpdate < 90) return;
    const position = cleanPosition(message);
    if (!position) return;
    if (peer.hasPosition && !isPlausibleStep(peer.position, position, now-peer.updatedAt)) return;
    peer.lastUpdate = now;
    const initial = !peer.hasPosition;
    peer.position = position;
    peer.hasPosition = true;
    peer.updatedAt = now;
    for (const other of room.values()) if (other !== peer) send(other.ws, initial ? { t: 'j', ...withLook(peer) } : { t: 'p', id: peer.id, ...position });
  });

  const leaseWatch = setInterval(() => {
    if (!instanceManager.inspectLease(token)) { try { ws.close(1008, 'invalid_estates_lease'); } catch {} }
  }, 15_000);
  leaseWatch.unref?.();
  const remove = () => {
    clearInterval(leaseWatch);
    if (room.get(peer.id) !== peer) return;
    room.delete(peer.id);
    if (peer.hasPosition) for (const other of room.values()) send(other.ws, { t: 'l', id: peer.id });
    if (room.size === 0) rooms.delete(instanceId);
  };
  ws.on('close', remove);
  ws.on('error', remove);
}

// Settlement builder live sync: relay a server-side event to every Estates presence socket in every instance.
// Listeners are read-only; the payload is produced by server/estate-settlement-builder.js (never includes wallets).
const sendBig = (ws, value) => {   // settlement snapshots can exceed the 32 KiB presence backpressure cap
  if (ws.readyState === 1 && ws.bufferedAmount < 512 * 1024) { try { ws.send(JSON.stringify(value)); } catch {} }
};
function broadcastAll(value) {
  let sent = 0;
  for (const room of rooms.values()) for (const peer of room.values()) { sendBig(peer.ws, value); sent++; }
  for (const ws of settlementListeners) { if (ws.readyState !== 1) { settlementListeners.delete(ws); continue; } sendBig(ws, value); sent++; }
  return sent;
}

function addSettlementListener(ws) {
  if (settlementListeners.size >= 400) { try { ws.close(1013, 'settlement_listeners_full'); } catch {} return; }
  settlementListeners.add(ws);
  send(ws, { type: 'estate_settlement_hello' });
  const drop = () => settlementListeners.delete(ws);
  ws.on('close', drop); ws.on('error', drop);
}

module.exports = { attach, cleanPosition, isPlausibleStep, broadcastAll, addSettlementListener };

// Preview-only shared presentation transport. The current room WebSocket
// supplies the authoritative room and current socket identity. No extra
// fetches, timers, socket writes, global data, or simulation happen here.
import { makeCivicBrief, civicBriefRow, CIVIC_BRIEF_SCOPE, CIVIC_SIGN_DEFAULT } from './civic-precinct-brief.mjs';
import { makeCivicChronicle } from './civic-precinct-chronicle.mjs';

export function makeCivicPrecinctChannel({ enabled = false, clock = () => Math.floor(performance.now()) } = {}) {
  let activeRoom = false, socket = null, welcomed = false, welcomeSeen = false, view = CIVIC_SIGN_DEFAULT;
  const listeners = new Set(), chronicle = makeCivicChronicle();
  function present(next) {
    if (next === view) return;
    view = next;
    for (const listener of listeners) { try { listener(next); } catch { /* Optional art cannot affect the socket. */ } }
  }
  const brief = makeCivicBrief({ onVisualChange: next => { if (activeRoom) present(next); } });
  function start(room, nextSocket) {
    if (!enabled) return;
    // Reset prior generation before activating the next one.
    activeRoom = false; brief.clear(); chronicle.clear(); socket = null; welcomed = false; welcomeSeen = false;
    activeRoom = room === CIVIC_BRIEF_SCOPE.room;
    socket = activeRoom ? nextSocket : null;
    present(activeRoom ? brief.read(clock()) : CIVIC_SIGN_DEFAULT);
  }
  function accept(fromSocket, message, online = true) {
    if (!enabled || !activeRoom || !socket || fromSocket !== socket || !online) return false;
    if (message?.t === 'w') {
      // Exact server room; an old socket or welcome for another room is not
      // allowed to renew this sign. Require a new welcome after offline.
      if (welcomeSeen) return false;
      if (message.room !== CIVIC_BRIEF_SCOPE.room) return false;
      welcomeSeen = true;
      if (!civicBriefRow(message.room, message.civic)) { brief.invalidate(); chronicle.invalidate(); return false; }
      welcomed = true;
      const now=clock(), ok=brief.ingest(message.room,message.civic,now);
      if(ok)chronicle.ingest(message.room,message.civic,now);
      return ok;
    }
    if (!welcomed || message?.t !== 'civic' || message.room !== CIVIC_BRIEF_SCOPE.room) return false;
    if (!civicBriefRow(message.room, message.civic)) { brief.invalidate(); chronicle.invalidate(); return false; }
    const now=clock(), ok=brief.ingest(message.room,message.civic,now);
    if(ok)chronicle.ingest(message.room,message.civic,now);
    return ok;
  }
  function suspend(fromSocket) {
    if (!enabled || !activeRoom || (fromSocket && fromSocket !== socket)) return false;
    socket = null; welcomed = false; welcomeSeen = false; brief.clear(); chronicle.clear(); present(brief.read(clock())); return true;
  }
  function poll() { if (enabled && activeRoom) { const now=clock();brief.read(now);chronicle.read(now); } }
  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener); listener(view);
    return () => { listeners.delete(listener); };
  }
  return Object.freeze({ start, accept, suspend, poll, subscribe, subscribeChronicle:chronicle.subscribe, get needsWelcome() { return enabled && activeRoom && !welcomed; } });
}

// Module-private browser binding, shared by city transport and citylife only.
// Tests use the factory with an injected clock, independent of browser globals.
export const civicPrecinctChannel = makeCivicPrecinctChannel({
  enabled: typeof location !== 'undefined' && new URLSearchParams(location.search).get('civicsim') === '1',
});

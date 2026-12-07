// Conversation-driven world events, server side (called by server/npc-chat.mjs for Burn Station crew only).
// The decision is deterministic (client/js/station-events-core.mjs decideEvent: player intent + NPC + validated model
// tag) and rate-limited per player (EVENT_LIMITS: 3/day, 10 min apart, same kind 2 h apart) and globally. The table
// lives in the same npc-world.db (no new database). Off switch: NPC_EVENTS=0 (or the client sends events:false).
import { randomBytes } from 'node:crypto';
import { EVENT_LIMITS, EVENTS, decideEvent, buildEvent, hash32 } from '../client/js/station-events-core.mjs';

const phxDay = now => new Date(now - 7 * 3600000).toISOString().slice(0, 10);
export function createNpcEvents({ db, env = process.env, clock = Date.now }) {
  db.exec(`CREATE TABLE IF NOT EXISTS npc_event_log(id TEXT PRIMARY KEY, pk TEXT NOT NULL, npc TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS npc_event_log_pk ON npc_event_log(pk, at);`);
  const enabled = () => env.NPC_EVENTS !== '0';
  const stats = { issued: 0, refused: 0, limited: 0 };
  // why an event cannot be issued to this player right now (null = allowed)
  function blocked(pk, kind, npcId, now) {
    const day = phxDay(now);
    if (db.prepare('SELECT COUNT(*) n FROM npc_event_log WHERE day=?').get(day).n >= EVENT_LIMITS.globalDay) return 'global_cap';
    if (db.prepare('SELECT COUNT(*) n FROM npc_event_log WHERE pk=? AND day=?').get(pk, day).n >= EVENT_LIMITS.perPlayerDay) return 'daily_limit';
    const last = db.prepare('SELECT MAX(at) t FROM npc_event_log WHERE pk=?').get(pk).t;
    if (last && now - last < EVENT_LIMITS.cooldownMs) return 'cooldown';
    const lastKind = db.prepare('SELECT MAX(at) t FROM npc_event_log WHERE pk=? AND kind=?').get(pk, kind).t;
    if (lastKind && now - lastKind < EVENT_LIMITS.kindCooldownMs) return 'kind_cooldown';
    if (db.prepare('SELECT COUNT(*) n FROM npc_event_log WHERE pk=? AND npc=? AND day=?').get(pk, npcId, day).n >= 1) return 'npc_daily';
    return null;
  }
  // Step 1 (before the model call): is the player on an event topic with this NPC? Returns the plan or null.
  function plan({ npc, text, pk, hostile = 0, modelTag = null, optOut = false, now = clock() }) {
    if (!enabled() || optOut || !npc || !String(npc.id).startsWith('bst-')) return null;
    const d = decideEvent({ npcId: npc.id, text, modelTag, hostile }); if (!d) return null;
    if (d.refused) { stats.refused++; return { ...d, blocked: 'hostile' }; }
    const why = blocked(pk, d.kind, npc.id, now); if (why) { stats.limited++; return { ...d, blocked: why }; }
    return { ...d, blocked: null };
  }
  // Step 2: issue it (records it against the limits). quote = the player's line that set it up (already cleaned).
  function issue({ plan: p, npc, pk, quote, text, now = clock() }) {
    if (!p || p.blocked || p.refused || !EVENTS[p.kind]) return null;
    if (blocked(pk, p.kind, npc.id, now)) return null;   // re-check (concurrent requests)
    const id = randomBytes(10).toString('hex'), seed = hash32(pk + ':' + phxDay(now) + ':' + p.kind + ':' + id);
    const ev = buildEvent({ kind: p.kind, npc, quote, seed, now, text }); if (!ev) return null;
    db.prepare('INSERT INTO npc_event_log VALUES(?,?,?,?,?,?)').run(id, pk, npc.id, p.kind, phxDay(now), now);
    stats.issued++;
    return { id, ...ev, via: p.via };
  }
  function sweep(now = clock()) { db.prepare('DELETE FROM npc_event_log WHERE at<?').run(now - 3 * 86400000); }
  return { plan, issue, sweep, enabled, stats: () => ({ ...stats }) };
}
// One server-authored sentence appended to the reply when an event fires (so the fallback and a model that didn't
// mention it still tell the player what happened).
export function eventLine(ev) {
  return { convoy: 'I\'ll mark that Corsair convoy on your nav. Hit it and the fleet pays a bonus.', veteran: `Tell you what: ${ev.params?.name || 'a veteran'} is in the Tavern, and for you, ${ev.reward.price} credits.`,
    repair: 'Bring her in, I\'ll patch you up on the house. Voucher\'s in your Station Log.', cache: 'There\'s a salvage cache out there. I\'ve sent the waypoint to your nav.',
    bounty: 'Contract\'s yours. It\'s in your Station Log; the fleet pays on confirmation.' }[ev.kind] || '';
}
export function refusalLine(kind) {
  return { veteran: 'And after that attitude? No discount for you. Come back when you\'ve learned some manners.', repair: 'Fix your manners first, then we talk about your hull.' }[kind] || 'Not with that attitude.';
}

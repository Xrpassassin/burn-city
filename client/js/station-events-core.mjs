// Conversation-driven world events (pure: no DOM, no three.js; shared by server/npc-events.mjs and the client runtime
// client/js/station-events.mjs; unit-tested in client/js/station-events-core.test.mjs and server/npc-chat.test.mjs).
// A chat with Burn Station crew can set up ONE real in-game event from this fixed whitelist. The SERVER decides it
// (player text intent + which NPC + an optional model tag that must name an event this NPC is allowed to give);
// model text never executes anything. Rewards are modest, in-game credits only, and are paid by the client's existing
// Space War save (localStorage), once per event id, and only for an event the server issued.
export const EVENT_LIMITS = Object.freeze({
  perPlayerDay: 3,            // events one player can get per Phoenix day
  cooldownMs: 10 * 60000,     // between two events for the same player
  kindCooldownMs: 2 * 3600000,// same kind again for the same player
  globalDay: 3000,            // all players together
  journalMax: 20,             // client log entries kept
  claimPerDay: 3,             // client: rewards paid per local day (matches perPlayerDay)
  hostileBlock: .45,          // player "heat" with that NPC at or above this blocks friendly rewards
});

// Fixed spots in zone-local space metres (space-roam-core.mjs coordinates), all clear of the bodies.
export const CONVOY_SPOTS = Object.freeze([
  { x: 900, y: 420, z: -1150 }, { x: 1750, y: 560, z: -1950 }, { x: 1550, y: 360, z: -850 }, { x: 600, y: 520, z: -2100 },
].map(Object.freeze));
export const CACHE_SPOTS = Object.freeze([
  { x: -900, y: 520, z: -2600 }, { x: 2050, y: 950, z: -3000 }, { x: -2400, y: 700, z: -1800 }, { x: 350, y: 1250, z: -5300 },
].map(Object.freeze));
export const FACTION_IDS = Object.freeze(['corsairs', 'raiders', 'syndicate']);
const FACTION_NAME = { corsairs: 'Rust Corsairs', raiders: 'Veil Raiders', syndicate: 'Iron Syndicate' };

// kind -> who can give it, what the player has to be talking about (strong = decides on its own; soft = only with a
// matching model tag), the reward and how long it stays open. `friendly` rewards are refused to a hostile player.
export const EVENTS = Object.freeze({
  convoy: Object.freeze({ npcs: ['bst-barkeep', 'bst-recruiter-bram'], title: 'Corsair convoy',
    strong: /\b(pirates?|corsairs?|convoys?|raids?|ambush(?:es)?|smuggl\w*|cargo run)\b/i, soft: /\b(news|rumou?rs?|heard|gossip|word|trouble|danger|out there|what'?s new)\b/i,
    reward: { credits: 120 }, ttlMin: 60, friendly: false }),
  veteran: Object.freeze({ npcs: ['bst-recruiter-nyx', 'bst-recruiter-bram'], title: 'Veteran pilot for hire',
    strong: /\b(hire|hiring|recruits?|recruiting|wingm[ae]n|veterans?|pilots? for hire|need (?:a )?pilots?|crew up)\b/i, soft: /\b(pilots?|crew|squad\w*|team|help)\b/i,
    reward: { price: 60, list: 150, troop: 'wingman' }, ttlMin: 30, friendly: true }),
  repair: Object.freeze({ npcs: ['bst-dock-chief', 'bst-engineer'], title: 'Free repair voucher',
    strong: /\b(repairs?|fix(?:ed|ing)?|patch(?:ed)?|hull|damaged?|tune ?up|broken|busted|dented)\b/i, soft: /\b(ship|engine|engines|shield|maintenance)\b/i,
    reward: { repair: true }, ttlMin: 120, friendly: true }),
  cache: Object.freeze({ npcs: ['bst-navigator', 'bst-traveller'], title: 'Salvage cache',
    strong: /\b(salvage|cache|wrecks?|derelict|treasure|loot|stash|hidden|secret)\b/i, soft: /\b(map|charts?|routes?|lanes?|waypoints?|where|explore|shortcut)\b/i,
    reward: { credits: 80 }, ttlMin: 90, friendly: false }),
  bounty: Object.freeze({ npcs: ['bst-commander', 'bst-ace'], title: 'Bounty contract',
    strong: /\b(bount(?:y|ies)|contracts?|missions?|jobs?|orders|hunt(?:ing)?|any work)\b/i, soft: /\b(fight|pirates?|raiders?|syndicate|corsairs?|blockade|combat|kills?)\b/i,
    reward: { credits: 150, kills: 3 }, ttlMin: 60, friendly: false }),
});
export const EVENT_KINDS = Object.freeze(Object.keys(EVENTS));
export const kindsFor = npcId => EVENT_KINDS.filter(k => EVENTS[k].npcs.includes(npcId));

export function hash32(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

// Server: which event (if any) this message sets up. Pure and deterministic, so it works the same with ai:false.
// modelTag: the model's optional "TAG:" suggestion; it only counts when it names an event this NPC may give and the
// player was at least loosely on that topic.
export function decideEvent({ npcId, text, modelTag = null, hostile = 0 }) {
  const kinds = kindsFor(npcId); if (!kinds.length) return null;
  const t = String(text || '');
  let kind = kinds.find(k => EVENTS[k].strong.test(t)) || null, via = kind ? 'intent' : null;
  const tag = typeof modelTag === 'string' ? modelTag.trim().toLowerCase() : '';
  if (!kind && tag && kinds.includes(tag) && (EVENTS[tag].soft.test(t) || EVENTS[tag].strong.test(t))) { kind = tag; via = 'tag'; }
  if (!kind) return null;
  if (EVENTS[kind].friendly && hostile >= EVENT_LIMITS.hostileBlock) return { kind, via, refused: true };
  return { kind, via, refused: false };
}

// Event parameters from a seed (server picks the seed; the client re-validates the result with validateEvent).
export function buildEvent({ kind, npc, quote = '', seed = 1, now = Date.now(), text = '' }) {
  const spec = EVENTS[kind]; if (!spec) return null;
  const pick = (arr, k = 0) => arr[(seed >>> k) % arr.length];
  const ev = { v: 1, kind, title: spec.title, npc: npc.id, npcName: npc.name, quote: String(quote).slice(0, 140), at: now, expires: now + spec.ttlMin * 60000, reward: { ...spec.reward } };
  if (kind === 'convoy') { ev.params = { faction: 'corsairs', zone: 'drift', point: { ...pick(CONVOY_SPOTS) }, ships: 3 }; ev.detail = `Rust Corsair convoy marked on your space map · destroy it for +${spec.reward.credits} cr`; }
  else if (kind === 'cache') { ev.params = { point: { ...pick(CACHE_SPOTS, 3) }, radius: 160 }; ev.detail = `Salvage cache waypoint marked · fly within 160 m for +${spec.reward.credits} cr`; }
  else if (kind === 'bounty') {
    const named = /syndicate|blockade/i.test(text) ? 'syndicate' : /raider|veil/i.test(text) ? 'raiders' : 'corsairs';
    ev.params = { faction: named, kills: spec.reward.kills }; ev.detail = `Destroy ${spec.reward.kills} ${FACTION_NAME[named]} ships within ${spec.ttlMin} min · +${spec.reward.credits} cr`;
  }
  else if (kind === 'veteran') { ev.params = { troop: 'wingman', name: pick(['Kade', 'Rhee', 'Vasko', 'Sable', 'Orla', 'Pike', 'Zara', 'Fenn']) }; ev.detail = `Veteran Wingman ${ev.params.name} in the Tavern for ${spec.reward.price} cr (normally ${spec.reward.list}) · ${spec.ttlMin} min`; }
  else if (kind === 'repair') { ev.params = {}; ev.detail = 'One free full repair (hull, shields, wounded wingmen) · use it from the Station Log'; }
  return ev;
}

const finite = v => typeof v === 'number' && Number.isFinite(v);
const samePoint = (p, list) => !!p && list.some(s => s.x === p.x && s.y === p.y && s.z === p.z);
// Client: accept only events whose kind, NPC, reward and parameters match the whitelist exactly (a tampered or
// unknown payload is dropped, so the client never pays more than the table says).
export function validateEvent(ev) {
  if (!ev || typeof ev !== 'object' || ev.v !== 1) return null;
  const spec = EVENTS[ev.kind]; if (!spec) return null;
  if (typeof ev.id !== 'string' || !/^[a-f0-9]{16,40}$/.test(ev.id)) return null;
  if (!spec.npcs.includes(ev.npc)) return null;
  if (!finite(ev.at) || !finite(ev.expires) || ev.expires - ev.at > spec.ttlMin * 60000 + 1000 || ev.expires <= ev.at) return null;
  if (JSON.stringify(ev.reward) !== JSON.stringify(spec.reward)) return null;
  const p = ev.params || {};
  if (ev.kind === 'convoy' && (!samePoint(p.point, CONVOY_SPOTS) || p.faction !== 'corsairs' || p.ships !== 3)) return null;
  if (ev.kind === 'cache' && (!samePoint(p.point, CACHE_SPOTS) || p.radius !== 160)) return null;
  if (ev.kind === 'bounty' && (!FACTION_IDS.includes(p.faction) || p.kills !== spec.reward.kills)) return null;
  if (ev.kind === 'veteran' && (p.troop !== 'wingman' || typeof p.name !== 'string' || p.name.length > 16)) return null;
  return { id: ev.id, v: 1, kind: ev.kind, title: spec.title, npc: ev.npc, npcName: String(ev.npcName || '').slice(0, 40), quote: String(ev.quote || '').slice(0, 140),
    detail: String(ev.detail || '').slice(0, 160), at: ev.at, expires: ev.expires, reward: { ...spec.reward }, params: JSON.parse(JSON.stringify(p)) };
}

// ---------- client journal (Station Log) ----------
const day = now => new Date(now - 7 * 3600000).toISOString().slice(0, 10);   // Phoenix day, like the server
export function createJournal(raw) {
  const j = raw && typeof raw === 'object' ? raw : {};
  const entries = [], seen = new Set();
  for (const e of Array.isArray(j.entries) ? j.entries : []) {
    const ok = validateEvent({ ...e, v: 1 }); if (!ok || seen.has(ok.id)) continue; seen.add(ok.id);
    entries.push({ ...ok, status: ['open', 'done', 'expired', 'refused'].includes(e.status) ? e.status : 'open', progress: Number.isSafeInteger(e.progress) && e.progress > 0 ? Math.min(e.progress, 99) : 0,
      spawned: !!e.spawned, paid: Number.isSafeInteger(e.paid) && e.paid > 0 ? e.paid : 0 });
  }
  const claims = j.claims && typeof j.claims === 'object' && typeof j.claims.day === 'string' && Number.isSafeInteger(j.claims.n) ? { day: j.claims.day, n: Math.max(0, j.claims.n) } : { day: '', n: 0 };
  return { v: 1, entries: entries.slice(-EVENT_LIMITS.journalMax), claims, pinned: typeof j.pinned === 'string' ? j.pinned : null };
}
// add a server-issued event (deduped by id); returns { journal, entry, added }
export function addEvent(j0, ev, now = Date.now()) {
  const j = createJournal(j0), ok = validateEvent(ev); if (!ok) return { journal: j, entry: null, added: false };
  const have = j.entries.find(e => e.id === ok.id); if (have) return { journal: j, entry: have, added: false };
  const entry = { ...ok, status: ok.expires > now ? 'open' : 'expired', progress: 0, spawned: false, paid: 0 };
  j.entries.push(entry); if (j.entries.length > EVENT_LIMITS.journalMax) j.entries.splice(0, j.entries.length - EVENT_LIMITS.journalMax);
  if (entry.status === 'open' && ['convoy', 'cache'].includes(entry.kind)) j.pinned = entry.id;
  return { journal: j, entry, added: true };
}
export function expire(j0, now = Date.now()) {
  const j = createJournal(j0); let changed = 0;
  for (const e of j.entries) if (e.status === 'open' && e.expires <= now) { e.status = 'expired'; changed++; }
  if (j.pinned && !j.entries.some(e => e.id === j.pinned && e.status === 'open')) j.pinned = j.entries.filter(e => e.status === 'open' && e.params?.point).at(-1)?.id || null;
  return { journal: j, changed };
}
// Complete an entry and work out its payout once. Credits are paid at most once per id and at most claimPerDay per day.
export function complete(j0, id, now = Date.now()) {
  const j = createJournal(j0), e = j.entries.find(x => x.id === id);
  if (!e || e.status !== 'open' || e.expires <= now) return { journal: j, credits: 0, ok: false, reason: !e ? 'unknown' : e.status !== 'open' ? 'closed' : 'expired' };
  if (j.claims.day !== day(now)) j.claims = { day: day(now), n: 0 };
  if (j.claims.n >= EVENT_LIMITS.claimPerDay) { e.status = 'done'; return { journal: j, credits: 0, ok: true, reason: 'daily-limit' }; }
  j.claims.n++;
  const credits = e.reward.credits || 0;
  e.status = 'done'; e.paid = credits;
  if (j.pinned === id) j.pinned = j.entries.filter(x => x.status === 'open' && x.params?.point).at(-1)?.id || null;
  return { journal: j, credits, ok: true, reason: null };
}
export function pinned(j) { return j.entries.find(e => e.id === j.pinned && e.status === 'open' && e.params?.point) || null; }
export function bountyKill(j0, faction, now = Date.now()) {
  const j = createJournal(j0), hits = [];
  for (const e of j.entries) if (e.kind === 'bounty' && e.status === 'open' && e.expires > now && e.params.faction === faction) { e.progress++; hits.push(e.id); }
  return { journal: j, hits, ready: j.entries.filter(e => hits.includes(e.id) && e.progress >= e.params.kills).map(e => e.id) };
}
export const kindLabel = k => ({ convoy: 'Convoy', veteran: 'Recruit', repair: 'Repair', cache: 'Cache', bounty: 'Bounty' }[k] || 'Lead');

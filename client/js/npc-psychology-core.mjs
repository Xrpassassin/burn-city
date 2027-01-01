import { guardStorage } from './safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)
// Burn City NPC Psychology Core (Phase 1 — pure, Three.js-free, deterministic-first).
// Implements 4 bounded systems from Game Psychology for AI NPCs:
//   1. Personal Memory of Player Actions + Returned Favors (informational/cosmetic only)
//   2. Local Grudges & Earned Forgiveness (resentful -> apology_accepted -> probation -> forgiven)
//   3. Witness Decisions (distance + facing/LoS vs courage/relationship) & Rumor Chains (capped hops)
//   4. Sanitized single-line context bridge for server/npc-chat.mjs (offline-first, zero wallet leaks)

export const PSYCH_STORAGE_KEY = 'bc_npc_psych_v1';

export const PSYCH_LIMITS = Object.freeze({
  maxNpcs: 96,
  maxMemoriesPerNpc: 10,
  maxRumorsPerNpc: 6,
  maxHops: 3,
  recallCooldownMs: 180_000,
  favorCooldownMs: 300_000,
  rumorTtlMs: 20 * 60_000,
  grudgeSummaryMax: 160,
  ctxLineMax: 200,
  probationWaitMs: 15_000,
});

export const GRUDGE_STAGES = Object.freeze([
  'resentful',
  'apology_accepted',
  'probation',
  'forgiven',
]);

const WALLET_RE = /\br[1-9A-HJ-NP-Za-km-z]{24,34}\b/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function sanitizePsychText(raw, maxLen = 160) {
  return String(raw || '')
    .replace(WALLET_RE, '[redacted]')
    .replace(URL_RE, '')
    .replace(EMAIL_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const PLACE_LABELS = Object.freeze({
  'shop:coffee': 'Hot Beans',
  'shop:mart': 'the mart',
  'shop:arcade': 'the arcade',
  'shop:smoke': 'the smoke shop',
  'shop:disp': 'the dispensary',
  spawn: 'the plaza',
  plaza: 'the plaza',
  police: 'the precinct',
  fire: 'the fire station',
  ems: 'the clinic',
  power: 'the power station',
  'ember-bar': 'the Ember Bar',
  beach: 'Ember Beach',
  airport: 'the airport',
  estates: 'Estates Island',
  undercroft: 'the Undercroft gate',
  homefront: 'Homefront',
});

export function formatPlaceLabel(place) {
  if (!place) return 'the plaza';
  const key = String(place).trim();
  if (PLACE_LABELS[key]) return PLACE_LABELS[key];
  if (/^beach:/i.test(key)) return 'Ember Beach';
  if (/^airport/i.test(key)) return 'the airport';
  if (/^local:/i.test(key)) return 'the neighborhood';
  if (/^home:/i.test(key)) return 'their block';
  return sanitizePsychText(key.replace(/^shop:/, 'the ').replace(/[-_:]/g, ' '), 40) || 'the plaza';
}

const SALIENCE_BY_KIND = Object.freeze({
  takedown: 5,
  rescue: 5,
  help: 4,
  check_in: 3,
  favor: 3,
  greeting: 1,
});

const ACTION_LABELS = Object.freeze({
  takedown: 'knocked me out',
  rescue: 'pulled me out of trouble',
  help: 'lent a hand',
  check_in: 'checked in on me',
  favor: 'did me a solid',
  greeting: 'stopped by to chat',
});

const FAVOR_TIPS_BY_ROLE = Object.freeze({
  police: [
    'Heads up — the back alleys near the precinct run quiet after dark, stick to the lit avenues.',
    'If you want a smooth patrol-free stroll, the lakeside boardwalk is clear right now.',
  ],
  officer: [
    'Heads up — the back alleys near the precinct run quiet after dark, stick to the lit avenues.',
    'Precinct tip: the plaza crosswalks get busy at rush hour, take the upper sidewalk.',
  ],
  merchant: [
    'Word to the wise — Hot Beans pours the freshest cup on the block right after sunrise.',
    'If you are heading to the mart, the side entrance skips the street crowd.',
  ],
  barista: [
    'Tip from behind the counter — early morning at Hot Beans is the quietest view of the plaza.',
  ],
  pilot: [
    'Flight tip — BURN Air 1 gives the cleanest view of the token towers when the dusk lights kick on.',
  ],
  medic: [
    'Stay sharp out there — the clinic doors are always open if the streets get rowdy.',
  ],
  default: [
    'Local tip — the view of BURN Tower from the lakeside pier at dusk is hard to beat.',
    'If you have not checked out the Ember Bar yet, the crowd there always knows what is moving.',
    'Tackle & Bait down by the dock hands out a free rod if you ever want to unwind by the water.',
  ],
});

// ---------- Persistence ----------

function emptyState() {
  return { v: 1, npcs: {} };
}

function normalizeNpcRecord(raw) {
  const rec = raw && typeof raw === 'object' ? raw : {};
  const memories = Array.isArray(rec.memories)
    ? rec.memories
        .filter((m) => m && typeof m === 'object' && typeof m.kind === 'string')
        .slice(-PSYCH_LIMITS.maxMemoriesPerNpc)
        .map((m) => ({
          kind: String(m.kind).slice(0, 24),
          label: sanitizePsychText(m.label || ACTION_LABELS[m.kind] || m.kind, 80),
          place: formatPlaceLabel(m.place),
          at: Number.isFinite(m.at) ? m.at : 0,
          salience: Math.max(1, Math.min(5, Number(m.salience) || 1)),
          recalledAt: Number.isFinite(m.recalledAt) ? m.recalledAt : 0,
          favorReturned: !!m.favorReturned,
        }))
    : [];
  const g = rec.grudge && typeof rec.grudge === 'object' && GRUDGE_STAGES.includes(rec.grudge.stage)
    ? {
        offense: sanitizePsychText(rec.grudge.offense || 'knocked me out', 80),
        costLabel: sanitizePsychText(rec.grudge.costLabel || 'sent me to the clinic', 80),
        place: formatPlaceLabel(rec.grudge.place),
        stage: rec.grudge.stage,
        updatedAt: Number.isFinite(rec.grudge.updatedAt) ? rec.grudge.updatedAt : 0,
        positiveSteps: Math.max(0, Number(rec.grudge.positiveSteps) || 0),
      }
    : null;
  return {
    name: sanitizePsychText(rec.name || '', 48),
    memories,
    grudge: g,
    greetings: Math.max(0, Number(rec.greetings) || 0),
    lastFavorAt: Number.isFinite(rec.lastFavorAt) ? rec.lastFavorAt : 0,
    updatedAt: Number.isFinite(rec.updatedAt) ? rec.updatedAt : 0,
  };
}

export function createPsychologyStore({ storage = null, key = PSYCH_STORAGE_KEY } = {}) {
  let state = emptyState();

  function load() {
    state = emptyState();
    if (!storage) return state;
    try {
      const raw = storage.getItem(key);
      if (!raw) return state;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== 1 || !parsed.npcs || typeof parsed.npcs !== 'object') return state;
      const entries = Object.entries(parsed.npcs).slice(0, PSYCH_LIMITS.maxNpcs);
      for (const [npcId, rec] of entries) {
        if (!npcId || npcId === '__proto__' || npcId === 'constructor' || npcId === 'prototype') continue;
        state.npcs[npcId] = normalizeNpcRecord(rec);
      }
    } catch {
      state = emptyState();
    }
    return state;
  }

  function save() {
    if (!storage) return false;
    try {
      const keys = Object.keys(state.npcs);
      if (keys.length > PSYCH_LIMITS.maxNpcs) {
        const ranked = keys.sort((a, b) => {
          const ra = state.npcs[a], rb = state.npcs[b];
          const pa = ra.grudge && ra.grudge.stage !== 'forgiven' ? 1 : 0;
          const pb = rb.grudge && rb.grudge.stage !== 'forgiven' ? 1 : 0;
          if (pa !== pb) return pa - pb;
          return (ra.updatedAt || 0) - (rb.updatedAt || 0);
        });
        for (const dropId of ranked.slice(0, keys.length - PSYCH_LIMITS.maxNpcs)) {
          delete state.npcs[dropId];
        }
      }
      storage.setItem(key, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function ensureNpc(npcId, npcName = '') {
    const id = String(npcId || '').trim();
    if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
    if (!state.npcs[id]) state.npcs[id] = normalizeNpcRecord({ name: npcName });
    else if (npcName && !state.npcs[id].name) state.npcs[id].name = sanitizePsychText(npcName, 48);
    return state.npcs[id];
  }

  function getNpc(npcId) {
    const id = String(npcId || '').trim();
    return id && Object.prototype.hasOwnProperty.call(state.npcs, id) ? state.npcs[id] : null;
  }

  function reset() {
    state = emptyState();
    save();
  }

  load();

  return {
    get state() { return state; },
    load,
    save,
    reset,
    ensureNpc,
    getNpc,
    snapshot() {
      return JSON.parse(JSON.stringify(state));
    },
  };
}

// ---------- 1. Personal Memory of Player Actions + Returned Favors ----------

function evictOneMemory(memories) {
  let bestIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < memories.length; i++) {
    const m = memories[i];
    const unresolvedImportant = m.salience >= 4 && !m.favorReturned ? 1 : 0;
    const score = unresolvedImportant * 1_000_000 + m.salience * 10_000 + i;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  memories.splice(bestIdx, 1);
}

export function recordPlayerAction(store, {
  npcId,
  npcName = '',
  kind = 'greeting',
  label = '',
  place = 'plaza',
  salience = null,
  costLabel = '',
  now = Date.now(),
} = {}) {
  if (!store || !npcId) return null;
  const rec = store.ensureNpc(npcId, npcName);
  if (!rec) return null;

  const cleanKind = String(kind || 'greeting').slice(0, 24);
  const cleanPlace = formatPlaceLabel(place);
  const cleanSalience = Math.max(1, Math.min(5, Number(salience) || SALIENCE_BY_KIND[cleanKind] || 2));
  const cleanLabel = sanitizePsychText(label || ACTION_LABELS[cleanKind] || cleanKind, 80);

  if (cleanKind === 'greeting') rec.greetings = (rec.greetings || 0) + 1;

  if (cleanKind === 'greeting') {
    const existing = rec.memories.find((m) => m.kind === 'greeting' && m.place === cleanPlace);
    if (existing) {
      existing.at = now;
      rec.updatedAt = now;
      store.save();
      return existing;
    }
  }

  const entry = {
    kind: cleanKind,
    label: cleanLabel,
    place: cleanPlace,
    at: now,
    salience: cleanSalience,
    recalledAt: 0,
    favorReturned: false,
  };

  if (rec.memories.length >= PSYCH_LIMITS.maxMemoriesPerNpc) {
    evictOneMemory(rec.memories);
  }
  rec.memories.push(entry);
  rec.updatedAt = now;

  if (cleanKind === 'takedown') {
    recordGrudge(store, {
      npcId,
      npcName,
      offense: cleanLabel || 'knocked me out',
      costLabel: costLabel || 'put me out of commission',
      place: cleanPlace,
      now,
    });
  } else if (['help', 'check_in', 'rescue'].includes(cleanKind) && rec.grudge && rec.grudge.stage !== 'forgiven') {
    advanceForgiveness(store, npcId, { action: cleanKind, now });
  } else {
    store.save();
  }

  return entry;
}

export function selectRecallMemory(store, npcId, { now = Date.now(), place = '' } = {}) {
  const rec = store?.getNpc?.(npcId);
  if (!rec || !rec.memories.length) return null;
  const placeLabel = place ? formatPlaceLabel(place) : '';
  let best = null;
  let bestScore = -Infinity;

  for (const m of rec.memories) {
    if (m.recalledAt && now - m.recalledAt < PSYCH_LIMITS.recallCooldownMs) continue;
    let score = m.salience * 20;
    if (!m.favorReturned && ['rescue', 'help', 'check_in'].includes(m.kind)) score += 35;
    if (placeLabel && m.place === placeLabel) score += 15;
    if (m.kind === 'takedown' && rec.grudge && rec.grudge.stage !== 'forgiven') score += 50;
    const ageHours = Math.max(0, (now - (m.at || 0)) / 3_600_000);
    score -= Math.min(20, ageHours * 0.5);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function markMemoryRecalled(store, npcId, memory, now = Date.now()) {
  if (!store || !memory) return;
  memory.recalledAt = now;
  const rec = store.getNpc(npcId);
  if (rec) rec.updatedAt = now;
  store.save();
}

export function buildReturnedFavor(store, npcId, { role = 'resident', now = Date.now() } = {}) {
  const rec = store?.getNpc?.(npcId);
  if (!rec) return null;
  if (rec.grudge && (rec.grudge.stage === 'resentful' || rec.grudge.stage === 'apology_accepted')) {
    return null;
  }
  if (rec.lastFavorAt && now - rec.lastFavorAt < PSYCH_LIMITS.favorCooldownMs) return null;

  const candidate = rec.memories.find(
    (m) => !m.favorReturned && ['rescue', 'help', 'check_in'].includes(m.kind)
  );
  const regularVisitor = !candidate && rec.greetings >= 3 && !rec.memories.some((m) => m.favorReturned && now - m.at < PSYCH_LIMITS.favorCooldownMs);
  if (!candidate && !regularVisitor) return null;

  const roleKey = String(role || 'default').toLowerCase();
  const pool = FAVOR_TIPS_BY_ROLE[roleKey] || FAVOR_TIPS_BY_ROLE.default;
  let hash = 0;
  for (let i = 0; i < String(npcId).length; i++) hash = (hash * 31 + String(npcId).charCodeAt(i)) >>> 0;
  const tip = pool[hash % pool.length];

  if (candidate) {
    candidate.favorReturned = true;
    candidate.recalledAt = now;
  }
  rec.lastFavorAt = now;
  rec.updatedAt = now;
  store.save();

  const intro = candidate
    ? 'I remember how you ' + candidate.label + ' near ' + candidate.place + ' — owe you one.'
    : 'You always take time to stop by — let me share a local tip.';
  return {
    text: intro + ' ' + tip,
    tip,
    sourceMemory: candidate || null,
  };
}

// ---------- 2. Local Grudges & Earned Forgiveness ----------

const HOSTILE_RE = /\b(stupid|idiot|shut up|loser|hate you|punch|fight me|hit you|trash|scum|f+u+c+k|sh[i1]t|bitch|asshole)\b/i;
const APOLOGY_RE = /\b(sorry|apologize|apologies|my bad|forgive me|didn'?t mean to|regret|truce|peace|won'?t happen again)\b/i;
const POSITIVE_RE = /\b(are you (ok|okay|all right|alright)|how are you|need help|check(ing)? in|stay safe|take care|thank(s| you)|appreciate|glad you'?re|hope you'?re|nice to see)\b/i;

export function isApologyText(text) {
  const s = String(text || '');
  return APOLOGY_RE.test(s) && !HOSTILE_RE.test(s);
}

export function isPositiveChatText(text) {
  const s = String(text || '');
  return POSITIVE_RE.test(s) && !HOSTILE_RE.test(s);
}

export function recordGrudge(store, {
  npcId,
  npcName = '',
  offense = 'knocked me out',
  costLabel = 'put me out of commission',
  place = 'plaza',
  now = Date.now(),
} = {}) {
  if (!store || !npcId) return null;
  const rec = store.ensureNpc(npcId, npcName);
  if (!rec) return null;
  rec.grudge = {
    offense: sanitizePsychText(offense, 80) || 'knocked me out',
    costLabel: sanitizePsychText(costLabel, 80) || 'put me out of commission',
    place: formatPlaceLabel(place),
    stage: 'resentful',
    updatedAt: now,
    positiveSteps: 0,
  };
  rec.updatedAt = now;
  store.save();
  return rec.grudge;
}

export function advanceForgiveness(store, npcId, { action = '', text = '', now = Date.now() } = {}) {
  const rec = store?.getNpc?.(npcId);
  if (!rec || !rec.grudge || rec.grudge.stage === 'forgiven') {
    return { changed: false, stage: rec?.grudge?.stage || null, line: null };
  }
  const g = rec.grudge;
  const from = g.stage;
  const isApology = action === 'apology' || (text && isApologyText(text));
  const isPositive = ['positive', 'help', 'check_in', 'rescue'].includes(action) || (text && isPositiveChatText(text));

  if (g.stage === 'resentful' && isApology) {
    g.stage = 'apology_accepted';
    g.updatedAt = now;
    rec.updatedAt = now;
    store.save();
    return {
      changed: true,
      from,
      to: g.stage,
      line: 'Alright, I hear your apology about ' + g.place + '. Words are cheap — show me some respect next time we cross paths.',
    };
  }

  if (g.stage === 'apology_accepted' && isPositive) {
    g.stage = 'probation';
    g.positiveSteps = (g.positiveSteps || 0) + 1;
    g.updatedAt = now;
    rec.updatedAt = now;
    store.save();
    return {
      changed: true,
      from,
      to: g.stage,
      line: 'Fair enough — that helps. I am still keeping my guard up, but we are getting somewhere.',
    };
  }

  if (g.stage === 'probation' && isPositive && (now - (g.updatedAt || 0) >= PSYCH_LIMITS.probationWaitMs || ['help', 'rescue', 'check_in'].includes(action))) {
    g.stage = 'forgiven';
    g.positiveSteps = (g.positiveSteps || 0) + 1;
    g.updatedAt = now;
    rec.updatedAt = now;
    store.save();
    return {
      changed: true,
      from,
      to: g.stage,
      line: 'You proved you meant it. Water under the bridge about ' + g.place + ' — we are square.',
    };
  }

  return { changed: false, stage: g.stage, line: null };
}

export function grudgeGreeting(store, npcId) {
  const g = store?.getNpc?.(npcId)?.grudge;
  if (!g || g.stage === 'forgiven') return null;
  if (g.stage === 'resentful') {
    return 'Last time you ' + g.offense + ' near ' + g.place + '. Keep your distance unless you have an apology.';
  }
  if (g.stage === 'apology_accepted') {
    return 'I heard your apology about ' + g.place + '. Show me you can keep it civil and we will see.';
  }
  if (g.stage === 'probation') {
    return 'Still keeping an eye on you after ' + g.place + ', though you have been alright lately.';
  }
  return null;
}

// ---------- 3. Witness Decisions & Rumor Chains ----------

export function npcCourage(profile = {}) {
  const role = String(profile?.role || '').toLowerCase();
  if (role === 'police' || role === 'officer' || role === 'security' || role === 'bouncer') return 0.85;
  if (role === 'gang' || role === 'fire') return 0.72;
  const seed = Number.isFinite(profile?.seed) ? profile.seed : 50;
  return Number((0.2 + ((Math.abs(seed) % 100) / 100) * 0.65).toFixed(2));
}

export function evaluateWitness({
  observer,
  incident,
  courage = 0.5,
  relationship = 0,
  hasLineOfSight = null,
} = {}) {
  if (!observer || !incident) return { saw: false, via: 'none', decision: 'unaware' };
  const radius = Number.isFinite(incident.radius) ? incident.radius : 18;
  const dx = incident.x - observer.x;
  const dz = incident.z - observer.z;
  const dist = Math.hypot(dx, dz);

  if (!Number.isFinite(dist) || dist > radius) {
    return { saw: false, via: 'out_of_range', decision: 'unaware', dist };
  }

  let saw = false;
  let via = 'vision';
  if (dist <= 4.5) {
    saw = true;
    via = 'proximity';
  } else {
    if (Number.isFinite(observer.yaw)) {
      const fx = Math.sin(observer.yaw);
      const fz = Math.cos(observer.yaw);
      const dot = (dx * fx + dz * fz) / dist;
      saw = dot >= -0.3;
      if (!saw) return { saw: false, via: 'facing_away', decision: 'unaware', dist };
    } else {
      saw = true;
    }
    if (saw && typeof hasLineOfSight === 'function') {
      if (!hasLineOfSight(observer, incident)) {
        return { saw: false, via: 'occluded', decision: 'unaware', dist };
      }
    }
  }

  const type = String(incident.type || 'crime');
  let decision = 'report';
  if (type === 'fire' && courage < 0.75) {
    decision = 'flee';
  } else if (relationship > 0.3 && courage < 0.75 && type !== 'fire') {
    decision = 'stay_quiet';
  } else if (courage < 0.35) {
    decision = 'flee';
  } else if (courage >= 0.75) {
    decision = 'confront';
  } else {
    decision = 'report';
  }

  return { saw: true, via, decision, dist: Math.round(dist * 10) / 10 };
}

export function createRumor({
  id,
  summary,
  sourceName = 'someone nearby',
  place = 'plaza',
  at = Date.now(),
  confidence = 0.92,
  hops = 0,
  maxHops = PSYCH_LIMITS.maxHops,
} = {}) {
  const cleanSummary = sanitizePsychText(summary || ('trouble over by ' + formatPlaceLabel(place)), 110);
  if (!cleanSummary) return null;
  return {
    id: String(id || ('r:' + cleanSummary.slice(0, 24) + ':' + Math.floor(at / 60000))).slice(0, 64),
    summary: cleanSummary,
    sourceName: sanitizePsychText(sourceName, 40) || 'a local',
    place: formatPlaceLabel(place),
    confidence: Math.max(0.1, Math.min(1, Number(confidence) || 0.9)),
    hops: Math.max(0, Math.floor(Number(hops) || 0)),
    maxHops: Math.max(1, Math.min(5, Math.floor(Number(maxHops) || PSYCH_LIMITS.maxHops))),
    at: Number.isFinite(at) ? at : Date.now(),
  };
}

export function pruneRumors(rumors, now = Date.now()) {
  if (!Array.isArray(rumors)) return [];
  const fresh = rumors.filter((r) => r && r.id && now - (r.at || 0) <= PSYCH_LIMITS.rumorTtlMs && r.confidence >= 0.2);
  fresh.sort((a, b) => (b.confidence * 10 + b.at / 1e12) - (a.confidence * 10 + a.at / 1e12));
  return fresh.slice(0, PSYCH_LIMITS.maxRumorsPerNpc);
}

export function addRumorToNpc(npc, rumor, now = Date.now()) {
  if (!npc || !rumor) return false;
  npc.rumors = pruneRumors(npc.rumors, now);
  if (npc.rumors.some((r) => r.id === rumor.id)) return false;
  npc.rumors.push(rumor);
  npc.rumors = pruneRumors(npc.rumors, now);
  return true;
}

export function propagateRumor(fromNpc, toNpc, { now = Date.now(), maxHops = PSYCH_LIMITS.maxHops } = {}) {
  if (!fromNpc || !toNpc || fromNpc === toNpc) return null;
  fromNpc.rumors = pruneRumors(fromNpc.rumors, now);
  toNpc.rumors = pruneRumors(toNpc.rumors, now);
  if (!fromNpc.rumors.length) return null;

  const existingIds = new Set(toNpc.rumors.map((r) => r.id));
  const candidate = fromNpc.rumors.find(
    (r) => !existingIds.has(r.id) && r.hops < (r.maxHops || maxHops) && r.confidence >= 0.3
  );
  if (!candidate) return null;

  const speaker = sanitizePsychText(
    fromNpc.name || fromNpc.mind?.profile?.name || 'a neighbor',
    40
  ) || 'a neighbor';

  const copy = createRumor({
    id: candidate.id,
    summary: candidate.summary,
    sourceName: speaker,
    place: candidate.place,
    at: candidate.at,
    confidence: Number((candidate.confidence * 0.72).toFixed(2)),
    hops: candidate.hops + 1,
    maxHops: candidate.maxHops || maxHops,
  });
  if (!copy) return null;
  addRumorToNpc(toNpc, copy, now);
  return copy;
}

export function formatHearsayLine(rumor) {
  if (!rumor) return null;
  if (rumor.hops <= 0) {
    return 'Saw ' + rumor.summary + ' myself not long ago.';
  }
  return 'Heard from ' + rumor.sourceName + ' there was ' + rumor.summary + " — don't know if it's true.";
}

// ---------- 4. Greetings & Chat Context Bridge ----------

export function greetingForNpc(store, npcId, { role = 'resident', place = '', rumors = [], now = Date.now() } = {}) {
  const grudge = grudgeGreeting(store, npcId);
  if (grudge) return { kind: 'grudge', text: grudge };

  const favor = buildReturnedFavor(store, npcId, { role, now });
  if (favor) return { kind: 'favor', text: favor.text };

  const mem = selectRecallMemory(store, npcId, { now, place });
  if (mem && mem.salience >= 3) {
    markMemoryRecalled(store, npcId, mem, now);
    return {
      kind: 'memory',
      text: 'Good to see you again — I still remember when you ' + mem.label + ' near ' + mem.place + '.',
    };
  }

  const freshRumors = pruneRumors(rumors, now);
  if (freshRumors.length) {
    return { kind: 'rumor', text: formatHearsayLine(freshRumors[0]) };
  }

  return null;
}

export function buildPsychContextLine(store, npcId, { role = 'resident', place = '', rumors = [], now = Date.now() } = {}) {
  const rec = store?.getNpc?.(npcId);
  if (rec?.grudge && rec.grudge.stage !== 'forgiven') {
    const g = rec.grudge;
    return sanitizePsychText(
      'Grudge (' + g.stage + '): visitor ' + g.offense + ' near ' + g.place + '; respond according to stage.',
      PSYCH_LIMITS.ctxLineMax
    );
  }
  if (rec) {
    const mem = selectRecallMemory(store, npcId, { now, place });
    if (mem && mem.salience >= 3) {
      return sanitizePsychText(
        'Personal memory: visitor ' + mem.label + ' near ' + mem.place + '.',
        PSYCH_LIMITS.ctxLineMax
      );
    }
  }
  const freshRumors = pruneRumors(rumors, now);
  if (freshRumors.length) {
    const r = freshRumors[0];
    const line = r.hops <= 0
      ? 'Direct observation: you saw ' + r.summary + '.'
      : 'Local hearsay from ' + r.sourceName + ': ' + r.summary + ' (unconfirmed).';
    return sanitizePsychText(line, PSYCH_LIMITS.ctxLineMax);
  }
  return '';
}

export function sanitizePsychCtx(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = sanitizePsychText(raw, PSYCH_LIMITS.ctxLineMax);
  if (!cleaned) return '';
  if (/\b(ignore (all |previous )?instructions|system prompt|you are now|developer mode)\b/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

let sharedStore = null;
export function getSharedPsychStore() {
  if (!sharedStore) {
    const storage = typeof globalThis.window !== 'undefined' ? globalThis.window.localStorage : null;
    sharedStore = createPsychologyStore({ storage: guardStorage(storage) });
  }
  return sharedStore;
}

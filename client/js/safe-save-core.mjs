// Safe save layer for Burn City's browser-local game saves (Jan 1, 2027).
// Inspired by the schema-validated save pattern (Zod + IndexedDB) from the open-source gamedev lists, written from
// scratch with no dependency: the client is served as static ES modules with no bundler, and Zod's browser ESM build is
// ~90 KB min for what amounts to a few dozen type/range checks here.
//
// What it adds on top of plain localStorage JSON:
//  - every guarded write is validated first; a corrupt payload (truncated JSON, wrong types, NaN/negative
//    credits/xp/counts, HP < 0, ...) is rejected and the previous save stays untouched;
//  - before a guarded write replaces a valid save, the previous valid save is copied to a backup slot
//    (bcSafeBak.<key>), so one bad write can never be the only copy;
//  - guarded reads that find the primary missing or corrupt restore the newest valid copy from the backup slot or the
//    async IndexedDB mirror (burn_city_saves_v1), instead of letting the game fall back to defaults and later save
//    those defaults over the old progress;
//  - valid saves are mirrored to IndexedDB (fire-and-forget), so losing localStorage alone doesn't lose progress.
// Only the keys registered in SAFE_SAVE_SCHEMAS are guarded; every other key passes straight through.
// Never stores wallet addresses, tokens or payment data: it only mirrors keys the games already keep locally.
// Kill switch: ?safesave=0 in the page URL turns guarding off (plain localStorage behaviour).

export const BACKUP_PREFIX = 'bcSafeBak.';
export const IDB_NAME = 'burn_city_saves_v1';
export const IDB_STORE = 'saves';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const nonNeg = (v) => finite(v) && v >= 0;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---------- schemas (strict on corruption, lenient on unknown/extra fields so future game versions keep loading) ----------

// Space War squadron save (client/space/space-combat-core.mjs createSave).
export function validateSpaceWar(v) {
  if (!isObj(v)) return 'not an object';
  for (const k of ['xp', 'kills', 'payClock', 'nextUid', 'hireSeed']) {
    if (k in v && !nonNeg(v[k])) return k + ' must be a finite number >= 0';
  }
  if ('troops' in v) {
    if (!Array.isArray(v.troops)) return 'troops must be an array';
    for (const t of v.troops) {
      if (!isObj(t)) return 'troop must be an object';
      if ('xp' in t && !nonNeg(t.xp)) return 'troop xp must be >= 0';
      if ('wounded' in t && !nonNeg(t.wounded)) return 'troop wounded must be >= 0';
      if ('hp' in t && !nonNeg(t.hp)) return 'troop hp must be >= 0';
    }
  }
  if ('crewWounded' in v) {
    if (!isObj(v.crewWounded)) return 'crewWounded must be an object';
    for (const [k, n] of Object.entries(v.crewWounded)) if (!BAD_KEYS.has(k) && !nonNeg(n)) return 'crewWounded value must be >= 0';
  }
  if ('tactic' in v && typeof v.tactic !== 'string') return 'tactic must be a string';
  return null;
}

// Orbital Frontier save (market + wing + last flown ship).
export function validateFrontier(v) {
  if (!isObj(v)) return 'not an object';
  if ('market' in v && v.market != null) {
    const m = v.market;
    if (!isObj(m)) return 'market must be an object';
    if ('credits' in m && !nonNeg(m.credits)) return 'market.credits must be a finite number >= 0';
    for (const k of ['cargo', 'inventory', 'fitted']) if (k in m && m[k] != null && !isObj(m[k])) return 'market.' + k + ' must be an object';
    if (isObj(m.cargo)) for (const n of Object.values(m.cargo)) if (!nonNeg(n)) return 'cargo count must be >= 0';
    if ('ship' in m && m.ship != null && typeof m.ship !== 'string') return 'market.ship must be a string';
    for (const k of ['hull', 'hp']) if (k in m && !nonNeg(m[k])) return 'market.' + k + ' must be >= 0';
  }
  if ('wing' in v && v.wing != null) {
    if (!isObj(v.wing) && !Array.isArray(v.wing)) return 'wing must be an object or array';
    const pilots = Array.isArray(v.wing) ? v.wing : v.wing.pilots;
    if (pilots != null && !Array.isArray(pilots)) return 'wing.pilots must be an array';
    for (const p of Array.isArray(pilots) ? pilots : []) {
      if (!isObj(p)) continue;
      for (const k of ['xp', 'hp', 'hull']) if (k in p && !nonNeg(p[k])) return 'wing pilot ' + k + ' must be >= 0';
    }
  }
  for (const k of ['lastFlownShip', 'gofShip']) if (k in v && v[k] != null && typeof v[k] !== 'string') return k + ' must be a string';
  return null;
}

// GoF outfitting bay hangar.
export function validateHangar(v) {
  if (!isObj(v)) return 'not an object';
  if ('owned' in v) {
    if (!isObj(v.owned)) return 'owned must be an object';
    for (const n of Object.values(v.owned)) if (!nonNeg(n)) return 'owned count must be >= 0';
  }
  if ('fit' in v && !isObj(v.fit)) return 'fit must be an object';
  return null;
}

// Ember Ghost memory (bc_ghost_mem_v1).
export function validateGhostMemory(v) {
  if (!isObj(v)) return 'not an object';
  if (v.v !== 1) return 'unsupported version';
  if ('visits' in v) {
    if (!isObj(v.visits)) return 'visits must be an object';
    for (const [id, r] of Object.entries(v.visits)) {
      if (BAD_KEYS.has(id) || !isObj(r)) continue;
      if ('count' in r && !nonNeg(r.count)) return 'visit count must be >= 0';
    }
  }
  if ('transmats' in v) {
    if (!isObj(v.transmats)) return 'transmats must be an object';
    for (const k of ['toDrone', 'toExplore']) if (k in v.transmats && !nonNeg(v.transmats[k])) return 'transmats.' + k + ' must be >= 0';
  }
  if ('notable' in v && !Array.isArray(v.notable)) return 'notable must be an array';
  if ('curiosity' in v && v.curiosity != null) {
    if (!isObj(v.curiosity)) return 'curiosity must be an object';
    if ('nudges' in v.curiosity && !nonNeg(v.curiosity.nudges)) return 'curiosity.nudges must be >= 0';
  }
  return null;
}

// NPC psychology memory (bc_npc_psych_v1).
export function validatePsychology(v) {
  if (!isObj(v)) return 'not an object';
  if (v.v !== 1) return 'unsupported version';
  if (!isObj(v.npcs)) return 'npcs must be an object';
  for (const [id, r] of Object.entries(v.npcs)) {
    if (BAD_KEYS.has(id) || !isObj(r)) continue;
    if ('greetings' in r && !nonNeg(r.greetings)) return 'greetings must be >= 0';
    if ('memories' in r && !Array.isArray(r.memories)) return 'memories must be an array';
    if ('grudge' in r && r.grudge != null && !isObj(r.grudge)) return 'grudge must be an object';
    if (isObj(r.grudge) && 'positiveSteps' in r.grudge && !nonNeg(r.grudge.positiveSteps)) return 'grudge.positiveSteps must be >= 0';
  }
  return null;
}

export const SAFE_SAVE_SCHEMAS = Object.freeze({
  'burn-city.space-war.v1': validateSpaceWar,
  'burn-city.orbital-frontier.v1': validateFrontier,
  'burn-city.space-hangar.v1': validateHangar,
  bc_ghost_mem_v1: validateGhostMemory,
  bc_npc_psych_v1: validatePsychology,
});

export const backupKeyFor = (key) => BACKUP_PREFIX + key;

// Validate a raw JSON string for a guarded key → { ok, value, reason }.
export function checkRaw(key, raw, schemas = SAFE_SAVE_SCHEMAS) {
  const validate = schemas[key];
  if (!validate) return { ok: true, value: undefined, reason: null };
  if (typeof raw !== 'string') return { ok: false, value: undefined, reason: 'missing' };
  let value;
  try { value = JSON.parse(raw); } catch { return { ok: false, value: undefined, reason: 'invalid JSON' }; }
  const reason = validate(value);
  return { ok: !reason, value, reason: reason || null };
}

// ---------- IndexedDB mirror (async, best effort) ----------
function openDb(idb) {
  return new Promise((resolve) => {
    try {
      if (!idb) return resolve(null);
      const req = idb.open(IDB_NAME, 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore(IDB_STORE); } catch {} };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}
function idbReq(db, mode, fn) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, mode);
      const req = fn(tx.objectStore(IDB_STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

export function createSafeSaves({ storage, indexedDB = null, schemas = SAFE_SAVE_SCHEMAS, enabled = true, now = () => Date.now(), onEvent = null } = {}) {
  const mirror = new Map();      // key -> { raw, at } from IndexedDB
  const mirrorLoaded = new Map(); // key -> Promise
  const stats = { rejected: 0, recovered: 0, mirrored: 0, lastReject: null, lastRecover: null };
  const emit = (e) => { try { onEvent && onEvent(e); } catch {} };
  const guarded = (key) => enabled && !!schemas[key] && !!storage;
  const read = (k) => { try { const v = storage.getItem(k); return typeof v === 'string' ? v : null; } catch { return null; } };
  const write = (k, v) => { try { storage.setItem(k, v); return true; } catch { return false; } };

  let dbP = null;
  const db = () => (dbP ||= openDb(indexedDB));

  function loadMirror(key) {
    if (!indexedDB) return Promise.resolve(null);
    if (!mirrorLoaded.has(key)) {
      mirrorLoaded.set(key, db().then(async (d) => {
        if (!d) return null;
        const row = await idbReq(d, 'readonly', (s) => s.get(key));
        if (row && typeof row.raw === 'string') mirror.set(key, { raw: row.raw, at: Number(row.at) || 0 });
        return mirror.get(key) || null;
      }).catch(() => null));
    }
    return mirrorLoaded.get(key);
  }

  function saveMirror(key, raw) {
    if (!indexedDB) return;
    db().then(async (d) => {
      if (!d) return;
      await idbReq(d, 'readwrite', (s) => s.put({ raw, at: now() }, key));
      mirror.set(key, { raw, at: now() });
      stats.mirrored++;
    }).catch(() => {});
  }

  // Newest valid fallback among backup slot and (already loaded) IndexedDB mirror.
  function fallback(key) {
    const bak = read(backupKeyFor(key));
    if (bak != null && checkRaw(key, bak, schemas).ok) return { raw: bak, from: 'backup' };
    const m = mirror.get(key);
    if (m && checkRaw(key, m.raw, schemas).ok) return { raw: m.raw, from: 'indexeddb' };
    return null;
  }

  function recover(key, why) {
    const fb = fallback(key);
    if (!fb) return null;
    write(key, fb.raw);
    stats.recovered++;
    stats.lastRecover = { key, from: fb.from, why };
    emit({ type: 'recover', key, from: fb.from, why });
    return fb.raw;
  }

  function getItem(key) {
    if (!guarded(key)) return storage ? storage.getItem(key) : null;
    const raw = read(key);
    if (raw != null && checkRaw(key, raw, schemas).ok) return raw;
    const why = raw == null ? 'missing' : 'corrupt';
    const fixed = recover(key, why);
    if (fixed != null) return fixed;
    // Nothing valid to restore: a corrupt primary is hidden from the game (it would otherwise be parsed into
    // defaults / zeros); a missing primary stays missing.
    return null;
  }

  function setItem(key, value) {
    if (!guarded(key)) return storage.setItem(key, value);
    const str = String(value);
    const chk = checkRaw(key, str, schemas);
    if (!chk.ok) {
      stats.rejected++;
      stats.lastReject = { key, reason: chk.reason };
      emit({ type: 'reject', key, reason: chk.reason });
      return false;
    }
    const cur = read(key);
    if (cur != null && cur !== str && checkRaw(key, cur, schemas).ok) write(backupKeyFor(key), cur);
    else if (cur != null && !checkRaw(key, cur, schemas).ok) recover(key, 'corrupt-before-write');
    const ok = write(key, str);
    if (ok) saveMirror(key, str);
    return ok;
  }

  // Preload the IndexedDB mirror for every guarded key, and restore any key whose local copies are gone.
  async function ready() {
    if (!enabled || !storage) return stats;
    await Promise.all(Object.keys(schemas).map(loadMirror));
    for (const key of Object.keys(schemas)) {
      const raw = read(key);
      if (raw == null || !checkRaw(key, raw, schemas).ok) recover(key, raw == null ? 'missing-at-boot' : 'corrupt-at-boot');
      else if (!mirror.has(key) || mirror.get(key).raw !== raw) saveMirror(key, raw);
    }
    return stats;
  }

  const wrapped = storage ? new Proxy(storage, {
    get(target, prop) {
      if (prop === 'getItem') return (k) => getItem(String(k));
      if (prop === 'setItem') return (k, v) => setItem(String(k), v);
      if (prop === 'safeSaves') return api;
      const val = Reflect.get(target, prop, target);
      return typeof val === 'function' ? val.bind(target) : val;
    },
    set(target, prop, val) { try { target[prop] = val; } catch {} return true; },
  }) : storage;

  const api = { storage: wrapped, getItem, setItem, ready, stats, guarded, loadMirror };
  return api;
}

export function safeSaveEnabled(search) {
  try { return !/[?&]safesave=0\b/.test(search ?? globalThis.location?.search ?? ''); } catch { return true; }
}

let shared = null;
// Browser singleton: guarded view of window.localStorage (or plain localStorage when disabled / unavailable).
export function safeLocalStorage() {
  if (shared) return shared.storage;
  let ls = null;
  try { ls = globalThis.localStorage || null; } catch { ls = null; }
  if (!ls) return ls;
  let idb = null;
  try { idb = globalThis.indexedDB || null; } catch { idb = null; }
  shared = createSafeSaves({ storage: ls, indexedDB: idb, enabled: safeSaveEnabled() });
  try { shared.ready(); } catch {}
  try { if (globalThis.window) globalThis.window.__bcSafeSaves = shared; } catch {}
  return shared.storage;
}
export function safeSaveStats() { return shared ? { ...shared.stats } : null; }

const guards = new WeakMap();
// Guarded view of any Storage-like object (browser localStorage or a test double). The real browser localStorage maps to
// the singleton (with the IndexedDB mirror); other objects get a lightweight guard without IndexedDB.
export function guardStorage(storage) {
  if (!storage || !safeSaveEnabled()) return storage;
  let real = null;
  try { real = globalThis.localStorage || null; } catch { real = null; }
  if (storage === real) return safeLocalStorage();
  if (storage.safeSaves) return storage;
  if (!guards.has(storage)) guards.set(storage, createSafeSaves({ storage, indexedDB: null }));
  return guards.get(storage).storage;
}

import assert from 'node:assert/strict';
import {
  createSafeSaves, guardStorage, checkRaw, backupKeyFor, safeSaveEnabled, BACKUP_PREFIX, IDB_NAME,
  validateSpaceWar, validateFrontier, validateGhostMemory, validatePsychology,
} from './safe-save-core.mjs';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    _map: m,
  };
}

// tiny in-memory IndexedDB fake (just enough for open/transaction/get/put)
function fakeIdb() {
  const data = new Map();
  return {
    data,
    open() {
      const req = {};
      setTimeout(() => {
        req.result = {
          createObjectStore() {},
          transaction() {
            return { objectStore: () => ({
              get: (k) => { const r = {}; setTimeout(() => { r.result = data.get(k); r.onsuccess && r.onsuccess(); }, 0); return r; },
              put: (v, k) => { const r = {}; data.set(k, v); setTimeout(() => { r.onsuccess && r.onsuccess(); }, 0); return r; },
            }) };
          },
        };
        req.onupgradeneeded && req.onupgradeneeded();
        req.onsuccess && req.onsuccess();
      }, 0);
      return req;
    },
  };
}
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const WAR = 'burn-city.space-war.v1';
const FRONTIER = 'burn-city.orbital-frontier.v1';
const GHOST = 'bc_ghost_mem_v1';
const PSYCH = 'bc_npc_psych_v1';
const HANGAR = 'burn-city.space-hangar.v1';

let n = 0;
const ok = (name) => { n++; console.log('  ok', name); };

// 1. schemas accept real game shapes
{
  assert.equal(validateSpaceWar({ v: 1, xp: 120, kills: 4, troops: [{ uid: 1, type: 'recruit', xp: 3, wounded: 0 }], tactic: 'follow', crewWounded: {} }), null);
  assert.equal(validateFrontier({ market: { credits: 330, cargo: { iron: 2 }, inventory: { cb1: 1 }, ship: 'cb1', fitted: {} }, wing: { pilots: [], order: 'escort' } }), null);
  assert.equal(validateFrontier({}), null);
  assert.equal(validateGhostMemory({ v: 1, visits: { plaza: { count: 2, lastAt: 5 } }, transmats: { toDrone: 1, toExplore: 0 }, notable: [], curiosity: { nudges: 0 } }), null);
  assert.equal(validatePsychology({ v: 1, npcs: { bob: { name: 'Bob', memories: [], grudge: null, greetings: 2 } } }), null);
  ok('valid saves pass their schemas');
}

// 2. corrupt shapes are rejected
{
  assert.ok(validateSpaceWar({ xp: -5 }));
  assert.ok(validateSpaceWar({ kills: null }));          // NaN serializes to null
  assert.ok(validateSpaceWar([1, 2]));
  assert.ok(validateSpaceWar({ troops: [{ xp: -1 }] }));
  assert.ok(validateFrontier({ market: { credits: -1 } }));
  assert.ok(validateFrontier({ market: { credits: null } }));
  assert.ok(validateFrontier({ market: { cargo: { iron: -3 } } }));
  assert.ok(validateFrontier({ wing: { pilots: [{ hp: -1 }] } }));
  assert.ok(validateGhostMemory({ v: 1, visits: { plaza: { count: -2 } } }));
  assert.ok(validateGhostMemory({ v: 2 }));
  assert.ok(validatePsychology({ v: 1, npcs: [] }));
  assert.ok(validatePsychology({ v: 1, npcs: { a: { greetings: -1 } } }));
  assert.equal(checkRaw(WAR, '{"xp":').ok, false);
  assert.equal(checkRaw(WAR, '{"xp":').reason, 'invalid JSON');
  assert.equal(checkRaw('some.other.key', 'not json').ok, true);
  ok('negative, NaN(null), wrong-type and truncated payloads are rejected');
}

// 3. valid writes rotate the previous valid save into the backup slot
{
  const s = memStorage();
  const g = createSafeSaves({ storage: s }).storage;
  g.setItem(WAR, JSON.stringify({ v: 1, xp: 10, kills: 1 }));
  g.setItem(WAR, JSON.stringify({ v: 1, xp: 20, kills: 2 }));
  assert.equal(JSON.parse(s.getItem(WAR)).xp, 20);
  assert.equal(JSON.parse(s.getItem(backupKeyFor(WAR))).xp, 10);
  assert.ok(backupKeyFor(WAR).startsWith(BACKUP_PREFIX));
  ok('backup slot keeps the previous valid save');
}

// 4. invalid writes are rejected and never overwrite the valid save
{
  const s = memStorage();
  const api = createSafeSaves({ storage: s });
  const g = api.storage;
  const good = JSON.stringify({ market: { credits: 500, ship: 'cb1' } });
  g.setItem(FRONTIER, good);
  assert.equal(g.setItem(FRONTIER, JSON.stringify({ market: { credits: -1 } })), false);
  assert.equal(g.setItem(FRONTIER, JSON.stringify({ market: { credits: NaN } })), false);   // -> null
  assert.equal(g.setItem(FRONTIER, '{"market":{"credits":5'), false);
  assert.equal(g.setItem(FRONTIER, 'null'), false);
  assert.equal(s.getItem(FRONTIER), good);
  assert.equal(api.stats.rejected, 4);
  ok('corrupt writes (negative / NaN gold, truncated JSON) rejected without overwriting');
}

// 5. corrupt or missing primary recovers from the backup slot on read
{
  const good = JSON.stringify({ v: 1, xp: 77, kills: 3 });
  const s = memStorage({ [WAR]: '{"v":1,"xp":', [backupKeyFor(WAR)]: good });
  const api = createSafeSaves({ storage: s });
  assert.equal(api.storage.getItem(WAR), good);
  assert.equal(s.getItem(WAR), good);
  assert.equal(api.stats.recovered, 1);
  const s2 = memStorage({ [backupKeyFor(GHOST)]: JSON.stringify({ v: 1, visits: {} }) });
  const api2 = createSafeSaves({ storage: s2 });
  assert.equal(api2.storage.getItem(GHOST), s2.getItem(backupKeyFor(GHOST)));
  ok('corrupt / missing primary restored from backup on read');
}

// 6. corrupt primary with no backup is hidden (returns null) and left in place until a valid write
{
  const s = memStorage({ [PSYCH]: '{bad json' });
  const api = createSafeSaves({ storage: s });
  assert.equal(api.storage.getItem(PSYCH), null);
  assert.equal(s.getItem(PSYCH), '{bad json');
  api.storage.setItem(PSYCH, JSON.stringify({ v: 1, npcs: {} }));
  assert.equal(s.getItem(PSYCH), JSON.stringify({ v: 1, npcs: {} }));
  assert.equal(s.getItem(backupKeyFor(PSYCH)), null);   // corrupt copy never becomes the backup
  ok('corrupt primary without backup reads as empty; corrupt copy not backed up');
}

// 7. unguarded keys pass straight through, Storage API otherwise intact
{
  const s = memStorage();
  const g = createSafeSaves({ storage: s }).storage;
  g.setItem('bc_quality', 'low');
  g.setItem('hf_war_owner', 'cmdr-abc');
  assert.equal(g.getItem('bc_quality'), 'low');
  assert.equal(s.getItem(backupKeyFor('bc_quality')), null);
  assert.equal(g.length, 2);
  g.removeItem('bc_quality');
  assert.equal(g.getItem('bc_quality'), null);
  ok('unguarded keys untouched');
}

// 8. IndexedDB mirror: saved on write, restores when localStorage copies are gone
{
  const idb = fakeIdb();
  assert.equal(IDB_NAME, 'burn_city_saves_v1');
  const s = memStorage();
  const api = createSafeSaves({ storage: s, indexedDB: idb });
  const good = JSON.stringify({ v: 1, npcs: { bob: { greetings: 3 } } });
  api.storage.setItem(PSYCH, good);
  await tick(30);
  assert.equal(idb.data.get(PSYCH)?.raw, good);
  // simulate localStorage wiped for this key (primary + backup)
  s.removeItem(PSYCH);
  const api2 = createSafeSaves({ storage: s, indexedDB: idb });
  await api2.ready();
  assert.equal(s.getItem(PSYCH), good);
  assert.equal(api2.stats.lastRecover.from, 'indexeddb');
  ok('IndexedDB mirror restores progress after localStorage loss');
}

// 9. guardStorage wraps test doubles once; kill switch
{
  const s = memStorage();
  const a = guardStorage(s), b = guardStorage(s);
  assert.equal(a, b);
  assert.equal(guardStorage(null), null);
  assert.equal(safeSaveEnabled('?safesave=0'), false);
  assert.equal(safeSaveEnabled('?x=1'), true);
  const off = createSafeSaves({ storage: s, enabled: false }).storage;
  off.setItem(WAR, 'garbage');
  assert.equal(s.getItem(WAR), 'garbage');
  ok('guardStorage memoized; ?safesave=0 disables guarding');
}

// 10. hangar schema
{
  assert.equal(checkRaw(HANGAR, JSON.stringify({ owned: { armor1: 1 }, fit: {} })).ok, true);
  assert.equal(checkRaw(HANGAR, JSON.stringify({ owned: { armor1: -1 } })).ok, false);
  ok('hangar schema');
}

console.log('safe-save-core: ' + n + ' checks passed');

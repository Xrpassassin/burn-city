// The Ledger of Deeds (quest board in the Undercroft): daily + weekly Dawnmere Vale / Undercroft RPG deeds.
// LOCAL ONLY: progress is READ (never written) from the Undercroft RPG's own save (localStorage.bcUndercroftRPG, its `deeds`
// counters, recorded by the RPG through client/undercroft/deeds.mjs). This board keeps only which deeds it picked for the current
// day/week under its own key. No items, gold or anything of value are awarded: finishing a deed is bragging rights on this device.
// Pure functions, testable in node.
import { dayKey, weekKey, progress, contractsLeft } from '../undercroft/deeds.mjs';
export { dayKey, weekKey };
export const STORE_KEY = 'bcUndercroftDeeds';
export const RPG_KEY = 'bcUndercroftRPG';
// `left`: only offered while the hero still has that many contracts to finish (picks are then frozen for the day/week)
export const DAILY = [
  { id: 'd-undead', metric: 'undead', n: 6, text: 'Put 6 risen dead back to rest' },
  { id: 'd-beast', metric: 'beast', n: 4, text: 'Hunt 4 beasts of the Vale (wolves, boars, spiders)' },
  { id: 'd-camp', metric: 'camp', n: 1, text: 'Clear a camp in Dawnmere Vale' },
  { id: 'd-visit', metric: 'visit', n: 3, text: 'Visit 3 landmarks of Dawnmere Vale' },
  { id: 'd-rest', metric: 'rest', n: 1, text: 'Rest a night at the Pale Hart in Ashwick' },
  { id: 'd-foe', metric: 'foe', n: 5, text: 'Drive off 5 Redcap brigands in Dawnmere Vale' },
  { id: 'd-contract', metric: 'contract', n: 1, left: 1, text: 'Finish a contract for Ashwick, the Crossing or the Undercroft' },
];
export const WEEKLY = [
  { id: 'w-undead', metric: 'undead', n: 40, text: 'Put 40 risen dead back to rest this week' },
  { id: 'w-beast', metric: 'beast', n: 20, text: 'Hunt 20 beasts of the Vale this week' },
  { id: 'w-camp', metric: 'camp', n: 5, text: 'Clear 5 camps in Dawnmere Vale this week' },
  { id: 'w-visit', metric: 'visit', n: 5, text: 'Visit 5 different landmarks this week' },
  { id: 'w-rest', metric: 'rest', n: 3, text: 'Rest at the Pale Hart 3 times this week' },
  { id: 'w-foe', metric: 'foe', n: 25, text: 'Drive off 25 Redcap brigands this week' },
  { id: 'w-contract', metric: 'contract', n: 2, left: 2, text: 'Finish 2 contracts this week' },
];
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function pick(pool, key, n) {   // deterministic, distinct
  const a = pool.slice(), out = []; let h = hash(key);
  while (out.length < n && a.length) { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; out.push(a.splice(h % a.length, 1)[0]); }
  return out;
}
// Read-only view of the RPG save string: the hero's name + created stamp, quest states and the deeds block. Nothing else is kept.
export function rpgFrom(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let s; try { s = JSON.parse(raw); } catch { return null; }
  if (!s || typeof s !== 'object' || !s.hero || typeof s.hero !== 'object') return null;
  const H = s.hero, created = Number.isFinite(+H.created) ? +H.created : 0;
  return { name: String(H.name || 'Wanderer').replace(/[<>&"]/g, '').slice(0, 18), created, save: { hero: { created }, deeds: s.deeds, quests: s.quests, ashwick: s.ashwick, vale2: s.vale2 } };
}
// state: the board's own stored object (or null); rpgRaw: localStorage[RPG_KEY] string.
// Returns { state (to store), daily: [...], weekly: [...], hasChar, name }.
export function board(state, rpgRaw, now = new Date()) {
  const m = rpgFrom(rpgRaw), dk = dayKey(now), wk = weekKey(now);
  const st = state && typeof state === 'object' ? { ...state } : {}, left = m ? contractsLeft(m.save) : 0, who = m ? m.created : 0;
  const freeze = (slot, key, pool, tag) => {   // picks are frozen per day/week (and per hero) so finishing a contract never reshuffles the board
    const ok = slot && slot.key === key && slot.who === who && Array.isArray(slot.ids) && slot.ids.length === 3 && slot.ids.every(id => pool.some(q => q.id === id));
    if (ok) return slot; const avail = pool.filter(q => !q.left || left >= q.left);
    return { key, who, ids: pick(avail, tag + key, 3).map(q => q.id) };
  };
  st.daily = freeze(st.daily, dk, DAILY, 'd'); st.weekly = freeze(st.weekly, wk, WEEKLY, 'w');
  const p = m ? progress(m.save, now) : null;
  const rows = (pool, slot, cur) => slot.ids.map(id => pool.find(q => q.id === id)).map(q => {
    const got = cur ? Math.max(0, Math.min(q.n, cur[q.metric] || 0)) : 0;
    return { id: q.id, text: q.text, n: q.n, got, done: !!m && got >= q.n };
  });
  return { state: st, hasChar: !!m, name: m ? m.name : '', dayKey: dk, weekKey: wk, daily: rows(DAILY, st.daily, p && p.day), weekly: rows(WEEKLY, st.weekly, p && p.week) };
}

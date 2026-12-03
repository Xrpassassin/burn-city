// The Ledger of Deeds counters for the Undercroft RPG (Dawnmere Vale, Ashwick, the Pale Hart and the Ruins of Vael Ithren).
// The RPG records what the hero did today / this week into its OWN save (localStorage.bcUndercroftRPG, save.deeds):
//   save.deeds = { h: hero.created, d: 'YYYY-MM-DD' (UTC), w: 'YYYY-Www' (ISO week, UTC), day: {metric: n, v: {poiId: 1}}, week: {...} }
// The Undercroft hub only READS it (client/js/underground-quests.mjs) to show the board. LOCAL ONLY, no rewards: a deed is
// bragging rights on this device. No DOM, no three.js, no imports, so both the RPG and the hub can load it cheaply.
export const METRICS = ['undead', 'beast', 'camp', 'visit', 'rest', 'contract', 'foe'];   // 'foe' (Dawnmere 2): living foes such as the Redcap brigands; old saves simply have none
// every contract the hero can finish: the Undercroft quests (rpg-core QUESTS) + the Ashwick folk quests (ashwick-quests QUESTS)
export const CONTRACTS = ['lumen', 'tithe', 'bloom', 'debt', 'watch', 'letter', 'redcaps', 'grimjaw', 'ashmane', 'brood', 'thornmother'];   // + Dawnmere 2 town quests (vale-quests, save.vale2.q)
// landmarks that count for "visit" deeds (the Mouth is where the Descent Gate drops you, so it never counts)
export const LANDMARKS = ['shrine', 'ashwick', 'inn', 'camp', 'waystone', 'mirror', 'crossing', 'outpost', 'tarn', 'ravine'];   // + Dawnmere 2 towns and sights
const pad = n => String(n).padStart(2, '0');
export function dayKey(d = new Date()) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
export function weekKey(d = new Date()) {   // ISO-8601 week, UTC (rolls over Monday 00:00 UTC)
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `${t.getUTCFullYear()}-W${pad(Math.ceil(((t - y0) / 864e5 + 1) / 7))}`;
}
const KEY_D = /^\d{4}-\d{2}-\d{2}$/, KEY_W = /^\d{4}-W\d{2}$/;
const cnt = v => (Number.isFinite(+v) ? Math.min(9999, Math.max(0, Math.floor(+v))) : 0);
function cleanSlot(r) {
  const o = {}; if (!r || typeof r !== 'object') return o;
  for (const m of METRICS) if (m !== 'visit' && cnt(r[m])) o[m] = cnt(r[m]);
  if (r.v && typeof r.v === 'object') { const v = {}; for (const id of LANDMARKS) if (r.v[id]) v[id] = 1; if (Object.keys(v).length) o.v = v; }
  return o;
}
// validate a stored deeds block (migration-safe: anything missing or malformed becomes an empty block)
export function cleanDeeds(raw) {
  const o = { h: 0, d: '', w: '', day: {}, week: {} }; if (!raw || typeof raw !== 'object') return o;
  o.h = Number.isFinite(+raw.h) ? Math.max(0, +raw.h) : 0; o.d = KEY_D.test(raw.d) ? raw.d : ''; o.w = KEY_W.test(raw.w) ? raw.w : '';
  o.day = o.d ? cleanSlot(raw.day) : {}; o.week = o.w ? cleanSlot(raw.week) : {}; return o;
}
// roll the block to `now` for this hero (new day / new week / new hero start from zero). Mutates and returns save.deeds.
export function roll(save, now = new Date()) {
  const D = save.deeds = cleanDeeds(save.deeds), h = (save.hero && save.hero.created) || 0, dk = dayKey(now), wk = weekKey(now);
  if (D.h !== h) { D.h = h; D.d = ''; D.w = ''; }
  if (D.d !== dk) { D.d = dk; D.day = {}; }
  if (D.w !== wk) { D.w = wk; D.week = {}; }
  return D;
}
// count something the hero did. Returns true when it changed the save (callers persist then).
export function tally(save, metric, n = 1, now = new Date()) {
  if (!save || !save.hero || !METRICS.includes(metric) || metric === 'visit' || !(n > 0)) return false;
  const D = roll(save, now); for (const s of [D.day, D.week]) s[metric] = cnt((s[metric] || 0) + n); return true;
}
// a landmark visited; distinct per day and per week. Returns true only the first time today / this week.
export function visit(save, id, now = new Date()) {
  if (!save || !save.hero || !LANDMARKS.includes(id)) return false;
  const o = save.deeds, h = save.hero.created || 0;   // fast path (called every frame near a landmark): already counted today and this week
  if (o && o.h === h && o.day && o.day.v && o.day.v[id] && o.week && o.week.v && o.week.v[id] && o.d === dayKey(now) && o.w === weekKey(now)) return false;
  const D = roll(save, now); let ch = false; for (const s of [D.day, D.week]) { s.v = s.v || {}; if (!s.v[id]) { s.v[id] = 1; ch = true; } } return ch;
}
// kill -> which deed it feeds (rpg-core ENEMY kinds: undead flag, foe flag for living outlaws, everything else is a beast)
export const killMetric = (undead, foe) => (undead ? 'undead' : foe ? 'foe' : 'beast');
// read-only progress for one hero at `now` (zeros for an old day/week or another hero)
export function progress(save, now = new Date()) {
  const D = cleanDeeds(save && save.deeds), h = (save && save.hero && save.hero.created) || 0, same = D.h === h;
  const view = s => { const o = {}; for (const m of METRICS) o[m] = m === 'visit' ? Object.keys(s.v || {}).length : s[m] || 0; return o; };
  return { day: view(same && D.d === dayKey(now) ? D.day : {}), week: view(same && D.w === weekKey(now) ? D.week : {}) };
}
// contracts this hero can still finish (rpg-core quests + Ashwick quests)
export function contractsLeft(save) {
  const q = (save && save.quests) || {}, a = (save && save.ashwick) || {}, v = (save && save.vale2 && save.vale2.q) || {};
  return CONTRACTS.filter(id => !((q[id] && q[id].s === 'done') || (a[id] && a[id].s === 'done') || (v[id] && v[id].s === 'done'))).length;
}

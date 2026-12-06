// Dawnmere 2 save block (save.vale2), validated by rpg-core. No imports, so rpg-core stays light.
// { q: { questId: { s: 'active'|'ready'|'done', n } }, boss: epoch ms,
//   Fernhollow story (vale-story.mjs): st: { questId: { s, i: step, n, c: choice } }, rel: { npc: -5..5 }, fl: { flag: 1 }, tr: [tracked ids] }
// sold: { d, v } sold-out vendor rows for one day (Dec 5, 2026; optional).
// Older saves simply lack st/rel/fl/tr and start empty; unknown or malformed entries are dropped.
export function cleanVale2(raw) {
  const o = { q: {}, st: {}, rel: {}, fl: {}, tr: [] }; if (!raw || typeof raw !== 'object') return o;
  if (raw.q && typeof raw.q === 'object') for (const [id, v] of Object.entries(raw.q)) { if (!/^\w{1,16}$/.test(id) || !v || typeof v !== 'object' || !['active', 'ready', 'done'].includes(v.s)) continue; o.q[id] = { s: v.s, n: Number.isFinite(+v.n) ? Math.max(0, Math.min(99, Math.floor(+v.n))) : 0 }; }
  if (Number.isFinite(+raw.boss) && +raw.boss > 0) o.boss = Math.min(9e15, +raw.boss);
  const w = v => String(v || '').replace(/[^\w]/g, '').slice(0, 12), n = (v, hi) => Number.isFinite(+v) ? Math.max(0, Math.min(hi, Math.floor(+v))) : 0;
  if (raw.st && typeof raw.st === 'object') for (const [id, v] of Object.entries(raw.st)) { if (!/^\w{1,16}$/.test(id) || !v || typeof v !== 'object' || !['active', 'ready', 'done'].includes(v.s)) continue; const e = { s: v.s, i: n(v.i, 12), n: n(v.n, 99) }; if (v.c) e.c = w(v.c); o.st[id] = e; }
  if (raw.rel && typeof raw.rel === 'object') for (const [id, v] of Object.entries(raw.rel)) if (/^\w{1,16}$/.test(id) && Number.isFinite(+v)) o.rel[id] = Math.max(-5, Math.min(5, Math.round(+v)));
  if (raw.fl && typeof raw.fl === 'object') for (const [id, v] of Object.entries(raw.fl)) if (/^\w{1,16}$/.test(id) && v) o.fl[id] = 1;
  if (Array.isArray(raw.tr)) for (const id of raw.tr.slice(0, 12)) if (o.tr.length < 3 && typeof id === 'string' && /^\w{1,16}$/.test(id) && !o.tr.includes(id)) o.tr.push(id);
  // sold-out vendor rows for one day (loot-ui.js): { d: day number, v: { npc: [row indexes 0..19] } }; optional, absent in old saves
  if (raw.sold && typeof raw.sold === 'object' && Number.isFinite(+raw.sold.d) && +raw.sold.d > 0 && raw.sold.v && typeof raw.sold.v === 'object') {
    const v = {}; for (const [id, a] of Object.entries(raw.sold.v).slice(0, 12)) { if (!/^\w{1,16}$/.test(id) || !Array.isArray(a)) continue; const k = [...new Set(a.slice(0, 40).map(x => Math.floor(+x)).filter(x => Number.isFinite(x) && x >= 0 && x < 20))].slice(0, 20); if (k.length) v[id] = k; }
    o.sold = { d: Math.min(1e7, Math.floor(+raw.sold.d)), v };
  }
  return o;
}

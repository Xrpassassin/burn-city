// Dawnmere 2 save block (save.vale2), validated by rpg-core. No imports, so rpg-core stays light.
// { q: { questId: { s: 'active'|'ready'|'done', n } }, boss: epoch ms,
//   Fernhollow story (vale-story.mjs): st: { questId: { s, i: step, n, c: choice } }, rel: { npc: -5..5 }, fl: { flag: 1 }, tr: [tracked ids] }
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
  return o;
}

// Dawnmere 2 save block (save.vale2), validated by rpg-core. No imports, so rpg-core stays light.
// { q: { questId: { s: 'active'|'ready'|'done', n } }, boss: epoch ms }
export function cleanVale2(raw) {
  const o = { q: {} }; if (!raw || typeof raw !== 'object') return o;
  if (raw.q && typeof raw.q === 'object') for (const [id, v] of Object.entries(raw.q)) { if (!/^\w{1,16}$/.test(id) || !v || typeof v !== 'object' || !['active', 'ready', 'done'].includes(v.s)) continue; o.q[id] = { s: v.s, n: Number.isFinite(+v.n) ? Math.max(0, Math.min(99, Math.floor(+v.n))) : 0 }; }
  if (Number.isFinite(+raw.boss) && +raw.boss > 0) o.boss = Math.min(9e15, +raw.boss);
  return o;
}

// Talents v1 for the Undercroft / Dawnmere RPG: one talent point per level gained, three small trees (Blade, Warden, Wild),
// passives that change derived stats, two hotbar upgrades (Rending Cleave, Deep Second Wind) and one unlock (War Cry).
// Pure and import-free (rpg-core imports it). Node-tested in talents.test.mjs.
// Save: hero.tal = { nodeId: rank } inside the existing bcUndercroftRPG save. Points are derived from the level (lvl - 1), so old
// saves need no migration: they simply arrive with unspent points. cleanTalents() drops unknown ids, clamps ranks, drops nodes
// whose tree requirement is no longer met and refunds from the deepest tier first if more is spent than the level allows.
// Kill switch: ?talents=0 (no panel, no stat changes, no War Cry; ranks stay in the save untouched).
export const ON = (() => { try { return !/[?&]talents=0\b/.test(globalThis.location ? globalThis.location.search : ''); } catch (e) { return true; } })();

export const TREES = {
  blade: { n: 'Blade', ic: '⚔', d: 'Offence: harder, faster, sharper blows. Upgrades Cleave and teaches War Cry.' },
  warden: { n: 'Warden', ic: '🛡', d: 'Defence: more health, thicker armor, a better shield. Upgrades Second Wind.' },
  wild: { n: 'Wild', ic: '🏹', d: 'Footwork, breath, the bow and the old fire.' },
};
export const TREE_IDS = Object.keys(TREES);
// tier: 1 (open), 2 (needs 3 points in the tree), 3 (needs 6). fx per rank.
export const NODES = {
  b_edge: { tree: 'blade', tier: 1, n: 'Honed Edge', max: 3, d: r => `+${4 * r}% melee damage`, fx: { meleePct: .04 } },
  b_keen: { tree: 'blade', tier: 1, n: 'Keen Eye', max: 3, d: r => `+${2 * r}% critical chance`, fx: { crit: .02 } },
  b_tempo: { tree: 'blade', tier: 2, n: 'Battle Tempo', max: 2, d: r => `+${4 * r}% attack speed`, fx: { spdPct: .04 } },
  b_cleave: { tree: 'blade', tier: 2, n: 'Rending Cleave', max: 1, ab: 1, d: () => 'Cleave: 2.5 s shorter cooldown and +20% damage', fx: { cleaveCd: -2.5, cleaveDmg: .2 } },
  b_cry: { tree: 'blade', tier: 3, n: 'War Cry', max: 1, ab: 1, d: () => 'New ability (7 / T): stagger foes around you and deal +15% damage for 8 s', fx: { warcry: 1 } },
  w_hide: { tree: 'warden', tier: 1, n: 'Thick Hide', max: 3, d: r => `+${8 * r} health`, fx: { hp: 8 } },
  w_iron: { tree: 'warden', tier: 1, n: 'Iron Skin', max: 3, d: r => `+${6 * r}% armor rating`, fx: { arPct: .06 } },
  w_wall: { tree: 'warden', tier: 2, n: 'Shieldwall', max: 2, d: r => `+${3 * r}% block, ${r} less stamina per block`, fx: { blk: .03, blockSt: -1 } },
  w_wind: { tree: 'warden', tier: 2, n: 'Deep Second Wind', max: 1, ab: 1, d: () => 'Second Wind: 10 s shorter cooldown, heals 8% more', fx: { rallyCd: -10, rallyHp: .08 } },
  w_stand: { tree: 'warden', tier: 3, n: 'Unyielding', max: 1, d: () => '+20 health and +8% armor rating', fx: { hp: 20, arPct: .08 } },
  g_fleet: { tree: 'wild', tier: 1, n: 'Fleet-Footed', max: 3, d: r => `+${3 * r}% movement speed`, fx: { move: .03 } },
  g_lungs: { tree: 'wild', tier: 1, n: 'Long Lungs', max: 3, d: r => `+${8 * r} stamina, +${6 * r}% stamina recovery`, fx: { st: 8, stRegen: .06 } },
  g_hawk: { tree: 'wild', tier: 2, n: 'Hawk Eye', max: 2, d: r => `+${6 * r}% ranged damage`, fx: { rangedPct: .06 } },
  g_ember: { tree: 'wild', tier: 2, n: 'Ember Heart', max: 2, d: r => `+${8 * r}% Firebolt damage and Heal`, fx: { fire: .08, heal: .08 } },
  g_grace: { tree: 'wild', tier: 3, n: 'Wild Grace', max: 1, d: () => 'Dodges cost 20% less stamina, +5% movement speed', fx: { dodge: -.2, move: .05 } },
};
export const NODE_IDS = Object.keys(NODES);
export const TIER_NEED = { 1: 0, 2: 3, 3: 6 };
export const MAX_POINTS = 29;   // MAX_LVL 30 - 1

const rk = (T, id) => Math.max(0, Math.min(NODES[id] ? NODES[id].max : 0, Math.floor(+((T || {})[id]) || 0)));
export const points = H => Math.max(0, Math.min(MAX_POINTS, ((H && H.lvl) || 1) - 1));
export const rank = (H, id) => rk(H && H.tal, id);
export const spentIn = (T, tree) => NODE_IDS.reduce((a, id) => a + (NODES[id].tree === tree ? rk(T, id) : 0), 0);
export const spent = H => NODE_IDS.reduce((a, id) => a + rk(H && H.tal, id), 0);
export const free = H => Math.max(0, points(H) - spent(H));

// why a node can't take another point (null = it can)
export function blocked(H, id) {
  const N = NODES[id]; if (!N) return 'unknown'; if (!ON) return 'off';
  if (rank(H, id) >= N.max) return 'max';
  if (spentIn(H && H.tal, N.tree) < TIER_NEED[N.tier]) return 'tier';
  if (free(H) <= 0) return 'points';
  return null;
}
export const REASON = { max: 'Fully learned.', tier: 'Needs more points in this tree.', points: 'No talent points left. Gain a level.', off: 'Talents are off.', unknown: '' };
export function buy(H, id) { if (blocked(H, id)) return false; H.tal = H.tal || {}; H.tal[id] = rank(H, id) + 1; return true; }

// retraining at the smith: costs gold, refunds every point
export const respecCost = H => Math.round(20 + 12 * Math.max(1, (H && H.lvl) || 1));
export function respec(H) {
  if (!H || !spent(H)) return { ok: false, why: 'nothing' };
  const c = respecCost(H); if ((H.gold || 0) < c) return { ok: false, why: 'gold', cost: c };
  H.gold -= c; H.tal = {}; return { ok: true, cost: c };
}

// save cleaner: lvl = the hero's (already clamped) level
export function cleanTalents(raw, lvl = 1) {
  const T = {}; if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return T;
  for (const id of NODE_IDS) { const r = rk(raw, id); if (r) T[id] = r; }
  // tier requirements, in tier order, against what is left in the tree below
  for (const tier of [2, 3]) for (const id of NODE_IDS) { const N = NODES[id]; if (N.tier !== tier || !T[id]) continue; let below = 0; for (const j of NODE_IDS) if (NODES[j].tree === N.tree && NODES[j].tier < tier) below += T[j] || 0; if (below < TIER_NEED[tier]) delete T[id]; }
  // over budget (a level-clamped or hand-edited save): refund from the deepest tier, last node first
  let over = NODE_IDS.reduce((a, id) => a + (T[id] || 0), 0) - Math.max(0, Math.min(MAX_POINTS, lvl - 1));
  const order = NODE_IDS.slice().sort((a, b) => NODES[b].tier - NODES[a].tier || NODE_IDS.indexOf(b) - NODE_IDS.indexOf(a));
  for (const id of order) { while (over > 0 && T[id]) { T[id]--; over--; if (!T[id]) delete T[id]; } }
  // refunds can break a deeper node's requirement again
  for (const tier of [2, 3]) for (const id of NODE_IDS) { const N = NODES[id]; if (N.tier !== tier || !T[id]) continue; let below = 0; for (const j of NODE_IDS) if (NODES[j].tree === N.tree && NODES[j].tier < tier) below += T[j] || 0; if (below < TIER_NEED[tier]) delete T[id]; }
  return T;
}

// summed effects of a hero's talents (all zero when off)
export function mods(H) {
  const M = { meleePct: 0, rangedPct: 0, crit: 0, spdPct: 0, hp: 0, arPct: 0, blk: 0, blockSt: 0, move: 0, st: 0, stRegen: 0, fire: 0, heal: 0, dodge: 0, cleaveCd: 0, cleaveDmg: 0, rallyCd: 0, rallyHp: 0, warcry: 0 };
  if (!ON || !H || !H.tal) return M;
  for (const id of NODE_IDS) { const r = rk(H.tal, id); if (!r) continue; for (const [k, v] of Object.entries(NODES[id].fx)) M[k] += k === 'warcry' || NODES[id].ab ? v : v * r; }
  for (const k of Object.keys(M)) M[k] = Math.round(M[k] * 1e4) / 1e4;
  return M;
}
// apply talent effects to rpg-core stats() output (returns the same object)
export function applyStats(S, H) {
  const M = mods(H); if (!ON) return S;
  S.hp = Math.round(S.hp + M.hp); S.st = Math.round(S.st + M.st);
  S.dmg *= 1 + (S.ranged ? M.rangedPct : M.meleePct);
  S.ar = Math.round(S.ar * (1 + M.arPct)); S.armorRed = Math.min(.6, S.ar / (S.ar + 40));
  S.crit += M.crit; S.atkSpd *= 1 + (S.ranged ? 0 : M.spdPct); S.spd *= 1 + M.move;
  S.blockRed = Math.min(.92, S.blockRed + M.blk); S.blockSt = Math.max(3, S.blockSt + M.blockSt);
  S.stRegen *= 1 + M.stRegen; S.dodgeCost = Math.max(8, S.dodgeCost * (1 + M.dodge));
  S.fire *= 1 + M.fire; S.heal *= 1 + M.heal;
  return S;
}
// ability hooks for abilities.mjs: { cleaveCd, cleaveDmg, rallyCd, rallyHp, warcry }
export function abilityMods(H) { const M = mods(H); return { cleaveCd: M.cleaveCd, cleaveDmg: M.cleaveDmg, rallyCd: M.rallyCd, rallyHp: M.rallyHp, warcry: !!M.warcry }; }
// panel model: per tree, nodes grouped by tier with rank/state
export function view(H) {
  return TREE_IDS.map(t => ({ id: t, ...TREES[t], spent: spentIn(H && H.tal, t), tiers: [1, 2, 3].map(tier => ({ tier, need: TIER_NEED[tier], open: spentIn(H && H.tal, t) >= TIER_NEED[tier],
    nodes: NODE_IDS.filter(id => NODES[id].tree === t && NODES[id].tier === tier).map(id => { const N = NODES[id], r = rank(H, id), why = blocked(H, id);
      return { id, n: N.n, r, max: N.max, ab: !!N.ab, now: r ? N.d(r) : '', next: r < N.max ? N.d(r + 1) : '', can: !why, why }; }) })) }));
}

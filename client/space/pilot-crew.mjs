// Local, fictional wing economy. Rendering and encounter resolution live in the space runtime.
export const WING_CAPACITY = 4;
export const PILOT_XP_LEVELS = Object.freeze([0, 40, 105, 200, 330, 500, 710]);

const pilot = (id, name, role, grade, cost, damage, guard, mining, description) => Object.freeze({
  id, name, role, grade, cost, stats: Object.freeze({ damage, guard, mining }), description,
});

export const CREW_ROSTER = Object.freeze([
  pilot('rook-sato', 'Rook Sato', 'Interceptor', 'Rookie', 70, 2.7, .025, .02,
    'A cheap and aggressive escort who can grow into an ace.'),
  pilot('mara-vale', 'Mara Vale', 'Vanguard', 'Rookie', 85, 1.65, .105, .025,
    'A convoy veteran in a battered heavy fighter.'),
  pilot('tess-flint', 'Tess Flint', 'Prospector', 'Rookie', 80, .95, .035, .15,
    'A belt runner whose old drill can outwork most fighter crews.'),
  pilot('nyx-arclight', 'Nyx Arclight', 'Interceptor', 'Veteran', 245, 5.3, .05, .03,
    'A specialist in fast attack runs. Expensive, useful from the first sortie.'),
  pilot('iva-basalt', 'Iva Basalt', 'Vanguard', 'Veteran', 275, 2.7, .19, .035,
    'A former station defender who can keep a convoy together under fire.'),
  pilot('oren-ash', 'Oren Ash', 'Prospector', 'Veteran', 220, 1.65, .055, .25,
    'A deep-belt operator who knows how to coax more out of a seam.'),
]);

const orders = {
  escort: ['Escort', 'Stay with you and respond to threats.', 1, 1, .25],
  engage: ['Engage', 'Attack hostile ships. Less protection for you.', 1.45, .40, 0],
  defend: ['Defend', 'Fly close and screen incoming fire.', .55, 1.65, 0],
  mine: ['Mine', 'Work the asteroid field. Less combat cover.', .25, .45, 1.50],
  retreat: ['Fall back', 'Disengage the wing. Reserved pilots deal no damage.', 0, 0, 0],
};
export const CREW_ORDERS = Object.freeze(Object.fromEntries(Object.entries(orders).map(
  ([id, [name, description, damage, guard, mining]]) => [id, Object.freeze({
    id, label: name, name, description, damage, guard, mining,
  })],
)));

const skill = (id, name, role, level, requires, description, effects, cost = 1) => Object.freeze({
  id, name, role, level, requires: Object.freeze(requires), description, effects: Object.freeze(effects), cost,
});

// Interceptors, Vanguards and Prospectors share two fundamentals, then branch into
// independent role paths so a crew can be built for different tactics.
export const CREW_SKILLS = Object.freeze([
  skill('formation', 'Formation Drill', null, 2, [], '+3% incoming damage screened before order modifiers.', { guard: .03 }),
  skill('focus-fire', 'Focus Fire', null, 2, [], '+0.8 damage/sec before order modifiers.', { damage: .8 }),
  skill('intercept', 'Quick Intercept', 'Interceptor', 3, ['formation'], '+5% screening and +1 damage/sec.', { guard: .05, damage: 1 }),
  skill('afterburn', 'Afterburn Run', 'Interceptor', 3, ['focus-fire'], '+1.65 damage/sec.', { damage: 1.65 }),
  skill('crossfire', 'Crossfire Ace', 'Interceptor', 5, ['afterburn'], '+2.4 damage/sec. Cost: 2 points.', { damage: 2.4 }, 2),
  skill('screen', 'Shield Screen', 'Vanguard', 3, ['formation'], '+8% screening.', { guard: .08 }),
  skill('counter', 'Counterstrike', 'Vanguard', 3, ['focus-fire'], '+1.3 damage/sec and +2% screening.', { damage: 1.3, guard: .02 }),
  skill('bulwark', 'Bulwark', 'Vanguard', 5, ['screen'], '+12% screening. Cost: 2 points.', { guard: .12 }, 2),
  skill('survey', 'Lode Survey', 'Prospector', 3, ['formation'], '+12% ore yield before order modifiers.', { mining: .12 }),
  skill('salvage', 'Combat Salvager', 'Prospector', 3, ['focus-fire'], '+5% ore yield and +0.9 damage/sec.', { mining: .05, damage: .9 }),
  skill('deep-core', 'Deep Core', 'Prospector', 5, ['survey'], '+16% ore yield. Cost: 2 points.', { mining: .16 }, 2),
]);

const pilotsById = new Map(CREW_ROSTER.map(p => [p.id, p]));
const skillsById = new Map(CREW_SKILLS.map(s => [s.id, s]));
const hasOrder = order => Object.hasOwn(CREW_ORDERS, order);
const maxXp = PILOT_XP_LEVELS.at(-1);
const safeXp = xp => Number.isSafeInteger(xp) && xp > 0 ? Math.min(xp, maxXp) : 0;
const levelFor = xp => 1 + PILOT_XP_LEVELS.filter(threshold => threshold > 0 && xp >= threshold).length;

function normalizePilot(raw) {
  const spec = pilotsById.get(raw?.id);
  if (!spec) return null;
  const xp = safeXp(raw.xp);
  const level = levelFor(xp);
  let points = level - 1;
  const claimed = new Set(Array.isArray(raw.skills) ? raw.skills.slice(0, CREW_SKILLS.length) : []);
  const skills = [];
  for (const s of CREW_SKILLS) {
    if (!claimed.has(s.id) || (s.role && s.role !== spec.role) || s.level > level || s.cost > points
        || !s.requires.every(id => skills.includes(id))) continue;
    skills.push(s.id);
    points -= s.cost;
  }
  return { id: spec.id, xp, skills };
}

export function createWing(raw) {
  const pilots = [];
  const seen = new Set();
  if (Array.isArray(raw?.pilots)) {
    for (const row of raw.pilots.slice(0, CREW_ROSTER.length)) {
      const p = normalizePilot(row);
      if (!p || seen.has(p.id)) continue;
      pilots.push(p);
      seen.add(p.id);
      if (pilots.length >= WING_CAPACITY) break;
    }
  }
  return { pilots, order: hasOrder(raw?.order) ? raw.order : 'escort' };
}

export function hirePilot(raw, id, credits, seats = WING_CAPACITY) {
  const wing = createWing(raw);
  const spec = pilotsById.get(id);
  const fail = error => ({ ok: false, wing, credits, error });
  if (!spec) return fail('unknown-pilot');
  if (wing.pilots.some(p => p.id === id)) return fail('already-hired');
  if (wing.pilots.length >= (Number.isInteger(seats) ? Math.max(0, Math.min(WING_CAPACITY, seats)) : WING_CAPACITY)) return fail('wing-full');
  if (!Number.isSafeInteger(credits) || credits < spec.cost) return fail('insufficient-credits');
  wing.pilots.push({ id, xp: 0, skills: [] });
  return { ok: true, wing, credits: credits - spec.cost };
}

export function releasePilot(raw, id) {
  const wing = createWing(raw);
  wing.pilots = wing.pilots.filter(p => p.id !== id);
  return wing;
}

export function setWingOrder(raw, order) {
  const wing = createWing(raw);
  if (hasOrder(order)) wing.order = order;
  return wing;
}

export function pilotProgress(raw) {
  const p = normalizePilot(raw);
  const xp = p?.xp ?? 0;
  const level = levelFor(xp);
  const used = p?.skills.reduce((n, id) => n + skillsById.get(id).cost, 0) ?? 0;
  return { xp, level, skillPoints: level - 1 - used, nextLevelXp: PILOT_XP_LEVELS[level] ?? null };
}

export function awardWingXp(raw, xp, activity = 'combat') {
  const wing = createWing(raw);
  if (!Number.isSafeInteger(xp) || xp <= 0 || wing.order === 'retreat'
      || !['combat', 'mining'].includes(activity) || (activity === 'mining' && wing.order !== 'mine')) return wing;
  wing.pilots = wing.pilots.map(p => ({ ...p, xp: Math.min(maxXp, p.xp + Math.min(xp, maxXp)) }));
  return wing;
}

export function unlockPilotSkill(raw, pilotId, skillId) {
  const wing = createWing(raw);
  const p = wing.pilots.find(row => row.id === pilotId);
  const s = skillsById.get(skillId);
  const fail = error => ({ ok: false, wing, error });
  if (!p) return fail('pilot-not-hired');
  if (!s) return fail('unknown-skill');
  if (s.role && s.role !== pilotsById.get(p.id).role) return fail('wrong-role');
  if (p.skills.includes(s.id)) return fail('already-trained');
  const progress = pilotProgress(p);
  if (progress.level < s.level) return fail('level-required');
  if (!s.requires.every(id => p.skills.includes(id))) return fail('prerequisite-required');
  if (progress.skillPoints < s.cost) return fail('not-enough-skill-points');
  p.skills.push(s.id);
  return { ok: true, wing };
}

export function wingContribution(raw, activity = 'combat') {
  const wing = createWing(raw);
  const order = CREW_ORDERS[wing.order];
  const miningContext = activity === 'mining' || activity === 'all';
  const combatContext = activity === 'combat' || activity === 'all';
  const pilots = wing.pilots.map(p => {
    const { stats } = pilotsById.get(p.id);
    const total = { ...stats };
    for (const id of p.skills) {
      for (const [k, v] of Object.entries(skillsById.get(id).effects)) total[k] += v;
    }
    return {
      id: p.id,
      damage: combatContext ? total.damage * order.damage : 0,
      guard: combatContext ? total.guard * order.guard : 0,
      mining: miningContext ? total.mining * order.mining : 0,
    };
  });
  return {
    damage: pilots.reduce((sum, p) => sum + p.damage, 0),
    guard: Math.min(.55, pilots.reduce((sum, p) => sum + p.guard, 0)),
    mining: Math.min(.65, pilots.reduce((sum, p) => sum + p.mining, 0)),
    pilots,
  };
}

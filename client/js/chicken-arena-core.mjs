export const MUTATIONS = Object.freeze([
  { id: 'copper', name: 'Copper Comb', move: 'Rope-rattler', hint: 'Heavy pecks, slower on its feet.', color: 0xe6a061, power: 3, speed: -1, stamina: 0 },
  { id: 'ghost', name: 'Ghost Feathers', move: 'Vanishing sidestep', hint: 'Fast dodges, tires early.', color: 0xa9e7ed, power: 0, speed: 3, stamina: -2 },
  { id: 'double', name: 'Double Yolk', move: 'Double feint', hint: 'Two heads fake out rivals or argue mid-peck.', color: 0xdab573, power: 1, speed: 1, stamina: 1 },
].map(Object.freeze));

export const BEAT_SECONDS = .68;
const names = ['Deckhand', 'Marrow', 'Rum Biscuit', 'Cap’n Cluck', 'Gully', 'Patch', 'Doubloon', 'Saltwing'];
const pick = (items, random) => items[Math.floor(random() * items.length)];
const roll = random => 3 + Math.floor(random() * 5);

export function draftChickens(random = Math.random) {
  const front = pick(MUTATIONS, random), name = pick(names, random);
  return [[front, name], [pick(MUTATIONS.filter(m => m !== front), random), pick(names.filter(n => n !== name), random)]]
    .map(([mutation, name]) => ({
      name, mutation,
      stats: { power: roll(random) + mutation.power, speed: roll(random) + mutation.speed, stamina: roll(random) + mutation.stamina },
    }));
}

// Four stable birds: two in the corners and two in the holding row.
export function draftRoostRoster(random = Math.random) {
  const starters = draftChickens(random);
  const waitingNames = names.filter(n => !starters.some(bird => bird.name === n));
  const first = pick(waitingNames, random);
  const second = pick(waitingNames.filter(n => n !== first), random);
  const reserves = draftChickens(random);
  return [...starters, { ...reserves[0], name: first }, { ...reserves[1], name: second }];
}

export function callUpReserves(flock) {
  return [flock[2], flock[3], flock[0], flock[1]];
}

// Non-graphic exhibition: an endurance contest, not a payout or authoritative shared result.
export function runExhibition(chickens, random = Math.random) {
  const full = chickens.map(({ stats }) => 18 + stats.stamina * 2);
  const energy = [...full], beats = [];
  for (let round = 0; round < 15 && energy.every(Boolean); round++) {
    const [a, b] = chickens;
    const attacker = random() * (a.stats.speed + b.stats.speed) < a.stats.speed ? 0 : 1;
    const defender = 1 - attacker;
    const lead = chickens[attacker], other = chickens[defender];
    const pressure = random() < .33;
    const stumble = pressure && lead.mutation.id === 'double' && random() < .25;
    const evade = !stumble && random() < Math.min(.52, .06 + other.stats.speed * .024 +
      (other.mutation.id === 'ghost' && energy[defender] > full[defender] / 2 ? .14 : 0));
    const bonus = pressure ? (lead.mutation.id === 'copper' ? 3 : lead.mutation.id === 'double' ? 2 : 0) : 0;
    if (stumble) energy[attacker] = Math.max(0, energy[attacker] - 2);
    else if (!evade) energy[defender] = Math.max(0, energy[defender] - lead.stats.power - bonus);
    beats.push({ attacker, defender, kind: stumble ? 'bicker' : evade ? 'dodge' : bonus ? 'special' : 'peck', energy: [...energy] });
  }
  const winner = energy[0] === energy[1] ? null : Number(energy[1] > energy[0]);
  return { winner, full, beats };
}

// Normalized staging shared by both corners. Movement only occurs with the gate open.
export const CAGE_X = 2.41;
export const CORNER_X = 1.15;
export const STAGING_SECONDS = 1.65;
const unit = t => Math.min(1, Math.max(0,t));
const ease = t => { const k = unit(t); return k*k*(3-2*k); };
export function cageStage(direction, seconds) {
  const t=unit(seconds/STAGING_SECONDS), step=.27;
  const progress=direction==='return'?1-t:t;
  const walk=ease((progress-step)/(1-step));
  return {gate:ease(progress/step), x:CAGE_X+(CORNER_X-CAGE_X)*walk, done:t>=1};
}

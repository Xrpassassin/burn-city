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

// Two corner cages plus six reserves; the third and fourth pairs fill
// the inner row and its loft, without extending onto the spectator walkway.
export const ROOST_PENS = Object.freeze([
  [2.41, .365, 0], [-2.41, .365, 0],
  [2.41, .365, 1.84], [-2.41, .365, 1.84],
  [.80, .365, 1.84], [-.80, .365, 1.84],
  [.80, 2.68, 1.84], [-.80, 2.68, 1.84],
].map(Object.freeze));

export const ROOST_FINISHES = Object.freeze({
  natural: Object.freeze({ name: 'Natural' }),
  midnight: Object.freeze({ name: 'Midnight', feathers: 0x293048, comb: 0xf0b14e }),
  ember: Object.freeze({ name: 'Ember Red', feathers: 0xa9362d, comb: 0xf3a151 }),
  copper: Object.freeze({ name: 'Old Copper', feathers: 0xad743f, comb: 0x53c7ba }),
});

export const ROOST_ACCESSORIES = Object.freeze({
  face: Object.freeze({ none: 'None', brass: 'Brass aviators', smoked: 'Smoked flight goggles' }),
  neck: Object.freeze({ none: 'None', captain: 'Captain’s red scarf', tide: 'Blacktide bandana' }),
});

export function roostOutfit(face, neck) {
  return {
    face: Object.hasOwn(ROOST_ACCESSORIES.face,face)?face:'none',
    neck: Object.hasOwn(ROOST_ACCESSORIES.neck,neck)?neck:'none',
  };
}

export function previewExhibitionBird(fighter, finish, outfit = {}) {
  const palette=Object.hasOwn(ROOST_FINISHES,finish)?ROOST_FINISHES[finish]:ROOST_FINISHES.natural;
  return {...fighter, name:'Your Chicken (preview)', palette, outfit:roostOutfit(outfit.face,outfit.neck)};
}

export function draftRoostRoster(random = Math.random) {
  const starters = draftChickens(random);
  const waitingNames = names.filter(n => !starters.some(bird => bird.name === n));
  const roster = [...starters];
  while (roster.length < ROOST_PENS.length) {
    for (const bird of draftChickens(random)) {
      const name = waitingNames.splice(Math.floor(random()*waitingNames.length),1)[0];
      roster.push({ ...bird, name });
    }
  }
  return roster;
}

export function callUpReserves(flock) {
  return [...flock.slice(2), ...flock.slice(0,2)];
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
    const evade = !stumble && random() < Math.min(.52, .06 + other.stats.speed * .024 + (other.practiceEvasion || 0) +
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

// A short history of the player's actual grounded steps keeps the bird from
// cutting corners across water, walls, or the side of the gangway.
export function roostCompanionName(value) {
  return Array.from(String(value??'').normalize('NFC').replace(/[^\p{L}\p{N}\p{M} '\u2019-]/gu,'').trim())
    .slice(0,22).join('').trim() || 'Deckhand';
}

export function tickRoostCompanion(previous, player, seconds) {
  if (!player || ![player.x,player.y,player.z].every(Number.isFinite)) return null;
  const sample={x:player.x,y:player.y,z:player.z}, dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  if (!previous || dist(previous.latest,sample)>6 || dist(previous.pos,sample)>18) {
    return {pos:sample,latest:sample,path:[],yaw:previous?.yaw??0,pace:'idle'};
  }
  let {pos,yaw}=previous;
  const path=previous.path.slice();
  const tail=path.at(-1)??pos;
  if(dist(tail,sample)>.33)path.push(sample);
  const ahead=dist(pos,sample);
  const pace=ahead>3.2?'sprint':'walk';
  let distance=Math.max(0,Math.min(Number.isFinite(seconds)?seconds:0,.1))*(pace==='sprint'?7:3.6), moving=false;
  // Leave a few footprints between the bird and the player's feet.
  while(distance>0&&path.length>3){
    const next=path[0], gap=dist(pos,next);
    if(gap<.001){path.shift();continue;}
    const step=Math.min(distance,gap), t=step/gap, dx=next.x-pos.x,dz=next.z-pos.z;
    if(Math.abs(dx)+Math.abs(dz)>.01)yaw=Math.atan2(dx,dz);
    pos={x:pos.x+dx*t,y:pos.y+(next.y-pos.y)*t,z:pos.z+dz*t};
    moving=true;
    distance-=step;
    if(step===gap)path.shift();
  }
  return {pos,latest:sample,path,yaw,pace:moving?pace:'idle'};
}

export const ROOST_PUNT_SECONDS = .8;
export const ROOST_PUNT_RANGE = 2.2;

export function roostPuntDistance(player, bird) {
  if (!player || !bird || ![player.x,player.y,player.z,bird.x,bird.y,bird.z].every(Number.isFinite) ||
      Math.abs(player.y-bird.y)>.65) return Infinity;
  return Math.hypot(player.x-bird.x,player.z-bird.z);
}

// Visual only: the bird returns to the exact grounded footprint it started
// from. No collision displacement, health changes, or score are applied.
export function roostPuntPose(seconds, reduceMotion=false) {
  const t=Math.min(1,Math.max(0,seconds/ROOST_PUNT_SECONDS));
  const hop=4*t*(1-t);
  return {rise:hop*(reduceMotion ? .18 : 1.05), slide:reduceMotion?0:hop*.48,
    pitch:reduceMotion?0:-Math.PI*2*t, done:t>=1};
}

export function roostLook(input) {
  const read=(key,min,max,fallback)=>{
    const n=input?.[key];
    return typeof n==='number'&&Number.isFinite(n)?Math.max(min,Math.min(n,max)):fallback;
  };
  const intensity=read('intensity',0,100,60);
  return {intensity, alignment:read('alignment',-100,100,0), temperament:read('temperament',-100,100,0),
    fear:read('fear',-100,100,0)};
}

// Small, deterministic personalities and evidence-based learning. No DOM or network.
export const LIFE_LIMITS = Object.freeze({ episodes: 16, places: 16, relationships: 8, records: 1024 });
export const validNpcId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9:-]{1,79}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
const label = s => typeof s === 'string' && /^[a-zA-Z0-9 :._-]{1,80}$/.test(s);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function npcHash(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
const unit = (id, k) => npcHash(id + ':' + k) / 4294967296;
const names = ['Alex', 'Robin', 'Morgan', 'Sam', 'Ash', 'Jules', 'Casey', 'Riley', 'Avery', 'Taylor', 'Devon', 'Quinn', 'Rowan', 'Sage', 'River', 'Remy'];
const surnames = ['Ward', 'Vale', 'Reed', 'Brooks', 'Moss', 'Stone', 'Lane', 'West', 'Hart', 'Bell', 'Gray', 'Fox', 'Cole', 'North', 'Hayes', 'Finch'];
const jobs = [
  ['Bike courier', ['local:work', 'local:trail']],
  ['Streetlight technician', ['local:work']],
  ['Barista', ['shop:coffee', 'local:work']],
  ['Market clerk', ['shop:mart', 'local:work']],
  ['Arcade repair tech', ['shop:arcade', 'local:work']],
  ['Groundskeeper', ['local:trail', 'local:work']],
  ['Sign painter', ['local:work', 'local:trail']],
  ['Paramedic', ['ems', 'local:work']],
  ['Fire safety inspector', ['fire', 'local:work']],
  ['Bike mechanic', ['local:work']],
  ['Freelance photographer', ['local:trail', 'local:work']],
  ['City maintenance worker', ['local:work']],
];
const hobbies = [
  ['Birdwatching', ['local:trail', 'local:homewalk']],
  ['Street photography', ['local:trail', 'local:work']],
  ['Arcade time trials', ['shop:arcade', 'local:homewalk']],
  ['People-watching over coffee', ['shop:coffee', 'local:homewalk']],
  ['Long evening walks', ['local:trail', 'local:homewalk']],
  ['Sketching the skyline', ['local:homewalk', 'local:trail']],
  ['Trying new recipes', ['shop:mart', 'local:homewalk']],
  ['Keeping a neighborhood journal', ['local:homewalk', 'local:work']],
];
const namedLives = {
  maya: ['Hot Beans barista', 'Arcade time trials'],
  skye: ['Arcade circuit runner', 'Exploring the city'],
  calloway: ['Downtown executive', 'Espresso tasting'],
  dex: ['Trail mapper', 'Hiking and volunteering'],
  'airport-officer': ['Airfield security officer', 'Plane spotting'],
  'beach-lyra': ['Freelance photographer', 'Waterfront photography'],
  'beach-owen': ['Traveling visitor', 'Shoreline walks'],
  'beach-mira': ['Traveling visitor', 'Watching boats and meeting neighbors'],
  ines: ['Precinct officer', 'People-watching over coffee'],
  roe: ['Patrol officer', 'Neighborhood walks'],
  jax: ['Custom paint technician', 'Arcade scores'],
  nia: ['Arcade events organizer', 'Collecting game soundtracks'],
};
const roleJobs = {
  cop: ['Police officer', ['police']], officer: ['Security officer', ['police']],
  fire: ['Firefighter', ['fire']], medic: ['Paramedic', ['ems']],
  bartender: ['Bartender', ['shop:coffee']], gang: ['Arcade regular', ['shop:arcade']],
  traveler: ['Traveling visitor', ['local:work']], driver: ['Driver', ['local:work']],
  pilot: ['Pilot', ['local:work']], pirate: ['Deckhand', ['local:work']],
  guide: ['City guide', ['local:work']], warden: ['Warden', ['local:work']], scribe: ['Scribe', ['local:work']],
};
export function npcProfile(id, { name, role = 'resident', personality = '' } = {}) {
  if (!validNpcId(id)) return null;
  const h = npcHash(id);
  const [job, workStops] = (Object.hasOwn(roleJobs, role) ? roleJobs[role] : null) || jobs[Math.floor(unit(id, 'job') * jobs.length)];
  const [hobby, hobbyStops] = hobbies[Math.floor(unit(id, 'hobby') * hobbies.length)];
  const own = Object.hasOwn(namedLives, id) ? namedLives[id] : null;
  const authored = String(personality).toLowerCase();
  const social = /warm|friendly|knows everyone/.test(authored) ? .85 : unit(id, 'social');
  const patience = /impatient|grudges/.test(authored) ? .15 : /settle|walk away|calm/.test(authored) ? .85 : unit(id, 'patient');
  return Object.freeze({ id, name: typeof name === 'string' && name.trim() ? name.slice(0, 60) : `${names[h % 16]} ${surnames[(h >>> 8) % 16]}`,
    role: label(role) ? role : 'resident', job: own?.[0] || job, hobby: own?.[1] || hobby,
    workStops: Object.freeze([...workStops]), hobbyStops: Object.freeze([...hobbyStops]), personality: String(personality).slice(0, 400),
    sociability: social, curiosity: unit(id, 'curious'), courage: unit(id, 'brave'), patience,
    pace: .95 + unit(id, 'pace') * .5, habit: h % 4, wake: 290 + Math.floor(unit(id, 'wake') * 210), shift: Math.floor(unit(id, 'shift') * 125), seed: h });
}
export function createNpcMind(profile, saved = null) {
  if (!profile) return null;
  const m = { profile, episodes: [], places: new Map(), relationships: new Map(), mood: 'calm', last: new Map(), revision: 0 };
  if (!saved || saved.v !== 1) return m;
  for (const e of (Array.isArray(saved.episodes) ? saved.episodes : []).slice(-LIFE_LIMITS.episodes)) {
    if (e && ['visit','blocked','danger','greeting','help','social','music','work'].includes(e.kind) && label(e.place) && Number.isFinite(e.at) && e.at >= 0 && e.at <= Date.now() + 86400000) m.episodes.push({ kind: e.kind, place: e.place, at: e.at });
  }
  for (const p of (Array.isArray(saved.places) ? saved.places : []).slice(-LIFE_LIMITS.places)) {
    if (Array.isArray(p) && label(p[0]) && p[1] && ['visits','blocked','danger'].every(k => Number.isFinite(p[1][k]) && p[1][k] >= 0)) m.places.set(p[0], {...Object.fromEntries(['visits','blocked','danger'].map(k => [k, clamp(p[1][k], 0, 100)])), value: Number.isFinite(p[1].value) ? clamp(p[1].value,-2,1) : 0});
  }
  for (const r of (Array.isArray(saved.relationships) ? saved.relationships : []).slice(-LIFE_LIMITS.relationships)) {
    if (Array.isArray(r) && validNpcId(r[0]) && Number.isFinite(r[1])) m.relationships.set(r[0], clamp(r[1], -10, 10));
  }
  // Restore deduplication across reloads as well as within a session.
  for (const e of m.episodes) m.last.set(e.kind + ':' + e.place, e.at);
  const recent = m.episodes.at(-1); if (['danger','blocked'].includes(recent?.kind)) m.mood = 'wary'; else if (['social','help','music'].includes(recent?.kind)) m.mood = 'content';
  return m;
}
export function learnNpc(m, kind, place, now = Date.now(), other = null) {
  if (!m || !['visit','blocked','danger','greeting','help','social','music','work'].includes(kind) || !label(place) || !Number.isFinite(now)) return false;
  const key = kind + ':' + place, prior = m.last.get(key), cooldown = kind === 'blocked' ? 30000 : 120000;
  if (prior !== undefined && now - prior < cooldown) return false;
  m.last.set(key, now); if (m.last.size > 64) m.last.delete(m.last.keys().next().value);
  m.episodes.push({ kind, place, at: now }); if (m.episodes.length > LIFE_LIMITS.episodes) m.episodes.shift();
  const p = m.places.get(place) || { visits: 0, blocked: 0, danger: 0, value: 0 };
  const reward = { visit: .35, work: .35, blocked: -1, danger: -2, greeting: .5, social: .7, music: .5, help: 1 }[kind];
  p.value = (p.value || 0) + .25 * (reward - (p.value || 0));
  if (kind === 'visit' || kind === 'work') { p.visits = Math.min(100, p.visits + 1); p.blocked *= .7; p.danger *= .85; }
  if (kind === 'blocked') p.blocked = Math.min(100, p.blocked + 1);
  if (kind === 'danger') p.danger = Math.min(100, p.danger + 1);
  m.places.delete(place); m.places.set(place, p);
  if (m.places.size > LIFE_LIMITS.places) m.places.delete(m.places.keys().next().value);
  if (validNpcId(other)) { const n = (m.relationships.get(other) || 0) + (kind === 'danger' ? -1 : 1); m.relationships.delete(other); m.relationships.set(other, clamp(n, -10, 10)); if (m.relationships.size > LIFE_LIMITS.relationships) m.relationships.delete(m.relationships.keys().next().value); }
  m.mood = kind === 'danger' || kind === 'blocked' ? 'wary' : kind === 'social' || kind === 'help' || kind === 'music' ? 'content' : 'calm';
  m.revision++; return true;
}
export function saveNpcMind(m) { return { v: 1, episodes: m.episodes, places: [...m.places], relationships: [...m.relationships] }; }
export function chooseNpcPlace(m, choices, context = 'social') {
  if (!m || !choices?.length) return null;
  let best = null, score = -Infinity;
  for (const c of choices) {
    if (!c || !label(c.id) || c.closed || !Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
    const p = m.places.get(c.id) || { visits: 0, blocked: 0, danger: 0 };
    // Successful visits create familiarity; danger and failed trips change future decisions.
    const n = (p.value || 0) * 2 + Math.min(4, c.friendship || 0) * .4 - Math.min(10, c.crowding || 0) * .65 + unit(m.profile.id, context + ':' + c.id) * 2 + Math.min(4, p.visits) * .2 * (1 - m.profile.curiosity) - Math.min(8, p.blocked) * 1.5 - Math.min(8, p.danger) * (2 - m.profile.courage);
    if (n > score) { score = n; best = c; }
  }
  return best;
}
export function npcRoutine(m, minutes, choices, home) {
  if (!m || !Number.isFinite(minutes)) return null;
  const p = m.profile, t = ((minutes - p.wake) % 1440 + 1440) % 1440;
  const stage = t < 75 ? 'breakfast' : t < 540 + p.shift ? 'work' : t < 720 + p.shift ? 'errands' : t < 960 ? 'social' : 'rest';
  const preferred = stage === 'breakfast' ? ['shop:coffee','shop:mart','local:homewalk'] :
    stage === 'work' ? p.workStops : stage === 'errands' ? ['shop:mart','shop:smoke','shop:disp','local:work'] :
    stage === 'social' ? p.hobbyStops : [];
  const eligible = choices.filter(c => preferred.includes(c.id) && !c.closed);
  const target = stage === 'rest' && home ? home : chooseNpcPlace(m, eligible.length ? eligible : choices, stage);
  return target ? { ...target, stage, activity: { breakfast: 'Getting breakfast', work: 'On shift: ' + p.job,
    errands: 'Running errands', social: p.hobby, rest: 'Home for the evening' }[stage] } : null;
}
export function npcRecall(m, place = 'spawn') {
  if (!m) return null;
  const p = m.places.get(place), social = m.relationships.get('local-player') || 0;
  if (m.mood === 'wary') return m.profile.courage > .65 ? 'Keeping an eye out. Things have been unsettled around here.' : 'I could use a quieter route after what happened.';
  if (p?.visits >= 2) return m.profile.curiosity > .5 ? 'Back here again. I might try somewhere different after this.' : 'This has become one of my regular stops.';
  if (social >= 2) return m.profile.sociability > .5 ? 'Good to see you around again. Always time for a familiar face.' : 'You again. Getting to know the neighborhood too?';
  return { cop: 'Keeping the route clear. Let me know if someone needs help.', officer: 'Watching the neighborhood before I head back to the precinct.', fire: 'Back on duty. Checking the way to the next call.', medic: 'Taking a moment between calls. Stay safe out there.', traveler: 'A little time before the next leg of my trip.', pirate: 'Fair winds. There is always room for another story.', bartender: 'Pull up a seat. How has the city treated you?', guide: 'Taking another look at the towers. The numbers keep moving.', warden: 'The halls change, and we learn to watch them.', scribe: 'Another visit for the chronicle.' }[m.profile.role] || ('I work as a ' + m.profile.job.toLowerCase() + '. Off the clock? ' + m.profile.hobby.toLowerCase() + '.');
}

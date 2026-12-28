// NPC takedown rules (pure, no three.js / DOM), shared by server/city-npc-takedown.js and the City runtime
// (client/js/npc-takedown.mjs). Derrik (Dec 28, 2026): every NPC can be attacked and taken out by the player,
// but they are never killed: they are knocked down and SENT TO HOSPITAL, then come back later from
// BURN CITY MEDICAL. Wording everywhere: "sent to hospital" / "knocked out", never killed / dead.

export const KO = Object.freeze({
  hp: 100,
  regenMs: 8000,          // an NPC that is left alone for this long is back to full health
  staggerMs: 450,         // hit reaction (lean back) on a hit that does not knock them down
  stunMs: 1100,           // a hit person is dazed this long (stands still) before they run from you
  fallMs: 600,            // knock-down fall
  pickupMs: 24000,        // ambulance / paramedics load them at this age (everyone sees it at the same moment)
  loadMs: 2500,           // stretcher / fade after the pickup starts; then "sent to hospital"
  respawnMs: 75000,       // back on the street (from the hospital door) at this age
  quickUpMs: 4500,        // key story NPCs (talkable vendors, quest givers) get back up in place instead
  getUpMs: 900,
  bodyLift: .13,          // lying body: lift so the back does not sink into the pavement
  radius: .4, height: 1.8, // hit capsule (vertical segment + radius) around each crowd position
});

// Damage per hit (of KO.hp). Fists and the baton take two hits, the Pulse two, the Lancer one.
export const DAMAGE = Object.freeze({ fist: 50, baton: 60, pulse: 55, lancer: 100, car: 100, carSlow: 60 });
export const WEAPONS = Object.freeze(Object.keys(DAMAGE));
// Hit reach (m): what the client hit test uses, and (plus lag slack) what the server accepts.
export const REACH = Object.freeze({ fist: 1.9, baton: 2.3, pulse: 40, lancer: 70, car: 2.2 });
export const SERVER_SLACK = Object.freeze({ fist: 3.2, baton: 3.2, pulse: 8, lancer: 8, car: 10 });
export const CAR_MIN_SPEED = 5, CAR_FULL_SPEED = 9;   // m/s: below this a bump is not a hit; above the full speed it is a knock-down

// Anti-abuse (server side).
export const LIMITS = Object.freeze({
  gapMs: 280,             // per player: min gap between hit messages
  burst: 10, burstMs: 6000,
  downsPerMin: 8,         // per player
  roomDown: 30,           // NPCs down / in hospital at once per room
  bound: 1200,            // |x|,|z| City bounds
});

const ID_RE = /^[A-Za-z0-9:_.-]{1,40}$/, MODEL_RE = /^[a-z0-9-]{1,32}$/;
export const validId = id => typeof id === 'string' && ID_RE.test(id);
export const validModel = m => typeof m === 'string' && MODEL_RE.test(m);
export const KINDS = Object.freeze(['c', 'n', 'x']);   // crowd citizen, named/key NPC (quick recovery), extra (event crew / traveller)

// Where an NPC is in its down → hospital → respawn timeline, for an age in ms since it went down.
//   down: lying where they fell (fall 0..1 eases in over fallMs)
//   pickup: being loaded (load 0..1)  → hospital: gone, label "Sent to hospital"  → back: respawn now
//   quick (key NPCs): down → getup (0..1) → back
export function koPhase(age, quick = false) {
  if (!Number.isFinite(age) || age < 0) age = 0;
  const fall = Math.min(1, age / KO.fallMs);
  if (quick) {
    if (age < KO.quickUpMs) return { phase: 'down', fall, load: 0, getUp: 0 };
    if (age < KO.quickUpMs + KO.getUpMs) return { phase: 'getup', fall: 1, load: 0, getUp: (age - KO.quickUpMs) / KO.getUpMs };
    return { phase: 'back', fall: 0, load: 0, getUp: 1 };
  }
  if (age < KO.pickupMs) return { phase: 'down', fall, load: 0, getUp: 0 };
  if (age < KO.pickupMs + KO.loadMs) return { phase: 'pickup', fall: 1, load: (age - KO.pickupMs) / KO.loadMs, getUp: 0 };
  if (age < KO.respawnMs) return { phase: 'hospital', fall: 1, load: 1, getUp: 0 };
  return { phase: 'back', fall: 0, load: 1, getUp: 0 };
}
export const koDone = (age, quick) => age >= (quick ? KO.quickUpMs + KO.getUpMs : KO.respawnMs);

// Lying pose: pitch about the feet (rotation order YXZ, -π/2 = flat on the back, falling away from the
// attacker), small overshoot bounce at the end of the fall; getting up reverses it.
export function koPitch(p) {
  if (p.phase === 'getup') { const t = p.getUp; return -Math.PI / 2 * (1 - t * t * (3 - 2 * t)); }
  if (p.phase === 'back') return 0;
  const f = p.fall, e = f < 1 ? 1 - (1 - f) ** 3 : 1, bounce = f > .7 && f < 1 ? Math.sin((f - .7) / .3 * Math.PI) * .08 : 0;
  return -(Math.PI / 2) * e + bounce;
}
// Hit reaction lean for a stagger of age ms (0 when over).
export const staggerPitch = age => age >= 0 && age < KO.staggerMs ? -.42 * Math.sin(age / KO.staggerMs * Math.PI) : 0;
// Facing for a body that falls away from the attacker: it faces the attacker, then tips backwards.
export const fallYaw = (npc, from) => Math.atan2(from.x - npc.x, from.z - npc.z);

// Damage for a weapon (car damage depends on speed). 0 = not a hit.
export function damageFor(weapon, speed = 0) {
  if (weapon === 'car') return speed >= CAR_FULL_SPEED ? DAMAGE.car : speed >= CAR_MIN_SPEED ? DAMAGE.carSlow : 0;
  return DAMAGE[weapon] || 0;
}

// ---------- hit tests (cheap capsules from crowd positions, no per-NPC physics)
// people: iterable of {x, z, y?, ...}; eligible(p) filters (down, hidden, exempt).
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// Melee: nearest person in front of the attacker (within reach + capsule radius and a ±70° cone), preferring
// the one most in line with where the attacker faces.
export function meleeTarget(from, yaw, people, { reach = REACH.fist, cone = 1.22, eligible = () => true } = {}) {
  let best = null, bestS = Infinity;
  for (const p of people) {
    if (!eligible(p)) continue;
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz);
    if (d > reach + KO.radius || Math.abs((p.y || 0) - (from.y || 0)) > 1.6) continue;
    const off = d < .35 ? 0 : Math.abs(wrap(Math.atan2(dx, dz) - yaw));
    if (off > cone) continue;
    const s = d + off * 1.2;
    if (s < bestS) { bestS = s; best = p; }
  }
  return best;
}
// Shot: a ray from origin {x,y,z} along unit dir {x,y,z}; first capsule it passes through within range.
// blocked(a, b) (optional) = a wall between the shooter and the person.
export function rayTarget(origin, dir, people, { range = REACH.pulse, eligible = () => true, blocked = null } = {}) {
  const hl = Math.hypot(dir.x, dir.z); if (hl < 1e-6) return null;
  const ux = dir.x / hl, uz = dir.z / hl;
  let best = null, bestT = Infinity;
  for (const p of people) {
    if (!eligible(p)) continue;
    const ox = p.x - origin.x, oz = p.z - origin.z, along = ox * ux + oz * uz;   // horizontal distance along the ray
    if (along < 0 || along > range + KO.radius) continue;
    const side = Math.abs(ox * uz - oz * ux); if (side > KO.radius) continue;
    const th = Math.max(0, along - Math.sqrt(KO.radius * KO.radius - side * side));   // first contact (horizontal)
    const y = origin.y + dir.y / hl * th, base = p.y || 0;
    if (y < base - .1 || y > base + KO.height + .1) continue;
    if (th < bestT) { if (blocked && blocked(origin, p)) continue; bestT = th; best = p; }
  }
  return best ? { person: best, dist: bestT } : null;
}
// Vehicle impact: people within the swept footprint of a car moving from a to b this frame (half width w).
export function carHits(a, b, people, { half = 1.15, ahead = 1.2, eligible = () => true } = {}) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz); if (len < 1e-4) return [];
  const ux = dx / len, uz = dz / len, out = [];
  for (const p of people) {
    if (!eligible(p)) continue;
    const ox = p.x - a.x, oz = p.z - a.z, along = ox * ux + oz * uz, side = Math.abs(ox * uz - oz * ux);
    if (along < -1 || along > len + ahead + KO.radius || side > half + KO.radius) continue;
    out.push(p);
  }
  return out;
}

// ---------- server-side health + rate state (used by server/city-npc-takedown.js; pure so it unit-tests)
export function newBucket() { return { last: -Infinity, hits: [], downs: [] }; }
// true = allowed (and recorded).
export function allowHit(b, now) {
  if (now - b.last < LIMITS.gapMs) return false;
  while (b.hits.length && now - b.hits[0] > LIMITS.burstMs) b.hits.shift();
  if (b.hits.length >= LIMITS.burst) return false;
  b.last = now; b.hits.push(now); return true;
}
export function allowDown(b, now) {
  while (b.downs.length && now - b.downs[0] > 60000) b.downs.shift();
  return b.downs.length < LIMITS.downsPerMin;
}
export const inBounds = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.z) && Math.abs(p.x) <= LIMITS.bound && Math.abs(p.z) <= LIMITS.bound;
// Health after a hit on an NPC record {hp, at}; regen to full after regenMs of quiet.
export function applyHit(rec, dmg, now) {
  const hp = rec && now - rec.at < KO.regenMs ? rec.hp : KO.hp;
  return { hp: Math.max(0, hp - dmg), at: now };
}

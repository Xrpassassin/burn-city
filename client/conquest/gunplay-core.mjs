// Gunplay rules (Dec 10, 2026; Derrik: aiming should feel like PUBG, "it has to feel like an actual game"). Pure, no DOM,
// no three: per-weapon crosshair spread + bloom (grows when moving/firing, shrinks when still, crouched or aiming down
// sights), sights/scopes (iron, red dot, 2x, 4x, 8x) with scope sway + hold breath, recoil patterns (vertical climb + a fixed
// horizontal pattern, partial recovery), damage falloff and headshots, and the shot ray vs soldier hitboxes / cover.
// Shared by the Conquest page and its tests; reusable by any third-person shooter page (state lives in a plain object).
// Angles: spread in DEGREES (crosshair half-angle), recoil/sway in RADIANS.
// Optics (Derrik's list): iron sights, red dot, ACOG (~4x, illuminated chevron), sniper scope (high zoom, black overlay,
// sway + hold breath). fov = ADS field of view (hip is 68), raise = seconds to aim down sights, move = ADS move-spread
// multiplier (handling cost), sway = scope sway amplitude (rad), overlay = how the page draws it ('dot'|'acog'|'scope'|null)
export const SIGHTS = Object.freeze({
  iron: Object.freeze({ id: 'iron', name: 'Iron sights', fov: 56, raise: .16, move: 1, sway: 0, overlay: null, label: 'ADS' }),
  dot: Object.freeze({ id: 'dot', name: 'Red dot', fov: 50, raise: .19, move: 1, sway: 0, overlay: 'dot', label: 'ADS' }),
  acog: Object.freeze({ id: 'acog', name: 'ACOG 4x', fov: 18, raise: .3, move: 1.25, sway: .0008, overlay: 'acog', label: '4×' }),
  scope: Object.freeze({ id: 'scope', name: 'Sniper scope', fov: 8, raise: .42, move: 1.5, sway: .0042, overlay: 'scope', label: '8×' }),
});
export const scoped = sight => sight === 'acog' || sight === 'scope';
export const sightOf = g => SIGHTS[g.sight] || SIGHTS.iron;
export const raiseOf = g => sightOf(g).raise * (g.raiseK || 1);   // ADS raise time with loadout modifiers
// spread = hip spread, ads = multiplier aimed down sights, move = added while moving, fire = bloom per shot, max = cap,
// recover = bloom recovery deg/s, climb = recoil pitch per shot, pat = horizontal recoil pattern (x climb, repeats),
// back = share of the climb that comes back after you stop firing, fall = [full-damage range, min-damage range, min factor],
// head = headshot multiplier, pellets (shotguns), sway = scope sway amplitude
export const GUNPLAY = Object.freeze({
  trooper: Object.freeze({ sight: 'dot', spread: 1.1, ads: .4, move: 1.8, fire: .32, max: 4.5, recover: 7, climb: .0085, pat: [0, .3, -.2, .5, -.45, .2, .6, -.3], back: .7, fall: [30, 70, .6], head: 1.8 }),
  heavy: Object.freeze({ sight: 'iron', spread: 1.6, ads: .5, move: 2.6, fire: .22, max: 5.5, recover: 5.5, climb: .0055, pat: [.2, .45, .1, .6, -.1, .5, .3, -.2], back: .6, fall: [24, 55, .55], head: 1.6 }),
  sniper: Object.freeze({ sight: 'scope', spread: 2.6, ads: .04, move: 3.2, fire: 2.2, max: 6, recover: 3, climb: .045, pat: [.1, -.1], back: .85, fall: [80, 150, .8], head: 2.2 }),
  engineer: Object.freeze({ sight: 'iron', spread: 3.4, ads: .75, move: 1.2, fire: .9, max: 5.5, recover: 6, climb: .03, pat: [0, .2, -.2], back: .9, fall: [7, 24, .25], head: 1.4, pellets: 6 }),
  officer: Object.freeze({ sight: 'iron', spread: 1.2, ads: .5, move: 1.4, fire: .5, max: 4, recover: 8, climb: .016, pat: [0, -.3, .3, -.2], back: .85, fall: [18, 45, .55], head: 1.8 }),
  elite: Object.freeze({ sight: 'acog', spread: 1, ads: .3, move: 1.6, fire: .26, max: 4, recover: 7.5, climb: .0075, pat: [0, .25, -.25, .4, -.35, .15], back: .7, fall: [35, 75, .65], head: 1.8 }),
});
// sandbox sidearms (Loadout Lab) borrow a close profile
export const gunOf = (cls, sidearm = false) => (sidearm ? (cls === 'heavy' ? GUNPLAY.engineer : GUNPLAY.officer) : GUNPLAY[cls]) || GUNPLAY.trooper;
export const newAim = () => ({ bloom: 0, rp: 0, ry: 0, shots: 0, quiet: 9, breath: 4, breathOn: false, tired: 0 });
// current crosshair half-angle in degrees
export function spreadNow(g, a, { moving = false, crouch = false, ads = false, air = false } = {}) {
  let s = g.spread * (ads ? g.ads : 1) * (crouch ? .7 : 1);
  if (moving) s += g.move * (ads ? .45 * sightOf(g).move : 1);
  if (air) s += 3;
  return Math.min(g.max * (ads ? .6 : 1) + (moving ? g.move : 0), s + a.bloom * (ads ? .6 : 1));
}
// fire one shot: adds bloom and recoil (rp = pitch up, ry = yaw from the pattern). ads tames the kick a little.
export function onFire(g, a, { ads = false, crouch = false } = {}) {
  const k = (ads ? .75 : 1) * (crouch ? .8 : 1), p = g.pat[a.shots % g.pat.length];
  a.bloom = Math.min(g.max, a.bloom + g.fire); a.rp += g.climb * k; a.ry += g.climb * p * k; a.shots++; a.quiet = 0;
}
// per frame: bloom recovers; after ~0.12 s without firing, `back` of the climb returns (the rest stays: you pull down)
export function tickAim(g, a, dt) {
  a.bloom = Math.max(0, a.bloom - g.recover * dt); a.quiet += dt;
  if (a.quiet > .12) { const k = 1 - Math.exp(-dt * 7), keep = 1 - g.back; a.rp -= (a.rp - a.rp * keep) * k; a.ry -= (a.ry - a.ry * keep) * k; if (a.quiet > .5) { a.rp *= 1 - k; a.ry *= 1 - k; a.shots = 0; } }
  // hold breath: up to 4 s of steady scope, then shaky until it refills
  const cap = 4 * (g.breathK || 1);
  if (a.breathOn && a.breath > 0 && !a.tired) a.breath = Math.max(0, a.breath - dt); else a.breath = Math.min(cap, a.breath + dt * .8);
  if (a.breath <= 0) a.tired = 1.5; if (a.tired) a.tired = Math.max(0, a.tired - dt);
}
// scope sway (radians) at time t; holding breath steadies it, running out of breath makes it worse
export function swayAt(g, a, t, ads) {
  const sw = sightOf(g).sway * (g.swayK || 1); if (!sw || !ads) return [0, 0];
  const k = a.tired ? 1.8 : a.breathOn && a.breath > 0 ? .12 : 1;
  return [Math.sin(t * .9) * Math.cos(t * .37) * sw * k, Math.sin(t * 1.3 + 1) * sw * .7 * k];
}
export function falloff(g, d) { const [a, b, m] = g.fall; return d <= a ? 1 : d >= b ? m : 1 - (1 - m) * (d - a) / (b - a); }
// sample a shot direction inside the crosshair circle (uniform in the disk, like PUBG's bullets landing within the reticle)
export function sampleCone(spreadDeg, r) { const R = spreadDeg * Math.PI / 180 * Math.sqrt(r()), th = r() * Math.PI * 2; return [Math.cos(th) * R, Math.sin(th) * R]; }
// ray vs soldiers: ray origin o {x,y,z}, unit direction d, soldiers = [{x,z,id,...}] standing on ground(x,z), range m,
// blocked(o, point) -> true when cover/terrain is in the way. Returns { u, t, head, point } or { u: null, t, point } (the
// first cover/terrain hit, or the end of range). Hitbox: vertical capsule radius HIT_R (+ assist), 1.85 m tall (u.crouchH when set), head
// the top .33 m.
export const HIT_R = .36, BODY_H = 1.85, HEAD_Y = 1.52;
export function rayHit(o, d, soldiers, ground, range, { assist = 0, solid = null, targetOnly = false } = {}) {
  let best = null, bt = range;
  const hl = Math.hypot(d.x, d.z) || 1e-9;
  for (const u of soldiers) {
    const t = ((u.x - o.x) * d.x + (u.z - o.z) * d.z) / (hl * hl); if (t <= .3 || t >= bt) continue;
    const px = o.x + d.x * t - u.x, pz = o.z + d.z * t - u.z, r = HIT_R + assist;
    if (px * px + pz * pz > r * r) continue;
    const H = u.crouchH || BODY_H;   // an AI soldier crouched at cover (soldier-kit.mjs coverCrouch) is shorter, his head lower
    const gy = ground(u.x, u.z), y = o.y + d.y * t; if (y < gy - .05 || y > gy + H) continue;
    best = { u, t, head: y > gy + H - (BODY_H - HEAD_Y) }; bt = t;
  }
  // Reticle queries don't need a terrain impact when the ray misses every actor.
  if (targetOnly && !best) return { u: null, t: range, point: null };
  // first solid thing along the ray before the soldier (terrain, rocks, walls): march in 0.75 m steps
  const end = best ? best.t : range;
  for (let t = .5; t < end; t += .75) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < ground(x, z) || solid?.(x, y, z)) return { u: null, t, point: { x, y, z } }; }
  const t = best ? best.t : range;
  return { u: best?.u || null, t, head: !!best?.head, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t } };
}

/** Ground Conquest input assist. A friendly actor or solid scene prop blocks auto-fire. */
export function reticleEnemy(o, d, units, player, ground, range, solid, clearFromPlayer) {
  const targets = units.filter(u => u !== player && u.alive);
  if (!targets.length) return null;
  // The shoulder camera may be behind the player; eligibility still uses the player's weapon range.
  const reach = range + Math.hypot(o.x - player.x, o.z - player.z);
  const u = rayHit(o, d, targets, ground, reach, { solid, targetOnly: true }).u;
  return u && u.side !== player.side && Math.hypot(u.x - player.x, u.z - player.z) <= range
    && clearFromPlayer(u) ? u : null;
}

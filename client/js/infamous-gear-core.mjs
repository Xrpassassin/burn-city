// INFAMOUS combat gear (Dec 23, 2026): body armor, ammo magazines/reserve/resupply and throwable grenades.
// Pure rules shared by the city server (authority: hits, damage, ammo, fuse, blast) and the client (HUD + VFX prediction).
// Session-only practice gear, like the Pulse sidearm loaner: no purchases, no persistent inventory, no wallet actions.
// Catalog SKU ids let the Gate 4 economy price these once real-token custody is approved; nothing here spends anything.
import { CITY_PULSE } from './city-pulse-spec.mjs';

export const ARMOR = Object.freeze({ sku: 'armor', label: 'Body armor', plates: 50, spare: 1, absorb: 0.6 });
export const GRENADES = Object.freeze({
  id: 'infamous-grenade', sku: 'grenades', label: 'Frag grenade', count: 2,
  fuseMs: 1800, radius: 6, damage: 34, minDamage: 8, cooldownMs: 1200,
  speed: 10, pitch: 0.55, lift: 1.2, gravity: 18, releaseHeight: 1.5, bounce: 0.22, friction: 0.45, step: 1 / 60,
});
export const AMMO = Object.freeze({ sku: 'cells', label: 'Energy-cell pack', packs: 2, packSize: CITY_PULSE.reserve, reserveMax: CITY_PULSE.reserve * 3 });
export const GEAR_SKUS = Object.freeze([
  Object.freeze({ sku: ARMOR.sku, store: 'shield', label: 'Body armor · 50 plates', kind: 'consumable', tier: 'standard', xrpEquivalent: '0.05' }),
  Object.freeze({ sku: AMMO.sku, store: 'ammo', label: 'Energy-cell pack', kind: 'consumable', tier: 'standard', xrpEquivalent: '0.02' }),
  Object.freeze({ sku: GRENADES.sku, store: 'weapon', label: 'Frag grenades × 2', kind: 'consumable', tier: 'standard', xrpEquivalent: '0.03' }),
]);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (...v) => v.every(Number.isFinite);

export function newGear() {
  return {
    armor: { plates: ARMOR.plates, max: ARMOR.plates, spare: ARMOR.spare, worn: true },
    nades: { count: GRENADES.count, lastThrow: -Infinity },
    packs: AMMO.packs,
  };
}

// Damage order: body armor plates (absorb a share while worn and intact) -> energy shield -> health.
// Returns what each layer took so the HUD can show armor-break feedback.
export function applyDamage(state, points) {
  const out = { armor: 0, shield: 0, health: 0, broke: false };
  if (!state || !Number.isFinite(points) || points <= 0) return out;
  let left = points;
  const a = state.gear?.armor;
  if (a && a.worn && a.plates > 0) {
    const took = Math.min(a.plates, left * ARMOR.absorb);
    a.plates = Math.max(0, a.plates - took);
    left -= took; out.armor = took;
    if (a.plates === 0) out.broke = true;
  }
  const absorbed = Math.min(state.shield, left);
  state.shield -= absorbed; out.shield = absorbed;
  const hp = Math.max(0, left - absorbed);
  state.health = Math.max(0, state.health - hp); out.health = hp;
  return out;
}

// Fit a spare plate set: only when the worn plates are used up and a spare remains.
export function fitArmor(gear) {
  const a = gear?.armor;
  if (!a) return 'none';
  if (a.plates > 0 && a.worn) return 'intact';
  if (a.plates > 0) { a.worn = true; return 'worn'; } // stowed plates: wear them again, no spare used
  if (a.spare <= 0) return 'empty';
  a.spare--; a.plates = a.max; a.worn = true;
  return 'fitted';
}
export function toggleArmor(gear) {
  const a = gear?.armor;
  if (!a || a.plates <= 0) return null;
  a.worn = !a.worn;
  return a.worn;
}

// Magazine + reserve. Reload moves rounds from the reserve into the magazine (existing Pulse reload timing).
export function reloadMagazine(pulse, capacity = CITY_PULSE.capacity) {
  if (!pulse) return 0;
  const add = Math.max(0, Math.min(capacity - pulse.rounds, pulse.reserve));
  pulse.rounds += add; pulse.reserve -= add;
  return add;
}
// Ammo pack: adds packSize to the reserve, capped at reserveMax. Consumes one pack only if rounds were added.
export function resupply(pulse, gear) {
  if (!pulse || !gear) return 'none';
  if (!(gear.packs > 0)) return 'empty';
  if (pulse.reserve >= AMMO.reserveMax) return 'full';
  const add = Math.min(AMMO.packSize, AMMO.reserveMax - pulse.reserve);
  pulse.reserve += add; gear.packs--;
  return 'resupplied';
}

// Grenade arc: ballistic flight with damped bounces off the street, fuse measured from release.
export function launchGrenade(origin, yaw, pitch = GRENADES.pitch) {
  const G = GRENADES;
  const y0 = Number.isFinite(origin.y) ? origin.y : 0;
  const c = Math.cos(pitch);
  return {
    x: origin.x + Math.sin(yaw) * 0.6, y: y0 + G.releaseHeight, z: origin.z + Math.cos(yaw) * 0.6,
    vx: Math.sin(yaw) * c * G.speed, vy: Math.sin(pitch) * G.speed + G.lift, vz: Math.cos(yaw) * c * G.speed,
    ground: y0, fuse: G.fuseMs / 1000, t: 0, resting: false,
  };
}
// Advance by dt seconds. blocked(a, b) -> true when a wall lies between two points (grenade bounces back off it).
export function stepGrenade(n, dt, blocked = null) {
  const G = GRENADES;
  let left = Math.min(dt, n.fuse);
  while (left > 1e-9) {
    const h = Math.min(G.step, left); left -= h;
    n.t += h; n.fuse -= h;
    if (n.resting) continue;
    n.vy -= G.gravity * h;
    const next = { x: n.x + n.vx * h, y: n.y + n.vy * h, z: n.z + n.vz * h };
    if (blocked && blocked({ x: n.x, y: n.y, z: n.z }, next)) {
      n.vx = -n.vx * G.bounce; n.vz = -n.vz * G.bounce;
      continue;
    }
    n.x = next.x; n.y = next.y; n.z = next.z;
    if (n.y <= n.ground + 0.12 && n.vy < 0) {
      n.y = n.ground + 0.12;
      n.vy = -n.vy * G.bounce; n.vx *= G.friction; n.vz *= G.friction;
      if (n.vy < 0.8 && Math.hypot(n.vx, n.vz) < 0.6) { n.resting = true; n.vx = n.vy = n.vz = 0; }
    }
  }
  return n.fuse <= 1e-9;
}
// Predicted landing/burst point for the client arc indicator (same integrator as the server).
export function predictGrenade(origin, yaw, blocked = null) {
  const n = launchGrenade(origin, yaw);
  const path = [{ x: n.x, y: n.y, z: n.z }];
  for (let i = 0; i < 400 && !stepGrenade(n, 1 / 30, blocked); i++) if (i % 2 === 1) path.push({ x: n.x, y: n.y, z: n.z });
  path.push({ x: n.x, y: n.y, z: n.z });
  return { burst: { x: n.x, y: n.y, z: n.z }, path };
}

// Blast damage falls off linearly from the centre to minDamage at the edge; 0 outside the radius or across floors.
export function blastDamage(center, target, radius = GRENADES.radius) {
  if (!center || !target || !finite(center.x, center.y, center.z, target.x, target.y, target.z)) return 0;
  if (Math.abs(center.y - target.y) >= 3) return 0;
  const d = Math.hypot(center.x - target.x, center.z - target.z);
  if (d > radius) return 0;
  return Math.round(GRENADES.damage - (GRENADES.damage - GRENADES.minDamage) * (d / radius));
}

export function canThrow(gear, now) {
  return !!gear && gear.nades.count > 0 && now - gear.nades.lastThrow >= GRENADES.cooldownMs;
}

export function validYaw(yaw) { return Number.isFinite(yaw) && Math.abs(yaw) <= Math.PI * 2; }
export { clamp };

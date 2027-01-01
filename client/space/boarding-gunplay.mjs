// Boarding guns (Dec 10 2026): the capital-ship on-foot fight (capital-interior-core.mjs) aims with the SAME PUBG-style
// gunplay rules as Ground Conquest (client/conquest/gunplay-core.mjs, #917: hip spread + bloom, sights/scopes, recoil
// pattern with partial recovery, falloff, headshots). Derrik asked to reuse that module rather than build a second one;
// this file is only the thin adapter: each boarding gun = a Conquest class profile + a gun model, damage, rate and magazine.
// Angles out of here are RADIANS (gunplay-core keeps spread in degrees).
import { GUNPLAY, SIGHTS, newAim as gpAim, spreadNow, onFire, tickAim, falloff as gpFalloff, sampleCone, swayAt, scoped } from '../conquest/gunplay-core.mjs';

const W = (id, name, model, cls, dmg, rate, mag, reload, range) => Object.freeze({ id, name, model, cls, dmg, rate, mag, reload, range,
  pellets: GUNPLAY[cls].pellets || 1, sight: GUNPLAY[cls].sight, optic: SIGHTS[GUNPLAY[cls].sight].overlay, scope: scoped(GUNPLAY[cls].sight),
  cross: GUNPLAY[cls].pellets ? 'ring' : GUNPLAY[cls].sight === 'dot' || GUNPLAY[cls].sight === 'scope' ? 'dot' : 'cross' });
// guns: client/assets/guns/*.glb (CC-BY, credited in city-credits.html #guns)
export const FPS_WEAPONS = Object.freeze({
  rifle: W('rifle', 'Bullpup rifle · red dot', 'bullpup', 'trooper', 14, .11, 32, 1.9, 60),
  carbine: W('carbine', 'SG carbine · ACOG 4×', 'sg553', 'elite', 17, .14, 28, 2.0, 70),
  shotgun: W('shotgun', 'Scatter shotgun', 'scatter-shotgun', 'engineer', 12, .7, 6, 2.4, 22),
  marksman: W('marksman', 'Marksman · 8× scope', 'marksman', 'sniper', 58, .55, 8, 2.3, 120),
  pistol: W('pistol', 'Plasma pistol', 'plasma-pistol', 'officer', 19, .24, 12, 1.3, 40),
  lancer: W('lancer', 'Vorr lancer', 'vorr-lancer', 'heavy', 22, .2, 24, 2.1, 70),
});
export const FPS_WEAPON_IDS = Object.freeze(Object.keys(FPS_WEAPONS));
const R = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const prof = a => GUNPLAY[FPS_WEAPONS[a.id].cls];
export function newAim(id = 'rifle') { const w = FPS_WEAPONS[id] || FPS_WEAPONS.rifle; return { id: w.id, g: gpAim(), ads: 0, ammo: w.mag, reload: 0, cool: 0, shots: 0 }; }
export const spreadOf = (a, moving = 0) => spreadNow(prof(a), a.g, { moving: moving > .3, ads: a.ads > .5 }) * R;
// timers + recoil recovery; returns the view change this frame (gunplay-core pulls `back` of the climb down after you stop)
export function stepAim(a, dt, { ads = false } = {}) {
  const w = FPS_WEAPONS[a.id], rp = a.g.rp, ry = a.g.ry;
  a.cool = Math.max(0, a.cool - dt); a.ads = clamp(a.ads + (ads ? 1 : -1) * dt / SIGHTS[w.sight].raise, 0, 1);
  if (a.reload > 0) { a.reload -= dt; if (a.reload <= 0) { a.reload = 0; a.ammo = w.mag; } }
  tickAim(prof(a), a.g, dt);
  return { pitch: a.g.rp - rp, yaw: a.g.ry - ry };
}
export function startReload(a) { const w = FPS_WEAPONS[a.id]; if (a.reload > 0 || a.ammo >= w.mag) return false; a.reload = w.reload; return true; }
// one trigger pull: pellet offsets [dyaw, dpitch] inside the live crosshair circle, plus the recoil kick to add to the view
export function fireAim(a, { moving = 0, rnd = Math.random } = {}) {
  const w = FPS_WEAPONS[a.id], g = prof(a);
  if (a.cool > 0 || a.reload > 0) return null;
  if (a.ammo <= 0) { startReload(a); return null; }
  const deg = spreadNow(g, a.g, { moving: moving > .3, ads: a.ads > .5 }), dirs = [];
  for (let i = 0; i < w.pellets; i++) dirs.push(sampleCone(deg, rnd));
  const rp = a.g.rp, ry = a.g.ry; onFire(g, a.g, { ads: a.ads > .5 });
  a.cool = w.rate; a.ammo--; a.shots++; if (a.ammo <= 0) startReload(a);
  return { dirs, kick: { pitch: a.g.rp - rp, yaw: a.g.ry - ry } };
}
export function swapWeapon(a, id) { return FPS_WEAPONS[id] ? { ...newAim(id), ads: a.ads } : a; }
// field of view while aiming: lerp from the hip FOV to the sight's own (iron 56°, red dot 50°, ACOG 18°, scope 8°)
export const fovOf = (a, fov) => fov + (SIGHTS[FPS_WEAPONS[a.id].sight].fov - fov) * a.ads;
export const sightOverlay = a => a.ads > .7 ? (FPS_WEAPONS[a.id]?.optic || '') : '';
export function crosshairGapPx(a, moving, fovDeg, vh) { return clamp(Math.tan(spreadOf(a, moving)) / Math.tan(fovOf(a, fovDeg) * R / 2) * vh / 2, 2, vh * .25); }
export const falloff = (id, d) => gpFalloff(GUNPLAY[FPS_WEAPONS[id].cls], d);
export const headMul = id => GUNPLAY[FPS_WEAPONS[id].cls].head;
// scope sway [dyaw, dpitch] in radians at sim time t (Conquest's swayAt: only scoped sights sway, and only while aimed in)
export const swayOf = (a, t) => swayAt(prof(a), a.g, t, a.ads > .5);

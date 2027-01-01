// Halo-style combat for Ground Conquest (Dec 10, 2026; Derrik: "take combat ideas from Halo too: recharging shields over
// health, grenades, melee, weapon pickups from fallen enemies, enemy squads with leaders (grunts scatter when the leader
// dies), AI that dodges, seeks cover and flanks"; also AI that looks for enemies with perception). Pure, no DOM / three.
// Hooked from conquest-core (hurt, spawn, step, think). st.halo === false (?halo=0) turns all of it off.
import { CLASSES, hurt, los, heightAt, pushOut, solidAt, FIELD, nearOn } from './conquest-core.mjs';

// ---- shields: absorb damage first, recharge after SHIELD_DELAY s without damage
export const SHIELD = Object.freeze({ trooper: 50, heavy: 60, sniper: 35, engineer: 50, officer: 55, elite: 90 });
export const SHIELD_DELAY = 4, SHIELD_RATE = 30;
export const shieldMax = (st, cls) => st.halo === false ? 0 : SHIELD[cls] ?? 40;
export function absorb(st, v, dmg) {
  v.shT = st.t;
  if (!(v.sh > 0)) return dmg;
  const a = Math.min(v.sh, dmg); v.sh -= a; return dmg - a;
}
export function regen(st, u, dt) { if (u.shMax > 0 && u.sh < u.shMax && st.t - (u.shT ?? -9) >= SHIELD_DELAY) u.sh = Math.min(u.shMax, (u.sh || 0) + SHIELD_RATE * dt); }

// ---- melee: a rifle-butt strike on the nearest enemy in front within MELEE_R (Halo: drops shields, kills when they're down)
export const MELEE_R = 2.3, MELEE_DMG = 70, MELEE_CD = 1;
// the soldier a melee strike would hit right now (nearest foe within MELEE_R, inside a ~63° cone ahead), or null
export function meleeTarget(st, u, eligible = null) {
  const fx = Math.sin(u.yaw), fz = -Math.cos(u.yaw); let best = null, bd = MELEE_R;
  for (const v of st.units) { if (!v.alive || v.side === u.side) continue; const dx = v.x - u.x, dz = v.z - u.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > .45 && (!eligible || eligible(v))) { bd = d; best = v; } }
  return best;
}
// Automatic input rejects solid props and terrain along the short reach.
export function clearClosePath(st, u, v) {
  if (!los(st.map, u, v)) return false;
  const y0 = heightAt(st.map, u.x, u.z) + 1, y1 = heightAt(st.map, v.x, v.z) + 1;
  for (let i = 1; i < 5; i++) {
    const t = i / 5, x = u.x + (v.x - u.x) * t, z = u.z + (v.z - u.z) * t;
    if (solidAt(st.map, x, y0 + (y1 - y0) * t, z)) return false;
  }
  return true;
}
// apply = false: the strike is resolved elsewhere (a co-op guest sends the hit to the host)
export function melee(st, u, apply = true, eligible = null) {
  if (!u.alive || st.halo === false || (u.meleeT ?? -9) > st.t) return null;
  u.meleeT = st.t + MELEE_CD;
  const best = meleeTarget(st, u, eligible);
  (st.melees ||= []).push({ t: st.t, id: u.id, at: best?.id ?? null }); if (st.melees.length > 8) st.melees.shift();
  if (best && apply) hurt(st, best, MELEE_DMG, u);
  return best;
}

// ---- grenades: arc + bounce, 1.4 s fuse, splash with line of sight. Two per life.
export const NADES = 2, NADE_FUSE = 1.4, NADE_R = 6, NADE_DMG = 85, NADE_G = 14;
export function throwNade(st, u, yaw, pitch = .35, power = 16, lift = 2) {
  if (!u.alive || st.halo === false || !(u.nades > 0) || st.over) return null;
  u.nades--;
  const c = Math.cos(pitch), n = { x: u.x + Math.sin(yaw) * .6, y: heightAt(st.map, u.x, u.z) + NADE_H, z: u.z - Math.cos(yaw) * .6, vx: Math.sin(yaw) * c * power, vy: Math.sin(pitch) * power + lift, vz: -Math.cos(yaw) * c * power, fuse: NADE_FUSE, by: u.id, side: u.side, id: st.nadeSeq = (st.nadeSeq || 0) + 1 };
  (st.nades ||= []).push(n); return n;
}
// AI: a ~29° throw that lands on (tx, tz) just before the fuse runs out. Released 1.6 m up and 0.6 m ahead, so solve
// y(R) = 0 from that height: v² = g R² / (2 cos²θ (h + R tanθ)); aim ~0.8 m short since it rolls a little after landing.
export const NADE_H = 1.6;
export function lobAt(st, u, tx, tz) {
  const d = Math.hypot(tx - u.x, tz - u.z), yaw = Math.atan2(tx - u.x, -(tz - u.z)), th = .5, c = Math.cos(th);
  const R = Math.max(1, d - .6 - .8), v = Math.sqrt(NADE_G * R * R / (2 * c * c * (NADE_H + R * Math.tan(th))));
  return throwNade(st, u, yaw, th, Math.min(26, v), 0);
}
// apply = false: fly and bounce only (a co-op guest draws grenades; the host deals the damage)
export function tickNades(st, dt, apply = true) {
  const L = st.nades; if (!L?.length) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const n = L[i]; n.vy -= NADE_G * dt; n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt;
    const g = heightAt(st.map, n.x, n.z); if (n.y < g + .1) { n.y = g + .1; n.vy = Math.abs(n.vy) * .25; n.vx *= .35; n.vz *= .35; }
    for (const o of st.map.rocks) { const c = nearOn(o, n.x, n.z), cx = c.x, cz = c.z, dx = n.x - cx, dz = n.z - cz, d = Math.hypot(dx, dz); if (d < o.r * .9 && n.y < heightAt(st.map, cx, cz) + (o.h || 3) * .85) { const k = (o.r * .9) / (d || 1); n.x = cx + dx * k; n.z = cz + dz * k; n.vx *= -.4; n.vz *= -.4; } }
    [n.x, n.z] = pushOut(st.map, n.x, n.z, 0);
    if ((n.fuse -= dt) > 0) continue;
    L.splice(i, 1);
    if (!apply) { (st.booms ||= []).push({ x: n.x, z: n.z, t: st.t, nade: true, side: n.side, by: n.by }); if (st.booms.length > 8) st.booms.shift(); continue; }
    const by = st.units.find(u => u.id === n.by) || { id: n.by, side: n.side, kills: 0, ai: true, name: '' };
    for (const v of st.units) { if (!v.alive) continue; const d = Math.hypot(v.x - n.x, v.z - n.z); if (d > NADE_R || !los(st.map, n, v)) continue;
      if (v.side === n.side && v !== by) continue;   // no friendly fire, except on yourself
      hurt(st, v, NADE_DMG * (1 - d / NADE_R * .75), v === by ? null : by); v.sup = Math.min(1.5, (v.sup || 0) + .8); }
    (st.booms ||= []).push({ x: n.x, z: n.z, t: st.t, nade: true, side: n.side, by: n.by }); if (st.booms.length > 8) st.booms.shift();
  }
}

// ---- weapon pickups: a fallen enemy drops their gun for 25 s; the player can swap to it (3 magazines, then back to their own)
export const DROP_S = 25, PICK_R = 2.2, PICK_MAGS = 3;
export function dropFor(st, v) {
  if (st.halo === false || v.side !== 'e' || !v.ai) return;
  (st.drops ||= []).push({ id: st.dropSeq = (st.dropSeq || 0) + 1, x: v.x, z: v.z, cls: v.cls, side: v.side, until: st.t + DROP_S });
  if (st.drops.length > 10) st.drops.shift();
}
export function nearDrop(st, u) { if (!st.drops?.length) return null; let best = null, bd = PICK_R; for (const d of st.drops) { if (d.until < st.t) continue; const k = Math.hypot(d.x - u.x, d.z - u.z); if (k < bd) { bd = k; best = d; } } return best; }
export function takeDrop(st, u, drop) {
  if (!drop || !u.alive || u.ai) return false;
  st.drops = st.drops.filter(d => d !== drop); (st.dropsTaken ||= new Set()).add(drop.id);   // a co-op guest's next snapshot must not bring it back
  const c = CLASSES[drop.cls]; u.pick = { cls: drop.cls, side: drop.side, mags: PICK_MAGS - 1 }; u.mag = c.mag; u.reload = 0; u.cd = .3; u.rocket = u.focus = false;
  return true;
}
// called when a picked-up magazine runs dry: next magazine, or back to your own weapon
export function pickReload(u) { if (!u.pick) return false; if (u.pick.mags > 0) { u.pick.mags--; return false; } u.pick = null; return true; }

// ---- perception: view cone + line of sight, close-range awareness, hearing gunfire (suppressors are quiet)
export const VIEW_COS = Math.cos(62 * Math.PI / 180), NEAR_SENSE = 9, HEAR_R = 42;
export function sees(st, u, v, d) {
  if (st.halo === false) return true;
  if (d < NEAR_SENSE) return true;
  const fx = Math.sin(u.yaw), fz = -Math.cos(u.yaw), c = ((v.x - u.x) * fx + (v.z - u.z) * fz) / (d || 1);
  return c > VIEW_COS || !!(u.heard && st.t - u.heard.t < 3 && Math.hypot(u.heard.x - v.x, u.heard.z - v.z) < 12);
}
export function noise(st, src, r = HEAR_R) {
  if (st.halo === false) return;
  for (const u of st.units) if (u.ai && u.alive && u.side !== src.side && (u.x - src.x) ** 2 + (u.z - src.z) ** 2 < r * r) u.heard = { x: src.x, z: src.z, t: st.t };
}

// ---- squads: groups of up to 4 per side with a leader (officer/elite preferred); grunts follow the leader's goal in a loose
// wedge; when the leader dies the squad scatters (panic: break for cover, fire wild) for PANIC_S seconds
export const SQUAD = 4, PANIC_S = 4;
export function formSquads(st) {
  for (const side of ['p', 'e']) {
    const ai = st.units.filter(u => u.ai && u.side === side);
    for (let i = 0; i < ai.length; i += SQUAD) {
      const g = ai.slice(i, i + SQUAD), lead = g.find(u => u.cls === 'officer' || u.cls === 'elite') || g[0], sq = `${side}${i / SQUAD}`;
      g.forEach((u, k) => { u.squad = sq; u.lead = u === lead; u.role = u.lead ? 'lead' : k % 3 === 1 ? 'flank' : 'grunt'; });
    }
  }
}
export const leaderOf = (st, u) => u.squad ? st.units.find(v => v.squad === u.squad && v.lead) : null;
export function onDeath(st, v) {
  dropFor(st, v);
  if (st.halo === false || !v.lead) return;
  for (const u of st.units) if (u.squad === v.squad && u !== v && u.alive) { u.panicT = st.t + PANIC_S; u.sup = Math.min(1.5, (u.sup || 0) + 1); }
  // promote the next survivor so the squad regroups after the panic
  const next = st.units.find(u => u.squad === v.squad && u !== v && u.alive); if (next) { next.lead = true; next.role = 'lead'; v.lead = false; }
}

// ---- cover: the nearest rock between u and the threat; returns a point behind it (or null)
export function coverPoint(st, u, threat, maxD = 26) {
  let best = null, bd = maxD;
  for (const o of st.map.rocks) {
    const c = nearOn(o, u.x, u.z), ox = c.x, oz = c.z;   // capsules (dressed walls/sandbags): the nearest point of the wall
    const d = Math.hypot(ox - u.x, oz - u.z); if (d > bd || (o.r < 1.2 && !o.cover)) continue;
    const ax = ox - threat.x, az = oz - threat.z, al = Math.hypot(ax, az) || 1, px = ox + ax / al * (o.r + .9), pz = oz + az / al * (o.r + .9);
    { const F = st.map.field ?? FIELD; if (Math.abs(px) > F || Math.abs(pz) > F) continue; }
    bd = d; best = { x: px, z: pz, rock: o };
  }
  return best;
}

// ---- tactics: the movement/firing intent for an AI soldier with a target this frame. Returns { mx, mz, sp, fire }.
export const DODGE_S = .45, DODGE_CD = 2.2, RETREAT_HP = .3;
export function tactics(st, u, tgt, d, c, dt) {
  const out = { mx: 0, mz: 0, sp: 1, fire: true }, hp = u.hp / c.hp;
  const toX = (tgt.x - u.x) / (d || 1), toZ = (tgt.z - u.z) / (d || 1);
  // melee if they're in your face
  if (d < MELEE_R * .9 && (u.meleeT ?? -9) <= st.t) { u.yaw = Math.atan2(toX, -toZ); melee(st, u); }
  // panic after the squad leader fell: run from the threat (cover if any), shots go wild
  if (u.panicT > st.t) { const cp = u.coverPt || (u.coverPt = coverPoint(st, u, tgt)); if (cp) { out.mx = cp.x - u.x; out.mz = cp.z - u.z; } else { out.mx = -toX; out.mz = -toZ; } out.sp = 1.15; out.fire = st.rand() < .35; return out; }
  // dodge: a sidestep burst when the player is aiming at you, or a grenade lands close
  if (u.dodgeT > st.t) { out.mx = u.dodgeX; out.mz = u.dodgeZ; out.sp = 1.7; return out; }
  const threatened = st.aimedAt === u.id || st.nades?.some(n => n.side !== u.side && Math.hypot(n.x - u.x, n.z - u.z) < NADE_R * .9);
  if (threatened && (u.dodgeCd ?? -9) <= st.t && st.rand() < .55) { const s = st.rand() < .5 ? 1 : -1; u.dodgeX = -toZ * s; u.dodgeZ = toX * s; if (st.nades?.length) { u.dodgeX -= toX * .5; u.dodgeZ -= toZ * .5; } u.dodgeT = st.t + DODGE_S; u.dodgeCd = st.t + DODGE_CD; out.mx = u.dodgeX; out.mz = u.dodgeZ; out.sp = 1.7; return out; }
  // grenade: lob into a cluster (2+ foes within 5 m of the target) at 10-28 m
  if ((u.nadeCd ?? 0) <= st.t && u.nades > 0 && d > 10 && d < 28) { u.nadeCd = st.t + 6 + st.rand() * 6;
    const crowd = st.units.filter(v => v.alive && v.side === tgt.side && Math.hypot(v.x - tgt.x, v.z - tgt.z) < 5).length;
    if (crowd >= 2 || st.rand() < .15) lobAt(st, u, tgt.x, tgt.z); }
  // cover: hurt or pinned -> move behind the nearest rock between you and the threat, then hold and peek
  if (hp < RETREAT_HP || (u.sup || 0) > .9) {
    const cp = (u.coverPt && st.t - (u.coverT || 0) < 4) ? u.coverPt : (u.coverT = st.t, u.coverPt = coverPoint(st, u, tgt));
    if (cp) { const k = Math.hypot(cp.x - u.x, cp.z - u.z); if (k > .8) { out.mx = cp.x - u.x; out.mz = cp.z - u.z; out.sp = 1.1; } out.fire = k < 3 || hp > RETREAT_HP; return out; }
    if (hp < RETREAT_HP) { out.mx = -toX; out.mz = -toZ; out.sp = .9; return out; }   // nowhere to hide: back off
  }
  u.coverPt = null;
  // flankers swing wide round the target; grunts advance/strafe; leaders hold range
  if (u.role === 'flank' && d > 12) { const s = (u.id % 2 ? 1 : -1); out.mx = -toZ * s + toX * .5; out.mz = toX * s + toZ * .5; out.sp = .8; return out; }
  const side = Math.sin(st.t * 1.3 + u.id) * .6; out.mx = -toZ * side; out.mz = toX * side; out.sp = .45;
  if (d > c.range * (u.role === 'lead' ? .7 : .55)) { out.mx += toX; out.mz += toZ; }
  return out;
}

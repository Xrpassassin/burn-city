// Node duel sim for foe-learn.mjs: one foe vs a scripted hero on flat ground, 20 Hz, with the game's combat rules in
// miniature (reach + arc, wind-up / hit / recovery, i-frame dodge rolls, frontal blocks, foe guard vs light hits, heavy
// swings break guard, stamina). The foe's moves come from foe-learn.plan(), the same planner the game runs, and the
// hero is one of five scripted styles. Used by foe-learn.test.mjs (convergence) and to compare a learned policy with
// the bandit offline. Not shipped to the browser path (only tests import it).
import * as FL from './foe-learn.mjs';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const FOE = { spd: 4.4, reach: 2.2, wind: .42, hit: .52, end: 1.05, arc: .8, dmg: 9, hp: 70 };
const HERO = { spd: 4.6, hp: 100, light: { hit: .3, end: .6, reach: 2.4, arc: 1, dmg: 9, st: 10 }, heavy: { hit: .55, end: 1, reach: 2.9, arc: 1.6, dmg: 18, st: 24 }, roll: .5, iframe: .35, rollD: 2.6, turn: 7 };
export const STYLES = ['cleaver', 'turtle', 'dodger', 'kiter', 'strafer'];

// one fight; policy(o, mem) -> tactic name for this fight (chosen once), or a fixed tactic string
export function duel(style, tactic, rand, { tmax = 14, model = null } = {}) {
  const P = { x: 0, z: 0, yaw: 0, hp: HERO.hp, st: 100, stD: 0, atk: null, roll: null, block: false, recT: 9, vx: 0, vz: 0, shotT: .6, rollDir: 1 };
  const a0 = rand() * 6.283, E = { x: Math.sin(a0) * 10, z: Math.cos(a0) * 10, yaw: 0, hp: FOE.hp, cd: .5, atk: null, guard: 0, afterAtk: 9, tIn: 0, stun: 0, mem: { seed: Math.floor(rand() * 100) } };
  let t = 0, dealt = 0, heals = 0; const dt = .05; let sampT = 0, prevAtk = null, prevRoll = null;
  const angTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
  while (t < tmax && P.hp > 0 && E.hp > 0) {
    t += dt; E.tIn += dt; E.afterAtk += dt; P.recT += dt; if (E.guard > 0) E.guard -= dt; if (E.stun > 0) E.stun -= dt;
    const dx = E.x - P.x, dz = E.z - P.z, d = Math.hypot(dx, dz) || 1e-6, bPE = Math.atan2(dx, dz);
    // ---------------- hero
    const px0 = P.x, pz0 = P.z; let want = bPE, mv = [0, 0];
    if (P.stD > 0) P.stD -= dt; else P.st = Math.min(100, P.st + 22 * dt);
    if (P.roll) { P.roll.t += dt; const k = HERO.rollD / HERO.roll; P.x += P.roll.dx * k * dt; P.z += P.roll.dz * k * dt; if (P.roll.t >= HERO.roll) P.roll = null; }
    else if (P.atk) { P.atk.t += dt; const A = HERO[P.atk.kind];
      if (!P.atk.done && P.atk.t >= A.hit) { P.atk.done = true; const ang = Math.abs(wrap(bPE - P.yaw));
        if (d < A.reach + .4 && ang < A.arc) { let amt = A.dmg; const fang = Math.abs(wrap(angTo(E.x, E.z, P.x, P.z) - E.yaw)); if (E.guard > 0 && P.atk.kind === 'light' && fang < 1.1) amt *= .25; if (P.atk.kind === 'heavy') E.guard = 0; E.hp -= amt; } }
      if (P.atk.t >= A.end) { P.atk = null; P.recT = 0; } }
    else if (P.shoot) { P.shoot.t += dt; if (P.shoot.t >= .35) { const lat = Math.abs(E.lat || 0); if (d < 16 && rand() < (lat > 2 ? .45 : .8)) E.hp -= 8; P.shoot = null; P.recT = 0; } }
    else {
      const foeWinding = E.atk && E.atk.t < FOE.hit, foeRecover = E.atk && E.atk.t >= FOE.hit;
      const swing = kind => { const A = HERO[kind]; if (P.st < A.st * .5) return false; P.st -= A.st; P.stD = .9; P.atk = { kind, t: 0, done: false }; P.yaw = bPE; return true; };
      const roll = side => { if (P.st < 8) return false; P.st -= 16; P.stD = .8; const l = bPE + side * Math.PI / 2; P.roll = { t: 0, dx: Math.sin(l), dz: Math.cos(l) }; return true; };
      P.block = false;
      if (style === 'cleaver') { if (d < 2.9 && P.st > 12) swing('heavy'); else if (d > 2.4) mv = [Math.sin(bPE), Math.cos(bPE)]; else if (P.st <= 12) mv = [-Math.sin(bPE), -Math.cos(bPE)]; }
      else if (style === 'turtle') { if (foeRecover && d < 2.6) swing('light'); else if (d < 3.4 && P.st > 5) { P.block = true; if (d > 2.2) mv = [Math.sin(bPE) * .4, Math.cos(bPE) * .4]; } else mv = [Math.sin(bPE), Math.cos(bPE)]; }
      else if (style === 'dodger') { if (foeWinding && d < 3.4 && E.atk.t > .1 && !P.rolled) { P.rolled = true; roll(P.rollDir); } else if (!E.atk) { P.rolled = false; if (d < 2.4 && rand() < .5) swing('light'); else if (d > 2.2) mv = [Math.sin(bPE), Math.cos(bPE)]; } }
      else if (style === 'kiter') { if (d < 2.4) swing('light'); else if (d < 7) { const l = bPE + Math.PI + .5; mv = [Math.sin(l) * .93, Math.cos(l) * .93]; } else { P.shotT -= dt; if (P.shotT <= 0) { P.shotT = 1.15; P.shoot = { t: 0 }; P.yaw = bPE; } } }
      else if (style === 'strafer') { const l = bPE + Math.PI / 2; if (d < 2.5 && Math.abs(wrap(bPE - P.yaw)) < .6 && rand() < .6) swing('light'); else { const rr = d - 2.6; mv = [Math.sin(l) * .8 + Math.sin(bPE) * Math.max(-1, Math.min(1, rr)) * .6, Math.cos(l) * .8 + Math.cos(bPE) * Math.max(-1, Math.min(1, rr)) * .6]; } }
      const ml = Math.hypot(mv[0], mv[1]); if (ml > 1) { mv[0] /= ml; mv[1] /= ml; }
      P.x += mv[0] * HERO.spd * dt; P.z += mv[1] * HERO.spd * dt;
      const dy = wrap(want - P.yaw); P.yaw += Math.max(-HERO.turn * dt, Math.min(HERO.turn * dt, dy));
    }
    P.vx = (P.x - px0) / dt; P.vz = (P.z - pz0) / dt;
    // ---------------- foe
    const ex0 = E.x, ez0 = E.z; const bPE2 = Math.atan2(E.x - P.x, E.z - P.z), d2 = Math.hypot(E.x - P.x, E.z - P.z);
    const face = (tx, tz) => { E.yaw = angTo(E.x, E.z, tx, tz); };
    const moveTo = (tx, tz, spd) => { const ddx = tx - E.x, ddz = tz - E.z, l = Math.hypot(ddx, ddz); if (l < .05) return; const s = Math.min(l, spd * dt); E.x += ddx / l * s; E.z += ddz / l * s; };
    if (E.stun > 0) { }
    else if (E.atk) { E.atk.t += dt; if (E.atk.t < FOE.wind) face(P.x, P.z);
      if (!E.atk.done && E.atk.t >= FOE.hit) { E.atk.done = true; const ang = Math.abs(wrap(angTo(E.x, E.z, P.x, P.z) - E.yaw));
        if (d2 < FOE.reach + .45 && (ang < FOE.arc || d2 < .8)) { const iframe = P.roll && P.roll.t < HERO.iframe; if (!iframe) { const facing = Math.abs(wrap(angTo(P.x, P.z, E.x, E.z) - P.yaw)) < 1.35; let amt = FOE.dmg * (E.dmgMul || 1); if (P.block && facing) { amt *= .25; if (rand() < .3) E.stun = .6; } P.hp -= amt; dealt += amt; } } }
      if (E.atk.t >= FOE.end) { E.atk = null; E.afterAtk = 0; E.cd = .9 + rand() * .9; } }
    else {
      E.cd -= dt;
      const o = { d: d2, reach: FOE.reach, cdReady: E.cd <= 0, pAtk: !!P.atk || !!P.shoot, pHeavy: !!(P.atk && P.atk.kind === 'heavy'), pRecover: P.recT < .6, pDodge: !!P.roll, pBlock: P.block, b: bPE2, pYaw: P.yaw, strafe: model ? model.strafe : 0, allies: 0, tIn: E.tIn, afterAtk: E.afterAtk, canGuard: true, now: t };
      if (E.mem.wait != null) E.mem.wait -= dt;
      const I = FL.plan(tactic, o, E.mem);
      let go = I ? I.go : 'strike', spd = FOE.spd * (I && I.spd || 1);
      if (go === 'strike') { if (d2 < FOE.reach && E.cd <= 0) { E.atk = { t: 0, done: false }; face(P.x, P.z); }
        else if (d2 > FOE.reach * .85) { const L = I && I.lead || 0; moveTo(P.x + P.vx * L, P.z + P.vz * L, spd); face(P.x, P.z); } else face(P.x, P.z); }
      else if (go === 'guard') { E.guard = .9; face(P.x, P.z); }
      else { const tx = P.x + Math.sin(I.b) * I.r, tz = P.z + Math.cos(I.b) * I.r; moveTo(tx, tz, spd); face(P.x, P.z); }
    }
    const evx = (E.x - ex0) / dt, evz = (E.z - ez0) / dt, ux = Math.sin(bPE2), uz = Math.cos(bPE2); E.lat = Math.abs(-uz * evx + ux * evz);
    // separation (no overlap)
    const sx = E.x - P.x, sz = E.z - P.z, sl = Math.hypot(sx, sz); if (sl < .9 && sl > 1e-6) { E.x = P.x + sx / sl * .9; E.z = P.z + sz / sl * .9; }
    // ---------------- model samples at 4 Hz (same fields the game runtime feeds)
    if (model) { sampT += dt; if (sampT >= .25) { const rx = P.x - E.x, rz = P.z - E.z, rl = Math.hypot(rx, rz) || 1, fx = -rx / rl, fz = -rz / rl;
      const newAtk = (P.atk && P.atk !== prevAtk) || (P.shoot && P.shoot !== prevAtk), newRoll = P.roll && P.roll !== prevRoll;
      FL.observe(model, { dt: sampT, atk: newAtk ? 1 : 0, heavy: P.atk && P.atk.kind === 'heavy', rangedAtk: !!P.shoot, dodged: newRoll ? 1 : 0, blocking: P.block, lat: -fz * P.vx + fx * P.vz, rad: (rx * P.vx + rz * P.vz) / rl, dist: rl, hpF: P.hp / HERO.hp, healed: 0 });
      prevAtk = P.atk || P.shoot; prevRoll = P.roll; sampT = 0; } }
  }
  const r = FL.rewardOf({ dealtF: dealt / HERO.hp, takenF: Math.min(1, (FOE.hp - Math.max(0, E.hp)) / FOE.hp), died: E.hp <= 0, heals, killedHero: P.hp <= 0 });
  return { r, dealt, taken: FOE.hp - Math.max(0, E.hp), heroDied: P.hp <= 0, foeDied: E.hp <= 0, t };
}

// mean reward of a fixed tactic vs a style
export function evalFixed(style, tactic, n = 200, seed = 7) { const rand = FL.rng(seed); let s = 0; for (let i = 0; i < n; i++) s += duel(style, tactic, rand).r; return s / n; }

// run the bandit for n fights vs a style; returns picks + rewards (learner state S persists across calls)
export function runLearner(style, n, S = FL.newState(), seed = 11, group = 'redcap') {
  const rand = FL.rng(seed), picks = [], rs = [];
  for (let i = 0; i < n; i++) { const ctx = FL.ctxOf(S.m), tac = FL.pickTactic(S, group, ctx, rand); const o = duel(style, tac, rand, { model: S.m }); FL.learn(S, group, ctx, tac, o.r); picks.push(tac); rs.push(o.r); }
  return { S, picks, rs };
}

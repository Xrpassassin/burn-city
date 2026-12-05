// Runtime for the self-learning foes (foe-learn.mjs): reads the hero and the foes at 4 Hz, keeps the player model and the
// per-foe engagement windows, feeds rewards to the bandit, runs the director, and steers foes by the picked tactic.
// Hooks (all tiny): foe-ai.mjs tick -> G.foeLearn.steer(e, dt, d) before the flank logic; actors.js startAttack ->
// G.foeLearn.tempo(e, atk) (Thornmother wind-up timing); vale-mmo.js bossThink reads e.aiPounceP; game.js creates it on the
// first vale frame and calls update(dt). G.enemyStrike is wrapped here (damage credit + director damage nudge) and restored
// on dispose. No meshes, no materials, no lights: nothing to compile. Off with ?learnai=0 or Options > Adaptive foes.
import * as FL from './foe-learn.mjs';
import { ATK } from './actors.js';

const MELEE_ANIM = { wolf: 1, boar: 1, spider: 1, rat: 1, alpha: 1 };
export function createFoeLearn(G, { persist } = {}) {
  if (!FL.LEARNAI) return null;
  const rand = FL.rng((Date.now() ^ 0x9e3779b9) >>> 0);
  let S = G.save.learn = FL.cleanLearn(G.save.learn);
  let on = !(G.save.settings && G.save.settings.adaptive === false);
  let K = FL.knobs(S.d, on), sampT = 0, fight = null, calmT = 0, lastHp = null, prevAtk = null, prevDodge = null, atkEndT = -9, wasAtk = false, saveT = 0, credited = 0;
  const stats = { windows: 0, fights: 0, picks: {} };
  const P = () => G.player;
  const origStrike = G.enemyStrike;
  // damage credit: who hurt the hero and by how much; the director's damage nudge; Thornmother tempo outcomes
  G.enemyStrike = (e, a) => {
    const p = P(); if (!on || !p) return origStrike(e, a);
    const hp0 = p.hp, blk = !!p.blocking; origStrike(e, K.dmgMul !== 1 ? { ...a, dmg: a.dmg * K.dmgMul } : a);
    const lost = Math.max(0, hp0 - p.hp); credited += lost; if (e.lrn) e.lrn.dealt += lost;
    if (e.lrnTempo && e.k === 'thornmother') { FL.tempoLearn(S, e.lrnTempo.n, e.lrnTempo.m, lost > 0 ? (blk ? .5 : 1) : 0); e.lrnTempo = null; }
  };
  const engaged = () => { const p = P(); return G.enemies.filter(e => e.alive && e.aggro && Math.hypot(e.x - p.x, e.z - p.z) < 22); };
  function closeWindow(e, { died = false, killedHero = false } = {}) {
    const L = e.lrn; if (!L) return; e.lrn = null;
    if (L.t < 1.2 && !died && !killedHero) return;   // too short to say anything
    const pm = (G.stats && G.stats.hp) || 100;
    const r = FL.rewardOf({ dealtF: L.dealt / pm, takenF: Math.max(0, Math.min(1, (L.hp0 - Math.max(0, e.hp)) / (e.max || 1))), died, heals: L.heals, killedHero });
    FL.learn(S, L.g, L.ctx, L.tac, r); stats.windows++; L.r = r; stats.last = { k: e.k, tac: L.tac, ctx: L.ctx, r: +r.toFixed(3) };
  }
  function openWindow(e, g) {
    const tac = FL.pickTactic(S, g, FL.ctxOf(S.m), rand, { explore: K.explore });
    e.lrn = { g, tac, ctx: FL.ctxOf(S.m), t: 0, hp0: e.hp, dealt: 0, heals: 0, dT: 0, I: null, tIn: 0, mem: { seed: (e.aiSeed || 7) % 97 }, cd: e.cd, afterAtk: 9 };
    stats.picks[tac] = (stats.picks[tac] || 0) + 1;
  }

  // ---------------------------------------------------------------- per frame (cheap) + 4 Hz sampling
  function update(dt) {
    const p = P(); if (!p) return;
    const atkNow = !!(p.attacking || p.state === 'aim' || p.state === 'cast'); if (wasAtk && !atkNow) atkEndT = G.t; wasAtk = atkNow;
    for (const e of G.enemies) if (e.k === 'thornmother') e.aiPounceP = on ? FL.pounceShare(S) : undefined;
    if (!on) return;
    // windows: time, close on death / disengage / timeout
    for (const e of G.enemies) { const L = e.lrn; if (!L) continue; L.t += dt; L.tIn += dt;
      if (!e.alive) closeWindow(e, { died: true }); else if (!e.aggro || e.state === 'leash' || e.state === 'idle') closeWindow(e); else if (L.t >= FL.T.window) closeWindow(e); }
    sampT += dt; if (sampT < .25) return; const sdt = sampT; sampT = 0;
    const E = engaged();
    // heals: a jump in health (potions, Heal, Second Wind, shrines); there is no passive regen
    const healed = lastHp != null && p.alive && p.hp > lastHp + 3;
    if (healed) for (const e of E) if (e.lrn) e.lrn.heals++;
    // health lost that no melee strike explains (arrows, bolts) goes to the engaged ranged foes
    const lost = lastHp != null ? Math.max(0, lastHp - p.hp) - credited : 0; lastHp = p.hp; credited = 0;
    if (lost > .5) { const rs = E.filter(e => e.lrn && (e.lrn.g === 'ranged' || e.lrn.g === 'archer')); for (const e of rs) e.lrn.dealt += lost / rs.length; }
    if (!p.alive) { if (fight) { for (const e of G.enemies) if (e.lrn) closeWindow(e, { killedHero: true }); FL.fightEnd(S.d, { died: true }); K = FL.knobs(S.d, on); stats.fights++; fight = null; save(true); } return; }
    if (E.length) { calmT = 0; if (!fight) fight = { t: 0, minHp: p.hp };
      fight.t += sdt; fight.minHp = Math.min(fight.minHp, p.hp);
      let near = E[0], nd = 1e9; for (const e of E) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < nd) { nd = d; near = e; } }
      const rx = p.x - near.x, rz = p.z - near.z, rl = Math.hypot(rx, rz) || 1, fx = -rx / rl, fz = -rz / rl;
      const A = p.atk && p.state === 'attack' ? p.atk : null, fire = p.state === 'cast' && p.cast && p.cast.kind === 'fire', key = A || (p.state === 'aim' ? p.aim : fire ? p.cast : null), newAtk = !!key && key !== prevAtk;
      const ranged = p.state === 'aim' || fire || (A && G.stats && G.stats.kind === 'thrown');
      const D = p.state === 'dodge' ? p.dodge : null, newDodge = D && D !== prevDodge;
      // the hero's own velocity: moveDir-driven positions; estimate from position deltas when vx/vz only carry knockback
      const px = p.x, pz = p.z, mvx = fight.px != null ? (px - fight.px) / sdt : 0, mvz = fight.pz != null ? (pz - fight.pz) / sdt : 0; fight.px = px; fight.pz = pz;
      FL.observe(S.m, { dt: sdt, atk: newAtk ? 1 : 0, heavy: !!(A && (A.heavy || A.ab)), rangedAtk: !!ranged, dodged: newDodge ? 1 : 0, blocking: !!p.blocking, lat: -fz * mvx + fx * mvz, rad: (rx * mvx + rz * mvz) / rl, dist: nd, hpF: p.hp / ((G.stats && G.stats.hp) || 100), healed: healed ? 1 : 0 });
      prevAtk = key; prevDodge = D;
    } else if (fight) { calmT += sdt; if (calmT > 3) { FL.fightEnd(S.d, { won: true, hpF: p.hp / ((G.stats && G.stats.hp) || 100) }); K = FL.knobs(S.d, on); stats.fights++; fight = null; save(true); } }
    saveT += sdt; if (saveT > 30) save(false);
  }
  function save(now) { saveT = 0; G.save.learn = S = FL.packLearn(S); if (now && persist) try { persist(); } catch (e) { } }

  // ---------------------------------------------------------------- steering (called by foe-ai tick for engaged foes in 'chase')
  function canGuard(e) { return !!(e.st && e.st.guard) || e.k === 'skeleton'; }
  function pickAtk(e) { const o = ATK[e.k]; if (!o || !o.length) return null; if (MELEE_ANIM[e.k]) return o[rand() < .4 && o[1] ? 1 : 0]; return o[Math.floor(rand() * o.length)]; }
  function anim(e, moving, fast) { const crit = !!MELEE_ANIM[e.k]; const n = moving ? (fast || crit ? 'Running_A' : 'Walking_A') : (crit ? 'Idle' : 'Idle_Combat'); if (e.a.curName !== n) e.a.play(n); }
  function steer(e, dt, d) {
    if (!on) return false; const g = FL.groupOf(e.k); if (!g || e.think || e.state !== 'chase') return false;
    const p = P(); if (!p || !p.alive) return false;
    if (!e.lrn) openWindow(e, g);
    const L = e.lrn;
    // an attack just ended (its cooldown jumped up): director pace + time since the swing for harass/skirmish
    if (e.cd > L.cd + .4) { e.cd *= K.cdMul; L.afterAtk = 0; } else L.afterAtk += dt; L.cd = e.cd;
    if (L.mem.wait != null) L.mem.wait -= dt;
    const reach = e.st.reach || (MELEE_ANIM[e.k] ? 1.8 : 1.9), ranged = g === 'ranged' || g === 'archer';
    // attack tokens: only so many foes swing at once (director)
    if (!ranged && d < reach && e.cd <= 0 && K.tokens < 99) { let n = 0; for (const m of G.enemies) if (m !== e && m.alive && m.state === 'attack' && Math.hypot(m.x - p.x, m.z - p.z) < 6) n++;
      if (n >= K.tokens) { const b = Math.atan2(e.x - p.x, e.z - p.z) + .5 * (e.aiSeed % 2 ? 1 : -1); e.moveToward(p.x + Math.sin(b) * (reach + 1), p.z + Math.cos(b) * (reach + 1), dt, e.st.spd * .7); anim(e, true, false); e.place(dt); return true; } }
    L.dT -= dt;
    if (L.dT <= 0) { L.dT = 1 / FL.T.hz;
      let allies = 0; for (const m of G.enemies) if (m !== e && m.alive && m.aggro && FL.groupOf(m.k) === g && Math.hypot(m.x - p.x, m.z - p.z) < 8) allies++;
      L.I = FL.plan(L.tac, { d, reach, cdReady: e.cd <= 0, pAtk: !!(p.attacking || p.state === 'aim' || p.state === 'cast'), pHeavy: !!(p.atk && p.atk.heavy), pRecover: G.t - atkEndT < .6, pDodge: p.state === 'dodge', pBlock: !!p.blocking,
        b: Math.atan2(e.x - p.x, e.z - p.z), pYaw: p.yaw || 0, strafe: S.m.strafe, allies, tIn: L.tIn, afterAtk: L.afterAtk, canGuard: canGuard(e), now: G.t }, L.mem); }
    const I = L.I; if (!I) return false;   // baseline tactic (#774 behaviour)
    if (I.go === 'strike') {
      if (ranged && !I.melee) return false;
      const rr = I.melee ? 2.1 : reach;
      if (d < rr && e.cd <= 0) { const a = I.melee ? (ATK[e.k] || [])[0] : pickAtk(e); if (a) { e.startAttack(a); return true; } return false; }
      if (d > rr * .85) { const ld = I.lead || 0; e.moveToward(p.x + (p.vx || 0) * ld, p.z + (p.vz || 0) * ld, dt, e.st.spd * (I.spd || 1) * (d > 6 ? 1 : .9)); anim(e, true, d > 5); }
      else { e.faceTo(p.x, p.z, dt); anim(e, false); }
      e.place(dt); return true;
    }
    if (I.go === 'guard') { if (e.guard <= 0) { e.guard = .9; if (e.a.curName !== 'Blocking') e.a.play('Blocking', { fade: .1 }); } e.faceTo(p.x, p.z, dt); e.place(dt); return true; }
    const tx = p.x + Math.sin(I.b) * I.r, tz = p.z + Math.cos(I.b) * I.r, td = Math.hypot(tx - e.x, tz - e.z);
    if (td > .45) { e.moveToward(tx, tz, dt, e.st.spd * (I.spd || 1)); if (I.go === 'hold' || I.go === 'back') e.faceTo(p.x, p.z, dt, 10); anim(e, true, td > 4); }
    else { e.faceTo(p.x, p.z, dt); anim(e, false); }
    e.place(dt); return true;
  }

  // ---------------------------------------------------------------- Thornmother wind-up timing (startAttack hook)
  function tempo(e, atk) {
    if (!on || e.k !== 'thornmother' || !atk || !atk.n) return 1;
    const m = FL.tempoPick(S, atk.n, atk.wind, 1, rand); e.lrnTempo = { n: atk.n, m }; return m;
  }

  function setOn(v) { on = !!v; K = FL.knobs(S.d, on); if (!on) for (const e of G.enemies) { e.lrn = null; e.lrnTempo = null; e.aiPounceP = undefined; } }
  function dispose() { save(false); G.enemyStrike = origStrike; for (const e of G.enemies) { e.lrn = null; e.lrnTempo = null; } }
  // debug / tests (?ugtest=1 reads it through G.foeLearn)
  function info() { const ctx = FL.ctxOf(S.m), best = {}; for (const g of Object.keys(FL.TACTICS)) { const b = FL.bestOf(S, g, ctx); if (b) best[g] = b; }
    return { on, ctx, style: FL.styleOf(S.m), knobs: K, best, stats, model: S.m, tempo: { bite: FL.landRate(S, 'bite'), pounce: FL.landRate(S, 'pounce') }, active: G.enemies.filter(e => e.lrn).map(e => ({ k: e.k, tac: e.lrn.tac, go: e.lrn.I && e.lrn.I.go })) }; }
  return { update, steer, tempo, setOn, dispose, info, get on() { return on; }, get state() { return S; } };
}

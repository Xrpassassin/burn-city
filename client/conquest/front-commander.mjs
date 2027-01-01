// Battlefront assaults: the front commander (Dec 31, 2026). Extends the Ground Conquest commander (commander.mjs: the same
// vendored Yuka 0.7.8 MIT Think/GoalEvaluator brain and per-faction WEIGHTS) from posts to staged objectives. Pure.
import { Goal, GoalEvaluator, Think } from '../vendor/yuka/goals.mjs';
import { CLASSES } from './conquest-core.mjs';
import { WEIGHTS, CLASS_MIX } from './commander.mjs';
const near = (st, side, p, r) => st.units.reduce((n, u) => n + (u.alive && u.side === side && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 <= r * r ? 1 : 0), 0);

// ---------- Battlefront assaults (battlefront-core.mjs): the same Yuka Think brain per side, arbitrating squad strategies
// for the open objective instead of posts. Attackers: push / flank / siege (overwatch + suppression) / regroup; defenders:
// hold / counter (flank the attackers' front) / fallback (everyone on the objective) / regroup. Faction character weights
// map onto them (assault → push & counter, centre → flank, defend → siege & hold, rally → regroup & fallback). The chosen
// strategy becomes squad roles through battlefront-core assignSquads (each squad gets a waypoint: objective, flank lane,
// overwatch spot, its own front to regroup, or the player it escorts).
export const FRONT_RETHINK_S = 3;
class StrategyGoal extends Goal {
  constructor(owner, kind) { super(owner); this.kind = kind; this.t = 0; }
  activate() { this.owner.strategy = this.kind; this.owner.changes++; }
  execute() { this.t += this.owner.dt; if (this.t > 14) this.status = Goal.STATUS.COMPLETED; }   // re-plan every ~14 s at the latest
}
function stratEvaluator(kind, bias, score) {
  const e = new GoalEvaluator(bias);
  e.calculateDesirability = o => score(o);
  e.setGoal = o => { const cur = o.brain.currentSubgoal(); if (cur && cur.kind === kind) return; o.brain.clearSubgoals(); o.brain.addSubgoal(new StrategyGoal(o, kind)); };
  return e;
}
export function createFrontCommander(st, { power = {}, front } = {}) {
  const F = front;   // the battlefront-core module (passed in so this file keeps no import cycle)
  const objNear = (o, side, r) => { const objs = F.activeObjectives(st); return objs.length ? Math.max(...objs.map(ob => near(st, side, ob, r))) : 0; };
  const aliveK = side => { const all = st.units.filter(u => u.side === side && !u.bench && !u.ghost); return all.length ? all.filter(u => u.alive).length / all.length : 1; };
  const timeLeft = () => st.bf ? st.bf.tEnd - st.t : 999;
  const S = {
    push: o => .5 + (timeLeft() < 100 ? .3 : 0) + (objNear(o, 'p', 20) > objNear(o, 'e', 20) ? .12 : 0),
    flank: o => .32 + .45 * Math.min(1, objNear(o, 'e', 16) / 6),
    siege: o => .28 + (F.activeObjectives(st).some(x => x.kind === 'destroy') ? .3 : 0) + .15 * Math.min(1, objNear(o, 'e', 24) / 8),
    regroup: o => aliveK(o.side) < .4 ? .85 : aliveK(o.side) < .55 ? .45 : 0,
    hold: () => .55,
    counter: o => .3 + (objNear(o, 'p', 24) === 0 ? .35 : 0),
    fallback: o => .3 + .6 * Math.min(1, objNear(o, 'p', 20) / 4),
  };
  const BIAS = { push: 'assault', flank: 'centre', siege: 'defend', regroup: 'rally', hold: 'defend', counter: 'assault', fallback: 'rally' };
  const KINDS = { p: ['push', 'flank', 'siege', 'regroup'], e: ['hold', 'counter', 'fallback', 'regroup'] };
  const sides = ['p', 'e'].map(side => {
    const w = WEIGHTS[power[side]] || WEIGHTS.league;
    const o = { st, side, power: power[side] || 'league', w, strategy: null, changes: 0, dt: 0, think: 0 };
    o.brain = new Think(o);
    for (const k of KINDS[side]) o.brain.addEvaluator(stratEvaluator(k, w[BIAS[k]], S[k]));
    return o;
  });
  st.cmdFront = true;
  st.pickClass = u => {   // defenders bring engineers (repairs) and heavies; attackers bring heavies for targets
    const o = sides.find(x => x.side === u.side), mix = u.side === 'e' ? (o?.strategy === 'fallback' ? CLASS_MIX.defend : CLASS_MIX.centre) : CLASS_MIX.assault;
    const ok = Object.entries(mix).filter(([k]) => !(CLASSES[k].max && st.units.some(v => v !== u && v.side === u.side && v.cls === k)));
    let r = st.rand() * ok.reduce((a, [, x]) => a + x, 0); for (const [k, x] of ok) if ((r -= x) <= 0) return k; return 'trooper';
  };
  return {
    update(dt) {
      if (st.over) return;
      for (const o of sides) {
        o.dt = dt; o.think -= dt;
        if (o.think <= 0) { o.think = FRONT_RETHINK_S; o.brain.arbitrate(); F.assignSquads(st, o.side, o.strategy || KINDS[o.side][0]); }
        o.brain.execute();
      }
    },
    order: side => { const o = sides.find(x => x.side === side); return o ? { kind: o.strategy } : null; },
    stats: () => Object.fromEntries(sides.map(o => [o.side, { power: o.power, strategy: o.strategy, changes: o.changes }])),
  };
}

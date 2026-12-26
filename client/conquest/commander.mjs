// Ground Conquest commander AI: one Yuka "Think" brain per side (client/vendor/yuka/goals.mjs, MIT) arbitrates between
// four strategies with per-faction character weights, then hands each AI soldier a post (u.post, read by
// conquest-core think()). Pure: no DOM, no three; runs on the battle host only (guests get the result in snapshots).
// Weights are fixed tables (no learning yet). Kill switch ?commander=0 (soldiers fall back to nearest-post goals).
import { Goal, GoalEvaluator, Think } from '../vendor/yuka/goals.mjs';
import { RING, CLASSES } from './conquest-core.mjs';

// assault = take an enemy/neutral post · defend = reinforce a threatened post · centre = hold the middle post B ·
// rally = fall back on the last post · focus = share of the squad sent to the order (the rest pick their own nearest post)
export const WEIGHTS = Object.freeze({
  league: Object.freeze({ assault: 1.0, defend: 1.05, centre: 1.15, rally: 1.0, focus: .65 }),
  corsairs: Object.freeze({ assault: 1.3, defend: .75, centre: 1.0, rally: .8, focus: .75 }),
  covenant: Object.freeze({ assault: .85, defend: 1.35, centre: 1.0, rally: 1.15, focus: .6 }),
  vorr: Object.freeze({ assault: 1.45, defend: .6, centre: .9, rally: .7, focus: .8 }),
  lattice: Object.freeze({ assault: 1.0, defend: 1.1, centre: 1.3, rally: 1.2, focus: .7 }),
});
export const RETHINK_S = 2;
// bots re-pick a class on each respawn from the side's current order (weights per order; the elite stays one per side)
export const CLASS_MIX = Object.freeze({
  assault: Object.freeze({ trooper: 4, heavy: 3, sniper: 1, engineer: 1, officer: 1, elite: 1 }),
  defend: Object.freeze({ trooper: 2, heavy: 3, sniper: 1, engineer: 3, officer: 1, elite: 1 }),
  centre: Object.freeze({ trooper: 3, heavy: 2, sniper: 2, engineer: 1, officer: 2, elite: 1 }),
  rally: Object.freeze({ trooper: 2, heavy: 2, sniper: 1, engineer: 4, officer: 2, elite: 1 }),
});
const other = s => s === 'p' ? 'e' : 'p';
const near = (st, side, p, r) => st.units.reduce((n, u) => n + (u.alive && u.side === side && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 <= r * r ? 1 : 0), 0);
const held = (p, side) => p.own === side && (side === 'p' ? p.prog >= .99 : p.prog <= -.99);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// one order at a time, as a Yuka goal: completes when its post is secured (assault/centre) or calm again (defend/rally)
class OrderGoal extends Goal {
  constructor(owner, kind, post) { super(owner); this.kind = kind; this.post = post; this.t = 0; }
  activate() { this.owner.order = { kind: this.kind, post: this.post.id }; this.owner.changes++; }
  execute() {
    const o = this.owner, p = this.post; this.t += o.dt;
    const done = this.kind === 'defend' || this.kind === 'rally' ? near(o.st, other(o.side), p, RING * 2) === 0 && this.t > 6 : held(p, o.side);
    if (done) this.status = Goal.STATUS.COMPLETED; else if (this.t > 45) this.status = Goal.STATUS.FAILED;   // stuck: re-plan
  }
}
function evaluator(kind, bias, score) {
  const e = new GoalEvaluator(bias);
  e.calculateDesirability = o => { const r = score(o); e.pick = r.post; return r.d; };
  e.setGoal = o => { const p = e.pick || o.st.posts[1], cur = o.brain.currentSubgoal(); if (cur && cur.kind === kind && cur.post === p) return; o.brain.clearSubgoals(); o.brain.addSubgoal(new OrderGoal(o, kind, p)); };
  return e;
}
// desirabilities in 0..1 (before the faction bias)
function front(st, side) {   // my owned post nearest the enemy (spawn point / staging)
  const mine = st.posts.filter(p => p.own === side), foe = st.posts.filter(p => p.own === other(side));
  if (!mine.length) return null; if (!foe.length) return mine[0];
  return mine.slice().sort((a, b) => Math.min(...foe.map(f => d2(a, f))) - Math.min(...foe.map(f => d2(b, f))))[0];
}
const scores = {
  assault(o) {
    const st = o.st, f = front(st, o.side) || st.posts[1]; let best = null, bd = 0;
    for (const p of st.posts) { if (held(p, o.side)) continue; const close = 1 - Math.min(1, d2(p, f) / 260), owned = p.own === other(o.side) ? 1 : .8, def = near(st, other(o.side), p, RING * 1.6);
      const d = .35 + .45 * close * owned - Math.min(.3, def * .06); if (d > bd) { bd = d; best = p; } }
    const behind = st.tickets[o.side] < st.tickets[other(o.side)] - 15 ? .1 : 0;
    return { d: best ? bd + behind : 0, post: best };
  },
  defend(o) {
    const st = o.st; let best = null, bd = 0;
    for (const p of st.posts) { if (p.own !== o.side) continue; const th = near(st, other(o.side), p, RING * 2), mine = near(st, o.side, p, RING * 2), slip = o.side === 'p' ? 1 - p.prog : 1 + p.prog;
      const d = th ? Math.min(.95, .3 + th / (mine + 1) * .25 + slip * .3) : 0; if (d > bd) { bd = d; best = p; } }
    return { d: bd, post: best };
  },
  centre(o) { const B = o.st.posts[1]; return { d: held(B, o.side) ? .15 : B.who === 'both' ? .7 : .55, post: B }; },
  rally(o) {
    const st = o.st, mine = st.posts.filter(p => p.own === o.side);
    if (mine.length !== 1) return { d: 0, post: null };   // last post: fall back on it when it is under threat or we are bleeding out
    const th = near(st, other(o.side), mine[0], RING * 2.5), behind = st.tickets[o.side] < st.tickets[other(o.side)] - 20;
    return { d: th && behind ? .85 : th || behind ? .5 : 0, post: mine[0] };
  },
};

// opts: { power: { p: 'league', e: 'vorr' } }; returns { update(dt), order(side), stats() }
export function createCommander(st, { power = {} } = {}) {
  const sides = ['p', 'e'].map(side => {
    const w = WEIGHTS[power[side]] || WEIGHTS.league;
    const o = { st, side, power: power[side] || 'league', w, order: null, changes: 0, dt: 0, think: 0 };
    o.brain = new Think(o);
    for (const k of ['assault', 'defend', 'centre', 'rally']) o.brain.addEvaluator(evaluator(k, w[k], scores[k]));
    return o;
  });
  st.pickClass = u => {
    const o = sides.find(x => x.side === u.side), mix = CLASS_MIX[o?.order?.kind] || CLASS_MIX.centre;
    const ok = Object.entries(mix).filter(([k]) => !(CLASSES[k].max && st.units.some(v => v !== u && v.side === u.side && v.cls === k)));
    let r = st.rand() * ok.reduce((a, [, w]) => a + w, 0); for (const [k, w] of ok) if ((r -= w) <= 0) return k; return 'trooper';
  };
  function assign(o) {
    const st = o.st, post = o.order && st.posts.find(p => p.id === o.order.post); if (!post) return;
    const team = st.units.filter(u => u.ai && u.side === o.side && !u.bench), n = Math.ceil(team.length * o.w.focus);
    // the nearest share takes the order; the rest keep their own initiative (nearest post that isn't ours)
    team.sort((a, b) => (a.alive ? d2(a, post) : 999) - (b.alive ? d2(b, post) : 999)).forEach((u, i) => { u.post = i < n ? post.id : null; });
  }
  return {
    update(dt) {
      if (st.over) return;
      for (const o of sides) {
        o.dt = dt; o.think -= dt;
        if (o.think <= 0) { o.think = RETHINK_S; o.brain.arbitrate(); assign(o); }
        o.brain.execute();
      }
    },
    order: side => sides.find(o => o.side === side)?.order || null,
    stats: () => Object.fromEntries(sides.map(o => [o.side, { power: o.power, order: o.order, changes: o.changes, goal: o.brain.currentSubgoal()?.status || null }])),
  };
}

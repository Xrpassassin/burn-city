// Pure INFAMOUS attack timeline + sight list (no three.js), shared by the runtime and unit tests.
import { actionMotion } from '../conquest/weapon-motion.mjs';
import { FX } from '../conquest/weapon-fx.mjs';
export const MELEE_MS = 420, SHOT_MS = 360, LUNGE_M = .16;
// Sight choices for the Pulse sidearm: the ground-battle optic table (iron 56°, red dot 50°, ACOG 4x 18°, scope 8x 8°).
export const SIGHT_ORDER = Object.freeze(['iron', 'dot', 'acog', 'scope']);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Pure attack timeline. kind 'melee' | 'shot'; returns pose weights for age ms since the attack started.
export function attackPose(kind, age) {
  const out = { active: false, kind, windup: 0, swing: 0, lunge: 0, twist: 0, aim: 0, kick: 0, flash: 0, impact: 0 };
  if (!Number.isFinite(age) || age < 0) return out;
  if (kind === 'melee') {
    if (age >= MELEE_MS) return out;
    const t = age / MELEE_MS;
    out.active = true;
    // wind-up (arm back) over the first 28%, crisp swing through to ~62%, recover after
    out.windup = t < .28 ? Math.sin(t / .28 * Math.PI / 2) : t < .62 ? 1 - (t - .28) / .34 : 0;
    out.swing = t < .28 ? 0 : t < .58 ? ((t - .28) / .30) ** .7 : t < .66 ? 1 : 1 - (t - .66) / .34;
    out.swing = clamp(out.swing, 0, 1);
    out.lunge = t < .3 ? 0 : Math.sin(clamp((t - .3) / .7, 0, 1) * Math.PI);
    out.twist = out.swing - out.windup * .6;
    out.impact = t >= .5 && t < .78 ? 1 - (t - .5) / .28 : 0;
    return out;
  }
  if (age >= SHOT_MS * 2.2) return out;
  out.active = true;
  const p = actionMotion({ swapAge: 9, move: 0, phase: 0, ads: 0, shotAge: age / 1000, recovery: FX.pistol.rec, recharge: null }, {});
  out.kick = p.kick;
  out.flash = age < FX.pistol.fl * 1000 * 1.6 ? 1 - age / (FX.pistol.fl * 1600) : 0;
  out.impact = age < 140 ? 1 - age / 140 : 0;
  return out;
}


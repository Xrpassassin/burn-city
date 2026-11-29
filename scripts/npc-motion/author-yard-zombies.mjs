#!/usr/bin/env node
// Homefront yard zombies (zombie-ash / zombie-frost / zombie-rust: one shared 18-joint "StormSharedHumanoidRig").
// Their Walk was a stiff-legged stomp (knees 0-19 deg, bending backwards in 24 of 48 frames, a frozen frame), Idle a
// two-key statue and Idle_Attack flipped the whole body sideways through the floor. New clips: a deliberate zombie
// shamble (lead leg steps with a heel strike, the other drags its toe; knees bend forward 20-55 deg; pelvis drops and
// lurches toward the dragging side; torso leans 0.3 rad; one arm reaches, the other hangs and swings late; head lolls),
// a breathing / weight-shifting idle and a planted lunge-swipe. Durations match the old clips. ANIMATION ONLY:
// the old clips stay in the file as Walk@classic / Idle@classic / Idle_Attack@classic (?gait=classic plays them).
//   node scripts/npc-motion/author-yard-zombies.mjs [--src <dir with the original GLBs>] [--check]
import { readGlb, writeGlb, makePoser, gaitClip, loopClip, rewriteClips, TAU, smooth } from './rig-author.mjs';
import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('../../client/arena/assets/zombies/', import.meta.url));
const FILES = ['zombie-ash.glb', 'zombie-frost.glb', 'zombie-rust.glb'];
const MAP = { hips: 'pelvis', spine: ['spine', 'chest'], neck: 'neck', head: 'head',
  L: { thigh: 'thigh.L', shin: 'shin.L', foot: 'foot.L', uarm: 'upper_arm.L', farm: 'forearm.L', hand: 'hand.L' },
  R: { thigh: 'thigh.R', shin: 'shin.R', foot: 'foot.R', uarm: 'upper_arm.R', farm: 'forearm.R', hand: 'hand.R' } };
export const WALK = { duration: 1.38, stride: 1.25, duty: .64, width: .95, footZ: .03, lift: .075, heelPitch: -.2, toeOff: .5, flatUntil: .58,
  sink: .01, kneeStraight: .99, kneeOut: .12, toeOut: .12,
  drag: { R: { lift: .028, dorsi: .22, heelPitch: -.02, toeOff: .3, circum: .035 } },
  hips: { yaw: .09, list: .075, shift: .028, tilt: .1 }, listBias: .35,
  spine: { lean: .3, yaw: .07, list: .03, listBase: .04, bounce: .025 },
  head: { pitch: .06, roll: .13, sway: .07, nod: .05 },
  arm: { lag: .13, L: { center: .62, swing: .1, abduct: .22, elbow: .42, elbowSwing: .12, forward: .08 }, R: { center: .06, swing: .32, abduct: .1, elbow: .22, elbowSwing: .3 } }, lurch: .6 };

export function author(json, bin) {
  const P = makePoser(json, bin, MAP), ll = P.legLen, S = P.side;
  const walk = gaitClip(P, WALK, 24);
  const flat = (s, dz = 0, w = 1) => { const o = S[s]; return o.ankle.clone().setX(o.sign * w * o.hipX).setZ(o.ankle.z + dz * ll).setY(o.ankleY + P.ground); };
  // Idle: 3 s breath + weight shift; the planted feet never move, knees soft; a slow head loll and a twitch.
  const idle = loopClip(P, 3.0, u => { const b = Math.sin(TAU * u), w = Math.sin(TAU * u + .6), tw = Math.exp(-(((u - .72) / .025) ** 2));
    P.trunk({ dy: -.035 * ll + .006 * ll * Math.sin(2 * TAU * u), dx: .03 * ll * w, list: -.035 * w, yaw: .03 * b, tilt: .06, spineLean: .2 + .025 * Math.sin(2 * TAU * u), spineList: .03 + .02 * w, spineYaw: .04 * b,
      headPitch: .1 + .04 * Math.sin(TAU * u + 1), headRoll: .14 + .05 * b + .12 * tw, headYaw: .08 * Math.sin(TAU * u + 2) - .1 * tw });
    P.leg('L', flat('L', .06), 0, { kneeOut: .12 }); P.leg('R', flat('R', -.06), 0, { kneeOut: .12 });
    P.arm('L', { swing: .35 + .05 * Math.sin(TAU * u + .4), abduct: .2, elbow: .4 + .05 * b, forward: .06 }); P.arm('R', { swing: .05 + .04 * Math.sin(TAU * u + 1.2), abduct: .1, elbow: .2 }); }, 12);
  // Idle_Attack (1 s, loops while attacking): wind-up -> two-handed downward swipe from the planted stance -> recover.
  const attack = loopClip(P, 1.0, u => { const up = smooth(u / .38) * (1 - smooth((u - .38) / .14)), strike = smooth((u - .38) / .14) * (1 - smooth((u - .62) / .38));
    const br = Math.sin(TAU * u);
    P.trunk({ dy: -.05 * ll - .03 * ll * strike + .006 * ll * br, dz: .04 * ll * strike, yaw: .22 * up - .28 * strike + .04 * br, list: -.03 * up + .03 * Math.cos(TAU * u), tilt: .08, spineLean: .22 - .12 * up + .42 * strike, spineYaw: .3 * up - .38 * strike,
      headPitch: -.1 * up + .12 * strike, headRoll: .08, keepHead: true });
    P.leg('L', flat('L', .2, 1.1), 0, { kneeOut: .12 }); P.leg('R', flat('R', -.14, 1.1), 0, { kneeOut: .12 });
    P.arm('L', { swing: .5 + 1.5 * up - .5 * strike + .08 * br, abduct: .25 + .1 * up, elbow: .55 + .3 * up - .3 * strike, forward: .06 });
    P.arm('R', { swing: .3 + 1.7 * up - .6 * strike, abduct: .2 + .1 * up, elbow: .5 + .35 * up - .25 * strike }); }, 24);
  const extras = { family: 'homefront-yard-zombies' };
  return { P, clips: [{ name: 'Walk', ...walk, extras: { ...extras, stride: +walk.stride.toFixed(4) } }, { name: 'Idle', ...idle, extras }, { name: 'Idle_Attack', ...attack, extras }] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv, src = a.includes('--src') ? a[a.indexOf('--src') + 1].replace(/\/?$/, '/') : DIR, check = a.includes('--check');
  for (const f of FILES) {
    const { json, bin } = readGlb(src + f); const { clips } = author(json, bin);
    console.log(f, clips.map(c => `${c.name} ${c.frames.length - 1}k ${c.duration}s${c.float != null ? ' float ' + (c.float * 1000).toFixed(1) + 'mm' : ''}`).join(' | '));
    if (!check) { const out = rewriteClips(json, bin, clips); console.log(' wrote', writeGlb(DIR + f, out.json, out.bin), 'bytes'); }
  }
}

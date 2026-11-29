#!/usr/bin/env node
// City citizens: untangle hands from thighs. SKIN FIX (weights only).
//
//   node scripts/city-citizens/fix-hand-thigh.mjs [--check] [model-id ...]
//
// Several scans stand with a hand resting on (or brushing) the thigh, and the auto-weights blended those vertices
// between the arm and the leg: every arm swing then pulled a sheet of skin/fabric between the hand and the hip
// (athletic-black: 253 vertices hand.R+thigh.R; inked-warrior 310 hand.L+thigh.L; exec-navy 141 forearm.L+thigh.L,
// measured as edges stretched > 2x over the walk). fix_limb_weights.py (#635) caught the clear cases only.
// Rule: a vertex carrying both an arm weight (upperarm/forearm/hand) and a leg/pelvis weight (thigh/hips) of more
// than 5 % each goes wholly to whichever limb it is closer to (distance to the forearm+hand segments versus the
// thigh segment and the pelvis), keeping its other weights (spine, chest, ...) as they were. A vertex sitting between
// the two at almost equal distance (within 1 cm) keeps its blend. Positions/normals/UVs/indices are untouched.
// Idempotent; --check exits 1 if any such blended vertex would still change.
import { CROWD, THREE, loadCitizen, restWorld, posOf, save } from './citizen-gltf.mjs';
const { Vector3 } = THREE;

const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq())); return p.distanceTo(a.clone().add(ab.multiplyScalar(t))); };

export function untangle(c, write = true) {
  const J = c.json, W = restWorld(c), joints = J.skins[0].joints, prim = J.meshes[0].primitives[0];
  const P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const H = Math.max(...P.arr.filter((_, i) => i % 3 === 1)), J0 = n => joints.indexOf(c.node(n)), at = n => posOf(W[c.node(n)]);
  let moved = 0;
  for (const s of 'LR') {
    const arm = new Set(['upperarm.', 'forearm.', 'hand.'].map(n => J0(n + s))), leg = new Set([J0('thigh.L'), J0('thigh.R'), J0('hips')]);
    const sh = at('upperarm.' + s), el = at('forearm.' + s), wr = at('hand.' + s), tip = wr.clone().add(wr.clone().sub(el).setLength(.09 * H / 1.8));
    const hipL = at('thigh.L'), kneeL = at('shin.L'), hipR = at('thigh.R'), kneeR = at('shin.R'), pel = at('hips');
    const p = new Vector3();
    for (let i = 0; i < P.count; i++) {
      let a = 0, l = 0; for (let k = 0; k < 4; k++) { const j = JO.arr[i * 4 + k], w = WE.arr[i * 4 + k]; if (arm.has(j)) a += w; else if (leg.has(j)) l += w; }
      if (a <= .05 || l <= .05) continue;
      p.fromArray(P.arr, i * 3);
      const dArm = Math.min(segDist(p, el, wr), segDist(p, wr, tip), segDist(p, sh, el)), dLeg = Math.min(segDist(p, hipL, kneeL), segDist(p, hipR, kneeR), p.distanceTo(pel) * .9);
      if (Math.abs(dArm - dLeg) < .01) continue;
      const drop = dArm < dLeg ? leg : arm;
      let sum = 0; for (let k = 0; k < 4; k++) { if (drop.has(JO.arr[i * 4 + k])) WE.arr[i * 4 + k] = 0; sum += WE.arr[i * 4 + k]; }
      if (sum <= 0) continue;
      for (let k = 0; k < 4; k++) { WE.arr[i * 4 + k] /= sum; if (WE.arr[i * 4 + k] === 0) JO.arr[i * 4 + k] = 0; }
      moved++;
    }
  }
  if (moved && write) { c.dirty.add(WE.buffer); c.dirty.add(JO.buffer); J.asset.extras = { ...(J.asset.extras || {}), handThigh: 'fix-hand-thigh.mjs (Nov 2026): hand/thigh blended vertices given to the nearer limb' }; }
  return moved;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const args = process.argv.slice(2), CHECK = args.includes('--check'), ids = args.filter(a => !a.startsWith('--'));
  let bad = 0;
  for (const id of ids.length ? ids : CROWD) { const c = loadCitizen(id), n = untangle(c, !CHECK);
    if (CHECK) { if (n) bad++; console.log(id.padEnd(17), n ? n + ' arm/leg blended vertices left' : 'ok'); continue; }
    if (n) { save(c, [...c.dirty]); console.log(id, n, 'vertices untangled'); } else console.log(id, 'clean'); }
  if (CHECK && bad) process.exit(1);
}

// Blackbeard's sip at the Ember Bar (Nov 29, 2026). The old sip bent the right arm by fixed angles with the mug glued
// to the hand bone along the fingers, so the mug pointed down at rest, swung up past the face tipped AWAY from him,
// and (with the seat sway and head look) its body went through the beard and mouth. This module keeps the mesh, rig
// and clips untouched and fixes the prop and the pose:
//   * the mug stays parented to the hand (position), but its world orientation is set every frame: upright while he
//     holds it, tipping its top toward his lips as he drinks (TIP rad at the top of the sip);
//   * the sip pose is solved once per rig (a small search over upper-arm raise/adduction and elbow bend) so the rim's
//     near edge lands on the lips point, which is read from the skinned face mesh in head-bone space;
//   * a per-frame guard slides the mug out along his facing until no part of it is behind the lips plane, so sway,
//     head turns and the ?gait=classic path can never put it through his mouth.
// Pure three.js (no DOM); tested with the real GLB in ember-bar-sip.test.mjs.
export const MUG = { r: .06, h: .14 };
export const TIP = 1.05;   // rad: how far the mug's top tips toward the lips at the top of a sip
export const LIP_GAP = .006;  // m: the rim's near edge rests this far in front of the lips

// The lips point in head-bone local space, read from the skinned face: the nose tip is the most forward vertex on the
// face's centre line 3.5-12 cm below the head bone (which sits at eye level, under the hat brim); the mouth is 6 cm under it, as far forward as
// the moustache/lips in that band. Falls back to a typical offset.
export function lipsLocal(THREE, skinned, head, fwd, side) {
  const v = new THREE.Vector3(), hp = head.getWorldPosition(new THREE.Vector3()), pos = skinned.geometry.attributes.position, pts = [];
  for (let i = 0; i < pos.count; i++) {
    skinned.getVertexPosition(i, v); v.applyMatrix4(skinned.matrixWorld); const d = v.clone().sub(hp);
    if (d.y < -.25 || d.y > .02 || Math.abs(d.dot(side)) > .045) continue; pts.push([d.y, d.dot(fwd), Math.abs(d.dot(side))]);
  }
  let nose = null; for (const p of pts) if (p[0] > -.12 && p[0] < -.035 && p[2] < .025 && (!nose || p[1] > nose[1])) nose = p;
  if (!nose) return new THREE.Vector3(0, -.12, .1);
  // scanned faces are sparse at the mouth (dark gap under the moustache): take the moustache/lip front in a +-4.5 cm
  // band 4-8.5 cm under the nose tip, on the centre line at 6 cm under the nose
  let front = -1e9; for (const p of pts) if (p[0] < nose[0] - .04 && p[0] > nose[0] - .085) front = Math.max(front, p[1]);
  if (front < -1e8) front = nose[1] - .03;
  return head.worldToLocal(hp.clone().addScaledVector(fwd, front).add(new THREE.Vector3(0, nose[0] - .06, 0)));
}
// Face/beard/moustache vertices around the mouth (head-bone space), skipping the arms: the guard keeps them out of
// the mug. `skip(i)` returns true for vertices to ignore (the arm and hand that hold the mug).
export function faceLocal(THREE, skinned, head, lipsL, skip = () => false, radius = .16) {
  const v = new THREE.Vector3(), L = head.localToWorld(lipsL.clone()), out = [], pos = skinned.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) { if (skip(i)) continue; skinned.getVertexPosition(i, v); v.applyMatrix4(skinned.matrixWorld); if (v.distanceTo(L) < radius) out.push(head.worldToLocal(v.clone())); }
  return out;
}
export function armSkip(skinned, bones) {
  const idx = new Set(bones.map(b => skinned.skeleton.bones.indexOf(b)).filter(i => i >= 0)), si = skinned.geometry.attributes.skinIndex.array, sw = skinned.geometry.attributes.skinWeight.array;
  return i => { let w = 0; for (let c = 0; c < 4; c++) if (idx.has(si[i * 4 + c])) w += sw[i * 4 + c]; return w > .2; };
}
// Orient the mug (a child of the hand) in world space: upright, then tipped toward the face by `a` about his side axis.
export function orientMug(THREE, mug, fwd, side, a) {
  const up = new THREE.Vector3(0, 1, 0), axis = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, -Math.sin(a)).normalize();
  const want = new THREE.Quaternion().setFromUnitVectors(up, axis);
  const pq = mug.parent.getWorldQuaternion(new THREE.Quaternion());
  mug.quaternion.copy(pq.invert().multiply(want));
  mug.updateMatrixWorld(true);
  return axis;
}

// Points on the mug (world) used for the lips guard: the rim ring and the body at mid height.
function mugPoints(THREE, mug, out = []) {
  out.length = 0;
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; for (const y of [MUG.h, MUG.h * .5, 0]) out.push(mug.localToWorld(new THREE.Vector3(Math.cos(a) * MUG.r, y, Math.sin(a) * MUG.r))); }
  return out;
}
// The rim's near edge: the rim point closest to the face (most negative along fwd).
export function rimEdge(THREE, mug, fwd) {
  let best = null, bf = 1e9;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, p = mug.localToWorld(new THREE.Vector3(Math.cos(a) * MUG.r, MUG.h, Math.sin(a) * MUG.r)), f = p.dot(fwd); if (f < bf) { bf = f; best = p; } }
  return best;
}

// Near the top of a sip (k > .6) slide the mug in the hand (at most 6 cm) so its rim's near edge meets the lips even
// when his seated sway or a head turn moved the face since the pose was solved. Then guardMug.
export function fitMug(THREE, mug, lips, fwd, k, face = null) {
  const w = Math.min(1, Math.max(0, (k - .6) / .4)), e = w * w * (3 - 2 * w);
  if (e > 0) {
    const d = lips.clone().addScaledVector(fwd, LIP_GAP).sub(rimEdge(THREE, mug, fwd)).multiplyScalar(e);
    if (d.length() > .06) d.setLength(.06);
    const wp = mug.getWorldPosition(new THREE.Vector3()).add(d); mug.position.copy(mug.parent.worldToLocal(wp)); mug.updateMatrixWorld(true);
  }
  return guardMug(THREE, mug, lips, fwd, face);
}
// Slide the mug out along fwd (in the hand's space) until every mug point is at least LIP_GAP in front of the lips
// plane (only within 12 cm of the lips sideways/vertically: further away there is no face to hit). Returns the push (m).
export function guardMug(THREE, mug, lips, fwd, face = null) {
  const pts = mugPoints(THREE, mug); let need = 0;
  for (const p of pts) { const d = p.clone().sub(lips); const along = d.dot(fwd), across = d.clone().addScaledVector(fwd, -along).length(); if (across < .12) need = Math.max(need, LIP_GAP - along); }
  const slide = d => { const wp = mug.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, d); mug.position.copy(mug.parent.worldToLocal(wp)); mug.updateMatrixWorld(true); };
  if (need > 0) slide(need);
  if (face && face.length) {   // world face points (moustache tips, beard): none may sit inside the mug (2 mm margin; the rim itself may rest on the lips)
    const inv = new THREE.Matrix4(), l = new THREE.Vector3();
    for (let it = 0; it < 20; it++) {
      inv.copy(mug.matrixWorld).invert(); let hit = false;
      for (const f of face) { l.copy(f).applyMatrix4(inv); if (l.y > -.003 && l.y < MUG.h - .004 && Math.hypot(l.x, l.z) < MUG.r + .002) { hit = true; break; } }
      if (!hit) break; slide(.004); need += .004;
    }
  }
  return need;
}

// Solve the top-of-sip arm pose once: apply(pose) must reset the rig to the seated base pose, apply the three angles
// with the caller's bend(), orient the mug for k = 1 and update matrices. Returns { ux, uz, fx, err }.
// Pass `start` (e.g. BLACKBEARD_SIP) to skip the coarse grid and only refine: ~100 evaluations instead of ~2,000, so the
// game never hitches when he first picks up the mug (the full search runs in the test and must land on the same pose).
export const BLACKBEARD_SIP = { ux: -.84, uz: .84, fx: -1.69 };
export function solveSip(THREE, { apply, mug, head, lips, fwd, start = null }) {
  const target = () => head.localToWorld(lips.clone()).addScaledVector(fwd, LIP_GAP);
  let n = 0; const cost = s => { n++; apply(s); return rimEdge(THREE, mug, fwd).distanceTo(target()); };
  let best = start ? { ...start } : { ux: -1.0, uz: 0, fx: -1.5 }, bc = cost(best);
  if (!start) for (let ux = -2.2; ux <= .01; ux += .2) for (let uz = -1.2; uz <= 1.21; uz += .2) for (let fx = -2.4; fx <= .01; fx += .2) { const c = cost({ ux, uz, fx }); if (c < bc) { bc = c; best = { ux, uz, fx }; } }
  for (let step = start ? .04 : .1; step > .004; step *= .5) {   // refine
    let moved = true;
    while (moved) { moved = false; for (const k of ['ux', 'uz', 'fx']) for (const d of [-step, step]) { const s = { ...best, [k]: best[k] + d }, c = cost(s); if (c < bc - 1e-5) { bc = c; best = s; moved = true; } } }
  }
  return { ...best, err: bc, evals: n };
}

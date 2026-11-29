#!/usr/bin/env node
// City citizens: put the knee and ankle pivots of a leg scanned mid-stride back on its real joints. SKIN FIX.
//
//   node scripts/city-citizens/fix-leg-joints.mjs [--check] [model-id ...]
//
// Why (Nov 29, 2026, Derrik: "legs walking in weird movements"): build_citizen.py places every knee at the
// mesh slice 27-30 % of the height and every ankle at 4.5-7 % (the centroid of that slice). That is right for a
// leg standing upright, but several scans stand mid-stride, and on a leg that slants forward or back the slice at a
// fixed height lies further down the limb: the knee pivot sat 2-4 cm and the ankle 4-9 cm too far down the leg
// (exec-navy's back leg: thigh 38.0 cm + shin 46.6 cm against 34.7 + 41.4 on the upright leg). A leg longer than
// its twin can never straighten when both feet share the ground, so the walk kept that knee bent 30-50 deg in
// every frame (the "limp"), and the shin bent at a point inside the boot.
// Fix: on such a leg, move the knee up along the thigh and the ankle up along the shin until each segment is as
// long as the rig's upright template (hip-knee and knee-ankle height difference, the same for both legs), then
// re-split that leg's skin weights between thigh/shin/foot around the new pivots (a smooth blend across the joint
// plane). Only that leg's own chain weights move: every other bone's share of every vertex is unchanged, and
// positions/normals/UVs/indices/textures are untouched. Idle's translation keys for the moved joints follow the
// new rest offsets (Idle keeps the scan's stance; its rotations are unchanged). Inverse binds are recomputed for the
// moved joints only. Idempotent: a leg already within 1 cm of the template is left alone.
import { CROWD, THREE, loadCitizen, restWorld, posOf, save, shoePoints, fitShoe } from './citizen-gltf.mjs';
const { Vector3, Matrix4 } = THREE;
const args = process.argv.slice(2), CHECK = args.includes('--check'), ids = args.filter(a => !a.startsWith('--'));
const TOL = .02;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function legReport(c) {
  const W = restWorld(c), P = n => posOf(W[c.node(n)]), out = {}, T = c.json.asset.extras?.legTemplate;
  for (const s of 'LR') { const h = P('thigh.' + s), k = P('shin.' + s), a = P('foot.' + s);
    out[s] = { thigh: h.distanceTo(k), shin: k.distanceTo(a), thighRef: T ? T.thigh : h.y - k.y, shinRef: T ? T.shin : k.y - a.y }; }
  return out;
}

// unit vector down the shin from mesh slices (vertices mostly weighted to this shin), or null
function shinAxis(c, s, knee, ank) {
  const J = c.json, prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const js = J.skins[0].joints.indexOf(c.node('shin.' + s)), cen = [];
  for (const f of [.25, .65]) { const y = knee.y + (ank.y - knee.y) * f; let n = 0; const m = new Vector3();
    for (let i = 0; i < P.count; i++) { if (Math.abs(P.arr[i * 3 + 1] - y) > .012) continue; let w = 0; for (let k = 0; k < 4; k++) if (JO.arr[i * 4 + k] === js) w += WE.arr[i * 4 + k]; if (w > .6) { m.x += P.arr[i * 3]; m.y += P.arr[i * 3 + 1]; m.z += P.arr[i * 3 + 2]; n++; } }
    if (n < 12) return null; cen.push(m.multiplyScalar(1 / n)); }
  return cen[1].sub(cen[0]).normalize();
}

export function fixLegs(c) {
  const J = c.json, W = restWorld(c), skin = J.skins[0], joints = skin.joints;
  const H = Math.max(...c.view(J.meshes[0].primitives[0].attributes.POSITION).arr.filter((_, i) => i % 3 === 1));
  const ibm = c.view(skin.inverseBindMatrices), changed = [];
  const moves = {};
  // Reference leg = the shorter chain (the upright leg of a mid-stride scan; the template is right for it).
  const P0 = (n, s) => posOf(W[c.node(n + '.' + s)]), chain = s => P0('thigh', s).distanceTo(P0('shin', s)) + P0('shin', s).distanceTo(P0('foot', s));
  const ref = chain('L') <= chain('R') ? 'L' : 'R', s = ref === 'L' ? 'R' : 'L', T = J.asset.extras?.legTemplate;
  const L1 = T ? T.thigh : P0('thigh', ref).distanceTo(P0('shin', ref)), L2 = T ? T.shin : P0('shin', ref).distanceTo(P0('foot', ref));
  moves._t = { ref, thigh: L1, shin: L2 };
  if (!T && chain(s) - chain(ref) > TOL) {
    const iH = c.node('hips'), iT = c.node('thigh.' + s), iS = c.node('shin.' + s), iF = c.node('foot.' + s);
    const hip = P0('thigh', s), knee = P0('shin', s), ank = P0('foot', s);
    // the ankle: fit the reference shoe (mirrored) onto this one; keep the old pivot if the fit is poor
    const fit = fitShoe(shoePoints(c, ref, .14), P0('foot', ref), shoePoints(c, s, .14));
    const na = fit.err < .02 && Math.abs(fit.yaw) < 25 ? fit.ank : ank.clone();
    // the hip pivot: the slanted leg's hip sits lower in the scan (pelvis dropped on the back-leg side) but the
    // template put both hips at one height, which is what made this leg too long. Slide it down the hip->ankle line
    // until the leg reaches with the knee bent as much as the scan's (so the scan's pose is kept).
    const flex = knee.clone().sub(hip).angleTo(ank.clone().sub(knee)), dReach = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(flex));
    const v = hip.clone().sub(na), nh = v.length() > dReach ? na.clone().add(v.clone().setLength(dReach)) : hip.clone();
    const dir = na.clone().sub(nh), d = dir.length(); dir.normalize();
    const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    const bend = knee.clone().sub(nh); bend.sub(dir.clone().multiplyScalar(bend.dot(dir))); if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1);
    const nk = nh.clone().add(dir.clone().multiplyScalar(along)).add(bend.normalize().multiplyScalar(h));
    moves[s] = { iH, iT, iS, iF, hip: nh, hip0: hip, knee, ank, nk, na };
    changed.push(`${s} (ref ${ref}): hip ${(nh.distanceTo(hip) * 100).toFixed(1)} cm, knee ${(nk.distanceTo(knee) * 100).toFixed(1)} cm, ankle ${(na.distanceTo(ank) * 100).toFixed(1)} cm (shoe fit ${(fit.err * 1000).toFixed(0)} mm, ${fit.err < .02 && Math.abs(fit.yaw) < 25 ? 'used' : 'not used'})`);
  }
  const tmpl = moves._t; delete moves._t; if (J.asset.extras?.legTemplate) return changed;
  if (!Object.keys(moves).length) return changed;
  // 1) node translations + inverse binds (rotations unchanged, so only the moved joints' positions change)
  for (const s in moves) { const m = moves[s];
    const tW = W[m.iT].clone().setPosition(m.hip), sW = W[m.iS].clone().setPosition(m.nk), fW = W[m.iF].clone().setPosition(m.na);
    J.nodes[m.iT].translation = new Vector3().copy(m.hip).applyMatrix4(W[m.iH].clone().invert()).toArray();
    J.nodes[m.iS].translation = new Vector3().copy(m.nk).applyMatrix4(tW.clone().invert()).toArray();
    J.nodes[m.iF].translation = new Vector3().copy(m.na).applyMatrix4(sW.clone().invert()).toArray();
    for (const [node, w] of [[m.iT, tW], [m.iS, sW], [m.iF, fW]]) { const k = joints.indexOf(node); w.clone().invert().toArray(ibm.arr, k * 16); }
    // Idle translation keys of the moved joints = their new rest offsets
    for (const a of J.animations) for (const ch of a.channels) if (ch.target.path === 'translation' && (ch.target.node === m.iT || ch.target.node === m.iS || ch.target.node === m.iF)) {
      const v = c.view(a.samplers[ch.sampler].output), t = J.nodes[ch.target.node].translation;
      for (let i = 0; i < v.count; i++) v.arr.set(t, i * 3); c.dirty.add(v.buffer); }
  }
  // 2) re-split each moved leg's chain weight between thigh / shin / foot around the new pivots
  const prim = J.meshes[0].primitives[0], P = c.view(prim.attributes.POSITION), JO = c.view(prim.attributes.JOINTS_0), WE = c.view(prim.attributes.WEIGHTS_0);
  const bK = .045 * H / 1.8, bA = .03 * H / 1.8; let touched = 0;
  for (const s in moves) { const m = moves[s];
    const jt = joints.indexOf(m.iT), js = joints.indexOf(m.iS), jf = joints.indexOf(m.iF);
    const dT = m.nk.clone().sub(m.hip).normalize(), dS = m.na.clone().sub(m.nk).normalize();
    const nK = dT.clone().add(dS).normalize(), nA = dS;
    const p = new Vector3();
    for (let i = 0; i < P.count; i++) {
      const map = new Map(); for (let k = 0; k < 4; k++) { const w = WE.arr[i * 4 + k]; if (w > 0) map.set(JO.arr[i * 4 + k], (map.get(JO.arr[i * 4 + k]) || 0) + w); }
      const C = (map.get(jt) || 0) + (map.get(js) || 0) + (map.get(jf) || 0); if (C <= 0) continue;
      p.fromArray(P.arr, i * 3);
      // the old split only matters below the hip region: never move a vertex that had no shin/foot weight and sits
      // well above the knee blend (thigh/buttock/hem blends with the hips stay exactly as they were)
      const tK = p.clone().sub(m.nk).dot(nK), tA = p.clone().sub(m.na).dot(nA);
      if (!(map.get(js) || map.get(jf)) && tK < -bK * 1.5) continue;
      const kMoved = m.nk.distanceTo(m.knee) > 1e-4, aMoved = m.na.distanceTo(m.ank) > 1e-4, low = (map.get(js) || 0) + (map.get(jf) || 0);
      // re-split only around a pivot that moved; elsewhere keep the scan's own blend
      const sK = kMoved ? smooth(-bK, bK, tK) : low / C;
      const sA = aMoved || low <= 0 ? smooth(-bA, bA, tA) : (map.get(jf) || 0) / low;
      map.set(jt, C * (1 - sK)); map.set(js, C * sK * (1 - sA)); map.set(jf, C * sK * sA);
      const e = [...map].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = e.reduce((x, [, w]) => x + w, 0);
      for (let k = 0; k < 4; k++) { JO.arr[i * 4 + k] = e[k] ? e[k][0] : 0; WE.arr[i * 4 + k] = e[k] ? e[k][1] / sum : 0; }
      touched++;
    }
  }
  c.dirty.add(JO.buffer); c.dirty.add(WE.buffer); c.dirty.add(ibm.buffer);
  J.asset.extras = { ...(J.asset.extras || {}), legTemplate: tmpl, legJoints: 'fix-leg-joints.mjs (Nov 2026): knee/ankle pivots on slanted scanned legs moved to the template lengths' };
  changed.push(`${touched} vertices re-split`);
  return changed;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  let bad = 0;
  for (const id of ids.length ? ids : CROWD) {
    const c = loadCitizen(id), r = legReport(c);
    const off = [Math.abs(r.L.thigh + r.L.shin - r.R.thigh - r.R.shin)];
    if (CHECK) { const worst = Math.max(...off); if (worst > TOL + .001) bad++; console.log(id.padEnd(17), Object.entries(r).map(([s, x]) => `${s} ${(x.thigh * 100).toFixed(1)}+${(x.shin * 100).toFixed(1)} (template ${(x.thighRef * 100).toFixed(1)}+${(x.shinRef * 100).toFixed(1)})`).join('  '), worst > TOL + .001 ? 'NEEDS FIX' : 'ok'); continue; }
    const ch = fixLegs(c); if (ch.length) { save(c, [...c.dirty]); console.log(id, ch.join('; ')); } else console.log(id, 'already fine');
  }
  if (CHECK && bad) { console.log(bad, 'model(s) with a leg longer than the template'); process.exit(1); }
}

// Battlefront assaults, the art (Dec 31, 2026): all procedural geometry (nothing third-party to license), built once at load
// and warmed by the page's compileAsync (no programs link mid-battle, no lights added):
//   bf_static   objective structures (AA guns, shield generator, power conduits, reactor) + on the invasion map the whole
//               flagship interior (deck plates, hull walls, bulkheads, ceiling + ribs, shuttles, crates, pipes, consoles)
//               merged into ONE vertex-coloured MeshStandardMaterial mesh (flat shading, lit by the page's sun + hemisphere)
//   bf_glow     light strips, screens, ceiling lamps, pit glow (MeshBasic vertex colours, 1 draw)
//   bf_cores    one instance per destroy objective: the glowing core that pulses while it is the target, blinks when hit
//               and goes out when destroyed (InstancedMesh, 1 draw)
//   bf_beam / bf_warn   orbital strike beam + the warning ring where it will land (InstancedMesh, count 0 until used)
//   bf_field    the hangar's atmosphere force field (invasion only; additive, 1 draw)
// The collision is the layout's (battlefront-maps.mjs rocks); every wall drawn here is drawn from the wall that collides.
import * as THREE from 'three';

const UG = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 12, 1), cyl6: new THREE.CylinderGeometry(1, 1, 1, 6, 1), cone: new THREE.ConeGeometry(1, 1, 10, 1), sph: new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2) };
for (const g of Object.values(UG)) { g.deleteAttribute('uv'); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); }
const PAL = { hull: 0x5c6470, hullD: 0x3a4048, deck: 0x4a5058, deck2: 0x42474e, seam: 0x24282d, trim: 0x8a9098, crate: 0x6a5a3e, crateB: 0x3e4a52, hazard: 0xd8a024, dark: 0x1a1d22, metal: 0x70767e, rust: 0x6e4a32, concrete: 0x8c8780, olive: 0x4e5640 };

function batch() {
  const pos = [], nrm = [], clr = [], idx = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sv = new THREE.Vector3(), N3 = new THREE.Matrix3(), col = new THREE.Color();
  function add(g, m, hex, shade = 1) {
    const p = g.attributes.position, n = g.attributes.normal, base = pos.length / 3; col.setHex(hex).multiplyScalar(shade); N3.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(V.x, V.y, V.z); V.fromBufferAttribute(n, i).applyMatrix3(N3).normalize(); nrm.push(V.x, V.y, V.z); clr.push(col.r, col.g, col.b); }
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(base + ix[i]);
  }
  const put = (g, x, y, z, yaw, sx, sy, sz, hex, shade = 1, pitch = 0, roll = 0) => { E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); M.compose(V.set(x, y, z), Q, Sv.set(sx, sy, sz)); add(g, M, hex, shade); };
  function mesh(mat, name) {
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; return m;
  }
  return { put, mesh, verts: () => pos.length / 3 };
}
const hashf = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function buildFrontArt(S, map, gy, opts = {}) {
  const bf = map.bf, inv = bf.kind === 'invasion', A = batch(), G = batch();
  const shade = i => .86 + hashf(i) * .22;
  // ---- objective structures (static part; the core is the instanced glow)
  const targets = bf.stages.flatMap((s, si) => s.objs.filter(o => o.kind === 'destroy').map(o => ({ ...o, stage: si })));
  for (const t of targets) {
    const y = gy(t.x, t.z);
    if (t.look === 'aa') {   // twin-barrel AA gun on a turntable
      A.put(UG.cyl, t.x, y + .5, t.z, 0, t.r, 1, t.r, PAL.concrete, .9);
      A.put(UG.box, t.x, y + 1.7, t.z, .4, 2.6, 1.4, 2.2, PAL.olive, 1);
      for (const k of [-.5, .5]) A.put(UG.cyl, t.x + Math.cos(.4) * k, y + 3.1, t.z - Math.sin(.4) * k, .4, .16, 4.2, .16, PAL.dark, 1, -.75, 0);
      A.put(UG.box, t.x - 1.2, y + 2.2, t.z + .6, .4, .8, .8, 1.2, PAL.metal, .8);
    } else if (t.look === 'gen') {   // shield generator: plinth, drum, dome, emitter mast + ring
      A.put(UG.cyl, t.x, y + .6, t.z, 0, t.r + 1.6, 1.2, t.r + 1.6, PAL.concrete, .85);
      A.put(UG.cyl, t.x, y + 3.2, t.z, 0, t.r, 4.4, t.r, PAL.metal, 1);
      A.put(UG.sph, t.x, y + 5.4, t.z, 0, t.r, t.r * .8, t.r, PAL.metal, .9);
      A.put(UG.cyl6, t.x, y + 9.5, t.z, 0, .35, 6, .35, PAL.dark, 1);
      A.put(UG.cyl, t.x, y + 12.2, t.z, 0, 2.2, .25, 2.2, PAL.trim, 1);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; A.put(UG.box, t.x + Math.cos(a) * (t.r + .9), y + 2.2, t.z + Math.sin(a) * (t.r + .9), -a, .6, 3.4, 1.2, PAL.hullD, 1); }
    } else if (t.look === 'conduit') {   // power conduit: a caged column with coolant rings
      A.put(UG.cyl, t.x, y + .3, t.z, 0, t.r + .8, .6, t.r + .8, PAL.hullD, 1);
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .4; A.put(UG.box, t.x + Math.cos(a) * (t.r + .2), y + t.h / 2, t.z + Math.sin(a) * (t.r + .2), -a, .25, t.h, .25, PAL.metal, 1); }
      for (const h of [1.6, 3.6, 5.6]) A.put(UG.cyl, t.x, y + h, t.z, 0, t.r + .35, .22, t.r + .35, PAL.trim, 1);
      A.put(UG.cyl, t.x, y + t.h + .2, t.z, 0, t.r + .6, .4, t.r + .6, PAL.hullD, 1);
    } else if (t.look === 'reactor') {   // reactor: stepped pedestal, containment rings, top cap
      A.put(UG.cyl, t.x, y + .4, t.z, 0, t.r + 3, .8, t.r + 3, PAL.hullD, 1);
      A.put(UG.cyl, t.x, y + 1.1, t.z, 0, t.r + 1.2, .6, t.r + 1.2, PAL.metal, 1);
      for (const h of [2.4, 4.6, 6.8]) A.put(UG.cyl, t.x, y + h, t.z, 0, t.r + .5, .35, t.r + .5, PAL.trim, 1);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; A.put(UG.box, t.x + Math.cos(a) * (t.r + .4), y + 4.4, t.z + Math.sin(a) * (t.r + .4), -a, .45, 6.6, .45, PAL.metal, .9); }
      A.put(UG.cyl, t.x, y + t.h + .6, t.z, 0, t.r + .8, .8, t.r + .8, PAL.hullD, 1);
      A.put(UG.cyl, t.x, y + 13, t.z, 0, 1.2, 8, 1.2, PAL.dark, 1);   // feed column to the ceiling
    }
  }
  // ---- invasion: the flagship interior
  let field = null;
  if (inv) {
    const B = bf.bounds, H = bf.height;
    // deck plates (4 m), alternating tones with dark seams; hazard stripes at the hangar's rear bulkhead doors
    let n = 0;
    for (let x = B.x0; x < B.x1; x += 5) for (let z = B.z0; z < B.z1; z += 6) { n++; A.put(UG.box, x + 2.5, -.06, z + 3, 0, 4.9, .12, 5.9, (Math.round(x / 5) + Math.round(z / 6)) % 2 ? PAL.deck : PAL.deck2, .94 + hashf(n) * .1); }
    A.put(UG.box, (B.x0 + B.x1) / 2, -.14, (B.z0 + B.z1) / 2, 0, B.x1 - B.x0, .1, B.z1 - B.z0, PAL.seam, 1);
    // walls: 3 m panels, base band, top trim; glow strip both faces at 2.4 m
    let wi = 0;
    for (const w of bf.walls) {
      const L = Math.hypot(w.x2 - w.x, w.z2 - w.z), yaw = -Math.atan2(w.z2 - w.z, w.x2 - w.x), np = Math.max(1, Math.round(L / 3)), px = -(w.z2 - w.z) / (L || 1), pz = (w.x2 - w.x) / (L || 1);
      for (let i = 0; i < np; i++) { const t = (i + .5) / np, x = w.x + (w.x2 - w.x) * t, z = w.z + (w.z2 - w.z) * t, s = shade(wi++ * 7 + i);
        A.put(UG.box, x, w.h / 2, z, yaw, L / np - .06, w.h, .9, PAL.hull, s);
        A.put(UG.box, x, .45, z, yaw, L / np, .9, 1.02, PAL.hullD, 1);
        A.put(UG.box, x, w.h - .35, z, yaw, L / np, .4, 1.04, PAL.trim, .8);
        for (const k of [-.53, .53]) G.put(UG.box, x + px * k, 2.4, z + pz * k, yaw, L / np * .8, .08, .02, i % 4 === 0 ? 0xff9a3a : 0x6ad8ff, 1); }
    }
    // ceiling (corridors onward; the hangar is open to space) + ribs + lamps
    const zc = bf.ceilingFrom;
    A.put(UG.box, 0, H + .25, (B.z0 + zc) / 2, 0, B.x1 - B.x0 + 1, .5, zc - B.z0, PAL.hullD, .7);
    for (let z = B.z0 + 4; z < zc; z += 8) { A.put(UG.box, 0, H - .25, z, 0, B.x1 - B.x0, .5, .6, PAL.metal, .8); for (let x = B.x0 + 8; x < B.x1; x += 14) G.put(UG.box, x, H - .52, z + 2, 0, 2.4, .04, .5, 0xdfe8ff, 1); }
    // hangar: ribs arching over the open deck (no roof), side gantries
    for (let z = 96; z < B.z1; z += 12) for (const s of [-1, 1]) { A.put(UG.box, s * (B.x1 - 1), H + 4, z, 0, 2, H * 2, 1.2, PAL.hull, .8); A.put(UG.box, s * (B.x1 - 6), H * 2 - .5, z, 0, 10, 1, 1.2, PAL.hullD, .9); }
    A.put(UG.box, 0, H * 2, 160, 0, B.x1 - B.x0, 1.4, 2, PAL.hullD, .9);
    let pi = 0;
    for (const p of bf.props) {
      const s = shade(pi++ * 13);
      if (p.k === 'crate') for (let i = 0; i < p.n; i++) { const k = p.s * (.9 - i * .1); A.put(UG.box, p.x + (i % 2) * .3, k / 2 + i * p.s * .9, p.z - (i % 2) * .2, i * .4, k * 1.6, k, k, i % 2 ? PAL.crateB : PAL.crate, s); }
      else if (p.k === 'shuttle') { const yaw = p.a || 0;
        A.put(UG.box, p.x, 2.2, p.z, yaw, 4.2, 2.6, 11, PAL.trim, s); A.put(UG.cone, p.x - Math.sin(yaw) * 7, 2.2, p.z - Math.cos(yaw) * 7, yaw, 2.1, 3.2, 1.3, PAL.trim, .9, -Math.PI / 2, 0);
        for (const k of [-1, 1]) A.put(UG.box, p.x + Math.cos(yaw) * k * 4.6, 1.8, p.z - Math.sin(yaw) * k * 4.6, yaw, 5, .3, 4, PAL.hull, .9);
        for (const k of [-1, 1]) A.put(UG.box, p.x + Math.cos(yaw) * k * 1.6, .5, p.z - Math.sin(yaw) * k * 1.6, yaw, .3, 1, 6, PAL.dark, 1);
        G.put(UG.box, p.x - Math.sin(yaw) * 5.3, 3.1, p.z - Math.cos(yaw) * 5.3, yaw, 3, .5, .6, 0x7fd4ff, 1);
        for (const k of [-1, 1]) G.put(UG.box, p.x + Math.cos(yaw) * k * 1.2 + Math.sin(yaw) * 5.6, 2.2, p.z - Math.sin(yaw) * k * 1.2 + Math.cos(yaw) * 5.6, yaw, .9, .9, .1, 0xff8a3a, 1); }
      else if (p.k === 'tank') { A.put(UG.cyl, p.x, 2.4, p.z, 0, p.s, 4.8, p.s, PAL.metal, s); A.put(UG.cyl, p.x, 4.9, p.z, 0, p.s * .8, .3, p.s * .8, PAL.hazard, 1); }
      else if (p.k === 'booth') { A.put(UG.box, p.x, 1.6, p.z, 0, p.w, 3.2, p.d, PAL.hullD, s); G.put(UG.box, p.x, 2.2, p.z + p.d / 2 + .02, 0, p.w * .8, .9, .04, 0x7fd4ff, 1); }
      else if (p.k === 'barricade') { A.put(UG.box, p.x, .6, p.z, 0, p.w, 1.2, .9, PAL.hullD, s); for (let i = 0; i < 4; i++) A.put(UG.box, p.x - p.w / 2 + (i + .5) * p.w / 4, 1.05, p.z + .46, 0, p.w / 8, .22, .02, PAL.hazard, 1); }
      else if (p.k === 'pipe') A.put(UG.cyl, p.x, 5.6, p.z, 0, .32, p.L, .32, PAL.metal, .9, Math.PI / 2, 0);
      else if (p.k === 'pillar') { A.put(UG.cyl6, p.x, H / 2, p.z, 0, p.s, H, p.s, PAL.hull, s); if (p.glow) G.put(UG.cyl6, p.x, 3, p.z, 0, p.s + .05, .3, p.s + .05, 0x5affb8, 1); }
      else if (p.k === 'console') { A.put(UG.box, p.x, .6, p.z, -p.a, 2.2, 1.2, 1, PAL.hullD, s); G.put(UG.box, p.x + Math.sin(p.a) * .45, 1.22, p.z + Math.cos(p.a) * .45, -p.a, 1.8, .06, .5, 0x6ad8ff, 1); }
      else if (p.k === 'machine') { A.put(UG.box, p.x, 1.7, p.z, 0, p.w, 3.4, p.d, PAL.hullD, s); A.put(UG.box, p.x, 3.5, p.z, 0, p.w * .7, .4, p.d * .7, PAL.metal, 1); G.put(UG.box, p.x, 2.4, p.z + p.d / 2 + .02, 0, p.w * .6, .12, .04, 0xffb347, 1); }
      else if (p.k === 'ring') { for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; A.put(UG.box, p.x + Math.cos(a) * p.r, .25, p.z + Math.sin(a) * p.r, -a, 1, .5, p.r * .28, PAL.hazard, i % 2 ? 1 : .35); } G.put(UG.cyl, p.x, .05, p.z, 0, p.r - .6, .04, p.r - .6, 0x3a1408, 1); }
      else if (p.k === 'field') {   // the hangar mouth: an additive shimmer sheet the width of the deck
        const g = new THREE.PlaneGeometry(p.w, bf.height * 2); g.translate(0, bf.height, 0);
        field = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x3a8cff, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        field.position.set(p.x, 0, p.z); field.name = 'bf_field'; S.add(field);
      }
    }
  }
  const stat = A.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: inv ? .25 : .08, flatShading: true }), 'bf_static'); if (stat) S.add(stat);
  const glow = G.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 'bf_glow'); if (glow) S.add(glow);
  // ---- objective cores (instanced), strike beam + warning ring (instanced, count 0 until used; the page's warm-up links them)
  const cores = new THREE.InstancedMesh(UG.cyl, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), Math.max(1, targets.length));
  cores.name = 'bf_cores'; cores.count = targets.length; cores.frustumCulled = false; S.add(cores);
  const beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd48a, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 4);
  beam.name = 'bf_beam'; beam.count = 0; beam.frustumCulled = false; S.add(beam);
  const warn = new THREE.InstancedMesh(new THREE.RingGeometry(.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4a2a, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 4);
  warn.name = 'bf_warn'; warn.count = 0; warn.frustumCulled = false; S.add(warn);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
  const core = t => t.look === 'aa' ? { y: 2.6, r: .5, h: .5 } : t.look === 'gen' ? { y: 7.2, r: 1.1, h: 4 } : t.look === 'conduit' ? { y: t.h / 2, r: t.r * .7, h: t.h - .8 } : { y: t.h / 2 + .6, r: t.r * .7, h: t.h + .2 };
  function update(time, st) {
    const B = st?.bf; if (!B) return;
    targets.forEach((o, i) => {
      const t = B.targets.get(o.id), k = core(o), y = gy(o.x, o.z) + k.y, live = t && !t.dead, active = live && t.stage === B.stage, hit = active && st.t - t.dmgT < .25;
      const pulse = active ? .8 + .2 * Math.sin(time * 6 + i) : 1;
      Sc.set(live ? k.r * pulse : 0, live ? k.h : 0, live ? k.r * pulse : 0); M.compose(V.set(o.x, y, o.z), Q, Sc); cores.setMatrixAt(i, M);
      C.setHex(!live ? 0x000000 : hit ? 0xffffff : active ? (o.look === 'reactor' ? 0xff5a2a : o.look === 'aa' ? 0xff8a3a : 0x7ad8ff) : 0x2a3a4a).multiplyScalar(active && t.hp / t.max < .35 ? .6 + .4 * Math.sin(time * 18) : 1);
      cores.setColorAt(i, C);
    });
    cores.instanceMatrix.needsUpdate = true; if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    let nb = 0, nw = 0;
    for (const s of B.strikes) { if (nw >= 4) break; const left = Math.max(0, s.at - st.t), r = 9 * (1 + .15 * Math.sin(time * 14)); M.compose(V.set(s.x, gy(s.x, s.z) + .3, s.z), Q, Sc.set(r, 1, r)); warn.setMatrixAt(nw++, M); if (left < .6) { M.compose(V.set(s.x, 60, s.z), Q, Sc.set(.6 + (.6 - left) * 3, 120, .6 + (.6 - left) * 3)); beam.setMatrixAt(nb++, M); } }
    for (const f of B.fx) { if (f.k !== 'strike' || nb >= 4) continue; const age = st.t - f.t; if (age > .7) continue; const w = 2.4 * (1 - age / .7); M.compose(V.set(f.x, 60, f.z), Q, Sc.set(w, 120, w)); beam.setMatrixAt(nb++, M); }
    warn.count = nw; beam.count = nb; warn.instanceMatrix.needsUpdate = beam.instanceMatrix.needsUpdate = true;
    if (field) field.material.opacity = .12 + .05 * Math.sin(time * 2.3);
  }
  return { update, stats: () => ({ staticVerts: A.verts(), glowVerts: G.verts(), targets: targets.length, interior: inv, draws: (stat ? 1 : 0) + (glow ? 1 : 0) + 1 + (field ? 1 : 0) }) };
}

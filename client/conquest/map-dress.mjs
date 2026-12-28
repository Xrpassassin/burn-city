// Incursion map dressing, the art half (Dec 28, 2026): draws what incursion-maps.mjs laid out. All procedural geometry
// (no third-party models, so nothing to license), built once at load into three draws:
//  1. cq_dress_props: every prop (bunkers, comms tower, ruins, walls, sandbags, wire, tank traps, wrecks, dropship,
//     tents, crates, trees, boardwalks, catwalks, the cave roof, debris) merged into ONE indexed mesh, vertex-coloured,
//     MeshStandardMaterial flatShading (lit by the page's existing hemisphere + sun; no new lights).
//  2. cq_dress_decals: craters' scorch, trench floors, marsh water, wreck scorch: ground-draped, vertex alpha, no depth write.
//  3. cq_dress_smoke: battle smoke plumes on the horizon and rising from wrecks (+ dust on Dunes/Flats): instanced
//     camera-facing quads, one ShaderMaterial; colours/fog are uniforms (nothing per map baked into the shader text).
// The collision you hit is the layout's (map.rocks capsules/circles), and every wall/sandbag run is drawn from that same
// run, so what you see is what stops you. Kill switch: ?mapdress=0 (the page never calls this).
import * as THREE from 'three';

const PAL = {
  ridge: { bag: 0x8a7a5a, concrete: 0x8c8780, wall: 0x9a8b78, metal: 0x5a5a52, rust: 0x6e4a32, wood: 0x6a4e34, canvas: 0x5f6446, tree: 0x4a3f36, scorch: 0x1e1a16, earth: 0x3e3326, stone: 0x8d8170 },
  dunes: { bag: 0xb89a6a, concrete: 0xb0a38c, wall: 0xc2a77c, metal: 0x7a7468, rust: 0x8a5a36, wood: 0x7a5a3a, canvas: 0x9a8a62, tree: 0x5a4a3a, scorch: 0x2a2218, earth: 0x8a6e48, stone: 0xc8ae82 },
  marsh: { bag: 0x6e6a4e, concrete: 0x7a7c74, wall: 0x7e7466, metal: 0x4e5450, rust: 0x5e4630, wood: 0x4e3e2c, canvas: 0x4e5a3e, tree: 0x3a342c, scorch: 0x1a1a14, earth: 0x2e2c22, stone: 0x77746a, water: 0x263a36 },
  canyon: { bag: 0x9a7a56, concrete: 0x9a8e80, wall: 0xa47e5e, metal: 0x5e5850, rust: 0x7a4a2e, wood: 0x6e4e32, canvas: 0x6a6448, tree: 0x4e3e30, scorch: 0x241a14, earth: 0x5a3e2a, stone: 0x9a6a4a },
  crater: { bag: 0x7a7462, concrete: 0x86868a, wall: 0x8a8580, metal: 0x50545a, rust: 0x664a3a, wood: 0x5a4a3a, canvas: 0x585e4a, tree: 0x40403e, scorch: 0x18181a, earth: 0x3a3a3c, stone: 0x7a7a7e },
  flats: { bag: 0x8e7e5e, concrete: 0x8e8a82, wall: 0x9e8e78, metal: 0x585852, rust: 0x6a4a32, wood: 0x664a32, canvas: 0x5e6244, tree: 0x463c32, scorch: 0x1c1814, earth: 0x4a3e2c, stone: 0x8e826e },
};
// unit geometries (indexed); boxes are unit cubes centred on the origin
const U = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8, 1),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6, 1),
  taper: new THREE.CylinderGeometry(.55, 1, 1, 6, 1),
  prism: new THREE.CylinderGeometry(1, 1, 1, 3, 1),
  rock: new THREE.DodecahedronGeometry(1, 0),
  cone: new THREE.ConeGeometry(1, 1, 8, 1),
};
for (const g of Object.values(U)) { g.deleteAttribute('uv'); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); }

function hashf(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// the drawn terrain is a PlaneGeometry grid (size × size, segs × segs, rotated flat): between its vertices it is a chord of
// the analytic height field, so ground decals follow the mesh itself (else they sink under the chord inside craters)
export function gridSampler(gy, size, segs) {
  const step = size / segs, half = size / 2;
  return (x, z) => {
    const gx = Math.max(0, Math.min(segs - 1e-6, (x + half) / step)), gz = Math.max(0, Math.min(segs - 1e-6, (z + half) / step)), ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const X0 = ix * step - half, Z0 = iz * step - half, ha = gy(X0, Z0), hb = gy(X0, Z0 + step), hd = gy(X0 + step, Z0);
    if (fx + fz <= 1) return ha + (hd - ha) * fx + (hb - ha) * fz;
    const hc = gy(X0 + step, Z0 + step); return hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fz);
  };
}
export function buildMapDress(S, map, gy, opts = {}) {
  const D = map.dress; if (!D) return null;
  const my = opts.meshY || gy;   // ground as drawn (decals)
  const C = PAL[map.terrain] || PAL.flats, col = new THREE.Color(), pos = [], nrm = [], clr = [], idx = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sv = new THREE.Vector3(), N3 = new THREE.Matrix3(), UP = new THREE.Vector3(0, 1, 0);
  let seed = 1; const rnd = () => hashf(seed++);
  function add(g, m, hex, shade = 1) {
    const p = g.attributes.position, n = g.attributes.normal, base = pos.length / 3; col.setHex(hex).multiplyScalar(shade); N3.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(V.x, V.y, V.z); V.fromBufferAttribute(n, i).applyMatrix3(N3).normalize(); nrm.push(V.x, V.y, V.z); clr.push(col.r, col.g, col.b); }
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(base + ix[i]);
  }
  // a shape at (x, y, z) with yaw (three rotation.y), size (sx, sy, sz), extra pitch/roll
  const put = (g, x, y, z, yaw, sx, sy, sz, hex, shade = 1, pitch = 0, roll = 0) => { E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); M.compose(V.set(x, y, z), Q, Sv.set(sx, sy, sz)); add(g, M, hex, shade); };
  // a beam (box) from p0 to p1 with thickness t
  const beam = (x0, y0, z0, x1, y1, z1, t, hex, shade = 1) => { const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length(); if (L < 1e-3) return; Q.setFromUnitVectors(UP, d.divideScalar(L)); M.compose(V.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Q, Sv.set(t, L, t)); add(U.box, M, hex, shade); };
  const yawOf = a => -a;   // layout angle (x/z plane) → three rotation.y
  const loc = (p, lx, lz) => [p.x + Math.cos(p.a) * lx - Math.sin(p.a) * lz, p.z + Math.sin(p.a) * lx + Math.cos(p.a) * lz];
  const shade = () => .82 + rnd() * .3;
  // ---- per-kind art
  const wallRun = (x1, z1, x2, z2, h, hex, thick = .5) => {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / 1.15)), yaw = -Math.atan2(z2 - z1, x2 - x1);
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t, hh = Math.max(.6, h * (.62 + rnd() * .38) * (i === 0 || i === n - 1 ? .8 : 1)), y = gy(x, z), w = L / n + .02, sh = shade();
      if (hh > 2.6 && i % 3 === 1 && i < n - 1) {   // a blown-out window: sill + lintel, the gap between them
        put(U.box, x, y + .55 - .25, z, yaw, w, 1.1 + .5, thick, hex, sh); put(U.box, x, y + 2.1 + (hh - 2.1) / 2, z, yaw, w, hh - 2.1, thick, hex, sh * .95);
      } else put(U.box, x, y + hh / 2 - .25, z, yaw, w, hh + .5, thick, hex, sh);
      put(U.box, x, y + .22, z, yaw, w + .03, .45, thick + .08, hex, .62);                                   // grime / plinth band
      if (rnd() < .3) put(U.box, x, y + hh - .1, z, yaw + (rnd() - .5) * .3, w * .7, .22, thick + .1, hex, .7, (rnd() - .5) * .3, 0);   // broken course on top
      if (rnd() < .12) { const dx = Math.cos(-yaw), dz = Math.sin(-yaw); beam(x, y + hh - .3, z, x + dx * .3, y + hh + .9, z + dz * .3, .05, 0x3a2a22); }   // rebar
    }
    // rubble at the foot
    for (let i = 0; i < Math.ceil(L / 3); i++) { const t = rnd(), x = x1 + (x2 - x1) * t + (rnd() - .5) * 1.6, z = z1 + (z2 - z1) * t + (rnd() - .5) * 1.6; put(U.rock, x, gy(x, z) + .1, z, rnd() * 6, .25 + rnd() * .35, .2 + rnd() * .2, .25 + rnd() * .35, hex, .7 + rnd() * .2); }
  };
  const bagRun = (x1, z1, x2, z2, rows = 3) => {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / 1.15)), yaw = -Math.atan2(z2 - z1, x2 - x1);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const t = (i + .5 + (r % 2) * .5) / n; if (t > 1) continue; const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t; put(U.box, x, gy(x, z) + .17 + r * .3, z, yaw + (rnd() - .5) * .12, L / n * .98, .32, .62 - r * .06, C.bag, shade()); }
  };
  const wireRun = (x1, z1, x2, z2) => {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / 2.6)), px = -(z2 - z1) / L, pz = (x2 - x1) / L;
    let prev = null;
    for (let i = 0; i <= n; i++) { const t = i / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t, y = gy(x, z);
      beam(x - px * .35, y, z - pz * .35, x + px * .35, y + 1.05, z + pz * .35, .07, C.metal, .7); beam(x + px * .35, y, z + pz * .35, x - px * .35, y + 1.05, z - pz * .35, .07, C.metal, .7);
      if (prev) for (const [h0, h1] of [[.25, .85], [.85, .25], [.55, .55]]) beam(prev[0], prev[2] + h0, prev[1], x, y + h1, z, .035, 0x2a2826, 1);
      prev = [x, z, y]; }
  };
  const fenceRun = (x1, z1, x2, z2) => {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / 2.4)), yaw = -Math.atan2(z2 - z1, x2 - x1);
    for (let i = 0; i <= n; i++) { const t = i / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t, y = gy(x, z), lean = (rnd() - .5) * .25; put(U.box, x, y + .6, z, yaw, .12, 1.25, .12, C.wood, shade(), 0, lean);
      if (i < n && rnd() > .2) { const tx = (i + .5) / n, mx = x1 + (x2 - x1) * tx, mz = z1 + (z2 - z1) * tx; put(U.box, mx, gy(mx, mz) + .95, mz, yaw, L / n, .1, .05, C.wood, shade(), 0, (rnd() - .5) * .1); if (rnd() > .35) put(U.box, mx, gy(mx, mz) + .45, mz, yaw, L / n, .1, .05, C.wood, shade()); } }
  };
  const bunker = p => {
    const y = gy(p.x, p.z), yaw = yawOf(p.a), w = p.pill ? 6.4 : 7.6, d = p.pill ? 4.2 : 4.8;
    put(U.box, p.x, y + 1.0, p.z, yaw, w, 2.8, d, C.concrete, .95);
    put(U.box, p.x, y + 2.55, p.z, yaw, w + .7, .45, d + .7, C.concrete, .82);
    const [sx, sz] = loc(p, 0, -d / 2 - .02); put(U.box, sx, y + 1.65, sz, yaw, w * .7, .32, .12, 0x141210, 1);   // firing slit
    const [bx, bz] = loc(p, 0, d / 2 + .1); put(U.box, bx, y + .9, bz, yaw, 1.3, 1.9, .2, 0x1a1714, 1);   // rear door
    for (let i = -2; i <= 2; i++) { const [qx, qz] = loc(p, i * 1.5, -d / 2 - 1.1); put(U.box, qx, gy(qx, qz) + .3, qz, yaw + (rnd() - .5) * .2, 1.4, .55, .7, C.bag, shade()); }
    for (let i = 0; i < 3; i++) { const [cx, cz] = loc(p, (rnd() - .5) * w, (rnd() - .5) * d * .6); put(U.rock, cx, y + 2.85, cz, rnd() * 6, .35, .2, .35, C.concrete, .7); }   // chipped roof
    const [ax, az] = loc(p, w / 2 - .6, d / 2 - .6); beam(ax, y + 2.7, az, ax, y + 6.5, az, .06, C.metal);
  };
  const tower = p => {
    const y = gy(p.x, p.z), H = 21, b = 1.9, t = .55, yaw = yawOf(p.a);
    put(U.box, p.x, y + .1, p.z, yaw, 5, .5, 5, C.concrete, .9);
    const corner = (s, k, h) => loc(p, s * (b + (t - b) * h / H), k * (b + (t - b) * h / H));
    const sides = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [s, k] of sides) { const [x0, z0] = corner(s, k, 0), [x1, z1] = corner(s, k, H); beam(x0, y, z0, x1, y + H, z1, .2, C.metal); }
    for (let h = 3; h < H; h += 3.5) for (let i = 0; i < 4; i++) { const [s, k] = sides[i], [s2, k2] = sides[(i + 1) % 4], [x0, z0] = corner(s, k, h), [x1, z1] = corner(s2, k2, h), [x2, z2] = corner(s2, k2, h + 3.5); beam(x0, y + h, z0, x1, y + h, z1, .1, C.metal, .9); beam(x0, y + h, z0, x2, y + h + 3.5, z2, .07, C.metal, .8); }
    put(U.box, p.x, y + 14.2, p.z, yaw, 3.6, .22, 3.6, C.metal, .8);                                     // platform
    const [dx, dz] = loc(p, 1.2, 0); put(U.cyl, dx, y + 16, dz, yaw, 1.5, .25, 1.5, 0xd8d4cc, 1, 0, 1.1);  // dish
    beam(p.x, y + H, p.z, p.x, y + H + 4, p.z, .1, C.metal);                                              // antenna
    put(U.box, p.x, y + H + 4.1, p.z, 0, .35, .35, .35, 0xff3a22, 1.6);                                    // beacon
    const [ex, ez] = loc(p, -1, 1.4); put(U.box, ex, y + .9, ez, yaw, 1.8, 1.4, 1.2, C.metal, .7);      // generator
  };
  const mast = p => { const y = gy(p.x, p.z); beam(p.x, y, p.z, p.x, y + 15, p.z, .2, C.metal, .9); put(U.box, p.x, y + 15.1, p.z, 0, .3, .3, .3, 0xff3a22, 1.6);
    for (let i = 0; i < 3; i++) { const a = i * 2.09 + .3; beam(p.x, y + 11, p.z, p.x + Math.cos(a) * 5, gy(p.x + Math.cos(a) * 5, p.z + Math.sin(a) * 5), p.z + Math.sin(a) * 5, .03, 0x2a2826); }
    put(U.cyl, p.x + .5, y + 12.5, p.z, 0, .7, .14, .7, 0xd0ccc4, 1, 0, 1.2); };
  const tank = p => {
    const s = p.sink || 0, y = gy(p.x, p.z) - s, yaw = yawOf(p.a), pitch = s ? .12 : 0, roll = s ? -.08 : (rnd() - .5) * .08;
    put(U.box, p.x, y + 1.0, p.z, yaw, 6.2, 1.3, 3.0, C.rust, .9, roll, pitch);
    for (const k of [-1, 1]) { const [tx, tz] = loc(p, 0, k * 1.75); put(U.box, tx, y + .6, tz, yaw, 6.6, 1.2, .8, 0x2e2a26, 1, roll, pitch); }
    const ty = yaw + (rnd() - .5) * 1.4, [ux, uz] = loc(p, -.4, 0); put(U.box, ux, y + 2.05, uz, ty, 2.9, .95, 2.5, C.rust, .8, roll, pitch);
    put(U.cyl, ux + Math.cos(-ty) * 2.6, y + 2.0, uz + Math.sin(-ty) * 2.6, ty, .13, 3.4, .13, 0x2e2a26, 1, 0, Math.PI / 2 + .12);
    for (let i = 0; i < 3; i++) { const [cx, cz] = loc(p, (rnd() - .5) * 5, (rnd() - .5) * 2.4); put(U.box, cx, y + 1.67, cz, yaw, .9 + rnd(), .05, .9 + rnd(), C.scorch, 1, roll, pitch); }
  };
  const truck = p => {
    const s = p.sink || 0, y = gy(p.x, p.z) - s, yaw = yawOf(p.a), roll = s ? .15 : (rnd() - .5) * .12;
    const [cx, cz] = loc(p, 1.9, 0); put(U.box, cx, y + 1.3, cz, yaw, 1.9, 1.8, 2.2, C.canvas, .85, roll, 0);
    const [bx, bz] = loc(p, -.9, 0); put(U.box, bx, y + .95, bz, yaw, 3.8, .8, 2.3, C.rust, .8, roll, 0);
    if (rnd() > .4) put(U.prism, bx, y + 1.9, bz, yaw + Math.PI / 2, 1.1, 3.6, 1.1, C.canvas, .75, -Math.PI / 2, 0);
    for (const lx of [-2.2, -.6, 1.9]) for (const k of [-1, 1]) { const [wx, wz] = loc(p, lx, k * 1.1); put(U.cyl, wx, y + .45, wz, yaw, .48, .35, .48, 0x1e1c1a, 1, Math.PI / 2, 0); }
  };
  const dropship = p => {
    const s = p.sink || 0, y = gy(p.x, p.z) - s * 1.4, yaw = yawOf(p.a), roll = .22, hull = 0xb8b6ae;
    put(U.cyl, p.x, y + 2.6, p.z, yaw, 2.5, 12, 2.5, hull, .9, 0, Math.PI / 2 + .05);                          // fuselage (along local x)
    const [nx, nz] = loc(p, 7.6, 0); put(U.cone, nx, y + 2.4, nz, yaw, 2.5, 3.2, 2.5, hull, .8, 0, -Math.PI / 2 + .05);
    const [gx, gz] = loc(p, 7.9, 0); put(U.box, gx, y + 3.1, gz, yaw, 1.4, .8, 2.6, 0x1c2a34, 1);                  // cockpit glass
    const [tx, tz] = loc(p, -5.4, 0); put(U.box, tx, y + 5.6, tz, yaw, 3, 4.4, .4, hull, .8, 0, -.25);            // tail fin
    for (const k of [-1, 1]) { const [wx, wz] = loc(p, -1, k * 5.2); put(U.box, wx, y + 1.9 + k * .7, wz, yaw, 4.2, .35, 6.5, hull, .78, k * roll, 0);
      const [ex, ez] = loc(p, -6.4, k * 1.8); put(U.cyl, ex, y + 2.3, ez, yaw, .9, 2.2, .9, C.metal, .9, 0, Math.PI / 2); }
    for (let i = 0; i < 6; i++) { const [cx, cz] = loc(p, (rnd() - .5) * 11, (rnd() - .5) * 3); put(U.box, cx, y + 4.6 + rnd() * .2, cz, yaw, 1.2 + rnd() * 1.6, .12, 1 + rnd(), C.scorch, 1, 0, .1); }
    for (let i = 0; i < 8; i++) { const a = rnd() * 6.28, d = 7 + rnd() * 8, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; put(U.box, x, gy(x, z) + .15, z, rnd() * 6, .6 + rnd() * 1.4, .25, .4 + rnd(), hull, .6 + rnd() * .3, rnd() - .5, rnd() - .5); }
  };
  const columns = p => { const yaw = yawOf(p.a);
    for (const [x, z, h] of p.cols) { const y = gy(x, z) - (p.sink || 0); put(U.cyl, x, y + h / 2, z, yaw, .7, h, .7, C.stone, shade()); put(U.box, x, y + h + .15, z, yaw, 1.7, .3, 1.7, C.stone, .85); }
    for (let i = 1; i < p.cols.length; i += 2) { const [a, b] = [p.cols[i - 1], p.cols[i]], h = Math.min(a[2], b[2]); beam(a[0], gy(a[0], a[1]) - (p.sink || 0) + h + .5, a[1], b[0], gy(b[0], b[1]) - (p.sink || 0) + h + .5, b[1], .8, C.stone, .9); }
    for (let i = 0; i < 4; i++) { const [x, z] = loc(p, (rnd() - .5) * 10, (rnd() - .5) * 7); put(U.cyl, x, gy(x, z) + .2, z, rnd() * 6, .65, 1.2 + rnd(), .65, C.stone, .8, Math.PI / 2, 0); }
  };
  const tent = p => { const y = gy(p.x, p.z), yaw = yawOf(p.a); put(U.prism, p.x, y + .8, p.z, yaw, 1.6, 3.6, 1.6, C.canvas, shade(), -Math.PI / 2, 0); put(U.box, p.x, y + .02, p.z, yaw, 3.8, .05, 2.6, C.earth, .8); };
  const crates = p => { const y = gy(p.x, p.z); for (let i = 0; i < 4; i++) { const s = .7 + rnd() * .5, [x, z] = loc(p, (i % 2) * 1 - .5, ((i >> 1) % 2) * 1 - .5); put(U.box, x, y + s / 2 + (i === 3 ? .9 : 0), z, yawOf(p.a) + rnd() * .4, s, s, s, i === 2 ? 0x4e5a3a : C.wood, shade()); } };
  const traps = p => { const y = gy(p.x, p.z) + .55; for (const [pi, ro] of [[0, .785], [0, -.785], [1.571, .785]]) put(U.box, p.x, y, p.z, p.a, .16, 2.1, .16, C.rust, shade(), pi, ro); };
  const tree = p => { const y = gy(p.x, p.z), h = p.h || 6; put(U.taper, p.x, y + h / 2, p.z, 0, .3, h, .3, C.tree, shade(), (rnd() - .5) * .12, (rnd() - .5) * .12);
    for (let i = 0; i < 4; i++) { const a = rnd() * 6.28, hy = y + h * (.45 + rnd() * .45), L = 1.2 + rnd() * 2; beam(p.x, hy, p.z, p.x + Math.cos(a) * L, hy + L * .7, p.z + Math.sin(a) * L, .1, C.tree, .9); } };
  const watchtower = p => { const y = gy(p.x, p.z), yaw = yawOf(p.a);
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) { const [x, z] = loc(p, lx, lz), [tx, tz] = loc(p, lx * .8, lz * .8); beam(x, gy(x, z), z, tx, y + 6.6, tz, .22, C.wood); }
    put(U.box, p.x, y + 6.6, p.z, yaw, 3.6, .25, 3.6, C.wood, .9);
    for (const k of [0, 1, 2, 3]) { const [x, z] = loc(p, [0, 1.7, 0, -1.7][k], [-1.7, 0, 1.7, 0][k]); put(U.box, x, y + 7.2, z, yaw + (k % 2) * Math.PI / 2, 3.4, .9, .12, C.bag, .85); }
    put(U.box, p.x, y + 9.1, p.z, yaw, 4, .2, 4, C.canvas, .8, .05, 0);
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, 1.5]]) { const [x, z] = loc(p, lx * .8, lz * .8); beam(x, y + 6.6, z, x, y + 9, z, .12, C.wood); }
    for (let h = .8; h < 6.6; h += .6) { const [x, z] = loc(p, 0, 1.85); put(U.box, x, y + h, z, yaw, .7, .08, .08, C.wood); }
  };
  const ruin = (p, hex) => { const y = gy(p.x, p.z);
    put(U.box, p.x, y + .02, p.z, yawOf(p.a), p.w, .25, p.d, C.concrete, .7);   // floor slab
    for (const [x1, z1, x2, z2, h] of p.walls) wallRun(x1, z1, x2, z2, h, hex);
    for (let i = 0; i < 5; i++) { const [x, z] = loc(p, (rnd() - .5) * p.w * .7, (rnd() - .5) * p.d * .7); put(U.rock, x, gy(x, z) + .2, z, rnd() * 6, .5 + rnd() * .6, .35 + rnd() * .3, .5 + rnd() * .6, hex, .7); }
    if (rnd() > .3) { const [x0, z0] = loc(p, -p.w * .4, -p.d * .3), [x1, z1] = loc(p, p.w * .3, p.d * .35); beam(x0, y + .2, z0, x1, y + Math.min(3.5, p.walls[0]?.[4] || 3), z1, .25, C.wood, .8); }   // fallen roof beam
  };
  const debris = p => { for (let i = 0; i < p.n; i++) { const a = rnd() * 6.28, d = rnd() * 2.2 * p.s, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, k = rnd(), hex = k < .4 ? C.concrete : k < .7 ? C.rust : C.wood;
    if (k < .4) put(U.rock, x, gy(x, z) + .1 - (p.sink || 0) * .3, z, rnd() * 6, .3 + rnd() * .5 * p.s, .25 + rnd() * .3, .3 + rnd() * .5 * p.s, hex, .8); else put(U.box, x, gy(x, z) + .1, z, rnd() * 6, .2 + rnd() * 1.6 * p.s, .1 + rnd() * .2, .15 + rnd() * .4, hex, shade(), (rnd() - .5) * .4, (rnd() - .5) * .4); } };
  const flag = p => { const y = gy(p.x, p.z); beam(p.x, y, p.z, p.x, y + 7, p.z, .12, C.metal); put(U.box, p.x + 1.1, y + 6.3, p.z, 0, 2.1, 1.2, .05, p.side === 'A' ? 0x8a3a2a : 0x2a4a6a, 1); };
  const boardwalk = p => { const L = Math.hypot(p.x2 - p.x1, p.z2 - p.z1), n = Math.max(1, Math.round(L / .5)), yaw = -Math.atan2(p.z2 - p.z1, p.x2 - p.x1), px = -(p.z2 - p.z1) / L, pz = (p.x2 - p.x1) / L;
    for (let i = 0; i < n; i++) { if (rnd() < .06) continue; const t = (i + .5) / n, x = p.x1 + (p.x2 - p.x1) * t, z = p.z1 + (p.z2 - p.z1) * t; put(U.box, x, gy(x, z) + .32, z, yaw + Math.PI / 2 + (rnd() - .5) * .08, 1.7, .08, .42, C.wood, shade()); }
    for (let i = 0; i <= n; i += 4) { const t = i / n, x = p.x1 + (p.x2 - p.x1) * t, z = p.z1 + (p.z2 - p.z1) * t; for (const k of [-.8, .8]) put(U.box, x + px * k, gy(x, z) + .1, z + pz * k, 0, .14, .6, .14, C.wood, .7); } };
  const catwalk = p => { const n = p.rope ? 8 : 3, L = Math.hypot(p.x2 - p.x1, p.z2 - p.z1), px = -(p.z2 - p.z1) / L, pz = (p.x2 - p.x1) / L, sag = p.rope ? 1.6 : 0;
    const at = t => [p.x1 + (p.x2 - p.x1) * t, p.y1 + (p.y2 - p.y1) * t - sag * 4 * t * (1 - t), p.z1 + (p.z2 - p.z1) * t];
    for (let i = 0; i < n; i++) { const [x0, y0, z0] = at(i / n), [x1, y1, z1] = at((i + 1) / n);
      for (const k of [-.55, -.18, .18, .55]) beam(x0 + px * k, y0, z0 + pz * k, x1 + px * k, y1, z1 + pz * k, .14, C.wood, .85 + (k > 0 ? .1 : 0));
      for (const k of [-.75, .75]) { beam(x0 + px * k, y0 + 1, z0 + pz * k, x1 + px * k, y1 + 1, z1 + pz * k, p.rope ? .05 : .08, p.rope ? 0x8a7a5a : C.metal); beam(x0 + px * k, y0, z0 + pz * k, x0 + px * k, y0 + 1, z0 + pz * k, .06, C.wood); } } };
  // cave roof: a run of big flattened boulders (the page's own rock colour) resting on the cave-wall rocks either side
  const rockHex = opts.rockHex ?? C.stone;
  const slab = p => { const y = p.y, yaw = yawOf(p.a), n = Math.round(p.L / 3.4);
    for (let i = 0; i < n; i++) { const lx = (i + .5) / n * p.L - p.L / 2, [x, z] = loc(p, lx, (rnd() - .5) * 1.2); put(U.rock, x, y + .6 + rnd() * .5, z, yaw + rnd() * .8, 2.4 + rnd() * .8, 1.3 + rnd() * .6, p.w * .62, rockHex, .62 + rnd() * .2, (rnd() - .5) * .3, (rnd() - .5) * .3); }
    for (let i = 0; i < 4; i++) { const [x, z] = loc(p, (rnd() - .5) * p.L * .8, (rnd() - .5) * p.w * .5); put(U.rock, x, y - .2, z, rnd() * 6, .4 + rnd() * .4, .8, .4 + rnd() * .4, rockHex, .5); } };
  const trenchArt = p => { const L = Math.hypot(p.x2 - p.x1, p.z2 - p.z1), n = Math.max(1, Math.round(L / 1.6)), yaw = -Math.atan2(p.z2 - p.z1, p.x2 - p.x1), px = -(p.z2 - p.z1) / L, pz = (p.x2 - p.x1) / L;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = p.x1 + (p.x2 - p.x1) * t, z = p.z1 + (p.z2 - p.z1) * t; if (!p.wet && rnd() > .25) put(U.box, x, gy(x, z) + .05, z, yaw, L / n * .9, .06, .8, C.wood, shade());   // duckboards
      for (const k of [-1.05, 1.05]) if (rnd() > .3) put(U.box, x + px * k, gy(x, z) + .35, z + pz * k, yaw, L / n * .95, .7, .08, C.wood, .75); } };   // revetment planks
  const ART = { bunker, tower, mast, tank, truck, dropship, columns, tent, crates, traps, tree, watchtower, debris, flag, boardwalk, catwalk, slab,
    ruin: p => ruin(p, C.wall), outpost: p => ruin(p, C.concrete), house: p => ruin(p, C.wall),
    wall: p => wallRun(p.x1, p.z1, p.x2, p.z2, p.h, C.wall), bags: p => bagRun(p.x1, p.z1, p.x2, p.z2, p.parapet ? 2 : 3), wire: p => wireRun(p.x1, p.z1, p.x2, p.z2), fence: p => fenceRun(p.x1, p.z1, p.x2, p.z2), trench: trenchArt };
  let drawn = 0;
  for (const p of D.pieces) { seed = 1 + Math.round(Math.abs((p.x ?? p.x1) * 31.7 + (p.z ?? p.z1) * 17.3)) % 100000; const f = ART[p.k]; if (f) { f(p); drawn++; } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeBoundingSphere();
  const props = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: .04, flatShading: true }));
  props.name = 'cq_dress_props'; S.add(props);

  // ---- decals: ground-draped, vertex alpha
  const dp = [], dc = [], di = [], dcol = new THREE.Color(), edge = new THREE.Color();
  // a draped disc: rings × segments, colour fades from centre colour (alpha a0) to edge (alpha 0)
  function disc(x0, z0, R, hex, a0, flat = null, rings = 5, seg = 18, lift = .07) {
    const base = dp.length / 3; dcol.setHex(hex);
    for (let r = 0; r <= rings; r++) for (let s = 0; s < seg; s++) {
      const q = r / rings, a = s / seg * Math.PI * 2, wob = 1 + (r === rings ? (hashf(s + x0) - .5) * .25 : 0), x = x0 + Math.cos(a) * R * q * wob, z = z0 + Math.sin(a) * R * q * wob;
      dp.push(x, (flat ?? my(x, z)) + lift, z); dc.push(dcol.r, dcol.g, dcol.b, a0 * (r === rings ? 0 : 1 - q * q * .6));
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = base + r * seg + s, b = base + r * seg + (s + 1) % seg, c = a + seg, d = b + seg; di.push(a, c, b, b, c, d); }
  }
  function strip(x1, z1, x2, z2, w, hex, a0) {
    const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 2)), px = -(z2 - z1) / L, pz = (x2 - x1) / L, base = dp.length / 3; dcol.setHex(hex);
    for (let i = 0; i <= n; i++) for (const [k, al] of [[-w / 2 - .4, 0], [-w / 2, a0], [w / 2, a0], [w / 2 + .4, 0]]) { const t = i / n, x = x1 + (x2 - x1) * t + px * k, z = z1 + (z2 - z1) * t + pz * k; dp.push(x, my(x, z) + .06, z); dc.push(dcol.r, dcol.g, dcol.b, al); }
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = base + i * 4 + j, b = a + 1, c = a + 4, d = b + 4; di.push(a, c, b, b, c, d); }
  }
  for (const p of D.pieces) {
    if (p.k === 'crater') disc(p.x, p.z, p.r * 1.35, C.scorch, .78, null, 6, 20);
    else if (p.k === 'water') { const y = Math.min(...[0, 1, 2, 3, 4, 5].map(i => gy(p.x + Math.cos(i) * p.r * .5, p.z + Math.sin(i) * p.r * .5))); disc(p.x, p.z, p.r, C.water || 0x263a36, .92, y + .12, 3, 22, 0); }
    else if (p.k === 'trench') strip(p.x1, p.z1, p.x2, p.z2, 2.4, p.wet ? (C.water || 0x263a36) : C.earth, .9);
    else if (p.k === 'tank' || p.k === 'dropship' || p.k === 'truck') disc(p.x, p.z, p.k === 'dropship' ? 11 : 4.5, C.scorch, .55, null, 3, 14);
    else if (p.landmark || p.k === 'tent') disc(p.x, p.z, p.k === 'tent' ? 3 : 7, C.earth, .45, null, 3, 14);
  }
  let decals = null;
  if (dp.length) {
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('color', new THREE.Float32BufferAttribute(dc, 4));
    dg.setIndex(dp.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(di, 1) : new THREE.Uint16BufferAttribute(di, 1)); dg.computeBoundingSphere();
    decals = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    decals.name = 'cq_dress_decals'; decals.renderOrder = -1; S.add(decals);
  }

  // ---- smoke: instanced billboards (7 puffs per plume) + dust on dusty terrains
  const plumes = D.smoke.slice(), dusty = map.terrain === 'dunes' || map.terrain === 'flats';
  if (dusty) for (let i = 0; i < 6; i++) { const a = i * 1.05 + .4, d = 40 + (i % 3) * 25; plumes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 9, h: 3, dust: true }); }
  const iPos = [], iP = [];
  for (const [k, pl] of plumes.entries()) { const n = pl.dust ? 3 : pl.near ? 6 : 7, base = gy(Math.max(-118, Math.min(118, pl.x)), Math.max(-118, Math.min(118, pl.z)));
    for (let i = 0; i < n; i++) { iPos.push(pl.x, (pl.near || pl.dust ? base : base - 4) + (pl.near ? 1.5 : 0), pl.z); iP.push(pl.s, pl.h, (i / n + k * .137) % 1, pl.dust ? 2 : pl.dark ? 1 : 0); } }
  const qg = new THREE.InstancedBufferGeometry(); const plane = new THREE.PlaneGeometry(1, 1);
  qg.index = plane.index; qg.setAttribute('position', plane.attributes.position); qg.setAttribute('uv', plane.attributes.uv);
  qg.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(iPos), 3)); qg.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(iP), 4)); qg.instanceCount = iPos.length / 3;
  const fog = S.fog, haze = D.haze || {};
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uDark: { value: new THREE.Color(0x2e2a26) }, uLight: { value: new THREE.Color(0x8e8a84) }, uDust: { value: new THREE.Color(haze.tint ?? 0xb09a7a) },
      uFogCol: { value: fog ? fog.color : new THREE.Color(0x888888) }, uFogNear: { value: fog ? fog.near : 60 }, uFogFar: { value: fog ? fog.far : 260 } },
    vertexShader: `uniform float uTime; attribute vec3 iPos; attribute vec4 iP; varying vec2 vUv; varying float vA; varying float vKind; varying float vDepth;
      void main(){
        float speed = iP.w > 1.5 ? 0.035 : 0.022 + 0.012 * fract(iP.z * 7.13);
        float t = fract(uTime * speed + iP.z);
        float s = iP.x * (0.55 + 1.5 * t);
        vec3 c = iPos + vec3(sin(iP.z * 23.0 + uTime * 0.07) * t * s * 0.7 + t * iP.y * 0.25, t * iP.y, cos(iP.z * 17.0) * t * s * 0.5);
        if (iP.w > 1.5) c.xz += vec2(mod(uTime * 1.6 + iP.z * 40.0, 80.0) - 40.0, mod(uTime * 0.6 + iP.z * 23.0, 30.0) - 15.0);
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        mv.xy += position.xy * s;
        gl_Position = projectionMatrix * mv;
        vUv = uv; vA = smoothstep(0.0, 0.15, t) * (1.0 - t); vKind = iP.w; vDepth = -mv.z;
      }`,
    fragmentShader: `uniform vec3 uDark; uniform vec3 uLight; uniform vec3 uDust; uniform vec3 uFogCol; uniform float uFogNear; uniform float uFogFar;
      varying vec2 vUv; varying float vA; varying float vKind; varying float vDepth;
      void main(){
        vec2 p = vUv - 0.5; float d = length(p) * 2.0;
        float n = sin(p.x * 13.0 + p.y * 7.0) * 0.07 + sin(p.y * 17.0 - p.x * 5.0) * 0.05;
        float a = smoothstep(1.0, 0.25, d + n) * vA * (vKind > 1.5 ? 0.22 : 0.5);
        if (a < 0.01) discard;
        vec3 col = vKind > 1.5 ? uDust : mix(uLight, uDark, vKind);
        col *= 0.85 + 0.3 * (0.5 - p.y);
        col = mix(col, uFogCol, smoothstep(uFogNear, uFogFar * 1.5, vDepth) * 0.65);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const smoke = new THREE.Mesh(qg, smokeMat); smoke.name = 'cq_dress_smoke'; smoke.frustumCulled = false; smoke.renderOrder = 2; S.add(smoke);
  return {
    props, decals, smoke,
    update(t) { smokeMat.uniforms.uTime.value = t % 4000; },
    stats: () => ({ pieces: D.pieces.length, drawn, verts: pos.length / 3, tris: idx.length / 3, decalVerts: dp.length / 3, puffs: qg.instanceCount, solids: map.rocks.filter(o => o.kind).length, draws: 2 + (decals ? 1 : 0) }),
  };
}
// fog/haze for a dressed terrain: the sector fog shifted toward the terrain's haze, closer in (dust, mist, battle smoke)
export function dressFog(fogHex, haze) {
  if (!haze) return null;
  return { color: new THREE.Color(fogHex).lerp(new THREE.Color(haze.tint), haze.k).getHex(), near: haze.near, far: haze.far };
}

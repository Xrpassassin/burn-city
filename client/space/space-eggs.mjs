// Space eggs (Dec 27 2026, Derrik: "if a player has chicken followers on foot and enters their spaceship, little eggs fly
// around / escort the ship"). Cosmetic only: one egg per Chicken Run follower (chicken-companion.mjs, max 4) circles your
// hull in a tumbling ring while you fly free in space; other pilots' eggs come from presence `eg` (server-clamped to their
// verified flock). Fades out when you dock, land, drill or leave the ship.
// Budget: 2 instanced draws (egg shells with Space War's lit material, warm halos with its additive glow material), so no
// new programs, no lights; ≤ EGG_DRAW_MAX instances. Kill switch: ?spaceeggs=0 (server SPACE_EGGS=0 stops the relay).
import { EGG_MAX, eggCount, eggOffset, eggsWanted, flagOn } from './space-escorts-core.mjs';

export const EGGS_ON = flagOn('spaceeggs');
export const EGG_DRAW_MAX = EGG_MAX * 7;   // you + the 6 nearest pilots with eggs
// egg shells by chicken finish (FINISH_COLORS order in chicken-companion-core.mjs: natural, midnight, copper, ember)
export const EGG_SHELLS = Object.freeze([0xf6ead0, 0x7d8ac4, 0xe0a466, 0xff8a5c]);
const HALO = 0xffc27a;

// Your own escort: chickens out on foot (opted-in, server-verified owner). ?escorttest=1 lets a smoke force it.
export function myEggs() {
  try {
    const f = new URLSearchParams(location.search).get('escorttest') === '1' && window.__spaceEscortsForce;
    if (f) return { n: eggCount(f.eggs), finishes: Array.isArray(f.finishes) ? f.finishes : [] };
    const c = window.__chickenCompanion, s = c?.status?.();
    if (!s?.active) return { n: 0, finishes: [] };
    const fin = c.finishes?.() || [];
    return { n: eggCount(fin.length || s.count || 1), finishes: fin };
  } catch { return { n: 0, finishes: [] }; }
}

export function createSpaceEggs({ THREE, group, lit, glow, layer, hullLen = () => 16 }) {
  // a low-poly egg: lathe of a squashed circle, wider at the bottom (8 x 7 segments, ~2.6 m tall)
  const pts = [];
  for (let i = 0; i <= 7; i++) { const a = -Math.PI / 2 + Math.PI * i / 7, r = Math.cos(a) * (a < 0 ? 1 : .78); pts.push(new THREE.Vector2(Math.max(.001, r * .95), Math.sin(a) * 1.3)); }
  const geo = new THREE.LatheGeometry(pts, 8);
  const mk = (g, m) => { const o = new THREE.InstancedMesh(g, m, EGG_DRAW_MAX); o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(EGG_DRAW_MAX * 3).fill(1), 3); o.layers.set(layer); o.name = 'space_eggs'; group.add(o); return o; };
  const shells = mk(geo, lit), halos = mk(new THREE.IcosahedronGeometry(1, 1), glow);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
  let fade = 0, t = 0, drawn = 0, peersDrawn = 0, mine = 0;
  const basis = (yaw, pitch) => {
    const d = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }, r = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
    return { d, r, u: { x: r.y * d.z - r.z * d.y, y: r.z * d.x - r.x * d.z, z: r.x * d.y - r.y * d.x } };
  };
  function put(n, at, yaw, pitch, len, finishes, alpha, seed) {
    const B = basis(yaw, pitch);
    for (let i = 0; i < n && drawn < EGG_DRAW_MAX; i++) {
      const o = eggOffset(i, n, t + seed, len), k = .85 * alpha * (.92 + .08 * o.bob);   // ~2.2 m egg: small next to a 15 m hull, still readable from the 58 m chase camera
      P.set(at.x + B.r.x * o.x + B.u.x * o.y - B.d.x * o.z, at.y + B.r.y * o.x + B.u.y * o.y - B.d.y * o.z, at.z + B.r.z * o.x + B.u.z * o.y - B.d.z * o.z);
      Q.setFromEuler(E.set(o.spin * .7, o.spin, .35 * Math.sin(o.spin * .5)));
      M.compose(P, Q, S.setScalar(k)); shells.setMatrixAt(drawn, M);
      shells.setColorAt(drawn, C.setHex(EGG_SHELLS[(finishes[i] ?? i) % EGG_SHELLS.length]));
      M.compose(P, Q.identity(), S.setScalar(1.35 * k * (1 + .12 * Math.sin(t * 3 + i)))); halos.setMatrixAt(drawn, M);   // faint warm rim just around the shell
      halos.setColorAt(drawn, C.setHex(HALO).multiplyScalar(.16 * alpha)); drawn++;
    }
  }
  return {
    // me: { x, y, z, yaw, pitch } zone-local (or null), flying/docked/seated flags; peers: mmo.list() entries with eg
    frame(dt, me, flags = {}, peers = []) {
      t += Math.min(.1, dt); drawn = 0; peersDrawn = 0;
      if (!EGGS_ON) { shells.count = halos.count = 0; return; }
      const own = myEggs(); mine = own.n;
      const want = eggsWanted({ ...flags, n: own.n }) ? 1 : 0;
      fade += (want - fade) * (1 - Math.exp(-dt * (want ? 2.5 : 6)));
      if (me && fade > .02) put(own.n, me, me.yaw, me.pitch, hullLen(), own.finishes, fade, 0);
      if (flags.flying) {
        const list = (peers || []).filter(q => q && q.eg > 0 && [q.x, q.y, q.z].every(Number.isFinite));
        if (me) list.sort((a, c) => ((a.x - me.x) ** 2 + (a.z - me.z) ** 2) - ((c.x - me.x) ** 2 + (c.z - me.z) ** 2));
        for (const q of list.slice(0, 6)) { const before = drawn; put(eggCount(q.eg), q, q.yaw || 0, q.pitch || 0, q.len || 16, [], 1, (q.id | 0) * 1.7); peersDrawn += drawn - before; }
      }
      shells.count = halos.count = drawn;
      for (const o of [shells, halos]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
    },
    hide() { fade = 0; shells.count = halos.count = 0; },
    // presence: how many eggs others should see (0 while not escorting)
    presence: () => (EGGS_ON && fade > .5 ? mine : 0),
    stats: () => ({ on: EGGS_ON, mine, drawn, peers: peersDrawn, fade: +fade.toFixed(2) }),
  };
}

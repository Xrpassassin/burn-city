// BURN City: The Wilds — original procedural creature models + animation (no external assets).
// Each creature is a small rig of articulated parts (body, head, legs, tail chain, ears/fins) built from smooth primitives
// with baked vertex colours (back/belly gradient + mottling). One shared lit material + one shared glow material for all,
// so adding creatures adds draw calls but never new shader programs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let MAT = null, GLOW = null, SHADOW = null;
// ?gait=classic: the old time-driven cadence (ph += dt * gait), which skated the feet at mid speeds
const GAIT_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('gait') !== 'classic';
export function mats() {
  if (!MAT) {
    MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0 });
    GLOW = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    SHADOW = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
  }
  return { MAT, GLOW, SHADOW };
}
export function disposeMats() { for (const m of [MAT, GLOW, SHADOW]) if (m) { if (m.map) m.map.dispose(); m.dispose(); } MAT = GLOW = SHADOW = null; }   // forest unload
// hash noise for mottling
const hn = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
// paint: top colour on the back, belly colour underneath, plus soft noise
function paint(g, top, belly, noise = .08, axis = 1) {
  g = g.index ? g.toNonIndexed() : g; g.computeBoundingBox();
  const bb = g.boundingBox, p = g.attributes.position, n = p.count, a = new Float32Array(n * 3), A = new THREE.Color(top), B = new THREE.Color(belly ?? top), c = new THREE.Color();
  const lo = axis === 1 ? bb.min.y : bb.min.z, hi = axis === 1 ? bb.max.y : bb.max.z;
  for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const t = Math.min(1, Math.max(0, ((axis === 1 ? y : z) - lo) / ((hi - lo) || 1))); c.copy(B).lerp(A, Math.pow(t, .8)); const k = 1 + (hn(Math.round(x * 9), Math.round(y * 9), Math.round(z * 9)) - .5) * noise * 2; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g;
}
const ell = (rx, ry, rz, x = 0, y = 0, z = 0, seg = 14) => new THREE.SphereGeometry(1, seg, Math.max(8, seg * .7 | 0)).scale(rx, ry, rz).translate(x, y, z);
const cone = (r, h, x, y, z, seg = 8) => new THREE.ConeGeometry(r, h, seg).translate(x, y, z);
const cap = (r, l, seg = 8) => new THREE.CapsuleGeometry(r, l, 4, seg);
const M = a => mergeGeometries(a.map(g => g.index ? g.toNonIndexed() : g), false);
function part(geo, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }
// leg geometry with the pivot at the hip (top), hanging down to -len
function legGeo(r, len, col, foot) { return M([paint(cap(r, len - r * 2).translate(0, -len / 2, 0), col, foot ?? col, .05), paint(ell(r * 1.25, r * .7, r * 1.6, 0, -len + r * .4, r * .35), foot ?? col, foot ?? col, .04)]); }
function eyes(g, x, y, z, r, glowCol) {
  const out = [];
  for (const s of [-1, 1]) { out.push(paint(ell(r, r, r * .8, s * x, y, z), 0x0b0d10, 0x0b0d10, 0)); }
  const gl = M([-1, 1].map(s => paint(ell(r * .38, r * .38, r * .3, s * x + s * r * .15, y + r * .3, z + r * .6), glowCol, glowCol, 0)));
  return { dark: M(out), glint: gl };
}

// ---------------------------------------------------------------- species rigs
const BUILD = {
  mosskit(root, L) {   // small moss-furred feline forager with leaf ears and a fern-curl tail
    const { MAT, GLOW } = mats(), body = new THREE.Group(); root.add(body); body.position.y = .36;
    part(M([paint(ell(.26, .2, .38, 0, 0, 0), 0x5f9a3e, 0xd8d2a8, .12), ...[[-.08, .17, -.1], [.09, .16, .05], [0, .19, -.02], [-.05, .15, .17], [.06, .16, -.2]].map(([x, y, z]) => paint(new THREE.DodecahedronGeometry(.075, 0).translate(x, y, z), 0x3f7a2c, 0x2f5f22, .2))]), MAT, body);
    const head = new THREE.Group(); head.position.set(0, .14, .36); body.add(head);
    part(M([paint(ell(.2, .18, .19, 0, .02, 0), 0x6aa846, 0xe4dcb4, .1), paint(ell(.11, .08, .1, 0, -.04, .14), 0xe4dcb4, 0xd8cfa4, .05), paint(ell(.03, .025, .02, 0, -.01, .24), 0x2a1a14, 0x2a1a14, 0)]), MAT, head);
    const e = eyes(head, .085, .05, .14, .045, 0xffc23a); part(e.dark, MAT, head); part(e.glint, GLOW, head);
    L.ears = [-1, 1].map(s => { const ear = new THREE.Group(); ear.position.set(s * .11, .16, -.02); head.add(ear); part(M([paint(new THREE.ConeGeometry(.07, .22, 4).scale(1, 1, .35).translate(0, .11, 0), 0x86c24a, 0x4f8a33, .1), paint(new THREE.ConeGeometry(.012, .2, 3).translate(0, .1, .02), 0x2f6a22, 0x2f6a22, 0)]), MAT, ear); ear.rotation.z = -s * .35; return ear; });
    L.legs = [[-.14, .2], [.14, .2], [-.14, -.22], [.14, -.22]].map(([x, z]) => { const g = new THREE.Group(); g.position.set(x, -.08, z); body.add(g); part(legGeo(.05, .3, 0x588f39, 0xcfc59a), MAT, g); return g; });
    L.tail = chain(body, 0, .05, -.36, 5, i => paint(ell(.075 - i * .006, .075 - i * .006, .1, 0, 0, -.07), i === 4 ? 0x9bd45a : 0x5a9a3a, 0x3f7a2c, .15), .12, GLOW, i => i === 4 ? paint(new THREE.ConeGeometry(.05, .14, 4).scale(1, .3, 1).rotateX(-1.2).translate(0, .02, -.14), 0x7dffb0, 0x7dffb0, 0) : null);
    L.head = head; L.body = body; L.h = .36; L.gait = 9; L.stride = .5; L.speed = 2.2; L.leg = .3;
  },
  cinderling(root, L) {   // charcoal ember-lizard: glowing seams, two horn nubs, a flame-tipped tail
    const { MAT, GLOW } = mats(), body = new THREE.Group(); root.add(body); body.position.y = .26;
    part(paint(ell(.2, .15, .4, 0, 0, 0), 0x2c2422, 0x4a3a32, .14), MAT, body);
    part(M([[-.1, .1], [0, .13], [.1, .1]].flatMap(([x, y]) => [-.2, 0, .2].map(z => paint(new THREE.BoxGeometry(.025, .02, .14).translate(x, y, z), 0xff6a1a, 0xff8a2a, .2))).concat([0, .1, .2, -.1, -.2].map(z => paint(new THREE.ConeGeometry(.03, .08, 4).translate(0, .16, z), 0xff9a3a, 0xff5a10, .1)))), GLOW, body);
    const head = new THREE.Group(); head.position.set(0, .07, .4); body.add(head);
    part(M([paint(ell(.14, .11, .2, 0, 0, .05), 0x342a26, 0x55443a, .1), paint(ell(.08, .05, .1, 0, -.03, .22), 0x3c302a, 0x55443a, .05), ...[-1, 1].map(s => paint(new THREE.ConeGeometry(.03, .12, 6).rotateX(-.9).translate(s * .07, .1, -.04), 0x1a1412, 0x5a4a40, .1))]), MAT, head);
    const e = eyes(head, .075, .04, .14, .035, 0xffe060); part(e.dark, MAT, head); part(e.glint, GLOW, head);
    L.legs = [[-.16, .22], [.16, .22], [-.16, -.22], [.16, -.22]].map(([x, z]) => { const g = new THREE.Group(); g.position.set(x, -.06, z); body.add(g); g.rotation.z = (x > 0 ? -1 : 1) * .35; part(legGeo(.045, .22, 0x2c2422, 0x1a1412), MAT, g); return g; });
    L.tail = chain(body, 0, .02, -.38, 6, i => paint(ell(.07 - i * .009, .06 - i * .007, .11, 0, 0, -.08), 0x2c2422, 0x3c302a, .12), .13, GLOW, i => i === 5 ? paint(new THREE.ConeGeometry(.05, .2, 6).rotateX(-Math.PI / 2 - .5).translate(0, .05, -.16), 0xffb040, 0xff4a10, 0) : null);
    L.flame = L.tail.extra[5]; L.head = head; L.body = body; L.h = .26; L.gait = 12; L.stride = .45; L.speed = 2.8; L.slink = 1; L.leg = .22 * Math.cos(.35);
  },
  rillfin(root, L) {   // pale creek-newt with fan gills, a dorsal fin ribbon and a paddle tail
    const { MAT, GLOW } = mats(), body = new THREE.Group(); root.add(body); body.position.y = .2;
    part(M([paint(ell(.17, .12, .34, 0, 0, 0), 0x77cbd8, 0xe8f6f2, .08), paint(new THREE.BoxGeometry(.012, .1, .5).translate(0, .14, -.02), 0x4ab0d0, 0x9fe4f0, .05)]), MAT, body);
    const head = new THREE.Group(); head.position.set(0, .04, .34); body.add(head);
    part(paint(ell(.15, .1, .15, 0, 0, .04), 0x86d4de, 0xf0faf6, .06), MAT, head);
    const e = eyes(head, .09, .05, .1, .035, 0xaef6ff); part(e.dark, MAT, head); part(e.glint, GLOW, head);
    L.ears = [-1, 1].map(s => { const fan = new THREE.Group(); fan.position.set(s * .13, .03, 0); head.add(fan);
      part(M([0, 1, 2].map(k => paint(new THREE.ConeGeometry(.035, .2, 5).scale(1, 1, .3).rotateZ(-s * (1 + k * .45)).translate(s * .08, .03 + (1 - k) * .05, -.02 - k * .02), 0xff7aa8, 0xffc4dc, .1))), GLOW, fan); return fan; });
    L.legs = [[-.14, .17], [.14, .17], [-.14, -.17], [.14, -.17]].map(([x, z]) => { const g = new THREE.Group(); g.position.set(x, -.05, z); g.rotation.z = (x > 0 ? -1 : 1) * .6; body.add(g); part(legGeo(.04, .17, 0x77cbd8, 0xb8ecf0), MAT, g); return g; });
    L.tail = chain(body, 0, .01, -.32, 6, i => M([paint(ell(.06 - i * .008, .05 - i * .006, .1, 0, 0, -.08), 0x6cc2d2, 0xd8f2ee, .08), paint(new THREE.BoxGeometry(.01, .12 - i * .012, .15).translate(0, .03, -.08), 0x58b8d8, 0xa8e8f4, .05)]), .12);
    L.head = head; L.body = body; L.h = .2; L.gait = 10; L.stride = .35; L.speed = 2.0; L.wiggle = 1; L.leg = .17 * Math.cos(.6);
  },
  shardmole(root, L) {   // stocky burrower: dense dusk fur, star nose, spade claws, crystal ridge that glows
    const { MAT, GLOW } = mats(), body = new THREE.Group(); root.add(body); body.position.y = .34;
    part(M([paint(ell(.34, .28, .42, 0, 0, 0), 0x6e5d52, 0x4a3e38, .16), paint(ell(.22, .16, .2, 0, -.12, .26), 0x8a786a, 0x6a5a50, .1)]), MAT, body);
    const cr = []; [[0, .28, -.05, .09, .3, 0], [.12, .24, .08, .07, .22, -.4], [-.12, .25, -.12, .07, .24, .45], [.06, .22, -.24, .06, .18, -.2], [-.08, .26, .14, .06, .2, .3], [0, .22, .28, .05, .14, .1]].forEach(([x, y, z, r, h, t]) => cr.push(paint(new THREE.OctahedronGeometry(1, 0).scale(r, h, r).rotateZ(t).translate(x, y, z), 0xb48cff, 0x5ad8ff, .1)));
    L.crystals = part(M(cr), GLOW, body);
    const head = new THREE.Group(); head.position.set(0, .02, .4); body.add(head);
    part(M([paint(ell(.2, .17, .18, 0, 0, 0), 0x75645a, 0x5a4a42, .12), ...[0, 1, 2, 3, 4, 5, 6, 7].map(k => { const a = k / 8 * Math.PI * 2; return paint(new THREE.ConeGeometry(.018, .06, 4).rotateX(Math.PI / 2).translate(Math.cos(a) * .035, Math.sin(a) * .035 - .02, .2), 0xff9ab0, 0xff7a98, 0); })]), MAT, head);
    const e = eyes(head, .09, .06, .14, .022, 0x9fe8ff); part(e.dark, MAT, head); part(e.glint, GLOW, head);
    L.legs = [[-.22, .24], [.22, .24], [-.22, -.22], [.22, -.22]].map(([x, z], i) => { const g = new THREE.Group(); g.position.set(x, -.12, z); body.add(g);
      part(M([legGeo(.07, .24, 0x5e4e46, 0x4a3e38), ...(i < 2 ? [0, 1, 2].map(k => paint(new THREE.ConeGeometry(.022, .12, 4).rotateX(Math.PI / 2 + .5).translate((k - 1) * .035, -.24, .1), 0xece2d0, 0xc8bca8, 0)) : [])]), MAT, g); return g; });
    L.tail = chain(body, 0, -.05, -.42, 2, i => paint(ell(.04, .04, .06, 0, 0, -.04), 0x5e4e46, 0x4a3e38, .1), .07);
    L.head = head; L.body = body; L.h = .34; L.gait = 7; L.stride = .45; L.speed = 1.7; L.waddle = 1; L.leg = .24;
  },
};
// tail = chain of nested groups (each segment rotates relative to the last => smooth curl), simulated with a spring per joint
function chain(parent, x, y, z, n, geoFn, len, glowMat, extraFn) {
  const { MAT } = mats(); const segs = [], extra = []; let p = parent, px = x, py = y, pz = z;
  for (let i = 0; i < n; i++) { const g = new THREE.Group(); g.position.set(px, py, pz); p.add(g); part(geoFn(i), MAT, g); const ex = extraFn && extraFn(i); extra.push(ex ? part(ex, glowMat, g) : null); segs.push({ g, a: 0, v: 0, b: 0, bv: 0 }); p = g; px = 0; py = 0; pz = -len; }
  segs.extra = extra; return segs;
}

// ---------------------------------------------------------------- deep-area species (Glassroot Grove): a base rig, scaled, plus their own parts
// (same two shared materials, so no new shader programs). Scale lives on an inner group: wilds.js owns the outer group's scale (bind / hit flashes).
const VARIANT = {
  briarback: { base: 'shardmole', s: 1.45, spd: .9, add(L, { MAT, GLOW }) {   // bramble-backed Verdant/Stone bruiser: thorn crest + moss pelt
    part(M([...[[-.14, .24, -.2], [.1, .27, -.05], [-.06, .29, .1], [.13, .22, .2], [0, .31, -.1], [-.15, .2, .05]].map(([x, y, z], i) => paint(new THREE.ConeGeometry(.045, .2 + (i % 3) * .05, 5).rotateX(-.4 + i * .12).translate(x, y + .08, z), 0x3a2a18, 0x6a4a28, .1)),
      ...[[-.12, .2, -.1], [.12, .22, .1], [0, .26, 0]].map(([x, y, z]) => paint(new THREE.DodecahedronGeometry(.14, 0).scale(1.3, .45, 1.1).translate(x, y, z), 0x3d7a2a, 0x2a5a1e, .2))]), MAT, L.body);
    part(M([-1, 1].map(s => paint(ell(.03, .03, .03, s * .07, .07, .17), 0x9bff6a, 0x9bff6a, 0))), GLOW, L.head); } },
  kilnfox: { base: 'cinderling', s: 1.3, spd: 1.35, add(L, { MAT, GLOW }) {   // rare Ember/Gale fox: tall ears, ember mane, long legs
    for (const s of [-1, 1]) { const ear = new THREE.Group(); ear.position.set(s * .07, .09, .06); L.head.add(ear); part(M([paint(new THREE.ConeGeometry(.05, .2, 4).scale(1, 1, .4).translate(0, .1, 0), 0x3a2a24, 0x2a1e1a, .08), paint(new THREE.ConeGeometry(.025, .12, 4).scale(1, 1, .3).translate(0, .08, .012), 0xff7a1a, 0xffb04a, .1)]), MAT, ear); ear.rotation.z = -s * .25; L.ears.push(ear); }
    part(M([0, 1, 2, 3, 4].map(k => paint(new THREE.ConeGeometry(.035, .16 - k * .015, 5).rotateX(-.9).translate(0, .14, .3 - k * .1), 0xff5a10, 0xffc04a, .15))), GLOW, L.body); } },
  brookwarden: { base: 'rillfin', s: 1.7, spd: .8, add(L, { MAT, GLOW }) {   // Tide/Stone creek guardian: river-stone shell plates
    part(M([[0, .12, -.05, .16], [-.1, .1, .12, .1], [.1, .1, .12, .1], [.09, .11, -.18, .09], [-.09, .11, -.18, .09]].map(([x, y, z, r]) => paint(new THREE.DodecahedronGeometry(r, 0).scale(1.2, .5, 1.2).translate(x, y, z), 0x7a8a92, 0x56646a, .15))), MAT, L.body);
    part(M([-.06, .06].map(x => paint(new THREE.BoxGeometry(.012, .012, .3).translate(x, .17, -.03), 0x7af0ff, 0x7af0ff, 0))), GLOW, L.body); } },
  veilwing: { base: 'mosskit', s: .95, spd: 1.2, add(L, { MAT, GLOW }) {   // rare Gale/Aether glider: dusk fur + two veil wings (flap with the ear springs)
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * .18, .12, -.02); L.body.add(w); part(M([paint(new THREE.CircleGeometry(.34, 7, 0, Math.PI).scale(1, .55, 1).rotateY(s * Math.PI / 2).rotateZ(s * .35).translate(s * .2, .02, -.05), 0xc8b0ff, 0x6a5aa8, .12)]), GLOW, w); L.ears.push(w); }
    part(M([paint(ell(.27, .21, .39, 0, 0, 0), 0x3a3a6a, 0x8a80c0, .1)]), MAT, L.body); } },
  rootcoloss: { base: 'shardmole', s: 2.6, spd: .55, add(L, { MAT, GLOW }) {   // elite Verdant/Stone: root-bark hide, glowing sap veins, a sapling on its back
    part(M([...[0, 1, 2, 3, 4, 5].map(k => paint(new THREE.CylinderGeometry(.02, .035, .5, 5).rotateZ(1.2 + k * .1).rotateY(k * 1.05).translate(Math.cos(k) * .2, .18, Math.sin(k) * .25), 0x4a3424, 0x2e2018, .12)),
      paint(new THREE.CylinderGeometry(.015, .03, .35, 5).translate(0, .45, -.05), 0x4a3424, 0x4a3424, .1), paint(new THREE.IcosahedronGeometry(.16, 0).translate(0, .66, -.05), 0x3f8a2a, 0x2a6a1e, .2)]), MAT, L.body);
    part(M([[-.18, .1, .1], [.2, .12, -.08], [0, .2, .25], [-.05, .22, -.25]].map(([x, y, z]) => paint(new THREE.BoxGeometry(.02, .02, .28).rotateY(x * 3).translate(x, y, z), 0xd8ff5a, 0xd8ff5a, 0))), GLOW, L.body); } },
  mirehare: { base: 'mosskit', s: .82, spd: 1.22, add(L, { MAT, GLOW }) {
    // Long-eared marsh grazer with pale cheek markings and a luminous dew tuft.
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(s * .075, .09, .02); ear.rotation.z = -s * .12; L.head.add(ear);
      part(M([paint(ell(.035, .18, .025, 0, .14, 0), 0x9a8d79, 0xd8c8a7, .04), paint(ell(.014, .12, .008, 0, .14, .022), 0xd8a4a0, 0xe8c0b4, .02)]), MAT, ear);
      L.ears.push(ear);
    }
    part(M([paint(ell(.045, .045, .045, 0, .16, .16), 0x9bffb0, 0x9bffb0, 0)]), GLOW, L.head);
  } },
  ashfang: { base: 'cinderling', s: 1.18, spd: 1.28, add(L, { MAT, GLOW }) {
    // A soot-coated territorial predator with a jagged ash ridge and ember eyes.
    part(M([...[0, 1, 2, 3, 4].map(k => paint(new THREE.ConeGeometry(.045, .16 + (k % 2) * .06, 5).rotateX(-.7).translate(0, .16, .23 - k * .11), 0x171514, 0x3b2a25, .06))]), MAT, L.body);
    part(M([-1, 1].map(s => paint(ell(.035, .028, .025, s * .09, .04, .19), 0xff5a10, 0xffa02a, 0))), GLOW, L.head);
  } },
};
export const hasRig = sp => !!(BUILD[sp] || VARIANT[sp]);
export function buildCreature(sp, lite) {
  const root = new THREE.Group(), L = { sp, ears: [], legs: [], tail: [] }, V = VARIANT[sp];
  let host = root, sc = 1; if (V) { host = new THREE.Group(); host.scale.setScalar(V.s); root.add(host); sc = V.s; }
  (BUILD[V ? V.base : sp] || BUILD.mosskit)(host, L); L.sp = sp;
  if (V) { V.add(L, mats()); L.speed *= V.spd * Math.sqrt(sc); L.stride *= sc; L.gait /= Math.sqrt(sc); }
  L.legW = (L.leg || .25) * sc;   // world-space leg length: the stride the feet can actually cover
  L.hw = L.h * sc;   // world-space height (tags / framing); L.h stays in rig units for the gait
  const { SHADOW } = mats(); const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), SHADOW); sh.scale.set(.9, 1, 1.3).multiplyScalar(L.hw * 2.4); sh.position.y = .04; sh.renderOrder = -1; root.add(sh);
  root.userData.rig = L; L.ph = Math.random() * 10; L.blink = 0; L.twitch = 0; L.look = 0; L.prevYaw = 0; L.bob = 0; L.tph = L.ph; L.vs = 0; L.env = 0;
  root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return root;
}

// Distance-driven trot. One gait cycle (2 pi of ph) carries the body 4 * leg * sin(amp) (each diagonal pair sweeps
// 2 * leg * sin(amp) while planted, half a cycle each), lengthened by a flight phase that grows with speed (a bound:
// no foot down for part of the cycle), so feet don't skate at mid speeds and don't blur at the top end (cadence <= 4 Hz).
export const MAX_HZ = 4;
export function cycleLength(L, amp, mv) { return 4 * L.legW * Math.sin(Math.max(.12, amp)) * (1 + .8 * mv * mv); }
export function gaitStep(L, pos, dt, speed) {
  if (L.px === undefined) { L.px = pos.x; L.pz = pos.z; }
  let step = Math.hypot(pos.x - L.px, pos.z - L.pz); L.px = pos.x; L.pz = pos.z;
  if (!(step <= Math.max(1, speed * dt * 3 + .3))) step = Math.max(0, speed) * dt;   // a teleport / respawn is not a stride
  const v = dt > 0 ? step / dt : 0; L.vs += (v - L.vs) * Math.min(1, dt * 10);
  const mv = Math.min(1, L.vs / (L.speed * 1.4));
  L.env += ((L.vs > .05 ? 1 : 0) - L.env) * Math.min(1, dt * 6);      // legs settle to neutral when it stops, not mid-swing
  // stride angle grows with speed; when short legs would need more than MAX_HZ, reach further instead (up to .85 rad)
  const fl = 1 + .8 * mv * mv, need = Math.asin(Math.min(Math.sin(.85), L.vs / (MAX_HZ * .9 * 4 * L.legW * fl)));
  const want = Math.max(L.stride * (.35 + .65 * mv), need); L.amp = L.amp === undefined ? want : L.amp + (want - L.amp) * Math.min(1, dt * 8);
  const amp = L.amp * L.env;
  const dph = Math.min(dt * MAX_HZ * 2 * Math.PI, 2 * Math.PI * step / cycleLength(L, L.amp, mv));
  L.ph += dph; L.tph += dph + dt * L.gait * .35 * (1 - L.env);       // the tail keeps its idle sway when standing
  return { mv, amp, dph, step, duty: .5 / (1 + .8 * mv * mv) };
}
// one leg at cycle position u (0..1): planted for the first `duty` of the cycle, its sole moving back in a straight line
// at body speed (angle = asin of a linear sweep), then swung forward with an ease while the leg shortens (foot lifts
// clear instead of scraping through the ground at mid-swing). Returns [angle, lift 0..1].
export function legPose(u, amp, duty) {
  u -= Math.floor(u);
  if (u < duty) return [Math.asin(-(1 - 2 * u / duty) * Math.sin(amp)), 0];
  const w = (u - duty) / (1 - duty), e = (1 - Math.cos(Math.PI * w)) / 2;
  return [amp - 2 * amp * e, Math.sin(Math.PI * w)];
}

// procedural animation: speed (m/s) drives gait; yawRate drives tail swing (secondary motion via damped springs)
export function animate(root, dt, speed, t, o = {}) {
  const L = root.userData.rig; if (!L) return;
  let mv, amp, duty = 0;
  if (GAIT_ON) {
    // cadence from DISTANCE: the ground the root really covered this frame (wilds.js sets the position before animate),
    // so a trotting pair's stance sweep (2 * leg * sin(amp)) matches the body's travel and the feet stay planted
    const g = gaitStep(L, root.position, dt, speed);
    mv = g.mv; amp = g.amp; duty = g.duty;
  } else { mv = Math.min(1, speed / (L.speed * 1.4)); L.ph += dt * (L.gait * (.35 + mv * .9)); L.tph = L.ph; amp = L.stride * mv; }
  const s = Math.sin(L.ph), c = Math.cos(L.ph);
  // legs: diagonal pairs (trot), stride scales with speed
  if (GAIT_ON) { const u = L.ph / (2 * Math.PI); L.legs.forEach((g, i) => { const [a, lift] = legPose((i === 0 || i === 3) ? u : u + .5, amp, duty); g.rotation.x = a; g.scale.y = 1 - .14 * lift * L.env; }); }
  else L.legs.forEach((g, i) => { const ph = (i === 0 || i === 3) ? s : -s; g.rotation.x = ph * amp; });
  // body: bob, roll, salamander wiggle / mole waddle; idle breathing
  const breathe = Math.sin(t * 2.2 + L.ph * .1) * .012;
  L.body.position.y = L.h + Math.abs(c) * .03 * mv + breathe + (o.lift || 0);
  L.body.rotation.z = (L.waddle ? s * .12 * mv : s * .03 * mv) + (o.lean || 0);
  L.body.rotation.y = L.wiggle ? s * .22 * mv : 0;
  L.body.rotation.x = (o.crouch || 0) + (L.slink ? -.05 * mv : 0);
  // head: looks at a target yaw (relative), sniffs the ground while idle, counter-rotates the wiggle
  const hy = (o.lookYaw || 0) - L.body.rotation.y; L.look += (hy - L.look) * Math.min(1, dt * 6);
  L.head.rotation.y = Math.max(-1, Math.min(1, L.look));
  const sniff = o.sniff ? (Math.sin(t * 9) * .05 + .35) : 0; L.head.rotation.x += ((o.headPitch || 0) + sniff - L.head.rotation.x) * Math.min(1, dt * 5);
  // ears / fins: idle flick + random twitch
  L.twitch -= dt; if (L.twitch < 0) { L.twitch = 1.5 + Math.random() * 4; L.tw = .5; }
  L.tw = Math.max(0, (L.tw || 0) - dt * 3);
  L.ears.forEach((e, i) => { e.rotation.x = Math.sin(t * 3 + i) * .06 + (i === 0 ? L.tw * .6 : 0) + (o.alert ? -.25 : 0); if (L.sp === 'rillfin') e.rotation.y = Math.sin(t * 4 + i * 3) * .25; else if (L.sp === 'veilwing' && i >= L.ears.length - 2) e.rotation.z = (i % 2 ? -1 : 1) * (Math.sin(t * 7 + i) * .35 + .1); });
  // tail: each joint is a damped spring chasing (gait sway + turn drag) — reacts to turns and stops with overshoot
  const yawRate = o.yawRate || 0; const k = 60, d = 9;
  L.tail.forEach((sg, i) => { const target = Math.sin(L.tph * (L.wiggle ? 1 : .5) - i * .7) * (L.wiggle ? .35 : .18) * (.4 + mv) - yawRate * .12 + (o.wag ? Math.sin(t * 14) * .5 : 0);
    sg.v += ((target - sg.a) * k - sg.v * d) * dt; sg.a += sg.v * dt; sg.g.rotation.y = sg.a;
    const lift = L.sp === 'mosskit' ? .35 + i * .05 : L.sp === 'cinderling' ? .06 : 0; sg.bv += ((lift - mv * .05 - sg.b) * k - sg.bv * d) * dt; sg.b += sg.bv * dt; sg.g.rotation.x = -sg.b; });
  if (L.flame) { const f = .8 + Math.sin(t * 23) * .12 + Math.sin(t * 37) * .08; L.flame.scale.set(f, f * (1.1 + Math.sin(t * 17) * .15), f); }
  if (L.crystals) { const p = .9 + Math.sin(t * 1.7) * .1; L.crystals.scale.setScalar(p > .99 ? 1 : p * .05 + .95); }
}

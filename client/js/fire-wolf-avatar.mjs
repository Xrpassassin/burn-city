// Fire Wolf avatars: procedural, original low-poly wolves (no third-party assets).
//  - 'fire-wolf'        Mini Shini's obsidian-circuit Firekeeper wolf: faceted obsidian armor, charcoal hooded
//                       cloak with molten-amber circuit seams, ember eyes, drifting embers.
//  - 'firekeeper-wolf'  The Firekeeper wolf: warm charcoal-russet wolf in ember-red Keeper robes with gold trim,
//                       a flame-lit cowl and a small flame crown.
//  - 'mini-shini'       Same obsidian-circuit wolf, used for the in-city Mini Shini NPC.
// Built as an upright wolf on the same ~2 m scale as the other player bodies, facing -Z like the City mounts.
// The handle matches mountDefaultPlayerAvatar (ready, update, setLod, setVisible, dispose).
import * as THREE from 'three';

export const WOLF_MODELS = Object.freeze(['fire-wolf', 'firekeeper-wolf']);
export const isWolfModel = id => WOLF_MODELS.includes(id);

const PALETTES = {
  obsidian: { fur: 0x14141a, armor: 0x0b0b10, armorHi: 0x1d1d26, muzzle: 0x1a1a22, cloak: 0x1c1c22, trim: 0xff8c1a, seam: 0xff6a00, eye: 0xffa040, inner: 0x2a1208, metal: .72, rough: .3 },
  keeper: { fur: 0x3a2c26, armor: 0x7a1f14, armorHi: 0x9c2e1c, muzzle: 0x4a3830, cloak: 0x6e1c12, trim: 0xe0b050, seam: 0xffa53a, eye: 0xffc25a, inner: 0x5a2a1a, metal: .25, rough: .62 }
};

function emberTexture() {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return null;
  cv.width = cv.height = 32; const g = cv.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,220,150,1)'); grd.addColorStop(.35, 'rgba(255,130,30,.8)'); grd.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Builds the wolf. Returns { root, parts } where parts are the animated pivots.
export function buildFireWolf(variant = 'fire-wolf', { lite = false } = {}) {
  const P = PALETTES[variant === 'firekeeper-wolf' ? 'keeper' : 'obsidian'];
  const keeper = variant === 'firekeeper-wolf';
  const geos = [], mats = [];
  const G = g => { geos.push(g); return g; };
  const mat = o => { const m = new THREE.MeshStandardMaterial({ flatShading: true, ...o }); mats.push(m); return m; };
  const fur = mat({ color: P.fur, metalness: keeper ? .05 : .45, roughness: keeper ? .85 : .42 });
  const armor = mat({ color: P.armor, metalness: P.metal, roughness: P.rough });
  const armorHi = mat({ color: P.armorHi, metalness: P.metal, roughness: P.rough + .05 });
  const muzzleM = mat({ color: P.muzzle, metalness: keeper ? .05 : .5, roughness: .5 });
  const cloakM = mat({ color: P.cloak, metalness: .08, roughness: .9, side: THREE.DoubleSide });
  const trimM = mat({ color: P.trim, metalness: .6, roughness: .35 });
  const seam = new THREE.MeshBasicMaterial({ color: P.seam, toneMapped: false }); mats.push(seam);
  const eyeM = new THREE.MeshBasicMaterial({ color: P.eye, toneMapped: false }); mats.push(eyeM);
  const noseM = mat({ color: 0x050507, metalness: .4, roughness: .3 });
  const innerM = mat({ color: P.inner, roughness: .8 });

  const mesh = (geo, m, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(G(geo), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const facet = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
  const seamLine = (parent, x, y, z, len, axis = 'y', thick = .018) => {
    const g = axis === 'y' ? box(thick, len, thick) : axis === 'x' ? box(len, thick, thick) : box(thick, thick, len);
    return mesh(g, seam, parent, x, y, z);
  };

  const root = new THREE.Group(); root.name = 'fire-wolf-avatar';
  const body = new THREE.Group(); body.name = 'fire-wolf-body'; root.add(body);

  // ---- legs (digitigrade: thigh, shin angled back, paw) ----
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * .15, .98, 0); body.add(hip);
    mesh(facet(.13), fur, hip, 0, -.2, 0, 1, 1.7, 1.05);
    if (!keeper) mesh(box(.2, .2, .05), armorHi, hip, 0, -.2, -.12);
    const knee = new THREE.Group(); knee.position.set(0, -.42, .02); hip.add(knee);
    const shin = mesh(facet(.1), fur, knee, 0, -.2, .05, 1, 1.9, 1); shin.rotation.x = .28;
    if (!keeper) { mesh(box(.16, .26, .05), armor, knee, 0, -.2, -.07); seamLine(knee, 0, -.2, -.1, .2); }
    const paw = mesh(box(.17, .09, .27), keeper ? fur : armor, knee, 0, -.44, -.07);
    for (const t of [-1, 0, 1]) mesh(facet(.035, 0), keeper ? trimM : seam, paw, t * .05, -.01, -.13);
    legs.push({ hip, knee });
  }

  // ---- torso + armor ----
  const torso = new THREE.Group(); torso.position.set(0, .98, 0); body.add(torso);
  mesh(facet(.27), fur, torso, 0, .3, 0, 1, 1.25, .8);
  // chest plate and belly plates
  const chest = mesh(facet(.24, 0), armor, torso, 0, .36, -.12, 1.05, 1.05, .55);
  mesh(box(.3, .16, .06), armorHi, torso, 0, .12, -.17);
  // circuit seams: a central spine line with branching traces
  seamLine(torso, 0, .34, -.255, .34);
  seamLine(torso, 0, .47, -.25, .2, 'x');
  seamLine(torso, -.1, .27, -.245, .12, 'x'); seamLine(torso, .1, .27, -.245, .12, 'x');
  seamLine(torso, -.07, .2, -.24, .1); seamLine(torso, .07, .2, -.24, .1);
  const core = mesh(new THREE.OctahedronGeometry(.055, 0), eyeM, torso, 0, .36, -.27);
  if (keeper) { // gold Keeper trim across the robe chest
    mesh(box(.42, .035, .03), trimM, torso, 0, .52, -.2);
    mesh(box(.34, .03, .03), trimM, torso, 0, .08, -.2);
  }
  // belt
  mesh(new THREE.CylinderGeometry(.25, .26, .07, 8), keeper ? trimM : armorHi, torso, 0, .02, 0, 1, 1, .82);
  mesh(new THREE.OctahedronGeometry(.045, 0), keeper ? seam : eyeM, torso, 0, .02, -.21);

  // ---- shoulders + arms ----
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * .33, 1.5, 0); body.add(sh);
    const pad = mesh(facet(.15, 0), armor, sh, s * .03, .02, 0, 1.15, .8, 1.05);
    if (!keeper) { // angular obsidian spikes on the pauldrons
      const sp = mesh(new THREE.ConeGeometry(.05, .2, 4), armorHi, sh, s * .12, .1, 0); sp.rotation.z = -s * .6;
      seamLine(sh, s * .03, .02, -.13, .16, 'x', .014);
    } else mesh(box(.2, .03, .2), trimM, sh, s * .03, .08, 0);
    mesh(facet(.09), fur, sh, s * .02, -.2, 0, 1, 1.9, 1);
    const elbow = new THREE.Group(); elbow.position.set(s * .03, -.38, 0); sh.add(elbow);
    mesh(facet(.08), keeper ? fur : armorHi, elbow, 0, -.16, -.01, 1, 1.8, 1);
    if (!keeper) seamLine(elbow, 0, -.16, -.085, .22, 'y', .014);
    const hand = mesh(facet(.085, 0), fur, elbow, 0, -.34, -.03, 1, .9, 1.2);
    for (const t of [-1, 0, 1]) { const claw = mesh(new THREE.ConeGeometry(.014, .07, 4), keeper ? trimM : seam, hand, t * .04, -.05, -.09); claw.rotation.x = -1.9; }
    arms.push({ sh, elbow });
  }

  // ---- neck + head ----
  mesh(new THREE.CylinderGeometry(.12, .16, .16, 7), fur, body, 0, 1.6, -.01);
  const head = new THREE.Group(); head.position.set(0, 1.76, -.02); body.add(head);
  mesh(facet(.2, 0), fur, head, 0, .02, 0, 1.05, .95, 1.05);
  // brow plates
  for (const s of [-1, 1]) { const br = mesh(box(.13, .035, .08), keeper ? fur : armor, head, s * .085, .1, -.15); br.rotation.z = -s * .25; }
  // muzzle
  const muz = mesh(facet(.11, 0), muzzleM, head, 0, -.06, -.2, .95, .75, 1.45);
  mesh(box(.07, .045, .04), noseM, head, 0, -.03, -.35);
  mesh(box(.1, .012, .02), innerM, head, 0, -.11, -.31); // mouth line
  for (const s of [-1, 1]) { const fang = mesh(new THREE.ConeGeometry(.012, .045, 4), trimM, head, s * .04, -.13, -.29); fang.rotation.x = Math.PI; }
  // cheek fur facets
  for (const s of [-1, 1]) { const ck = mesh(new THREE.ConeGeometry(.07, .16, 4), fur, head, s * .19, -.05, .02); ck.rotation.z = s * 1.9; }
  // eyes with glow
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.OctahedronGeometry(.036, 0), eyeM, head, s * .085, .035, -.175, 1.3, .7, .6); eyes.push(e);
  }
  // ears
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(s * .12, .17, .02); head.add(ear);
    const outer = mesh(new THREE.ConeGeometry(.075, .26, 4), keeper ? fur : armor, ear, 0, .12, 0); outer.rotation.y = Math.PI / 4;
    const inner = mesh(new THREE.ConeGeometry(.04, .17, 4), keeper ? innerM : seam, ear, 0, .11, -.025); inner.rotation.y = Math.PI / 4;
    ear.rotation.z = -s * .18; ears.push(ear);
  }
  // circuit traces on the forehead
  seamLine(head, 0, .12, -.19, .1, 'y', .012);
  seamLine(head, 0, .16, -.17, .12, 'x', .012);
  if (keeper) { // small flame crown
    for (const [x, h] of [[-.08, .1], [0, .15], [.08, .1]]) { const f = mesh(new THREE.ConeGeometry(.035, h, 5), seam, head, x, .2 + h / 2, -.02); f.rotation.z = -x * 2; }
    mesh(new THREE.TorusGeometry(.17, .014, 4, 12), trimM, head, 0, .17, 0).rotation.x = Math.PI / 2;
  }

  // ---- hooded cloak ----
  const cloak = new THREE.Group(); cloak.position.set(0, 1.56, .1); body.add(cloak);
  const cape = mesh(new THREE.CylinderGeometry(.2, .46, 1.25, 9, 1, true, Math.PI * .18, Math.PI * 1.64), cloakM, cloak, 0, -.6, .06);
  cape.rotation.y = Math.PI;
  // hem trim
  const hem = mesh(new THREE.CylinderGeometry(.455, .465, .035, 9, 1, true, Math.PI * .18, Math.PI * 1.64), keeper ? trimM : seam, cloak, 0, -1.21, .06);
  hem.rotation.y = Math.PI;
  // cloak circuit seams running down the back
  for (const s of [-1, 1]) { const ln = seamLine(cloak, s * .16, -.62, .3, .95, 'y', .014); ln.rotation.x = -.2; }
  const back = seamLine(cloak, 0, -.5, .34, .16, 'x', .014);
  seamLine(cloak, 0, -.75, .36, .4, 'y', .014);
  // hood resting behind the head
  const hood = mesh(new THREE.SphereGeometry(.27, 8, 6, 0, Math.PI * 2, 0, Math.PI * .62), cloakM, body, 0, 1.74, .1, 1.05, 1, 1.1);
  hood.rotation.x = .55;
  const hoodRim = mesh(new THREE.TorusGeometry(.25, .016, 4, 12, Math.PI * 1.3), keeper ? trimM : seam, body, 0, 1.8, .02);
  hoodRim.rotation.x = .35; hoodRim.rotation.z = Math.PI * .85;

  // ---- tail ----
  const tail = new THREE.Group(); tail.position.set(0, 1.0, .2); body.add(tail);
  const t1 = mesh(facet(.1), fur, tail, 0, -.08, .16, 1, 1, 2.2); t1.rotation.x = .5;
  const t2 = mesh(facet(.085), keeper ? fur : armorHi, tail, 0, -.2, .36, 1, 1, 1.8); t2.rotation.x = .9;
  mesh(facet(.06), keeper ? seam : seam, tail, 0, -.3, .5);

  // ---- drifting embers ----
  const N = lite ? 14 : 28;
  const pos = new Float32Array(N * 3), seed = [];
  for (let i = 0; i < N; i++) { seed.push({ a: Math.random() * 6.283, r: .35 + Math.random() * .45, y: Math.random(), sp: .12 + Math.random() * .18 }); }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geos.push(eg);
  const em = new THREE.PointsMaterial({ color: keeper ? 0xffb347 : 0xff8c1a, size: .07, map: emberTexture(), transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  mats.push(em); if (em.map) mats.push(em.map);
  const embers = new THREE.Points(eg, em); embers.name = 'fire-wolf-embers'; embers.frustumCulled = false; root.add(embers);

  root.userData.wolfParts = { body, torso, head, legs, arms, tail, cloak, eyes, core, ears, embers, pos, seed, geos, mats };
  return root;
}

export function disposeFireWolf(root) {
  const p = root?.userData?.wolfParts; if (!p) return;
  for (const g of p.geos) g.dispose();
  for (const m of p.mats) m.dispose();
}

// Animate one wolf root. t accumulates seconds; state is Idle/Walk/Run/Sprint/Air/Sit...
export function animateFireWolf(root, dt, state = 'Idle', speed, clock) {
  const p = root?.userData?.wolfParts; if (!p) return;
  const t = clock;
  const moving = ['Walk', 'Run', 'Sprint'].includes(state);
  const run = state === 'Run' || state === 'Sprint';
  const air = state === 'Air' || state === 'Jump';
  const sit = state === 'Sit' || state === 'Ride';
  const amp = moving ? (run ? 1 : .7) : 0;
  const stride = run ? 11 : 8;
  p.phase = (p.phase || 0) + dt * (moving ? stride : 0);
  const ph = p.phase;
  p.legs.forEach(({ hip, knee }, i) => {
    const s = i === 0 ? 1 : -1, sw = Math.sin(ph) * s;
    hip.rotation.x = air ? -.5 : sit ? -1.3 : sw * .65 * amp;
    knee.rotation.x = air ? .8 : sit ? 1.5 : Math.max(0, -sw) * .8 * amp + (moving ? .08 : 0);
  });
  p.arms.forEach(({ sh, elbow }, i) => {
    const s = i === 0 ? -1 : 1, sw = Math.sin(ph) * s;
    sh.rotation.x += ((air ? -1.2 : sw * .5 * amp) - sh.rotation.x) * Math.min(1, dt * 10);
    sh.rotation.z = (i === 0 ? -1 : 1) * (.08 + .03 * Math.sin(t * 1.6));
    elbow.rotation.x = -.25 - .2 * amp;
  });
  // breathing + stride bob
  const breath = Math.sin(t * 1.7);
  p.body.position.y = (moving ? Math.abs(Math.cos(ph)) * .05 * amp : breath * .012) + (air ? .05 : 0) - (sit ? .45 : 0);
  p.torso.scale.set(1 + breath * .012, 1 + breath * .018, 1 + breath * .015);
  p.body.rotation.x = moving ? .06 * amp : 0;
  p.head.rotation.y = moving ? 0 : Math.sin(t * .45) * .18;
  p.head.rotation.x = moving ? -.04 : Math.sin(t * .9) * .03;
  p.ears.forEach((e, i) => { e.rotation.x = Math.sin(t * 2.3 + i * 1.7) * .05; });
  p.tail.rotation.y = Math.sin(t * (moving ? 5 : 1.4)) * (moving ? .35 : .22);
  p.tail.rotation.x = moving ? -.35 * amp : -.05 + breath * .04;
  p.cloak.rotation.x = (moving ? .12 + .1 * amp : .02) + Math.sin(t * 1.3) * .02 + (run ? .12 : 0);
  // glow pulse
  const pulse = .5 + .5 * Math.sin(t * 2.4);
  p.core.scale.setScalar(.9 + pulse * .3);
  for (const e of p.eyes) e.scale.set(1.3, .7 + pulse * .08, .6);
  // embers drift upward and recycle
  const { pos, seed } = p;
  for (let i = 0; i < seed.length; i++) {
    const s = seed[i]; s.y += dt * s.sp; if (s.y > 1) s.y -= 1;
    const a = s.a + t * .25 + s.y * 2;
    pos[i * 3] = Math.cos(a) * s.r * (1 - s.y * .3);
    pos[i * 3 + 1] = .15 + s.y * 2.3;
    pos[i * 3 + 2] = Math.sin(a) * s.r * (1 - s.y * .3);
  }
  p.embers.geometry.attributes.position.needsUpdate = true;
  p.embers.material.opacity = .65 + pulse * .3;
}

export function mountFireWolf(root, { model = 'fire-wolf', height = 2, yaw = 0, offset = [0, 0, 0], seated = false, lod = false, fallback } = {}) {
  const visual = buildFireWolf(model, { lite: !!lod });
  visual.position.fromArray(offset);
  visual.scale.setScalar(height / 2);
  visual.rotation.y = yaw;
  root.add(visual);
  let hidden = false, disposed = false, clock = Math.random() * 10, far = !!lod;
  fallback?.(false);
  const handle = {
    model,
    ready: true,
    update(dt, state = 'Idle', speed) {
      if (disposed) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
      clock += step;
      animateFireWolf(visual, step, seated ? 'Sit' : state, speed, clock);
    },
    setLod(useFar) { far = !!useFar; visual.userData.wolfParts.embers.visible = !far; },
    setSeated(on) { seated = Boolean(on); },
    setVisible(show) { hidden = !show; visual.visible = !hidden; fallback?.(false); },
    dispose() {
      if (disposed) return; disposed = true;
      root.remove(visual); disposeFireWolf(visual); fallback?.(true);
    }
  };
  handle.update(0, 'Idle', 0);
  return handle;
}

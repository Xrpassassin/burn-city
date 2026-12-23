// Ground Conquest weapon FX (Dec 10, 2026; Derrik: "I'd like different weapon animations"). Every weapon type has its own
// look: travelling blaster bolts (blue for your side, red for the enemy, Star Wars style), a fast heavy-repeater stream, a
// sniper streak that lingers, shotgun pellet fans, fat plasma pistol/lancer bolts, arcing Vorr acid globs and rockets with a
// smoke trail; plus per-weapon muzzle flashes, impact sparks (hits) and dust puffs (misses), and a recoil profile (gun kick,
// muzzle lift, recovery time, camera kick) that conquest.mjs applies to the player and AI rigs.
// Budget: 2 draws total (bolts + flashes), ONE shader program (both use the same additive MeshBasicMaterial + a 32x32 glow
// texture made in code), everything pooled in fixed InstancedMeshes; no lights, no per-shot allocations after boot.
import * as THREE from 'three';

// gun model (K.GUNS / sidearms) -> FX type
export const FX_OF_GUN = Object.freeze({ bullpup: 'rifle', sg553: 'rifle', 'heavy-lmg': 'repeater', marksman: 'sniper', 'scatter-shotgun': 'shotgun',
  'plasma-pistol': 'pistol', 'vorr-lancer': 'plasma', 'vorr-spitter': 'acid' });
// speed m/s, len/thick m, flash m, life s of the flash; kick m / lift rad / rec s = gun recoil; cam rad = player camera kick;
// col = fixed colour (null = side colour), pellets/spread for fans, grav m/s² for arcing globs, trail = lingering streak
export const FX = Object.freeze({
  rifle: Object.freeze({ speed: 95, len: 1.7, thick: .07, flash: .42, fl: .05, kick: .07, lift: .09, rec: .12, cam: .006, col: null }),
  repeater: Object.freeze({ speed: 115, len: 1.25, thick: .06, flash: .34, fl: .04, kick: .035, lift: .045, rec: .06, cam: .0035, col: null, shake: .03 }),
  sniper: Object.freeze({ speed: 320, len: 6, thick: .05, flash: .75, fl: .08, kick: .17, lift: .24, rec: .5, cam: .028, col: 0xbff4ff, trail: .45 }),
  shotgun: Object.freeze({ speed: 120, len: .8, thick: .055, flash: .85, fl: .07, kick: .15, lift: .22, rec: .34, cam: .02, col: null, pellets: 6, spread: .06 }),
  pistol: Object.freeze({ speed: 62, len: .75, thick: .15, flash: .5, fl: .06, kick: .05, lift: .2, rec: .17, cam: .008, col: 0xff5cf0 }),
  plasma: Object.freeze({ speed: 72, len: 1.15, thick: .17, flash: .55, fl: .06, kick: .08, lift: .12, rec: .2, cam: .01, col: 0x7dffb0 }),
  acid: Object.freeze({ speed: 34, len: .55, thick: .24, flash: .45, fl: .07, kick: .06, lift: .07, rec: .11, cam: .005, col: 0xb4ff3a, grav: 9 }),
  rocket: Object.freeze({ speed: 40, len: 1, thick: .26, flash: 1.2, fl: .12, kick: .26, lift: .3, rec: .6, cam: .045, col: 0xffa040, smoke: true }),
});
export const SIDE_BOLT = Object.freeze({ p: 0x55b4ff, e: 0xff4636 });
export const fxOf = gunId => FX_OF_GUN[gunId] || 'rifle';

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// two crossed planes along +Z (z 0..1): the bolt's head sits at the origin, its tail along +Z (pointed back at the shooter)
function boltGeometry() {
  const a = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, .5), b = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0, .5);
  const g = new THREE.BufferGeometry(), pos = [], uv = [];
  for (const s of [a, b]) { const ni = s.index.array; for (const i of ni) { pos.push(s.attributes.position.getX(i), s.attributes.position.getY(i), s.attributes.position.getZ(i)); uv.push(s.attributes.uv.getX(i), s.attributes.uv.getY(i)); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// three crossed quads round the origin (reads as a soft star/puff from any angle)
function flashGeometry() {
  const g = new THREE.BufferGeometry(), pos = [], uv = [];
  for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) { const p = new THREE.PlaneGeometry(1, 1).rotateX(rx).rotateY(ry); for (const i of p.index.array) { pos.push(p.attributes.position.getX(i), p.attributes.position.getY(i), p.attributes.position.getZ(i)); uv.push(p.attributes.uv.getX(i), p.attributes.uv.getY(i)); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}

// createWeaponFx(scene, { lowTier }) -> { fire(type, side, from, to, hit), update(dt), profile(type), stats() }
export function createWeaponFx(scene, { lowTier = false } = {}) {
  const NB = lowTier ? 56 : 110, NF = lowTier ? 48 : 96;
  const mat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide });
  const boltIM = new THREE.InstancedMesh(boltGeometry(), mat, NB * 2), flashIM = new THREE.InstancedMesh(flashGeometry(), mat, NF);
  for (const im of [boltIM, flashIM]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; im.renderOrder = 5; }
  boltIM.name = 'cq_fx_bolts'; flashIM.name = 'cq_fx_flashes'; scene.add(boltIM, flashIM);
  // pools (plain objects reused forever)
  const bolts = Array.from({ length: NB }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, life: 0, fx: FX.rifle, col: new THREE.Color(), hit: false, beam: false, from: new THREE.Vector3(), smokeT: 0 }));
  const flashes = Array.from({ length: NF }, () => ({ on: false, p: new THREE.Vector3(), t: 0, life: 0, size: 1, grow: 0, col: new THREE.Color(), spin: 0 }));
  let bi = 0, fi = 0, fired = 0;
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), D = new THREE.Vector3(), C = new THREE.Color(), W = new THREE.Color(1, 1, 1), E = new THREE.Euler();
  function flash(p, size, life, col, grow = 0) { const f = flashes[fi++ % NF]; f.on = true; f.p.copy(p); f.t = 0; f.life = life; f.size = size; f.grow = grow; f.col.set(col); f.spin = Math.random() * 6.28; return f; }
  function bolt(fx, col, from, to, hit, beam = false) {
    const b = bolts[bi++ % NB]; b.on = true; b.fx = fx; b.col.set(col); b.hit = hit; b.beam = beam; b.t = 0; b.from.copy(from); b.end.copy(to); b.p.copy(from); b.smokeT = 0;
    const dist = Math.max(.5, from.distanceTo(to));
    if (beam) { b.life = fx.trail; return b; }
    b.life = Math.min(1.6, dist / fx.speed);
    b.v.subVectors(to, from).divideScalar(b.life);
    if (fx.grav) b.v.y += .5 * fx.grav * b.life;   // arc: leave high, land on the end point
    return b;
  }
  const from2 = new THREE.Vector3(), to2 = new THREE.Vector3();
  return {
    profile: type => FX[type] || FX.rifle,
    // one shot: type = FX key, side 'p'|'e', from = muzzle, to = where the shot ends (target body on a hit, past it on a miss)
    fire(type, side, from, to, hit, flashK = 1) {
      const fx = FX[type] || FX.rifle, col = fx.col ?? SIDE_BOLT[side] ?? SIDE_BOLT.e; fired++;
      flash(from, fx.flash * flashK * (.85 + Math.random() * .3), fx.fl, col); flash(from, fx.flash * flashK * .45, fx.fl * .8, 0xffffff);
      const n = fx.pellets || 1;
      for (let i = 0; i < n; i++) {
        to2.copy(to);
        if (n > 1) { const d = from.distanceTo(to); to2.x += (Math.random() - .5) * fx.spread * 2 * d; to2.y += (Math.random() - .5) * fx.spread * d; to2.z += (Math.random() - .5) * fx.spread * 2 * d; }
        bolt(fx, col, from, to2, hit && i === 0);
      }
      if (fx.trail) bolt(fx, col, from2.copy(from), to, false, true);
    },
    update(dt) {
      let nb = 0, nf = 0;
      for (const b of bolts) {
        if (!b.on) continue; b.t += dt;
        if (b.t >= b.life) { b.on = false;
          if (b.beam) continue;
          const fx = b.fx;
          if (fx.smoke) { flash(b.end, 3.4, .45, 0xff8a30, 2.5); flash(b.end, 1.6, .3, 0xffffff); flash(b.end, 4.5, .9, 0x3a2a20, 1.5); }
          else if (b.hit) { flash(b.end, .55, .12, b.col); flash(b.end, .3, .08, 0xffffff); }
          else flash(b.end, fx.grav ? .9 : .5, fx.grav ? .5 : .22, fx.grav ? 0x6aa020 : 0x8a6a4a, 1.2);
          continue; }
        const fx = b.fx;
        if (b.beam) {   // lingering sniper streak from muzzle to end, fading
          const k = 1 - b.t / b.life; D.subVectors(b.from, b.end); const L = D.length(); if (L < .01) continue;
          Qt.setFromUnitVectors(Z, D.divideScalar(L)); M.compose(b.end, Qt, S.set(fx.thick * .8, fx.thick * .8, L));
          boltIM.setMatrixAt(nb, M); boltIM.setColorAt(nb++, C.copy(b.col).multiplyScalar(.35 * k)); continue; }
        b.p.copy(b.from).addScaledVector(b.v, b.t); if (fx.grav) b.p.y -= .5 * fx.grav * b.t * b.t;
        D.copy(b.v); if (fx.grav) D.y -= fx.grav * b.t; D.normalize().negate();
        const L = Math.min(fx.len, b.p.distanceTo(b.from) + .05);
        Qt.setFromUnitVectors(Z, D);
        M.compose(b.p, Qt, S.set(fx.thick * 2.6, fx.thick * 2.6, L)); boltIM.setMatrixAt(nb, M); boltIM.setColorAt(nb++, C.copy(b.col).multiplyScalar(.9));   // glow
        M.compose(b.p, Qt, S.set(fx.thick, fx.thick, L * .92)); boltIM.setMatrixAt(nb, M); boltIM.setColorAt(nb++, C.copy(b.col).lerp(W, .7));               // hot core
        if (fx.smoke && (b.smokeT -= dt) <= 0) { b.smokeT = .03; flash(b.p, .5, .5, 0x4a3c34, 2); }
      }
      for (const f of flashes) {
        if (!f.on) continue; f.t += dt; if (f.t >= f.life) { f.on = false; continue; }
        const k = f.t / f.life, s = f.size * (f.grow ? 1 + f.grow * k : 1 - k * .6);
        E.set(f.spin, f.spin * 1.7, 0); Qt.setFromEuler(E); M.compose(f.p, Qt, S.set(s, s, s));
        flashIM.setMatrixAt(nf, M); flashIM.setColorAt(nf++, C.copy(f.col).multiplyScalar(1 - k));
      }
      boltIM.count = nb; flashIM.count = nf;
      if (nb) { boltIM.instanceMatrix.needsUpdate = true; boltIM.instanceColor.needsUpdate = true; }
      if (nf) { flashIM.instanceMatrix.needsUpdate = true; flashIM.instanceColor.needsUpdate = true; }
    },
    // grenade blast (Halo combat): fireball, white core, dust ring and lingering smoke from the same flash pool (0 extra draws)
    explode(p, r = 6) { const k = r / 6; flash(p, 4.2 * k, .5, 0xff7a24, 2.2); flash(p, 2.2 * k, .22, 0xffffff, 1); flash(p, 5.5 * k, 1.1, 0x3a2e26, 1.6); from2.copy(p); from2.y += .6; flash(from2, 3 * k, .7, 0xffb04a, 1.4); },
    // one-frame glow (a live grenade's blinking light)
    blip(p, size, col) { flash(p, size, .045, col); },
    stats: () => ({ fired, bolts: bolts.filter(b => b.on).length, flashes: flashes.filter(f => f.on).length }),
    meshes: [boltIM, flashIM],
  };
}

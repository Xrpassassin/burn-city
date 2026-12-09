// Visible outfitting (Galaxy on Fire 2 feel): engine plume coloured by the fitted booster, a shimmering shield shell when a
// shield generator Mk II+ or a shield capacitor is fitted (flares when the shield takes a hit), and mining drones orbiting
// the hull for a drone bay. Shared by open-space flight (pilot-game.mjs) and the outfitting bay's 3D preview
// (gof-hangar.mjs, its own small renderer). No lights; 3 programs (basic additive, basic instanced, shield shell), warmed
// with compileAsync by the caller before first use. Group space: nose −Z, centred on the hull.
import { ENGINE_GLOW, coreTier } from './gof-hangar-core.mjs';

const SHIELD_VS = `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`;
const SHIELD_FS = `uniform float uTime; uniform float uAlpha; uniform float uHit; uniform vec3 uColor;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ float rim = pow(1.0 - abs(dot(vN, vV)), 2.2);
 float bands = 0.5 + 0.5 * sin(vP.z * 9.0 - uTime * 2.4 + sin(vP.x * 7.0 + uTime) * 1.3);
 float hex = 0.5 + 0.5 * sin(vP.x * 24.0) * sin(vP.y * 24.0 + uTime * 0.7);
 float a = (rim * (0.55 + 0.45 * bands) + hex * rim * 0.25) * uAlpha + uHit * (0.25 + rim);
 gl_FragColor = vec4(uColor * (1.0 + uHit * 1.5), clamp(a, 0.0, 1.0)); }`;

export function createShipFx({ THREE, layer = 0, lowTier = false }) {
  const group = new THREE.Group(); group.name = 'gof_hangar_fx';
  const add = new THREE.MeshBasicMaterial({ color: ENGINE_GLOW[0], vertexColors: true, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  // plume: a cone pointing +Z (behind the ship), base at the nozzle; vertex colour fades to black at the tip (additive = fade)
  const cone = new THREE.ConeGeometry(1, 1, lowTier ? 8 : 12, 1, true); cone.rotateX(Math.PI / 2); cone.translate(0, 0, .5);
  const tint = geo => { const pos = geo.attributes.position, c = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const k = geo === cone ? Math.max(0, 1 - pos.getZ(i)) ** 1.5 : 1; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  tint(cone);
  const plume = new THREE.Mesh(cone, add); plume.name = 'gof_plume';
  const core = new THREE.Mesh(tint(new THREE.SphereGeometry(1, 8, 6)), add); core.name = 'gof_plume_core';
  const shieldMat = new THREE.ShaderMaterial({ vertexShader: SHIELD_VS, fragmentShader: SHIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: .5 }, uHit: { value: 0 }, uColor: { value: new THREE.Color(0x6fd8ff) } } });
  shieldMat.customProgramCacheKey = () => 'gof-shield-shell';
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, lowTier ? 2 : 3), shieldMat); shell.name = 'gof_shield';
  const droneMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false, fog: false });
  const drones = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), droneMat, 4); drones.name = 'gof_drones';
  drones.instanceMatrix.setUsage(THREE.DynamicDrawUsage); drones.frustumCulled = false; drones.count = 0;
  group.add(plume, core, shell, drones);
  group.traverse(o => { o.layers.set(layer); o.frustumCulled = false; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let len = 14, droneN = 0, shieldOn = false, hit = 0, lastShield = null, t = 0, glow = ENGINE_GLOW[0], boostK = 1;
  const api = {
    group,
    // fit = { boost: itemId|null, shieldItem: itemId|null, shieldTier (capacitor 0–4), drones (0–4), length (m) }
    set(fit = {}) {
      len = Math.max(6, +fit.length || 14);
      const bt = coreTier(fit.boost), st = coreTier(fit.shieldItem);
      glow = ENGINE_GLOW[bt] ?? ENGINE_GLOW[0]; add.color.setHex(glow); boostK = 1 + bt * .22;
      shieldOn = st >= 2 || (fit.shieldTier || 0) > 0;
      const tier = Math.max(st - 1, fit.shieldTier || 0);
      shieldMat.uniforms.uColor.value.setHex(tier >= 4 ? 0xc58cff : tier >= 3 ? 0x5ab8ff : 0x6fe0b0);
      shieldMat.uniforms.uAlpha.value = .16 + .07 * tier;
      droneN = Math.min(4, fit.drones | 0); drones.count = droneN;
      shell.scale.set(len * .42, len * .28, len * .62);
      return api;
    },
    // speed01 0..1 (cruise → boost), shieldNow = current shield points (a drop flares the shell)
    frame(dt, speed01 = .3, shieldNow = null) {
      t += dt;
      const flick = .9 + .1 * Math.sin(t * 37) * Math.sin(t * 23);
      const L = len * (.18 + .5 * Math.max(0, Math.min(1.4, speed01)) * boostK) * flick, r = len * .06;
      plume.scale.set(r, r, L); plume.position.set(0, 0, len * .46);
      core.scale.setScalar(r * 1.25 * flick); core.position.set(0, 0, len * .47);
      if (shieldNow != null && lastShield != null && shieldNow < lastShield - .01) hit = 1;
      lastShield = shieldNow; hit = Math.max(0, hit - dt * 2.2);
      shell.visible = shieldOn || hit > 0;
      shieldMat.uniforms.uTime.value = t; shieldMat.uniforms.uHit.value = hit;
      for (let i = 0; i < droneN; i++) {
        const a = t * (.9 + i * .07) + i * Math.PI * 2 / droneN;
        p.set(Math.cos(a) * len * .7, Math.sin(a * 1.7) * len * .18 + len * .12, Math.sin(a) * len * .7);
        m4.compose(p, q.setFromAxisAngle(s.set(0, 1, 0), a * 2), s.setScalar(len * .045)); drones.setMatrixAt(i, m4);
      }
      if (droneN) drones.instanceMatrix.needsUpdate = true;
    },
    // all parts visible for a warm compile, then the caller hides what it does not need
    warmAll() { plume.visible = core.visible = shell.visible = true; drones.count = 1; return group; },
    stats: () => ({ glow: '#' + glow.toString(16).padStart(6, '0'), shield: shell.visible, shieldOn, drones: droneN, plume: +plume.scale.z.toFixed(2), len }),
    dispose() { group.traverse(o => { o.geometry?.dispose?.(); }); add.dispose(); shieldMat.dispose(); droneMat.dispose(); },
  };
  return api;
}

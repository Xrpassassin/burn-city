// Cosmetic ground shield (Halo-style shimmer on a shield hit): for a short moment, render the existing animated surface again.
// Kill switch ?shieldlook=0 (conquest.mjs). Test hook window.__conquestShieldSkin() with ?conquesttest=1.
// No expanded geometry, visibility, damage, or networking changes. Geometry/skeleton are
// borrowed; only the shared glow shader is owned here.
export function createShieldLook(THREE, { reducedMotion = false, testTrace = false } = {}) {
  const strength = { value: 0 }, progress = { value: 0 }, noWave = { value: reducedMotion ? 1 : 0 };
  // Use donor color alpha for the bundled skinned MASK and BLEND meshes.
  // Their base color textures all use the first UV set.
  const donorColor = { value: null }, donorUv = { value: new THREE.Matrix3() };
  const donorCut = { value: 0 }, donorOpacity = { value: 1 };
  const donorBlend = { value: false }, donorTextured = { value: false };
  const material = new THREE.ShaderMaterial({
    name: 'Ground shield look', transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { strength, progress, noWave, donorColor, donorUv, donorCut, donorOpacity, donorBlend, donorTextured },
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      varying vec3 shellN;
      varying vec3 shellView;
      varying float shellY;
      varying vec2 shellUv;
      void main() {
        shellUv = uv;
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        shellN = transformedNormal;
        shellView = -mvPosition.xyz;
        shellY = mvPosition.y;
      }`,
    fragmentShader: `
      uniform float strength;
      uniform float progress;
      uniform float noWave;
      uniform sampler2D donorColor;
      uniform mat3 donorUv;
      uniform float donorCut;
      uniform float donorOpacity;
      uniform bool donorBlend;
      uniform bool donorTextured;
      varying vec3 shellN;
      varying vec3 shellView;
      varying float shellY;
      varying vec2 shellUv;
      void main() {
        float coverage = donorOpacity;
        if (donorTextured) coverage *= texture2D(donorColor, (donorUv * vec3(shellUv, 1.0)).xy).a;
        if (coverage < donorCut) discard;
        float rim = pow(1.0 - abs(dot(normalize(shellN), normalize(shellView))), 2.8);
        float pulse = (0.30 + 0.70 * pow(0.5 + 0.5 * cos(shellY * 13.0 - progress * 12.0), 3.0));
        float alpha = strength * (0.32 * rim + 0.13 * rim * mix(pulse, 0.35, noWave));
        gl_FragColor = vec4(0.25, 0.73, 1.0, alpha * (donorBlend ? coverage : 1.0));
      }`
  });
  const bodies = new WeakMap(), impacts = new WeakMap(), visible = new Set();
  let painted = 0, active = 0;
  // Only the opt-in smoke route records actual draws by actor; a short effect
  // can both start and expire between Playwright's animation-frame polls.
  const renderedByActor = testTrace ? new Map() : null, observed = testTrace ? new Map() : null;
  const life = reducedMotion ? .22 : .34;
  function start() {
    for (const shell of visible) shell.visible = false;
    visible.clear(); painted = 0; active = 0;
  }
  function observe(u, time) {
    if (!u) return null;
    let hit = impacts.get(u);
    if (!u.alive || !(u.shMax > 0) || !Number.isFinite(u.sh)) { impacts.delete(u); observed?.delete(u.id); return null; }
    observed?.set(u.id, u.sh);
    if (!hit) { hit = { value: u.sh, at: -Infinity }; impacts.set(u, hit); }
    if (u.sh < hit.value - .5) hit.at = time;
    hit.value = u.sh;
    return hit;
  }
  function paint(root, hit, time, actorId) {
    const age = time - (hit?.at ?? -Infinity);
    if (!root?.visible || age < 0 || age >= life) return false;
    const sources = [];
    root.traverseVisible(m => {
      if (m.isMesh && !m.userData.groundShield && m.geometry && m.material &&
          (m.material.isMeshStandardMaterial || m.material.isMeshPhysicalMaterial)) sources.push(m);
    });
    if (!sources.length) return false;
    const k = age / life;
    active++;
    for (const source of sources) {
      let shell = bodies.get(source);
      if (!shell) {
        shell = source.isSkinnedMesh ? new THREE.SkinnedMesh(source.geometry, material) : new THREE.Mesh(source.geometry, material);
        if (source.isSkinnedMesh) { shell.bindMode = source.bindMode; shell.bind(source.skeleton, source.bindMatrix); }
        if (source.morphTargetInfluences) shell.morphTargetInfluences = source.morphTargetInfluences;
        shell.name = 'cq_shield_skin';
        shell.userData.groundShield = true;
        shell.layers.mask = source.layers.mask;
        shell.frustumCulled = false; shell.renderOrder = 4;
        shell.onBeforeRender = () => {
          strength.value = shell.userData.strength;
          progress.value = shell.userData.progress;
          const donor = source.material;
          const masked = donor.alphaTest > 0, blended = donor.transparent;
          const map = (masked || blended) && donor.map?.channel === 0 && source.geometry.hasAttribute('uv') ? donor.map : null;
          donorColor.value = map; donorTextured.value = !!map;
          if (map) {
            if (map.matrixAutoUpdate) map.updateMatrix();
            donorUv.value.copy(map.matrix);
          }
          donorOpacity.value = masked || blended ? donor.opacity : 1;
          donorCut.value = masked ? donor.alphaTest : 0;
          donorBlend.value = blended;
          material.uniformsNeedUpdate = true;
          painted++;
          if (renderedByActor) {
            const id = shell.userData.testActorId;
            renderedByActor.set(id, (renderedByActor.get(id) || 0) + 1);
          }
        };
        source.add(shell); bodies.set(source, shell);
      }
      if (renderedByActor) shell.userData.testActorId = actorId;
      shell.visible = true;
      shell.userData.progress = k;
      shell.userData.strength = (1 - k) * (reducedMotion ? .72 : 1);
      visible.add(shell);
    }
    return true;
  }
  return { start, observe, paint, stats: () => ({ painted, active, reducedMotion, ...(renderedByActor ? { renderedByActor: Object.fromEntries(renderedByActor), observed: Object.fromEntries(observed) } : {}) }) };
}

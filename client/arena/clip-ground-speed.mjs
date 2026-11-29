// Ground speed of a looping walk/run clip, measured from its planted feet (shared by Homefront survivors and Arena
// Zombies, NPC walking parts 2-3, Nov 29, 2026). Pure three.js, no rendering: sampled once per clip, cached per unit
// scale (uniform scale only), so zombies of different sizes share one measurement.
const cache = new Map();
// foot / hips node names as GLTFLoader leaves them ('Foot.L' -> FootL, 'foot.l_04' -> footl_04, 'mixamorig:LeftFoot_046')
export const FOOT_RE = /(^|[^a-z])foot[._ ]?[lr](_\d+)?$|(left|right)_?foot(_\d+)?$/i, HIPS_RE = /hips(_\d+)?$/i;

// The clip's ground speed in world units of `model` (metres once fitted): sample the clip on the model, take each foot
// while it is planted (low in its arc and moving backward relative to the hips) and read how far it sweeps back per
// second planted. In-place clips sweep the planted foot back at exactly the speed the body should travel.
// Feet that never lift (IK helpers) are ignored. Returns 0 when there are no feet to read.
export function clipSpeed(THREE, model, clip, samples = 60) {
  const s = Math.abs(model.scale.x) || 1;
  if (cache.has(clip.uuid)) return cache.get(clip.uuid) * s;
  const feet = [], hips = []; model.traverse(n => { if (FOOT_RE.test(n.name)) feet.push(n); else if (HIPS_RE.test(n.name)) hips.push(n); });
  let unit = 0;
  if (feet.length && clip.duration > 0) {
    const mixer = new THREE.AnimationMixer(model), act = mixer.clipAction(clip); act.play();
    const P = new THREE.Vector3(), inv = new THREE.Matrix4(), tracks = feet.map(() => []), dt = clip.duration / samples;
    for (let i = 0; i < samples; i++) {
      mixer.setTime(i * dt); model.updateWorldMatrix(true, true); inv.copy(model.matrixWorld).invert();
      const hz = hips[0] ? P.setFromMatrixPosition(hips[0].matrixWorld).applyMatrix4(inv).z : 0;
      feet.forEach((f, k) => { P.setFromMatrixPosition(f.matrixWorld).applyMatrix4(inv); tracks[k].push({ y: P.y, z: P.z - hz }); });
    }
    act.stop(); mixer.uncacheAction(clip, model); mixer.uncacheRoot(model);
    let sweep = 0, time = 0;
    for (const tr of tracks) {
      const lo = Math.min(...tr.map(p => p.y)), hi = Math.max(...tr.map(p => p.y));
      const zr = Math.max(...tr.map(p => p.z)) - Math.min(...tr.map(p => p.z));
      if (zr < 1e-6 || hi - lo < zr * .05) continue;   // a foot that never lifts is not a foot we can read
      // planted: low in its arc (lower 10 % of its lift; ankles roll a little heel-to-toe) and moving backward
      const cut = lo + (hi - lo) * .1;
      for (let i = 0; i < samples; i++) { const a = tr[i], b = tr[(i + 1) % samples], d = a.z - b.z;
        if (a.y <= cut && b.y <= cut && d > 0 && d < zr * .5) { sweep += d; time += dt; } }
    }
    if (time > 0) unit = Math.abs(sweep / time);   // model-local units per second; × scale below
  }
  cache.set(clip.uuid, unit); return unit * s;
}

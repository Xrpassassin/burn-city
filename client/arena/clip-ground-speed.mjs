// Ground speed of a looping walk/run clip, measured from its planted feet (shared by Homefront survivors and Arena
// Zombies, NPC walking parts 2-3, Nov 29, 2026). Pure three.js, no rendering: sample once per clip, cache.
const cache = new Map();
// The clip's ground speed in the model's world units (metres once fitted): sample the clip on the model, take each foot
// while it is planted (lowest part of its arc) and read how far it sweeps backward relative to the hips per second planted. In-place clips
// sweep the planted foot back at exactly the speed the body should travel. Returns 0 when the rig has no feet to read.
export function clipSpeed(THREE, model, clip, samples = 60) {
  const key = clip.uuid + ':' + model.scale.x.toFixed(5);
  if (cache.has(key)) return cache.get(key);
  const feet = [], hips = []; model.traverse(n => { if (/(^|[^a-z])foot[._ ]?[lr]$|^foot[lr]$|(left|right)_?foot$/i.test(n.name)) feet.push(n); else if (/hips$/i.test(n.name)) hips.push(n); });
  let speed = 0;
  if (feet.length && clip.duration > 0) {
    const mixer = new THREE.AnimationMixer(model), act = mixer.clipAction(clip); act.play();
    const P = new THREE.Vector3(), inv = new THREE.Matrix4(), tracks = feet.map(() => []), dt = clip.duration / samples;
    for (let i = 0; i < samples; i++) {
      mixer.setTime(i * dt); model.updateWorldMatrix(true, true); inv.copy(model.matrixWorld).invert();
      const hz = hips[0] ? P.setFromMatrixPosition(hips[0].matrixWorld).applyMatrix4(inv).z * model.scale.z : 0;
      feet.forEach((f, k) => { P.setFromMatrixPosition(f.matrixWorld).applyMatrix4(inv); tracks[k].push({ y: P.y * model.scale.y, z: P.z * model.scale.z - hz }); });
    }
    act.stop(); mixer.uncacheAction(clip, model); mixer.uncacheRoot(model);
    // each contiguous planted run (foot within 4 % of its lift above its lowest point): how far it swept back / how long
    let sweep = 0, time = 0;
    for (const tr of tracks) {
      const lo = Math.min(...tr.map(p => p.y)), hi = Math.max(...tr.map(p => p.y)), cut = lo + Math.max(.004, (hi - lo) * .04);
      const down = tr.map(p => p.y <= cut); let s0 = down.findIndex(d => !d); if (s0 < 0) continue;
      for (let i = 1, start = -1; i <= samples; i++) { const k = (s0 + i) % samples;
        if (down[k] && start < 0) start = k;
        if (start >= 0 && (!down[k] || i === samples)) { const end = down[k] ? k : (k - 1 + samples) % samples, n = (end - start + samples) % samples;
          if (n > 0) { sweep += tr[start].z - tr[end].z; time += n * dt; } start = -1; } }
    }
    if (time > 0) speed = Math.abs(sweep / time);
  }
  cache.set(key, speed); return speed;
}


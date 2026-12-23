// Local-only ship-wreck scenery. This module has no loot, wallet, inventory or credit hooks.
// Reach grows with an outfitting-bay tractor beam module (gof-hangar-core flyingBonus, re-read once a second).
import { flyingBonus } from './gof-hangar-core.mjs';
export const WRECK_CAP = 12;
export const WRECK_LIFE = 16;
export const TRACTOR_RANGE = 260;
const PULL_SECONDS = .72;
const SPARK_COUNT = 5;
const TAU = 2 * Math.PI;
const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

export function createWreckTractor({ THREE, root, layer }) {
  const wrecks = [], value = new THREE.Vector3();
  let serial = 0, active = null;
  // One additive draw for drift markers, beam and sparks. Preallocate all GPU slots.
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.76, depthWrite:false, toneMapped:false, blending:THREE.AdditiveBlending}),
    WRECK_CAP + 1 + SPARK_COUNT
  );
  mesh.name = 'space_wreck_tractor';
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color());
  mesh.count = 0;
  root.add(mesh);
  const matrix = new THREE.Matrix4(), source = new THREE.Vector3(), end = new THREE.Vector3();
  const midpoint = new THREE.Vector3(), scale = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
  const colour = new THREE.Color();
  let count = 0, range = TRACTOR_RANGE, beamW = .8, rangeAt = -1, clock = 0;
  const reset = () => { wrecks.length = 0; active = null; mesh.count = 0; };
  const put = (p, tint, intensity, matrixFrom = null) => {
    if (!matrixFrom) matrix.makeScale(3.6, 3.6, 3.6).setPosition(p);
    mesh.setMatrixAt(count, matrixFrom || matrix);
    mesh.setColorAt(count++, colour.setHex(tint).multiplyScalar(intensity));
  };
  return {
    mesh, reset,
    add(at) {
      if (!valid(at)) return false;
      if (wrecks.length >= WRECK_CAP) wrecks.shift();
      const a = (++serial * 2.39996323) % TAU;
      wrecks.push({ x:at.x, y:at.y, z:at.z, a, age:0 });
      return true;
    },
    frame(dt, flight) {
      if (!valid(flight)) { reset(); return; }
      dt = Number.isFinite(dt) ? Math.min(.1, Math.max(0,dt)) : 0;
      count = 0; clock += dt;
      if (clock - rangeAt > 1 || rangeAt < 0) { rangeAt = clock; const b = flyingBonus(); range = TRACTOR_RANGE * (b?.tractor || 1); beamW = .8 + .35 * (b?.tractorTier || 0); }
      source.set(flight.x, flight.y - 7, flight.z);
      let nearest = -1, closest = range ** 2;
      for (let i = wrecks.length - 1; i >= 0; i--) {
        const w = wrecks[i];
        w.age += dt;
        if (w.age >= WRECK_LIFE) { wrecks.splice(i,1); continue; }
      }
      for (let i = 0; i < wrecks.length; i++) {
        const w = wrecks[i];
        value.set(w.x + Math.cos(w.a) * (12 + w.age * 7), w.y + Math.sin(w.age * .9 + w.a)*6, w.z + Math.sin(w.a) * (12 + w.age * 7));
        put(value,0x61d9fc, (.65 + .35 * Math.cos(w.age * 5 + w.a)) * Math.min(1, (WRECK_LIFE-w.age)/2));
        const d = source.distanceToSquared(value);
        if (!active && w.age > .4 && d < closest) { closest=d; nearest=i; end.copy(value); }
      }
      if (nearest >= 0) { wrecks.splice(nearest,1); active = { point:end.clone(), at:0 }; }
      if (active) {
        active.at += dt;
        if (active.at >= PULL_SECONDS || source.distanceTo(active.point) > range * 1.3) active = null;
      }
      if (active) {
        const t = active.at / PULL_SECONDS, length = source.distanceTo(active.point);
        if (length > 2) {
          midpoint.copy(source).lerp(active.point,.5);
          matrix.lookAt(source,active.point,up).scale(scale.set(beamW,beamW,length)).setPosition(midpoint);
          put(midpoint,0x4addff,(1-t)*.46,matrix);
        }
        for (let i=0; i<SPARK_COUNT; i++) {
          const u = Math.min(1, Math.max(0, t*1.5 - i*.11));
          if (u <= 0 || u >= 1) continue;
          value.copy(active.point).lerp(source,u);
          value.y += Math.sin(i*2.3+t*9)*Math.sin(u*Math.PI)*3;
          put(value,0x8effff,Math.sin(u*Math.PI)*.9);
        }
      }
      mesh.count = count;
      if (count) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    },
    stats: () => ({ marks:wrecks.length, pulling:!!active, instances:mesh.count })
  };
}

// Static baked idle poses keep deck extras to one instanced draw per outfit.
// The named bartender and Blackbeard still use their original animated rigs.
import * as THREE from 'three';

const shirtTints = [0xffffff, 0xe6e1da, 0xe1ebf5, 0xf1e5d7, 0xdde9e3];

export function bakeDeckCrewPose(gltf, slots) {
  if (!slots.length) return [];
  const source = gltf.scene, mixer = new THREE.AnimationMixer(source);
  const idle = gltf.animations.find(clip => /idle/i.test(clip.name));
  if (idle) { mixer.clipAction(idle).play(); mixer.update(.26); }
  source.updateMatrixWorld(true);
  const result = [], point = new THREE.Vector3(), tint = new THREE.Color();
  source.traverse(part => {
    if (!part.isMesh || Array.isArray(part.material)) return;
    const g = part.geometry.clone(), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      part.getVertexPosition(i, point).applyMatrix4(part.matrixWorld);
      p.setXYZ(i, point.x, point.y, point.z);
    }
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    g.morphAttributes = {};
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.InstancedMesh(g, part.material, slots.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    for (let i = 0; i < slots.length; i++) mesh.setColorAt(i, tint.setHex(shirtTints[slots[i].index % shirtTints.length]));
    result.push({ mesh, slots });
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(source);
  return result;
}

export function moveDeckCrew(batches, elapsed, music) {
  for (const { mesh, slots } of batches) {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i], { root, phase, y, yaw, mind } = slot;
      const social = mind?.profile.sociability || .5;
      root.rotation.y = yaw + Math.sin(elapsed * (.6 + social * .4) + phase) * .7;
      root.position.y = y + Math.max(0, Math.sin(elapsed * (music ? 5 + social * 2 + (mind?.places.get('party-ship')?.value || 0) : 2) + phase)) * (music ? .13 : .035);
      root.updateMatrix();
      mesh.setMatrixAt(i, root.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

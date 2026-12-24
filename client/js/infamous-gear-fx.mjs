// INFAMOUS grenade + armor-break presentation. Cosmetic only: the city server owns the arc, fuse, blast and damage.
import * as THREE from 'three';
import { GRENADES, launchGrenade, stepGrenade, predictGrenade } from './infamous-gear-core.mjs';

export function makeInfamousGearFx() {
  let scene = null, arc = null, flash = null, flashAt = -Infinity, lastFrame = 0;
  const live = new Map();
  const body = new THREE.SphereGeometry(0.16, 10, 8);
  function ensure(s) {
    if (scene === s) return;
    scene = s;
    arc = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffc46b, dashSize: .45, gapSize: .3, transparent: true, opacity: .9 }));
    arc.name = 'infamous-grenade-arc'; arc.visible = false; arc.frustumCulled = false; scene.add(arc);
    flash = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    flash.name = 'infamous-grenade-blast'; flash.visible = false; scene.add(flash);
  }
  return {
    // dotted throw arc while the frag grenade is equipped
    preview(world, origin, yaw, on) {
      if (!world?.S) return;
      ensure(world.S);
      if (!on || !origin) { arc.visible = false; return; }
      const { path } = predictGrenade(origin, yaw);
      arc.geometry.dispose();
      arc.geometry = new THREE.BufferGeometry().setFromPoints(path.map(p => new THREE.Vector3(p.x, p.y + .05, p.z)));
      arc.computeLineDistances();
      arc.visible = true;
    },
    event(world, m, now = performance.now()) {
      if (!world?.S || !m) return;
      ensure(world.S);
      if (m.phase === 'throw' && Number.isFinite(m.yaw)) {
        const mesh = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ color: 0x3b4a2a, emissive: 0xff5a1f, emissiveIntensity: 0.3, roughness: .6 }));
        mesh.name = 'infamous-grenade';
        const n = launchGrenade({ x: m.x - Math.sin(m.yaw) * .6, y: m.y - GRENADES.releaseHeight, z: m.z - Math.cos(m.yaw) * .6 }, m.yaw);
        mesh.position.set(n.x, n.y, n.z);
        scene.add(mesh);
        live.set(m.id, { mesh, n });
      } else if (m.phase === 'blast') {
        const g = live.get(m.id);
        if (g) { scene.remove(g.mesh); g.mesh.material.dispose(); live.delete(m.id); }
        flash.position.set(m.x, (m.y ?? 0) + .6, m.z);
        flash.scale.setScalar(.6); flash.material.opacity = .95; flash.visible = true; flashAt = now;
      }
    },
    frame(world, now = performance.now()) {
      if (!scene || world?.S !== scene) return;
      const dt = Math.min(.1, Math.max(0, (now - (lastFrame || now)) / 1000)); lastFrame = now;
      for (const g of live.values()) {
        stepGrenade(g.n, dt);
        g.mesh.position.set(g.n.x, g.n.y, g.n.z);
        g.mesh.rotation.x += dt * 9; g.mesh.rotation.z += dt * 5;
        // fuse blink speeds up near detonation
        g.mesh.material.emissiveIntensity = Math.sin(now / (g.n.fuse < .6 ? 40 : 110)) > 0 ? 1.4 : .15;
      }
      if (flash.visible) {
        const age = (now - flashAt) / 520;
        if (age >= 1) { flash.visible = false; flash.material.opacity = 0; }
        else { flash.scale.setScalar(.6 + age * GRENADES.radius); flash.material.opacity = .95 * (1 - age); }
      }
    },
    clear() {
      for (const g of live.values()) scene?.remove(g.mesh);
      live.clear();
      if (arc) arc.visible = false;
      if (flash) flash.visible = false;
    },
    state() { return { live: live.size, arc: !!arc?.visible, blast: !!flash?.visible }; },
  };
}

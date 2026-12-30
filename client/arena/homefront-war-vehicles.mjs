// Homefront: Zombie War — Buildable Player Vehicles (Scout Bike, Armored Car, Heavy Tank, Strike Aircraft)
// Includes PBR weathered metal materials & automatic dusk/night twin headlights!
import * as THREE from 'three';
import { getTerrainHeight } from './homefront-war-world.mjs';
import { getWarPBR } from './homefront-war-pbr.mjs';

export const VEHICLE_SPECS = {
  bike: {
    name: 'SCOUT BIKE',
    maxSpeed: 21,
    accel: 24,
    turnRate: 2.6,
    seatOffset: new THREE.Vector3(0, 1.42, 0.1),
    flying: false,
    weapon: null,
  },
  car: {
    name: 'ARMORED CAR',
    maxSpeed: 16.5,
    accel: 16,
    turnRate: 1.75,
    seatOffset: new THREE.Vector3(0, 1.82, 0.1),
    flying: false,
    weapon: 'mg',
  },
  tank: {
    name: 'HEAVY TANK',
    maxSpeed: 9.2,
    accel: 9.5,
    turnRate: 1.05,
    seatOffset: new THREE.Vector3(0, 2.38, -0.1),
    flying: false,
    weapon: 'cannon',
  },
  aircraft: {
    name: 'STRIKE AIRCRAFT',
    maxSpeed: 38,
    minSpeed: 14,
    accel: 22,
    turnRate: 1.45,
    seatOffset: new THREE.Vector3(0, 1.65, -0.15),
    flying: true,
    weapon: 'aircraft',
  },
};

function addHeadlightPair(g, xOff, yPos, zPos, headlightMeshes) {
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffefc2,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  for (const sx of [-xOff, xOff]) {
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), lensMat);
    lens.position.set(sx, yPos, zPos);
    lens.rotation.y = Math.PI; // face -Z (forward)
    g.add(lens);
    headlightMeshes.push(lensMat);
  }
}

export function createVehicleMesh(type) {
  const pbr = getWarPBR();
  const g = new THREE.Group();
  const matOlive = new THREE.MeshStandardMaterial({
    color: 0x4f6140,
    map: pbr.rustedSteel.map,
    bumpMap: pbr.rustedSteel.bumpMap,
    bumpScale: 0.025,
    roughness: 0.72,
    metalness: 0.26,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x76808a,
    map: pbr.gunmetal.map,
    bumpMap: pbr.gunmetal.bumpMap,
    bumpScale: 0.015,
    roughness: 0.38,
    metalness: 0.74,
  });
  const matTire = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.94 });
  const matSand = new THREE.MeshStandardMaterial({
    color: 0xb29a66,
    map: pbr.rustedSteel.map,
    roughness: 0.76,
    metalness: 0.18,
  });
  const matGlass = new THREE.MeshStandardMaterial({ color: 0x8cc2e8, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.55 });

  const headlightMats = [];

  if (type === 'bike') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 1.9), matSand);
    frame.position.y = 0.72;
    const bars = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.08), matSteel);
    bars.position.set(0, 1.15, -0.62);
    const wGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 12);
    wGeo.rotateZ(Math.PI / 2);
    const wf = new THREE.Mesh(wGeo, matTire); wf.position.set(0, 0.36, -0.78);
    const wr = new THREE.Mesh(wGeo, matTire); wr.position.set(0, 0.36, 0.78);
    g.add(frame, bars, wf, wr);
    addHeadlightPair(g, 0.0, 0.98, -0.96, headlightMats);
  } else if (type === 'car') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.95, 4.3), matOlive);
    hull.position.y = 0.98;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.85, 2.0), matOlive);
    cab.position.set(0, 1.72, 0.1);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.55, 0.08), matGlass);
    wind.position.set(0, 1.76, -0.88);
    const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 8), matSteel);
    mg.rotation.x = Math.PI / 2;
    mg.position.set(0, 2.30, -0.35);
    const wGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 12);
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-1.12, -1.4], [1.12, -1.4], [-1.12, 1.4], [1.12, 1.4]]) {
      const w = new THREE.Mesh(wGeo, matTire);
      w.position.set(wx, 0.48, wz);
      g.add(w);
    }
    g.add(hull, cab, wind, mg);
    addHeadlightPair(g, 0.74, 1.04, -2.17, headlightMats);
  } else if (type === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.18, 5.6), matOlive);
    hull.position.y = 0.98;
    const trackL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 5.9), matTire);
    trackL.position.set(-1.55, 0.52, 0);
    const trackR = trackL.clone();
    trackR.position.x = 1.55;
    const turret = new THREE.Group();
    turret.position.set(0, 1.92, -0.2);
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.88, 2.55), matOlive);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.8, 12), matSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, -2.6);
    turret.add(tBody, barrel);
    g.userData.turret = turret;
    g.add(hull, trackL, trackR, turret);
    addHeadlightPair(g, 1.05, 1.18, -2.82, headlightMats);
  } else if (type === 'aircraft') {
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 7.6, 12), matSteel);
    fuse.rotation.x = Math.PI / 2;
    fuse.position.y = 1.35;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.16, 1.75), matOlive);
    wing.position.set(0, 1.32, -0.35);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.95), matOlive);
    tailH.position.set(0, 1.48, 3.25);
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 1.15), matOlive);
    tailV.position.set(0, 2.08, 3.25);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.62, 1.7), matGlass);
    canopy.position.set(0, 1.88, -0.5);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.08), matTire);
    prop.position.set(0, 1.35, -3.9);
    g.userData.prop = prop;
    g.add(fuse, wing, tailH, tailV, canopy, prop);
  }

  g.userData.headlightMats = headlightMats;
  g.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return g;
}

export class VehicleManager {
  constructor(scene) {
    this.scene = scene;
    this.vehicles = new Map();
    this.headlightsOn = false;

    // Shared real SpotLight attached to the currently driven ground vehicle at dusk/night
    this.beamLight = new THREE.SpotLight(0xfff1cf, 0, 75, 0.56, 0.5, 1.4);
    this.beamTarget = new THREE.Object3D();
    this.scene.add(this.beamLight, this.beamTarget);
    this.beamLight.target = this.beamTarget;
  }

  setHeadlights(on) {
    this.headlightsOn = !!on;
    for (const v of this.vehicles.values()) {
      const mats = v.mesh?.userData?.headlightMats || [];
      for (const m of mats) m.emissiveIntensity = this.headlightsOn ? 2.4 : 0.15;
    }
    if (!this.headlightsOn) this.beamLight.intensity = 0;
  }

  sync(list = [], activeId = null) {
    const seen = new Set();
    for (const vd of list) {
      seen.add(vd.id);
      let v = this.vehicles.get(vd.id);
      if (!v) {
        const mesh = createVehicleMesh(vd.type);
        const y = vd.type === 'aircraft' ? Math.max(getTerrainHeight(vd.x, vd.z), vd.y || 0) : getTerrainHeight(vd.x, vd.z);
        mesh.position.set(vd.x, y, vd.z);
        mesh.rotation.y = vd.rotY || 0;
        for (const m of (mesh.userData.headlightMats || [])) m.emissiveIntensity = this.headlightsOn ? 2.4 : 0.15;
        this.scene.add(mesh);
        v = {
          id: vd.id, type: vd.type, mesh,
          x: vd.x, y, z: vd.z, rotY: vd.rotY || 0, pitch: 0, roll: 0,
          speed: 0, hp: vd.hp, maxHp: vd.maxHp,
        };
        this.vehicles.set(vd.id, v);
      } else if (vd.id !== activeId) {
        v.x += (vd.x - v.x) * 0.25;
        v.z += (vd.z - v.z) * 0.25;
        v.y = vd.type === 'aircraft' ? Math.max(getTerrainHeight(v.x, v.z), vd.y || 0) : getTerrainHeight(v.x, v.z);
        v.rotY = vd.rotY || v.rotY;
        v.hp = vd.hp;
        v.mesh.position.set(v.x, v.y, v.z);
        v.mesh.rotation.set(0, v.rotY, 0);
      }
      if (v.mesh.userData.prop) v.mesh.userData.prop.rotation.z += 0.35;
    }
    for (const [id, v] of this.vehicles) {
      if (!seen.has(id)) {
        this.scene.remove(v.mesh);
        this.vehicles.delete(id);
      }
    }
  }

  findNearest(x, z, maxDist = 5.5) {
    let best = null, bestD = maxDist;
    for (const v of this.vehicles.values()) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  stepActive(v, dt, keys, camYaw, camPitch) {
    const spec = VEHICLE_SPECS[v.type];
    if (!spec) return;

    if (spec.flying) {
      const throttle = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      const steer = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
      const climb = (keys.Space ? 1 : 0) - (keys.ShiftLeft || keys.KeyC ? 1 : 0);

      v.speed = Math.max(0, Math.min(spec.maxSpeed, v.speed + throttle * spec.accel * dt));
      if (v.y > getTerrainHeight(v.x, v.z) + 1.5 && v.speed < spec.minSpeed) v.speed = spec.minSpeed;
      v.rotY += steer * spec.turnRate * dt;
      v.roll += (steer * 0.48 - v.roll) * Math.min(1, dt * 6);
      v.pitch += (climb * 0.36 - v.pitch) * Math.min(1, dt * 6);

      const fx = -Math.sin(v.rotY), fz = -Math.cos(v.rotY);
      v.x = Math.max(-162, Math.min(162, v.x + fx * v.speed * dt));
      v.z = Math.max(-112, Math.min(112, v.z + fz * v.speed * dt));
      const gnd = getTerrainHeight(v.x, v.z);
      if (v.speed > 10 || v.y > gnd + 0.2) {
        v.y = Math.max(gnd, Math.min(72, v.y + (climb * 14 + Math.sin(v.pitch) * v.speed * 0.5) * dt));
      } else {
        v.y = gnd;
      }
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.order = 'YXZ';
      v.mesh.rotation.set(v.pitch, v.rotY, v.roll);
      if (v.mesh.userData.prop) v.mesh.userData.prop.rotation.z += dt * (12 + v.speed * 1.4);
      this.beamLight.intensity = 0;
    } else {
      const throttle = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      const steer = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
      if (throttle) v.speed = Math.max(-spec.maxSpeed * 0.45, Math.min(spec.maxSpeed, v.speed + throttle * spec.accel * dt));
      else v.speed *= Math.max(0, 1 - dt * 4.5);

      if (Math.abs(v.speed) > 0.2 || v.type === 'tank') {
        const dir = v.speed >= -0.05 ? 1 : -1;
        v.rotY += steer * spec.turnRate * dt * dir;
      }
      const fx = -Math.sin(v.rotY), fz = -Math.cos(v.rotY);
      v.x = Math.max(-160, Math.min(160, v.x + fx * v.speed * dt));
      v.z = Math.max(-110, Math.min(110, v.z + fz * v.speed * dt));
      v.y = getTerrainHeight(v.x, v.z);
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(0, v.rotY, 0);
      if (v.mesh.userData.turret) {
        v.mesh.userData.turret.rotation.y = camYaw - v.rotY;
      }

      // Position active vehicle headlight SpotLight when dusk/night
      if (this.headlightsOn) {
        this.beamLight.intensity = 4.2;
        this.beamLight.position.set(v.x + fx * 2.2, v.y + 1.45, v.z + fz * 2.2);
        this.beamTarget.position.set(v.x + fx * 28, v.y + 0.3, v.z + fz * 28);
      } else {
        this.beamLight.intensity = 0;
      }
    }
  }
}

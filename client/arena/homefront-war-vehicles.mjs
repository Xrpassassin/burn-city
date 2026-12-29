// Homefront: Zombie War — Drivable & Flyable First-Person Vehicles
// Supports: Scout Bike, Armored Car, Heavy Tank (rotating turret + explosive cannon),
// and Strike Aircraft (throttle/pitch/yaw/roll flight + strafing MGs + bomb drop).

import * as THREE from 'three';
import { getTerrainHeight, WORLD_BOUNDS } from './homefront-war-world.mjs';

export const VEHICLE_SPECS = {
  bike: {
    label: 'SCOUT BIKE',
    cost: 60,
    maxSpeed: 28,
    accel: 24,
    turnRate: 2.6,
    eyeOffset: new THREE.Vector3(0, 1.42, 0.12),
    flyable: false,
    weapon: null,
  },
  car: {
    label: 'ARMORED CAR',
    cost: 95,
    maxSpeed: 24,
    accel: 18,
    turnRate: 2.0,
    eyeOffset: new THREE.Vector3(0, 1.72, 0.35),
    flyable: false,
    weapon: 'mg',
  },
  tank: {
    label: 'HEAVY TANK',
    cost: 160,
    maxSpeed: 11.5,
    accel: 9,
    turnRate: 1.25,
    eyeOffset: new THREE.Vector3(0, 2.55, 0.25),
    flyable: false,
    weapon: 'cannon',
  },
  aircraft: {
    label: 'STRIKE AIRCRAFT',
    cost: 200,
    maxSpeed: 42,
    accel: 22,
    turnRate: 1.7,
    eyeOffset: new THREE.Vector3(0, 1.65, 0.3),
    flyable: true,
    weapon: 'air_mg',
  },
};

export function createVehicleMesh(type) {
  const g = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x526144, roughness: 0.78 });
  const armor = new THREE.MeshStandardMaterial({ color: 0x454d42, roughness: 0.65, metalness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.75 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xc28e34, roughness: 0.5, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9ed3eb, transparent: true, opacity: 0.26 });

  if (type === 'bike') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, 1.75), accent);
    frame.position.set(0, 0.72, 0);
    frame.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.7), dark);
    seat.position.set(0, 1.02, -0.25);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.06), dark);
    bar.position.set(0, 1.18, 0.62);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff2b2 }));
    lamp.position.set(0, 1.06, 0.88);
    const wGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.18, 12);
    wGeo.rotateZ(Math.PI / 2);
    const wf = new THREE.Mesh(wGeo, dark); wf.position.set(0, 0.38, 0.75);
    const wr = new THREE.Mesh(wGeo, dark); wr.position.set(0, 0.38, -0.75);
    g.add(frame, seat, bar, lamp, wf, wr);
    g.userData = { handlebar: bar };
  } else if (type === 'car') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.95, 4.3), armor);
    hull.position.set(0, 0.95, 0); hull.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 1.8), olive);
    cab.position.set(0, 1.72, -0.2); cab.castShadow = true;
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.58), glass);
    ws.position.set(0, 1.72, 0.72);
    const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.2, 8), dark);
    mg.rotation.x = Math.PI / 2; mg.position.set(0, 2.22, 0.5);
    const wGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.32, 12);
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-1.12, 1.35], [1.12, 1.35], [-1.12, -1.35], [1.12, -1.35]]) {
      const w = new THREE.Mesh(wGeo, dark); w.position.set(wx, 0.46, wz); g.add(w);
    }
    g.add(hull, cab, ws, mg);
  } else if (type === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.15, 5.4), armor);
    hull.position.set(0, 1.05, 0); hull.castShadow = true;
    for (const sx of [-1.45, 1.45]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 5.6), dark);
      track.position.set(sx, 0.52, 0); track.castShadow = true; g.add(track);
    }
    const turret = new THREE.Group();
    turret.position.set(0, 1.85, -0.1);
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 2.4), olive);
    tBody.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.8, 10), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, 2.6);
    barrel.castShadow = true;
    turret.add(tBody, barrel);
    g.add(hull, turret);
    g.userData = { turret, barrel };
  } else if (type === 'aircraft') {
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 5.4), olive);
    fuselage.position.set(0, 1.2, 0); fuselage.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.2, 8), accent);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.2, 3.3);
    const wingLow = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.14, 1.5), olive);
    wingLow.position.set(0, 1.05, 0.4); wingLow.castShadow = true;
    const wingHigh = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.14, 1.35), olive);
    wingHigh.position.set(0, 2.35, 0.55); wingHigh.castShadow = true;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.85), accent);
    tail.position.set(0, 1.4, -2.5);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.9), accent);
    fin.position.set(0, 1.9, -2.5);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.08), dark);
    prop.position.set(0, 1.2, 3.92);
    const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 10);
    wGeo.rotateZ(Math.PI / 2);
    for (const sx of [-0.95, 0.95]) {
      const w = new THREE.Mesh(wGeo, dark); w.position.set(sx, 0.32, 1.1); g.add(w);
    }
    g.add(fuselage, nose, wingLow, wingHigh, tail, fin, prop);
    g.userData = { prop };
  }
  return g;
}

export class VehicleManager {
  constructor(scene) {
    this.scene = scene;
    this.vehicles = new Map(); // id -> { id, type, mesh, x, y, z, rotY, pitch, roll, speed, throttle, hp, maxHp }
  }

  sync(list = [], activeId = null) {
    const keep = new Set();
    for (const v of list) {
      keep.add(v.id);
      let entry = this.vehicles.get(v.id);
      if (!entry) {
        const mesh = createVehicleMesh(v.type);
        const gy = getTerrainHeight(v.x, v.z);
        const y = Math.max(gy, v.y || gy);
        mesh.position.set(v.x, y, v.z);
        mesh.rotation.y = v.rotY || 0;
        this.scene.add(mesh);
        entry = {
          id: v.id, type: v.type, mesh,
          x: v.x, y, z: v.z, rotY: v.rotY || 0,
          pitch: 0, roll: 0, speed: 0, throttle: 0,
          hp: v.hp || 200, maxHp: v.maxHp || 200,
        };
        this.vehicles.set(v.id, entry);
      } else if (v.id !== activeId) {
        entry.x = v.x; entry.z = v.z;
        entry.y = Math.max(getTerrainHeight(v.x, v.z), v.y || 0);
        entry.rotY = v.rotY || 0;
        entry.mesh.position.set(entry.x, entry.y, entry.z);
        entry.mesh.rotation.set(0, entry.rotY, 0);
      }
    }
    for (const [id, entry] of this.vehicles) {
      if (!keep.has(id)) {
        this.scene.remove(entry.mesh);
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

    const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const turn = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);

    if (spec.flyable) {
      // Smooth arcade-sim aircraft physics: W/S throttle, Space/Shift climb/dive, A/D bank+yaw, mouse pitch assist
      v.throttle = Math.max(0, Math.min(1, v.throttle + fwd * dt * 0.65));
      const targetSp = v.throttle * spec.maxSpeed;
      v.speed += (targetSp - v.speed) * Math.min(1, dt * 2.5);
      const climbInput = (keys.Space ? 1 : 0) - (keys.ControlLeft || keys.KeyC ? 1 : 0);
      const targetPitch = Math.max(-0.48, Math.min(0.48, climbInput * 0.42 + (v.speed > 14 ? Math.max(-0.25, Math.min(0.3, camPitch * 0.45)) : 0)));
      v.pitch += (targetPitch - v.pitch) * Math.min(1, dt * 4);
      v.roll += (turn * 0.45 - v.roll) * Math.min(1, dt * 5);
      v.rotY += turn * spec.turnRate * dt;

      const horiz = Math.cos(v.pitch) * v.speed;
      v.x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, v.x + Math.sin(v.rotY) * horiz * dt));
      v.z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, v.z + Math.cos(v.rotY) * horiz * dt));
      const groundY = getTerrainHeight(v.x, v.z);
      const lift = v.speed > 12 ? Math.sin(v.pitch) * v.speed * dt : -4 * dt;
      v.y = Math.max(groundY, Math.min(82, v.y + lift));
      if (v.y <= groundY + 0.05) { v.pitch = Math.max(0, v.pitch); v.roll *= 0.85; }
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.order = 'YXZ';
      v.mesh.rotation.set(-v.pitch, v.rotY, -v.roll);
      if (v.mesh.userData.prop) v.mesh.userData.prop.rotation.z += dt * (8 + v.speed * 1.4);
    } else {
      // Ground vehicles: Bike, Armored Car, Heavy Tank
      if (fwd !== 0) {
        v.speed = Math.max(-spec.maxSpeed * 0.45, Math.min(spec.maxSpeed, v.speed + fwd * spec.accel * dt));
      } else {
        v.speed *= Math.max(0, 1 - dt * 3.2);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }
      const turnScale = v.type === 'tank' ? 1 : (Math.abs(v.speed) > 0.4 ? Math.sign(v.speed) : 0);
      v.rotY += turn * spec.turnRate * turnScale * dt;
      v.x = Math.max(WORLD_BOUNDS.minX + 4, Math.min(WORLD_BOUNDS.maxX - 4, v.x + Math.sin(v.rotY) * v.speed * dt));
      v.z = Math.max(WORLD_BOUNDS.minZ + 4, Math.min(WORLD_BOUNDS.maxZ - 4, v.z + Math.cos(v.rotY) * v.speed * dt));
      v.y = getTerrainHeight(v.x, v.z);

      const lean = v.type === 'bike' ? -turn * Math.min(0.28, Math.abs(v.speed) * 0.015) : 0;
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.set(0, v.rotY, lean);
      if (v.type === 'tank' && v.mesh.userData.turret) {
        v.mesh.userData.turret.rotation.y = camYaw - v.rotY;
      }
    }
  }
}

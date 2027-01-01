// Homefront: Zombie War — High-Detail Layered PBR Buildable Vehicles
// Scout Bike, Armored Car, Heavy Tank, Strike Aircraft with treaded wheels, armor plating & headlights.
import * as THREE from 'three';
import { getTerrainHeight } from './homefront-war-world.mjs';
import { getWarPBR, applySurfaceWear } from './homefront-war-pbr.mjs';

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
    maxSpeed: 10.5,
    accel: 9.5,
    turnRate: 1.05,
    seatOffset: new THREE.Vector3(0, 2.55, 0.0),
    flying: false,
    weapon: 'cannon',
  },
  aircraft: {
    name: 'STRIKE AIRCRAFT',
    maxSpeed: 38,
    accel: 22,
    turnRate: 1.5,
    seatOffset: new THREE.Vector3(0, 1.75, -0.35),
    flying: true,
    weapon: 'strafe',
  },
};

function addHeadlightPair(g, xOff, yPos, zPos, headlightMeshes) {
  const bezelM = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.4, metalness: 0.8 });
  for (const sx of [-xOff, xOff]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.09, 12), bezelM);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(sx, yPos, zPos + 0.02);
    const lensM = new THREE.MeshStandardMaterial({
      color: 0xfff5d6, emissive: 0xffe49a, emissiveIntensity: 0.25, roughness: 0.15,
    });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), lensM);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(sx, yPos, zPos - 0.02);
    g.add(bezel, lens);
    headlightMeshes.push(lensM);
  }
}

function buildDetailedWheel(radius, width, tireMat, rimMat) {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12), rimMat);
  rim.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.08, 8), rimMat);
  hub.rotation.z = Math.PI / 2;
  wg.add(tire, rim, hub);
  // Tread ribs around circumference
  const ribGeo = new THREE.BoxGeometry(width * 0.92, 0.035, radius * 0.22);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, tireMat);
    rib.position.set(0, Math.cos(a) * (radius - 0.005), Math.sin(a) * (radius - 0.005));
    rib.rotation.x = a;
    wg.add(rib);
  }
  return wg;
}

export function createVehicleMesh(type) {
  const g = new THREE.Group();
  g.userData.vehicleType = type;
  const headlightMeshes = [];
  const pbr = getWarPBR();

  const steelDark = applySurfaceWear(new THREE.MeshStandardMaterial({
    color: 0x2d3238, map: pbr.gunmetal.map, bumpMap: pbr.gunmetal.bumpMap, bumpScale: 0.025, roughness: 0.44, metalness: 0.78,
  }), { kind: 'steel' });
  const oliveArmor = applySurfaceWear(new THREE.MeshStandardMaterial({
    color: 0x4b5a3d, map: pbr.rustedSteel.map, bumpMap: pbr.rustedSteel.bumpMap, bumpScale: 0.032, roughness: 0.62, metalness: 0.40,
  }), { kind: 'paint' });
  const tankArmor = applySurfaceWear(new THREE.MeshStandardMaterial({
    color: 0x3b4933, map: pbr.rustedSteel.map, bumpMap: pbr.rustedSteel.bumpMap, bumpScale: 0.038, roughness: 0.65, metalness: 0.46,
  }), { kind: 'paint' });
  const chromeMat = applySurfaceWear(new THREE.MeshStandardMaterial({
    color: 0x9aa4ae, roughness: 0.24, metalness: 0.88,
  }), { kind: 'steel' });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.94, metalness: 0.05 });
  const rimMat = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x5c646c, roughness: 0.36, metalness: 0.78 }), { kind: 'steel' });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8fc4e8, roughness: 0.14, metalness: 0.35, transparent: true, opacity: 0.68 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.88 });

  if (type === 'bike') {
    const paint = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x8c3a26, map: pbr.rustedSteel.map, roughness: 0.48, metalness: 0.44 }), { kind: 'paint' });
    // Sculpted frame + engine block with cooling fins
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 1.52), steelDark);
    chassis.position.set(0, 0.68, 0.02); chassis.castShadow = true;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 10), paint);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 0.94, -0.26); tank.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.66), seatMat);
    seat.position.set(0, 0.90, 0.30);
    // Twin front fork tubes + fender
    for (const fx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.96, 8), chromeMat);
      fork.position.set(fx, 0.74, -0.78);
      fork.rotation.x = 0.28;
      g.add(fork);
    }
    const fenderF = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 12, 1, true, -0.9, 1.8), paint);
    fenderF.rotation.z = Math.PI / 2;
    fenderF.position.set(0, 0.46, -0.88);
    // Handlebars with grips & mirror
    const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.88, 8), chromeMat);
    bars.rotation.z = Math.PI / 2; bars.position.set(0, 1.18, -0.62);
    for (const gx of [-0.40, 0.40]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 8), tireMat);
      grip.rotation.z = Math.PI / 2; grip.position.set(gx, 1.18, -0.62);
      g.add(grip);
    }
    // Chrome exhaust pipe
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.95, 8), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.24, 0.44, 0.34);
    const wFront = buildDetailedWheel(0.42, 0.18, tireMat, rimMat);
    wFront.position.set(0, 0.42, -0.88);
    const wRear = buildDetailedWheel(0.44, 0.22, tireMat, rimMat);
    wRear.position.set(0, 0.44, 0.84);
    const lampM = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe49a, emissiveIntensity: 0.25, roughness: 0.15 });
    const lampBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 12), steelDark);
    lampBezel.rotation.x = Math.PI / 2; lampBezel.position.set(0, 1.00, -0.82);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.06, 12), lampM);
    lamp.rotation.x = Math.PI / 2; lamp.position.set(0, 1.00, -0.88);
    headlightMeshes.push(lampM);
    g.add(chassis, tank, seat, fenderF, bars, exhaust, wFront, wRear, lampBezel, lamp);
  } else if (type === 'car') {
    // Layered armored body with sloped glacis, wheel arches, radiator grille, rollbar & pintle MG shield
    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.72, 4.45), oliveArmor);
    lowerHull.position.y = 0.88; lowerHull.castShadow = true; lowerHull.receiveShadow = true;
    const glacis = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.42, 1.15), oliveArmor);
    glacis.position.set(0, 1.18, -1.60); glacis.rotation.x = 0.22; glacis.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.92, 2.15), oliveArmor);
    cab.position.set(0, 1.66, 0.12); cab.castShadow = true;
    // Framed armored windshield + side mirrors
    const windFrame = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 0.10), steelDark);
    windFrame.position.set(0, 1.72, -0.96); windFrame.rotation.x = -0.18;
    const windGlass = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.42, 0.12), glassMat);
    windGlass.position.set(0, 1.72, -0.96); windGlass.rotation.x = -0.18;
    for (const sx of [-1.14, 1.14]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), steelDark);
      mirror.position.set(sx, 1.68, -0.78);
      g.add(mirror);
    }
    // Slatted front radiator grille + heavy bumper
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.24, 0.26), steelDark);
    bumper.position.set(0, 0.62, -2.28);
    for (let i = 0; i < 5; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.055, 0.08), steelDark);
      slat.position.set(0, 0.80 + i * 0.095, -2.24);
      g.add(slat);
    }
    // Side armor skirts + bolted ribs
    for (const sx of [-1.16, 1.16]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 1.85), steelDark);
      skirt.position.set(sx, 0.86, 0.0);
      g.add(skirt);
    }
    // Roof rollbar + Pintle MG with armored gun shield
    const mgPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.54, 8), steelDark);
    mgPost.position.set(0, 2.34, 0.18);
    const mgShield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.06), oliveArmor);
    mgShield.position.set(0, 2.52, -0.04); mgShield.rotation.x = -0.16;
    const mgBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.54), steelDark);
    mgBody.position.set(0, 2.56, 0.04);
    const mgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 1.12, 10), steelDark);
    mgBarrel.rotation.x = Math.PI / 2; mgBarrel.position.set(0, 2.58, -0.58);
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.26), oliveArmor);
    ammoBox.position.set(0.19, 2.52, 0.06);
    g.add(lowerHull, glacis, cab, windFrame, windGlass, bumper, mgPost, mgShield, mgBody, mgBarrel, ammoBox);
    addHeadlightPair(g, 0.84, 1.00, -2.24, headlightMeshes);
    for (const [wx, wz] of [[-1.16, -1.44], [1.16, -1.44], [-1.16, 1.44], [1.16, 1.44]]) {
      const w = buildDetailedWheel(0.54, 0.34, tireMat, rimMat);
      w.position.set(wx, 0.54, wz);
      // Wheel arch fender flare
      const flare = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 1.18), steelDark);
      flare.position.set(wx * 0.98, 1.16, wz);
      g.add(w, flare);
    }
  } else if (type === 'tank') {
    // Sloped hull + track skirts + 5 road wheels per side + ERA armor blocks + detailed turret & mantlet
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.25, 1.08, 5.40), tankArmor);
    hull.position.y = 0.96; hull.castShadow = true; hull.receiveShadow = true;
    const frontSlope = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.62, 1.25), tankArmor);
    frontSlope.position.set(0, 1.05, -2.65); frontSlope.rotation.x = 0.52;
    const engineDeck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.18, 1.85), steelDark);
    engineDeck.position.set(0, 1.54, 1.55);
    g.add(hull, frontSlope, engineDeck);
    // Reactive armor (ERA) blocks along glacis & sides
    for (let i = -2; i <= 2; i++) {
      const eraF = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.34), oliveArmor);
      eraF.position.set(i * 0.56, 1.22, -2.56); eraF.rotation.x = 0.52;
      g.add(eraF);
    }
    for (const sx of [-1.72, 1.72]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.88, 5.65), tireMat);
      track.position.set(sx, 0.48, 0); track.castShadow = true;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 5.55), tankArmor);
      skirt.position.set(sx + Math.sign(sx) * 0.32, 0.86, 0);
      g.add(track, skirt);
      // 5 road wheels + drive sprockets
      for (let wi = -2; wi <= 2; wi++) {
        const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.72, 12), rimMat);
        rw.rotation.z = Math.PI / 2;
        rw.position.set(sx, 0.34, wi * 1.02);
        g.add(rw);
      }
    }
    const turret = new THREE.Group();
    turret.position.set(0, 1.86, -0.15);
    const tBody = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.44, 0.82, 8), tankArmor);
    tBody.castShadow = true;
    const tBustle = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 1.12), tankArmor);
    tBustle.position.set(0, 0.04, 1.02);
    const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.52, 0.56), steelDark);
    mantlet.position.set(0, 0.05, -1.24);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.145, 4.35, 14), steelDark);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.06, -3.25); barrel.castShadow = true;
    const fumeExt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.72, 12), steelDark);
    fumeExt.rotation.x = Math.PI / 2; fumeExt.position.set(0, 0.06, -2.95);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.44), steelDark);
    muzzleBrake.position.set(0, 0.06, -5.36);
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.24, 10), steelDark);
    cupola.position.set(-0.38, 0.50, 0.18);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 2.2, 6), steelDark);
    antenna.position.set(0.75, 1.35, 1.25);
    turret.add(tBody, tBustle, mantlet, barrel, fumeExt, muzzleBrake, cupola, antenna);
    g.add(turret);
    addHeadlightPair(g, 1.16, 1.48, -2.62, headlightMeshes);
    g.userData.turret = turret;
  } else if (type === 'aircraft') {
    const airMat = applySurfaceWear(new THREE.MeshStandardMaterial({
      color: 0x4d5b68, map: pbr.rustedSteel.map, bumpMap: pbr.rustedSteel.bumpMap, bumpScale: 0.022, roughness: 0.44, metalness: 0.58,
    }), { kind: 'paint' });
    const noseMat = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x9b3626, roughness: 0.45, metalness: 0.35 }), { kind: 'paint' });
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.34, 6.4, 14), airMat);
    fuselage.rotation.x = Math.PI / 2; fuselage.position.y = 1.35; fuselage.castShadow = true;
    const cowling = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.60, 0.85, 14), noseMat);
    cowling.rotation.x = Math.PI / 2; cowling.position.set(0, 1.35, -3.10);
    // Tapered wings + underwing bomb pylons + wingtip nav lights
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.18, 1.55), airMat);
    wing.position.set(0, 1.32, -0.45); wing.castShadow = true;
    const wingLead = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.12, 0.42), noseMat);
    wingLead.position.set(0, 1.32, -1.18);
    for (const px of [-2.4, 2.4]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.68), steelDark);
      pylon.position.set(px, 1.10, -0.45);
      const bomb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.85, 10), oliveArmor);
      bomb.rotation.x = Math.PI / 2; bomb.position.set(px, 0.90, -0.45);
      g.add(pylon, bomb);
    }
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    navL.position.set(-4.82, 1.34, -0.55);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38e070 }));
    navR.position.set(4.82, 1.34, -0.55);
    // Tail stabilizers + fin
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.84), airMat);
    tailH.position.set(0, 1.48, 2.86);
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.52, 1.18), noseMat);
    tailV.position.set(0, 2.12, 2.82);
    // Framed cockpit canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), glassMat);
    canopy.scale.set(0.88, 0.92, 2.25); canopy.position.set(0, 1.72, -0.35);
    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 6, 12, Math.PI), steelDark);
    canopyFrame.position.set(0, 1.72, -0.55);
    // Landing gear struts + wheels
    for (const lx of [-1.25, 1.25]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.05, 8), steelDark);
      strut.position.set(lx, 0.72, -0.65);
      const lw = buildDetailedWheel(0.28, 0.14, tireMat, rimMat);
      lw.position.set(lx, 0.28, -0.65);
      g.add(strut, lw);
    }
    // 3-blade spinning propeller + spinner cone
    const prop = new THREE.Group();
    prop.position.set(0, 1.35, -3.62);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 12), chromeMat);
    spinner.rotation.x = -Math.PI / 2; spinner.position.z = -0.18;
    prop.add(spinner);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 0.04), steelDark);
      const a = (i * Math.PI * 2) / 3;
      blade.position.set(Math.sin(a) * 0.52, Math.cos(a) * 0.52, 0);
      blade.rotation.z = -a;
      prop.add(blade);
    }
    g.add(fuselage, cowling, wing, wingLead, navL, navR, tailH, tailV, canopy, canopyFrame, prop);
    g.userData.prop = prop;
  }

  g.userData.headlightMats = headlightMeshes;
  return g;
}

export class VehicleManager {
  constructor(scene) {
    this.scene = scene;
    this.vehicles = new Map(); // id -> { id, type, x, y, z, rotY, pitch, roll, speed, driverId, mesh }
    this.headlightsOn = false;
    this.beamLight = new THREE.SpotLight(0xfff1cc, 0, 42, 0.58, 0.42, 1.1);
    this.beamTarget = new THREE.Object3D();
    this.scene.add(this.beamLight, this.beamTarget);
    this.beamLight.target = this.beamTarget;
  }

  setHeadlights(on) {
    this.headlightsOn = !!on;
    for (const v of this.vehicles.values()) {
      for (const m of (v.mesh.userData.headlightMats || [])) {
        m.emissiveIntensity = this.headlightsOn ? 2.6 : 0.2;
      }
    }
    if (!this.headlightsOn) this.beamLight.intensity = 0;
  }

  sync(list = [], activeId = null) {
    const keep = new Set();
    for (const item of list) {
      keep.add(item.id);
      let v = this.vehicles.get(item.id);
      if (!v) {
        const mesh = createVehicleMesh(item.type);
        const y = item.y || getTerrainHeight(item.x, item.z);
        mesh.position.set(item.x, y, item.z);
        mesh.rotation.y = item.rotY || 0;
        for (const m of (mesh.userData.headlightMats || [])) {
          m.emissiveIntensity = this.headlightsOn ? 2.6 : 0.2;
        }
        this.scene.add(mesh);
        v = {
          id: item.id, type: item.type, x: item.x, y, z: item.z,
          rotY: item.rotY || 0, pitch: 0, roll: 0, speed: 0,
          driverId: item.driverId || null, mesh,
        };
        this.vehicles.set(item.id, v);
      } else if (item.id !== activeId) {
        v.x = item.x;
        v.z = item.z;
        v.y = item.y || getTerrainHeight(item.x, item.z);
        v.rotY = item.rotY || 0;
        v.driverId = item.driverId || null;
        v.mesh.position.set(v.x, v.y, v.z);
        v.mesh.rotation.set(0, v.rotY, 0);
      }
    }
    for (const [id, v] of this.vehicles) {
      if (!keep.has(id)) {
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

  updateActive(v, keys, dt, camYaw) {
    const spec = VEHICLE_SPECS[v.type];
    if (!spec) return;
    if (spec.flying) {
      const throttle = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      const yawIn = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
      const climb = (keys.Space ? 1 : 0) - (keys.ShiftLeft || keys.ShiftRight ? 1 : 0);
      v.speed = Math.max(0, Math.min(spec.maxSpeed, v.speed + throttle * spec.accel * dt));
      if (!throttle && v.y > getTerrainHeight(v.x, v.z) + 1) v.speed = Math.max(14, v.speed - dt * 2);
      v.rotY += yawIn * spec.turnRate * dt;
      v.roll = THREE.MathUtils.lerp(v.roll, yawIn * 0.42, Math.min(1, dt * 6));
      v.pitch = THREE.MathUtils.lerp(v.pitch, climb * 0.32, Math.min(1, dt * 5));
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

// Homefront: Zombie War — First-Person Viewmodels, PBR Materials, Muzzle-Flash Light & Reloads
import * as THREE from 'three';
import { getWarPBR, applySurfaceWear } from './homefront-war-pbr.mjs';

export const CLASS_CONFIG = {
  rifleman: {
    label: 'RIFLEMAN',
    weaponName: 'M1917 BATTLE RIFLE',
    kind: 'rifle',
    magSize: 10,
    reserve: 70,
    fireRate: 0.34,
    reloadTime: 2.1,
    damage: 58,
    headMult: 2.1,
    recoilPitch: 0.042,
    spread: 0.008,
    adsSpread: 0.0015,
    adsFov: 52,
    auto: false,
    toolName: 'FRAG GRENADE [G]',
  },
  engineer: {
    label: 'ENGINEER',
    weaponName: 'DRUM-MAG SMG',
    kind: 'smg',
    magSize: 45,
    reserve: 180,
    fireRate: 0.095,
    reloadTime: 2.45,
    damage: 28,
    headMult: 1.75,
    recoilPitch: 0.019,
    spread: 0.022,
    adsSpread: 0.008,
    adsFov: 58,
    auto: true,
    toolName: 'BUILD HAMMER [B]',
  },
  scout: {
    label: 'SCOUT',
    weaponName: 'MARKSMAN RIFLE',
    kind: 'sniper',
    magSize: 5,
    reserve: 35,
    fireRate: 0.95,
    reloadTime: 2.35,
    damage: 135,
    headMult: 2.6,
    recoilPitch: 0.068,
    spread: 0.012,
    adsSpread: 0.0004,
    adsFov: 22,
    auto: false,
    toolName: 'SPOT FLARE [G]',
  },
  medic: {
    label: 'MEDIC',
    weaponName: 'TRENCH CARBINE',
    kind: 'smg',
    magSize: 28,
    reserve: 140,
    fireRate: 0.125,
    reloadTime: 1.95,
    damage: 32,
    headMult: 1.8,
    recoilPitch: 0.021,
    spread: 0.018,
    adsSpread: 0.006,
    adsFov: 56,
    auto: true,
    toolName: 'BANDAGE / REVIVE [B / E]',
  },
};

export const SCOPE_LEVELS = {
  scout: [
    { zoom: 4, fov: 22 },
    { zoom: 8, fov: 12 },
    { zoom: 12, fov: 8 },
  ],
  optic: [
    { zoom: 2, fov: 42 },
    { zoom: 4, fov: 24 },
  ],
};
export const BASE_AIM_FOV = 74;

export function zoomSensitivityScale(currentFov, baseFov = BASE_AIM_FOV) {
  const rad = Math.PI / 360;
  return Math.min(1, Math.tan(currentFov * rad) / Math.tan(baseFov * rad));
}

// Place a sight on the camera's forward axis. Rotation pivots around this point.
export function deriveAdsPosition(sight, z, rotation = null, target = new THREE.Vector3()) {
  target.copy(sight);
  if (rotation) target.applyQuaternion(rotation);
  const depth = z + sight.z;
  return target.set(-target.x, -target.y, depth - target.z);
}

export class FirstPersonRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.camera.add(this.root);

    this.models = {};
    this.activeMode = 'rifleman';
    this.recoilKick = 0;
    this.reloadProgress = 0;
    this.reloading = false;
    this.hammerSwing = 0;
    this.bandageT = 0;
    this.adsAmount = 0;
    this.sprintAmount = 0;
    this.recoilRoll = 0;
    this.bobT = 0;
    this.muzzleFlashT = 0;


    this.attachments = { suppressor: false, ext_mag: false, optic: false };
    this._buildAll();
    this._attachModMounts();
    this._buildAlignedSights();
    this._buildMuzzleFlash();
    this.setMode('rifleman');
  }


  _addPicatinnyRail(group, zStart, zEnd, yPos, mat, teeth = 9) {
    const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, Math.abs(zEnd - zStart)), mat);
    railBase.position.set(0, yPos, (zStart + zEnd) * 0.5);
    group.add(railBase);
    const step = (zEnd - zStart) / Math.max(1, teeth);
    for (let i = 0; i < teeth; i++) {
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.006, Math.abs(step) * 0.52), mat);
      lug.position.set(0, yPos + 0.005, zStart + (i + 0.5) * step);
      group.add(lug);
    }
  }

  _addWeaponLayerDetails(m, kind, metalDark, metalBrushed, polymerMat, brassMat) {
    // Upper/lower receiver bevel strips, ejection port, pistol grip, trigger guard, vented shroud, iron sights & sling swivels
    const upperBevel = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.018, 0.24), metalBrushed);
    upperBevel.position.set(0, 0.044, -0.10);
    const ejectPort = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.016, 0.055), brassMat);
    ejectPort.position.set(0.030, 0.032, -0.09);
    const trigGuard = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0035, 6, 10, Math.PI), metalDark);
    trigGuard.rotation.y = Math.PI / 2;
    trigGuard.rotation.z = Math.PI;
    trigGuard.position.set(0, -0.038, -0.01);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.007), metalBrushed);
    trigger.position.set(0, -0.034, -0.008);
    trigger.rotation.x = 0.25;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.098, 0.044), polymerMat);
    grip.position.set(0, -0.072, 0.042);
    grip.rotation.x = 0.30;
    const slingFront = new THREE.Mesh(new THREE.TorusGeometry(0.010, 0.0022, 6, 10), metalBrushed);
    slingFront.position.set(-0.028, -0.012, -0.34);
    m.add(upperBevel, ejectPort, trigGuard, trigger, grip, slingFront);

    // Picatinny top rail + vented barrel shroud
    if (kind === 'rifleman') {
      this._addPicatinnyRail(m, -0.01, -0.26, 0.054, metalDark, 9);
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.24, 10), metalDark);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.022, -0.44);
      m.add(shroud);
      for (let i = 0; i < 4; i++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.007, 0.022), polymerMat);
        vent.position.set(0, 0.026, -0.36 - i * 0.05);
        m.add(vent);
      }
    } else if (kind === 'engineer') {
      this._addPicatinnyRail(m, 0.0, -0.22, 0.058, metalDark, 8);
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.18, 10), metalDark);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.020, -0.36);
      m.add(shroud);
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.003, 6, 12), metalBrushed);
        ring.position.set(0, 0.020, -0.30 - i * 0.055);
        m.add(ring);
      }
    } else if (kind === 'scout') {
      this._addPicatinnyRail(m, 0.02, -0.28, 0.056, metalDark, 10);
      const bipodL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 0.16, 6), metalDark);
      bipodL.position.set(-0.024, -0.026, -0.46);
      bipodL.rotation.x = Math.PI / 2;
      const bipodR = bipodL.clone();
      bipodR.position.x = 0.024;
      const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.055), metalBrushed);
      muzzleBrake.position.set(0, 0.022, -0.74);
      m.add(bipodL, bipodR, muzzleBrake);
    } else if (kind === 'medic') {
      this._addPicatinnyRail(m, 0.0, -0.24, 0.056, metalDark, 8);
      const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.075, 8), polymerMat);
      foregrip.position.set(0, -0.036, -0.30);
      m.add(foregrip);
    }
  }

  _attachModMounts() {
    const pbr = getWarPBR();
    const metalDark = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x1e2227, map: pbr.gunmetal.map, bumpMap: pbr.gunmetal.bumpMap, bumpScale: 0.015, roughness: 0.36, metalness: 0.82 }), { kind: 'steel' });
    const metalBrushed = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x4b535c, map: pbr.gunmetal.map, roughness: 0.30, metalness: 0.86 }), { kind: 'steel' });
    const polymerMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.72, metalness: 0.14 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc49c48, roughness: 0.28, metalness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x48b8ff, transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.2 });
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xff3a2f });

    const mountZ = { rifleman: -0.78, engineer: -0.56, scout: -0.84, medic: -0.60 };
    const opticPos = { rifleman: [0, 0.094, -0.10], engineer: [0, 0.096, -0.12], medic: [0, 0.094, -0.12] };
    const extMagPos = { rifleman: [0, -0.095, -0.14], engineer: [0, -0.105, -0.17], scout: [0, -0.092, -0.14], medic: [0, -0.115, -0.16] };

    for (const [k, z] of Object.entries(mountZ)) {
      const m = this.models[k];
      if (!m) continue;
      this._addWeaponLayerDetails(m, k, metalDark, metalBrushed, polymerMat, brassMat);

      // Detailed multi-part Suppressor (baffle cylinder + locking collar + heat-wrap ribs)
      const supGrp = new THREE.Group();
      supGrp.position.set(0, 0.020, z);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.026, 12), metalBrushed);
      collar.rotation.x = Math.PI / 2;
      collar.position.z = 0.085;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.020, 0.175, 14), metalDark);
      tube.rotation.x = Math.PI / 2;
      const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.016, 12), metalBrushed);
      endCap.rotation.x = Math.PI / 2;
      endCap.position.z = -0.092;
      supGrp.add(collar, tube, endCap);
      for (let i = -2; i <= 2; i++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0022, 6, 12), polymerMat);
        rib.position.z = i * 0.028;
        supGrp.add(rib);
      }
      supGrp.visible = false;
      m.add(supGrp);
      m.userData.suppressorMesh = supGrp;

      // Detailed Extended Magazine (curved ribbed mag or oversized drum)
      const extGrp = new THREE.Group();
      const [mx, my, mz] = extMagPos[k];
      extGrp.position.set(mx, my, mz);
      if (k === 'engineer') {
        const bigDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 16), metalDark);
        bigDrum.rotation.x = Math.PI / 2;
        const drumPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.054, 14), metalBrushed);
        drumPlate.rotation.x = Math.PI / 2;
        extGrp.add(bigDrum, drumPlate);
      } else {
        const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.145, 0.050), metalDark);
        magBody.rotation.x = 0.16;
        const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.016, 0.058), polymerMat);
        floorPlate.position.set(0, -0.074, 0.012);
        extGrp.add(magBody, floorPlate);
        for (let i = -1; i <= 1; i++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.006, 0.052), metalBrushed);
          rib.position.set(0, i * 0.032, i * -0.005);
          extGrp.add(rib);
        }
      }
      extGrp.visible = false;
      m.add(extGrp);
      m.userData.extMagMesh = extGrp;

      // Detailed Tactical Reflex Optic (beveled housing + windage knobs + tinted lens + glowing reticle ring & dot)
      if (opticPos[k]) {
        const og = new THREE.Group();
        const [ox, oy, oz] = opticPos[k];
        og.position.set(ox, oy, oz);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.016, 0.078), metalDark);
        const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.007, 0.068), metalBrushed);
        hoodTop.position.y = 0.036;
        const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.036, 0.068), metalDark);
        sideL.position.set(-0.018, 0.018, 0);
        const sideR = sideL.clone(); sideR.position.x = 0.018;
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.010, 8), metalBrushed);
        knob.rotation.z = Math.PI / 2;
        knob.position.set(0.024, 0.018, -0.008);
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.030, 0.026), glassMat);
        lens.position.set(0, 0.019, 0.012);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), dotMat);
        dot.position.set(0, 0.019, 0.014);
        const retRing = new THREE.Mesh(new THREE.RingGeometry(0.0065, 0.0082, 16), dotMat);
        retRing.position.set(0, 0.019, 0.014);
        const riser = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.036, 0.060), metalDark);
        riser.position.y = -0.022;
        og.add(base, riser, hoodTop, sideL, sideR, knob, lens, dot, retRing);
        og.userData.aimPoint = dot.position.clone();
        og.visible = false;
        m.add(og);
        m.userData.opticMesh = og;
      }
    }
  }

  _buildAlignedSights() {
    const metal = applySurfaceWear(new THREE.MeshStandardMaterial({ color: 0x2b3035, roughness: 0.48, metalness: 0.65 }), { kind: 'steel' });
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xffd77a, toneMapped: false });
    const definitions = {
      rifleman: { frontZ: -0.70, rearZ: -0.08, tipY: 0.108, adsZ: -0.60 },
      engineer: { frontZ: -0.53, rearZ: -0.08, tipY: 0.112, adsZ: -0.60 },
      medic:    { frontZ: -0.53, rearZ: -0.08, tipY: 0.108, adsZ: -0.58 },
      scout:    { frontZ: -0.68, rearZ: -0.08, tipY: 0.130, adsZ: -0.60 },
    };
    for (const [kind, d] of Object.entries(definitions)) {
      const m = this.models[kind];
      const iron = new THREE.Group();
      iron.name = 'iron-sights';
      const beadR = 0.0040;
      const postBottom = 0.035;
      const postTop = d.tipY - beadR;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.0044, postTop - postBottom, 0.006), metal);
      post.position.set(0, (postTop + postBottom) * 0.5, d.frontZ);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(beadR, 10, 8), beadMat);
      bead.position.set(0, d.tipY - beadR, d.frontZ);
      const rearBaseTop = d.tipY - 0.012;
      const rearBaseBottom = 0.052;
      const rearStemH = rearBaseTop - 0.004 - rearBaseBottom;
      const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.010, rearStemH, 0.008), metal);
      rearBase.position.set(0, rearBaseBottom + rearStemH * 0.5, d.rearZ);
      const rearBridge = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.004, 0.008), metal);
      rearBridge.position.set(0, rearBaseTop - 0.002, d.rearZ);
      iron.add(rearBridge);
      const earH = 0.016;
      const earL = new THREE.Mesh(new THREE.BoxGeometry(0.0045, earH, 0.010), metal);
      earL.position.set(-0.013, rearBaseTop + earH * 0.5, d.rearZ);
      const earR = earL.clone();
      earR.position.x = 0.013;
      iron.add(post, bead, rearBase, earL, earR);
      m.add(iron);

      const ud = m.userData;
      ud.ironSights = iron;
      ud.frontBead = bead;
      ud.frontSightTip = new THREE.Vector3(0, d.tipY, d.frontZ);
      ud.rearSightCenter = new THREE.Vector3(0, d.tipY, d.rearZ);
      ud.ironAdsPos = deriveAdsPosition(ud.frontSightTip, d.adsZ);
      if (ud.opticMesh) {
        ud.opticAimPoint = ud.opticMesh.position.clone().add(ud.opticMesh.userData.aimPoint);
        ud.opticAdsPos = deriveAdsPosition(ud.opticAimPoint, d.adsZ);
      }
      if (kind === 'scout') {
        // The Scout raises its integral scope before the optical overlay appears.
        ud.scopeAimPoint = new THREE.Vector3(0, 0.092, -0.28);
        ud.scopeAdsPos = deriveAdsPosition(ud.scopeAimPoint, d.adsZ);
        iron.visible = false;
      }
      ud.adsArmRest = [ud.leftArm, ud.rightArm].filter(Boolean).map(a => ({ arm: a, pos: a.position.clone() }));
    }
    this._updateSightSelection();
  }

  _activeSight(m) {
    const ud = m.userData;
    if (ud.scopeAimPoint) return { point: ud.scopeAimPoint, pos: ud.scopeAdsPos };
    if (this.attachments.optic && ud.opticAimPoint) return { point: ud.opticAimPoint, pos: ud.opticAdsPos };
    if (ud.frontSightTip) return { point: ud.frontSightTip, pos: ud.ironAdsPos };
    return null;
  }

  _updateSightSelection() {
    for (const [kind, m] of Object.entries(this.models)) {
      const sight = this._activeSight(m);
      if (!sight) continue;
      m.userData.adsPos.copy(sight.pos);
      if (m.userData.ironSights) {
        m.userData.ironSights.visible = kind !== 'scout' && !(this.attachments.optic && m.userData.opticAimPoint);
      }
    }
  }

  _muzzlePosition(m, y, z, target) {
    m.updateMatrix();
    return target.set(0, y, z).applyMatrix4(m.matrix);
  }

  setAttachments(att = {}) {
    this.attachments = {
      suppressor: !!att.suppressor,
      ext_mag: !!att.ext_mag,
      optic: !!att.optic,
    };
    for (const m of Object.values(this.models)) {
      if (!m) continue;
      if (m.userData.suppressorMesh) m.userData.suppressorMesh.visible = this.attachments.suppressor;
      if (m.userData.extMagMesh) m.userData.extMagMesh.visible = this.attachments.ext_mag;
      if (m.userData.opticMesh) m.userData.opticMesh.visible = this.attachments.optic;
    }
    if (this.models.rifleman?.userData.frontSightTip) this._updateSightSelection();
  }

  _mats() {
    const pbr = getWarPBR();
    return {
      wood: new THREE.MeshStandardMaterial({
        color: 0x9c6d44,
        map: pbr.wood.map,
        bumpMap: pbr.wood.bumpMap,
        bumpScale: 0.014,
        roughness: 0.68,
        metalness: 0.04,
      }),
      steel: applySurfaceWear(new THREE.MeshStandardMaterial({
        color: 0x8e99a6,
        map: pbr.gunmetal.map,
        bumpMap: pbr.gunmetal.bumpMap,
        bumpScale: 0.01,
        roughness: 0.30,
        metalness: 0.78,
      }), { kind: 'steel' }),
      steelDark: applySurfaceWear(new THREE.MeshStandardMaterial({
        color: 0x5c646e,
        map: pbr.gunmetal.map,
        bumpMap: pbr.gunmetal.bumpMap,
        bumpScale: 0.012,
        roughness: 0.36,
        metalness: 0.72,
      }), { kind: 'steel' }),
      brass: new THREE.MeshStandardMaterial({
        color: 0xd4ad52,
        roughness: 0.28,
        metalness: 0.85,
      }),
      lens: new THREE.MeshStandardMaterial({
        color: 0x2a6c9e,
        roughness: 0.12,
        metalness: 0.65,
        emissive: 0x0d2840,
        emissiveIntensity: 0.5,
      }),
      sleeve: new THREE.MeshStandardMaterial({
        color: 0x353b34,
        map: pbr.burlap.map,
        bumpMap: pbr.burlap.bumpMap,
        bumpScale: 0.014,
        roughness: 0.92,
      }),
      glove: new THREE.MeshStandardMaterial({
        color: 0x1b1e22,
        map: pbr.burlap.map,
        bumpMap: pbr.burlap.bumpMap,
        bumpScale: 0.009,
        roughness: 0.68,
        metalness: 0.08,
      }),
      glovePad: new THREE.MeshStandardMaterial({
        color: 0x111316,
        roughness: 0.56,
        metalness: 0.16,
      }),
      bandage: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.92 }),
      redCross: new THREE.MeshStandardMaterial({ color: 0xc9302c, roughness: 0.7 }),
      crateSupply: new THREE.MeshStandardMaterial({
        color: 0xc49556,
        map: pbr.wood.map,
        bumpMap: pbr.wood.bumpMap,
        bumpScale: 0.018,
        roughness: 0.82,
      }),
      crateShell: new THREE.MeshStandardMaterial({
        color: 0x526942,
        map: pbr.wood.map,
        bumpMap: pbr.wood.bumpMap,
        bumpScale: 0.016,
        roughness: 0.80,
      }),
      rope: new THREE.MeshStandardMaterial({ color: 0xc9b280, roughness: 0.95 }),
    };
  }

  _makeArm(m, side = 1) {
    const g = new THREE.Group();
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.054, 0.36, 10), m.sleeve);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, 0.17);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.047, 0.042, 10), m.glovePad || m.glove);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.012);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.016, 0.018), m.glovePad || m.glove);
    strap.position.set(0, 0.018, 0.012);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.058, 0.088), m.glove);
    palm.position.set(0, 0.004, -0.028);
    const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.022, 0.028), m.glovePad || m.glove);
    knuckles.position.set(0, 0.028, -0.052);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.042, 0.038), m.glove);
    fingers.position.set(-side * 0.006, -0.008, -0.074);
    fingers.rotation.x = 0.42;
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.058), m.glove);
    thumb.position.set(-side * 0.036, 0.022, -0.044);
    thumb.rotation.set(0.18, side * 0.32, 0);
    g.add(forearm, cuff, strap, palm, knuckles, fingers, thumb);
    g.position.set(side * 0.12, -0.09, 0.12);
    return g;
  }


  _buildMuzzleFlash() {
    this.muzzleGroup = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5c2,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xff9b26,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), coreMat);
    core.scale.set(0.95, 0.95, 2.4);
    const finA = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.24, 5), flareMat);
    finA.rotation.x = -Math.PI / 2;
    finA.position.z = -0.09;
    const finB = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.048), flareMat);
    const finC = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.26), flareMat);
    const finD = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.036), coreMat);
    finD.rotation.z = Math.PI / 4;
    const finE = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.036), coreMat);
    finE.rotation.z = -Math.PI / 4;
    this.muzzleGroup.add(core, finA, finB, finC, finD, finE);
    this.muzzleGroup.position.set(0, 0.038, -0.78);
    this.muzzleGroup.visible = false;

    this.muzzleLight = new THREE.PointLight(0xffb442, 0, 26, 1.8);
    this.muzzleLight.position.set(0, 0.06, -0.82);
    this.root.add(this.muzzleGroup, this.muzzleLight);
  }

  _buildAll() {
    const m = this._mats();

    // 1. RIFLEMAN: Sculpted M1917 Battle Rifle (wood grain stock + gleaming steel receiver & iron sights)
    {
      const g = new THREE.Group();
      const butt = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.115, 0.28), m.wood);
      butt.position.set(0, -0.032, 0.22);
      butt.rotation.x = 0.06;
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.09, 0.07), m.wood);
      grip.position.set(0, -0.062, 0.08);
      grip.rotation.x = 0.42;
      const forend = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.066, 0.42), m.wood);
      forend.position.set(0, -0.008, -0.22);
      const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.072, 0.022), m.steel);
      band1.position.set(0, -0.004, -0.18);
      const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.072, 0.022), m.steel);
      band2.position.set(0, -0.004, -0.38);

      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.24), m.steel);
      receiver.position.set(0, 0.028, -0.02);
      const ejectionPort = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.07), m.steelDark);
      ejectionPort.position.set(0.026, 0.042, -0.01);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.021, 0.62, 12), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.036, -0.44);
      const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.055, 10), m.steelDark);
      muzzleBrake.rotation.x = Math.PI / 2;
      muzzleBrake.position.set(0, 0.036, -0.74);

      const bolt = new THREE.Group();
      const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.055, 8), m.brass);
      boltStem.rotation.z = Math.PI / 2;
      boltStem.position.set(0.042, 0.036, 0.01);
      const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), m.brass);
      boltKnob.position.set(0.072, 0.036, 0.01);
      bolt.add(boltStem, boltKnob);

      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.075, 0.068), m.brass);
      clip.position.set(0, 0.03, -0.02);
      clip.visible = false;

      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.085, -0.072, -0.22);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.085, -0.105, 0.14);

      g.add(butt, grip, forend, band1, band2, receiver, ejectionPort, barrel, muzzleBrake, bolt, clip, leftArm, rightArm);
      g.userData = { bolt, clip, leftArm, rightArm, restPos: new THREE.Vector3(0.20, -0.19, -0.36), adsPos: new THREE.Vector3(0, -0.095, -0.27), muzzleZ: -0.78 };
      this.models.rifleman = g;
      this.root.add(g);
    }

    // 2. ENGINEER: Sculpted Drum-Mag SMG with Cooling Shroud & Animated Drum Swap
    {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.078, 0.32), m.steel);
      body.position.set(0, 0.018, -0.06);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.24), m.steelDark);
      topRail.position.set(0, 0.062, -0.06);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.088, 0.24), m.wood);
      stock.position.set(0, -0.022, 0.18);
      const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.10, 0.052), m.wood);
      pistolGrip.position.set(0, -0.068, 0.04);
      pistolGrip.rotation.x = 0.24;
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.030, 0.34, 12), m.steelDark);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.024, -0.38);
      const barrelTip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.10, 10), m.steel);
      barrelTip.rotation.x = Math.PI / 2;
      barrelTip.position.set(0, 0.024, -0.58);
      const drum = new THREE.Group();
      const drumCore = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.058, 18), m.steelDark);
      drumCore.rotation.x = Math.PI / 2;
      const drumFace = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.062, 14), m.steel);
      drumFace.rotation.x = Math.PI / 2;
      const drumWind = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.016, 0.066), m.brass);
      drum.add(drumCore, drumFace, drumWind);
      drum.position.set(0, -0.075, -0.17);

      const chHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.042, 8), m.brass);
      chHandle.rotation.z = Math.PI / 2;
      chHandle.position.set(0.044, 0.034, -0.04);

      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.085, -0.09, -0.17);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.08, -0.10, 0.12);

      g.add(body, topRail, stock, pistolGrip, shroud, barrelTip, drum, chHandle, leftArm, rightArm);
      g.userData = { drum, chHandle, leftArm, rightArm, restPos: new THREE.Vector3(0.20, -0.20, -0.34), adsPos: new THREE.Vector3(0, -0.10, -0.25), muzzleZ: -0.64 };
      this.models.engineer = g;
      this.root.add(g);
    }

    // 3. SCOUT: Scoped Marksman Rifle with Multi-Ring Brass/Steel Scope & Tinted Lens
    {
      const g = new THREE.Group();
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.098, 0.72), m.wood);
      stock.position.set(0, -0.02, -0.06);
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.064, 0.24), m.steel);
      receiver.position.set(0, 0.026, -0.04);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.74, 12), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.034, -0.50);
      const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 12), m.steelDark);
      suppressor.rotation.x = Math.PI / 2;
      suppressor.position.set(0, 0.034, -0.88);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.023, 0.34, 14), m.steelDark);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.092, -0.11);
      const lensRear = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), m.lens);
      lensRear.rotation.x = Math.PI / 2;
      lensRear.position.set(0, 0.092, 0.06);
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.006, 6, 12), m.brass);
      ring1.position.set(0, 0.092, -0.02);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.006, 6, 12), m.brass);
      ring2.position.set(0, 0.092, -0.20);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.056, 8), m.brass);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(0.044, 0.034, 0.02);

      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.085, -0.075, -0.26);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.085, -0.105, 0.14);

      g.add(stock, receiver, barrel, suppressor, scope, lensRear, ring1, ring2, bolt, leftArm, rightArm);
      g.userData = { bolt, leftArm, rightArm, restPos: new THREE.Vector3(0.21, -0.19, -0.37), adsPos: new THREE.Vector3(0, -0.092, -0.18), muzzleZ: -0.96 };
      this.models.scout = g;
      this.root.add(g);
    }

    // 4. MEDIC: Compact Trench Carbine
    {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.060, 0.076, 0.34), m.steel);
      body.position.set(0, 0.015, -0.08);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.092, 0.22), m.wood);
      grip.position.set(0, -0.024, 0.15);
      const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.060, 0.22), m.wood);
      handguard.position.set(0, 0.004, -0.28);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.34, 12), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.022, -0.40);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.155, 0.044), m.steelDark);
      mag.position.set(0, -0.085, -0.14);
      mag.rotation.x = 0.15;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.028, 0.028), m.redCross);
      cross.position.set(-0.032, 0.016, -0.04);

      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.08, -0.08, -0.20);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.08, -0.10, 0.12);

      g.add(body, grip, handguard, barrel, mag, cross, leftArm, rightArm);
      g.userData = { mag, leftArm, rightArm, restPos: new THREE.Vector3(0.20, -0.19, -0.34), adsPos: new THREE.Vector3(0, -0.095, -0.24), muzzleZ: -0.58 };
      this.models.medic = g;
      this.root.add(g);
    }

    // 5. ENGINEER SAPPER HAMMER
    {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.024, 0.42, 10), m.wood);
      handle.position.set(0, 0.05, 0);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10), m.brass);
      collar.position.set(0, 0.22, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.064, 0.19), m.steel);
      head.position.set(0, 0.255, -0.015);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.04, -0.16, 0.14);
      g.add(handle, collar, head, rightArm);
      g.userData = { restPos: new THREE.Vector3(0.24, -0.22, -0.40) };
      this.models.hammer = g;
      this.root.add(g);
    }

    // 6. MEDIC BANDAGE ROLL
    {
      const g = new THREE.Group();
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.092, 16), m.bandage);
      roll.rotation.z = Math.PI / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.009, 0.22), m.bandage);
      strip.position.set(-0.04, -0.02, -0.08);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.012), m.redCross);
      crossH.position.set(0, 0.058, 0);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.14, -0.12, 0.08);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.14, -0.12, 0.08);
      g.add(roll, strip, crossH, leftArm, rightArm);
      g.userData = { roll, strip, leftArm, rightArm, restPos: new THREE.Vector3(0.0, -0.20, -0.36) };
      this.models.bandage = g;
      this.root.add(g);
    }

    // 7. LOGISTICS CRATE
    {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.34), m.crateSupply);
      const ropeL = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.011, 6, 12), m.rope);
      ropeL.rotation.y = Math.PI / 2;
      ropeL.position.set(-0.22, 0.02, 0);
      const ropeR = ropeL.clone();
      ropeR.position.set(0.22, 0.02, 0);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.24, -0.04, 0.14);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.24, -0.04, 0.14);
      g.add(box, ropeL, ropeR, leftArm, rightArm);
      g.userData = { box, matSupply: m.crateSupply, matShell: m.crateShell, restPos: new THREE.Vector3(0, -0.24, -0.48) };
      this.models.crate = g;
      this.root.add(g);
    }
  }

  setMode(mode, crateKind = 'supply') {
    this.activeMode = mode;
    for (const [k, m] of Object.entries(this.models)) {
      m.visible = k === mode;
    }
    if (mode === 'crate' && this.models.crate) {
      const ud = this.models.crate.userData;
      ud.box.material = crateKind === 'shell' ? ud.matShell : ud.matSupply;
    }
  }

  triggerShot() { this.triggerFire(); }

  triggerFire() {
    this.recoilKick = 1.0;
    this.recoilRoll = (Math.random() - 0.5) * 0.065;
    this.muzzleFlashT = 0.068;
    const m = this.models[this.activeMode];
    if (m && this.muzzleGroup) {
      const mz = m.userData.muzzleZ || -0.72;
      this._muzzlePosition(m, 0.036, mz, this.muzzleGroup.position);
      this.muzzleGroup.rotation.z = Math.random() * Math.PI * 2;
      this.muzzleGroup.visible = true;
      this._muzzlePosition(m, 0.06, mz - 0.08, this.muzzleLight.position);
      this.muzzleLight.intensity = 3.8;
    }
  }

  startReload() {
    this.reloading = true;
    this.reloadProgress = 0;
  }

  triggerHammer() {
    this.hammerSwing = 1.0;
  }

  update(dt, opts = {}) {
    const isMoving = !!opts.moving;
    const moveSpeed = opts.sprinting ? 9.6 : opts.crouching ? 3.8 : 6.4;
    const isAds = !!opts.ads;
    const isBandaging = !!opts.bandaging;
    const isScoped = !!opts.scoped;
    if (typeof opts.reloading === 'boolean') this.reloading = opts.reloading;
    if (typeof opts.reloadProgress === 'number') this.reloadProgress = opts.reloadProgress;

    this.root.visible = !isScoped;
    const m = this.models[this.activeMode];
    if (!m) return;

    this.recoilKick = Math.max(0, this.recoilKick - dt * 8.2);
    this.recoilRoll *= Math.max(0, 1 - dt * 12);
    this.hammerSwing = Math.max(0, this.hammerSwing - dt * 3.8);
    if (this.muzzleFlashT > 0) {
      this.muzzleFlashT = Math.max(0, this.muzzleFlashT - dt);
      const frac = this.muzzleFlashT / 0.068;
      if (this.muzzleLight) this.muzzleLight.intensity = frac * (this.attachments?.suppressor ? 1.1 : 5.2);
      if (this.muzzleGroup) {
        const mz = m.userData.muzzleZ || -0.72;
        this._muzzlePosition(m, 0.036, mz, this.muzzleGroup.position);
        this.muzzleGroup.visible = this.muzzleFlashT > 0;
        const sc = 0.72 + frac * 0.68;
        this.muzzleGroup.scale.set(sc, sc, sc);
      }
    }

    const targetAds = (isAds && !this.reloading && m.userData.adsPos) ? 1 : 0;
    this.adsAmount += (targetAds - this.adsAmount) * Math.min(1, dt * 16);
    if (Math.abs(targetAds - this.adsAmount) < 0.001) this.adsAmount = targetAds;
    if (this.recoilKick < 0.001) this.recoilKick = 0;
    if (Math.abs(this.recoilRoll) < 0.0001) this.recoilRoll = 0;

    const targetSprint = (opts.sprinting && isMoving && !isAds && !this.reloading) ? 1 : 0;
    this.sprintAmount += (targetSprint - this.sprintAmount) * Math.min(1, dt * 9.5);
    if (Math.abs(targetSprint - this.sprintAmount) < 0.001) this.sprintAmount = targetSprint;

    this.bobT += dt * (isMoving ? (opts.sprinting ? 11.4 : 7.8) : 1.5);
    const bobScale = isMoving ? (1 + this.sprintAmount * 0.75) : 0.14;
    const bobX = Math.cos(this.bobT) * 0.013 * bobScale;
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.015 * bobScale;

    const a = this.adsAmount;
    const rest = m.userData.restPos;
    const hipPos = (this._hipPos ||= new THREE.Vector3()).copy(rest);
    hipPos.x += bobX - this.sprintAmount * 0.042;
    hipPos.y -= bobY + this.sprintAmount * 0.062;
    hipPos.z += this.recoilKick * 0.072 + this.sprintAmount * 0.025;
    const hipEuler = (this._hipEuler ||= new THREE.Euler()).set(
      this.recoilKick * 0.175 - this.sprintAmount * 0.19,
      this.sprintAmount * 0.34,
      this.recoilRoll + this.sprintAmount * 0.15
    );

    const sight = this._activeSight(m);
    if (sight && a > 0) {
      // Very small ADS bob and recoil rotate the weapon around its sight tip.
      // Recoil kick decays to zero, leaving both sights on the camera axis.
      const movingAmp = isMoving ? 1 : 0;
      const adsEuler = (this._adsEuler ||= new THREE.Euler()).set(
        this.recoilKick * 0.045 + Math.sin(this.bobT * 2) * 0.003 * movingAmp,
        Math.cos(this.bobT) * 0.004 * movingAmp,
        this.recoilRoll * 0.45 + Math.cos(this.bobT) * 0.010 * movingAmp
      );
      const hq = (this._hipQ ||= new THREE.Quaternion()).setFromEuler(hipEuler);
      const aq = (this._adsQ ||= new THREE.Quaternion()).setFromEuler(adsEuler);
      m.quaternion.copy(hq).slerp(aq, a);
      const adsPos = deriveAdsPosition(
        sight.point, sight.pos.z + this.recoilKick * 0.025, aq,
        (this._adsTemp ||= new THREE.Vector3())
      );
      m.position.lerpVectors(hipPos, adsPos, a);
    } else {
      m.position.copy(hipPos);
      m.rotation.copy(hipEuler);
    }

    if (!this.reloading && m.userData.adsArmRest) {
      for (const { arm, pos } of m.userData.adsArmRest) {
        arm.position.set(pos.x * (1 + a * 0.35), pos.y - a * 0.055, pos.z - a * 0.12);
      }
    }

    if (this.reloading) {
      const p = Math.min(1, this.reloadProgress);

      if (this.activeMode === 'engineer') {
        const { drum, chHandle, leftArm } = m.userData;
        m.rotation.z = Math.sin(p * Math.PI) * 0.34;
        m.rotation.x = Math.sin(p * Math.PI) * 0.18;
        if (p < 0.25) {
          const t = p / 0.25;
          drum.position.set(0, -0.075 - t * 0.22, -0.17);
          leftArm.position.set(-0.085, -0.09 - t * 0.16, -0.17);
        } else if (p < 0.65) {
          const t = (p - 0.25) / 0.40;
          drum.position.set(-0.18 * (1 - t), -0.30 + t * 0.225, -0.17);
          leftArm.position.set(-0.085 - 0.08 * (1 - t), -0.25 + t * 0.16, -0.17);
        } else if (p < 0.85) {
          const t = Math.sin(((p - 0.65) / 0.20) * Math.PI);
          drum.position.set(0, -0.075, -0.17);
          chHandle.position.z = -0.04 + t * 0.08;
        } else {
          drum.position.set(0, -0.075, -0.17);
          chHandle.position.z = -0.04;
          leftArm.position.set(-0.085, -0.09, -0.17);
        }
      } else if (this.activeMode === 'rifleman' || this.activeMode === 'scout') {
        const { bolt, clip } = m.userData;
        m.rotation.z = Math.sin(p * Math.PI) * 0.26;
        if (bolt) {
          const bPhase = p < 0.25 ? p / 0.25 : p > 0.78 ? 1 - (p - 0.78) / 0.22 : 1;
          bolt.position.z = bPhase * 0.09;
        }
        if (clip) {
          clip.visible = p > 0.28 && p < 0.74;
          const cp = (p - 0.28) / 0.46;
          clip.position.y = 0.13 - Math.min(1, cp * 1.4) * 0.10;
        }
      } else if (this.activeMode === 'medic') {
        const { mag } = m.userData;
        m.rotation.z = Math.sin(p * Math.PI) * 0.28;
        if (mag) mag.position.y = -0.085 - Math.sin(p * Math.PI) * 0.16;
      }
    } else {
      if (m.userData.clip) m.userData.clip.visible = false;
      if (m.userData.bolt) m.userData.bolt.position.z = 0;
      if (m.userData.drum) m.userData.drum.position.set(0, -0.075, -0.17);
      if (m.userData.chHandle) m.userData.chHandle.position.z = -0.04;
      if (m.userData.mag) m.userData.mag.position.y = -0.085;
    }

    if (this.activeMode === 'hammer' && this.hammerSwing > 0) {
      const s = Math.sin(this.hammerSwing * Math.PI);
      m.rotation.x = -s * 1.05;
      m.position.z -= s * 0.14;
    }

    if (this.activeMode === 'bandage') {
      const { roll, leftArm, rightArm } = m.userData;
      const spd = isBandaging ? 7.5 : 1.5;
      this.bandageT += dt * spd;
      roll.position.x = Math.cos(this.bandageT) * (isBandaging ? 0.085 : 0.015);
      roll.position.y = Math.sin(this.bandageT) * (isBandaging ? 0.045 : 0.01);
      roll.rotation.x = this.bandageT * 1.4;
      rightArm.position.x = 0.14 + roll.position.x * 0.5;
      leftArm.position.y = -0.12 + Math.sin(this.bandageT) * 0.015;
    }

    if (this.activeMode === 'crate') {
      m.position.y += Math.sin(this.bobT * 1.4) * 0.004;
    }
  }
}

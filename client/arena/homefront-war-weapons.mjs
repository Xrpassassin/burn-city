// Homefront: Zombie War — First-Person Viewmodels & Multi-Stage Reload Animations
// Classes:
//  - RIFLEMAN: Bolt/semi Battle Rifle (multi-stage clip + bolt reload) + Frag Grenade
//  - ENGINEER: Drum-Mag SMG (multi-stage drum detach -> swap -> seat -> charging handle!) + Sapper Hammer
//  - SCOUT:    Scoped Sniper Rifle (dark-vignette mil-dot ADS + bolt cycle) + Spotting Flare
//  - MEDIC:    Trench SMG + First-Person White Bandage Roll (physical wrapping animation)
//  - LOGISTICS: First-Person Rope-Handled Wooden Supply / Artillery Shell Crate

import * as THREE from 'three';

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

export class FirstPersonRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.camera.add(this.root);

    this.models = {};
    this.activeMode = 'rifleman'; // 'rifleman'|'engineer'|'scout'|'medic'|'hammer'|'bandage'|'crate'
    this.recoilKick = 0;
    this.reloadProgress = 0;
    this.reloading = false;
    this.hammerSwing = 0;
    this.bandageT = 0;
    this.adsAmount = 0;
    this.bobT = 0;

    this._buildAll();
    this.setMode('rifleman');
  }

  _mats() {
    return {
      wood: new THREE.MeshStandardMaterial({ color: 0x6f4728, roughness: 0.78 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x2e3338, roughness: 0.42, metalness: 0.72 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xb69346, roughness: 0.35, metalness: 0.78 }),
      sleeve: new THREE.MeshStandardMaterial({ color: 0x4c5840, roughness: 0.9 }),
      glove: new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.85 }),
      bandage: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.92 }),
      crateSupply: new THREE.MeshStandardMaterial({ color: 0xb5884a, roughness: 0.85 }),
      crateShell: new THREE.MeshStandardMaterial({ color: 0x4a5e3c, roughness: 0.82 }),
      rope: new THREE.MeshStandardMaterial({ color: 0xc9b280, roughness: 0.95 }),
    };
  }

  _makeArm(m, side = 1) {
    const g = new THREE.Group();
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.34), m.sleeve);
    forearm.position.set(0, 0, 0.16);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.068, 0.10), m.glove);
    hand.position.set(0, 0.005, -0.02);
    g.add(forearm, hand);
    g.position.set(side * 0.12, -0.09, 0.12);
    return g;
  }

  _buildAll() {
    const m = this._mats();

    // 1. RIFLEMAN: Wooden-stock Battle Rifle with animated bolt & clip
    {
      const g = new THREE.Group();
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.11, 0.44), m.wood);
      stock.position.set(0, -0.02, 0.14);
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.075, 0.32), m.steel);
      receiver.position.set(0, 0.018, -0.10);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.56, 8), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.028, -0.44);
      const sight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.032, 0.018), m.steel);
      sight.position.set(0, 0.055, -0.66);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.018, 0.04), m.brass);
      bolt.position.set(0.042, 0.03, -0.06);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.09, 0.09), m.steel);
      mag.position.set(0, -0.05, -0.12);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.08, -0.07, -0.22);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.06, -0.08, 0.16);
      g.add(stock, receiver, barrel, sight, bolt, mag, leftArm, rightArm);
      g.userData = { bolt, mag, leftArm, hipPos: new THREE.Vector3(0.24, -0.22, -0.44), adsPos: new THREE.Vector3(0, -0.115, -0.34) };
      this.models.rifleman = g;
      this.root.add(g);
    }

    // 2. ENGINEER: Drum-Mag SMG with multi-stage drum swap + charging handle!
    {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.085, 0.42), m.steel);
      body.position.set(0, 0.01, -0.10);
      const woodGrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.24), m.wood);
      woodGrip.position.set(0, -0.03, 0.16);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.34, 8), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.02, -0.40);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.055, 14), m.steel);
      drum.rotation.x = Math.PI / 2;
      drum.position.set(0, -0.085, -0.15);
      const chargeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.028), m.brass);
      chargeHandle.position.set(-0.045, 0.038, -0.08);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.09, -0.09, -0.18);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.06, -0.08, 0.14);
      g.add(body, woodGrip, barrel, drum, chargeHandle, leftArm, rightArm);
      g.userData = { mag: drum, bolt: chargeHandle, leftArm, hipPos: new THREE.Vector3(0.23, -0.22, -0.42), adsPos: new THREE.Vector3(0, -0.12, -0.34) };
      this.models.engineer = g;
      this.root.add(g);
    }

    // 3. SCOUT: Long-Barrel Scoped Sniper Rifle
    {
      const g = new THREE.Group();
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.105, 0.48), m.wood);
      stock.position.set(0, -0.02, 0.14);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.018, 0.72, 8), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.026, -0.48);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.34, 10), m.steel);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.085, -0.16);
      const scopeRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 12), m.brass);
      scopeRing.position.set(0, 0.085, -0.32);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.018, 0.036), m.brass);
      bolt.position.set(0.044, 0.03, -0.05);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.085), m.steel);
      mag.position.set(0, -0.05, -0.14);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.08, -0.07, -0.25);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.06, -0.08, 0.16);
      g.add(stock, barrel, scope, scopeRing, bolt, mag, leftArm, rightArm);
      g.userData = { bolt, mag, leftArm, hipPos: new THREE.Vector3(0.24, -0.23, -0.44), adsPos: new THREE.Vector3(0, -0.11, -0.28) };
      this.models.scout = g;
      this.root.add(g);
    }

    // 4. MEDIC: Compact Trench Carbine
    {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.38), m.steel);
      body.position.set(0, 0.01, -0.10);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.24), m.wood);
      stock.position.set(0, -0.025, 0.14);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.30, 8), m.steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.02, -0.36);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.14, 0.05), m.steel);
      mag.position.set(0, -0.09, -0.14);
      mag.rotation.x = 0.12;
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 0.025), m.brass);
      bolt.position.set(0.04, 0.032, -0.08);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.08, -0.08, -0.18);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.06, -0.08, 0.14);
      g.add(body, stock, barrel, mag, bolt, leftArm, rightArm);
      g.userData = { mag, bolt, leftArm, hipPos: new THREE.Vector3(0.22, -0.22, -0.40), adsPos: new THREE.Vector3(0, -0.115, -0.33) };
      this.models.medic = g;
      this.root.add(g);
    }

    // 5. ENGINEER HAMMER (for building blue holographic fortifications!)
    {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 8), m.wood);
      handle.position.set(0, -0.02, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.16), m.steel);
      head.position.set(0, 0.19, -0.02);
      const arm = this._makeArm(m, 1);
      arm.position.set(0.04, -0.16, 0.08);
      g.add(handle, head, arm);
      g.userData = { hipPos: new THREE.Vector3(0.28, -0.22, -0.42), adsPos: new THREE.Vector3(0.28, -0.22, -0.42) };
      this.models.hammer = g;
      this.root.add(g);
    }

    // 6. MEDIC BANDAGE ROLL (physical first-person wrapping animation!)
    {
      const g = new THREE.Group();
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 12), m.bandage);
      roll.rotation.z = Math.PI / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.065), m.bandage);
      strip.position.set(-0.08, -0.01, 0);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.14, -0.07, 0.08);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.14, -0.07, 0.08);
      g.add(roll, strip, leftArm, rightArm);
      g.userData = { roll, hipPos: new THREE.Vector3(0.0, -0.24, -0.44), adsPos: new THREE.Vector3(0.0, -0.24, -0.44) };
      this.models.bandage = g;
      this.root.add(g);
    }

    // 7. CARRIED CRATE (both hands gripping rope handles in first person!)
    {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.30, 0.34), m.crateSupply);
      const ropeL = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 6, 12), m.rope);
      ropeL.position.set(-0.24, 0.02, 0); ropeL.rotation.y = Math.PI / 2;
      const ropeR = ropeL.clone();
      ropeR.position.set(0.24, 0.02, 0);
      const leftArm = this._makeArm(m, -1);
      leftArm.position.set(-0.26, -0.02, 0.08);
      const rightArm = this._makeArm(m, 1);
      rightArm.position.set(0.26, -0.02, 0.08);
      g.add(box, ropeL, ropeR, leftArm, rightArm);
      g.userData = { box, supplyMat: m.crateSupply, shellMat: m.crateShell, hipPos: new THREE.Vector3(0, -0.27, -0.52), adsPos: new THREE.Vector3(0, -0.27, -0.52) };
      this.models.crate = g;
      this.root.add(g);
    }
  }

  setMode(mode, crateKind = 'supply') {
    this.activeMode = mode;
    for (const [k, g] of Object.entries(this.models)) {
      g.visible = (k === mode);
    }
    if (mode === 'crate' && this.models.crate) {
      const u = this.models.crate.userData;
      u.box.material = crateKind === 'shell' ? u.shellMat : u.supplyMat;
    }
  }

  setVisible(v) {
    this.root.visible = v;
  }

  triggerShot(kick = 0.08) {
    this.recoilKick = Math.min(0.18, this.recoilKick + kick);
  }

  triggerHammer() {
    this.hammerSwing = 1.0;
  }

  update(dt, { moving, sprinting, crouching, ads, reloading, reloadProgress, bandaging, scoped }) {
    // Hide viewmodel when looking through Scout sniper scope
    this.root.visible = !scoped;
    const g = this.models[this.activeMode];
    if (!g) return;

    // Smooth hip <-> ADS interpolation
    const targetAds = ads && !reloading && !['hammer', 'bandage', 'crate'].includes(this.activeMode) ? 1 : 0;
    this.adsAmount += (targetAds - this.adsAmount) * Math.min(1, dt * 14);
    this.recoilKick = Math.max(0, this.recoilKick - dt * 0.55);

    // Idle sway + realistic walk/sprint bob
    const speed = moving ? (sprinting ? 11.5 : (crouching ? 5.2 : 8.2)) : 1.8;
    this.bobT += dt * speed;
    const amp = moving ? (sprinting ? 0.022 : 0.012) : 0.0028;
    const adsDamp = 1 - this.adsAmount * 0.82;
    const bobX = Math.cos(this.bobT) * amp * adsDamp;
    const bobY = Math.abs(Math.sin(this.bobT)) * amp * 1.15 * adsDamp;

    const u = g.userData;
    g.position.lerpVectors(u.hipPos, u.adsPos, this.adsAmount);
    g.position.x += bobX;
    g.position.y -= bobY;
    g.position.z += this.recoilKick * 0.45;
    g.rotation.set(this.recoilKick * 1.35, 0, crouching ? 0.08 * adsDamp : 0);

    // Multi-stage animated reloads (stage 1: detach/drop mag, stage 2: seat fresh mag, stage 3: rack bolt/charging handle!)
    if (reloading && u.mag && u.bolt && u.leftArm) {
      const p = reloadProgress; // 0..1
      g.rotation.z = Math.sin(p * Math.PI) * 0.34;
      g.rotation.x += Math.sin(p * Math.PI) * 0.16;
      if (p < 0.38) {
        // Stage 1: left hand detaches & pulls drum/mag down
        const k = p / 0.38;
        u.mag.position.y = -0.085 - k * 0.18;
        u.leftArm.position.y = -0.08 - k * 0.12;
      } else if (p < 0.72) {
        // Stage 2: fresh drum/mag seats upward into receiver
        const k = (p - 0.38) / 0.34;
        u.mag.position.y = -0.265 + k * 0.18;
        u.leftArm.position.y = -0.20 + k * 0.12;
      } else {
        // Stage 3: bolt / charging handle pulled back and released!
        const k = Math.sin(((p - 0.72) / 0.28) * Math.PI);
        u.mag.position.y = -0.085;
        u.bolt.position.z = -0.07 + k * 0.09;
        u.leftArm.position.y = -0.07;
      }
    } else if (u.mag && u.bolt) {
      u.mag.position.y = this.activeMode === 'rifleman' || this.activeMode === 'scout' ? -0.05 : -0.085;
      u.bolt.position.z = -0.07;
    }

    // Engineer hammer swing
    if (this.activeMode === 'hammer' && this.hammerSwing > 0) {
      this.hammerSwing = Math.max(0, this.hammerSwing - dt * 3.8);
      const sw = Math.sin(this.hammerSwing * Math.PI);
      g.rotation.x -= sw * 1.15;
      g.position.z -= sw * 0.16;
    }

    // Medic bandage wrapping animation
    if (this.activeMode === 'bandage' && bandaging) {
      this.bandageT += dt * 7.5;
      g.position.x += Math.cos(this.bandageT) * 0.05;
      g.position.y += Math.sin(this.bandageT) * 0.04;
      if (u.roll) u.roll.rotation.x = this.bandageT * 2;
    }
  }
}

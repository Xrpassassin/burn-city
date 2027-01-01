// Homefront: Zombie War — Live-Action FPS Engine
// Combines WHOLEHOG live-action FPS (trenches, gunplay, supply truck, hologram builder,
// field artillery, BF1 HUD) + Fallout 4 (personal defendable Homefront, recruitable &
// assignable 3D survivors) + DayZ (in-world scavenging, survival, blueprints) + PvP & Vehicles.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as GC from './gait-clips.mjs';
import * as ZG from './zombie-gait.mjs';
import { WarAudio } from './homefront-war-audio.mjs';
import { WarWorld, getTerrainHeight, WORLD_BOUNDS } from './homefront-war-world.mjs';
import { createOutdoorEnvMap } from './homefront-war-pbr.mjs';
import { FirstPersonRig, CLASS_CONFIG, SCOPE_LEVELS, BASE_AIM_FOV, zoomSensitivityScale } from './homefront-war-weapons.mjs';
import { VehicleManager, VEHICLE_SPECS } from './homefront-war-vehicles.mjs';
import { TycoonWorkshop } from './homefront-war-tycoon.mjs';
import { BREACH_RANGE, breachEligibility, breachPositionError } from './homefront-breach-rules.mjs';
import { createWarTouchControls } from './homefront-war-touch.mjs';

const FORT_ORDER = ['turret', 'floodlight', 'gate', 'sandbag', 'wire', 'trench', 'garden', 'workbench', 'guardpost', 'ammo', 'artillery'];
const FORT_COSTS = { sandbag: 25, wire: 20, trench: 35, ammo: 30, guardpost: 40, artillery: 50, turret: 75, floodlight: 35, gate: 45, garden: 40, workbench: 55 };
const FORT_UPGRADE_COSTS = { 2: 35, 3: 65 };
const FORT_TIER_NAMES = { 1: 'Wood/Sandbag', 2: 'Scrap Metal', 3: 'Reinforced Concrete' };
const SURVIVOR_ROLES = ['guard', 'scavenger', 'medic', 'crafter', 'artillery'];
const SURVIVOR_MODEL_URL = './assets/community/homefront-male-survivor.glb';
const ATTACHMENT_META = {
  suppressor: { label: 'SUPPRESSOR', desc: '-65% gunshot noise radius, muffled SFX & muted flash for night stealth.' },
  ext_mag:    { label: 'EXTENDED MAG', desc: '+50% magazine capacity on every class primary weapon.' },
  optic:      { label: 'TACTICAL OPTIC', desc: 'Variable 2× / 4× optical sight with tighter aim spread.' },
};
// Realistic, rigged CC-BY infected only (see assets/zombies/ATTRIBUTION-SKETCHFAB.md).
// The blocky Quaternius / Ash / Rust / Frost models are intentionally NOT used in Homefront: Zombie War.
const ZOMBIE_MODELS = {
  aiden: {
    url: './assets/zombies/zombie-aiden.glb',
    clips: { idle: ['Idle'], walk: ['Walk1'], run: ['Walk1'], attack: ['Attack1.001'] },
    head: /^head\.?x/i, eyes: /^Sphere/i,
  },
  hazmat: {
    url: './assets/zombies/zombie-hazmat.glb',
    clips: { idle: ['Zombie_Idle'], walk: ['Zombie_Walk_Root'], run: ['Zombie_Walk_Root'], attack: ['Zombie_Skill'] },
    head: /Head_06$/i, eyes: null,
  },
  thin: {
    url: './assets/zombies/zombie-thin.glb',
    clips: { idle: ['idle'], walk: ['walk2', 'walk'], run: ['run', 'walk2'], attack: ['attack1_r', 'attack1_l'] },
    head: /^head$/i, eyes: null,
  },
};
// Each archetype gets its own designated realistic model (+ scale / grime tint for readability).
const ZOMBIE_ARCHETYPE_LOOK = {
  shambler: { model: 'aiden', height: 1.80, tint: 0xffffff },
  sprinter: { model: 'thin', height: 1.74, tint: 0xf0e6e0 },
  brute:    { model: 'hazmat', height: 2.18, tint: 0xd9d2b8 },
  spitter:  { model: 'aiden', height: 1.84, tint: 0xc6d6a6 },
  breaker:  { model: 'hazmat', height: 2.42, tint: 0xb9a79c },
};
const zombieLook = type => ZOMBIE_ARCHETYPE_LOOK[type] || ZOMBIE_ARCHETYPE_LOOK.shambler;

// Gameplay moves zombies server-side; strip horizontal root/hip travel so walk cycles stay in place.
function stripHorizontalRootMotion(clip) {
  const c = clip.clone();
  for (const track of c.tracks) {
    if (!track.name.endsWith('.position') || !/(root|hips|armature)/i.test(track.name)) continue;
    const v = track.values;
    if (!v || v.length < 6) continue;
    const x = v[0], z = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x; v[i + 2] = z; }
  }
  return c;
}

function findClip(anims, names) {
  for (const n of names || []) {
    const c = anims.find(a => a.name === n);
    if (c) return c;
  }
  return null;
}

const $ = id => document.getElementById(id);

function getOwnerKey() {
  try {
    let k = localStorage.getItem('hf_war_owner');
    if (!k) {
      k = 'cmdr-' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem('hf_war_owner', k);
    }
    return k;
  } catch {
    return 'cmdr-guest';
  }
}

const SURVIVOR_ROLE_COLORS = { guard: 0x3b78d6, scavenger: 0xd6a03b, medic: 0x56d984, crafter: 0xc57bff, artillery: 0xe05844 };
const SURVIVOR_ROLE_LABELS = { guard: 'GUARD', scavenger: 'SCAVENGER', medic: 'MEDIC', crafter: 'CRAFTER', artillery: 'GUNNER' };

function survivorShortName(name) {
  const parts = String(name || 'Survivor').trim().split(/\s+/);
  return parts.length > 1 && /\.$/.test(parts[0]) ? parts.slice(1).join(' ') : parts.join(' ');
}

function makeSurvivorNameplate() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1, 1, 1);
  sprite.visible = false; // replaced by crisp screen-space DOM nameplates
  sprite.position.y = 2.5;
  sprite.renderOrder = 20;
  sprite.frustumCulled = false;
  sprite.userData.canvas = canvas;
  sprite.userData.text = '';
  return sprite;
}

function paintSurvivorNameplate(sprite, text, colorHex) {
  if (!sprite || sprite.userData.text === text) return;
  sprite.userData.text = text;
  const canvas = sprite.userData.canvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 34px system-ui, -apple-system, Segoe UI, sans-serif';
  const w = Math.min(500, ctx.measureText(text).width + 44);
  const x = (canvas.width - w) / 2;
  ctx.fillStyle = 'rgba(8, 11, 14, 0.72)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, 18, w, 74, 18); else ctx.rect(x, 18, w, 74);
  ctx.fill();
  const col = '#' + colorHex.toString(16).padStart(6, '0');
  ctx.strokeStyle = col;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#f4f7fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, 56, 480);
  sprite.material.map.needsUpdate = true;
}

// Field-Tac hairline ruler compass: ticks every 5°, labeled every 45°, scrolled by heading.
const COMPASS_PX_PER_DEG = 3.2;
function _updateCompassRuler(deg) {
  if (typeof document === 'undefined') return;
  const track = document.getElementById('compass-track');
  if (!track) return;
  if (!track.childElementCount) {
    const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    let html = '';
    for (let d = -360; d <= 720; d += 5) {
      const n = ((d % 360) + 360) % 360;
      const cls = n % 45 === 0 ? 'maj' : n % 15 === 0 ? 'mid' : '';
      const lab = n % 45 === 0 ? `<b>${labels[n / 45]}</b>` : '';
      const card = n % 90 === 0 ? ' card' : ' ord';
      html += `<span class="hf-ct ${cls}${lab ? card : ''}" style="left:${((d + 360) * COMPASS_PX_PER_DEG).toFixed(1)}px">${lab}</span>`;
    }
    track.innerHTML = html;
  }
  const half = (track.parentElement?.clientWidth || 0) / 2;
  const x = half - (deg + 360) * COMPASS_PX_PER_DEG;
  const key = x.toFixed(1);
  if (track.dataset.x !== key) { track.dataset.x = key; track.style.transform = `translateX(${key}px)`; }
}

export class HomefrontWarApp {
  static _loadAutoFirePref() {
    const touch = !!(typeof window !== 'undefined' && window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || ((window.matchMedia('(hover: none)').matches) && (navigator.maxTouchPoints || 0) > 0)));
    try {
      const saved = localStorage.getItem('hf_war_autofire');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {}
    return touch;
  }

  constructor() {
    this.ownerKey = getOwnerKey();
    this.audio = new WarAudio();
    this.keys = {};
    this.mouseDown = false;
    this.adsDown = false;
    this.deployed = false;
    this.pointerLocked = false;
    this.dragging = false;

    // Player live-action FPS state
    this.cls = 'rifleman';
    this.pos = new THREE.Vector3(-110, getTerrainHeight(-110, 0) + 1.7, 0);
    this.velY = 0;
    this.grounded = true;
    this.yaw = -Math.PI / 2; // facing East (+X) toward Supply Truck, Wheatfield Trenches, Poppy Ridge & Ashchurch!
    this.pitch = -0.02;
    this.crouching = false;
    this.hp = 100;
    this.maxHp = 100;
    this.stamina = 100;
    this.food = 88;
    this.water = 88;
    this.downed = false;
    this.bleeding = false;
    this.campOpen = false;
    this.autoFireEnabled = HomefrontWarApp._loadAutoFirePref();
    this.autoFireLocked = false;
    this._spawnPlaced = false;
    this.threatInfo = null;
    this._seenSurvivorFx = 0;
    this.campTab = 'stash';
    this.shake = 0;
    this.damageFlash = 0;
    this.flinchPitch = 0;
    this.flinchRoll = 0;
    this._hitCrosshairT = 0;
    this.flashlightOn = false;
    this.autoNightLightDone = false;
    this.noiseLevel = 0;
    this.lastNoiseAlertAt = 0;
    this.discoveredPois = new Set();
    this.dustTimer = 0;

    // Weapons & tools
    this.ammo = CLASS_CONFIG.rifleman.magSize;
    this.reserve = CLASS_CONFIG.rifleman.reserve;
    this.grenades = 3;
    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadStagePlayed = 0;
    this.toolActive = false; // Engineer hammer / Medic bandage
    this.fortIdx = 0;
    this.fortYawOffset = 0;
    this.carryingCrate = null; // null | 'supply' | 'shell'
    this.bandaging = false;
    this.reviveProgress = 0;

    // Vehicles & artillery
    this.inTruck = false;
    this.truckSpeed = 0;
    this.truckSteer = 0;
    this.activeVehicleId = null;
    this.fabChoiceIdx = 0;
    this.onArtillery = false;
    this.artyCooldown = 0;

    // Synced war state
    this.war = null;
    this.myId = null;
    this.ws = null;
    this.wsConnected = false;
    this.lastNetSent = 0;
    this.scavTimer = 0;
    this.hintMsg = '';
    this.hintUntil = 0;

    // 3D entity pools
    this.zombieTemplates = new Map(); // model id -> { id, spec, scene, animations }
    this.zombies = new Map();
    this.boss = null;
    this.bossMesh = null;
    this.breachCharges = new Map();
    this.droneActive = false;
    this.dronePos = new THREE.Vector3();
    this.droneYaw = 0;
    this.dronePitch = 0;
    this.droneMesh = null;
    this.taggedMarkers = new Map();
    this.raidAlertTimer = null; // id -> { id, type, group, mixer, walkAction, idleAction, x, z, yaw, hp, maxHp, spotted }
    this.remotePlayers = new Map();
    this.survivorActors = new Map(); // id -> { id, name, role, group, x, z, yaw, hp, downed, shootCd }
    this.strandedMeshes = new Map();
    this.lootMeshes = new Map();
    this.lootBagMeshes = new Map();
    this.survivorTemplate = null;
    this.tracers = [];
    this.particles = [];
    this.grenadeObjs = [];
    this.shellObjs = [];

    this._initThree();
    this.touch = createWarTouchControls(this);
    this.tycoon = new TycoonWorkshop(this);
    this._initEvents();
    this._initUI();
    this._loadZombieModels();
    this._loadSurvivorModel();
    this._connect();

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this._loop();

    // Read-only QA inspection handle
    window.__HF_WAR__ = {
      ready: () => !!this.war && this.elapsed > 0.1,
      state: () => ({
        deployed: this.deployed,
        cls: this.cls,
        pos: { x: +this.pos.x.toFixed(1), y: +this.pos.y.toFixed(1), z: +this.pos.z.toFixed(1) },
        hp: Math.round(this.hp),
        food: Math.round(this.food),
        water: Math.round(this.water),
        ammo: this.ammo,
        reserve: this.reserve,
        materials: this.war?.stockpiles?.frontMaterials ?? 0,
        shells: this.war?.artillery?.shells ?? 0,
        toolActive: this.toolActive,
        fortType: FORT_ORDER[this.fortIdx],
        fortCount: this.war?.fortifications?.length ?? 0,
        inTruck: this.inTruck,
        activeVehicleId: this.activeVehicleId,
        onArtillery: this.onArtillery,
        yaw: +this.yaw.toFixed(3),
        pitch: +this.pitch.toFixed(3),
        touch: !!this.touch?.enabled,
        joy: this.touch?.move?.() || { x: 0, y: 0 },
        carryingCrate: this.carryingCrate,
        zombies: this.zombies.size,
        survivors: this.survivorActors.size,
        lootCount: this.lootMeshes.size,
        destroyedRoofs: this.war?.destroyedRoofs?.length ?? 0,
        unlockedBlueprints: this.war?.settlement?.unlockedBlueprints ?? [],
        vehicles: this.vehicleMgr.vehicles.size,
        wsConnected: this.wsConnected,
      }),
    };
  }

  _initThree() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 520);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    if ('SRGBColorSpace' in THREE) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    $('viewport').appendChild(this.renderer.domElement);

    const envMap = createOutdoorEnvMap(this.renderer);
    if (envMap) this.scene.environment = envMap;

    // Camera-mounted warm-white tactical flashlight ([L] / touch button)
    this.flashlight = new THREE.SpotLight(0xfff0cc, 0, 78, 0.36, 0.46, 1.25);
    this.flashlight.position.set(0.14, -0.06, -0.15);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.05, -24);
    this.camera.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.world = new WarWorld(this.scene);
    this.rig = new FirstPersonRig(this.camera);
    this.vehicleMgr = new VehicleManager(this.scene);
    this.raycaster = new THREE.Raycaster();
  }

  _initEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    });

    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (this.campOpen) {
        if (e.code === 'Tab' || e.code === 'Escape' || e.code === 'KeyM') {
          e.preventDefault();
          this.toggleCampOverlay(false);
        }
        return;
      }
      if (!this.deployed) {
        if (e.code === 'Enter' || e.code === 'Space') this.deploy();
        return;
      }
      if (this.tycoon && this.tycoon.onKey(e)) return;
      if (e.code === 'Digit1') this.switchClass('rifleman');
      else if (e.code === 'Digit2') this.switchClass('engineer');
      else if (e.code === 'Digit3') this.switchClass('scout');
      else if (e.code === 'Digit4') this.switchClass('medic');
      else if (e.code === 'KeyB') this.toggleTool();
      else if (e.code === 'KeyR') {
        if (this.toolActive && this.cls === 'engineer') {
          this.cycleFort(1);
        } else {
          this.startReload();
        }
      } else if (e.code === 'KeyE') {
        this.interact();
      } else if (e.code === 'Escape' && this.droneActive) {
        this.toggleReconDrone(false);
      } else if (e.code === 'KeyQ') {
        this.toggleReconDrone();
      } else if (e.code === 'KeyX') {
        this.plantBreachCharge();
      } else if (e.code === 'KeyG') {
        this.useSecondary();
      } else if (e.code === 'KeyT') {
        this.cycleBlueprint();
      } else if (e.code === 'KeyL') {
        this.toggleFlashlight();
      } else if (e.code === 'KeyN') {
        this.cycleTimeOfDay();
      } else if (e.code === 'KeyV') {
        if (!this.boss) this.summonWorldBoss();
        else this.triggerBloodMoonSiege();
      } else if (e.code === 'KeyH') {
        if (this.bleeding) this.useBandageAction();
        else if (this.inTruck) this.audio.horn();
        else $('controls-card')?.classList.toggle('hidden');
      } else if (e.code === 'KeyZ' && this._isScopedAiming() && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!e.repeat) this.cycleScopeZoom(1, true);
        e.preventDefault();
      } else if (e.code === 'Tab' || e.code === 'KeyM') {
        e.preventDefault();
        this.toggleCampOverlay();
      }
    });

    window.addEventListener('blur', () => {
        this.keys.ShiftLeft = false;
        this.keys.ShiftRight = false;
      });
    window.addEventListener('keyup', e => {
      this.keys[e.code] = false;
      if (e.code === 'KeyE') this.bandaging = false;
    });

    $('hf-breach-prompt')?.addEventListener('click', e => { e.stopPropagation(); this.plantBreachCharge(); });
    const cvs = this.renderer.domElement;
    cvs.addEventListener('mousedown', e => {
      if (this.touch?.enabled) return;
      if (!this.deployed) { this.deploy(); return; }
      this.audio.unlock();
      if (!this.pointerLocked && cvs.requestPointerLock) {
        try { cvs.requestPointerLock(); } catch {}
      }
      if (e.button === 0) {
        this.mouseDown = true;
        this.primaryFire();
      } else if (e.button === 2) {
        // Right-click aims a weapon, which ends passive building.
        if (this._leaveBuildForCombat()) return;
        this.adsDown = true;
        if (this.activeVehicleId) {
          const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
          if (av && av.type === 'aircraft') this.dropAircraftBomb(av);
        }
      }
      this.dragging = true;
    });
    window.addEventListener('mouseup', e => {
      if (this.touch?.enabled) return;
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.adsDown = false;
      this.dragging = false;
    });
    cvs.addEventListener('contextmenu', e => e.preventDefault());

    window.addEventListener('mousemove', e => {
      if (this.touch?.enabled) return;
      if (!this.deployed) return;
      if (!this.pointerLocked && !this.dragging) return;
      const sens = 0.0022 * this.getLookSensitivityScale();
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - e.movementY * sens));
    });

    window.addEventListener('wheel', e => {
      if (this.tycoon?.active) { this.tycoon.cycleItem(e.deltaY > 0 ? 1 : -1); return; }
      if (this._isScopedAiming()) {
        e.preventDefault();
        if (!e.deltaY) return;
        const now = performance.now();
        if (now - (this._lastScopeWheel || 0) < 140) return;
        this._lastScopeWheel = now;
        this.cycleScopeZoom(e.deltaY < 0 ? 1 : -1, false);
        return;
      }
      if (!this.deployed || !this.toolActive || this.cls !== 'engineer') return;
      this.cycleFort(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
  }

  _initUI() {
    const deployBtn = $('deploy-btn');
    if (deployBtn) deployBtn.onclick = () => this.deploy();
    document.querySelectorAll('[data-class]').forEach(btn => {
      btn.onclick = () => {
        this.switchClass(btn.dataset.class);
        document.querySelectorAll('[data-class]').forEach(b => b.classList.toggle('active', b === btn));
      };
    });
    const backBtn = $('back');
    if (backBtn) backBtn.onclick = () => { location.href = '../'; };
    const campClose = $('camp-close-btn');
    if (campClose) campClose.onclick = () => this.toggleCampOverlay(false);
    const campReturn = $('camp-return-btn');
    if (campReturn) campReturn.onclick = () => { location.href = '../'; };
    document.querySelectorAll('[data-camp-tab]').forEach(btn => {
      btn.onclick = () => {
        this.campTab = btn.dataset.campTab;
        this._renderCampUI();
      };
    });
    const bankBtn = $('camp-bank-btn');
    if (bankBtn) bankBtn.onclick = () => this.bankFieldPack();
    const bandBtn = $('camp-bandage-btn');
    if (bandBtn) bandBtn.onclick = () => this.useBandageAction();
    const bmBtn = $('camp-bloodmoon-btn');
    if (bmBtn) bmBtn.onclick = () => {
      this.triggerBloodMoonSiege();
      this.toggleCampOverlay(false);
    };
    const bossBtn = $('camp-boss-btn');
    if (bossBtn) bossBtn.onclick = () => {
      this.summonWorldBoss();
      this.toggleCampOverlay(false);
    };
  }

  _getAttachments() {
    return this.war?.settlement?.equippedAttachments || { suppressor: false, ext_mag: false, optic: false };
  }

  _effectiveMagSize(cls = this.cls) {
    const base = CLASS_CONFIG[cls]?.magSize || 10;
    return this._getAttachments().ext_mag ? Math.round(base * 1.5) : base;
  }

  isAtHomefront() {
    return this.pos.x < -92 && Math.abs(this.pos.z) < 42;
  }

  toggleCampOverlay(force) {
    const ov = $('camp-overlay');
    if (!ov) { this.toggleOverlay(); return; }
    const willOpen = typeof force === 'boolean' ? force : ov.classList.contains('hidden');
    this.campOpen = willOpen;
    ov.classList.toggle('hidden', !willOpen);
    this.tycoon?._syncDom();
    if (willOpen) {
      this.mouseDown = false;
      this.adsDown = false;
      this.touch?.releaseAll?.();
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch {}
      }
      this._renderCampUI();
    } else if (this.deployed && !this.touch?.enabled && this.renderer.domElement.requestPointerLock) {
      try { this.renderer.domElement.requestPointerLock(); } catch {}
    }
    this.touch?.sync?.();
  }

  bankFieldPack() {
    if (!this.isAtHomefront()) {
      this.toast('RETURN INSIDE YOUR HOMEFRONT PERIMETER (SECTOR A) TO BANK YOUR PACK!');
      return;
    }
    this.sendAction({ type: 'bank_pack', owner: this.ownerKey });
    this.audio.cratePickup();
    this.toast('FIELD PACK BANKED SAFELY TO HOMEFRONT STASH!');
  }

  useBandageAction() {
    if (!this.bleeding && this.hp >= this.maxHp) {
      this.toast('ALREADY AT FULL HEALTH');
      return;
    }
    this.sendAction({ type: 'use_bandage', owner: this.ownerKey, isMedic: this.cls === 'medic' });
    this.bleeding = false;
    this.hp = Math.min(this.maxHp, this.hp + 32);
    this.bandaging = true;
    this.audio.bandage();
    this.toast('BANDAGED WOUNDS · BLEEDING STOPPED (+32 HP)');
    setTimeout(() => { this.bandaging = false; }, 600);
    if (this.campOpen) this._renderCampUI();
  }


  summonWorldBoss() {
    this.sendAction({ type: 'spawn_boss', owner: this.ownerKey });
    this.toast('ASH GOLIATH APPROACHING — ROLLING FOG INCOMING!', 3400);
  }

  showRaidAlert(msg) {
    const el = $('raid-alert');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    this.audio.playRaidAlert?.();
    if (this.raidAlertTimer) clearTimeout(this.raidAlertTimer);
    this.raidAlertTimer = setTimeout(() => el.classList.remove('show'), 4500);
  }

  toggleReconDrone(force) {
    if (!this.deployed || this.inTruck || this.activeVehicleId || this.onArtillery) return;
    const next = typeof force === 'boolean' ? force : !this.droneActive;
    if (next === this.droneActive) return;
    this.droneActive = next;
    if (next) this.tycoon?.exitFor('drone');
    const hud = $('drone-hud');
    if (hud) hud.classList.toggle('show', this.droneActive);
    this.rig.root.visible = !this.droneActive;
    if (this.droneActive) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      this.dronePos.set(this.pos.x + fx * 2.0, getTerrainHeight(this.pos.x + fx * 2.0, this.pos.z + fz * 2.0) + 0.55, this.pos.z + fz * 2.0);
      this.droneYaw = this.yaw;
      this.dronePitch = -0.05;
      if (!this.droneMesh) {
        const dg = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.34), new THREE.MeshStandardMaterial({ color: 0x222830, metalness: 0.7, roughness: 0.35 }));
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38f2cc }));
        eye.position.set(0, 0.02, -0.18);
        const wGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10); wGeo.rotateZ(Math.PI / 2);
        const wMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
        for (const [wx, wz] of [[-0.24, -0.12], [0.24, -0.12], [-0.24, 0.12], [0.24, 0.12]]) {
          const wh = new THREE.Mesh(wGeo, wMat); wh.position.set(wx, -0.02, wz); dg.add(wh);
        }
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.34, 6), wMat);
        ant.position.set(0.14, 0.22, 0.10);
        dg.add(body, eye, ant);
        this.scene.add(dg);
        this.droneMesh = dg;
      }
      this.droneMesh.visible = false; // First-person drone camera looks cleanly ahead without self-clipping
      this.audio.playDroneDeploy?.();
      this.toast('RECON DRONE DEPLOYED — AUTO-TAGGING RIVAL DEFENSES', 2400);
    } else {
      if (this.droneMesh) this.droneMesh.visible = false;
      this.toast('RETURNED TO OPERATOR', 1400);
    }
  }

  _tagObject(id, x, y, z, colorHex = 0xff4b3e) {
    let mk = this.taggedMarkers.get(id);
    if (!mk) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false, transparent: true, opacity: 0.92 });
      const dia = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.56, 16), mat);
      g.add(dia, ring);
      g.renderOrder = 999;
      this.scene.add(g);
      mk = { group: g, expiresAt: performance.now() + 25000 };
      this.taggedMarkers.set(id, mk);
    }
    mk.group.position.set(x, y, z);
    mk.expiresAt = performance.now() + 25000;
  }

  _updateDrone(dt) {
    const keys = this.touch?.enabled ? this.touch.mergeKeys(this.keys) : this.keys;
    const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const str = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const spd = 14.5;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const vx = (-sinY * fwd + cosY * str) * spd;
    const vz = (-cosY * fwd - sinY * str) * spd;
    this.dronePos.x = Math.max(-160, Math.min(160, this.dronePos.x + vx * dt));
    this.dronePos.z = Math.max(-110, Math.min(110, this.dronePos.z + vz * dt));
    this.dronePos.y = getTerrainHeight(this.dronePos.x, this.dronePos.z) + 0.58;
    this.camera.position.copy(this.dronePos);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    if (this.droneMesh) {
      this.droneMesh.position.set(this.dronePos.x, this.dronePos.y - 0.18, this.dronePos.z);
      this.droneMesh.rotation.y = this.yaw;
    }
    // Auto-tag rival fortifications & rival Vault Cores within 45m!
    const myKey = this.ownerKey;
    for (const f of (this.war?.fortifications || [])) {
      const fOwn = f.ownerKey || f.owner || 'default';
      if (fOwn === myKey) continue;
      if (Math.hypot(f.x - this.dronePos.x, f.z - this.dronePos.z) < 45) {
        const col = f.type === 'turret' ? 0xff3030 : 0xffaa2b;
        this._tagObject('f:' + f.id, f.x, getTerrainHeight(f.x, f.z) + 2.4, f.z, col);
      }
    }
    for (const pl of (this.war?.plots || [])) {
      if (!pl.ownerKey || pl.ownerKey === myKey) continue;
      if (Math.hypot(pl.x - this.dronePos.x, pl.z - this.dronePos.z) < 48) {
        this._tagObject('p:' + pl.id, pl.x, getTerrainHeight(pl.x, pl.z) + 3.4, pl.z, 0xff3b8d);
      }
    }
  }

  _breachOwnPlot() {
    const plots = this.war?.plots || [];
    const owned = plots.find(p => p.ownerKey && p.ownerKey === this.ownerKey);
    if (owned) return owned;
    const id = this.war?.settlement?.activePlotId;
    return id ? plots.find(p => p.id === id) || null : null;
  }

  _findNearestRivalFort(maxDist = BREACH_RANGE) {
    const myKey = this.ownerKey;
    if (!this.deployed || this.downed || this.droneActive || this.campOpen || this.tycoon?.active
      || this.inTruck || this.activeVehicleId || this.onArtillery) return null;
    const ownPlot = this._breachOwnPlot();
    // No breaches while standing inside your own settlement.
    if (ownPlot && Math.hypot(this.pos.x - ownPlot.x, this.pos.z - ownPlot.z) <= ownPlot.radius) return null;
    let best = null, bestD = Infinity;
    for (const f of (this.war?.fortifications || [])) {
      if (breachEligibility(f, myKey, ownPlot)) continue;
      if (breachPositionError(f, this.pos.x, this.pos.z, this.yaw)) continue;
      const d = Math.hypot(f.x - this.pos.x, f.z - this.pos.z);
      if (d <= maxDist && d < bestD) { bestD = d; best = f; }
    }
    return best;
  }

  _operatingMode() {
    if (this.inTruck || this.activeVehicleId || this.onArtillery) return 'vehicle';
    if (this.droneActive) return 'drone';
    return '';
  }

  _sendBuildPosition() {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ws.send(JSON.stringify({
      t: 'mv', x: +this.pos.x.toFixed(2), y: +this.pos.y.toFixed(2), z: +this.pos.z.toFixed(2),
      yaw: +this.yaw.toFixed(3), mode: this._operatingMode(),
    }));
  }

  _isBuildPassive() {
    return !!this.tycoon?.isPassive?.();
  }

  _leaveBuildForCombat() {
    if (!this.tycoon?.active) return false;
    this.tycoon.exitFor('combat');
    return true;
  }

  plantBreachCharge() {
    if (!this.deployed || this.droneActive) return;
    const fort = this._findNearestRivalFort(BREACH_RANGE);
    if (!fort) return;
    this._sendBuildPosition();
    this.sendAction({
      type: 'plant_breach', fortId: fort.id, owner: this.ownerKey,
      x: +this.pos.x.toFixed(2), z: +this.pos.z.toFixed(2), yaw: +this.yaw.toFixed(3),
    });
    this.audio.playBreachBeep?.(false);
    this.toast(`BREACHING CHARGE ARMED ON TIER ${fort.tier || 1} ${fort.type.toUpperCase()} — STAND BACK!`, 2400);
  }

  _syncBreachCharges(list = []) {
    const keep = new Set();
    for (const ch of list) {
      if (ch.detonated) continue;
      keep.add(ch.id);
      let entry = this.breachCharges.get(ch.id);
      if (!entry) {
        const g = new THREE.Group();
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.14), new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.5, metalness: 0.55 }));
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.16), new THREE.MeshStandardMaterial({ color: 0xd99420, roughness: 0.5 }));
        const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), ledMat);
        led.position.set(0, 0.18, 0.08);
        const light = new THREE.PointLight(0xff2a20, 2.2, 6);
        light.position.set(0, 0.18, 0.25);
        g.add(pack, stripe, led, light);
        g.position.set(ch.x, getTerrainHeight(ch.x, ch.z) + 1.15, ch.z);
        this.scene.add(g);
        entry = { group: g, ledMat, light, data: ch, lastBeep: 0 };
        this.breachCharges.set(ch.id, entry);
      }
      entry.data = ch;
    }
    for (const [id, entry] of this.breachCharges) {
      if (!keep.has(id)) {
        this.scene.remove(entry.group);
        this.breachCharges.delete(id);
      }
    }
  }


  _applyRiggedBossVisual() {
    if (!this.bossMesh || this.bossMesh.userData.riggedLoaded) return;
    const tpl = this.zombieTemplates?.get?.('hazmat') || this.zombieTemplates?.get?.('aiden');
    if (!tpl || !tpl.scene) return;
    try {
      const clone = SkeletonUtils.clone(tpl.scene);
      clone.traverse(o => {
        if (o.isMesh && o.material) {
          const nm = o.material.clone();
          nm.color?.multiplyScalar(0.55);
          nm.roughness = 0.88;
          o.material = nm;
          o.castShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(clone);
      const h = Math.max(0.5, box.max.y - box.min.y);
      const sc = 3.65 / h;
      clone.scale.setScalar(sc);
      clone.position.y = -box.min.y * sc;
      const coreF = this.bossMesh.userData.coreF;
      const coreB = this.bossMesh.userData.coreB;
      const aura = this.bossMesh.userData.aura;
      this.bossMesh.clear();
      this.bossMesh.add(clone);
      if (coreF) this.bossMesh.add(coreF);
      if (coreB) this.bossMesh.add(coreB);
      if (aura) this.bossMesh.add(aura);
      this.bossMesh.userData.riggedLoaded = true;
    } catch {}
  }

  _syncWorldBoss(bossData) {
    const bar = $('boss-bar');
    if (!bossData || !bossData.active) {
      if (this.bossMesh) {
        this.scene.remove(this.bossMesh);
        this.bossMesh = null;
      }
      this.boss = null;
      if (bar) bar.classList.remove('show');
      return;
    }
    const isNew = !this.boss || this.boss.id !== bossData.id;
    this.boss = { ...bossData };
    if (bar) {
      bar.classList.add('show');
      const nm = $('boss-bar-name');
      const hpEl = $('boss-bar-hp');
      const fill = $('boss-bar-fill');
      if (nm) nm.textContent = `${bossData.name || 'ASH GOLIATH'} · WORLD BOSS`;
      if (hpEl) hpEl.textContent = `${Math.max(0, Math.round(bossData.hp))} / ${bossData.maxHp}`;
      if (fill) fill.style.width = `${Math.max(0, Math.min(100, (bossData.hp / Math.max(1, bossData.maxHp)) * 100))}%`;
    }
    if (!this.bossMesh) {
      const g = new THREE.Group();
      const darkChar = new THREE.MeshStandardMaterial({ color: 0x262022, roughness: 0.88, metalness: 0.12 });
      const magmaMat = new THREE.MeshStandardMaterial({ color: 0xff4c1e, emissive: 0xff3a10, emissiveIntensity: 2.8, roughness: 0.2 });
      // Towering 3.6m scarred infected juggernaut silhouette + glowing magma weakpoint core on chest/back
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.55, 0.92), darkChar);
      torso.position.y = 2.05; torso.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.68, 0.66), darkChar);
      head.position.y = 3.18; head.castShadow = true;
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), magmaMat); eyeL.position.set(-0.16, 3.22, 0.34);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.16;
      const coreF = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 1), magmaMat);
      coreF.position.set(0, 2.12, 0.48);
      const coreB = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), magmaMat);
      coreB.position.set(0, 2.18, -0.48);
      const aura = new THREE.PointLight(0xff4a1c, 5.2, 22);
      aura.position.set(0, 2.3, 0.4);
      for (const sx of [-0.95, 0.95]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.65, 0.48), darkChar);
        arm.position.set(sx, 1.85, 0.15); arm.castShadow = true;
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.32, 0.56), darkChar);
        leg.position.set(sx * 0.48, 0.66, 0); leg.castShadow = true;
        g.add(arm, leg);
      }
      g.add(torso, head, eyeL, eyeR, coreF, coreB, aura);
      g.userData.coreF = coreF;
      g.userData.coreB = coreB;
      g.userData.aura = aura;
      this.scene.add(g);
      this.bossMesh = g;
      // Upgrade with realistic rigged zombie-hazmat GLB scaled to 3.6m if loaded!
      const tpl = this.zombieTemplates?.get?.('hazmat') || this.zombieTemplates?.get?.('aiden');
      if (tpl && tpl.scene) {
        try {
          const clone = SkeletonUtils.clone(tpl.scene);
          clone.traverse(o => {
            if (o.isMesh && o.material) {
              const nm = o.material.clone();
              nm.color?.multiplyScalar(0.52);
              nm.roughness = 0.88;
              o.material = nm;
              o.castShadow = true;
            }
          });
          const box = new THREE.Box3().setFromObject(clone);
          const h = Math.max(0.5, box.max.y - box.min.y);
          const sc = 3.65 / h;
          clone.scale.setScalar(sc);
          clone.position.y = -box.min.y * sc;
          g.clear();
          g.add(clone, coreF, coreB, aura);
        } catch {}
      }
    }
    this._applyRiggedBossVisual();
    this.bossMesh.position.set(bossData.x, getTerrainHeight(bossData.x, bossData.z), bossData.z);
    this.bossMesh.rotation.y = bossData.yaw || 0;
    if (isNew) this.audio.playBossRoar?.();
  }

  triggerBloodMoonSiege() {
    this.sendAction({ type: 'trigger_siege', owner: this.ownerKey, bloodMoon: true });
    this.world.setBloodMoon(true);
    this.vehicleMgr.setHeadlights(true);
    this.world.setTruckHeadlights(true, this.inTruck);
    this.toast('BLOOD MOON SIEGE! INFECTED HORDE STORMING HOMEFRONT PERIMETER!', 3800);
  }

  _renderCampUI() {
    if (!this.campOpen) return;
    const st = this.war?.settlement || {};
    const pk = st.fieldPack || {};
    const stash = st.stash || {};
    const atHome = this.isAtHomefront();

    // Header status
    const zoneEl = $('camp-zone-pill');
    if (zoneEl) {
      zoneEl.textContent = atHome ? 'AT HOMEFRONT (SAFE)' : 'IN THE WILD · RETURN TO BANK';
      zoneEl.classList.toggle('wild', !atHome);
    }
    const titleEl = $('camp-war-title');
    if (titleEl && this.war) {
      titleEl.textContent = `WAR #${this.war.warNumber} · ${this.war.kills || 0} SLAIN · DEF ${st.defenseRating || 35}`;
    }

    // Active tab highlight
    document.querySelectorAll('[data-camp-tab]').forEach(b => b.classList.toggle('active', b.dataset.campTab === this.campTab));
    for (const t of ['stash', 'survivors', 'base']) {
      $(`camp-pane-${t}`)?.classList.toggle('active', this.campTab === t);
    }

    // Tab 1: Field Pack + Stash + Attachments + Class
    const packEl = $('camp-pack-list');
    if (packEl) {
      const pills = [];
      if (pk.materials) pills.push(`<span class="camp-pill">${pk.materials} MAT</span>`);
      if (pk.food) pills.push(`<span class="camp-pill">${pk.food} FOOD</span>`);
      if (pk.water) pills.push(`<span class="camp-pill">${pk.water} H2O</span>`);
      if (pk.ammo) pills.push(`<span class="camp-pill">${pk.ammo} AMMO</span>`);
      if (pk.shells) pills.push(`<span class="camp-pill">${pk.shells} SHELLS</span>`);
      pills.push(`<span class="camp-pill">${pk.bandages || 0} BANDAGES</span>`);
      if (pk.medkits) pills.push(`<span class="camp-pill">${pk.medkits} MEDKITS</span>`);
      for (const bp of (pk.blueprints || [])) pills.push(`<span class="camp-pill gold">BP: ${bp.toUpperCase()}</span>`);
      for (const att of (pk.attachments || [])) pills.push(`<span class="camp-pill gold">MOD: ${att.toUpperCase()}</span>`);
      packEl.innerHTML = pills.join('') || '<span class="camp-pill">Empty</span>';
    }
    const bankBtn = $('camp-bank-btn');
    if (bankBtn) {
      bankBtn.disabled = !atHome;
      bankBtn.textContent = atHome ? 'BANK ALL TO STASH' : 'RETURN TO HOMEFRONT TO BANK';
    }
    const stashEl = $('camp-stash-list');
    if (stashEl) {
      const frontMat = this.war?.stockpiles?.frontMaterials ?? 0;
      const shells = this.war?.artillery?.shells ?? 0;
      stashEl.innerHTML = [
        `<span class="camp-pill gold">${frontMat} FRONT MAT</span>`,
        `<span class="camp-pill">${stash.materials || 0} STASH MAT</span>`,
        `<span class="camp-pill">${shells} ARTY SHELLS</span>`,
        `<span class="camp-pill">${stash.ammo || 0} AMMO</span>`,
        `<span class="camp-pill">${stash.food || 0} FOOD</span>`,
        `<span class="camp-pill">${stash.water || 0} H2O</span>`,
        `<span class="camp-pill">${stash.bandages || 0} BANDAGES</span>`,
      ].join('');
    }
    const attGrid = $('camp-att-grid');
    if (attGrid) {
      const unlocked = st.unlockedAttachments || [];
      const eq = st.equippedAttachments || {};
      attGrid.innerHTML = Object.entries(ATTACHMENT_META).map(([id, meta]) => {
        const has = unlocked.includes(id);
        const on = !!eq[id];
        return `<div class="att-card ${on ? 'equipped' : ''}">
          <div><div class="att-name">${meta.label}</div><div class="att-desc">${meta.desc}</div></div>
          <button class="btn sm ${on ? 'primary' : ''}" data-att-toggle="${id}" ${has ? '' : 'disabled'} type="button">${has ? (on ? 'EQUIPPED ✓' : 'EQUIP') : 'LOCKED (LOOT POI/NEST)'}</button>
        </div>`;
      }).join('');
      attGrid.querySelectorAll('[data-att-toggle]').forEach(b => {
        b.onclick = () => {
          const att = b.dataset.attToggle;
          this.sendAction({ type: 'toggle_attachment', owner: this.ownerKey, attachment: att });
        };
      });
    }
    document.querySelectorAll('#camp-class-row [data-class]').forEach(b => {
      b.classList.toggle('active', b.dataset.class === this.cls);
    });

    // Tab 2: Survivors
    const survSum = $('camp-surv-summary');
    if (survSum) {
      const survs = st.survivors || [];
      const stranded = (this.war?.strandedSurvivors || []).length;
      survSum.innerHTML = `
        <span class="camp-pill gold">DEFENSE: ${st.defenseRating || 35}</span>
        <span class="camp-pill">SURVIVORS: ${survs.length} / 8</span>
        <span class="camp-pill">STRANDED IN WILD: ${stranded}</span>
        <span class="camp-pill">FOOD ${Math.round(st.food ?? 85)}% · H2O ${Math.round(st.water ?? 85)}%</span>
      `;
    }
    const survList = $('camp-surv-list');
    if (survList) {
      const survs = st.survivors || [];
      survList.innerHTML = survs.map(sv => `
        <div class="surv-row">
          <div class="surv-top">
            <div><span class="surv-name">${sv.name}</span> <span class="surv-trait">${sv.trait || 'Survivor'}</span></div>
            <span class="camp-pill">HP ${sv.hp || 100}</span>
          </div>
          <div class="role-pills">
            ${SURVIVOR_ROLES.map(r => `<button type="button" class="role-pill ${sv.role === r ? 'active' : ''}" data-sv-id="${sv.id}" data-sv-role="${r}">${r.toUpperCase()}</button>`).join('')}
          </div>
        </div>
      `).join('');
      survList.querySelectorAll('[data-sv-id]').forEach(b => {
        b.onclick = () => {
          this.sendAction({ type: 'assign_survivor', owner: this.ownerKey, survivorId: b.dataset.svId, role: b.dataset.svRole });
          this.toast(`ASSIGNED SURVIVOR → ${b.dataset.svRole.toUpperCase()}`, 1600);
        };
      });
    }

    // Tab 3: Base & Vehicles
    const baseSum = $('camp-base-summary');
    if (baseSum) {
      const forts = this.war?.fortifications || [];
      const t2 = forts.filter(f => (f.tier || 1) === 2).length;
      const t3 = forts.filter(f => (f.tier || 1) >= 3).length;
      const turrets = forts.filter(f => f.type === 'turret').length;
      baseSum.innerHTML = `
        <span class="camp-pill">FORTIFICATIONS: ${forts.length}</span>
        <span class="camp-pill">TURRETS: ${turrets}</span>
        <span class="camp-pill">SCRAP T2: ${t2}</span>
        <span class="camp-pill gold">CONCRETE T3: ${t3}</span>
        <span class="camp-pill">SIEGE WAVE: ${st.siegeWave || 1}</span>
        <span class="camp-pill gold" id="camp-threat-pill">THREAT: ${st.threatLabel || this.threatInfo?.threatLabel || 'CALM'} · BASE DEV ${st.devLevel ?? this.threatInfo?.devLevel ?? 0}/5</span>
      `;
    }
    const vehGrid = $('camp-veh-grid');
    if (vehGrid) {
      const bps = st.unlockedBlueprints || ['truck', 'bike'];
      const mats = this.war?.stockpiles?.frontMaterials ?? 0;
      vehGrid.innerHTML = ['bike', 'car', 'tank', 'aircraft'].map(vt => {
        const sp = VEHICLE_SPECS[vt];
        const unlocked = bps.includes(vt);
        const canAfford = unlocked && mats >= (sp?.cost || 0);
        return `<div class="veh-card ${unlocked ? '' : 'locked'}">
          <div>
            <div class="att-name">${sp?.label || vt.toUpperCase()}</div>
            <div class="att-desc">${unlocked ? `Cost: ${sp?.cost} MAT · ${sp?.weapon ? 'Armed' : 'Fast Recon'}` : 'Blueprint locked — clear Infestation Nests or loot POIs'}</div>
          </div>
          <button type="button" class="btn sm ${canAfford ? 'primary' : ''}" data-fab-veh="${vt}" ${canAfford ? '' : 'disabled'}>${unlocked ? `FABRICATE (${sp?.cost} MAT)` : 'LOCKED'}</button>
        </div>`;
      }).join('');
      vehGrid.querySelectorAll('[data-fab-veh]').forEach(b => {
        b.onclick = () => {
          const vt = b.dataset.fabVeh;
          const pad = this.world.fabPadPos || { x: -106, z: -12 };
          this.sendAction({ type: 'build_vehicle', vehicleType: vt, x: pad.x + (Math.random() - 0.5) * 4, z: pad.z + (Math.random() - 0.5) * 3, owner: this.ownerKey });
          this.toggleCampOverlay(false);
        };
      });
    }
  }

  deploy() {
    this.deployed = true;
    this.audio.unlock();
    $('deploy-overlay')?.classList.add('hidden');
    if (!this.touch?.enabled && this.renderer.domElement.requestPointerLock) {
      try { this.renderer.domElement.requestPointerLock(); } catch {}
    }
    this.touch?.sync?.();
  }

  toggleOverlay() {
    const ov = $('deploy-overlay');
    if (!ov) return;
    const willShow = ov.classList.contains('hidden');
    ov.classList.toggle('hidden', !willShow);
    this.deployed = !willShow;
    if (willShow) this.touch?.releaseAll?.();
    if (willShow && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch {}
    }
    this.touch?.sync?.();
  }

  driveKeys() {
    return this.touch?.enabled ? this.touch.mergeKeys(this.keys) : this.keys;
  }

  cycleClass() {
    const order = ['rifleman', 'engineer', 'scout', 'medic'];
    this.switchClass(order[(order.indexOf(this.cls) + 1) % order.length]);
    document.querySelectorAll('[data-class]').forEach(b => b.classList.toggle('active', b.dataset.class === this.cls));
  }

  cycleFort(dir = 1) {
    if (!(this.toolActive && this.cls === 'engineer')) return;
    this.fortIdx = (this.fortIdx + dir + FORT_ORDER.length) % FORT_ORDER.length;
    this.toast(`BLUEPRINT: ${FORT_ORDER[this.fortIdx].toUpperCase()} (${FORT_COSTS[FORT_ORDER[this.fortIdx]]} MAT)`);
  }

  rotateFort(delta = Math.PI / 4) {
    if (!(this.toolActive && this.cls === 'engineer')) return;
    this.fortYawOffset = (this.fortYawOffset + delta) % (Math.PI * 2);
    this.toast(`FORT ROTATION ${Math.round((this.fortYawOffset * 180 / Math.PI + 360) % 360)}°`);
  }

  cycleBlueprint() {
    const bps = (this.war?.settlement?.unlockedBlueprints || ['truck', 'bike']).filter(b => b !== 'truck');
    if (!bps.length) return;
    this.fabChoiceIdx = (this.fabChoiceIdx + 1) % bps.length;
    const v = bps[this.fabChoiceIdx];
    this.toast(`FABRICATOR SELECTED: ${VEHICLE_SPECS[v]?.label || v.toUpperCase()} (${VEHICLE_SPECS[v]?.cost || 60} MAT)`);
  }

  // Alternating left/right boot prints trailing the player while walking/sprinting on foot.
  _updateFootprints(dt, mv) {
    if (!this.world?.stampFootprint || !this.deployed) return;
    if (!mv?.moving || this.inTruck || this.activeVehicleId || this.onArtillery || this.droneActive || !this.grounded) {
      this._fpLastX = this.pos.x; this._fpLastZ = this.pos.z;
      return;
    }
    if (this._fpLastX === undefined) { this._fpLastX = this.pos.x; this._fpLastZ = this.pos.z; return; }
    const dx = this.pos.x - this._fpLastX, dz = this.pos.z - this._fpLastZ;
    const d = Math.hypot(dx, dz);
    if (d > 6) { this._fpLastX = this.pos.x; this._fpLastZ = this.pos.z; return; } // teleport/respawn
    this._fpAccum = (this._fpAccum || 0) + d;
    const stride = mv.sprinting ? 0.95 : this.crouching ? 0.55 : 0.72;
    if (this._fpAccum >= stride && d > 1e-4) {
      this._fpAccum -= stride;
      this._fpSide = -(this._fpSide || 1);
      const heading = Math.atan2(dx, dz);
      this.world.stampFootprint(this.pos.x, this.pos.z, heading, this._fpSide);
    }
    this._fpLastX = this.pos.x; this._fpLastZ = this.pos.z;
  }

  toggleFlashlight(force) {
    this.flashlightOn = typeof force === 'boolean' ? force : !this.flashlightOn;
    if (this.flashlight) this.flashlight.intensity = this.flashlightOn ? 7.8 : 0;
    document.getElementById('hf-t-light')?.classList.toggle('on', this.flashlightOn);
    this.toast(this.flashlightOn ? 'FLASHLIGHT ON [L]' : 'FLASHLIGHT OFF [L]', 1400);
  }

  setTimeOfDay(t) {
    this.world.setTimeOfDay(t);
    const isDark = this.world.nightFactor > 0.28;
    this.vehicleMgr.setHeadlights(isDark);
    this.world.setTruckHeadlights(isDark, this.inTruck);
  }

  cycleTimeOfDay() {
    const stops = [0.24, 0.50, 0.62, 0.80];
    const cur = this.world.timeOfDay;
    const next = stops.find(s => s > cur + 0.04) ?? stops[0];
    this.setTimeOfDay(next);
    if (next >= 0.62 && !this.flashlightOn) this.toggleFlashlight(true);
    this.toast(`TIME OF DAY: ${this.world.getTimeLabel()} [N]`, 1800);
  }

  _emitNoise(amount, alertRadius = 0) {
    if (this.tycoon?.active) return;
    this.noiseLevel = Math.min(1, Math.max(this.noiseLevel, amount));
    const now = performance.now();
    if (alertRadius > 0 && now - this.lastNoiseAlertAt > 1400) {
      this.lastNoiseAlertAt = now;
      this.sendAction({ type: 'noise_alert', x: +this.pos.x.toFixed(1), z: +this.pos.z.toFixed(1), radius: alertRadius });
    }
  }

  _attachZombieEyes(z, tpl) {
    // Night glow uses the model's OWN eyeball meshes (Aiden ships two eye spheres), so the glow sits
    // exactly in the eye sockets and follows the head animation. Models without separate eyeballs
    // (Hazmat hood, Thin) get no added glow geometry: floating glow spheres read as ugly blobs.
    const eyes = [];
    z.eyes = eyes;
    z.group.userData.eyeMat = null;
    if (!z.model || !tpl.spec.eyes) return;
    z.model.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!mats.some(m => m && tpl.spec.eyes.test(m.name || ''))) return;
      const m = new THREE.MeshStandardMaterial({
        color: 0x2a0806, emissive: z.type === 'spitter' ? 0x8dff3a : 0xff2a1a,
        emissiveIntensity: 0, roughness: 0.35, metalness: 0,
      });
      o.material = m;
      eyes.push({ mesh: o, mat: m });
    });
  }

  _updateZombieEyes(z) {
    if (!z.eyes || !z.eyes.length) return;
    const nf = this.world?.nightFactor ?? 0;
    const glow = Math.max(0, Math.min(1, (nf - 0.25) / 0.5));
    for (const e of z.eyes) e.mat.emissiveIntensity = glow * 1.8;
  }

  toast(msg, dur = 2600) {
    this.hintMsg = msg;
    this.hintUntil = performance.now() + dur;
    const el = $('toast-banner');
    if (el) { el.textContent = msg; el.classList.add('show'); }
  }

  switchClass(nextCls) {
    if (!CLASS_CONFIG[nextCls]) return;
    this.cls = nextCls;
    const cfg = CLASS_CONFIG[nextCls];
    this.ammo = this._effectiveMagSize(nextCls);
    this.reserve = cfg.reserve;
    this.reloading = false;
    this.toolActive = false;
    this.fortYawOffset = 0;
    this.rig.setMode(this.carryingCrate ? 'crate' : nextCls, this.carryingCrate || 'supply');
    this.toast(`CLASS: ${cfg.label} — ${cfg.weaponName}`);
  }

  toggleTool() {
    if (this.carryingCrate || this.inTruck || this.activeVehicleId || this.onArtillery) return;
    if (this.tycoon?.active) { this.tycoon.setActive(false); return; }
    if (this.cls === 'engineer') {
      this.toolActive = !this.toolActive;
      this.rig.setMode(this.toolActive ? 'hammer' : 'engineer');
      if (this.toolActive) {
        const ft = FORT_ORDER[this.fortIdx];
        this.toast(`BUILD MODE: ${ft.toUpperCase()} (${FORT_COSTS[ft]} MAT) · [R] CYCLE · [LMB] HAMMER`);
      }
    } else if (this.cls === 'medic') {
      this.toolActive = !this.toolActive;
      this.rig.setMode(this.toolActive ? 'bandage' : 'medic');
      if (this.toolActive) this.toast('MEDIC BANDAGE EQUIPPED · [LMB] SELF-HEAL · [HOLD E] REVIVE ALLY');
    }
  }

  startReload() {
    if (this.reloading || this.toolActive || this.carryingCrate) return;
    const cfg = CLASS_CONFIG[this.cls];
    if (this.ammo >= this._effectiveMagSize() || this.reserve <= 0) return;
    this.reloading = true;
    this.reloadTimer = 0;
    this.reloadStagePlayed = 0;
    this.audio.reloadStage('mag_out');
  }

  _loadZombieModels() {
    const loader = new GLTFLoader();
    for (const [id, spec] of Object.entries(ZOMBIE_MODELS)) {
      loader.load(spec.url, gltf => {
        const animations = GC.pick(gltf.animations || []).map(stripHorizontalRootMotion);
        this.zombieTemplates.set(id, { id, spec, scene: gltf.scene, animations });
        // Re-evaluate every zombie: fallbacks get a model, and zombies shown on an interim
        // realistic model switch to their archetype's designated model once it arrives.
        for (const z of this.zombies.values()) this._upgradeZombieVisual(z);
        this._applyRiggedBossVisual();
      }, undefined, () => {});
    }
  }

  _loadSurvivorModel() {
    const loader = new GLTFLoader();
    loader.load(SURVIVOR_MODEL_URL, gltf => {
      const animations = (gltf.animations || []).map(stripHorizontalRootMotion);
      this.survivorTemplate = { scene: gltf.scene, animations };
      for (const a of this.survivorActors.values()) this._upgradeSurvivorVisual(a, a.roleColor);
      for (const sm of this.strandedMeshes.values()) this._upgradeSurvivorVisual(sm, 0x4bc6ff, true);
      for (const rp of this.remotePlayers.values()) this._upgradeSurvivorVisual(rp, 0xd6453b);
    }, undefined, () => {});
  }

  _upgradeSurvivorVisual(actor, accentHex = 0x3b78d6, isStranded = false) {
    if (!this.survivorTemplate) return;
    if (actor.riggedLoaded) {
      if (actor.roleRing?.material) actor.roleRing.material.color.setHex(accentHex);
      return;
    }
    const model = SkeletonUtils.clone(this.survivorTemplate.scene);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const h = Math.max(0.5, box.max.y - box.min.y);
    const s = 1.80 / h;
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    model.traverse(ch => {
      if (!ch.isMesh) return;
      ch.castShadow = true;
      ch.receiveShadow = true;
      ch.frustumCulled = false;
      const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
      for (let i = 0; i < mats.length; i++) {
        if (!mats[i]) continue;
        const m = mats[i].clone();
        if (typeof m.roughness === 'number') m.roughness = Math.max(0.76, m.roughness);
        if (typeof m.metalness === 'number') m.metalness = Math.min(0.12, m.metalness);
        mats[i] = m;
      }
      ch.material = Array.isArray(ch.material) ? mats : mats[0];
    });
    const host = actor.group || actor.mesh;
    // Clear any temporary children except beacon
    for (let i = host.children.length - 1; i >= 0; i--) {
      const c = host.children[i];
      if (c === actor.beacon) continue;
      host.remove(c);
    }
    host.add(model);
    // Subtle tactical ground ring indicating role (never a blocky box!)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.48, 20),
      new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    host.add(ring);
    actor.roleRing = ring;
    actor.model = model;
    actor.riggedLoaded = true;

    const anims = this.survivorTemplate.animations || [];
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    const idleClip = findClip(anims, ['Idle', 'Idle2', 'Idle3']) || anims[0];
    const walkClip = findClip(anims, ['Walk', 'Walk@classic']) || idleClip;
    const runClip  = findClip(anims, ['Run', 'Run@classic']) || walkClip;
    if (idleClip) actions.idle = mixer.clipAction(idleClip);
    if (walkClip) actions.walk = mixer.clipAction(walkClip);
    if (runClip)  actions.run  = mixer.clipAction(runClip);
    actor.mixer = mixer;
    actor.actions = actions;
    actor.activeAnim = null;
    if (actions.idle) {
      actions.idle.reset().play();
      actor.activeAnim = 'idle';
      mixer.update(Math.random() * 1.4);
    }
    if (isStranded && actor.beacon) actor.beacon.position.y = 2.25;
  }

  _setSurvivorAnim(actor, name) {
    if (!actor.actions || actor.activeAnim === name) return;
    const next = actor.actions[name] || actor.actions.idle;
    if (!next) return;
    const prev = actor.actions[actor.activeAnim];
    next.reset().fadeIn(0.2).play();
    if (prev && prev !== next) prev.fadeOut(0.2);
    actor.activeAnim = name;
  }

  _makeFallbackZombie(type) {
    // Invisible stand-in only while the realistic GLBs stream in (never a visible blocky box).
    const g = new THREE.Group();
    g.name = 'zombie-loading';
    g.visible = false;
    return g;
  }

  _pickZombieTemplate(z) {
    const want = zombieLook(z.type).model;
    if (this.zombieTemplates.has(want)) return this.zombieTemplates.get(want);
    // Designated model still loading: show another realistic model meanwhile, never a box.
    for (const id of ['aiden', 'thin', 'hazmat']) if (this.zombieTemplates.has(id)) return this.zombieTemplates.get(id);
    return null;
  }

  _upgradeZombieVisual(z) {
    const tpl = this._pickZombieTemplate(z);
    if (!tpl) return;
    if (z.modelId === tpl.id) return;
    const look = zombieLook(z.type);
    const model = SkeletonUtils.clone(tpl.scene);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const h = Math.max(0.5, box.max.y - box.min.y);
    const s = look.height / h;
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    const tint = new THREE.Color(look.tint);
    model.traverse(ch => {
      if (!ch.isMesh) return;
      ch.castShadow = true;
      ch.receiveShadow = true;
      ch.frustumCulled = false; // skinned bounds can lag the pose
      ch.userData.zombieId = z.id;
      const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
      const tuned = mats.map(m => {
        if (!m) return m;
        const c = m.clone();
        if (c.color) c.color.multiply(tint);
        // Gritty, weathered skin/cloth: keep PBR maps but avoid plastic shine.
        if ('roughness' in c) c.roughness = Math.max(c.roughness ?? 1, c.roughnessMap ? 0.9 : 0.96);
        if ('metalness' in c && !c.metalnessMap) c.metalness = Math.min(c.metalness ?? 0, 0.05);
        if ('envMapIntensity' in c) c.envMapIntensity = tpl.id === 'thin' ? 0.18 : 0.4;
        if ('specularIntensity' in c) c.specularIntensity = tpl.id === 'thin' ? 0.25 : 0.6;
        return c;
      });
      ch.material = Array.isArray(ch.material) ? tuned : tuned[0];
    });

    const mixer = new THREE.AnimationMixer(model);
    const anims = tpl.animations;
    const clips = {
      idle: findClip(anims, tpl.spec.clips.idle),
      walk: findClip(anims, tpl.spec.clips.walk),
      run: findClip(anims, tpl.spec.clips.run),
      attack: findClip(anims, tpl.spec.clips.attack),
    };
    clips.walk = clips.walk || clips.run || anims[0] || null;
    clips.idle = clips.idle || clips.walk;
    clips.run = clips.run || clips.walk;
    clips.attack = clips.attack || clips.idle;
    const actions = {};
    for (const [k, clip] of Object.entries(clips)) if (clip) actions[k] = mixer.clipAction(clip);
    const zid = z.id;
    if (actions.walk && clips.walk) {
      actions.walk.time = ZG.startPhase(zid) * clips.walk.duration;
      actions.walk.timeScale = ZG.walkRate(z.type === 'sprinter' ? 5.2 : 2.8, clips.walk, zid);
    }
    if (actions.run && clips.run && z.type === 'sprinter') actions.run.timeScale = ZG.walkRate(5.2, clips.run, zid, true);

    // Keep blob shadow; drop old model / placeholder.
    const shadow = z.group.children.find(c => c.userData.isBlobShadow) || null;
    for (const c of [...z.group.children]) if (c !== shadow) z.group.remove(c);
    z.group.add(model);
    if (!shadow) {
      const sh = new THREE.Mesh(new THREE.CircleGeometry(0.6, 10), new THREE.MeshBasicMaterial({ color: 0x181410, transparent: true, opacity: 0.35 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.04;
      sh.userData.isBlobShadow = true;
      z.group.add(sh);
    }
    z.group.visible = true;
    z.model = model;
    z.modelId = tpl.id;
    z.mixer = mixer;
    z.actions = actions;
    z.clips = clips;
    z.currentAction = null;
    z.walkAction = actions.walk || null;
    z.idleAction = actions.idle || null;
    z.isFallback = false;
    this._setZombieAnim(z, 'walk', 0);
    this._attachZombieEyes(z, tpl);
  }

  _setZombieAnim(z, name, fade = 0.2) {
    const next = z.actions?.[name] || z.actions?.walk;
    if (!next || z.currentAction === next) return;
    if (!z.currentAction) {
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.play();
    } else {
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.play();
      z.currentAction.crossFadeTo(next, fade, false);
    }
    z.currentAction = next;
    z.animName = name;
  }

  _connect() {
    // Load initial state via HTTP right away so solo/offline/instant play works on frame 1!
    fetch('/api/homefront/war/state?owner=' + encodeURIComponent(this.ownerKey), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) this._applyWarSnapshot(data); })
      .catch(() => {});

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/?mode=homefront-war&owner=${encodeURIComponent(this.ownerKey)}`;
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      ws.onopen = () => { this.wsConnected = true; };
      ws.onclose = () => { this.wsConnected = false; setTimeout(() => this._connect(), 4000); };
      ws.onmessage = ev => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        this._handleWsMsg(m);
      };
    } catch {}
  }

  sendAction(a) {
    if (this.tycoon?.active && a && ['pvp_hit', 'zombie_hit', 'boss_hit', 'damage_nest', 'fire_artillery', 'plant_breach', 'siphon_vault', 'noise_alert'].includes(a.type)) return;
    if (this.ws && this.ws.readyState === 1) {
      const raw = JSON.stringify({ t: 'act', a });
      if (raw.length < 500) { this.ws.send(raw); return; }
    }
    fetch('/api/homefront/war/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(a),
    }).then(r => r.json()).then(res => {
      if (res?.stockpiles && this.war) this.war.stockpiles = res.stockpiles;
      if (res?.settlement && this.war) this.war.settlement = res.settlement;
      if (res?.fort && this.war) {
        const idx = this.war.fortifications.findIndex(f => f.id === res.fort.id);
        if (idx >= 0) this.war.fortifications[idx] = res.fort;
        else this.war.fortifications.push(res.fort);
        this.world.syncFortifications(this.war.fortifications);
      }
      if (res?.lootBags && this.war) {
        this.war.lootBags = res.lootBags;
        this._syncLootBags(res.lootBags);
      }
      if (res?.settlement) {
        this.rig.setAttachments(res.settlement.equippedAttachments || {});
        this._syncSurvivors(res.settlement.survivors || []);
      }
      if (this.campOpen) this._renderCampUI();
      if (res?.vehicle && this.war) {
        this.war.vehicles = [...(this.war.vehicles || []), res.vehicle];
        this.vehicleMgr.sync(this.war.vehicles, this.activeVehicleId);
      }
    }).catch(() => {});
  }

  _applyWarSnapshot(war) {
    this.war = war;
    this.world.syncFortifications(war.fortifications || []);
    this.world.syncDestroyedRoofs(war.destroyedRoofs || []);
    this.world.syncNests(war.nests || []);
    this.world.updateTruckCrates(war.truck?.crates || []);
    if (!this.inTruck && war.truck) {
      this.world.truck.position.set(war.truck.x, getTerrainHeight(war.truck.x, war.truck.z), war.truck.z);
      this.world.truck.rotation.y = war.truck.rotY || 0;
    }
    for (const c of (war.craters || [])) {
      if (this.world.craterMeshes.length < (war.craters || []).length) this.world.addCrater(c.x, c.z, c.r);
    }
    this.vehicleMgr.sync(war.vehicles || [], this.activeVehicleId);
    this._syncZombies(war.zombies || []);
    this._syncSurvivors(war.settlement?.survivors || []);
    this._syncStranded(war.strandedSurvivors || []);
    this._syncWorldLoot(war.worldLoot || []);
    this._syncLootBags(war.lootBags || []);
    this.world.setBloodMoon(!!war.bloodMoonActive);
    this.world.syncPlots(war.plots || [], war.settlement?.activePlotId || war.settlement?.plotId || 'plot-1');
    this.tycoon?.syncFromWar();
    this._syncWorldBoss(war.worldBoss || null);
    this._syncBreachCharges(war.breachCharges || []);
    this.world.setEventFog(!!(war.eventFog?.active || war.bloodMoonActive || (war.worldBoss && war.worldBoss.active)), war.eventFog?.mode || (war.worldBoss ? 'boss' : (war.bloodMoonActive ? 'bloodmoon' : 'clear')));
    this.rig.setAttachments(war.settlement?.equippedAttachments || {});
    if (this.campOpen) this._renderCampUI();
  }

  _handleWsMsg(m) {
    if (m.t === 'workshop_state') {
      this.tycoon?.onServerMode(m);
      return;
    } else if (m.t === 'init') {
      this.myId = m.id;
      this._applyWarSnapshot(m.war);
      if (this.tycoon?.active) this.tycoon.reconnect();
      if (!this._spawnPlaced) {
        this._spawnPlaced = true;
        this._placeAtHomefrontPlot();
        if (m.war?.threat) this._applyThreat(m.war.threat);
        const grace = m.war?.threat?.graceRemainingMs;
        if (grace > 0) this.toast('SPAWN-IN CALM · INFECTED HELD BACK ' + Math.ceil(grace / 1000) + 's', 3200);
      }
    } else if (m.t === 'snap' && this.war) {
      if (m.s) {
        for (const [id, cap, ow] of m.s) {
          const sec = this.war.sectors.find(s => s.id === id);
          if (sec) { sec.capture = cap; sec.owner = ow === 'h' ? 'human' : ow === 'z' ? 'zombie' : 'contested'; }
        }
      }
      if (m.tr && !this.inTruck) {
        this.war.truck.x = m.tr[0]; this.war.truck.z = m.tr[1]; this.war.truck.rotY = m.tr[2];
        this.war.truck.driverId = m.tr[3]; this.war.truck.crates = m.tr[4] || [];
        this.world.truck.position.set(m.tr[0], getTerrainHeight(m.tr[0], m.tr[1]), m.tr[1]);
        this.world.truck.rotation.y = m.tr[2];
        this.world.updateTruckCrates(this.war.truck.crates);
      }
      if (m.z) {
        const typeMap = { s: 'shambler', p: 'sprinter', b: 'brute', i: 'spitter', k: 'breaker' };
        const list = m.z.map(z => ({ id: z[0], type: typeMap[z[1]] || 'shambler', x: z[2], z: z[3], yaw: z[4], hp: z[5], maxHp: 100, spotted: !!z[6] }));
        this._syncZombies(list);
      }
      if (typeof m.bm === 'number') this.world.setBloodMoon(!!m.bm);
      if (m.boss && this.boss) {
        this.boss.x = m.boss[1]; this.boss.z = m.boss[2]; this.boss.yaw = m.boss[3];
        this.boss.hp = m.boss[4]; this.boss.maxHp = m.boss[5];
        this._syncWorldBoss(this.boss);
      }
      if (m.p) this._syncRemotePlayers(m.p);
      if (m.sv) this._applySurvivorSnap(m.sv);
      if (m.th) {
        const mine = m.th.find(t => t[0] === this.ownerKey);
        if (mine) this._applyThreat({ devLevel: mine[1], threatLabel: mine[2], speedMult: mine[3], attackMult: mine[4], graceRemainingMs: mine[5] * 1000, graceActive: mine[5] > 0 });
      }
      if (m.fx && m.fx.length) this._applySurvivorFx(m.fx);
    } else if (m.t === 'tycoon_update' && this.war) {
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      if (m.ownerKey === this.ownerKey && this.war.settlement) {
        if (m.tycoonUpgrades) this.war.settlement.tycoonUpgrades = m.tycoonUpgrades;
        if (typeof m.tycoonCollector === 'number') this.war.settlement.tycoonCollector = m.tycoonCollector;
      }
      this.tycoon?.syncFromWar();
    } else if (m.t === 'forts_sync' && this.war) {
      this.war.fortifications = m.fortifications || [];
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.world.syncFortifications(this.war.fortifications);
    } else if (m.t === 'fort_add' && this.war) {
      this.war.fortifications.push(m.fort);
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.world.syncFortifications(this.war.fortifications);
    } else if (m.t === 'fort_update' && this.war) {
      const idx = this.war.fortifications.findIndex(f => f.id === m.fort.id);
      if (idx >= 0) this.war.fortifications[idx] = m.fort;
      else this.war.fortifications.push(m.fort);
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.world.syncFortifications(this.war.fortifications);
      if (this.campOpen) this._renderCampUI();
    } else if (m.t === 'boss_spawn') {
      this._syncWorldBoss(m.boss);
      this.world.setEventFog(true, 'boss');
      this.toast(`WORLD BOSS: ${m.boss?.name || 'ASH GOLIATH'} HAS ENTERED THE VALLEY!`, 3600);
    } else if (m.t === 'boss_hp' && this.boss) {
      this.boss.hp = m.hp;
      this._syncWorldBoss(this.boss);
    } else if (m.t === 'boss_defeated') {
      this._syncWorldBoss(null);
      this.world.setEventFog(!!this.war?.bloodMoonActive, this.war?.bloodMoonActive ? 'bloodmoon' : 'clear');
      this.toast(`${m.bossName || 'WORLD BOSS'} DEFEATED! +${m.rewards?.materials || 180} MAT${m.rewards?.blueprint ? ' + ' + m.rewards.blueprint.toUpperCase() + ' BP' : ''}`, 4200);
    } else if (m.t === 'boss_slam') {
      this.audio.explosion?.();
      this._spawnParticles(new THREE.Vector3(m.x, getTerrainHeight(m.x, m.z) + 0.5, m.z), 0xff6228, 22, 9, 0.38);
      if (!this._isBuildPassive() && Math.hypot(this.pos.x - m.x, this.pos.z - m.z) < (m.radius || 13)) {
        this.shake = Math.min(1, this.shake + 0.75);
        this.hp = Math.max(0, this.hp - (m.dmg || 22)); this._triggerDamageFeedback(m.dmg || 22);
      }
    } else if (m.t === 'breach_planted' && m.charge) {
      const list = [...this.breachCharges.values()].map(e => e.data);
      list.push(m.charge);
      this._syncBreachCharges(list);
    } else if (m.t === 'breach_detonated') {
      const entry = this.breachCharges.get(m.chargeId);
      if (entry) { this.scene.remove(entry.group); this.breachCharges.delete(m.chargeId); }
      this.audio.explosion?.();
      this._spawnParticles(new THREE.Vector3(m.x, getTerrainHeight(m.x, m.z) + 1.2, m.z), 0xff9238, 24, 10, 0.34);
      if (Math.hypot(this.pos.x - m.x, this.pos.z - m.z) < 28) this.shake = Math.min(1, this.shake + 0.65);
      this.toast(m.destroyed ? 'BREACH COMPLETE — WALL BLOWN OPEN!' : `BREACH HIT TIER ${m.tier} FORT — PLANT ANOTHER CHARGE!`, 2800);
    } else if (m.t === 'raid_alert') {
      if (m.targetOwner === this.ownerKey) {
        this.showRaidAlert(`RAID ALERT: ${m.attacker || 'RIVAL'} ${m.kind === 'vault_siphoned' ? 'SIPHONED YOUR VAULT CORE!' : 'PLANTED A BREACHING CHARGE!'}`);
      }
    } else if (m.t === 'fort_del' && this.war) {
      this.war.fortifications = this.war.fortifications.filter(f => f.id !== m.id);
      this.world.syncFortifications(this.war.fortifications);
    } else if (m.t === 'turret_fire' && this.war) {
      const f = this.war.fortifications.find(x => x.id === m.fortId);
      if (f) { f.rotY = m.rotY; f.ammo = m.ammo; }
      this.world.syncFortifications(this.war.fortifications);
      this._spawnTracer(
        new THREE.Vector3(m.fx, getTerrainHeight(m.fx, m.fz) + 1.48, m.fz),
        new THREE.Vector3(m.tx, getTerrainHeight(m.tx, m.tz) + 1.15, m.tz),
        0xffaa33
      );
      if (Math.hypot(this.pos.x - m.fx, this.pos.z - m.fz) < 42) this.audio.turretFire();
      if (m.kills) this.war.kills = m.kills;
    } else if (m.t === 'loot_bags' && this.war) {
      this.war.lootBags = m.lootBags || [];
      this._syncLootBags(this.war.lootBags);
    } else if (m.t === 'siege_wave' && this.war) {
      if (m.bloodMoon) {
        this.war.bloodMoonActive = true;
        this.world.setBloodMoon(true);
        this.vehicleMgr.setHeadlights(true);
        this.world.setTruckHeadlights(true, this.inTruck);
      }
      this.toast(`BLOOD MOON WAVE #${m.wave}: ${m.count} INFECTED INBOUND!`, 3600);
    } else if (m.t === 'act_res' && m.res && this.war) {
      if (m.reqId && this.tycoon?.pending?.has(m.reqId)) {
        const cb = this.tycoon.pending.get(m.reqId);
        this.tycoon.pending.delete(m.reqId);
        if (!m.res.ok && !['collector_empty'].includes(m.res.error)) this.toast('FAILED: ' + String(m.res.error || 'unknown').replace(/_/g, ' ').toUpperCase());
        if (cb) setTimeout(() => cb(m.res), 0);
      }
      if (m.res.stockpiles) this.war.stockpiles = m.res.stockpiles;
      if (m.res.settlement) {
        this.war.settlement = m.res.settlement;
        this.rig.setAttachments(m.res.settlement.equippedAttachments || {});
        this._syncSurvivors(m.res.settlement.survivors || []);
      }
      if (m.res.lootBags) {
        this.war.lootBags = m.res.lootBags;
        this._syncLootBags(m.res.lootBags);
      }
      if (this.campOpen) this._renderCampUI();
    } else if (m.t === 'truck' && this.war) {
      this.war.truck = m.truck;
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.world.updateTruckCrates(m.truck.crates);
    } else if (m.t === 'stock' && this.war) {
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      if (m.artillery) this.war.artillery = m.artillery;
    } else if (m.t === 'arty_boom' && this.war) {
      this.war.artillery.shells = m.shells;
      if (m.sectors) this.war.sectors = m.sectors;
      this._spawnArtilleryImpact(m.tx, m.tz, m.newlyDestroyed || []);
    } else if (m.t === 'veh_add' && this.war) {
      this.war.vehicles = [...(this.war.vehicles || []), m.vehicle];
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.vehicleMgr.sync(this.war.vehicles, this.activeVehicleId);
      this.toast(`FABRICATED ${(VEHICLE_SPECS[m.vehicle.type]?.label || m.vehicle.type).toUpperCase()}!`);
    } else if (m.t === 'loot_taken' && this.war) {
      const lm = this.lootMeshes.get(m.id);
      if (lm) { this.scene.remove(lm.mesh); this.lootMeshes.delete(m.id); }
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      if (m.artillery) this.war.artillery = m.artillery;
    } else if (m.t === 'survivor_recruited' && this.war) {
      const sm = this.strandedMeshes.get(m.strandedId);
      if (sm) { this.scene.remove(sm.mesh); this.strandedMeshes.delete(m.strandedId); }
      if (m.settlement) { this.war.settlement = m.settlement; this._syncSurvivors(m.settlement.survivors); }
    } else if (m.t === 'shot') {
      this._spawnTracer(new THREE.Vector3(m.fx, m.fy, m.fz), new THREE.Vector3(m.tx, m.ty, m.tz), 0xffcf54);
    } else if (m.t === 'nest_update' && this.war) {
      if (!this.war.nests) this.war.nests = [];
      const idx = this.war.nests.findIndex(n => n.id === m.nest.id);
      if (idx >= 0) this.war.nests[idx] = m.nest;
      else this.war.nests.push(m.nest);
      if (m.stockpiles) this.war.stockpiles = m.stockpiles;
      this.world.syncNests(this.war.nests);
      if (m.destroyed && m.reward) {
        const bpTxt = m.reward.blueprint ? ` + ${m.reward.blueprint.toUpperCase()} BLUEPRINT!` : '';
        this.toast(`INFESTATION NEST CLEARED! +${m.reward.materials} MATERIALS${bpTxt}`, 3600);
      }
    } else if (m.t === 'pvp_hit') {
      if (m.targetId === this.myId && !this._isBuildPassive()) {
        this.hp = m.hp;
        this.shake = Math.max(this.shake, 0.35);
        if (m.killed) this._respawnPlayer(`ELIMINATED IN PVP BY ${m.by}`);
      }
    } else if (m.t === 'war_roll') {
      this._applyWarSnapshot(m.war);
      this.toast(`WAR #${m.war.warNumber} BEGINS! PREVIOUS WAR: ${m.summary.outcome.toUpperCase()}`, 5000);
    }
  }

  _syncZombies(list) {
    const seen = new Set();
    for (const zd of list) {
      seen.add(zd.id);
      let z = this.zombies.get(zd.id);
      if (!z) {
        const g = new THREE.Group();
        const fb = this._makeFallbackZombie(zd.type);
        g.add(fb);
        g.position.set(zd.x, getTerrainHeight(zd.x, zd.z), zd.z);
        this.scene.add(g);
        z = {
          id: zd.id, numId: parseInt(String(zd.id).replace(/D/g, ''), 10) || 1,
          type: zd.type, group: g, isFallback: true,
          x: zd.x, z: zd.z, tx: zd.x, tz: zd.z, yaw: zd.yaw || 0,
          hp: zd.hp, maxHp: zd.maxHp || 100, spotted: !!zd.spotted,
          mixer: null, walkAction: null, idleAction: null,
        };
        this.zombies.set(zd.id, z);
        this._upgradeZombieVisual(z);
      } else {
        z.tx = zd.x; z.tz = zd.z; z.hp = zd.hp; z.spotted = !!zd.spotted;
      }
    }
    for (const [id, z] of this.zombies) {
      if (!seen.has(id)) {
        this.scene.remove(z.group);
        this.zombies.delete(id);
      }
    }
  }

  _makeSoldierMesh() {
    // Invisible stand-in only while the realistic rigged survivor GLB streams in (never a visible blocky box).
    const g = new THREE.Group();
    g.name = 'survivor-loading';
    return g;
  }


  _myPlot() {
    const plots = this.war?.plots || [];
    const owned = plots.find(p => p.ownerKey && p.ownerKey === this.ownerKey);
    if (owned) return owned;
    const id = this.war?.settlement?.activePlotId || this.war?.settlement?.plotId;
    return (id && plots.find(p => p.id === id)) || null;
  }

  _placeAtHomefrontPlot() {
    const pl = this._myPlot();
    if (!pl) return;
    const yaw = pl.yaw || 0;
    const x = pl.x - 4 * Math.sin(yaw);
    const z = pl.z + 4 * Math.cos(yaw);
    this.pos.set(x, getTerrainHeight(x, z) + 1.7, z);
    this.yaw = yaw + Math.PI;
  }

  _applyThreat(t) {
    if (!t) return;
    this.threatInfo = t;
    if (this.war?.settlement) {
      this.war.settlement.devLevel = t.devLevel;
      this.war.settlement.threatLabel = t.threatLabel;
      this.war.settlement.threat = { ...(this.war.settlement.threat || {}), ...t };
    }
  }

  _applySurvivorSnap(rows) {
    const mine = rows.find(r => r[0] === this.ownerKey);
    if (!mine) return;
    const list = mine[1] || [];
    const byId = new Map(list.map(sv => [sv.id, sv]));
    const base = (this.war?.settlement?.survivors || []).map(sv => ({ ...sv, ...(byId.get(sv.id) || {}) }));
    for (const sv of list) if (!base.some(b => b.id === sv.id)) base.push(sv);
    if (base.length) this._syncSurvivors(base);
    for (const sv of list) {
      const a = this.survivorActors.get(sv.id);
      if (!a) continue;
      a.tx = sv.x; a.tz = sv.z;
      a.serverYaw = sv.yaw;
      a.activity = sv.activity || a.activity;
      a.carrying = !!sv.carrying;
      a.serverMoving = !!sv.moving;
      if (sv.role && sv.role !== a.role) a.role = sv.role;
    }
  }

  _floatText(x, y, z, text, color = '#9dffb0') {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText(text, 128, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 32);
    const tex = new THREE.CanvasTexture(canvas);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(2.2, 0.55, 1);
    sp.position.set(x, y, z);
    sp.renderOrder = 21;
    this.scene.add(sp);
    (this._floaters ||= []).push({ sp, life: 1.6 });
  }

  _pulseRing(x, z, color, radius = 1.6) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.7, radius, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, getTerrainHeight(x, z) + 0.08, z);
    this.scene.add(ring);
    (this._pulses ||= []).push({ ring, life: 0.9 });
  }

  _applySurvivorFx(list) {
    for (const fx of list) {
      if (fx.seq <= this._seenSurvivorFx) continue;
      this._seenSurvivorFx = fx.seq;
      if (fx.kind === 'guard_fire' || fx.kind === 'gunner_fire') {
        const heavy = fx.kind === 'gunner_fire';
        this._spawnTracer(
          new THREE.Vector3(fx.x, getTerrainHeight(fx.x, fx.z) + (heavy ? 1.7 : 1.4), fx.z),
          new THREE.Vector3(fx.tx, getTerrainHeight(fx.tx, fx.tz) + 1.1, fx.tz),
          heavy ? 0xffa040 : 0x78c8ff
        );
        this._spawnParticles(new THREE.Vector3(fx.x, getTerrainHeight(fx.x, fx.z) + 1.45, fx.z), 0xffd27a, heavy ? 6 : 3, 2.2, 0.07);
        const z = this.zombies.get(fx.zid);
        if (z && typeof fx.hp === 'number') z.hp = fx.hp;
      } else if (fx.kind === 'medic_heal') {
        this._pulseRing(fx.x, fx.z, 0x56ff8a, 1.8);
        if (fx.owner === this.ownerKey) {
          this.hp = Math.min(this.maxHp || 100, this.hp + (fx.heal || 6));
          if (this.bleeding) { this.bleeding = false; this.toast('MEDIC TREATED YOUR BLEEDING!', 2200); }
          this._floatText(this.pos.x, this.pos.y + 0.6, this.pos.z, '+' + (fx.heal || 6) + ' HP', '#7dff9f');
        }
      } else if (fx.kind === 'scav_deposit') {
        this._floatText(fx.x, getTerrainHeight(fx.x, fx.z) + 2.3, fx.z, '+' + fx.mat + ' MAT', '#ffd36a');
        if (fx.owner === this.ownerKey && this.war?.settlement?.stash) {
          this.war.settlement.stash.materials = Math.min(999, (this.war.settlement.stash.materials || 0) + (fx.mat || 0));
        }
      } else if (fx.kind === 'crafter_repair') {
        this._spawnParticles(new THREE.Vector3(fx.fx, getTerrainHeight(fx.fx, fx.fz) + 1.0, fx.fz), 0xff9a3c, 10, 3.2, 0.08);
        const f = this.war?.fortifications?.find(ff => ff.id === fx.fortId);
        if (f && typeof fx.hp === 'number') { f.hp = fx.hp; this.world.syncFortifications(this.war.fortifications); }
      }
    }
  }

  _placeSurvivorDomPlate(a) {
    if (typeof document === 'undefined') return;
    if (!this._plateLayer) {
      const layer = document.createElement('div');
      layer.id = 'hf-survivor-plates';
      layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9;overflow:hidden;';
      document.body.appendChild(layer);
      this._plateLayer = layer;
    }
    if (!a.domPlate) {
      const el = document.createElement('div');
      el.className = 'hf-surv-plate';
      el.style.cssText = 'position:absolute;left:0;top:0;transform:translate(-50%,-100%);white-space:nowrap;font:600 12px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif;letter-spacing:.1em;color:#eae4d3;background:rgba(12,15,14,.78);border:0 solid #8fb4ff;border-left:2px solid #8fb4ff;border-radius:0;padding:1px 7px 1px 6px;text-shadow:0 1px 2px #000;box-shadow:0 1px 3px rgba(0,0,0,.55);';
      this._plateLayer.appendChild(el);
      a.domPlate = el;
    }
    const el = a.domPlate;
    const roleLabel = SURVIVOR_ROLE_LABELS[a.role] || String(a.role || '').toUpperCase();
    const text = survivorShortName(a.name) + ' · ' + roleLabel + ' · ' + (a.activity || 'On Duty');
    if (el.textContent !== text) el.textContent = text;
    const col = '#' + (SURVIVOR_ROLE_COLORS[a.role] || 0x3b78d6).toString(16).padStart(6, '0');
    if (el.style.borderLeftColor !== col) el.style.borderLeftColor = col;
    const dist = Math.hypot(this.pos.x - a.x, this.pos.z - a.z);
    const v = (this._plateVec ||= new THREE.Vector3());
    v.set(a.x, a.group.position.y + 2.15, a.z).project(this.camera);
    const hide = !this.deployed || dist > 42 || v.z > 1 || v.z < -1 || this.droneActive;
    if (hide) { el.style.display = 'none'; return; }
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%)';
    el.style.opacity = dist > 32 ? '0.7' : '1';
  }

  _separateSurvivorPlates() {
    if (!this._plateLayer || !this.deployed) return;
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    const mobile = w < 1000 || h < 500;
    const obstacles = [];
    const toRect = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    const addDom = (e) => {
      if (!e || e.hidden) return;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.width > w * 0.9 && r.height > h * 0.9) return;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1) return;
      obstacles.push(toRect(r));
    };
    this.camera.updateMatrixWorld();
    const signs = [];
    const root = this.world?.tycoonRoot;
    if (root?.visible) {
      const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
      for (const pad of Object.values(root.userData.pads || {})) {
        const label = pad.label;
        if (!label?.visible) continue;
        const wp = label.getWorldPosition(new THREE.Vector3());
        const depth = -wp.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
        if (depth <= 0.1) continue;
        const v = wp.clone().project(this.camera);
        if (v.z < -1 || v.z > 1) continue;
        const cx = (v.x * 0.5 + 0.5) * w, cy = (-v.y * 0.5 + 0.5) * h;
        const hh = label.scale.y / (2 * depth * tanV) * h * 0.8;
        const hw = label.scale.x / (2 * depth * tanV) * h;
        signs.push({ label, depth, cx, cy, hw, hh });
      }
    }
    // Avoid piling up overlapping building signs when a small landscape screen shows the whole camp.
    signs.sort((a, b) => a.depth - b.depth);
    for (const sg of signs) {
      const o = { l: sg.cx - sg.hw / 2, r: sg.cx + sg.hw / 2, t: sg.cy - sg.hh / 2, b: sg.cy + sg.hh / 2 };
      obstacles.push(o);
    }
    addDom(document.getElementById('hf-build-pill'));
    addDom(document.getElementById('compass-wrap'));
    for (const e of document.querySelectorAll('#hf-touch button, #hf-touch-left-actions > *, #hud-bl, #objective-markers .obj-marker, #toast-banner.show')) {
      const r = e.getBoundingClientRect();
      if (r.width * r.height < w * h * 0.22) addDom(e);
    }
    // Keep survivor nameplates from covering any survivor's body.
    for (const a of this.survivorActors.values()) {
      if (!a.group.visible || Math.hypot(this.pos.x - a.x, this.pos.z - a.z) > 42) continue;
      const head = new THREE.Vector3(a.x, a.group.position.y + 1.9, a.z).project(this.camera);
      const foot = new THREE.Vector3(a.x, a.group.position.y, a.z).project(this.camera);
      if (head.z < -1 || head.z > 1 || foot.z < -1 || foot.z > 1) continue;
      const x = (head.x * 0.5 + 0.5) * w;
      const top = (-head.y * 0.5 + 0.5) * h, bottom = (-foot.y * 0.5 + 0.5) * h;
      const half = Math.max(8, Math.abs(bottom - top) * 0.23);
      obstacles.push({ l: x - half, r: x + half, t: top, b: bottom });
    }
    const pack = (anchor, pw, ph, opts) => {
      const occupied = obstacles;
      const hit = (x, y) => {
        const l = x - pw / 2, r = x + pw / 2, t = y - ph, b = y;
        if (l < 4 || r > w - 4 || t < 4 || b > h - 4) return true;
        return occupied.some(o => l < o.r + 3 && r + 3 > o.l && t < o.b + 3 && b + 3 > o.t);
      };
      let best = null;
      for (const [dx, dy, cost] of opts) {
        const x = Math.max(pw / 2 + 4, Math.min(w - pw / 2 - 4, anchor.x + dx));
        const y = anchor.y + dy;
        if (!hit(x, y)) { best = { x, y }; break; }
      }
      if (!best) best = { x: Math.max(pw / 2 + 4, Math.min(w - pw / 2 - 4, anchor.x)), y: Math.max(ph + 4, Math.min(h - 4, anchor.y)) };
      obstacles.push({ l: best.x - pw / 2, r: best.x + pw / 2, t: best.y - ph, b: best.y });
      return best;
    };
    const actors = [...this.survivorActors.values()].filter(a => a.domPlate && a.domPlate.style.display !== 'none');
    actors.sort((a, b) => Math.hypot(this.pos.x - a.x, this.pos.z - a.z) - Math.hypot(this.pos.x - b.x, this.pos.z - b.z));
    for (const a of actors) {
      const el = a.domPlate;
      const fs = mobile ? '10px' : '12px';
      if (el.style.fontSize !== fs) el.style.fontSize = fs;
      const v = new THREE.Vector3(a.x, a.group.position.y + 2.05, a.z).project(this.camera);
      const anchor = { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
      const pw = el.offsetWidth, ph = el.offsetHeight;
      const opts = [];
      for (let iy = -16; iy <= 8; iy++) {
        for (let ix = -6; ix <= 6; ix++) {
          const dx = ix * Math.max(45, pw * 0.3);
          const dy = iy * (ph + 4) * 0.5;
          opts.push([dx, dy, Math.abs(dx) * 0.8 + Math.abs(dy) * (dy > 0 ? 3.5 : 1)]);
        }
      }
      opts.sort((a, b) => a[2] - b[2]);
      const pos = pack(anchor, pw, ph, opts);
      el.style.transform = 'translate(' + pos.x.toFixed(1) + 'px,' + pos.y.toFixed(1) + 'px) translate(-50%,-100%)';
    }
  }

  _syncSurvivors(list) {
    const roleColors = { guard: 0x3b78d6, scavenger: 0xd6a03b, medic: 0x56d984, crafter: 0xc57bff, artillery: 0xe05844 };
    const seen = new Set();
    for (const sv of list) {
      seen.add(sv.id);
      const rc = roleColors[sv.role] || 0x3b78d6;
      let a = this.survivorActors.get(sv.id);
      if (!a) {
        const g = this._makeSoldierMesh();
        const y = getTerrainHeight(sv.x, sv.z);
        g.position.set(sv.x, y, sv.z);
        this.scene.add(g);
        const plate = makeSurvivorNameplate();
        g.add(plate);
        g.visible = true;
        a = {
          id: sv.id, name: sv.name, trait: sv.trait || 'Survivor', role: sv.role, roleColor: rc,
          group: g, x: sv.x, z: sv.z, tx: sv.x, tz: sv.z, homeX: sv.x, homeZ: sv.z,
          nameplate: plate, activity: sv.activity || '', carrying: !!sv.carrying,
          yaw: Math.PI / 2, hp: sv.hp || 100, downed: false,
          shootCd: Math.random(), patrolPhase: Math.random() * Math.PI * 2,
          riggedLoaded: false,
        };
        this.survivorActors.set(sv.id, a);
        this._upgradeSurvivorVisual(a, rc);
      } else {
        a.role = sv.role;
        a.name = sv.name || a.name;
        a.trait = sv.trait || a.trait;
        a.roleColor = rc;
        if (sv.activity) a.activity = sv.activity;
        if (Number.isFinite(sv.x) && Number.isFinite(sv.z) && a.tx === undefined) { a.tx = sv.x; a.tz = sv.z; }
        a.group.visible = true;
        if (a.roleRing?.material) a.roleRing.material.color.setHex(rc);
        if (!a.riggedLoaded) this._upgradeSurvivorVisual(a, rc);
      }
    }
    for (const [id, a] of this.survivorActors) {
      if (!seen.has(id)) { this.scene.remove(a.group); a.domPlate?.remove(); this.survivorActors.delete(id); }
    }
  }

  _syncStranded(list) {
    const seen = new Set();
    for (const s of list) {
      seen.add(s.id);
      if (!this.strandedMeshes.has(s.id)) {
        const g = this._makeSoldierMesh();
        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0x4bc6ff }));
        beacon.position.y = 2.25;
        g.add(beacon);
        g.position.set(s.x, getTerrainHeight(s.x, s.z), s.z);
        this.scene.add(g);
        const sm = { ...s, mesh: g, group: g, beacon, riggedLoaded: false };
        this.strandedMeshes.set(s.id, sm);
        this._upgradeSurvivorVisual(sm, 0x4bc6ff, true);
      }
    }
    for (const [id, sm] of this.strandedMeshes) {
      if (!seen.has(id)) { this.scene.remove(sm.mesh); this.strandedMeshes.delete(id); }
    }
  }

  _syncLootBags(list = []) {
    const seen = new Set();
    for (const b of list) {
      seen.add(b.id);
      if (!this.lootBagMeshes.has(b.id)) {
        const g = new THREE.Group();
        const duffel = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.40, 0.48),
          new THREE.MeshStandardMaterial({ color: 0xb87424, emissive: 0x5c2f00, roughness: 0.7 })
        );
        duffel.position.y = 0.22;
        duffel.castShadow = true;
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.16, 3.6, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xffc84a, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
        );
        beam.position.y = 1.9;
        g.add(duffel, beam);
        g.position.set(b.x, getTerrainHeight(b.x, b.z), b.z);
        this.scene.add(g);
        this.lootBagMeshes.set(b.id, { ...b, mesh: g, beam });
      }
    }
    for (const [id, bm] of this.lootBagMeshes) {
      if (!seen.has(id)) { this.scene.remove(bm.mesh); this.lootBagMeshes.delete(id); }
    }
  }

  _syncWorldLoot(list) {
    const colors = {
      food: 0xd98a2b, water: 0x36a3e0, medkit: 0xe64545, ammo: 0x5c7042,
      materials: 0x9e7a48, shells: 0x435237,
      bp_bike: 0xffd23f, bp_car: 0xffd23f, bp_tank: 0xffd23f, bp_aircraft: 0xffd23f,
      att_suppressor: 0x58e6ff, att_ext_mag: 0x58e6ff, att_optic: 0x58e6ff,
    };
    const seen = new Set();
    for (const l of list) {
      seen.add(l.id);
      if (!this.lootMeshes.has(l.id)) {
        const isBp = l.kind.startsWith('bp_') || l.kind.startsWith('att_');
        const geo = isBp ? new THREE.OctahedronGeometry(0.42, 0) : new THREE.BoxGeometry(0.62, 0.42, 0.52);
        const mat = new THREE.MeshStandardMaterial({
          color: colors[l.kind] || 0xb5884a,
          emissive: isBp ? 0x6e5200 : 0x151515,
          roughness: 0.65,
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(l.x, getTerrainHeight(l.x, l.z) + (isBp ? 0.72 : 0.24), l.z);
        m.castShadow = true;
        this.scene.add(m);
        this.lootMeshes.set(l.id, { ...l, mesh: m, isBp });
      }
    }
    for (const [id, lm] of this.lootMeshes) {
      if (!seen.has(id)) { this.scene.remove(lm.mesh); this.lootMeshes.delete(id); }
    }
  }

  _syncRemotePlayers(list) {
    const seen = new Set();
    for (const [id, cls, x, y, z, yaw, downed, carrying, building] of list) {
      if (id === this.myId) continue;
      seen.add(id);
      let rp = this.remotePlayers.get(id);
      if (!rp) {
        const g = this._makeSoldierMesh(0xd6453b, 0x3b444d);
        g.traverse(c => { if (c.isMesh) c.userData.playerId = id; });
        this.scene.add(g);
        rp = { id, group: g, x, y, z, yaw, downed: !!downed, riggedLoaded: false };
        this.remotePlayers.set(id, rp);
        this._upgradeSurvivorVisual(rp, 0xd6453b);
      }
      rp.x = x; rp.y = y; rp.z = z; rp.yaw = yaw; rp.downed = !!downed;
      rp.group.position.set(x, getTerrainHeight(x, z), z);
      rp.group.rotation.y = yaw;
      rp.group.rotation.z = downed ? Math.PI / 2 : 0;
      const buildingNow = building === undefined ? !!this.tycoon?.remoteBuilding?.get(id) : !!building;
      if (this.tycoon) {
        if (!this.tycoon.remoteBuilding) this.tycoon.remoteBuilding = new Map();
        if (buildingNow) this.tycoon.remoteBuilding.set(id, true);
        else this.tycoon.remoteBuilding.delete(id);
      }
      this._setRemoteBuilding(rp, buildingNow);
    }
    for (const [id, rp] of this.remotePlayers) {
      if (!seen.has(id)) {
        this.scene.remove(rp.group);
        if (rp.buildingTag) {
          this.scene.remove(rp.buildingTag);
          rp.buildingTag.material.map?.dispose();
          rp.buildingTag.material.dispose();
        }
        this.tycoon?.remoteBuilding?.delete(id);
        this.remotePlayers.delete(id);
      }
    }
  }

  _setRemoteBuilding(rp, building) {
    rp.buildingPassive = !!building;
    if (building && !rp.buildingTag) {
      const tag = makeSurvivorNameplate();
      paintSurvivorNameplate(tag, '[BUILDING]', 0x4dff7a);
      tag.scale.set(1.35, 0.3, 1);
      this.scene.add(tag);
      rp.buildingTag = tag;
    }
    if (rp.buildingTag) {
      rp.buildingTag.visible = !!building;
      rp.buildingTag.position.set(rp.x, getTerrainHeight(rp.x, rp.z) + 2.25, rp.z);
    }
  }

  primaryFire() {
    if (this.inTruck || this.carryingCrate) return;
    // Left click / primary action places the hologram; it never fires while building.
    if (this.tycoon?.active) {
      this.tycoon.primary();
      return;
    }

    // 1. Active Vehicle Weapons (Armored Car MG, Heavy Tank Cannon, Strike Aircraft MG)
    if (this.activeVehicleId) {
      const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
      if (!av) return;
      const spec = VEHICLE_SPECS[av.type];
      if (!spec?.weapon || this.fireCooldown > 0) return;
      if (spec.weapon === 'cannon') {
        this.fireCooldown = 1.6;
        this.audio.artilleryFire();
        this.shake = 0.55;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        const origin = this.camera.position.clone().addScaledVector(dir, 3.2);
        this._launchShell(origin, dir.multiplyScalar(62));
      } else {
        this.fireCooldown = 0.09;
        this.audio.gunshot('smg');
        this._fireBulletRay(36, 0.015, 0xffcc44);
      }
      return;
    }

    // 2. Emplaced Field Artillery
    if (this.onArtillery) {
      if (this.artyCooldown > 0) return;
      if ((this.war?.artillery?.shells ?? 0) <= 0) {
        this.toast('NO ARTILLERY SHELLS! HAUL SHELL CRATES FROM REAR DEPOT.');
        return;
      }
      this.artyCooldown = 2.8;
      this.audio.artilleryFire();
      this.shake = 0.65;
      const target = this._getArtilleryTarget();
      this.sendAction({ type: 'fire_artillery', tx: target.x, tz: target.z, yaw: this.yaw, pitch: Math.max(0.2, Math.min(1.0, this.pitch + 0.45)) });
      // Local instant visual shell arc + impact
      const start = this.world.artilleryPos.clone().add(new THREE.Vector3(0, 2.2, 0));
      const vel = target.clone().sub(start);
      vel.y = 26;
      vel.x *= 0.85; vel.z *= 0.85;
      this._launchShell(start, vel, target);
      return;
    }

    if (this.tycoon?.active) { this.tycoon.primary(); return; }

    // 3. Engineer Hammer: Repair / Upgrade existing fortification OR Build Hologram Blueprint!
    if (this.toolActive && this.cls === 'engineer') {
      this.rig.triggerHammer();
      const aimed = this._findAimedFortification(6.5);
      if (aimed && (aimed.hp < aimed.maxHp || (aimed.tier || 1) < 3)) {
        const isRepair = aimed.hp < aimed.maxHp;
        const nextTier = (aimed.tier || 1) + 1;
        const cost = isRepair ? 10 : FORT_UPGRADE_COSTS[nextTier];
        const have = this.war?.stockpiles?.frontMaterials ?? 0;
        if (have < cost) {
          this.toast(`NEED ${cost} MAT TO ${isRepair ? 'REPAIR' : 'UPGRADE'} (HAVE ${have})`);
          return;
        }
        this.audio.upgrade();
        this.sendAction({ type: 'upgrade_fort', fortId: aimed.id, owner: this.ownerKey });
        this._spawnParticles(new THREE.Vector3(aimed.x, getTerrainHeight(aimed.x, aimed.z) + 1.0, aimed.z), 0xffcc55, 14, 4.2);
        this.toast(isRepair
          ? `REPAIRED ${aimed.type.toUpperCase()} (-10 MAT)`
          : `UPGRADED ${aimed.type.toUpperCase()} → ${FORT_TIER_NAMES[nextTier].toUpperCase()} (-${cost} MAT)`);
        return;
      }
      this.audio.hammer();
      const ft = FORT_ORDER[this.fortIdx];
      const cost = FORT_COSTS[ft];
      const have = this.war?.stockpiles?.frontMaterials ?? 0;
      if (have < cost) {
        this.toast(`NEED ${cost} MATERIALS (HAVE ${have}) — HAUL SUPPLY CRATES OR SCAVENGE!`);
        return;
      }
      const aim = this._getBuildSpot();
      this.sendAction({ type: 'build', fortType: ft, x: aim.x, z: aim.z, rotY: aim.rotY, owner: this.ownerKey });
      this._spawnParticles(new THREE.Vector3(aim.x, getTerrainHeight(aim.x, aim.z) + 0.8, aim.z), 0x8cc8ff, 12, 3.5);
      this.toast(`BUILT ${ft.toUpperCase()} (-${cost} MATERIALS)`);
      return;
    }

    // 4. Medic Self-Bandage (heals + stops bleeding)
    if (this.toolActive && this.cls === 'medic') {
      if (this.hp < this.maxHp || this.bleeding) {
        this.useBandageAction();
      }
      return;
    }

    // 5. Standard Gunplay (Rifleman / Engineer SMG / Scout Sniper / Medic Carbine)
    if (this.reloading || this.fireCooldown > 0) return;
    if (this.ammo <= 0) { this.startReload(); return; }
    const cfg = CLASS_CONFIG[this.cls];
    this.ammo -= 1;
    this.fireCooldown = cfg.fireRate;
    const att = this._getAttachments();
    this.audio.gunshot(cfg.kind, !!att.suppressor);
    this.rig.triggerShot(cfg.recoilPitch * 2.1);
    this.pitch = Math.min(1.25, this.pitch + cfg.recoilPitch * (this.adsDown ? 0.65 : 1.0));
    const baseAdsSpread = att.optic ? cfg.adsSpread * 0.55 : cfg.adsSpread;
    const spread = this.adsDown ? baseAdsSpread : cfg.spread;
    this._fireBulletRay(cfg.damage, spread, att.suppressor ? 0xb8d8ff : 0xffd252);
    if (this.ammo === 0 && this.reserve > 0) this.startReload();
  }

  // Explicit weapon input ends passive building without dealing damage on that same input.
  attemptWeaponFire() {
    if (this._leaveBuildForCombat()) {
      this.mouseDown = false;
      if (this.touch?.state) this.touch.state.fire = false;
      return;
    }
    this.primaryFire();
  }

  _fireBulletRay(damage, spread, tracerColor) {
    if (this.tycoon?.active) return;
    const dir = new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread,
      -1
    ).applyQuaternion(this.camera.quaternion).normalize();
    const origin = this.camera.position.clone();
    const assist = this._autoFireShotTarget;
    if (assist) {
      const isZombie = !!assist.group;
      const tp = isZombie ? assist.group.position : this.bossMesh?.position;
      if (tp) dir.copy(tp).add(new THREE.Vector3(0, isZombie ? 1.1 : 2.1, 0)).sub(origin).normalize();
    }
    const muzzle = origin.clone().add(new THREE.Vector3(0.18, -0.14, -0.55).applyQuaternion(this.camera.quaternion));
    let endPt = origin.clone().addScaledVector(dir, 140);

    // Check hits against zombies & rival PvP players
    let bestDist = 140;
    let hitZombie = null;
    let hitPlayer = null;
    let hitNest = null;
    let isHead = false;

    for (const z of this.zombies.values()) {
      const zp = z.group.position;
      const toZ = new THREE.Vector3(zp.x - origin.x, (zp.y + 1.1) - origin.y, zp.z - origin.z);
      const proj = toZ.dot(dir);
      if (proj < 0 || proj > bestDist) continue;
      const closest = origin.clone().addScaledVector(dir, proj);
      const r = z.type === 'breaker' || z.type === 'brute' ? 0.95 : 0.65;
      const horiz = Math.hypot(closest.x - zp.x, closest.z - zp.z);
      const dy = closest.y - zp.y;
      if (horiz < r && dy >= 0 && dy <= 2.3) {
        bestDist = proj;
        hitZombie = z;
        hitPlayer = null;
        isHead = dy > 1.48;
        endPt = closest;
      }
    }

    for (const rp of this.remotePlayers.values()) {
      if (rp.downed) continue;
      const toP = new THREE.Vector3(rp.x - origin.x, (rp.y + 1.0) - origin.y, rp.z - origin.z);
      const proj = toP.dot(dir);
      if (proj < 0 || proj > bestDist) continue;
      const closest = origin.clone().addScaledVector(dir, proj);
      if (Math.hypot(closest.x - rp.x, closest.z - rp.z) < 0.6 && Math.abs(closest.y - (getTerrainHeight(rp.x, rp.z) + 1.0)) < 1.1) {
        bestDist = proj;
        hitPlayer = rp;
        hitZombie = null;
        endPt = closest;
      }
    }

    // Check glowing Infestation Nests
    for (const nest of this.world.nestMeshes.values()) {
      const np = nest.group.position;
      const toN = new THREE.Vector3(np.x - origin.x, (np.y + 1.1) - origin.y, np.z - origin.z);
      const proj = toN.dot(dir);
      if (proj < 0 || proj > bestDist) continue;
      const closest = origin.clone().addScaledVector(dir, proj);
      if (Math.hypot(closest.x - np.x, closest.z - np.z) < 2.15 && Math.abs(closest.y - (np.y + 1.1)) < 1.9) {
        bestDist = proj;
        hitNest = nest;
        hitZombie = null;
        hitPlayer = null;
        endPt = closest;
      }
    }

    // Loud gunfire alerts nearby roaming hordes + ejects brass shell casing
    this._emitNoise(0.95, this.cls === 'scout' ? 42 : 62);
    const rightVec = new THREE.Vector3(1, 0.45, 0.1).applyQuaternion(this.camera.quaternion).multiplyScalar(2.6);
    this._spawnParticles(muzzle.clone().addScaledVector(rightVec, 0.08), 0xd8b154, 1, 2.8, 0.06);

    this._spawnTracer(muzzle, endPt, tracerColor);
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({
        t: 'shot',
        fx: +muzzle.x.toFixed(1), fy: +muzzle.y.toFixed(1), fz: +muzzle.z.toFixed(1),
        tx: +endPt.x.toFixed(1), ty: +endPt.y.toFixed(1), tz: +endPt.z.toFixed(1),
      }));
    }

    let hitBoss = false, hitBossWeak = false;
    if (this.boss && this.boss.active && this.bossMesh) {
      const bp = this.bossMesh.position;
      const toB = new THREE.Vector3(bp.x - origin.x, (bp.y + 2.1) - origin.y, bp.z - origin.z);
      const proj = toB.dot(dir);
      if (proj > 0 && proj < bestDist) {
        const cl = origin.clone().addScaledVector(dir, proj);
        if (Math.hypot(cl.x - bp.x, cl.z - bp.z) < 1.35 && cl.y >= bp.y && cl.y <= bp.y + 3.8) {
          bestDist = proj;
          hitBoss = true;
          hitBossWeak = (cl.y >= bp.y + 1.75 && cl.y <= bp.y + 3.6);
          hitZombie = null; hitNest = null; hitPlayer = null;
          endPt = cl;
        }
      }
    }
    // Check shootable multi-paned glass windows along bullet ray
    if (this.world?.shatterableWindows?.length) {
      const winPos = new THREE.Vector3();
      for (const win of this.world.shatterableWindows) {
        if (!win.intact) continue;
        win.group.getWorldPosition(winPos);
        const toW = winPos.clone().sub(origin);
        const proj = toW.dot(dir);
        if (proj < 0.2 || proj > bestDist) continue;
        const cl = origin.clone().addScaledVector(dir, proj);
        if (cl.distanceTo(winPos) < Math.max(win.w, win.h) * 0.62) {
          const wp = this.world.shatterWindow(win);
          if (wp) {
            this.audio.playGlassShatter?.();
            this._spawnParticles(wp, 0xd8eefc, 16, 4.8, 0.11);
            this._spawnParticles(wp, 0xa8c8dc, 8, 3.2, 0.08);
          }
        }
      }
    }

    if (hitBoss) {
      this.audio.hitZombie(hitBossWeak);
      this._spawnParticles(endPt, hitBossWeak ? 0xff7824 : 0x8c1414, hitBossWeak ? 16 : 9, 5.5, 0.24);
      this.sendAction({ type: 'boss_hit', damage, weakpoint: hitBossWeak, owner: this.ownerKey });
    } else if (hitZombie) {
      const dmg = Math.round(damage * (isHead ? CLASS_CONFIG[this.cls].headMult : 1));
      const wasAlive = hitZombie.hp > 0;
      this.audio.hitZombie(isHead);
      this._flashHitCrosshair();
      // Distinct crimson blood-mist puff + darker blood droplets
      this._spawnParticles(endPt, 0x9e0f0f, isHead ? 16 : 10, 4.2, 0.18);
      this._spawnParticles(endPt, 0x610808, isHead ? 10 : 6, 2.8, 0.26);
      this.sendAction({ type: 'zombie_hit', id: hitZombie.id, dmg });
      hitZombie.hp -= dmg;
      hitZombie.staggerT = 0.28;
      hitZombie.x += dir.x * 0.45;
      hitZombie.z += dir.z * 0.45;
      if (wasAlive && hitZombie.hp <= 0) {
        this._showKillPrompt(isHead ? 'HEADSHOT +150' : 'KILLED +100', isHead);
        this.audio.playKillConfirm?.(isHead);
      }
    } else if (hitNest) {
      const dmg = Math.round(damage * 1.15);
      this.audio.hitZombie(true);
      this._spawnParticles(endPt, 0xff4624, 12, 5.0, 0.24);
      this.sendAction({ type: 'damage_nest', nestId: hitNest.id, dmg, owner: this.ownerKey });
    } else if (hitPlayer) {
      this.audio.hitZombie(false);
      this._spawnParticles(endPt, 0xb82222, 10, 4.0);
      this.sendAction({ type: 'pvp_hit', targetId: hitPlayer.id, dmg: Math.round(damage * 0.75), owner: this.ownerKey });
    } else {
      // Dirt puff on ground
      this._spawnParticles(endPt, 0x7c6346, 4, 2.2);
    }
  }

  useSecondary() {
    if (this._leaveBuildForCombat()) return;
    if (this.inTruck || this.onArtillery) return;
    if (this.activeVehicleId) {
      const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
      if (av && av.type === 'aircraft') this.dropAircraftBomb(av);
      return;
    }
    if (this.cls === 'scout') {
      // Spotting flare!
      const dir = new THREE.Vector3(0, 0.25, -1).applyQuaternion(this.camera.quaternion).normalize();
      const target = this.pos.clone().addScaledVector(dir, 32);
      this.sendAction({ type: 'spot_flare', x: target.x, z: target.z });
      this._spawnParticles(new THREE.Vector3(target.x, getTerrainHeight(target.x, target.z) + 6, target.z), 0xff4433, 18, 5);
      this.toast('SPOTTING FLARE DEPLOYED — SPECIAL INFECTED MARKED!');
      return;
    }
    if (this.grenades <= 0) return;
    this.grenades -= 1;
    const dir = new THREE.Vector3(0, 0.3, -1).applyQuaternion(this.camera.quaternion).normalize();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: 0x3b4d34 }));
    mesh.position.copy(this.camera.position).addScaledVector(dir, 0.8);
    this.scene.add(mesh);
    this.grenadeObjs.push({ mesh, vel: dir.multiplyScalar(19), fuse: 1.6 });
  }

  dropAircraftBomb(av) {
    if (this._leaveBuildForCombat()) return;
    if (this.artyCooldown > 0) return;
    this.artyCooldown = 2.0;
    const start = new THREE.Vector3(av.x, av.y - 1.2, av.z);
    const vel = new THREE.Vector3(Math.sin(av.rotY) * av.speed * 0.5, -6, Math.cos(av.rotY) * av.speed * 0.5);
    this._launchShell(start, vel);
    this.toast('BOMB RELEASED!');
  }

  _launchShell(start, vel, forcedTarget = null) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.shellObjs.push({ mesh, vel, forcedTarget, life: 0 });
  }

  _spawnArtilleryImpact(tx, tz, newlyDestroyed = []) {
    this._emitNoise(1.0, 95);
    for (const nest of this.world.nestMeshes.values()) {
      if (!this.tycoon?.active && Math.hypot(nest.group.position.x - tx, nest.group.position.z - tz) < 12) {
        this.sendAction({ type: 'damage_nest', nestId: nest.id, dmg: 180, owner: this.ownerKey });
      }
    }
    const ty = getTerrainHeight(tx, tz);
    const pt = new THREE.Vector3(tx, ty + 0.5, tz);
    const dist = Math.hypot(this.pos.x - tx, this.pos.z - tz);
    this.audio.explosion(dist);
    this.shake = Math.max(this.shake, Math.max(0.18, 1.15 - dist / 95));
    this.world.addCrater(tx, tz, 5.5);

    // Massive brown dirt column + thick smoke + debris chunks!
    this._spawnParticles(pt, 0x5c432b, 38, 14.5, 0.65);
    this._spawnParticles(pt.clone().setY(ty + 2.5), 0x383430, 22, 9.5, 1.15);
    this._spawnParticles(pt, 0xff8c2b, 16, 11.0, 0.45);

    // Shatter terracotta stone-house roofs into flying tiles & dust!
    for (const rid of newlyDestroyed) {
      const rp = this.world.shatterRoof(rid);
      if (rp) {
        this._spawnParticles(new THREE.Vector3(rp.x, rp.y, rp.z), 0xb84a32, 34, 12.5, 0.55);
        this.toast('DIRECT HIT! STONE ROOF SHATTERED!');
      }
    }
  }

  interact() {
    if (this.tycoon?.tryPadInteract()) return;
    if (this.droneActive) { this.toggleReconDrone(false); return; }
    // Check rival Vault Core Siphon
    for (const pl of (this.war?.plots || [])) {
      if (!pl.ownerKey || pl.ownerKey === this.ownerKey) continue;
      if (Math.hypot(pl.x - this.pos.x, pl.z - this.pos.z) < 5.5) {
        this.sendAction({ type: 'siphon_vault', plotId: pl.id, owner: this.ownerKey });
        this.toast(`SIPHONING VAULT CORE AT ${pl.name.toUpperCase()}!`, 2800);
        return;
      }
    }
    // 1. Exit truck / vehicle / artillery if currently inside
    if (this.inTruck) {
      this.inTruck = false;
      this.audio.setTruckEngine(false);
      if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'truck_exit' }));
      const side = new THREE.Vector3(-2.6, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.world.truck.rotation.y);
      this.pos.set(this.world.truck.position.x + side.x, getTerrainHeight(this.world.truck.position.x + side.x, this.world.truck.position.z + side.z) + 1.7, this.world.truck.position.z + side.z);
      this.rig.setMode(this.carryingCrate ? 'crate' : this.cls, this.carryingCrate || 'supply');
      return;
    }
    if (this.activeVehicleId) {
      const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
      if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'veh_exit', id: this.activeVehicleId }));
      if (av) {
        const ex = av.x - 2.8, ez = av.z;
        this.pos.set(ex, getTerrainHeight(ex, ez) + 1.7, ez);
      }
      this.activeVehicleId = null;
      this.audio.setTruckEngine(false);
      this.rig.setMode(this.cls);
      return;
    }
    if (this.onArtillery) {
      this.onArtillery = false;
      this.rig.setMode(this.cls);
      return;
    }

    // 2. Delivering a carried crate (near Field Artillery or frontline sectors B-E or Engineer build area)
    if (this.carryingCrate) {
      this.sendAction({ type: 'deliver_crate', kind: this.carryingCrate, owner: this.ownerKey });
      this.audio.cratePickup();
      this.toast(this.carryingCrate === 'shell' ? 'DELIVERED ARTILLERY SHELLS (+4 SHELLS)!' : 'DELIVERED SUPPLY CRATE (+75 MATERIALS)!');
      this.carryingCrate = null;
      this.rig.setMode(this.toolActive && this.cls === 'engineer' ? 'hammer' : this.cls);
      return;
    }

    // 3. Scavenge nearby DayZ loot / Vehicle Blueprint!
    for (const [id, lm] of this.lootMeshes) {
      if (Math.hypot(this.pos.x - lm.x, this.pos.z - lm.z) < 3.4) {
        this.sendAction({ type: 'scavenge_loot', lootId: id, owner: this.ownerKey, toPack: true });
        this.audio.cratePickup();
        if (lm.kind === 'food') { this.food = Math.min(100, this.food + 35); this.toast('SCAVENGED CANNED FOOD (+35 FOOD)'); }
        else if (lm.kind === 'water') { this.water = Math.min(100, this.water + 35); this.toast('SCAVENGED WATER CANTEEN (+35 WATER)'); }
        else if (lm.kind === 'medkit') { this.hp = Math.min(this.maxHp, this.hp + 45); this.toast('SCAVENGED MEDKIT (+45 HP)'); }
        else if (lm.kind === 'ammo') { this.reserve += 30; this.toast('SCAVENGED AMMO BOX (+30 ROUNDS)'); }
        else if (lm.kind === 'materials') { this.toast('SCAVENGED SCRAP MATERIALS (+40 MAT)'); }
        else if (lm.kind === 'shells') { this.toast('SCAVENGED ARTILLERY SHELLS (+3 SHELLS)'); }
        else if (lm.isBp) { this.toast(`BLUEPRINT UNLOCKED: ${lm.kind.slice(3).toUpperCase()}! BUILD AT HOMEFRONT PAD!`, 4000); }
        this.scene.remove(lm.mesh);
        this.lootMeshes.delete(id);
        return;
      }
    }

    // 4. Rescue & Recruit Stranded Survivor into Personal Homefront!
    for (const [id, sm] of this.strandedMeshes) {
      if (Math.hypot(this.pos.x - sm.x, this.pos.z - sm.z) < 4.2) {
        this.sendAction({ type: 'recruit_survivor', survivorId: id, role: 'guard', owner: this.ownerKey });
        this.audio.bandage();
        this.toast(`RECRUITED ${sm.name.toUpperCase()} TO YOUR HOMEFRONT!`, 3500);
        return;
      }
    }

    // 5. Revive downed survivor / cycle recruited survivor role
    for (const a of this.survivorActors.values()) {
      if (Math.hypot(this.pos.x - a.x, this.pos.z - a.z) < 3.6) {
        if (a.downed) {
          a.downed = false; a.hp = 85;
          this.bandaging = true;
          this.audio.bandage();
          this.sendAction({ type: 'revive', targetId: a.id });
          this.toast(`REVIVED ${a.name.toUpperCase()}!`);
          setTimeout(() => { this.bandaging = false; }, 700);
        } else {
          const nextRole = SURVIVOR_ROLES[(SURVIVOR_ROLES.indexOf(a.role) + 1) % SURVIVOR_ROLES.length];
          a.role = nextRole;
          this.sendAction({ type: 'assign_survivor', survivorId: a.id, role: nextRole, owner: this.ownerKey });
          this.toast(`${a.name.toUpperCase()} ASSIGNED: ${nextRole.toUpperCase()}`);
        }
        return;
      }
    }

    // 6. Vehicle Fabrication Pad at Homefront!
    if (this.world.fabPadPos && Math.hypot(this.pos.x - this.world.fabPadPos.x, this.pos.z - this.world.fabPadPos.z) < 5.2) {
      const bps = (this.war?.settlement?.unlockedBlueprints || ['truck', 'bike']).filter(b => b !== 'truck');
      const vType = bps[this.fabChoiceIdx % bps.length] || 'bike';
      const spec = VEHICLE_SPECS[vType];
      if ((this.war?.stockpiles?.frontMaterials ?? 0) < spec.cost) {
        this.toast(`NEED ${spec.cost} MATERIALS TO FABRICATE ${spec.label}`);
        return;
      }
      this.sendAction({
        type: 'build_vehicle', vehicleType: vType, owner: this.ownerKey,
        x: this.world.fabPadPos.x + (Math.random() - 0.5) * 3,
        z: this.world.fabPadPos.z + (Math.random() - 0.5) * 2,
        rotY: Math.PI / 2,
      });
      this.audio.hammer();
      return;
    }

    // 7. Settlement Radio Beacon -> trigger Siege Wave!
    if (this.world.beaconPos && Math.hypot(this.pos.x - this.world.beaconPos.x, this.pos.z - this.world.beaconPos.z) < 3.6) {
      this.sendAction({ type: 'trigger_siege', owner: this.ownerKey });
      this.toast('HOMEFRONT SIEGE WAVE TRIGGERED — DEFEND THE PERIMETER!');
      return;
    }

    // 8. Rear Depot Crate Stack -> load crate onto Supply Truck!
    if (this.world.depotCratePos && Math.hypot(this.pos.x - this.world.depotCratePos.x, this.pos.z - this.world.depotCratePos.z) < 4.5) {
      const nextKind = ((this.war?.truck?.crates?.length || 0) % 2 === 0) ? 'supply' : 'shell';
      this.sendAction({ type: 'load_crate', kind: nextKind });
      this.audio.cratePickup();
      this.toast(`LOADED ${nextKind.toUpperCase()} CRATE ONTO SUPPLY TRUCK!`);
      return;
    }

    // 9. Supply Truck: front cab = Drive, rear bed = Grab Crate!
    const tPos = this.world.truck.position;
    if (Math.hypot(this.pos.x - tPos.x, this.pos.z - tPos.z) < 5.2) {
      const rel = this.pos.clone().sub(tPos).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.world.truck.rotation.y);
      if (rel.z < -0.5 && (this.war?.truck?.crates?.length || 0) > 0) {
        const kind = this.war.truck.crates[this.war.truck.crates.length - 1];
        this.carryingCrate = kind;
        this.sendAction({ type: 'unload_crate' });
        this.audio.cratePickup();
        this.rig.setMode('crate', kind);
        this.toast(`CARRYING ${kind.toUpperCase()} CRATE — PRESS [E] TO DELIVER!`);
      } else {
        this.inTruck = true;
        this.tycoon?.exitFor('vehicle');
        this._sendBuildPosition();
        this.rig.setVisible(false);
        this.toast('DRIVING SUPPLY TRUCK · [WASD] DRIVE · [H] HORN · [E] EXIT');
      }
      return;
    }

    // 10. Fabricated Vehicles (Scout Bike, Armored Car, Heavy Tank, Strike Aircraft)
    const nearV = this.vehicleMgr.findNearest(this.pos.x, this.pos.z, 5.2);
    if (nearV) {
      this.activeVehicleId = nearV.id;
      this.tycoon?.exitFor('vehicle');
      this._sendBuildPosition();
      this.rig.setVisible(false);
      const spec = VEHICLE_SPECS[nearV.type];
      this.toast(spec.flyable
        ? `PILOTING ${spec.label} · [W/S] THROTTLE · [SPACE/C] CLIMB/DIVE · [LMB] MG · [RMB/G] BOMB · [E] EXIT`
        : `DRIVING ${spec.label} · [WASD] DRIVE · [LMB] FIRE · [E] EXIT`);
      return;
    }

    // 11. Emplaced Field Artillery
    if (Math.hypot(this.pos.x - this.world.artilleryPos.x, this.pos.z - this.world.artilleryPos.z) < 4.5) {
      this.onArtillery = true;
      this.tycoon?.exitFor('vehicle');
      this._sendBuildPosition();
      this.yaw = -0.55;
      this.pitch = 0.08;
      this.rig.setVisible(false);
      this.toast('MANNING FIELD ARTILLERY · AIM WITH MOUSE · [LMB] FIRE SHELL · [E] EXIT');
    }
  }

  _findAimedFortification(maxDist = 6.5) {
    const forts = this.war?.fortifications || [];
    const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
    let best = null, bestScore = Infinity;
    for (const f of forts) {
      const dx = f.x - this.pos.x, dz = f.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist || d < 0.8) continue;
      const dot = (dx * fwdX + dz * fwdZ) / d;
      if (dot > 0.78 && d < bestScore) { bestScore = d; best = f; }
    }
    return best;
  }

  _getBuildSpot() {
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const x = this.pos.x + fwd.x * 4.5;
    const z = this.pos.z + fwd.z * 4.5;
    return { x, z, rotY: this.yaw + (this.fortYawOffset || 0) };
  }

  _getArtilleryTarget() {
    const range = 45 + Math.max(0, Math.min(1, (this.pitch + 0.35) / 0.85)) * 95;
    const tx = this.world.artilleryPos.x - Math.sin(this.yaw) * range;
    const tz = this.world.artilleryPos.z - Math.cos(this.yaw) * range;
    return new THREE.Vector3(Math.max(-155, Math.min(160, tx)), getTerrainHeight(tx, tz), Math.max(-105, Math.min(105, tz)));
  }

  _spawnTracer(a, b, color = 0xffe07a) {
    // Glowing fast yellow/white tracer streak
    const dir = b.clone().sub(a);
    const totalLen = Math.max(0.5, dir.length());
    const streakLen = Math.min(totalLen, 14);
    const geo = new THREE.CylinderGeometry(0.014, 0.022, streakLen, 5, 1, true);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(a).addScaledVector(dir.clone().normalize(), streakLen * 0.5);
    mesh.lookAt(b);
    this.scene.add(mesh);
    this.tracers.push({
      line: mesh,
      start: a.clone(),
      end: b.clone(),
      dir: dir.clone().normalize(),
      totalLen,
      streakLen,
      age: 0,
      life: Math.min(0.16, Math.max(0.075, totalLen / 240)),
    });
  }

  _flashHitCrosshair() {
    this._hitCrosshairT = 0.12;
    $('crosshair')?.classList.add('hit');
  }

  _showKillPrompt(label = 'KILLED +100', headshot = false) {
    const stack = $('kill-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'kill-pop' + (headshot ? ' headshot' : '');
    el.textContent = label;
    stack.appendChild(el);
    while (stack.children.length > 4) stack.removeChild(stack.firstChild);
    setTimeout(() => el.remove(), 1900);
  }

  _triggerDamageFeedback(dmg = 12) {
    const intensity = Math.min(1, 0.42 + dmg / 42);
    this.damageFlash = Math.min(1, Math.max(this.damageFlash, intensity));
    this.flinchPitch = Math.min(0.14, this.flinchPitch + 0.055 * intensity);
    this.flinchRoll = (Math.random() < 0.5 ? -1 : 1) * (0.045 + 0.04 * intensity);
    this.shake = Math.min(1, this.shake + 0.32 * intensity);
  }

  _spawnParticles(pos, colorHex, count = 10, speed = 5, scale = 0.22) {
    const geo = new THREE.BoxGeometry(scale, scale, scale);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 1.15 + 1.2, (Math.random() - 0.5) * speed),
        life: 0.45 + Math.random() * 0.55,
      });
    }
  }

  _respawnPlayer(reason) {
    this.tycoon?.exitFor('respawn');
    if (this.pos.x > -92) {
      this.sendAction({ type: 'drop_loot_bag', owner: this.ownerKey, x: this.pos.x, z: this.pos.z });
    }
    this.bleeding = false;
    this.hp = 100;
    this.food = Math.max(50, this.food);
    this.water = Math.max(50, this.water);
    this.downed = false;
    this.inTruck = false;
    this.activeVehicleId = null;
    this.onArtillery = false;
    this.carryingCrate = null;
    this.pos.set(-116, getTerrainHeight(-116, 0) + 1.7, 0);
    this._placeAtHomefrontPlot();
    this.sendAction({ type: 'spawn_grace', owner: this.ownerKey });
    this.rig.setMode(this.cls);
    this.toast(reason || 'RESPAWNED AT HOMEFRONT DEPOT');
  }

  _updateMovement(dt) {
    // Keyboard look fallback (Arrow keys) for accessibility & automated playtesting
    const arrowScale = this.getLookSensitivityScale();
    if (this.keys.ArrowLeft) this.yaw += 2.1 * dt * arrowScale;
    if (this.keys.ArrowRight) this.yaw -= 2.1 * dt * arrowScale;
    if (this.keys.ArrowUp) this.pitch = Math.min(1.2, this.pitch + 1.4 * dt * arrowScale);
    if (this.keys.ArrowDown) this.pitch = Math.max(-1.2, this.pitch - 1.4 * dt * arrowScale);

    const drive = this.driveKeys();
    const stick = this.touch?.enabled ? this.touch.move() : { x: 0, y: 0 };

    if (this.inTruck) {
      const keyFwd = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0);
      const keySteer = (this.keys.KeyA ? 1 : 0) - (this.keys.KeyD ? 1 : 0);
      const fwd = this.touch?.enabled && Math.abs(stick.y) > 0.12 ? stick.y : keyFwd;
      const steer = this.touch?.enabled && Math.abs(stick.x) > 0.12 ? -stick.x : keySteer;
      if (fwd !== 0) this.truckSpeed = Math.max(-8, Math.min(18, this.truckSpeed + fwd * 14 * dt));
      else this.truckSpeed *= Math.max(0, 1 - dt * 3.0);
      this.truckSteer += (steer - this.truckSteer) * Math.min(1, dt * 8);
      if (Math.abs(this.truckSpeed) > 0.3) {
        this.world.truck.rotation.y += this.truckSteer * 1.45 * Math.sign(this.truckSpeed) * dt;
      }
      const rot = this.world.truck.rotation.y;
      const nx = Math.max(WORLD_BOUNDS.minX + 6, Math.min(WORLD_BOUNDS.maxX - 6, this.world.truck.position.x + Math.sin(rot) * this.truckSpeed * dt));
      const nz = Math.max(WORLD_BOUNDS.minZ + 6, Math.min(WORLD_BOUNDS.maxZ - 6, this.world.truck.position.z + Math.cos(rot) * this.truckSpeed * dt));
      const ny = getTerrainHeight(nx, nz);
      this.world.truck.position.set(nx, ny, nz);
      this.world.steeringWheel.rotation.z = this.truckSteer * 0.95;
      for (const w of this.world.truckWheels) w.rotation.x += this.truckSpeed * dt * 1.6;
      this.audio.setTruckEngine(true, this.truckSpeed);

      // Locked first-person cab view with bumpy dirt-road bounce!
      const bump = Math.sin(this.elapsed * 18) * Math.min(0.055, Math.abs(this.truckSpeed) * 0.004);
      const cabOffset = new THREE.Vector3(-0.52, 2.08 + bump, 0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      this.camera.position.copy(this.world.truck.position).add(cabOffset);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch * 0.45, rot + Math.PI, 0);
      this.pos.copy(this.world.truck.position);
      return { moving: Math.abs(this.truckSpeed) > 0.5, sprinting: false };
    }

    if (this.activeVehicleId) {
      const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
      if (av) {
        this.vehicleMgr.stepActive(av, dt, drive, this.yaw, this.pitch);
        const spec = VEHICLE_SPECS[av.type];
        const eye = spec.eyeOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), av.rotY);
        this.camera.position.set(av.x + eye.x, av.y + eye.y, av.z + eye.z);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(spec.flyable ? -av.pitch : this.pitch * 0.65, av.type === 'tank' ? this.yaw : av.rotY + Math.PI, spec.flyable ? -av.roll * 0.5 : 0);
        this.pos.set(av.x, av.y + 1.5, av.z);
        this.audio.setTruckEngine(true, av.speed);
      }
      return { moving: true, sprinting: false };
    }

    if (this.onArtillery) {
      this.world.artilleryBase.rotation.y = this.yaw + Math.PI;
      this.world.artilleryPivot.rotation.x = -Math.max(0.15, Math.min(0.85, this.pitch + 0.4));
      const back = new THREE.Vector3(0, 2.3, -3.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw + Math.PI);
      this.camera.position.copy(this.world.artilleryPos).add(back);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      return { moving: false, sprinting: false };
    }

    // Grounded first-person infantry movement (WASD + Shift sprint + C/Ctrl crouch + Space jump)
    this.crouching = !!(drive.KeyC || drive.ControlLeft);
    let inF = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0);
    let inR = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0);
    if (this.touch?.enabled && Math.hypot(stick.x, stick.y) > Math.hypot(inR, inF)) {
      inF = stick.y;
      inR = stick.x;
    }
    const moving = (inF !== 0 || inR !== 0);
    const sprinting = !!((drive.ShiftLeft || this.touch?.state?.sprint) && moving && !this.crouching && !this.adsDown && this.stamina > 8 && !this.carryingCrate);

    if (this._isScopedAiming() && (this.keys.ShiftLeft || this.keys.ShiftRight || this.touch?.state?.steady) && !this._breathExhausted && this.stamina > 0.5) {
      this.stamina = Math.max(0, this.stamina - dt * 18);
    } else if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 16);
    else this.stamina = Math.min(100, this.stamina + dt * (this.food > 20 && this.water > 20 ? 14 : 6));

    const baseSp = this.carryingCrate ? 4.4 : this.crouching ? 3.8 : sprinting ? 9.6 : 6.4;
    if (moving) {
      const len = Math.max(1e-6, Math.hypot(inF, inR));
      const scale = Math.min(1, len);
      const nf = (inF / len) * scale, nr = (inR / len) * scale;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const nx = Math.max(WORLD_BOUNDS.minX + 3, Math.min(WORLD_BOUNDS.maxX - 3, this.pos.x + (fx * nf + rx * nr) * baseSp * dt));
      const nz = Math.max(WORLD_BOUNDS.minZ + 3, Math.min(WORLD_BOUNDS.maxZ - 3, this.pos.z + (fz * nf + rz * nr) * baseSp * dt));
      let blocked = false;
      for (const col of this.world.colliders) {
        if (Math.hypot(nx - col.x, nz - col.z) < col.r + 0.55) { blocked = true; break; }
      }
      if (!blocked) { this.pos.x = nx; this.pos.z = nz; }
    }

    const eyeH = this.crouching ? 1.05 : 1.72;
    const groundY = this.world.getWalkableHeight(this.pos.x, this.pos.z) + eyeH;
    const jump = this.keys.Space || this.touch?.consumeJump?.();
    if (jump && this.grounded && !this.crouching) {
      this.velY = 6.8;
      this.grounded = false;
    }
    this.velY -= 19.5 * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= groundY) {
      this.pos.y = groundY;
      this.velY = 0;
      this.grounded = true;
    }

    const bobFreq = sprinting ? 12.6 : 8.4;
    const aimBlend = this.rig?.adsAmount || 0;
    const requestedBob = moving && this.grounded ? (sprinting ? 0.088 : 0.046) * (1 - aimBlend * 0.85) : 0;
    if (aimBlend > 0 || this.adsDown) {
      this._headBobAmp = (this._headBobAmp || 0) + (requestedBob - (this._headBobAmp || 0)) * (1 - Math.exp(-dt * 12));
      if (this._headBobAmp < 0.00001) this._headBobAmp = 0;
    } else {
      this._headBobAmp = requestedBob;
    }
    const bobAmp = this._headBobAmp;
    const headBobY = Math.sin(this.elapsed * bobFreq) * bobAmp;
    const headBobRoll = moving && this.grounded ? Math.cos(this.elapsed * bobFreq * 0.5) * (sprinting ? 0.014 : 0.005) * (1 - aimBlend) : 0;
    this.flinchPitch *= Math.max(0, 1 - dt * 11);
    this.flinchRoll *= Math.max(0, 1 - dt * 10);
    const sx = (Math.random() - 0.5) * this.shake * 0.35;
    const sy = (Math.random() - 0.5) * this.shake * 0.35;
    this.camera.position.set(this.pos.x + sx, this.pos.y + headBobY + sy, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch + this.flinchPitch + sy * 0.22, this.yaw + sx * 0.22, headBobRoll + this.flinchRoll);
    return { moving, sprinting };
  }

  _groundZombieFeet(z) {
    // Keep the soles on the terrain: animated poses differ from the bind-pose bounds used at spawn.
    // Uses the posed skinned-mesh bounds (the actual lowest vertex), sampled a few times a second.
    if (!z.model) return;
    const now = performance.now();
    if (z.groundCheckAt && now < z.groundCheckAt) return;
    z.groundCheckAt = now + 120;
    z.model.updateMatrixWorld(true);
    let minY = Infinity;
    z.model.traverse(o => {
      if (!o.isMesh) return;
      let box;
      if (o.isSkinnedMesh) { o.computeBoundingBox(); box = o.boundingBox.clone().applyMatrix4(o.matrixWorld); }
      else { box = new THREE.Box3().setFromObject(o); }
      if (box.min.y < minY) minY = box.min.y;
    });
    if (!Number.isFinite(minY)) return;
    const delta = z.group.position.y - minY;
    if (Math.abs(delta) > 0.004 && Math.abs(delta) < 0.6) z.model.position.y += delta;
  }

  _updateEntities(dt) {
    for (const z of this.zombies.values()) {
      z.x += (z.tx - z.x) * Math.min(1, dt * 4.5);
      z.z += (z.tz - z.z) * Math.min(1, dt * 4.5);
      const gy = getTerrainHeight(z.x, z.z);
      z.group.position.set(z.x, gy, z.z);
      const targetYaw = Math.atan2(z.tx - z.x, z.tz - z.z);
      if (Math.hypot(z.tx - z.x, z.tz - z.z) > 0.1) z.yaw = ZG.easeYaw(z.yaw, targetYaw, dt);
      z.group.rotation.y = z.yaw;
      if (z.staggerT > 0) {
        z.staggerT = Math.max(0, z.staggerT - dt);
        z.group.rotation.x = -Math.sin((z.staggerT / 0.28) * Math.PI) * 0.38;
      } else {
        z.group.rotation.x = 0;
      }
      if (z.mixer) {
        const movingNow = Math.hypot(z.tx - z.x, z.tz - z.z) > 0.12;
        const distP = Math.hypot(this.pos.x - z.x, this.pos.z - z.z);
        const attacking = this.deployed && !this._isBuildPassive() && !this.inTruck && !this.activeVehicleId && distP < 2.4;
        if (attacking) {
          // Face the player while swiping at them.
          z.yaw = ZG.easeYaw(z.yaw, Math.atan2(this.pos.x - z.x, this.pos.z - z.z), dt);
          z.group.rotation.y = z.yaw;
          this._setZombieAnim(z, 'attack', 0.15);
        } else if (movingNow) {
          this._setZombieAnim(z, z.type === 'sprinter' ? 'run' : 'walk', 0.2);
        } else {
          this._setZombieAnim(z, 'idle', 0.25);
        }
        z.mixer.update(dt);
        this._groundZombieFeet(z);
        this._updateZombieEyes(z);
      }

      if (this.deployed && !this.tycoon?.active && !this.inTruck && !this.activeVehicleId && Math.hypot(this.pos.x - z.x, this.pos.z - z.z) < 2.1) {
        const atk = (this.threatInfo?.attackMult ?? 0.55) * (this.threatInfo?.graceActive ? 0.45 : 1);
        this.hp = Math.max(0, this.hp - 14 * atk * dt); if (this.damageFlash < 0.35) this._triggerDamageFeedback(14 * atk);
        this.shake = Math.max(this.shake, 0.16);
        if (!this.bleeding && Math.random() < 0.35 * dt) {
          this.bleeding = true;
          this.toast('BLEEDING! PRESS [H] OR USE BANDAGE!', 3000);
        }
        if (this.hp <= 0) this._respawnPlayer('OVERRUN BY ZOMBIES — FIELD PACK DROPPED');
      }
    }

    this.scavTimer += dt;
    if (this.scavTimer >= 12) {
      this.scavTimer = 0;
      const scavs = [...this.survivorActors.values()].filter(s => s.role === 'scavenger').length;
      if (scavs > 0 && this.war?.stockpiles) {
        this.war.stockpiles.frontMaterials = Math.min(999, this.war.stockpiles.frontMaterials + scavs * 10);
      }
    }
    // Bleeding HP drain
    if (this.deployed && this.bleeding && !this._isBuildPassive()) {
      this.hp = Math.max(0, this.hp - 2.2 * dt);
      if (this.hp <= 0) this._respawnPlayer('BLED OUT — FIELD PACK DROPPED');
    }

    for (const a of this.survivorActors.values()) {
      // Server-authoritative role tasks: glide toward the synced plot position.
      const tx = Number.isFinite(a.tx) ? a.tx : a.x;
      const tz = Number.isFinite(a.tz) ? a.tz : a.z;
      const dx = tx - a.x, dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      a.x += dx * Math.min(1, dt * 6);
      a.z += dz * Math.min(1, dt * 6);
      a.group.visible = true;
      a.group.position.set(a.x, getTerrainHeight(a.x, a.z), a.z);
      const moving = dist > 0.08 || !!a.serverMoving;
      if (dist > 0.08) a.group.rotation.y = ZG.easeYaw(a.group.rotation.y, Math.atan2(dx, dz), dt * 1.6);
      else if (Number.isFinite(a.serverYaw)) a.group.rotation.y = ZG.easeYaw(a.group.rotation.y, a.serverYaw, dt * 1.4);
      if (a.roleRing?.material) a.roleRing.material.color.setHex(SURVIVOR_ROLE_COLORS[a.role] || 0x3b78d6);
      if (a.nameplate) {
        a.nameplate.visible = false;
        const roleLabel = SURVIVOR_ROLE_LABELS[a.role] || String(a.role || '').toUpperCase();
        paintSurvivorNameplate(a.nameplate, survivorShortName(a.name) + ' · ' + roleLabel + ' · ' + (a.activity || 'On Duty'), SURVIVOR_ROLE_COLORS[a.role] || 0x3b78d6);
        const far = Math.hypot(this.pos.x - a.x, this.pos.z - a.z);
      }
      this._placeSurvivorDomPlate(a);
      if (a.carrying && !a.crate) {
        a.crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.36), new THREE.MeshStandardMaterial({ color: 0x7a5a32, roughness: 0.85 }));
        a.crate.position.set(0, 1.02, 0.42);
        a.crate.castShadow = true;
        a.group.add(a.crate);
      }
      if (a.crate) a.crate.visible = !!a.carrying;
      if (!a.riggedLoaded) this._upgradeSurvivorVisual(a, a.roleColor);
      if (a.model) {
        a.model.traverse(ch => { if (ch.isSkinnedMesh) ch.frustumCulled = false; });
      }
      if (a.mixer) {
        this._setSurvivorAnim(a, moving ? 'walk' : 'idle');
        a.mixer.update(dt);
      }
    }
    for (const f of (this._floaters || [])) {
      f.life -= dt;
      f.sp.position.y += dt * 0.7;
      f.sp.material.opacity = Math.max(0, f.life / 1.6);
      if (f.life <= 0) { this.scene.remove(f.sp); f.sp.material.map?.dispose(); f.sp.material.dispose(); }
    }
    if (this._floaters) this._floaters = this._floaters.filter(f => f.life > 0);
    for (const p of (this._pulses || [])) {
      p.life -= dt;
      const k = 1 + (0.9 - p.life) * 1.4;
      p.ring.scale.setScalar(k);
      p.ring.material.opacity = Math.max(0, p.life);
      if (p.life <= 0) { this.scene.remove(p.ring); p.ring.geometry.dispose(); p.ring.material.dispose(); }
    }
    if (this._pulses) this._pulses = this._pulses.filter(p => p.life > 0);
    for (const sm of this.strandedMeshes.values()) {
      if (sm.mixer) sm.mixer.update(dt);
    }
    for (const bm of this.lootBagMeshes.values()) {
      bm.beam.rotation.y += dt * 1.8;
    }

    for (const lm of this.lootMeshes.values()) if (lm.isBp) lm.mesh.rotation.y += dt * 1.8;
    for (const sm of this.strandedMeshes.values()) sm.beacon.rotation.y += dt * 2.2;

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age = (tr.age || 0) + dt;
      tr.life -= dt;
      if (tr.dir && tr.totalLen) {
        const frac = Math.min(1, tr.age / Math.max(0.04, tr.age + tr.life));
        const dist = frac * Math.max(0, tr.totalLen - tr.streakLen * 0.5);
        tr.line.position.copy(tr.start).addScaledVector(tr.dir, dist + tr.streakLen * 0.5);
        if (tr.line.material) tr.line.material.opacity = Math.max(0, 1 - frac * 0.85);
      }
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry?.dispose?.();
        tr.line.material?.dispose?.();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 18 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) { this.scene.remove(p.mesh); this.particles.splice(i, 1); }
    }
    for (let i = this.grenadeObjs.length - 1; i >= 0; i--) {
      const g = this.grenadeObjs[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      const gy = getTerrainHeight(g.mesh.position.x, g.mesh.position.z) + 0.14;
      if (g.mesh.position.y < gy) { g.mesh.position.y = gy; g.vel.y *= -0.35; g.vel.x *= 0.7; g.vel.z *= 0.7; }
      if (g.fuse <= 0) {
        const gp = g.mesh.position;
        this._spawnArtilleryImpact(gp.x, gp.z, []);
        for (const z of this.zombies.values()) {
          if (!this.tycoon?.active && Math.hypot(z.x - gp.x, z.z - gp.z) < 9.5) this.sendAction({ type: 'zombie_hit', id: z.id, dmg: 180 });
        }
        this.scene.remove(g.mesh);
        this.grenadeObjs.splice(i, 1);
      }
    }
    for (let i = this.shellObjs.length - 1; i >= 0; i--) {
      const s = this.shellObjs[i];
      s.life += dt;
      s.vel.y -= 26 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const gy = getTerrainHeight(s.mesh.position.x, s.mesh.position.z);
      if (s.mesh.position.y <= gy || s.life > 4.5) {
        const tx = s.forcedTarget ? s.forcedTarget.x : s.mesh.position.x;
        const tz = s.forcedTarget ? s.forcedTarget.z : s.mesh.position.z;
        if (!s.forcedTarget) {
          this.sendAction({ type: 'fire_artillery', tx, tz, yaw: this.yaw, pitch: 0.4 });
          this._spawnArtilleryImpact(tx, tz, []);
        }
        this.scene.remove(s.mesh);
        this.shellObjs.splice(i, 1);
      }
    }
  }

  _updateHUD() {
    const compassEl = $('compass-strip');
    if (compassEl) {
      const deg = ((-this.yaw * 180 / Math.PI) % 360 + 360) % 360;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const idx = Math.round(deg / 45) % 8;
      const degInt = Math.round(deg) % 360;
      const cmpTxt = `${dirs[idx]}|${degInt}`;
      if (compassEl.dataset.cmp !== cmpTxt) {
        compassEl.dataset.cmp = cmpTxt;
        compassEl.innerHTML = `${dirs[idx]} <span class="hf-cmp-deg">${String(degInt).padStart(3, '0')}°</span>`;
      }
      _updateCompassRuler(deg);
    }

    const markerRoot = $('objective-markers');
    if (markerRoot && this.war?.sectors) {
      if (markerRoot.children.length !== this.war.sectors.length) {
        markerRoot.innerHTML = this.war.sectors.map(s =>
          `<div class="obj-marker" data-sec="${s.id}"><div class="diamond"><span>${s.id}</span></div><div class="dist"></div></div>`
        ).join('');
      }
      const w = window.innerWidth, h = window.innerHeight;
      for (const s of this.war.sectors) {
        const el = markerRoot.querySelector(`[data-sec="${s.id}"]`);
        if (!el) continue;
        const wp = new THREE.Vector3(s.x, getTerrainHeight(s.x, s.z) + 7.5, s.z);
        const proj = wp.clone().project(this.camera);
        if (proj.z > 1) { el.style.display = 'none'; continue; }
        el.style.display = 'flex';
        el.style.left = ((proj.x * 0.5 + 0.5) * w) + 'px';
        el.style.top = (Math.max(58, Math.min(h - 90, (-proj.y * 0.5 + 0.5) * h))) + 'px';
        el.className = 'obj-marker ' + s.owner;
        const dist = Math.round(Math.hypot(this.pos.x - s.x, this.pos.z - s.z));
        el.querySelector('.dist').textContent = `${dist}m · ${Math.round(s.capture)}%`;
      }
    }

    const cfg = CLASS_CONFIG[this.cls];
    if ($('hud-class')) $('hud-class').textContent = cfg.label;
    if ($('hud-hp-bar')) $('hud-hp-bar').style.width = Math.max(0, this.hp) + '%';
    if ($('hud-food-bar')) $('hud-food-bar').style.width = Math.max(0, this.food) + '%';
    if ($('hud-water-bar')) $('hud-water-bar').style.width = Math.max(0, this.water) + '%';
    // Mobile HUD: Food/Water only surface as tiny warning pills under 50%.
    for (const [id, v] of [['hud-food-warn', this.food], ['hud-water-warn', this.water]]) {
      const el = $(id);
      if (!el) continue;
      el.classList.toggle('low', v < 50 && v >= 25);
      el.classList.toggle('crit', v < 25);
    }
    if ($('hud-stamina-bar')) $('hud-stamina-bar').style.width = Math.max(0, this.stamina) + '%';
    if ($('hud-settlement')) {
      const svCount = this.survivorActors.size;
      const pvpTag = this.pos.x < -98 ? 'HOMEFRONT SAFE' : 'OPEN PVP ZONE';
      $('hud-settlement').textContent = `SURVIVORS: ${svCount} · ${pvpTag}`;
      const stealthEl = $('hud-stealth');
      if (stealthEl) {
        const tod = this.world.getTimeLabel();
        const noiseTag = this.noiseLevel > 0.65 ? 'LOUD' : this.noiseLevel > 0.28 ? 'AUDIBLE' : this.crouching ? 'HIDDEN' : 'QUIET';
        const lightTag = this.flashlightOn ? ' · LIGHT' : '';
        stealthEl.textContent = `${tod} · ${noiseTag}${lightTag}`;
        stealthEl.style.color = this.noiseLevel > 0.65 ? '#ff7b6b' : this.crouching ? '#82e6a4' : '#d6d0be';
      }
    }

    if ($('hud-weapon')) {
      $('hud-weapon').textContent = this.carryingCrate
        ? `CARRYING ${this.carryingCrate.toUpperCase()} CRATE`
        : this.toolActive && this.cls === 'engineer'
          ? `HAMMER · ${FORT_ORDER[this.fortIdx].toUpperCase()} (${FORT_COSTS[FORT_ORDER[this.fortIdx]]} MAT)`
          : this.toolActive && this.cls === 'medic'
            ? 'MEDICAL BANDAGE'
            : cfg.weaponName;
    }
    const ammoHud = $('hud-ammo');
    if (ammoHud) {
      const ammoKey = this.reloading ? 'r' : `${this.ammo}/${this.reserve}`;
      if (ammoHud.dataset.ammoKey !== ammoKey) {
        ammoHud.dataset.ammoKey = ammoKey;
        if (this.reloading) ammoHud.textContent = 'RELOADING';
        else ammoHud.innerHTML = `<span class="hf-ammo-mag">${this.ammo}</span><span class="hf-ammo-res">/ ${this.reserve}</span>`;
        ammoHud.classList.toggle('reload', !!this.reloading);
        ammoHud.classList.toggle('low', !this.reloading && this.ammo <= 3);
      }
    }
    if ($('hud-grenades')) $('hud-grenades').textContent = `GRENADES ${this.grenades}`;
    if ($('hud-materials')) $('hud-materials').textContent = `${this.war?.stockpiles?.frontMaterials ?? 0} MATERIALS · ${this.war?.artillery?.shells ?? 0} SHELLS`;
    $('bleed-vignette')?.classList.toggle('active', !!this.bleeding);
    $('hud-bleed-tag')?.classList.toggle('active', !!this.bleeding);
    const packEl = $('hud-pack-tag');
    if (packEl) {
      const pk = this.war?.settlement?.fieldPack || {};
      const parts = [];
      if (pk.materials) parts.push(`${pk.materials} MAT`);
      if (pk.blueprints?.length) parts.push(`${pk.blueprints.length} BP`);
      if (pk.attachments?.length) parts.push(`${pk.attachments.length} MOD`);
      if (pk.food || pk.water) parts.push('SUPPLIES');
      packEl.textContent = parts.length ? `PACK: ${parts.join(' · ')}` : '';
      packEl.classList.toggle('active', parts.length > 0);
    }

    const scoped = this._isScopedAiming();
    $('scope-overlay')?.classList.toggle('active', scoped);
    const artyHud = $('arty-hud');
    if (artyHud) {
      artyHud.classList.toggle('active', this.onArtillery);
      if (this.onArtillery) {
        const tgt = this._getArtilleryTarget();
        const dist = Math.round(Math.hypot(tgt.x - this.world.artilleryPos.x, tgt.z - this.world.artilleryPos.z));
        artyHud.textContent = `FIELD ARTILLERY · RANGE ${dist}m · SHELLS: ${this.war?.artillery?.shells ?? 0} · [LMB] FIRE · [E] EXIT`;
      }
    }

    const promptEl = $('interact-prompt');
    if (promptEl) {
      let txt = '';
      if (this.carryingCrate) txt = `[E] Deliver ${this.carryingCrate.toUpperCase()} Crate`;
      else if (this.inTruck) txt = `[E] Exit Truck · [H] Horn · ${Math.round(Math.abs(this.truckSpeed) * 2.2)} km/h`;
      else if (this.activeVehicleId) {
        const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
        txt = av ? `[E] Exit ${VEHICLE_SPECS[av.type]?.label} · ${Math.round(Math.abs(av.speed) * 3)} km/h` : '';
      } else if (!this.onArtillery) {
        for (const lm of this.lootMeshes.values()) {
          if (Math.hypot(this.pos.x - lm.x, this.pos.z - lm.z) < 3.4) { txt = `[E] Scavenge ${lm.kind.replace('bp_', 'BLUEPRINT: ').toUpperCase()}`; break; }
        }
        if (!txt) for (const sm of this.strandedMeshes.values()) {
          if (Math.hypot(this.pos.x - sm.x, this.pos.z - sm.z) < 4.2) { txt = `[E] Recruit ${sm.name} to Homefront`; break; }
        }
        if (!txt) for (const a of this.survivorActors.values()) {
          if (Math.hypot(this.pos.x - a.x, this.pos.z - a.z) < 3.6) { txt = a.downed ? `[E] Bandage & Revive ${a.name}` : `[E] Reassign ${a.name} (${a.role.toUpperCase()})`; break; }
        }
        if (!txt && this.world.fabPadPos && Math.hypot(this.pos.x - this.world.fabPadPos.x, this.pos.z - this.world.fabPadPos.z) < 5.2) {
          const bps = (this.war?.settlement?.unlockedBlueprints || ['truck', 'bike']).filter(b => b !== 'truck');
          const v = bps[this.fabChoiceIdx % bps.length] || 'bike';
          txt = `[E] Fabricate ${VEHICLE_SPECS[v]?.label} (${VEHICLE_SPECS[v]?.cost} MAT) · [T] Cycle`;
        }
        if (!txt && this.world.depotCratePos && Math.hypot(this.pos.x - this.world.depotCratePos.x, this.pos.z - this.world.depotCratePos.z) < 4.5) txt = '[E] Load Supply / Shell Crate onto Truck';
        if (!txt && Math.hypot(this.pos.x - this.world.truck.position.x, this.pos.z - this.world.truck.position.z) < 5.2) txt = '[E] Drive Supply Truck (or Grab Crate from Rear Bed)';
        if (!txt) {
          const nv = this.vehicleMgr.findNearest(this.pos.x, this.pos.z, 5.2);
          if (nv) txt = `[E] Enter ${VEHICLE_SPECS[nv.type]?.label}`;
        }
        if (!txt && Math.hypot(this.pos.x - this.world.artilleryPos.x, this.pos.z - this.world.artilleryPos.z) < 4.5) txt = '[E] Man Field Artillery';
        if (!txt && this.toolActive && this.cls === 'engineer') {
          const aimed = this._findAimedFortification(6.5);
          if (aimed) {
            if (aimed.hp < aimed.maxHp) txt = `[LMB] Repair ${aimed.type.toUpperCase()} (10 MAT)`;
            else if ((aimed.tier || 1) < 3) {
              const nt = (aimed.tier || 1) + 1;
              txt = `[LMB] Upgrade ${aimed.type.toUpperCase()} → ${FORT_TIER_NAMES[nt]} (${FORT_UPGRADE_COSTS[nt]} MAT)`;
            }
          }
        }
        if (!txt) {
          for (const bm of this.lootBagMeshes.values()) {
            if (Math.hypot(this.pos.x - bm.x, this.pos.z - bm.z) < 3.6) { txt = '[E] Recover Dropped Field Pack Loot Bag'; break; }
          }
        }
        if (!txt && this.world.stashPos && Math.hypot(this.pos.x - this.world.stashPos.x, this.pos.z - this.world.stashPos.z) < 4.2) txt = '[E] Bank Field Pack to Homefront Stash';
        if (!txt) {
          for (const f of (this.war?.fortifications || [])) {
            if (f.type === 'gate' && Math.hypot(this.pos.x - f.x, this.pos.z - f.z) < 4.5) {
              txt = f.open ? '[E] Close Fortified Gate' : '[E] Open Fortified Gate';
              break;
            }
          }
        }
        if (!txt && this.world.beaconPos && Math.hypot(this.pos.x - this.world.beaconPos.x, this.pos.z - this.world.beaconPos.z) < 3.6) txt = '[E] Trigger Blood Moon Siege Wave';
      }
      promptEl.textContent = txt;
      promptEl.classList.toggle('show', !!txt);
    }
    const breachPrompt = $('hf-breach-prompt');
    if (breachPrompt) {
      const fort = !this.touch?.enabled ? this._findNearestRivalFort(BREACH_RANGE) : null;
      breachPrompt.hidden = !fort;
      if (fort) {
        const label = '[X] Breach enemy ' + String(fort.type === 'gate' ? 'gate' : 'wall / barricade');
        if (breachPrompt.textContent !== label) breachPrompt.textContent = label;
      }
    }

    this._drawMinimap();

    if (this.hintUntil && performance.now() > this.hintUntil) {
      this.hintUntil = 0;
      $('toast-banner')?.classList.remove('show');
    }

    if ($('war-meta') && this.war) {
      const hrs = Math.floor((this.war.remainingMs || 0) / 3600000);
      const mins = Math.floor(((this.war.remainingMs || 0) % 3600000) / 60000);
      $('war-meta').textContent = `WAR #${this.war.warNumber} · ${hrs}h ${mins}m LEFT · ${this.war.kills} INFECTED SLAIN · ${this.war.playersOnline || 1} ONLINE`;
    }
  }

  _drawMinimap() {
    const cvs = $('minimap');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    const r = cvs.width / 2;
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    ctx.save();
    ctx.beginPath(); ctx.arc(r, r, r - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#252d22';
    ctx.fillRect(0, 0, cvs.width, cvs.height);

    const scale = 0.72;
    const toMap = (wx, wz) => [r + (wx - this.pos.x) * scale, r + (wz - this.pos.z) * scale];

    for (const s of (this.war?.sectors || [])) {
      const [mx, my] = toMap(s.x, s.z);
      ctx.strokeStyle = s.owner === 'human' ? '#4db8ff' : s.owner === 'zombie' ? '#e64c44' : '#f0b840';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.id, mx, my + 3.5);
    }

    const [tx, ty] = toMap(this.world.truck.position.x, this.world.truck.position.z);
    ctx.fillStyle = '#e5b84b'; ctx.fillRect(tx - 3, ty - 3, 6, 6);
    for (const v of this.vehicleMgr.vehicles.values()) {
      const [vx, vy] = toMap(v.x, v.z);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(vx - 2.5, vy - 2.5, 5, 5);
    }

    ctx.fillStyle = '#4cb8ff';
    for (const a of this.survivorActors.values()) {
      const [ax, ay] = toMap(a.x, a.z);
      ctx.beginPath(); ctx.arc(ax, ay, 3, 0, Math.PI * 2); ctx.fill();
    }

    for (const n of this.world.nestMeshes.values()) {
      const [nx, ny] = toMap(n.group.position.x, n.group.position.z);
      ctx.strokeStyle = '#ff4224';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nx, ny, 5.5 + Math.sin(this.elapsed * 5) * 1.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ff6a30';
      ctx.beginPath(); ctx.arc(nx, ny, 3, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#ff4b42';
    for (const z of this.zombies.values()) {
      const [zx, zy] = toMap(z.x, z.z);
      ctx.beginPath(); ctx.arc(zx, zy, z.spotted ? 4 : 2.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(r, r);
    const viewAng = -this.yaw - Math.PI / 2;
    ctx.arc(r, r, 36, viewAng - 0.52, viewAng + 0.52);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(r, r, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _scopeType() {
    if (!CLASS_CONFIG[this.cls]) return null;
    if (this.cls === 'scout') return 'scout';
    return this.rig?.attachments?.optic && this.rig.models[this.cls]?.userData.opticAimPoint ? 'optic' : null;
  }

  _isScopedAiming() {
    return !!(this.deployed && this.adsDown && !this.reloading && !this.toolActive &&
      !this.inTruck && !this.activeVehicleId && !this.onArtillery && !this.droneActive &&
      !this.campOpen && !this.carryingCrate && !this.tycoon?.active && this._scopeType());
  }

  _scopeLevel() {
    const type = this._scopeType();
    if (!type) return null;
    this._scopeIndices ||= { scout: 0, optic: 0 };
    const levels = SCOPE_LEVELS[type];
    return levels[this._scopeIndices[type] || 0];
  }

  cycleScopeZoom(direction = 1, wrap = true) {
    if (!this._isScopedAiming()) return false;
    const type = this._scopeType();
    const levels = SCOPE_LEVELS[type];
    this._scopeLevel();
    const next = (this._scopeIndices[type] || 0) + direction;
    this._scopeIndices[type] = wrap ? (next + levels.length) % levels.length : Math.max(0, Math.min(levels.length - 1, next));
    this._syncScopeControls();
    return true;
  }

  getLookSensitivityScale() {
    if (!this.deployed || this.droneActive || this.inTruck || this.activeVehicleId || this.onArtillery) return 1;
    if (!this.adsDown && !this._aimZoomActive) return 1;
    return zoomSensitivityScale(this.camera.fov, BASE_AIM_FOV);
  }

  _updateScopeBreath(dt) {
    const scoped = this._isScopedAiming();
    if (!scoped) {
      if (this.touch?.state) this.touch.state.steady = false;
    }
    if (this.stamina <= 0.5) this._breathExhausted = true;
    if (this._breathExhausted && this.stamina >= 15) this._breathExhausted = false;
    const wants = !!(this.keys.ShiftLeft || this.keys.ShiftRight || this.touch?.state?.steady);
    this.holdingBreath = !!(scoped && wants && !this._breathExhausted && this.stamina > 0.5);
    const target = this.holdingBreath ? 0.08 : 1;
    this._scopeSwayFactor = (this._scopeSwayFactor ?? 1) + (target - (this._scopeSwayFactor ?? 1)) * (1 - Math.exp(-dt * 9));
    const swayTarget = scoped ? 1 : 0;
    this._scopeSwayAmount = (this._scopeSwayAmount || 0) + (swayTarget - (this._scopeSwayAmount || 0)) * (1 - Math.exp(-dt * 8));
    if (!scoped && this._scopeSwayAmount < 0.001) this._scopeSwayAmount = 0;
    if (!this.deployed || this.droneActive || this.inTruck || this.activeVehicleId || this.onArtillery || this._scopeSwayAmount === 0) return;

    const level = this._scopeLevel();
    const zoom = level?.zoom || 4;
    // Keep the visible motion subtle across magnifications, increasing gently
    // with zoom. Offsets are transient and never accumulate in yaw or pitch.
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const amp = half * (0.012 + Math.min(12, zoom) * 0.0022) * this._scopeSwayFactor * this._scopeSwayAmount;
    const t = this.elapsed;
    const yaw = (Math.sin(t * 1.15) * 0.72 + Math.sin(t * 0.47 + 1.2) * 0.28) * amp;
    const pitch = (Math.sin(t * 1.65 + 0.6) * 0.75 + Math.sin(t * 0.73) * 0.25) * amp;
    this.camera.rotation.y += yaw;
    this.camera.rotation.x += pitch;
  }

  _measureScopeRange() {
    const cam = this.camera;
    cam.updateMatrixWorld(true);
    this.scene.updateMatrixWorld(true);
    const ray = (this._scopeRay ||= new THREE.Raycaster());
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const maxDist = cam.far || 520;
    const minDist = 2.5;
    ray.set(origin, dir);
    ray.near = minDist;
    ray.far = maxDist;

    const w = this.world;
    const ignored = new Set([cam, this.rig?.root]);
    const addIgnored = value => {
      if (!value) return;
      if (value.isObject3D) { ignored.add(value); return; }
      if (value.isMaterial) return;
      const obj = value.mesh || value.group || value.line || value.object;
      if (obj?.isObject3D) ignored.add(obj);
    };
    for (const value of [
      w.holoRoot, this.tycoon?.ghost, w.sunDisc, w.moonDisc, w.eventParticles,
      ...(w.fogBanks || []), ...(w.clouds || []), ...(w.smokePlumes || []),
      ...(this.particles || []), ...(this.tracers || [])
    ]) addIgnored(value);
    const windowPanes = new Set((w.shatterableWindows || []).filter(win => win.intact).map(win => win.pane));

    const materialIsSolid = (mt, obj) => {
      if (!mt || mt.visible === false) return false;
      if (windowPanes.has(obj)) return true;
      if (mt === w.skyMat || mt === w.sunDiscMat || mt === w.moonDiscMat) return false;
      if (mt.transparent || mt.depthWrite === false || mt.blending === THREE.AdditiveBlending || mt.wireframe) return false;
      return true;
    };

    // March the terrain first to bound the more expensive mesh test.
    let best = maxDist;
    let found = false;
    let prev = minDist;
    const p = (this._scopePoint ||= new THREE.Vector3());
    for (let d = minDist; d <= maxDist; d = Math.min(maxDist, d + Math.max(1, d * 0.018))) {
      p.copy(origin).addScaledVector(dir, d);
      if (p.y <= getTerrainHeight(p.x, p.z)) {
        let lo = prev, hi = d;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) * 0.5;
          p.copy(origin).addScaledVector(dir, mid);
          if (p.y <= getTerrainHeight(p.x, p.z)) hi = mid; else lo = mid;
        }
        const hit = (lo + hi) * 0.5;
        if (hit >= minDist) { best = hit; found = true; }
        break;
      }
      prev = d;
      if (d === maxDist) break;
    }

    const sphere = (this._scopeSphere ||= new THREE.Sphere());
    const hits = [];
    const visit = obj => {
      if (!obj.visible || ignored.has(obj)) return;
      if (obj.isMesh && obj.geometry && !obj.isSprite && obj.layers.test(cam.layers)) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.some(mt => materialIsSolid(mt, obj))) {
          let candidate = true;
          if (!obj.isInstancedMesh && !obj.isSkinnedMesh) {
            if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
            if (obj.geometry.boundingSphere) {
              sphere.copy(obj.geometry.boundingSphere).applyMatrix4(obj.matrixWorld);
              candidate = ray.ray.distanceSqToPoint(sphere.center) <= sphere.radius * sphere.radius;
            }
          }
          if (candidate) {
            ray.far = best;
            hits.length = 0;
            obj.raycast(ray, hits);
            for (const h of hits) {
              const mt = Array.isArray(obj.material) ? obj.material[h.face?.materialIndex ?? 0] : obj.material;
              if (h.distance >= minDist && h.distance < best && materialIsSolid(mt, obj)) {
                best = h.distance;
                found = true;
              }
            }
          }
        }
      }
      for (const child of obj.children) visit(child);
    };
    for (const child of this.scene.children) visit(child);
    return found ? best : null;
  }

  _syncScopeControls() {
    const level = this._scopeLevel();
    if (!level) return;
    const btn = $('hf-t-scope-zoom');
    if (btn && btn.textContent !== level.zoom + '×') {
      btn.textContent = level.zoom + '×';
      btn.setAttribute('aria-label', 'Scope zoom ' + level.zoom + '×. Tap to change magnification');
    }
  }

  _updateScopeUI(dt, scoped) {
    const overlay = $('scope-overlay');
    // Let the weapon rise briefly, then ease into the optical view.
    const show = scoped && this.rig.adsAmount >= 0.35;
    const current = this._scopeBlend || 0;
    let blend = current + ((show ? 1 : 0) - current) * (1 - Math.exp(-dt * (show ? 15 : 20)));
    if (Math.abs((show ? 1 : 0) - blend) < 0.002) blend = show ? 1 : 0;
    this._scopeBlend = blend;
    const level = this._scopeLevel();
    if (overlay) {
      overlay.classList.toggle('active', show);
      overlay.classList.toggle('tactical', this._scopeType() === 'optic');
      overlay.style.opacity = blend.toFixed(3);
      if (level && (scoped || blend > 0)) {
        const live = this._liveScopeZoom || level.zoom;
        this._liveScopeZoom = live + (level.zoom - live) * (1 - Math.exp(-dt * 12));
        if (Math.abs(this._liveScopeZoom - level.zoom) < 0.005) this._liveScopeZoom = level.zoom;
        const mag = $('scope-magnification');
        const magText = this._liveScopeZoom.toFixed(1) + '×';
        if (mag && mag.textContent !== magText) mag.textContent = magText;

        this._scopeRangeTimer = (this._scopeRangeTimer || 0) - dt;
        if (scoped && this._scopeRangeTimer <= 0) {
          this._scopeRangeTimer = Math.max(0.12, this._scopeRangeCost || 0);
          const started = performance.now();
          const distance = this._measureScopeRange();
          const cost = performance.now() - started;
          // Reduce sampling frequency automatically if a scene is expensive.
          this._scopeRangeCost = Math.min(0.6, cost * 0.012);
          this.scopeDistance = distance;
          const range = $('scope-range');
          const text = distance == null ? '---' : Math.max(1, Math.round(distance)) + 'm';
          if (range && range.textContent !== text) range.textContent = text;
        }
      }
      if (!scoped && blend === 0) {
        this._scopeRangeTimer = 0;
        this._liveScopeZoom = level?.zoom || 4;
      }
    }
    this._syncScopeControls();
  }

  _autoFireBlocked() {
    if (!this.autoFireEnabled || !this.deployed) return true;
    if (this.reloading || this.toolActive || this.droneActive || this.campOpen) return true;
    if (this.inTruck || this.activeVehicleId || this.onArtillery || this.carryingCrate) return true;
    if (this.tycoon?.active || this.buildingPassive) return true;
    if (this.ammo <= 0) return true;
    const overlay = document.getElementById('deploy-overlay');
    if (overlay && !overlay.classList.contains('hidden')) return true;
    return false;
  }

  _autoFireTarget() {
    const range = this.cls === 'scout' ? 110 : 55;
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    let best = null, bestProj = Infinity;
    const consider = (x, y, z, radius, ref) => {
      const to = new THREE.Vector3(x - origin.x, y - origin.y, z - origin.z);
      const proj = to.dot(dir);
      if (proj < 1.0 || proj > range || proj >= bestProj) return;
      const closest = origin.clone().addScaledVector(dir, proj);
      const lateral = closest.distanceTo(new THREE.Vector3(x, y, z));
      const cone = radius + Math.min(2.2, proj * 0.045);
      if (lateral > cone) return;
      if (this._autoFireWallBetween(origin, dir, proj)) return;
      bestProj = proj;
      best = ref;
    };
    for (const z of this.zombies.values()) {
      if ((z.hp ?? 1) <= 0) continue;
      const zp = z.group.position;
      consider(zp.x, zp.y + 1.1, zp.z, z.type === 'brute' || z.type === 'breaker' ? 1.25 : 0.95, z);
    }
    if (this.boss && this.boss.active && this.bossMesh) {
      const bp = this.bossMesh.position;
      consider(bp.x, bp.y + 2.0, bp.z, 2.0, this.boss);
    }
    return best;
  }

  _autoFireWallBetween(origin, dir, dist) {
    const forts = this.war?.fortifications || [];
    for (const f of forts) {
      if (f.type === 'floor' || f.type === 'floodlight' || (f.type === 'gate' && f.open)) continue;
      const fx = f.x - origin.x, fz = f.z - origin.z;
      const proj = fx * dir.x + fz * dir.z;
      if (proj < 0.6 || proj > dist - 0.8) continue;
      const cx = origin.x + dir.x * proj, cz = origin.z + dir.z * proj;
      const cy = origin.y + dir.y * proj;
      const lateral = Math.hypot(cx - f.x, cz - f.z);
      const gy = getTerrainHeight(f.x, f.z);
      if (lateral < 1.6 && cy < gy + 2.6 && cy > gy - 0.5) return true;
    }
    return false;
  }

  _updateAutoFire() {
    const ch = document.getElementById('crosshair');
    let locked = false;
    if (!this._autoFireBlocked()) {
      const target = this._autoFireTarget();
      if (target) {
        locked = true;
        // Avoid stacking a second shot while the player is manually holding fire on an automatic weapon.
        this._autoFireShotTarget = target;
        try {
          if (!(this.mouseDown && CLASS_CONFIG[this.cls]?.auto)) this.primaryFire();
        } finally {
          this._autoFireShotTarget = null;
        }
      }
    }
    this.autoFireLocked = locked;
    if (ch) ch.classList.toggle('auto-lock', locked);
  }

  setAutoFire(on) {
    this.autoFireEnabled = !!on;
    try { localStorage.setItem('hf_war_autofire', this.autoFireEnabled ? '1' : '0'); } catch {}
    this.toast('AUTO-FIRE ' + (this.autoFireEnabled ? 'ON' : 'OFF'), 1400);
  }

  _loop() {
    requestAnimationFrame(() => this._loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.artyCooldown = Math.max(0, this.artyCooldown - dt);
    this.shake = Math.max(0, this.shake - dt * 2.4);

    if (this.deployed && !this.campOpen) {
      this.food = Math.max(0, this.food - dt * 0.08);
      this.water = Math.max(0, this.water - dt * 0.11);
      if (this.food > 40 && this.water > 40 && this.hp < 100) this.hp = Math.min(100, this.hp + dt * 0.6);
    }

    if (this.reloading) {
      const cfg = CLASS_CONFIG[this.cls];
      this.reloadTimer += dt;
      const p = Math.min(1, this.reloadTimer / cfg.reloadTime);
      if (p >= 0.42 && this.reloadStagePlayed < 1) { this.reloadStagePlayed = 1; this.audio.reloadStage('mag_in'); }
      if (p >= 0.74 && this.reloadStagePlayed < 2) { this.reloadStagePlayed = 2; this.audio.reloadStage('bolt'); }
      if (p >= 1) {
        const need = cfg.magSize - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take;
        this.reserve -= take;
        this.reloading = false;
      }
    }

    if (this.deployed && this.mouseDown && !this.tycoon?.active && !this.toolActive && !this.inTruck && !this.onArtillery && !this.carryingCrate) {
      if (this.activeVehicleId) {
        const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
        if (av && VEHICLE_SPECS[av.type]?.weapon !== 'cannon') this.primaryFire();
      } else if (CLASS_CONFIG[this.cls].auto) {
        this.primaryFire();
      }
    }

    const cfg = CLASS_CONFIG[this.cls];
    const isAdsActive = !!(this.deployed && this.adsDown && !this.reloading && !this.toolActive && !this.inTruck && !this.activeVehicleId && !this.onArtillery);
    const isScopedNow = this._isScopedAiming();
    const scopeLevel = isScopedNow ? this._scopeLevel() : null;
    const targetFov = scopeLevel ? scopeLevel.fov : isAdsActive ? cfg.adsFov : (this._lastSprinting ? 78 : 74);
    if (isAdsActive) this._aimZoomActive = true;
    $('crosshair')?.classList.toggle('ads', this.rig.adsAmount > 0.75);
    $('ads-vignette')?.classList.toggle('active', isAdsActive && !isScopedNow);
    if (this._hitCrosshairT > 0) {
      this._hitCrosshairT = Math.max(0, this._hitCrosshairT - dt);
      if (this._hitCrosshairT === 0) $('crosshair')?.classList.remove('hit');
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.85);
      const dv = $('damage-vignette');
      if (dv) dv.style.opacity = this.damageFlash.toFixed(3);
    }
    this.world.updateShadowFocus(this.camera.position.x, this.camera.position.z);
    if (this.camera.fov !== targetFov) {
      // Interpolate optical projection smoothly, keeping high-magnification changes even.
      const halfRad = Math.PI / 360;
      const currentTan = Math.log(Math.tan(this.camera.fov * halfRad));
      const targetTan = Math.log(Math.tan(targetFov * halfRad));
      this.camera.fov = Math.atan(Math.exp(currentTan + (targetTan - currentTan) * (1 - Math.exp(-dt * 13)))) / halfRad;
      if (Math.abs(this.camera.fov - targetFov) < 0.02) this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    if (!isAdsActive && this.camera.fov >= BASE_AIM_FOV - 0.01) this._aimZoomActive = false;

    const mv = (this.deployed && this.droneActive) ? (this._updateDrone(dt), { moving: false, sprinting: false }) : this.deployed ? this._updateMovement(dt) : (() => {
      const a = this.elapsed * 0.12;
      this.camera.position.set(-72 + Math.cos(a) * 18, 13.5, -10 + Math.sin(a) * 16);
      this.camera.lookAt(-18, 2.5, -4);
      return { moving: false, sprinting: false };
    })();

    this._updateScopeBreath(dt);
    this._lastSprinting = !!mv?.sprinting;
    this.tycoon?.update(dt);
    const showHolo = !this.tycoon?.active && this.deployed && this.cls === 'engineer' && this.toolActive && !this.inTruck && !this.activeVehicleId && !this.onArtillery && !this.carryingCrate;
    if (showHolo) {
      const ft = FORT_ORDER[this.fortIdx];
      const aim = this._getBuildSpot();
      this.world.setHologram(true, ft, aim.x, aim.z, aim.rotY, (this.war?.stockpiles?.frontMaterials ?? 0) >= FORT_COSTS[ft]);
    } else if (!this.tycoon?.active) {
      this.world.setHologram(false);
    }

    const scoped = this._isScopedAiming();
    this.rig.root.visible = !this.droneActive && !this.inTruck && !this.activeVehicleId && !this.onArtillery;
    if (this.rig.root.visible) {
      this.rig.update(dt, {
        moving: mv.moving,
        sprinting: mv.sprinting,
        crouching: this.crouching,
        ads: isAdsActive && !this.droneActive && !this.campOpen && !this.tycoon?.active,
        reloading: this.reloading,
        reloadProgress: this.reloading ? Math.min(1, this.reloadTimer / cfg.reloadTime) : 0,
        bandaging: this.bandaging,
        scoped,
      });
    }

    // Smooth ~9-minute Day / Dusk / Night cycle
    this.world.setTimeOfDay(this.world.timeOfDay + dt / 540);
    const isDark = this.world.nightFactor > 0.28;
    this.vehicleMgr.setHeadlights(isDark);
    this.world.setTruckHeadlights(isDark, this.inTruck);
    if (this.deployed && this.world.nightFactor > 0.72 && !this.autoNightLightDone) {
      this.autoNightLightDone = true;
      if (!this.flashlightOn) this.toggleFlashlight(true);
    }
    if (this.flashlightOn && this.flashlightTarget) {
      this.flashlightTarget.position.set(
        Math.sin(this.elapsed * 2.1) * 0.25,
        -0.05 + Math.cos(this.elapsed * 3.4) * 0.18,
        -24
      );
    }

    // Stealth / noise level decay & movement noise
    this.noiseLevel = Math.max(0, this.noiseLevel - dt * (this.crouching ? 0.55 : 0.34));
    if (this.deployed) {
      if (this.inTruck || this.activeVehicleId) {
        const vehSpd = this.inTruck ? Math.abs(this.truckSpeed || 0) : Math.abs(this.vehicleMgr.vehicles.get(this.activeVehicleId)?.speed || 0);
        if (vehSpd > 2.5) {
          this._emitNoise(0.68, 50);
          this.dustTimer += dt;
          if (this.dustTimer > 0.14) {
            this.dustTimer = 0;
            this._spawnParticles(new THREE.Vector3(this.pos.x, getTerrainHeight(this.pos.x, this.pos.z) + 0.3, this.pos.z), 0x9c8b70, 2, 1.8, 0.32);
          }
        }
      } else if (mv.moving) {
        this.noiseLevel = Math.max(this.noiseLevel, mv.sprinting ? 0.42 : this.crouching ? 0.05 : 0.18);
      }
      for (const poi of (this.world.pois || [])) {
        if (!this.discoveredPois.has(poi.id) && Math.hypot(this.pos.x - poi.x, this.pos.z - poi.z) < poi.r) {
          this.discoveredPois.add(poi.id);
          this.toast(`DISCOVERED: ${poi.name}`, 2600);
        }
      }
    }

    // Spatial chunk streaming centered on active camera (Recon Drone or Operator)
    const focusX = this.droneActive ? this.dronePos.x : this.pos.x;
    const focusZ = this.droneActive ? this.dronePos.z : this.pos.z;
    this.world.updateChunkStreaming(focusX, focusZ);

    // Animate armed Breaching Charge blinking LEDs & countdown beeps
    const nowMs = Date.now();
    for (const entry of this.breachCharges.values()) {
      const rem = Math.max(0, (entry.data.detonateAt || 0) - nowMs);
      const blinkHz = rem < 900 ? 12 : 4;
      const on = Math.sin(this.elapsed * Math.PI * 2 * blinkHz) > 0;
      entry.ledMat.color.setHex(on ? 0xff2620 : 0x3b0808);
      entry.light.intensity = on ? 3.2 : 0.2;
      if (nowMs - entry.lastBeep > (rem < 900 ? 220 : 600)) {
        entry.lastBeep = nowMs;
        if (Math.hypot(this.pos.x - entry.data.x, this.pos.z - entry.data.z) < 35) {
          this.audio.playBreachBeep?.(rem < 900);
        }
      }
    }

    // Animate Boss weakpoint core pulse + clean up expired Recon Drone tag markers
    if (this.bossMesh && this.bossMesh.userData.coreF) {
      const pulse = 1 + Math.sin(this.elapsed * 5.2) * 0.16;
      this.bossMesh.userData.coreF.scale.setScalar(pulse);
      if (this.bossMesh.userData.aura) this.bossMesh.userData.aura.intensity = 4.6 + Math.sin(this.elapsed * 5.2) * 1.6;
    }
    const perfNow = performance.now();
    for (const [tid, mk] of this.taggedMarkers) {
      if (perfNow > mk.expiresAt) {
        this.scene.remove(mk.group);
        this.taggedMarkers.delete(tid);
      } else {
        mk.group.rotation.y = this.elapsed * 2.4;
      }
    }

    this.world.update(dt, this.elapsed);
    this._updateFootprints(dt, mv);
    this._updateEntities(dt);
    this._updateHUD();
    this._updateScopeUI(dt, this._isScopedAiming());
    // Keep the rising weapon visible during the beginning of the scope transition.
    if ((this._scopeBlend || 0) > 0 || this._isScopedAiming()) {
      this.rig.root.visible = !this.droneActive && !this.inTruck && !this.activeVehicleId && !this.onArtillery && (this._scopeBlend || 0) < 0.65;
    }
    const crosshair = $('crosshair');
    if (crosshair) {
      const fade = Math.max(0, Math.min(1, (this.rig.adsAmount - 0.75) / 0.25));
      const smooth = fade * fade * (3 - 2 * fade);
      const opacity = crosshair.classList.contains('hit') ? 1 : (1 - smooth) * (1 - (this._scopeBlend || 0));
      crosshair.style.opacity = opacity.toFixed(3);
    }
    this.touch?.sync?.();

    const now = performance.now();
    if (this.ws && this.ws.readyState === 1 && now - this.lastNetSent > 125) {
      this.lastNetSent = now;
      this.ws.send(JSON.stringify({
        t: 'mv',
        x: +this.pos.x.toFixed(1), y: +this.pos.y.toFixed(1), z: +this.pos.z.toFixed(1),
        yaw: +this.yaw.toFixed(2), pitch: +this.pitch.toFixed(2),
        cls: this.cls, carrying: this.carryingCrate, mode: this._operatingMode(),
        hp: Math.round(this.hp), bleeding: !!this.bleeding,
      }));
      if (this.inTruck) {
        this.ws.send(JSON.stringify({
          t: 'truck_mv',
          x: +this.world.truck.position.x.toFixed(1), z: +this.world.truck.position.z.toFixed(1),
          rotY: +this.world.truck.rotation.y.toFixed(2), sp: +this.truckSpeed.toFixed(1),
        }));
      } else if (this.activeVehicleId) {
        const av = this.vehicleMgr.vehicles.get(this.activeVehicleId);
        if (av) {
          this.ws.send(JSON.stringify({
            t: 'veh_mv', id: av.id,
            x: +av.x.toFixed(1), y: +av.y.toFixed(1), z: +av.z.toFixed(1), rotY: +av.rotY.toFixed(2),
          }));
        }
      }
    }

    this._updateAutoFire();
    this._separateSurvivorPlates();
    this.renderer.render(this.scene, this.camera);
  }
}

window.__hfApp = new HomefrontWarApp();

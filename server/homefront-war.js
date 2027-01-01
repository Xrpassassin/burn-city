'use strict';
// Homefront: Zombie War — Persistent 72-hour multi-sector zombie frontline war server.
// Combines WHOLEHOG frontline war + Rust/7DtD upgradeable settlement building & Blood Moon sieges
// + Tarkov/DayZ Field Pack vs. Stash extraction, death loot bags, bleeding & weapon attachments
// + State of Decay 2 living named survivors with traits & camp jobs + Live PvP & Vehicles.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WAR_DURATION_MS = 72 * 3600 * 1000;
const MAX_FORTIFICATIONS = 64;
const MAX_CRATERS = 40;
const MAX_ZOMBIES = 32;

// ── Calm early pacing + settlement-development threat scaling ──
const SPAWN_GRACE_MS = 40000;          // calm spawn-in window on join / respawn
const SAFE_PERIMETER_EXTRA = 32;       // zombies are kept this far outside the plot boundary during grace
const GRACE_SPAWN_FACTOR = 0.3;        // spawn chance multiplier while every online player is in grace
const THREAT_LEVELS = Object.freeze([
  { devLevel: 0, label: 'CALM',   speedMult: 0.62, spawnIntervalMs: 4600, nearbyCap: 4,  attackMult: 0.55 },
  { devLevel: 1, label: 'LOW',    speedMult: 0.75, spawnIntervalMs: 3400, nearbyCap: 6,  attackMult: 0.70 },
  { devLevel: 2, label: 'RISING', speedMult: 0.88, spawnIntervalMs: 2500, nearbyCap: 8,  attackMult: 0.82 },
  { devLevel: 3, label: 'HIGH',   speedMult: 0.95, spawnIntervalMs: 1700, nearbyCap: 11, attackMult: 0.95 },
  { devLevel: 4, label: 'HIGH',   speedMult: 1.05, spawnIntervalMs: 1100, nearbyCap: 14, attackMult: 1.05 },
  { devLevel: 5, label: 'SIEGE',  speedMult: 1.12, spawnIntervalMs: 650,  nearbyCap: 18, attackMult: 1.15 },
]);
const SURVIVOR_ROLE_ACTIVITY = Object.freeze({
  guard: 'Patrolling',
  medic: 'Tending Med Bay',
  scavenger: 'Hauling Scrap',
  crafter: 'Working Armory',
  artillery: 'Manning Watchtower',
});
const MAX_TRUCK_CRATES = 4;
const MAX_LOOT_BAGS = 16;

const FORT_COSTS = Object.freeze({
  sandbag: 25,
  wire: 20,
  trench: 35,
  ammo: 30,
  guardpost: 40,
  artillery: 50,
  turret: 75,
  floodlight: 35,
  gate: 45,
  garden: 40,
  workbench: 55,
});

const FORT_HP = Object.freeze({
  sandbag: 260,
  wire: 180,
  trench: 420,
  ammo: 200,
  guardpost: 320,
  artillery: 380,
  turret: 280,
  floodlight: 160,
  gate: 460,
  garden: 180,
  workbench: 240,
});

const FORT_TIER_MULT = Object.freeze({ 1: 1.0, 2: 1.75, 3: 2.75 });
const FORT_TIER_NAMES = Object.freeze({ 1: 'Wood / Sandbag', 2: 'Scrap Metal', 3: 'Reinforced Concrete' });
const FORT_UPGRADE_COSTS = Object.freeze({ 2: 35, 3: 65 });
const FORT_REPAIR_COST = 10;

// ── Roblox-Tycoon base upgrade pads (plot-local offsets) ──
const TYCOON_PADS = Object.freeze({
  extractor:  { name: 'SCRAP EXTRACTOR',               dx: -9,  dz: -4, costs: [35, 70, 120] },
  generator:  { name: 'POWER GENERATOR',               dx: -4,  dz: -9, costs: [45, 85, 140] },
  armory:     { name: 'ARMORY & AMMO PRESS',           dx: 2,   dz: -9, costs: [40, 80, 130] },
  medbay:     { name: 'MED BAY & HYDROPONICS',         dx: 9,   dz: -5, costs: [40, 80, 130] },
  watchtower: { name: 'WATCHTOWER & PERIMETER GRID',   dx: 10,  dz: 3,  costs: [50, 95, 150] },
  vehicle:    { name: 'VEHICLE ASSEMBLY PAD',          dx: -10, dz: 7,  costs: [55, 100, 160] },
});
const TYCOON_COLLECTOR = Object.freeze({ dx: -9, dz: 0.5 });
const TYCOON_MAX_TIER = 3;
const TYCOON_COLLECTOR_CAP = 250;
const TYCOON_EXTRACT_RATE = Object.freeze([0, 0.35, 0.7, 1.15]);

// ── Fallout 4 Workshop free-placement catalog (any class, own plot only) ──
const WORKSHOP_ITEMS = Object.freeze({
  barricade:     { cost: 18, hp: 220, label: 'Wood Barricade' },
  scrapwall:     { cost: 28, hp: 320, label: 'Scrap Metal Wall' },
  bunkerwall:    { cost: 42, hp: 460, label: 'Concrete Bunker Wall' },
  gate:          { cost: 45, hp: 460, label: 'Fortified Gate' },
  watchplatform: { cost: 50, hp: 320, label: 'Watchtower Platform' },
  sandbag:       { cost: 25, hp: 260, label: 'Sandbag Emplacement' },
  turret:        { cost: 75, hp: 280, label: 'Auto-Turret' },
  floodlight:    { cost: 35, hp: 160, label: 'Floodlight Pole' },
  wire:          { cost: 20, hp: 180, label: 'Barbed Wire Strip' },
  stashbox:      { cost: 22, hp: 180, label: 'Supply Crate / Stash Box' },
  workbench:     { cost: 55, hp: 240, label: 'Ammo Workbench' },
  garden:        { cost: 40, hp: 180, label: 'Garden Plot' },
  campfire:      { cost: 16, hp: 140, label: 'Campfire / Burn Barrel' },
  floor:         { cost: 12, hp: 200, label: 'Wooden Floor / Foundation' },
});
const WORKSHOP_REFUND_RATE = 0.75;

const ATTACHMENTS = Object.freeze(['suppressor', 'ext_mag', 'optic']);
const SURVIVOR_ROLES = Object.freeze(['guard', 'scavenger', 'medic', 'crafter', 'artillery']);

const VEHICLE_COSTS = Object.freeze({
  truck: 0,
  bike: 60,
  car: 95,
  tank: 160,
  aircraft: 200,
});

const SECTOR_TEMPLATES = [
  { id: 'A', name: 'Rear Depot',          x: -120, z: 0,   radius: 26, capture: 100, owner: 'human',     supply: 400 },
  { id: 'B', name: 'Wheatfield Trenches', x: -55,  z: -22, radius: 26, capture: 82,  owner: 'human',     supply: 140 },
  { id: 'C', name: 'Poppy Ridge Outpost', x: 5,    z: 24,  radius: 26, capture: 48,  owner: 'contested', supply: 80  },
  { id: 'D', name: 'Ashchurch Square',    x: 68,   z: -12, radius: 28, capture: 16,  owner: 'zombie',    supply: 30  },
  { id: 'E', name: 'Infected Citadel',    x: 132,  z: 10,  radius: 28, capture: 0,   owner: 'zombie',    supply: 0   },
];

const DESTRUCTIBLE_ROOFS = [
  { id: 'ash-church',  x: 68,  z: -26, r: 10 },
  { id: 'ash-inn',     x: 54,  z: -4,  r: 8  },
  { id: 'ash-bakery',  x: 80,  z: -2,  r: 8  },
  { id: 'ash-barn',    x: 66,  z: 8,   r: 9  },
  { id: 'ash-cottage', x: 52,  z: -22, r: 7  },
  { id: 'cit-keep',    x: 130, z: 12,  r: 11 },
  { id: 'cit-gate',    x: 114, z: 6,   r: 8  },
];

const INFESTATION_NEST_TEMPLATES = [
  { id: 'nest-highway',  name: 'Highway Checkpoint Nest', poi: 'Abandoned Highway Checkpoint',    x: -16, z: -48, maxHp: 220, blueprintReward: 'bike',     attachmentReward: 'suppressor', materialsReward: 65 },
  { id: 'nest-gas',      name: 'Gas Station Plague Node', poi: 'Roadside Gas Station & Pharmacy', x: 26,  z: -42, maxHp: 260, blueprintReward: 'car',      attachmentReward: 'ext_mag',    materialsReward: 75 },
  { id: 'nest-convoy',   name: 'Military Convoy Hive',    poi: 'Overturned Military Convoy',      x: 58,  z: 34,  maxHp: 340, blueprintReward: 'tank',     attachmentReward: 'optic',      materialsReward: 90 },
  { id: 'nest-church',   name: 'Ashchurch Plague Heart',  poi: 'Ashchurch Ruins',                 x: 74,  z: -12, maxHp: 420, blueprintReward: 'aircraft', attachmentReward: 'suppressor', materialsReward: 110 },
];


const HOMEFRONT_PLOTS = Object.freeze([
  { id: 'plot-1', name: 'West Ridge Compound',   x: -116, z: -2,  yaw: 0,           radius: 17, safe: true  },
  { id: 'plot-2', name: 'North Orchard Outpost', x: -64,  z: -74, yaw: 0,           radius: 17, safe: false },
  { id: 'plot-3', name: 'South Mill Garrison',   x: -56,  z: 72,  yaw: Math.PI,     radius: 17, safe: false },
  { id: 'plot-4', name: 'East Quarry Redoubt',   x: 92,   z: -64, yaw: 0,           radius: 17, safe: false },
  { id: 'plot-5', name: 'Pine Hollow Citadel',   x: 18,   z: 76,  yaw: Math.PI,     radius: 17, safe: false },
  { id: 'plot-6', name: 'River Bend Bastion',    x: 118,  z: 58,  yaw: Math.PI,     radius: 17, safe: false },
]);

// Preset starter Homefront layout (plot-local offsets dx, dz, localYaw) loaded for brand-new players
const PRESET_STARTER_FORTS = Object.freeze([
  { type: 'gate',       tier: 1, dx: 0,  dz: 10, localYaw: 0 },
  { type: 'sandbag',    tier: 1, dx: -5, dz: 10, localYaw: 0 },
  { type: 'sandbag',    tier: 1, dx: 5,  dz: 10, localYaw: 0 },
  { type: 'floodlight', tier: 1, dx: -4, dz: 6,  localYaw: 0 },
]);

function plotLocalToWorld(plot, dx, dz, localYaw = 0) {
  const c = Math.cos(plot.yaw || 0), s = Math.sin(plot.yaw || 0);
  const wx = plot.x + dx * c - dz * s;
  const wz = plot.z + dx * s + dz * c;
  return { x: +wx.toFixed(2), z: +wz.toFixed(2), rotY: +((plot.yaw || 0) + (localYaw || 0)).toFixed(3) };
}

function worldToPlotLocal(plot, wx, wz, worldRotY = 0) {
  const rx = wx - plot.x, rz = wz - plot.z;
  const c = Math.cos(-(plot.yaw || 0)), s = Math.sin(-(plot.yaw || 0));
  const dx = rx * c - rz * s;
  const dz = rx * s + rz * c;
  return { dx: +dx.toFixed(2), dz: +dz.toFixed(2), localYaw: +(worldRotY - (plot.yaw || 0)).toFixed(3) };
}

const BREACH_RANGE = 4.8;
const BREACHABLE_TYPES = new Set([
  'wall', 'barricade', 'bunker', 'gate', 'wood_wall', 'wooden_wall', 'scrap_wall',
  'concrete_wall', 'metal_wall', 'woodwall', 'scrapwall', 'bunkerwall', 'concretewall',
  'fortified_gate', 'sandbag',
]);
const FRIENDLY_OR_NEUTRAL = new Set(['garrison', 'human', 'contested', 'none', 'unclaimed']);

function breachEligibility(f, myKey, ownPlot) {
  if (!f || !myKey) return 'fort_not_found';
  if (f.hp !== undefined && !(Number(f.hp) > 0)) return 'fort_not_found';
  if (!BREACHABLE_TYPES.has(f.type)) return 'not_breachable';
  if (f.ownerKey === myKey || f.owner === myKey) return 'cannot_breach_own';
  const owner = f.ownerKey || f.owner;
  if (!owner || FRIENDLY_OR_NEUTRAL.has(owner)) return 'not_enemy_structure';
  if (ownPlot && Math.hypot(f.x - ownPlot.x, f.z - ownPlot.z) <= ownPlot.radius) return 'cannot_breach_own_plot';
  return null;
}

function breachPositionError(f, x, z, yaw, tolerance = 0) {
  if (![x, z, f?.x, f?.z].every(Number.isFinite)) return 'out_of_range';
  const dx = f.x - x, dz = f.z - z;
  const d = Math.hypot(dx, dz);
  if (d > BREACH_RANGE + tolerance) return 'out_of_range';
  if (d > 0.6) {
    if (!Number.isFinite(yaw)) return 'not_facing';
    const dot = (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d;
    if (dot < 0.35) return 'not_facing';
  }
  return null;
}

const BREACH_FUSE_MS = 2500;
const VAULT_SIPHON_COOLDOWN_MS = 60000;
const WORLD_BOSS_COOLDOWN_MS = 240000;

const WORLD_BOSS_TEMPLATES = Object.freeze([
  {
    type: 'ash_goliath',
    name: 'ASH GOLIATH',
    title: 'Infected Siege Juggernaut',
    maxHp: 2400,
    speed: 3.3,
    dmg: 46,
    weakpointMult: 2.2,
    materialsReward: 180,
    x: 24,
    z: 4,
  },
]);

const ZOMBIE_TYPES = [
  { type: 'shambler', hp: 85,  speed: 3.1, dmg: 14, weight: 42 },
  { type: 'sprinter', hp: 60,  speed: 5.8, dmg: 12, weight: 26 },
  { type: 'brute',    hp: 260, speed: 2.3, dmg: 28, weight: 14 },
  { type: 'spitter',  hp: 75,  speed: 3.4, dmg: 18, weight: 10 },
  { type: 'breaker',  hp: 340, speed: 2.5, dmg: 42, weight: 8  },
];

function ownerForCapture(c) {
  if (c >= 70) return 'human';
  if (c <= 30) return 'zombie';
  return 'contested';
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

function pickZombieType(rand = Math.random) {
  let r = rand() * 100;
  for (const zt of ZOMBIE_TYPES) {
    r -= zt.weight;
    if (r <= 0) return zt;
  }
  return ZOMBIE_TYPES[0];
}

function emptyFieldPack() {
  return {
    materials: 0,
    food: 0,
    water: 0,
    medkits: 1,
    bandages: 2,
    ammo: 0,
    shells: 0,
    blueprints: [],
    attachments: [],
  };
}

function hasFieldPackLoot(pack) {
  if (!pack) return false;
  return (pack.materials || 0) > 0 || (pack.food || 0) > 0 || (pack.water || 0) > 0
    || (pack.medkits || 0) > 0 || (pack.bandages || 0) > 0 || (pack.ammo || 0) > 0
    || (pack.shells || 0) > 0 || (pack.blueprints && pack.blueprints.length > 0)
    || (pack.attachments && pack.attachments.length > 0);
}

function normalizeSettlement(st) {
  if (!st.unlockedBlueprints) st.unlockedBlueprints = ['truck', 'bike'];
  if (!Array.isArray(st.unlockedAttachments)) st.unlockedAttachments = [];
  if (!st.equippedAttachments || typeof st.equippedAttachments !== 'object') {
    st.equippedAttachments = { suppressor: false, ext_mag: false, optic: false };
  }
  if (!st.fieldPack || typeof st.fieldPack !== 'object') {
    st.fieldPack = emptyFieldPack();
  } else {
    st.fieldPack.blueprints = Array.isArray(st.fieldPack.blueprints) ? st.fieldPack.blueprints : [];
    st.fieldPack.attachments = Array.isArray(st.fieldPack.attachments) ? st.fieldPack.attachments : [];
    if (typeof st.fieldPack.bandages !== 'number') st.fieldPack.bandages = 2;
  }
  if (!st.stash || typeof st.stash !== 'object') {
    st.stash = { materials: 120, food: 40, water: 40, medkits: 2, bandages: 4, ammo: 60, shells: 4 };
  }
  if (st.activePlotId === undefined) st.activePlotId = st.plotId || null;
  if (!st.plotId) st.plotId = st.activePlotId || 'plot-1';
  if (!Array.isArray(st.savedForts)) st.savedForts = null;
  if (!st.tycoonUpgrades || typeof st.tycoonUpgrades !== 'object') st.tycoonUpgrades = {};
  for (const k of Object.keys(TYCOON_PADS)) {
    const v = Math.floor(Number(st.tycoonUpgrades[k]) || 0);
    st.tycoonUpgrades[k] = clamp(v, 0, TYCOON_MAX_TIER);
  }
  if (typeof st.tycoonCollector !== 'number' || !Number.isFinite(st.tycoonCollector)) st.tycoonCollector = 0;
  if (typeof st.tycoonCollectorAt !== 'number' || !Number.isFinite(st.tycoonCollectorAt)) st.tycoonCollectorAt = 0;
  if (typeof st.lastSiphonedAt !== 'number') st.lastSiphonedAt = 0;
  const defaultTraits = { guard: 'Sharpshooter', medic: 'Field Medic', scavenger: 'Scavenger', crafter: 'Quartermaster', artillery: 'Gunner' };
  for (const sv of (st.survivors || [])) {
    if (!sv.trait) sv.trait = defaultTraits[sv.role] || 'Survivor';
  }
  return st;
}

function createFreshWar(warNumber = 1, now = Date.now(), history = []) {
  return {
    version: 1,
    warNumber,
    startedAt: now,
    endsAt: now + WAR_DURATION_MS,
    bloodMoonUntil: 0,
    kills: 0,
    revives: 0,
    shellsFired: 0,
    cratesDelivered: 0,
    sectors: SECTOR_TEMPLATES.map(s => ({ ...s })),
    stockpiles: {
      depotMaterials: 600,
      frontMaterials: 225,
      artilleryShells: 16,
    },
    truck: {
      x: -108,
      z: 10,
      rotY: 0,
      speed: 0,
      driverId: null,
      crates: ['supply', 'shell'],
    },
    vehicles: [
      { id: 'v-bike-0', type: 'bike', x: -102, y: 0, z: -8, rotY: 0.4, hp: 140, maxHp: 140, driverId: null },
    ],
    artillery: {
      x: 10,
      z: 28,
      yaw: -0.55,
      pitch: 0.42,
      shells: 10,
      gunnerId: null,
      lastFireAt: 0,
    },
    fortifications: [
      { id: 'f-init-1', type: 'sandbag',    tier: 1, x: -50,  z: -18, rotY: 0.15, hp: 260, maxHp: 260, owner: 'garrison', builtAt: now },
      { id: 'f-init-2', type: 'sandbag',    tier: 1, x: -49,  z: -26, rotY: -0.1, hp: 260, maxHp: 260, owner: 'garrison', builtAt: now },
      { id: 'f-init-3', type: 'wire',       tier: 1, x: -42,  z: -22, rotY: 0.0,  hp: 180, maxHp: 180, owner: 'garrison', builtAt: now },
      { id: 'f-init-4', type: 'ammo',       tier: 1, x: -60,  z: -20, rotY: 0.0,  hp: 200, maxHp: 200, owner: 'garrison', builtAt: now },
      // Starter Homefront settlement perimeter fixtures (upgradeable!)
      { id: 'f-hf-turret', type: 'turret',     tier: 1, x: -101, z: -4,  rotY: Math.PI / 2, hp: 280, maxHp: 280, ammo: 60, owner: 'garrison', builtAt: now },
      { id: 'f-hf-light',  type: 'floodlight', tier: 1, x: -104, z: 5,   rotY: Math.PI / 2, hp: 160, maxHp: 160, owner: 'garrison', builtAt: now },
      { id: 'f-hf-gate',   type: 'gate',       tier: 1, x: -99,  z: 0,   rotY: Math.PI / 2, hp: 460, maxHp: 460, open: false, owner: 'garrison', builtAt: now },
      { id: 'f-hf-garden', type: 'garden',     tier: 1, x: -120, z: -9,  rotY: 0, hp: 180, maxHp: 180, owner: 'garrison', builtAt: now },
    ],
    destroyedRoofs: [],
    craters: [
      { x: -18, z: 4, r: 4.5 },
      { x: 24,  z: 8, r: 5.2 },
      { x: 42,  z: -6, r: 4.8 },
    ],
    settlements: {},
    lootBags: [],
    worldLoot: [
      { id: 'l-1',  kind: 'food',           x: -44, z: -24, takenAt: 0 },
      { id: 'l-2',  kind: 'ammo',           x: -36, z: -12, takenAt: 0 },
      { id: 'l-3',  kind: 'water',          x: 2,   z: 20,  takenAt: 0 },
      { id: 'l-4',  kind: 'materials',      x: 14,  z: 16,  takenAt: 0 },
      { id: 'l-5',  kind: 'medkit',         x: 54,  z: -10, takenAt: 0 },
      { id: 'l-6',  kind: 'ammo',           x: 68,  z: -18, takenAt: 0 },
      { id: 'l-7',  kind: 'food',           x: 78,  z: -8,  takenAt: 0 },
      { id: 'l-8',  kind: 'materials',      x: 64,  z: 2,   takenAt: 0 },
      { id: 'l-9',  kind: 'shells',         x: 84,  z: 4,   takenAt: 0 },
      { id: 'l-10', kind: 'medkit',         x: 116, z: 2,   takenAt: 0 },
      { id: 'l-11', kind: 'materials',      x: 126, z: 16,  takenAt: 0 },
      { id: 'l-12', kind: 'water',          x: 50,  z: -26, takenAt: 0 },
      { id: 'bp-1', kind: 'bp_bike',        x: -40, z: -18, takenAt: 0 },
      { id: 'bp-2', kind: 'bp_car',         x: 12,  z: 20,  takenAt: 0 },
      { id: 'bp-3', kind: 'bp_tank',        x: 72,  z: -14, takenAt: 0 },
      { id: 'bp-4', kind: 'bp_aircraft',    x: 124, z: 8,   takenAt: 0 },
      { id: 'att-1', kind: 'att_suppressor', x: -18, z: -46, takenAt: 0 },
      { id: 'att-2', kind: 'att_ext_mag',    x: 56,  z: 36,  takenAt: 0 },
      { id: 'att-3', kind: 'att_optic',      x: 70,  z: -20, takenAt: 0 },
      { id: 'l-hwy-1', kind: 'ammo',         x: -22, z: -46, takenAt: 0 },
      { id: 'l-hwy-2', kind: 'materials',    x: -12, z: -50, takenAt: 0 },
      { id: 'l-gas-1', kind: 'food',         x: 22,  z: -41, takenAt: 0 },
      { id: 'l-gas-2', kind: 'water',        x: 24,  z: -44, takenAt: 0 },
      { id: 'l-gas-3', kind: 'medkit',       x: 27,  z: -40, takenAt: 0 },
      { id: 'l-cnv-1', kind: 'shells',       x: 54,  z: 32,  takenAt: 0 },
      { id: 'l-cnv-2', kind: 'materials',    x: 60,  z: 36,  takenAt: 0 },
      { id: 'l-wt-1',  kind: 'ammo',         x: -72, z: 18,  takenAt: 0 },
    ],
    nests: INFESTATION_NEST_TEMPLATES.map(n => ({ ...n, hp: n.maxHp, destroyedAt: 0, alerted: false })),
    worldBoss: null,
    lastBossAt: 0,
    breachCharges: [],
    strandedSurvivors: [
      { id: 'str-1', name: 'Cpl. Reyes',  trait: 'Sharpshooter',  x: -34, z: -32, rescued: false },
      { id: 'str-2', name: 'Dr. Lin',     trait: 'Field Medic',   x: 18,  z: 34,  rescued: false },
      { id: 'str-3', name: 'Sapper Cole', trait: 'Quartermaster', x: 60,  z: -16, rescued: false },
      { id: 'str-4', name: 'Scout Vance', trait: 'Pathfinder',    x: 86,  z: 10,  rescued: false },
    ],
    history: history.slice(-5),
  };
}

function createHomefrontWar({ dataDir } = {}) {
  const resolvedDir = dataDir || process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '..', 'data'));
  const filePath = path.join(resolvedDir, 'homefront-war.json');

  let state = loadState();
  if (!Array.isArray(state.nests) || !state.nests.length) {
    state.nests = INFESTATION_NEST_TEMPLATES.map(n => ({ ...n, hp: n.maxHp, destroyedAt: 0, alerted: false }));
  }
  if (!Array.isArray(state.breachCharges)) state.breachCharges = [];
  if (typeof state.lastBossAt !== 'number') state.lastBossAt = 0;
  if (!Array.isArray(state.lootBags)) state.lootBags = [];
  if (typeof state.bloodMoonUntil !== 'number') state.bloodMoonUntil = 0;
  for (const f of (state.fortifications || [])) {
    if (!f.tier) f.tier = 1;
    if (f.type === 'turret' && typeof f.ammo !== 'number') f.ammo = 60;
    if (f.type === 'gate' && typeof f.open !== 'boolean') f.open = false;
  }
  let dirty = false;
  let saveTimer = null;
  let zombieSeq = 1;
  let fortSeq = 1;
  let playerSeq = 1;
  let lastCampTickAt = Date.now();
  const graceUntilByOwner = new Map();   // ownerKey -> timestamp when the calm spawn-in window ends
  const spawnCreditByOwner = new Map();  // ownerKey -> fractional settlement spawn credit
  const survivorFx = [];                 // transient survivor task effects, flushed in each snap
  let survivorFxSeq = 1;

  const players = new Map();
  const zombies = new Map();

  function loadState() {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && parsed.version === 1 && Array.isArray(parsed.sectors) && parsed.sectors.length === 5) {
          parsed.truck.driverId = null;
          parsed.artillery.gunnerId = null;
          for (const v of (parsed.vehicles || [])) v.driverId = null;
          return parsed;
        }
      }
    } catch (err) {
      console.error('[homefront-war] load failed, starting fresh war:', err?.message);
    }
    return createFreshWar(1, Date.now(), []);
  }

  function scheduleSave() {
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; flush(); }, 1500);
    if (saveTimer.unref) saveTimer.unref();
  }

  function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!dirty) return;
    dirty = false;
    try {
      fs.mkdirSync(resolvedDir, { recursive: true });
      const tmp = filePath + '.tmp';
      const copy = {
        ...state,
        truck: { ...state.truck, driverId: null },
        artillery: { ...state.artillery, gunnerId: null },
        vehicles: (state.vehicles || []).map(v => ({ ...v, driverId: null })),
      };
      fs.writeFileSync(tmp, JSON.stringify(copy), 'utf8');
      fs.renameSync(tmp, filePath);
    } catch (err) {
      console.error('[homefront-war] flush failed:', err?.message);
    }
  }

  function pickPlotForOwner(ownerKey) {
    if (ownerKey === 'default') return HOMEFRONT_PLOTS[0];
    if (ownerKey === 'rival-syndicate') return HOMEFRONT_PLOTS[1];
    const used = new Set(Object.values(state.settlements || {}).map(s => s?.activePlotId).filter(Boolean));
    for (const pl of HOMEFRONT_PLOTS) {
      if (!used.has(pl.id)) return pl;
    }
    // Deterministic fallback across plots 2..6
    let h = 0;
    for (let i = 0; i < ownerKey.length; i++) h = (h * 31 + ownerKey.charCodeAt(i)) >>> 0;
    return HOMEFRONT_PLOTS[h % HOMEFRONT_PLOTS.length];
  }

  function ensureRivalOutpost() {
    if (!state.settlements) state.settlements = {};
    const rivalKey = 'rival-syndicate';
    const pl = HOMEFRONT_PLOTS[1]; // North Orchard Outpost (-64, -74)
    if (!state.settlements[rivalKey]) {
      state.settlements[rivalKey] = normalizeSettlement({
        owner: rivalKey,
        plotId: pl.id,
        activePlotId: pl.id,
        name: 'Iron Syndicate Outpost',
        isAiRival: true,
        defenseRating: 82,
        siegeWave: 1,
        food: 65,
        water: 65,
        materials: 160,
        pvpKills: 0,
        unlockedBlueprints: ['truck', 'bike', 'car'],
        unlockedAttachments: ['optic'],
        equippedAttachments: { suppressor: false, ext_mag: false, optic: true },
        fieldPack: emptyFieldPack(),
        stash: { materials: 140, food: 50, water: 50, medkits: 2, bandages: 4, ammo: 80, shells: 4 },
        survivors: [
          { id: 'rs-1', name: 'Raider Vance', trait: 'Sharpshooter', role: 'guard', hp: 100, x: pl.x + 5, z: pl.z - 4 },
          { id: 'rs-2', name: 'Sapper Kade',  trait: 'Quartermaster', role: 'guard', hp: 100, x: pl.x - 5, z: pl.z + 3 },
        ],
      });
    } else {
      state.settlements[rivalKey].plotId = pl.id;
      state.settlements[rivalKey].activePlotId = pl.id;
      state.settlements[rivalKey].isAiRival = true;
    }
    const hasRivalForts = (state.fortifications || []).some(f => f.ownerKey === rivalKey);
    if (!hasRivalForts && state.fortifications.length <= MAX_FORTIFICATIONS - 5) {
      const seeds = [
        { id: 'rf-gate-1',  type: 'gate',    tier: 1, x: pl.x,     z: pl.z + 11, rotY: 0,          open: false },
        { id: 'rf-wall-1',  type: 'sandbag', tier: 1, x: pl.x - 6, z: pl.z + 11, rotY: 0 },
        { id: 'rf-wall-2',  type: 'sandbag', tier: 2, x: pl.x + 6, z: pl.z + 11, rotY: 0 },
        { id: 'rf-wall-3',  type: 'sandbag', tier: 1, x: pl.x - 10, z: pl.z + 4, rotY: Math.PI / 2 },
        { id: 'rf-turret-1', type: 'turret', tier: 1, x: pl.x + 5, z: pl.z + 5,  rotY: 0, ammo: 60 },
      ];
      for (const s of seeds) {
        const hp = Math.round((FORT_HP[s.type] || 260) * FORT_TIER_MULT[s.tier || 1]);
        state.fortifications.push({
          ...s,
          hp,
          maxHp: hp,
          owner: 'Iron Syndicate',
          ownerKey: rivalKey,
          plotId: pl.id,
          builtAt: Date.now(),
        });
      }
    }
  }

  function normalizeSettlementOwner(ownerKey) {
    return String(ownerKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
  }

  function getSettlement(ownerKey = 'default') {
    const key = normalizeSettlementOwner(ownerKey);
    if (!state.settlements) state.settlements = {};
    if (!state.settlements[key]) {
      const pl = pickPlotForOwner(key);
      const isDefault = key === 'default';
      state.settlements[key] = normalizeSettlement({
        owner: key,
        plotId: pl.id,
        activePlotId: pl.id,
        name: isDefault ? 'Homefront Outpost' : (pl.name),
        defenseRating: 35,
        siegeWave: 1,
        food: 85,
        water: 85,
        materials: 225,
        pvpKills: 0,
        unlockedBlueprints: ['truck', 'bike'],
        unlockedAttachments: [],
        equippedAttachments: { suppressor: false, ext_mag: false, optic: false },
        fieldPack: emptyFieldPack(),
        stash: { materials: 120, food: 40, water: 40, medkits: 2, bandages: 4, ammo: 60, shells: 4 },
        survivors: [
          { id: 's-1', name: 'Sgt. Miller',  trait: 'Sharpshooter', role: 'guard',     hp: 100, x: pl.x + 8, z: pl.z - 3 },
          { id: 's-2', name: 'Nurse Elena',  trait: 'Field Medic',  role: 'medic',     hp: 100, x: pl.x + 1, z: pl.z + 6 },
          { id: 's-3', name: 'Eng. Briggs',  trait: 'Scavenger',    role: 'scavenger', hp: 100, x: pl.x - 3, z: pl.z - 2 },
        ],
      });
      scheduleSave();
    }
    return normalizeSettlement(state.settlements[key]);
  }


  function findPlot(plotId) {
    return HOMEFRONT_PLOTS.find(p => p.id === plotId) || null;
  }

  function isPlotOccupied(plotId, ignoreOwnerKey = null) {
    for (const st of Object.values(state.settlements || {})) {
      if (!st || st.owner === ignoreOwnerKey) continue;
      if (st.activePlotId === plotId) return true;
    }
    return false;
  }

  function findFirstOpenPlot(preferredPlotId = null, ignoreOwnerKey = null) {
    if (preferredPlotId) {
      const pref = findPlot(preferredPlotId);
      if (pref && !isPlotOccupied(pref.id, ignoreOwnerKey)) return pref;
    }
    for (const pl of HOMEFRONT_PLOTS) {
      if (!isPlotOccupied(pl.id, ignoreOwnerKey)) return pl;
    }
    return HOMEFRONT_PLOTS[0];
  }

  function savePlotFortsToAccount(ownerKey) {
    const st = getSettlement(ownerKey);
    const pl = findPlot(st.activePlotId || st.plotId);
    if (!pl) return [];
    const owned = state.fortifications.filter(f => (f.ownerKey || f.owner) === st.owner && f.plotId === pl.id);
    const localList = owned.map(f => {
      const loc = worldToPlotLocal(pl, f.x, f.z, f.rotY || 0);
      return {
        type: f.type,
        tier: f.tier || 1,
        dx: loc.dx,
        dz: loc.dz,
        localYaw: loc.localYaw,
        hp: f.hp,
        maxHp: f.maxHp,
        ammo: f.ammo,
        open: !!f.open,
        workshop: !!f.workshop,
        paid: typeof f.paid === 'number' ? f.paid : undefined,
      };
    });
    st.savedForts = localList;
    scheduleSave();
    return localList;
  }

  function materializeSavedFortsOnPlot(ownerKey, plot) {
    const st = getSettlement(ownerKey);
    // Clear any stale forts already tagged for this owner on this plot
    state.fortifications = state.fortifications.filter(f => !((f.ownerKey || f.owner) === st.owner && f.plotId === plot.id));
    const templates = Array.isArray(st.savedForts) ? st.savedForts : PRESET_STARTER_FORTS;
    const spawned = [];
    for (const tpl of templates) {
      if (state.fortifications.length >= MAX_FORTIFICATIONS) break;
      const pos = plotLocalToWorld(plot, tpl.dx, tpl.dz, tpl.localYaw || 0);
      const tier = tpl.tier || 1;
      const maxHp = tpl.maxHp || Math.round((FORT_HP[tpl.type] || 260) * FORT_TIER_MULT[tier]);
      const fort = {
        id: 'f-' + (fortSeq++) + '-' + crypto.randomBytes(2).toString('hex'),
        type: tpl.type,
        tier,
        x: pos.x,
        z: pos.z,
        rotY: pos.rotY,
        hp: typeof tpl.hp === 'number' ? clamp(tpl.hp, 1, maxHp) : maxHp,
        maxHp,
        owner: st.owner,
        ownerKey: st.owner,
        plotId: plot.id,
        builtAt: Date.now(),
      };
      if (tpl.type === 'turret') fort.ammo = typeof tpl.ammo === 'number' ? tpl.ammo : 60;
      if (tpl.type === 'gate') fort.open = !!tpl.open;
      if (tpl.workshop) fort.workshop = true;
      if (typeof tpl.paid === 'number') fort.paid = tpl.paid;
      state.fortifications.push(fort);
      spawned.push(fort);
    }
    // Position survivors around the newly claimed plot
    const offsets = [[8, -3], [1, 6], [-3, -2], [5, 5], [-6, 2]];
    (st.survivors || []).forEach((sv, idx) => {
      const [odx, odz] = offsets[idx % offsets.length];
      const wpos = plotLocalToWorld(plot, odx, odz, 0);
      sv.x = wpos.x;
      sv.z = wpos.z;
    });
    if (!Array.isArray(st.savedForts)) {
      st.savedForts = PRESET_STARTER_FORTS.map(t => ({ ...t }));
    }
    scheduleSave();
    return spawned;
  }

  function claimPlotForOwner(ownerKey, preferredPlotId = null) {
    const st = getSettlement(ownerKey);
    // Already actively holding a plot?
    if (st.activePlotId && findPlot(st.activePlotId)) {
      const pl = findPlot(st.activePlotId);
      const hasForts = state.fortifications.some(f => (f.ownerKey || f.owner) === st.owner && f.plotId === pl.id);
      if (!hasForts) materializeSavedFortsOnPlot(st.owner, pl);
      return { ok: true, plot: pl, settlement: st, reused: true };
    }
    const plot = findFirstOpenPlot(preferredPlotId, st.owner);
    st.activePlotId = plot.id;
    st.plotId = plot.id;
    const spawned = materializeSavedFortsOnPlot(st.owner, plot);
    broadcast({ t: 'plot_claimed', ownerKey: st.owner, plotId: plot.id, plotName: plot.name, fortsAdded: spawned.length });
    return { ok: true, plot, settlement: st, spawned };
  }

  function releasePlotForOwner(ownerKey) {
    const key = String(ownerKey || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (!key || key === 'rival-syndicate' || !state.settlements || !state.settlements[key]) {
      return { ok: false, error: 'not_found' };
    }
    const st = normalizeSettlement(state.settlements[key]);
    const oldPlotId = st.activePlotId;
    if (!oldPlotId) return { ok: true, releasedPlotId: null, savedForts: st.savedForts || [] };
    const savedForts = savePlotFortsToAccount(key);
    const removedIds = [];
    state.fortifications = state.fortifications.filter(f => {
      const match = (f.ownerKey || f.owner) === key && f.plotId === oldPlotId;
      if (match) removedIds.push(f.id);
      return !match;
    });
    st.activePlotId = null;
    scheduleSave();
    broadcast({ t: 'plot_vacated', ownerKey: key, plotId: oldPlotId, removedFortIds: removedIds });
    return { ok: true, releasedPlotId: oldPlotId, savedForts };
  }

  function computeDefenseRating(st) {
    const guards = (st.survivors || []).filter(s => s.role === 'guard').length;
    const fortScore = (state.fortifications || []).reduce((acc, f) => {
      const base = f.type === 'turret' ? 14 : f.type === 'gate' ? 8 : 4;
      return acc + base * (f.tier || 1);
    }, 0);
    return Math.min(300, 20 + guards * 15 + fortScore);
  }

  function broadcast(msg, excludeId = null) {
    const raw = JSON.stringify(msg);
    for (const p of players.values()) {
      if (excludeId && p.id === excludeId) continue;
      if (p.ws && p.ws.readyState === 1) {
        try { p.ws.send(raw); } catch {}
      }
    }
  }

  function spawnZombieNear(sector, forcedType = null) {
    if (zombies.size >= MAX_ZOMBIES) return null;
    const zt = forcedType ? (ZOMBIE_TYPES.find(t => t.type === forcedType) || ZOMBIE_TYPES[0]) : pickZombieType();
    const ang = Math.random() * Math.PI * 2;
    const rad = 6 + Math.random() * 18;
    const id = 'z' + (zombieSeq++);
    const z = {
      id,
      type: zt.type,
      x: clamp(sector.x + Math.cos(ang) * rad, -155, 165),
      z: clamp(sector.z + Math.sin(ang) * rad, -110, 110),
      yaw: Math.PI,
      hp: zt.hp,
      maxHp: zt.hp,
      speed: zt.speed,
      dmg: zt.dmg,
      spottedUntil: 0,
    };
    zombies.set(id, z);
    return z;
  }


  // ── Settlement development → infected threat ──
  function settlementPlot(st) {
    return findPlot(st.activePlotId || st.plotId) || HOMEFRONT_PLOTS[0];
  }

  function ownedPlotForts(st) {
    const pl = settlementPlot(st);
    return (state.fortifications || []).filter(f => (f.ownerKey || f.owner) === st.owner && (!f.plotId || f.plotId === pl.id));
  }

  function computeSettlementDev(st) {
    normalizeSettlement(st);
    const tycoonTiers = Object.values(st.tycoonUpgrades || {}).reduce((a, v) => a + (Number(v) || 0), 0);
    const forts = ownedPlotForts(st);
    // The 4 preset starter pieces (gate, 2 sandbags, floodlight) don't count as development.
    const builtForts = forts.filter(f => f.workshop).length;
    const upgradedForts = forts.filter(f => (f.tier || 1) > 1).length;
    const turrets = forts.filter(f => f.type === 'turret').length;
    const extraSurvivors = Math.max(0, (st.survivors || []).length - 3);
    const score = tycoonTiers + builtForts + upgradedForts + turrets + extraSurvivors;
    let devLevel = 0;
    if (score >= 16) devLevel = 5;
    else if (score >= 11) devLevel = 4;
    else if (score >= 7) devLevel = 3;
    else if (score >= 4) devLevel = 2;
    else if (score >= 1) devLevel = 1;
    return { devLevel, score, tycoonTiers, builtForts, turrets, survivors: (st.survivors || []).length };
  }

  function threatFor(st, now = Date.now()) {
    const dev = computeSettlementDev(st);
    const t = THREAT_LEVELS[dev.devLevel];
    const graceUntil = graceUntilByOwner.get(st.owner) || 0;
    return {
      devLevel: dev.devLevel,
      devScore: dev.score,
      threatLabel: t.label,
      speedMult: t.speedMult,
      spawnIntervalMs: t.spawnIntervalMs,
      nearbyCap: t.nearbyCap,
      attackMult: t.attackMult,
      graceUntil,
      graceActive: graceUntil > now,
      graceRemainingMs: Math.max(0, graceUntil - now),
    };
  }

  function activeSettlements() {
    const out = [];
    for (const st of Object.values(state.settlements || {})) {
      if (!st || st.isAiRival || st.owner === 'rival-syndicate') continue;
      if (!st.activePlotId) continue;
      out.push(st);
    }
    return out;
  }

  function pushZombieOutsidePerimeter(z, pl, extra = SAFE_PERIMETER_EXTRA) {
    const R = pl.radius + extra;
    const dx = z.x - pl.x, dz = z.z - pl.z;
    const d = Math.hypot(dx, dz);
    if (d >= R) return false;
    const nx = d < 0.01 ? 1 : dx / d;
    const nz = d < 0.01 ? 0 : dz / d;
    z.x = clamp(pl.x + nx * (R + 0.5), -155, 165);
    z.z = clamp(pl.z + nz * (R + 0.5), -110, 110);
    if (Math.hypot(z.x - pl.x, z.z - pl.z) < R) {
      z.x = clamp(pl.x - nx * (R + 0.5), -155, 165);
      z.z = clamp(pl.z - nz * (R + 0.5), -110, 110);
    }
    return true;
  }

  function keepAwayFromPlotCore(z) {
    for (const st of activeSettlements()) {
      const pl = settlementPlot(st);
      pushZombieOutsidePerimeter(z, pl, 14);
    }
  }

  // ── Survivor anchoring + role tasks ──
  const SURVIVOR_HOME_OFFSETS = [[8, -3], [1, 6], [-3, -2], [5, 5], [-6, 2], [-7, -6], [3, 8], [7, 7]];

  function anchorSurvivorsToPlot(st) {
    const pl = settlementPlot(st);
    let moved = false;
    (st.survivors || []).forEach((sv, idx) => {
      const far = !Number.isFinite(sv.x) || !Number.isFinite(sv.z) || dist2(sv.x, sv.z, pl.x, pl.z) > (pl.radius + 1) * (pl.radius + 1);
      if (sv.plotId !== pl.id || far) {
        const [odx, odz] = SURVIVOR_HOME_OFFSETS[idx % SURVIVOR_HOME_OFFSETS.length];
        const w = plotLocalToWorld(pl, odx, odz, 0);
        sv.x = w.x; sv.z = w.z;
        sv.plotId = pl.id;
        sv.wp = 0;
        sv.phase = 'go';
        moved = true;
      }
      if (!sv.activity) sv.activity = SURVIVOR_ROLE_ACTIVITY[sv.role] || 'On Duty';
      if (typeof sv.yaw !== 'number') sv.yaw = 0;
    });
    return moved;
  }

  function beginSpawnGrace(ownerKey, now = Date.now()) {
    const key = normalizeSettlementOwner(ownerKey);
    if (key === 'rival-syndicate') return null;
    const st = getSettlement(key);
    const pl = settlementPlot(st);
    graceUntilByOwner.set(key, now + SPAWN_GRACE_MS);
    let pushed = 0;
    for (const z of zombies.values()) if (pushZombieOutsidePerimeter(z, pl)) pushed++;
    anchorSurvivorsToPlot(st);
    return { plot: pl, pushed, graceUntil: now + SPAWN_GRACE_MS };
  }

  function pushFx(fx) {
    survivorFx.push({ seq: survivorFxSeq++, ...fx });
    if (survivorFx.length > 40) survivorFx.splice(0, survivorFx.length - 40);
  }

  function stepSurvivor(sv, tx, tz, speed, dt) {
    const dx = tx - sv.x, dz = tz - sv.z;
    const d = Math.hypot(dx, dz);
    if (d <= 0.45) { sv.moving = false; return true; }
    const step = Math.min(d, speed * dt);
    sv.x += (dx / d) * step;
    sv.z += (dz / d) * step;
    sv.yaw = +Math.atan2(dx, dz).toFixed(2);
    sv.moving = d - step > 0.45;
    return d - step <= 0.45;
  }

  function clampSurvivorToPlot(sv, pl) {
    const dx = sv.x - pl.x, dz = sv.z - pl.z;
    const d = Math.hypot(dx, dz);
    const maxR = pl.radius - 1.6;
    if (d > maxR) {
      sv.x = pl.x + (dx / d) * maxR;
      sv.z = pl.z + (dz / d) * maxR;
    }
    sv.x = +sv.x.toFixed(2);
    sv.z = +sv.z.toFixed(2);
  }

  function nearestZombieTo(x, z, range) {
    let best = null, bestD2 = range * range;
    for (const zz of zombies.values()) {
      const d2 = dist2(x, z, zz.x, zz.z);
      if (d2 < bestD2) { bestD2 = d2; best = zz; }
    }
    return best;
  }

  function survivorDamageZombie(sv, st, z, dmg, kind) {
    z.hp -= dmg;
    let killed = false;
    if (z.hp <= 0) {
      killed = true;
      zombies.delete(z.id);
      state.kills += 1;
      scheduleSave();
    }
    sv.yaw = +Math.atan2(z.x - sv.x, z.z - sv.z).toFixed(2);
    pushFx({ kind, owner: st.owner, sid: sv.id, x: sv.x, z: sv.z, tx: +z.x.toFixed(1), tz: +z.z.toFixed(1), zid: z.id, dmg, killed, hp: Math.max(0, z.hp) });
  }

  function dwell(sv, now, ms) {
    if (!sv.workUntil) { sv.workUntil = now + ms; return false; }
    if (now >= sv.workUntil) { sv.workUntil = 0; return true; }
    return false;
  }

  function tickSurvivors(now, dt) {
    for (const st of activeSettlements()) {
      anchorSurvivorsToPlot(st);
      const pl = settlementPlot(st);
      const W = (dx, dz) => plotLocalToWorld(pl, dx, dz, 0);
      const ownerPlayers = [...players.values()].filter(p => p.ownerKey === st.owner);
      for (const sv of st.survivors || []) {
        if (sv.roleKey !== sv.role) {
          sv.roleKey = sv.role;
          sv.wp = 0;
          sv.phase = 'go';
          sv.carrying = false;
          sv.workUntil = 0;
          sv.activity = SURVIVOR_ROLE_ACTIVITY[sv.role] || 'On Duty';
        }
        sv.nextShotAt = sv.nextShotAt || 0;
        const role = sv.role;
        if (role === 'guard') {
          const target = nearestZombieTo(sv.x, sv.z, 30);
          const posts = [[0, 13.5], [12.5, 5], [12.5, -6], [0, -13.5], [-12.5, -6], [-12.5, 5]];
          if (target) {
            sv.activity = 'Engaging Infected';
            sv.yaw = +Math.atan2(target.x - sv.x, target.z - sv.z).toFixed(2);
            sv.moving = false;
            if (now >= sv.nextShotAt) {
              sv.nextShotAt = now + 1500;
              survivorDamageZombie(sv, st, target, 14, 'guard_fire');
            }
          } else {
            sv.activity = 'Patrolling';
            const [dx, dz] = posts[(sv.wp || 0) % posts.length];
            const t = W(dx, dz);
            if (stepSurvivor(sv, t.x, t.z, 1.7, dt)) sv.wp = ((sv.wp || 0) + 1) % posts.length;
          }
        } else if (role === 'medic') {
          const hurt = ownerPlayers.find(p => !p.downed && ((typeof p.hp === 'number' && p.hp < 92) || p.bleeding)
            && dist2(p.x, p.z, pl.x, pl.z) <= (pl.radius + 10) * (pl.radius + 10));
          if (hurt) {
            sv.activity = 'Treating Wounded';
            const arrived = stepSurvivor(sv, hurt.x, hurt.z, 2.6, dt);
            if ((arrived || dist2(sv.x, sv.z, hurt.x, hurt.z) < 12) && now >= (sv.nextHealAt || 0)) {
              sv.nextHealAt = now + 2000;
              hurt.hp = Math.min(100, (hurt.hp || 0) + 6);
              hurt.bleeding = false;
              pushFx({ kind: 'medic_heal', owner: st.owner, sid: sv.id, pid: hurt.id, x: sv.x, z: sv.z, heal: 6, hp: hurt.hp });
            }
          } else {
            const posts = [[TYCOON_PADS.medbay.dx - 1.6, TYCOON_PADS.medbay.dz + 1.8], [3.2, 2.4]];
            const [dx, dz] = posts[(sv.wp || 0) % posts.length];
            const t = W(dx, dz);
            sv.activity = 'Tending Med Bay';
            if (stepSurvivor(sv, t.x, t.z, 1.3, dt) && dwell(sv, now, 3500)) sv.wp = ((sv.wp || 0) + 1) % posts.length;
          }
        } else if (role === 'scavenger') {
          const nodes = [[13.5, -8], [-13, 9.5]];
          const bin = [TYCOON_COLLECTOR.dx - 1.5, TYCOON_COLLECTOR.dz + 1.6];
          if (sv.phase !== 'return') sv.phase = 'collect';
          if (sv.phase === 'collect') {
            const [dx, dz] = nodes[(sv.wp || 0) % nodes.length];
            const t = W(dx, dz);
            sv.activity = 'Searching Scrap';
            sv.carrying = false;
            if (stepSurvivor(sv, t.x, t.z, 1.6, dt) && dwell(sv, now, 2500)) { sv.phase = 'return'; sv.carrying = true; }
          } else {
            const t = W(bin[0], bin[1]);
            sv.activity = 'Hauling Scrap';
            sv.carrying = true;
            if (stepSurvivor(sv, t.x, t.z, 1.5, dt)) {
              const gain = 3;
              st.stash.materials = Math.min(999, (st.stash.materials || 0) + gain);
              state.stockpiles.frontMaterials = Math.min(999, (state.stockpiles.frontMaterials || 0) + gain);
              sv.carrying = false;
              sv.phase = 'collect';
              sv.wp = ((sv.wp || 0) + 1) % nodes.length;
              sv.activity = 'Depositing Scrap';
              pushFx({ kind: 'scav_deposit', owner: st.owner, sid: sv.id, x: sv.x, z: sv.z, mat: gain });
              scheduleSave();
            }
          }
        } else if (role === 'crafter') {
          const damaged = ownedPlotForts(st).filter(f => f.hp < f.maxHp).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
          if (damaged) {
            sv.activity = damaged.type === 'gate' ? 'Repairing Gate' : 'Repairing Wall';
            if (stepSurvivor(sv, damaged.x, damaged.z, 1.7, dt) || dist2(sv.x, sv.z, damaged.x, damaged.z) < 6) {
              sv.moving = false;
              sv.yaw = +Math.atan2(damaged.x - sv.x, damaged.z - sv.z).toFixed(2);
              if (now >= (sv.nextRepairAt || 0)) {
                sv.nextRepairAt = now + 2000;
                damaged.hp = Math.min(damaged.maxHp, damaged.hp + 18);
                pushFx({ kind: 'crafter_repair', owner: st.owner, sid: sv.id, x: sv.x, z: sv.z, fortId: damaged.id, fx: damaged.x, fz: damaged.z, hp: damaged.hp, maxHp: damaged.maxHp });
              }
            }
          } else {
            const posts = [[TYCOON_PADS.armory.dx, TYCOON_PADS.armory.dz + 2.0], [TYCOON_PADS.armory.dx + 3.2, TYCOON_PADS.armory.dz + 3.4]];
            const [dx, dz] = posts[(sv.wp || 0) % posts.length];
            const t = W(dx, dz);
            sv.activity = 'Working Armory';
            if (stepSurvivor(sv, t.x, t.z, 1.2, dt) && dwell(sv, now, 4000)) {
              sv.wp = ((sv.wp || 0) + 1) % posts.length;
              st.stash.ammo = Math.min(999, (st.stash.ammo || 0) + 2);
            }
          }
        } else if (role === 'artillery') {
          const post = W(TYCOON_PADS.watchtower.dx - 2.2, TYCOON_PADS.watchtower.dz + 1.2);
          const arrived = stepSurvivor(sv, post.x, post.z, 1.6, dt);
          const target = nearestZombieTo(pl.x, pl.z, pl.radius + 34);
          if (target) {
            sv.yaw = +Math.atan2(target.x - sv.x, target.z - sv.z).toFixed(2);
            sv.activity = 'Firing Support';
            if (arrived && now >= sv.nextShotAt) {
              sv.nextShotAt = now + 3800;
              survivorDamageZombie(sv, st, target, 46, 'gunner_fire');
            }
          } else {
            sv.activity = 'Manning Watchtower';
          }
        } else {
          sv.activity = 'On Duty';
        }
        clampSurvivorToPlot(sv, pl);
      }
    }
  }

  function spawnThreatZombie(now) {
    const online = new Set([...players.values()].map(p => p.ownerKey));
    for (const st of activeSettlements()) {
      if (!online.has(st.owner)) continue;
      const th = threatFor(st, now);
      const pl = settlementPlot(st);
      let credit = (spawnCreditByOwner.get(st.owner) || 0) + 500 / th.spawnIntervalMs;
      if (th.graceActive) credit -= (500 / th.spawnIntervalMs) * (1 - GRACE_SPAWN_FACTOR);
      const nearR = pl.radius + 48;
      const nearby = [...zombies.values()].filter(z => dist2(z.x, z.z, pl.x, pl.z) <= nearR * nearR).length;
      const cap = th.graceActive ? Math.min(th.nearbyCap, 3) : th.nearbyCap;
      if (credit >= 1) {
        if (nearby < cap && zombies.size < MAX_ZOMBIES) {
          const ang = Math.random() * Math.PI * 2;
          const rad = pl.radius + SAFE_PERIMETER_EXTRA + 4 + Math.random() * 10;
          const z = spawnZombieNear({ x: pl.x + Math.cos(ang) * rad, z: pl.z + Math.sin(ang) * rad });
          if (z) {
            pushZombieOutsidePerimeter(z, pl, th.graceActive ? SAFE_PERIMETER_EXTRA : 12);
            keepAwayFromPlotCore(z);
          }
          credit -= 1;
        } else {
          credit = 1;
        }
      }
      spawnCreditByOwner.set(st.owner, Math.max(0, credit));
    }
  }

  function seedInitialZombies() {
    const contested = state.sectors.filter(s => s.owner !== 'human');
    const targets = contested.length ? contested : [state.sectors[3], state.sectors[4]];
    for (let i = 0; i < 16; i++) {
      const z = spawnZombieNear(targets[i % targets.length]);
      if (z) keepAwayFromPlotCore(z);
    }
  }
  let lastTycoonSupplyAt = 0;
  let lastTycoonBroadcastAt = 0;

  function accrueTycoonCollectors(now = Date.now()) {
    for (const st of Object.values(state.settlements || {})) {
      if (!st) continue;
      normalizeSettlement(st);
      const tier = st.tycoonUpgrades.extractor || 0;
      if (!st.tycoonCollectorAt) { st.tycoonCollectorAt = now; continue; }
      const last = st.tycoonCollectorAt;
      const dt = Math.max(0, (now - last) / 1000);
      st.tycoonCollectorAt = now;
      if (tier <= 0 || dt <= 0) continue;
      const gen = st.tycoonUpgrades.generator || 0;
      const rate = TYCOON_EXTRACT_RATE[tier] * (1 + 0.2 * gen);
      const before = st.tycoonCollector || 0;
      st.tycoonCollector = Math.min(TYCOON_COLLECTOR_CAP, before + rate * dt);
      if (Math.floor(st.tycoonCollector) !== Math.floor(before)) scheduleSave();
    }
  }

  function ownerPlot(ownerKey) {
    const st = getSettlement(ownerKey);
    if ((!st.activePlotId || !findPlot(st.activePlotId)) && st.owner !== 'rival-syndicate') claimPlotForOwner(st.owner);
    return { st, pl: findPlot(st.activePlotId) };
  }

  function tycoonSnapshot(st) {
    return { tycoonUpgrades: { ...st.tycoonUpgrades }, tycoonCollector: Math.floor(st.tycoonCollector || 0) };
  }

  function applyTycoonWorkshopAction(type, action, actor, now) {
    const key = normalizeSettlementOwner(action.owner || action.ownerKey || actor);
    const { st, pl } = ownerPlot(key);
    if (!pl) return { ok: false, error: 'no_plot' };
    accrueTycoonCollectors(now);
    const mats = () => state.stockpiles.frontMaterials;

    if (type === 'tycoon_buy') {
      const pad = String(action.pad || '');
      const def = TYCOON_PADS[pad];
      if (!def) return { ok: false, error: 'invalid_pad' };
      const tier = st.tycoonUpgrades[pad] || 0;
      if (tier >= TYCOON_MAX_TIER) return { ok: false, error: 'max_tier', pad, tier };
      const cost = def.costs[tier];
      if (mats() < cost) return { ok: false, error: 'insufficient_materials', needed: cost, have: mats(), pad };
      state.stockpiles.frontMaterials -= cost;
      st.tycoonUpgrades[pad] = tier + 1;
      scheduleSave();
      broadcast({ t: 'tycoon_update', ownerKey: st.owner, ...tycoonSnapshot(st), stockpiles: state.stockpiles });
      return { ok: true, pad, tier: tier + 1, cost, name: def.name, stockpiles: state.stockpiles, settlement: st, ...tycoonSnapshot(st) };
    }

    if (type === 'tycoon_collect') {
      const amount = Math.floor(st.tycoonCollector || 0);
      if ((st.tycoonUpgrades.extractor || 0) <= 0) return { ok: false, error: 'extractor_not_built' };
      if (amount <= 0) return { ok: false, error: 'collector_empty', collected: 0 };
      st.tycoonCollector = +((st.tycoonCollector || 0) - amount).toFixed(2);
      state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + amount);
      scheduleSave();
      broadcast({ t: 'tycoon_update', ownerKey: st.owner, ...tycoonSnapshot(st), stockpiles: state.stockpiles });
      return { ok: true, collected: amount, stockpiles: state.stockpiles, settlement: st, ...tycoonSnapshot(st) };
    }

    const owned = () => state.fortifications.filter(f => (f.ownerKey || f.owner) === st.owner && f.plotId === pl.id);
    const insidePlot = (x, z) => dist2(x, z, pl.x, pl.z) <= (pl.radius - 1.0) * (pl.radius - 1.0);
    const overlaps = (x, z, ftype, ignoreId) => {
      if (ftype === 'floor') return false;
      for (const f of owned()) {
        if (f.id === ignoreId || f.type === 'floor') continue;
        if (dist2(x, z, f.x, f.z) < 1.5 * 1.5) return true;
      }
      for (const d of [...Object.values(TYCOON_PADS), TYCOON_COLLECTOR]) {
        const w = plotLocalToWorld(pl, d.dx, d.dz, 0);
        if (dist2(x, z, w.x, w.z) < 1.8 * 1.8) return true;
      }
      return false;
    };
    const findOwned = (id) => owned().find(f => f.id === String(id || ''));
    const normRot = (v) => +((((Number(v) || 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).toFixed(3);

    if (type === 'workshop_place') {
      const item = String(action.item || action.fortType || '');
      const def = WORKSHOP_ITEMS[item];
      if (!def) return { ok: false, error: 'invalid_item' };
      if (state.fortifications.length >= MAX_FORTIFICATIONS) return { ok: false, error: 'fort_limit' };
      const x = Number(action.x), z = Number(action.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, error: 'bad_position' };
      if (!insidePlot(x, z)) return { ok: false, error: 'out_of_bounds' };
      if (overlaps(x, z, item, null)) return { ok: false, error: 'overlapping' };
      if (mats() < def.cost) return { ok: false, error: 'insufficient_materials', needed: def.cost, have: mats() };
      state.stockpiles.frontMaterials -= def.cost;
      const fort = {
        id: 'w-' + (fortSeq++) + '-' + crypto.randomBytes(2).toString('hex'),
        type: item,
        tier: 1,
        x: +x.toFixed(2),
        z: +z.toFixed(2),
        rotY: normRot(action.rotY),
        hp: def.hp,
        maxHp: def.hp,
        owner: st.owner,
        ownerKey: st.owner,
        plotId: pl.id,
        workshop: true,
        paid: def.cost,
        builtAt: now,
      };
      if (item === 'turret') fort.ammo = 60;
      if (item === 'gate') fort.open = false;
      state.fortifications.push(fort);
      savePlotFortsToAccount(st.owner);
      broadcast({ t: 'fort_add', fort, stockpiles: state.stockpiles });
      return { ok: true, fort, cost: def.cost, stockpiles: state.stockpiles };
    }

    if (type === 'workshop_move') {
      const fort = findOwned(action.fortId);
      if (!fort) return { ok: false, error: 'not_found' };
      const x = action.x === undefined ? fort.x : Number(action.x);
      const z = action.z === undefined ? fort.z : Number(action.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, error: 'bad_position' };
      if (!insidePlot(x, z)) return { ok: false, error: 'out_of_bounds' };
      if (overlaps(x, z, fort.type, fort.id)) return { ok: false, error: 'overlapping' };
      fort.x = +x.toFixed(2);
      fort.z = +z.toFixed(2);
      if (action.rotY !== undefined) fort.rotY = normRot(action.rotY);
      savePlotFortsToAccount(st.owner);
      broadcast({ t: 'fort_update', fort });
      return { ok: true, fort };
    }

    if (type === 'workshop_scrap') {
      const fort = findOwned(action.fortId);
      if (!fort) return { ok: false, error: 'not_found' };
      const base = typeof fort.paid === 'number' ? fort.paid : (WORKSHOP_ITEMS[fort.type]?.cost ?? FORT_COSTS[fort.type] ?? 20);
      const tierBonus = ((fort.tier || 1) - 1) * 20;
      const refund = Math.floor((base + tierBonus) * WORKSHOP_REFUND_RATE);
      state.fortifications = state.fortifications.filter(f => f.id !== fort.id);
      state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + refund);
      savePlotFortsToAccount(st.owner);
      broadcast({ t: 'forts_sync', fortifications: state.fortifications, stockpiles: state.stockpiles });
      return { ok: true, removedFortId: fort.id, refund, stockpiles: state.stockpiles };
    }
    return { ok: false, error: 'bad_action' };
  }

  seedInitialZombies();
  ensureRivalOutpost();

  function publicState(ownerKey = 'default') {
    const now = Date.now();
    const st = getSettlement(ownerKey);
    st.defenseRating = computeDefenseRating(st);
    if (!st.isAiRival) anchorSurvivorsToPlot(st);
    const threat = threatFor(st, now);
    return {
      threat,
      warNumber: state.warNumber,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      remainingMs: Math.max(0, state.endsAt - now),
      bloodMoonUntil: state.bloodMoonUntil || 0,
      bloodMoonActive: (state.bloodMoonUntil || 0) > now,
      worldBoss: state.worldBoss && state.worldBoss.active ? { ...state.worldBoss } : null,
      eventFog: {
        active: ((state.bloodMoonUntil || 0) > now) || !!(state.worldBoss && state.worldBoss.active),
        mode: (state.worldBoss && state.worldBoss.active) ? 'boss' : (((state.bloodMoonUntil || 0) > now) ? 'bloodmoon' : 'clear'),
        intensity: ((state.bloodMoonUntil || 0) > now) || !!(state.worldBoss && state.worldBoss.active) ? 1.0 : 0,
      },
      plots: HOMEFRONT_PLOTS.map(pl => {
        const occ = Object.values(state.settlements || {}).find(s => s && s.activePlotId === pl.id);
        return {
          ...pl,
          ownerKey: occ ? occ.owner : null,
          ownerName: occ ? occ.name : 'Unclaimed Plot',
          isAiRival: !!(occ && occ.isAiRival),
          defenseRating: occ ? computeDefenseRating(occ) : 0,
          vaultMaterials: occ ? (occ.stash?.materials || 0) : 0,
          siphonReadyAt: occ ? ((occ.lastSiphonedAt || 0) + VAULT_SIPHON_COOLDOWN_MS) : 0,
        };
      }),
      breachCharges: (state.breachCharges || []).filter(c => !c.detonated),
      kills: state.kills,
      revives: state.revives,
      shellsFired: state.shellsFired,
      cratesDelivered: state.cratesDelivered,
      sectors: state.sectors,
      stockpiles: state.stockpiles,
      truck: state.truck,
      vehicles: state.vehicles || [],
      artillery: state.artillery,
      fortifications: state.fortifications,
      destroyedRoofs: state.destroyedRoofs,
      craters: state.craters,
      settlement: { ...st, devLevel: threat.devLevel, threatLabel: threat.threatLabel, threat },
      survivorsByOwner: activeSettlements().map(o => ({ owner: o.owner, survivors: publicSurvivors(o) })),
      lootBags: state.lootBags || [],
      worldLoot: (state.worldLoot || []).filter(l => !l.takenAt || now - l.takenAt > 90000),
      nests: (state.nests || []).map(n => {
        if (n.destroyedAt && now - n.destroyedAt > 240000) {
          n.hp = n.maxHp; n.destroyedAt = 0; n.alerted = false;
        }
        return {
          id: n.id, name: n.name, poi: n.poi, x: n.x, z: n.z,
          hp: n.hp, maxHp: n.maxHp, blueprintReward: n.blueprintReward,
          attachmentReward: n.attachmentReward || null,
          materialsReward: n.materialsReward, destroyed: !!n.destroyedAt,
        };
      }),
      strandedSurvivors: (state.strandedSurvivors || []).filter(s => !s.rescued),
      history: state.history,
      playersOnline: players.size,
      zombies: [...zombies.values()].map(z => ({
        id: z.id, type: z.type, x: +z.x.toFixed(1), z: +z.z.toFixed(1),
        yaw: +z.yaw.toFixed(2), hp: z.hp, maxHp: z.maxHp, spotted: z.spottedUntil > now,
      })),
    };
  }

  function publicSurvivors(st) {
    return (st.survivors || []).map(sv => ({
      id: sv.id, role: sv.role, x: +Number(sv.x).toFixed(2), z: +Number(sv.z).toFixed(2),
      yaw: +(sv.yaw || 0).toFixed(2), activity: sv.activity || SURVIVOR_ROLE_ACTIVITY[sv.role] || 'On Duty',
      carrying: !!sv.carrying, moving: !!sv.moving,
    }));
  }

  function checkWarRollover(now = Date.now()) {
    const allHuman = state.sectors.every(s => s.capture >= 99);
    const allZombie = state.sectors.every(s => s.capture <= 1);
    const expired = now >= state.endsAt;
    if (!allHuman && !allZombie && !expired) return false;

    const humanSectors = state.sectors.filter(s => s.owner === 'human').length;
    const outcome = allHuman ? 'human_victory' : allZombie ? 'zombie_overrun' : (humanSectors >= 3 ? 'human_hold' : 'stalemate');
    const summary = {
      warNumber: state.warNumber,
      outcome,
      startedAt: state.startedAt,
      endedAt: now,
      kills: state.kills,
      revives: state.revives,
      shellsFired: state.shellsFired,
      cratesDelivered: state.cratesDelivered,
      humanSectors,
    };
    const prevSettlements = state.settlements || {};
    state = createFreshWar(state.warNumber + 1, now, [...(state.history || []), summary].slice(-5));
    state.settlements = prevSettlements; // personal Homefronts carry over across wars!
    zombies.clear();
    seedInitialZombies();
    ensureRivalOutpost();
    scheduleSave();
    broadcast({ t: 'war_roll', summary, war: publicState() });
    return true;
  }


  function spawnWorldBoss(now = Date.now(), forcedType = null) {
    if (state.worldBoss && state.worldBoss.active) return state.worldBoss;
    const tpl = (forcedType && WORLD_BOSS_TEMPLATES.find(b => b.type === forcedType)) || WORLD_BOSS_TEMPLATES[0];
    const boss = {
      id: 'boss-' + crypto.randomBytes(3).toString('hex'),
      type: tpl.type,
      name: tpl.name,
      title: tpl.title,
      x: tpl.x,
      z: tpl.z,
      yaw: Math.PI,
      hp: tpl.maxHp,
      maxHp: tpl.maxHp,
      speed: tpl.speed,
      dmg: tpl.dmg,
      weakpointMult: tpl.weakpointMult,
      materialsReward: tpl.materialsReward,
      active: true,
      spawnedAt: now,
      nextSlamAt: now + 6000,
    };
    state.worldBoss = boss;
    state.lastBossAt = now;
    scheduleSave();
    broadcast({ t: 'boss_spawn', boss });
    return boss;
  }

  // ── Passive workshop building inside the player's own claimed plot ──
  function claimedPlotOf(ownerKey) {
    const st = state.settlements && state.settlements[ownerKey];
    return st && st.activePlotId ? findPlot(st.activePlotId) : null;
  }

  function playerInsideOwnPlot(p) {
    const pl = p && claimedPlotOf(p.ownerKey);
    return !!pl && dist2(p.x, p.z, pl.x, pl.z) <= pl.radius * pl.radius;
  }

  function playerOperatingMode(p) {
    if (p.modeSynced) return p.operating || '';
    if (state.truck && state.truck.driverId === p.id) return 'vehicle';
    if ((state.vehicles || []).some(v => v.driverId === p.id)) return 'vehicle';
    if (state.artillery && state.artillery.gunnerId === p.id) return 'vehicle';
    return p.operating || '';
  }

  function sendBuildingState(p, reason = '') {
    broadcast({ t: 'workshop_state', id: p.id, active: !!p.buildingPassive, seq: p.workshopSeq || 0, reason });
  }

  function dropZombieAggro(p) {
    const pl = claimedPlotOf(p.ownerKey);
    for (const z of zombies.values()) {
      const alertInPlot = pl && z.alertUntil && Number.isFinite(z.alertX) && Number.isFinite(z.alertZ)
        && dist2(z.alertX, z.alertZ, pl.x, pl.z) <= pl.radius * pl.radius;
      if (z.targetId === p.id || alertInPlot) {
        if (z.targetId === p.id) z.targetId = null;
        if (alertInPlot) {
          z.alertUntil = 0;
          delete z.alertX;
          delete z.alertZ;
        }
        if (pl) z.wanderPlotId = pl.id;
      }
    }
  }

  function clearBuildingPassive(p, reason = 'exit') {
    if (!p || !p.buildingPassive) return false;
    p.buildingPassive = false;
    p.buildingPlotId = null;
    sendBuildingState(p, reason);
    return true;
  }

  function refreshBuildingPassive(p) {
    if (!p || !p.buildingPassive) return false;
    const pl = claimedPlotOf(p.ownerKey);
    if (!pl || pl.id !== p.buildingPlotId) { clearBuildingPassive(p, 'plot_changed'); return false; }
    if (!playerInsideOwnPlot(p)) { clearBuildingPassive(p, 'left_plot'); return false; }
    const mode = playerOperatingMode(p);
    if (mode) { clearBuildingPassive(p, mode); return false; }
    if (p.downed || p.hp <= 0) { clearBuildingPassive(p, 'downed'); return false; }
    return true;
  }

  function setWorkshopMode(p, m) {
    if (Number.isFinite(m.seq)) p.workshopSeq = m.seq;
    if (m.active !== true) {
      if (!clearBuildingPassive(p, String(m.reason || 'exit').slice(0, 24))) sendBuildingState(p, 'exit');
      return;
    }
    let error = '';
    if (!playerInsideOwnPlot(p)) error = 'outside_own_plot';
    else if (playerOperatingMode(p)) error = playerOperatingMode(p);
    else if (p.downed || p.hp <= 0) error = 'downed';
    if (error) {
      p.buildingPassive = false;
      p.buildingPlotId = null;
      sendBuildingState(p, error);
      return;
    }
    p.buildingPassive = true;
    p.buildingPlotId = claimedPlotOf(p.ownerKey).id;
    dropZombieAggro(p);
    sendBuildingState(p, 'enter');
  }

  function applyCombatDamage(p, amount) {
    if (!p) return false;
    if (refreshBuildingPassive(p)) return false;
    p.hp = Math.max(0, (p.hp || 0) - Math.max(0, Number(amount) || 0));
    if (p.hp <= 0) p.downed = true;
    return true;
  }

  const PASSIVE_BLOCKED_ACTIONS = new Set([
    'pvp_hit', 'zombie_hit', 'boss_hit', 'damage_nest', 'fire_artillery',
    'plant_breach', 'siphon_vault', 'noise_alert',
  ]);

  function detonateBreachCharge(charge, now = Date.now()) {
    if (!charge || charge.detonated) return null;
    charge.detonated = true;
    const idx = state.fortifications.findIndex(f => f.id === charge.fortId);
    let destroyed = false;
    let remainingHp = 0;
    let tier = 1;
    if (idx >= 0) {
      const fort = state.fortifications[idx];
      tier = fort.tier || 1;
      // Tier 1 breaches in 1 charge, Tier 2 in 2 charges, Tier 3 in 3 charges!
      const frac = tier === 1 ? 1.05 : (tier === 2 ? 0.55 : 0.36);
      const dmg = Math.ceil((fort.maxHp || 260) * frac);
      fort.hp -= dmg;
      if (fort.hp <= 0) {
        destroyed = true;
        state.fortifications.splice(idx, 1);
        state.craters.push({ x: +fort.x.toFixed(1), z: +fort.z.toFixed(1), r: 3.4 });
        if (state.craters.length > MAX_CRATERS) state.craters.shift();
        broadcast({ t: 'fort_del', id: fort.id });
      } else {
        remainingHp = fort.hp;
        broadcast({ t: 'fort_update', fort, stockpiles: state.stockpiles });
      }
    }
    scheduleSave();
    const ev = {
      t: 'breach_detonated',
      chargeId: charge.id,
      fortId: charge.fortId,
      plotId: charge.plotId,
      targetOwner: charge.targetOwner,
      destroyed,
      remainingHp,
      tier,
      x: charge.x,
      z: charge.z,
    };
    broadcast(ev);
    return ev;
  }

  function applyAction(action, actor = 'soldier', now = Date.now(), sender = null) {
    if (!action || typeof action !== 'object') return { ok: false, error: 'bad_action' };
    const type = String(action.type || '');

    if (PASSIVE_BLOCKED_ACTIONS.has(type)) {
      let acting = sender;
      if (!acting) {
        const owner = action.owner || actor;
        acting = [...players.values()].find(p => refreshBuildingPassive(p)
          && (p.ownerKey === owner || (!action.owner && p.name === actor))) || null;
      }
      if (acting && refreshBuildingPassive(acting)) {
        clearBuildingPassive(acting, 'combat');
        return { ok: false, error: 'building_passive' };
      }
    }

    if (type === 'build') {
      const ftype = String(action.fortType || '');
      const cost = FORT_COSTS[ftype];
      if (!cost) return { ok: false, error: 'invalid_fort_type' };
      if (state.fortifications.length >= MAX_FORTIFICATIONS) return { ok: false, error: 'fort_limit' };
      const x = clamp(Number(action.x) || 0, -160, 160);
      const z = clamp(Number(action.z) || 0, -110, 110);
      const rotY = Number(action.rotY) || 0;
      if (state.stockpiles.frontMaterials < cost) return { ok: false, error: 'insufficient_materials', needed: cost, have: state.stockpiles.frontMaterials };
      state.stockpiles.frontMaterials -= cost;
      const fort = {
        id: 'f-' + (fortSeq++) + '-' + crypto.randomBytes(2).toString('hex'),
        type: ftype,
        tier: 1,
        x: +x.toFixed(2),
        z: +z.toFixed(2),
        rotY: +rotY.toFixed(3),
        hp: FORT_HP[ftype],
        maxHp: FORT_HP[ftype],
        owner: String(action.owner || actor).slice(0, 24),
        ownerKey: String(action.ownerKey || action.owner || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default',
        plotId: (() => {
          const stOwn = getSettlement(action.ownerKey || action.owner || 'default');
          const nearPlot = HOMEFRONT_PLOTS.find(pl => dist2(x, z, pl.x, pl.z) <= (pl.radius + 6) * (pl.radius + 6));
          return nearPlot ? nearPlot.id : (stOwn.plotId || 'plot-1');
        })(),
        builtAt: now,
      };
      if (ftype === 'turret') fort.ammo = 60;
      if (ftype === 'gate') fort.open = false;
      state.fortifications.push(fort);
      if (fort.ownerKey && fort.ownerKey !== 'rival-syndicate') savePlotFortsToAccount(fort.ownerKey);
      scheduleSave();
      broadcast({ t: 'fort_add', fort, stockpiles: state.stockpiles });
      return { ok: true, fort, stockpiles: state.stockpiles };
    }

    if (type === 'upgrade_fort') {
      const fid = String(action.fortId || '');
      const fort = state.fortifications.find(f => f.id === fid);
      if (!fort) return { ok: false, error: 'not_found' };
      fort.tier = fort.tier || 1;
      // Repair first if damaged
      if (fort.hp < fort.maxHp) {
        if (state.stockpiles.frontMaterials < FORT_REPAIR_COST) {
          return { ok: false, error: 'insufficient_materials', needed: FORT_REPAIR_COST, have: state.stockpiles.frontMaterials };
        }
        state.stockpiles.frontMaterials -= FORT_REPAIR_COST;
        fort.hp = Math.min(fort.maxHp, fort.hp + Math.round(fort.maxHp * 0.45));
        if (fort.type === 'turret') fort.ammo = Math.min(90, (fort.ammo || 0) + 30);
        scheduleSave();
        broadcast({ t: 'fort_update', fort, stockpiles: state.stockpiles });
        return { ok: true, mode: 'repair', fort, stockpiles: state.stockpiles };
      }
      if (fort.tier >= 3) return { ok: false, error: 'max_tier', fort };
      const nextTier = fort.tier + 1;
      const cost = FORT_UPGRADE_COSTS[nextTier];
      if (state.stockpiles.frontMaterials < cost) {
        return { ok: false, error: 'insufficient_materials', needed: cost, have: state.stockpiles.frontMaterials };
      }
      state.stockpiles.frontMaterials -= cost;
      fort.tier = nextTier;
      fort.maxHp = Math.round((FORT_HP[fort.type] || 240) * FORT_TIER_MULT[nextTier]);
      fort.hp = fort.maxHp;
      if (fort.ownerKey && fort.ownerKey !== 'rival-syndicate') savePlotFortsToAccount(fort.ownerKey);
      if (fort.type === 'turret') fort.ammo = 90;
      scheduleSave();
      broadcast({ t: 'fort_update', fort, stockpiles: state.stockpiles });
      return { ok: true, mode: 'upgrade', tierName: FORT_TIER_NAMES[nextTier], fort, stockpiles: state.stockpiles };
    }

    if (type === 'toggle_gate') {
      const fid = String(action.fortId || '');
      const fort = state.fortifications.find(f => f.id === fid && f.type === 'gate');
      if (!fort) return { ok: false, error: 'not_found' };
      fort.open = !fort.open;
      scheduleSave();
      broadcast({ t: 'fort_update', fort });
      return { ok: true, open: fort.open, fort };
    }

    if (type === 'load_crate') {
      const kind = action.kind === 'shell' ? 'shell' : 'supply';
      if (state.truck.crates.length >= MAX_TRUCK_CRATES) return { ok: false, error: 'truck_full' };
      if (kind === 'supply') {
        if (state.stockpiles.depotMaterials < 50) return { ok: false, error: 'depot_empty' };
        state.stockpiles.depotMaterials -= 50;
      }
      state.truck.crates.push(kind);
      scheduleSave();
      broadcast({ t: 'truck', truck: state.truck, stockpiles: state.stockpiles });
      return { ok: true, truck: state.truck, stockpiles: state.stockpiles };
    }

    if (type === 'unload_crate') {
      if (!state.truck.crates.length) return { ok: false, error: 'truck_empty' };
      const kind = state.truck.crates.pop();
      scheduleSave();
      broadcast({ t: 'truck', truck: state.truck });
      return { ok: true, kind, truck: state.truck };
    }

    if (type === 'deliver_crate') {
      const kind = action.kind === 'shell' ? 'shell' : 'supply';
      if (kind === 'shell') {
        state.artillery.shells = Math.min(30, state.artillery.shells + 4);
        state.stockpiles.artilleryShells += 4;
      } else {
        state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + 75);
      }
      state.cratesDelivered += 1;
      scheduleSave();
      broadcast({ t: 'stock', stockpiles: state.stockpiles, artillery: state.artillery, cratesDelivered: state.cratesDelivered });
      return { ok: true, stockpiles: state.stockpiles, artillery: state.artillery };
    }

    if (type === 'fire_artillery') {
      if (now - state.artillery.lastFireAt < 1800) return { ok: false, error: 'reloading' };
      if (state.artillery.shells <= 0) return { ok: false, error: 'no_shells' };
      const tx = clamp(Number(action.tx) || 68, -160, 165);
      const tz = clamp(Number(action.tz) || -12, -110, 110);
      const yaw = Number(action.yaw) || state.artillery.yaw;
      const pitch = clamp(Number(action.pitch) || state.artillery.pitch, 0.15, 1.1);
      state.artillery.shells -= 1;
      state.artillery.yaw = +yaw.toFixed(3);
      state.artillery.pitch = +pitch.toFixed(3);
      state.artillery.lastFireAt = now;
      state.shellsFired += 1;

      const blastR = 14;
      let killed = 0;
      for (const [zid, z] of zombies) {
        if (dist2(z.x, z.z, tx, tz) <= blastR * blastR) {
          zombies.delete(zid);
          killed++;
          state.kills++;
        }
      }
      const newlyDestroyed = [];
      for (const roof of DESTRUCTIBLE_ROOFS) {
        if (state.destroyedRoofs.includes(roof.id)) continue;
        if (dist2(roof.x, roof.z, tx, tz) <= (blastR + roof.r) * (blastR + roof.r)) {
          state.destroyedRoofs.push(roof.id);
          newlyDestroyed.push(roof.id);
        }
      }
      const crater = { x: +tx.toFixed(1), z: +tz.toFixed(1), r: 5.5 };
      state.craters.push(crater);
      if (state.craters.length > MAX_CRATERS) state.craters.shift();

      for (const s of state.sectors) {
        if (dist2(s.x, s.z, tx, tz) <= (s.radius + blastR) * (s.radius + blastR)) {
          s.capture = clamp(s.capture + 6 + killed * 2, 0, 100);
          s.owner = ownerForCapture(s.capture);
        }
      }
      scheduleSave();
      broadcast({
        t: 'arty_boom', tx: +tx.toFixed(1), tz: +tz.toFixed(1),
        yaw: state.artillery.yaw, pitch: state.artillery.pitch,
        shells: state.artillery.shells, killed, newlyDestroyed, crater, sectors: state.sectors,
      });
      checkWarRollover(now);
      return { ok: true, tx, tz, killed, newlyDestroyed, shells: state.artillery.shells };
    }

    if (type === 'zombie_hit') {
      const zid = String(action.id || '');
      const dmg = clamp(Number(action.dmg) || 25, 1, 500);
      const z = zombies.get(zid);
      if (!z) return { ok: false, error: 'not_found' };
      z.hp -= dmg;
      let killed = false;
      if (z.hp <= 0) {
        killed = true;
        zombies.delete(zid);
        state.kills += 1;
        for (const s of state.sectors) {
          if (dist2(s.x, s.z, z.x, z.z) <= (s.radius + 12) * (s.radius + 12)) {
            s.capture = clamp(s.capture + 2.5, 0, 100);
            s.owner = ownerForCapture(s.capture);
          }
        }
        scheduleSave();
        checkWarRollover(now);
      }
      broadcast({ t: 'z_hit', id: zid, hp: Math.max(0, z.hp), killed, kills: state.kills });
      return { ok: true, killed, hp: Math.max(0, z.hp) };
    }

    if (type === 'spot_flare') {
      const fx = clamp(Number(action.x) || 0, -165, 165);
      const fz = clamp(Number(action.z) || 0, -110, 110);
      const spotted = [];
      for (const z of zombies.values()) {
        if (dist2(z.x, z.z, fx, fz) <= 45 * 45) { z.spottedUntil = now + 15000; spotted.push(z.id); }
      }
      broadcast({ t: 'flare', x: fx, z: fz, spotted });
      return { ok: true, spotted };
    }

    if (type === 'revive') {
      state.revives += 1;
      const targetId = String(action.targetId || '');
      const tp = players.get(targetId);
      if (tp) { tp.downed = false; tp.hp = 65; }
      scheduleSave();
      broadcast({ t: 'revive', targetId, revives: state.revives, by: actor });
      return { ok: true, revives: state.revives };
    }

    if (type === 'spawn_grace') {
      const key = normalizeSettlementOwner(action.owner || actor);
      const g = beginSpawnGrace(key, now);
      if (!g) return { ok: false, error: 'not_found' };
      const st = getSettlement(key);
      return { ok: true, graceUntil: g.graceUntil, pushed: g.pushed, plot: { id: g.plot.id, x: g.plot.x, z: g.plot.z }, threat: threatFor(st, now), settlement: st };
    }

    if (type === 'recruit_survivor') {
      const st = getSettlement(action.owner || actor);
      const sid = String(action.survivorId || '');
      const stranded = (state.strandedSurvivors || []).find(s => s.id === sid && !s.rescued);
      if (!stranded) return { ok: false, error: 'not_found' };
      if (st.survivors.length >= 8) return { ok: false, error: 'settlement_full' };
      stranded.rescued = true;
      const role = SURVIVOR_ROLES.includes(action.role) ? action.role : 'guard';
      const recruited = {
        id: 's-' + (st.survivors.length + 1) + '-' + crypto.randomBytes(2).toString('hex'),
        name: stranded.name,
        trait: stranded.trait || 'Survivor',
        role,
        hp: 100,
        x: 0,
        z: 0,
      };
      {
        const rpl = settlementPlot(st);
        const rw = plotLocalToWorld(rpl, (Math.random() - 0.5) * 8, 3 + Math.random() * 4, 0);
        recruited.x = rw.x; recruited.z = rw.z; recruited.plotId = rpl.id;
        recruited.activity = SURVIVOR_ROLE_ACTIVITY[role] || 'On Duty';
      }
      st.survivors.push(recruited);
      st.defenseRating = computeDefenseRating(st);
      scheduleSave();
      broadcast({ t: 'survivor_recruited', strandedId: sid, recruited, settlement: st });
      return { ok: true, recruited, settlement: st };
    }

    if (type === 'assign_survivor') {
      const st = getSettlement(action.owner || actor);
      const sid = String(action.survivorId || '');
      const role = String(action.role || 'guard');
      if (!SURVIVOR_ROLES.includes(role)) return { ok: false, error: 'bad_role' };
      const sv = st.survivors.find(s => s.id === sid);
      if (!sv) return { ok: false, error: 'not_found' };
      sv.role = role;
      sv.roleKey = null; // forces the survivor tick to adopt the new role's activity & waypoint immediately
      sv.activity = SURVIVOR_ROLE_ACTIVITY[role] || 'On Duty';
      st.defenseRating = computeDefenseRating(st);
      scheduleSave();
      return { ok: true, survivor: sv, settlement: st };
    }

    if (type === 'scavenge_loot') {
      const st = getSettlement(action.owner || actor);
      const lid = String(action.lootId || '');
      const item = (state.worldLoot || []).find(l => l.id === lid);
      if (!item || (item.takenAt && now - item.takenAt <= 90000)) return { ok: false, error: 'loot_gone' };
      item.takenAt = now;
      const toPack = action.toPack === true;
      if (toPack) {
        const pk = st.fieldPack;
        if (item.kind === 'materials') pk.materials += 40;
        else if (item.kind === 'shells') pk.shells += 3;
        else if (item.kind === 'food') pk.food += 25;
        else if (item.kind === 'water') pk.water += 25;
        else if (item.kind === 'medkit') { pk.medkits += 1; pk.bandages += 1; }
        else if (item.kind === 'ammo') pk.ammo += 35;
        else if (item.kind.startsWith('bp_')) {
          const vType = item.kind.slice(3);
          if (!pk.blueprints.includes(vType) && !st.unlockedBlueprints.includes(vType)) pk.blueprints.push(vType);
        } else if (item.kind.startsWith('att_')) {
          const att = item.kind.slice(4);
          if (ATTACHMENTS.includes(att) && !pk.attachments.includes(att) && !st.unlockedAttachments.includes(att)) {
            pk.attachments.push(att);
          }
        }
      } else {
        // Immediate direct deposit (legacy API callers)
        if (item.kind === 'materials') {
          state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + 40);
          st.materials = Math.min(999, (st.materials || 0) + 40);
        } else if (item.kind === 'shells') {
          state.artillery.shells = Math.min(30, state.artillery.shells + 3);
        } else if (item.kind === 'food') {
          st.food = Math.min(100, st.food + 25);
        } else if (item.kind === 'water') {
          st.water = Math.min(100, st.water + 25);
        } else if (item.kind === 'medkit') {
          st.fieldPack.medkits += 1;
          st.fieldPack.bandages += 1;
        } else if (item.kind.startsWith('bp_')) {
          const vType = item.kind.slice(3);
          if (!st.unlockedBlueprints.includes(vType)) st.unlockedBlueprints.push(vType);
        } else if (item.kind.startsWith('att_')) {
          const att = item.kind.slice(4);
          if (ATTACHMENTS.includes(att) && !st.unlockedAttachments.includes(att)) st.unlockedAttachments.push(att);
        }
      }
      scheduleSave();
      broadcast({ t: 'loot_taken', id: lid, kind: item.kind, stockpiles: state.stockpiles, artillery: state.artillery });
      return { ok: true, kind: item.kind, toPack, stockpiles: state.stockpiles, settlement: st };
    }

    if (type === 'bank_pack') {
      const st = getSettlement(action.owner || actor);
      const pk = st.fieldPack;
      const banked = {
        materials: pk.materials || 0,
        food: pk.food || 0,
        water: pk.water || 0,
        medkits: Math.max(0, (pk.medkits || 0) - 1), // keep 1 emergency medkit in pack if desired? Bank all surplus + keep 1 bandage
        bandages: Math.max(0, (pk.bandages || 0) - 1),
        ammo: pk.ammo || 0,
        shells: pk.shells || 0,
        blueprints: [...(pk.blueprints || [])],
        attachments: [...(pk.attachments || [])],
      };
      // Bank materials, food, water, ammo, shells, blueprints, attachments
      if (banked.materials > 0) {
        st.stash.materials = Math.min(999, (st.stash.materials || 0) + banked.materials);
        state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + banked.materials);
        st.materials = Math.min(999, (st.materials || 0) + banked.materials);
        pk.materials = 0;
      }
      if (banked.food > 0) {
        st.stash.food = Math.min(500, (st.stash.food || 0) + banked.food);
        st.food = Math.min(100, (st.food || 0) + Math.round(banked.food * 0.5));
        pk.food = 0;
      }
      if (banked.water > 0) {
        st.stash.water = Math.min(500, (st.stash.water || 0) + banked.water);
        st.water = Math.min(100, (st.water || 0) + Math.round(banked.water * 0.5));
        pk.water = 0;
      }
      if (banked.ammo > 0) {
        st.stash.ammo = Math.min(999, (st.stash.ammo || 0) + banked.ammo);
        pk.ammo = 0;
      }
      if (banked.shells > 0) {
        st.stash.shells = Math.min(60, (st.stash.shells || 0) + banked.shells);
        state.artillery.shells = Math.min(30, state.artillery.shells + banked.shells);
        pk.shells = 0;
      }
      if (banked.medkits > 0) {
        st.stash.medkits = Math.min(30, (st.stash.medkits || 0) + banked.medkits);
        pk.medkits -= banked.medkits;
      }
      if (banked.bandages > 0) {
        st.stash.bandages = Math.min(40, (st.stash.bandages || 0) + banked.bandages);
        pk.bandages -= banked.bandages;
      }
      for (const bp of banked.blueprints) {
        if (!st.unlockedBlueprints.includes(bp)) st.unlockedBlueprints.push(bp);
      }
      pk.blueprints = [];
      for (const att of banked.attachments) {
        if (ATTACHMENTS.includes(att) && !st.unlockedAttachments.includes(att)) st.unlockedAttachments.push(att);
      }
      pk.attachments = [];
      scheduleSave();
      broadcast({ t: 'stock', stockpiles: state.stockpiles, artillery: state.artillery });
      return { ok: true, banked, settlement: st, stockpiles: state.stockpiles };
    }

    if (type === 'drop_loot_bag') {
      const st = getSettlement(action.owner || actor);
      const pk = st.fieldPack;
      if (!hasFieldPackLoot(pk)) return { ok: true, dropped: false, settlement: st };
      const x = clamp(Number(action.x) || 0, -158, 158);
      const z = clamp(Number(action.z) || 0, -108, 108);
      const bag = {
        id: 'bag-' + crypto.randomBytes(3).toString('hex'),
        owner: st.owner,
        x: +x.toFixed(1),
        z: +z.toFixed(1),
        items: {
          materials: pk.materials || 0,
          food: pk.food || 0,
          water: pk.water || 0,
          medkits: pk.medkits || 0,
          bandages: pk.bandages || 0,
          ammo: pk.ammo || 0,
          shells: pk.shells || 0,
          blueprints: [...(pk.blueprints || [])],
          attachments: [...(pk.attachments || [])],
        },
        droppedAt: now,
      };
      st.fieldPack = { ...emptyFieldPack(), medkits: 0, bandages: 1 };
      state.lootBags.push(bag);
      if (state.lootBags.length > MAX_LOOT_BAGS) state.lootBags.shift();
      scheduleSave();
      broadcast({ t: 'loot_bags', lootBags: state.lootBags });
      return { ok: true, dropped: true, bag, settlement: st, lootBags: state.lootBags };
    }

    if (type === 'pickup_loot_bag') {
      const st = getSettlement(action.owner || actor);
      const bid = String(action.bagId || '');
      const idx = (state.lootBags || []).findIndex(b => b.id === bid);
      if (idx === -1) return { ok: false, error: 'bag_not_found' };
      const [bag] = state.lootBags.splice(idx, 1);
      const pk = st.fieldPack;
      const it = bag.items || {};
      pk.materials += it.materials || 0;
      pk.food += it.food || 0;
      pk.water += it.water || 0;
      pk.medkits += it.medkits || 0;
      pk.bandages += it.bandages || 0;
      pk.ammo += it.ammo || 0;
      pk.shells += it.shells || 0;
      for (const bp of (it.blueprints || [])) {
        if (!pk.blueprints.includes(bp) && !st.unlockedBlueprints.includes(bp)) pk.blueprints.push(bp);
      }
      for (const att of (it.attachments || [])) {
        if (ATTACHMENTS.includes(att) && !pk.attachments.includes(att) && !st.unlockedAttachments.includes(att)) {
          pk.attachments.push(att);
        }
      }
      scheduleSave();
      broadcast({ t: 'loot_bags', lootBags: state.lootBags });
      return { ok: true, items: it, settlement: st, lootBags: state.lootBags };
    }

    if (type === 'toggle_attachment') {
      const st = getSettlement(action.owner || actor);
      const att = String(action.attachment || '');
      if (!ATTACHMENTS.includes(att)) return { ok: false, error: 'invalid_attachment' };
      if (!st.unlockedAttachments.includes(att)) return { ok: false, error: 'not_unlocked' };
      const next = typeof action.equipped === 'boolean' ? action.equipped : !st.equippedAttachments[att];
      st.equippedAttachments[att] = next;
      scheduleSave();
      return { ok: true, attachment: att, equipped: next, settlement: st };
    }

    if (type === 'use_bandage') {
      const st = getSettlement(action.owner || actor);
      const free = action.isMedic === true;
      if (!free) {
        if ((st.fieldPack.bandages || 0) > 0) st.fieldPack.bandages -= 1;
        else if ((st.fieldPack.medkits || 0) > 0) st.fieldPack.medkits -= 1;
        else if ((st.stash.bandages || 0) > 0) st.stash.bandages -= 1;
        else if ((st.stash.medkits || 0) > 0) st.stash.medkits -= 1;
        else return { ok: false, error: 'no_bandages' };
      }
      scheduleSave();
      return { ok: true, healed: 32, curedBleed: true, settlement: st };
    }

    if (type === 'trigger_siege') {
      const st = getSettlement(action.owner || actor);
      st.siegeWave = (st.siegeWave || 1) + 1;
      const bloodMoon = action.bloodMoon !== false;
      if (bloodMoon) state.bloodMoonUntil = now + 90000;
      const spawned = [];
      const count = Math.min(10, 4 + st.siegeWave);
      const waveTypes = ['shambler', 'sprinter', 'shambler', 'brute', 'sprinter', 'breaker'];
      for (let i = 0; i < count; i++) {
        const z = spawnZombieNear({ x: -84, z: (Math.random() - 0.5) * 34 }, waveTypes[i % waveTypes.length]);
        if (z) {
          z.alertX = -110;
          z.alertZ = 0;
          z.alertUntil = now + 60000;
          spawned.push(z);
        }
      }
      scheduleSave();
      broadcast({ t: 'siege_wave', wave: st.siegeWave, count: spawned.length, bloodMoon, bloodMoonUntil: state.bloodMoonUntil });
      return { ok: true, wave: st.siegeWave, spawned: spawned.length, bloodMoon, bloodMoonUntil: state.bloodMoonUntil };
    }

    if (type === 'build_vehicle') {
      const st = getSettlement(action.owner || actor);
      const vType = String(action.vehicleType || '');
      const cost = VEHICLE_COSTS[vType];
      if (cost === undefined || vType === 'truck') return { ok: false, error: 'invalid_vehicle' };
      const tierVeh = (st.tycoonUpgrades && st.tycoonUpgrades.vehicle) || 0;
      const unlocked = [...(st.unlockedBlueprints || ['truck', 'bike'])];
      if (tierVeh >= 1) unlocked.push('bike');
      if (tierVeh >= 2) unlocked.push('car');
      if (tierVeh >= 3) unlocked.push('tank', 'aircraft');
      if (!unlocked.includes(vType)) return { ok: false, error: 'blueprint_locked', vehicleType: vType };
      const vehTier = (st.tycoonUpgrades && st.tycoonUpgrades.vehicle) || 0;
      const finalVehCost = Math.max(0, cost - Math.round(cost * 0.08 * vehTier));
      if (state.stockpiles.frontMaterials < finalVehCost) return { ok: false, error: 'insufficient_materials', needed: finalVehCost, have: state.stockpiles.frontMaterials };
      if (!state.vehicles) state.vehicles = [];
      if (state.vehicles.length >= 10) state.vehicles.shift();
      state.stockpiles.frontMaterials -= finalVehCost;
      st.lastVehicleBuiltAt = now;
      const maxHp = vType === 'tank' ? 500 : vType === 'car' ? 280 : vType === 'aircraft' ? 240 : 140;
      const veh = {
        id: 'v-' + vType + '-' + crypto.randomBytes(2).toString('hex'),
        type: vType,
        x: clamp(Number(action.x) || -106, -158, 158),
        y: Number(action.y) || 0,
        z: clamp(Number(action.z) || -12, -108, 108),
        rotY: Number(action.rotY) || 0,
        hp: maxHp,
        maxHp,
        driverId: null,
        owner: String(actor).slice(0, 24),
      };
      state.vehicles.push(veh);
      scheduleSave();
      broadcast({ t: 'veh_add', vehicle: veh, stockpiles: state.stockpiles });
      return { ok: true, vehicle: veh, stockpiles: state.stockpiles };
    }

    if (type === 'pvp_hit') {
      const targetId = String(action.targetId || '');
      const dmg = clamp(Number(action.dmg) || 25, 1, 200);
      const tp = players.get(targetId);
      if (!tp) return { ok: false, error: 'target_not_found' };
      if (refreshBuildingPassive(tp)) return { ok: false, error: 'target_building_passive' };
      if (tp.x < -98) return { ok: false, error: 'safe_zone' };
      tp.hp = Math.max(0, (tp.hp || 100) - dmg);
      let killed = false;
      if (tp.hp <= 0) {
        killed = true;
        tp.downed = true;
        const st = getSettlement(action.owner || actor);
        st.pvpKills = (st.pvpKills || 0) + 1;
        scheduleSave();
      }
      broadcast({ t: 'pvp_hit', targetId, by: actor, hp: tp.hp, killed });
      return { ok: true, targetId, hp: tp.hp, killed };
    }

    if (type === 'damage_nest') {
      const nestId = String(action.nestId || '');
      const dmg = clamp(Number(action.dmg) || 35, 1, 300);
      const nest = (state.nests || []).find(n => n.id === nestId);
      if (!nest) return { ok: false, error: 'nest_not_found' };
      if (nest.destroyedAt && now - nest.destroyedAt <= 240000) return { ok: false, error: 'already_destroyed' };
      if (nest.destroyedAt) { nest.hp = nest.maxHp; nest.destroyedAt = 0; nest.alerted = false; }

      nest.hp = Math.max(0, nest.hp - dmg);
      let spawnedDefenders = 0;
      if (!nest.alerted) {
        nest.alerted = true;
        for (let i = 0; i < 3; i++) {
          const z = spawnZombieNear({ x: nest.x + (Math.random() - 0.5) * 8, z: nest.z + (Math.random() - 0.5) * 8 });
          if (z) spawnedDefenders++;
        }
      }
      let destroyed = false;
      let reward = null;
      if (nest.hp <= 0) {
        destroyed = true;
        nest.destroyedAt = now;
        const st = getSettlement(action.owner || actor);
        const matBonus = nest.materialsReward || 75;
        state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + matBonus);
        st.materials = Math.min(999, (st.materials || 0) + matBonus);
        const bp = nest.blueprintReward;
        const newlyUnlocked = bp && !st.unlockedBlueprints.includes(bp);
        if (newlyUnlocked) st.unlockedBlueprints.push(bp);
        const att = nest.attachmentReward;
        const newAtt = att && ATTACHMENTS.includes(att) && !st.unlockedAttachments.includes(att);
        if (newAtt) st.unlockedAttachments.push(att);
        reward = { materials: matBonus, blueprint: bp || null, newlyUnlocked: !!newlyUnlocked, attachment: att || null, newAttachment: !!newAtt };
        scheduleSave();
      }
      const pubNest = {
        id: nest.id, name: nest.name, poi: nest.poi, x: nest.x, z: nest.z,
        hp: nest.hp, maxHp: nest.maxHp, blueprintReward: nest.blueprintReward,
        attachmentReward: nest.attachmentReward || null,
        materialsReward: nest.materialsReward, destroyed: !!nest.destroyedAt,
      };
      broadcast({ t: 'nest_update', nest: pubNest, destroyed, reward, stockpiles: state.stockpiles });
      return { ok: true, nest: pubNest, destroyed, spawnedDefenders, reward, stockpiles: state.stockpiles };
    }

    if (type === 'noise_alert') {
      const nx = clamp(Number(action.x) || 0, -165, 165);
      const nz = clamp(Number(action.z) || 0, -115, 115);
      const rad = clamp(Number(action.radius) || 45, 8, 120);
      const r2 = rad * rad;
      let alerted = 0;
      for (const z of zombies.values()) {
        const passiveNoise = [...players.values()].some(p => refreshBuildingPassive(p) && (() => {
          const pl = claimedPlotOf(p.ownerKey);
          return pl && dist2(nx, nz, pl.x, pl.z) <= pl.radius * pl.radius;
        })());
        if (!passiveNoise && dist2(z.x, z.z, nx, nz) <= r2) {
          z.alertX = nx;
          z.alertZ = nz;
          z.alertUntil = now + 10000;
          alerted++;
        }
      }
      return { ok: true, alerted };
    }



    if (type === 'tycoon_buy' || type === 'tycoon_collect' || type === 'workshop_place' || type === 'workshop_move' || type === 'workshop_scrap') {
      return applyTycoonWorkshopAction(type, action, actor, now);
    }

    if (type === 'claim_plot') {
      const key = String(action.owner || actor || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
      return claimPlotForOwner(key, action.plotId || null);
    }

    if (type === 'leave_plot') {
      const key = String(action.owner || actor || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
      return releasePlotForOwner(key);
    }

    if (type === 'spawn_boss') {
      if (state.worldBoss && state.worldBoss.active) {
        return { ok: true, alreadyActive: true, boss: state.worldBoss };
      }
      const boss = spawnWorldBoss(now, action.bossType);
      return { ok: true, boss };
    }

    if (type === 'boss_hit') {
      const boss = state.worldBoss;
      if (!boss || !boss.active) return { ok: false, error: 'no_boss' };
      const rawDmg = clamp(Number(action.damage) || 40, 1, 600);
      const weakpoint = !!action.weakpoint;
      const dmg = Math.round(rawDmg * (weakpoint ? (boss.weakpointMult || 2.2) : 1.0));
      boss.hp = Math.max(0, boss.hp - dmg);
      let defeated = false;
      let rewards = null;
      if (boss.hp <= 0) {
        defeated = true;
        boss.active = false;
        state.kills += 5;
        const st = getSettlement(action.owner || 'default');
        const matBonus = boss.materialsReward || 180;
        st.fieldPack.materials = (st.fieldPack.materials || 0) + matBonus;
        state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + Math.round(matBonus * 0.5));
        const unownedBp = ['bike', 'car', 'tank', 'aircraft'].find(b => !st.unlockedBlueprints.includes(b));
        if (unownedBp) st.unlockedBlueprints.push(unownedBp);
        const unownedAtt = ATTACHMENTS.find(a => !st.unlockedAttachments.includes(a));
        if (unownedAtt) st.unlockedAttachments.push(unownedAtt);
        rewards = {
          materials: matBonus,
          blueprint: unownedBp || null,
          attachment: unownedAtt || null,
        };
        scheduleSave();
        broadcast({ t: 'boss_defeated', bossName: boss.name, killer: actor, rewards, kills: state.kills });
      } else {
        broadcast({ t: 'boss_hp', id: boss.id, hp: boss.hp, maxHp: boss.maxHp, weakpoint });
      }
      return { ok: true, hp: boss.hp, maxHp: boss.maxHp, weakpoint, defeated, rewards };
    }

    if (type === 'plant_breach') {
      const attackerOwner = sender ? sender.ownerKey
        : String(action.owner || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
      const player = sender || [...players.values()].find(p => p.ownerKey === attackerOwner) || null;
      const ownPlot = claimedPlotOf(attackerOwner);
      const checkBreach = f => {
        const err = breachEligibility(f, attackerOwner, ownPlot);
        if (err) return err;
        const owner = f.ownerKey || f.owner;
        if (owner !== 'rival-syndicate' && owner !== 'Iron Syndicate' && !(state.settlements && Object.prototype.hasOwnProperty.call(state.settlements, owner))) {
          return 'not_enemy_structure';
        }
        return null;
      };
      let fort = null;
      if (action.fortId) {
        fort = state.fortifications.find(f => f.id === String(action.fortId));
      } else {
        const px = player ? player.x : Number(action.x), pz = player ? player.z : Number(action.z);
        const yaw = player ? player.yaw : Number(action.yaw);
        let bestD2 = Infinity;
        for (const f of state.fortifications) {
          if (checkBreach(f) || breachPositionError(f, px, pz, yaw, 0.15)) continue;
          const d2 = dist2(px, pz, f.x, f.z);
          if (d2 < bestD2) { bestD2 = d2; fort = f; }
        }
      }
      if (!fort) return { ok: false, error: 'fort_not_found' };
      const breachError = checkBreach(fort);
      if (breachError) return { ok: false, error: breachError };
      if (player) {
        if (playerOperatingMode(player)) return { ok: false, error: 'breach_unavailable' };
        const positionError = breachPositionError(fort, player.x, player.z, player.yaw, 0.15);
        if (positionError) return { ok: false, error: positionError };
      } else if (action.x !== undefined || action.z !== undefined) {
        const positionError = breachPositionError(fort, Number(action.x), Number(action.z), Number(action.yaw), 0.15);
        if (positionError) return { ok: false, error: positionError };
      }
      const targetOwner = fort.ownerKey || fort.owner;
      const charge = {
        id: 'bc-' + crypto.randomBytes(3).toString('hex'),
        fortId: fort.id,
        plotId: fort.plotId || null,
        targetOwner,
        plantedBy: actor,
        attackerOwner,
        x: fort.x,
        z: fort.z,
        plantedAt: now,
        detonateAt: now + BREACH_FUSE_MS,
        detonated: false,
      };
      state.breachCharges.push(charge);
      scheduleSave();
      broadcast({ t: 'breach_planted', charge });
      broadcast({
        t: 'raid_alert',
        kind: 'breach_planted',
        targetOwner,
        plotId: charge.plotId,
        attacker: actor,
        x: fort.x,
        z: fort.z,
      });
      return { ok: true, charge };
    }

    if (type === 'siphon_vault') {
      const attackerOwner = String(action.owner || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
      const plotId = String(action.plotId || '');
      const targetSt = Object.values(state.settlements || {}).find(s => s && s.plotId === plotId);
      if (!targetSt) return { ok: false, error: 'plot_not_found' };
      if (targetSt.owner === attackerOwner) return { ok: false, error: 'cannot_siphon_own' };
      if (now - (targetSt.lastSiphonedAt || 0) < VAULT_SIPHON_COOLDOWN_MS) {
        return { ok: false, error: 'vault_cooldown', readyInMs: VAULT_SIPHON_COOLDOWN_MS - (now - targetSt.lastSiphonedAt) };
      }
      normalizeSettlement(targetSt);
      const raiderSt = getSettlement(attackerOwner);
      const takeMat = Math.max(15, Math.floor((targetSt.stash.materials || 0) * 0.25));
      const takeFood = Math.floor((targetSt.stash.food || 0) * 0.25);
      const takeWater = Math.floor((targetSt.stash.water || 0) * 0.25);
      const takeAmmo = Math.floor((targetSt.stash.ammo || 0) * 0.25);
      targetSt.stash.materials = Math.max(0, (targetSt.stash.materials || 0) - takeMat);
      targetSt.stash.food = Math.max(0, (targetSt.stash.food || 0) - takeFood);
      targetSt.stash.water = Math.max(0, (targetSt.stash.water || 0) - takeWater);
      targetSt.stash.ammo = Math.max(0, (targetSt.stash.ammo || 0) - takeAmmo);
      targetSt.lastSiphonedAt = now;
      raiderSt.fieldPack.materials = (raiderSt.fieldPack.materials || 0) + takeMat;
      raiderSt.fieldPack.food = (raiderSt.fieldPack.food || 0) + takeFood;
      raiderSt.fieldPack.water = (raiderSt.fieldPack.water || 0) + takeWater;
      raiderSt.fieldPack.ammo = (raiderSt.fieldPack.ammo || 0) + takeAmmo;
      const loot = { materials: takeMat, food: takeFood, water: takeWater, ammo: takeAmmo };
      scheduleSave();
      broadcast({
        t: 'raid_alert',
        kind: 'vault_siphoned',
        targetOwner: targetSt.owner,
        plotId,
        attacker: actor,
        loot,
      });
      return { ok: true, loot, targetOwner: targetSt.owner, fieldPack: raiderSt.fieldPack };
    }

    return { ok: false, error: 'unknown_action' };
  }

  function isGraceActiveSafe(ownerKey, now) {
    return (graceUntilByOwner.get(ownerKey) || 0) > now;
  }
  function graceSlow(z, now) {
    for (const p of players.values()) {
      if (!isGraceActiveSafe(p.ownerKey, now)) continue;
      const gst = state.settlements && state.settlements[p.ownerKey];
      if (!gst) continue;
      const gpl = settlementPlot(gst);
      if (dist2(z.x, z.z, gpl.x, gpl.z) < (gpl.radius + 70) * (gpl.radius + 70)) return 0.7;
    }
    return 1;
  }

  function tick(now = Date.now()) {
    checkWarRollover(now);
    for (const p of players.values()) refreshBuildingPassive(p);

    if (state.stockpiles.depotMaterials < 600) {
      state.stockpiles.depotMaterials = Math.min(600, state.stockpiles.depotMaterials + 1);
    }

    const bloodMoon = (state.bloodMoonUntil || 0) > now;
    const targetZombies = bloodMoon ? 26 : 20;
    const onlineOwners = [...new Set([...players.values()].map(p => p.ownerKey))].filter(k => k !== 'rival-syndicate');
    const onlineThreats = onlineOwners.map(k => threatFor(getSettlement(k), now));
    const topThreat = onlineThreats.length ? onlineThreats.reduce((a, b) => (b.devLevel > a.devLevel ? b : a)) : THREAT_LEVELS[0];
    const allInGrace = onlineThreats.length > 0 && onlineThreats.every(t => t.graceActive);
    const ambientCap = Math.min(targetZombies, Math.max(6, topThreat.nearbyCap + 4));
    const ambientChance = Math.min(1, 1400 / topThreat.spawnIntervalMs) * (allInGrace ? GRACE_SPAWN_FACTOR : 1);
    if (players.size > 0 && zombies.size < ambientCap && Math.random() < ambientChance) {
      const spawnSectors = state.sectors.filter(s => s.owner !== 'human');
      const pick = bloodMoon
        ? { x: -84, z: (Math.random() - 0.5) * 32 }
        : (spawnSectors.length ? spawnSectors[Math.floor(Math.random() * spawnSectors.length)] : state.sectors[4]);
      const z = spawnZombieNear(pick);
      if (z) keepAwayFromPlotCore(z);
      if (z && bloodMoon) { z.alertX = -110; z.alertZ = 0; z.alertUntil = now + 35000; }
    }
    if (players.size > 0) spawnThreatZombie(now);

    tickSurvivors(now, 0.5);

    // Periodic settlement production (Garden Plot, Ammo Workbench, Scavenger & Crafter survivors)
    if (now - lastCampTickAt >= 15000) {
      lastCampTickAt = now;
      const gardens = state.fortifications.filter(f => f.type === 'garden').length;
      const benches = state.fortifications.filter(f => f.type === 'workbench').length;
      for (const st of Object.values(state.settlements || {})) {
        normalizeSettlement(st);
        const scavs = st.survivors.filter(s => s.role === 'scavenger').length;
        const crafters = st.survivors.filter(s => s.role === 'crafter').length;
        if (scavs > 0) {
          const gain = scavs * 6;
          st.stash.materials = Math.min(999, (st.stash.materials || 0) + gain);
          state.stockpiles.frontMaterials = Math.min(999, state.stockpiles.frontMaterials + Math.round(gain * 0.5));
        }
        if (gardens > 0 || crafters > 0) {
          st.food = Math.min(100, (st.food || 0) + gardens * 3 + crafters * 2);
          st.water = Math.min(100, (st.water || 0) + gardens * 3 + crafters * 2);
        }
        if (benches > 0 || crafters > 0) {
          st.stash.ammo = Math.min(999, (st.stash.ammo || 0) + benches * 12 + crafters * 8);
          for (const f of state.fortifications) {
            if (f.type === 'turret' && (f.ammo || 0) < 90) f.ammo = Math.min(90, (f.ammo || 0) + 6);
          }
        }
      }
    }

    // Tycoon base production: Scrap Extractor fills the Collector Bin; Armory & Med Bay stock supplies
    accrueTycoonCollectors(now);
    if (now - lastTycoonSupplyAt >= 15000) {
      lastTycoonSupplyAt = now;
      for (const st of Object.values(state.settlements || {})) {
        normalizeSettlement(st);
        const up = st.tycoonUpgrades;
        if (!st.activePlotId) continue;
        if (up.armory > 0) st.stash.ammo = Math.min(999, (st.stash.ammo || 0) + up.armory * 6);
        if (up.medbay > 0) {
          st.stash.bandages = Math.min(99, (st.stash.bandages || 0) + up.medbay);
          st.food = Math.min(100, (st.food || 0) + up.medbay * 2);
          st.water = Math.min(100, (st.water || 0) + up.medbay * 2);
          const pl = findPlot(st.activePlotId);
          if (pl) {
            const mb = plotLocalToWorld(pl, TYCOON_PADS.medbay.dx, TYCOON_PADS.medbay.dz, 0);
            for (const p of players.values()) {
              if (p.ownerKey === st.owner && !p.downed && dist2(p.x, p.z, mb.x, mb.z) <= 25) {
                p.hp = Math.min(100, (p.hp || 100) + 4 * up.medbay);
              }
            }
          }
        }
      }
    }

    if (players.size > 0 && now - lastTycoonBroadcastAt >= 2000) {
      lastTycoonBroadcastAt = now;
      for (const p of players.values()) {
        const st = state.settlements && state.settlements[p.ownerKey];
        if (!st || !st.tycoonUpgrades || !(st.tycoonUpgrades.extractor > 0)) continue;
        try {
          p.ws.send(JSON.stringify({ t: 'tycoon_update', ownerKey: st.owner, ...tycoonSnapshot(st) }));
        } catch {}
      }
    }

    // Auto-Turret defense fire!
    for (const f of state.fortifications) {
      if (f.type !== 'turret' || f.hp <= 0 || (f.ammo || 0) <= 0) continue;
      {
        const ownerSt = f.ownerKey && state.settlements ? state.settlements[f.ownerKey] : null;
        const genTier = ownerSt && ownerSt.tycoonUpgrades ? (ownerSt.tycoonUpgrades.generator || 0) : 0;
        f.poweredTurretTier = genTier;
      }
      let nearest = null;
      let bestD2 = 28 * 28;
      for (const z of zombies.values()) {
        const d2 = dist2(f.x, f.z, z.x, z.z);
        if (d2 < bestD2) { bestD2 = d2; nearest = z; }
      }
      if (nearest) {
        let burst = 1;
        if (f.poweredTurretTier > 0) {
          f.powerCharge = (f.powerCharge || 0) + 0.25 * f.poweredTurretTier;
          if (f.powerCharge >= 1 && f.ammo >= 2) {
            f.powerCharge -= 1;
            burst = 2;
          }
        }
        const dmg = (24 + ((f.tier || 1) - 1) * 10) * burst;
        f.ammo = Math.max(0, (f.ammo || 60) - burst);
        f.rotY = +Math.atan2(nearest.x - f.x, nearest.z - f.z).toFixed(2);
        nearest.hp -= dmg;
        let killed = false;
        if (nearest.hp <= 0) {
          killed = true;
          zombies.delete(nearest.id);
          state.kills += 1;
          scheduleSave();
        }
        broadcast({
          t: 'turret_fire', fortId: f.id, fx: f.x, fz: f.z, rotY: f.rotY, ammo: f.ammo,
          tx: nearest.x, tz: nearest.z, zid: nearest.id, killed, kills: state.kills,
        });
      }
    }


    // Detonate armed Breaching Charges when fuse expires
    if (Array.isArray(state.breachCharges) && state.breachCharges.length) {
      for (const ch of state.breachCharges) {
        if (!ch.detonated && now >= ch.detonateAt) {
          detonateBreachCharge(ch, now);
        }
      }
      state.breachCharges = state.breachCharges.filter(c => !c.detonated);
    }

    // Periodic World Boss spawn when players are online
    if (players.size > 0 && (!state.worldBoss || !state.worldBoss.active)) {
      if (state.lastBossAt > 0 && now - state.lastBossAt >= WORLD_BOSS_COOLDOWN_MS) {
        spawnWorldBoss(now);
      } else if (state.lastBossAt === 0) {
        state.lastBossAt = now;
      }
    }

    // Active World Boss movement & ground-slam shockwave
    if (state.worldBoss && state.worldBoss.active) {
      const boss = state.worldBoss;
      const alivePlayers = [...players.values()].filter(p => !p.downed && !p.buildingPassive);
      let btx = 12, btz = 4, bestD2 = Infinity;
      for (const p of alivePlayers) {
        const d2 = dist2(boss.x, boss.z, p.x, p.z);
        if (d2 < bestD2) { bestD2 = d2; btx = p.x; btz = p.z; }
      }
      const dx = btx - boss.x, dz = btz - boss.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 2.8) {
        boss.x = clamp(boss.x + (dx / d) * boss.speed * 0.5, -148, 155);
        boss.z = clamp(boss.z + (dz / d) * boss.speed * 0.5, -100, 100);
        boss.yaw = +Math.atan2(dx, dz).toFixed(2);
      }
      if (alivePlayers.length && bestD2 < 14 * 14 && now >= (boss.nextSlamAt || 0)) {
        boss.nextSlamAt = now + 9000;
        broadcast({ t: 'boss_slam', id: boss.id, x: +boss.x.toFixed(1), z: +boss.z.toFixed(1), radius: 13, dmg: 26 });
      }
    }

    const dt = 0.5;
    const pList = [...players.values()].filter(p => !p.downed);
    const anyNight = bloodMoon || pList.some(p => (p.nightFactor || 0) > 0.45);
    const nightSpeedMult = bloodMoon ? 1.42 : (anyNight ? 1.32 : 1.0);
    const baseDetect = anyNight ? 108 : 82;
    for (const z of zombies.values()) {
      let tx = -55, tz = -22, bestD2 = Infinity;
      z.targetId = null;
      for (const p of pList) {
        if (p.buildingPassive) continue;
        const detectR = p.crouching ? (anyNight ? 36 : 26) : baseDetect;
        const d2 = dist2(z.x, z.z, p.x, p.z);
        if (d2 < bestD2 && d2 < detectR * detectR) { bestD2 = d2; tx = p.x; tz = p.z; z.targetId = p.id; }
      }
      for (const p of players.values()) {
        if (!p.buildingPassive) continue;
        const pl = claimedPlotOf(p.ownerKey);
        if (pl && z.alertUntil && Number.isFinite(z.alertX) && Number.isFinite(z.alertZ)
          && dist2(z.alertX, z.alertZ, pl.x, pl.z) <= pl.radius * pl.radius) {
          z.alertUntil = 0;
          delete z.alertX;
          delete z.alertZ;
          z.wanderPlotId = pl.id;
        }
      }
      if (bestD2 === Infinity && z.alertUntil && z.alertUntil > now) {
        tx = z.alertX; tz = z.alertZ; bestD2 = 0;
      }
      if (bestD2 === Infinity) {
        const wanderPl = z.wanderPlotId ? findPlot(z.wanderPlotId) : null;
        const stillProtected = wanderPl && [...players.values()].some(p => p.buildingPassive && p.buildingPlotId === wanderPl.id);
        if (wanderPl && stillProtected) {
          // Lost the passive builder: wander away from and around that settlement.
          const angle = Math.atan2(z.z - wanderPl.z, z.x - wanderPl.x);
          const radius = Math.max(Math.hypot(z.x - wanderPl.x, z.z - wanderPl.z) + 6, wanderPl.radius + 14);
          tx = clamp(wanderPl.x + Math.cos(angle + 0.3) * Math.min(radius, 100), -155, 165);
          tz = clamp(wanderPl.z + Math.sin(angle + 0.3) * Math.min(radius, 100), -110, 110);
        } else {
          delete z.wanderPlotId;
          const targetSec = state.sectors.find(s => s.owner === 'contested') || state.sectors[1];
          tx = targetSec.x; tz = targetSec.z;
        }
      }
      if (z.targetId) delete z.wanderPlotId;
      // Normal melee damage is applied by each client; protected builders ignore every zombie attack,
      // including spitter ranged attacks. Track an attack only against a targetable player.
      const attacked = z.targetId ? players.get(z.targetId) : null;
      z.attackingId = attacked && !attacked.buildingPassive
        && dist2(z.x, z.z, attacked.x, attacked.z) <= (z.type === 'spitter' ? 18 * 18 : 2.1 * 2.1)
        ? attacked.id : null;
      const dx = tx - z.x, dz = tz - z.z;
      const d = Math.hypot(dx, dz) || 1;
      let blockedByGate = false;
      for (let i = state.fortifications.length - 1; i >= 0; i--) {
        const f = state.fortifications[i];
        if (f.type === 'gate' && f.open) continue;
        if (dist2(z.x, z.z, f.x, f.z) < 9) {
          if (f.type === 'gate') blockedByGate = true;
          f.hp -= (z.type === 'breaker' ? 18 : 4);
          if (f.hp <= 0) {
            state.fortifications.splice(i, 1);
            broadcast({ t: 'fort_del', id: f.id });
            scheduleSave();
          }
          break;
        }
      }
      // Development-scaled speed: use the threat of the chased player's settlement (or nearest active settlement).
      let threatSt = null;
      if (bestD2 !== Infinity) {
        let bd = Infinity;
        for (const p of pList) {
          const dd = dist2(z.x, z.z, p.x, p.z);
          if (dd < bd) { bd = dd; threatSt = state.settlements && state.settlements[p.ownerKey]; }
        }
      }
      if (!threatSt) {
        let bd = Infinity;
        for (const st of activeSettlements()) {
          const pl = settlementPlot(st);
          const dd = dist2(z.x, z.z, pl.x, pl.z);
          if (dd < bd) { bd = dd; threatSt = st; }
        }
      }
      const devSpeedMult = threatSt && !threatSt.isAiRival ? THREAT_LEVELS[computeSettlementDev(threatSt).devLevel].speedMult : 1;
      // Calm spawn-in window: hold zombies outside the safe perimeter of a freshly spawned player's plot.
      let heldByGrace = false;
      for (const p of pList) {
        if (!isGraceActiveSafe(p.ownerKey, now)) continue;
        const gst = state.settlements && state.settlements[p.ownerKey];
        if (!gst) continue;
        const gpl = settlementPlot(gst);
        const R = gpl.radius + SAFE_PERIMETER_EXTRA;
        if (dist2(z.x, z.z, gpl.x, gpl.z) < (R + 3) * (R + 3) || dist2(tx, tz, gpl.x, gpl.z) < R * R) {
          if (dist2(tx, tz, gpl.x, gpl.z) < R * R) {
            // Wander along the perimeter instead of pressing into the camp.
            const a = Math.atan2(z.z - gpl.z, z.x - gpl.x) + 0.35;
            tx = gpl.x + Math.cos(a) * (R + 4);
            tz = gpl.z + Math.sin(a) * (R + 4);
          }
          if (dist2(z.x, z.z, gpl.x, gpl.z) < R * R) { pushZombieOutsidePerimeter(z, gpl); heldByGrace = true; }
        }
      }
      const ndx = tx - z.x, ndz = tz - z.z;
      const nd = Math.hypot(ndx, ndz) || 1;
      if (nd > 1.8 && !blockedByGate && !heldByGrace) {
        const spd = z.speed * nightSpeedMult * devSpeedMult * (graceSlow(z, now));
        z.x = clamp(z.x + (ndx / nd) * spd * dt, -155, 165);
        z.z = clamp(z.z + (ndz / nd) * spd * dt, -110, 110);
        z.yaw = Math.atan2(ndx, ndz);
        for (const p of pList) {
          if (!isGraceActiveSafe(p.ownerKey, now)) continue;
          const gst = state.settlements && state.settlements[p.ownerKey];
          if (gst) pushZombieOutsidePerimeter(z, settlementPlot(gst));
        }
      }
    }

    if (players.size > 0) {
      let changed = false;
      for (const s of state.sectors) {
        let humans = 0, zeds = 0;
        const r2 = s.radius * s.radius;
        for (const p of pList) if (dist2(p.x, p.z, s.x, s.z) <= r2) humans++;
        for (const z of zombies.values()) if (dist2(z.x, z.z, s.x, s.z) <= r2) zeds++;
        if (humans > 0 || zeds > 0) {
          const prev = s.capture;
          s.capture = clamp(+(s.capture + humans * 1.4 - zeds * 0.25).toFixed(1), 0, 100);
          s.owner = ownerForCapture(s.capture);
          if (Math.abs(s.capture - prev) >= 0.5) changed = true;
        }
      }
      if (changed) scheduleSave();
      broadcast({
        t: 'snap',
        bm: bloodMoon ? 1 : 0,
        boss: (state.worldBoss && state.worldBoss.active) ? [state.worldBoss.id, +state.worldBoss.x.toFixed(1), +state.worldBoss.z.toFixed(1), +state.worldBoss.yaw.toFixed(2), state.worldBoss.hp, state.worldBoss.maxHp] : null,
        s: state.sectors.map(s => [s.id, Math.round(s.capture), s.owner[0]]),
        tr: [+state.truck.x.toFixed(1), +state.truck.z.toFixed(1), +state.truck.rotY.toFixed(2), state.truck.driverId, state.truck.crates],
        z: [...zombies.values()].map(z => [z.id, z.type[0], +z.x.toFixed(1), +z.z.toFixed(1), +z.yaw.toFixed(2), z.hp, z.spottedUntil > now ? 1 : 0]),
        p: [...players.values()].map(p => [p.id, p.cls[0], +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(2), p.downed ? 1 : 0, p.carrying ? p.carrying[0] : '', p.buildingPassive ? 1 : 0]),
        sv: activeSettlements().map(o => [o.owner, publicSurvivors(o)]),
        th: [...new Set([...players.values()].map(p => p.ownerKey))].map(k => {
          const t = threatFor(getSettlement(k), now);
          return [k, t.devLevel, t.threatLabel, t.speedMult, t.attackMult, t.graceActive ? Math.ceil(t.graceRemainingMs / 1000) : 0];
        }),
        fx: survivorFx.splice(0, survivorFx.length),
      });
    } else if (survivorFx.length) {
      survivorFx.length = 0;
    }
  }

  let tickTimer = null;
  function start() {
    if (tickTimer) return;
    tickTimer = setInterval(() => tick(), 500);
    if (tickTimer.unref) tickTimer.unref();
  }
  function stop() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function attachWs(ws, url) {
    const id = 'p' + (playerSeq++);
    const name = String(url.searchParams.get('name') || ('Soldier-' + id)).slice(0, 18);
    const ownerKey = normalizeSettlementOwner(url.searchParams.get('owner') || name);
    const p = {
      id, ws, name, ownerKey, cls: 'rifleman',
      x: -115, y: 1.7, z: 0, yaw: Math.PI / 2, pitch: 0,
      hp: 100, downed: false, carrying: null, lastSeen: Date.now(),
      buildingPassive: false,
    };
    players.set(id, p);
    if (ownerKey !== 'rival-syndicate') {
      const stJoin = getSettlement(ownerKey);
      if (!stJoin.activePlotId) claimPlotForOwner(ownerKey);
      const g = beginSpawnGrace(ownerKey, Date.now());
      if (g) {
        const spawn = plotLocalToWorld(g.plot, 0, 4, 0);
        p.x = spawn.x; p.z = spawn.z;
      }
    }
    try { ws.send(JSON.stringify({ t: 'init', id, war: publicState(ownerKey) })); } catch {}
    for (const other of players.values()) {
      if (other !== p && other.buildingPassive) {
        try { ws.send(JSON.stringify({ t: 'workshop_state', id: other.id, active: true, seq: other.workshopSeq || 0, reason: 'sync' })); } catch {}
      }
    }

    ws.on('message', raw => {
      if (raw.length > 512) return;
      let m;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (!m || typeof m !== 'object') return;
      p.lastSeen = Date.now();
      if (m.t === 'mv') {
        p.x = clamp(m.x === 0 ? 0 : (Number(m.x) || p.x), -165, 165);
        p.y = clamp(Number(m.y) || p.y, -4, 95);
        p.z = clamp(m.z === 0 ? 0 : (Number(m.z) || p.z), -115, 115);
        p.yaw = Number(m.yaw) || 0;
        p.pitch = Number(m.pitch) || 0;
        if (m.cls && ['rifleman', 'engineer', 'scout', 'medic'].includes(m.cls)) p.cls = m.cls;
        if (m.mode === 'vehicle' || m.mode === 'drone' || m.mode === '') {
          p.modeSynced = true;
          p.operating = m.mode;
        }
        refreshBuildingPassive(p);
        const protectedBuilder = !!p.buildingPassive;
        if (typeof m.downed === 'boolean' && !(protectedBuilder && m.downed)) p.downed = m.downed;
        if (typeof m.crouch === 'boolean') p.crouching = m.crouch;
        if (Number.isFinite(m.hp)) {
          const nextHp = clamp(m.hp, 0, 100);
          // Passive builders cannot lose health through client-reported combat damage.
          if (!protectedBuilder || nextHp >= Math.floor(p.hp)) p.hp = protectedBuilder ? Math.max(p.hp, nextHp) : nextHp;
        }
        if (typeof m.bleeding === 'boolean') p.bleeding = m.bleeding;
        if (Number.isFinite(m.night)) p.nightFactor = clamp(m.night, 0, 1);
        if (m.carrying === null || m.carrying === 'supply' || m.carrying === 'shell') p.carrying = m.carrying;
      } else if (m.t === 'workshop_mode') {
        if (m.mode === 'vehicle' || m.mode === 'drone' || m.mode === '') {
          p.modeSynced = true;
          p.operating = m.mode;
        }
        setWorkshopMode(p, m);
      } else if (m.t === 'shot') {
        if (refreshBuildingPassive(p)) {
          clearBuildingPassive(p, 'combat');
          return;
        }
        broadcast({ t: 'shot', id, fx: m.fx, fy: m.fy, fz: m.fz, tx: m.tx, ty: m.ty, tz: m.tz }, id);
      } else if (m.t === 'truck_mv') {
        if (!state.truck.driverId || state.truck.driverId === id) {
          state.truck.driverId = id;
          p.operating = 'vehicle';
          clearBuildingPassive(p, 'vehicle');
          state.truck.x = clamp(Number(m.x) || state.truck.x, -160, 160);
          state.truck.z = clamp(Number(m.z) || state.truck.z, -110, 110);
          state.truck.rotY = Number(m.rotY) || 0;
          state.truck.speed = clamp(Number(m.sp) || 0, -12, 22);
        }
      } else if (m.t === 'truck_exit') {
        if (p.operating === 'vehicle') p.operating = '';
        if (state.truck.driverId === id) { state.truck.driverId = null; state.truck.speed = 0; scheduleSave(); }
      } else if (m.t === 'veh_mv') {
        const v = (state.vehicles || []).find(x => x.id === m.id);
        if (v && (!v.driverId || v.driverId === id)) {
          v.driverId = id;
          p.operating = 'vehicle';
          clearBuildingPassive(p, 'vehicle');
          v.x = clamp(Number(m.x) || v.x, -162, 162);
          v.y = clamp(Number(m.y) || 0, -5, 95);
          v.z = clamp(Number(m.z) || v.z, -112, 112);
          v.rotY = Number(m.rotY) || 0;
        }
      } else if (m.t === 'veh_exit') {
        if (p.operating === 'vehicle') p.operating = '';
        const v = (state.vehicles || []).find(x => x.id === m.id);
        if (v && v.driverId === id) { v.driverId = null; scheduleSave(); }
      } else if (m.t === 'act') {
        const res = applyAction(m.a, p.name, Date.now(), p);
        try { ws.send(JSON.stringify({ t: 'act_res', reqId: m.reqId, res })); } catch {}
      }
    });

    ws.on('close', () => {
      // A connection owns at most one cleanup; repeated close cannot vacate a reclaimed plot.
      if (!players.delete(id)) return;
      if (state.truck.driverId === id) state.truck.driverId = null;
      if (state.artillery.gunnerId === id) state.artillery.gunnerId = null;
      for (const v of (state.vehicles || [])) if (v.driverId === id) v.driverId = null;
      const stillConnected = [...players.values()].some(other => other.ownerKey === ownerKey);
      if (!stillConnected && ownerKey !== 'default') releasePlotForOwner(ownerKey);
    });
  }

  async function handleHttp(req, res, url, { json, gate, ip, body }) {
    if (url.pathname === '/api/homefront/war/state' && req.method === 'GET') {
      json(res, 200, publicState(url.searchParams.get('owner') || 'default'));
      return true;
    }
    if (url.pathname === '/api/homefront/war/action' && req.method === 'POST') {
      if (gate && gate('hf-war:' + ip, 120, 60000)) {
        json(res, 429, { error: 'slow_down' });
        return true;
      }
      const b = await body();
      const out = applyAction(b, b?.actor || 'soldier');
      json(res, out.ok ? 200 : 400, out);
      return true;
    }
    return false;
  }

  return {
    start, stop, flush, tick, attachWs, handleHttp, applyAction, publicState, claimPlotForOwner, releasePlotForOwner,
    applyCombatDamage: (playerId, amount) => applyCombatDamage(players.get(playerId), amount),
    getPlayer: playerId => {
      const p = players.get(playerId);
      if (!p) return null;
      const { ws, ...info } = p;
      return info;
    },
    getZombies: () => [...zombies.values()].map(z => ({ ...z })),
    _zombies: zombies,
    getState: () => state, beginSpawnGrace, threatFor: (ownerKey, now) => threatFor(getSettlement(ownerKey), now),
    FORT_COSTS, FORT_HP, FORT_TIER_MULT, FORT_UPGRADE_COSTS, VEHICLE_COSTS, ATTACHMENTS, SURVIVOR_ROLES, DESTRUCTIBLE_ROOFS, WAR_DURATION_MS,
    TYCOON_PADS, WORKSHOP_ITEMS,
  };
}

module.exports = {
  createHomefrontWar,
  FORT_COSTS,
  FORT_HP,
  FORT_TIER_MULT,
  FORT_UPGRADE_COSTS,
  VEHICLE_COSTS,
  TYCOON_PADS,
  WORKSHOP_ITEMS,
  ATTACHMENTS,
  SURVIVOR_ROLES,
  DESTRUCTIBLE_ROOFS,
  WAR_DURATION_MS,
  SECTOR_TEMPLATES,
  HOMEFRONT_PLOTS,
  WORLD_BOSS_TEMPLATES,
  BREACH_FUSE_MS,
};

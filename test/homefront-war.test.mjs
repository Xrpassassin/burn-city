import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createHomefrontWar, FORT_COSTS, VEHICLE_COSTS, WAR_DURATION_MS } = require('../server/homefront-war.js');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-war-test-'));

// 1. Fresh 72-hour war creation & 5 sectors
const war1 = createHomefrontWar({ dataDir: tmpDir });
const s1 = war1.publicState('shini');
assert.equal(s1.warNumber, 1);
assert.equal(s1.sectors.length, 5);
assert.deepEqual(s1.sectors.map(s => s.id), ['A', 'B', 'C', 'D', 'E']);
assert.equal(s1.endsAt - s1.startedAt, WAR_DURATION_MS);
assert.ok(s1.settlement.survivors.length >= 3, 'personal Homefront starts with loyal survivors');

// 2. Engineer hologram fortification build consumes materials & persists
const matsBefore = s1.stockpiles.frontMaterials;
const built = war1.applyAction({ type: 'build', fortType: 'sandbag', x: -45, z: -15, rotY: 0.4 }, 'shini');
assert.equal(built.ok, true);
assert.equal(built.stockpiles.frontMaterials, matsBefore - FORT_COSTS.sandbag);

const guardBuilt = war1.applyAction({ type: 'build', fortType: 'guardpost', x: -108, z: -4, rotY: 0 }, 'shini');
assert.equal(guardBuilt.ok, true);

// 3. Physical Supply Truck crate loading, unloading & delivery
const loadRes = war1.applyAction({ type: 'load_crate', kind: 'shell' }, 'shini');
assert.equal(loadRes.ok, true);
const unloadRes = war1.applyAction({ type: 'unload_crate' }, 'shini');
assert.equal(unloadRes.ok, true);
const delivRes = war1.applyAction({ type: 'deliver_crate', kind: 'shell' }, 'shini');
assert.equal(delivRes.ok, true);
assert.ok(delivRes.artillery.shells >= 14);

// 4. Field Artillery shelling craters ground & shatters Ashchurch stone roofs
const artyRes = war1.applyAction({ type: 'fire_artillery', tx: 68, tz: -26, yaw: -0.5, pitch: 0.45 }, 'shini');
assert.equal(artyRes.ok, true);
assert.ok(artyRes.newlyDestroyed.includes('ash-church'), 'artillery shatters Ashchurch roof');

// 5. Fallout 4 Survivor Recruitment & Role Assignment + Siege Wave
const recRes = war1.applyAction({ type: 'recruit_survivor', survivorId: 'str-1', role: 'guard', owner: 'shini' }, 'shini');
assert.equal(recRes.ok, true);
const assignRes = war1.applyAction({ type: 'assign_survivor', survivorId: recRes.recruited.id, role: 'scavenger', owner: 'shini' }, 'shini');
assert.equal(assignRes.ok, true);
assert.equal(assignRes.survivor.role, 'scavenger');
const siegeRes = war1.applyAction({ type: 'trigger_siege', owner: 'shini' }, 'shini');
assert.equal(siegeRes.ok, true);
assert.ok(siegeRes.spawned >= 4);

// 6. DayZ Blueprint Scavenging & Vehicle Fabrication (Scout Bike, Armored Car, Heavy Tank, Strike Aircraft)
const lockedTank = war1.applyAction({ type: 'build_vehicle', vehicleType: 'tank', owner: 'shini' }, 'shini');
assert.equal(lockedTank.ok, false);
assert.equal(lockedTank.error, 'blueprint_locked');

const bpTank = war1.applyAction({ type: 'scavenge_loot', lootId: 'bp-3', owner: 'shini' }, 'shini');
assert.equal(bpTank.ok, true);
assert.ok(bpTank.settlement.unlockedBlueprints.includes('tank'));

// Deliver supply crates so we have materials for tank fabrication
war1.applyAction({ type: 'deliver_crate', kind: 'supply' }, 'shini');
war1.applyAction({ type: 'deliver_crate', kind: 'supply' }, 'shini');
const tankBuilt = war1.applyAction({ type: 'build_vehicle', vehicleType: 'tank', x: -106, z: -12, owner: 'shini' }, 'shini');
assert.equal(tankBuilt.ok, true);
assert.equal(tankBuilt.vehicle.type, 'tank');
assert.equal(VEHICLE_COSTS.aircraft, 200);

// 6b. Open-world Infestation Nests & Noise Alert
assert.ok(Array.isArray(war1.publicState('shini').nests) && war1.publicState('shini').nests.length >= 4, 'infestation nests present');
const nestHit = war1.applyAction({ type: 'damage_nest', nestId: 'nest-gas', dmg: 120, owner: 'shini' }, 'shini');
assert.equal(nestHit.ok, true);
assert.equal(nestHit.destroyed, false);
assert.ok(nestHit.spawnedDefenders >= 1, 'damaging nest spawns zombie defenders');
const nestClear = war1.applyAction({ type: 'damage_nest', nestId: 'nest-gas', dmg: 200, owner: 'shini' }, 'shini');
assert.equal(nestClear.ok, true);
assert.equal(nestClear.destroyed, true);
assert.equal(nestClear.reward.blueprint, 'car');
const noiseRes = war1.applyAction({ type: 'noise_alert', x: 20, z: -30, radius: 60 }, 'shini');
assert.equal(noiseRes.ok, true);

// 7. Persistence across restart
war1.flush();
const war2 = createHomefrontWar({ dataDir: tmpDir });
const s2 = war2.publicState('shini');
assert.ok(s2.destroyedRoofs.includes('ash-church'), 'destroyed roofs persist');
assert.ok(s2.settlement.unlockedBlueprints.includes('tank'), 'unlocked vehicle blueprints persist');
assert.ok(s2.vehicles.some(v => v.type === 'tank'), 'fabricated vehicles persist');

// 8. Auto-rollover when 72h war expires
war2.tick(s2.endsAt + 1000);
const s3 = war2.publicState('shini');
assert.equal(s3.warNumber, 2);
assert.equal(s3.history.length, 1);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('HOMEFRONT: ZOMBIE WAR SERVER & PERSISTENCE TESTS PASSED');

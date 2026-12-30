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


// 6c. Rust / 7DtD Settlement: New Buildables, Fortification Tier Upgrades (Wood -> Scrap -> Concrete), Gate Toggle & Auto-Turret
war1.applyAction({ type: 'deliver_crate', kind: 'supply' }, 'shini');
war1.applyAction({ type: 'deliver_crate', kind: 'supply' }, 'shini');
war1.applyAction({ type: 'deliver_crate', kind: 'supply' }, 'shini');
const turretBuilt = war1.applyAction({ type: 'build', fortType: 'turret', x: -100, z: -2, rotY: 0, owner: 'shini' }, 'shini');
assert.equal(turretBuilt.ok, true);
assert.equal(turretBuilt.fort.tier, 1);
assert.equal(turretBuilt.fort.ammo, 60);

const lightBuilt = war1.applyAction({ type: 'build', fortType: 'floodlight', x: -103, z: 4, rotY: 0, owner: 'shini' }, 'shini');
assert.equal(lightBuilt.ok, true);
const gateBuilt = war1.applyAction({ type: 'build', fortType: 'gate', x: -98, z: 0, rotY: 0, owner: 'shini' }, 'shini');
assert.equal(gateBuilt.ok, true);
assert.equal(gateBuilt.fort.open, false);
const gateToggle = war1.applyAction({ type: 'toggle_gate', fortId: gateBuilt.fort.id }, 'shini');
assert.equal(gateToggle.ok, true);
assert.equal(gateToggle.open, true);

// Upgrade sandbag Tier 1 -> Tier 2 (Scrap Metal) -> Tier 3 (Reinforced Concrete)
const up2 = war1.applyAction({ type: 'upgrade_fort', fortId: built.fort.id, owner: 'shini' }, 'shini');
assert.equal(up2.ok, true);
assert.equal(up2.mode, 'upgrade');
assert.equal(up2.fort.tier, 2);
assert.ok(up2.fort.maxHp > FORT_COSTS.sandbag * 10);
const up3 = war1.applyAction({ type: 'upgrade_fort', fortId: built.fort.id, owner: 'shini' }, 'shini');
assert.equal(up3.ok, true);
assert.equal(up3.fort.tier, 3);
const upMax = war1.applyAction({ type: 'upgrade_fort', fortId: built.fort.id, owner: 'shini' }, 'shini');
assert.equal(upMax.ok, false);
assert.equal(upMax.error, 'max_tier');

// 6d. Tarkov / DayZ: Field Pack Scavenging -> Stash Banking, Death Loot Bag Drop & Recovery, Bleeding Bandage, Weapon Attachments
const packLootMat = war1.applyAction({ type: 'scavenge_loot', lootId: 'l-4', owner: 'shini', toPack: true }, 'shini');
assert.equal(packLootMat.ok, true);
assert.equal(packLootMat.settlement.fieldPack.materials, 40);
const packLootAtt = war1.applyAction({ type: 'scavenge_loot', lootId: 'att-1', owner: 'shini', toPack: true }, 'shini');
assert.equal(packLootAtt.ok, true);
assert.ok(packLootAtt.settlement.fieldPack.attachments.includes('suppressor'));

// Drop Loot Bag on death outside safe zone & recover it
const dropRes = war1.applyAction({ type: 'drop_loot_bag', owner: 'shini', x: 18, z: 12 }, 'shini');
assert.equal(dropRes.ok, true);
assert.equal(dropRes.dropped, true);
assert.equal(dropRes.settlement.fieldPack.materials, 0);
assert.ok(dropRes.lootBags.some(b => b.id === dropRes.bag.id));

const pickRes = war1.applyAction({ type: 'pickup_loot_bag', owner: 'shini', bagId: dropRes.bag.id }, 'shini');
assert.equal(pickRes.ok, true);
assert.equal(pickRes.settlement.fieldPack.materials, 40);
assert.ok(pickRes.settlement.fieldPack.attachments.includes('suppressor'));

// Bank Field Pack to persistent Homefront Stash
const bankRes = war1.applyAction({ type: 'bank_pack', owner: 'shini' }, 'shini');
assert.equal(bankRes.ok, true);
assert.equal(bankRes.settlement.fieldPack.materials, 0);
assert.ok(bankRes.settlement.unlockedAttachments.includes('suppressor'));

// Toggle Weapon Attachment
const eqRes = war1.applyAction({ type: 'toggle_attachment', owner: 'shini', attachment: 'suppressor' }, 'shini');
assert.equal(eqRes.ok, true);
assert.equal(eqRes.equipped, true);
const lockedAtt = war1.applyAction({ type: 'toggle_attachment', owner: 'shini', attachment: 'optic' }, 'shini');
assert.equal(lockedAtt.ok, false);
assert.equal(lockedAtt.error, 'not_unlocked');

// Bandage cure & State of Decay 2 Survivor Crafter role + trait
const bandRes = war1.applyAction({ type: 'use_bandage', owner: 'shini' }, 'shini');
assert.equal(bandRes.ok, true);
assert.equal(bandRes.curedBleed, true);
const crafterRes = war1.applyAction({ type: 'assign_survivor', survivorId: recRes.recruited.id, role: 'crafter', owner: 'shini' }, 'shini');
assert.equal(crafterRes.ok, true);
assert.equal(crafterRes.survivor.role, 'crafter');
assert.ok(crafterRes.survivor.trait, 'survivor carries trait');

// Blood Moon Siege activation
const bmRes = war1.applyAction({ type: 'trigger_siege', owner: 'shini', bloodMoon: true }, 'shini');
assert.equal(bmRes.ok, true);
assert.equal(bmRes.bloodMoon, true);
assert.ok(bmRes.bloodMoonUntil > Date.now());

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

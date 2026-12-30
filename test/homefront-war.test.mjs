import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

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


// ── Multi-plot per-player Homefronts & Rival Outpost isolation ─────────
const pAlpha = war2.publicState('player-alpha');
const pBravo = war2.publicState('player-bravo');
assert.ok(Array.isArray(pAlpha.plots) && pAlpha.plots.length === 6, 'should expose 6 Homefront plots');
assert.notEqual(pAlpha.settlement.plotId, pBravo.settlement.plotId, 'distinct players get distinct Homefront plots');
const rivalPlot = pAlpha.plots.find(pl => pl.ownerKey === 'rival-syndicate');
assert.ok(rivalPlot && rivalPlot.id === 'plot-2', 'AI Rival Outpost should occupy plot-2');

// ── R6 Siege Breaching Charges & Tier-Scaled Breach Resistance ─────────
const rivalGate = pAlpha.fortifications.find(f => f.ownerKey === 'rival-syndicate' && f.type === 'gate');
assert.ok(rivalGate, 'rival outpost should have a defendable Fortified Gate');

// Cannot breach your own fortification
const ownBuild = war2.applyAction({ type: 'build', fortType: 'sandbag', x: -112, z: -2, owner: 'player-alpha', ownerKey: 'player-alpha' }, 'Alpha');
assert.equal(ownBuild.ok, true);
const selfBreach = war2.applyAction({ type: 'plant_breach', fortId: ownBuild.fort.id, owner: 'player-alpha' }, 'Alpha');
assert.equal(selfBreach.ok, false);
assert.equal(selfBreach.error, 'cannot_breach_own');

// Tier 1 rival gate breaches in 1 charge
const now0 = Date.now();
const ch1 = war2.applyAction({ type: 'plant_breach', fortId: rivalGate.id, owner: 'player-alpha' }, 'Alpha', now0);
assert.equal(ch1.ok, true);
war2.tick(now0 + 3000);
assert.equal(war2.publicState('player-alpha').fortifications.some(f => f.id === rivalGate.id), false, 'Tier 1 fort should breach in 1 charge');

// Tier 2 rival wall survives 1 charge and breaches on 2nd charge
const rivalT2 = war2.publicState('player-alpha').fortifications.find(f => f.ownerKey === 'rival-syndicate' && f.tier === 2);
assert.ok(rivalT2, 'rival outpost should have a Tier 2 wall');
const ch2a = war2.applyAction({ type: 'plant_breach', fortId: rivalT2.id, owner: 'player-alpha' }, 'Alpha', now0 + 4000);
assert.equal(ch2a.ok, true);
war2.tick(now0 + 7000);
assert.equal(war2.publicState('player-alpha').fortifications.some(f => f.id === rivalT2.id), true, 'Tier 2 fort should survive 1 breach charge');
const ch2b = war2.applyAction({ type: 'plant_breach', fortId: rivalT2.id, owner: 'player-alpha' }, 'Alpha', now0 + 8000);
assert.equal(ch2b.ok, true);
war2.tick(now0 + 11000);
assert.equal(war2.publicState('player-alpha').fortifications.some(f => f.id === rivalT2.id), false, 'Tier 2 fort should breach on 2nd charge');

// ── Vault Core Siphon & Cooldown ───────────────────────────────────────
const rivalBpBefore = [...war2.publicState('rival-syndicate').settlement.unlockedBlueprints];
const siphonOwn = war2.applyAction({ type: 'siphon_vault', plotId: pAlpha.settlement.plotId, owner: 'player-alpha' }, 'Alpha', now0 + 12000);
assert.equal(siphonOwn.ok, false);
assert.equal(siphonOwn.error, 'cannot_siphon_own');

const siphonRes = war2.applyAction({ type: 'siphon_vault', plotId: 'plot-2', owner: 'player-alpha' }, 'Alpha', now0 + 12000);
assert.equal(siphonRes.ok, true);
assert.ok(siphonRes.loot.materials >= 15, 'siphon should award raidable materials');
assert.deepEqual(war2.publicState('rival-syndicate').settlement.unlockedBlueprints, rivalBpBefore, 'siphon must never wipe permanent blueprints');
const siphonCd = war2.applyAction({ type: 'siphon_vault', plotId: 'plot-2', owner: 'player-alpha' }, 'Alpha', now0 + 13000);
assert.equal(siphonCd.ok, false);
assert.equal(siphonCd.error, 'vault_cooldown');

// ── World Boss Spawn, Weakpoint Damage, Event Fog & Kill Rewards ───────
const bossSpawn = war2.applyAction({ type: 'spawn_boss' }, 'Alpha', now0 + 15000);
assert.equal(bossSpawn.ok, true);
assert.equal(bossSpawn.boss.name, 'ASH GOLIATH');
const bossState = war2.publicState('player-alpha');
assert.ok(bossState.worldBoss && bossState.worldBoss.active, 'world boss should be active');
assert.equal(bossState.eventFog.active, true, 'eventFog should activate during World Boss');
assert.equal(bossState.eventFog.mode, 'boss');

const hitBody = war2.applyAction({ type: 'boss_hit', damage: 100, weakpoint: false, owner: 'player-alpha' }, 'Alpha', now0 + 16000);
assert.equal(hitBody.ok, true);
assert.equal(hitBody.hp, bossSpawn.boss.maxHp - 100);

const hitWeak = war2.applyAction({ type: 'boss_hit', damage: 100, weakpoint: true, owner: 'player-alpha' }, 'Alpha', now0 + 16500);
assert.equal(hitWeak.ok, true);
assert.equal(hitWeak.hp, bossSpawn.boss.maxHp - 320, 'weakpoint hit should apply 2.2x multiplier');

// Kill the boss
const matBeforeBoss = war2.publicState('player-alpha').settlement.fieldPack.materials;
const killHit = war2.applyAction({ type: 'boss_hit', damage: 600, weakpoint: true, owner: 'player-alpha' }, 'Alpha', now0 + 17000);
let finalHit = killHit;
if (!finalHit.defeated) {
  finalHit = war2.applyAction({ type: 'boss_hit', damage: 600, weakpoint: true, owner: 'player-alpha' }, 'Alpha', now0 + 17500);
}
assert.equal(finalHit.defeated, true, 'boss should be defeated when HP reaches 0');
assert.ok(finalHit.rewards.materials >= 180, 'defeating boss should award materials');
assert.ok(war2.publicState('player-alpha').settlement.fieldPack.materials >= matBeforeBoss + 180);
assert.equal(war2.publicState('player-alpha').worldBoss, null, 'defeated boss should clear from publicState');

fs.rmSync(tmpDir, { recursive: true, force: true });

// ── Roblox-Tycoon Persistent Plot Claiming, Save-on-Leave & Vacate-for-Next-Player ──
const tycoonDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-tycoon-'));
const tycoonWar = createHomefrontWar({ dataDir: tycoonDir });
// Player A joins and claims Plot 1 (West Ridge) with preset starter Homefront
const claimA1 = tycoonWar.applyAction({ type: 'claim_plot', owner: 'tycoon-a' }, 'TycoonA');
assert.equal(claimA1.ok, true);
assert.equal(claimA1.plot.id, 'plot-1', 'Player A should claim first open slot plot-1');
// Player A builds and upgrades an Auto-Turret on Plot 1
const tBuild = tycoonWar.applyAction({ type: 'build', fortType: 'turret', x: claimA1.plot.x + 4, z: claimA1.plot.z + 4, owner: 'tycoon-a', ownerKey: 'tycoon-a' }, 'TycoonA');
assert.equal(tBuild.ok, true);
const tUpg = tycoonWar.applyAction({ type: 'upgrade_fort', fortId: tBuild.fort.id }, 'TycoonA');
assert.equal(tUpg.ok, true);
assert.equal(tUpg.fort.tier, 2);

// Player A leaves: server saves their base in plot-local coords & vacates Plot 1
const leaveA = tycoonWar.applyAction({ type: 'leave_plot', owner: 'tycoon-a' }, 'TycoonA');
assert.equal(leaveA.ok, true);
assert.equal(leaveA.releasedPlotId, 'plot-1');
const afterLeave = tycoonWar.publicState('tycoon-a');
assert.equal(afterLeave.plots.find(p => p.id === 'plot-1').ownerKey, null, 'Plot 1 should be OPEN after Player A leaves');
assert.equal(afterLeave.fortifications.some(f => f.ownerKey === 'tycoon-a'), false, 'Player A active forts should clear from world on leave');

// Player B joins and immediately claims the exact spot Player A just left (Plot 1)!
const claimB = tycoonWar.applyAction({ type: 'claim_plot', owner: 'tycoon-b' }, 'TycoonB');
assert.equal(claimB.ok, true);
assert.equal(claimB.plot.id, 'plot-1', 'Player B should claim vacated Plot 1');
const stateB = tycoonWar.publicState('tycoon-b');
assert.equal(stateB.plots.find(p => p.id === 'plot-1').ownerKey, 'tycoon-b');

// Player A rejoins later while Plot 1 is taken -> gets next open plot (Plot 3, since rival holds Plot 2) with saved Tier-2 Turret intact!
const claimA2 = tycoonWar.applyAction({ type: 'claim_plot', owner: 'tycoon-a' }, 'TycoonA');
assert.equal(claimA2.ok, true);
assert.notEqual(claimA2.plot.id, 'plot-1', 'Player A should land on another open plot while Player B occupies Plot 1');
const restoredTurret = tycoonWar.publicState('tycoon-a').fortifications.find(
  f => f.ownerKey === 'tycoon-a' && f.plotId === claimA2.plot.id && f.type === 'turret'
);
assert.ok(restoredTurret, 'Player A saved Auto-Turret should materialize on their newly claimed plot');
assert.equal(restoredTurret.tier, 2, 'Restored Auto-Turret should retain its upgraded Tier 2');
fs.rmSync(tycoonDir, { recursive: true, force: true });

// ── Real engine WS close / plot lifecycle, isolated local EventEmitter transport ──
const closeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-war-close-'));
const closeWar = createHomefrontWar({ dataDir: closeDir });
class TestWarSocket extends EventEmitter {
  readyState = 1;
  messages = [];
  send(raw) { this.messages.push(JSON.parse(raw)); }
  get init() { return this.messages.find(m => m.t === 'init'); }
  close() { this.readyState = 3; this.emit('close'); }
}
const openSocket = (owner, name) => {
  const ws = new TestWarSocket();
  const url = new URL('http://local.test/?mode=homefront-war');
  if (owner !== undefined) url.searchParams.set('owner', owner);
  if (name !== undefined) url.searchParams.set('name', name);
  closeWar.attachWs(ws, url);
  assert.ok(ws.init, 'actual engine sends init');
  return ws;
};
try {
  const defaultSocket = openSocket('default');
  const defaultAlias = openSocket('!!!');
  assert.equal(defaultAlias.init.war.settlement.owner, 'default', 'punctuation-only owner uses same fallback as publicState');
  const state = closeWar.getState();
  const defaultPlot = state.settlements.default.activePlotId;
  const rivalPlot = state.settlements['rival-syndicate'].activePlotId;
  const a1 = openSocket('A!lpha-_test', 'Display one');
  const a2 = openSocket('Alpha-_test', 'Display two');
  const b = openSocket('Beta_test');
  const alpha = 'Alpha-_test', beta = 'Beta_test';
  assert.equal(a1.init.war.settlement.owner, alpha);
  assert.equal(a2.init.war.settlement.owner, alpha);
  assert.equal(b.init.war.settlement.owner, beta);
  const claimA = closeWar.claimPlotForOwner(alpha);
  const claimB = closeWar.claimPlotForOwner(beta);
  assert.notEqual(claimA.plot.id, claimB.plot.id);
  const aForts = state.fortifications.filter(f => f.ownerKey === alpha);
  const bForts = state.fortifications.filter(f => f.ownerKey === beta).map(f => f.id);
  assert.ok(aForts.length && bForts.length, 'both participants have materialized structures');
  // Existing vehicle/seat cleanup runs for the departing connection only.
  state.truck.driverId = a1.init.id;
  state.artillery.gunnerId = a1.init.id;
  state.vehicles[0].driverId = a1.init.id;
  assert.doesNotThrow(() => a1.close());
  assert.equal(state.truck.driverId, null);
  assert.equal(state.artillery.gunnerId, null);
  assert.equal(state.vehicles[0].driverId, null);
  assert.equal(state.settlements[alpha].activePlotId, claimA.plot.id, 'same normalized owner remains online');
  assert.deepEqual(state.fortifications.filter(f => f.ownerKey === alpha).map(f => f.id), aForts.map(f => f.id));
  assert.equal(b.messages.filter(m => m.t === 'plot_vacated' && m.ownerKey === alpha).length, 0);
  // Last normalized-owner connection leaves: exact owner only, structures saved before removal.
  assert.doesNotThrow(() => a2.close());
  assert.equal(state.settlements[alpha].activePlotId, null);
  assert.equal(state.settlements[alpha].savedForts.length, aForts.length);
  assert.ok(!state.fortifications.some(f => f.ownerKey === alpha));
  assert.equal(state.settlements[beta].activePlotId, claimB.plot.id);
  assert.deepEqual(state.fortifications.filter(f => f.ownerKey === beta).map(f => f.id), bForts);
  const saved = state.settlements[alpha].savedForts.map(f => ({ ...f }));
  const vacated = b.messages.filter(m => m.t === 'plot_vacated' && m.ownerKey === alpha);
  assert.equal(vacated.length, 1);
  assert.equal(vacated[0].plotId, claimA.plot.id);
  assert.deepEqual(vacated[0].removedFortIds, aForts.map(f => f.id));
  // Someone claims the freed plot, former owner can restore their layout elsewhere.
  const c = openSocket('Charlie_test');
  assert.equal(closeWar.claimPlotForOwner('Charlie_test').plot.id, claimA.plot.id);
  const rejoin = openSocket(alpha);
  const reclaimed = closeWar.claimPlotForOwner(alpha);
  assert.notEqual(reclaimed.plot.id, claimA.plot.id);
  assert.equal(state.fortifications.filter(f => f.ownerKey === alpha).length, saved.length);
  assert.deepEqual(state.settlements[alpha].savedForts, saved);
  assert.doesNotThrow(() => a2.close());
  assert.equal(state.settlements[alpha].activePlotId, reclaimed.plot.id, 'old duplicate close cannot vacate rejoined owner');
  assert.equal(b.messages.filter(m => m.t === 'plot_vacated' && m.ownerKey === alpha).length, 1);
  assert.doesNotThrow(() => rejoin.close());
  assert.equal(state.settlements[alpha].activePlotId, null);
  const offlineReclaim = closeWar.claimPlotForOwner(alpha);
  assert.doesNotThrow(() => rejoin.close());
  assert.equal(state.settlements[alpha].activePlotId, offlineReclaim.plot.id, 'duplicate close cannot vacate a separately reclaimed plot even with no socket');
  closeWar.releasePlotForOwner(alpha);
  assert.doesNotThrow(() => c.close());
  assert.doesNotThrow(() => b.close());
  assert.equal(state.settlements[beta].activePlotId, null);
  // Name fallback and max length use the same normalization as existing settlement lookup.
  const fallback = openSocket(undefined, 'Name Only!!');
  assert.equal(fallback.init.war.settlement.owner, 'NameOnly');
  assert.doesNotThrow(() => fallback.close());
  assert.equal(state.settlements.NameOnly.activePlotId, null);
  const longOwner = 'A'.repeat(32) + 'ignored!';
  const long1 = openSocket(longOwner);
  const long2 = openSocket('A'.repeat(32));
  assert.equal(long1.init.war.settlement.owner, 'A'.repeat(32));
  assert.equal(long2.init.war.settlement.owner, 'A'.repeat(32));
  const longPlot = state.settlements['A'.repeat(32)].activePlotId;
  assert.doesNotThrow(() => long1.close());
  assert.equal(state.settlements['A'.repeat(32)].activePlotId, longPlot);
  assert.doesNotThrow(() => long2.close());
  assert.equal(state.settlements['A'.repeat(32)].activePlotId, null);
  // Existing default exception and reserved rival outpost remain intact.
  const rival = openSocket('rival-syndicate');
  assert.doesNotThrow(() => rival.close());
  assert.equal(state.settlements['rival-syndicate'].activePlotId, rivalPlot);
  assert.doesNotThrow(() => defaultSocket.close());
  assert.doesNotThrow(() => defaultAlias.close());
  assert.equal(state.settlements.default.activePlotId, defaultPlot);
  assert.doesNotThrow(() => defaultAlias.close());
  closeWar.flush();
  const restarted = createHomefrontWar({ dataDir: closeDir });
  assert.equal(restarted.getState().settlements[beta].activePlotId, null);
  assert.deepEqual(restarted.getState().settlements[alpha].savedForts, JSON.parse(JSON.stringify(saved)));
  restarted.stop();
  restarted.flush();
  console.log('Homefront socket close regression: normalized same-owner + distinct owner, vehicle/seat release, exact one plot vacate, saved/reassigned structures, duplicate close, fallback/default/rival and disk persistence passed.');
} finally {
  closeWar.stop(); closeWar.flush();
  fs.rmSync(closeDir, { recursive: true, force: true });
}

console.log('HOMEFRONT: ZOMBIE WAR SERVER & PERSISTENCE TESTS PASSED');

// ── Tycoon base-upgrade pads + Fallout 4 Workshop free placement ──
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-tycoon-workshop-'));
  const w = createHomefrontWar({ dataDir: dir });
  const owner = 'builder-rifle';
  const claim = w.applyAction({ type: 'claim_plot', owner }, 'Rifle');
  assert.equal(claim.ok, true);
  const plotA = claim.plot;
  const st0 = w.publicState(owner).settlement;
  assert.equal(st0.tycoonUpgrades.extractor, 0);

  const mats0 = w.publicState(owner).stockpiles.frontMaterials;
  const buy1 = w.applyAction({ type: 'tycoon_buy', pad: 'extractor', owner }, 'Rifle');
  assert.equal(buy1.ok, true);
  assert.equal(buy1.tier, 1);
  assert.equal(buy1.cost, 35);
  assert.equal(w.publicState(owner).stockpiles.frontMaterials, mats0 - 35);
  // Any order: watchtower can be bought before generator
  const buyW = w.applyAction({ type: 'tycoon_buy', pad: 'watchtower', owner }, 'Rifle');
  assert.equal(buyW.ok, true);
  const buy2 = w.applyAction({ type: 'tycoon_buy', pad: 'extractor', owner }, 'Rifle');
  assert.equal(buy2.tier, 2);
  assert.equal(w.applyAction({ type: 'tycoon_buy', pad: 'nope', owner }, 'Rifle').ok, false);

  // Collector accumulation
  const t0 = Date.now();
  w.getState().settlements[owner].tycoonCollectorAt = t0;
  w.tick(t0 + 20000);
  const pending = w.publicState(owner).settlement.tycoonCollector;
  assert.ok(pending >= 10, 'extractor tier 2 should accumulate materials, got ' + pending);
  const beforeCollect = w.publicState(owner).stockpiles.frontMaterials;
  const col = w.applyAction({ type: 'tycoon_collect', owner }, 'Rifle', t0 + 20000);
  assert.equal(col.ok, true);
  assert.ok(col.collected >= 10);
  assert.equal(w.publicState(owner).stockpiles.frontMaterials, beforeCollect + col.collected);

  // Workshop: rifleman places freely inside own plot
  const px = plotA.x, pz = plotA.z;
  const placed = w.applyAction({ type: 'workshop_place', item: 'barricade', x: px + 3, z: pz - 2, rotY: 0.3, owner, cls: 'rifleman' }, 'Rifle');
  assert.equal(placed.ok, true, JSON.stringify(placed));
  assert.equal(placed.fort.workshop, true);
  const wall = w.applyAction({ type: 'workshop_place', item: 'bunkerwall', x: px - 3, z: pz - 6, rotY: 0, owner, cls: 'rifleman' }, 'Rifle');
  assert.equal(wall.ok, true, JSON.stringify(wall));

  const outside = w.applyAction({ type: 'workshop_place', item: 'sandbag', x: px + plotA.radius + 8, z: pz, rotY: 0, owner, cls: 'rifleman' }, 'Rifle');
  assert.equal(outside.ok, false);
  assert.equal(outside.error, 'out_of_bounds');
  const overlap = w.applyAction({ type: 'workshop_place', item: 'wire', x: px + 3.2, z: pz - 2, rotY: 0, owner }, 'Rifle');
  assert.equal(overlap.ok, false);
  assert.equal(overlap.error, 'overlapping');

  const rot = w.applyAction({ type: 'workshop_move', fortId: placed.fort.id, rotY: Math.PI / 3, owner }, 'Rifle');
  assert.equal(rot.ok, true);
  assert.ok(Math.abs(rot.fort.rotY - Math.PI / 3) < 0.01);
  const moved = w.applyAction({ type: 'workshop_move', fortId: placed.fort.id, x: px + 6, z: pz - 5, rotY: 1.1, owner }, 'Rifle');
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(moved.fort.x, +(px + 6).toFixed(2));
  const moveOut = w.applyAction({ type: 'workshop_move', fortId: placed.fort.id, x: px + 40, z: pz, owner }, 'Rifle');
  assert.equal(moveOut.ok, false);
  assert.equal(moveOut.error, 'out_of_bounds');

  const matsBeforeScrap = w.publicState(owner).stockpiles.frontMaterials;
  const scrap = w.applyAction({ type: 'workshop_scrap', fortId: wall.fort.id, owner }, 'Rifle');
  assert.equal(scrap.ok, true);
  assert.equal(scrap.refund, Math.floor(42 * 0.75));
  assert.equal(w.publicState(owner).stockpiles.frontMaterials, matsBeforeScrap + scrap.refund);

  // Leave, someone else takes the plot, rejoin on a different plot: tycoon + layout restored
  w.applyAction({ type: 'tycoon_collect', owner }, 'Rifle');
  w.getState().settlements[owner].tycoonCollector = 7.5;
  const savedCollector = w.publicState(owner).settlement.tycoonCollector;
  const leave = w.applyAction({ type: 'leave_plot', owner }, 'Rifle');
  assert.equal(leave.ok, true);
  const other = w.applyAction({ type: 'claim_plot', owner: 'other-builder', plotId: plotA.id }, 'Other');
  assert.equal(other.plot.id, plotA.id);
  const back = w.applyAction({ type: 'claim_plot', owner }, 'Rifle');
  assert.equal(back.ok, true);
  assert.notEqual(back.plot.id, plotA.id, 'should land on a different open plot');
  const stBack = w.publicState(owner).settlement;
  assert.equal(stBack.tycoonUpgrades.extractor, 2);
  assert.equal(stBack.tycoonUpgrades.watchtower, 1);
  assert.ok(stBack.tycoonCollector >= savedCollector, 'collector balance persists');
  const restored = w.publicState(owner).fortifications.find(f => f.ownerKey === owner && f.type === 'barricade');
  assert.ok(restored, 'workshop barricade restored on new plot');
  const c = Math.cos(back.plot.yaw || 0), s = Math.sin(back.plot.yaw || 0);
  const ex = back.plot.x + 6 * c - (-5) * s;
  const ez = back.plot.z + 6 * s + (-5) * c;
  assert.ok(Math.hypot(restored.x - ex, restored.z - ez) < 0.05, 'restored at same plot-local position');
  assert.ok(Math.abs((restored.rotY - (back.plot.yaw || 0)) - 1.1) < 0.01 || Math.abs(restored.rotY - 1.1) < 0.01);
  assert.equal(w.publicState(owner).fortifications.some(f => f.ownerKey === owner && f.type === 'bunkerwall'), false, 'scrapped wall stays scrapped');

  w.flush();
  const again = createHomefrontWar({ dataDir: dir });
  const disk = again.publicState(owner).settlement;
  assert.equal(disk.tycoonUpgrades.extractor, 2);
  assert.ok(disk.savedForts.some(f => f.type === 'barricade' && f.workshop));
  again.stop();
  w.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Homefront tycoon pads + workshop free placement tests passed.');
}

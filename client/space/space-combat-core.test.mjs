import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from './space-combat-core.mjs';
import { ITEMS, createMarketState, getShipStats } from './pilot-market.mjs';
import { CREW_ROSTER } from './pilot-crew.mjs';

const flight = (x = 0, y = 600, z = 0, yaw = 0, speed = 0) => ({ x, y, z, yaw, pitch: 0, roll: 0, speed });

test('every hull has a combat class and the four classes differ in role', () => {
  for (const it of Object.values(ITEMS).filter(i => i.group === 'Hulls')) assert.ok(W.HULL_CLASS[it.id], it.id + ' has a class');
  const c = W.CLASSES;
  assert.equal(Object.keys(c).length, 4);
  assert.ok(c.interceptor.speed > c.fighter.speed && c.fighter.speed > c.gunship.speed);
  assert.ok(c.gunship.hull > c.support.hull && c.support.hull > c.interceptor.hull);
  assert.ok(c.gunship.dmg > c.fighter.dmg);
  assert.deepEqual(new Set(Object.values(c).map(x => x.special)).size, 4);
  const m = createMarketState(), lo = W.playerLoadout(getShipStats(m), m.ship);
  assert.equal(lo.cls, 'fighter'); assert.ok(lo.maxHull >= 100 && lo.maxShield > 0 && lo.dps >= 10);
  assert.equal(W.playerLoadout(getShipStats({ ...m, ship: 'warden', inventory: { ...m.inventory, warden: 1 } }), 'warden').cls, 'gunship');
});

test('patrols are deterministic, scale with level and stay within caps', () => {
  assert.deepEqual(W.patrolFor('belt', 1, 9), W.patrolFor('belt', 1, 9));
  for (const z of W.ZONES) {
    for (let s = 1; s < 40; s++) {
      const p = W.patrolFor(z.id, 1, s); assert.ok(p.length >= 2 && p.length <= 3, z.id);
      for (const id of p) assert.ok(z.pool.includes(id) && W.ENEMIES[id]);
      assert.ok(W.patrolFor(z.id, 9, s).length >= 5 - 1);
    }
  }
  assert.equal(W.zoneAt({ x: 1300, y: 470, z: -1500 }).id, 'drift');
  assert.equal(W.zoneAt({ x: 0, y: 300, z: 600 }), null);
  assert.equal(W.zoneAt(W.ZONES.find(z => z.id === 'moon'), 1), null, 'the Moon blockade waits for level 3');
});

test('tavern hire respects party cap (named crew count), credits, and reshuffles the board', () => {
  let save = W.createSave();
  assert.equal(W.partyCap(1), 3); assert.equal(W.partyCap(4), 4); assert.equal(W.partyCap(10), 6); assert.equal(W.partyCap(40), 6);
  const offers = W.tavernOffers(save); assert.equal(offers.length, 4);
  assert.ok(offers.every(o => o.type === 'recruit'), 'level 1 only sees recruits');
  assert.equal(W.hireTroop(save, 0, 10).error, 'insufficient-credits');
  let credits = 500;
  for (let i = 0; i < 2; i++) { const r = W.hireTroop(save, 0, credits, 1); assert.ok(r.ok, r.error); save = r.save; credits = r.credits; }
  assert.equal(credits, 500 - 80);
  assert.equal(W.hireTroop(save, 0, credits, 1).error, 'party-full', '2 troops + 1 named pilot = cap 3');
  assert.ok(W.hireTroop(save, 0, credits, 0).ok);
  assert.notDeepEqual(W.tavernOffers(save), offers);
  const reloaded = W.createSave(JSON.parse(JSON.stringify(save)));
  assert.deepEqual(reloaded.troops, save.troops);
  assert.equal(W.createSave({ troops: [{ uid: 1, type: 'nope' }, { uid: 2, type: 'recruit', xp: -5 }, { uid: 2, type: 'scout' }] }).troops.length, 1);
});

test('troop tree: recruit branches into four classes, each line goes Veteran then Elite with level gates', () => {
  const r = W.TROOPS.recruit;
  assert.deepEqual(r.upgrades.map(id => W.TROOPS[id].cls).sort(), ['fighter', 'gunship', 'interceptor', 'support']);
  for (const t2 of r.upgrades) {
    const t3 = W.TROOPS[W.TROOPS[t2].upgrades[0]], t4 = W.TROOPS[t3.upgrades[0]];
    assert.equal(t3.tier, 3); assert.equal(t4.tier, 4); assert.equal(t3.cls, W.TROOPS[t2].cls); assert.equal(t4.upgrades.length, 0);
    assert.ok(t4.dps > t3.dps && t3.dps > W.TROOPS[t2].dps && t4.wage > t3.wage);
  }
  let save = W.hireTroop(W.createSave(), 0, 100).save; const uid = save.troops[0].uid;
  assert.equal(W.upgradeTroop(save, uid, 'gunner', 999).error, 'level-required');
  save = W.awardKill(save, W.TROOP_LEVELS[2], [uid]);          // troop level 3
  assert.equal(W.troopLevel(save.troops[0].xp), 3);
  assert.equal(W.upgradeTroop(save, uid, 'vet-bulwark', 999).error, 'not-an-upgrade');
  assert.equal(W.upgradeTroop(save, uid, 'gunner', 5).error, 'insufficient-credits');
  const up = W.upgradeTroop(save, uid, 'gunner', 100); assert.ok(up.ok); assert.equal(up.credits, 70);
  assert.equal(up.save.troops[0].type, 'gunner');
  assert.ok(W.troopCombat(up.save.troops[0]).maxHull > W.troopCombat({ type: 'recruit', xp: 0 }).maxHull);
  assert.equal(W.upgradeOptions(up.save.troops[0])[0].needLevel, 6);
});

test('wages tick on flight time, unpaid squads lose morale until paid, wounds heal', () => {
  let save = W.createSave({ troops: [{ uid: 1, type: 'gunner', name: 'A' }, { uid: 2, type: 'recruit', name: 'B' }] });
  assert.equal(W.wagesDue(save), 7);
  let r = W.tickWages(save, 100, 50); assert.equal(r.paid, null); assert.equal(r.credits, 50);
  r = W.tickWages(r.save, W.PAYDAY_S, 50); assert.equal(r.paid, 7); assert.equal(r.credits, 43); assert.equal(r.save.unpaid, false);
  r = W.tickWages(r.save, W.PAYDAY_S, 3); assert.equal(r.save.unpaid, true); assert.equal(r.credits, 3);
  assert.ok(W.troopCombat(r.save.troops[0], true).dps < W.troopCombat(r.save.troops[0]).dps);
  assert.equal(W.payNow(r.save, 3).ok, false);
  const p = W.payNow(r.save, 10); assert.ok(p.ok); assert.equal(p.credits, 3); assert.equal(p.save.unpaid, false);
  save = W.createSave({ troops: [{ uid: 1, type: 'recruit', wounded: 5000 }, { uid: 2, type: 'recruit' }] });
  assert.equal(W.launchable(save, 1000).length, 1);
  assert.equal(W.launchable(save, 6000).length, 2);
  assert.equal(W.launchable(W.healAll(save), 1000).length, 2);
  assert.equal(W.launchable(save, 6000, 3).length, 0, 'named crew fill the seats first');
});

function battleWith(tactic, nWings = 3) {
  const b = W.createBattle(); b.tactic = tactic;
  const f = flight(1300, 470, -900, Math.PI, 0);
  W.setPlayer(b, f, { cls: 'fighter', maxHull: 140, maxShield: 60, dps: 22, rate: 6, range: 760 });
  for (let i = 0; i < nWings; i++) W.addWing(b, { troop: i + 1, ...W.troopCombat({ type: 'vet-wingman', xp: 300 }) }, i);
  return { b, f };
}

test('tactic intents: follow keeps formation, attack takes the player target, hold guards the anchor, free picks nearest', () => {
  const { b } = battleWith('follow', 2);
  const far = W.spawnPatrol(b, 'drift', 1, 3, { x: 1300, y: 470, z: -3500 });
  const w = b.ships.find(s => s.kind === 'wing');
  assert.equal(W.wingIntent(w, 'follow', b).target, null, 'no threat near the player: hold formation');
  const slot = W.formationSlot(b.player, w.slot), it = W.wingIntent(w, 'follow', b).point;
  assert.ok(W.dist(slot, it) < 1);
  assert.equal(W.wingIntent(w, 'free', b).target?.team, 'enemy', 'free fire hunts within 2.6 km');
  b.playerTarget = far[1];
  assert.equal(W.wingIntent(w, 'attack', b).target, far[1]);
  b.anchor = { x: 1300, y: 470, z: -900 };
  assert.equal(W.wingIntent(w, 'hold', b).target, null, 'enemies 2.6 km from the anchor are ignored');
  far[0].x = 1300; far[0].y = 470; far[0].z = -1100;
  assert.equal(W.wingIntent(w, 'hold', b).target, far[0]);
  assert.equal(W.wingIntent(w, 'follow', b).target, far[0], 'follow defends against a threat near the player');
});

test('damage hits shields first; bolts use swept hits; auto-aim only takes targets ahead', () => {
  const s = { hull: 50, shield: 20 };
  assert.equal(W.applyDamage(s, 15), false); assert.deepEqual([s.hull, s.shield], [50, 5]);
  assert.equal(W.applyDamage(s, 60), true); assert.equal(s.hull, 0);
  assert.ok(W.segHit({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -100 }, { x: 3, y: 0, z: -50 }, 5));
  assert.ok(!W.segHit({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -100 }, { x: 30, y: 0, z: -50 }, 5));
  const p = { x: 0, y: 0, z: 0, dir: { x: 0, y: 0, z: -1 } };
  const ahead = { team: 'enemy', hull: 5, x: 40, y: 0, z: -500 }, behind = { team: 'enemy', hull: 5, x: 0, y: 0, z: 300 };
  assert.equal(W.aimAssist(p, [behind, ahead], 760), ahead);
  assert.equal(W.aimAssist(p, [behind], 760), null);
  const lead = W.leadPoint({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1500, vel: { x: 100, y: 0, z: 0 } }, 1500);
  assert.ok(Math.abs(lead.x - 100) < 1);
});

for (const tactic of Object.keys(W.TACTICS)) {
  test(`a pirate patrol is beaten with the "${tactic}" order; kills pay credits + XP to player and wingmen`, () => {
    const { b, f } = battleWith(tactic);
    b.anchor = { x: f.x, y: f.y, z: f.z };
    const foes = W.spawnPatrol(b, 'drift', 1, 4, { x: f.x, y: f.y, z: f.z - 900 });
    assert.ok(foes.length >= 2);
    let save = W.createSave({ troops: [1, 2, 3].map(uid => ({ uid, type: 'vet-wingman', name: 'T' + uid, xp: 300 })) });
    const xp0 = save.troops.map(t => t.xp);
    let kills = 0, t = 0, down = 0;
    for (; t < 150 && W.enemiesLeft(b) > 0; t += .05) {
      const target = b.assist || b.playerTarget || foes.find(e => e.hull > 0);
      // player flies toward the fight and shoots what is ahead
      const tgt = foes.find(e => e.hull > 0); if (tgt) { f.yaw = Math.atan2(tgt.x - f.x, -(tgt.z - f.z)); f.pitch = Math.atan2(tgt.y - f.y, Math.hypot(tgt.x - f.x, tgt.z - f.z)); }
      W.syncPlayer(b, f, .05);
      for (const e of W.stepBattle(b, .05, { fire: true, target, special: t > 2 })) {
        if (e.type === 'kill') { kills++; save = W.awardKill(save, e.xp, b.ships.filter(s => s.kind === 'wing').map(s => s.troop)); }
        if (e.type === 'playerDown') down++;
      }
      if (b.player.hull <= 0) { b.player.hull = b.player.maxHull; }
    }
    assert.equal(W.enemiesLeft(b), 0, `patrol cleared with ${tactic} in ${t.toFixed(1)} s`);
    assert.equal(kills, foes.length);
    assert.ok(b.rewards.credits > 0 && b.rewards.xp > 0);
    assert.ok(save.xp === b.rewards.xp);
    save.troops.forEach((tr, i) => assert.ok(tr.xp >= xp0[i], 'wingmen alive at each kill gain XP'));
    assert.ok(b.bolts.length <= W.MAX_BOLTS);
  });
}

test('wingmen actually shoot: with no player fire, "free" wingmen alone destroy a skiff', () => {
  const { b } = battleWith('free', 3);
  const [e] = W.spawnPatrol(b, 'drift', 1, 2, { x: 1300, y: 470, z: -1700 }); b.ships = b.ships.filter(s => s.team === 'ally' || s === e);
  let killedBy = null;
  for (let t = 0; t < 90 && e.hull > 0; t += .05) for (const ev of W.stepBattle(b, .05, {})) if (ev.type === 'kill') killedBy = ev.by;
  assert.equal(e.hull, 0);
  assert.ok(b.ships.some(s => s.uid === killedBy && s.kind === 'wing'));
});

test('player down and wingman down are events; death costs at most 10% / 200 credits', () => {
  const { b } = battleWith('follow', 1);
  const w = b.ships.find(s => s.kind === 'wing');
  b.bolts.push({ x: w.x, y: w.y + 30, z: w.z, d: { x: 0, y: -1, z: 0 }, speed: 1500, dmg: 9999, team: 'enemy', life: 1 });
  b.bolts.push({ x: b.player.x, y: b.player.y + 30, z: b.player.z, d: { x: 0, y: -1, z: 0 }, speed: 1500, dmg: 9999, team: 'enemy', life: 1 });
  const ev = W.stepBattle(b, .05, {}).map(e => e.type);
  assert.ok(ev.includes('wingDown') && ev.includes('playerDown'));
  assert.equal(W.deathPenalty(500), 50); assert.equal(W.deathPenalty(99999), 200); assert.equal(W.deathPenalty(0), 0);
});

test('named Orbital Frontier pilots fly with a class from their role', () => {
  for (const p of CREW_ROSTER) { const c = W.crewCombat(p, 2); assert.ok(W.CLASSES[c.cls] && c.dps > 0 && c.maxHull > 0, p.id); }
  assert.ok(W.crewCombat(CREW_ROSTER.find(p => p.grade === 'Veteran')).dps > W.crewCombat(CREW_ROSTER[0]).dps);
});

test('a player Bolt or Beam can contact the local city beacon without an actor or reward result', () => {
  const lo = W.playerLoadout(getShipStats(createMarketState()), 'cb1');
  for (const kind of ['bolt','beam']) {
    const b = W.createBattle();
    const p = W.setPlayer(b, flight(), lo);
    p.wtype = kind; p.cool = 0;
    const sceneContact = { id:'burn-city-beacon', x:0, y:600, z:-300, radius:50 };
    let contacts = [];
    for (let i=0;i<30;i++) contacts.push(...W.stepBattle(b, .016, { fire:i===0, sceneContact }));
    assert.ok(contacts.some(e=>e.type==='sceneContact' && e.id===sceneContact.id), kind);
    assert.ok(!contacts.some(e=>['hit','kill','playerDown','wingDown'].includes(e.type)), kind);
    assert.equal(p.hull,lo.maxHull);
    assert.equal(p.shield,lo.maxShield);
    assert.equal(b.rewards.credits,0);
  }
  const b = W.createBattle();
  W.setPlayer(b, flight(0,600,0,Math.PI), lo).cool = 0;
  const sceneContact = { id:'burn-city-beacon', x:0, y:600, z:-300, radius:50 };
  for (let i=0;i<30;i++) assert.ok(!W.stepBattle(b,.016,{fire:i===0,sceneContact}).some(e=>e.type==='sceneContact'));
});

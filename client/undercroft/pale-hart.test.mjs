// Pale Hart rent, sleep, and the inn cell. Node only; no three.js.
import assert from 'node:assert/strict';
import * as R from './rpg-core.mjs';
import { gossip, FOLK } from './ashwick-life.mjs';
import {
  RENT_GOLD, ROOM, SPOTS, BLOCKS, exteriorDoor, collideRoom,
  offerRent, applyRent, applyRest, restedBuff, WELL_HOURS, BUFF_MS, patronLine, rentOf, PATRONS,
} from './pale-hart.mjs';

const hero = (gold) => ({ hero: { gold }, world: {}, ashwick: {} });

// a short purse is refused and not charged
{
  const s = hero(RENT_GOLD - 1);
  const o = offerRent(s);
  assert.equal(o.ok, false); assert.equal(o.reason, 'poor');
  const r = applyRent(s);
  assert.equal(r.ok, false);
  assert.equal(s.hero.gold, RENT_GOLD - 1);
  assert.equal(rentOf(s).rented, false);
}
// paying deducts gold once
{
  const s = hero(25);
  const r = applyRent(s);
  assert.equal(r.ok, true); assert.equal(r.cost, RENT_GOLD); assert.equal(r.reason, 'pay');
  assert.equal(s.hero.gold, 25 - RENT_GOLD);
  assert.equal(s.world.hartRent, true);
  const again = applyRent(s);
  assert.equal(again.ok, false); assert.equal(again.reason, 'already');
  assert.equal(s.hero.gold, 25 - RENT_GOLD);
}
// Odran's sealed letter covers one night
{
  const s = hero(0);
  s.ashwick = { letter: { s: 'done', c: 'sealed' } };
  const r = applyRent(s);
  assert.equal(r.ok, true); assert.equal(r.cost, 0); assert.equal(r.reason, 'free');
  assert.equal(s.hero.gold, 0);
  assert.equal(s.world.hartFree, true);
  s.world.hartRent = false;
  const second = applyRent(s);
  assert.equal(second.reason, 'poor');
}
// rest never moves the world clock, and you need a rented room
{
  const s = hero(20); s.world.hour = 14.2;
  const denied = applyRest(s, { chosen: 8, slept: 8, hp: 10, hpM: 100, mp: 0, mpM: 40, st: 5, stM: 50, now: 1000 });
  assert.equal(denied.ok, false);
  assert.equal(s.world.hour, 14.2);
  assert.equal(denied.hour, 14.2);
  applyRent(s);
  const full = applyRest(s, { chosen: 12, slept: 12, hp: 10, hpM: 100, mp: 0, mpM: 40, st: 5, stM: 50, now: 5000 });
  assert.equal(full.ok, true);
  assert.equal(s.world.hour, 14.2, 'clock stays');
  assert.equal(full.hour, 14.2);
  assert.equal(full.hp, 100);
  assert.equal(full.mp, 40);
  assert.equal(full.st, 50);
  assert.equal(full.well, true);
  assert.equal(s.world.hartRent, false);
  assert.equal(s.world.hartRestedUntil, 5000 + BUFF_MS);
  assert.deepEqual(restedBuff(s, 5000 + 1000), { xp: 0.1, st: 0.1, until: 5000 + BUFF_MS });
  assert.equal(restedBuff(s, 5000 + BUFF_MS), null);
}
// proportional restore, early wake uses hours actually slept, buff starts at 6 h
{
  const s = hero(30); s.world.hour = 9; applyRent(s);
  const half = applyRest(s, { chosen: 8, slept: 6, hp: 40, hpM: 100, mp: 10, mpM: 50, st: 20, stM: 80, now: 10 });
  assert.equal(s.world.hour, 9);
  assert.ok(Math.abs(half.hp - 70) < 1e-9); // missing 60, 6/12
  assert.ok(Math.abs(half.mp - 30) < 1e-9);
  assert.ok(Math.abs(half.st - 50) < 1e-9);
  assert.equal(half.well, true);
  const s2 = hero(30); s2.world.hour = 11; applyRent(s2);
  const early = applyRest(s2, { chosen: 8, slept: 2, hp: 40, hpM: 100, mp: 10, mpM: 50, st: 20, stM: 80, now: 10 });
  assert.equal(s2.world.hour, 11);
  assert.equal(early.slept, 2);
  assert.ok(Math.abs(early.hp - 50) < 1e-9); // 2/12 of 60
  assert.equal(early.well, false);
  assert.ok(!s2.world.hartRestedUntil);
  const s3 = hero(30); applyRent(s3);
  const edge = applyRest(s3, { chosen: 12, slept: WELL_HOURS - 0.1, hp: 0, hpM: 12, mp: 0, mpM: 12, st: 0, stM: 12, now: 1 });
  assert.equal(edge.well, false);
  assert.ok(Math.abs(edge.hp - (WELL_HOURS - 0.1)) < 1e-9);
}
// the flag survives the local save validator
{
  const raw = R.emptySave();
  raw.world.hartRent = true; raw.world.hartFree = true; raw.world.hour = 18;
  const v = R.validate(JSON.parse(JSON.stringify(raw)));
  assert.equal(v.world.hartRent, true);
  assert.equal(v.world.hartFree, true);
  assert.equal(v.world.hour, 18);
  const stripped = R.validate({ world: { hartRent: 0, hartFree: '' } });
  assert.ok(!stripped.world.hartRent && !stripped.world.hartFree);
}
// door sits in front of the facade, and yaw swings it
{
  const inn = { x: -200, z: -56 };
  const d0 = exteriorDoor(inn, 0);
  assert.ok(Math.abs(d0.x - inn.x) < 1e-9);
  assert.ok(d0.z > inn.z);
  const d1 = exteriorDoor(inn, Math.PI / 2);
  assert.ok(d1.x > inn.x);
  assert.ok(Math.abs(d1.z - inn.z) < 1e-6);
}
// the cell keeps you in the room and out of the bar
{
  const o = { x: 0, z: 0 };
  const [x, z] = collideRoom(50, 50, 0.4, 0, 0, o);
  assert.ok(Math.abs(x) <= ROOM.hx);
  assert.ok(Math.abs(z) <= ROOM.hz);
  const bar = BLOCKS.find(b => b.id === 'bar');
  const insideX = (bar.minX + bar.maxX) / 2, insideZ = (bar.minZ + bar.maxZ) / 2;
  const [bx, bz] = collideRoom(insideX, insideZ, 0.4, insideX, bar.maxZ + 1, o);
  assert.ok(bz > bar.maxZ - 0.05, 'bar stops a step in');
  const spawn = collideRoom(SPOTS.spawn.x, SPOTS.spawn.z, 0.4, SPOTS.spawn.x, SPOTS.spawn.z, o);
  assert.equal(spawn[0], SPOTS.spawn.x);
  assert.equal(spawn[1], SPOTS.spawn.z);
}
// patrons speak the existing gossip lines
{
  for (const id of PATRONS) assert.ok(FOLK.some(f => f.id === id), id);
  const save = { hero: { kills: {} }, ruin: { slain: true }, world: { discovered: {}, campCleared: true }, quests: {} };
  const line = patronLine(save, 'millie', 2);
  assert.ok(line && line.length > 8);
  assert.ok(gossip(save, { day: 2, id: 'millie' }).includes(line));
}
console.log('pale-hart ok');

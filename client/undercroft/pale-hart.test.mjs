// Pale Hart rent, sleep, and the inn cell. Node only; no three.js.
import assert from 'node:assert/strict';
import * as R from './rpg-core.mjs';
import { gossip, FOLK } from './ashwick-life.mjs';
import {
  RENT_GOLD, WAKE, ROOM, SPOTS, BLOCKS, exteriorDoor, collideRoom,
  offerRent, applyRent, applySleep, hoursUntilMorning, patronLine, rentOf, PATRONS,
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
// sleep needs a rented room, then the clock jumps to the next morning and the rent is spent
{
  const s = hero(20);
  assert.equal(applySleep(s, 22).ok, false);
  applyRent(s);
  const n = applySleep(s, 22);
  assert.equal(n.ok, true);
  assert.equal(n.hour, WAKE);
  assert.equal(n.elapsed, hoursUntilMorning(22));
  assert.ok(Math.abs(n.elapsed - 8.5) < 1e-9);
  assert.equal(s.world.hartRent, false);
  assert.equal(hoursUntilMorning(3), 3.5);
  assert.equal(hoursUntilMorning(6.5), 24);
  assert.equal(hoursUntilMorning(10), 20.5);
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

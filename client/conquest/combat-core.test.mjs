// node client/conquest/combat-core.test.mjs — Halo-style combat: shields + recharge, melee, grenades (arc, cover, no friendly
// fire), weapon pickups (drop, take, 3 mags, revert), perception (view cone, hearing), squads + leader-death panic, cover
// points, dodge, ?halo=0 off switch, and full battles still finish.
import assert from 'node:assert/strict';
import * as K from './conquest-core.mjs';
import * as H from './combat-core.mjs';
const bare = (o = {}) => { const st = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 4, seed: 5, ...o }); st.map.rocks.length = 0; for (const u of st.units) { u.alive = false; u.respawn = 1e9; u.ai = false; } return st; };
const put = (st, side, cls, x, z, ai = false) => { const u = K.addUnit(st, side, cls, ai); K.spawn(st, u); Object.assign(u, { x, z, ai }); return u; };
// shields: absorb first, hp only after; recharge after the delay
{ const st = bare(), v = put(st, 'e', 'trooper', 0, 0); assert.equal(v.sh, H.SHIELD.trooper); K.hurt(st, v, 30); assert.equal(v.hp, 100); assert.equal(v.sh, 20);
  K.hurt(st, v, 30); assert.equal(v.sh, 0); assert.equal(v.hp, 90); for (let i = 0; i < 30; i++) K.step(st, .1); assert.equal(v.sh, 0, 'no recharge inside the delay');
  for (let i = 0; i < 40; i++) K.step(st, .1); assert.equal(v.sh, H.SHIELD.trooper, 'recharged'); assert.equal(v.hp, 90, 'health does not regenerate'); }
// melee: in front within reach; cooldown
{ const st = bare(), u = put(st, 'p', 'trooper', 0, 0), v = put(st, 'e', 'trooper', 0, -1.5), back = put(st, 'e', 'trooper', 0, 1.5); u.yaw = 0;
  assert.equal(H.melee(st, u), v); assert.equal(v.sh + v.hp, 150 - H.MELEE_DMG); assert.equal(H.melee(st, u), null, 'cooldown'); assert.equal(back.hp + back.sh, 150, 'not behind'); }
// grenades: arc lands roughly where lobbed, splashes foes, blocked by cover, no friendly fire, one less in the pouch
{ const st = bare(), u = put(st, 'p', 'trooper', 0, 0), v = put(st, 'e', 'trooper', 0, -18), ally = put(st, 'p', 'trooper', 1.5, -18); v.sh = ally.sh = v.shMax = ally.shMax = 0;   // shields off, or they recharge during the 1.4 s fuse
  assert.ok(H.lobAt(st, u, 0, -18)); assert.equal(u.nades, H.NADES - 1); for (let i = 0; i < 40; i++) K.step(st, .05);
  assert.ok(v.hp < 40, `splash hit the foe (${v.hp})`); assert.ok(Math.hypot(st.booms.at(-1).x, st.booms.at(-1).z + 18) < 1.5, 'lands on target from the 1.6 m release height'); assert.equal(ally.hp, 100, 'no friendly fire'); assert.ok(st.booms.at(-1).nade);
  const st2 = bare(), a = put(st2, 'p', 'trooper', 0, 0), b = put(st2, 'e', 'trooper', 0, -18); b.sh = b.shMax = 0; st2.map.rocks.push({ x: 0, z: -14.5, r: 2, h: 4 });
  H.lobAt(st2, a, 0, -12); for (let i = 0; i < 40; i++) K.step(st2, .05); assert.equal(b.hp, 100, 'cover blocks the blast'); }
// the AI lob lands near its target across ranges (release height 1.6 m, uneven ground)
for (const D of [8, 14, 20, 26]) { const st = bare(), u = put(st, 'p', 'trooper', 0, 0); H.lobAt(st, u, 0, -D); for (let i = 0; i < 40; i++) K.step(st, .05); const b = st.booms.at(-1); assert.ok(Math.hypot(b.x, b.z + D) < 2.2, `lob ${D} m lands ${b.z.toFixed(2)}`); }
// pickups: an enemy drops its gun; the player takes it (enemy class weapon), 3 mags, then back to their own
{ const st = bare(), p = put(st, 'p', 'trooper', 0, 0), v = put(st, 'e', 'heavy', 1, 0, true); v.sh = 0; K.hurt(st, v, 999);
  const d = H.nearDrop(st, p); assert.ok(d && d.cls === 'heavy'); assert.ok(H.takeDrop(st, p, d)); assert.equal(K.weaponOf(p), K.CLASSES.heavy); assert.equal(p.mag, K.CLASSES.heavy.mag);
  assert.equal(H.nearDrop(st, p), null, 'taken'); assert.equal(H.pickReload(p), false); assert.equal(H.pickReload(p), false); assert.equal(H.pickReload(p), true); assert.equal(K.weaponOf(p), K.CLASSES.trooper);
  const ally = put(st, 'p', 'sniper', 3, 0, true); K.hurt(st, ally, 999); assert.equal(st.drops.length, 0, 'only enemies drop guns'); }
// perception: behind you and far = unseen; heard gunfire turns you; close = sensed
{ const st = bare(), u = put(st, 'e', 'trooper', 0, 0, true), v = put(st, 'p', 'trooper', 0, 30); u.yaw = 0;   // facing -z, v behind at +z
  assert.equal(H.sees(st, u, v, 30), false); assert.equal(H.sees(st, u, { x: 0, z: -30 }, 30), true); assert.equal(H.sees(st, u, { x: 0, z: 5 }, 5), true, 'close');
  H.noise(st, v); assert.ok(u.heard); assert.equal(H.sees(st, u, v, 30), true, 'heard the shot');
  st.t += 10; assert.equal(H.sees(st, u, v, 30), false, 'forgets'); }
// squads: leaders per group of 4, leader death -> panic + promotion
{ const st = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 16, seed: 3 }), e = st.units.filter(u => u.side === 'e');
  assert.ok(e.every(u => u.squad) && new Set(e.map(u => u.squad)).size === 2 && e.filter(u => u.lead).length === 2);
  const L = e.find(u => u.lead), mates = e.filter(u => u.squad === L.squad && u !== L); L.sh = 0; K.hurt(st, L, 999);
  assert.ok(mates.every(m => m.panicT > st.t), 'grunts scatter'); assert.equal(mates.filter(m => m.lead).length, 1, 'someone takes over'); }
// cover point: behind the rock relative to the threat
{ const st = bare(); st.map.rocks.push({ x: 10, z: 0, r: 2, h: 3 }); const cp = H.coverPoint(st, { x: 6, z: 0 }, { x: -20, z: 0 }); assert.ok(cp && cp.x > 12 && !K.los(st.map, { x: -20, z: 0 }, cp), 'hidden from the threat'); }
// dodge: the soldier the player aims at sidesteps (sometimes); tactics never returns NaN
{ const st = bare(), u = put(st, 'e', 'trooper', 0, 0, true), v = put(st, 'p', 'trooper', 0, 20); st.aimedAt = u.id; let dodged = 0;
  for (let i = 0; i < 40; i++) { u.dodgeCd = -9; u.dodgeT = 0; const o = H.tactics(st, u, v, 20, K.CLASSES.trooper, .05); assert.ok(Number.isFinite(o.mx) && Number.isFinite(o.mz)); if (o.sp > 1.5) dodged++; }
  assert.ok(dodged > 10 && dodged < 36, `dodges ${dodged}/40`); }
// off switch: no shields, no grenades, no squads, no drops
{ const st = K.createBattle({ sector: 'burn-drift', me: 'league', foe: 'vorr', cap: 8, seed: 3, halo: false }); assert.ok(st.units.every(u => !u.shMax && !u.nades && !u.squad)); const v = st.units.find(u => u.side === 'e'); K.hurt(st, v, 999); assert.equal((st.drops || []).length, 0); }
// full battles still finish (shields make them longer)
for (const seed of [1, 2, 3]) { const st = K.createBattle({ sector: 'ash-field', me: 'covenant', foe: 'lattice', cap: 12, seed }); for (let i = 0; i < 4800 && !st.over; i++) K.step(st, .1); assert.ok(st.over, 'battle ends'); }
// guest helpers: meleeTarget without applying, grenades that fly without damage, snapshots carry grenades + drops
{ const st = bare(), u = put(st, 'p', 'trooper', 0, 0), v = put(st, 'e', 'trooper', 0, -1.5); u.yaw = 0;
  assert.equal(H.meleeTarget(st, u), v); assert.equal(H.melee(st, u, false), v); assert.equal(v.hp + v.sh, 150, 'not applied'); assert.equal(st.melees.at(-1).at, v.id);
  const w = put(st, 'e', 'trooper', 0, -10); w.sh = w.shMax = 0; H.lobAt(st, u, 0, -10); for (let i = 0; i < 40; i++) { st.t += .05; H.tickNades(st, .05, false); }
  assert.equal(w.hp, 100, 'visual-only grenade'); assert.ok(st.booms.at(-1).nade); }
{ const st = bare(), u = put(st, 'p', 'trooper', 0, 0), v = put(st, 'e', 'heavy', 4, 0, true); v.sh = 0; K.hurt(st, v, 999); H.throwNade(st, u, 0); u.yaw = 0;
  const snap = JSON.parse(JSON.stringify(K.snapshot(st))); assert.equal(snap.nd.length, 1); assert.equal(snap.dr.length, 1);
  const g = bare(); g.selfGhost = -1; K.applySnapshot(g, snap); assert.equal(g.nades.length, 1); assert.equal(g.drops[0].cls, 'heavy');
  g.selfGhost = snap.nd[0][9]; K.applySnapshot(g, snap); assert.equal(g.nades.length, 0, "a guest's own grenade isn't doubled");
  const me = put(g, 'p', 'trooper', 4, 0); assert.ok(H.takeDrop(g, me, H.nearDrop(g, me))); K.applySnapshot(g, snap); assert.equal(g.drops.length, 0, 'taken stays taken'); }
console.log('combat core tests passed');

{
  const st = bare(), p = put(st, 'p', 'trooper', 0, 0), e = put(st, 'e', 'trooper', 0, -2);
  p.yaw = 0;
  const visible = v => H.clearClosePath(st, p, v);
  st.map.rocks.push({ x: 0, z: -1, r: .4, h: 4 });
  assert.equal(H.meleeTarget(st, p, visible), null, 'cannot auto-melee through a prop');
  st.map.rocks.length = 0;
  assert.equal(H.meleeTarget(st, p, visible), e, 'eligible enemy in close reach');
  assert.equal(H.melee(st, p, false, visible), e, 'guest uses the existing strike path');
  assert.equal(e.hp + e.sh, 150, 'guest applies no local damage');
  assert.equal(H.melee(st, p, false, visible), null, 'same cooldown as manual melee');
}

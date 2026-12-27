// node client/space/gof-core.test.mjs — Galaxy on Fire v1 rules (economy, mining, ships, missions, reputation, factions, migration)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as G from './gof-core.mjs';
import { ITEMS as ITEMS_PM } from './pilot-market.mjs';

const T0 = Date.UTC(2026, 11, 7, 12), sec = T0 / 1000;
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('systems are linked both ways and every gate has an arrival point', () => {
  for (const [a, b] of G.LINKS) {
    assert.ok(G.linked(a, b) && G.linked(b, a));
    assert.ok(G.SYSTEMS[a].gates[b] && G.SYSTEMS[b].gates[a], `${a}<->${b} gates`);
    const p = G.arrivalPoint(a, b); assert.ok(p && Number.isFinite(p.yaw));
    assert.ok(Math.hypot(p.x - 0, p.y - 600, p.z + 4000) < 10500, 'arrival inside the soft bounds');
  }
  for (const st of Object.values(G.STATIONS)) assert.ok(G.SYSTEMS[st.system].stations.includes(st.id));
});
ok('8 goods, prices differ per station and drift but stay bounded', () => {
  assert.equal(Object.keys(G.GOODS).length, 8);
  for (const g of Object.keys(G.GOODS)) {
    const at = Object.keys(G.STATIONS).map(s => G.quote(s, g, sec).sell);
    assert.ok(new Set(at).size > 1, g + ' differs per station');
    for (let h = 0; h < 48; h++) { const d = G.drift('burn-station', g, sec + h * 1800); assert.ok(d > .82 && d < 1.18); }
  }
  assert.notEqual(G.quote('burn-station', 'meds', sec).buy, G.quote('burn-station', 'meds', sec + 3600).buy, 'drifts over an hour');
  for (const s of Object.keys(G.STATIONS)) for (const g of Object.keys(G.GOODS)) { const q = G.quote(s, g, sec); if (q.buy) assert.ok(q.buy > q.sell, 'spread'); }
});
ok('buy low, sell high is a real route (meds Burn -> Ashfall)', () => {
  let s = G.migrate(null); s.docked = 'burn-station';
  let r = G.trade(s, 'meds', 'buy', 5, T0); assert.ok(r.ok); s = r.state;
  assert.equal(s.cargo.meds, 5); const paid = 600 - s.credits;
  s = G.jump(s, 'ashfall', T0 + 5000).state; s = G.dock(s, 'ashfall-rig', T0 + 6000).state;
  r = G.trade(s, 'meds', 'sell', 5, T0 + 6000); assert.ok(r.ok); assert.ok(r.total > paid, `profit ${r.total} > ${paid}`);
  assert.equal(r.state.cargo.meds, undefined);
});
ok('cargo hold capacity blocks overloading; not sold here; not docked', () => {
  let s = G.migrate({ credits: 99999 }); s.docked = 'burn-station';
  assert.equal(G.trade(s, 'water', 'buy', 21, T0).reason, 'hold_full');
  assert.equal(G.trade(s, 'relics', 'buy', 1, T0).reason, 'not_sold_here');
  assert.equal(G.trade({ ...s, docked: null }, 'water', 'buy', 1, T0).reason, 'not_docked');
  assert.equal(G.trade(s, 'water', 'buy', 0, T0).reason, 'bad_qty');
});
ok('daily earn cap: profit past the cap pays back only the cost basis', () => {
  let s = G.migrate({ credits: 100 }); s.docked = 'burn-station'; s.cargo = { ore: 10 }; s.basis = {}; s.day = { key: G.dayKey(T0), earned: G.CAPS.earnedPerDay, missions: 0, ore: 0, kills: 0 };
  const r = G.trade(s, 'ore', 'sell', 10, T0); assert.ok(r.ok); assert.equal(r.total, 0); assert.ok(r.capped);
  s.day.earned = 0; const r2 = G.trade(s, 'ore', 'sell', 10, T0); assert.ok(r2.total > 0);
});
ok('mining: only in the belt, cooldown, yield, hold and daily caps', () => {
  let s = G.migrate(null);
  assert.equal(G.mine(s, 0, T0).reason, 'no_field');
  s = G.jump(s, 'ashfall', T0).state;
  let r = G.mine(s, 3, T0 + 10000); assert.ok(r.ok); assert.equal(r.ore, 2); s = r.state;
  assert.equal(G.mine(s, 3, T0 + 11000).reason, 'cooldown');
  assert.equal(G.mine(s, 99, T0 + 20000).reason, 'bad_rock');
  let t = T0 + 20000; for (let i = 0; i < 20; i++) { r = G.mine(s, 1, t += 3000); if (!r.ok) break; s = r.state; }
  assert.equal(r.reason, 'hold_full'); assert.equal(s.cargo.ore, 20);
  s.cargo = {}; s.day.ore = G.CAPS.orePerDay; assert.equal(G.mine(s, 1, t += 3000).reason, 'daily_cap');
});
ok('ships + equipment stats, prices and upgrades', () => {
  assert.equal(Object.keys(G.SHIPS).length, 7);
  let s = G.migrate({ credits: 5000 }); s.docked = 'burn-station';
  const base = G.shipStats(s); assert.equal(base.cargo, 20);
  let r = G.buyShip(s, 'prospector'); assert.ok(r.ok); s = r.state; assert.equal(s.ship, 'prospector'); assert.equal(G.shipStats(s).cargo, 48);
  r = G.upgrade(s, 'cargo'); assert.ok(r.ok); s = r.state; assert.equal(G.shipStats(s).cargo, 58);
  r = G.upgrade(s, 'weapon'); s = r.state; assert.ok(G.shipStats(s).dps > base.dps);
  r = G.upgrade(s, 'weapon'); s = r.state; assert.equal(G.upgrade(s, 'weapon').reason, 'maxed'); assert.equal(G.shipStats(s).mineYield, 3);
  assert.equal(G.buyShip({ ...s, docked: 'ashfall-rig' }, 'raptor').reason, 'no_shipyard');
  assert.equal(G.buyShip(s, 'cb1').swapped, true);
  for (const k of G.SLOTS) assert.equal(G.EQUIP[k].cost.length, 4);
});
ok('terminal shipyards sell the tier-III hulls with the hangar prerequisites + prices', () => {
  const PM = ITEMS_PM;
  assert.equal(G.SHIPS.striker.price, PM.striker.price); assert.equal(G.SHIPS.zenith.price, PM.zenith.price);
  assert.equal(G.SHIPS.striker.requires, PM.striker.requires); assert.equal(G.SHIPS.zenith.requires, PM.zenith.requires);
  for (const id of Object.keys(G.SHIPS)) assert.ok(PM[id]?.group === 'Hulls', id + ' is a frontier hull too');
  for (const st of ['burn-station', 'redline']) {
    let s = G.migrate({ credits: 20000 }); s.docked = st;
    const yard = G.view(s, T0).shipyard, ids = yard.map(x => x.id);
    for (const id of ['striker', 'zenith', 'warden']) assert.ok(ids.includes(id), st + ' sells ' + id);
    assert.equal(yard.find(x => x.id === 'striker').locked, true); assert.equal(yard.find(x => x.id === 'striker').requiresName, 'Talon Fighter');
    assert.equal(G.buyShip(s, 'striker').reason, 'locked_hull'); assert.equal(G.buyShip(s, 'zenith').reason, 'locked_hull');
    let r = G.buyShip(s, 'talon'); assert.ok(r.ok); s = r.state;
    assert.equal(G.view(s, T0).shipyard.find(x => x.id === 'striker').locked, false);
    r = G.buyShip(s, 'striker'); assert.ok(r.ok, r.reason); assert.equal(r.total, 2150); s = r.state;
    r = G.buyShip(s, 'warden'); assert.ok(r.ok); s = r.state; r = G.buyShip(s, 'zenith'); assert.ok(r.ok, r.reason); s = r.state;
    assert.equal(s.ship, 'zenith'); assert.equal(G.shipStats(s).hull, 330);
    const again = G.migrate(JSON.parse(JSON.stringify(s))); assert.ok(again.ships.zenith && again.ships.striker, 'saves keep the new hulls');
  }
  // kill switch: off-sale hulls stay owned + flyable but cannot be bought
  process.env.SPACE_GOF_T3 = '0';
  try {
    let s = G.migrate({ credits: 20000 }); s.docked = 'burn-station'; s.ships.talon = 1;
    assert.ok(!G.view(s, T0).shipyard.some(x => x.id === 'striker')); assert.equal(G.buyShip(s, 'striker').reason, 'bad_ship');
    s.ships.striker = 1; assert.ok(G.view(s, T0).shipyard.some(x => x.id === 'striker' && x.owned)); assert.ok(G.buyShip(s, 'striker').ok);
  } finally { delete process.env.SPACE_GOF_T3; }
});
ok('mission board: courier, bounty, defend, mining; pay scales with difficulty; accept/complete', () => {
  const ep = G.boardEpoch(sec), b = G.board('burn-station', ep);
  assert.deepEqual(b.slice(0, 4).map(m => m.type).sort(), ['bounty', 'courier', 'defend', 'mining']);
  assert.ok(b.some(m => m.foe === 'vorr') && b.some(m => m.type === 'escort'), 'race bounty + convoy escort');
  assert.ok(G.board('redline', ep).some(m => m.type === 'raid' && m.target === 'league'), 'Redline pays for convoy raids');
  for (const m of b) assert.equal(m.pay, G.MISSION_TYPES[m.type].base * m.diff);
  assert.equal(b[0].diff, 1, 'first job is always ★1');
  assert.deepEqual(G.board('burn-station', ep), b, 'deterministic');
  let s = G.migrate({ rep: { league: 30 } }); s.docked = 'burn-station';
  const courier = b.find(m => m.type === 'courier');
  let r = G.accept(s, courier.id, T0); assert.ok(r.ok, r.reason); s = r.state;
  assert.equal(G.accept(s, courier.id, T0).reason, 'taken');
  assert.equal(G.complete(s, courier.id, T0).reason, 'not_ready');
  const st = G.STATIONS[courier.to]; s = { ...s, system: st.system, docked: st.id };
  assert.equal(G.complete(s, courier.id, T0 + 5000).reason, 'not_ready', 'courier minimum time');
  r = G.complete(s, courier.id, T0 + 60000); assert.ok(r.ok); assert.equal(r.paid, G.missionPay(s, courier)); assert.ok(r.state.rep.league > 30);
  // bounty progress via kills in the right system
  s = { ...G.migrate({ rep: { league: 30 } }), docked: 'burn-station' };
  const bounty = b.find(m => m.type === 'bounty' && m.foe === 'corsairs'); s = G.accept(s, bounty.id, T0).state; s = { ...s, system: bounty.system, docked: null };
  let t = T0; for (let i = 0; i < bounty.units; i++) { r = G.kill(s, 'corsairs', t += 2000); assert.ok(r.ok); s = r.state; }
  assert.equal(G.kill(s, 'corsairs', t + 100).reason, 'cooldown');
  assert.ok(G.complete(s, bounty.id, t).ok);
  // mining contract consumes ore at the giver
  s = { ...G.migrate({ rep: { league: 30 } }), docked: 'burn-station' };
  const mining = b.find(m => m.type === 'mining'); s = G.accept(s, mining.id, T0).state; s.cargo = { ore: mining.units };
  r = G.complete(s, mining.id, T0); assert.ok(r.ok); assert.equal(r.state.cargo.ore, undefined);
});
ok('reputation gates missions, docking and prices', () => {
  const ep = G.boardEpoch(sec), hard = G.board('burn-station', ep + 1).concat(G.board('burn-station', ep + 2)).find(m => m.diff === 3);
  assert.equal(G.missionOpen(G.migrate(null), hard).reason, 'rep_low');
  assert.ok(G.missionOpen(G.migrate({ rep: { league: 25 } }), hard).ok);
  let s = G.jump(G.migrate({ rep: { corsairs: -60 } }), 'crimson', T0).state;
  assert.equal(G.dock(s, 'redline', T0).reason, 'hostile');
  assert.ok(G.dock({ ...s, saga: { align: -40 } }, 'redline', T0).ok, 'Feared perk docks anyway');
  const good = G.quote('burn-station', 'meds', sec, G.migrate({ rep: { league: 100 } })).buy, bad = G.quote('burn-station', 'meds', sec, G.migrate({ rep: { league: -100 } })).buy;
  assert.ok(good < bad);
  assert.ok(G.shipPrice('talon', { saga: { align: 40 } }, 'burn-station') < G.shipPrice('talon', {}, 'burn-station'), 'League Trust');
});
ok('factions: 3 with home, tag, rank; join by rep or story; faction-only missions', () => {
  assert.equal(Object.keys(G.FACTIONS).length, 3);
  for (const F of Object.values(G.FACTIONS)) assert.ok(G.STATIONS[F.home] && G.STATIONS[F.home].faction === F.id, F.id + ' home');
  let s = G.migrate(null); s = { ...s, docked: 'burn-station' };
  assert.equal(G.joinOpen(s, 'league').reason, 'locked');
  assert.ok(G.joinOpen({ ...s, saga: { obj: 'm3' } }, 'league').ok, 'story point unlocks');
  s.rep.league = 30; let r = G.joinFaction(s, 'league', T0); assert.ok(r.ok); s = r.state;
  assert.equal(s.faction, 'league'); assert.equal(G.tagFor(s), 'LEAGUE · Specialist');
  assert.equal(G.joinFaction({ ...s, rep: { ...s.rep, corsairs: 40 } }, 'corsairs', T0).reason, 'not_at_home');
  const b = G.board('burn-station', G.boardEpoch(sec), 'league'); assert.equal(b.length, 7); assert.ok(b.at(-1).factionOnly);
  assert.equal(G.board('burn-station', G.boardEpoch(sec)).length, 6);
  assert.equal(G.missionOpen(G.migrate(null), b.at(-1)).reason, 'members_only');
  assert.ok(G.leaveFaction(s).ok); assert.equal(G.leaveFaction(s).state.faction, null);
});
ok('save migration: junk, v0, future version, cargo clamp', () => {
  assert.deepEqual(G.migrate('x').v, 1);
  const v0 = G.migrate({ credits: 1234, cargo: { meds: 500, bogus: 3 }, ship: 'raptor' });
  assert.equal(v0.credits, 1234); assert.equal(v0.ship, 'raptor'); assert.ok(v0.ships.raptor); assert.ok(G.cargoUsed(v0) <= G.shipStats(v0).cargo); assert.equal(v0.cargo.bogus, undefined);
  assert.equal(G.migrate({ v: 99 }).futureVersion, 99);
  const v1 = G.migrate({ v: 1, credits: -5, ship: 'talon', ships: {}, eq: { weapon: 9 }, system: 'nowhere', docked: 'redline', rep: { league: 900 }, faction: 'evil' });
  assert.equal(v1.credits, 0); assert.equal(v1.ship, 'cb1'); assert.equal(v1.eq.weapon, 3); assert.equal(v1.system, 'burn'); assert.equal(v1.docked, null); assert.equal(v1.rep.league, 100); assert.equal(v1.faction, null);
  const v = G.view(G.migrate(null), T0); assert.equal(v.factions.length, 3); assert.equal(v.market, null);
});
ok('no real-money paths in the rules', () => {
  const src = fs.readFileSync(new URL('./gof-core.mjs', import.meta.url), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/xrpl|xumm|xaman|payment|wager|\bbet\b/i.test(src));
});
console.log(`gof-core: ${n} groups passed`);

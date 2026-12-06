import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, STATIONS, createMarketState, getStationQuote, tradeAtStation, getShipStats, addCargo, fitItem } from './pilot-market.mjs';

test('all local markets charge more than they pay and each has commodities and outfitting', () => {
  for (const station of Object.values(STATIONS)) {
    let stocked = 0;
    for (const item of Object.values(ITEMS)) {
      const { buy, sell } = getStationQuote(station.id, item.id);
      if (buy) { stocked++; assert.ok(buy > sell && sell > 0, `${station.id} ${item.id}`); }
    }
    assert.ok(stocked >= 20);
  }
  assert.ok(getStationQuote('helios', 'iron').buy < getStationQuote('cinder', 'iron').sell);
  assert.ok(getStationQuote('cinder', 'food').buy < getStationQuote('helios', 'food').sell);
  assert.equal(getStationQuote('cinder', 'vanguard').buy, null);
  assert.equal(getStationQuote('__proto__', 'iron'), null);
});

test('buy and sell account for actual quantities and leave original state intact', () => {
  const original = createMarketState();
  const order = tradeAtStation(original, 'helios', 'cobalt', 'buy', 6);
  assert.equal(order.ok, true);
  assert.equal(order.state.cargo.cobalt, 6);
  assert.equal(original.cargo.cobalt, undefined);
  assert.equal(order.state.credits, original.credits - 6 * getStationQuote('helios', 'cobalt').buy);
  const recycle = tradeAtStation(order.state, 'helios', 'cobalt', 'sell', 6);
  assert.ok(recycle.state.credits < original.credits);
  const shipped = tradeAtStation(order.state, 'cinder', 'cobalt', 'sell', 6);
  assert.ok(shipped.state.credits > original.credits);
  assert.equal(shipped.state.cargo.cobalt, undefined);
  assert.equal(tradeAtStation(original, 'cinder', 'cobalt', 'sell', 1).ok, false);
  assert.equal(tradeAtStation(original, 'cinder', 'cobalt', 'buy', -1).ok, false);
  assert.equal(tradeAtStation(original, 'cinder', 'cobalt', 'buy', 1.5).ok, false);
});

test('mining yields and bought cargo share one weight cap', () => {
  const original = createMarketState();
  const mined = addCargo(original, 'iridium', 10);
  assert.equal(mined.ok, true);
  assert.equal(getShipStats(mined.state).cargoUsed, 30);
  assert.match(addCargo(mined.state, 'iron').reason, /full/);
  assert.equal(tradeAtStation(mined.state, 'helios', 'food', 'buy').state, mined.state);
  assert.equal(addCargo(original, 'gun-basic', 1).ok, false);
});

test('outfitting and hulls change flight stats; active parts cannot be sold', () => {
  const original = { ...createMarketState(), credits: 4200 };
  const bought = tradeAtStation(original, 'veil', 'shield-bastion', 'buy');
  assert.equal(bought.ok, true);
  assert.equal(getShipStats(bought.state).shield, 20);
  assert.equal(fitItem(original, 'shield-bastion').ok, false);
  const equipped = fitItem(bought.state, 'shield-bastion');
  assert.equal(getShipStats(equipped.state).shield, 82);
  assert.equal(tradeAtStation(equipped.state, 'veil', 'shield-bastion', 'sell').ok, false);
  assert.equal(tradeAtStation(equipped.state, 'cinder', 'shield-basic', 'sell').ok, true);
  const hull = tradeAtStation(equipped.state, 'veil', 'vanguard', 'buy');
  assert.equal(tradeAtStation(hull.state, 'veil', 'vanguard', 'buy').ok, false);
  const fitted = fitItem(hull.state, 'vanguard').state;
  assert.equal(getShipStats(fitted).wingSlots, 4);
  assert.equal(getShipStats(fitted).hull, 240);
  const cargo = addCargo(fitted, 'cobalt', 40).state;
  assert.match(fitItem(cargo, 'cb1').reason, /Unload/);
  assert.equal(tradeAtStation(cargo, 'veil', 'vanguard', 'sell').ok, false);
});

test('loading local saves ignores unknown items and unowned fits and bounds cargo', () => {
  const state = createMarketState({ credits: -100, cargo: { iridium: 999, fuel: 999, magic: 1 }, ship: 'iron',
    inventory: { 'laser-pulse': 1, 'gun-basic': 2 }, fitted: { mining: 'laser-pulse', weapon: 'gun-basic', shield: 'laser-pulse' } });
  assert.deepEqual(state.cargo, { iridium: 10 });
  assert.equal(state.credits, 0);
  assert.equal(state.ship, 'cb1');
  assert.equal(state.fitted.weapon, undefined);
  assert.equal(state.fitted.shield, undefined);
  assert.equal(getShipStats(state).mining, 2);
  assert.deepEqual(createMarketState(JSON.parse(JSON.stringify(state))), state);
});

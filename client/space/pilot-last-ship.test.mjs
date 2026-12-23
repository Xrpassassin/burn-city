import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRONTIER_SAVE, airportHull, readFrontierSave, markFlown, preserveFlown, closeToShip } from '../js/space-last-ship.mjs';

const m = (ship, cargo={}) => ({ship,inventory:{cb1:1,talon:1,prospector:1},cargo,credits:220,fitted:{}});
const walletSave = (value) => {
 const map=new Map([[FRONTIER_SAVE,JSON.stringify(value)]]);
 return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
};
test('legacy saves restore the fitted ship until a real flight is logged',()=>{
 const disk=walletSave({market:m('talon'),wing:{xp:7}});
 assert.equal(airportHull(readFrontierSave(disk)),'talon');
 assert.ok(markFlown(disk,'talon'));
 assert.equal(markFlown(disk,'talon'),false);
 const saved=preserveFlown(readFrontierSave(disk),m('prospector'),{xp:8});
 disk.setItem(FRONTIER_SAVE,JSON.stringify(saved));
 assert.equal(airportHull(readFrontierSave(disk)),'talon','a fitting alone is not a flight');
 assert.ok(markFlown(disk,'prospector'));
 assert.equal(airportHull(readFrontierSave(disk)),'prospector');
 assert.deepEqual(readFrontierSave(disk).wing,{xp:8});
 assert.equal(readFrontierSave(disk).market.credits,220);
});
test('fall back to a ship you own and can carry the current cargo in',()=>{
 const unowned={market:{...m('talon'),inventory:{talon:1}},lastFlownShip:'prospector'};
 assert.equal(airportHull(unowned),'talon');
 assert.equal(airportHull({market:m('prospector',{iron:150}),lastFlownShip:'talon'}),'prospector');
 assert.equal(airportHull({market:{ship:'constructor',inventory:{constructor:1}},lastFlownShip:'constructor'}),'cb1');
 assert.equal(markFlown(walletSave(unowned),'prospector'),false);
 assert.equal(airportHull(readFrontierSave({getItem(){throw Error('unavailable');}})),'cb1');
});
test('the parked custom hull is culled in 3D and uses a stable near boundary',()=>{
 const pad={x:0,y:0,z:0};
 assert.equal(closeToShip({x:10,y:50,z:100},pad),true);
 assert.equal(closeToShip({x:200,y:0,z:0},pad),false);
 assert.equal(closeToShip({x:200,y:0,z:0},pad,true),true);
 assert.equal(closeToShip({x:0,y:260,z:0},pad,true),false);
});

// ---- ship choice persistence (Dec 9, 2026)
import { chooseShip, gofShipPlan, noteGofShip, savedChoice, SHIP_SAVE_ON } from '../js/space-last-ship.mjs';
import { createRequire } from 'node:module';
const mv = (ship, extra = {}) => ({ ship, inventory: { cb1: 1, talon: 1, raptor: 1, vanguard: 1, ...extra }, cargo: {}, credits: 900, fitted: {} });
test('an explicit hangar pick is the ship waiting at the airport (owned only)', () => {
 assert.equal(SHIP_SAVE_ON, true);
 const disk = walletSave({ market: mv('vanguard'), lastFlownShip: 'talon' });
 assert.equal(airportHull(readFrontierSave(disk)), 'talon', 'before: the old flown hull');
 assert.ok(chooseShip(disk, 'vanguard'));
 assert.equal(airportHull(readFrontierSave(disk)), 'vanguard');
 assert.equal(chooseShip(disk, 'mender'), false, 'not owned: no claim');
 assert.equal(chooseShip(disk, 'raptor', false), false, '?shipsave=0');
 assert.equal(airportHull(readFrontierSave(disk)), 'vanguard');
});
test('the GoF server ship no longer clobbers a frontier pick on reload', () => {
 // GoF unchanged since the save last saw it → keep the local pick (Vanguard is not even sold by GoF)
 assert.deepEqual(gofShipPlan(mv('vanguard'), 'raptor', 'raptor'), { ship: 'vanguard', chosen: false });
 // first view after this update (no gofShip yet): a non-CB1 owned local pick is the newer one
 assert.deepEqual(gofShipPlan(mv('vanguard'), undefined, 'raptor'), { ship: 'vanguard', chosen: false });
 assert.deepEqual(gofShipPlan(mv('cb1'), undefined, 'raptor'), { ship: 'raptor', chosen: false });
 // a GoF hangar pick (here or on another device): mirrored + remembered
 assert.deepEqual(gofShipPlan(mv('vanguard'), 'raptor', 'talon'), { ship: 'talon', chosen: true });
 // a local pick that is not owned never survives
 assert.deepEqual(gofShipPlan({ ...mv('cb1'), ship: 'warden' }, 'raptor', 'raptor'), { ship: 'raptor', chosen: false });
 // kill switch = old behaviour
 assert.deepEqual(gofShipPlan(mv('vanguard'), 'raptor', 'raptor', false), { ship: 'raptor', chosen: false });
 const disk = walletSave({ market: mv('vanguard') });
 assert.ok(noteGofShip(disk, 'raptor')); assert.equal(noteGofShip(disk, 'raptor'), false);
 assert.deepEqual(savedChoice(disk), { ship: 'vanguard', lastFlownShip: null, gofShip: 'raptor', airport: 'vanguard', on: true });
 // preserveFlown (every frontier store()) keeps gofShip
 assert.equal(preserveFlown(readFrontierSave(disk), mv('talon'), {}).gofShip, 'raptor');
});
test('the choice rides the wallet cloud copy untouched (#848 progress sync)', () => {
 const require = createRequire(import.meta.url);
 const PS = require('../../server/progress-sync.js');
 const blob = JSON.stringify({ market: mv('vanguard'), lastFlownShip: 'vanguard', gofShip: 'raptor', wing: {} });
 const r = PS.sanitize('space', { [FRONTIER_SAVE]: blob, 'bc.space.controls.v1': '{}' }, null, 0, Date.now());
 const back = JSON.parse(r.data[FRONTIER_SAVE]);
 assert.equal(back.market.ship, 'vanguard'); assert.equal(back.lastFlownShip, 'vanguard'); assert.equal(back.gofShip, 'raptor');
 assert.equal(airportHull(back), 'vanguard');
});

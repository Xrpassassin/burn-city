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

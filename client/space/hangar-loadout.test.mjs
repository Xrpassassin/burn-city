import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as G from './gof-core.mjs';

const fresh=()=>({...G.defaultState(),credits:20_000,docked:'burn-station'});
test('old saves keep their active upgrades, not copies across the hangar',()=>{
 let s=G.migrate({...fresh(),ship:'talon',ships:{cb1:1,talon:1},eq:{weapon:3,shield:2,engine:1,cargo:2}});
 assert.equal(G.view(s,1000).hangar.find(h=>h.id==='talon').upgrades[0].level,3);
 assert.equal(G.view(s,1000).hangar.find(h=>h.id==='cb1').upgrades[0].level,1);
 let r=G.upgrade(s,'shield','cb1',1);assert.ok(r.ok);s=r.state;
 assert.equal(s.ship,'talon');assert.equal(s.eq.shield,2);
 assert.equal(G.upgrade(s,'shield','cb1',1).reason,'loadout_changed');
 s=G.migrate(JSON.parse(JSON.stringify(s)));
 assert.equal(G.buyShip(s,'cb1').state.eq.shield,2);
});
test('buy preview moves only selected gear, once, and uses the target cargo bay',()=>{
 let s=fresh();s=G.upgrade(s,'cargo').state;s=G.upgrade(s,'shield').state;s={...s,cargo:{ore:27}};
 const request={from:'cb1',quote:1200,move:['cargo'],expected:{cargo:2}};
 assert.equal(G.buyShip(s,'talon',{...request,move:[]}).reason,'hold_full');
 assert.equal(G.buyShip(s,'talon',{...request,expected:{cargo:1}}).reason,'loadout_changed');
 // A Prospector takes all cargo as stock, but selecting just a shield leaves cargo tech behind.
 const p=G.buyShip(s,'prospector',{from:'cb1',quote:1800,move:['shield'],expected:{shield:2}});
 assert.ok(p.ok);assert.equal(p.state.eq.shield,2);assert.equal(p.state.eqByShip.cb1.shield,1);assert.equal(p.state.eqByShip.cb1.cargo,2);
 assert.equal(G.buyShip(p.state,'talon',request).reason,'loadout_changed');
 assert.equal(G.buyShip(p.state,'cb1').state.eq.cargo,2);
 // With cargo adjusted to physically fit, the cargo module can move atomically.
 s={...s,cargo:{ore:23}};
 const a=G.buyShip(s,'talon',request);assert.ok(a.ok);assert.equal(a.state.eq.cargo,2);assert.equal(a.state.eqByShip.cb1.cargo,1);
 assert.equal(G.buyShip(a.state,'cb1').reason,'hold_full');
});
test('selective hardpoints mount distinct unlocked weapon variants and choose the active bank',()=>{
 let s=G.buyShip(fresh(),'raptor').state;
 s=G.upgrade(G.upgrade(s,'weapon').state,'weapon').state;
 assert.equal(G.activeWeaponLevel(s),3);
 const mount=G.fitWeapon(s,'raptor',1,2,true);assert.ok(mount.ok);s=mount.state;
 assert.equal(G.activeWeaponLevel(s),2);assert.equal(G.shipStats(s).dps,G.EQUIP.weapon.mk[2]);
 assert.equal(G.fitWeapon(s,'raptor',2,2).reason,'weapon_already_fitted');
 assert.equal(G.fitWeapon(s,'raptor',3,1).reason,'bad_slot');
 const other=G.buyShip(s,'prospector',{from:'raptor',move:['weapon']});
 assert.equal(other.reason,'incompatible_mounts');
 const swapped=G.buyShip(s,'cb1');assert.ok(swapped.ok);assert.equal(G.activeWeaponLevel(swapped.state),1);
 const back=G.buyShip(G.migrate(JSON.parse(JSON.stringify(swapped.state))),'raptor');assert.equal(G.activeWeaponLevel(back.state),2);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsCloakLab, contestingPost, createCloak } from './cloak-device.mjs';
import * as K from './conquest-core.mjs';

const local = 'cloak=lab&coop=0&practice=0';
test('only the explicit unrecorded solo lab permits cloaking', () => {
  assert.ok(allowsCloakLab(new URLSearchParams(local)));
  for (const q of ['','cloak=lab', 'cloak=lab&coop=0', 'cloak=lab&practice=0',
    local + '&token=fake123', local + '&visit=1',local + '&loadout=lab']) {
    assert.equal(allowsCloakLab(new URLSearchParams(q)), false, q);
  }
});

test('distance, temporary activation, early reveal, recovery and death eligibility', () => {
  const c = createCloak();
  assert.equal(c.activate(0,false),false);
  assert.equal(c.activate(0,true),true);
  assert.equal(c.activate(1,true),false);
  assert.equal(c.detectable(1,14),true);
  assert.equal(c.detectable(1,15),false);
  assert.equal(c.detectable(1,NaN),true);
  assert.deepEqual(c.status(4.8),{phase:'active',seconds:1});
  assert.equal(c.detectable(5,15),true);
  assert.equal(c.activate(15,true),false);
  assert.equal(c.activate(16,true),true);
  c.reveal(17);
  assert.deepEqual(c.status(17),{phase:'cooldown',seconds:15});
  assert.equal(c.detectable(17,15),true);
});

test('moving into a live capture ring ends cloak before capture but friendly full posts allow it', () => {
  const p = {x:0,z:9,side:'p'};
  assert.ok(contestingPost(p,[{x:0,z:0,own:null,prog:0}],9));
  assert.ok(contestingPost(p,[{x:0,z:0,own:'p',prog:.8}],9));
  assert.ok(!contestingPost(p,[{x:0,z:0,own:'p',prog:1}],9));
  assert.ok(!contestingPost(p,[{x:0,z:0,own:'e',prog:-1}],8));
});

test('enemy drops distant known player and reacquires him after reveal', () => {
  const st = K.createBattle({ sector:'burn-drift', cap:2, humans:1, halo:false });
  st.units.length=0;
  st.map.rocks.length=0;
  const player = K.addUnit(st,'p','trooper',false);
  const enemy = K.addUnit(st,'e','trooper',true);
  Object.assign(player,{x:20,z:0,alive:true});
  Object.assign(enemy,{x:0,z:0,yaw:Math.PI/2,alive:true,target:player.id,seekT:.4});
  const c = createCloak();
  c.activate(0,true);
  st.canNotice = (_u,v,d) => v!==player || c.detectable(st.t,d);
  K.step(st,.05);
  assert.equal(enemy.target,null);
  assert.equal(K.hurt(st,player,1,enemy),1,'cloaking does not change damage');
  c.reveal(st.t);
  enemy.seekT=0;
  K.step(st,.05);
  assert.equal(enemy.target,player.id);
});

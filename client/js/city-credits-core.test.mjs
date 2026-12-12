import test from 'node:test';
import assert from 'node:assert/strict';
import { creditsPreviewAvailable, createCreditsRehearsal, readCreditsSave } from './city-credits-core.mjs';

function run(s){
 assert.ok(s.start('runner').ok);
 assert.ok(s.strike('baton').ok);
 assert.ok(s.strike('baton').ok);
 assert.ok(s.collect().ok);
}

test('the opt-in rehearsal follows registered city destinations and isn’t attached to civilians or other realms',()=>{
 for(const city of ['xrpl','solana','sui'])assert.ok(creditsPreviewAvailable(city,'preview','nia'));
 for(const args of [['xrpl',null,'nia'],['sui','preview','maya'],['ithren','preview','nia']])assert.equal(creditsPreviewAvailable(...args),false);
});
test('only defeat rolls integer bounded credits once and pickup succeeds once',()=>{
 const values=[0,.5,.999], s=createCreditsRehearsal(()=>values.shift());
 for(const expected of [4,6,8]){
  assert.equal(s.start('civilian').ok,false);
  assert.ok(s.start('runner').ok);
  const before=s.state().credits;
  assert.equal(s.collect().ok,false);
  s.strike('baton');assert.equal(s.state().pickup,0);
  s.strike('baton');assert.equal(s.state().pickup,expected);
  assert.equal(s.strike('baton').ok,false);
  assert.equal(s.start('runner').ok,false);
  assert.equal(s.state().credits,before);
  s.collect();assert.equal(s.state().credits,before+expected);
  assert.equal(s.collect().ok,false);
 }
 assert.equal(values.length,0);
});
test('lost hostile drill gives no pickup; a separate rehearsal starts empty',()=>{
 const s=createCreditsRehearsal(()=>{throw new Error('must not roll');});
 s.start('guard');for(let i=0;i<3;i++)s.strike('baton');
 assert.match(s.state().notice,/Drill lost/);
 assert.equal(s.state().fight,null);assert.equal(s.state().pickup,0);
 assert.equal(createCreditsRehearsal().state().credits,0);
});
test('market spends credits, rejects invalid or duplicate purchases and applies ammo and shielding',()=>{
 const s=createCreditsRehearsal(()=>.99);
 assert.equal(s.buy('comet').ok,false);
 assert.equal(s.buy('toString').ok,false);
 for(let i=0;i<8;i++)run(s);
 assert.equal(s.state().credits,64);
 for(const id of ['pulse','cells','shield','comet'])assert.ok(s.buy(id).ok);
 assert.equal(s.state().credits,5);
 assert.deepEqual(s.state().inventory,['pulse','shield','comet']);
 assert.equal(s.buy('pulse').ok,false);
 assert.equal(s.buy('comet').ok,false);
 assert.equal(s.buy('shield').ok,false);
 s.start('guard');assert.equal(s.buy('cells').ok,false);
 assert.ok(s.strike('pulse').ok);
 assert.equal(s.state().fight.player,40);assert.equal(s.state().shield,16);assert.equal(s.state().ammo,11);
 assert.ok(s.strike('pulse').ok);assert.equal(s.state().ammo,10);assert.equal(s.state().pickup,18);
});

test('spent and earned balances, gear and pending pickup round-trip separately from the drill',()=>{
 const original=createCreditsRehearsal(()=>.99);
 for(let i=0;i<5;i++)run(original);
 for(const id of ['pulse','cells','shield'])assert.ok(original.buy(id).ok);
 original.start('guard');original.strike('pulse');
 const mid=createCreditsRehearsal(()=>.99,readCreditsSave(JSON.stringify(original.save())));
 assert.equal(mid.state().fight,null);
 assert.equal(mid.state().ammo,11);
 assert.equal(mid.state().shield,16);
 original.strike('pulse');
 const saved=JSON.stringify(original.save());
 const restored=createCreditsRehearsal(()=>.99,readCreditsSave(saved));
 assert.deepEqual(restored.save(),original.save());
 assert.equal(restored.state().earned,40);
 assert.equal(restored.state().credits,9);
 assert.ok(restored.collect().ok);
 assert.equal(restored.state().earned,58);
 assert.equal(restored.state().credits,27);
 const again=createCreditsRehearsal(()=>.99,readCreditsSave(JSON.stringify(restored.save())));
 assert.equal(again.collect().ok,false);
 assert.equal(again.state().credits,27);
});

test('invalid or unknown browser saves cannot break the practice market',()=>{
 const s={v:1,earned:20,credits:10,ammo:0,shield:0,pickup:0,inventory:[]};
 assert.deepEqual(readCreditsSave(JSON.stringify(s)),s);
 for(const x of [null,'{',JSON.stringify({...s,v:2}),...[
  {credits:21},{earned:-1},{ammo:1e9},{shield:31},{pickup:19},{inventory:['wallet']},
  {inventory:['pulse','pulse']},{inventory:['cells']}
 ].map(p=>JSON.stringify({...s,...p}))]) assert.equal(readCreditsSave(x),null);
});

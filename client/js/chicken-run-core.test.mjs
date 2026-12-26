import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE, FINISH, NPC_RACE_BIRDS, laneX, manualAction, newRace, raceOrder, segmentAt, tickRace } from './chicken-run-core.mjs';
import { TRACKS, awardTraining, jumpRun, newRun, tickTraining, trainingLevel, trainingStats } from './roost-training-core.mjs';

const simulate=(race,n)=>{for(let i=0;i<n;i++)tickRace(race,1/60);return race;};

test('four lanes and deterministic finishing times and finishing order',()=>{
  const a=simulate(newRace({seed:473}),2400), b=simulate(newRace({seed:473}),2400);
  assert.deepEqual(a,b);
  assert.equal(new Set(a.finish).size,4);
  assert(a.birds.every(x=>x.p===FINISH&&x.finishedAt>0));
  assert.deepEqual(raceOrder(a),a.birds.slice().sort((a,b)=>a.finishedAt-b.finishedAt||a.id-b.id).map(x=>x.id));
});
test('training keys match land, water and air; water skill does not make a faster runner',()=>{
  assert.deepEqual(COURSE.map(s=>s.skill),['speed','swimming','flying','climbing','speed']);
  assert.equal(segmentAt(39).skill,'swimming');
  assert.equal(segmentAt(72).skill,'flying');
  const d = (start,xp) => {
    const s=newRace({xp,manual:true});
    s.t=1;s.birds[0].p=start;
    simulate(s,30);
    return s.birds[0].p-start;
  };
  assert.equal(d(12,{swimming:24}),d(12,{}));
  assert(d(44,{swimming:24})>d(44,{}));
  assert(d(77,{flying:24})>d(77,{}));
  assert(d(131,{speed:24})>d(131,{}));
  assert(d(117,{climbing:24})>d(117,{}));
  assert.equal(d(12,{climbing:24}),d(12,{}));
});
test('new drills preserve earlier XP and award only their own completed skill',()=>{
  const delays={speed:.35,swimming:.19,flying:.525,climbing:.425};
  for(const [id,delay] of Object.entries(delays)){
    let r=newRun(id), xp=trainingStats({speed:16,stamina:4});
    assert.deepEqual(awardTraining(xp,r),xp);
    while(!r.done){
      const beat=TRACKS[id].beats[r.index];
      if(beat!==undefined&&r.time>=beat-delay)r=jumpRun(r);
      r=tickTraining(r,.01);
    }
    assert.equal(r.cleared,8);
    const out=awardTraining(xp,r);
    assert.equal(out[id],xp[id]+8);
    assert.equal(out.stamina,4);
    assert.equal(trainingLevel(out,id),id==='speed'?3:1);
  }
});
test('longitudinal range and lane are checked, with a cooldown even on missed pecks',()=>{
  const s=newRace({manual:true});s.t=1;
  const [bird,target]=s.birds;
  target.p=9;
  assert.equal(manualAction(s,'peckRight'),false);
  assert.equal(s.events.at(-1).kind,'miss');
  target.p=0;
  assert.equal(manualAction(s,'peckRight'),false);
  assert.equal(target.stun,0);
  bird.cooldown=0;target.strength=1;
  assert.equal(manualAction(s,'peckRight'),true);
  assert(target.stun>0);assert.equal(bird.stun,0);
});
test('a stronger rival can counter, briefly slowing the attacker',()=>{
  const s=newRace({manual:true,bird:{stats:{power:1}}});
  s.t=1;s.seed=1;s.birds[1].strength=9;
  assert.equal(manualAction(s,'peckRight'),true);
  assert.equal(s.events[0].kind,'counter');
  assert(s.birds[0].stun>0);
  assert.equal(s.birds[1].stun,0);
});
test('only manual mode responds to controls; it cannot act before the start or after finish',()=>{
  const auto=newRace(), manual=newRace({manual:true});
  auto.t=1;
  assert.equal(manualAction(auto,'left'),false);
  assert.equal(manualAction(manual,'left'),false);
  manual.t=1;
  assert(manualAction(manual,'left'));
  simulate(manual,20);
  assert(manual.birds[0].x>laneX(1)+1);
  assert(manualAction(manual,'boost'));
  simulate(manual,15);
  assert(manual.birds[0].energy<1);
  simulate(manual,2400);
  assert.equal(manualAction(manual,'peckLeft'),false);
});
test('the player bird attacks autonomously across seeds and rival strategies create different races',()=>{
  const orders=new Set(), autoPecks=new Set(), identities=new Set();
  const seedRange=Array.from({length:24},(_,i)=>i*0x1234567+1);
  for(const seed of seedRange){
    const r=simulate(newRace({seed}),2400);
    orders.add(r.finish.join(''));
    r.birds.forEach(b=>identities.add(b.style));
    for(const e of r.events)if(e.kind==='peck'||e.kind==='counter')autoPecks.add(e.from);
  }
  assert(orders.size>=3);
  assert.equal(identities.size,5);
  assert(autoPecks.has(0));
  assert(autoPecks.size>=3);
});

test('house races feature four stable trainer-owned rivals, three join every local practice race',()=>{
 const expected=new Map(NPC_RACE_BIRDS.map(b=>[b.key,b]));
 const house=newRace({house:true,manual:true,seed:42});
 assert.equal(new Set(house.birds.map(b=>b.trainer)).size,4);
 assert.equal(house.manual,false);
 assert.equal(manualAction(house,'boost'),false);
 const local=newRace({seed:42});assert.equal(local.birds[0].trainer,undefined);
 assert.deepEqual(local.birds.slice(1).map(b=>b.key),house.birds.slice(0,3).map(b=>b.key));
 for(const b of house.birds){
   const n=expected.get(b.key);assert.equal(b.trainer,n.trainer);
   assert.equal(b.name,n.name);assert.equal(b.feathers,n.feathers);
   assert.deepEqual(b.levels,n.levels);
 }
 simulate(house,2400);assert.equal(house.finish.length,4);
});
test('manual retry keeps the announced rivals in the same lanes',()=>{
 const preview=newRace({seed:0});
 const retry=newRace({seed:preview.originalSeed,manual:true});
 assert.deepEqual(preview.birds.slice(1).map(b=>[b.key,b.lane,b.trainer]),
   retry.birds.slice(1).map(b=>[b.key,b.lane,b.trainer]));
});

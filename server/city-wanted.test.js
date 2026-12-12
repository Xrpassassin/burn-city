const test=require('node:test');
const assert=require('node:assert/strict');
const {makeWanted}=require('./city-wanted');
const players=[
  {id:1,x:4,y:0,z:54,md:'w',seen:true,posAt:1000},
  {id:2,x:5,y:0,z:54,md:'w',seen:true,posAt:1000},
  {id:3,x:5,y:0,z:54,md:'w',seen:true,posAt:1000},
];
function setup() {
  const [a,b,c]=players.map(p=>({...p}));
  const events=[];
  const system=makeWanted(new Map([[1,a],[2,b],[3,c]]),x=>events.push(x),()=>{});
  return {a,b,c,system,events};
}
test('Cannot opt in by a client toggle, theft claim, wrong NPC, far-away or nonwalking presence',()=>{
  const {a,b,c,system}=setup();
  system.handle(a,{op:'toggle'},1000);
  system.handle(a,{op:'theft'},1600);
  system.handle(a,{op:'challenge',npc:'banker'},2200);
  a.x=72;system.handle(a,{op:'challenge',npc:'plaza-patrol'},2800);
  b.md='f';system.handle(b,{op:'challenge',npc:'plaza-patrol'},2500);
  system.handle(c,{op:'challenge',npc:'plaza-patrol'},9000); // no fresh observation
  assert.deepEqual(system.roster(),[]);
});
test('Same-room participants both must challenge; shield soaks pulse and strike; passive cannot attack or be hit',()=>{
  const {a,b,c,system,events}=setup();
  const challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);
  assert.deepEqual(system.roster()[0].slice(0,3),[1,100,50]);
  assert.equal(events[0].why,'challenge');
  system.handle(a,{op:'strike',target:c.id},3000);
  system.handle(c,{op:'strike',target:a.id},3000);
  assert.equal(events.length,1);
  system.handle(b,challenge,3100);
  b.x=10;system.handle(a,{op:'strike',target:b.id},3800);assert.equal(events.length,2);
  b.x=5;system.handle(a,{op:'strike',target:b.id},4400);assert.deepEqual(system.roster()[1].slice(0,3),[2,100,32]);
  system.handle(a,{op:'strike',target:b.id},5100);assert.equal(events.length,3);
  for(const p of [a,b])p.posAt=7601;
  system.tick(7601);assert.deepEqual(system.roster()[0].slice(0,3),[1,100,36]);
  system.handle(b,{op:'leave'},7650);
  system.handle(a,{op:'strike',target:b.id},8100);assert.equal(events.at(-1).why,'leave');
  system.disconnect(a.id);assert.deepEqual(system.roster(),[]);
});
test('Trusted theft hook starts once; disconnect/expiry clears bounded in-memory state',()=>{
  const {a,b,system,events}=setup();
  system.carStolen({...a},1300);
  assert.deepEqual(system.roster(),[]);
  system.carStolen(a,1300);system.carStolen(a,1500);
  assert.equal(events.length,1);assert.equal(events[0].why,'theft');
  system.tick(61300);assert.deepEqual(system.roster(),[]);
  b.posAt=62000;system.carStolen(b,62000);
  b.md='f';system.tick(62001);
  assert.deepEqual(system.roster(),[]);
});

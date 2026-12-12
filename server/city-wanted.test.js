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
  b.x=10;system.observe(b,3800);system.handle(a,{op:'strike',target:b.id},3800);assert.equal(events.length,2);
  b.x=5;system.observe(b,4400);system.handle(a,{op:'strike',target:b.id},4400);assert.deepEqual(system.roster()[1].slice(0,3),[2,100,32]);
  system.handle(a,{op:'strike',target:b.id},5100);assert.equal(events.length,4);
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

test('Heat is server-derived, caps at three, speeds up only the participant patrol, and clears on leaving',()=>{
  const {a,b,c,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol',heat:3};
  system.handle(a,challenge,1100);system.handle(b,challenge,1100);
  const heat=p=>system.roster().find(r=>r[0]===p.id)?.[4];
  const action=(time,target=b,op='strike')=>{
    a.posAt=b.posAt=c.posAt=time;
    system.handle(a,{op,target:target.id,heat:3},time);
  };
  assert.equal(heat(a),1);
  action(2000,b,'heat');action(2600,c);
  assert.equal(heat(a),1);assert.equal(heat(c),undefined);
  action(3200);
  assert.equal(heat(a),2);assert.equal(heat(b),1);
  action(3800); // strike cooldown
  assert.equal(heat(a),2);
  action(4800);action(6400);action(8000);
  assert.equal(heat(a),3);
  assert.deepEqual(events.filter(e=>e.why==='heat').map(e=>e.heat),[2,3]);
  system.tick(8000);
  assert.ok(events.some(e=>e.why==='pulse'&&e.id===a.id));
  let pulses=events.filter(e=>e.why==='pulse'&&e.id===a.id).length;
  for(const p of [a,b,c])p.posAt=11500;
  system.tick(11500);
  assert.equal(events.filter(e=>e.why==='pulse'&&e.id===a.id).length,pulses+1);
  assert.equal(events.filter(e=>e.why==='pulse'&&e.id===b.id).length,1);
  system.handle(a,{op:'leave'},11501);
  assert.equal(heat(a),undefined);assert.equal(events.at(-1).heat,0);
  system.handle(a,challenge,11502);assert.equal(heat(a),1);
});
test('Walk out into a neutral area, stand down immediately, and reject a discontinuous return',()=>{
  const {a,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);
  for(let i=1;i<=5;i++){
    const at=1100+i*1000;
    a.posAt=at;a.x+=5;system.observe(a,at);
  }
  assert.deepEqual(system.roster(),[]);
  assert.equal(events.at(-1).why,'boundary');
  a.x=4;a.posAt=6601;system.handle(a,challenge,6601);
  assert.deepEqual(system.roster(),[],'neutral exit has a short re-entry cooldown');
  a.posAt=11500;system.handle(a,challenge,11500);
  assert.equal(system.roster().length,1);
  a.x=15;a.posAt=11600;system.observe(a,11600);
  assert.deepEqual(system.roster(),[]);
  assert.equal(events.at(-1).why,'movement');
});
test('Independent rival strikes share a victim grace window and never affect passive spectators',()=>{
  const {a,b,c,system,events}=setup(), challenge={op:'challenge',npc:'plaza-patrol'};
  system.handle(a,challenge,1100);system.handle(b,challenge,1100);system.handle(c,challenge,1100);
  system.handle(a,{op:'strike',target:b.id},2800);
  system.handle(c,{op:'strike',target:b.id},2810);
  assert.equal(events.filter(e=>e.id===b.id&&e.why==='strike').length,1);
  system.handle(b,{op:'leave'},2820);
  system.handle(a,{op:'strike',target:b.id},5000);
  assert.equal(events.filter(e=>e.id===b.id&&e.why==='strike').length,1);
});

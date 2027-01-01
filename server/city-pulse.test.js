'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {makeWanted}=require('./city-wanted');
const {layout}=require('./city-blockers');
const V=()=>layout().v;
const {CITY_PULSE:P}=require('../client/js/city-pulse-spec.mjs');

function setup(pulse=true){
  const a={id:1,x:4,y:0,z:54,md:'w',seen:true,posAt:1000};
  const b={...a,id:2,x:9};
  const bystander={...a,id:3};
  const messages=[], events=[];
  const w=makeWanted(new Map([a,b,bystander].map(q=>[q.id,q])),e=>events.push(e),()=>{},{
    citywide:true,pulse,reply:(c,e)=>messages.push({id:c.id,...e})
  });
  for(const c of [a,b])w.handle(c,{op:'street-start',layoutV:V()},1000);
  return {a,b,bystander,w,messages,events};
}

test('Pulse ammo and reload are server-owned; passive targets and spoofed damage do not count',()=>{
  const {a,b,bystander,w,messages,events}=setup();
  const ammo=()=>messages.filter(x=>x.id===1).at(-1);
  assert.equal(ammo().rounds,P.capacity);
  w.handle(a,{op:'pulse-fire',target:bystander.id},1700);
  w.handle(bystander,{op:'pulse-fire',target:a.id},1700);
  assert.equal(ammo().rounds,P.capacity);
  assert.equal(events.filter(x=>x.why==='strike').length,0);
  w.handle(a,{op:'pulse-fire',target:b.id,damage:1000,rounds:999,layoutV:V(),boxes:[]},2200);
  assert.equal(ammo().rounds,5);
  // Body armor (worn by default with the Pulse kit) absorbs 60% first: shield loses 40% of 12 = 4.8.
  assert.equal(w.roster().find(r=>r[0]===b.id)[2],50-P.damage*0.4);
  w.handle(a,{op:'pulse-reload',reserve:999},2800);
  assert.equal(ammo().reloading,true);
  w.handle(a,{op:'pulse-fire',target:b.id},3600);
  assert.equal(ammo().rounds,5);
  w.tick(2800+P.reloadMs);
  assert.equal(ammo().rounds,6);
  assert.equal(ammo().reserve,11);
  assert.equal(ammo().reloading,false);
  w.handle(a,{op:'leave'},4600);
  w.handle(a,{op:'pulse-fire',target:b.id},5200);
  assert.equal(events.filter(x=>x.why==='strike').length,1);
});

test('preview does not extend damage to unknown streets or bypass cover; disabled mode never grants Pulse',()=>{
  const a={id:1,x:5.1,y:0,z:56.3,md:'w',seen:true,posAt:1000},b={...a,id:2,x:8.1};
  const e=[],m=[];
  const w=makeWanted(new Map([[1,a],[2,b]]),x=>e.push(x),()=>{},{citywide:true,pulse:true,reply:(c,x)=>m.push(x)});
  for(const c of [a,b])w.handle(c,{op:'street-start',layoutV:V()},1000);
  w.handle(a,{op:'pulse-fire',target:2,layoutV:V(),boxes:[]},2000);
  assert.equal(e.filter(x=>x.why==='strike').length,0);
  assert.equal(m.filter(x=>x.event==='fired').length,0);
  const limit=layout().bounds.limit;
  const outside={...a,id:3,x:limit+6,z:0};
  const edge={...a,x:limit-2,z:0};
  const v=makeWanted(new Map([[1,edge],[3,outside]]),x=>e.push(x),()=>{},{citywide:true,pulse:true,reply:(c,x)=>m.push(x)});
  for(const c of [edge,outside])v.handle(c,{op:'street-start',layoutV:V()},1000);
  v.handle(edge,{op:'pulse-fire',target:3,layoutV:V()},2000);
  assert.equal(e.filter(x=>x.why==='strike').length,0);
  const off=setup(false);
  off.w.handle(off.a,{op:'pulse-fire',target:2},2500);
  assert.deepEqual(off.messages,[]);
  assert.equal(off.events.filter(x=>x.why==='strike').length,0);
});

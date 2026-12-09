'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const I=require('../server/ithren');
const {FoeWorld,definitions}=require('../server/ithren-foes');
const {heightAt}=require('../client/undercroft/dawnmere-gen.mjs');
const mock=()=>Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0,out:[],send(data){this.out.push(JSON.parse(data));},close(){this.readyState=3;this.emit('close');}});
const transmit=(w,o)=>w.emit('message',JSON.stringify(o));
const latest=(w,e)=>w.out.findLast(m=>m.e===e);
const count=(w,e)=>w.out.filter(m=>m.e===e).length;
const url=(tail='')=>new URL('http://localhost/?mode=ithren'+tail);
const at=(w,d,over={})=>transmit(w,{t:'st',coop:1,alive:true,x:d.x,z:d.z-1,y:heightAt(d.x,d.z),yaw:0,...over});
const hit=(w,d,dmg=99,g=1)=>transmit(w,{t:'foe_hit',id:d.id,gen:g,kind:'heavy',damage:dmg});
const enemy=(w,id)=>latest(w,'snap').foes?.find(e=>e.id===id);
const d={...definitions().find(d=>d.k==='brigand'),max:50,ar:0,respawn:2};

test('two clients share damage, defeat, credits, late join/reconnect and respawn generations',()=>{
 I.reset();
 let now=120000;const savedNow=Date.now;Date.now=()=>now;
 try{
  const a=mock(),b=mock(),pa=I.attach(a,url()),pb=I.attach(b,url());
  assert.equal(pa.shard,pb.shard);
  pa.shard.combat=new FoeWorld({now:()=>now,defs:[d]});
  at(a,d);at(b,d,{x:d.x+0.25});I.tick();
  assert.equal(enemy(a,d.id).hp,50);assert.deepEqual(enemy(a,d.id),enemy(b,d.id));
  hit(a,d);I.tick();assert.equal(enemy(a,d.id).hp,13);
  assert.deepEqual(enemy(a,d.id),enemy(b,d.id));
  assert.equal(latest(a,'foe_hit').amount,37);assert.equal(count(b,'foe_hit'),0);
  hit(a,d);assert.equal(count(a,'foe_hit'),1,'repeat request on same swing is rate-limited');
  hit(b,d);I.tick();
  assert.equal(enemy(a,d.id).s,'dead');assert.deepEqual(enemy(a,d.id),enemy(b,d.id));
  assert.equal(count(a,'foe_kill'),1);assert.equal(count(b,'foe_kill'),1);
  hit(a,d);hit(b,d);assert.equal(count(a,'foe_kill'),1);assert.equal(count(b,'foe_kill'),1);
  const newcomer=mock();I.attach(newcomer,url());at(newcomer,d);I.tick();
  assert.equal(enemy(newcomer,d.id).s,'dead');assert.equal(count(newcomer,'foe_kill'),0);
  const old=latest(a,'init').rk, reconnect=mock();
  I.attach(reconnect,url('&resume='+old));at(reconnect,d);I.tick();
  assert.equal(enemy(reconnect,d.id).s,'dead');assert.equal(count(reconnect,'foe_kill'),0);
  now+=520;I.tick();assert.equal(count(b,'foe_strike'),0,'killing cancels queued attack');
  now+=2000;at(reconnect,d);at(b,d);I.tick();
  assert.equal(enemy(reconnect,d.id).gen,2);assert.equal(enemy(b,d.id).hp,50);
  hit(reconnect,d,9,1);I.tick();assert.equal(enemy(b,d.id).hp,50,'old generation rejected');
  hit(reconnect,d,9,2);I.tick();assert.equal(enemy(b,d.id).hp,41);
 }finally{Date.now=savedNow;I.reset();}
});

test('only live overworld participants in the same shard take synchronized strikes',()=>{
 I.reset();let now=250000;const savedNow=Date.now;Date.now=()=>now;
 try{
  const a=mock(),b=mock(),solo=mock(),pa=I.attach(a,url());I.attach(b,url());I.attach(solo,url());
  pa.shard.combat=new FoeWorld({now:()=>now,defs:[d]});
  at(a,d);at(b,d,{x:d.x+.05});at(solo,d,{coop:0});
  I.tick();assert.equal(enemy(a,d.id).s,'wind');assert.equal(latest(solo,'snap').foes,undefined);
  now+=720;I.tick();
  assert.equal(count(a,'foe_strike'),1);assert.equal(count(b,'foe_strike'),1);assert.equal(count(solo,'foe_strike'),0);
  now+=900;I.tick();assert.equal(count(a,'foe_strike'),1,'strike event is not replayed');
  for(let j=pa.shard.live().length;j<I.CAP;j++)I.attach(mock(),url());
  const outside=mock(),q=I.attach(outside,url());assert.notEqual(pa.shard,q.shard);
  q.shard.combat=new FoeWorld({now:()=>now,defs:[d]});at(outside,d);I.tick();
  hit(a,d);I.tick();assert.equal(enemy(outside,d.id).hp,50,'independent shard');
  at(b,d,{x:d.x+80});hit(b,d);assert.equal(count(b,'foe_hit'),0,'out of range');
  at(b,d,{alive:false});hit(b,d);assert.equal(count(b,'foe_hit'),0,'defeated players cannot hit');
 }finally{Date.now=savedNow;I.reset();}
});

test('client replica animates an acknowledged death without independently awarding loot',async()=>{
 const {createIthrenFoes}=await import('../client/undercroft/ithren-foes.js');
 const G={enemies:[],R:{ENEMY:{wolf:{}}},vale:{heightAt:()=>0},earned:0,onEnemyDeath(){this.earned++;}};
 const make=r=>{const e={k:r.k,alive:true,a:{play(){},hit(){}},dispose(){}};G.enemies.push(e);return e;};
 const view=createIthrenFoes(G,make);
 const row={id:'wild:1:2:3',k:'wolf',gen:1,x:1,z:1,yaw:0,hp:30,max:30,s:'idle',fx:0};
 view.sync([row]);view.sync([{...row,hp:0,s:'dead',fx:2}]);
 assert.equal(G.earned,0);assert.equal(G.enemies[0].alive,false);
 view.award(row);view.award(row);assert.equal(G.earned,1);
 view.sync([{...row,gen:2}]);view.award(row);assert.equal(G.earned,1,'old-generation kill rejected');
 view.clear();assert.equal(G.enemies.length,0);
});

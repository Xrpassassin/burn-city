import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const Moon=require('../server/zombie-moon-relay');
const Z=require('../server/cod');
const {Room}=require('../server/game');
const peak=Date.parse('2026-12-24T01:28:00Z'), day=86400000;
const make=()=>{
 const room=new Room('moon-relay-test','zombie',null);
 room.mapId='cosmodrome'; room.reset(); Z.bind(room);
 return room;
};

test('verified UTC full moon window has exact boundaries; unrelated dates do not trigger live carrier',()=>{
 assert.equal(Moon.hasSignal(peak-day-1),false);
 assert.equal(Moon.hasSignal(peak-day),true);
 assert.equal(Moon.hasSignal(peak),true);
 assert.equal(Moon.hasSignal(peak+day-1),true);
 assert.equal(Moon.hasSignal(peak+day),false);
 assert.equal(Moon.hasSignal(Date.parse('2027-07-18T15:45Z')),true);
 assert.equal(Moon.hasSignal(Date.parse('2029-12-24T01:28Z')),false);
});

test('Ashen uses real interaction points and shared match state for live or replay discovery',()=>{
 for(const live of [false,true]){
  const room=make(), layout=Z.layout(), e=[];
  room.open=1; Moon.init(room,live?peak:peak-day*2);
  const {console,pad}=layout.moonRelay;
  const p={id:1,alive:true,pts:750,up:[],guns:['flamer'],x:console.x,y:0,z:console.z};
  assert.equal(Z.cellAt(console.x,console.z),2);
  assert.equal(Z.cellAt(pad.x,pad.z),7);
  Z.use(room,p,e); assert.equal(e.length,0,'no signal before power and doors');
  room.power=1; Z.use(room,p,e); assert.equal(e.length,0,'no signal through a locked room');
  room.open=0xff; Object.assign(p,pad);
  Z.use(room,p,e); assert.equal(e.length,0,'pad needs the clue');
  Object.assign(p,console,{y:1.2}); Z.use(room,p,e); assert.equal(e.length,0,'no signal from a different floor');
  p.y=0; p.down=1; Z.use(room,p,e); assert.equal(e.length,0,'downed pilots cannot use the relay');
  p.down=0; Z.use(room,p,e); assert.equal(room.snapshot().m[5],1);
  assert.deepEqual(e,[{e:'moon_relay',pad:false,live,by:1}]);
  Z.use(room,p,e); assert.equal(e.length,1,'spam does not replay a transmission');
  room.moonRelay.last-=3000;
  const other={...p,...pad,id:2}; Z.use(room,other,e);
  assert.deepEqual(e[1],{e:'moon_relay',pad:true,live,by:2},'partner can finish the shared clue');
  assert.equal(room.snapshot().m[5],2);
  assert.equal(p.pts,750); assert.equal(other.pts,750);
  assert.deepEqual(other.guns,['flamer']);
  room.reset(); assert.equal(room.snapshot().m[5],0);
 }
});

test('other map and ranked matches never initialize the Easter egg',()=>{
 const room=make();
 room.ranked=true; Moon.init(room,peak); assert.equal(room.moonRelay,null);
 room.ranked=false; room.mapId='refinery'; room.reset();
 assert.equal(room.moonRelay,null);
 assert.equal(room.snapshot().m[5],undefined);
});

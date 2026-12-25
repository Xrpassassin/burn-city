import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeCivicPrecinctChannel} from './civic-precinct-channel.mjs';
const snapshot=(revision,condition)=>({version:1,lastSeq:revision,revision,updatedAt:0,districts:[{id:'civic-plaza',strain:condition==='calm'?0:35,condition}]});
const packet=(t,rev,condition,room='xrpl')=>({t,room,civic:snapshot(rev,condition)});
const make=enabled=>{
  let now=0;const views=[],channel=makeCivicPrecinctChannel({enabled,clock:()=>now});
  channel.subscribe(v=>views.push(v.line));return {channel,views,time:n=>{now=n;}};
};
test('flag off and non-XRPL leave the original sign unchanged',()=>{
  const s={},a=make(false);a.channel.start('xrpl',s);assert.equal(a.channel.accept(s,packet('w',1,'busy')),false);a.channel.suspend();a.channel.poll();assert.deepEqual(a.views,['PRECINCT 1']);
  const b=make(true);b.channel.start('solana',s);assert.equal(b.channel.accept(s,packet('w',1,'busy')),false);assert.deepEqual(b.views,['PRECINCT 1']);
});
test('fresh current welcome + correct room needed; old or stale snapshots ignored',()=>{
  const s={},old={},a=make(true);a.channel.start('xrpl',s);
  assert.equal(a.channel.accept(old,packet('w',1,'busy')),false);
  assert.equal(a.channel.accept(s,packet('civic',1,'busy')),false);
  assert.equal(a.channel.accept(s,packet('w',1,'busy','sui')),false);
  assert.equal(a.channel.accept(s,packet('w',1,'calm')),true);
  assert.equal(a.channel.accept(s,packet('w',2,'busy')),false);
  assert.equal(a.channel.accept(s,packet('civic',2,'stirred')),true);
  assert.equal(a.channel.accept(s,packet('civic',1,'busy')),false);
  assert.deepEqual(a.views,['PRECINCT 1','PLAZA · STATUS UNAVAILABLE','PLAZA · CALM','PLAZA · UNEASY']);
});
test('no server capability or malformed snapshot stays unavailable',()=>{
  const s={},a=make(true);a.channel.start('xrpl',s);
  assert.equal(a.channel.accept(s,{t:'w',room:'xrpl'}),false);
  assert.equal(a.channel.accept(s,{t:'civic',room:'xrpl',civic:{version:1}}),false);
  assert.equal(a.channel.accept(s,packet('civic',1,'calm')),false);
  assert.deepEqual(a.views,['PRECINCT 1','PLAZA · STATUS UNAVAILABLE']);
});
test('stale heartbeat expires; offline and socket reconnect cannot rehydrate from old packet',()=>{
  const s={},n={},a=make(true);a.channel.start('xrpl',s);a.channel.accept(s,packet('w',3,'busy'));
  a.time(5_000);a.channel.accept(s,packet('civic',3,'busy'));assert.equal(a.views.length,3);
  a.time(20_000);a.channel.poll();assert.equal(a.views.at(-1),'PLAZA · STATUS UNAVAILABLE');
  a.time(20_001);a.channel.accept(s,packet('civic',4,'stirred'));assert.equal(a.views.at(-1),'PLAZA · UNEASY');
  assert.equal(a.channel.suspend({}),false);assert.equal(a.channel.suspend(s),true);
  assert.equal(a.channel.accept(s,packet('civic',5,'calm')),false);assert.equal(a.views.at(-1),'PLAZA · STATUS UNAVAILABLE');
  a.channel.start('xrpl',n);assert.equal(a.channel.accept(n,packet('w',1,'calm'),false),false);
  assert.equal(a.channel.accept(s,packet('w',5,'busy')),false);assert.equal(a.channel.accept(n,packet('w',1,'calm')),true);
  assert.equal(a.views.at(-1),'PLAZA · CALM');
});

test('malformed current-room data fails closed without forgetting last accepted revision',()=>{
  const s={},a=make(true);a.channel.start('xrpl',s);a.channel.accept(s,packet('w',5,'stirred'));
  assert.equal(a.channel.accept(s,{t:'civic',room:'xrpl',civic:{version:1}}),false);
  assert.equal(a.views.at(-1),'PLAZA · STATUS UNAVAILABLE');
  assert.equal(a.channel.accept(s,packet('civic',4,'calm')),false);assert.equal(a.views.at(-1),'PLAZA · STATUS UNAVAILABLE');
  assert.equal(a.channel.accept(s,packet('civic',5,'stirred')),true);assert.equal(a.views.at(-1),'PLAZA · UNEASY');
});

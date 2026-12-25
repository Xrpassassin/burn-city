'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createCivicSim,validateSnapshot,HISTORY_LIMIT,RECOVERY_MS}=require('./city-civic-sim');
const event=(seq,at,kind='resident-confront',target='calloway')=>({seq,at,kind,target});
const district=(s,id='civic-plaza')=>s.publicSnapshot().districts.find(d=>d.id===id);
test('fresh world is truthful and no clock-only activity is manufactured',()=>{
  const s=createCivicSim({now:10});
  assert.deepEqual(s.publicSnapshot(),{version:1,lastSeq:0,revision:0,updatedAt:10,districts:[
    {id:'civic-plaza',strain:0,condition:'calm',cause:null},
    {id:'ring-road',strain:0,condition:'calm',cause:null}
  ],history:[]});
  assert.deepEqual(s.advance(999999),{ok:true,changed:false});
  assert.equal(s.publicSnapshot().history.length,0);
  assert.ok(validateSnapshot(s.snapshot()));
});
test('accepted existing named NPC and courier event retain distinct places and reasons',()=>{
  const s=createCivicSim({now:100});
  assert.equal(s.accept(event(1,100)).ok,true);
  assert.equal(s.accept(event(2,100,'resident-confront','dex')).ok,true);
  assert.equal(s.accept(event(3,100,'courier-stop','xrp-courier-1')).ok,true);
  assert.deepEqual(district(s),{id:'civic-plaza',strain:24,condition:'busy',cause:'event:2'});
  assert.deepEqual(district(s,'ring-road'),{id:'ring-road',strain:4,condition:'stirred',cause:'event:3'});
  assert.deepEqual(s.publicSnapshot().history.map(e=>[e.id,e.kind,e.target,e.district]),[
    ['event:1','resident-confront','calloway','civic-plaza'],['event:2','resident-confront','dex','civic-plaza'],
    ['event:3','courier-stop','xrp-courier-1','ring-road']
  ]);
  assert.ok(validateSnapshot(s.snapshot()));
});
test('closed schema rejects external/dynamic events, identity data, stale time and gaps without mutation',()=>{
  const s=createCivicSim({now:100});
  const snap=s.snapshot();
  const bad=[
    event(1,100,'resident-confront','rowan-hale'),event(1,100,'resident-confront','arbitrary-npc'),
    event(1,100,'courier-stop','unknown-car'),event(1,100,'theft','calloway'),
    event(1,100,'district-calm',null),event(1,100,'__proto__','calloway'),
    event(1,100,'token-trade','BURN'),event(1,100,'strike','calloway'),
    {...event(1,100),wallet:'noise'},{...event(1,100),district:'untrusted'},
    {...event(1,100),chat:'noise'},event(1,99),event(2,101),event(1,NaN),event(1,-1),
    event(0,100),event(1.5,100),event(1,Number.MAX_SAFE_INTEGER),[],null
  ];
  for(const x of bad){assert.equal(s.accept(x).ok,false);assert.deepEqual(s.snapshot(),snap);}
  assert.equal(s.advance(99).ok,false);assert.deepEqual(s.snapshot(),snap);
});
test('absolute recovery gives the same exact chronology for fine ticks and large offline jumps',()=>{
  const a=createCivicSim({now:100}), b=createCivicSim({now:100});
  for (const s of [a,b]){
    s.accept(event(1,100,'resident-confront','dex'));
    s.accept(event(2,100,'courier-stop','xrp-courier-1'));
  }
  for(let t=100;t<=160000;t+=100){a.advance(t);}
  b.advance(160000);
  assert.deepEqual(a.snapshot(),b.snapshot());
  const rec=b.publicSnapshot().history.slice(2);
  assert.deepEqual(rec.map(e=>[e.kind,e.district,e.cause,e.at]),[
    ['district-calm','ring-road','event:2',10100],
    ['district-calm','civic-plaza','event:1',30100]
  ]);
  assert.equal(district(b).strain,0);assert.equal(district(b,'ring-road').strain,0);
  assert.ok(validateSnapshot(b.snapshot()));
  b.advance(9e12);assert.deepEqual(b.publicSnapshot().history.slice(2),rec);
});
test('interleaving incidents preserves the original recovery cadence and the latest cause',()=>{
  const a=createCivicSim({now:100}),b=createCivicSim({now:100});
  for(const s of [a,b])s.accept(event(1,100));
  a.advance(100+RECOVERY_MS);a.advance(100+RECOVERY_MS+10);
  for(const s of [a,b])s.accept(event(2,100+RECOVERY_MS+10,'resident-confront','dex'));
  assert.deepEqual(a.snapshot(),b.snapshot());
  assert.equal(district(a).strain,20);
  a.advance(100+6*RECOVERY_MS);b.advance(100+6*RECOVERY_MS);
  assert.deepEqual(a.snapshot(),b.snapshot());
  assert.deepEqual(a.publicSnapshot().history.at(-1),{id:'recovery:civic-plaza:2',seq:2,at:60100,kind:'district-calm',target:null,district:'civic-plaza',cause:'event:2'});
});
test('cap and bounded chronology, replay receipts survive restore even after old entries evicted',()=>{
  const a=createCivicSim({now:0});
  for(let seq=1;seq<=200;seq++)assert.ok(a.accept(event(seq,seq)).ok);
  assert.equal(district(a).strain,100);
  assert.equal(a.publicSnapshot().history.length,HISTORY_LIMIT);
  assert.equal(a.publicSnapshot().history[0].seq,200-HISTORY_LIMIT+1);
  const snap=a.snapshot();assert.ok(validateSnapshot(snap));
  const b=createCivicSim({snapshot:JSON.parse(JSON.stringify(snap))});
  assert.deepEqual(b.snapshot(),snap);
  for(const seq of [1,100,200])assert.deepEqual(b.accept(event(seq,201)),{ok:false,why:'replay'});
  assert.deepEqual(b.accept(event(202,201)),{ok:false,why:'gap'});
  assert.deepEqual(b.snapshot(),snap);
  assert.ok(a.accept(event(201,201)).ok);assert.ok(b.accept(event(201,201)).ok);
  a.advance(1e9);b.advance(1e9);
  assert.deepEqual(a.snapshot(),b.snapshot());
  assert.equal(b.publicSnapshot().history.length,HISTORY_LIMIT);
  assert.ok(validateSnapshot(b.snapshot()));
});
test('snapshots are isolated, no player identifier or private source field survives',()=>{
  const a=createCivicSim({now:100});
  a.accept(event(1,100));
  const one=a.publicSnapshot(),two=a.publicSnapshot(),privateCopy=a.snapshot();
  one.districts[0].strain=99;one.history[0].target='noise';privateCopy.districts['civic-plaza'].cause.id='noise';
  assert.deepEqual(a.publicSnapshot(),two);
  const json=JSON.stringify(two);
  for(const key of ['wallet','acct','chat','playerId','ip','nextRecoveryAt'])assert.ok(!json.includes('"'+key+'"'));
});
test('invalid or unknown snapshot state refuses restart, not silent fabrication',()=>{
  const a=createCivicSim({now:100});a.accept(event(1,100));
  const invalid=[
    {...a.snapshot(),version:2},{...a.snapshot(),lastSeq:0},{...a.snapshot(),at:99},
    {...a.snapshot(),history:[]},{...a.snapshot(),privatePlayer:'x'},
    {...a.snapshot(),districts:{...a.snapshot().districts,'unknown':{}}},
    {...a.snapshot(),history:[{...a.snapshot().history[0],kind:'wallet-transfer'}]},
    {...a.snapshot(),history:[{...a.snapshot().history[0],district:'unknown'}]},
    {...a.snapshot(),districts:{...a.snapshot().districts,'civic-plaza':{strain:4,nextRecoveryAt:99,cause:a.snapshot().history[0]}}}
  ];
  for(const x of invalid){assert.equal(validateSnapshot(x),false);assert.throws(()=>createCivicSim({snapshot:x}),/invalid civic snapshot/);}
});

test('wire revision includes each effective recovery step and is independent of cadence',()=> {
  const a=createCivicSim({now:100}),b=createCivicSim({now:100});
  for(const s of [a,b])s.accept(event(1,100));
  a.advance(10100);assert.equal(a.publicSnapshot().revision,2);
  assert.equal(a.publicSnapshot().lastSeq,1);assert.equal(a.publicSnapshot().updatedAt,10100);
  a.advance(20201);a.advance(30201);b.advance(30201);
  assert.deepEqual(a.publicSnapshot(),b.publicSnapshot());
  assert.equal(b.publicSnapshot().revision,4);assert.equal(b.publicSnapshot().updatedAt,30100);
  b.advance(100000);assert.deepEqual(a.publicSnapshot(),b.publicSnapshot());
  assert.ok(validateSnapshot(b.snapshot()));
});

test('peaceful support reduces the latest actual incident once, preserves causal history, and cannot manufacture recovery',()=>{
  const s=createCivicSim({now:1000});
  const support=(seq,at,causeSeq=1,target='dex')=>({seq,at,kind:'resident-support',target,causeSeq});
  const before=s.snapshot();assert.equal(s.accept(support(1,1100)).ok,false);assert.deepEqual(s.snapshot(),before);
  assert.ok(s.accept(event(1,1100,'resident-confront','dex')).ok);
  const incident=s.snapshot();assert.equal(s.accept(support(2,1100)).ok,false);assert.equal(s.accept(support(2,5000,1,'calloway')).ok,false);assert.deepEqual(s.snapshot(),incident);
  assert.ok(s.accept(support(2,5100)).ok);assert.equal(district(s).strain,8);
  assert.deepEqual(s.publicSnapshot().history[1],{id:'event:2',seq:2,at:5100,kind:'resident-support',target:'dex',district:'civic-plaza',cause:'event:1'});
  const paid=s.snapshot();assert.ok(validateSnapshot(paid));assert.equal(s.accept(support(3,5200)).ok,false);assert.deepEqual(s.snapshot(),paid);
  assert.deepEqual(createCivicSim({snapshot:paid}).publicSnapshot(),s.publicSnapshot());
  s.advance(21100);assert.equal(district(s).strain,0);assert.deepEqual(s.publicSnapshot().history.at(-1),{id:'recovery:civic-plaza:2',seq:2,at:21100,kind:'district-calm',target:null,district:'civic-plaza',cause:'event:2'});
  assert.ok(validateSnapshot(s.snapshot()));
  const bad=JSON.parse(JSON.stringify(paid));bad.history[1].cause='event:2';assert.equal(validateSnapshot(bad),false);
  const settled=createCivicSim({now:0});settled.accept(event(1,1000,'resident-confront','dex'));
  const pre=settled.snapshot();assert.equal(settled.accept(support(2,21000)).ok,false,'natural recovery below threshold even if not ticked');assert.deepEqual(settled.snapshot(),pre);
});

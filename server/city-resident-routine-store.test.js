'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {createCityRoutineStore,validRecord,MEMORY_TTL_MS,DANGER_MS}=require('./city-resident-routine-store');
const {createCivicRoomBridge}=require('./city-civic-bridge');
const {createCivicSim}=require('./city-civic-sim');
const {makeResidents,ROUTES}=require('./city-residents');
const {createRoutine,recordRoutineDisturbance}=require('./city-residents-routine');
const row=(r,id)=>r.snapshot().find(q=>q[0]===id);
const advance=(r,from,to)=>{for(let t=from;t<=to;t+=250)r.tick(t);};
const room=r=>({key:'xrpl',wanted:{citywide:true},residents:r});
test('actual accepted event and completed visit survive empty room and restart; no saved pose, replay or stale cause',()=>{
  const dir=mkdtempSync(join(tmpdir(),'aion-routine-unit-')),filename=join(dir,'world.db');
  let store=createCityRoutineStore({filename});
  try{
    const r=makeResidents(()=>{},{routine:true,routineStore:store,now:1000}),b=createCivicRoomBridge({enabled:true,routineStore:store});
    const live=room(r);
    advance(r,1250,4000);const dex=row(r,'dex'),cal=row(r,'calloway');
    assert.equal(dex[9],1);assert.equal(cal[9],0);assert.ok(dex[3]>56);
    assert.ok(store.loadRoutine('dex',4000).episodes.some(e=>e.kind==='visit'&&e.place==='dex-plaza-1'));
    assert.equal(b.confront(live,'dex',{x:99,y:0,z:55},4000),false);
    assert.equal(store.loadCivic(),null,'rejected poses cannot allocate persistent causes');
    assert.equal(b.confront(live,'dex',{x:3,y:0,z:dex[3]},4000),true);
    assert.equal(store.loadCivic().lastSeq,1);
    const saved=store.loadRoutine('dex',4000),other=store.loadRoutine('calloway',4000);
    assert.deepEqual(saved.danger,{index:1,at:4000,until:4000+DANGER_MS,seq:1,target:'dex'});
    assert.deepEqual(other.danger,{index:0,at:4000,until:4000+DANGER_MS,seq:1,target:'dex'});
    assert.deepEqual(Object.keys(saved).sort(),['danger','episodes','id','lastSeq','updated','version']);
    assert.ok(saved.episodes.every(e=>e.kind==='visit'));
    // Empty room creates fresh route authority with canonical safe spawn,
    // re-opens the goal choice using the actual surviving event evidence.
    const reset=makeResidents(()=>{},{routine:true,routineStore:store,now:5000});
    const d=row(reset,'dex'),c=row(reset,'calloway');
    assert.deepEqual(d.slice(1,4),[4,0,54]);assert.deepEqual(c.slice(1,4),[-9,0,54]);
    assert.deepEqual(d.slice(7),['normal','aion-routine',0,'recent-disturbance',1]);
    assert.deepEqual(c.slice(7),['normal','aion-routine',1,'recent-disturbance',1]);
    assert.equal(d[5],0);assert.equal(c[5],1);
    advance(reset,5250,6500);assert.ok(row(reset,'calloway')[1]>-8);
    // A process has no room objects, not merely a browser refresh.
    store.close();store=createCityRoutineStore({filename});
    const resumed=makeResidents(()=>{},{routine:true,routineStore:store,now:7000}),bridge=createCivicRoomBridge({enabled:true,routineStore:store}),fresh=room(resumed);
    assert.equal(bridge.welcome(fresh,7000).lastSeq,1);assert.equal(row(resumed,'dex')[11],1);
    assert.equal(row(resumed,'dex')[3],54);assert.equal(row(resumed,'dex')[7],'normal');
    const restored=createRoutine(ROUTES[1],7000,store);assert.ok(restored.mind.places.get('dex-plaza-1').visits>0,'physically completed visit informs restored mind');assert.equal(recordRoutineDisturbance(restored,1,7000,'dex'),false,'old accepted ID cannot be reused after restoration');
    assert.equal(bridge.confront(fresh,'dex',{x:3,y:0,z:54},7000),true);
    assert.equal(store.loadCivic().lastSeq,2,'later real incident gets next durable sequence');
    const rollback=createCivicRoomBridge({enabled:true,routineStore:store});
    assert.equal(rollback.welcome(fresh,6999),null,'future durable clock is dormant until wall time catches up');
    assert.equal(rollback.welcome(fresh,7000).lastSeq,2);
    assert.equal(store.loadRoutine('dex',7000).lastSeq,2);
    const expiredAt=7000+DANGER_MS+1,expired=store.loadRoutine('dex',expiredAt);
    assert.equal(expired.danger,null);
    const cold=makeResidents(()=>{},{routine:true,routineStore:store,now:expiredAt});
    assert.equal(row(cold,'dex')[9],1);assert.notEqual(row(cold,'dex')[10],'recent-disturbance');
    assert.deepEqual(store.loadRoutine('dex',expiredAt+MEMORY_TTL_MS).episodes,[]);
    assert.equal(store.loadRoutine('dex',6000),null,'future record never restores on clock rollback');
  }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('strict record caps, missing/mismatched event, monotonic seq and corruption fail closed',()=>{
  const db=new DatabaseSync(':memory:'),s=createCityRoutineStore({db});
  try{
    const r={version:1,id:'dex',updated:1000,lastSeq:1,episodes:[],danger:{index:1,at:1000,until:1000+DANGER_MS,seq:1,target:'dex'}};
    assert.equal(validRecord(r,'dex'),true);
    assert.equal(s.saveRoutine(r),false,'cannot persist disturbance without a civic receipt');
    const sim=createCivicSim({now:1000});assert.equal(sim.accept({seq:1,at:1000,kind:'resident-confront',target:'calloway'}).ok,true);
    assert.equal(s.saveCivic(sim.snapshot()),true);
    assert.equal(s.saveRoutine(r),false,'wrong target not a causal receipt');
    assert.equal(s.saveRoutine({...r,danger:{...r.danger,target:'calloway',at:999,until:999+DANGER_MS}}),false,'wrong timestamp not a causal receipt');
    const ok={...r,danger:{...r.danger,target:'calloway'}};assert.equal(s.saveRoutine(ok),true);
    assert.equal(s.loadRoutine('dex',1000).danger.seq,1);
    sim.advance(2000);assert.equal(s.saveCivic(sim.snapshot()),true);assert.equal(s.loadRoutine('dex',1500),null,'no memory from a future civic clock');
    assert.equal(s.saveRoutine({...ok,updated:999}),false);
    assert.equal(s.saveRoutine({...ok,lastSeq:0,danger:null}),false);
    assert.equal(s.saveCivic(createCivicSim({now:1000}).snapshot()),false);
    for(const malformed of [{...ok,position:[4,0,54]},{...ok,id:'maya'},{...ok,episodes:Array.from({length:17},()=>({kind:'visit',at:1000,place:'dex-plaza-0'}))},
      {...ok,episodes:[{kind:'danger',at:1000,place:'dex-plaza-0'}]},{...ok,episodes:[{kind:'visit',at:1000,place:'other-place'}]},{...ok,danger:{...ok.danger,until:1000+DANGER_MS+1}}])
      assert.equal(s.saveRoutine(malformed),false);
    db.prepare('UPDATE aion_city_routine SET state=? WHERE id=?').run(JSON.stringify({...ok,danger:{...ok.danger,target:'dex'}}),'dex');
    assert.equal(s.loadRoutine('dex',2001).danger,null,'mismatched existing cause never restored');
    db.prepare('UPDATE aion_city_routine SET state=? WHERE id=?').run('{"bad":1}','dex');
    assert.equal(s.loadRoutine('dex',2001),null);
    db.prepare('UPDATE aion_city_routine SET state=? WHERE id=?').run('null','civic');
    assert.throws(()=>createCityRoutineStore({db}),/invalid durable civic snapshot/);
    assert.equal(db.prepare('SELECT count(*) n FROM aion_city_routine').get().n,2,'bounded fixed records only');
  }finally{db.close();}
});

test('compacted civic history never becomes an unsupported live causal choice',()=>{
  const s=createCityRoutineStore();
  try{
    const sim=createCivicSim({now:1000});
    assert.equal(sim.accept({seq:1,at:1000,kind:'resident-confront',target:'dex'}).ok,true);assert.equal(s.saveCivic(sim.snapshot()),true);
    const r={version:1,id:'dex',updated:1000,lastSeq:1,episodes:[{kind:'visit',at:999,place:'dex-plaza-1'}],
      danger:{index:1,at:1000,until:1000+DANGER_MS,seq:1,target:'dex'}};
    assert.equal(s.saveRoutine(r),true);
    for(let seq=2;seq<=34;seq++){
      assert.equal(sim.accept({seq,at:1000+seq*100,kind:'courier-stop',target:'xrp-courier-1'}).ok,true);assert.equal(s.saveCivic(sim.snapshot()),true);
    }
    assert.ok(!s.loadCivic().history.some(e=>e.id==='event:1'));
    const loaded=s.loadRoutine('dex',5000);assert.equal(loaded.danger,null);assert.deepEqual(loaded.episodes,r.episodes);
    const r2=makeResidents(()=>{},{routine:true,routineStore:s,now:5000});
    assert.equal(row(r2,'dex')[9],1);assert.notEqual(row(r2,'dex')[10],'recent-disturbance');
  }finally{s.close();}
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {namedResidentPolicy,namedResidentWithdrawalPolicy}=require('./city-residents-policy');
const {infamousEnabled,infamousStreetsEnabled}=require('./city-wanted');
const prod={FLY_APP_NAME:'burn-city-game',DRY_RUN:'false'};
const plan=(env,room='xrpl')=>namedResidentPolicy(room,infamousEnabled(room,env)&&infamousStreetsEnabled(env),env);
const off={residents:false,routine:false,civic:false}, on={residents:true,routine:true,civic:true};

test('ordinary deployed XRPL citywide enables only the two named routine capabilities',()=>{
 assert.deepEqual(plan(prod),on);
 assert.deepEqual(plan({...prod,NODE_ENV:'development'}),on,'same production host rule as existing INFAMOUS');
 assert.deepEqual(plan({...prod,CITY_INFAMOUS:'0'}),off);
 assert.deepEqual(plan({...prod,CITY_INFAMOUS_STREETS:'0'}),off);
 assert.deepEqual(plan({...prod,DRY_RUN:'true'}),off,'no citywide admission on dry run alone');
 assert.deepEqual(plan({...prod,DRY_RUN:'true',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1'}),on,'isolated test with the same production-name policy');
 for(const room of ['solana','sui','ethereum','base','avalanche','bnb'])assert.deepEqual(plan({...prod,CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_ROUTINE:'1',CITY_CIVIC_SIM:'1'},room),off);
});
test('each independent rollback retains only previously allowed dependencies',()=>{
 assert.deepEqual(plan({...prod,CITY_SHARED_RESIDENT:'0'}),off);
 assert.deepEqual(plan({...prod,CITY_SHARED_RESIDENT_ROUTINE:'0'}),{residents:true,routine:false,civic:false});
 assert.deepEqual(plan({...prod,CITY_CIVIC_SIM:'0'}),{residents:true,routine:true,civic:false});
 assert.deepEqual(plan({...prod,NPC_SHARED_MEMORY:'0'}),{residents:true,routine:false,civic:false});
 assert.deepEqual(plan({...prod,CITY_SHARED_RESIDENT:'0',CITY_CIVIC_SIM:'1'}),{residents:false,routine:false,civic:true},'existing explicitly enabled courier-only civic allowed; no synthetic resident');
});
test('legacy local previews and their old timings stay unchanged',()=>{
 const local={CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1'};
 assert.deepEqual(plan(local),off);
 assert.deepEqual(plan({...local,CITY_SHARED_RESIDENT:'1'}),{residents:true,routine:false,civic:false});
 assert.deepEqual(plan({...local,CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_ROUTINE:'1',CITY_CIVIC_SIM:'1'}),on);
 assert.deepEqual(plan({...local,CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_SOCIAL:'1',CITY_CIVIC_SIM:'1'}),{residents:true,routine:false,civic:true});
 for(const flag of ['CITY_SHARED_RESIDENT_OFFICER','CITY_SHARED_RESIDENT_SOCIAL','CITY_SHARED_RESIDENT_DECISIONS','CITY_SHARED_RESIDENT_HELP','CITY_SHARED_TRAFFIC']){
  assert.deepEqual(plan({...prod,[flag]:'1'}),{residents:true,routine:false,civic:false},flag);
  assert.deepEqual(plan({...prod,[flag]:'1',CITY_SHARED_RESIDENT_ROUTINE:'1'}),on,flag+' explicit routine');
 }
});

test('conditional executive withdrawal defaults only on the existing public XRPL routine and civic path',()=>{
 const withdrawal=(env,room='xrpl')=>namedResidentWithdrawalPolicy(room,infamousEnabled(room,env)&&infamousStreetsEnabled(env),env);
 assert.equal(withdrawal(prod),true);
 assert.equal(withdrawal({...prod,DRY_RUN:'true'}),false);
 assert.equal(withdrawal({...prod,DRY_RUN:'true',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1'}),true);
 for(const flag of ['CITY_INFAMOUS','CITY_INFAMOUS_STREETS','CITY_SHARED_RESIDENT','CITY_SHARED_RESIDENT_ROUTINE','CITY_CIVIC_SIM','CITY_SHARED_RESIDENT_WITHDRAWAL','NPC_SHARED_MEMORY'])
  assert.equal(withdrawal({...prod,[flag]:'0'}),false,flag);
 for(const room of ['solana','sui','ethereum','base','avalanche','bnb'])
  assert.equal(withdrawal({...prod,CITY_SHARED_RESIDENT_WITHDRAWAL:'1'},room),false,room);
 const local={CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1',CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_ROUTINE:'1',CITY_CIVIC_SIM:'1'};
 assert.equal(withdrawal(local),false);
 assert.equal(withdrawal({...local,CITY_SHARED_RESIDENT_WITHDRAWAL:'1'}),true);
 for(const legacy of ['CITY_SHARED_RESIDENT_OFFICER','CITY_SHARED_RESIDENT_SOCIAL','CITY_SHARED_RESIDENT_DECISIONS','CITY_SHARED_RESIDENT_HELP','CITY_SHARED_TRAFFIC']){
  const env={...prod,[legacy]:'1',CITY_SHARED_RESIDENT_ROUTINE:'1'};
  assert.equal(withdrawal(env),false,legacy);
  assert.equal(withdrawal({...env,CITY_SHARED_RESIDENT_WITHDRAWAL:'1'}),true,legacy+' explicit');
 }
});

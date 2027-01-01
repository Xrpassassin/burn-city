'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const E=require('../client/js/city-npc-economy-core.mjs');
const {createNpcEconomyStore}=require('./city-npc-economy-store');
const {makeResidents,OFFICER_ROUTE,dutyRoute,DUTY_WALK,DUTY_HOLD_MS}=require('./city-residents');
const id=OFFICER_ROUTE.id;
const duty=(seq=1,startedAt=1000)=>({npc:id,seq,target:'dex',startedAt,completedAt:startedAt+9000});
const total=s=>s.reserve+Object.values(s.accounts).reduce((n,a)=>n+a.bank+a.cash,0)+Object.values(s.businesses).reduce((n,v)=>n+v,0);
test('finite fictional payroll, distinct stable bank and cash, no user/real-token state',()=>{
 const start=E.initialEconomy();assert.ok(E.validEconomy(start));assert.equal(total(start),E.INITIAL_RESERVE);assert.equal(E.chooseNpcShop(start,{npc:id,eligible:['coffee'],need:'meal'}),null);
 const r=E.applyCompletedDuty(start,duty());assert.ok(r.ok);assert.equal(start.revision,0);assert.equal(r.state.revision,1);
 assert.deepEqual(r.state.accounts[id],{bank:24,cash:6,earned:30,spent:0,lastVisit:null});assert.equal(r.state.reserve,E.INITIAL_RESERVE-30);assert.equal(total(r.state),E.INITIAL_RESERVE);
 assert.deepEqual(r.state.accounts.calloway,start.accounts.calloway);assert.deepEqual(r.state.accounts.dex,start.accounts.dex);
 assert.equal(E.applyCompletedDuty(r.state,duty()).ok,false);assert.equal(E.applyCompletedDuty(r.state,duty(2,999)).ok,false);
 assert.equal(E.applyCompletedDuty(r.state,{...duty(3,12000),npc:'dex'}).ok,false);
 assert.equal(E.applyCompletedDuty(r.state,{...duty(3,12000),wallet:'rFake'}).ok,false);
 const next=E.applyCompletedDuty(r.state,duty(1,12000));assert.ok(next.ok,'new real later clock after host sequence restart');
 assert.equal(next.state.accounts[id].bank,48);assert.equal(total(next.state),E.INITIAL_RESERVE);
});
test('pure shop choice/transfer is bounded and distinct from the absent live shop authority',()=>{
 let s=E.applyCompletedDuty(E.initialEconomy(),duty()).state;
 assert.deepEqual(E.chooseNpcShop(s,{npc:id,eligible:['mart','coffee'],need:'meal'}),{shop:'coffee',method:'cash',price:4,reason:'personal-preference'});
 assert.equal(E.chooseNpcShop(s,{npc:'dex',eligible:['coffee','arcade'],need:'recreation'}),null);
 assert.equal(E.chooseNpcShop(s,{npc:id,eligible:['coffee','invented'],need:'meal'}),null);
 const visit={npc:id,shop:'coffee',method:'cash',visitSeq:1,arrivedAt:11000};
 const a=E.applyVerifiedShopVisit(s,visit);assert.ok(a.ok);s=a.state;assert.equal(s.accounts[id].cash,2);assert.equal(s.businesses.coffee,4);assert.equal(total(s),E.INITIAL_RESERVE);
 assert.equal(E.applyVerifiedShopVisit(s,visit).ok,false);assert.equal(E.applyVerifiedShopVisit(s,{...visit,visitSeq:2,arrivedAt:11001}).ok,false);
 assert.deepEqual(E.chooseNpcShop(s,{npc:id,eligible:['mart'],need:'supplies'}),{shop:'mart',method:'bank',price:6,reason:'current-need'});
 const b=E.applyVerifiedShopVisit(s,{...visit,shop:'mart',method:'bank',visitSeq:2,arrivedAt:12000});
 assert.ok(b.ok);assert.equal(b.state.accounts[id].bank,18);assert.equal(b.state.businesses.mart,6);assert.equal(total(b.state),E.INITIAL_RESERVE);
 assert.equal(E.publicEconomy(b.state).shopAuthority,false);assert.equal(E.readPublicEconomy({...E.publicEconomy(b.state),shopAuthority:true}),null);
 assert.equal(E.applyVerifiedShopVisit(s,{...visit,shop:'mart',method:'bank',arrivedAt:999}).ok,false);
});
test('journal bound and stale replay prevention survive many real receipt sequences',()=>{
 let s=E.initialEconomy();for(let i=1;i<=40;i++){const r=E.applyCompletedDuty(s,duty(i,i*20000));assert.ok(r.ok);s=r.state;assert.ok(E.validEconomy(s));}
 assert.equal(s.journal.length,32);assert.equal(s.revision,40);assert.equal(E.applyCompletedDuty(s,duty(1,20000)).ok,false);assert.equal(total(s),E.INITIAL_RESERVE);
 const malformed=structuredClone(s);malformed.accounts[id].bank++;assert.equal(E.validEconomy(malformed),false);
});
test('separate durable fictional store survives reopen and concurrent duplicate',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'npc-economy-')),filename=path.join(dir,'npc-city-economy.db');
 let a,b;try{a=createNpcEconomyStore({filename});b=createNpcEconomyStore({filename});
  assert.equal(a.completedDuty(duty()),true);assert.equal(b.completedDuty(duty()),false);assert.deepEqual(a.snapshot(),b.snapshot());
  assert.equal(typeof a.purchase,'undefined');a.close();a=createNpcEconomyStore({filename});assert.equal(a.snapshot().state.accounts[id].bank,24);
  assert.equal(a.completedDuty(duty(1,12000)),true);assert.equal(b.snapshot().state.accounts[id].cash,12);
  assert.equal(a.snapshot().state.revision,2);
 }finally{a?.close();b?.close();fs.rmSync(dir,{recursive:true,force:true});}
});
function ready(store,opts={}){
 const a=makeResidents(()=>{}, {now:1000,officer:true,economy:store,...opts}),row=id=>a.snapshot().find(r=>r[0]===id),t=3100;
 a.tick(t);const origin=row(id),target=row('dex'),route=dutyRoute(target,origin),leg=Math.ceil(1000*Math.hypot(route.x1-route.x0,route.z1-route.z0)/DUTY_WALK),end=t+2*leg+DUTY_HOLD_MS;
 assert.equal(a.dispatchCivicVisit('dex',1,t),false);
 assert.ok(a.confront('dex',{x:target[1]-1,y:0,z:target[3]},t));assert.ok(a.dispatchCivicVisit('dex',1,t));
 return {a,row,t,end};
}
test('only completed actual observed authoritative officer duty pays once',()=>{
 const store=createNpcEconomyStore();try{const {a,row,t,end}=ready(store);const phases=new Set();
 for(let ts=t+100;ts<end;ts+=100){a.tick(ts);phases.add(row(id)[9]);assert.equal(store.snapshot().state.revision,0);}
 assert.deepEqual([...phases],['approach','check','return']);a.tick(end);assert.equal(row(id)[7],'normal');assert.equal(store.snapshot().state.revision,1);
 a.tick(end);a.tick(end+1000);assert.equal(store.snapshot().state.revision,1);assert.equal(store.snapshot().state.accounts[id].cash,6);
 }finally{store.close();}
});
test('blocked route, skipped phase, departed room and missed completion cannot pay',()=>{
 for(const kind of ['blocked','skipped','empty','missed']){
  const store=createNpcEconomyStore();try{
   let wall=false,v=1;const {a,t,end}=ready(store,{view:()=>({v}),map:()=>true,blocked:()=>wall});
   if(kind==='blocked'){for(let ts=t+100;ts<t+1000;ts+=100)a.tick(ts);wall=true;v++;a.tick(t+1000);wall=false;v++;a.tick(t+1100);for(let ts=t+1200;ts<=end;ts+=100)a.tick(ts);}
   if(kind==='skipped')a.tick(end);
   if(kind==='empty'){const fresh=makeResidents(()=>{}, {now:end+1000,officer:true,economy:store});fresh.tick(end+10000);}
   if(kind==='missed'){for(let ts=t+100;ts<end-1500;ts+=100)a.tick(ts);a.tick(end+2000);}
   assert.equal(store.snapshot().state.revision,0,kind);
  }finally{store.close();}
 }
});

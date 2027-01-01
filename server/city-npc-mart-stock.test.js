'use strict';
const test=require('node:test'),A=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {createNpcEconomyStore}=require('./city-npc-economy-store');
const {makeOfficerMartVisit,isAuthenticatedMartArrival}=require('./city-officer-mart-visit');
const {makeResidents}=require('./city-residents');
const {MART_LOCATION}=require('../client/js/city-aion-mart-core.mjs');
const receipt=(seq,start)=>({npc:'rowan-hale',seq,target:'dex',startedAt:start,completedAt:start+8000});
function arrive(store,duty,{invalid=false,gap=false}={}){
 let at=duty.completedAt+100,visit=makeOfficerMartVisit(at,()=>[],{acquisition:true});A.ok(visit.begin(at,duty,store.snapshot()));
 let interrupted=false;
 for(let n=0;n<600;n++){
  at+=333;
  if(!interrupted&&n===15&&(invalid||gap)){interrupted=true;if(invalid){A.equal(visit.tick(at,false),null);continue;}at+=1500;}
  const f=visit.tick(at,true);
  if(f?.phase==='counter')return {arrival:f.arrival,at,visit};
 }
 A.fail('actual route did not reach counter');
}
function invariant(s){
 const q=s.snapshotBundle(),e=q.aionEconomy.state,a=e.accounts['rowan-hale'],stock=q.aionMartStock;
 A.equal(e.reserve+a.bank+a.cash+Object.values(e.businesses).reduce((x,y)=>x+y,0),100000);
 A.equal(stock.stock+stock.owned,8);A.equal(e.businesses.mart,stock.owned*6);A.equal(q.aionEconomy.shopAuthority,false);A.equal(stock.publicPurchaseAuthority,false);
 return q;
}
test('default-off provisions no stock, activating stock preserves v1 payroll state and sanitized fixed SKU',()=>{
 const db=new DatabaseSync(':memory:'),off=createNpcEconomyStore({db});
 A.equal(off.settleMartArrival,undefined);A.equal(off.stockSnapshot,undefined);A.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='aion_mart_stock'").get().n,0);
 A.ok(off.completedDuty(receipt(1,1000)));const prior=off.snapshot();const on=createNpcEconomyStore({db,stockPreview:true});A.deepEqual(on.snapshot(),prior);
 A.deepEqual(on.stockSnapshot(),{schema:'burn-city-aion-mart-stock/1',currency:'city-credits',shop:'mart',sku:'mart-supplies-pack',npc:'rowan-hale',stock:8,owned:0,unitPrice:6,automaticAcquisition:true,publicPurchaseAuthority:false});
 db.close();
});
test('actual branded path arrival and exact salary permit one conserved acquisition, copied/forged/repeated receipt cannot',()=>{
 const s=createNpcEconomyStore({stockPreview:true}),d=receipt(1,1000);A.ok(s.completedDuty(d));
 const prior=invariant(s),{arrival,visit,at}=arrive(s,d);A.ok(isAuthenticatedMartArrival(arrival));A.deepEqual(invariant(s),prior);
 A.equal(s.settleMartArrival(JSON.parse(JSON.stringify(arrival))),false);A.equal(s.settleMartArrival({...arrival,layoutV:0}),false);
 A.ok(s.settleMartArrival(arrival));const q=invariant(s);
 A.equal(q.aionEconomy.state.accounts['rowan-hale'].cash,0);A.equal(q.aionEconomy.state.accounts['rowan-hale'].bank,24);A.equal(q.aionEconomy.state.businesses.mart,6);A.equal(q.aionMartStock.stock,7);A.equal(q.aionMartStock.owned,1);
 A.equal(s.settleMartArrival(arrival),false);A.deepEqual(invariant(s),q);
 A.equal(visit.tick(at+333,true).arrival,undefined);s.close();
});
test('actual existing authoritative resident duty/visit entry point settles only at new counter row, no second debit on return',()=>{
 const s=createNpcEconomyStore({stockPreview:true}),room=makeResidents(()=>{},{officer:true,economy:s,martVisit:true,now:1000});
 room.tick(1200);const dex=room.snapshot().find(r=>r[0]==='dex');A.ok(room.confront('dex',{x:dex[1],y:0,z:dex[3]},1200));A.ok(room.dispatchCivicVisit('dex',1,1200));
 let bought=null,ended=false,at=1200;
 for(let i=0;i<600;i++){
  at+=200;room.tick(at);const r=room.snapshot().find(r=>r[0]==='rowan-hale'),q=invariant(s);
  if(!bought&&r?.[9]!=='counter'){A.equal(q.aionMartStock.owned,0);A.equal(q.aionEconomy.state.businesses.mart,0);}
  if(r?.[9]==='counter'){A.equal(r[5],0);A.ok(Math.hypot(r[1]-MART_LOCATION.counter.x,r[3]-MART_LOCATION.counter.z)<.02);bought=q;A.equal(q.aionMartStock.owned,1);}
  if(bought){A.deepEqual(q,bought);if(r?.[9]==='home'){ended=true;break;}}
 }
 A.ok(bought&&ended);s.close();
});
test('invalid map or missed room tick never issues authority, old exact duty loses eligibility after new committed salary',()=>{
 const s=createNpcEconomyStore({stockPreview:true}),d=receipt(1,1000);A.ok(s.completedDuty(d));
 A.equal(arrive(s,d,{invalid:true}).arrival,undefined);A.equal(arrive(s,d,{gap:true}).arrival,undefined);
 const old=arrive(s,d).arrival;A.ok(old);A.ok(s.completedDuty(receipt(2,old.arrivedAt+1000)));
 const before=invariant(s);A.equal(s.settleMartArrival(old),false);A.deepEqual(invariant(s),before);s.close();
});
test('bounded fixed stock depletion; each actual salary + path settles at most one SKU',()=>{
 const s=createNpcEconomyStore({stockPreview:true});let start=1000;
 for(let i=1;i<=9;i++){
  const d=receipt(i,start);A.ok(s.completedDuty(d));const {arrival,at}=arrive(s,d);A.ok(arrival);
  const pre=invariant(s);A.equal(s.settleMartArrival(arrival),i<=8);const after=invariant(s);
  A.equal(after.aionMartStock.owned,Math.min(i,8));A.equal(after.aionMartStock.stock,Math.max(8-i,0));if(i===9)A.deepEqual(after,pre);
  start=at+1000;
 }
 s.close();
});
test('same SQLite transaction rolls back credit on stock failure; restart, two handles, rollback flag and duplicate stay durable',()=>{
 const path=mkdtempSync(join(tmpdir(),'aion-stock-')),file=join(path,'npc.db');
 let a,b,db;
 try{
  db=new DatabaseSync(file);a=createNpcEconomyStore({db,stockPreview:true});const d=receipt(1,1000);A.ok(a.completedDuty(d));const {arrival}=arrive(a,d),before=invariant(a);
  db.exec("CREATE TRIGGER fail_stock BEFORE UPDATE ON aion_mart_stock BEGIN SELECT RAISE(ABORT,'injected rollback'); END;");
  A.throws(()=>a.settleMartArrival(arrival),/injected rollback/);A.deepEqual(invariant(a),before);db.exec('DROP TRIGGER fail_stock');
  b=createNpcEconomyStore({filename:file,stockPreview:true});A.ok(a.settleMartArrival(arrival));A.equal(b.settleMartArrival(arrival),false);const after=invariant(b);db.close();db=null;b.close();b=null;
  const off=createNpcEconomyStore({filename:file});A.equal(off.stockSnapshot,undefined);A.deepEqual(off.snapshot(),after.aionEconomy);off.close();
  const restarted=createNpcEconomyStore({filename:file,stockPreview:true});A.deepEqual(invariant(restarted),after);A.equal(restarted.settleMartArrival(arrival),false);restarted.close();
 }finally{if(db)db.close();if(b)b.close();rmSync(path,{recursive:true,force:true});}
});
test('unaffordable current fictional balance cannot start disguised acquisition; durable old arrival survives journal compaction',()=>{
 const {initialEconomy,applyCompletedDuty,applyVerifiedShopVisit,publicEconomy}=require('../client/js/city-npc-economy-core.mjs');
 const d=receipt(1,1000);let state=applyCompletedDuty(initialEconomy(),d).state;
 for(let i=0;i<7;i++){
  const next=applyVerifiedShopVisit(state,{npc:'rowan-hale',shop:'coffee',method:i===0?'cash':'bank',visitSeq:i+1,arrivedAt:d.completedAt+100+i});
  A.ok(next.ok);state=next.state;
 }
 A.equal(state.accounts['rowan-hale'].cash,2);A.equal(state.accounts['rowan-hale'].bank,0);
 const visit=makeOfficerMartVisit(10000,()=>[],{acquisition:true});A.equal(visit.begin(10000,d,publicEconomy(state)),false);
 const s=createNpcEconomyStore({stockPreview:true});A.ok(s.completedDuty(d));const {arrival,at}=arrive(s,d);A.ok(s.settleMartArrival(arrival));
 let start=at+1000;for(let i=2;i<=42;i++){A.ok(s.completedDuty(receipt(i,start)));start+=10000;}
 const before=invariant(s);A.equal(before.aionEconomy.state.journal.length,32);A.equal(before.aionEconomy.state.journal.some(r=>r.kind==='purchase'),false);
 A.equal(s.settleMartArrival(arrival),false);A.deepEqual(invariant(s),before);s.close();
});
test('corrupted stock conservation fails closed and does not reseed or alter durable payroll',()=>{
 const db=new DatabaseSync(':memory:'),s=createNpcEconomyStore({db,stockPreview:true}),d=receipt(1,1000);
 A.ok(s.completedDuty(d));const {arrival}=arrive(s,d);A.ok(s.settleMartArrival(arrival));const payroll=s.snapshot();
 db.exec('UPDATE aion_mart_stock SET stock=8,owned=0,last_visit_seq=0,last_arrived_at=0,last_duty_completed_at=0 WHERE id=1');
 A.throws(()=>s.stockSnapshot(),/invalid fictional mart stock/);A.throws(()=>s.completedDuty(receipt(2,arrival.arrivedAt+1000)),/invalid fictional mart stock/);
 A.deepEqual(s.snapshot(),payroll);A.throws(()=>createNpcEconomyStore({db,stockPreview:true}),/invalid fictional mart stock/);db.close();
});
test('read-only client receipt rejects unknown, malformed or economy-mismatched stock and accepts only exact conservation',()=>{
 const {readPublicMartStock}=require('../client/js/city-npc-economy-core.mjs');
 const s=createNpcEconomyStore({stockPreview:true}),initial=s.snapshotBundle(),r=initial.aionMartStock;
 A.deepEqual(readPublicMartStock(r,initial.aionEconomy),r);A.ok(Object.isFrozen(readPublicMartStock(r,initial.aionEconomy)));
 for(const bad of [null,{...r,owned:1,stock:7},{...r,owned:99},{...r,sku:'fake'},{...r,wallet:'fake'},{...r,publicPurchaseAuthority:true},{...r,unitPrice:0}])A.equal(readPublicMartStock(bad,initial.aionEconomy),null);
 const d=receipt(1,1000);A.ok(s.completedDuty(d));const {arrival}=arrive(s,d);A.ok(s.settleMartArrival(arrival));const after=s.snapshotBundle();
 A.deepEqual(readPublicMartStock(after.aionMartStock,after.aionEconomy),after.aionMartStock);
 A.equal(readPublicMartStock(r,after.aionEconomy),null);A.equal(readPublicMartStock(after.aionMartStock,initial.aionEconomy),null);
 s.close();
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {createEstateBatchPreparation}=require('../server/estate-bulk-preparation');
const {createEstateSaleReservations}=require('../server/estate-sale-reservations');
const buyer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',rival='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe',treasury='rBURNXbJZ5g1g2F3yUTsYdHZJzzdjLp8kV';
const terms={version:'test-terms-v1',digest:'A'.repeat(64)}, now=1750000000000;
const options={network:'mainnet',treasury,requiredTerms:terms,client:{request:async()=>{throw Error('reservation must never contact a ledger');}},clock:()=>now};
function open(file){const db=new DatabaseSync(file);db.exec('PRAGMA busy_timeout=5000');return db;}
if(!isMainThread){
 const {file,barrier,kind,index,demand}=workerData,db=open(file);
 const batch=createEstateBatchPreparation(db,['demand','cedar'].includes(kind)?{...options,maxPerTier:1000,rehearseDemandStock:true}:options),single=createEstateSaleReservations(db),gate=new Int32Array(barrier);
 parentPort.postMessage({ready:true});
 Atomics.wait(gate,0,0,6000);
 try{
  const val=kind==='single'?single.reserve({reservationId:'test-single-race-0001',propertyId:'trailer-01',buyer:rival,now}):
   kind==='cedar'?batch.reserveConnectedCedar({buyer:index?rival:buyer,key:'test-connected-cedar-'+index,demand:{trailer:demand},terms,now}):
   kind==='demand'?batch.reserveDemand({buyer:index?rival:buyer,key:'test-demand-at-once-'+index,demand:{trailer:demand??150},terms,now}):
   batch.reserve({key:'test-batch-at-once-'+index,buyer:index?rival:buyer,
    lotIds:index?['trailer-01','trailer-03']:['trailer-01','trailer-02'],terms,now});
  parentPort.postMessage({won:true,count:val.lots?.length??1,lotIds:val.lots?.map(lot=>lot.id)});
 } catch(e){parentPort.postMessage({won:false,error:e.message});}
 finally{db.close();}
}else{
 async function challenge(t,kinds,{competingOrders}={}){
  const dir=mkdtempSync(join(tmpdir(),'estates-concurrency-')),file=join(dir,'data.db'),db=open(file);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE estate_property_ownership(
   property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE,
   purchase_amount_drops INTEGER NOT NULL, share_units INTEGER NOT NULL, purchased_at INTEGER NOT NULL);`);
  const cedarRace=kinds.includes('cedar'),demandRace=kinds.includes('demand')||cedarRace;
  const existingCedar=['trailer-0011','trailer-0012','trailer-0053','trailer-0065'];
  createEstateBatchPreparation(db,demandRace?{...options,maxPerTier:1000,rehearseDemandStock:true}:options);
  if(demandRace&&!competingOrders){
   db.prepare("INSERT INTO estate_bulk_stock(tier,released_total) VALUES('trailer',1000)").run();
   const insert=db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)');
   db.exec('BEGIN');
   for(let n=201;n<=1000;n++)insert.run('trailer-'+String(n).padStart(4,'0'),rival,'existing-'+n,3000000,1,now);
   db.exec('COMMIT');
  }
  if(cedarRace){
   db.prepare("INSERT INTO estate_bulk_stock(tier,released_total) VALUES('trailer',65)").run();
   const insert=db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)');
   for(const id of existingCedar)insert.run(id,rival,'fixture-'+id,3000000,1,now);
  }
  const barrier=new SharedArrayBuffer(4),gate=new Int32Array(barrier);
  const workers=kinds.map((kind,index)=>{
   const worker=new Worker(__filename,{workerData:{file,barrier,kind,index,demand:competingOrders?.[index]}});
   let armed,release;const ready=new Promise(resolve=>armed=resolve),result=new Promise((resolve,reject)=>release=({value,error})=>error?reject(error):resolve(value));
   worker.on('message',m=>m.ready?armed():release({value:m}));
   worker.on('error',error=>{armed();release({error});});
   worker.on('exit',code=>{if(code){armed();release({error:Error('worker exit '+code)});}});
   t.after(()=>worker.terminate());return {ready,result};
  });
  await Promise.all(workers.map(w=>w.ready));
  Atomics.store(gate,0,1);Atomics.notify(gate,0);
  const result=await Promise.all(workers.map(w=>w.result));
  const holds=db.prepare("SELECT property_id FROM estate_sale_reservations WHERE status='reserved' ORDER BY property_id").all().map(x=>x.property_id);
  if(competingOrders){
   assert.deepEqual(result.map(r=>r.count),competingOrders,JSON.stringify(result));
   const reserved=result.flatMap(r=>r.lotIds);
   assert.equal(new Set(reserved).size,reserved.length,'no lot goes to both buyers');
   assert.deepEqual(holds,[...reserved].sort(),'every requested lot was held exactly once');
   assert.ok(reserved.some(id=>cedarRace?Number(id.slice(-4))>160:id==='trailer-0167'),'demand grew past the original Cedar preview');
   assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_bulk_batches').get().n,2);
   assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,cedarRace?existingCedar.length:0,'holds do not issue titles');
   if(cedarRace){
    const released=db.prepare("SELECT released_total FROM estate_bulk_stock WHERE tier='trailer'").get().released_total;
    const {buildEstateExpansion}=await import('../client/js/estates-expansion-layout.mjs');
    const {rehearseCedarExtension}=await import('../client/js/estates-expansion-dev-areas.mjs');
    const expansion=buildEstateExpansion({released:{trailer:released}});
    for(const r of result){
     const [anchor,...requestedIds]=r.lotIds;
     assert.equal(rehearseCedarExtension({expansion,areas:[{id:'check',sponsor:buyer,propertyIds:[anchor]}],
      areaId:'check',actor:buyer,verifiedSponsor:true,availableIds:requestedIds,requestedIds}).ok,true);
     assert.ok(r.lotIds.every(id=>!existingCedar.includes(id)&&Number(id.slice(-4))>10));
    }
   }
   return;
  }
  const winner=result.find(r=>r.won),loser=result.find(r=>!r.won);
  assert.equal(result.filter(r=>r.won).length,1,'exactly one buyer acquires the overlapping lot');
  assert.match(loser.error,/property_reserved|UNIQUE constraint failed|estate_district_capacity/);
  assert.equal(holds.filter(x=>x==='trailer-01').length,1);
  assert.equal(holds.length,winner.count,'loser did not leave any partial holds');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,demandRace?800:0);
 }
 test('simultaneous single and bulk sessions cannot both hold the same trailer',{timeout:10000},t=>challenge(t,['batch','single']));
 test('concurrent 150- and 17-lot orders grow inventory without sharing lots',{timeout:10000},t=>challenge(t,['demand','demand'],{competingOrders:[150,17]}));
 test('concurrent Cedar rehearsals each reserve one connected neighborhood',{timeout:10000},t=>challenge(t,['cedar','cedar'],{competingOrders:[150,17]}));
 test('two 150-lot requests cannot oversell the 200 remaining district lots',{timeout:10000},t=>challenge(t,['demand','demand']));
 test('simultaneous overlapping bulk sessions cannot both reserve or leave partial carts',{timeout:10000},t=>challenge(t,['batch','batch']));
}

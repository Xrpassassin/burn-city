'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os'),{join}=require('node:path');
const {createEstateBatchPreparation,MAX_LOTS,MEMO,LEDGER_WINDOW}=require('./estate-bulk-preparation');
const {createEstateSaleReservations}=require('./estate-sale-reservations');
const {createEstateSaleSessionRecovery}=require('./estate-sale-session-recovery');
const {PROPERTY_BY_ID,TIER_BY_ID}=require('./estate-economy');
const buyer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',other='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe',treasury='rBURNXbJZ5g1g2F3yUTsYdHZJzzdjLp8kV';
const now=1750000000000,terms={version:'test-2026',digest:'A'.repeat(64)},key='batch-idempotency-1',sequence=123,start=4000,update=start+LEDGER_WINDOW+1;
const txn='C'.repeat(64),typeHex=Buffer.from(MEMO).toString('hex').toUpperCase();
const known=['trailer-01','trailer-02','trailer-03','trailer-04','trailer-05','trailer-06'];
function rig(t,config={}){
 const dir=mkdtempSync(join(tmpdir(),'estates-bulk-')),file=join(dir,'estate.db'), db=new DatabaseSync(file), second=new DatabaseSync(file);
 db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE estate_property_ownership(
   property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,purchase_tx TEXT NOT NULL UNIQUE,
   purchase_amount_drops INTEGER NOT NULL,share_units INTEGER NOT NULL,purchased_at INTEGER NOT NULL
  );`);
 t.after(()=>{db.close();second.close();rmSync(dir,{recursive:true,force:true});});
 let head=start, coverage='1-'+update, history=[],tx=null, calls=[];
 const client={async request(q){
  calls.push(q);
  switch(q.command){
   case 'account_info':return {result:{validated:true,ledger_index:start,account_data:{Account:q.account,Sequence:sequence}}};
   case 'ledger':return {result:{validated:true,ledger_index:head}};
   case 'server_info':return {result:{info:{complete_ledgers:coverage}}};
   case 'account_tx':
    assert.equal(q.ledger_index_min,start+1);assert.equal(q.ledger_index_max,start+LEDGER_WINDOW);
    return {result:{account:q.account,validated:true,ledger_index_min:start+1,ledger_index_max:start+LEDGER_WINDOW,
     transactions:history,...(config.pageMode&&{marker:{ledger:start+1}})}};
   case 'tx':return {result:tx};
   default:throw Error('unexpected '+q.command);
  }
 }};
 const opts={network:'mainnet',treasury,requiredTerms:terms,client,clock:()=>now,...config};
 const api=createEstateBatchPreparation(db,opts),api2=createEstateBatchPreparation(second,opts),single=createEstateSaleReservations(second);
 return {db,second,api,api2,single,calls,head:n=>{head=n;},coverage:s=>{coverage=s;},history:rows=>{history=rows;},tx:o=>{tx=o;},
  reserve:(properties=known.slice(0,2),over={})=>api.reserve({buyer,key,lotIds:properties,terms,now,...over})};
}
test('browser and server agree on the 150-property checkout cap',async()=>{
 const {BULK_MAX}=await import('../client/js/estates-bulk-cart.mjs');
 assert.equal(MAX_LOTS,150);
 assert.equal(BULK_MAX,MAX_LOTS);
});
function receipt(p,{amount=p.Amount,delivered=amount,ledger_index=start+20,consensus=true,memo=p.Memos,flags,...body}={}){
 return {hash:txn,ledger_index,validated:consensus,tx_json:{...p,Amount:amount,Memos:memo,
  date:now/1000-946684800,hash:txn,...(flags===undefined?{}:{Flags:flags}),...body},
  meta:{TransactionResult:'tesSUCCESS',delivered_amount:delivered}};
}

test('a conflicting single hold aborts the entire batch, while a whole batch blocks singles on all lots',t=>{
 const f=rig(t);
 f.single.reserve({reservationId:'single-hold-0000001',propertyId:known[1],buyer:other,now});
 assert.throws(()=>f.reserve(),/property_reserved/);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_batches').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_sale_reservations WHERE property_id=?').get(known[0]).n,0);
 const one=f.reserve([known[0],known[2]]);
 assert.deepEqual(one.lots.map(p=>p.id),[known[0],known[2]]);
 assert.equal(one.totalDrops,6000000);
 for(const propertyId of [known[0],known[2]])assert.throws(()=>f.single.reserve({reservationId:'single-conflict-00001',propertyId,buyer:other,now}),/UNIQUE/);
 for(const lock of f.db.prepare("SELECT buyer,terms_version FROM estate_sale_reservations WHERE buyer LIKE 'bulk-lock:%'").all()){
  assert.notEqual(lock.buyer,buyer);assert.equal(lock.terms_version,null);
 }
});

test('idempotency is buyer-bound and input-independent; terms, direct prices and caps remain server rules',t=>{
 const f=rig(t),a=f.reserve();
 assert.deepEqual(f.reserve([known[1],known[0]]),a);
 assert.throws(()=>f.reserve([known[1],known[2]]),/idempotency_conflict/);
 assert.throws(()=>f.api2.get(a.batchId,other,now),/batch_not_found/);
 assert.throws(()=>f.reserve(known,{key:'different-batch-2',buyer:other}),/property_reserved/);
 assert.throws(()=>f.reserve([known[0],known[0]],{key:'different-batch-3'}),/invalid_batch_request/);
 assert.throws(()=>f.reserve([known[2],known[3]],{key:'different-batch-4',terms:{...terms,digest:'B'.repeat(64)}}),/purchase_terms/);
 assert.throws(()=>f.reserve([known[2],known[3],known[4],known[5]],{key:'different-batch-5'}),/estate_tier_cap/);
});

test('pending holds survive quote expiry; exact one validated receipt is journaled without ownership',async t=>{
 const f=rig(t),a=f.reserve();
 const p=await f.api.prepare({id:a.batchId,buyer,now});
 assert.equal(p.preparedOnly,true);assert.equal(p.txjson.Amount,'6000000');assert.equal(p.txjson.Account,buyer);
 assert.equal(p.txjson.Destination,treasury);assert.equal(p.txjson.Sequence,sequence);assert.equal(p.txjson.LastLedgerSequence,start+LEDGER_WINDOW);
 assert.deepEqual(p.txjson.Memos.map(m=>m.Memo.MemoType),[typeHex]);
 assert.deepEqual(await f.api2.prepare({id:a.batchId,buyer,now}),{phase:'pending',recoveryOnly:true,lastLedger:p.lastLedger});
 for(const propertyId of [known[0],known[1]])assert.throws(()=>f.single.reserve({reservationId:'later-single-000001',propertyId,buyer:other,now:now+86400000*365*3}),/UNIQUE/);
 const internal=f.db.prepare('SELECT reservation_id FROM estate_bulk_items WHERE batch_id=?').get(a.batchId).reservation_id;
 assert.deepEqual(createEstateSaleSessionRecovery(f.second).get({reservationId:internal,buyer,now}),{ok:false,error:'reservation_not_found'});
 assert.deepEqual(f.api2.readPreparedIntent(a.batchId,buyer),p.txjson);
 for(const delta of [{delivered:'1'},{amount:'1'},{ledger_index:start},{ledger_index:p.lastLedger+1},{consensus:false},
  {Destination:other},{Sequence:sequence+1},{LastLedgerSequence:p.lastLedger+1},{DestinationTag:3},{SendMax:'7000000'},{flags:0x20000},
  {memo:[...p.txjson.Memos,{Memo:{MemoType:Buffer.from('burncity/estates').toString('hex'),MemoData:p.txjson.Memos[0].Memo.MemoData}}]}]){
   f.tx(receipt(p.txjson,delta));
   await assert.rejects(()=>f.api.recordVerifiedReceipt({id:a.batchId,buyer,hash:txn,now}),/payment/);
 }
 f.tx(receipt(p.txjson));
 const paid=await f.api.recordVerifiedReceipt({id:a.batchId,buyer,hash:txn.toLowerCase(),now:now+3600000});
 assert.equal(paid.phase,'paid_review');assert.equal(paid.paymentTx,txn);assert.equal(paid.ownershipAssigned,false);
 assert.equal(paid.distributable,false);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_receipts').get().n,1);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
 assert.deepEqual(await f.api2.recordVerifiedReceipt({id:a.batchId,buyer,hash:txn,now:now+3600000}),paid);
 await assert.rejects(()=>f.api.release({id:a.batchId,buyer,now}),/batch_already_paid/);
});

test('pending hold expires only after complete validated ledger proof excludes any matching payment',async t=>{
 const f=rig(t),a=f.reserve(),p=await f.api.prepare({id:a.batchId,buyer,now});
 await assert.rejects(()=>f.api.release({id:a.batchId,buyer,now:now+3600000}),/batch_still_payable/);
 f.head(update);
 f.coverage('1-'+start);
 await assert.rejects(()=>f.api.release({id:a.batchId,buyer,now:now+3600000}),/batch_history_incomplete/);
 f.coverage('1-'+update);
 f.history([{...receipt(p.txjson)}]);
 await assert.rejects(()=>f.api.release({id:a.batchId,buyer,now:now+3600000}),/requires_reconciliation/);
 f.history([]);
 const r=await f.api.release({id:a.batchId,buyer,now:now+3600000});assert.equal(r.phase,'released');
 assert.equal(f.db.prepare('SELECT released_after_ledger FROM estate_bulk_batches').get().released_after_ledger,update);
 for(const [i,propertyId] of known.slice(0,2).entries())assert.equal(f.single.reserve({reservationId:'single-after-release-'+i,propertyId,buyer:other,now:now+3600000}).status,'reserved');
});

test('draft expiration is visible to singles; a 150-trailer batch uses one quote and one pending payment intent',async t=>{
 const props=new Map(PROPERTY_BY_ID);
 const added=Array.from({length:151},(_,i)=>'fixture-trailer-'+i);
 for(const id of added)props.set(id,{id,tier:'trailer'});
 const f=rig(t,{properties:props,tiers:TIER_BY_ID,maxPerTier:1000});
 const small=f.reserve();
 assert.equal(f.single.reserve({reservationId:'expired-draft-reclaim',propertyId:known[0],buyer:other,now:now+600001}).status,'reserved');
 await assert.rejects(()=>f.api.prepare({id:small.batchId,buyer,now:now+600001}),/batch_not_active/);
 assert.throws(()=>f.reserve(added,{buyer,key:'oversized-direct-batch',now:now+600002}),/invalid_batch_request/);
 const a=f.reserve(added.slice(0,150),{buyer,key:'large-trailer-batch',now:now+600002});
 assert.equal(a.lots.length,150);assert.equal(a.totalDrops,450000000);
 const p=await f.api.prepare({id:a.batchId,buyer,now:now+600002});
 assert.equal(p.txjson.Amount,'450000000');assert.equal(p.txjson.Memos.length,1);
 assert.equal(f.db.prepare("SELECT COUNT(*) n FROM estate_sale_reservations WHERE buyer=? AND status='reserved'").get('bulk-lock:'+a.batchId).n,150);
 assert.equal(f.calls.filter(c=>c.command==='account_info').length,1);
});

test('legacy unresolved payment blocks the complete batch and a late insert failure rolls back every hold',t=>{
 const f=rig(t);
 const old=f.single.reserve({reservationId:'old-single-00000001',propertyId:known[1],buyer:other,now});
 f.second.prepare('INSERT INTO estate_xaman_payment_payloads(reservation_id,payload_uuid,buyer,created_at) VALUES(?,?,?,?)')
  .run(old.reservation_id,'aab00000-aaaa-aaaa-aaaa-a987654321ab',other,now);
 assert.throws(()=>f.reserve(known.slice(0,2),{now:now+600001}),/property_pending_payment_review/);
 f.db.exec(`CREATE TRIGGER fail_batch_second BEFORE INSERT ON estate_sale_reservations
  WHEN NEW.property_id='trailer-04' BEGIN SELECT RAISE(ABORT,'fixture_atomic_failure');END;`);
 assert.throws(()=>f.reserve([known[2],known[3]],{now:now+600001}),/fixture_atomic_failure/);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_batches').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_sale_reservations WHERE property_id=?').get(known[2]).n,0);
});

test('replayed receipt cannot be attached to a different batch, and one buyer cannot have two payment windows',async t=>{
 const f=rig(t);
 const a=f.reserve(known.slice(0,2)),b=f.reserve(known.slice(2,4),{key:'another-batch-for-buyer'});
 const p=await f.api.prepare({id:a.batchId,buyer,now});
 await assert.rejects(()=>f.api2.prepare({id:b.batchId,buyer,now}),/payment_already_pending/);
 f.tx(receipt(p.txjson));
 await f.api.recordVerifiedReceipt({id:a.batchId,buyer,hash:txn,now});
 const p2=await f.api2.prepare({id:b.batchId,buyer,now});
 f.tx(receipt(p2.txjson)); // Model provider inconsistency: same validated hash described as a different payment.
 await assert.rejects(()=>f.api2.recordVerifiedReceipt({id:b.batchId,buyer,hash:txn,now}),/payment_already_used/);
 assert.equal(f.api.get(b.batchId,buyer,now).phase,'pending');
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_receipts').get().n,1);
});

test('low stock opens stable district lots and one intent covers 150 trailers exactly',async t=>{
 const f=rig(t,{rehearseDemandStock:true,maxPerTier:1000});
 const first=f.api.maintainStock(now);
 assert.deepEqual(first.apartment,{released:12,available:12});
 assert.deepEqual(f.api2.maintainStock(now),first);
 const request={buyer,key,terms,now,demand:{trailer:150}};
 assert.throws(()=>f.api.reserveDemand({...request,demand:{trailer:151}}),/invalid_batch_demand/);
 assert.throws(()=>f.api.reserveDemand({...request,demand:{trailer:150,apartment:1}}),/invalid_batch_demand/);
 const reservation=f.api.reserveDemand(request);
 assert.equal(reservation.lots.length,150);
 assert.equal(reservation.totalDrops,450000000);
 assert.equal(reservation.lots.filter(x=>/^trailer-\d{4}$/.test(x.id)).length,140);
 assert.equal(new Set(reservation.lots.map(x=>x.id)).size,150);
 assert.deepEqual(f.api2.reserveDemand(request),reservation);
 assert.throws(()=>f.api.reserveDemand({...request,demand:{trailer:149}}),/idempotency_conflict/);
 assert.deepEqual(f.api2.maintainStock(now).trailer,{released:162,available:12});
 const intent=await f.api.prepare({id:reservation.batchId,buyer,now});
 assert.equal(intent.txjson.Amount,'450000000');
 f.tx(receipt(intent.txjson));
 const paid=await f.api.recordVerifiedReceipt({id:reservation.batchId,buyer,hash:txn,now});
 assert.equal(paid.phase,'paid_review');
 assert.equal(paid.ownershipAssigned,false);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_receipts').get().n,1);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
});


test('demand restock and holds roll back together, and demand is off by default', t=>{
 const normal=rig(t);assert.throws(()=>normal.api.maintainStock(now),/offline_only/);
 const f=rig(t,{rehearseDemandStock:true,maxPerTier:1000});
 const request={buyer,key,terms,now,demand:{apartment:20}};
 f.db.exec(`CREATE TRIGGER inject_stock_lock_failure BEFORE INSERT ON estate_sale_reservations
 WHEN NEW.property_id='apartment-0010' BEGIN SELECT RAISE(ABORT,'stock_test_abort'); END;`);
 assert.throws(()=>f.api.reserveDemand(request),/stock_test_abort/);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_stock').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_sale_reservations').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_bulk_batches').get().n,0);
 f.db.exec('DROP TRIGGER inject_stock_lock_failure');
 const a=f.api.reserveDemand(request), b=f.api2.reserveDemand({...request,buyer:other,key:'other-district-batch'});
 assert.equal(new Set([...a.lots,...b.lots].map(x=>x.id)).size,40);
 assert.throws(()=>f.api.reserve({...request,lotIds:a.lots.map(x=>x.id)}),/idempotency_conflict/);
});

test('one expansion trailer follows one reservation and receipt to one fixture title', async t=>{
 const f=rig(t,{rehearseDemandStock:true,maxPerTier:1000});
 for(const [index,propertyId] of [...PROPERTY_BY_ID.values()].filter(p=>p.tier==='trailer').map(p=>p.id).entries()){
  f.db.prepare('INSERT INTO estate_property_ownership VALUES (?,?,?,?,?,?)')
   .run(propertyId,other,'legacy-fixture-'+index,3000000,1,now);
 }
 const request={buyer,key,terms,now,demand:{trailer:1}};
 const cart=f.api.reserveDemand(request);
 const [lot]=cart.lots;
 assert.equal(cart.lots.length,1);
 assert.equal(lot.id,'trailer-0011');
 assert.deepEqual(f.api2.reserveDemand(request),cart);
 const {txjson}=await f.api.prepare({id:cart.batchId,buyer,now});
 assert.equal(txjson.Amount,'3000000');
 f.tx(receipt(txjson));
 await f.api.recordVerifiedReceipt({id:cart.batchId,buyer,hash:txn,now});
 const {finalizeCedarFixture}=require('../scripts/estates-cedar-title-fixture.cjs');
 const plan={batchId:cart.batchId,buyer,expectedIds:[lot.id],now};
 const first=finalizeCedarFixture(f.db,plan);
 assert.equal(first.titleCount,1);
 assert.equal(first.titles[0].property_id,lot.id);
 assert.equal(first.titles[0].owner,buyer);
 assert.equal(finalizeCedarFixture(f.second,plan).created,false);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM estate_property_ownership WHERE property_id=?').get(lot.id).n,0);
});

test('connected Cedar rollback restores survey and holds; the same request can then succeed',t=>{
 const request={buyer,key,terms,now,demand:{trailer:17}};
 const normal=rig(t);
 assert.throws(()=>normal.api.reserveConnectedCedar(request),/offline_only/);
 const f=rig(t,{rehearseDemandStock:true,maxPerTier:1000});
 f.db.prepare("INSERT INTO estate_bulk_stock(tier,released_total) VALUES('trailer',11)").run();
 f.db.prepare('INSERT INTO estate_property_ownership VALUES (?,?,?,?,?,?)')
  .run('trailer-0011',other,'cedar-existing-title',3000000,1,now);
 const before=f.db.prepare('SELECT * FROM estate_property_ownership').all();
 f.db.exec(`CREATE TRIGGER cedar_test_abort BEFORE INSERT ON estate_sale_reservations
 WHEN (SELECT COUNT(*) FROM estate_sale_reservations)=3 BEGIN SELECT RAISE(ABORT,'cedar_test_abort'); END;`);
 assert.throws(()=>f.api.reserveConnectedCedar(request),/cedar_test_abort/);
 assert.equal(f.db.prepare("SELECT released_total FROM estate_bulk_stock WHERE tier='trailer'").get().released_total,11);
 for(const name of ['estate_sale_reservations','estate_bulk_batches','estate_bulk_items','estate_bulk_demand'])
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM '+name).get().n,0);
 assert.deepEqual(f.db.prepare('SELECT * FROM estate_property_ownership').all(),before);
 f.db.exec('DROP TRIGGER cedar_test_abort');
 const retry=f.api2.reserveConnectedCedar(request);
 assert.equal(retry.lots.length,17);
 assert.ok(retry.lots.every(lot=>lot.id!=='trailer-0011'));
 assert.deepEqual(f.api.reserveConnectedCedar(request),retry);
 assert.throws(()=>f.api.reserveDemand(request),/idempotency_conflict/);
});

function cedarAtCapacity(t){
 const f=rig(t,{rehearseDemandStock:true,maxPerTier:1000});
 f.db.prepare("INSERT INTO estate_bulk_stock(tier,released_total) VALUES('trailer',1000)").run();
 const put=f.db.prepare('INSERT INTO estate_property_ownership VALUES (?,?,?,?,?,?)');
 const bridge='trailer-0013',head=['trailer-0011','trailer-0012'],tail='trailer-0014';
 // Leave four contiguous surveyed parcels; a rival hold splits them 2 + 1.
 for(let n=15;n<=1000;n++){
  const id='trailer-'+String(n).padStart(4,'0');
  put.run(id,other,'closed-survey-'+id,3000000,1,now);
 }
 const tables=['estate_bulk_batches','estate_bulk_items','estate_bulk_demand','estate_sale_reservations','estate_bulk_stock','estate_property_ownership'];
 const snapshot=()=>tables.map(name=>f.db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all());
 return {f,bridge,head,tail,snapshot};
}

test('a maxed Cedar survey rejects fragmented stock until the bridging hold expires',t=>{
 const {f,bridge,head,tail,snapshot}=cedarAtCapacity(t);
 const competing=f.api.reserve({buyer:other,key:'competing-cedar-bridge',lotIds:[bridge],terms,now,ttlMs:60000});
 const request={buyer,key,terms,demand:{trailer:3}};
 const before=snapshot();
 assert.throws(()=>f.api2.reserveConnectedCedar({...request,now:competing.expiresAt-1}),/estate_district_capacity/);
 assert.deepEqual(snapshot(),before,'no partial holds, survey changes or draft cart survive rejection');

 const cart=f.api2.reserveConnectedCedar({...request,now:competing.expiresAt});
 assert.deepEqual(cart.lots.map(lot=>lot.id),[...head,bridge]);
 assert.equal(cart.totalDrops,9000000);
 assert.equal(f.db.prepare("SELECT status FROM estate_sale_reservations WHERE property_id=? AND expires_at=?").get(bridge,competing.expiresAt).status,'expired');
 assert.deepEqual(f.db.prepare("SELECT property_id FROM estate_sale_reservations WHERE status='reserved' ORDER BY property_id").all().map(r=>r.property_id),[...head,bridge]);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM estate_property_ownership WHERE property_id IN (?,?,?,?)').get(...head,bridge,tail).n,0);
 assert.equal(f.db.prepare("SELECT released_total FROM estate_bulk_stock WHERE tier='trailer'").get().released_total,1000);
 assert.deepEqual(f.api.reserveConnectedCedar({...request,now:competing.expiresAt}),cart);
 assert.deepEqual(f.calls,[],'reservation-only rehearsal never contacts a ledger');
});


test('Cedar cannot reuse a payment-bound bridge without full validated absence proof',async t=>{
 const {f,bridge,head,tail,snapshot}=cedarAtCapacity(t);
 const competing=f.api.reserve({buyer:other,key:'payment-bound-cedar-bridge',lotIds:[bridge],terms,now,ttlMs:60000});
 await f.api.prepare({id:competing.batchId,buyer:other,now});
 const after=competing.expiresAt+3600000;
 const request={buyer,key,terms,now:after,demand:{trailer:3}};
 const release=()=>f.api.release({id:competing.batchId,buyer:other,now:after});
 const before=snapshot();
 const assertStillHeld=()=>{
  const calls=f.calls.length;
  assert.throws(()=>f.api2.reserveConnectedCedar(request),/estate_district_capacity/);
  assert.equal(f.calls.length,calls,'availability does not request or infer ledger evidence');
  assert.deepEqual(snapshot(),before,'no survey changes, partial holds, or retry records');
 };

 assertStillHeld(); // Ordinary expiration is insufficient.
 await assert.rejects(release,/batch_still_payable/);
 f.head(update);
 f.coverage('1-'+start);
 await assert.rejects(release,/batch_history_incomplete/);
 assertStillHeld();
 // The same empty ledger history is now fully covered; no evidence is removed.
 f.coverage('1-'+update);
 assert.equal((await release()).phase,'released');
 const {released_after_ledger}=f.db.prepare('SELECT released_after_ledger FROM estate_bulk_batches WHERE id=?').get(competing.batchId);
 assert.equal(released_after_ledger,update);
 const cart=f.api2.reserveConnectedCedar(request);
 assert.deepEqual(cart.lots.map(lot=>lot.id),[...head,bridge]);
 assert.deepEqual(f.db.prepare("SELECT property_id FROM estate_sale_reservations WHERE status='reserved' ORDER BY property_id").all().map(r=>r.property_id),[...head,bridge]);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM estate_property_ownership WHERE property_id IN (?,?,?,?)').get(...head,bridge,tail).n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM estate_bulk_receipts').get().n,0);
});


test('Cedar keeps a payment-bound bridge blocked when history shows a matching payment',async t=>{
 const {f,bridge,snapshot}=cedarAtCapacity(t);
 const competing=f.api.reserve({buyer:other,key:'matching-payment-cedar-bridge',lotIds:[bridge],terms,now,ttlMs:60000});
 const p=await f.api.prepare({id:competing.batchId,buyer:other,now});
 const after=competing.expiresAt+3600000;
 const before=snapshot();
 f.head(update);
 f.history([receipt(p.txjson)]);
 await assert.rejects(()=>f.api.release({id:competing.batchId,buyer:other,now:after}),/batch_payment_requires_reconciliation/);
 assert.throws(()=>f.api2.reserveConnectedCedar({buyer,key,terms,now:after,demand:{trailer:3}}),/estate_district_capacity/);
 assert.deepEqual(snapshot(),before,'matching payment remains reserved for reconciliation');
});

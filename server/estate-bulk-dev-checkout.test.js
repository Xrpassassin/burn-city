'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {createEstateBulkDevCheckout}=require('./estate-bulk-dev-checkout');
const {createEstateBatchPreparation}=require('./estate-bulk-preparation');

const treasury='rBURNXbJZ5g1g2F3yUTsYdHZJzzdjLp8kV',issuer='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const terms={version:'bulk-dev-v1',digest:'A'.repeat(64)},now=1750000000000,start=5000;
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=i=>'r'+'Z'.repeat(23)+alphabet[Math.floor(i/58)%58]+alphabet[i%58];
const devA=addr(1),devB=addr(2),devC=addr(3),newBuyer=addr(4);
const holders=Array.from({length:160},(_,i)=>({kind:'wallet',wallet:addr(100+i),issuer,currency:'DEV',balance:String(10000-i)}));
const amm={kind:'amm',wallet:addr(999),issuer,currency:'DEV',balance:'99999999'};
const snapshot={issuer,currency:'DEV',ledgerIndex:start,complete:true,rows:[amm,...holders,{kind:'exchange',wallet:addr(998),issuer,currency:'DEV',balance:'88888888'}]};
const history=dev=>[devA,devB,devC].includes(dev)?[{buyer:dev,kind:'primary',state:'settled',currency:'XRP',validated:true,hash:('D'.repeat(60)+String(1000+[devA,devB,devC].indexOf(dev))).slice(-64),amountDrops:'75000000'}]:[];
const hashFor=n=>n.toString(16).toUpperCase().padStart(64,'0');

function ledger(){
 const txs=new Map(),seqs=new Map();
 return {txs,client:{async request(q){
  if(q.command==='account_info'){const s=seqs.get(q.account)??100;seqs.set(q.account,s+1);
   return {result:{validated:true,ledger_index:start,account_data:{Account:q.account,Sequence:s}}};}
  if(q.command==='tx'){const t=txs.get(q.transaction.toUpperCase());if(!t)throw Error('txnNotFound');return {result:t};}
  throw Error('unexpected '+q.command);
 }}};
}
function paid(L,txjson,hash,over={}){
 L.txs.set(hash,{hash,ledger_index:start+20,validated:true,tx_json:{...txjson,date:now/1000-946684800,hash,...over},
  meta:{TransactionResult:'tesSUCCESS',delivered_amount:over.Amount??txjson.Amount}});
}
function open(file){
 const db=new DatabaseSync(file);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 db.exec(`CREATE TABLE IF NOT EXISTS estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,purchase_tx TEXT NOT NULL UNIQUE,
  purchase_amount_drops INTEGER NOT NULL,share_units INTEGER NOT NULL,purchased_at INTEGER NOT NULL);`);
 return db;
}
function api(db,L){return createEstateBulkDevCheckout(db,{network:'testnet',testnetRehearsal:true,treasury,requiredTerms:terms,
 client:L.client,clock:()=>now,maxPerTier:1000,holderSnapshot:async()=>snapshot,devReceipts:history});}
function rig(t){
 const dir=mkdtempSync(join(tmpdir(),'bulk-dev-')),file=join(dir,'e.db'),db=open(file),L=ledger();
 t.after(()=>{try{db.close();}catch{}rmSync(dir,{recursive:true,force:true});});
 return {dir,file,db,L,co:api(db,L)};
}
async function buy(co,L,{dev,key,quantity,distribution},n,over){
 const cart=await co.checkout({dev,key,quantity,distribution,terms,now});
 const p=await co.prepare({id:cart.batchId,dev,now});
 const txjson=p.txjson??co.intent({id:cart.batchId,dev});
 const hash=hashFor(n);paid(L,txjson,hash,over);
 return {cart,txjson,hash};
}
const count=(db,sql,...a)=>db.prepare(sql).get(...a).n;

if(!isMainThread){
 const {file,barrier,index,quantity}=workerData,db=open(file),L=ledger(),co=api(db,L),gate=new Int32Array(barrier);
 parentPort.postMessage({ready:true});Atomics.wait(gate,0,0,8000);
 (async()=>{
  try{
   const dev=[devA,devB,devC][index];
   const cart=await co.checkout({dev,key:'concurrent-dev-checkout-'+index,quantity,
    distribution:index===2?null:{mode:'top',top:10},terms,now});
   parentPort.postMessage({ok:true,id:cart.batchId,lots:cart.lots});
  }catch(e){parentPort.postMessage({ok:false,error:e.message});}
  finally{db.close();}
 })();
}else{

test('DEV buys 1-150 connected Cedar lots; 0 and 151 are refused',async t=>{
 const {co,db}=rig(t);
 for(const quantity of [0,151,1.5])await assert.rejects(co.checkout({dev:devA,key:'bad-quantity-key-'+quantity,quantity,terms,now}),/invalid_bulk_checkout/);
 const one=await co.checkout({dev:devA,key:'bulk-one-lot-key-01',quantity:1,terms,now});
 assert.equal(one.lots.length,1);assert.equal(one.totalDrops,3000000);
 const many=await co.checkout({dev:devB,key:'bulk-150-lot-key-01',quantity:150,terms,now});
 assert.equal(many.lots.length,150);assert.equal(many.totalDrops,450000000);
 assert.equal(new Set([...one.lots,...many.lots]).size,151);
 assert.ok([...one.lots,...many.lots].every(id=>Number(id.slice(-4))>10),'legacy lots untouched');
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_bulk_titles'),0,'no titles before settlement');
});

test('distribution needs 75 XRP DEV qualification and excludes AMMs',async t=>{
 const {co}=rig(t);
 await assert.rejects(co.checkout({dev:newBuyer,key:'unqualified-dev-key-1',quantity:10,distribution:{mode:'top',top:10},terms,now}),/dev_qualification_required/);
 const keep=await co.checkout({dev:newBuyer,key:'unqualified-keep-key-1',quantity:10,terms,now});
 assert.equal(keep.distribution.mode,'none');
 const top=await co.checkout({dev:devA,key:'qualified-top10-key-01',quantity:12,distribution:{mode:'top',top:10},terms,now});
 const got=top.distribution.assignments.map(a=>a.wallet);
 assert.equal(got.length,10);assert.ok(!got.includes(amm.wallet)&&!got.includes(addr(998)));
 assert.deepEqual(got,holders.slice(0,10).map(h=>h.wallet));
 console.log(JSON.stringify(top.distribution).slice(0,400));assert.equal(top.lots.length-top.distribution.assignments.reduce((n,a)=>n+a.propertyIds.length,0),2);
 await assert.rejects(co.checkout({dev:devA,key:'qualified-top10-key-01',quantity:12,distribution:{mode:'top',top:10,perHolder:1,overrides:{[holders[0].wallet]:2}},terms,now}),/distribution_idempotency_conflict|batch_idempotency_conflict/);
});

test('recipients own lots only after validated settlement; replay and reused receipts are rejected',async t=>{
 const {co,db,L}=rig(t);
 const sel=[holders[3].wallet,holders[7].wallet];
 const a=await buy(co,L,{dev:devA,key:'settle-selected-key-01',quantity:5,distribution:{mode:'selected',selected:sel,perHolder:2}},1);
 assert.equal(co.view(a.cart.batchId,devA).titles.length,0);
 // Wrong amount never settles and never assigns.
 const bad=await buy(co,L,{dev:devB,key:'settle-bad-amount-key1',quantity:2},2,{Amount:'1'});
 await assert.rejects(co.settle({id:bad.cart.batchId,dev:devB,hash:bad.hash,now}));
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_bulk_titles'),0);
 const s=await co.settle({id:a.cart.batchId,dev:devA,hash:a.hash,now});
 assert.equal(s.created,true);assert.equal(s.phase,'settled');assert.equal(s.titles.length,5);
 assert.equal(co.ownedBy(sel[0]).length,2);assert.equal(co.ownedBy(sel[1]).length,2);assert.equal(co.ownedBy(devA).length,1);
 assert.ok(s.titles.every(x=>x.sponsor===devA&&x.tx_hash===a.hash));
 const again=await co.settle({id:a.cart.batchId,dev:devA,hash:a.hash,now});
 assert.equal(again.replay,true);assert.equal(again.created,false);
 await assert.rejects(co.settle({id:a.cart.batchId,dev:devA,hash:hashFor(77),now}),/batch_already_paid/);
 // Same receipt cannot settle another checkout.
 const c=await co.checkout({dev:devC,key:'reuse-receipt-key-001',quantity:5,terms,now});
 await co.prepare({id:c.batchId,dev:devC,now});
 await assert.rejects(co.settle({id:c.batchId,dev:devC,hash:a.hash,now}),/payment_already_used|mismatch/);
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_bulk_titles'),5);
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_bulk_distribution_history'),4);
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_property_ownership'),0,'legacy ownership/payout table untouched');
});

test('three DEVs checking out at once get separate permanent IDs, yards and DEV areas',{timeout:20000},async t=>{
 const {file,db}=rig(t);
 createEstateBulkDevCheckout(db,{network:'testnet',testnetRehearsal:true,treasury,requiredTerms:terms,client:ledger().client,clock:()=>now,maxPerTier:1000});
 const quantities=[150,60,17],barrier=new SharedArrayBuffer(4),gate=new Int32Array(barrier);
 const ws=quantities.map((quantity,index)=>{
  const w=new Worker(__filename,{workerData:{file,barrier,index,quantity}});
  let armed,done;const ready=new Promise(r=>armed=r),result=new Promise(r=>done=r);
  w.on('message',m=>m.ready?armed():done(m));w.on('error',e=>{armed();done({ok:false,error:e.message});});
  t.after(()=>w.terminate());return {ready,result};
 });
 await Promise.all(ws.map(w=>w.ready));Atomics.store(gate,0,1);Atomics.notify(gate,0);
 const res=await Promise.all(ws.map(w=>w.result));
 assert.ok(res.every(r=>r.ok),JSON.stringify(res));
 assert.deepEqual(res.map(r=>r.lots.length),quantities);
 const all=res.flatMap(r=>r.lots);
 assert.equal(new Set(all).size,all.length,'no lot held by two DEVs');
 // Yard rectangles: each lot's footprint is fixed by its permanent ID, so distinct IDs give distinct yards.
 const {buildEstateExpansion}=await import('../client/js/estates-expansion-layout.mjs');
 const released=db.prepare("SELECT released_total FROM estate_bulk_stock WHERE tier='trailer'").get().released_total;
 const exp=buildEstateExpansion({released:{trailer:released}});
 const lots=exp.blocks.flatMap(b=>b.lots.map(l=>({...l})));
 const rects=all.map(id=>{const l=lots.find(x=>x.propertyId===id);assert.ok(l,id);return {id,x:l.position.x,z:l.position.z,w:l.dimensions.width,d:l.dimensions.depth};});
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
  const a=rects[i],b=rects[j];
  assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2-1e-6||Math.abs(a.z-b.z)>=(a.d+b.d)/2-1e-6,'yards overlap '+a.id+' '+b.id);
 }
 t.res=res;
});

test('restart recovery finishes an interrupted settlement exactly once and keeps open orders',async t=>{
 const {file,db,L}=rig(t);
 let co=api(db,L);
 const a=await buy(co,L,{dev:devA,key:'restart-settled-key-01',quantity:20,distribution:{mode:'top',top:10,perHolder:2}},11);
 const open1=await co.checkout({dev:devB,key:'restart-open-order-01',quantity:3,terms,now});
 await co.prepare({id:open1.batchId,dev:devB,now});
 // Simulate a crash after the validated receipt was journaled but before titles were written.
 const prep=createEstateBatchPreparation(db,{network:'testnet',testnetRehearsal:true,treasury,requiredTerms:terms,client:L.client,clock:()=>now,maxPerTier:1000,rehearseDemandStock:true});
 await prep.recordVerifiedReceipt({id:a.cart.batchId,buyer:devA,hash:a.hash,now});
 assert.equal(count(db,'SELECT COUNT(*) n FROM estate_bulk_titles'),0);
 db.close();
 const db2=open(file);t.after(()=>{try{db2.close();}catch{}});
 co=api(db2,L);
 assert.deepEqual(co.recover({now}),[a.cart.batchId]);
 assert.deepEqual(co.recover({now}),[],'second recovery is a no-op');
 assert.equal(count(db2,'SELECT COUNT(*) n FROM estate_bulk_titles'),20);
 assert.equal(count(db2,'SELECT COUNT(DISTINCT property_id) n FROM estate_bulk_titles'),20);
 assert.equal(holders.slice(0,10).reduce((n,h)=>n+co.ownedBy(h.wallet).length,0),20);
 const replay=await co.settle({id:a.cart.batchId,dev:devA,hash:a.hash,now});
 assert.equal(replay.created,false);assert.equal(count(db2,'SELECT COUNT(*) n FROM estate_bulk_titles'),20);
 const still=co.view(open1.batchId,devB);
 assert.equal(still.phase,'pending');assert.deepEqual(still.lots,open1.lots);
 assert.equal(co.intent({id:open1.batchId,dev:devB}).Amount,'9000000');
 // Open order settles normally after restart.
 const tx=co.intent({id:open1.batchId,dev:devB});paid(L,tx,hashFor(12));
 const s=await co.settle({id:open1.batchId,dev:devB,hash:hashFor(12),now});
 assert.equal(s.created,true);assert.equal(co.ownedBy(devB).length,3);
});
}

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createEstateBatchPreparation}=require('../server/estate-bulk-preparation');
const {finalizeCedarFixture}=require('./estates-cedar-title-fixture.cjs');
const {autoAssignmentRehearsal}=require('./estate-auto-assignment-rehearsal.cjs');
const catalog=require('../client/data/estate-catalog.json');
const buyer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const treasury='rBURNXbJZ5g1g2F3yUTsYdHZJzzdjLp8kV';
const issuer='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const now=1750000000000, firstLedger=4000, ledger=4005;
const terms={version:'cedar-gift-q1',digest:'A'.repeat(64)},hash='C'.repeat(64);
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const address=i=>'r'+('Z'.repeat(23))+alphabet[Math.floor(i/58)]+alphabet[i%58];

test('Cedar: the exact 150 receipt-backed lots can be rehearsed through one DEV approval',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,
 purchase_tx TEXT NOT NULL UNIQUE,purchase_amount_drops INTEGER NOT NULL,
 share_units INTEGER NOT NULL,purchased_at INTEGER NOT NULL);`);
 const {previewEstateExpansion}=await import('../client/js/estates-expansion-layout.mjs');
 const {makeHolderDistribution}=await import('../client/js/estate-holder-distribution.mjs');
 const cedar=previewEstateExpansion(catalog,{trailer:160});
 const {cedarYardFor}=await import('../client/js/estates-expansion-cedar-yards.mjs');
 const yards=new Map(cedar.blocks.flatMap(b=>b.lots.map(p=>[p.propertyId,cedarYardFor(b,p.propertyId,cedar.connectorRoads)])));
 const props=new Map(cedar.properties.map(p=>[p.id,p]));
 const ids=[...props.keys()];
 assert.equal(ids.length,150);
 assert.equal(cedar.blocks.length,4);
 let mockedLedgerReceipt;
 const client={async request(q){
  if(q.command==='account_info')return {result:{validated:true,ledger_index:firstLedger,account_data:{Account:q.account,Sequence:123}}};
  if(q.command==='tx'){assert.equal(q.transaction,hash);return {result:mockedLedgerReceipt};}
  throw Error('unexpected ledger query '+q.command);
 }};
 const prepare=createEstateBatchPreparation(db,{client,network:'testnet',testnetRehearsal:true,
  treasury,requiredTerms:terms,clock:()=>now,properties:props,maxPerTier:150});
 const cart=prepare.reserve({buyer,key:'cedar-gift-q1-cart',lotIds:ids,terms,now});
 const pending=await prepare.prepare({id:cart.batchId,buyer,now});
 assert.equal(pending.txjson.Amount,'450000000');
 const issuance={batchId:cart.batchId,buyer,expectedIds:ids,now};
 assert.throws(()=>finalizeCedarFixture(db,issuance),/validated_receipt_required/);
 mockedLedgerReceipt={hash,ledger_index:ledger,validated:true,
  tx_json:{...pending.txjson,date:now/1000-946684800,hash},
  meta:{TransactionResult:'tesSUCCESS',delivered_amount:pending.txjson.Amount}};
 const receipt=await prepare.recordVerifiedReceipt({id:cart.batchId,buyer,hash,now});
 assert.equal(receipt.paymentTx,hash);
 const first=finalizeCedarFixture(db,issuance);
 assert.equal(new Set(first.titles.map(p=>p.property_id)).size,150);
 assert.ok(first.titles.every(p=>p.tx_hash===hash&&p.owner===buyer));
 const holders=ids.map((_,i)=>({kind:'wallet',wallet:address(i),issuer,currency:'DEV',balance:String(500-i)}));
 const s=autoAssignmentRehearsal(db,{clock:()=>now,recipientEligible:(w,l)=>l===ledger&&holders.some(h=>h.wallet===w)});
 // Project current titles from the receipt journal once; no synthetic replacement lot IDs.
 for(const p of first.titles)s.seed({id:p.property_id,owner:p.owner,weight:p.weight});
 const plan=makeHolderDistribution({owner:buyer,mode:'top',top:150,
  snapshot:{issuer,currency:'DEV',ledgerIndex:ledger,complete:true,rows:holders},
  lots:first.titles.map(p=>({id:p.property_id,owner:p.owner,available:true}))});
 assert.equal(plan.ok,true);
 const moves=plan.assignments.flatMap(({wallet,propertyIds})=>propertyIds.map(lot=>({lot,recipient:wallet,revision:0})));
 assert.deepEqual(moves.map(x=>x.lot).sort(),[...ids].sort());
 const approval=s.approve({sender:buyer,snapshotLedger:ledger,moves});
 // Contending sale on the last title rejects the whole plan before any transfer.
 const last=moves.at(-1).lot;
 const block=db.prepare('UPDATE fixture_titles SET blocked=? WHERE id=?');
 block.run(1,last);
 assert.throws(()=>s.execute({id:approval,actor:buyer}),/conflicting_lot_operation/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM fixture_titles WHERE owner=?').get(buyer).n,150);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM fixture_transfers').get().n,0);
 block.run(0,last);
 assert.throws(()=>s.execute({id:approval,actor:moves[0].recipient}),/sender_approval_required/);
 const gifted=s.execute({id:approval,actor:buyer});
 assert.equal(gifted.transfers.length,150);
 for(const {lot,recipient} of moves){
  assert.equal(s.title(lot).owner,recipient);
  assert.equal(s.title(lot).sponsor,buyer);
  assert.equal(s.title(lot).revision,1);
  assert.equal(yards.get(lot)?.propertyId,lot,'the assigned title retains its own parcel grid');
 }
 assert.deepEqual(s.execute({id:approval,actor:buyer}),gifted);
 assert.equal(finalizeCedarFixture(db,issuance).created,false);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM fixture_transfers').get().n,150);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
});

'use strict';
// Estates bulk DEV checkout with automatic holder distribution. Draft rehearsal only:
// no HTTP route, Xaman request, payout, treasury or live ownership table is touched.
// Titles live in estate_bulk_titles (one permanent property ID per row, one shared
// receipt per batch) because estate_property_ownership.purchase_tx is UNIQUE and a
// batch has a single receipt. Migrating that into live ownership/payout readers is a
// separate reviewed change.
const {createEstateBatchPreparation,MAX_LOTS}=require('./estate-bulk-preparation');

const ADDR=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, HASH=/^[a-f0-9]{64}$/i;
const DEV_MIN_DROPS=75000000n; // 75 XRP cumulative verified settled primary purchases
const need=(ok,code)=>{if(!ok)throw Error(code);};

function createEstateBulkDevCheckout(db,config={}){
 const {holderSnapshot=null,recipientEligible=()=>true,devReceipts=()=>[],clock=Date.now}=config;
 const prep=createEstateBatchPreparation(db,{...config,rehearseDemandStock:true});
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS estate_bulk_titles(
  property_id TEXT PRIMARY KEY, owner TEXT NOT NULL, sponsor TEXT NOT NULL, batch_id TEXT NOT NULL,
  tx_hash TEXT NOT NULL REFERENCES estate_bulk_receipts(tx_hash), price_drops INTEGER NOT NULL,
  share_units INTEGER NOT NULL, assigned_at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS estate_bulk_titles_owner ON estate_bulk_titles(owner);
 CREATE TABLE IF NOT EXISTS estate_bulk_dev_areas(
  property_id TEXT PRIMARY KEY REFERENCES estate_bulk_titles(property_id), area_id TEXT NOT NULL,
  sponsor TEXT NOT NULL, batch_id TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS estate_bulk_distributions(
  batch_id TEXT PRIMARY KEY, dev TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('none','selected','top')),
  plan TEXT NOT NULL, snapshot_ledger INTEGER, created_at INTEGER NOT NULL, settled_at INTEGER);
 CREATE TABLE IF NOT EXISTS estate_bulk_distribution_history(
  id INTEGER PRIMARY KEY, batch_id TEXT NOT NULL, property_id TEXT NOT NULL UNIQUE, sponsor TEXT NOT NULL,
  recipient TEXT NOT NULL, tx_hash TEXT NOT NULL, assigned_at INTEGER NOT NULL);`);
 const q=s=>db.prepare(s);
 const batch=q('SELECT * FROM estate_bulk_batches WHERE id=?');
 const dist=q('SELECT * FROM estate_bulk_distributions WHERE batch_id=?');
 const items=q('SELECT property_id,price_drops,share_units FROM estate_bulk_items WHERE batch_id=? ORDER BY property_id');
 const receipt=q('SELECT * FROM estate_bulk_receipts WHERE batch_id=?');
 const titles=q('SELECT property_id,owner,sponsor,tx_hash FROM estate_bulk_titles WHERE batch_id=? ORDER BY property_id');
 const taken=id=>q('SELECT 1 FROM estate_property_ownership WHERE property_id=? UNION ALL SELECT 1 FROM estate_bulk_titles WHERE property_id=?').get(id,id);
 function atomic(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}

 async function settledSpend(dev){
  const rows=[...(await devReceipts(dev))||[]];
  for(const r of q(`SELECT r.tx_hash,r.amount_drops,b.buyer FROM estate_bulk_receipts r JOIN estate_bulk_batches b ON b.id=r.batch_id WHERE b.buyer=?`).all(dev))
   rows.push({buyer:r.buyer,kind:'primary',state:'settled',currency:'XRP',validated:true,hash:r.tx_hash,amountDrops:String(r.amount_drops)});
  const {readEstateDevSpend}=await import('../client/js/estates-bulk-project-funding.mjs');
  const spend=readEstateDevSpend(dev,rows);
  need(spend!==null,'dev_history_invalid');
  return BigInt(spend);
 }

 // distribution: undefined/null (DEV keeps all) | {mode:'selected',selected:[wallets],perHolder?,overrides?}
 //             | {mode:'top',top:10|25|50|100|150,perHolder?,overrides?}
 async function checkout({dev,key,quantity,distribution=null,terms,now=clock()}={}){
  need(ADDR.test(dev||'')&&Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=MAX_LOTS,'invalid_bulk_checkout');
  let plan={mode:'none',assignments:[]},snapshotLedger=null,token=null;
  if(distribution){
   need(['selected','top'].includes(distribution.mode),'invalid_distribution');
   need(await settledSpend(dev)>=DEV_MIN_DROPS,'dev_qualification_required');
   need(typeof holderSnapshot==='function','holder_snapshot_required');
   const snapshot=await holderSnapshot(distribution);
   const {makeHolderDistribution}=await import('../client/js/estate-holder-distribution.mjs');
   // Plan against placeholder lot IDs; real permanent IDs are bound below in lot order.
   const lots=Array.from({length:quantity},(_,i)=>({id:'plan-'+String(i+1).padStart(4,'0'),owner:dev,available:true}));
   const p=makeHolderDistribution({owner:dev,snapshot,lots,mode:distribution.mode,top:distribution.top,
    selected:distribution.selected,perHolder:distribution.perHolder??1,overrides:distribution.overrides??{}});
   need(p.ok,p.error||'invalid_distribution');
   for(const a of p.assignments)need(a.wallet!==dev&&recipientEligible(a.wallet)===true,'recipient_ineligible');
   plan={mode:distribution.mode,assignments:p.assignments,remaining:p.remaining};
   snapshotLedger=p.ledgerIndex;token={issuer:p.issuer,currency:p.currency};
  }
  const cart=prep.reserveConnectedCedar({buyer:dev,key,demand:{trailer:quantity},terms,now});
  const ids=cart.lots.map(l=>l.id).sort();
  need(ids.length===quantity,'bulk_quantity_mismatch');
  // Bind plan slots to the permanent IDs in sorted order.
  let cursor=0;const bound=plan.assignments.map(a=>({wallet:a.wallet,propertyIds:ids.slice(cursor,cursor+=a.propertyIds.length)}));
  const stored=JSON.stringify({assignments:bound,token});
  atomic(()=>{
   const prior=dist.get(cart.batchId);
   if(prior){need(prior.plan===stored&&prior.mode===plan.mode,'distribution_idempotency_conflict');return;}
   need(batch.get(cart.batchId).phase!=='paid_review','batch_already_paid');
   q('INSERT INTO estate_bulk_distributions(batch_id,dev,mode,plan,snapshot_ledger,created_at) VALUES(?,?,?,?,?,?)')
    .run(cart.batchId,dev,plan.mode,stored,snapshotLedger,now);
  });
  return view(cart.batchId,dev);
 }

 const prepare=({id,dev,now=clock()})=>prep.prepare({id,buyer:dev,now});
 const intent=({id,dev})=>prep.readPreparedIntent(id,dev);

 function issueTitles(id,now){
  return atomic(()=>{
   const b=batch.get(id),d=dist.get(id),r=receipt.get(id);
   need(b&&d,'bulk_checkout_not_found');
   if(d.settled_at!==null)return false;
   need(b.phase==='paid_review'&&r,'validated_receipt_required');
   const lots=items.all(id),ownerOf=new Map(lots.map(l=>[l.property_id,b.buyer]));
   for(const a of JSON.parse(d.plan).assignments)for(const pid of a.propertyIds){
    need(ownerOf.has(pid),'distribution_lot_mismatch');ownerOf.set(pid,a.wallet);
   }
   const ins=q('INSERT INTO estate_bulk_titles VALUES(?,?,?,?,?,?,?,?)');
   const area=q('INSERT INTO estate_bulk_dev_areas VALUES(?,?,?,?)');
   const hist=q('INSERT INTO estate_bulk_distribution_history(batch_id,property_id,sponsor,recipient,tx_hash,assigned_at) VALUES(?,?,?,?,?,?)');
   for(const l of lots){
    need(!taken(l.property_id),'property_already_owned');
    const owner=ownerOf.get(l.property_id);
    ins.run(l.property_id,owner,b.buyer,id,r.tx_hash,l.price_drops,l.share_units,now);
    area.run(l.property_id,id,b.buyer,id);
    if(owner!==b.buyer)hist.run(id,l.property_id,b.buyer,owner,r.tx_hash,now);
   }
   q('UPDATE estate_bulk_distributions SET settled_at=? WHERE batch_id=? AND settled_at IS NULL').run(now,id);
   return true;
  });
 }

 // Only a hash looked up on the validated ledger by the trusted verifier can settle.
 async function settle({id,dev,hash,now=clock()}={}){
  const nor=typeof hash==='string'&&HASH.test(hash)?hash.toUpperCase():null;
  need(nor,'invalid_transaction_hash');
  const d=dist.get(id);need(d&&d.dev===dev,'bulk_checkout_not_found');
  const usedBy=q('SELECT batch_id FROM estate_bulk_receipts WHERE tx_hash=?').get(nor);
  if(d.settled_at!==null||receipt.get(id)){
   const mine=receipt.get(id);
   need(mine&&mine.tx_hash===nor,'batch_already_paid');
   if(d.settled_at===null)issueTitles(id,now); // finish an interrupted settlement
   return {...view(id,dev),replay:true,created:false};
  }
  need(!usedBy,'payment_already_used');
  need(!q('SELECT 1 FROM estate_property_ownership WHERE purchase_tx=? COLLATE NOCASE').get(nor),'payment_already_used');
  await prep.recordVerifiedReceipt({id,buyer:dev,hash:nor,now});
  const created=issueTitles(id,now);
  return {...view(id,dev),replay:false,created};
 }

 // Restart recovery: any validated receipt whose titles were not written yet is finished once.
 function recover({now=clock()}={}){
  const pending=q(`SELECT d.batch_id FROM estate_bulk_distributions d JOIN estate_bulk_batches b ON b.id=d.batch_id
   WHERE d.settled_at IS NULL AND b.phase='paid_review'`).all();
  return pending.map(r=>r.batch_id).filter(id=>issueTitles(id,now));
 }

 function view(id,dev){
  const b=batch.get(id),d=dist.get(id);
  need(b&&d&&b.buyer===dev,'bulk_checkout_not_found');
  const p=prep.get(id,dev,clock());
  const plan=JSON.parse(d.plan);
  return {batchId:id,dev,phase:d.settled_at!==null?'settled':p.phase,totalDrops:p.totalDrops,paymentTx:p.paymentTx,
   lots:items.all(id).map(l=>l.property_id),distribution:{mode:d.mode,snapshotLedger:d.snapshot_ledger,...plan},
   titles:titles.all(id),areas:q('SELECT property_id,area_id,sponsor FROM estate_bulk_dev_areas WHERE batch_id=? ORDER BY property_id').all(id)};
 }
 const ownerOf=pid=>q('SELECT owner FROM estate_bulk_titles WHERE property_id=?').get(pid)?.owner
   ??q('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(pid)?.acct??null;
 const ownedBy=wallet=>q('SELECT property_id FROM estate_bulk_titles WHERE owner=? ORDER BY property_id').all(wallet).map(r=>r.property_id);
 return {checkout,prepare,intent,settle,recover,view,ownerOf,ownedBy,release:({id,dev,now=clock()})=>prep.release({id,buyer:dev,now})};
}
module.exports={createEstateBulkDevCheckout,DEV_MIN_DROPS};

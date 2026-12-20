'use strict';
// Offline/preflight contract only. No route, provider, signing, submission, property
// ownership, or liquidity changes. All holds share the real single-sale lock table.
const {randomBytes}=require('node:crypto');
const {PROPERTY_BY_ID,TIER_BY_ID}=require('./estate-economy');
const {MAX_PER_TIER}=require('./estate-purchase-contract');
const {createEstateSaleReservations}=require('./estate-sale-reservations');
const {verifyEstateSalePayment}=require('./estate-sale-payment-verifier');
const {createEstateBulkStock,demandEntries}=require('./estate-bulk-stock');

const MAX_LOTS=150, MAX_HOLDINGS_PER_TIER=2000, HOLD_UNTIL_RECONCILED=253402300799000, LEDGER_WINDOW=80;
const MEMO='burncity/estate-batch';
const ADDR=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/,HASH=/^[a-f0-9]{64}$/i, ID=/^eb_[a-f0-9]{32}$/, KEY=/^[A-Za-z0-9_-]{16,100}$/;
const isUint=n=>Number.isSafeInteger(n)&&n>=1&&n<=0xffffffff;
const hex=s=>Buffer.from(s).toString('hex').toUpperCase();
const result=r=>r?.result;
const keyFor=r=>r.tx_json||r.transaction||r;
const metaFor=r=>r.meta||r.metaData;
const bound=(row,batch)=>row.status==='reserved'&&row.buyer==='bulk-lock:'+batch.id&&row.price_drops===row.lot_price;
function termsOk(t){return typeof t?.version==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/.test(t.version)&&typeof t.digest==='string'&&HASH.test(t.digest);}
function validatedAccount(r,buyer){
 if(r?.validated!==true||!isUint(r.ledger_index)||r.account_data?.Account!==buyer||!isUint(r.account_data?.Sequence)||
    r.ledger_index+LEDGER_WINDOW>0xffffffff)throw Error('validated_batch_account_required');
 return {first:r.ledger_index,last:r.ledger_index+LEDGER_WINDOW,sequence:r.account_data.Sequence};
}
function payload(row){
 return Object.freeze({
  TransactionType:'Payment',Account:row.buyer,Destination:row.treasury,Amount:String(row.total_drops),
  Sequence:row.sequence,LastLedgerSequence:row.last_ledger,
  Memos:[{Memo:{MemoType:hex(MEMO),MemoData:hex(row.id)}}],
 });
}
// Compare successful, validated payment, exact signing intent and inclusive transaction
// window. Never accept a JSON verification object, hash or destination from a client.
async function verifyBatch(client,row,hash,now){
 const r=result(await client.request({command:'tx',transaction:hash,binary:false})),b=r&&keyFor(r);
 const onlyMemo=b?.Memos?.[0];
 if(!Array.isArray(b?.Memos)||b.Memos.length!==1||Object.keys(onlyMemo||{}).length!==1||
    Object.keys(onlyMemo?.Memo||{}).length!==2||!matchingMemo(b,row.id))throw Error('batch_payment_memo_mismatch');
 if(!b||b.Sequence!==row.sequence||b.LastLedgerSequence!==row.last_ledger||
    !isUint(r.ledger_index)||r.ledger_index<=row.first_ledger||r.ledger_index>row.last_ledger||
    b.TicketSequence!==undefined||b.SendMax!==undefined||b.DeliverMin!==undefined||b.Paths!==undefined||
    ![undefined,0,0x80000000].includes(b.Flags))
  throw Error('batch_payment_intent_mismatch');
 return verifyEstateSalePayment({request:async()=>({result:r})},
  {reservation_id:row.id,buyer:row.buyer,price_drops:row.total_drops,created_at:row.created_at,
   expires_at:HOLD_UNTIL_RECONCILED,status:'reserved'},
  {txHash:hash,treasury:row.treasury,memoType:MEMO,now});
}
const matchingMemo=(body,id)=>Array.isArray(body.Memos)&&body.Memos.some(m=>
 typeof m?.Memo?.MemoType==='string'&&m.Memo.MemoType.toUpperCase()===hex(MEMO)&&
 typeof m.Memo.MemoData==='string'&&m.Memo.MemoData.toUpperCase()===hex(id));
function coversRange(ranges,first,last){
 if(typeof ranges!=='string'||ranges.length>10000)return false;
 let n=first;
 const parsed=ranges.split(',').map(x=>x.match(/^(\d+)(?:-(\d+))?$/)).filter(Boolean)
  .map(([,a,b])=>[Number(a),Number(b??a)]).filter(([a,b])=>isUint(a)&&isUint(b)&&a<=b).sort((a,b)=>a[0]-b[0]);
 for(const [a,b] of parsed){if(b<n)continue;if(a>n)return false;n=b+1;if(n>last)return true;}
 return false;
}
async function proveBatchUnpaid(client,row){
 const tip=result(await client.request({command:'ledger',ledger_index:'validated'}));
 const hi=tip?.ledger_index;
 if(tip?.validated!==true||!isUint(hi)||hi<=row.last_ledger)throw Error('batch_still_payable');
 const info=result(await client.request({command:'server_info'}));
 if(!coversRange(info?.info?.complete_ledgers,row.first_ledger+1,row.last_ledger))throw Error('batch_history_incomplete');
 let marker;const seen=new Set();
 for(let page=0;page<12;page++){
  const r=result(await client.request({command:'account_tx',account:row.buyer,
   ledger_index_min:row.first_ledger+1,ledger_index_max:row.last_ledger,
   forward:true,limit:200,binary:false,api_version:2,...(marker!=null&&{marker})}));
  if(r?.validated!==true||r.account!==row.buyer||!isUint(r.ledger_index_min)||!isUint(r.ledger_index_max)||
     r.ledger_index_min>row.first_ledger+1||r.ledger_index_max<row.last_ledger||!Array.isArray(r.transactions)||r.transactions.length>200)
    throw Error('batch_history_incomplete');
  for(const tx of r.transactions){
   const body=tx&&keyFor(tx),meta=tx&&metaFor(tx),n=tx?.ledger_index??body?.ledger_index;
   if(tx?.validated!==true||!isUint(n)||n<=row.first_ledger||n>row.last_ledger||!body||!ADDR.test(body.Account||'')||
      !HASH.test(tx.hash??body.hash??'')||typeof meta?.TransactionResult!=='string'||!/^te[sc][A-Za-z0-9_]+$/.test(meta.TransactionResult))
    throw Error('batch_history_incomplete');
   // Hold for manual review if a payment with the exact memo OR intended
   // sequence and destination succeeded. Don't assume malformed payment = unpaid.
   if(body.Account===row.buyer&&body.TransactionType==='Payment'&&meta.TransactionResult==='tesSUCCESS'&&
     (matchingMemo(body,row.id)||body.Sequence===row.sequence&&body.Destination===row.treasury))
    throw Error('batch_payment_requires_reconciliation');
  }
  if(r.marker==null)return hi;
  marker=r.marker;
  const key=JSON.stringify(marker);
  if(!key||key.length>1024||seen.has(key)||!r.transactions.length)throw Error('batch_history_incomplete');
  seen.add(key);
 }
 throw Error('batch_history_incomplete');
}
function createEstateBatchPreparation(db,{network,treasury,requiredTerms,client,maxPerTier=MAX_PER_TIER,
  properties=PROPERTY_BY_ID,tiers=TIER_BY_ID,clock=Date.now,rehearseDemandStock=false,testnetRehearsal=false}={}){
 if(!((network==='mainnet'&&!testnetRehearsal)||(network==='testnet'&&testnetRehearsal))||!ADDR.test(treasury||'')||!termsOk(requiredTerms)||!client||typeof client.request!=='function'||!Number.isSafeInteger(maxPerTier)||maxPerTier<1||maxPerTier>MAX_HOLDINGS_PER_TIER||typeof clock!=='function')
  throw TypeError('trusted_batch_config_required');
 // Initialize/recognize the existing hold and single-lane Xaman tables.
 createEstateSaleReservations(db);
 db.exec(`CREATE TABLE IF NOT EXISTS estate_bulk_batches(
  id TEXT PRIMARY KEY,buyer TEXT NOT NULL,idempotency_key TEXT NOT NULL,treasury TEXT NOT NULL,
  terms_version TEXT NOT NULL,terms_digest TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
  total_drops INTEGER NOT NULL CHECK(total_drops>0),phase TEXT NOT NULL CHECK(phase IN ('draft','pending','paid_review','released')),
  first_ledger INTEGER,last_ledger INTEGER,sequence INTEGER,released_after_ledger INTEGER,
  UNIQUE(buyer,idempotency_key)
 );
 CREATE UNIQUE INDEX IF NOT EXISTS estate_bulk_single_payment_per_buyer ON estate_bulk_batches(buyer) WHERE phase='pending';
 CREATE TABLE IF NOT EXISTS estate_bulk_items(
  batch_id TEXT NOT NULL, property_id TEXT NOT NULL, reservation_id TEXT NOT NULL UNIQUE,
  price_drops INTEGER NOT NULL CHECK(price_drops>0),share_units INTEGER NOT NULL CHECK(share_units>0),
  PRIMARY KEY(batch_id,property_id), FOREIGN KEY(batch_id) REFERENCES estate_bulk_batches(id),
  FOREIGN KEY(reservation_id) REFERENCES estate_sale_reservations(reservation_id)
 );
 CREATE TABLE IF NOT EXISTS estate_bulk_receipts(
  tx_hash TEXT PRIMARY KEY COLLATE NOCASE,batch_id TEXT NOT NULL UNIQUE,amount_drops INTEGER NOT NULL CHECK(amount_drops>0),
  ledger_index INTEGER NOT NULL,payment_at INTEGER NOT NULL,
  FOREIGN KEY(batch_id) REFERENCES estate_bulk_batches(id)
 );`);
 const q=s=>db.prepare(s);
 const stock=rehearseDemandStock?createEstateBulkStock(db,properties):null;
 if(stock)db.exec('CREATE TABLE IF NOT EXISTS estate_bulk_demand(batch_id TEXT PRIMARY KEY,request TEXT NOT NULL)');
 const readDemand=stock?q('SELECT request FROM estate_bulk_demand WHERE batch_id=?'):null;
 const saveDemand=stock?q('INSERT INTO estate_bulk_demand(batch_id,request) VALUES(?,?)'):null;
 const propertyFor=id=>properties.get(id)||stock?.find(id);
 const get=q('SELECT * FROM estate_bulk_batches WHERE id=? AND buyer=?');
 const idem=q('SELECT * FROM estate_bulk_batches WHERE buyer=? AND idempotency_key=?');
 const active=q("SELECT 1 FROM estate_sale_reservations WHERE property_id=? AND status='reserved' AND expires_at>?");
 const occupied=q('SELECT 1 FROM estate_property_ownership WHERE property_id=?');
 const unresolved=q(`SELECT 1 FROM estate_sale_reservations r JOIN estate_xaman_payment_payloads p ON p.reservation_id=r.reservation_id
  WHERE r.property_id=? AND (r.status='expired' OR (r.status='reserved' AND r.expires_at<=?)) LIMIT 1`);
 const expire=q("UPDATE estate_sale_reservations SET status='expired' WHERE status='reserved' AND expires_at<=?");
 const add=q("INSERT INTO estate_sale_reservations(reservation_id,property_id,buyer,price_drops,created_at,expires_at) VALUES(?,?,?,?,?,?)");
 const addBatch=q("INSERT INTO estate_bulk_batches(id,buyer,idempotency_key,treasury,terms_version,terms_digest,created_at,expires_at,total_drops,phase) VALUES(?,?,?,?,?,?,?,?,?,'draft')");
 const item=q('INSERT INTO estate_bulk_items(batch_id,property_id,reservation_id,price_drops,share_units) VALUES(?,?,?,?,?)');
 const items=q(`SELECT i.property_id,i.price_drops AS lot_price,i.share_units,i.reservation_id,
  r.status,r.buyer,r.price_drops,r.expires_at FROM estate_bulk_items i JOIN estate_sale_reservations r
  ON i.reservation_id=r.reservation_id AND i.property_id=r.property_id WHERE i.batch_id=? ORDER BY i.property_id`);
 const move=q("UPDATE estate_sale_reservations SET expires_at=? WHERE reservation_id=? AND status='reserved'");
 const stop=q("UPDATE estate_sale_reservations SET status='cancelled' WHERE reservation_id=? AND status='reserved'");
 const count=q('SELECT COUNT(*) AS n FROM estate_bulk_items WHERE batch_id=?');
 const pay=q("UPDATE estate_bulk_batches SET phase='pending',first_ledger=?,last_ledger=?,sequence=? WHERE id=? AND phase='draft'");
 const finish=q("UPDATE estate_bulk_batches SET phase='paid_review' WHERE id=? AND phase='pending'");
 const cancel=q("UPDATE estate_bulk_batches SET phase='released',released_after_ledger=? WHERE id=? AND phase=?");
 const receipt=q('SELECT * FROM estate_bulk_receipts WHERE batch_id=?');
 const receiptByHash=q('SELECT batch_id FROM estate_bulk_receipts WHERE tx_hash=?');
 const singleReceipt=q('SELECT 1 FROM estate_property_ownership WHERE purchase_tx=? COLLATE NOCASE');
 const addReceipt=q('INSERT INTO estate_bulk_receipts(tx_hash,batch_id,amount_drops,ledger_index,payment_at) VALUES(?,?,?,?,?)');
 const owned=q('SELECT property_id FROM estate_property_ownership WHERE acct=?');
 const singleHolds=q(`SELECT r.property_id FROM estate_sale_reservations r LEFT JOIN estate_xaman_payment_payloads p ON p.reservation_id=r.reservation_id
  WHERE r.buyer=? AND (r.status='reserved' AND r.expires_at>? OR p.payload_uuid IS NOT NULL AND (r.status='reserved' OR r.status='expired'))`);
 const bulkHolds=q(`SELECT i.property_id FROM estate_bulk_items i JOIN estate_bulk_batches b ON b.id=i.batch_id
  JOIN estate_sale_reservations r ON r.reservation_id=i.reservation_id
  WHERE b.buyer=? AND (b.phase='pending' OR b.phase='paid_review' OR b.phase='draft' AND r.status='reserved' AND r.expires_at>?)`);
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const out=fn();db.exec('COMMIT');return out;}catch(err){db.exec('ROLLBACK');throw err;}
 }
 function lookup(id,buyer){const row=ID.test(id||'')&&ADDR.test(buyer||'')?get.get(id,buyer):null;if(!row)throw Error('batch_not_found');return row;}
 function window(now){if(!Number.isSafeInteger(now)||now<1||now>HOLD_UNTIL_RECONCILED-900000)throw Error('invalid_batch_time');}
 function checkTerms(t){if(!termsOk(t)||t.version!==requiredTerms.version||t.digest.toUpperCase()!==requiredTerms.digest.toUpperCase())throw Error('purchase_terms_acceptance_required');}
 function display(row,now){
  const lines=items.all(row.id);
  return {batchId:row.id,buyer:row.buyer,phase:row.phase==='draft'&&now>=row.expires_at?'expired':row.phase,
   expiresAt:row.expires_at,totalDrops:row.total_drops,lots:lines.map(i=>({id:i.property_id,priceDrops:i.lot_price,shareUnits:i.share_units})),
   paymentTx:receipt.get(row.id)?.tx_hash||null,ownershipAssigned:false,distributable:false};
 }
 function reserve(input={}){return reserveIntent(input);}
 function reserveDemand(input={}){
  if(!stock)throw Error('demand_stock_offline_only');
  const entries=demandEntries(input.demand,MAX_LOTS);
  return reserveIntent(input,entries,false);
 }
 function reserveConnectedCedar(input={}){
  if(!stock)throw Error('demand_stock_offline_only');
  const entries=demandEntries(input.demand,MAX_LOTS);
  if(entries.length!==1||entries[0][0]!=='trailer')throw Error('invalid_cedar_demand');
  return reserveIntent(input,entries,true);
 }
 function reserveIntent({buyer,key,lotIds,terms,now=Date.now(),ttlMs=600000},entries=null,connected=false){
  window(now);checkTerms(terms);
  if(!ADDR.test(buyer||'')||buyer===treasury||!KEY.test(key||'')||(!entries&&(!Array.isArray(lotIds)||
    lotIds.length<1||lotIds.length>MAX_LOTS||!lotIds.every(id=>typeof id==='string'&&id.length>0&&id.length<=100)||
    new Set(lotIds).size!==lotIds.length))||!Number.isSafeInteger(ttlMs)||ttlMs<60000||ttlMs>900000)
   throw Error('invalid_batch_request');
  const request=entries&&JSON.stringify(connected?{connectedCedar:entries}:entries);
  return transaction(()=>{
   const prior=idem.get(buyer,key);
   if(prior){const p=display(prior,now),old=readDemand?.get(prior.id)?.request??null;
    const asked=entries?null:[...lotIds].sort();
    if(old!==request||asked&&(p.lots.length!==asked.length||p.lots.some((lot,i)=>lot.id!==asked[i]))||
      prior.terms_version!==terms.version||prior.terms_digest!==terms.digest.toUpperCase()||prior.treasury!==treasury)
      throw Error('batch_idempotency_conflict');
    return p;
   }
   const ids=(connected?stock.selectConnectedCedar(entries[0][1],now):entries?stock.select(entries,now):[...lotIds]).sort();
   expire.run(now);
   const used=new Map();
   for(const id of new Set([...owned.all(buyer),...singleHolds.all(buyer,now),...bulkHolds.all(buyer,now)].map(r=>r.property_id))){
    const type=propertyFor(id)?.tier;if(type)used.set(type,1+(used.get(type)||0));
   }
   let total=0;
   const planned=ids.map(property=>{
    const type=propertyFor(property)?.tier,tier=tiers.get(type);
    const drops=tier?.price*1000000;
    if(!Number.isSafeInteger(drops)||drops<1||!Number.isSafeInteger(tier.shareUnits)||tier.shareUnits<1)throw Error('property_not_for_sale');
    if(occupied.get(property))throw Error('property_already_owned');
    if(unresolved.get(property,now))throw Error('property_pending_payment_review');
    if(active.get(property,now))throw Error('property_reserved');
    used.set(type,1+(used.get(type)||0));
    if(used.get(type)>maxPerTier)throw Error('estate_tier_cap');
    total+=drops;
    if(!Number.isSafeInteger(total))throw Error('batch_price_overflow');
    return {property,drops,shareUnits:tier.shareUnits};
   });
   const id='eb_'+randomBytes(16).toString('hex'),ms=now+ttlMs;
   addBatch.run(id,buyer,key,treasury,terms.version,terms.digest.toUpperCase(),now,ms,total);
   if(entries)saveDemand.run(id,request);
   for(const t of planned){
    const lock='estate_bulk_lock_'+randomBytes(16).toString('hex');
    add.run(lock,t.property,'bulk-lock:'+id,t.drops,now,ms);
    item.run(id,t.property,lock,t.drops,t.shareUnits);
   }
   return display(get.get(id,buyer),now);
  });
 }
 function allHolds(row,now){
  const lots=items.all(row.id);
  if(lots.length<1||lots.length!==count.get(row.id).n||lots.some(r=>!bound(r,row)||r.expires_at<=now||occupied.get(r.property_id))||
     lots.reduce((n,r)=>n+r.lot_price,0)!==row.total_drops)throw Error('batch_hold_changed');
  return lots;
 }
 async function prepare({id,buyer,now=Date.now()}={}){
  window(now);
  const row=lookup(id,buyer);
  if(row.phase==='pending')return {phase:'pending',recoveryOnly:true,lastLedger:row.last_ledger};
  if(row.phase!=='draft'||row.expires_at<=now)throw Error('batch_not_active');
  checkTerms({version:row.terms_version,digest:row.terms_digest});
  if(row.treasury!==treasury)throw Error('batch_treasury_changed');
  const ledger=validatedAccount(result(await client.request({command:'account_info',account:buyer,ledger_index:'validated'})),buyer);
  return transaction(()=>{
   const r=lookup(id,buyer),checkedAt=Math.max(now,clock());window(checkedAt);
   if(r.phase==='pending')return {phase:'pending',recoveryOnly:true,lastLedger:r.last_ledger};
   const mixed=q("SELECT 1 FROM estate_bulk_batches WHERE buyer=? AND phase='pending' LIMIT 1").get(buyer);
   if(mixed)throw Error('batch_payment_already_pending');
   if(r.phase!=='draft'||r.expires_at<=checkedAt)throw Error('batch_not_active');
   const lots=allHolds(r,checkedAt);
   for(const l of lots)if(move.run(HOLD_UNTIL_RECONCILED,l.reservation_id).changes!==1)throw Error('batch_hold_changed');
   if(pay.run(ledger.first,ledger.last,ledger.sequence,id).changes!==1)throw Error('batch_payment_conflict');
   return {phase:'pending',preparedOnly:true,lastLedger:ledger.last,txjson:payload(lookup(id,buyer))};
  });
 }
 async function recordVerifiedReceipt({id,buyer,hash,now=Date.now()}={}){
  window(now);
  const row=lookup(id,buyer),nor=typeof hash==='string'&&HASH.test(hash)?hash.toUpperCase():null;
  if(!nor)throw Error('invalid_transaction_hash');
  if(row.phase==='paid_review'){
   if(receipt.get(id)?.tx_hash!==nor)throw Error('batch_already_paid');
   return display(row,now);
  }
  if(row.phase!=='pending')throw Error('batch_not_pending');
  const proof=await verifyBatch(client,row,nor,now);
  return transaction(()=>{
   const r=lookup(id,buyer);
   if(r.phase==='paid_review'){
    if(receipt.get(id)?.tx_hash!==nor)throw Error('batch_already_paid');
    return display(r,now);
   }
   if(r.phase!=='pending'||r.sequence!==row.sequence||r.last_ledger!==row.last_ledger||r.total_drops!==proof.amountDrops)
    throw Error('batch_payment_conflict');
   allHolds(r,now);
   if(receiptByHash.get(nor)||singleReceipt.get(nor))throw Error('payment_already_used');
   addReceipt.run(nor,id,proof.amountDrops,proof.ledgerIndex,proof.paymentAt);
   if(finish.run(id).changes!==1)throw Error('batch_payment_conflict');
   return display(lookup(id,buyer),now);
  });
 }
 async function release({id,buyer,now=Date.now()}={}){
  window(now);
  const row=lookup(id,buyer);
  if(row.phase==='released')return display(row,now);
  if(row.phase==='paid_review')throw Error('batch_already_paid');
  const validatedHead=row.phase==='pending'?await proveBatchUnpaid(client,row):null;
  return transaction(()=>{
   const r=lookup(id,buyer);
   if(r.phase==='released')return display(r,now);
   if(r.phase!==row.phase||r.last_ledger!==row.last_ledger)throw Error('batch_release_conflict');
   if(r.phase==='pending')allHolds(r,now);
   for(const l of items.all(id))if(bound(l,r))stop.run(l.reservation_id);
   if(cancel.run(validatedHead,id,r.phase).changes!==1)throw Error('batch_release_conflict');
   return display(lookup(id,buyer),now);
  });
 }
 return {reserve,reserveDemand,reserveConnectedCedar,maintainStock:(now=Date.now())=>{
  if(!stock)throw Error('demand_stock_offline_only');window(now);return transaction(()=>stock.ensureStock(now));
 },prepare,recordVerifiedReceipt,release,
  readPreparedIntent:(id,buyer)=>{const r=lookup(id,buyer);if(r.phase!=='pending')throw Error('batch_not_pending');return payload(r);},
  get:(id,buyer,now=Date.now())=>display(lookup(id,buyer),now)};
}
module.exports={createEstateBatchPreparation,MAX_LOTS,LEDGER_WINDOW,MEMO};

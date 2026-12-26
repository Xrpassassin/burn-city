'use strict';
// Owner-to-buyer resale for DB-backed Estates ownership (estate_property_ownership stays the source of truth;
// properties are NOT treated as transferable NFTs). Resale payments go buyer -> seller directly on XRPL, so no
// treasury custody, no capital allocation, and no purchase principal is recorded as treasury capital or profit.
// No marketplace fee is charged: none is disclosed in the published Estates terms.
// Phase 4A: every owned property_id in estate_property_ownership can be listed (the original 33 catalog lots,
// bulk-bought generated lots such as trailer-0011, and DEV-gifted/distributed titles). Listings are bound to a
// monotonic per-property title_version (estate_property_title_versions, maintained by SQLite triggers on
// estate_property_ownership), so any transfer, distribution, gift return or completed sale bumps the title and
// voids open listings and live reservations, even if the property later returns to the same wallet (ABA).
// Every money-moving step is behind isEnabled() (off by default) so activation stays a separate, reviewed decision.
const crypto=require('crypto');
const {PROPERTY_BY_ID}=require('./estate-economy');
const {orderItems}=require('./estate-tycoon');
const {prestigeFor}=require('./estate-prestige');
const {upgradeUnitsAt}=require('./estate-upgrade-payouts');
const {verifyEstateSalePayment}=require('./estate-sale-payment-verifier');
const DISTRICT_META={
 trailer:['cedar-trailer-parks','Cedar Trailer Parks'],
 apartment:['crosswind-commons','Crosswind Apartments'],
 starter:['maple-home-district','Maple Starter Homes'],
 family:['willow-home-district','Willow Family Homes'],
 mansion:['crescent-mansion-district','Crescent Mansion District']
};
// Same resolution as estate-bulk-checkout.propertyMeta: legacy catalog first, then generated bulk ids (<tier>-NNNN).
function propertyMeta(propertyId){
 const legacy=PROPERTY_BY_ID.get(propertyId);
 if(legacy)return {...legacy,generated:false};
 const m=/^(trailer|apartment|starter|family|mansion)-(\d{4})$/.exec(String(propertyId||''));
 if(!m)return null;
 const [,tier,raw]=m,[district,label]=DISTRICT_META[tier];
 return {id:propertyId,tier,address:label+' '+raw,district,generated:true,ordinal:Number(raw)};
}
const tableExists=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const WALLET=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const HASH=/^[A-Fa-f0-9]{64}$/;
const MEMO_TYPE='burncity/estates-resale';
const MIN_ASK_DROPS=1000000, MAX_ASK_DROPS=100000000*1000000, RESERVATION_MS=15*60*1000, CONFIRM_GRACE_MS=10*60*1000;
function ensureSchema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS estate_resale_listings(
  listing_id TEXT PRIMARY KEY, property_id TEXT NOT NULL, seller TEXT NOT NULL,
  ask_drops INTEGER NOT NULL CHECK(ask_drops>0), version INTEGER NOT NULL CHECK(version>0),
  transfer_authorization TEXT NOT NULL, authorized_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','reserved','sold','cancelled','void')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS estate_resale_one_open_listing ON estate_resale_listings(property_id) WHERE status IN ('active','reserved');
 CREATE TABLE IF NOT EXISTS estate_resale_reservations(
  reservation_id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, listing_version INTEGER NOT NULL, property_id TEXT NOT NULL,
  seller TEXT NOT NULL, buyer TEXT NOT NULL, price_drops INTEGER NOT NULL CHECK(price_drops>0),
  status TEXT NOT NULL CHECK(status IN ('reserved','settled','expired','cancelled')),
  payment_tx TEXT UNIQUE, xaman_uuid TEXT UNIQUE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS estate_resale_one_live_reservation ON estate_resale_reservations(listing_id) WHERE status='reserved';
 CREATE TABLE IF NOT EXISTS estate_ownership_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops>=0),
  tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS estate_ownership_history_property ON estate_ownership_history(property_id, at);
 CREATE TABLE IF NOT EXISTS estate_property_title_versions(
  property_id TEXT PRIMARY KEY, title_version INTEGER NOT NULL CHECK(title_version>=1),
  owner TEXT NOT NULL, updated_at INTEGER NOT NULL);`);
 if(!db.prepare('PRAGMA table_info(estate_resale_listings)').all().some(c=>c.name==='title_version'))
  db.exec('ALTER TABLE estate_resale_listings ADD COLUMN title_version INTEGER');
}
// Title versions follow estate_property_ownership itself (triggers), so every writer (primary/bulk settlement,
// distribution, transfer, gift return, resale settlement, or a manual correction) bumps the title.
function ensureTitleVersions(db){
 if(!tableExists(db,'estate_property_ownership'))return;
 db.exec(`CREATE TRIGGER IF NOT EXISTS estate_title_version_insert AFTER INSERT ON estate_property_ownership BEGIN
  INSERT INTO estate_property_title_versions(property_id,title_version,owner,updated_at) VALUES(NEW.property_id,1,NEW.acct,NEW.purchased_at)
  ON CONFLICT(property_id) DO NOTHING;
 END;
 CREATE TRIGGER IF NOT EXISTS estate_title_version_owner_change AFTER UPDATE OF acct ON estate_property_ownership WHEN OLD.acct IS NOT NEW.acct BEGIN
  INSERT INTO estate_property_title_versions(property_id,title_version,owner,updated_at)
   VALUES(NEW.property_id,COALESCE((SELECT title_version FROM estate_property_title_versions WHERE property_id=NEW.property_id),1)+1,NEW.acct,CAST(strftime('%s','now') AS INTEGER)*1000)
  ON CONFLICT(property_id) DO UPDATE SET title_version=estate_property_title_versions.title_version+1,owner=excluded.owner,updated_at=excluded.updated_at;
 END;
 CREATE TRIGGER IF NOT EXISTS estate_title_version_delete AFTER DELETE ON estate_property_ownership BEGIN
  UPDATE estate_property_title_versions SET title_version=title_version+1,updated_at=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE property_id=OLD.property_id;
 END;`);
 // Backfill: properties that already changed hands before Phase 4A start at 1 + recorded ownership changes.
 db.exec(`INSERT OR IGNORE INTO estate_property_title_versions(property_id,title_version,owner,updated_at)
  SELECT o.property_id,
   1 + (SELECT COUNT(*) FROM estate_ownership_history h WHERE h.property_id=o.property_id AND h.from_acct IS NOT NULL)
   + CASE WHEN (SELECT h2.to_acct FROM estate_ownership_history h2 WHERE h2.property_id=o.property_id ORDER BY h2.at DESC, h2.id DESC LIMIT 1) IS NOT NULL
       AND (SELECT h2.to_acct FROM estate_ownership_history h2 WHERE h2.property_id=o.property_id ORDER BY h2.at DESC, h2.id DESC LIMIT 1) IS NOT o.acct
       AND NOT EXISTS(SELECT 1 FROM estate_ownership_history h3 WHERE h3.property_id=o.property_id AND h3.from_acct IS NOT NULL) THEN 1 ELSE 0 END,
   o.acct, o.purchased_at
  FROM estate_property_ownership o;`);
 // Owner drift without a recorded history row still counts as a title change.
 db.exec(`UPDATE estate_property_title_versions SET title_version=title_version+1
  WHERE owner IS NOT (SELECT acct FROM estate_property_ownership WHERE property_id=estate_property_title_versions.property_id)
   AND EXISTS(SELECT 1 FROM estate_property_ownership WHERE property_id=estate_property_title_versions.property_id);
  UPDATE estate_property_title_versions SET owner=(SELECT acct FROM estate_property_ownership WHERE property_id=estate_property_title_versions.property_id)
  WHERE EXISTS(SELECT 1 FROM estate_property_ownership WHERE property_id=estate_property_title_versions.property_id);`);
}

// The transfer authorization binds seller, property, listing, version and price. The seller produces it by
// approving the listing in their authenticated Xaman session; any change to price bumps the version and requires
// a fresh authorization, so a buyer can never settle against terms the seller did not approve.
function authorizationDigest({listingId,propertyId,seller,askDrops,version}){
 return crypto.createHash('sha256').update(['burncity-estate-resale-v1',listingId,propertyId,seller,String(askDrops),String(version)].join('|')).digest('hex');
}
// Idempotent primary-sale history row. from_acct is null (issuer/treasury is not a prior owner).
// Safe to call inside the sale-settlement transaction; does not begin its own txn.
function recordPrimaryPurchase(db,row){
 if(!db||typeof db.prepare!=='function'||!row||typeof row.purchase_tx!=='string'||!row.purchase_tx)return false;
 ensureSchema(db);
 // After the receipt migration one purchase_tx may cover several properties, so the
 // idempotency check is per (tx_hash, property_id). Before it, tx_hash is UNIQUE and
 // this behaves exactly as the previous tx_hash-only check.
 if(db.prepare('SELECT 1 FROM estate_ownership_history WHERE tx_hash=? AND property_id=?').get(row.purchase_tx,row.property_id))return false;
 if(db.prepare('SELECT 1 FROM estate_ownership_history WHERE tx_hash=?').get(row.purchase_tx)
   && !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='estate_ownership_receipt_migration'").get())return false;
 db.prepare('INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,?,?,?,?,?)')
  .run(row.property_id,null,row.acct,'primary',row.purchase_amount_drops,row.purchase_tx,null,row.purchased_at);
 return true;
}
function createEstateResaleMarket(db,{isEnabled=()=>false,now:clock=Date.now,xrplClient=null,xamanSdk=null}={}){
 if(!db||typeof db.prepare!=='function'||typeof db.exec!=='function')throw new TypeError('sqlite_db_required');
 ensureSchema(db);
 const q={
  owner:db.prepare('SELECT * FROM estate_property_ownership WHERE property_id=?'),
  listing:db.prepare('SELECT * FROM estate_resale_listings WHERE listing_id=?'),
  openFor:db.prepare("SELECT * FROM estate_resale_listings WHERE property_id=? AND status IN ('active','reserved')"),
  insertListing:db.prepare("INSERT INTO estate_resale_listings(listing_id,property_id,seller,ask_drops,version,transfer_authorization,authorized_at,status,created_at,updated_at,title_version) VALUES(?,?,?,?,1,?,?,'active',?,?,?)"),
  titleVersion:db.prepare('SELECT title_version FROM estate_property_title_versions WHERE property_id=?'),
  reprice:db.prepare("UPDATE estate_resale_listings SET ask_drops=?,version=version+1,transfer_authorization=?,authorized_at=?,updated_at=? WHERE listing_id=? AND status='active' AND version=?"),
  close:db.prepare("UPDATE estate_resale_listings SET status=?,updated_at=?,closed_at=? WHERE listing_id=? AND status IN ('active','reserved')"),
  setStatus:db.prepare('UPDATE estate_resale_listings SET status=?,updated_at=? WHERE listing_id=? AND status=?'),
  active:db.prepare("SELECT listing_id AS listingId,property_id AS propertyId,seller,ask_drops AS askDrops,version,title_version AS titleVersion,status,created_at AS createdAt,updated_at AS updatedAt FROM estate_resale_listings WHERE status IN ('active','reserved') ORDER BY ask_drops,property_id"),
  res:db.prepare('SELECT * FROM estate_resale_reservations WHERE reservation_id=?'),
  liveRes:db.prepare("SELECT * FROM estate_resale_reservations WHERE listing_id=? AND status='reserved'"),
  insertRes:db.prepare("INSERT INTO estate_resale_reservations(reservation_id,listing_id,listing_version,property_id,seller,buyer,price_drops,status,created_at,expires_at) VALUES(?,?,?,?,?,?,?,'reserved',?,?)"),
  expireRes:db.prepare("UPDATE estate_resale_reservations SET status='expired' WHERE reservation_id=? AND status='reserved'"),
  cancelRes:db.prepare("UPDATE estate_resale_reservations SET status='cancelled' WHERE listing_id=? AND status='reserved'"),
  settleRes:db.prepare("UPDATE estate_resale_reservations SET status='settled',payment_tx=? WHERE reservation_id=? AND status='reserved'"),
  transfer:db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=? AND acct=?'),
  primaryTx:db.prepare('SELECT 1 FROM estate_property_ownership WHERE purchase_tx=?'),
  resaleTx:db.prepare('SELECT 1 FROM estate_resale_reservations WHERE payment_tx=?'),
  histTx:db.prepare('SELECT 1 FROM estate_ownership_history WHERE tx_hash=?'),
  addHist:db.prepare('INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,?,?,?,?,?)'),
  hist:db.prepare('SELECT property_id AS propertyId,from_acct AS fromAcct,to_acct AS toAcct,kind,price_drops AS priceDrops,tx_hash AS txHash,at FROM estate_ownership_history WHERE property_id=? ORDER BY at,id'),
  ownerRows:db.prepare('SELECT property_id,acct,purchase_tx,purchase_amount_drops,purchased_at FROM estate_property_ownership ORDER BY property_id')
 };
 const fail=error=>({ok:false,error});
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec(r&&r.ok===false&&r.commit!==true?'ROLLBACK':'COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const validAsk=v=>Number.isSafeInteger(v)&&v>=MIN_ASK_DROPS&&v<=MAX_ASK_DROPS;
 const gate=()=>isEnabled()===true?null:fail('estate_resale_disabled');
 const expectedTitle=v=>v===undefined||v===null?null:(Number.isSafeInteger(v)?v:(typeof v==='string'&&/^[0-9]{1,12}$/.test(v)?Number(v):NaN));
 // Primary purchases already recorded before this module existed still form the first history entry.
 function backfillPrimary(){
  for(const r of q.ownerRows.all()) recordPrimaryPurchase(db,r);
 }
 // Current title version; lazily records a baseline for ownership rows written before the triggers existed.
 function titleVersionOf(propertyId){
  const row=q.titleVersion.get(propertyId);
  if(row)return row.title_version;
  const o=q.owner.get(propertyId);if(!o)return null;
  db.prepare('INSERT OR IGNORE INTO estate_property_title_versions(property_id,title_version,owner,updated_at) VALUES(?,1,?,?)').run(propertyId,o.acct,o.purchased_at);
  return q.titleVersion.get(propertyId)?.title_version??1;
 }
 // A listing is stale when the seller no longer owns the property OR the title changed since listing
 // (covers transfer-away-and-back to the same wallet). Stale listings are voided and their live holds cancelled.
 function staleReason(l){
  const o=q.owner.get(l.property_id);
  if(!o||o.acct!==l.seller)return 'owner_changed';
  if(l.title_version!=null&&l.title_version!==titleVersionOf(l.property_id))return 'title_changed';
  return null;
 }
 function invalidateStale(t){
  for(const l of db.prepare("SELECT * FROM estate_resale_listings WHERE status IN ('active','reserved')").all()){
   if(l.title_version==null){const tv=titleVersionOf(l.property_id);if(tv!=null)db.prepare('UPDATE estate_resale_listings SET title_version=? WHERE listing_id=? AND title_version IS NULL').run(tv,l.listing_id);l.title_version=tv;}
   if(!staleReason(l))continue;
   q.cancelRes.run(l.listing_id);q.close.run('void',t,t,l.listing_id);
  }
 }
 function expireStale(t){
  invalidateStale(t);
  for(const l of db.prepare("SELECT listing_id FROM estate_resale_listings WHERE status='reserved'").all()){
   const r=q.liveRes.get(l.listing_id);
   if(!r||t>r.expires_at+CONFIRM_GRACE_MS){ if(r)q.expireRes.run(r.reservation_id); q.setStatus.run('active',t,l.listing_id,'reserved'); }
  }
 }
 function list({seller,propertyId,askDrops,approved}={}){
  const g=gate();if(g)return g;
  if(!WALLET.test(seller||''))return fail('sign_in_with_xaman');
  if(approved!==true)return fail('seller_transfer_authorization_required');
  if(!propertyMeta(propertyId)&&!q.owner.get(propertyId))return fail('unknown_property');
  if(!validAsk(askDrops))return fail('invalid_ask');
  const t=clock();
  return tx(()=>{
   const o=q.owner.get(propertyId);
   if(!o||o.acct!==seller)return fail('not_property_owner');
   expireStale(t);
   if(q.openFor.get(propertyId))return fail('already_listed');
   const listingId='rl_'+crypto.randomUUID();
   const auth=authorizationDigest({listingId,propertyId,seller,askDrops,version:1});
   q.insertListing.run(listingId,propertyId,seller,askDrops,auth,t,t,t,titleVersionOf(propertyId));
   return {ok:true,listing:view(q.listing.get(listingId))};
  });
 }
 function reprice({seller,listingId,askDrops,approved}={}){
  const g=gate();if(g)return g;
  if(approved!==true)return fail('seller_transfer_authorization_required');
  if(!validAsk(askDrops))return fail('invalid_ask');
  const t=clock();
  return tx(()=>{
   expireStale(t);
   const l=q.listing.get(listingId);
   if(!l||l.seller!==seller)return fail('listing_not_found');
   if(l.status!=='active')return fail(l.status==='reserved'?'listing_reserved':'listing_closed');
   if(l.status==='void')return fail('listing_void_title_changed');
   const o=q.owner.get(l.property_id);if(!o||o.acct!==seller){q.close.run('void',t,t,listingId);return fail('not_property_owner');}
   const auth=authorizationDigest({listingId,propertyId:l.property_id,seller,askDrops,version:l.version+1});
   if(q.reprice.run(askDrops,auth,t,t,listingId,l.version).changes!==1)return fail('listing_changed');
   return {ok:true,listing:view(q.listing.get(listingId))};
  });
 }
 // Cancelling is always allowed for the seller, even while resale is disabled, and frees any pending reservation.
 function cancel({seller,listingId}={}){
  const t=clock();
  return tx(()=>{
   const l=q.listing.get(listingId);
   if(!l||l.seller!==seller)return fail('listing_not_found');
   if(l.status!=='active'&&l.status!=='reserved')return fail('listing_closed');
   q.cancelRes.run(listingId);q.close.run('cancelled',t,t,listingId);
   return {ok:true,listing:view(q.listing.get(listingId))};
  });
 }
 function reserve({buyer,listingId,titleVersion,expectedTitleVersion}={}){
  if(titleVersion===undefined)titleVersion=expectedTitleVersion;
  const g=gate();if(g)return g;
  if(!WALLET.test(buyer||''))return fail('sign_in_with_xaman');
  const t=clock();
  return tx(()=>{
   expireStale(t);
   const l=q.listing.get(listingId);
   if(!l)return fail('listing_not_found');
   if(l.seller===buyer)return fail('cannot_buy_own_listing');
   if(l.status==='void')return fail(q.owner.get(l.property_id)?.acct!==l.seller?'listing_void_owner_changed':'listing_void_title_changed');
   if(l.status==='reserved')return fail('listing_reserved');
   if(l.status!=='active')return fail('listing_closed');
   const o=q.owner.get(l.property_id);if(!o||o.acct!==l.seller){q.close.run('void',t,t,listingId);return fail('listing_void_owner_changed');}
   const want=expectedTitle(titleVersion);
   if(Number.isNaN(want))return fail('invalid_title_version');
   if(want!==null&&want!==l.title_version)return fail('stale_title_version');
   if(l.transfer_authorization!==authorizationDigest({listingId,propertyId:l.property_id,seller:l.seller,askDrops:l.ask_drops,version:l.version}))return fail('seller_transfer_authorization_invalid');
   const reservationId='rr_'+crypto.randomUUID();
   q.insertRes.run(reservationId,listingId,l.version,l.property_id,l.seller,buyer,l.ask_drops,t,t+RESERVATION_MS);
   if(q.setStatus.run('reserved',t,listingId,'active').changes!==1)throw new Error('listing_reservation_conflict');
   return {ok:true,reservation:{reservationId,listingId,propertyId:l.property_id,destination:l.seller,amountDrops:String(l.ask_drops),memoType:MEMO_TYPE,memoData:reservationId,expiresAt:t+RESERVATION_MS,titleVersion:l.title_version,listingVersion:l.version}};
  });
 }
 // verification must come from the trusted server-side XRPL verifier (verifyPayment below), never the client.
 function settle({reservationId,verification,titleVersion}={}){
  const g=gate();if(g)return g;
  if(!verification||verification.validated!==true||verification.settlementVerified!==true||!HASH.test(verification.txHash||''))return fail('trusted_payment_verification_required');
  if(!Number.isSafeInteger(verification.ledgerIndex)||verification.ledgerIndex<1)return fail('verified_ledger_required');
  const t=clock(),hash=verification.txHash.toUpperCase();
  return tx(()=>{
   const r=q.res.get(reservationId);
   if(!r)return fail('reservation_not_found');
   if(r.status==='settled'){ // idempotent retry of the same validated payment
    const o=q.owner.get(r.property_id);
    return r.payment_tx===hash&&o?.acct===r.buyer?{ok:true,replayed:true,propertyId:r.property_id,owner:r.buyer}:fail('payment_already_used');
   }
   if(r.status==='cancelled'){const l=q.listing.get(r.listing_id);if(l?.status==='void')return fail('listing_void_title_changed');}
   if(r.status!=='reserved')return fail('reservation_not_active');
   {const want=expectedTitle(titleVersion);if(Number.isNaN(want))return fail('invalid_title_version');
    const l0=q.listing.get(r.listing_id);if(want!==null&&l0&&want!==l0.title_version)return fail('stale_title_version');}
   if(t>r.expires_at+CONFIRM_GRACE_MS)return fail('reservation_expired');
   if(verification.reservationId!==r.reservation_id||verification.buyer!==r.buyer||verification.propertyId!==r.property_id||verification.amountDrops!==r.price_drops||verification.destination!==r.seller)return fail('payment_reservation_mismatch');
   if(q.primaryTx.get(hash)||q.resaleTx.get(hash)||q.histTx.get(hash))return fail('payment_already_used');
   const l=q.listing.get(r.listing_id);
   if(!l||l.status!=='reserved'||l.version!==r.listing_version||l.ask_drops!==r.price_drops)return fail('listing_changed');
   {const cur=q.owner.get(l.property_id);
    if(cur&&cur.acct===l.seller&&l.title_version!=null&&l.title_version!==titleVersionOf(l.property_id)){q.cancelRes.run(l.listing_id);q.close.run('void',t,t,l.listing_id);return {ok:false,error:'stale_title_version',commit:true};}}
   if(l.transfer_authorization!==authorizationDigest({listingId:l.listing_id,propertyId:l.property_id,seller:l.seller,askDrops:l.ask_drops,version:l.version}))return fail('seller_transfer_authorization_invalid');
   // atomic transfer: only moves if the seller still owns it (prevents double-sell / stale listings)
   if(q.transfer.run(r.buyer,r.property_id,r.seller).changes!==1)return fail('seller_no_longer_owner');
   if(q.settleRes.run(hash,reservationId).changes!==1)throw new Error('reservation_settlement_conflict');
   q.close.run('sold',t,t,l.listing_id);
   q.addHist.run(r.property_id,r.seller,r.buyer,'resale',r.price_drops,hash,l.listing_id,t);
   return {ok:true,propertyId:r.property_id,owner:r.buyer,previousOwner:r.seller,txHash:hash,titleVersion:titleVersionOf(r.property_id)};
  });
 }
 async function verifyPayment({reservationId,txHash}={}){
  if(!xrplClient)throw new Error('xrpl_client_unavailable');
  const r=q.res.get(reservationId);if(!r)throw new Error('reservation_not_found');
  const v=await verifyEstateSalePayment(xrplClient,r,{txHash,treasury:r.seller,memoType:MEMO_TYPE,now:Math.min(clock(),r.expires_at)});   // payment time itself must fall inside the window (checked by the verifier)
  return {...v,destination:r.seller};
 }
 // Xaman request is created server-side and bound to the reservation; the browser never supplies a tx hash.
 async function startPayment({buyer,reservationId}={}){
  const g=gate();if(g)return g;
  if(!xamanSdk?.payload?.create)return fail('xaman_unavailable');
  const r=q.res.get(reservationId);if(!r||r.buyer!==buyer)return fail('reservation_not_found');
  try{tx(()=>{invalidateStale(clock());return {ok:true};});}catch{}
  {const rr=q.res.get(reservationId);if(rr.status==='cancelled'&&q.listing.get(rr.listing_id)?.status==='void')return fail('listing_void_title_changed');}
  if(q.res.get(reservationId).status!=='reserved'||clock()>r.expires_at)return fail('reservation_not_active');
  const payload=await xamanSdk.payload.create({txjson:{TransactionType:'Payment',Account:r.buyer,Destination:r.seller,Amount:String(r.price_drops),
   Memos:[{Memo:{MemoType:Buffer.from(MEMO_TYPE,'utf8').toString('hex').toUpperCase(),MemoData:Buffer.from(r.reservation_id,'utf8').toString('hex').toUpperCase()}}]},
   options:{submit:true,expire:10},custom_meta:{identifier:r.reservation_id,instruction:'BURN City Estates resale: you pay the current owner directly. Confirm the XRP amount and destination in Xaman.'}});
  if(!payload?.uuid||!payload?.next?.always)return fail('xaman_payload_incomplete');
  if(db.prepare("UPDATE estate_resale_reservations SET xaman_uuid=? WHERE reservation_id=? AND status='reserved' AND xaman_uuid IS NULL").run(payload.uuid,reservationId).changes!==1)return fail('payment_already_started');
  return {ok:true,uuid:payload.uuid,qr:payload.refs?.qr_png||null,deeplink:payload.next.always,reservationId};
 }
 async function confirm({buyer,reservationId}={}){
  const g=gate();if(g)return g;
  const r=q.res.get(reservationId);if(!r||r.buyer!==buyer)return fail('reservation_not_found');
  if(!r.xaman_uuid||!xamanSdk?.payload?.get)return fail('payment_not_started');
  const p=await xamanSdk.payload.get(r.xaman_uuid);
  if(p?.meta?.signed!==true||p?.response?.account!==buyer||!HASH.test(p?.response?.txid||''))return {ok:false,pending:true,error:'awaiting_xaman_signature'};
  const txHash=p.response.txid.toUpperCase();
  let verification;try{verification=await verifyPayment({reservationId,txHash});}catch(e){return {ok:false,pending:/not_validated/.test(e.message),error:e.message};}
  return settle({reservationId,verification});
 }
 function view(l){return l&&{listingId:l.listing_id,propertyId:l.property_id,seller:l.seller,askDrops:String(l.ask_drops),version:l.version,titleVersion:l.title_version??null,status:l.status,createdAt:l.created_at,updatedAt:l.updated_at};}
 function listings(){
  expireStaleSafe();
  const rows=q.active.all();
  if(!rows.length)return [];
  const asOfMs=clock(), exists=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const paidUpgrades=exists('estate_tycoon_orders')?db.prepare("SELECT item_id FROM estate_tycoon_orders WHERE property_id=? AND status='settled' AND payment_tx IS NOT NULL AND settled_at<=?"):null;
  const cosmeticSpend=exists('estate_cosmetic_upgrades')?db.prepare("SELECT COALESCE(SUM(price_drops),0) AS n FROM estate_cosmetic_upgrades WHERE property_id=? AND status='settled' AND payment_tx IS NOT NULL"):null;
  const eligible=upgradeUnitsAt(db,asOfMs);
  return rows.map(l=>{
   const prop=propertyMeta(l.propertyId), owner=q.owner.get(l.propertyId);
   const listing={...l,askDrops:String(l.askDrops),propertyFacts:null};
   if(!prop||owner?.acct!==l.seller||!Number.isSafeInteger(owner.share_units)||owner.share_units<1)return listing;
   try{
    const items=new Map();
    for(const row of paidUpgrades?.all(l.propertyId,asOfMs)??[])
     for(const item of orderItems(row.item_id))items.set(item.id,item.name);
    const appearance=prestigeFor(owner.purchase_amount_drops+(cosmeticSpend?.get(l.propertyId)?.n??0));
    const upgradeUnits=eligible.get(l.propertyId)||0;
    const total=owner.share_units+upgradeUnits;
    if(!Number.isSafeInteger(total))return listing;
    listing.propertyFacts={asOfMs,address:prop.address||l.propertyId,tier:prop.tier,
     ...phase4Facts(l.propertyId,owner,prop,l.titleVersion),
     installedUpgrades:[...items].sort(([a],[b])=>a.localeCompare(b)).map(([id,name])=>({id,name})),
     appearance:{label:appearance.label,features:appearance.features},
     baseUnits:owner.share_units,eligibleUpgradeUnits:upgradeUnits,currentRewardUnits:total};
   }catch{/* An unrecognized upgrade record is not evidence that nothing is installed. */}
   return listing;
  });
 }
 // Phase 4A fact-sheet enrichment: origin, current title version, yard summary and verified ownership history.
 function phase4Facts(propertyId,owner,prop,listingTitleVersion){
  const out={origin:prop?.generated?'bulk':'original',titleVersion:titleVersionOf(propertyId),listingTitleVersion:listingTitleVersion??null,
   yard:{available:false,revision:null,placedProps:0,movedUpgrades:0,mediaCount:0},ownershipHistory:[],gift:null,yardSummary:''};
  try{
   if(tableExists(db,'estate_property_gifts')){
    const g=db.prepare("SELECT source,from_acct AS fromAcct,created_at AS createdAt FROM estate_property_gifts WHERE property_id=? AND status='active' AND to_acct=?").get(propertyId,owner.acct);
    if(g){out.gift={source:g.source,fromAcct:g.fromAcct,createdAt:g.createdAt};out.origin=g.source==='distribution'?'dev_gift':'transfer_gift';}
   }
  }catch{}
  try{
   if(tableExists(db,'estate_shared_yard_lots')){
    const cols=db.prepare('PRAGMA table_info(estate_shared_yard_lots)').all().map(c=>c.name);
    const y=db.prepare('SELECT * FROM estate_shared_yard_lots WHERE property_id=?').get(propertyId);
    out.yard.available=true;
    if(y){
     const arr=v=>{try{const p=JSON.parse(v||'[]');return Array.isArray(p)?p.length:0;}catch{return 0;}};
     out.yard.revision=y.revision;out.yard.placedProps=arr(y.props_json);
     if(cols.includes('upgrade_moves_json'))out.yard.movedUpgrades=arr(y.upgrade_moves_json);
    }
   }
   if(tableExists(db,'estate_yard_media'))out.yard.mediaCount=db.prepare("SELECT COUNT(*) n FROM estate_yard_media WHERE property_id=? AND status<>'removed'").get(propertyId).n;
  }catch{}
  try{
   out.ownershipHistory=q.hist.all(propertyId).map(h=>({kind:h.kind,fromAcct:h.fromAcct,toAcct:h.toAcct,priceDrops:String(h.priceDrops),txHash:h.txHash,at:h.at}));
  }catch{}
  const y=out.yard;
  out.yardSummary=y.available||y.mediaCount?y.placedProps+' placed yard prop'+(y.placedProps===1?'':'s')+', '+y.movedUpgrades+' moved upgrade'+(y.movedUpgrades===1?'':'s')+', '+y.mediaCount+' yard media item'+(y.mediaCount===1?'':'s'):'No yard build recorded';
  return out;
 }
 // Public verified fact sheet for any owned property (listed or not), used by the Phase 4B market UI.
 function factSheet(propertyId){
  propertyId=String(propertyId||'');
  const owner=q.owner.get(propertyId);
  if(!owner)return fail('property_not_owned');
  const open=q.openFor.get(propertyId);
  const rows=listings();
  const listed=open?rows.find(x=>x.listingId===open.listing_id)||null:null;
  if(listed)return {ok:true,propertyId,listed:true,listing:listed,propertyFacts:listed.propertyFacts,owner:owner.acct};
  const prop=propertyMeta(propertyId), asOfMs=clock(), exists=tableExists.bind(null,db);
  let facts=null;
  try{
   const paidUpgrades=exists('estate_tycoon_orders')?db.prepare("SELECT item_id FROM estate_tycoon_orders WHERE property_id=? AND status='settled' AND payment_tx IS NOT NULL AND settled_at<=?"):null;
   const cosmeticSpend=exists('estate_cosmetic_upgrades')?db.prepare("SELECT COALESCE(SUM(price_drops),0) AS n FROM estate_cosmetic_upgrades WHERE property_id=? AND status='settled' AND payment_tx IS NOT NULL"):null;
   const items=new Map();
   for(const row of paidUpgrades?.all(propertyId,asOfMs)??[])for(const item of orderItems(row.item_id))items.set(item.id,item.name);
   const appearance=prestigeFor(owner.purchase_amount_drops+(cosmeticSpend?.get(propertyId)?.n??0));
   const upgradeUnits=upgradeUnitsAt(db,asOfMs).get(propertyId)||0;
   facts={asOfMs,address:prop?.address||propertyId,tier:prop?.tier??null,
    installedUpgrades:[...items].sort(([x],[y])=>x.localeCompare(y)).map(([id,name])=>({id,name})),
    appearance:{label:appearance.label,features:appearance.features},
    baseUnits:owner.share_units,eligibleUpgradeUnits:upgradeUnits,currentRewardUnits:owner.share_units+upgradeUnits,
    ...phase4Facts(propertyId,owner,prop,null)};
  }catch{facts=null;}
  return {ok:true,propertyId,listed:false,listing:null,propertyFacts:facts,owner:owner.acct};
 }
 function titleVersion(propertyId){const v=titleVersionOf(String(propertyId||''));return v==null?fail('property_not_owned'):{ok:true,propertyId:String(propertyId),titleVersion:v,owner:q.owner.get(String(propertyId))?.acct??null};}
 function expireStaleSafe(){try{tx(()=>{expireStale(clock());return {ok:true};});}catch{}}
 function history(propertyId){try{tx(()=>{backfillPrimary();return {ok:true};});}catch{}return q.hist.all(String(propertyId||'')).map(h=>({...h,priceDrops:String(h.priceDrops)}));}
 function status(){return {resaleEnabled:isEnabled()===true,marketplaceFeeDrops:'0',feeDisclosure:'No marketplace fee. XRPL network fees apply.',settlement:'buyer_pays_seller_directly'};}
 tx(()=>{backfillPrimary();ensureTitleVersions(db);return {ok:true};});
 return {list,reprice,cancel,reserve,startPayment,settle,confirm,verifyPayment,listings,history,status,factSheet,titleVersion,recordPrimary:(row)=>recordPrimaryPurchase(db,row)};
}
module.exports={createEstateResaleMarket,recordPrimaryPurchase,authorizationDigest,propertyMeta,MEMO_TYPE,RESERVATION_MS,CONFIRM_GRACE_MS};

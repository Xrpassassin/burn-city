'use strict';
// Local fixture schema for reviewing a one-to-many purchase receipt. Does
// not touch estate_property_ownership or authorize any production transaction.
const {MAX_LOTS}=require('../server/estate-bulk-preparation');
function finalizeCedarFixture(db,{batchId,buyer,expectedIds,now=Date.now()}){
 if(!Array.isArray(expectedIds)||expectedIds.length<2||expectedIds.length>MAX_LOTS||
    expectedIds.some(id=>typeof id!=='string'||!/^trailer-\d{2,4}$/.test(id))||
    new Set(expectedIds).size!==expectedIds.length||!Number.isSafeInteger(now)||now<1)throw Error('invalid_fixture_plan');
 const n=expectedIds.length;
 const wanted=[...expectedIds].sort();
 db.exec(`CREATE TABLE IF NOT EXISTS cedar_fixture_title (
   property_id TEXT PRIMARY KEY, owner TEXT NOT NULL, batch_id TEXT NOT NULL,
   tx_hash TEXT NOT NULL REFERENCES estate_bulk_receipts(tx_hash), paid_drops INTEGER NOT NULL,
   weight INTEGER NOT NULL, assigned_at INTEGER NOT NULL
 );`);
 db.exec('BEGIN IMMEDIATE');
 try{
  const q=s=>db.prepare(s);
  const details=q(`SELECT b.id,b.buyer,b.total_drops,b.phase,r.tx_hash,r.amount_drops,r.ledger_index
    FROM estate_bulk_batches b JOIN estate_bulk_receipts r ON r.batch_id=b.id
    WHERE b.id=? AND b.buyer=?`).get(batchId,buyer);
  if(details?.phase!=='paid_review')throw Error('validated_receipt_required');
  const items=q(`SELECT i.property_id,i.price_drops,i.share_units,r.status,r.buyer,r.price_drops AS held_price
    FROM estate_bulk_items i JOIN estate_sale_reservations r
      ON r.reservation_id=i.reservation_id AND r.property_id=i.property_id
    WHERE i.batch_id=? ORDER BY i.property_id`).all(batchId);
  if(items.length!==n||items.some((l,i)=>l.property_id!==wanted[i]||
    l.status!=='reserved'||l.buyer!=='bulk-lock:'+batchId||l.held_price!==l.price_drops))
    throw Error('fixture_cart_mismatch');
  const total=items.reduce((sum,i)=>sum+BigInt(i.price_drops),0n);
  if(total!==BigInt(details.amount_drops)||total!==BigInt(details.total_drops))throw Error('fixture_receipt_mismatch');
  const read=q('SELECT * FROM cedar_fixture_title WHERE batch_id=? ORDER BY property_id');
  const existing=read.all(batchId);
  if(existing.length&&(
      existing.length!==n||existing.some((l,i)=>l.property_id!==wanted[i]||l.owner!==buyer||
        l.tx_hash!==details.tx_hash||l.paid_drops!==items[i].price_drops||l.weight!==items[i].share_units)))
    throw Error('fixture_replay_conflict');
  if(!existing.length){
   const legacy=q('SELECT 1 FROM estate_property_ownership WHERE property_id=?');
   const insert=q('INSERT INTO cedar_fixture_title VALUES (?,?,?,?,?,?,?)');
   for(const l of items){
    if(legacy.get(l.property_id))throw Error('fixture_title_already_owned');
    insert.run(l.property_id,buyer,batchId,details.tx_hash,l.price_drops,l.share_units,now);
   }
  }
  const titles=read.all(batchId);
  db.exec('COMMIT');
  return {titleCount:titles.length,txHash:details.tx_hash,ledgerIndex:details.ledger_index,
   receiptDrops:total.toString(),created:!existing.length,titles};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
module.exports={finalizeCedarFixture};

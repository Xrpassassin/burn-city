'use strict';
// FUTURE IMG/RLUSD reward allocation preview. Every verified Estate purchase
// increases the owner's contribution weight at its settlement timestamp.
// Purchase XRP is NEVER revenue, profit or automatically invested LP capital.
// This module cannot create entitlements, sign or pay anyone.
const {splitEstateCapital}=require('./estate-capital-allocation');
const {propertyWeight}=require('./estate-economy');
const HASH=/^[A-Fa-f0-9]{64}$/,ACCOUNT=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const integer=(s,name)=>{
 if(typeof s!=='string'||!/^(0|[1-9][0-9]*)$/.test(s))throw Error(name+'_invalid_nonnegative_integer');
 return BigInt(s);
};
const hasTable=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
// Catalog tier weight, or for generated expansion lots (e.g. bulk trailer-0011, not in the
// 33-lot catalog) the tier weight encoded by the id prefix. Unknown ids stay 0.
const EXPANSION_TIER_WEIGHT=Object.freeze({trailer:1,apartment:5,starter:25,family:50,mansion:100});
function lotWeight(propertyId){
 const w=propertyWeight(propertyId);
 if(w)return w;
 const m=/^(trailer|apartment|starter|family|mansion)-(\d{4})$/.exec(String(propertyId||''));
 return m?EXPANSION_TIER_WEIGHT[m[1]]:0;
}
// Phase 5A multi-lot accounting: after the #1010 receipt migration one verified purchase_tx can
// cover 1..150 lots (bulk-bought trailers), and DEV distribution / transfer / gift return / resale
// change estate_property_ownership.acct without changing purchase_tx or purchase_amount_drops.
// Each purchase_tx is ONE settled contribution, credited to its ORIGINAL primary buyer
// (capital allocation buyer, else receipt buyer, else history 'primary' buyer), never re-counted
// per lot and never moved to a later holder. Legacy single-lot rows keep the exact checks below.
function contributionSnapshot(db,atMs){
 if(!db||typeof db.prepare!=='function'||!Number.isSafeInteger(atMs)||atMs<1)
  throw Error('settled_contribution_snapshot_required');
 const all=db.prepare(`SELECT o.property_id,o.acct,o.purchase_tx,o.purchase_amount_drops,
  o.share_units,o.purchased_at,
  a.buyer,a.property_id AS capital_property_id,a.purchase_drops,
  a.policy_version,a.img_plx_drops,a.img_xrp_drops,a.img_rlusd_drops,
  a.operating_reserve_drops
  FROM estate_property_ownership o
  LEFT JOIN estate_capital_allocations a ON a.purchase_tx=o.purchase_tx
  WHERE o.purchased_at<=? ORDER BY o.purchase_tx,o.property_id`).all(atMs);
 const groups=new Map();
 for(const row of all){
  const key=HASH.test(row.purchase_tx||'')?row.purchase_tx.toUpperCase():'invalid:'+groups.size;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const receipts=hasTable(db,'estate_purchase_receipts'),capital=hasTable(db,'estate_capital_allocations'),
  history=hasTable(db,'estate_ownership_history');
 const receiptStmt=receipts?db.prepare('SELECT buyer,amount_drops,lot_count,state FROM estate_purchase_receipts WHERE upper(purchase_tx)=upper(?)'):null;
 const capitalStmt=capital?db.prepare('SELECT * FROM estate_capital_allocations WHERE upper(purchase_tx)=upper(?)'):null;
 const primaryStmt=history?db.prepare("SELECT DISTINCT to_acct FROM estate_ownership_history WHERE kind='primary' AND upper(tx_hash)=upper(?)"):null;
 const seen=new Set(),out=[];
 for(const rows of groups.values()){
  const row=rows[0];
  const txKey=HASH.test(row.purchase_tx||'')?row.purchase_tx.toUpperCase():null;
  const cap=capitalStmt&&txKey?capitalStmt.get(txKey):null;
  const receipt=receiptStmt&&txKey?receiptStmt.get(txKey):null;
  // Legacy path: exactly the pre-Phase-5 checks and output for a single catalog lot whose
  // current owner is still the original buyer and whose capital allocation is policy 1/2.
  const legacySingle=rows.length===1&&HASH.test(row.purchase_tx||'')&&!seen.has(row.purchase_tx)&&
   ACCOUNT.test(row.acct||'')&&row.buyer===row.acct&&
   row.capital_property_id===row.property_id&&
   [1,2].includes(row.policy_version)&&
   Number.isSafeInteger(row.purchased_at)&&row.purchased_at<=atMs&&
   row.share_units===propertyWeight(row.property_id);
  if(legacySingle){
   const paid=integer(String(row.purchase_amount_drops),'ownership_amount');
   if(paid===0n||paid!==integer(row.purchase_drops,'capital_amount'))
    throw Error('settled_purchase_amount_conflict');
   const split=splitEstateCapital(paid.toString(),row.policy_version);
   for(const key of ['img_plx_drops','img_xrp_drops','img_rlusd_drops','operating_reserve_drops']){
    const expected=split[{
     img_plx_drops:'imgPlxDrops',img_xrp_drops:'imgXrpDrops',
     img_rlusd_drops:'imgRlusdDrops',operating_reserve_drops:'operatingReserveDrops'}[key]]||'0';
    if((row[key]??'0')!==expected)throw Error('capital_policy_split_conflict');
   }
   seen.add(row.purchase_tx);
   out.push(Object.freeze({purchaseTx:row.purchase_tx.toUpperCase(),propertyId:row.property_id,
    owner:row.acct,settledAtMs:row.purchased_at,policyVersion:row.policy_version,
    contributionDrops:paid.toString(),prospectiveEligibilityOnly:true}));
   continue;
  }
  // Extended path (Phase 5A): multi-lot receipts, bulk single-lot receipts without a capital
  // allocation row, policy-3 purchases, generated expansion lots, and lots whose current owner
  // changed after settlement (DEV distribution / transfer / gift return / resale).
  // A single legacy-schema row that is not explained by any of these still fails closed.
  const bulkReceipt=!!receipt&&receipt.state==='settled';
  if(rows.length===1&&!bulkReceipt&&!(cap&&(cap.policy_version===3||row.acct!==cap.buyer)))
   throw Error('invalid_or_unmatched_settled_purchase');
  // Multi-lot receipt: count the verified payment exactly once.
  if(!txKey||seen.has(row.purchase_tx))throw Error('invalid_or_unmatched_settled_purchase');
  let sum=0n;
  const ids=new Set();
  for(const r of rows){
   if(ids.has(r.property_id)||!ACCOUNT.test(r.acct||'')||
      !Number.isSafeInteger(r.purchased_at)||r.purchased_at>atMs||
      !Number.isSafeInteger(r.share_units)||r.share_units<1||
      (lotWeight(r.property_id)&&r.share_units<lotWeight(r.property_id)))
    throw Error('invalid_or_unmatched_settled_purchase');
   ids.add(r.property_id);
   const amt=integer(String(r.purchase_amount_drops),'ownership_amount');
   if(amt===0n)throw Error('settled_purchase_amount_conflict');
   sum+=amt;
  }
  if(receipt){
   if(receipt.state!=='settled'||receipt.lot_count!==rows.length||
      integer(String(receipt.amount_drops),'receipt_amount')!==sum)
    throw Error('settled_purchase_amount_conflict');
  }
  let buyer=null;
  if(cap&&ACCOUNT.test(cap.buyer||''))buyer=cap.buyer;
  if(!buyer&&receipt&&ACCOUNT.test(receipt.buyer||''))buyer=receipt.buyer;
  if(!buyer&&primaryStmt){
   const hs=primaryStmt.all(txKey).map(h=>h.to_acct).filter(a=>ACCOUNT.test(a||''));
   if(hs.length===1)buyer=hs[0];
  }
  if(!buyer)throw Error('invalid_or_unmatched_settled_purchase');
  let policyVersion=null;
  if(cap){
   if(![1,2,3].includes(cap.policy_version))throw Error('invalid_or_unmatched_settled_purchase');
   if(integer(String(cap.purchase_drops),'capital_amount')!==sum)throw Error('settled_purchase_amount_conflict');
   if(!ids.has(cap.property_id))throw Error('invalid_or_unmatched_settled_purchase');
   const split=splitEstateCapital(sum.toString(),cap.policy_version);
   for(const key of ['img_plx_drops','img_xrp_drops','img_rlusd_drops','operating_reserve_drops']){
    const expected=split[{
     img_plx_drops:'imgPlxDrops',img_xrp_drops:'imgXrpDrops',
     img_rlusd_drops:'imgRlusdDrops',operating_reserve_drops:'operatingReserveDrops'}[key]]||'0';
    if((cap[key]??'0')!==expected)throw Error('capital_policy_split_conflict');
   }
   policyVersion=cap.policy_version;
  }else if(!receipt){
   throw Error('invalid_or_unmatched_settled_purchase');
  }
  seen.add(row.purchase_tx);
  out.push(Object.freeze({purchaseTx:txKey,propertyId:rows[0].property_id,
   owner:buyer,settledAtMs:Math.min(...rows.map(r=>r.purchased_at)),policyVersion,
   contributionDrops:sum.toString(),prospectiveEligibilityOnly:true,
   ...(rows.length>1?{multiLot:true,lotCount:rows.length,propertyIds:Object.freeze(rows.map(r=>r.property_id))}:{})}));
 }
 return Object.freeze(out);
}
// Applies to realized future profits only; historical positions are included
// as property-ownership weights without pretending their PLX cost basis was
// migrated into the current IMG/RLUSD LP. No pre-purchase owner entitlements.
function allocateBySettledContributions({units,contributions}={}){
 const totalAmount=integer(units,'reward_units');
 if(!Array.isArray(contributions))throw Error('contributions_required');
 const byOwner=new Map(),seen=new Set();
 for(const p of contributions){
  if(!p||!HASH.test(p.purchaseTx||'')||seen.has(p.purchaseTx.toUpperCase())||
     !ACCOUNT.test(p.owner||'')||!Number.isSafeInteger(p.settledAtMs))
   throw Error('invalid_contribution');
  seen.add(p.purchaseTx.toUpperCase());
  const amount=integer(p.contributionDrops,'contribution_drops');
  if(!amount)throw Error('zero_contribution_not_eligible');
  byOwner.set(p.owner,(byOwner.get(p.owner)||0n)+amount);
 }
 const total=[...byOwner.values()].reduce((sum,n)=>sum+n,0n);
 if(totalAmount>0n&&!total)throw Error('no_settled_contributors');
 const preliminary=[...byOwner].map(([owner,contributed])=>({
  owner,contributed,units:total?(totalAmount*contributed)/total:0n,
  remainder:total?(totalAmount*contributed)%total:0n
 }));
 const assigned=preliminary.reduce((sum,p)=>sum+p.units,0n);
 let left=totalAmount-assigned;
 const ranked=[...preliminary].sort((a,b)=>a.remainder===b.remainder?
  a.owner.localeCompare(b.owner):a.remainder>b.remainder?-1:1);
 for(let i=0;left>0n;i++,left--)ranked[i].units++;
 return Object.freeze({accountingUnit:'micro_RLUSD',
  realizedProfitUnits:totalAmount.toString(),totalEligibleContributionDrops:total.toString(),
  owners:preliminary.sort((a,b)=>a.owner.localeCompare(b.owner)).map(p=>Object.freeze({
   owner:p.owner,contributionDrops:p.contributed.toString(),shareNumerator:p.contributed.toString(),
   shareDenominator:total.toString(),previewUnits:p.units.toString()
  })),contributionsRecorded:contributions.length,
  fundedLpBasisUnverified:true,allocationIsNonpayingPreview:true,
  originalPurchaseCapitalNotRebooked:true,
  distributionsAuthorized:false});
}
function previewFutureProfitDistribution(db,{realizedAtMs,realizedProfitUnits}={}){
 const shares=contributionSnapshot(db,realizedAtMs);
 return Object.freeze({...allocateBySettledContributions({
  units:realizedProfitUnits,contributions:shares}),realizedAtMs,
  snapshotUsesSettledPurchasesOnly:true});
}
module.exports={contributionSnapshot,allocateBySettledContributions,previewFutureProfitDistribution};

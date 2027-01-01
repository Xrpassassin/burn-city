'use strict';
// Read-only reporting. Allocations are entitlements, never claims that a wallet
// payment happened or that the current share will earn a future fixed amount.
const {allocateProfit,propertyWeight}=require('./estate-economy');
const UP=require('./estate-upgrade-payouts');
const N=require('bignumber.js');
const DAY=86400000;
function walletRewardsReceived(db,owner,exists){
 let img=0n,xrp=0n,monthlyImg=new N(0),rlusd=new N(0),complete=true;const seen=new Set();
 const proof=hash=>{const key=String(hash||'').toUpperCase();if(!/^[A-F0-9]{64}$/.test(key)||seen.has(key)){complete=false;return false;}seen.add(key);return true;};
 const positiveUnits=n=>typeof n==='string'&&/^\d+$/.test(n);

 if(exists('estate_hourly_payouts'))for(const r of db.prepare("SELECT delivered,tx_hash FROM estate_hourly_payouts WHERE owner=? AND state='confirmed'").all(owner)){
  if(!proof(r.tx_hash))continue;
  try{const d=JSON.parse(r.delivered);if(typeof d==='string'&&/^\d+$/.test(d))xrp+=BigInt(d);
   else if(d?.currency==='IMG'){const units=new N(d.value).times(1000000);if(!units.isFinite()||!units.isInteger()||units.lt(0))throw Error('invalid_delivery');img+=BigInt(units.toFixed());}
   else throw Error('invalid_delivery');
  }catch{complete=false;}
 }else complete=false;
 if(exists('estate_xrp_profit_payouts'))for(const r of db.prepare("SELECT * FROM estate_xrp_profit_payouts WHERE owner=? AND state='confirmed'").all(owner)){
  if(!proof(r.tx_hash))continue;
  if(r.payout_policy===2){try{const d=JSON.parse(r.delivered);if(typeof d==='string'&&/^\d+$/.test(d))xrp+=BigInt(d);else if(d?.currency==='IMG'){const n=new N(d.value).times(1000000);if(!n.isInteger()||n.lt(0))throw Error('invalid_delivery');img+=BigInt(n.toFixed());}else throw Error('invalid_delivery');}catch{complete=false;}}
  else{if(!/^\d+$/.test(r.amount_drops)){complete=false;continue;}xrp+=BigInt(r.amount_drops);}
 }else complete=false;
 if(exists('estate_px_payouts'))for(const r of db.prepare("SELECT amount_units,tx_hash FROM estate_px_payouts WHERE acct=? AND state='paid'").all(owner)){
  if(!positiveUnits(String(r.amount_units))){complete=false;continue;}if(BigInt(r.amount_units)>0n&&proof(r.tx_hash))img+=BigInt(r.amount_units);
 }
 if(exists('estate_pollux_xrp_payments'))for(const r of db.prepare("SELECT amount_drops,tx_hash FROM estate_pollux_xrp_payments WHERE owner=? AND state='paid'").all(owner)){
  if(!positiveUnits(String(r.amount_drops))){complete=false;continue;}if(BigInt(r.amount_drops)>0n&&proof(r.tx_hash))xrp+=BigInt(r.amount_drops);
 }
 if(exists('estate_pollux_img_shares'))for(const r of db.prepare("SELECT img_units,carry_units,tx_hash FROM estate_pollux_img_shares WHERE owner=? AND state='paid'").all(owner)){
  if(!positiveUnits(r.img_units)||!positiveUnits(r.carry_units)){complete=false;continue;}
  // Zero allocations are marked paid without a wallet transaction.
  const units=BigInt(r.img_units)+BigInt(r.carry_units);
  if(units>0n&&proof(r.tx_hash))img+=units;
 }
 if(exists('estate_mp_payouts'))for(const r of readMonthlyPayments(db,owner,exists,true)){
  if(r.state!=='paid'||!proof(r.hash)){complete=false;continue;}
  const amount=new N(r.amount);
  if(!amount.isFinite()||!amount.gt(0)){complete=false;continue;}
  if(r.currency==='IMG')monthlyImg=monthlyImg.plus(amount);
  else if(r.currency==='RLUSD')rlusd=rlusd.plus(amount);else complete=false;
 }
 // Keep exact monthly decimals even if that older rail paid finer than micro-IMG.
 return {complete,imgUnits:complete?img.toString():null,imgAmount:complete?new N(img.toString()).div(1000000).plus(monthlyImg).toFixed():null,
  xrpDrops:complete?xrp.toString():null,rlusdAmount:complete?rlusd.toFixed():null,basis:'confirmed_wallet_deliveries_all_properties',netInvestmentProfit:false};
}
function readMonthlyPayments(db,owner,exists,allPaid=false){
 if(!exists('estate_mp_payouts'))return [];
 if(!exists('estate_mp_txs')){
  if(allPaid)return db.prepare("SELECT period,currency,amount,'unverified' state,NULL hash FROM estate_mp_payouts WHERE acct=? AND state='paid'").all(owner);
  return [];
 }
 return db.prepare(`SELECT p.period,p.currency,p.amount,
  CASE WHEN p.state='paid' AND (t.hash IS NULL OR t.state<>'validated' OR t.result IS NOT 'tesSUCCESS') THEN 'unverified' ELSE p.state END state,
  CASE WHEN t.state='validated' AND t.result='tesSUCCESS' THEN t.hash ELSE NULL END hash
  FROM estate_mp_payouts p LEFT JOIN estate_mp_txs t ON t.hash=p.tx_hash
   AND t.step='payout:'||p.period||':'||p.acct||':'||p.currency
  WHERE p.acct=? ${allPaid?"AND p.state='paid'":"ORDER BY p.period DESC,p.currency LIMIT 20"}`).all(owner);
}

function readEstatePortfolio({db,owner,now=Date.now()}){
 if(!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(owner||'')||!Number.isSafeInteger(now)||now<0)throw Error('invalid_portfolio_request');
 const exists=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
 const upNow=UP.upgradeUnitsAt(db,now),upTotal=[...upNow.values()].reduce((n,v)=>n+v,0);
 const totalShareUnits=db.prepare('SELECT COALESCE(SUM(share_units),0) n FROM estate_property_ownership').get().n+upTotal;
 const owned=db.prepare('SELECT property_id,share_units,purchased_at FROM estate_property_ownership WHERE acct=? ORDER BY property_id').all(owner);
 const rows=new Map(owned.map(p=>[p.property_id,{propertyId:p.property_id,shareUnits:p.share_units+(upNow.get(p.property_id)||0),upgradeShareUnits:upNow.get(p.property_id)||0,purchasedAt:p.purchased_at,imgAllocated24hUnits:'0',xrpAllocated24hDrops:'0'}]));
 const from=Math.max(0,now-DAY);
 const imgAvailable=exists('estate_img_hourly_allocations')&&exists('estate_img_reward_receipts');
 if(imgAvailable)for(const r of db.prepare(`SELECT a.property_id,a.amount_units FROM estate_img_hourly_allocations a JOIN estate_img_reward_receipts r ON r.tx_hash=a.tx_hash WHERE a.owner=? AND r.verified=1 AND r.received_at_ms>=? AND r.received_at_ms<=?`).all(owner,from,now)){
  const p=rows.get(r.property_id);if(p)p.imgAllocated24hUnits=(BigInt(p.imgAllocated24hUnits)+BigInt(r.amount_units)).toString();
 }
 let xrpAvailable=exists('estate_xrp_profit_receipts')&&exists('estate_xrp_profit_payouts');
 if(xrpAvailable){
  xrpAvailable=db.prepare('PRAGMA table_info(estate_xrp_profit_payouts)').all().some(r=>r.name==='base_amount_drops');
  if(xrpAvailable){
   const input=db.prepare(`SELECT r.source_id,r.distributable_drops,r.realized_at_ms,p.base_amount_drops FROM estate_xrp_profit_receipts r JOIN estate_xrp_profit_payouts p ON p.source_id=r.source_id WHERE p.owner=? AND r.realized_at_ms>=? AND r.realized_at_ms<=? ORDER BY r.realized_at_ms,r.source_id`).all(owner,from,now);
   const historical=db.prepare('SELECT property_id AS propertyId,acct FROM estate_property_ownership WHERE purchased_at<=? ORDER BY property_id');
   for(const r of input){
    const amount=BigInt(r.distributable_drops);
    if(amount>BigInt(Number.MAX_SAFE_INTEGER)||r.base_amount_drops===null){xrpAvailable=false;break;}
    // Reproduce the original property allocation before wallet aggregation.
    // Rolled-forward wallet fee credits must not be double-counted as new profit.
    const up=UP.upgradeUnitsAt(db,r.realized_at_ms);
    const allocations=allocateProfit(Number(amount),historical.all(r.realized_at_ms).map(h=>({...h,weight:propertyWeight(h.propertyId)+(up.get(h.propertyId)||0)}))).filter(p=>p.acct===owner);
    if(allocations.reduce((n,p)=>n+BigInt(p.amountDrops),0n)!==BigInt(r.base_amount_drops)){xrpAvailable=false;break;}
    for(const a of allocations){const p=rows.get(a.propertyId);if(p)p.xrpAllocated24hDrops=(BigInt(p.xrpAllocated24hDrops)+BigInt(a.amountDrops)).toString();}
   }
  }
 }
 // Do not publish a partial reconstruction as a complete historical rate.
 if(!xrpAvailable)for(const p of rows.values())p.xrpAllocated24hDrops=null;
 const checkpoint=exists('estate_img_scan_watermarks')?db.prepare('SELECT scanned_through_ms,ledger_index FROM estate_img_scan_watermarks WHERE id=1').get():null;
 return {asOfMs:now,windowStartMs:from,windowHours:24,totalShareUnits,portfolioShareUnits:owned.reduce((n,p)=>n+p.share_units+(upNow.get(p.property_id)||0),0),upgradePayoutsEnabled:UP.enabled(),
  dataThroughMs:checkpoint?.scanned_through_ms||null,scannerCurrent:!!checkpoint&&now-checkpoint.scanned_through_ms<=60000,
  imgHistoryAvailable:imgAvailable,xrpHistoryAvailable:xrpAvailable,
  walletReceived:walletRewardsReceived(db,owner,exists),monthlyPayments:readMonthlyPayments(db,owner,exists),
  properties:[...rows.values()].map(p=>({...p,imgAverageHourlyUnits:imgAvailable?(BigInt(p.imgAllocated24hUnits)/24n).toString():null,xrpAverageHourlyDrops:xrpAvailable?(BigInt(p.xrpAllocated24hDrops)/24n).toString():null})),
  basis:'recorded_property_allocations_last_24h',paymentsCombinedByWallet:true,rewardsGuaranteed:false};
}
module.exports={readEstatePortfolio};

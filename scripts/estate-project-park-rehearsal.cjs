'use strict';
// Pure accounting rehearsal. No database, sign-in, checkout, payout or API wiring.
const {allocateEpoch}=require('../server/estate-reward-epoch');
const {PROPERTY_BY_ID}=require('../server/estate-economy');
const catalogTrailers=[...PROPERTY_BY_ID].filter(([,property])=>property.tier==='trailer').map(([id])=>id).sort();
const {sharesFor}=require('../server/estate-upgrade-payouts');
const wallet=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const lotId=/^[A-Z0-9]{2,16}-[0-9]{4}$/;
const position=n=>Number.isSafeInteger(n)&&n>0;
const code=(condition,error)=>{if(!condition)throw Error(error);};

function rehearsePark({parkId,sponsor,lots,events,receipts}){
 code(/^[A-Z0-9]{2,16}$/.test(parkId)&&wallet.test(sponsor),'invalid_park');
 code(Array.isArray(lots)&&lots.length>0&&lots.length<=catalogTrailers.length,'invalid_lots');
 code(Array.isArray(events)&&events.length<=20000&&Array.isArray(receipts)&&receipts.length<=20000,'invalid_timeline');
 const titles=new Map(),fixtureCatalogIds=new Map(),cutoffs=new Set(),refs=new Set(),history=[];
 for(const [i,id] of lots.entries()){
  code(typeof id==='string'&&lotId.test(id)&&id.startsWith(parkId+'-')&&!titles.has(id),'invalid_or_duplicate_lot');
  titles.set(id,{propertyId:id,acct:sponsor,weight:1});
  fixtureCatalogIds.set(id,catalogTrailers[i]);
 }
 for(const e of [...events,...receipts]){
  code(position(e?.at)&&!cutoffs.has(e.at),'ambiguous_or_invalid_order');
  cutoffs.add(e.at);
 }
 const changes=[...events].sort((a,b)=>a.at-b.at);
 const apply=e=>{
  const current=titles.get(e.propertyId);
  code(!!current&&current.acct===e.owner,'wrong_or_stale_owner');
  if(e.kind==='giftAccepted'){
   code(wallet.test(e.recipient)&&e.recipient!==e.owner&&e.acceptingWallet===e.recipient,'recipient_did_not_accept');
   titles.set(e.propertyId,{...current,acct:e.recipient});
   history.push({propertyId:e.propertyId,at:e.at,oldOwner:e.owner,newOwner:e.recipient,weight:current.weight});
  }else if(e.kind==='upgradeSettled'){
   const weight=current.weight+sharesFor(e.drops);
   code(Number.isSafeInteger(weight),'invalid_weight');
   titles.set(e.propertyId,{...current,weight});
   history.push({propertyId:e.propertyId,at:e.at,owner:e.owner,weight});
  }else throw Error('invalid_event');
 };
 const plans=[];let cursor=0;
 for(const r of [...receipts].sort((a,b)=>a.at-b.at)){
  code(typeof r.ref==='string'&&r.ref.length>0&&!refs.has(r.ref),'duplicate_or_invalid_receipt');
  refs.add(r.ref);
  while(cursor<changes.length&&changes[cursor].at<r.at)apply(changes[cursor++]);
  const snapshot=Array.from(titles.values(),x=>({...x}));
  // The production allocator rejects lots absent from the catalog. Map each
  // synthetic lot to a distinct existing trailer template for this calculation.
  // Never save or use these mappings for user properties or production settlement.
  const holdings=snapshot.map(h=>({...h,propertyId:fixtureCatalogIds.get(h.propertyId)}));
  const plan=allocateEpoch({epochId:r.epochId,currency:r.currency,distributableUnits:r.units,holdings});
  code(plan.allocations.reduce((a,p)=>a+BigInt(p.units),BigInt(plan.remainderUnits))===BigInt(r.units),'allocation_does_not_reconcile');
  plans.push({ref:r.ref,earnedAt:r.at,processedAt:r.processedAt??null,snapshot,...plan});
 }
 while(cursor<changes.length)apply(changes[cursor++]);
 return {parkId,parkSponsor:sponsor,history,lots:[...titles.values()],plans,executionEnabled:false};
}

function samplePark(){
 const sponsor='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',recipient='r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59';
 // Ledger labels and amounts below are synthetic. No wallets are contacted.
 return {parkId:'CEDAR',sponsor,lots:['CEDAR-0001','CEDAR-0002'],events:[
  {kind:'giftAccepted',at:20,propertyId:'CEDAR-0001',owner:sponsor,recipient,acceptingWallet:recipient},
  {kind:'upgradeSettled',at:40,propertyId:'CEDAR-0001',owner:recipient,drops:'6000000'}
 ],receipts:[
  {ref:'after-upgrade',at:50,epochId:'2026-12-20T03:00:00Z',currency:'IMG',units:'4000'},
  {ref:'earned-before-gift',at:10,processedAt:60,epochId:'2026-12-20T01:00:00Z',currency:'IMG',units:'4000'},
  {ref:'after-gift',at:30,epochId:'2026-12-20T02:00:00Z',currency:'IMG',units:'4000'}
 ]};
}
if(require.main===module)console.log(JSON.stringify(rehearsePark(samplePark()),null,2));
module.exports={rehearsePark,samplePark};

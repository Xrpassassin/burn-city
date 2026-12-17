'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {planBurns,readBurnPlan,TREASURY,ASSETS,BASELINE}=require('./estate-black-kyc3-burn-plan');
const head=BASELINE+80;
const lines=(black='0',kyc='0')=>Object.entries(ASSETS).map(([s,a])=>({account:a.issuer,currency:a.currency,balance:s==='BLACK'?black:kyc}));
const tx=(n,{asset='BLACK',before='0',after='5',amount='5',into=true,high=false,otherIssuer,flags=0,type='Payment'}={})=>{
 const id=ASSETS[asset],currency=id.currency,issuer=otherIssuer??id.issuer,low=high?issuer:TREASURY,up=high?TREASURY:issuer;
 const balance=x=>({currency,value:high&&x!=='0'?'-'+x:x});
 return {validated:true,ledger_index:BASELINE+n,hash:n.toString(16).padStart(64,'0').toUpperCase(),
 tx_json:{TransactionType:type,Account:into?'rSender':TREASURY,Destination:into?TREASURY:issuer,Amount:{currency,issuer,value:'9999'},Flags:flags},
 meta:{TransactionResult:'tesSUCCESS',delivered_amount:{currency,issuer,value:amount},AffectedNodes:[{ModifiedNode:{
 LedgerEntryType:'RippleState',PreviousFields:{Balance:balance(before)},FinalFields:{Balance:balance(after),
 LowLimit:{issuer:low},HighLimit:{issuer:up}}}}]}};
};
const plan=(history,live,more={})=>planBurns({head,history,lines:live,coverageVerified:true,...more});
test('exact observed credits, not blob amount; issuer returns contain no conversion, payout or signing data',()=>{
 const r=plan([tx(1,{after:'5.1',amount:'5.1'}),tx(2,{asset:'KYC3',high:true,after:'0.00031',amount:'0.00031'})],lines('5.1','0.00031'));
 assert(r.readOnly);
 for(const [i,[s,amount]] of [['BLACK','5.1'],['KYC3','0.00031']].entries()){
  assert.deepEqual(r.plans[i].unsignedDraft,{TransactionType:'Payment',Account:TREASURY,Destination:ASSETS[s].issuer,Amount:{...ASSETS[s],value:amount},Flags:0});
  assert.equal(r.plans[i].receipts[0].amount,amount);
 }
});
test('no drafts against old or unexplained balances and no cutoff crossing',()=>{
 assert.equal(plan([],lines()).plans[0].unsignedDraft,null);
 assert.equal(plan([],lines('8')).plans[0].unsignedDraft,null);
 assert.throws(()=>plan([tx(0)],lines('5')),/invalid_transaction_history/);
 assert.throws(()=>plan([tx(1),tx(1)],lines('10')),/invalid_transaction_history/);
});
test('wrong issuer is ignored; swaps and credits that do not match actual delivery are held',()=>{
 assert.equal(plan([tx(1,{otherIssuer:'rNotTheIssuer'})],lines()).plans[0].receipts.length,0);
 assert.equal(plan([tx(1,{type:'OfferCreate'})],lines('5')).plans[0].blocks[0].reason,'unclassified_credit');
 assert.equal(plan([tx(1,{after:'5.25',amount:'5'})],lines('5.25')).plans[0].unsignedDraft,null);
});
test('outgoing transfer stops another burn; a known validated return reconciles and leaves no balance to burn',()=>{
 const outgoing=tx(2,{into:false,before:'5',after:'0'});outgoing.tx_json.Amount.value='5';
 assert.equal(plan([tx(1),outgoing],lines()).plans[0].blocks[0].reason,'unreconciled_debit');
 const r=plan([tx(1),outgoing],lines(),{completed:{[outgoing.hash]:{symbol:'BLACK',amount:'5'}}});
 assert.deepEqual(r.plans[0].blocks,[]);
 assert.equal(r.plans[0].unsignedDraft,null);
});
test('paused by evidence: missing histories, frozen trustline, unvalidated row',()=>{
 assert.throws(()=>plan([],lines(),{coverageVerified:false}),/complete_validated_history_required/);
 const l=lines('5');l[0].freeze_peer=true;assert.equal(plan([tx(1)],l).plans[0].unsignedDraft,null);
 const row=tx(1);row.validated=false;assert.throws(()=>plan([row],lines('5')),/invalid_transaction_history/);
});
test('read scans both pages at the same validated head and refuses range gaps',async()=>{
 const make=useGap=>async(m,p)=>{
  if(m==='ledger')return {validated:true,ledger:{ledger_index:head}};
  if(m==='server_info')return {info:{complete_ledgers:useGap?`1-${BASELINE},${BASELINE+2}-${head}`:`1-${head}`}};
  if(m==='account_tx'){
   assert.equal(p.ledger_index_min,BASELINE+1);assert.equal(p.ledger_index_max,head);
   return {validated:true,account:TREASURY,ledger_index_min:BASELINE+1,ledger_index_max:head,
    transactions:p.marker?[tx(2,{asset:'KYC3',after:'10',amount:'10'})]:[tx(1)],...(p.marker?{}:{marker:{n:1}})};
  }
  assert.equal(p.ledger_index,head);
  return {account:TREASURY,validated:true,ledger_index:head,lines:lines('5','10')};
 };
 await assert.rejects(readBurnPlan(make(true)),/ledger_history_gap/);
 assert.deepEqual((await readBurnPlan(make(false))).plans.map(x=>x.unsignedDraft.Amount.value),['5','10']);
});

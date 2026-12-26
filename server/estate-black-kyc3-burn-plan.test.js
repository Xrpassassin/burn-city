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
// Synthetic API v2 response shape, matching documented outer and nested
// ledger header fields, server_info validated_ledger fields, per-row ledger
// hashes, and account_lines hash echo. No actual ledger/RPC data or keys.
const NOW=Date.UTC(2026,11,26,21,0,0),closeMs=NOW-1000,RIPPLE_EPOCH_MS=946684800000;
const hash=n=>n.toString(16).padStart(64,'0').toUpperCase(),headHash=hash(head);
const clock={now:()=>NOW};
function fixture({mutate=()=>{},rows=[tx(1),tx(2,{asset:'KYC3',after:'10',amount:'10'})],afterHead=head+1}={}){
 const calls=[];let infoCount=0,headerCount=0,historyCount=0,lineCount=0;
 async function request(method,p){
  calls.push([method,structuredClone(p)]);let r,index;
  if(method==='server_info'){
   index=++infoCount;const h=index===1?head:afterHead;
   r={status:'success',info:{network_id:0,server_state:'full',complete_ledgers:`1-${h}`,validated_ledger:{seq:h,hash:hash(h),age:1}}};
  }else if(method==='ledger'){
   index=++headerCount;assert.deepEqual(p,{ledger_hash:headHash,api_version:2});
   r={status:'success',validated:true,ledger_hash:headHash,ledger_index:head,ledger:{closed:true,ledger_hash:headHash,ledger_index:head,close_time:(closeMs-RIPPLE_EPOCH_MS)/1000,close_time_iso:new Date(closeMs).toISOString()}};
  }else if(method==='account_tx'){
   index=++historyCount;assert.equal(p.account,TREASURY);assert.equal(p.ledger_index_min,BASELINE+1);assert.equal(p.ledger_index_max,head);assert.equal(p.api_version,2);assert.equal(p.ledger_hash,undefined);
   const page=index===1?rows.slice(0,1):rows.slice(1);
   r={status:'success',validated:true,account:TREASURY,ledger_index_min:BASELINE+1,ledger_index_max:head,transactions:page.map(row=>({...structuredClone(row),ledger_hash:hash(row.ledger_index),close_time_iso:new Date(closeMs).toISOString(),tx_json:{...structuredClone(row.tx_json),ledger_index:row.ledger_index,date:(closeMs-RIPPLE_EPOCH_MS)/1000}})),...(index===1?{marker:{n:1}}:{})};
   if(index===2)assert.deepEqual(p.marker,{n:1});
  }else if(method==='account_lines'){
   index=++lineCount;assert.equal(p.account,TREASURY);assert.equal(p.ledger_hash,headHash);assert.equal(p.ledger_index,undefined);assert.equal(p.api_version,2);assert.equal(p.ignore_default,false);
   r={status:'success',validated:true,account:TREASURY,ledger_index:head,ledger_hash:headHash,lines:index===1?[lines('5','10')[0]]:[lines('5','10')[1]],...(index===1?{marker:'line-page-2'}:{})};
   if(index===2)assert.equal(p.marker,'line-page-2');
  }else assert.fail('unexpected method '+method);
  mutate(r,method,index);return r;
 }
 return {request,calls};
}
const methods=f=>f.calls.map(([m])=>m);
test('read scans both pages at exact fresh mainnet validated hash and rechecks after account pages',async()=>{
 const f=fixture(),r=await readBurnPlan(f.request,clock);
 assert.deepEqual(r.plans.map(x=>x.unsignedDraft.Amount.value),['5','10']);
 assert.equal(r.readOnly,true);assert.equal(r.networkId,0);assert.equal(r.headHash,headHash);assert.equal(r.headCloseTimeMs,closeMs);
 assert.deepEqual(methods(f),['server_info','ledger','account_tx','account_tx','account_lines','account_lines','server_info','ledger']);
});
test('wrong/unknown network, incomplete archive and stale/unsynced server stop before account reads',async()=>{
 for(const [change,error] of [[i=>i.network_id=1,'mainnet_identity_required'],[i=>delete i.network_id,'mainnet_identity_required'],[i=>i.network_id='0','mainnet_identity_required'],[i=>i.server_state='syncing','fresh_validated_mainnet_head_required'],[i=>i.validated_ledger.age=31,'fresh_validated_mainnet_head_required'],[i=>delete i.validated_ledger.hash,'fresh_validated_mainnet_head_required'],[i=>i.complete_ledgers=`1-${BASELINE},${BASELINE+2}-${head}`,'ledger_history_gap']]){
  const f=fixture({mutate:(r,m)=>{if(m==='server_info')change(r.info);}});
  await assert.rejects(readBurnPlan(f.request,clock),new RegExp(error));assert.deepEqual(methods(f),['server_info']);
 }
});
test('outer and nested header must agree, be validated/closed, and prove fresh close time',async()=>{
 for(const [change,error] of [[r=>r.ledger_hash=hash(head+99),'pinned_validated_ledger_mismatch'],[r=>r.ledger.ledger_hash=hash(head+99),'pinned_validated_ledger_mismatch'],[r=>r.ledger.ledger_index=head+1,'pinned_validated_ledger_mismatch'],[r=>r.validated=false,'pinned_validated_ledger_mismatch'],[r=>r.ledger.closed=false,'pinned_validated_ledger_mismatch'],[r=>delete r.ledger,'pinned_validated_ledger_mismatch'],[r=>r.ledger.close_time_iso=new Date(NOW).toISOString(),'pinned_ledger_time_conflict'],[r=>{r.ledger.close_time-=50;r.ledger.close_time_iso=new Date(closeMs-50000).toISOString();},'stale_validated_pin']]){
  const f=fixture({mutate:(r,m)=>{if(m==='ledger')change(r);}});await assert.rejects(readBurnPlan(f.request,clock),new RegExp(error));assert.deepEqual(methods(f),['server_info','ledger']);
 }
});
test('account_tx exact ranges and validated row ledger hashes, account_lines exact hash echo across pages',async()=>{
 for(const [change,error] of [[r=>r.ledger_index_min=BASELINE+2,'incomplete_pinned_ledger_response'],[r=>r.validated=false,'incomplete_pinned_ledger_response'],[r=>delete r.transactions[0].ledger_hash,'unverified_history_ledger_hash'],[r=>r.transactions[0].tx_json.ledger_index++,'unverified_history_ledger_hash'],[r=>{r.transactions[0].ledger_index=head;r.transactions[0].tx_json.ledger_index=head;},'conflicting_history_ledger_hash']]){
  const f=fixture({mutate:(r,m,i)=>{if(m==='account_tx'&&i===1)change(r);}});await assert.rejects(readBurnPlan(f.request,clock),new RegExp(error));assert.ok(!methods(f).includes('account_lines'));
 }
 const f=fixture({rows:[tx(1),{...tx(2),ledger_index:BASELINE+1}],mutate:(r,m,i)=>{if(m==='account_tx'&&i===2)r.transactions[0].ledger_hash=hash(head+999);}});
 await assert.rejects(readBurnPlan(f.request,clock),/conflicting_history_ledger_hash/);assert.ok(!methods(f).includes('account_lines'));
 for(const change of [r=>delete r.ledger_hash,r=>r.ledger_hash=hash(head+1),r=>r.ledger_index=head+1,r=>r.validated=false,r=>r.account='wrong']){
  const f=fixture({mutate:(r,m,i)=>{if(m==='account_lines'&&i===2)change(r);}});await assert.rejects(readBurnPlan(f.request,clock),/incomplete_pinned_ledger_response/);assert.equal(methods(f).filter(m=>m==='server_info').length,1);
 }
});
test('final network, archive coverage, head rollback/fork, exact pin and local scan time rechecked',async()=>{
 for(const [change,error] of [[r=>r.info.network_id=1,'mainnet_identity_required'],[r=>r.info.complete_ledgers=`${BASELINE+2}-${head+1}`,'ledger_history_gap'],[r=>r.info.validated_ledger.seq=head-1,'mainnet_head_conflict'],[r=>{r.info.validated_ledger.seq=head;r.info.validated_ledger.hash=hash(head+1);},'mainnet_head_conflict'],[r=>r.info.validated_ledger.age=40,'fresh_validated_mainnet_head_required']]){
  const f=fixture({mutate:(r,m,i)=>{if(m==='server_info'&&i===2)change(r);}});await assert.rejects(readBurnPlan(f.request,clock),new RegExp(error));assert.equal(methods(f).filter(m=>m==='server_info').length,2);assert.equal(methods(f).filter(m=>m==='ledger').length,1);
 }
 const pinChanged=fixture({mutate:(r,m,i)=>{if(m==='ledger'&&i===2)r.ledger_hash=hash(head+1);}});await assert.rejects(readBurnPlan(pinChanged.request,clock),/pinned_validated_ledger_mismatch/);
 const unchanged=fixture({afterHead:head});assert.ok((await readBurnPlan(unchanged.request,clock)).readOnly);
 let invocations=0;const stale=fixture();await assert.rejects(readBurnPlan(stale.request,{now:()=>++invocations>=3?NOW+46000:NOW}),/stale_validated_pin/);
});


test('historical exact issuer return without reviewed mapping blocks a later positive balance draft',()=>{
 const earlier=tx(1),returned=tx(2,{into:false,before:'5',after:'0'}),later=tx(3,{after:'7',amount:'7'});returned.tx_json.Amount.value='5';
 const r=plan([earlier,returned,later],lines('7')).plans[0];
 assert.equal(r.observed,'7');assert.deepEqual(r.receipts.map(x=>x.hash),[earlier.hash,later.hash]);assert.equal(r.unsignedDraft,null);assert.deepEqual(r.blocks,[{reason:'unreconciled_debit',hash:returned.hash}]);
});

test('explicit RPC failure and final relabelled/local-clock evidence never produce a draft',async()=>{
 for(const [kind,change,error] of [['server_info',r=>r.status='error','mainnet_server_info_failed'],['ledger',r=>r.error='lgrNotFound','pinned_validated_ledger_mismatch'],['account_tx',r=>r.error='tooBusy','incomplete_pinned_ledger_response'],['account_lines',r=>r.status='error','incomplete_pinned_ledger_response']]){
  const f=fixture({mutate:(r,m)=>{if(m===kind)change(r);}});await assert.rejects(readBurnPlan(f.request,clock),new RegExp(error));
 }
 const relabelled=fixture({mutate:(r,m,i)=>{if(m==='ledger'&&i===2){r.ledger.close_time-=1;r.ledger.close_time_iso=new Date(closeMs-1000).toISOString();}}});await assert.rejects(readBurnPlan(relabelled.request,clock),/pinned_ledger_time_conflict/);
 let n=0;const clockBack=fixture();await assert.rejects(readBurnPlan(clockBack.request,{now:()=>++n>=3?NOW-1:NOW}),/stale_validated_pin/);
});

'use strict';
// Read-only preview. Nothing in this module signs, submits, or reserves funds.
const {value,token,sameAmount,balanceDelta}=require('./estate-liquidity-ledger');
const TREASURY='rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
const BASELINE=108834672;
const ASSETS=Object.freeze({
 BLACK:Object.freeze({issuer:'rsTpWqoecj7SvakE7N1H82zWEKyCxRx1wW',currency:'424C41434B000000000000000000000000000000'}),
 KYC3:Object.freeze({issuer:'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn',currency:'4B59433300000000000000000000000000000000'}),
});
const validHash=s=>typeof s==='string'&&/^[A-F0-9]{64}$/i.test(s);
const upper=s=>typeof s==='string'?s.toUpperCase():'';
const positiveFlags=['freeze','freeze_peer','deep_freeze','deep_freeze_peer'];
const matchLine=(f,a)=>f?.Balance?.currency===a.currency&&
 ((f.LowLimit?.issuer===TREASURY&&f.HighLimit?.issuer===a.issuer)||
  (f.HighLimit?.issuer===TREASURY&&f.LowLimit?.issuer===a.issuer));
const accountAmount=(a,n)=>({...a,value:n});
function planBurns({head,history,lines,coverageVerified,completed={}}={}){
 if(!Number.isSafeInteger(head)||head<=BASELINE||coverageVerified!==true||!Array.isArray(history)||!Array.isArray(lines))throw Error('complete_validated_history_required');
 const state=Object.fromEntries(Object.keys(ASSETS).map(symbol=>[symbol,{net:value('0'),receipts:[],blocks:[]}]));
 const seen=new Set();
 for(const row of history){
  const tx=row.tx_json,hash=upper(row.hash??tx?.hash),m=row.meta,ledger=Number(row.ledger_index);
  if(row.validated!==true||!validHash(hash)||seen.has(hash)||!tx||!m||!Number.isSafeInteger(ledger)||ledger<=BASELINE||ledger>head)throw Error('invalid_transaction_history');
  seen.add(hash);
  if(typeof m.TransactionResult!=='string')throw Error('incomplete_transaction_result');
  if(m.TransactionResult!=='tesSUCCESS')continue;
  if(!Array.isArray(m.AffectedNodes))throw Error('missing_transaction_metadata');
  for(const [symbol,asset] of Object.entries(ASSETS)){
   const touched=m.AffectedNodes.some(entry=>{
    const node=entry.ModifiedNode??entry.CreatedNode??entry.DeletedNode;
    return node?.LedgerEntryType==='RippleState'&&matchLine(node.FinalFields??node.NewFields,asset)&&
      (!entry.ModifiedNode||Object.hasOwn(node.PreviousFields??{},'Balance'));
   });
   if(!touched)continue;
   const amount=balanceDelta(row,TREASURY,asset),s=state[symbol];
   s.net=s.net.plus(amount);
   if(amount.isZero())continue;
   if(amount.isPositive()){
    if(tx.TransactionType!=='Payment'||tx.Destination!==TREASURY||tx.Account===TREASURY||
       !sameAmount(m.delivered_amount,accountAmount(asset,amount.toFixed()))){
      s.blocks.push({reason:'unclassified_credit',hash});continue;
    }
    s.receipts.push({hash,ledger,amount:amount.toFixed()});
   }else{
    const recorded=Object.hasOwn(completed,hash)?completed[hash]:null;
    if(tx.TransactionType!=='Payment'||tx.Account!==TREASURY||tx.Destination!==asset.issuer||
       tx.Paths||tx.SendMax||tx.DeliverMin||tx.DestinationTag!==undefined||(tx.Flags??0)!==0||
       !recorded||recorded.symbol!==symbol||!sameAmount(tx.Amount??tx.DeliverMax,accountAmount(asset,recorded.amount))||
       !value(recorded.amount).eq(amount.negated()))
      s.blocks.push({reason:'unreconciled_debit',hash});
   }
  }
 }
 const plans=[];
 for(const [symbol,asset] of Object.entries(ASSETS)){
  const s=state[symbol], matches=lines.filter(l=>l.account===asset.issuer&&l.currency===asset.currency);
  if(matches.length!==1)throw Error('exact_treasury_trustline_required');
  if(positiveFlags.some(k=>matches[0][k]===true))s.blocks.push({reason:'frozen_trustline'});
  const available=value(matches[0].balance);
  if(!s.net.eq(available)||available.isNegative())s.blocks.push({reason:'balance_does_not_reconcile'});
  const amount=!s.blocks.length&&available.gt(0)?token(available):null;
  plans.push({symbol,observed:available.toFixed(),receipts:s.receipts,blocks:s.blocks,
   unsignedDraft:amount?{TransactionType:'Payment',Account:TREASURY,Destination:asset.issuer,Amount:accountAmount(asset,amount),Flags:0}:null});
 }
 return {head,baseline:BASELINE,readOnly:true,plans};
}
async function readBurnPlan(request){
 const current=await request('ledger',{ledger_index:'validated'});
 const head=Number(current.ledger?.ledger_index??current.ledger_index);
 if(current.validated!==true||!Number.isSafeInteger(head)||head<=BASELINE)throw Error('no_validated_post_baseline_ledger');
 const floor=BASELINE+1;
 const {info}=await request('server_info',{});
 if(typeof info?.complete_ledgers!=='string'||!info.complete_ledgers.split(',').some(s=>{
  const m=s.trim().match(/^(\d+)(?:-(\d+))?$/);
  return m&&Number(m[1])<=floor&&Number(m[2]??m[1])>=head;
 }))throw Error('ledger_history_gap');
 async function collect(method,params,field,check){
  const items=[],markers=new Set();
  for(let i=0,marker;i<125;i++){
   const r=await request(method,{...params,...(marker===undefined?{}:{marker})});
   if(r.validated!==true||!check(r)||!Array.isArray(r[field]))throw Error('incomplete_pinned_ledger_response');
   items.push(...r[field]);marker=r.marker;
   if(marker===undefined)return items;
   const key=JSON.stringify(marker);if(markers.has(key))throw Error('pagination_loop');markers.add(key);
  }
  throw Error('pagination_limit');
 }
 const history=await collect('account_tx',{account:TREASURY,ledger_index_min:floor,ledger_index_max:head,forward:true,limit:100,api_version:2},'transactions',r=>r.account===TREASURY&&Number(r.ledger_index_min)===floor&&Number(r.ledger_index_max)===head);
 const lines=await collect('account_lines',{account:TREASURY,ledger_index:head,limit:400},'lines',r=>r.account===TREASURY&&Number(r.ledger_index)===head);
 return planBurns({head,history,lines,coverageVerified:true});
}
module.exports={planBurns,readBurnPlan,TREASURY,BASELINE,ASSETS};

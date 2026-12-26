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
// Read-only mainnet display. A validated index alone is not a network or
// ledger identity. Reject wrong/unknown networks before any account reads,
// then bind both history range and balance pages to the exact validated pin.
const MAX_HEAD_AGE_SECONDS=30,MAX_PIN_AGE_MS=45_000,RIPPLE_EPOCH_MS=946684800000;
const completeRange=(info,head)=>typeof info?.complete_ledgers==='string'&&info.complete_ledgers.split(',').some(s=>{
 const m=s.trim().match(/^(\d+)(?:-(\d+))?$/);
 return m&&Number(m[1])<=BASELINE+1&&Number(m[2]??m[1])>=head;
});
function mainnetPin(info,coverageHead){
 if(info?.network_id!==0)throw Error('mainnet_identity_required');
 const v=info.validated_ledger;
 if(!['full','proposing','validating'].includes(info.server_state)||!Number.isSafeInteger(v?.seq)||v.seq<=BASELINE||!validHash(v.hash)||!Number.isFinite(v.age)||v.age<0||v.age>MAX_HEAD_AGE_SECONDS)throw Error('fresh_validated_mainnet_head_required');
 if(!completeRange(info,coverageHead??v.seq))throw Error('ledger_history_gap');
 return {head:v.seq,hash:upper(v.hash)};
}
const successfulResponse=r=>!!r&&typeof r==='object'&&!r.error&&(r.status===undefined||r.status==='success');
async function pinnedHeader(request,pin){
 // API v2 documents both outer ledger_index/hash and the nested header.
 // Require agreement, validated+closed, and a consistent close-time proof.
 const r=await request('ledger',{ledger_hash:pin.hash,api_version:2}),l=r?.ledger;
 if(!successfulResponse(r)||r.validated!==true||r.ledger_index!==pin.head||upper(r.ledger_hash)!==pin.hash||l?.closed!==true||l.ledger_index!==pin.head||upper(l.ledger_hash)!==pin.hash||!Number.isSafeInteger(l.close_time)||l.close_time<0)throw Error('pinned_validated_ledger_mismatch');
 const closeMs=RIPPLE_EPOCH_MS+l.close_time*1000;
 if(!Number.isSafeInteger(closeMs)||l.close_time_iso!==undefined&&(typeof l.close_time_iso!=='string'||Date.parse(l.close_time_iso)!==closeMs))throw Error('pinned_ledger_time_conflict');
 return closeMs;
}
function freshTime(closeMs,clock){
 // XRPL close timestamps are rounded; tolerate up to ten seconds of future
 // rounding, but never permit an old pin to yield a purported current draft.
 if(!Number.isSafeInteger(clock)||clock-closeMs>MAX_PIN_AGE_MS||closeMs-clock>10000)throw Error('stale_validated_pin');
}
async function readBurnPlan(request,{now=Date.now}={}){
 const started=now();
 const startInfo=await request('server_info',{api_version:2});
 if(!successfulResponse(startInfo))throw Error('mainnet_server_info_failed');
 const pin=mainnetPin(startInfo.info),head=pin.head,floor=BASELINE+1,closeMs=await pinnedHeader(request,pin);
 freshTime(closeMs,now());
 async function collect(method,params,field,check){
  const items=[],markers=new Set();
  for(let i=0,marker;i<125;i++){
   const r=await request(method,{...params,...(marker===undefined?{}:{marker})});
   if(!successfulResponse(r)||r.validated!==true||!check(r)||!Array.isArray(r[field]))throw Error('incomplete_pinned_ledger_response');
   items.push(...r[field]);marker=r.marker;
   if(marker===undefined)return items;
   const key=JSON.stringify(marker);if(markers.has(key))throw Error('pagination_loop');markers.add(key);
  }
  throw Error('pagination_limit');
 }
 // account_tx API v2 uses an inclusive index range (not ledger_hash together
 // with that range). Require a hash per validated row and consistent hashes
 // per ledger, including exact agreement for any row at the pinned head.
 const history=await collect('account_tx',{account:TREASURY,ledger_index_min:floor,ledger_index_max:head,forward:true,limit:100,api_version:2},'transactions',r=>r.account===TREASURY&&r.ledger_index_min===floor&&r.ledger_index_max===head);
 const byLedger=new Map([[head,pin.hash]]);
 for(const row of history){
  if(row?.validated!==true||!Number.isSafeInteger(row.ledger_index)||row.ledger_index<floor||row.ledger_index>head||!validHash(row.ledger_hash)||row.tx_json?.ledger_index!==undefined&&row.tx_json.ledger_index!==row.ledger_index)throw Error('unverified_history_ledger_hash');
  const hash=upper(row.ledger_hash),known=byLedger.get(row.ledger_index);
  if(known!==undefined&&known!==hash)throw Error('conflicting_history_ledger_hash');
  byLedger.set(row.ledger_index,hash);
 }
 const lines=await collect('account_lines',{account:TREASURY,ledger_hash:pin.hash,ignore_default:false,limit:400,api_version:2},'lines',r=>r.account===TREASURY&&r.ledger_index===head&&upper(r.ledger_hash)===pin.hash);
 // Same endpoint must still report the expected network, a fresh head and
 // coverage. Re-read the exact header hash after the account pages. A newer
 // head is fine within the pinned age limit; a rollback/fork is not.
 const finalInfo=await request('server_info',{api_version:2});
 if(!successfulResponse(finalInfo))throw Error('mainnet_server_info_failed');
 const after=mainnetPin(finalInfo.info,head);
 if(after.head<head||after.head===head&&after.hash!==pin.hash)throw Error('mainnet_head_conflict');
 if(await pinnedHeader(request,pin)!==closeMs)throw Error('pinned_ledger_time_conflict');
 const finished=now();freshTime(closeMs,finished);
 if(!Number.isSafeInteger(started)||finished<started||finished-started>MAX_PIN_AGE_MS)throw Error('stale_validated_pin');
 return {...planBurns({head,history,lines,coverageVerified:true}),networkId:0,headHash:pin.hash,headCloseTimeMs:closeMs};
}
module.exports={planBurns,readBurnPlan,TREASURY,BASELINE,ASSETS};

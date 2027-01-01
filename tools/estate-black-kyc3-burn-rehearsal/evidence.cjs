'use strict';
// SIMULATED evidence only. No transport, XRPL SDK, wallet, or network. The
// envelope models the full pinned scanner receipt; it is not mainnet proof.
const {createHash}=require('node:crypto');
const {planBurns,TREASURY,BASELINE,ASSETS}=require('../../server/estate-black-kyc3-burn-plan');
const {value,token,sameAmount,balanceDelta}=require('../../server/estate-liquidity-ledger');
const MODE='black-kyc3-rehearsal/1',MAX_AGE_MS=45_000,MAX_PAGES=125,MAX_ROWS=12_500,MAX_FEE_DROPS=100;
const HASH=/^[A-F0-9]{64}$/,DROPS=/^(?:0|[1-9]\d{0,17})$/;
const fail=code=>{throw Error(code)};
const hash=x=>createHash('sha256').update(x).digest('hex').toUpperCase();
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const isHash=x=>typeof x==='string'&&HASH.test(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const amt=(a,s)=>({...a,value:s});
const exactAmount=a=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===3&&['currency','issuer','value'].every(k=>Object.hasOwn(a,k)&&typeof a[k]==='string');
const same=(a,b)=>{try{return exactAmount(a)&&exactAmount(b)&&sameAmount(a,b);}catch{return false;}};
const feeOk=f=>typeof f==='string'&&DROPS.test(f)&&BigInt(f)>0n&&BigInt(f)<=BigInt(MAX_FEE_DROPS);
function covers(complete,head){return typeof complete==='string'&&complete.length<=4096&&complete.split(',').some(s=>{const m=s.trim().match(/^(\d+)(?:-(\d+))?$/);return !!m&&Number(m[1])<=BASELINE+1&&Number(m[2]??m[1])>=head;});}
function collect(pages,field,check,headHash){
 if(!Array.isArray(pages)||pages.length<1||pages.length>MAX_PAGES)fail('incomplete_pinned_pages');
 let marker=null;const seen=new Set(),items=[];
 for(let i=0;i<pages.length;i++){
  const p=pages[i],r=p?.response;
  if(!p||p.headHash!==headHash||!Object.hasOwn(p,'requestedMarker')||stable(p.requestedMarker)!==stable(marker)||!r||r.validated!==true||!check(r)||!Array.isArray(r[field]))fail('incomplete_pinned_pages');
  if(r[field].length>(field==='transactions'?100:400)||items.length+r[field].length>MAX_ROWS||stable(r).length>8*1024*1024)fail('history_budget_exceeded');items.push(...r[field]);
  if(!Object.hasOwn(r,'marker')||r.marker===null){if(i!==pages.length-1)fail('unexpected_extra_page');return items;}
  if(i===pages.length-1)fail('missing_final_page');
  marker=r.marker;const k=stable(marker);if(k===undefined||k.length>2048||seen.has(k))fail('pagination_loop');seen.add(k);
 }
 fail('incomplete_pinned_pages');
}
function normalizeRow(row){
 const tx=row?.tx_json,meta=row?.meta;
 if(row?.validated!==true||!isHash(row.hash)||!uint(row.ledger_index)||row.ledger_index<=BASELINE||!tx||typeof tx!=='object'||Array.isArray(tx)||!meta||typeof meta.TransactionResult!=='string'||!/^(?:tesSUCCESS|tec[A-Z0-9_]+)$/.test(meta.TransactionResult)||!uint(meta.TransactionIndex)||!Array.isArray(meta.AffectedNodes)||tx.hash!==undefined&&tx.hash!==row.hash)fail('invalid_transaction_history');
 return {validated:true,hash:row.hash,ledger_index:row.ledger_index,tx_json:tx,meta};
}
function historyDigest(history,head){return hash(stable(history.filter(r=>r.ledger_index<=head)));}
function readEvidence(s,now){
 const h=s?.head;
 if(s?.mode!==MODE||s?.network!=='isolated-simulated-xrpl'||s.account!==TREASURY||!h||h.validated!==true||!uint(h.index)||h.index<=BASELINE||!isHash(h.hash)||!uint(h.closeMs)||!uint(now)||h.closeMs>now||now-h.closeMs>MAX_AGE_MS)fail('fresh_simulated_validated_head_required');
 if(!covers(s.completeLedgers,h.index))fail('ledger_history_gap');
 const history=collect(s.historyPages,'transactions',r=>r.account===TREASURY&&r.ledger_index_min===BASELINE+1&&r.ledger_index_max===h.index,h.hash).map(normalizeRow)
  .sort((a,b)=>a.ledger_index-b.ledger_index||a.meta.TransactionIndex-b.meta.TransactionIndex||a.hash.localeCompare(b.hash));
 const hashes=new Set(),positions=new Set();for(const r of history){const pos=`${r.ledger_index}:${r.meta.TransactionIndex}`;if(r.ledger_index>h.index||hashes.has(r.hash)||positions.has(pos))fail('duplicate_or_out_of_range_history');hashes.add(r.hash);positions.add(pos);}
 const lines=collect(s.linePages,'lines',r=>r.account===TREASURY&&r.ledger_index===h.index&&r.ledger_hash===h.hash,h.hash);
 for(const a of Object.values(ASSETS)){const matched=lines.filter(l=>l?.account===a.issuer&&l.currency===a.currency);if(matched.length!==1)fail('exact_treasury_trustline_required');for(const k of ['freeze','freeze_peer','deep_freeze','deep_freeze_peer'])if(Object.hasOwn(matched[0],k)&&typeof matched[0][k]!=='boolean')fail('malformed_trustline_flags');}
 const account=s.accountInfo,ad=account?.account_data,g=s.feeGuard;
 if(account?.validated!==true||account.ledger_index!==h.index||account.ledger_hash!==h.hash||ad?.Account!==TREASURY||!uint(ad.Sequence)||ad.Sequence<1||typeof ad.Balance!=='string'||!DROPS.test(ad.Balance)||g?.mode!==MODE||g.ledger_hash!==h.hash||typeof g.unencumberedDrops!=='string'||!DROPS.test(g.unencumberedDrops)||BigInt(g.unencumberedDrops)>BigInt(ad.Balance))fail('pinned_simulated_account_fee_evidence_required');
 const targetLines=Object.values(ASSETS).map(a=>lines.find(l=>l.account===a.issuer&&l.currency===a.currency));
 const pinDigest=hash(stable([targetLines,ad.Account,ad.Sequence,ad.Balance,g.unencumberedDrops]));
 return {head:h,history,lines,sequence:ad.Sequence,freeFeeDrops:g.unencumberedDrops,digest:historyDigest(history,h.index),pinDigest};
}
function nodeParts(w){
 const keys=w&&typeof w==='object'?Object.keys(w):[];if(keys.length!==1||!['CreatedNode','ModifiedNode','DeletedNode'].includes(keys[0]))fail('malformed_affected_node');
 const kind=keys[0],n=w[kind],f=kind==='CreatedNode'?n?.NewFields:n?.FinalFields,p=n?.PreviousFields;
 if(!n||typeof n.LedgerEntryType!=='string'||!f||typeof f!=='object'||kind==='CreatedNode'&&(Object.hasOwn(n,'FinalFields')||Object.hasOwn(n,'PreviousFields'))||kind!=='CreatedNode'&&Object.hasOwn(n,'NewFields'))fail('malformed_affected_node');return {kind,n,f,p};
}
function targetLine(f,a){return f?.Balance?.currency===a.currency&&((f.LowLimit?.issuer===TREASURY&&f.HighLimit?.issuer===a.issuer)||(f.HighLimit?.issuer===TREASURY&&f.LowLimit?.issuer===a.issuer));}
function targetEndpoint(f,a){return (f.LowLimit?.issuer===TREASURY&&f.HighLimit?.issuer===a.issuer)||(f.HighLimit?.issuer===TREASURY&&f.LowLimit?.issuer===a.issuer);}
// Reconstruct the actual trustline state from the documented zero baseline.
// Matching net totals alone is insufficient if intermediate balances conflict.
function lineDelta(w,a,running){
 const {kind,n,f,p}=nodeParts(w);if(n.LedgerEntryType!=='RippleState'||!targetEndpoint(f,a))return null;
 const currency=f.Balance?.currency;if(typeof currency!=='string'||f.LowLimit.currency!==currency||f.HighLimit.currency!==currency||p?.Balance&&p.Balance.currency!==currency)fail('malformed_target_trustline');
 if(currency!==a.currency)return null;
 const sign=f.LowLimit.issuer===TREASURY?1:-1;
 const before=kind==='CreatedNode'?value('0'):kind==='ModifiedNode'&&!p?.Balance?value(f.Balance.value).times(sign):p?.Balance?value(p.Balance.value).times(sign):null;
 const after=kind==='DeletedNode'?value('0'):value(f.Balance.value).times(sign);
 if(before===null||!before.eq(running)||after.lt(0))fail('target_balance_chain_conflict');
 return {after,delta:after.minus(before)};
}
function incomingDirect(row,a,delta){
 const t=row.tx_json;
 // No conversion/partial receipts in the rehearsal. Actual validated delta and
 // delivered amount are required; the nominal amount is never substituted.
 return t.TransactionType==='Payment'&&t.Destination===TREASURY&&typeof t.Account==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(t.Account)&&t.Account!==TREASURY&&
  !['Paths','SendMax','DeliverMin'].some(k=>Object.hasOwn(t,k))&&[0,2147483648].includes(t.Flags??0)&&
  same(t.Amount??t.DeliverMax,amt(a,delta.toFixed()))&&(!Object.hasOwn(t,'Amount')||!Object.hasOwn(t,'DeliverMax')||same(t.Amount,t.DeliverMax))&&same(row.meta.delivered_amount,amt(a,delta.toFixed()));
}
function checkHistory(e,completed){
 const state=Object.fromEntries(Object.keys(ASSETS).map(s=>[s,{running:value('0'),receipts:[]} ]));
 for(const row of e.history){
  for(const [symbol,a] of Object.entries(ASSETS)){
   const s=state[symbol],nodes=row.meta.AffectedNodes.map(w=>lineDelta(w,a,s.running)).filter(Boolean);
   if(nodes.length>1)fail('duplicate_target_trustline_delta');if(!nodes.length)continue;
   const {after,delta}=nodes[0];if(row.meta.TransactionResult!=='tesSUCCESS'&&!delta.isZero())fail('failed_transaction_target_delta');s.running=after;if(delta.isZero())continue;
   if(!balanceDelta(row,TREASURY,a).eq(delta))fail('target_delta_conflict');
   if(delta.gt(0)){if(!incomingDirect(row,a,delta))fail('unclassified_or_nondirect_credit');s.receipts.push({hash:row.hash,ledger:row.ledger_index,amount:delta.toFixed()});}
   else if(!Object.hasOwn(completed,row.hash)||completed[row.hash].symbol!==symbol||!value(completed[row.hash].amount).eq(delta.negated()))fail('unreconciled_debit');
  }
 }
 const plan=planBurns({head:e.head.index,history:e.history,lines:e.lines,coverageVerified:true,completed});
 for(const p of plan.plans){if(p.blocks.length)fail(p.blocks[0].reason);const s=state[p.symbol];if(!s.running.eq(value(p.observed))||stable(s.receipts)!==stable(p.receipts))fail('pinned_balance_or_receipt_conflict');}
 return plan;
}
function candidate(plan,symbol,claimed){
 const p=plan.plans.find(x=>x.symbol===symbol),receipts=p.receipts.filter(r=>!claimed.has(r.hash));let total=value('0');for(const r of receipts)total=total.plus(value(r.amount));
 if(!total.eq(value(p.observed)))fail('unclaimed_receipt_total_conflict');
 if(total.isZero())return null;
 // Never round a claim down or implicitly consume dust. Exact STAmount must
 // equal the entire unclaimed balance, else hold for a separate reviewed rule.
 if(!value(token(total)).eq(total)||!p.unsignedDraft||!same(p.unsignedDraft.Amount,amt(ASSETS[symbol],total.toFixed())))fail('non_exact_token_precision');
 return {symbol,amount:total.toFixed(),receipts,draft:p.unsignedDraft};
}
function intentEnvelope(candidate,e,fee){
 if(!feeOk(fee)||BigInt(fee)>BigInt(e.freeFeeDrops))fail('simulated_fee_cap_or_headroom');
 if(e.head.index>Number.MAX_SAFE_INTEGER-10)fail('unsafe_ledger_expiry');
 return {...candidate.draft,Fee:fee,Sequence:e.sequence,LastLedgerSequence:e.head.index+10};
}
function exactTx(raw,expected){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const t={...raw};if(Object.hasOwn(t,'DeliverMax')){if(Object.hasOwn(t,'Amount')&&!same(t.Amount,t.DeliverMax))return false;t.Amount=t.DeliverMax;delete t.DeliverMax;}
 // This rehearsal has no signature/blob. No extra envelope fields admitted.
 const keys=Object.keys(t);return keys.length===Object.keys(expected).length&&Object.keys(expected).every(k=>Object.hasOwn(t,k)&&(k==='Amount'?same(t[k],expected[k]):t[k]===expected[k]));
}
function otherMovement(row,a){
 for(const w of row.meta.AffectedNodes){const {kind,n,f,p}=nodeParts(w);
  if(n.LedgerEntryType==='RippleState'){
   if(targetLine(f,a))continue;
   // A direct issuer return has no second trustline to touch.
   return true;
  }else if(n.LedgerEntryType==='AccountRoot'){
   if(f.Account===TREASURY)continue;
   const before=kind==='CreatedNode'?'0':p?.Balance??f.Balance,after=kind==='DeletedNode'?'0':f.Balance;
   if(before===undefined||after===undefined||!value(before).eq(value(after)))return true;
  }else if(n.LedgerEntryType!=='DirectoryNode')return true;
 }
 return false;
}
function outgoingProof(row,intent){
 const a=ASSETS[intent.symbol],expected=JSON.parse(intent.envelope_json);
 if(!row||row.validated!==true||row.hash!==intent.sim_hash||row.ledger_index<=intent.quote_ledger||row.ledger_index>expected.LastLedgerSequence||!exactTx(row.tx_json,expected)||!feeOk(expected.Fee))fail('validated_envelope_mismatch');
 if(row.meta.TransactionResult!=='tesSUCCESS')fail('validated_failure_held');
 // Issuer return: same single trustline is reciprocal to the destination
 // issuer, and delivered amount + treasury-side actual delta must equal exact
 // claimed units. No other asset changes and only the capped XRP fee is lost.
 if(!same(row.meta.delivered_amount,expected.Amount)||!balanceDelta(row,TREASURY,a).eq(value(intent.amount).negated())||!balanceDelta(row,TREASURY,{currency:'XRP'}).eq(value(expected.Fee).negated())||otherMovement(row,a))fail('validated_delivery_or_funds_mismatch');
 return {symbol:intent.symbol,amount:intent.amount};
}
module.exports={MODE,MAX_AGE_MS,MAX_FEE_DROPS,TREASURY,BASELINE,ASSETS,stable,hash,fail,readEvidence,historyDigest,checkHistory,candidate,intentEnvelope,outgoingProof,feeOk,exactTx,same};

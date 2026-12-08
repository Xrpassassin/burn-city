'use strict';
const {isValidClassicAddress}=require('xrpl');
const {isBlackholedInfo}=require('../client/js/goldlock.js');
const {asUnits,textUnits,flowDelta,exhausted}=require('./wallet-city-expansion');
const validHash=/^[a-f\d]{64}$/i;
function burnReceipts(rows,asset,first,last){
 const [issuer,currency]=asset,seen=new Set(),receipts=[];
 for(const row of rows){
  const t=row?.tx_json||row?.tx,m=row?.meta,h=row?.hash||t?.hash,ledger=row?.ledger_index??t?.ledger_index,d=m?.delivered_amount??m?.DeliveredAmount;
  if(row?.validated!==true||m?.TransactionResult!=='tesSUCCESS'||!validHash.test(h||'')||!Number.isSafeInteger(ledger)||ledger<first||ledger>last||
    t?.TransactionType!=='Payment'||!isValidClassicAddress(t.Account)||t.Account===issuer||t.Destination!==issuer||
    d?.issuer!==issuer||d.currency!==currency||(t.Paths!=null&&(!Array.isArray(t.Paths)||t.Paths.length))||
    (t.SendMax!=null&&(t.SendMax?.issuer!==issuer||t.SendMax?.currency!==currency)))continue;
  const receipt=h.toUpperCase(),q=asUnits(d.value);if(!q||q<0n||-flowDelta(m,t.Account,asset)!==q||seen.has(receipt))continue;
  seen.add(receipt);
  const index=m.TransactionIndex;
  receipts.push({wallet:t.Account,amount:textUnits(q),receipt,ledger,index:Number.isSafeInteger(index)?index:null,exhausted:exhausted(m,t.Account,asset,q)});
 }
 return receipts;
}
function sumBurns(rows,asset,first,last,limit=14){
 const burners=new Map();
 for(const {wallet,amount,receipt,ledger,index,exhausted:wasLast} of burnReceipts(rows,asset,first,last)){
  const v=burners.get(wallet)||{wallet,total:0n,count:0,receipt};
  if(index!==null&&wasLast&&(!v.exhausted||ledger>v.exhausted.ledger||ledger===v.exhausted.ledger&&index>v.exhausted.index))
   v.exhausted={ledger,index,receipt};
  const [whole,fraction='']=amount.split('.');
  v.count++;v.total+=BigInt(whole+fraction.padEnd(120,'0'));burners.set(wallet,v);
 }
 return [...burners.values()].sort((a,b)=>a.total===b.total?a.wallet.localeCompare(b.wallet):a.total>b.total?-1:1)
  .slice(0,limit).map(({total,...v})=>({...v,amount:textUnits(total)}));
}
function poolQuote(result,tip,[issuer,currency]){
 const a=result?.amm;
 if(result?.validated!==true||result.ledger_index!==tip.index||!a||a.asset_frozen||a.asset2_frozen||a.asset_frozen||a.asset2_frozen||!isValidClassicAddress(a.account))return null;
 const [x,t]=typeof a.amount==='string'?[a.amount,a.amount2]:[a.amount2,a.amount];
 if(!/^\d{1,18}$/.test(x||'')||t?.issuer!==issuer||t.currency!==currency||typeof t.value!=='string')return null;
 const reserveX=Number(x)/1e6,reserveToken=Number(t.value), price=reserveX/reserveToken;
 if(!Number.isFinite(price)||price<=0||reserveX<=0||!Number.isFinite(reserveToken)||reserveToken<=0)return null;
 return {ledger:tip.index,pool:a.account,xrp_reserve:String(reserveX),xrp_per_token:String(price)};
}
async function collectBurns({tip,get,first,markets,assets,quoteResults=new Map(),timeBudget=41000,evidence}){
 const deadline=Date.now()+timeBudget;
 let start=first;
 // Use a pinned older validated ledger. If unavailable, use the same 24-hour window as the flow report.
 try{
  const index=tip.index-675000,old=index>0?await get('ledger',{ledger_index:index}):null;
  if(old?.validated===true&&old.ledger_index===index&&Number.isSafeInteger(old.ledger?.close_time)&&tip.time-old.ledger.close_time>=27*86400&&tip.time-old.ledger.close_time<=38*86400)start=index;
 }catch{}
 const found=new Map();
 for(const [market,asset] of Object.entries(assets)){
  if(Date.now()>deadline)break;
  if(!Object.hasOwn(markets,market))continue;
  const [issuer,currency]=asset;
  try{
   const info=await get('account_info',{account:issuer,signer_lists:true,ledger_index:tip.index});
   if(info?.validated!==true||info.ledger_index!==tip.index||info.account_data?.Account!==issuer||info.account_data.AMMID||!isBlackholedInfo(info))continue;
   const p={account:issuer,ledger_index_min:start,ledger_index_max:tip.index,limit:120,forward:false,api_version:2,tx_type:'Payment'},rows=[];
   let complete=false;
   for(let i=0;i<6&&Date.now()<deadline;i++){
    const r=await get('account_tx',p);
    if(!Array.isArray(r?.transactions)||!Number.isSafeInteger(r.ledger_index_min)||r.ledger_index_min>start||
      !Number.isSafeInteger(r.ledger_index_max)||r.ledger_index_max<tip.index)break;
    rows.push(...r.transactions);
    if(!r.marker){complete=true;break;}
    p.marker=r.marker;
   }
   if(!complete&&!rows.length)continue;
   let quote=null;
   try{
    const q=quoteResults.get(market)||await get('amm_info',{asset:{currency:'XRP'},asset2:{issuer,currency},ledger_index:tip.index});
    quote=poolQuote(q,tip,asset);
   }catch{}
   const scanned=rows.reduce((low,row)=>{
    const ledger=row?.ledger_index??row?.tx_json?.ledger_index??row?.tx?.ledger_index;
    return Number.isSafeInteger(ledger)&&ledger>=start&&ledger<=tip.index?Math.min(low,ledger):low;
   },tip.index);
   // The leaderboard is presentation, not proof that every other wallet did not burn.
   const burns=sumBurns(rows,asset,start,tip.index,evidence?Infinity:14);
   if(evidence)evidence.set(market,new Map(burns.map(({wallet,...proof})=>[wallet,proof])));
   found.set(market,{first:start,last:tip.index,scanned_from:complete?start:scanned,complete,quote,burners:burns.slice(0,14)});
  }catch{}
 }
 return found;
}
function markExitBurns(rows,evidence,prior=[]) {
 const remembered=new Map((prior||[]).filter(s=>s.verified_burn).map(s=>[s.wallet,s.verified_burn]));
 return rows.flatMap(s=>{
  const burn=evidence?.get(s.wallet)||s.verified_burn||remembered.get(s.wallet);
  const b=burn?.exhausted;
  if(b&&(b.ledger>s.ledger||b.ledger===s.ledger&&b.index>=s.index))return [];
  return [burn?{...s,verified_burn:burn}:s];
 });
}
module.exports={collectBurns,sumBurns,poolQuote,burnReceipts,markExitBurns};

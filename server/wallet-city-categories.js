'use strict';
const {asUnits,textUnits,flowDelta}=require('./wallet-city-expansion');

const abs=n=>n<0n?-n:n;
const cmp=(a,b)=>a>b?-1:a<b?1:0;
const drops=n=>(n<0n?'-':'')+textDrops(abs(n));
function textDrops(n){return String(n/1000000n)+(n%1000000n?'.'+String(n%1000000n).padStart(6,'0').replace(/0+$/,''):'');}
const cap=(list,measure,n=10)=>list.sort((a,b)=>cmp(measure(a),measure(b))||a.wallet.localeCompare(b.wallet)).slice(0,n);
const SHA=/^[A-Fa-f\d]{64}$/;
// A successful AMMDeposit for this exact pair is evidence of contributing liquidity,
// not of what the wallet owns now. Withdrawals never make an LP badge.
function isPoolDeposit(t,m,pool,[issuer,currency]){
 if(t?.TransactionType!=='AMMDeposit'||!pool)return false;
 const pair=[t.Asset,t.Asset2];
 if(!pair.some(a=>a?.currency==='XRP'&&!a.issuer)||!pair.some(a=>a?.issuer===issuer&&a.currency===currency))return false;
 return (m.AffectedNodes||[]).some(w=>{
  const n=w.ModifiedNode||w.CreatedNode;
  if(!n)return false;
  const f=n.FinalFields||n.NewFields||{};
  if(n.LedgerEntryType==='AMM'&&f.Account===pool)return true;
  if(n.LedgerEntryType!=='AccountRoot'||f.Account!==pool)return false;
  const prev=n.PreviousFields?.Balance;
  return /^\d+$/.test(prev||'')&&/^\d+$/.test(f.Balance||'')&&BigInt(f.Balance)>BigInt(prev);
 })||flowDelta(m,pool,[issuer,currency])>0n;
}
function chronology(a,b){return a.ledger-b.ledger||a.index-b.index;}
function summarizeActors(swaps,deposits){
 const by=new Map();
 for(const s of swaps){
  const record=by.get(s.wallet)||{wallet:s.wallet,buys:0,sells:0,sold:0n,turnover:0n,rows:[],last:s,bigSale:null};
  record.turnover+=s.drops;
  if(chronology(s,record.last)>=0)record.last=s;
  if(s.side==='Buy')record.buys++;
  else{record.sells++;record.sold+=s.drops;if(!record.bigSale||s.drops>record.bigSale.drops)record.bigSale=s;}
  record.rows.push(s);by.set(s.wallet,record);
 }
 const sellers=cap([...by.values()].filter(r=>r.sells),r=>r.sold).map(r=>({wallet:r.wallet,count:r.sells,xrp:drops(r.sold),receipt:r.bigSale.hash}));
 const active=cap([...by.values()].filter(r=>r.buys+r.sells>=3),r=>r.turnover).map(r=>({wallet:r.wallet,buys:r.buys,sells:r.sells,xrp:drops(r.turnover),receipt:r.last.hash}));
 const lp=new Map();
 for(const s of deposits){
  const r=lp.get(s.wallet)||{wallet:s.wallet,count:0,recent:s};
  r.count++;if(chronology(s,r.recent)>=0)r.recent=s;
  lp.set(s.wallet,r);
 }
 const providers=cap([...lp.values()],r=>r.count).map(r=>({wallet:r.wallet,count:r.count,receipt:r.recent.hash}));
 const results=[];
 for(const {wallet,rows} of by.values()){
  // Do not invent ordering if the ledger or transaction position is missing or ambiguous.
  if(rows.some(r=>!Number.isSafeInteger(r.ledger)||r.ledger<1||!Number.isSafeInteger(r.index)||r.index<0||
     !SHA.test(r.hash)||typeof r.fee!=='bigint'||r.fee<0n))continue;
  rows.sort(chronology);
  if(rows.some((r,i)=>i&&chronology(r,rows[i-1])===0))continue;
  let matched=0n,unmatched=0n,cost=0n,proceeds=0n,last=null,j=0;
  const lots=[];
  for(const r of rows){
   const q=asUnits(r.token);
   if(q===null||q<=0n)continue;
   if(r.side==='Buy'){lots.push({units:q,cost:r.drops+r.fee});continue;}
   let left=q,taken=0n;
   while(left>0n&&j<lots.length){
    const l=lots[j],part=l.units<left?l.units:left,c=part===l.units?l.cost:l.cost*part/l.units;
    left-=part;taken+=part;l.units-=part;l.cost-=c;cost+=c;
    if(!l.units)j++;
   }
   if(taken){matched+=taken;proceeds+=(r.drops-r.fee)*taken/q;last=r;}
   unmatched+=left;
  }
  if(matched&&last)results.push({wallet,matched:textUnits(matched),unmatched:textUnits(unmatched),cost:drops(cost),proceeds:drops(proceeds),pnl:drops(proceeds-cost),n:proceeds-cost,receipt:last.hash});
 }
 const take=sign=>cap(results.filter(r=>sign*r.n>0n),r=>sign*r.n,6).map(({n,...r})=>r);
 return {providers,sellers,active,gains:take(1n),losses:take(-1n)};
}
// A secondary issued-token pair can show exact executions without pretending
// its quote currency is XRP or calculating cross-asset P&L.
function tokenPairSwaps(rows,pool,base,quote,cutoff,close,limit=4){
 const {isValidClassicAddress}=require('xrpl');
 const seen=new Set(),items=[];
 for(const r of rows){
  const t=r?.tx_json||r?.tx,m=r?.meta,hash=(r?.hash||t?.hash||'').toUpperCase(),a=t?.Account;
  if(r?.validated!==true||!SHA.test(hash)||seen.has(hash)||m?.TransactionResult!=='tesSUCCESS'||!Array.isArray(m.AffectedNodes)||
   !Number.isSafeInteger(t?.date)||t.date<cutoff||t.date>close||!['Payment','OfferCreate'].includes(t.TransactionType)||
   !isValidClassicAddress(a)||[pool,base[0],quote[0]].includes(a))continue;
  seen.add(hash);
  const x=flowDelta(m,a,base),y=flowDelta(m,a,quote),px=flowDelta(m,pool,base),py=flowDelta(m,pool,quote);
  if(!x||!y||x+px||y+py||(x>0n)===(y>0n))continue;
  items.push({side:x>0n?'Buy':'Sell',wallet:a,token:textUnits(x),quoted:textUnits(y),hash,at:new Date((t.date+946684800)*1000).toISOString(),size:abs(y)});
 }
 return ['Buy','Sell'].flatMap(side=>cap(items.filter(t=>t.side===side),t=>t.size,limit).map(({size,...t})=>t));
}
module.exports={isPoolDeposit,summarizeActors,tokenPairSwaps};

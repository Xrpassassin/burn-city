'use strict';
const {HOSTS,rpc,safeTip,payment,discoverPool}=require('./wallet-city-refresh');
const {tokenPairSwaps}=require('./wallet-city-categories');
const {PROJECT_QUOTES}=require('./wallet-city-roster');
const {EXCHANGES}=require('./wallet-city-trails');
const EPOCH=946684800, WEEK=7*86400;
const date=v=>new Date((v+EPOCH)*1000).toISOString();
const receipt=h=>'https://xrpscan.com/tx/'+h;
const abs=s=>s.replace(/^-/,'');
async function scanEcoMoves(wallet,market,asset,{query=rpc,hosts=HOSTS,pages=3,signal=AbortSignal.timeout(15000),quote}={}){
 let tip,host;
 for(const h of hosts){try{tip=safeTip(await query('ledger',{ledger_index:'validated'},h,signal));host=h;break;}catch{}}
 if(!tip)throw Error('eco_flow_tip');
 const start=tip.time-WEEK;
 const params={account:wallet,ledger_index_min:-1,ledger_index_max:tip.index,limit:120,forward:false};
 const movements=[],seen=new Set(),cursors=new Set(),items=[];let complete=false,oldest=null,scanned=0;
 for(let i=0;i<pages&&!signal.aborted;i++){
  let page;
  try{page=await query('account_tx',params,host,signal);}catch{break;}
  if(page?.account!==wallet||page.validated!==true||page.ledger_index_max!==tip.index||
   !Array.isArray(page.transactions)||page.transactions.length>120)throw Error('eco_flow_page');
  scanned++;
  for(const row of page.transactions){
   const t=row?.tx_json||row?.tx, li=row?.ledger_index??t?.ledger_index;
   if(row?.validated!==true||!Number.isSafeInteger(li)||li<1||li>tip.index||!Number.isSafeInteger(t?.date)||t.date<0||t.date>tip.time)continue;
   oldest=oldest===null?t.date:Math.min(oldest,t.date);
   if(t.date<start)continue;
   items.push(row);
   const p=payment(row,asset);
   if(!p||seen.has(p.hash)||p.from!==wallet&&p.to!==wallet)continue;
   seen.add(p.hash);
   movements.push({market,kind:p.kind,source:p.from,destination:p.to,amount:p.amount,unit:p.unit==='TOKEN'?market:p.unit,
    time:date(p.date),receipt:receipt(p.hash),
    detail:(p.tag==null?'':'Destination tag '+p.tag+' · ')+(p.unit==='XRP'?'Direct XRP payment; purpose and source of funds not inferred.':'Direct token payment.')});
  }
  if(oldest!==null&&oldest<start||page.marker==null){complete=true;break;}
  const cursor=JSON.stringify(page.marker);if(!cursor||cursor.length>1024||cursors.has(cursor))break;cursors.add(cursor);params.marker=page.marker;
 }
 if(!scanned)throw Error('eco_flow_empty');
 const [issuer,currency]=asset;
 let pair=null,swaps=[];
 // Require an exact validated pool before drawing trade counterparties.
 for(const q of [null,quote].filter((v,i)=>i===0||v)){
  try{
   const qAsset=q?{issuer:q.asset[0],currency:q.asset[1]}:{currency:'XRP'};
   const a=await query('amm_info',{asset:{issuer,currency},asset2:qAsset,ledger_index:tip.index},host,signal);
   const {amm}=a,assets=[amm?.amount,amm?.amount2],has=(i,c)=>assets.some(v=>v?.issuer===i&&v.currency===c);
   if(a.validated!==true||a.ledger_index!==tip.index||!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(amm?.account||'')||
    !has(issuer,currency)||!(q?has(q.asset[0],q.asset[1]):assets.some(v=>typeof v==='string'&&/^\d+$/.test(v))))continue;
   const pool=amm.account;
   const txs=q?tokenPairSwaps(items,pool,asset,q.asset,start,tip.time,360):discoverPool(items,pool,asset,start,tip.time,undefined,true).clean_swaps;
   pair={pool,quote:q?.name||'XRP'};swaps=txs.filter(e=>e.wallet===wallet);break;
  }catch{}
 }
 for(const s of swaps){
  const buy=s.side==='Buy',pool=pair.pool,quoteAsset=pair.quote;
  const common={market,time:s.at,receipt:receipt(s.hash),detail:'Clean two-sided '+market+'/'+quoteAsset+' AMM execution'};
  movements.push({...common,kind:buy?'AMM buy':'AMM sell',unit:market,amount:abs(s.token),source:buy?pool:wallet,destination:buy?wallet:pool});
  movements.push({...common,kind:quoteAsset==='XRP'?(buy?'XRP buy cost':'XRP sale receipt'):'Trade quote',
   unit:quoteAsset,amount:abs(s.xrp??s.quoted),source:buy?wallet:pool,destination:buy?pool:wallet});
 }
 const endpoints=new Set(movements.flatMap(r=>[r.source,r.destination]));
 return {wallet,market,issuer,currency,ledger:tip.index,as_of:date(tip.time),window_start:date(start),
  reached_boundary:complete,transactions:items.length,pair,movements,
  exchanges:Object.fromEntries(Object.entries(EXCHANGES).filter(([a])=>endpoints.has(a)))};
}
function ecoQuote(market,pinned){
 const name=Object.hasOwn(PROJECT_QUOTES,market)?PROJECT_QUOTES[market]:null;
 return name&&pinned[name]?{name,asset:pinned[name]}:null;
}
module.exports={scanEcoMoves,ecoQuote};

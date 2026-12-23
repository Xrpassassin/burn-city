'use strict';
const {rpc,HOSTS,safeTip,discoverPool,remainsExited,payment}=require('./wallet-city-refresh');
const {poolQuote,collectBurns,markExitBurns}=require('./wallet-city-burns');
const {asUnits}=require('./wallet-city-expansion');
const EPOCH=946684800;
const time=t=>new Date((t+EPOCH)*1000).toISOString();
const hash=/^[\dA-F]{64}$/i;
async function scan(get,account,first,last,pages=2){
 const rows=[],seen=new Set();let marker;
 for(let i=0;i<pages;i++){
  const r=await get('account_tx',{account,ledger_index_min:first,ledger_index_max:last,limit:120,forward:false,api_version:2,...(marker&&{marker})});
  if(r?.account!==account||r.validated!==true||!Array.isArray(r.transactions)||r.transactions.length>120||!Number.isSafeInteger(r.ledger_index_min)||r.ledger_index_min>first||
    !Number.isSafeInteger(r.ledger_index_max)||r.ledger_index_max<last||r.transactions.some(x=>x.validated!==true||
      !hash.test(x.hash||x.tx?.hash||x.tx_json?.hash||'')||!Number.isSafeInteger(x.ledger_index??x.tx?.ledger_index??x.tx_json?.ledger_index)||
      (x.ledger_index??x.tx?.ledger_index??x.tx_json?.ledger_index)<first||(x.ledger_index??x.tx?.ledger_index??x.tx_json?.ledger_index)>last))throw Error('lifecycle_history');
  rows.push(...r.transactions);
  if(!r.marker)return {rows,complete:true};
  marker=r.marker;
  const key=JSON.stringify(marker);if(seen.has(key))throw Error('lifecycle_marker');seen.add(key);
 }
 return {rows,complete:false};
}
async function zeroBalance(get,wallet,[issuer,currency],ledger){
 const r=await get('account_lines',{account:wallet,peer:issuer,ledger_index:ledger,limit:400});
 if(r?.account!==wallet||r.validated!==true||r.ledger_index!==ledger||r.marker||!Array.isArray(r.lines)||r.lines.length>400)return false;
 const matches=r.lines.filter(l=>l.currency===currency&&l.account===issuer);
 return matches.length===0||matches.length===1&&typeof matches[0].balance==='string'&&/^-?0+(?:\.0+)?(?:e[+-]?\d+)?$/i.test(matches[0].balance)&&asUnits(matches[0].balance)===0n;
}
async function fetchLifecycle(asset,{get,signal=AbortSignal.timeout(20000)}={}){
 get=get||((method,params)=>rpc(method,params,HOSTS[0],signal));
 const id=[asset.issuer,asset.currency],tip=safeTip(await get('ledger',{ledger_index:'validated'}));
 // Exact bounds are displayed. Do not describe a fixed ledger count as a guaranteed time span.
 const first=Math.max(1,tip.index-24000);
 const am=await get('amm_info',{asset:{currency:'XRP'},asset2:{issuer:id[0],currency:id[1]},ledger_index:tip.index}).catch(()=>null);
 const quote=poolQuote(am,tip,id),pool=quote?.pool;
 const evidence=new Map();
 const burnerPromise=collectBurns({get,tip,first,markets:{market:true},assets:{market:id},quoteResults:am?new Map([['market',am]]):new Map(),timeBudget:12000,evidence});
 let complete=false;
 const wallets=[],movements=[];
 if(pool)try{
  const h=await scan(get,pool,first,tip.index);
  complete=h.complete;
  const {exitSales}=discoverPool(h.rows,pool,id,0,tip.time);
  const selected=exitSales.sort((a,b)=>b.ledger-a.ledger||b.index-a.index).slice(0,6);
  const verify=async sale=>{
   try{
    const [atZero,history]=await Promise.all([zeroBalance(get,sale.wallet,id,tip.index),scan(get,sale.wallet,sale.ledger,tip.index)]);
    if(!atZero||!remainsExited(sale,history,id,tip.index))return;
    const {drops,fee,side,...row}=sale;wallets.push(row);
    const follows=history.rows.map(r=>payment(r,id)).filter(e=>e&&e.unit==='XRP'&&e.from===sale.wallet&&e.to!==pool&&
      (e.ledger>sale.ledger||e.ledger===sale.ledger&&e.index>sale.index)).sort((a,b)=>a.ledger-b.ledger||a.index-b.index).slice(0,4);
    for(const e of follows)movements.push({wallet:sale.wallet,to:e.to,xrp:e.amount,hash:e.hash,at:time(e.date)});
   }catch{}
  };
  for(let i=0;i<selected.length;i+=2)await Promise.all(selected.slice(i,i+2).map(verify));
 }catch{}
 const burns=(await burnerPromise).get('market')||null;
 const exits=markExitBurns(wallets,evidence.get('market'));
 const verified=new Set(exits.map(s=>s.wallet));
 return {ledger:tip.index,first_ledger:first,as_of:time(tip.time),pool_history_complete:complete,pool_available:!!pool,
  graveyard:{ledger:tip.index,as_of:time(tip.time),wallets:exits.sort((a,b)=>b.ledger-a.ledger||b.index-a.index),quote},
  movements:movements.filter(row=>verified.has(row.wallet)).sort((a,b)=>a.at.localeCompare(b.at)||a.hash.localeCompare(b.hash)),burn_scope:burns};
}
module.exports={fetchLifecycle,scan,zeroBalance};

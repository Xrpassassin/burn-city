'use strict';
const crypto=require('node:crypto');
const {isValidClassicAddress:address}=require('xrpl');
const {MARKET_ASSETS,enabled}=require('./wallet-city-refresh');
const {approvedExtras,priorityKeys}=require('./wallet-city-roster');
const {readHolders,getIndex}=require('./wallet-city-top');
const {readCache}=require('./read-cache');
const XrplTo=require('./xrplto');
const {scanEcoMoves,ecoQuote}=require('./wallet-city-eco-moves');
const LIMIT=50, HOUR=3600000, TTL=HOUR, STALE=24*HOUR;
function readTraders(d,asset){
 const exact=asset.issuer+'_'+asset.currency;
 const hash=crypto.createHash('md5').update(exact).digest('hex');
 if(d?.success!==true||![exact,hash].includes(d.tokenId)||d.interval!=='7d'||d.sortBy!=='volume'||d.offset!==0||
  !Number.isSafeInteger(d.total)||d.total<0||!Array.isArray(d.traders)||d.traders.length!==Math.min(d.total,LIMIT)||d.count!==d.traders.length)throw Error('eco_traders');
 let last=Infinity;const seen=new Set();
 return {total:d.total,rows:d.traders.map((r,i)=>{
  if(!address(r?.address||'')||seen.has(r.address)||typeof r.volume!=='number'||!Number.isFinite(r.volume)||r.volume<=0||r.volume>last||
    !Number.isSafeInteger(r.trades)||r.trades<1)throw Error('eco_trader_row');
  last=r.volume;seen.add(r.address);return {address:r.address,rank:i+1,volume_xrp:r.volume,trades:r.trades};
 })};
}
function createEcoRanks({env=process.env,holders,request=XrplTo.request,moves=scanEcoMoves,now=Date.now}={}){
 const extras=approvedExtras(env,MARKET_ASSETS), pinned={...MARKET_ASSETS,...extras};
 const names=priorityKeys(extras).filter(m=>Object.hasOwn(pinned,m));
 const allowed=new Set(names),cache=new Map(),pending=new Map(),attempts=new Map(),flowPending=new Map(),flowCache=readCache(12,768*1024);
 let lastFlow=-Infinity;
 const fmt=(entry)=>[200,{...entry.value,fetched_at:new Date(entry.at).toISOString(),stale:now()-entry.at>=TTL}];
 return async function rank(q,{district=false}={}){
  if(!enabled(env)||env.WALLET_CITY_ECO_RANKS==='0')return [404,{error:'not_found'}];
  const market=q.get('market'),view=q.get('view');
  if((!allowed.has(market)&&!(district&&view==='traders'&&Object.hasOwn(pinned,market)))||!['holders','traders','flows'].includes(view))return [400,{error:'eco_rank_query'}];
  const [issuer,currency]=pinned[market],asset={market,issuer,currency};
  if(view==='flows'){
   const wallet=q.get('wallet'),at=now(),local=holders?.top?.(market);
   const liveLocal=local?.issuer===issuer&&local.currency===currency&&at-Date.parse(local.as_of)<12*HOUR;
   const ranked=address(wallet||'')&&(liveLocal&&local.rows.some(r=>r.address===wallet)||['holders','traders'].some(v=>{
    const c=cache.get(market+'|'+v);return c&&at-c.at<STALE&&c.value.rows.some(r=>r.address===wallet);
   }));
   if(!ranked)return [404,{error:'eco_flow_unknown'}];
   const key=market+'|'+wallet,old=flowCache.get(key);
   if(old&&at-old.at<90000)return [200,old.value];
   if(flowPending.has(key))return flowPending.get(key);
   if(flowPending.size>=2||at-lastFlow<1500)return [429,{error:'eco_flow_busy'}];
   lastFlow=at;
   const work=Promise.resolve().then(()=>moves(wallet,market,[issuer,currency],{quote:ecoQuote(market,pinned)})).then(value=>{
    flowCache.set(key,{at:now(),value});
    return [200,value];
   },()=>[503,{error:'eco_flow_unavailable'}]).finally(()=>flowPending.delete(key));
   flowPending.set(key,work);return work;
  }
  if(view==='holders'){
   const local=holders?.top?.(market);
   const age=now()-Date.parse(local?.as_of);
   if(local?.issuer===issuer&&local.currency===currency&&age>=-60000&&age<12*HOUR)
    return [200,{...asset,...local,source:'validated_ledger',stale:false}];
  }
  const key=market+'|'+view,at=now(),old=cache.get(key);
  if(old&&at-old.at<TTL)return fmt(old);
  if(pending.has(key))return pending.get(key);
  const retry=()=>old&&at-old.at<STALE?fmt(old):[503,{error:'eco_ranking_unavailable'}];
  if(at-(attempts.get(key)??-Infinity)<30000)return retry();
  if(pending.size>=2)return old&&at-old.at<STALE?fmt(old):[429,{error:'eco_ranking_busy'}];
  attempts.set(key,at);
  const id=encodeURIComponent(issuer+'_'+currency),path=view==='holders'?'holders/list/'+id+'?offset=0&limit=50&sort=balance&order=desc':
    'traders/token-traders/'+id+'?interval=7d&sortBy=volume&limit=50&offset=0';
  const work=getIndex(path,request).then(d=>{
    const value={...asset,...(view==='holders'?readHolders(d,asset):readTraders(d,asset)),source:'xrpl.to'};
    const entry={value,at:now()};cache.set(key,entry);return fmt(entry);
  }).catch(retry).finally(()=>pending.delete(key));
  pending.set(key,work);return work;
 };
}
module.exports={createEcoRanks,readTraders};

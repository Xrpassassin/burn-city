'use strict';
const {isValidClassicAddress:address}=require('xrpl');
const {readCache}=require('./read-cache');
const {MARKET_ASSETS,HOSTS,rpc,safeTip,enabled}=require('./wallet-city-refresh');
const {approvedExtras}=require('./wallet-city-roster');
const {EXCHANGES}=require('./wallet-city-trails');
const {buildWalletPnl}=require('./wallet-city-pnl');
const {getIndex}=require('./wallet-city-top');
const {readTraders}=require('./wallet-city-eco-ranks');
const Launchpad=require('./launchpad'),XrplTo=require('./xrplto');
const MAX=8, TTL=10*60*1000;
const exact=(v,issuer,currency)=>v?.issuer===issuer&&v?.currency===currency;
const num=v=>v!=null&&typeof v!=='boolean'&&String(v).trim()!==''&&Number.isFinite(+v)?+v:null;
const sort=(rows,metric)=>rows.filter(r=>num(r[metric])!==null)
 .sort((a,b)=>+b[metric]-+a[metric]||a.address.localeCompare(b.address));
function marks(results,issuer,currency){
 const rows=results.flatMap(d=>{
  const t=d?.tokens?.find(r=>exact(r,issuer,currency));
  if(!t?.reconciled||d.history_clean===false)return [];
  const row={address:d.wallet};
  // No zero substitutes for missing basis, truncated realized history, or missing mark.
  if(d.complete_history&&+t.unmatched_sale_units===0&&num(t.realized_xrp)!==null)row.realized_xrp=t.realized_xrp;
  if(d.balances_verified&&+t.unknown_held_units===0&&+t.known_held_units>0&&num(t.unrealized_xrp)!==null)row.unrealized_xrp=t.unrealized_xrp;
  return [row];
 });
 return {realized:sort(rows,'realized_xrp').map(({address,realized_xrp})=>({address,realized_xrp})),
  unrealized:sort(rows,'unrealized_xrp').map(({address,unrealized_xrp})=>({address,unrealized_xrp}))};
}
function createDistrictRanks({env=process.env,now=Date.now,query=rpc,build=buildWalletPnl,launches=Launchpad.walletRankLaunches,request=XrplTo.request}={}){
 const cache=readCache(12,128*1024),pins={...MARKET_ASSETS,...approvedExtras(env,MARKET_ASSETS)};
 let inFlight=null,last=-Infinity;
 return async (market,report,ecoRanks,holders)=>{
  if(!enabled(env)||env.WALLET_CITY_PNL==='0'||env.WALLET_CITY_DISTRICT_RANKS==='0')return [404,{error:'not_found'}];
  const launch=typeof market==='string'&&market.startsWith('launch:')?launches().find(t=>'launch:'+t.id===market):null;
  if(!Object.hasOwn(pins,market)&&!launch)return [400,{error:'district_rank_market'}];
  const [issuer,currency]=launch?[launch.issuer,launch.currency]:pins[market];
  const localMarket=launch?Object.keys(pins).find(k=>pins[k][0]===issuer&&pins[k][1]===currency):market;
  const cacheKey=launch?market+'|'+launch.status:market,at=now(),old=cache.get(cacheKey);
  if(old&&at-old.at<TTL)return [200,old.data];
  if(inFlight?.key===cacheKey)return inFlight.work;
  if(inFlight||at-last<15000)return [429,{error:'district_rank_busy'}];
  last=at;
  const work=(async()=>{
   const d=report?.markets?.[localMarket], scope=d?.swap_scope||d?.pair_scope;
   const skip=new Set([issuer,scope?.pool,d?.pool,...Object.keys(EXCHANGES)]);
   const valid=a=>address(a||'')&&!skip.has(a);
   let volume=[],volume_scope='unavailable',volume_as_of=null,volume_stale=false;
   try{
    const [code,v]=launch?
     [200,{issuer,currency,...readTraders(await getIndex('traders/token-traders/'+encodeURIComponent(launch.id)+'?interval=7d&sortBy=volume&limit=50&offset=0',request),{issuer,currency}),fetched_at:new Date(now()).toISOString()}]:
     await ecoRanks(new URLSearchParams({market,view:'traders'}),{district:true});
    if(code===200&&exact(v,issuer,currency)&&Array.isArray(v.rows)){
     volume=v.rows.slice(0,50).filter(r=>valid(r.address)&&num(r.volume_xrp)>0).map(({address,volume_xrp})=>({address,volume_xrp}));
     volume_scope='indexed_7d';volume_as_of=v.fetched_at;volume_stale=v.stale===true;
    }
   }catch{}
   if(volume_scope==='unavailable'&&exact(d,issuer,currency)){
    const rows=(d.leaders||[]).filter(r=>valid(r.key)&&!['Pool','Issuer','Exchange'].includes(r.role)&&num(r.turnover_xrp)>0);
    volume=sort(rows.slice(0,100).map(r=>({address:r.key,volume_xrp:r.turnover_xrp})),'volume_xrp').slice(0,50);
    if(volume.length){volume_scope='observed_snapshot';volume_as_of=scope?.as_of||report.as_of;}
   }
   const hs=localMarket?holders?.top?.(localMarket):null;
   const topHolders=exact(hs,issuer,currency)?hs.rows.map(r=>r.address).filter(valid):[];
   const fallback=exact(d,issuer,currency)?(d.leaders||[]).filter(r=>valid(r.key)&&!['Pool','Issuer','Exchange'].includes(r.role)).map(r=>r.key):[];
   const candidates=launch?.status==='CURVE'?[]:[...new Set([...volume.slice(0,5).map(r=>r.address),...topHolders.slice(0,3),...volume.map(r=>r.address),...topHolders,...fallback])].slice(0,MAX);
   const signal=AbortSignal.timeout(13000); let tip,host;
   if(candidates.length)for(const h of HOSTS){
    if(signal.aborted)break;
    try{tip=safeTip(await query('ledger',{ledger_index:'validated'},h,signal));host=h;break;}catch{}
   }
   const scans=[];const issue={issuer,currency};
   let next=0;
   if(tip)await Promise.all([0,1].map(async()=>{
    while(next<candidates.length&&!signal.aborted){
     const wallet=candidates[next++];
     try{const r=await build(wallet,{query,signal,pinned:{tip,host},focusIssue:issue,maxPages:4,quotes:1});
      if(r.wallet===wallet&&r.ledger===tip.index)scans.push(r);
     }catch{}
    }
   }));
   const data={market,issuer,currency,...(launch&&{launch_status:launch.status}),volume,volume_scope,volume_as_of,volume_stale,volume_first_ledger:volume_scope==='observed_snapshot'?(scope?.first_ledger??d?.first_ledger??null):null,
    volume_last_ledger:volume_scope==='observed_snapshot'?(scope?.last_ledger??d?.last_ledger??null):null,ledger:tip?.index??null,
    considered:candidates.length,checked:scans.length,...marks(scans,issuer,currency)};
   cache.set(cacheKey,{at:now(),data});return [200,data];
  })().finally(()=>{inFlight=null;});
  inFlight={key:cacheKey,work};return work;
 };
}
function districtRankMarkets(env){
 if(!enabled(env)||env.WALLET_CITY_PNL==='0'||env.WALLET_CITY_DISTRICT_RANKS==='0')return {};
 return Object.fromEntries(Object.entries({...MARKET_ASSETS,...approvedExtras(env,MARKET_ASSETS)}).map(([name,[issuer,currency]])=>[name,{issuer,currency}]));
}
module.exports={createDistrictRanks,marks,districtRankMarkets};

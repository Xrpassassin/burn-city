'use strict';
const {isValidClassicAddress,parseNFTokenID}=require('xrpl');
const {FIREKEEPER}=require('./nft-collections');
const {rpc,safeTip,HOSTS,MARKET_ASSETS}=require('./wallet-city-refresh');
const {PRIORITY,FIREKEEPER_COMMUNITY}=require('./wallet-city-roster');
const EPOCH=946684800, NID=/^[A-Fa-f0-9]{64}$/;
const ROUTE='/api/wallet-city/firekeeper';
const BEARER=/^Bearer ([A-Za-z0-9_-]{1,1600}\.[A-Za-z0-9_-]{43})$/;
const MARKETS=[...PRIORITY,...FIREKEEPER_COMMUNITY];

function holderToken(n){
 if(n?.Issuer!==FIREKEEPER.issuer||n?.NFTokenTaxon!==FIREKEEPER.taxon||!NID.test(n.NFTokenID||''))return false;
 try{const parsed=parseNFTokenID(n.NFTokenID);return parsed.Issuer===FIREKEEPER.issuer&&parsed.Taxon===FIREKEEPER.taxon;}catch{return false;}
}
async function hasFirekeeper(account,{query=rpc,now=Date.now}={}){
 if(!isValidClassicAddress(account))return false;
 const signal=AbortSignal.timeout(5200);
 for(const host of HOSTS){
  if(signal.aborted)break;
  try{
   const tip=safeTip(await query('ledger',{ledger_index:'validated'},host,signal));
   const skew=now()-(tip.time+EPOCH)*1000;
   if(skew< -10000||skew>35000)continue;
   const seen=new Set();let marker;
   for(let i=0;i<6&&!signal.aborted;i++){
    const page=await query('account_nfts',{account,ledger_hash:tip.hash,limit:200,...(marker!==undefined&&{marker})},host,signal);
    if(page?.validated!==true||page.account!==account||page.ledger_index!==tip.index||String(page.ledger_hash).toUpperCase()!==tip.hash||
     !Array.isArray(page.account_nfts)||page.account_nfts.length>400)break;
    if(page.account_nfts.some(holderToken)&&!signal.aborted)return true;
    if(page.marker==null)return false;
    const cursor=JSON.stringify(page.marker);
    if(!cursor||cursor.length>500||seen.has(cursor))break;
    seen.add(cursor);marker=page.marker;
   }
  }catch{/* Fail closed; the signed-in address is not logged or saved. */}
 }
 return false;
}

const drops=x=>{
 if(typeof x!=='string'||!/^\d{1,15}(?:\.\d{1,6})?$/.test(x))return 0n;
 const [a,b='']=x.split('.');
 return BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));
};
const decimal=n=>String(n/1000000n)+(n%1000000n?'.'+String(n%1000000n).padStart(6,'0').replace(/0+$/,''):'');
// An explicit projection. Never forward wallets, edges, addresses, receipt hashes,
// private labels, holder ranks/history, or any opaque fields from the invite-only view.
function marketOverview(report){
 return MARKETS.filter(m=>Object.hasOwn(MARKET_ASSETS,m)).map(market=>{
  const [issuer,currency]=MARKET_ASSETS[market], view=report?.markets?.[market],scope=view?.swap_scope;
  const item={market,issuer,currency,group:FIREKEEPER_COMMUNITY.includes(market)?'community':'ecosystem'};
  if(report?.refresh_source!=='validated_hourly'||view?.issuer!==issuer||view?.currency!==currency||
     !Number.isSafeInteger(report.ledger_index)||scope?.last_ledger!==report.ledger_index||!Number.isSafeInteger(scope?.first_ledger)||
     scope.first_ledger>scope.last_ledger||!Number.isFinite(Date.parse(scope.as_of))||!Array.isArray(view.major_swaps))return item;
  const rows=view.major_swaps.slice(0,8).filter(x=>['Buy','Sell'].includes(x?.side)&&drops(x.xrp)>0n);
  return {...item,market_sample:{as_of:new Date(scope.as_of).toISOString(),complete:scope.complete===true,buy_rows:rows.filter(x=>x.side==='Buy').length,
    sell_rows:rows.filter(x=>x.side==='Sell').length, gross_xrp:decimal(rows.reduce((n,x)=>n+drops(x.xrp),0n))}};
 }
);
}
function createFirekeeperHandler({env,verifyToken,readReport,checkOwnership=hasFirekeeper}){
 const inflight=new Map();
 return async function handle(req,res,url,json){
  if(env.FLY_APP_NAME!=='burn-city-game'||env.WALLET_CITY_FIREKEEPER==='0'||req.method!=='GET')return json(res,404,{error:'not_found'});
  const match=BEARER.exec(req.headers.authorization||'');
  let account;
  if(match)try{account=verifyToken(match[1])?.acct;}catch{}
  if(typeof account!=='string'||!isValidClassicAddress(account))return json(res,401,{error:'sign_in_required'});
  // Only in-flight deduplication: a completed positive decision isn't cached.
  let check=inflight.get(account);
  if(!check){
   if(inflight.size>=8)return json(res,503,{error:'verification_unavailable'});
   check=Promise.resolve().then(()=>checkOwnership(account)).finally(()=>inflight.delete(account));
   inflight.set(account,check);
  }
  try{
   if(await check!==true)return json(res,403,{error:'firekeeper_not_verified'});
   if(url.searchParams.get('check')==='1')return json(res,200,{allowed:true});
   let report=null;
   try{report=readReport();}catch{/* Districts don't need a private snapshot to exist. */}
   return json(res,200,{allowed:true,edition:'firekeeper',markets:marketOverview(report)});
  }catch{return json(res,503,{error:'verification_unavailable'});}
 };
}
module.exports={ROUTE,hasFirekeeper,marketOverview,createFirekeeperHandler};

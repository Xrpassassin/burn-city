'use strict';
const {isValidClassicAddress:address}=require('xrpl');
const {enabled}=require('./wallet-city-refresh');
const {fetchPoolHolders}=require('./wallet-city-lp');
const {fetchLifecycle}=require('./wallet-city-lifecycle');
const XrplTo=require('./xrplto');

const ORIGIN='https://api.xrpl.to/v1/';
const LIST='tokens?start=0&limit=100&sortBy=marketcap&sortType=desc&lightweight=true';
const LIMIT=50, HOUR=3600000, STALE=24*HOUR;
const CUR=/^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[0-9A-F]{40})$/;
const validId=id=>typeof id==='string'&&id.length<=75&&id.includes('_');
const displayName=(raw,currency)=>{
 const label=typeof raw==='string'?raw.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,28):'';
 return label||currency.slice(0,8);
};
function readTokens(data){
 if(data?.success!==true||!Array.isArray(data.tokens)||data.tokens.length>100)throw Error('top_catalog');
 const byId=new Map();
 for(const row of data.tokens){
  const {issuer,currency,marketcap,tokenType}=row||{};
  if(tokenType&&tokenType!=='trustline'||!address(issuer||'')||!CUR.test(currency||'')||currency==='XRP'||
    typeof marketcap!=='number'||!Number.isFinite(marketcap)||marketcap<=0)continue;
  const id=issuer+'_'+currency;
  if((byId.get(id)?.marketcap??-1)<marketcap)byId.set(id,{id,issuer,currency,name:displayName(row.name,currency),marketcap});
 }
 const rank=[...byId.values()].sort((a,b)=>b.marketcap-a.marketcap||a.id.localeCompare(b.id)).slice(0,LIMIT);
 if(rank.length!==LIMIT)throw Error('top_incomplete_catalog');
 return rank.map((row,i)=>({...row,rank:i+1}));
}
function readHolders(data,asset){
 if(data?.success!==true||!Array.isArray(data.richList)||data.richList.length>LIMIT||!Number.isSafeInteger(data.length)||data.length<0||
  data.richList.length!==Math.min(LIMIT,data.length))throw Error('top_holders');
 const seen=new Set();let last=Infinity;
 const rows=data.richList.map((r,i)=>{
  const s=String(r?.balance??'');
  if(!address(r?.account||'')||r.account===asset.issuer||seen.has(r.account)||r.rank!==i+1||
    !/^\d{1,96}(?:\.\d{1,96})?(?:e[+-]?\d{1,3})?$/i.test(s)||!Number.isFinite(+s)||+s<=0||+s>last)throw Error('top_holder_row');
  last=+s;seen.add(r.account);
  return {address:r.account,rank:i+1,balance:s,...(r.isAMM===true?{pool_hint:true}:{})};
 });
 return {total:data.length,rows};
}
async function get(path,request){
 const r=await request(ORIGIN+path,{prio:'nft',maxQueue:3,timeout:8500,headers:{'user-agent':'burn-city/1',accept:'application/json'},redirect:'error'});
 if(!r.ok||!r.body)throw Error('top_provider');
 const stream=r.body.getReader(), chunks=[];let size=0;
 try{
  for(;;){const {value,done}=await stream.read();if(done)break;size+=value.length;if(size>2*1024*1024)throw Error('top_size');chunks.push(Buffer.from(value));}
 }finally{await stream.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
}
function createTop({env=process.env,request=(url,options)=>XrplTo.request(url,options),pool=fetchPoolHolders,lifecycle=fetchLifecycle,now=Date.now}={}){
 const cache=new Map(),pending=new Map();let catalog,listing,lastListTry=-Infinity;
 const iso=ms=>new Date(ms).toISOString();
 const result=(data,ttl)=>[200,{...data.value,fetched_at:iso(data.at),stale:now()-data.at>=ttl}];
 const findCatalog=async()=>{
  const old=catalog;
  if(old&&now()-old.at<HOUR)return old;
  if(!listing&&now()-lastListTry>=60000){
   lastListTry=now();
   listing=get(LIST,request).then(d=>catalog={at:now(),value:{tokens:readTokens(d),sort:'market_cap',source:'xrpl.to'}}).finally(()=>listing=null);
  }
  try{if(listing)return await listing;}catch{}
  return old&&now()-old.at<STALE?old:null;
 };
 return async function read(q){
  if(!enabled(env)||env.WALLET_CITY_TOP50==='0')return [404,{error:'not_found'}];
  const view=q.get('view')||'tokens',id=q.get('token');
  if(view==='tokens'?id!==null:(!['holders','pool','lifecycle'].includes(view)||!validId(id)))return [400,{error:'top_query'}];
  // Subsequent queries use the catalog already loaded by the ranking view, not a
  // caller-supplied account or arbitrary URL. A refresh replaces the allowed set.
  if(view==='tokens'){
   const c=await findCatalog();
   return c?result(c,HOUR):[503,{error:'top_catalog_unavailable'}];
  }
  const asset=catalog&&now()-catalog.at<STALE?catalog.value.tokens.find(v=>v.id===id):null;
  if(!asset)return [404,{error:'top_unknown_token'}];
  const key=view+'|'+id,ttl=view==='holders'||view==='lifecycle'?HOUR:90000,old=cache.get(key);
  if(old&&now()-old.at<ttl)return result(old,ttl);
  if(pending.has(key))return pending.get(key);
  if(pending.size>=2)return old&&now()-old.at<STALE?result(old,ttl):[429,{error:'top_busy'}];
  const work=Promise.resolve().then(async()=>{
   const value=view==='holders'?readHolders(await get('holders/list/'+encodeURIComponent(id)+'?offset=0&limit=50&sort=balance&order=desc',request),asset):
    view==='lifecycle'?await lifecycle(asset):await pool(null,[{market:asset.name,issuer:asset.issuer,currency:asset.currency}],{width:LIMIT,allowXrpPair:true});
   const data={at:now(),value:{...value,token:id,...(view==='holders'?{source:'xrpl.to'}:{})}};
   cache.delete(key);cache.set(key,data);if(cache.size>100)cache.delete(cache.keys().next().value);
   return result(data,ttl);
  }).catch(()=>old&&now()-old.at<STALE?result(old,ttl):[503,{error:view==='holders'?'top_holders_unavailable':view==='lifecycle'?'top_lifecycle_unavailable':'top_pool_unavailable'}]).finally(()=>pending.delete(key));
  pending.set(key,work);return work;
 };
}
module.exports={createTop,readTokens,readHolders,getIndex:get};

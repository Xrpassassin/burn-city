'use strict';
const {isValidClassicAddress}=require('xrpl');
const {MARKET_ASSETS}=require('./wallet-city-refresh');
const {getIndex}=require('./wallet-city-top');
const XrplTo=require('./xrplto');
const STEP=300000, TTL=10*60*1000, DAY=86400000, STALE=DAY;
const WINDOWS=Object.freeze({hour:[STEP,12],day:[12*STEP,24],week:[DAY,7]});
const ISSUE=/^(?:[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]{3}|[0-9A-F]{40})$/;

function normalizeCandles(raw,now){
 if(raw?.success!==true||raw.vs_currency!=='XRP'||raw.interval_seconds!==300||raw.inverted===true||!Array.isArray(raw.ohlc)||raw.ohlc.length>2020)throw Error('chart_shape');
 const end=Math.floor(now/STEP)*STEP;let prev=0;
 const source=[];
 for(const r of raw.ohlc){
  if(!Array.isArray(r)||r.length<6)throw Error('chart_row');
  const [t,o,h,l,c,v]=r;
  if(!Number.isSafeInteger(t)||t<STEP||t%STEP!==0||t<=prev||t>end||![o,h,l,c,v].every(Number.isFinite)||
   l<=0||h<Math.max(o,c)||l>Math.min(o,c)||v<0)throw Error('chart_bar');
  prev=t;source.push([t,o,h,l,c,v]);
 }
 const last=source.at(-1)||null, traded=[...source].reverse().find(r=>r[5]>0);
 const series={};
 for(const [key,[step,count]] of Object.entries(WINDOWS)){
  // Bucket relative to the same five-minute boundary, not to when either city loaded.
  const first=end+STEP-step*count,result=Array(count).fill(null);
  for(const [t,o,h,l,c,v] of source){
   if(t<first)continue;
   const i=Math.floor((t-first)/step), a=result[i];
   if(a){a[2]=Math.max(a[2],h);a[3]=Math.min(a[3],l);a[4]=c;a[5]+=v;}
   else result[i]=[first+i*step,o,h,l,c,v];
  }
  if(result.some(r=>r&&!Number.isFinite(r[5])))throw Error('chart_volume');
  series[key]={step,first,bars:result};
 }
 return {series,last_close:last?.[4]??null,latest_bucket:last?.[0]??null,last_trade_bucket:traded?.[0]??null,quote:'XRP',source:'xrpl.to'};
}
function createMarketHologram({request=XrplTo.request,publicNodes=()=>[],now=Date.now,env=process.env}={}){
 const fixed=new Map(Object.entries(MARKET_ASSETS).map(([name,[i,c]])=>[i+'-'+c,name]));
 const cache=new Map(),pending=new Map(),attempt=new Map();
 return async function lookup(issuer,currency){
  if(env.MARKET_HOLOGRAM==='0')return [404,{error:'not_found'}];
  if(typeof issuer!=='string'||!isValidClassicAddress(issuer)||typeof currency!=='string'||!ISSUE.test(currency)||currency==='XRP')return [400,{error:'unknown_asset'}];
  const id=issuer+'-'+currency;
  const name=fixed.get(id)||publicNodes().find(n=>n?.key===id)?.name;
  if(typeof name!=='string')return [404,{error:'unknown_asset'}];
  const old=cache.get(id),at=now();
  const show=(e)=>[200,{...e.value,issuer,currency,name:name.slice(0,32),fetched_at:e.at,stale:now()-e.at>=TTL}];
  if(old&&at-old.at<TTL)return show(old);
  if(pending.has(id))return pending.get(id);
  const empty=status=>old&&at-old.at<STALE?show(old):[status,{error:'chart_unavailable'}];
  if(pending.size>=2||at-(attempt.get(id)??-Infinity)<60000)return empty(429);
  attempt.delete(id);attempt.set(id,at);if(attempt.size>100)attempt.delete(attempt.keys().next().value);
  const job=Promise.resolve().then(async()=>{
   const route='ohlc/'+encodeURIComponent(issuer+'_'+currency)+'?resolution=5&cb=2020&vs_currency=XRP';
   const raw=await getIndex(route,request), time=now();
   const value=normalizeCandles(raw,time),e={value,at:time};
   cache.delete(id);cache.set(id,e);if(cache.size>40)cache.delete(cache.keys().next().value);
   return show(e);
  }).catch(()=>empty(503)).finally(()=>pending.delete(id));
  pending.set(id,job);return job;
 };
}
module.exports={createMarketHologram,normalizeCandles,WINDOWS};

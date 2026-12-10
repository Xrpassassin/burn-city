'use strict';
const {readCache,readJobs,readBody}=require('./read-cache');
const SYMBOL=Object.freeze({solana:'SOL',sui:'SUI',xrpl:'XRP',ethereum:'ETH',base:'ETH'});
const WINDOWS=Object.freeze({hour:[300,12],day:[3600,24],week:[86400,7]});
const TTL=10*60_000, MAX_AGE=24*60*60_000;
const validNumber=n=>typeof n==='number'&&Number.isFinite(n);

function normalizeNativeCandles(raw,step,count,at){
 if(!Array.isArray(raw)||raw.length>400)throw Error('chart_shape');
 const last=Math.floor(at/1000/step)*step, first=last-(count-1)*step,bars=Array(count).fill(null);
 for(const row of raw){
  if(!Array.isArray(row)||row.length!==6||!row.every(validNumber))throw Error('chart_row');
  const [t,low,high,open,close,volume]=row;
  if(!Number.isSafeInteger(t)||t%step||low<=0||low>Math.min(open,close)||high<Math.max(open,close)||volume<0)throw Error('chart_bar');
  if(t<first||t>last)continue;
  const i=(t-first)/step;
  if(bars[i])throw Error('chart_duplicate');
  bars[i]=[t*1000,open,high,low,close,volume];
 }
 return {step:step*1000,first:first*1000,bars};
}

function createNativeMarketHologram({fetcher=global.fetch,now=Date.now,env=process.env}={}){
 const cache=readCache(4,48*1024),join=readJobs(2),retry=new Map();
 return async (city)=>{
  if(env.MARKET_HOLOGRAM==='0'||!Object.hasOwn(SYMBOL,city))return [404,{error:'unknown_asset'}];
  const symbol=SYMBOL[city],old=cache.get(symbol),at=now();
  const good=(entry,stale)=>[200,{...entry,city,stale}];
  if(old&&at-old.fetched_at<TTL)return good(old,false);
  const fallback=()=>old&&at-old.fetched_at<MAX_AGE?good(old,true):[503,{error:'chart_unavailable'}];
  if(at<(retry.get(symbol)||0))return fallback();
  try{
   const next=await join(symbol,async()=>{
    const entries=await Promise.all(Object.entries(WINDOWS).map(async ([id,[step,count]])=>{
     const end=Math.floor(at/1000/step)*step+step,start=end-step*count;
     const url=new URL('https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles');
     url.search=new URLSearchParams({granularity:String(step),start:new Date(start*1000).toISOString(),end:new Date(end*1000).toISOString()});
     const response=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(6500),headers:{accept:'application/json'}});
     if(!response.ok)throw Error('chart_unavailable');
     return [id,normalizeNativeCandles(JSON.parse((await readBody(response,64*1024)).toString()),step,count,at)];
    }));
    const series=Object.fromEntries(entries);
    const recent=series.hour.bars.filter(Boolean), last=recent.at(-1), traded=recent.findLast(r=>r[5]>0);
    if(!entries.some(([,value])=>value.bars.some(Boolean)))throw Error('chart_empty');
    const entry={name:symbol,quote:'USD',source:'Coinbase Exchange',fetched_at:now(),series,
     last_close:last?.[4]??null,latest_bucket:last?.[0]??null,last_trade_bucket:traded?.[0]??null};
    cache.set(symbol,entry);
    return entry;
   });
   return good(next,false);
  }catch{retry.set(symbol,now()+60000);return fallback();}
 };
}
module.exports={createNativeMarketHologram,normalizeNativeCandles};

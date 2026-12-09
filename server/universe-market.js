'use strict';
const { readCache, readJobs, readBody } = require('./read-cache');
const chains = Object.freeze({
 solana: { network: 'solana', native: 'solana', nativeName:'Solana', nativeSymbol:'SOL', gas: 'So11111111111111111111111111111111111111112' },
 sui: { network: 'sui-network', native: 'sui', gas: '0x2::sui::SUI', nativeName: 'Sui', nativeSymbol: 'SUI' },
 ethereum: { network:'eth', native:'ethereum', gas:'0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', nativeName:'Ethereum', nativeSymbol:'ETH', wrapped:'WETH', evm:true, waveTwo:true },
 base: { network:'base', native:'ethereum', gas:'0x4200000000000000000000000000000000000006', nativeName:'Ethereum', nativeSymbol:'ETH', wrapped:'WETH', evm:true, waveTwo:true },
});
const clean = (x,n) => typeof x === 'string' ? x.replace(/[\x00-\x1f\x7f]/g,'').slice(0,n) : '';
const metric = x => ((typeof x === 'number' || (typeof x === 'string' && x.trim())) && Number.isFinite(+x) && +x >= 0) ? +x : null;
const idOf = x => /^[a-z0-9][a-z0-9-]{0,99}$/.test(x || '') ? x : null;
const addressOf = (x,chain) => {
 if(typeof x !== 'string'||x.length>220) return null;
 if(chains[chain]?.evm) return /^0x[0-9a-f]{40}$/i.test(x)?x.toLowerCase():null;
 if(chain==='solana') return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x)?x:null;
 const m=/^0x([0-9a-f]{1,64})((?:::[a-zA-Z_][\w]*){2})$/.exec(x);
 return m?'0x'+m[1].replace(/^0+(?=.)/,'')+m[2]:null;
};
function assetImage(x) {
 try { const u=new URL(x); return u.origin==='https://coin-images.coingecko.com' && !u.username && !u.password && u.pathname.startsWith('/coins/images/') ? u.href.slice(0,400) : null; } catch { return null; }
}
function snapshot(chain, rows, pages, now) {
 const config=chains[chain], byAddress=new Map(), invalid=new Set(), pairs=[], liquidity=new Map();
 for(const page of pages) for(const item of page.included || []) {
  if(item.type!=='token') continue;
  const v=item.attributes || {}, address=addressOf(v.address,chain), coinId=idOf(v.coingecko_coin_id);
  if(address&&coinId){
   if(byAddress.has(address)&&byAddress.get(address)!==coinId)invalid.add(address);
   byAddress.set(address,coinId);
  }
 }
 for(const a of invalid)byAddress.delete(a);
 byAddress.set(config.gas,config.native);
 // Only rank assets tied to an observed contract in this chain's pool feed.
 // No inference by ticker or provider category.
 const listed=new Set(byAddress.values()), ids=new Set(), native=rows.find(r=>r.id===config.native);
 const positive=r=>metric(r.market_cap)>0 && metric(r.circulating_supply)>0;
 const projects=rows.filter(r=>idOf(r.id)&&listed.has(r.id)&&r.id!==config.native&&positive(r))
  .sort((a,b)=>b.market_cap-a.market_cap||a.id.localeCompare(b.id))
  .filter(r=>!ids.has(r.id)&&ids.add(r.id)).slice(0,50);
 const visible=new Set([config.native,...projects.map(r=>r.id)]), seenPools=new Set();
 const of=r=>addressOf(r?.data?.id?.startsWith(config.network+'_') ? r.data.id.slice(config.network.length+1) : null,chain);
 for(const page of pages) for(const item of page.data || []) {
  const p=item.attributes||{}, rawPool=clean(p.address,240), poolAddress=config.evm?rawPool.toLowerCase():rawPool;
  if(config.evm&&!/^0x(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(poolAddress))continue;
  const aAddr=of(item.relationships?.base_token), bAddr=of(item.relationships?.quote_token);
  const a=byAddress.get(aAddr), b=byAddress.get(bAddr);
  const depth=metric(p.reserve_in_usd);
  if(!poolAddress||seenPools.has(poolAddress)||(!a&&!b)||(a&&a===b)||!(depth>0)) continue;
  seenPools.add(poolAddress);
  for(const key of [a,b]) if(key) liquidity.set(key,(liquidity.get(key)||0)+depth);
  if(visible.has(a)&&visible.has(b)) pairs.push({id:poolAddress,a,b,liquidityUsd:depth,volume24hUsd:metric(p.volume_usd?.h24),locked:null,
   ...((config.wrapped&&(aAddr===config.gas||bAddr===config.gas))?{wrappedNative:config.wrapped}:{})});
 }
 // An ambiguous provider contract is not safe to deep-link. Do not use a
 // ticker or CoinGecko slug to guess which currency the user meant.
 const addresses=new Map();
 for(const [address,id] of byAddress) if(visible.has(id))
  addresses.set(id,addresses.has(id)?null:address);
 const make=(r,id=r.id)=>({
   id, marketAddress:id===config.native?null:addresses.get(id)??null, name:clean(r.name,90), symbol:clean(r.symbol,15).toUpperCase(), logo:assetImage(r.image),
   marketCapUsd:positive(r)?metric(r.market_cap):null, circulatingSupply:metric(r.circulating_supply),
   marketObservedAt:Number.isFinite(Date.parse(r.last_updated))?new Date(r.last_updated).toISOString():null,
   priceUsd:metric(r.current_price), liquidityUsd:liquidity.get(id)??null, verifiedBurn:null,
 });
 return {chain, asOf:now, source:'CoinGecko / GeckoTerminal', coverage:'Largest indexed AMM pools sampled; circulating market caps are provider-reported global caps, not chain-local supply.', native:make(native||{name:config.nativeName,symbol:config.nativeSymbol},config.native), projects:projects.map(r=>make(r)), pools:pairs.sort((a,b)=>b.liquidityUsd-a.liquidityUsd||a.id.localeCompare(b.id)).slice(0,100)};
}
function createUniverseMarket({fetcher=global.fetch,now=Date.now,apiKey='',poolPages=3,allowWaveTwo=false}={}) {
 const cache=readCache(allowWaveTwo?4:2,256*1024), join=readJobs(2), retryAt=new Map();
 const targetPages=Math.max(1,Math.min(5,Number.isFinite(poolPages)?Math.trunc(poolPages):3));
 const headers={accept:'application/json',...(apiKey?{'x-cg-demo-api-key':apiKey}:{})};
 async function get(path,pool=false) {
  const origin=pool?'https://api.geckoterminal.com/api/v2':'https://api.coingecko.com/api/v3';
  const response=await fetcher(origin+path,{headers:pool?{accept:'application/json'}:headers,signal:AbortSignal.timeout(6500),redirect:'error'});
  if(!response.ok) throw Error('provider_unavailable');
  return JSON.parse((await readBody(response,768*1024)).toString());
 }
 return async id=>{
  if(!Object.hasOwn(chains,id)) return [404,{error:'unknown_civilization'}];
  if(chains[id].waveTwo&&!allowWaveTwo) return [404,{error:'pilot_disabled'}];
  const cached=cache.get(id), age=cached?now()-cached.asOf:Infinity;
  if(age<5*60_000) return [200,{...cached,stale:false}];
  const fallback=()=>age<24*60*60_000?[200,{...cached,stale:true}]:[503,{error:'metrics_unavailable'}];
  if(now()<(retryAt.get(id)||0)) return fallback();
  try {
   const fresh=await join(id,async()=>{
    const cfg=chains[id];
    const pages=[];
    let partial=false;
    for(let n=1;n<=targetPages;n++){
     try {
      const p=await get('/networks/'+cfg.network+'/pools?include=base_token%2Cquote_token&page='+n,true);
      if(!Array.isArray(p.data)||!Array.isArray(p.included)) throw Error('unexpected_pools');
      pages.push(p);
      if(p.data.length<20)break;
     } catch(e) {
      // Don't call a provider error zero liquidity. A cold start may show the
      // pages we did get, labeled partial; keep an eligible complete cache.
      if(!pages.length||(age<24*60*60_000&&!cached.partial))throw e;
      partial=true;break;
     }
    }
    if(!pages.some(p=>p.data.length)) throw Error('unexpected_market');
    const candidates=new Set([cfg.native]);
    for(const p of pages)for(const token of p.included){
     const v=token.attributes, coinId=idOf(v?.coingecko_coin_id);
     const addr=addressOf(v?.address,id);
     if(token.type==='token'&&coinId&&addr&&addr!==cfg.gas&&candidates.size<120)candidates.add(coinId);
    }
    const rows=await get('/coins/markets?vs_currency=usd&per_page=120&ids='+encodeURIComponent([...candidates].sort().join(',')));
    if(!Array.isArray(rows)) throw Error('unexpected_market');
    const next=snapshot(id,rows,pages,now());
    if(!next.projects.length)throw Error('no_eligible_projects');
    cache.set(id,{...next,partial,poolPagesRead:pages.length});return {...next,partial,poolPagesRead:pages.length};
   });
   return [200,{...fresh,stale:false}];
  } catch { retryAt.set(id,now()+90_000);return fallback(); }
 };
}
module.exports={createUniverseMarket,snapshot};

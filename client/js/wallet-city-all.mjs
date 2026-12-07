import {receiptUrl,routeTime,MAX_MARKETS} from './wallet-city-core.mjs';
import {trailEdges} from './wallet-city-trails.mjs';

const account=x=>typeof x==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(x);
const receipt=hash=>receiptUrl('https://xrpscan.com/tx/'+hash);
const cashKinds=new Set(['XRP transfer','Later payment','Activation','Proceeds traced','XRP sale receipt','XRP buy cost']);

export const TRACKING_LAYERS=Object.freeze({
  'XRP transfer':'XRP','Later payment':'XRP','Proceeds traced':'XRP','XRP sale receipt':'Trades','XRP buy cost':'Trades',
  'Token transfer':'Tokens','Activation':'Funding','AMM buy':'Trades','AMM sell':'Trades',
  'LP deposit':'Liquidity','LP withdrawal':'Liquidity','Burn summary':'Burns',
});
const rank=r=>r.kind==='Activation'?3:r.kind==='XRP sale receipt'||r.kind==='XRP buy cost'?2:r.kind==='Later payment'?0:1;
export function allTracking(report){
  const source=report?.markets||{};
  const districtNames=[...new Set([...Object.keys(source),...(report?.holder_markets||[])])].slice(0,MAX_MARKETS);
  const markets=Object.fromEntries(districtNames.map(k=>[k,{...source[k],leaders:[...(source[k]?.leaders||[]).slice(0,10)]}]));
  const exchanges=report?.exchanges||{},by=new Map(),graphRows=[];
  function push(e){
    if(!Object.hasOwn(markets,e?.market)||!Object.hasOwn(TRACKING_LAYERS,e.kind)||!account(e.source)||
      (e.kind!=='Burn summary'&&(!account(e.destination)||e.source===e.destination)))return;
    const url=receiptUrl(e.receipt);
    if(!url)return;
    const unit=e.unit==='TOKEN'?e.market:e.unit||null;
    const xrplCash=unit==='XRP'&&cashKinds.has(e.kind);
    const id=[url.toLowerCase(),xrplCash?'XRP':unit||e.market,e.source,e.destination,
      xrplCash?'cash':e.kind==='LP deposit'||e.kind==='LP withdrawal'?'lp':e.kind].join('|');
    const old=by.get(id);
    if(old){
      const markets=[...new Set([...old.markets,e.market])];
      if(rank(old)>=rank(e)){old.markets=markets;return;}
      by.set(id,{...e,unit,receipt:url,time:routeTime(e),markets});
    }else by.set(id,{...e,unit,receipt:url,time:routeTime(e),markets:[e.market]});
  }
  for(const e of report?.edges||[])push(e);
  for(const t of report?.xrp_trails||[])for(const {trailStep:_step,...e} of trailEdges(t,exchanges))push(e);
  for(const [market,m] of Object.entries(markets)){
    const scope=m.swap_scope||m.pair_scope,pool=scope?.pool;
    const quote=m.swap_scope?'XRP':m.pair_scope?.quote_name||m.quote_name;
    if(account(pool)){
      if(!m.leaders.some(r=>r.key===pool&&r.role==='Pool'))m.leaders.unshift({key:pool,label:market+'/'+(quote||'?')+' AMM',role:'Pool'});
      const exits=m.graveyard?.ledger===report.ledger_index?m.graveyard?.wallets||[]:[];
      for(const t of [...(m.major_swaps||m.pair_swaps||[]),...exits.map(t=>({...t,side:'Sell'}))]){
        if(!['Buy','Sell'].includes(t.side))continue;
        const buy=t.side==='Buy',kind=buy?'AMM buy':'AMM sell', common={market,time:t.at,receipt:receipt(t.hash)};
        const [source,destination]=buy?[pool,t.wallet]:[t.wallet,pool];
        push({...common,kind,unit:market,amount:t.token,source,destination,
          detail:quote?'Executed swap · quote asset: '+quote:''});
        if(quote==='XRP'&&t.xrp)push({...common,kind:buy?'XRP buy cost':'XRP sale receipt',unit:'XRP',amount:t.xrp,
          source:destination,destination:source,detail:'Gross XRP swap leg before the network fee.'});
      }
      if(m.swap_scope)for(const r of m.actor_categories?.providers||[])push({market,kind:'LP deposit',source:r.wallet,destination:pool,
        receipt:receipt(r.receipt),detail:'Latest recorded deposit receipt. This row does not establish a token amount or current LP ownership.'});
    }
    for(const r of m.burn_scope?.burners||[])push({market,kind:'Burn summary',source:r.wallet,
      receipt:receipt(r.receipt),unit:market,amount:r.amount,detail:'Observed burn total for this wallet in the sample; the link is a supporting receipt, not necessarily the entire total.'});
  }
  const rows=[...by.values()].sort((a,b)=>b.time.localeCompare(a.time)||a.market.localeCompare(b.market)||a.receipt.localeCompare(b.receipt));
  // Keep the busy city usable on phones. The complete recorded list below is
  // independent of map draw caps or wallets too crowded to place.
  for(const market of Object.keys(markets)){
    const layerCounts=new Map();
    for(const e of rows){
      if(e.market!==market||!e.destination)continue;
      const k=TRACKING_LAYERS[e.kind],n=layerCounts.get(k)||0;
      if(n>=3)continue;
      layerCounts.set(k,n+1);graphRows.push(e);
    }
  }
  return {rows,report:{...report,markets,edges:graphRows}};
}

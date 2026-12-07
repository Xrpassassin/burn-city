const isAddress=a=>typeof a==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
export const positive=b=>typeof b==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(b)&&Number.isFinite(+b)&&+b>0;

export function linkedHoldingsReport(report,key,label,positions){
  if(!isAddress(key)||Object.hasOwn(report.exchanges||{},key))return null;
  const eligible=new Set([...Object.keys(report.markets||{}),...(report.holder_markets||[])]);
  const indexed=new Map();
  for(const p of positions||[]){
    if(eligible.has(p.market)&&positive(p.balance)&&Number.isSafeInteger(p.ledger)&&p.ledger>0){
      indexed.set(p.market,p);
    }
  }
  if(indexed.size<2)return null;
  // Retain district metadata and ordering so landmarks don't move. Draw only
  // this address's verified placements, not a new transaction route or ownership inference.
  const markets=Object.fromEntries([...eligible].map(m=>{
    const data=report.markets?.[m]||{},h=indexed.get(m);
    return [m,{...data,leaders:h?[{key,label,balance:h.balance}]:[],graveyard:null,burn_scope:null,pool:null,swap_scope:null,pair_scope:null}];
  }));
  return {report:{...report,markets,edges:[],exchanges:{}},positions:[...indexed.values()]};
}
export function heldBuildingPairs(graph,key,preferred){
  const wallet=graph?.wallets.get(key);
  if(wallet?.role!=='wallet')return [];
  const sites=graph.sites.filter(s=>s.key===key&&s.role==='wallet'&&positive(wallet.assets[s.market]?.balance));
  if(sites.length<2)return [];
  const root=sites.find(s=>s.market===preferred)||sites[0];
  return sites.filter(s=>s!==root).map(s=>[root,s]);
}
